
#include "query/schema_importer.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <exception>
#include <string>
#include <typeinfo>
#include <vector>

#include <Poco/Data/RecordSet.h>
#include <Poco/Data/Statement.h>
#include <Poco/Dynamic/Var.h>
#include <Poco/Exception.h>
#include <Poco/File.h>
#include <Poco/JSON/Array.h>
#include <Poco/JSON/Object.h>
#include <Poco/JSON/Parser.h>
#include <Poco/Nullable.h>
#include <Poco/Path.h>

#include "controllers/tables/column_types.h"
#include "core/error_codes.h"
#include "core/resource_state.h"
#include "query/database_manager.h"
#include "tools/output_logger.h"
#include "tools/random_generator.h"
#include "tools/settings_manager.h"

using namespace StructBX::Query;
using namespace StructBX::Controllers::Tables;

namespace
{
    const std::size_t kMaxIdentifierLength = 20;

    // Poco keeps a parsed JSON object as a JSON::Object::Ptr inside the Var, so
    // Var::isStruct() is false for it and cannot decide the type. The stored type
    // is compared instead and the extraction is guarded, so an entry with an
    // unexpected shape is discarded instead of aborting the whole import.
    Poco::JSON::Object::Ptr AsObject_(const Poco::Dynamic::Var& value)
    {
        if(value.isEmpty() || value.type() != typeid(Poco::JSON::Object::Ptr))
            return nullptr;

        try
        {
            return value.extract<Poco::JSON::Object::Ptr>();
        }
        catch(std::exception&)
        {
            return nullptr;
        }
    }

    Poco::JSON::Array::Ptr AsArray_(const Poco::Dynamic::Var& value)
    {
        if(value.isEmpty() || value.type() != typeid(Poco::JSON::Array::Ptr))
            return nullptr;

        try
        {
            return value.extract<Poco::JSON::Array::Ptr>();
        }
        catch(std::exception&)
        {
            return nullptr;
        }
    }

    std::string ReadString_(const Poco::JSON::Object::Ptr& object, const std::string& key, const std::string& default_value = "")
    {
        if(object.isNull() || !object->has(key))
            return default_value;

        Poco::Dynamic::Var value = object->get(key);
        if(value.isEmpty())
            return default_value;

        try
        {
            return value.convert<std::string>();
        }
        catch(std::exception&)
        {
            return default_value;
        }
    }

    Poco::JSON::Array::Ptr ReadArray_(const Poco::JSON::Object::Ptr& object, const std::string& key)
    {
        if(object.isNull() || !object->has(key))
            return nullptr;

        return AsArray_(object->get(key));
    }

    Poco::JSON::Object::Ptr ReadObject_(const Poco::JSON::Object::Ptr& object, const std::string& key)
    {
        if(object.isNull() || !object->has(key))
            return nullptr;

        return AsObject_(object->get(key));
    }

    bool Exec_(Poco::Data::Session& session, const std::string& sql)
    {
        try
        {
            session << sql, Poco::Data::Keywords::now;
            return true;
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on Exec_(): " + error.displayText() + " [" + sql + "]");
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on Exec_(): " + std::string(error.what()) + " [" + sql + "]");
            return false;
        }
    }

    // Binds a nullable text parameter: an empty value must reach the driver as
    // NULL, because link_to and default_value are nullable columns of the metadata.
    struct TextParam
    {
        Poco::Nullable<std::string> value;
    };

    TextParam Text_(const std::string& value)
    {
        TextParam parameter;
        if(!value.empty())
            parameter.value = value;
        return parameter;
    }

    bool ExecParams_(Poco::Data::Session& session, const std::string& sql, std::vector<TextParam>& parameters)
    {
        try
        {
            Poco::Data::Statement statement(session);
            statement << sql;
            for(auto& parameter : parameters)
                statement , Poco::Data::Keywords::use(parameter.value);
            statement.execute();
            return true;
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on ExecParams_(): " + error.displayText() + " [" + sql + "]");
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on ExecParams_(): " + std::string(error.what()) + " [" + sql + "]");
            return false;
        }
    }

    bool ScalarExists_(Poco::Data::Session& session, const std::string& sql, std::vector<TextParam>& parameters)
    {
        try
        {
            Poco::Data::Statement statement(session);
            statement << sql;
            for(auto& parameter : parameters)
                statement , Poco::Data::Keywords::use(parameter.value);
            statement.execute();

            Poco::Data::RecordSet record_set(statement);
            return record_set.rowCount() > 0;
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on ScalarExists_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on ScalarExists_(): " + std::string(error.what()));
            return false;
        }
    }

