
#include "query/database_transfer_exporter.h"

#include <algorithm>
#include <cctype>
#include <exception>
#include <fstream>
#include <functional>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#include <Poco/Data/RecordSet.h>
#include <Poco/Data/Statement.h>
#include <Poco/DateTime.h>
#include <Poco/DateTimeFormat.h>
#include <Poco/DateTimeFormatter.h>
#include <Poco/DateTimeParser.h>
#include <Poco/Dynamic/Var.h>
#include <Poco/Exception.h>
#include <Poco/File.h>
#include <Poco/JSON/Array.h>
#include <Poco/JSON/Object.h>
#include <Poco/JSON/Stringifier.h>
#include <Poco/Nullable.h>
#include <Poco/Path.h>

#include "controllers/tables/column_types.h"
#include "core/error_codes.h"
#include "query/database_manager.h"
#include "query/schema_serializer.h"
#include "query/transfer_bundle.h"
#include "tools/output_logger.h"
#include "tools/settings_manager.h"

#include "structbxConfig.h"

using namespace StructBX::Query;
using namespace StructBX::Controllers::Tables;

namespace
{
    // A NULL database value and an empty string are different data. The select
    // helper carries both as text, so NULL is marked with a sentinel that no
    // MySQL text column value can collide with in practice.
    const std::string kNullSentinel = "\x1eNULL\x1e";

    struct NullText
    {
        Poco::Nullable<std::string> value;
    };

    NullText Text_(const std::string& value)
    {
        NullText parameter;
        if(!value.empty())
            parameter.value = value;
        return parameter;
    }

    // Poco serializes a DateTime as ISO8601 ('2026-11-30T19:44:32Z'), which MySQL
    // rejects as a temporal literal. The exporter formats temporal columns in the
    // SELECT, so this is only a safety net for a value that reaches the writer
    // without going through that expression.
    std::string VarText_(const Poco::Dynamic::Var& value)
    {
        if(value.isEmpty())
            return kNullSentinel;

        if(value.isDate() || value.isDateTime())
        {
            try
            {
                Poco::DateTime date;
                int timezone_difference = 0;
                if(Poco::DateTimeParser::tryParse(
                    Poco::DateTimeFormat::ISO8601_FORMAT,
                    value.toString(),
                    date,
                    timezone_difference))
                {
                    const std::string sortable =
                        Poco::DateTimeFormatter::format(date, Poco::DateTimeFormat::SORTABLE_FORMAT);
                    if(!sortable.empty())
                        return sortable;
                }
            }
            catch(std::exception&)
            {
            }
        }

        try
        {
            return value.convert<std::string>();
        }
        catch(std::exception&)
        {
            return kNullSentinel;
        }
    }

    bool RunSelect_(
        Poco::Data::Session& session,
        const std::string& sql,
        std::vector<NullText>& parameters,
        std::vector<std::vector<std::string>>& rows,
        std::vector<std::string>& column_names)
    {
        rows.clear();
        column_names.clear();

        try
        {
            Poco::Data::Statement statement(session);
            statement << sql;
            for(auto& parameter : parameters)
                statement , Poco::Data::Keywords::use(parameter.value);
            statement.execute();

            Poco::Data::RecordSet record_set(statement);
            const std::size_t columns = record_set.columnCount();
            for(std::size_t index = 0; index < columns; index++)
                column_names.push_back(record_set.columnName(static_cast<Poco::UInt32>(index)));

            for(auto it = record_set.begin(); it != record_set.end(); ++it)
            {
                std::vector<std::string> row;
                row.reserve(columns);
                for(std::size_t index = 0; index < columns; index++)
                    row.push_back(VarText_((*it).get(static_cast<Poco::UInt32>(index))));
                rows.push_back(std::move(row));
            }

            return true;
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Warning_(
                "Error on database_transfer_exporter.cpp on RunSelect_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Warning_(
                "Error on database_transfer_exporter.cpp on RunSelect_(): " + std::string(error.what()));
            return false;
        }
    }

    bool ScalarExists_(
        Poco::Data::Session& session,
        const std::string& sql,
        std::vector<NullText>& parameters)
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
                "Error on database_transfer_exporter.cpp on ScalarExists_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on database_transfer_exporter.cpp on ScalarExists_(): " + std::string(error.what()));
            return false;
        }
    }
}

DatabaseTransferExporter::DatabaseTransferExporter(const std::string& id_user) :
    id_user_(id_user)
{
}

