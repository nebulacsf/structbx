
#ifndef STRUCTBX_FUNCTIONS_REGISTRY
#define STRUCTBX_FUNCTIONS_REGISTRY


#include <string>

#include "functions/functions_manager.h"


namespace StructBX
{
    namespace Functions
    {
        class FunctionRegistry;
    }
}


class StructBX::Functions::FunctionRegistry
{
    public:
        static FunctionsManager& Get_(const std::string& id_user, const std::string& database_id);
        static void Invalidate_();

    private:
        struct State
        {
            std::string id_user;
            std::string database_id;
            bool built = false;
            FunctionsManager manager;
        };

        static State& GetState_();
        static void Build_(State& state, const std::string& id_user, const std::string& database_id);
};

#endif // STRUCTBX_FUNCTIONS_REGISTRY
