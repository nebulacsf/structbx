
#ifndef STRUCTBX_CORE_RESOURCE_STATE
#define STRUCTBX_CORE_RESOURCE_STATE

#include <string>
#include <string_view>

// Lifecycle state shared by databases and tables.
//
// The state is a closed vocabulary: it decides whether the data plane of a
// resource can be read and written, while the metadata plane (tables, columns,
// permissions, settings) keeps working so the state can always be reverted.
//
//   active       full read and write access
//   read_only    read access, every write is rejected
//   maintenance  no data access at all, metadata and settings stay reachable
//   archived     hidden from the listings and unreachable for data
//
// `DELETED` is the value written by the database deletion flow. It is never
// produced nor accepted as an input here, but it is normalised and treated as
// archived so a deleted database never leaks its data through this matrix.
namespace StructBX::Core::ResourceState
{
    inline constexpr std::string_view Active = "active";
    inline constexpr std::string_view ReadOnly = "read_only";
    inline constexpr std::string_view Maintenance = "maintenance";
    inline constexpr std::string_view Archived = "archived";

    // Legacy value of the database deletion flow, kept untouched on purpose.
    inline constexpr std::string_view Deleted = "DELETED";

    // Only the values of the vocabulary are accepted as user input.
    inline bool IsValid_(const std::string& state)
    {
        std::string_view value(state);
        return value == Active || value == ReadOnly || value == Maintenance || value == Archived;
    }

    // Maps any stored value to the vocabulary. Unknown, empty and legacy values
    // fall back to active: a silent lock out of the user's data on an update is
    // worse than losing the intent of an old flag.
    inline std::string Normalize_(const std::string& state)
    {
        std::string_view value(state);

        if(value == Active || value == ReadOnly || value == Maintenance || value == Archived)
            return std::string(value);

        // The deletion flow of a database writes this value and is not migrated.
        if(value == Deleted)
            return std::string(Deleted);

        return std::string(Active);
    }

    // 0 is the least restrictive state, 3 the most restrictive one.
    inline int Severity_(const std::string& state)
    {
        std::string_view value(state);

        if(value == Archived || value == Deleted)
            return 3;
        if(value == Maintenance)
            return 2;
        if(value == ReadOnly)
            return 1;

        return 0;
    }

    // The effective state is the most restrictive of the two: a read_only table
    // inside an archived database is archived, and an active table inside a
    // database under maintenance is under maintenance.
    inline std::string MostRestrictive_(const std::string& first, const std::string& second)
    {
        if(Severity_(second) > Severity_(first))
            return Normalize_(second);

        return Normalize_(first);
    }

    inline bool DeniesRead_(const std::string& state)
    {
        return Severity_(state) >= 2;
    }

    inline bool DeniesWrite_(const std::string& state)
    {
        return Severity_(state) >= 1;
    }
}

#endif // STRUCTBX_CORE_RESOURCE_STATE
