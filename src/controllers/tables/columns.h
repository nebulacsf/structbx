
#ifndef STRUCTBX_CONTROLLERS_TABLES_COLUMNS_H
#define STRUCTBX_CONTROLLERS_TABLES_COLUMNS_H

#include <vector>

#include "tools/base_action.h"
#include "tools/function_data.h"
#include "tools/random_generator.h"

namespace StructBX
{
    namespace Controllers
    {
        namespace Tables
        {
            class Columns;
        }
    }
}

using namespace StructBX;

class StructBX::Controllers::Tables::Columns : public Tools::FunctionData
{
    public:
        struct ColumnVariables
        {
            std::string column_type = "VARCHAR";
            std::string link_to = "";
            std::string required = "";
            std::string default_value = "";
            std::string on_update = "";
            std::string cascade_key_condition = "ON DELETE SET NULL ON UPDATE CASCADE";
            std::string multiple = "0";
            std::string default_option = "";
            std::vector<std::string> options;
            std::string error_code = "";
            std::string error_message = "";
        };

        struct ColumnSetup
        {
            ColumnSetup(){}
            
            bool Setup(StructBX::Functions::Function& self, ColumnVariables& variables);
        };

        struct ColumnTypeSetup
        {
            ColumnTypeSetup(){}
            
            bool Setup(std::string column_type_id, std::string& column_type, bool multiple = false);
        };

        Columns(Tools::FunctionData& function_data);

    protected:
        struct Read : public Tools::FunctionData
        {
            Read(Tools::FunctionData& function_data);

            void ReadColumnsByTable(StructBX::Functions::Action::Ptr action);
        };
        struct ReadSpecific : public Tools::FunctionData
        {
            ReadSpecific(Tools::FunctionData& function_data);

            void ReadColumnByIdentifier(StructBX::Functions::Action::Ptr action);
        };
        struct Add : public Tools::FunctionData
        {
            Add(Tools::FunctionData& function_data);

            void VerifyTableExistsForColumn(StructBX::Functions::Action::Ptr action);
            void VerifyColumnNameNotTaken(StructBX::Functions::Action::Ptr action);
            void InsertColumnMetadata(StructBX::Functions::Action::Ptr action);
        };
        struct Modify : public Tools::FunctionData
        {
            Modify(Tools::FunctionData& function_data);

            void GetColumnCurrentInfo(StructBX::Functions::Action::Ptr action);
            void VerifyColumnNewName(StructBX::Functions::Action::Ptr action);
            void UpdateColumnMetadata(StructBX::Functions::Action::Ptr action);
        };
        struct ModifyPosition : public Tools::FunctionData
        {
            ModifyPosition(Tools::FunctionData& function_data);

            void CalculateNewColumnPosition(StructBX::Functions::Action::Ptr action);
            void UpdateColumnPosition(StructBX::Functions::Action::Ptr action);
            void InsertColumnOverride(StructBX::Functions::Action::Ptr action);
        };
        struct ModifyVisible : public Tools::FunctionData
        {
            ModifyVisible(Tools::FunctionData& function_data);

            void ToggleColumnVisibility(StructBX::Functions::Action::Ptr action);
            void InsertColumnOverride(StructBX::Functions::Action::Ptr action);
        };
        struct Delete : public Tools::FunctionData
        {
            Delete(Tools::FunctionData& function_data);

            void CountColumnsByTable(StructBX::Functions::Action::Ptr action);
            void VerifyColumnExists(StructBX::Functions::Action::Ptr action);
            void DeleteColumnMetadata(StructBX::Functions::Action::Ptr action);
        };
        struct Restore : public Tools::FunctionData
        {
            Restore(Tools::FunctionData& function_data);

            void VerifyDeletedColumnExists(StructBX::Functions::Action::Ptr action);
            void VerifyColumnNameAvailable(StructBX::Functions::Action::Ptr action);
            void RestoreColumn(StructBX::Functions::Action::Ptr action);
        };
        struct Purge : public Tools::FunctionData
        {
            Purge(Tools::FunctionData& function_data);

            void VerifyDeletedColumnForPurge(StructBX::Functions::Action::Ptr action);
        };
        struct Trash : public Tools::FunctionData
        {
            Trash(Tools::FunctionData& function_data);

            void ReadTrashColumns(StructBX::Functions::Action::Ptr action);
        };

    private:
        Read struct_read_;
        ReadSpecific struct_read_specific_;
        Add struct_add_;
        Modify struct_modify_;
        ModifyPosition struct_modify_position_;
        ModifyVisible struct_modify_visible_;
        Delete struct_delete_;
        Restore struct_restore_;
        Purge struct_purge_;
        Trash struct_trash_;
};

#endif //STRUCTBX_CONTROLLERS_TABLES_COLUMNS_H