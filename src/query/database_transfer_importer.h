
#ifndef STRUCTBX_QUERY_DATABASETRANSFERIMPORTER_H
#define STRUCTBX_QUERY_DATABASETRANSFERIMPORTER_H

#include <cstdint>
#include <map>
#include <set>
#include <string>
#include <vector>

#include <Poco/JSON/Object.h>

#include "query/schema_importer.h"
#include "query/schema_serializer.h"

namespace StructBX
{
    namespace Query
    {
        class DatabaseTransferImporter;
    }
}

namespace StructBX::Query
{
    enum class TransferConflict
    {
        kAddOnly,
        kUpsert,
        kReplace
    };

    struct TransferImportOptions
    {
        Schema::ImportMode mode = Schema::ImportMode::kFull;
        std::string target_database;
        TransferConflict conflict = TransferConflict::kAddOnly;
        bool dry_run = false;
    };

    struct TransferImportReport
    {
        Schema::ImportReport schema;
        std::uint64_t rows_created = 0;
        std::uint64_t rows_skipped = 0;
        std::uint64_t rows_failed = 0;
        std::uint64_t files_created = 0;
        std::uint64_t files_failed = 0;

        Poco::JSON::Object::Ptr ToJson_() const;
    };
}

// Applies a `.structbx` bundle: schema first (with identity resolution), then
// the rows of every table in batches, then the physical files of File/Image
// columns. A dry run resolves and counts without executing any DDL, INSERT or
// file system write.
class StructBX::Query::DatabaseTransferImporter
{
    public:
        DatabaseTransferImporter(const std::string& id_user);

        bool Import_(const std::string& bundle_path, TransferImportReport& report, const TransferImportOptions& options);

        const std::string& get_error() const { return error_; }
        const std::string& get_error_code() const { return error_code_; }

    private:
        struct StagedTable
        {
            std::string source_table;
            std::string ndjson_path;
            std::uint64_t expected_rows = 0;
        };

        struct FileEntry
        {
            std::string archive_name;
            std::string source_table;
            std::string filename;
            std::string staged_path;
        };

        bool StageBundle_(
            const std::string& bundle_path,
            std::string& staging_dir,
            std::string& schema_json,
            std::string& manifest_json,
            std::vector<FileEntry>& files,
            std::map<std::string, std::string>& data_paths);

        bool ParseManifest_(
            const std::string& manifest_json,
            const std::map<std::string, std::string>& data_paths,
            std::vector<StagedTable>& tables);

        bool ParseSchema_(const std::string& schema_json, Schema::Document& document);
        bool ImportTableRows_(
            const std::string& database_identifier,
            const StagedTable& table,
            const TransferImportOptions& options,
            TransferImportReport& report);
        bool PlaceFiles_(
            const std::string& database_identifier,
            const std::vector<FileEntry>& files,
            const TransferImportOptions& options,
            TransferImportReport& report);

        std::string id_user_;
        std::string error_;
        std::string error_code_;
        std::shared_ptr<SchemaIdentityResolver> resolver_;

        // Destination column identifier -> logical column type, read from the schema
        // document of the bundle. The rows need it to know which values are temporal
        // and must be normalized before they reach the statement.
        std::map<std::string, std::string> column_types_;
};

#endif //STRUCTBX_QUERY_DATABASETRANSFERIMPORTER_H
