
#include "query/schema_identity_resolver.h"

#include <cctype>
#include <exception>
#include <string>
#include <vector>

#include <Poco/Data/RecordSet.h>
#include <Poco/Data/Statement.h>
#include <Poco/Dynamic/Var.h>
#include <Poco/Exception.h>
#include <Poco/Nullable.h>

#include "tools/output_logger.h"
#include "tools/random_generator.h"

using namespace StructBX::Query;

namespace
{
    const std::size_t kMaxIdentifierLength = 20;

    // An empty value has to reach the driver as NULL, because name and value are
    // nullable columns of the metadata.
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

    bool SelectScalar_(
        Poco::Data::Session& session,
        const std::string& sql,
        std::vector<TextParam>& parameters,
        std::string& value)
    {
        value.clear();

        try
        {
            Poco::Data::Statement statement(session);
            statement << sql;
            for(auto& parameter : parameters)
                statement , Poco::Data::Keywords::use(parameter.value);
            statement.execute();

            Poco::Data::RecordSet record_set(statement);
            if(record_set.rowCount() < 1)
                return false;

            Poco::Dynamic::Var field = record_set.begin()->get(0);
            if(field.isEmpty())
                return false;

            value = field.convert<std::string>();
            return !value.empty();
        }
        catch(Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_identity_resolver.cpp on SelectScalar_(): " + error.displayText());
            return false;
        }
        catch(std::exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on schema_identity_resolver.cpp on SelectScalar_(): " + std::string(error.what()));
            return false;
        }
    }
}

SchemaIdentityResolver::SchemaIdentityResolver(const std::string& id_database) :
    id_database_(id_database)
{
}

bool SchemaIdentityResolver::IsValidIdentifier_(const std::string& identifier, std::size_t max_length)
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

bool SchemaIdentityResolver::Load_(Poco::Data::Session& session)
{
    // One query for the five tables that own a unique identifier: the union
    // deduplicates, and what matters here is only which strings are taken.
    const std::string sql =
        "SELECT `identifier` FROM `tables` "
        "UNION SELECT `identifier` FROM `tables_columns` "
        "UNION SELECT `identifier` FROM `views` "
        "UNION SELECT `identifier` FROM `views_filters` "
        "UNION SELECT `identifier` FROM `views_sorts`";

    try
    {
        Poco::Data::Statement statement(session);
        statement << sql, Poco::Data::Keywords::now;

        Poco::Data::RecordSet record_set(statement);
        for(auto it = record_set.begin(); it != record_set.end(); ++it)
        {
            Poco::Dynamic::Var field = (*it).get(0);
            if(field.isEmpty())
                continue;

            taken_.insert(field.convert<std::string>());
        }

        return true;
    }
    catch(Poco::Exception& error)
    {
        StructBX::Tools::OutputLogger::Debug_(
            "Error on schema_identity_resolver.cpp on Load_(): " + error.displayText());
        return false;
    }
    catch(std::exception& error)
    {
        StructBX::Tools::OutputLogger::Debug_(
            "Error on schema_identity_resolver.cpp on Load_(): " + std::string(error.what()));
        return false;
    }
}

std::string SchemaIdentityResolver::ResolveTable_(
    Poco::Data::Session& session,
    const std::string& source_identifier,
    const std::string& name,
    bool& is_new)
{
    return Resolve_(session, tables_, "tables", "id_database", id_database_, source_identifier, name, is_new);
}

std::string SchemaIdentityResolver::ResolveColumn_(
    Poco::Data::Session& session,
    const std::string& source_identifier,
    const std::string& id_table,
    const std::string& name,
    bool& is_new)
{
    return Resolve_(session, columns_, "tables_columns", "id_table", id_table, source_identifier, name, is_new);
}

std::string SchemaIdentityResolver::ResolveView_(
    Poco::Data::Session& session,
    const std::string& source_identifier,
    const std::string& id_table,
    const std::string& name,
    bool& is_new)
{
    return Resolve_(session, views_, "views", "id_table", id_table, source_identifier, name, is_new);
}

std::string SchemaIdentityResolver::Reserve_(
    Poco::Data::Session& session,
    const std::string& source_identifier,
    const std::string& entity_table)
{
    return Take_(session, source_identifier, entity_table);
}

