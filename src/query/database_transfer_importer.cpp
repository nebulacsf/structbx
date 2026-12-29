

#include "query/database_transfer_importer.h"

#include <algorithm>
#include <cctype>
#include <exception>
#include <fstream>
#include <map>
#include <set>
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
#include <Poco/JSON/Parser.h>
#include <Poco/Nullable.h>
#include <Poco/Path.h>
#include <Poco/Random.h>
#include <Poco/Timestamp.h>

#include "controllers/tables/column_types.h"
#include "core/error_codes.h"
#include "query/database_manager.h"
#include "query/schema_identity_resolver.h"
#include "query/transfer_bundle.h"
#include "tools/output_logger.h"
#include "tools/settings_manager.h"

using namespace StructBX::Query;
using namespace StructBX::Controllers::Tables;

namespace
{
    const std::size_t kIdentifierLength = 20;

    // Removes the staging directory of an import on every exit path, so a failed
    // transfer cannot leave NDJSON or file copies behind in the temp directory.
    struct StagingGuard
    {
        std::string* path = nullptr;

        ~StagingGuard()
        {
            if(path == nullptr || path->empty())
                return;

            try
            {
                Poco::File directory(*path);
                if(directory.exists())
                    directory.remove(true);
            }
            catch(std::exception& exception)
            {
                StructBX::Tools::OutputLogger::Debug_(
                    "Error on database_transfer_importer.cpp on StagingGuard: " + std::string(exception.what()));
            }
        }
    };

    std::string UniqueStagingName_()
    {
        Poco::Timestamp now;
        Poco::Random random;
        random.seed();

        return "structbx-import-"
            + std::to_string(now.epochMicroseconds())
            + "-"
            + std::to_string(random.next(1000000));
    }

    const char* ErrorCodeFor_(StructBX::Query::TransferBundleReader::ErrorKind kind)
    {
        switch(kind)
        {
            case StructBX::Query::TransferBundleReader::ErrorKind::kOpenFailed:
            case StructBX::Query::TransferBundleReader::ErrorKind::kReadFailed:
                return ERR_TRANSFER_ARCHIVE_UNREADABLE;
            case StructBX::Query::TransferBundleReader::ErrorKind::kUnsafeName:
                return ERR_TRANSFER_ENTRY_UNSAFE;
            case StructBX::Query::TransferBundleReader::ErrorKind::kTooLarge:
                return ERR_TRANSFER_ARCHIVE_TOO_LARGE;
            case StructBX::Query::TransferBundleReader::ErrorKind::kEntryIncomplete:
                return ERR_TRANSFER_ARCHIVE_INCOMPLETE;
            case StructBX::Query::TransferBundleReader::ErrorKind::kExtractFailed:
                return ERR_TRANSFER_ENTRY_EXTRACT_FAIL;
            default:
                return ERR_TRANSFER_BUNDLE_INVALID;
        }
    }

    // Same shape as the schema importer: a parsed JSON object lives inside the Var
    // as a JSON::Object::Ptr, so isStruct() is not a reliable type test.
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

    struct NullText
    {
        Poco::Nullable<std::string> value;
    };

    bool IsTemporalColumnType_(const std::string& column_type)
    {
        return column_type == ColumnType::Date
            || column_type == ColumnType::Time
            || column_type == ColumnType::Timestamp
            || column_type == ColumnType::CreatedDate
            || column_type == ColumnType::UpdatedDate;
    }

    bool IsDigits_(const std::string& value, std::size_t offset, std::size_t count)
    {
        if(value.size() < offset + count)
            return false;

        for(std::size_t index = offset; index < offset + count; index++)
        {
            if(!std::isdigit(static_cast<unsigned char>(value[index])))
                return false;
        }
        return true;
    }

