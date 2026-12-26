
#ifndef STRUCTBX_QUERY_SCHEMAIDENTITYRESOLVER_H
#define STRUCTBX_QUERY_SCHEMAIDENTITYRESOLVER_H

#include <map>
#include <set>
#include <string>

#include <Poco/Data/Session.h>

namespace StructBX
{
    namespace Query
    {
        class SchemaIdentityResolver;
    }
}

// The identifiers of the metadata are unique across the whole instance, not per
// database: tables.identifier, tables_columns.identifier, views.identifier,
// views_filters.identifier and views_sorts.identifier are UNIQUE. Importing a file
// whose identifiers are already used by another database of the instance (the
// source database itself, when a database is duplicated inside the same
// installation) therefore needs a decision per object, and every reference to
// that object has to follow it.
//
// The rule is: keep the identifier of the file when the instance has it free,
// regenerate it only when it collides, and always reuse the object that already
// exists in the destination with the same visible name. Recognition by name is
// what keeps a second import idempotent even when the first one had to rename
// everything.
class StructBX::Query::SchemaIdentityResolver
{
    public:
        explicit SchemaIdentityResolver(const std::string& id_database);

        // Reads every identifier already taken in the instance, so a regenerated
        // one can never collide with something that exists.
        bool Load_(Poco::Data::Session& session);

        // Return the identifier the import must use and report whether the object
        // is new or an existing one of the destination.
        std::string ResolveTable_(Poco::Data::Session& session, const std::string& source_identifier, const std::string& name, bool& is_new);
        std::string ResolveColumn_(Poco::Data::Session& session, const std::string& source_identifier, const std::string& id_table, const std::string& name, bool& is_new);
        std::string ResolveView_(Poco::Data::Session& session, const std::string& source_identifier, const std::string& id_table, const std::string& name, bool& is_new);

        // Filters and sorts are referenced by nothing else, so they only need an
        // identifier that is free in the instance.
        std::string Reserve_(Poco::Data::Session& session, const std::string& source_identifier, const std::string& entity_table);

        // Remapping of the references of the document. An empty result means the
        // reference does not point to an object of the file.
        std::string MapTable_(const std::string& source_identifier) const;
        std::string MapColumn_(const std::string& source_identifier) const;
        std::string MapView_(const std::string& source_identifier) const;

        static bool IsValidIdentifier_(const std::string& identifier, std::size_t max_length);

    private:
        struct Resolved
        {
            std::string identifier;
            bool is_new;
        };

        std::string Resolve_(
            Poco::Data::Session& session,
            std::map<std::string, Resolved>& map,
            const std::string& entity_table,
            const std::string& scope_column,
            const std::string& scope_value,
            const std::string& source_identifier,
            const std::string& name,
            bool& is_new);

        std::string Take_(Poco::Data::Session& session, const std::string& source_identifier, const std::string& entity_table);
        bool ExistsIn_(Poco::Data::Session& session, const std::string& entity_table, const std::string& identifier);

        std::string id_database_;
        std::set<std::string> taken_;
        std::map<std::string, Resolved> tables_;
        std::map<std::string, Resolved> columns_;
        std::map<std::string, Resolved> views_;
};

#endif //STRUCTBX_QUERY_SCHEMAIDENTITYRESOLVER_H
