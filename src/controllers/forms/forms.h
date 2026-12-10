
#ifndef STRUCTBX_CONTROLLERS_FORMS_FORMS_H
#define STRUCTBX_CONTROLLERS_FORMS_FORMS_H

#include "tools/base_action.h"
#include "tools/function_data.h"
#include "http/methods.h"


namespace StructBX
{
    namespace Controllers
    {
        namespace Forms
        {
            class Forms;
        }
    }
}

using namespace StructBX;


class StructBX::Controllers::Forms::Forms : public Tools::FunctionData
{
    public:
        Forms(Tools::FunctionData& function_data);

    protected:
        struct VerifyPublicFormEnabled : public Tools::FunctionData
        {
            VerifyPublicFormEnabled(Tools::FunctionData& function_data);

            // The required capability decides which states are accepted: a read
            // stays available in read-only mode, a write never does.
            void CheckPublicFormEnabled(StructBX::Functions::Action::Ptr action, bool requires_write = false);
        };
        struct VerifyLinkedTableReadable : public Tools::FunctionData
        {
            VerifyLinkedTableReadable(Tools::FunctionData& function_data);

            void CheckLinkedTableReadable(StructBX::Functions::Action::Ptr action);
        };
        struct ReadTableSpecific : public Tools::FunctionData
        {
            ReadTableSpecific(Tools::FunctionData& function_data);
        };
        struct ReadTableData : public Tools::FunctionData
        {
            ReadTableData(Tools::FunctionData& function_data);
        };
        struct ReadColumns : public Tools::FunctionData
        {
            ReadColumns(Tools::FunctionData& function_data);
        };
        struct ReadDatabaseUsers : public Tools::FunctionData
        {
            ReadDatabaseUsers(Tools::FunctionData& function_data);
        };
        struct AddData : public Tools::FunctionData
        {
            AddData(Tools::FunctionData& function_data);
        };

    private:
        ReadTableSpecific struct_read_table_specific_;
        ReadTableData struct_read_table_data_;
        ReadColumns struct_read_columns_;
        ReadDatabaseUsers struct_read_database_users_;
        AddData struct_add_data_;
};

#endif //STRUCTBX_CONTROLLERS_FORMS_FORMS_H