    // Poco serializes a DateTime as ISO8601 text ('2026-11-30T19:44:32Z') and that
    // is also what a bundle exported before the temporal columns were formatted in
    // the SELECT carries. MySQL rejects it as a literal, so it is reduced to the
    // canonical 'YYYY-MM-DD HH:MM:SS' before it reaches the statement.
    std::string NormalizeTemporal_(const std::string& value)
    {
        if(
            value.size() < 19
            || value[4] != '-' || value[7] != '-' || value[10] != 'T'
            || value[13] != ':' || value[16] != ':'
            || !IsDigits_(value, 0, 4) || !IsDigits_(value, 5, 2) || !IsDigits_(value, 8, 2)
            || !IsDigits_(value, 11, 2) || !IsDigits_(value, 14, 2) || !IsDigits_(value, 17, 2)
        )
            return value;

        Poco::DateTime date;
        int timezone_difference = 0;
        try
        {
            if(!Poco::DateTimeParser::tryParse(
                Poco::DateTimeFormat::ISO8601_FORMAT, value, date, timezone_difference))
                return value;
        }
        catch(std::exception&)
        {
            return value;
        }

        const std::string sortable =
            Poco::DateTimeFormatter::format(date, Poco::DateTimeFormat::SORTABLE_FORMAT);

        // MySQL accepts 'YYYY-MM-DD' for a DATETIME column (midnight) and rejects a
        // time part for a DATE column, so a midnight value drops it and stays valid
        // for both.
        if(sortable.size() == 19 && sortable.compare(10, 9, " 00:00:00") == 0)
            return sortable.substr(0, 10);

        return sortable;
    }

    bool IsAutoManagedTemporal_(const std::string& column_type)
    {
        return column_type == ColumnType::CreatedDate || column_type == ColumnType::UpdatedDate;
    }

    NullText Bind_(const Poco::Dynamic::Var& value, bool temporal, bool auto_managed)
    {
        NullText parameter;
        if(value.isEmpty())
        {
            // created-date and updated-date are NOT NULL with DEFAULT CURRENT_TIMESTAMP
            // in the destination, while the source of an older database may still hold
            // NULL: such a value cannot be written as NULL, and the import time is what
            // the column default would produce anyway.
            if(auto_managed)
                parameter.value = Poco::DateTimeFormatter::format(
                    Poco::Timestamp(), Poco::DateTimeFormat::SORTABLE_FORMAT);
            return parameter;
        }

        try
        {
            // An empty string is valid data and must stay a non-null empty
            // string; only an empty Var means NULL.
            const std::string text = value.convert<std::string>();
            parameter.value = temporal ? NormalizeTemporal_(text) : text;
        }
        catch(std::exception&)
        {
        }
        return parameter;
    }

    bool ExecStatement_(Poco::Data::Session& session, const std::string& sql, std::vector<NullText>& parameters)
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
            StructBX::Tools::OutputLogger::Warning_(
                "Error on database_transfer_importer.cpp on ExecStatement_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Warning_(
                "Error on database_transfer_importer.cpp on ExecStatement_(): " + std::string(error.what()));
            return false;
        }
    }

    // Reads a schema document into the same in-memory representation the
    // serializer produces. The importer needs it to map every source identifier
    // to the column type and to the resolved destination identifier.
    void ParseSchemaDocument_(const Poco::JSON::Object::Ptr& root, StructBX::Query::Schema::Document& document)
    {
        auto database_json = ReadObject_(root, "database");
        document.database_identifier = ReadString_(database_json, "identifier");
        document.database_name = ReadString_(database_json, "name");
        document.database_description = ReadString_(database_json, "description");

        auto tables_json = ReadArray_(root, "tables");
        if(tables_json.isNull())
            return;

        for(std::size_t table_index = 0; table_index < tables_json->size(); table_index++)
        {
            auto table_json = AsObject_(tables_json->get(table_index));
            if(table_json.isNull())
                continue;

            StructBX::Query::Schema::Table table;
            table.identifier = ReadString_(table_json, "identifier");
            table.name = ReadString_(table_json, "name");
            table.id_column_display = ReadString_(table_json, "id_column_display");
            table.id_view_default = ReadString_(table_json, "id_view_default");

            auto columns_json = ReadArray_(table_json, "columns");
            if(!columns_json.isNull())
            {
                for(std::size_t column_index = 0; column_index < columns_json->size(); column_index++)
                {
                    auto column_json = AsObject_(columns_json->get(column_index));
                    if(column_json.isNull())
                        continue;

                    StructBX::Query::Schema::Column column;
                    column.identifier = ReadString_(column_json, "identifier");
                    column.name = ReadString_(column_json, "name");
                    column.column_type = ReadString_(column_json, "column_type");
                    column.required = ReadString_(column_json, "required");
                    column.link_to = ReadString_(column_json, "link_to");
                    column.multiple = ReadString_(column_json, "multiple");
                    table.columns.push_back(std::move(column));
                }
            }

            document.tables.push_back(std::move(table));
        }
    }
}

