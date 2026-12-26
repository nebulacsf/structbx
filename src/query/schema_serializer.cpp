
#include "query/schema_serializer.h"

#include <exception>
#include <string>
#include <vector>

#include <Poco/DateTimeFormat.h>
#include <Poco/DateTimeFormatter.h>
#include <Poco/Timestamp.h>
#include <Poco/Data/RecordSet.h>
#include <Poco/Data/Row.h>
#include <Poco/Data/Statement.h>
#include <Poco/Dynamic/Var.h>
#include <Poco/Exception.h>
#include <Poco/JSON/Array.h>
#include <Poco/JSON/Object.h>

#include "query/database_manager.h"
#include "structbxConfig.h"
#include "tools/output_logger.h"

using namespace StructBX::Query;

namespace
{
    // A NULL column arrives as a value that cannot be converted to text, so an
    // empty string is returned and the caller decides what it means.
    std::string VarToText_(const Poco::Dynamic::Var& value)
    {
        if(value.isEmpty())
            return "";

        try
        {
            return value.convert<std::string>();
        }
        catch(std::exception&)
        {
            return "";
        }
    }

    bool RunSelect_(
        Poco::Data::Session& session,
        const std::string& sql,
        std::vector<std::string> parameters,
        std::vector<std::vector<std::string>>& rows)
    {
        rows.clear();

        try
        {
            Poco::Data::Statement statement(session);
            statement << sql;

            for(auto& parameter : parameters)
                statement , Poco::Data::Keywords::use(parameter);

            statement.execute();

            Poco::Data::RecordSet record_set(statement);
            const std::size_t columns = record_set.columnCount();

            for(auto it = record_set.begin(); it != record_set.end(); ++it)
            {
                std::vector<std::string> row;
                row.reserve(columns);

                for(std::size_t i = 0; i < columns; i++)
                    row.push_back(VarToText_((*it).get(i)));

                rows.push_back(std::move(row));
            }

            return true;
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Error_(
                "Error on schema_serializer.cpp on RunSelect_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Error_(
                "Error on schema_serializer.cpp on RunSelect_(): " + std::string(error.what()));
            return false;
        }
    }

}

SchemaSerializer::SchemaSerializer()
{
}

