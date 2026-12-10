
#ifndef STRUCTBX_CONTROLLERS_FUNCTIONSCATALOG
#define STRUCTBX_CONTROLLERS_FUNCTIONSCATALOG


#include <string>

#include "tools/function_data.h"


namespace StructBX
{
    namespace Controllers
    {
        class FunctionsCatalog;
    }
}


class StructBX::Controllers::FunctionsCatalog
{
    public:
        // Builds every controller of the API over the given function data and returns its catalog
        static Tools::FunctionData::FunctionsList Build_(Tools::FunctionData& function_data);

        // Registers every endpoint of the catalog in the endpoints table (INSERT IGNORE, never fatal)
        static void Register_();

    private:
        static std::string DeriveTitle_(const std::string& endpoint);
};

#endif // STRUCTBX_CONTROLLERS_FUNCTIONSCATALOG
