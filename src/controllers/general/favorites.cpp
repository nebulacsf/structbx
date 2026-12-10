
#include "controllers/general/favorites.h"
#include "tools/random_generator.h"
#include "core/error_codes.h"

using namespace StructBX::Controllers::General;

Favorites::Favorites(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,struct_read_(function_data)
    ,struct_add_(function_data)
    ,struct_delete_(function_data)
{
    
}

Favorites::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/general/favorites/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/favorites/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.general.favorites.read");

    auto action1 = function->AddAction_("read_all_favorites");
    ReadAllFavorites(action1);

    get_functions()->push_back(function);
}

void Favorites::Read::ReadAllFavorites(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier, kind, target_identifier, created_at "
        "FROM favorites "
        "ORDER BY created_at ASC"
    );
}

Favorites::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/general/favorites/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/favorites/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.general.favorites.add");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Insert the favorite (idempotent)
    auto action1 = function->AddAction_("insert_favorite");
    InsertFavorite(action1);

    // Setup Custom Process
    function->SetupCustomProcess_([action1](StructBX::Functions::Function& self)
    {
        // A favorite is global to the instance, so the identifier is generated
        // here and the insert is ignored when the pair already exists.
        Tools::RandomGenerator rg;
        action1->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(rg.GenerateAlphanumericID_(20))), "identifier");

        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Favorites::Add::InsertFavorite(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT IGNORE INTO favorites (`identifier`, `kind`, `target_identifier`) "
        "VALUES (?, ?, ?)"
    );
    action->set_custom_error("Failed to add the favorite.");
    action->set_custom_error_code(ERR_FAV_ADD_FAIL);

    action->AddParameter_("identifier", "", false);
    action->AddParameter_("kind", "", true)
    ->SetupCondition_("condition-kind", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        auto kind = param->ToString_();
        if(kind != "table" && kind != "database")
        {
            param->set_error("The favorite kind must be 'table' or 'database'.");
            return false;
        }
        return true;
    });
    action->AddParameter_("target", "", true)
    ->SetupCondition_("condition-target", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The favorite target cannot be empty.");
            return false;
        }
        return true;
    });
}

Favorites::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function DEL /api/general/favorites/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/favorites/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.general.favorites.delete");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Delete the favorite
    auto action1 = function->AddAction_("delete_favorite");
    DeleteFavorite(action1);

    // Setup Custom Process
    function->SetupCustomProcess_([action1](StructBX::Functions::Function& self)
    {
        // Removing a favorite that is not there is not an error: the endpoint
        // backs a toggle, so it must stay idempotent.
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Favorites::Delete::DeleteFavorite(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "DELETE FROM favorites "
        "WHERE kind = ? AND target_identifier = ?"
    );
    action->set_custom_error("Failed to delete the favorite.");
    action->set_custom_error_code(ERR_FAV_DELETE_FAIL);

    action->AddParameter_("kind", "", true)
    ->SetupCondition_("condition-kind", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        auto kind = param->ToString_();
        if(kind != "table" && kind != "database")
        {
            param->set_error("The favorite kind must be 'table' or 'database'.");
            return false;
        }
        return true;
    });
    action->AddParameter_("target", "", true)
    ->SetupCondition_("condition-target", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The favorite target cannot be empty.");
            return false;
        }
        return true;
    });
}