bool SchemaSerializer::Export_(const std::string& database_identifier)
{
    document_ = Schema::Document();
    document_.format_version = FormatVersion_();
    document_.structbx_version = STRUCTBX_VERSION;
    document_.exported_at = Poco::DateTimeFormatter::format(
        Poco::Timestamp(), Poco::DateTimeFormat::ISO8601_FORMAT);
    error_.clear();

    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
    {
        error_ = "The metadata database is not available.";
        return false;
    }

    // The database itself: an archived or deleted database is not exported, it
    // is not a schema that can be recreated anywhere.
    std::vector<std::vector<std::string>> rows;
    if(!RunSelect_(
        *session.get(),
        "SELECT `identifier`, `name`, `description` FROM `databases` WHERE `identifier` = ? AND `state` != 'DELETED'",
        {database_identifier},
        rows))
    {
        error_ = "Failed to read the database metadata.";
        return false;
    }

    if(rows.empty())
    {
        error_ = "The requested database does not exist.";
        return false;
    }

    document_.database_identifier = rows.front()[0];
    document_.database_name = rows.front()[1];
    document_.database_description = rows.front()[2];

    // Tables of the database, in creation order
    std::vector<std::vector<std::string>> table_rows;
    if(!RunSelect_(
        *session.get(),
        "SELECT `identifier`, `name`, `state`, `public_form`, `description`, `id_column_display`, `id_view_default` "
        "FROM `tables` WHERE `id_database` = ? AND (`state` IS NULL OR `state` != 'DELETED') ORDER BY `id` ASC",
        {database_identifier},
        table_rows))
    {
        error_ = "Failed to read the tables of the database.";
        return false;
    }

    for(auto& table_row : table_rows)
    {
        Schema::Table table;
        table.identifier = table_row[0];
        table.name = table_row[1];
        table.state = table_row[2];
        table.public_form = table_row[3];
        table.description = table_row[4];
        table.id_column_display = table_row[5];
        table.id_view_default = table_row[6];

        // Columns, ordered as the user ordered them
        std::vector<std::vector<std::string>> column_rows;
        if(!RunSelect_(
            *session.get(),
            "SELECT `identifier`, `name`, `column_type`, `position`, `required`, `default_value`, `link_to`, "
            "`description`, `multiple` FROM `tables_columns` WHERE `id_table` = ? "
            "ORDER BY `position` ASC, `id` ASC",
            {table.identifier},
            column_rows))
        {
            error_ = "Failed to read the columns of the table '" + table.identifier + "'.";
            return false;
        }

        for(auto& column_row : column_rows)
        {
            Schema::Column column;
            column.identifier = column_row[0];
            column.name = column_row[1];
            column.column_type = column_row[2];
            column.position = column_row[3];
            column.required = column_row[4];
            column.default_value = column_row[5];
            column.link_to = column_row[6];
            column.description = column_row[7];
            column.multiple = column_row[8];

            // Options of a simple-selection column live in the metadata
            std::vector<std::vector<std::string>> option_rows;
            if(!RunSelect_(
                *session.get(),
                "SELECT `value`, `position` FROM `tables_columns_options` WHERE `id_column` = ? "
                "ORDER BY `position` ASC, `id` ASC",
                {column.identifier},
                option_rows))
            {
                error_ = "Failed to read the options of the column '" + column.identifier + "'.";
                return false;
            }

            for(auto& option_row : option_rows)
            {
                Schema::ColumnOption option;
                option.value = option_row[0];
                option.position = option_row[1];
                column.options.push_back(std::move(option));
            }

            table.columns.push_back(std::move(column));
        }

        // Views of the table with their children
        std::vector<std::vector<std::string>> view_rows;
        if(!RunSelect_(
            *session.get(),
            "SELECT `identifier`, `name` FROM `views` WHERE `id_table` = ? ORDER BY `id` ASC",
            {table.identifier},
            view_rows))
        {
            error_ = "Failed to read the views of the table '" + table.identifier + "'.";
            return false;
        }

        for(auto& view_row : view_rows)
        {
            Schema::View view;
            view.identifier = view_row[0];
            view.name = view_row[1];

            std::vector<std::vector<std::string>> view_column_rows;
            if(!RunSelect_(
                *session.get(),
                "SELECT `id_column`, `position`, `visible` FROM `views_columns` WHERE `id_view` = ? "
                "ORDER BY `position` ASC, `id` ASC",
                {view.identifier},
                view_column_rows))
            {
                error_ = "Failed to read the view columns of the table '" + table.identifier + "'.";
                return false;
            }

            for(auto& child_row : view_column_rows)
            {
                Schema::ViewColumn child;
                child.id_column = child_row[0];
                child.position = child_row[1];
                child.visible = child_row[2];
                view.columns.push_back(std::move(child));
            }

            std::vector<std::vector<std::string>> filter_rows;
            if(!RunSelect_(
                *session.get(),
                "SELECT `identifier`, `id_column`, `op`, `value`, `position`, `is_active` FROM `views_filters` "
                "WHERE `id_view` = ? ORDER BY `position` ASC, `id` ASC",
                {view.identifier},
                filter_rows))
            {
                error_ = "Failed to read the view filters of the table '" + table.identifier + "'.";
                return false;
            }

            for(auto& child_row : filter_rows)
            {
                Schema::ViewFilter child;
                child.identifier = child_row[0];
                child.id_column = child_row[1];
                child.op = child_row[2];
                child.value = child_row[3];
                child.position = child_row[4];
                child.is_active = child_row[5];
                view.filters.push_back(std::move(child));
            }

            std::vector<std::vector<std::string>> sort_rows;
            if(!RunSelect_(
                *session.get(),
                "SELECT `identifier`, `id_column`, `sort`, `position`, `is_active` FROM `views_sorts` "
                "WHERE `id_view` = ? ORDER BY `position` ASC, `id` ASC",
                {view.identifier},
                sort_rows))
            {
                error_ = "Failed to read the view sorts of the table '" + table.identifier + "'.";
                return false;
            }

            for(auto& child_row : sort_rows)
            {
                Schema::ViewSort child;
                child.identifier = child_row[0];
                child.id_column = child_row[1];
                child.sort = child_row[2];
                child.position = child_row[3];
                child.is_active = child_row[4];
                view.sorts.push_back(std::move(child));
            }

            table.views.push_back(std::move(view));
        }

        document_.tables.push_back(std::move(table));
    }

    return true;
}

