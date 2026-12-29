
#ifndef STRUCTBX_QUERY_DATABASETRANSFEREXPORTER_H
#define STRUCTBX_QUERY_DATABASETRANSFEREXPORTER_H

#include <cstdint>
#include <string>
#include <vector>
#include <utility>

namespace StructBX
{
    namespace Query
    {
        class DatabaseTransferExporter;
    }
}

// Builds a `.structbx` bundle from one database: schema.json, one NDJSON entry
// per table with its rows, and the physical files of File/Image columns. Rows
// are read in keyset chunks (identifier > cursor), written to a temporary
// NDJSON file and then streamed into the compressed archive, so a large table
// never lives fully in memory.
class StructBX::Query::DatabaseTransferExporter
{
    public:
        DatabaseTransferExporter(const std::string& id_user);

        // On success the path of the temporary .structbx file is returned; the
        // caller owns it and should remove it after the response is sent.
        bool Export_(const std::string& database_identifier, std::string& bundle_path);

        const std::string& get_error() const { return error_; }
        const std::string& get_error_code() const { return error_code_; }

    private:
        struct Column
        {
            std::string identifier;
            std::string column_type;
            std::string link_to;
            bool is_file = false;
        };

        struct Table
        {
            std::string identifier;
            std::vector<Column> columns;
            std::uint64_t rows = 0;
        };

        struct ExportedTable
        {
            Table table;
            std::string ndjson_path;
            // archive entry name → source physical file path
            std::vector<std::pair<std::string, std::string>> files;
        };

        bool VerifyMembership_(const std::string& database_identifier, bool& member);
        bool ReadTables_(const std::string& database_identifier, std::vector<Table>& tables);
        bool TopologicalSort_(std::vector<Table>& tables);
        bool ExportTableRows_(const std::string& database_identifier, Table& table, const std::string& ndjson_path);
        bool CollectFiles_(const std::string& database_identifier, const Table& table, ExportedTable& exported);
        bool WriteManifest_(const std::string& database_identifier, const std::vector<ExportedTable>& tables, std::string& manifest);

        // SELECT expression of one column of a table, with the temporal types
        // rendered in the canonical MySQL form.
        static std::string SelectExpression_(const Column& column);

        std::string id_user_;
        std::string error_;
        std::string error_code_;
        std::string schema_json_;
};

#endif //STRUCTBX_QUERY_DATABASETRANSFEREXPORTER_H