bool DatabaseTransferExporter::Export_(const std::string& database_identifier, std::string& bundle_path)
{
    error_.clear();
    error_code_.clear();
    bundle_path.clear();

    bool member = false;
    if(!VerifyMembership_(database_identifier, member))
    {
        error_ = "The database metadata could not be read.";
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }
    if(!member)
    {
        error_ = "The user does not have access to this database.";
        error_code_ = ERR_TRANSFER_NO_ACCESS;
        return false;
    }

    StructBX::Query::SchemaSerializer serializer;
    if(!serializer.Export_(database_identifier))
    {
        error_ = serializer.get_error();
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    std::ostringstream schema_stream;
    serializer.ToJson_()->stringify(schema_stream, 2);
    schema_json_ = schema_stream.str();

    std::vector<Table> tables;
    if(!ReadTables_(database_identifier, tables))
    {
        error_ = "The tables of the database could not be read.";
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    TopologicalSort_(tables);

    const std::string temp_dir = StructBX::Tools::SettingsManager::GetSetting_("directory_for_temp_files", "/tmp");
    const std::string stage_dir = temp_dir + "/structbx-export-" + database_identifier;
    const std::string bundle_path_local = temp_dir + "/" + database_identifier + ".structbx";

    Poco::File stage_file(stage_dir);
    try
    {
        stage_file.createDirectories();
    }
    catch(std::exception& exception)
    {
        error_ = "The export staging directory could not be created: " + std::string(exception.what());
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    std::vector<ExportedTable> exported_tables;

    for(const auto& table : tables)
    {
        ExportedTable exported;
        exported.table = table;
        exported.ndjson_path = stage_dir + "/" + table.identifier + ".ndjson";

        if(!ExportTableRows_(database_identifier, exported.table, exported.ndjson_path))
        {
            error_ = "The rows of the table '" + table.identifier + "' could not be exported.";
            error_code_ = ERR_TRANSFER_EXPORT_FAIL;
            return false;
        }

        if(!CollectFiles_(database_identifier, table, exported))
        {
            error_ = "The files of the table '" + table.identifier + "' could not be collected.";
            error_code_ = ERR_TRANSFER_EXPORT_FAIL;
            return false;
        }

        exported_tables.push_back(std::move(exported));
    }

    std::string manifest;
    if(!WriteManifest_(database_identifier, exported_tables, manifest))
    {
        error_ = "The manifest could not be created.";
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    const std::uint64_t max_bytes = static_cast<std::uint64_t>(
        StructBX::Tools::SettingsManager::GetSetting_("transfer_max_upload_mb", 50)) * 1000000;
    TransferBundleWriter writer(bundle_path_local, max_bytes);
    if(!writer.Open_())
    {
        error_ = writer.get_error();
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    if(!writer.AddBytes_("manifest.json", manifest)
        || !writer.AddBytes_("schema.json", schema_json_))
    {
        error_ = writer.get_error();
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    for(const auto& exported : exported_tables)
    {
        if(exported.table.rows == 0)
            continue;

        if(!writer.AddFile_("data/" + exported.table.identifier + ".ndjson", exported.ndjson_path))
        {
            error_ = writer.get_error();
            error_code_ = ERR_TRANSFER_EXPORT_FAIL;
            return false;
        }
    }

    for(const auto& exported : exported_tables)
    {
        for(const auto& file : exported.files)
        {
            if(!writer.AddFile_(file.first, file.second))
            {
                error_ = writer.get_error();
                error_code_ = ERR_TRANSFER_EXPORT_FAIL;
                return false;
            }
        }
    }

    if(!writer.End_())
    {
        error_ = writer.get_error();
        error_code_ = ERR_TRANSFER_EXPORT_FAIL;
        return false;
    }

    // The staging directory is no longer needed after the archive is complete.
    try
    {
        stage_file.remove(true);
    }
    catch(std::exception&)
    {
    }

    bundle_path = bundle_path_local;
    return true;
}

bool DatabaseTransferExporter::VerifyMembership_(const std::string& database_identifier, bool& member)
{
    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
        return false;

    std::vector<NullText> parameters = { Text_(id_user_), Text_(database_identifier) };
    member = ScalarExists_(
        *session.get(),
        "SELECT `id` FROM `databases_users` WHERE `id_user` = ? AND `id_database` = ?",
        parameters);
    return true;
}

bool DatabaseTransferExporter::ReadTables_(const std::string& database_identifier, std::vector<Table>& tables)
{
    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
        return false;

    Poco::Data::Session& db = *session.get();

    std::vector<NullText> table_parameters = { Text_(database_identifier) };
    std::vector<std::vector<std::string>> table_rows;
    std::vector<std::string> table_columns;
    if(!RunSelect_(
        db,
        "SELECT `identifier` FROM `tables` WHERE `id_database` = ? ORDER BY `id` ASC",
        table_parameters,
        table_rows,
        table_columns))
        return false;

    for(const auto& row : table_rows)
    {
        Table table;
        table.identifier = row[0];

        std::vector<NullText> column_parameters = { Text_(table.identifier) };
        std::vector<std::vector<std::string>> column_rows;
        std::vector<std::string> column_names;
        if(!RunSelect_(
            db,
            "SELECT `identifier`, `column_type`, `link_to` FROM `tables_columns` WHERE `id_table` = ? ORDER BY `id` ASC",
            column_parameters,
            column_rows,
            column_names))
            return false;

        for(const auto& column_row : column_rows)
        {
            Column column;
            column.identifier = column_row[0];
            column.column_type = column_row[1];
            column.link_to = (column_row.size() > 2 && column_row[2] != kNullSentinel) ? column_row[2] : "";
            column.is_file = (column.column_type == std::string(ColumnType::File) || column.column_type == std::string(ColumnType::Image));
            table.columns.push_back(std::move(column));
        }

        tables.push_back(std::move(table));
    }

    return true;
}

bool DatabaseTransferExporter::TopologicalSort_(std::vector<Table>& tables)
{
    // Order the tables so a referenced table is exported before its dependants.
    // link_to may point outside this database; those edges are ignored because the
    // importer resolves them against the instance anyway. Kahn's algorithm keeps
    // the original metadata order for unrelated tables.
    const std::size_t size = tables.size();
    if(size < 2)
        return true;

    std::map<std::string, std::size_t> index;
    for(std::size_t i = 0; i < size; i++)
        index[tables[i].identifier] = i;

    std::vector<std::vector<std::size_t>> dependants(size);
    std::vector<std::size_t> in_degree(size, 0);

    for(std::size_t i = 0; i < size; i++)
    {
        for(const auto& column : tables[i].columns)
        {
            auto found = index.find(column.link_to);
            if(found == index.end() || found->second == i)
                continue;

            // table[i] depends on table[found]
            dependants[found->second].push_back(i);
            in_degree[i]++;
        }
    }

    std::vector<std::size_t> ready;
    for(std::size_t i = 0; i < size; i++)
    {
        if(in_degree[i] == 0)
            ready.push_back(i);
    }

    std::vector<Table> sorted;
    sorted.reserve(size);

    while(!ready.empty())
    {
        const std::size_t current = ready.back();
        ready.pop_back();
        sorted.push_back(std::move(tables[current]));

        for(const std::size_t dependant : dependants[current])
        {
            in_degree[dependant]--;
            if(in_degree[dependant] == 0)
                ready.push_back(dependant);
        }
    }

    // A cycle between selection columns is malformed metadata; keep the original
    // order for the tables that could not be placed, the importer still applies
    // foreign keys in a closing pass.
    if(sorted.size() == size)
        tables = std::move(sorted);

    return true;
}

// MySQL renders a DATETIME as ISO8601 text when Poco converts it to a string, and
// then rejects that same text as a temporal literal when the importer binds it
// back. Formatting the temporal columns in the SELECT avoids the round trip, and
// the alias keeps the column name so the NDJSON keys of the transfer do not change.
std::string DatabaseTransferExporter::SelectExpression_(const Column& column)
{
    const std::string identifier = "`" + column.identifier + "`";

    if(column.column_type == ColumnType::Date)
        return "DATE_FORMAT(" + identifier + ", '%Y-%m-%d') AS " + identifier;

    if(column.column_type == ColumnType::Time)
        return "DATE_FORMAT(" + identifier + ", '%H:%i:%s') AS " + identifier;

    if(
        column.column_type == ColumnType::Timestamp
        || column.column_type == ColumnType::CreatedDate
        || column.column_type == ColumnType::UpdatedDate
    )
        return "DATE_FORMAT(" + identifier + ", '%Y-%m-%d %H:%i:%s') AS " + identifier;

    return identifier;
}

bool DatabaseTransferExporter::ExportTableRows_(const std::string& database_identifier, Table& table, const std::string& ndjson_path)
{
    if(table.columns.empty())
    {
        table.rows = 0;
        return true;
    }

    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
        return false;

    Poco::Data::Session& db = *session.get();

    std::string select_columns;
    for(const auto& column : table.columns)
    {
        if(!select_columns.empty())
            select_columns += ", ";
        select_columns += SelectExpression_(column);
    }

    std::ofstream output(ndjson_path, std::ios::binary | std::ios::trunc);
    if(!output.is_open())
        return false;

    const std::size_t chunk_rows = static_cast<std::size_t>(
        StructBX::Tools::SettingsManager::GetSetting_("transfer_chunk_rows", 2000));

    std::string cursor;
    std::uint64_t total_rows = 0;

    while(true)
    {
        std::string sql =
            "SELECT `identifier`, " + select_columns + " FROM `" + database_identifier + "`.`" + table.identifier + "` ";
        if(!cursor.empty())
            sql += "WHERE `identifier` > ? ";
        sql += "ORDER BY `identifier` ASC LIMIT " + std::to_string(chunk_rows);

        std::vector<NullText> parameters;
        if(!cursor.empty())
            parameters.push_back(Text_(cursor));

        std::vector<std::vector<std::string>> rows;
        std::vector<std::string> column_names;
        if(!RunSelect_(db, sql, parameters, rows, column_names))
        {
            output.close();
            return false;
        }

        if(rows.empty())
            break;

        for(const auto& row : rows)
        {
            Poco::JSON::Object::Ptr object = new Poco::JSON::Object();
            for(std::size_t index = 0; index < column_names.size(); index++)
            {
                // NULL and an empty string are distinct data; the sentinel is
                // emitted back as null and everything else travels as UTF-8 text.
                if(row[index] == kNullSentinel)
                    object->set(column_names[index], Poco::Dynamic::Var());
                else
                    object->set(column_names[index], row[index]);
            }

            std::ostringstream object_stream;
            Poco::JSON::Stringifier::stringify(Poco::Dynamic::Var(object), object_stream);
            output << object_stream.str() << "\n";
            total_rows++;

            cursor = row[0];
        }

        if(rows.size() < chunk_rows)
            break;
    }

    output.close();
    table.rows = total_rows;
    return true;
}

bool DatabaseTransferExporter::CollectFiles_(const std::string& database_identifier, const Table& table, ExportedTable& exported)
{
    const std::string files_dir = StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded")
        + "/" + database_identifier + "/" + table.identifier;

    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
        return false;

    Poco::Data::Session& db = *session.get();

    for(const auto& column : table.columns)
    {
        if(!column.is_file)
            continue;

        std::string sql =
            "SELECT `" + column.identifier + "` FROM `" + database_identifier + "`.`" + table.identifier + "` "
            "WHERE `" + column.identifier + "` IS NOT NULL AND `" + column.identifier + "` <> ''";

        std::vector<NullText> empty;
        std::vector<std::vector<std::string>> rows;
        std::vector<std::string> column_names;
        if(!RunSelect_(db, sql, empty, rows, column_names))
            return false;

        for(const auto& row : rows)
        {
            const std::string filename = row.empty() ? "" : row[0];
            if(filename.empty())
                continue;

            const std::string source = files_dir + "/" + filename;
            Poco::File source_file(source);
            if(!source_file.exists() || !source_file.isFile())
                continue;

            exported.files.emplace_back(
                "files/" + database_identifier + "/" + table.identifier + "/" + filename,
                source);
        }
    }

    return true;
}

bool DatabaseTransferExporter::WriteManifest_(const std::string& database_identifier, const std::vector<ExportedTable>& tables, std::string& manifest)
{
    Poco::JSON::Object::Ptr root = new Poco::JSON::Object();
    root->set("format", "structbx-transfer");
    root->set("format_version", 1);
    root->set("database_identifier", database_identifier);
    root->set("structbx_version", std::string(STRUCTBX_VERSION));

    Poco::JSON::Array::Ptr array = new Poco::JSON::Array();
    for(const auto& exported : tables)
    {
        Poco::JSON::Object::Ptr entry = new Poco::JSON::Object();
        entry->set("table", exported.table.identifier);
        entry->set("rows", static_cast<Poco::UInt64>(exported.table.rows));
        array->add(entry);
    }
    root->set("tables", array);

    std::ostringstream stream;
    root->stringify(stream, 2);
    manifest = stream.str();
    return true;
}