Poco::JSON::Object::Ptr SchemaSerializer::ToJson_() const
{
    Poco::JSON::Object::Ptr root = new Poco::JSON::Object();

    root->set("format_version", document_.format_version);
    root->set("structbx_version", document_.structbx_version);
    root->set("exported_at", document_.exported_at);

    // Only the identity and the description travel: the logo is a file that
    // lives in the origin instance, so the destination keeps its own.
    Poco::JSON::Object::Ptr database = new Poco::JSON::Object();
    database->set("identifier", document_.database_identifier);
    database->set("name", document_.database_name);
    database->set("description", document_.database_description);
    root->set("database", database);

    Poco::JSON::Array::Ptr tables = new Poco::JSON::Array();

    for(const auto& table : document_.tables)
    {
        Poco::JSON::Object::Ptr table_json = new Poco::JSON::Object();
        table_json->set("identifier", table.identifier);
        table_json->set("name", table.name);
        table_json->set("state", table.state);
        table_json->set("public_form", table.public_form);
        table_json->set("description", table.description);
        table_json->set("id_column_display", table.id_column_display);
        table_json->set("id_view_default", table.id_view_default);

        Poco::JSON::Array::Ptr columns = new Poco::JSON::Array();

        for(const auto& column : table.columns)
        {
            Poco::JSON::Object::Ptr column_json = new Poco::JSON::Object();
            column_json->set("identifier", column.identifier);
            column_json->set("name", column.name);
            column_json->set("column_type", column.column_type);
            column_json->set("position", column.position);
            column_json->set("required", column.required);
            column_json->set("default_value", column.default_value);
            column_json->set("link_to", column.link_to);
            column_json->set("description", column.description);
            column_json->set("multiple", column.multiple);

            Poco::JSON::Array::Ptr options = new Poco::JSON::Array();
            for(const auto& option : column.options)
            {
                Poco::JSON::Object::Ptr option_json = new Poco::JSON::Object();
                option_json->set("value", option.value);
                option_json->set("position", option.position);
                options->add(option_json);
            }
            column_json->set("options", options);

            columns->add(column_json);
        }

        table_json->set("columns", columns);

        Poco::JSON::Array::Ptr views = new Poco::JSON::Array();

        for(const auto& view : table.views)
        {
            Poco::JSON::Object::Ptr view_json = new Poco::JSON::Object();
            view_json->set("identifier", view.identifier);
            view_json->set("name", view.name);

            Poco::JSON::Array::Ptr view_columns = new Poco::JSON::Array();
            for(const auto& child : view.columns)
            {
                Poco::JSON::Object::Ptr child_json = new Poco::JSON::Object();
                child_json->set("id_column", child.id_column);
                child_json->set("position", child.position);
                child_json->set("visible", child.visible);
                view_columns->add(child_json);
            }
            view_json->set("columns", view_columns);

            Poco::JSON::Array::Ptr filters = new Poco::JSON::Array();
            for(const auto& child : view.filters)
            {
                Poco::JSON::Object::Ptr child_json = new Poco::JSON::Object();
                child_json->set("identifier", child.identifier);
                child_json->set("id_column", child.id_column);
                child_json->set("op", child.op);
                child_json->set("value", child.value);
                child_json->set("position", child.position);
                child_json->set("is_active", child.is_active);
                filters->add(child_json);
            }
            view_json->set("filters", filters);

            Poco::JSON::Array::Ptr sorts = new Poco::JSON::Array();
            for(const auto& child : view.sorts)
            {
                Poco::JSON::Object::Ptr child_json = new Poco::JSON::Object();
                child_json->set("identifier", child.identifier);
                child_json->set("id_column", child.id_column);
                child_json->set("sort", child.sort);
                child_json->set("position", child.position);
                child_json->set("is_active", child.is_active);
                sorts->add(child_json);
            }
            view_json->set("sorts", sorts);

            views->add(view_json);
        }

        table_json->set("views", views);
        tables->add(table_json);
    }

    root->set("tables", tables);

    return root;
}
