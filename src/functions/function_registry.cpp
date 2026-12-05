
#include "functions/function_registry.h"

#include "tools/function_data.h"
#include "tools/output_logger.h"
#include "controllers/general/general.h"
#include "controllers/databases/databases.h"
#include "controllers/tables/tables.h"
#include "controllers/forms/forms.h"

using namespace StructBX;
using namespace StructBX::Functions;
using namespace StructBX::Controllers;

FunctionRegistry::State& FunctionRegistry::GetState_()
{
    // One registry per worker thread: the controllers keep the values of the user
    // and the database captured while they were built, so a thread that serves a
    // different pair needs its own tree
    thread_local State state;
    return state;
}

FunctionsManager& FunctionRegistry::Get_(const std::string& id_user, const std::string& database_id)
{
    State& state = GetState_();

    if(state.built && state.id_user == id_user && state.database_id == database_id)
        return state.manager;

    Build_(state, id_user, database_id);
    return state.manager;
}

void FunctionRegistry::Invalidate_()
{
    State& state = GetState_();
    state.built = false;
    state.id_user = "";
    state.database_id = "";
}

void FunctionRegistry::Build_(State& state, const std::string& id_user, const std::string& database_id)
{
    try
    {
        // Fresh tree, the previous one is dropped
        state.manager = FunctionsManager();

        Tools::FunctionData function_data;
        function_data.set_id_user(id_user);
        function_data.set_database_id(database_id);
        function_data.get_functions()->clear();

        // Functions
        auto general = General::General(function_data);
        auto databases = Databases::Databases(function_data);
        auto tables = Tables::Tables(function_data);
        auto forms = Forms::Forms(function_data);

        // Add all functions
        for(auto it : *function_data.get_functions())
        {
            // The configuration written by the controllers is the blueprint that
            // every request restores from
            it->CaptureBlueprint_();

            state.manager.get_functions().insert(std::make_pair(it->get_endpoint(), it));
        }

        state.id_user = id_user;
        state.database_id = database_id;
        state.built = true;

        Tools::OutputLogger::Debug_(
            "Function registry built (user: " + id_user + ", database: " + database_id
            + ", functions: " + std::to_string(state.manager.get_functions().size()) + ")"
        );
    }
    catch(std::exception& error)
    {
        state.built = false;
        Tools::OutputLogger::Error_("Error on function_registry.cpp on Build_(): " + std::string(error.what()));
    }
}