    std::string EscapeSqlString_(const std::string& value)
    {
        std::string escaped;
        escaped.reserve(value.size());

        for(const char character : value)
        {
            if(character == '\'' || character == '\\')
                escaped.push_back('\\');

            escaped.push_back(character);
        }

        return escaped;
    }

    bool IsNumericColumnType_(const std::string& column_type)
    {
        return column_type == ColumnType::IntNumber || column_type == ColumnType::DecimalNumber;
    }

    // Same translation the column editor applies: the logical type decides the
    // physical type, the nullability, the default and the ON UPDATE clause.
    bool BuildColumnDefinition_(const std::string& column_type, bool required, const std::string& default_value, const std::string& multiple, std::string& definition)
    {
        std::string physical_type;
        std::string nullability = "NULL";
        std::string default_sql = "DEFAULT NULL";
        std::string on_update;

        if(column_type == ColumnType::Text || column_type == ColumnType::User || column_type == ColumnType::CurrentUser)
            physical_type = "VARCHAR(500)";
        else if(column_type == ColumnType::LongText || column_type == ColumnType::File || column_type == ColumnType::Image)
            physical_type = "TEXT";
        else if(column_type == ColumnType::IntNumber)
            physical_type = "INT";
        else if(column_type == ColumnType::DecimalNumber)
            physical_type = "DECIMAL(20, 5)";
        else if(column_type == ColumnType::Date)
            physical_type = "DATE";
        else if(column_type == ColumnType::Time)
            physical_type = "TIME";
        else if(column_type == ColumnType::Timestamp || column_type == ColumnType::CreatedDate || column_type == ColumnType::UpdatedDate)
            physical_type = "DATETIME";
        else if(column_type == ColumnType::Selection)
            physical_type = "VARCHAR(20)";
        else if(column_type == ColumnType::SimpleSelection)
            physical_type = (multiple == "1") ? "TEXT" : "VARCHAR(500)";
        else
            return false;

        // Auto-managed columns: the value is written by the database or by the
        // backend, so neither the default nor the required flag comes from the file.
        if(column_type == ColumnType::CreatedDate || column_type == ColumnType::UpdatedDate)
        {
            nullability = "NOT NULL";
            default_sql = "DEFAULT CURRENT_TIMESTAMP";
            if(column_type == ColumnType::UpdatedDate)
                on_update = "ON UPDATE CURRENT_TIMESTAMP";

            definition = physical_type + " " + nullability + " " + default_sql + " " + on_update;
            return true;
        }

        if(column_type == ColumnType::CurrentUser)
        {
            definition = physical_type + " NULL DEFAULT NULL";
            return true;
        }

        if(column_type == ColumnType::SimpleSelection)
        {
            nullability = required ? "NOT NULL" : "NULL";
            if(!default_value.empty())
                default_sql = "DEFAULT '" + EscapeSqlString_(default_value) + "'";
            else
                default_sql = "DEFAULT NULL";

            definition = physical_type + " " + nullability + " " + default_sql;
            return true;
        }

        if(required)
            nullability = "NOT NULL";

        if(!default_value.empty())
        {
            // A timestamp default is a literal date and time; CURRENT_TIMESTAMP is
            // an expression and stays bare, the same rule the column editor follows.
            if(column_type == ColumnType::Timestamp && default_value != "CURRENT_TIMESTAMP")
                default_sql = "DEFAULT '" + EscapeSqlString_(default_value) + "'";
            else if(physical_type == "TEXT")
                default_sql = "NULL DEFAULT NULL";
            else if(IsNumericColumnType_(column_type))
                default_sql = "DEFAULT " + default_value;
            else
                default_sql = "DEFAULT '" + EscapeSqlString_(default_value) + "'";
        }
        else
        {
            default_sql = (nullability == "NULL") ? "DEFAULT NULL" : "";
        }

        definition = physical_type + " " + nullability + " " + default_sql;
        return true;
    }
}

void Schema::ImportReport::Add_(
    const std::string& kind,
    const std::string& identifier,
    const std::string& name,
    const std::string& parent,
    const std::string& status,
    const std::string& message)
{
    ReportEntry entry;
    entry.kind = kind;
    entry.identifier = identifier;
    entry.name = name;
    entry.parent = parent;
    entry.status = status;
    entry.message = message;
    entries.push_back(std::move(entry));

    if(status == "created")
        created++;
    else if(status == "skipped")
        skipped++;
    else
        failed++;
}

