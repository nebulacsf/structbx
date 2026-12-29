
#ifndef STRUCTBX_QUERY_TRASHMANAGER
#define STRUCTBX_QUERY_TRASHMANAGER

#include <string>

namespace StructBX
{
    namespace Query
    {
        class TrashManager;
    }
}

class StructBX::Query::TrashManager
{
    public:
        struct Result
        {
            int rows = 0;
            int columns = 0;
            int views = 0;
            int tables = 0;
            int databases = 0;
        };

        // Purges everything whose soft delete mark is older than the given number
        // of days, leaf first: record snapshots, columns, views, tables and at last
        // the databases. Every step is idempotent, because DDL cannot be rolled back
        // and a failure half way has to be re-runnable.
        // Returns an empty string on success, or the first error it found.
        static std::string PurgeExpired_(int older_than_days, bool dry_run, Result& result);
};

#endif // STRUCTBX_QUERY_TRASHMANAGER
