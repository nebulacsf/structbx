
#include "controllers/general/permissions.h"
#include "core/error_codes.h"

using namespace StructBX::Controllers::General;

Permissions::Permissions(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,struct_read_(function_data)
    ,struct_read_current_(function_data)
    ,struct_read_out_group_(function_data)
    ,struct_add_(function_data)
    ,struct_delete_(function_data)
    ,struct_sync_(function_data)
{
    
}

Permissions::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/general/permissions/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/permissions/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.general.permissions.read");
    
    auto action1 = function->AddAction_("read_group_permissions");
    ReadGroupPermissions(action1);

    get_functions()->push_back(function);
}

void Permissions::Read::ReadGroupPermissions(StructBX::Functions::Action::Ptr action)
{
    // e.title is the i18n key of the endpoint ("endpoint.tables.add"), not the
    // text: the browser resolves it, so the order here is the order of the keys
    action->set_sql_code(
        "SELECT ng.*, e.title AS title "
        "FROM permissions ng "
        "JOIN endpoints e ON e.endpoint = ng.endpoint "
        "WHERE id_group = ? "
        "ORDER BY e.title ASC"
    );
    action->AddParameter_("id_group", "", true)
    ->SetupCondition_("condition-id_group", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group ID cannot be empty.");
            return false;
        }
        return true;
    });
}

Permissions::ReadCurrent::ReadCurrent(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/general/permissions/current/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/permissions/current/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.general.permissions.current.read");
    
    auto action1 = function->AddAction_("read_current_user_permissions");
    ReadCurrentUserPermissions(action1);

    get_functions()->push_back(function);
}

void Permissions::ReadCurrent::ReadCurrentUserPermissions(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT NULL AS id, e.endpoint, e.action, NULL AS created_at, NULL AS id_group "
        "FROM endpoints e "
        "CROSS JOIN users u "
        "WHERE u.identifier = ? AND u.type = 'admin' "

        "UNION ALL "

        "SELECT ng.id, ng.endpoint, ng.action, ng.created_at, ng.id_group "
        "FROM permissions ng "
        "JOIN users u ON u.id_group = ng.id_group "
        "WHERE u.identifier = ? "
        "  AND u.type != 'admin'"
    );
    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("id_user", get_id_user(), false);
}

Permissions::ReadOutGroup::ReadOutGroup(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/general/permissions/out/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/permissions/out/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.general.permissions.out.read");
    
    auto action1 = function->AddAction_("read_unassigned_endpoints");
    ReadUnassignedEndpoints(action1);

    get_functions()->push_back(function);
}

void Permissions::ReadOutGroup::ReadUnassignedEndpoints(StructBX::Functions::Action::Ptr action)
{
    // e.title travels as an i18n key, the client translates it (see ReadGroupPermissions)
    action->set_sql_code(
        "SELECT e.* "
        "FROM endpoints e "
        "LEFT JOIN permissions ng ON ng.endpoint = e.endpoint AND id_group = ? "
        "WHERE ng.endpoint IS NULL "
        "ORDER BY e.title ASC"
    );
    action->AddParameter_("id_group", "", true)
    ->SetupCondition_("condition-id_group", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group ID cannot be empty.");
            return false;
        }
        return true;
    });
}

Permissions::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/general/permissions/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/permissions/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.general.permissions.add");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Verify if permission in group don't exists yet
    auto action1 = function->AddAction_("verify_permission_not_duplicate");
    VerifyPermissionNotDuplicate(action1);

    // Add permission
    auto action2 = function->AddAction_("insert_permission");
    InsertPermission(action2);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([action1, action2](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }
        // Execute actions
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        StructBX::Security::PermissionsManager::LoadPermissions_();

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });

    get_functions()->push_back(function);
}

void Permissions::Add::VerifyPermissionNotDuplicate(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT id "
        "FROM permissions "
        "WHERE endpoint = ? AND id_group = ?"
    );
    action->SetupCondition_("condition-permission-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("This permission is already registered in this group.");
            self.set_custom_error_code(ERR_PER_DUP_IN_GROUP);
            return false;
        }

        return true;
    });

    action->AddParameter_("endpoint", "", true)
    ->SetupCondition_("condition-endpoint", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The endpoint cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("id_group", "", true)
    ->SetupCondition_("condition-id_group", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group ID cannot be empty.");
            return false;
        }
        return true;
    });
}
void Permissions::Add::InsertPermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO permissions (endpoint, action, id_group) "
        "SELECT ?, action, ? "
        "FROM endpoints "
        "WHERE endpoint = ?"
    );
    action->AddParameter_("endpoint", "", true);
    action->AddParameter_("id_group", "", true);
    action->AddParameter_("endpoint", "", true);
}

