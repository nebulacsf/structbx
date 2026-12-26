
#ifndef STRUCTBX_QUERY_SCHEMAIMPORTER_H
#define STRUCTBX_QUERY_SCHEMAIMPORTER_H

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
        }
        class SchemaImporter;
    }
}

// The result of an import is a report, not a boolean: DDL commits implicitly in
// MySQL, so an import can end half applied and the only way to know what
// happened (and to retry safely) is one entry per object.
struct StructBX::Query::Schema::ReportEntry
{
    std::string kind;
    std::string identifier;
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
        const std::string& message);

    Poco::JSON::Object::Ptr ToJson_() const;
};

class StructBX::Query::SchemaImporter
{
    public:
        SchemaImporter(const std::string& id_user);

        // Parses the payload and applies it over the metadata database. The
        // envelope is validated first so a malformed file never touches anything.
        bool Import_(const std::string& json_payload, Schema::ImportReport& report);

        const std::string& get_error() const { return error_; }
        const std::string& get_error_code() const { return error_code_; }

        // The identifiers of the file end up interpolated in DDL, so only the
        // alphanumeric shape the engine generates is accepted.
        static bool IsValidIdentifier_(const std::string& identifier, std::size_t max_length);

    private:
        std::string id_user_;
        std::string error_;
        std::string error_code_;
};

#endif //STRUCTBX_QUERY_SCHEMAIMPORTER_H
