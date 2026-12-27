
#ifndef STRUCTBX_CONTROLLERS_DATABASES_TRANSFER_H
#define STRUCTBX_CONTROLLERS_DATABASES_TRANSFER_H

#include "tools/function_data.h"

namespace StructBX
{
    namespace Controllers
    {
        namespace Databases
        {
            class Transfer;
        }
    }
}

using namespace StructBX;

class StructBX::Controllers::Databases::Transfer : public Tools::FunctionData
{
    public:
        Transfer(Tools::FunctionData& function_data);

    protected:
        struct Export : public Tools::FunctionData
        {
            Export(Tools::FunctionData& function_data);
        };
        struct Import : public Tools::FunctionData
        {
            Import(Tools::FunctionData& function_data);
        };

    private:
        Export struct_export_;
        Import struct_import_;
};

#endif //STRUCTBX_CONTROLLERS_DATABASES_TRANSFER_H
