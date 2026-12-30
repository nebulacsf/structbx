
#ifndef STRUCTBX_CONTROLLERS_TABLES_TABLES_H
#define STRUCTBX_CONTROLLERS_TABLES_TABLES_H

#include "tools/base_action.h"
#include "tools/function_data.h"

#include "controllers/tables/data.h"
#include "controllers/tables/columns.h"
#include "controllers/tables/permissions.h"
#include "controllers/tables/row_policy.h"
#include "controllers/tables/views.h"
#include "controllers/tables/filters.h"
#include "controllers/tables/sorts.h"
#include "tools/random_generator.h"

namespace StructBX
{
    namespace Controllers
    {
        namespace Tables
        {
            class Tables;
        }
    }
}

using namespace StructBX;


class StructBX::Controllers::Tables::Tables : public Tools::FunctionData
{
    public:
        Tables(Tools::FunctionData& function_data);

    protected:
        struct Read : public Tools::FunctionData
        {
            Read(Tools::FunctionData& function_data);

            void ReadTablesByDatabase(StructBX::Functions::Action::Ptr action);
        };
        struct ReadSpecific : public Tools::FunctionData
        {
            ReadSpecific(Tools::FunctionData& function_data);

            void ReadTableByIdentifier(StructBX::Functions::Action::Ptr action);
        };
        struct Add : public Tools::FunctionData
        {
            Add(Tools::FunctionData& function_data);

            void VerifyTableNameNotTaken(StructBX::Functions::Action::Ptr action);
            void InsertTableMetadata(StructBX::Functions::Action::Ptr action);
            void GrantCreatorFullPermissions(StructBX::Functions::Action::Ptr action);
            void AddView(StructBX::Functions::Action::Ptr action);
            void AddDefaultColumn(StructBX::Functions::Action::Ptr action);
            void SetDefaultColumnDisplay(StructBX::Functions::Action::Ptr action);
        };
        struct Modify : public Tools::FunctionData
        {
            Modify(Tools::FunctionData& function_data);

            void VerifyTableExists(StructBX::Functions::Action::Ptr action);
            void VerifyTableNewName(StructBX::Functions::Action::Ptr action);
            void UpdateTableMetadata(StructBX::Functions::Action::Ptr action);
        };
        struct Delete : public Tools::FunctionData
        {
            Delete(Tools::FunctionData& function_data);

            void VerifyTableExistsForDelete(StructBX::Functions::Action::Ptr action);
            void DeleteTableMetadata(StructBX::Functions::Action::Ptr action);
        };
        struct Restore : public Tools::FunctionData
        {
            Restore(Tools::FunctionData& function_data);

            void VerifyDeletedTableOwnership(StructBX::Functions::Action::Ptr action);
            void VerifyTableNameAvailable(StructBX::Functions::Action::Ptr action);
            void RestoreTable(StructBX::Functions::Action::Ptr action);
        };
        struct Purge : public Tools::FunctionData
        {
            Purge(Tools::FunctionData& function_data);

            void VerifyDeletedTableForPurge(StructBX::Functions::Action::Ptr action);

            // Destructive path of a deleted table: records, physical table,
            // metadata, uploaded files. Returns an empty string on success.
            static std::string PurgeTable_(StructBX::Functions::Function& self, const std::string& id_database, const std::string& identifier);
        };
        struct Trash : public Tools::FunctionData
        {
            Trash(Tools::FunctionData& function_data);

            void ReadTrashTables(StructBX::Functions::Action::Ptr action);
        };
        struct Duplicate : public Tools::FunctionData
        {
            Duplicate(Tools::FunctionData& function_data);

            void VerifySourceTable(StructBX::Functions::Action::Ptr action);
            void VerifyNewNameNotTaken(StructBX::Functions::Action::Ptr action);

            // NULL safe readers and SQL builders used while copying the source
            // table structure (#189).
            static std::string ReadField_(Query::Row::Ptr row, std::string column_name);
            static bool IsNumericColumnType_(const std::string& column_type);
            static std::string EscapeSqlString_(const std::string& value);
        };

    private:
        Data function_data_;
        Columns function_columns_;
        Permissions function_permissions_;
        RowPolicy function_row_policy_;
        Views function_views_;
        Filters function_filters_;
        Sorts function_sorts_;
        Read struct_read_;
        ReadSpecific struct_read_specific_;
        Add struct_add_;
        Modify struct_modify_;
        Delete struct_delete_;
        Restore struct_restore_;
        Purge struct_purge_;
        Trash struct_trash_;
        Duplicate struct_duplicate_;
};

#endif //STRUCTBX_CONTROLLERS_TABLES_TABLES_H