Poco::JSON::Object::Ptr Schema::ImportReport::ToJson_() const
{
    Poco::JSON::Object::Ptr root = new Poco::JSON::Object();
    root->set("created", created);
    root->set("skipped", skipped);
    root->set("failed", failed);

    Poco::JSON::Array::Ptr array = new Poco::JSON::Array();

    for(const auto& entry : entries)
    {
        Poco::JSON::Object::Ptr entry_json = new Poco::JSON::Object();
        entry_json->set("kind", entry.kind);
        entry_json->set("identifier", entry.identifier);
        entry_json->set("name", entry.name);
        entry_json->set("parent", entry.parent);
        entry_json->set("status", entry.status);
        entry_json->set("message", entry.message);
        array->add(entry_json);
    }

    root->set("entries", array);
    return root;
}

SchemaImporter::SchemaImporter(const std::string& id_user) :
    id_user_(id_user)
{
}

bool SchemaImporter::IsValidIdentifier_(const std::string& identifier, std::size_t max_length)
{
    if(identifier.empty() || identifier.size() > max_length)
        return false;

    for(const char character : identifier)
    {
        if(std::isalnum(static_cast<unsigned char>(character)) == 0)
            return false;
    }

    return true;
}

bool SchemaImporter::Import_(const std::string& json_payload, Schema::ImportReport& report)
{
    error_.clear();
    error_code_.clear();

    // 1. Envelope: a malformed or unsupported file aborts before touching the DB
    Poco::JSON::Object::Ptr root;

    try
    {
        Poco::JSON::Parser parser;
        Poco::Dynamic::Var result = parser.parse(json_payload);
        root = AsObject_(result);
        if(root.isNull())
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on Import_(): the document is not a JSON object (detected type: "
                + std::string(result.type().name()) + ").");
            error_ = "The file does not contain a schema document.";
            error_code_ = ERR_SCHEMA_IMPORT_INVALID;
            return false;
        }
    }
    catch(Poco::Exception& exception)
    {
        error_ = "The file is not a valid JSON document.";
        error_code_ = ERR_SCHEMA_IMPORT_INVALID;
        StructBX::Tools::OutputLogger::Debug_(
            "Error on schema_importer.cpp on Import_(): " + exception.displayText());
        return false;
    }

    const std::string format_version = ReadString_(root, "format_version", "1");
    if(format_version != "1")
    {
        error_ = "The schema format version '" + format_version + "' is not supported.";
        error_code_ = ERR_SCHEMA_IMPORT_VERSION;
        return false;
    }

    auto database_json = ReadObject_(root, "database");
    const std::string database_identifier = ReadString_(database_json, "identifier");

    if(!IsValidIdentifier_(database_identifier, kMaxIdentifierLength))
    {
        error_ = "The database identifier of the file is not valid.";
        error_code_ = ERR_SCHEMA_IDENTIFIER_INVALID;
        return false;
    }

    auto tables_json = ReadArray_(root, "tables");

    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
    {
        error_ = "The metadata database is not available.";
        error_code_ = ERR_SCHEMA_IMPORT_FAIL;
        return false;
    }

    Poco::Data::Session& db = *session.get();

    // 2. The database row, its membership and the physical schema
    {
        std::vector<TextParam> parameters = { Text_(database_identifier) };
        const bool exists = ScalarExists_(
            db, "SELECT `identifier` FROM `databases` WHERE `identifier` = ?", parameters);

        if(exists)
        {
            report.Add_("database", database_identifier, ReadString_(database_json, "name"), "", "skipped", "Already exists.");
        }
        else
        {
            std::string name = ReadString_(database_json, "name");
            if(name.empty())
                name = database_identifier;

            std::vector<TextParam> insert = {
                Text_(database_identifier), Text_(name), Text_(ReadString_(database_json, "description"))
            };

            if(ExecParams_(
                db,
                "INSERT INTO `databases` (`identifier`, `name`, `description`, `state`) VALUES (?, ?, ?, 'active')",
                insert))
                report.Add_("database", database_identifier, name, "", "created", "");
            else
                report.Add_("database", database_identifier, name, "", "failed", "The database metadata could not be stored.");
        }

        // The importer keeps access to what it imports: without the membership
        // the new database would not appear in the selector of this user.
        std::vector<TextParam> membership = { Text_(id_user_), Text_(database_identifier) };
        if(!ScalarExists_(
            db,
            "SELECT `id` FROM `databases_users` WHERE `id_user` = ? AND `id_database` = ?",
            membership))
        {
            std::vector<TextParam> insert_membership = { Text_(id_user_), Text_(database_identifier) };
            ExecParams_(
                db,
                "INSERT INTO `databases_users` (`id_user`, `id_database`) VALUES (?, ?)",
                insert_membership);
        }

        if(!Exec_(
            db,
            "CREATE DATABASE IF NOT EXISTS `" + database_identifier + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
        {
            error_ = "The physical database could not be created.";
            error_code_ = ERR_SCHEMA_IMPORT_FAIL;
            report.Add_("database", database_identifier, "", "", "failed", error_);
            return false;
        }

        try
        {
            auto directory = StructBX::Tools::SettingsManager::GetSetting_(
                "directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
            directory += "/" + database_identifier;
            Poco::File file(directory);
            if(!file.exists())
                file.createDirectory();
        }
        catch(std::exception& exception)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_importer.cpp on Import_(): " + std::string(exception.what()));
        }
    }

    if(tables_json.isNull())
        return true;

    // The identifiers of the file are interpolated in DDL, so every one of them
    // is validated before it reaches a statement.
    std::vector<std::string> created_tables;
    std::vector<std::string> created_columns;

    // 3 & 4. Tables and columns: every column is added before any foreign key
    // exists, because the referenced table may still be missing.
    for(std::size_t table_index = 0; table_index < tables_json->size(); table_index++)
    {
        auto table_json = AsObject_(tables_json->get(table_index));
        if(table_json.isNull())
            continue;

        const std::string table_identifier = ReadString_(table_json, "identifier");

        if(!IsValidIdentifier_(table_identifier, kMaxIdentifierLength))
        {
            report.Add_("table", table_identifier, "", database_identifier, "failed", "Invalid table identifier.");
            continue;
        }

        const std::string table_name = ReadString_(table_json, "name");

        std::vector<TextParam> table_exists_params = { Text_(table_identifier), Text_(database_identifier) };
        const bool table_exists = ScalarExists_(
            db,
            "SELECT `identifier` FROM `tables` WHERE `identifier` = ? AND `id_database` = ?",
            table_exists_params);

        auto columns_json = ReadArray_(table_json, "columns");
        // The default column of the physical table is the display column of the
        // metadata; it is the only column that can be created with the table row.
        std::string display_column = ReadString_(table_json, "id_column_display");
        if(!IsValidIdentifier_(display_column, kMaxIdentifierLength))
            display_column.clear();

        if(table_exists)
        {
            report.Add_("table", table_identifier, table_name, database_identifier, "skipped", "Already exists.");
        }
        else
        {
            std::string state = ReadString_(table_json, "state", std::string(StructBX::Core::ResourceState::Active));
            if(!StructBX::Core::ResourceState::IsValid_(state))
                state = std::string(StructBX::Core::ResourceState::Active);

            std::string public_form = ReadString_(table_json, "public_form", "0");
            if(public_form.empty())
                public_form = "0";

            std::vector<TextParam> insert = {
                Text_(table_identifier)
                , Text_(table_name)
                , Text_(state)
                , Text_(public_form)
                , Text_(ReadString_(table_json, "description"))
                , Text_(database_identifier)
            };

            const bool inserted = ExecParams_(
                db,
                "INSERT INTO `tables` (`identifier`, `name`, `state`, `public_form`, `description`, `id_database`) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                insert);

            if(!inserted)
            {
                report.Add_("table", table_identifier, table_name, database_identifier, "failed", "The table metadata could not be stored.");
                continue;
            }

            // The physical table uses the same template the table editor creates,
            // with the display column already in place.
            const std::string display_sql = display_column.empty()
                ? std::string("_structbx_column_default VARCHAR(500) NULL, ")
                : (display_column + " VARCHAR(500) NULL, ");

            const std::string create_sql =
                "CREATE TABLE `" + database_identifier + "`.`" + table_identifier + "` ("
                "`id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY, "
                "`identifier` VARCHAR(20) NOT NULL UNIQUE, "
                + display_sql +
                "`_structbx_column_created_at` DATETIME DEFAULT CURRENT_TIMESTAMP, "
                "`_structbx_column_updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, "
                "`_structbx_column_user_owner` VARCHAR(20) NULL, "
                "`_structbx_column_colorHeader` VARCHAR(100) DEFAULT NULL, "
                "INDEX `_structbx_column_created_at` (`_structbx_column_created_at`) USING BTREE, "
                "INDEX `_structbx_column_updated_at` (`_structbx_column_updated_at`) USING BTREE, "
                "INDEX `_structbx_column_user_owner` (`_structbx_column_user_owner`) USING BTREE, "
                "INDEX `_structbx_column_colorHeader` (`_structbx_column_colorHeader`) USING BTREE"
                ")";

            if(!Exec_(db, create_sql))
            {
                std::vector<TextParam> cleanup = { Text_(table_identifier) };
                ExecParams_(db, "DELETE FROM `tables` WHERE `identifier` = ?", cleanup);
                report.Add_("table", table_identifier, table_name, database_identifier, "failed", "The physical table could not be created.");
                continue;
            }

            report.Add_("table", table_identifier, table_name, database_identifier, "created", "");
            created_tables.push_back(table_identifier);

            try
            {
                auto directory = StructBX::Tools::SettingsManager::GetSetting_(
                    "directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
                directory += "/" + database_identifier + "/" + table_identifier;
                Poco::File file(directory);
                if(!file.exists())
                    file.createDirectory();
            }
            catch(std::exception& exception)
            {
                StructBX::Tools::OutputLogger::Debug_(
                    "Error on schema_importer.cpp on Import_(): " + std::string(exception.what()));
            }
        }

        if(columns_json.isNull())
            continue;

        for(std::size_t column_index = 0; column_index < columns_json->size(); column_index++)
        {
            auto column_json = AsObject_(columns_json->get(column_index));
            if(column_json.isNull())
                continue;

            const std::string column_identifier = ReadString_(column_json, "identifier");

            if(!IsValidIdentifier_(column_identifier, kMaxIdentifierLength))
            {
                report.Add_("column", column_identifier, "", table_identifier, "failed", "Invalid column identifier.");
                continue;
            }

            const std::string column_name = ReadString_(column_json, "name");
            const std::string column_type = ReadString_(column_json, "column_type");
            const std::string multiple = ReadString_(column_json, "multiple", "0");
            const std::string default_value = ReadString_(column_json, "default_value");
            const bool required = ReadString_(column_json, "required", "0") == "1";

            std::vector<TextParam> column_exists_params = { Text_(column_identifier) };
            const bool column_exists = ScalarExists_(
                db,
                "SELECT `identifier` FROM `tables_columns` WHERE `identifier` = ?",
                column_exists_params);

            if(column_exists)
            {
                report.Add_("column", column_identifier, column_name, table_identifier, "skipped", "Already exists.");
                continue;
            }

            // The physical column is skipped when it is already there: the display
            // column is created together with the table itself.
            std::vector<TextParam> physical_params = {
                Text_(database_identifier), Text_(table_identifier), Text_(column_identifier)
            };
            const bool physical_exists = ScalarExists_(
                db,
                "SELECT `COLUMN_NAME` FROM `information_schema`.`columns` "
                "WHERE `TABLE_SCHEMA` = ? AND `TABLE_NAME` = ? AND `COLUMN_NAME` = ?",
                physical_params);

            if(physical_exists)
            {
                report.Add_("column", column_identifier, column_name, table_identifier, "skipped", "The physical column already exists.");
                continue;
            }

            std::string definition;
            if(!BuildColumnDefinition_(column_type, required, default_value, multiple, definition))
            {
                report.Add_("column", column_identifier, column_name, table_identifier, "failed", "Unknown column type '" + column_type + "'.");
                continue;
            }

            if(!Exec_(
                db,
                "ALTER TABLE `" + database_identifier + "`.`" + table_identifier + "` ADD `" + column_identifier + "` " + definition))
            {
                report.Add_("column", column_identifier, column_name, table_identifier, "failed", "The physical column could not be created.");
                continue;
            }

            std::string position = ReadString_(column_json, "position", "1");
            if(position.empty())
                position = "1";

            std::vector<TextParam> insert = {
                Text_(column_identifier)
                , Text_(column_name)
                , Text_(column_type)
                , Text_(position)
                , Text_(required ? "1" : "0")
                , Text_(default_value)
                , Text_(ReadString_(column_json, "link_to"))
                , Text_(ReadString_(column_json, "description"))
                , Text_(table_identifier)
                , Text_(multiple)
            };

            if(!ExecParams_(
                db,
                "INSERT INTO `tables_columns` "
                "(`identifier`, `name`, `column_type`, `position`, `required`, `default_value`, `link_to`, "
                "`description`, `id_table`, `multiple`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                insert))
            {
                Exec_(db, "ALTER TABLE `" + database_identifier + "`.`" + table_identifier + "` DROP `" + column_identifier + "`");
                report.Add_("column", column_identifier, column_name, table_identifier, "failed", "The column metadata could not be stored.");
                continue;
            }

            report.Add_("column", column_identifier, column_name, table_identifier, "created", "");
            created_columns.push_back(column_identifier);

            // Options of a simple-selection column live in the metadata
            auto options_json = ReadArray_(column_json, "options");
            if(!options_json.isNull())
            {
                for(std::size_t option_index = 0; option_index < options_json->size(); option_index++)
                {
                    auto option_json = AsObject_(options_json->get(option_index));
                    if(option_json.isNull())
                        continue;

                    std::string option_position = ReadString_(option_json, "position", "1");
                    if(option_position.empty())
                        option_position = "1";

                    std::vector<TextParam> option_insert = {
                        Text_(column_identifier)
                        , Text_(ReadString_(option_json, "value"))
                        , Text_(option_position)
                    };

                    ExecParams_(
                        db,
                        "INSERT INTO `tables_columns_options` (`id_column`, `value`, `position`) VALUES (?, ?, ?)",
                        option_insert);
                }
            }
        }

        // 6. Views and their children. They are resolved by identifier, never by
        // the autoincremental id or the position of the origin instance.
        auto views_json = ReadArray_(table_json, "views");
        if(views_json.isNull())
            continue;

        for(std::size_t view_index = 0; view_index < views_json->size(); view_index++)
        {
            auto view_json = AsObject_(views_json->get(view_index));
            if(view_json.isNull())
                continue;

            const std::string view_identifier = ReadString_(view_json, "identifier");

            if(!IsValidIdentifier_(view_identifier, kMaxIdentifierLength))
            {
                report.Add_("view", view_identifier, "", table_identifier, "failed", "Invalid view identifier.");
                continue;
            }

            const std::string view_name = ReadString_(view_json, "name", "Default");

            std::vector<TextParam> view_exists_params = { Text_(view_identifier) };
            if(ScalarExists_(db, "SELECT `identifier` FROM `views` WHERE `identifier` = ?", view_exists_params))
            {
                report.Add_("view", view_identifier, view_name, table_identifier, "skipped", "Already exists.");
            }
            else
            {
                std::vector<TextParam> insert = {
                    Text_(view_identifier), Text_(view_name), Text_(table_identifier)
                };

                if(ExecParams_(
                    db,
                    "INSERT INTO `views` (`identifier`, `name`, `id_table`) VALUES (?, ?, ?)",
                    insert))
                    report.Add_("view", view_identifier, view_name, table_identifier, "created", "");
                else
                    report.Add_("view", view_identifier, view_name, table_identifier, "failed", "The view metadata could not be stored.");
            }

            // View columns: the pair (id_view, id_column) is the key
            auto view_columns_json = ReadArray_(view_json, "columns");
            if(!view_columns_json.isNull())
            {
                for(std::size_t child_index = 0; child_index < view_columns_json->size(); child_index++)
                {
                    auto child_json = AsObject_(view_columns_json->get(child_index));
                    if(child_json.isNull())
                        continue;

                    const std::string column_identifier = ReadString_(child_json, "id_column");

                    if(!IsValidIdentifier_(column_identifier, kMaxIdentifierLength))
                        continue;

                    std::vector<TextParam> pair = { Text_(view_identifier), Text_(column_identifier) };
                    if(ScalarExists_(
                        db,
                        "SELECT `id` FROM `views_columns` WHERE `id_view` = ? AND `id_column` = ?",
                        pair))
                        continue;

                    std::string position = ReadString_(child_json, "position", "1");
                    if(position.empty())
                        position = "1";

                    std::vector<TextParam> insert = {
                        Text_(view_identifier)
                        , Text_(column_identifier)
                        , Text_(position)
                        , Text_(ReadString_(child_json, "visible"))
                    };

                    ExecParams_(
                        db,
                        "INSERT INTO `views_columns` (`id_view`, `id_column`, `position`, `visible`) VALUES (?, ?, ?, ?)",
                        insert);
                }
            }

            // View filters
            auto filters_json = ReadArray_(view_json, "filters");
            if(!filters_json.isNull())
            {
                for(std::size_t child_index = 0; child_index < filters_json->size(); child_index++)
                {
                    auto child_json = AsObject_(filters_json->get(child_index));
                    if(child_json.isNull())
                        continue;

                    std::string filter_identifier = ReadString_(child_json, "identifier");

                    if(!IsValidIdentifier_(filter_identifier, kMaxIdentifierLength))
                        filter_identifier = StructBX::Tools::RandomGenerator().GenerateAlphanumericID_(kMaxIdentifierLength);

                    std::vector<TextParam> filter_exists = { Text_(filter_identifier) };
                    if(ScalarExists_(db, "SELECT `identifier` FROM `views_filters` WHERE `identifier` = ?", filter_exists))
                    {
                        report.Add_("filter", filter_identifier, "", view_identifier, "skipped", "Already exists.");
                        continue;
                    }

                    const std::string column_identifier = ReadString_(child_json, "id_column");
                    if(!IsValidIdentifier_(column_identifier, kMaxIdentifierLength))
                    {
                        report.Add_("filter", filter_identifier, "", view_identifier, "failed", "Invalid column identifier.");
                        continue;
                    }

                    std::vector<TextParam> insert = {
                        Text_(filter_identifier)
                        , Text_(view_identifier)
                        , Text_(column_identifier)
                        , Text_(ReadString_(child_json, "op", "="))
                        , Text_(ReadString_(child_json, "value"))
                        , Text_(ReadString_(child_json, "position"))
                        , Text_(ReadString_(child_json, "is_active", "0"))
                    };

                    if(ExecParams_(
                        db,
                        "INSERT INTO `views_filters` (`identifier`, `id_view`, `id_column`, `op`, `value`, `position`, `is_active`) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?)",
                        insert))
                        report.Add_("filter", filter_identifier, "", view_identifier, "created", "");
                    else
                        report.Add_("filter", filter_identifier, "", view_identifier, "failed", "The filter metadata could not be stored.");
                }
            }

            // View sorts
            auto sorts_json = ReadArray_(view_json, "sorts");
            if(!sorts_json.isNull())
            {
                for(std::size_t child_index = 0; child_index < sorts_json->size(); child_index++)
                {
                    auto child_json = AsObject_(sorts_json->get(child_index));
                    if(child_json.isNull())
                        continue;

                    std::string sort_identifier = ReadString_(child_json, "identifier");

                    if(!IsValidIdentifier_(sort_identifier, kMaxIdentifierLength))
                        sort_identifier = StructBX::Tools::RandomGenerator().GenerateAlphanumericID_(kMaxIdentifierLength);

                    std::vector<TextParam> sort_exists = { Text_(sort_identifier) };
                    if(ScalarExists_(db, "SELECT `identifier` FROM `views_sorts` WHERE `identifier` = ?", sort_exists))
                    {
                        report.Add_("sort", sort_identifier, "", view_identifier, "skipped", "Already exists.");
                        continue;
                    }

                    const std::string column_identifier = ReadString_(child_json, "id_column");
                    if(!IsValidIdentifier_(column_identifier, kMaxIdentifierLength))
                    {
                        report.Add_("sort", sort_identifier, "", view_identifier, "failed", "Invalid column identifier.");
                        continue;
                    }

                    std::vector<TextParam> insert = {
                        Text_(sort_identifier)
                        , Text_(view_identifier)
                        , Text_(column_identifier)
                        , Text_(ReadString_(child_json, "sort", "ASC"))
                        , Text_(ReadString_(child_json, "position", "1"))
                        , Text_(ReadString_(child_json, "is_active", "0"))
                    };

                    if(ExecParams_(
                        db,
                        "INSERT INTO `views_sorts` (`identifier`, `id_view`, `id_column`, `sort`, `position`, `is_active`) "
                        "VALUES (?, ?, ?, ?, ?, ?)",
                        insert))
                        report.Add_("sort", sort_identifier, "", view_identifier, "created", "");
                    else
                        report.Add_("sort", sort_identifier, "", view_identifier, "failed", "The sort metadata could not be stored.");
                }
            }
        }
    }

    // 5. Closing pass: the references between tables. A foreign key can only be
    // added once its target exists, and the drag order of a graph is arbitrary,
    // so nothing here depends on the order of the file.
    for(std::size_t table_index = 0; tables_json->size() > table_index; table_index++)
    {
        auto table_json = AsObject_(tables_json->get(table_index));
        if(table_json.isNull())
            continue;

        const std::string table_identifier = ReadString_(table_json, "identifier");
        if(!IsValidIdentifier_(table_identifier, kMaxIdentifierLength))
            continue;

        // A table that was already there keeps its own display column and view.
        if(std::find(created_tables.begin(), created_tables.end(), table_identifier) == created_tables.end())
            continue;

        const std::string display_column = ReadString_(table_json, "id_column_display");
        if(IsValidIdentifier_(display_column, kMaxIdentifierLength) && !display_column.empty())
        {
            std::vector<TextParam> assign = {
                Text_(display_column), Text_(table_identifier)
            };
            ExecParams_(
                db,
                "UPDATE `tables` SET `id_column_display` = ? WHERE `identifier` = ? AND (`id_column_display` IS NULL OR `id_column_display` = '')",
                assign);
        }

        const std::string default_view = ReadString_(table_json, "id_view_default");
        if(IsValidIdentifier_(default_view, kMaxIdentifierLength) && !default_view.empty())
        {
            std::vector<TextParam> assign = {
                Text_(default_view), Text_(table_identifier)
            };
            ExecParams_(
                db,
                "UPDATE `tables` SET `id_view_default` = ? WHERE `identifier` = ? AND (`id_view_default` IS NULL OR `id_view_default` = '')",
                assign);
        }

        // The link_to column is a real foreign key against the identifier of the
        // target table, so it is added only when the constraint does not exist.
        auto columns_json = ReadArray_(table_json, "columns");
        if(columns_json.isNull())
            continue;

        for(std::size_t column_index = 0; columns_json->size() > column_index; column_index++)
        {
            auto column_json = AsObject_(columns_json->get(column_index));
            if(column_json.isNull())
                continue;

            const std::string column_identifier = ReadString_(column_json, "identifier");
            const std::string link_to = ReadString_(column_json, "link_to");

            if(!IsValidIdentifier_(column_identifier, kMaxIdentifierLength))
                continue;
            if(!IsValidIdentifier_(link_to, kMaxIdentifierLength))
                continue;

            std::vector<TextParam> key_params = {
                Text_(database_identifier), Text_(table_identifier), Text_(column_identifier)
            };
            if(ScalarExists_(
                db,
                "SELECT `CONSTRAINT_NAME` FROM `information_schema`.`KEY_COLUMN_USAGE` "
                "WHERE `TABLE_SCHEMA` = ? AND `TABLE_NAME` = ? AND `COLUMN_NAME` = ? "
                "AND `REFERENCED_TABLE_NAME` IS NOT NULL",
                key_params))
                continue;

            const std::string constraint = "FK_" + table_identifier + "_" + column_identifier;
            Exec_(
                db,
                "ALTER TABLE `" + database_identifier + "`.`" + table_identifier + "` "
                "ADD CONSTRAINT `" + constraint + "` FOREIGN KEY (`" + column_identifier + "`) "
                "REFERENCES `tables` (`" + link_to + "`) ON DELETE SET NULL ON UPDATE CASCADE");
        }
    }

    // 7. The importer grants itself full permissions over the tables it created:
    // without them the imported tables stay invisible to every user.
    for(const auto& table_identifier : created_tables)
    {
        std::vector<TextParam> permission = { Text_(id_user_), Text_(table_identifier) };
        if(ScalarExists_(
            db,
            "SELECT `identifier` FROM `tables_permissions` WHERE `id_user` = ? AND `id_table` = ?",
            permission))
            continue;

        std::vector<TextParam> insert = {
            Text_(StructBX::Tools::RandomGenerator().GenerateAlphanumericID_(kMaxIdentifierLength))
            , Text_(id_user_)
            , Text_(table_identifier)
        };

        ExecParams_(
            db,
            "INSERT INTO `tables_permissions` (`identifier`, `read`, `add`, `modify`, `delete`, `id_user`, `id_table`) "
            "VALUES (?, 1, 1, 1, 1, ?, ?)",
            insert);
    }

    return true;
}
