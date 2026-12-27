
#ifndef STRUCTBX_QUERY_SCHEMAIMPORTER_H
#define STRUCTBX_QUERY_SCHEMAIMPORTER_H

#include <memory>
#include <string>
#include <vector>

#include <Poco/JSON/Object.h>

namespace StructBX
{
    namespace Query
    {
        namespace Schema
        {
            enum class EntryStatus;
            struct ReportEntry;
            struct ImportReport;
            struct ImportOptions;
        }
        class SchemaImporter;
        class SchemaIdentityResolver;
    }
}

// Two ways of applying a schema document. `full` reproduces the exported
// database exactly as it was, under the identifier of the file; `into` places the
// same schema inside a database chosen by the user, which is what duplicating a
// database of the instance needs.
namespace StructBX::Query::Schema
{
    enum class ImportMode
    {
        kFull,
        kInto
    };

    struct ImportOptions
    {
        ImportMode mode = ImportMode::kFull;
        std::string target_database;
        // A dry run resolves the identities and produces the report without
        // executing any DDL, INSERT or file system write: it is the plan the
        // user reviews before an import touches the destination.
        bool dry_run = false;
    };
}

// The result of an import is a report, not a boolean: DDL commits implicitly in
// MySQL, so an import can end half applied and the only way to know what
// happened (and to retry safely) is one entry per object.
struct StructBX::Query::Schema::ReportEntry
{
    std::string kind;
    std::string identifier;
    // The identifier the object had in the file. It differs from `identifier`
    // when the one of the file was already taken in the instance and had to be
    // regenerated, which is also the only way the user learns about the rename.
    std::string source_identifier;
    std::string name;
    std::string parent;
    std::string status;
    std::string message;
};

struct StructBX::Query::Schema::ImportReport
{
    int created = 0;
    int skipped = 0;
    int failed = 0;
    std::vector<ReportEntry> entries;

    void Add_(
        const std::string& kind,
        const std::string& identifier,
        const std::string& name,
        const std::string& parent,
        const std::string& status,
        const std::string& message,
        const std::string& source_identifier = "");

    Poco::JSON::Object::Ptr ToJson_() const;
};

class StructBX::Query::SchemaImporter
{
    public:
        SchemaImporter(const std::string& id_user);

        // Parses the payload and applies it over the metadata database. The
        // envelope is validated first so a malformed file never touches anything.
        bool Import_(
            const std::string& json_payload,
            Schema::ImportReport& report,
            const Schema::ImportOptions& options);

        const std::string& get_error() const { return error_; }
        const std::string& get_error_code() const { return error_code_; }

        // After Import_() the resolver exposes the source → destination mapping
        // that was decided during the resolution phase. The data importer reuses
        // it to write rows into the identifiers that were really created, without
        // re-resolving and risking a different random identifier.
        const std::shared_ptr<SchemaIdentityResolver>& get_identity_resolver() const { return resolver_; }

        // The identifiers of the file end up interpolated in DDL, so only the
        // alphanumeric shape the engine generates is accepted.
        static bool IsValidIdentifier_(const std::string& identifier, std::size_t max_length);

    private:
        std::string id_user_;
        std::string error_;
        std::string error_code_;
        std::shared_ptr<SchemaIdentityResolver> resolver_;
};

#endif //STRUCTBX_QUERY_SCHEMAIMPORTER_H