Poco::JSON::Object::Ptr TransferImportReport::ToJson_() const
{
    Poco::JSON::Object::Ptr root = new Poco::JSON::Object();
    root->set("created", static_cast<Poco::UInt64>(rows_created));
    root->set("skipped", static_cast<Poco::UInt64>(rows_skipped));
    root->set("failed", static_cast<Poco::UInt64>(rows_failed));
    root->set("files_created", static_cast<Poco::UInt64>(files_created));
    root->set("files_failed", static_cast<Poco::UInt64>(files_failed));

    Poco::JSON::Object::Ptr schema_json = schema.ToJson_();
    root->set("schema_created", schema_json->get("created"));
    root->set("schema_skipped", schema_json->get("skipped"));
    root->set("schema_failed", schema_json->get("failed"));
    root->set("schema_entries", schema_json->get("entries"));

    return root;
}

DatabaseTransferImporter::DatabaseTransferImporter(const std::string& id_user) :
    id_user_(id_user)
{
}

bool DatabaseTransferImporter::Import_(
    const std::string& bundle_path,
    TransferImportReport& report,
    const TransferImportOptions& options)
{
    error_.clear();
    error_code_.clear();

    if(options.mode == Schema::ImportMode::kInto && options.target_database.empty())
    {
        error_ = "The destination database is required.";
        error_code_ = ERR_SCHEMA_TARGET_INVALID;
        return false;
    }

    std::string staging_dir;
    StagingGuard staging_guard{&staging_dir};
    std::string schema_json;
    std::string manifest_json;
    std::vector<FileEntry> files;
    std::map<std::string, std::string> data_paths;

    if(!StageBundle_(bundle_path, staging_dir, schema_json, manifest_json, files, data_paths))
        return false;

    std::vector<StagedTable> tables;
    if(!ParseManifest_(manifest_json, data_paths, tables))
        return false;

    Schema::Document document;
    if(!ParseSchema_(schema_json, document))
        return false;

    const std::string database_identifier =
        options.mode == Schema::ImportMode::kInto ? options.target_database : document.database_identifier;

    // 1. Schema first. The resolver it exposes is the only source of truth for
    // the identifiers the rows and files must use.
    StructBX::Query::SchemaImporter schema_importer(id_user_);
    Schema::ImportOptions schema_options;
    schema_options.mode = options.mode;
    schema_options.target_database = options.target_database;
    schema_options.dry_run = options.dry_run;

    if(!schema_importer.Import_(schema_json, report.schema, schema_options))
    {
        error_ = schema_importer.get_error();
        error_code_ = schema_importer.get_error_code();
        return false;
    }

    resolver_ = schema_importer.get_identity_resolver();
    if(resolver_.get() == nullptr)
    {
        error_ = "The schema identities could not be resolved.";
        error_code_ = ERR_TRANSFER_IMPORT_FAIL;
        return false;
    }

    column_types_.clear();
    for(const auto& table : document.tables)
    {
        for(const auto& column : table.columns)
        {
            const std::string mapped = resolver_->MapColumn_(column.identifier);
            if(!mapped.empty())
                column_types_[mapped] = column.column_type;
        }
    }

    // 2. replace empties the tables of the bundle before loading. It is the only
    // destructive operation of the transfer and must have been confirmed by the
    // controller; the dry run never reaches this branch.
    if(options.conflict == TransferConflict::kReplace && !options.dry_run)
    {
        auto session = DatabaseManager::StartSessionMySQL_();
        if(session.get() == nullptr)
        {
            error_ = "The metadata database is not available.";
            error_code_ = ERR_TRANSFER_IMPORT_FAIL;
            return false;
        }

        for(const auto& table : tables)
        {
            const std::string table_identifier = resolver_->MapTable_(table.source_table);
            if(table_identifier.empty())
                continue;

            std::vector<NullText> empty;
            ExecStatement_(
                *session.get(),
                "DELETE FROM `" + database_identifier + "`.`" + table_identifier + "`",
                empty);
        }
    }

    // 3. Rows in manifest order, which is the topological order of the export.
    for(const auto& table : tables)
    {
        if(!ImportTableRows_(database_identifier, table, options, report))
        {
            error_ = "The rows of the table '" + table.source_table + "' could not be imported.";
            error_code_ = ERR_TRANSFER_IMPORT_FAIL;
            return false;
        }
    }

    // 4. Physical files last: the row values only hold the filename, so the file
    // itself can be placed once the destination table identifier is known.
    if(!PlaceFiles_(database_identifier, files, options, report))
    {
        error_ = "The files of the transfer could not be imported.";
        error_code_ = ERR_TRANSFER_IMPORT_FAIL;
        return false;
    }

    return true;
}

