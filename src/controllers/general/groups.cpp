
#include "controllers/general/groups.h"
#include "core/error_codes.h"
#include "security/permissions_manager.h"
#include "tools/random_generator.h"

using namespace StructBX::Controllers::General;

Groups::Groups(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,struct_read_(function_data)
    ,struct_read_specific_(function_data)
    ,struct_add_(function_data)
    ,struct_modify_(function_data)
    ,struct_delete_(function_data)
{
    
}

Groups::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/general/groups/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/groups/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.general.groups.read");
    
    auto action1 = function->AddAction_("read_all_groups");
    ReadAllGroups(action1);

    get_functions()->push_back(function);
}

void Groups::Read::ReadAllGroups(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT g.identifier, g.`group`, g.created_at, "
        "(SELECT COUNT(*) FROM permissions p WHERE p.id_group = g.identifier) AS permissions_count "
        "FROM groups g "
        "ORDER BY g.`group` ASC"
    );
}

Groups::ReadSpecific::ReadSpecific(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/general/groups/read/identifier
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/groups/read/identifier", HTTP::EnumMethods::kHTTP_GET, "endpoint.general.groups.read.identifier");
    
    auto action1 = function->AddAction_("read_group_by_identifier");
    ReadGroupByIdentifier(action1);

    get_functions()->push_back(function);
}

void Groups::ReadSpecific::ReadGroupByIdentifier(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier, `group`, created_at "
        "FROM groups "
        "WHERE identifier = ?"
    );

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group ID cannot be empty.");
            return false;
        }
        return true;
    });
}

Groups::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/general/groups/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/groups/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.general.groups.add");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Verify if group new name don't exists yet
    auto action1 = function->AddAction_("verify_group_name_not_taken");
    VerifyGroupNameNotTaken(action1);

    // Add group
    auto action2 = function->AddAction_("insert_group");
    InsertGroup(action2);

    // Verify the source group when the permissions are copied from another one
    auto action3 = function->AddAction_("verify_copy_source_group");
    VerifyCopySourceGroup(action3);

    // Grant every endpoint to the new group ("all" preset)
    auto action4 = function->AddAction_("grant_all_endpoints");
    GrantAllEndpoints(action4);

    // Copy the permissions of another group ("copy" preset)
    auto action5 = function->AddAction_("copy_group_permissions");
    CopyGroupPermissions(action5);

    // Setup Custom Process
    function->SetupCustomProcess_([action1, action2, action3, action4, action5](StructBX::Functions::Function& self)
    {
        // Preset of permissions of the new group
        std::string preset = "all";
        auto preset_param = self.GetParameter_("preset");
        if(preset_param != self.get_parameters().end() && preset_param->get()->ToString_() != "")
            preset = preset_param->get()->ToString_();

        if(preset != "all" && preset != "none" && preset != "copy")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The permissions preset is not valid.", ERR_GRP_PRESET_INVALID);
            return;
        }

        std::string copy_from = "";
        auto copy_from_param = self.GetParameter_("copy_from");
        if(copy_from_param != self.get_parameters().end())
            copy_from = copy_from_param->get()->ToString_();

        if(preset == "copy" && copy_from == "")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "You must select the group to copy the permissions from.", ERR_GRP_COPY_FROM_NOT_FOUND);
            return;
        }

        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // The source group is verified before inserting, so a bad copy_from does
        // not leave a group behind without permissions
        if(preset == "copy")
        {
            action3->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(copy_from)), "copy_from");
            if(!action3->Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action3->get_custom_error(), action3->get_custom_error_code());
                return;
            }
        }

        // Set identifier
        Tools::RandomGenerator rg;
        auto identifier = rg.GenerateAlphanumericID_(20);
        action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(identifier)), "identifier");
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        // Preset: all / none / copy
        if(preset == "all")
        {
            action4->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(identifier)), "id_group");
            if(!action4->Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action4->get_custom_error(), action4->get_custom_error_code());
                return;
            }
        }
        else if(preset == "copy")
        {
            action5->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(identifier)), "id_group");
            action5->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(copy_from)), "copy_from");
            if(!action5->Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action5->get_custom_error(), action5->get_custom_error_code());
                return;
            }
        }

        // The in-memory permissions of the new group are only known after a reload
        StructBX::Security::PermissionsManager::LoadPermissions_();

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });

    get_functions()->push_back(function);
}

void Groups::Add::VerifyGroupNameNotTaken(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier "
        "FROM groups "
        "WHERE `group` = ?"
    );
    action->SetupCondition_("condition-group-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("This group is already registered.");
            self.set_custom_error_code(ERR_GRP_DUP_NAME);
            return false;
        }

        return true;
    });

    action->AddParameter_("group", "", true)
    ->SetupCondition_("condition-group", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group name cannot be empty.");
            return false;
        }
        return true;
    });
}
void Groups::Add::InsertGroup(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("INSERT INTO groups (`identifier`, `group`) VALUES (?, ?)");
    action->AddParameter_("identifier", "", false);
    action->AddParameter_("group", "", true);
}