std::string SchemaIdentityResolver::Resolve_(
    Poco::Data::Session& session,
    std::map<std::string, Resolved>& map,
    const std::string& entity_table,
    const std::string& scope_column,
    const std::string& scope_value,
    const std::string& source_identifier,
    const std::string& name,
    bool& is_new)
{
    is_new = false;

    // The same object can be resolved twice in one import: the display column of a
    // table is resolved before the physical table exists, so the decision is taken
    // once and reused.
    auto decided = map.find(source_identifier);
    if(decided != map.end())
    {
        is_new = decided->second.is_new;
        return decided->second.identifier;
    }

    // 1. The object is already in the destination under the identifier of the file.
    // The identifier of a table and of a column is also its physical name, so this
    // is the same object even when its visible name was edited. Only a live object
    // counts: a row in the trash is invisible to the user, so an import does not
    // report it as already present and leaves it untouched.
    if(IsValidIdentifier_(source_identifier, kMaxIdentifierLength) && !scope_value.empty())
    {
        std::vector<TextParam> parameters = { Text_(source_identifier), Text_(scope_value) };
        std::string existing;
        if(SelectScalar_(
            session,
            "SELECT `identifier` FROM `" + entity_table + "` WHERE `identifier` = ? AND `" + scope_column + "` = ? "
            "AND `deleted_at` IS NULL ORDER BY `id` ASC",
            parameters,
            existing))
        {
            Resolved resolved;
            resolved.identifier = existing;
            resolved.is_new = false;
            map[source_identifier] = resolved;
            return existing;
        }
    }

    // 2. Recognition by the visible name inside the destination: the first import
    // may have had to rename the object, and a second import of the same file must
    // still see it as already present. Only the live objects count, because a
    // deleted one does not reserve its name: importing a table, column or view
    // whose homonym is in the trash creates the missing one instead of reporting
    // an object the user cannot see as already present.
    if(!name.empty() && !scope_value.empty())
    {
        std::vector<TextParam> parameters = { Text_(name), Text_(scope_value) };
        std::string existing;
        if(SelectScalar_(
            session,
            "SELECT `identifier` FROM `" + entity_table + "` WHERE `name` = ? AND `" + scope_column + "` = ? "
            "AND `deleted_at` IS NULL ORDER BY `id` ASC",
            parameters,
            existing))
        {
            Resolved resolved;
            resolved.identifier = existing;
            resolved.is_new = false;
            map[source_identifier] = resolved;
            taken_.insert(existing);
            return existing;
        }
    }

    // 3. New object: the identifier of the file is kept when the instance has it
    // free, and regenerated only when it collides.
    is_new = true;

    Resolved resolved;
    resolved.identifier = Take_(session, source_identifier, entity_table);
    resolved.is_new = true;
    map[source_identifier] = resolved;
    return resolved.identifier;
}

std::string SchemaIdentityResolver::Take_(
    Poco::Data::Session& session,
    const std::string& source_identifier,
    const std::string& entity_table)
{
    if(IsValidIdentifier_(source_identifier, kMaxIdentifierLength)
        && taken_.count(source_identifier) == 0
        && !ExistsIn_(session, entity_table, source_identifier))
    {
        taken_.insert(source_identifier);
        return source_identifier;
    }

    StructBX::Tools::RandomGenerator generator;
    for(int attempt = 0; attempt < 100; attempt++)
    {
        const std::string candidate = generator.GenerateAlphanumericID_(kMaxIdentifierLength);
        if(taken_.count(candidate) != 0 || ExistsIn_(session, entity_table, candidate))
            continue;

        taken_.insert(candidate);
        return candidate;
    }

    StructBX::Tools::OutputLogger::Error_(
        "Error on schema_identity_resolver.cpp on Take_(): a free identifier could not be generated for '"
        + entity_table + "'.");
    return "";
}

bool SchemaIdentityResolver::ExistsIn_(
    Poco::Data::Session& session,
    const std::string& entity_table,
    const std::string& identifier)
{
    std::vector<TextParam> parameters = { Text_(identifier) };
    std::string found;

    return SelectScalar_(
        session,
        "SELECT `identifier` FROM `" + entity_table + "` WHERE `identifier` = ?",
        parameters,
        found);
}

std::string SchemaIdentityResolver::MapTable_(const std::string& source_identifier) const
{
    auto found = tables_.find(source_identifier);
    return (found == tables_.end()) ? "" : found->second.identifier;
}

std::string SchemaIdentityResolver::MapColumn_(const std::string& source_identifier) const
{
    auto found = columns_.find(source_identifier);
    return (found == columns_.end()) ? "" : found->second.identifier;
}

std::string SchemaIdentityResolver::MapView_(const std::string& source_identifier) const
{
    auto found = views_.find(source_identifier);
    return (found == views_.end()) ? "" : found->second.identifier;
}