bool DatabaseTransferImporter::StageBundle_(
    const std::string& bundle_path,
    std::string& staging_dir,
    std::string& schema_json,
    std::string& manifest_json,
    std::vector<FileEntry>& files,
    std::map<std::string, std::string>& data_paths)
{
    Poco::File bundle_file(bundle_path);
    if(!bundle_file.exists() || !bundle_file.isFile())
    {
        error_ = "The transfer file does not exist.";
        error_code_ = ERR_TRANSFER_IMPORT_FILE_MISSING;
        return false;
    }

    const std::uint64_t max_bytes = static_cast<std::uint64_t>(
        StructBX::Tools::SettingsManager::GetSetting_("transfer_max_upload_mb", 50)) * 1000000;

    const std::string temp_dir = StructBX::Tools::SettingsManager::GetSetting_("directory_for_temp_files", "/tmp");
    staging_dir = temp_dir + "/" + UniqueStagingName_();

    TransferBundleReader reader(bundle_path, max_bytes);
    if(!reader.Open_())
    {
        error_ = reader.get_error();
        error_code_ = ErrorCodeFor_(reader.get_error_kind());
        StructBX::Tools::OutputLogger::Debug_(
            "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
        return false;
    }

    std::string name;
    std::uint64_t size = 0;
    bool last = false;

    while(reader.ReadNextEntry_(name, size, last))
    {
        if(name == "manifest.json")
        {
            if(!reader.ReadEntryBytes_(manifest_json))
            {
                error_ = reader.get_error();
                error_code_ = ErrorCodeFor_(reader.get_error_kind());
                StructBX::Tools::OutputLogger::Debug_(
                    "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
                return false;
            }
            continue;
        }

        if(name == "schema.json")
        {
            if(!reader.ReadEntryBytes_(schema_json))
            {
                error_ = reader.get_error();
                error_code_ = ErrorCodeFor_(reader.get_error_kind());
                StructBX::Tools::OutputLogger::Debug_(
                    "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
                return false;
            }
            continue;
        }

        if(name.compare(0, 5, "data/") == 0 && name.size() > 5 + 7 && name.compare(name.size() - 7, 7, ".ndjson") == 0)
        {
            const std::string table = name.substr(5, name.size() - 5 - 7);
            if(!reader.ExtractEntry_(staging_dir))
            {
                error_ = reader.get_error();
                error_code_ = ErrorCodeFor_(reader.get_error_kind());
                StructBX::Tools::OutputLogger::Debug_(
                    "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
                return false;
            }
            data_paths[table] = staging_dir + "/" + name;
            continue;
        }

        if(name.compare(0, 6, "files/") == 0)
        {
            // files/{source database}/{source table}/{filename}
            std::size_t first = name.find('/', 6);
            std::size_t second = name.find('/', first + 1);
            if(first == std::string::npos || second == std::string::npos)
            {
                // An entry the importer cannot attribute still has to be consumed,
                // otherwise every entry after it is read misaligned.
                if(!reader.SkipEntry_())
                {
                    error_ = reader.get_error();
                    error_code_ = ErrorCodeFor_(reader.get_error_kind());
                    StructBX::Tools::OutputLogger::Debug_(
                        "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
                    return false;
                }
                continue;
            }

            FileEntry entry;
            entry.archive_name = name;
            entry.source_table = name.substr(first + 1, second - first - 1);
            entry.filename = name.substr(second + 1);

            if(!reader.ExtractEntry_(staging_dir))
            {
                error_ = reader.get_error();
                error_code_ = ErrorCodeFor_(reader.get_error_kind());
                StructBX::Tools::OutputLogger::Debug_(
                    "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
                return false;
            }
            entry.staged_path = staging_dir + "/" + name;
            files.push_back(std::move(entry));
            continue;
        }
    }

    if(!last)
    {
        error_ = reader.get_error().empty() ? "The transfer archive is invalid." : reader.get_error();
        error_code_ = reader.get_error().empty() ? ERR_TRANSFER_BUNDLE_INVALID : ErrorCodeFor_(reader.get_error_kind());
        StructBX::Tools::OutputLogger::Debug_(
            "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
        return false;
    }

    if(schema_json.empty())
    {
        error_ = "The transfer does not contain a schema document.";
        error_code_ = ERR_TRANSFER_SCHEMA_MISSING;
        StructBX::Tools::OutputLogger::Debug_(
            "Error on database_transfer_importer.cpp on StageBundle_(): " + error_);
        return false;
    }

    return true;
}

bool DatabaseTransferImporter::ParseManifest_(
    const std::string& manifest_json,
    const std::map<std::string, std::string>& data_paths,
    std::vector<StagedTable>& tables)
{
    try
    {
        Poco::JSON::Parser parser;
        Poco::Dynamic::Var result = parser.parse(manifest_json);
        auto root = AsObject_(result);
        if(root.isNull())
        {
            error_ = "The transfer manifest is invalid.";
            error_code_ = ERR_TRANSFER_BUNDLE_INVALID;
            return false;
        }

        const std::string format = ReadString_(root, "format");
        if(format != "structbx-transfer")
        {
            error_ = "The file is not a StructBX database transfer.";
            error_code_ = ERR_TRANSFER_BUNDLE_INVALID;
            return false;
        }

        const std::string version = ReadString_(root, "format_version", "1");
        if(version != "1")
        {
            error_ = "The transfer format version '" + version + "' is not supported.";
            error_code_ = ERR_TRANSFER_VERSION;
            return false;
        }

        auto tables_json = ReadArray_(root, "tables");
        if(tables_json.isNull())
            return true;

        for(std::size_t index = 0; index < tables_json->size(); index++)
        {
            auto table_json = AsObject_(tables_json->get(index));
            if(table_json.isNull())
                continue;

            StagedTable table;
            table.source_table = ReadString_(table_json, "table");
            table.expected_rows = static_cast<std::uint64_t>(std::stoull(ReadString_(table_json, "rows", "0")));

            auto found = data_paths.find(table.source_table);
            if(found != data_paths.end())
                table.ndjson_path = found->second;

            tables.push_back(std::move(table));
        }

        return true;
    }
    catch(std::exception& exception)
    {
        error_ = "The transfer manifest could not be parsed: " + std::string(exception.what());
        error_code_ = ERR_TRANSFER_BUNDLE_INVALID;
        return false;
    }
}

bool DatabaseTransferImporter::ParseSchema_(const std::string& schema_json, Schema::Document& document)
{
    try
    {
        Poco::JSON::Parser parser;
        Poco::Dynamic::Var result = parser.parse(schema_json);
        auto root = AsObject_(result);
        if(root.isNull())
        {
            error_ = "The transfer schema is invalid.";
            error_code_ = ERR_TRANSFER_BUNDLE_INVALID;
            return false;
        }

        ParseSchemaDocument_(root, document);
        return true;
    }
    catch(std::exception& exception)
    {
        error_ = "The transfer schema could not be parsed: " + std::string(exception.what());
        error_code_ = ERR_TRANSFER_BUNDLE_INVALID;
        return false;
    }
}

bool DatabaseTransferImporter::ImportTableRows_(
    const std::string& database_identifier,
    const StagedTable& table,
    const TransferImportOptions& options,
    TransferImportReport& report)
{
    if(table.ndjson_path.empty())
        return true;

    const std::string table_identifier = resolver_->MapTable_(table.source_table);
    if(table_identifier.empty())
    {
        // A table of the bundle that the schema phase did not map means the
        // destination does not match the transfer; counting the rows as failed
        // would hide the real problem.
        error_ = "The table '" + table.source_table + "' of the transfer does not exist in the destination schema.";
        error_code_ = ERR_TRANSFER_IMPORT_FAIL;
        return false;
    }

    std::ifstream input(table.ndjson_path, std::ios::binary);
    if(!input.is_open())
    {
        report.rows_failed += table.expected_rows;
        return true;
    }

    auto session = DatabaseManager::StartSessionMySQL_();
    if(session.get() == nullptr)
        return false;

    Poco::Data::Session& db = *session.get();

    const std::size_t batch_rows = static_cast<std::size_t>(
        StructBX::Tools::SettingsManager::GetSetting_("transfer_batch_rows", 500));
    if(batch_rows == 0)
        return true;

    // A batch accumulates rows with the same destination column set (the exporter
    // emits every column of a table for every row). The existing rows of the whole
    // batch are looked up with one IN (...) query and the counters are published
    // only once the INSERT of the batch has succeeded.
    struct PendingRow
    {
        std::string identifier;
        std::vector<NullText> values;
    };

    std::vector<std::string> batch_columns;
    std::vector<PendingRow> pending;
    std::size_t batch_width = 0;

    auto find_existing = [&](const std::vector<PendingRow>& rows, std::set<std::string>& existing) -> bool
    {
        existing.clear();
        if(rows.empty())
            return true;

        std::string in_list;
        for(std::size_t index = 0; index < rows.size(); index++)
        {
            if(index > 0)
                in_list += ", ";
            in_list += "?";
        }

        try
        {
            Poco::Data::Statement statement(db);
            statement << "SELECT `identifier` FROM `" + database_identifier + "`.`" + table_identifier
                + "` WHERE `identifier` IN (" + in_list + ")";

            std::vector<Poco::Nullable<std::string>> parameters(rows.size());
            for(std::size_t index = 0; index < rows.size(); index++)
            {
                parameters[index] = rows[index].identifier;
                statement , Poco::Data::Keywords::use(parameters[index]);
            }

            statement.execute();
            Poco::Data::RecordSet record_set(statement);
            for(auto it = record_set.begin(); it != record_set.end(); ++it)
                existing.insert((*it).get(0).convert<std::string>());

            return true;
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Warning_(
                "Error on database_transfer_importer.cpp on ImportTableRows_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Warning_(
                "Error on database_transfer_importer.cpp on ImportTableRows_(): " + std::string(error.what()));
            return false;
        }
    };

    auto flush = [&]() -> bool
    {
        if(pending.empty())
            return true;

        // An error of the existence query used to be read as "the row already
        // exists", which silently discarded data; it now fails the batch.
        std::set<std::string> existing;
        if(!find_existing(pending, existing))
        {
            report.rows_failed += pending.size();
            pending.clear();
            return false;
        }

        std::vector<const PendingRow*> to_insert;
        std::uint64_t created = 0;
        std::uint64_t skipped = 0;

        for(const auto& row : pending)
        {
            const bool is_existing = existing.find(row.identifier) != existing.end();

            // replace emptied the destination table before the rows, so nothing of
            // it can be in the way.
            if(options.conflict == TransferConflict::kReplace)
            {
                to_insert.push_back(&row);
                created++;
                continue;
            }

            if(is_existing)
                skipped++;
            else
                created++;

            // add_only never touches a row that is already there; upsert sends it to
            // the INSERT and lets ON DUPLICATE KEY UPDATE overwrite it.
            if(options.conflict == TransferConflict::kAddOnly && is_existing)
                continue;

            to_insert.push_back(&row);
        }

        if(options.dry_run)
        {
            report.rows_created += created;
            report.rows_skipped += skipped;
            pending.clear();
            return true;
        }

        if(!to_insert.empty())
        {
            std::string column_list;
            for(const auto& column : batch_columns)
            {
                if(!column_list.empty())
                    column_list += ", ";
                column_list += "`" + column + "`";
            }

            std::string placeholders;
            for(std::size_t i = 0; i < batch_width; i++)
            {
                if(i > 0)
                    placeholders += ", ";
                placeholders += "?";
            }

            std::string sql =
                "INSERT INTO `" + database_identifier + "`.`" + table_identifier + "` ("
                + column_list + ") VALUES ";

            // One VALUES tuple per row.
            for(std::size_t row = 0; row < to_insert.size(); row++)
            {
                if(row > 0)
                    sql += ", ";
                sql += "(" + placeholders + ")";
            }

            if(options.conflict == TransferConflict::kUpsert)
            {
                std::string update_clause;
                for(const auto& column : batch_columns)
                {
                    if(column == "identifier")
                        continue;
                    if(!update_clause.empty())
                        update_clause += ", ";
                    update_clause += "`" + column + "` = VALUES(`" + column + "`)";
                }
                if(!update_clause.empty())
                    sql += " ON DUPLICATE KEY UPDATE " + update_clause;
            }

            std::vector<NullText> insert_values;
            insert_values.reserve(to_insert.size() * batch_width);
            for(const auto* row : to_insert)
            {
                for(const auto& value : row->values)
                    insert_values.push_back(value);
            }

            if(!ExecStatement_(db, sql, insert_values))
            {
                // The whole batch is one statement: a rejected row rejects every row
                // it carries, and none of them was created. A row that was left out
                // because it already existed stays counted as skipped.
                report.rows_failed += to_insert.size();
                report.rows_skipped += skipped;
                pending.clear();
                return false;
            }
        }

        report.rows_created += created;
        report.rows_skipped += skipped;
        pending.clear();
        return true;
    };

    std::string line;
    while(std::getline(input, line))
    {
        if(line.empty())
            continue;

        Poco::JSON::Parser parser;
        Poco::Dynamic::Var parsed;
        try
        {
            parsed = parser.parse(line);
        }
        catch(std::exception&)
        {
            report.rows_failed++;
            continue;
        }

        auto object = AsObject_(parsed);
        if(object.isNull())
        {
            report.rows_failed++;
            continue;
        }

        std::vector<std::string> columns;
        std::vector<NullText> values;
        std::string row_identifier;

        for(auto it = object->begin(); it != object->end(); ++it)
        {
            const std::string source_column = it->first;
            const std::string destination_column =
                source_column == "identifier" ? std::string("identifier") : resolver_->MapColumn_(source_column);

            if(destination_column.empty())
                continue;

            const auto type = column_types_.find(destination_column);
            const bool temporal = type != column_types_.end() && IsTemporalColumnType_(type->second);
            const bool auto_managed = type != column_types_.end() && IsAutoManagedTemporal_(type->second);

            columns.push_back(destination_column);
            values.push_back(Bind_(it->second, temporal, auto_managed));

            if(source_column == "identifier")
                row_identifier = ReadString_(object, "identifier");
        }

        if(columns.empty() || row_identifier.empty())
        {
            report.rows_failed++;
            continue;
        }

        // A new batch adopts the column order of its first row. Every row of the
        // export has the same columns, but if a hand-edited archive does not, the
        // current batch is flushed first.
        if(!batch_columns.empty() && batch_columns != columns)
            flush();
        if(batch_columns.empty())
        {
            batch_columns = columns;
            batch_width = columns.size();
        }

        PendingRow row;
        row.identifier = row_identifier;
        row.values = std::move(values);
        pending.push_back(std::move(row));

        if(pending.size() >= batch_rows)
            flush();
    }

    flush();

    input.close();
    return true;
}

bool DatabaseTransferImporter::PlaceFiles_(
    const std::string& database_identifier,
    const std::vector<FileEntry>& files,
    const TransferImportOptions& options,
    TransferImportReport& report)
{
    const std::string base = StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");

    for(const auto& file : files)
    {
        const std::string table_identifier = resolver_->MapTable_(file.source_table);
        if(table_identifier.empty())
        {
            error_ = "The table '" + file.source_table + "' of the transfer does not exist in the destination schema.";
            error_code_ = ERR_TRANSFER_IMPORT_FAIL;
            return false;
        }

        if(options.dry_run)
        {
            report.files_created++;
            continue;
        }

        const std::string destination = base + "/" + database_identifier + "/" + table_identifier + "/" + file.filename;
        Poco::File destination_file(destination);

        try
        {
            Poco::Path destination_path(destination);
            Poco::File parent(destination_path.parent());
            parent.createDirectories();
        }
        catch(std::exception&)
        {
            report.files_failed++;
            continue;
        }

        std::ifstream input(file.staged_path, std::ios::binary);
        std::ofstream output(destination, std::ios::binary | std::ios::trunc);
        if(!input.is_open() || !output.is_open())
        {
            report.files_failed++;
            continue;
        }

        output << input.rdbuf();
        input.close();
        output.close();
        report.files_created++;
    }

    return true;
}