void Groups::Add::VerifyCopySourceGroup(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier "
        "FROM groups "
        "WHERE identifier = ?"
    );
    action->SetupCondition_("condition-copy-from-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The group you are trying to copy the permissions from does not exist.");
            self.set_custom_error_code(ERR_GRP_COPY_FROM_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("copy_from", "", false)
    ->SetupCondition_("condition-copy_from", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The source group identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Groups::Add::GrantAllEndpoints(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO permissions (endpoint, action, id_group) "
        "SELECT endpoint, action, ? FROM endpoints"
    );
    action->AddParameter_("id_group", "", false);
}

void Groups::Add::CopyGroupPermissions(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO permissions (endpoint, action, id_group) "
        "SELECT endpoint, action, ? FROM permissions "
        "WHERE id_group = ?"
    );
    action->AddParameter_("id_group", "", false);
    action->AddParameter_("copy_from", "", false);
}

Groups::Modify::Modify(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/general/groups/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/groups/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.general.groups.modify");
    
    // Verify if group don't exists
    auto action1 = function->AddAction_("verify_group_exists");
    VerifyGroupExists(action1);

    // Verify if group new name don't exists yet
    auto action2 = function->AddAction_("verify_group_new_name");
    VerifyGroupNewName(action2);

    // Modify group
    auto action3 = function->AddAction_("update_group_name");
    UpdateGroupName(action3);

    get_functions()->push_back(function);
}

void Groups::Modify::VerifyGroupExists(StructBX::Functions::Action::Ptr action)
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
            self.set_custom_error("The group you are trying to modify does not exist.");
            self.set_custom_error_code(ERR_ACTION_FAILED);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group ID cannot be empty.");
            return false;
        }
        return true;
    });
}

void Groups::Modify::VerifyGroupNewName(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier "
        "FROM groups "
        "WHERE `group` = ?"
    );
    action->SetupCondition_("condition-group-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("This group name is already registered.");
            self.set_custom_error_code(ERR_GRP_DUP_NAME);
            return false;
        }

        return true;
    });

    action->AddParameter_("group", "", true)
    ->SetupCondition_("condition-group", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The group name cannot be empty.");
            return false;
        }
        return true;
    });
}

void Groups::Modify::UpdateGroupName(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("UPDATE groups SET `group` = ? WHERE identifier = ?");
    action->AddParameter_("group", "", true);
    action->AddParameter_("identifier", "", true);

}

Groups::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/general/groups/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/general/groups/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.general.groups.delete");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Count groups (prevent deleting last group)
    auto action_count = function->AddAction_("count_groups");
    CountGroups(action_count);

    // Action 2: Delete the permissions owned by the group (there is no foreign key
    // on permissions.id_group, so they would be left orphaned)
    auto action_permissions = function->AddAction_("delete_group_permissions");
    DeleteGroupPermissions(action_permissions);

    // Action 3: Delete group
    auto action2 = function->AddAction_("delete_group");
    DeleteGroup(action2);

    // Setup Custom Process
    function->SetupCustomProcess_([action_count, action_permissions, action2](StructBX::Functions::Function& self)
    {
        // Action 1: Count groups
        if(!action_count->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_count->get_custom_error(), action_count->get_custom_error_code());
            return;
        }

        // Action 2: Delete the permissions of the group
        if(!action_permissions->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_permissions->get_custom_error(), action_permissions->get_custom_error_code());
            return;
        }

        // Action 3: Delete group
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        // The in-memory permissions still hold the deleted group
        StructBX::Security::PermissionsManager::LoadPermissions_();

        // Send results
        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok");
    });

    get_functions()->push_back(function);
}

void Groups::Delete::CountGroups(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("SELECT COUNT(*) AS cnt FROM groups");
    action->SetupCondition_("count-groups", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        auto first = self.get_results()->First_();
        if(first->IsNull_() || first->Int_() <= 1)
        {
            self.set_custom_error("Cannot delete the last group. There must be at least one group.");
            self.set_custom_error_code(ERR_GRP_LAST_DELETE);
            return false;
        }

        return true;
    });
}

void Groups::Delete::DeleteGroupPermissions(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("DELETE FROM permissions WHERE id_group = ?");
    action->AddParameter_("identifier", "", true);
}

void Groups::Delete::DeleteGroup(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("DELETE FROM groups WHERE identifier = ?");
    action->AddParameter_("identifier", "", true);

}
