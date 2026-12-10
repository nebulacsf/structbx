
#include "controllers/tables/views.h"
#include "core/error_codes.h"

using namespace StructBX::Controllers::Tables;

Views::Views(Tools::FunctionData& function_data) :
    FunctionData(function_data)
    ,struct_read_(function_data)
    ,struct_read_specific_(function_data)
    ,struct_add_(function_data)
    ,struct_modify_(function_data)
    ,struct_modify_default_(function_data)
    ,struct_delete_(function_data)
{
    
}

Views::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/views/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/views/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.views.read");

    auto action = function->AddAction_("read_views_by_table");
    ReadViewsByTable(action);

    get_functions()->push_back(function);
}

void Views::Read::ReadViewsByTable(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "v.identifier AS identifier, v.name AS name, " \
            "(f.id_view_default = v.identifier) AS is_default " \
        "FROM views v " \
        "JOIN tables f ON f.identifier = v.id_table " \
        "WHERE " \
            "f.identifier = ? " \
        "ORDER BY v.id ASC"
    );

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Views::ReadSpecific::ReadSpecific(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/views/read/identifier
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/views/read/identifier", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.views.read.identifier");

    auto action = function->AddAction_("read_view_by_identifier");
    ReadViewByIdentifier(action);

    get_functions()->push_back(function);
}

void Views::ReadSpecific::ReadViewByIdentifier(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "v.identifier AS identifier, v.name AS name, " \
            "(f.id_view_default = v.identifier) AS is_default " \
        "FROM views v " \
        "JOIN tables f ON f.identifier = v.id_table " \
        "WHERE " \
            "f.identifier = ? AND v.identifier = ?"
    );

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Views::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/tables/views/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/views/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.views.add");
    
    // Action 1: Save the view
    auto action1 = function->AddAction_("insert_view");
    InsertView(action1);

    // Action 2: Keep the default view of the table pointing to an existing view
    auto action2 = function->AddAction_("set_default_on_first_view");
    SetDefaultOnFirstView(action2);

    get_functions()->push_back(function);
}

void Views::Add::SetDefaultOnFirstView(StructBX::Functions::Action::Ptr action)
{
    // The default view is filled only when the table does not have one yet, and
    // it points to the oldest view of the table, so a table created before this
    // feature also gets its first view as the default one.
    action->set_final(false);
    action->set_suppress_debug(true);
    action->set_sql_code(
        "UPDATE tables "
        "SET id_view_default = ("
            "SELECT identifier FROM views WHERE id_table = tables.identifier ORDER BY id ASC LIMIT 1"
        ") "
        "WHERE identifier = ? AND id_view_default IS NULL"
    );

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Views::Add::InsertView(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO views (identifier, name, id_table) "
        "SELECT "
            "?, ?, ?"
    );
    auto table_identifier = Tools::RandomGenerator().GenerateAlphanumericID_(20);
    action->AddParameter_("identifier", table_identifier, false);
    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Views::Modify::Modify(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/tables/views/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/views/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.views.modify");
    
    auto action1 = function->AddAction_("rename_view");
    RenameView(action1);
    get_functions()->push_back(function);
}

void Views::Modify::RenameView(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE views "
        "SET name = ? "
        "WHERE "
            "identifier = ?"
    );
    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Views::ModifyDefault::ModifyDefault(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/tables/views/default
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/views/default", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.views.default");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Verify the view belongs to the table
    auto action1 = function->AddAction_("validate_view_belongs_to_table");
    ValidateViewBelongsToTable(action1);

    // Action 2: Set the default view of the table
    auto action2 = function->AddAction_("set_default_view");
    SetDefaultView(action2);

    // Setup Custom Process
    function->SetupCustomProcess_([action1, action2](StructBX::Functions::Function& self)
    {
        // Action 1: Validate the view
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // Action 2: Set the default view
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        // Send results
        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Views::ModifyDefault::ValidateViewBelongsToTable(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code(
        "SELECT " \
            "v.identifier " \
        "FROM views v " \
        "JOIN tables f ON f.identifier = v.id_table " \
        "WHERE " \
            "f.identifier = ? AND v.identifier = ?"
    );
    action->SetupCondition_("condition-view-exists", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The view you are trying to set as default does not exist in this table.");
            self.set_custom_error_code(ERR_VIEW_DEFAULT_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("view-identifier", "", true)
    ->SetupCondition_("condition-view-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Views::ModifyDefault::SetDefaultView(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code(
        "UPDATE tables "
        "SET id_view_default = ? "
        "WHERE identifier = ?"
    );

    action->AddParameter_("view-identifier", "", true)
    ->SetupCondition_("condition-view-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Views::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function DEL /api/tables/views/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/views/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.views.delete");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Count views by table (prevent deleting last view)
    auto action_count = function->AddAction_("count_views_by_table");
    CountViewsByTable(action_count);

    // Action 2: Clear the default view pointer when it points to the deleted view
    auto action_clear_default = function->AddAction_("clear_default_view");
    ClearDefaultView(action_clear_default);

    // Action 3: Delete view
    auto action2 = function->AddAction_("delete_view");
    DeleteView(action2);

    // Setup Custom Process
    function->SetupCustomProcess_([action_count, action_clear_default, action2](StructBX::Functions::Function& self)
    {
        // Action 1: Count views
        if(!action_count->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_count->get_custom_error(), action_count->get_custom_error_code());
            return;
        }

        // Action 2: Clear the default view pointer
        if(!action_clear_default->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_clear_default->get_custom_error(), action_clear_default->get_custom_error_code());
            return;
        }

        // Action 3: Delete view
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        // Send results
        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Views::Delete::CountViewsByTable(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT COUNT(*) AS cnt "
        "FROM views "
        "WHERE id_table = (SELECT id_table FROM views WHERE identifier = ?)"
    );
    action->SetupCondition_("count-views", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        auto first = self.get_results()->First_();
        if(first->IsNull_() || first->Int_() <= 1)
        {
            self.set_custom_error("Cannot delete the last view. A table must have at least one view.");
            self.set_custom_error_code(ERR_VIEW_LAST_DELETE);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Views::Delete::ClearDefaultView(StructBX::Functions::Action::Ptr action)
{
    // The table falls back to its first view when the pointer is empty, so the
    // delete operation only has to drop the reference to the removed view.
    action->set_final(false);
    action->set_suppress_debug(true);
    action->set_sql_code(
        "UPDATE tables "
        "SET id_view_default = NULL "
        "WHERE id_view_default = ?"
    );
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Views::Delete::DeleteView(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "DELETE FROM views " \
        "WHERE identifier = ?"
    );
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}