Permissions::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/general/permissions/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/permissions/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.general.permissions.delete");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Verify if permission don't exists
    auto action1 = function->AddAction_("verify_permission_exists");
    VerifyPermissionExists(action1);

    // Delete permission
    auto action2 = function->AddAction_("remove_permission");
    RemovePermission(action2);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([action1, action2](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }
        // Execute actions
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        StructBX::Security::PermissionsManager::LoadPermissions_();

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });

    get_functions()->push_back(function);
}

void Permissions::Delete::VerifyPermissionExists(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT id "
        "FROM permissions "
        "WHERE endpoint = ? and id_group = ?"
    );
    action->SetupCondition_("condition-permission-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The permission you are trying to delete does not exist.");
            self.set_custom_error_code(ERR_PER_NOT_OWNED);
            return false;
        }

        return true;
    });

    action->AddParameter_("endpoint", "", true)
    ->SetupCondition_("condition-endpoint", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The permission endpoint cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("id_group", "", true)
    ->SetupCondition_("condition-endpoint", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The permission group identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Permissions::Delete::RemovePermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("DELETE FROM permissions WHERE endpoint = ? AND id_group = ?");
    action->AddParameter_("endpoint", "", true);
    action->AddParameter_("id_group", "", true);
}

Permissions::Sync::Sync(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/general/permissions/sync
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/general/permissions/sync", HTTP::EnumMethods::kHTTP_PUT, "endpoint.general.permissions.sync");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Verify the target group exists
    auto action1 = function->AddAction_("verify_sync_group_exists");
    VerifyGroupExists(action1);

    // Remove the revoked endpoints
    auto action2 = function->AddAction_("remove_revoked_permissions");
    RemoveRevokedPermissions(action2);

    // Grant the added endpoints
    auto action3 = function->AddAction_("insert_granted_permissions");
    InsertGrantedPermissions(action3);

    // Setup Custom Process
    function->SetupCustomProcess_([action1, action2, action3](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }
        if(!action3->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action3->get_custom_error(), action3->get_custom_error_code());
            return;
        }

        // A single reload covers the whole batch
        StructBX::Security::PermissionsManager::LoadPermissions_();

        auto revoked = self.GetParameter_("remove");
        auto granted = self.GetParameter_("add");

        Poco::JSON::Object::Ptr json = new Poco::JSON::Object();
        json->set("revoked", revoked != self.get_parameters().end() ? revoked->get()->ToString_() : "");
        json->set("granted", granted != self.get_parameters().end() ? granted->get()->ToString_() : "");

        self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, json, "OK.");
    });

    get_functions()->push_back(function);
}

void Permissions::Sync::VerifyGroupExists(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier "
        "FROM groups "
        "WHERE identifier = ?"
    );
    action->SetupCondition_("condition-group-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The group you are trying to synchronize does not exist.");
            self.set_custom_error_code(ERR_PER_SYNC_GROUP_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("id_group", "", true)
    ->SetupCondition_("condition-id_group", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group ID cannot be empty.");
            return false;
        }
        return true;
    });
}

void Permissions::Sync::RemoveRevokedPermissions(StructBX::Functions::Action::Ptr action)
{
    // An empty list resolves to an empty set, so FIND_IN_SET matches nothing
    action->set_sql_code(
        "DELETE FROM permissions "
        "WHERE id_group = ? "
        "AND FIND_IN_SET(endpoint, ?) "
        "AND ? != ''"
    );
    action->AddParameter_("id_group", "", true);
    action->AddParameter_("remove", "", true);
    action->AddParameter_("remove", "", true);
}

void Permissions::Sync::InsertGrantedPermissions(StructBX::Functions::Action::Ptr action)
{
    // The endpoints table is the source of truth for the action of each route,
    // so an unknown endpoint is silently ignored instead of failing the batch.
    // The already granted rows are discarded with a LEFT JOIN and not with a
    // subquery: MySQL forbids selecting from the table it is inserting into
    // inside a subquery, but allows it in the FROM clause.
    action->set_sql_code(
        "INSERT INTO permissions (endpoint, action, id_group) "
        "SELECT e.endpoint, e.action, ? "
        "FROM endpoints e "
        "LEFT JOIN permissions p ON p.endpoint = e.endpoint AND p.id_group = ? "
        "WHERE FIND_IN_SET(e.endpoint, ?) "
        "AND ? != '' "
        "AND p.id IS NULL"
    );
    action->AddParameter_("id_group", "", true);
    action->AddParameter_("id_group", "", true);
    action->AddParameter_("add", "", true);
    action->AddParameter_("add", "", true);
}
