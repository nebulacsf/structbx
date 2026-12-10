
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

        // Mirrors every endpoint of the catalog into the endpoints table, never fatal.
        // The title of a function is an i18n key ("endpoint.tables.add") that must
        // exist in web/assets/js/i18n/uiTexts.js: the browser resolves it.
        static void Register_();
};

#endif // STRUCTBX_CONTROLLERS_FUNCTIONSCATALOG
