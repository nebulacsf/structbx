
#ifndef STRUCTBX_CONTROLLERS_TABLES_VIEWS_H
#define STRUCTBX_CONTROLLERS_TABLES_VIEWS_H

#include "tools/base_action.h"
#include "tools/function_data.h"

namespace StructBX
{
    namespace Controllers
    {
        namespace Tables
        {
            class Views;
        }
    }
}

using namespace StructBX;

class StructBX::Controllers::Tables::Views : public Tools::FunctionData
{
    public:
        Views(Tools::FunctionData& function_data);

    protected:
        struct Read : public Tools::FunctionData
        {
            Read(Tools::FunctionData& function_data);

            void ReadViewsByTable(StructBX::Functions::Action::Ptr action);
        };
        struct ReadSpecific : public Tools::FunctionData
        {
            ReadSpecific(Tools::FunctionData& function_data);

            void ReadViewByIdentifier(StructBX::Functions::Action::Ptr action);
        };
        struct Add : public Tools::FunctionData
        {
            Add(Tools::FunctionData& function_data);

            void VerifyViewNameNotTaken(StructBX::Functions::Action::Ptr action);
            void InsertView(StructBX::Functions::Action::Ptr action);
            void SetDefaultOnFirstView(StructBX::Functions::Action::Ptr action);
        };
        struct Modify : public Tools::FunctionData
        {
            Modify(Tools::FunctionData& function_data);

            void VerifyViewNewName(StructBX::Functions::Action::Ptr action);
            void RenameView(StructBX::Functions::Action::Ptr action);
        };
        struct ModifyDefault : public Tools::FunctionData
        {
            ModifyDefault(Tools::FunctionData& function_data);

            void ValidateViewBelongsToTable(StructBX::Functions::Action::Ptr action);
            void SetDefaultView(StructBX::Functions::Action::Ptr action);
        };
        struct Delete : public Tools::FunctionData
        {
            Delete(Tools::FunctionData& function_data);

            void CountViewsByTable(StructBX::Functions::Action::Ptr action);
            void ClearDefaultView(StructBX::Functions::Action::Ptr action);
            void DeleteView(StructBX::Functions::Action::Ptr action);
        };
        struct Restore : public Tools::FunctionData
        {
            Restore(Tools::FunctionData& function_data);

            void VerifyDeletedViewExists(StructBX::Functions::Action::Ptr action);
            void VerifyViewNameAvailable(StructBX::Functions::Action::Ptr action);
            void RestoreView(StructBX::Functions::Action::Ptr action);
        };
        struct Purge : public Tools::FunctionData
        {
            Purge(Tools::FunctionData& function_data);

            void VerifyDeletedViewForPurge(StructBX::Functions::Action::Ptr action);
        };
        struct Trash : public Tools::FunctionData
        {
            Trash(Tools::FunctionData& function_data);

            void ReadTrashViews(StructBX::Functions::Action::Ptr action);
        };

    private:
        Read struct_read_;
        ReadSpecific struct_read_specific_;
        Add struct_add_;
        Modify struct_modify_;
        ModifyDefault struct_modify_default_;
        Delete struct_delete_;
        Restore struct_restore_;
        Purge struct_purge_;
        Trash struct_trash_;
};

#endif //STRUCTBX_CONTROLLERS_TABLES_VIEWS_H