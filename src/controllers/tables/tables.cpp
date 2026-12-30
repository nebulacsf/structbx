
#include <cstdlib>

#include "controllers/tables/tables.h"
#include "controllers/tables/column_types.h"
#include "functions/action.h"
#include "tools/dvalue.h"
#include "tools/random_generator.h"
#include "core/error_codes.h"
#include "core/resource_state.h"
#include <Poco/JSON/Object.h>

using namespace StructBX::Controllers::Tables;

Tables::Tables(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,function_data_(function_data)
    ,function_columns_(function_data)
    ,function_permissions_(function_data)
    ,function_row_policy_(function_data)
    ,function_views_(function_data)
    ,function_filters_(function_data)
    ,function_sorts_(function_data)
    ,struct_read_(function_data)
    ,struct_read_specific_(function_data)
    ,struct_add_(function_data)
    ,struct_modify_(function_data)
    ,struct_delete_(function_data)
    ,struct_restore_(function_data)
    ,struct_purge_(function_data)
    ,struct_trash_(function_data)
    ,struct_duplicate_(function_data)
{

}

Tables::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/read
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action1: Read all tables en database
    auto action1 = function->AddAction_("read_tables_by_database");
    ReadTablesByDatabase(action1);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action1](StructBX::Functions::Function& self)
    {
        // Action1: Read all tables en database
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Table not found in current database.", ERR_TBL_NOT_FOUND);
            return;
        }

        // Iterate over results
        for(auto row : *action1->get_results())
        {
            // Get table identifier
            auto identifier = row->ExtractField_("identifier");
            if(identifier->IsNull_())
                continue;

            // Action 2: COUNT
            auto action2 = Functions::Action("count_table_records");
            action2.set_sql_code(
                "SELECT COUNT(1) AS total " \
                "FROM " + database_id + "." + identifier.get()->ToString_());
            if(!action2.Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to count table records.", ERR_ACTION_FAILED);
                return;
            }

            // Get results. The driver may report the count as an integer, a
            // float or a text, so the type is checked instead of assumed.
            auto total = action2.get_results()->First_();
            if(total->IsNull_())
                continue;

            long total_records = 0;
            switch(total->get_value()->get_type())
            {
                case Tools::DValue::Type::kInteger:
                    total_records = total->Int_();
                    break;
                case Tools::DValue::Type::kFloat:
                    total_records = static_cast<long>(total->Float_());
                    break;
                case Tools::DValue::Type::kString:
                    total_records = std::strtol(total->ToString_().c_str(), nullptr, 10);
                    break;
                default:
                    break;
            }

            row->AddField_("total", Tools::DValue::Ptr(new Tools::DValue(static_cast<int>(total_records))));
        }

        // JSON Results
        auto json_results = action1->CreateJSONResult_();

        // Send results
        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_results);
    });

    get_functions()->push_back(function);
}

void Tables::Read::ReadTablesByDatabase(StructBX::Functions::Action::Ptr action)
{
    // Without the optional state parameter the listing keeps its historical
    // behaviour and hides the archived tables, which are then only reachable by
    // their identifier. The archived ones are read with state=archived, so the
    // settings screen can list them and restore them.
    //
    // The placeholder appears twice because the same value decides both branches
    // of the condition, and every placeholder consumes its own bound parameter.
    action->set_sql_code(
        "SELECT identifier, name, state, public_form, description, id_column_display, created_at " \
        "FROM tables " \
        "WHERE " \
            "id_database = ? " \
            "AND deleted_at IS NULL " \
            "AND ((? = '' AND state != 'archived') OR state = ?)"
    );
    action->AddParameter_("database_identifier", get_database_id(), false);

    // An empty value means "no filter": only a state of the shared vocabulary
    // narrows the listing.
    auto state_condition = [](Query::Parameter::Ptr param)
    {
        const std::string selected = param->ToString_();
        if(selected == "" || Core::ResourceState::IsValid_(selected))
            return true;

        param->set_error("The table status is not valid.");
        return false;
    };

    action->AddParameter_("state", "", true)->SetupCondition_("condition-state", Query::ConditionType::kError, state_condition);
    action->AddParameter_("state", "", true)->SetupCondition_("condition-state", Query::ConditionType::kError, state_condition);
}

Tables::ReadSpecific::ReadSpecific(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/read/identifier
    StructBX::Functions::Function::Ptr function1 =
        std::make_shared<StructBX::Functions::Function>("/api/tables/read/identifier", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.read.identifier");

    // Action1: Read specific table by identifier
    auto action1 = function1->AddAction_("read_table_by_identifier");
    ReadTableByIdentifier(action1);

    get_functions()->push_back(function1);
}

void Tables::ReadSpecific::ReadTableByIdentifier(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "t.identifier, t.name, t.state, t.public_form, t.description, t.id_column_display, t.date_format, t.created_at " \
            ",t.id_database, d.name AS database_name, t.deleted_at " \
        "FROM tables t " \
        "LEFT JOIN `databases` d ON d.identifier = t.id_database " \
        "WHERE " \
            "t.identifier = ? "
    );

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Tables::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/tables/add
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.add");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Lambda function to delete table (error case)
    auto delete_table = [](std::string table_identifier)
    {
        // Delete from tables
        StructBX::Functions::Action tmp_action("");
        tmp_action.set_sql_code("DELETE FROM tables WHERE identifier = ?");
        tmp_action.AddParameter_("identifier", table_identifier, false);
        tmp_action.Work_();
    };

    // Action 1: Verify that the table name don't exists in current database
    auto action1 = function->AddAction_("verify_table_name_not_taken");
    VerifyTableNameNotTaken(action1);

    // Action 2: Add the new table
    auto action2 = function->AddAction_("insert_table_metadata");
    InsertTableMetadata(action2);

    // Action: Add default view
    auto add_view = function->AddAction_("add_view");
    AddView(add_view);

    // Action: Add default column
    auto add_default_column = function->AddAction_("add_default_column");
    AddDefaultColumn(add_default_column);

    // Action: Set default column as display column
    auto set_display_column = function->AddAction_("set_display_column");
    SetDefaultColumnDisplay(set_display_column);

    // Action 3_1: Add table permissions to current user
    auto action3_1 = function->AddAction_("grant_creator_full_permissions");
    GrantCreatorFullPermissions(action3_1);

    // Action 4: Create the table
    auto action4 = function->AddAction_("create_mysql_table");

    // Setup Custom Process
    auto database_id = get_database_id();
    function->SetupCustomProcess_(
        [
            add_default_column, delete_table, database_id, action1, action2
            ,action3_1, action4, add_view, set_display_column
        ](StructBX::Functions::Function& self)
    {
        Tools::RandomGenerator rg;
        auto table_identifier = rg.GenerateAlphanumericID_(20);

        // Action 1: Verify that the table name don't exists in current database
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Table name verification failed.", ERR_TBL_NOT_FOUND);
            return;
        }
        // Action 2: Add the new table
        action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(table_identifier)), "identifier");
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Failed to add new table.", ERR_TBL_CREATE_FAIL);
            return;
        }

        // Action 3_1: Add table permissions to current user
        action3_1->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(table_identifier)), "table_identifier");
        if(!action3_1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action3_1->get_custom_error(), action3_1->get_custom_error_code());
            return;
        }

        // Action: Add default view
        auto view_identifier = rg.GenerateAlphanumericID_(20);
        add_view->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(view_identifier)), "identifier");
        add_view->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(table_identifier)), "table_identifier");
        if(!add_view->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, add_view->get_custom_error(), add_view->get_custom_error_code());
            return;
        }

        // Action: Add default column
        auto default_column = rg.GenerateAlphanumericID_(20);
        add_default_column->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(default_column)), "identifier");
        add_default_column->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(table_identifier)), "table_identifier");
        if(!add_default_column->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, add_default_column->get_custom_error(), add_default_column->get_custom_error_code());
            return;
        }

        // Action: Set default column as display column
        set_display_column->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(default_column)), "id_column_display");
        set_display_column->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(table_identifier)), "table_identifier");
        if(!set_display_column->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, set_display_column->get_custom_error(), set_display_column->get_custom_error_code());
            delete_table(table_identifier);
            return;
        }

        // Action 4: Create the table
        action4->set_sql_code(
            "CREATE TABLE " + database_id + "." + table_identifier + " " \
            "(" \
                "id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, " \
                "identifier VARCHAR(20) NOT NULL UNIQUE, " \
                "" + default_column + " VARCHAR(500) NULL, " \
                "_structbx_column_created_at DATETIME DEFAULT CURRENT_TIMESTAMP, " \
                "_structbx_column_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, " \
                "_structbx_column_user_owner VARCHAR(20) NULL, " \
                "_structbx_column_colorHeader VARCHAR(100) DEFAULT NULL, " \
                "INDEX (_structbx_column_created_at) USING BTREE, " \
                "INDEX (_structbx_column_updated_at) USING BTREE, " \
                "INDEX (_structbx_column_user_owner) USING BTREE, " \
                "INDEX (_structbx_column_colorHeader) USING BTREE " \
            ")"
        );
        if(!action4->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create the table.", ERR_TBL_CREATE_FAIL);
            delete_table(table_identifier);

            return;
        }

        // Create the directory to store files
        try
        {
            auto directory = Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
            directory += "/" + database_id + "/" + table_identifier;
            Poco::File file(directory);
            if(file.exists())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
                return;
            }
            if(!file.createDirectory())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create table file directory.", ERR_DB_DIR_CREATE_FAIL);
                delete_table(table_identifier);
                return;
            }

            // Send results
            self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
        }
        catch(Poco::FileException& e)
        {
            delete_table(table_identifier);
            StructBX::Tools::OutputLogger::Debug_("Error on controllers/tables/tables.cpp on Add::Add(): " + e.displayText());
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create form file directory.", ERR_DB_DIR_CREATE_FAIL);
            return;
        }
        catch(std::exception& e)
        {
            delete_table(table_identifier);
            StructBX::Tools::OutputLogger::Debug_("Error on controllers/tables/tables.cpp on Add::Add(): " + std::string(e.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create form file directory.", ERR_DB_DIR_CREATE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });

    get_functions()->push_back(function);
}

void Tables::Add::VerifyTableNameNotTaken(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT id FROM tables WHERE name = ? AND id_database = (SELECT id FROM `databases` WHERE identifier = ?) AND deleted_at IS NULL");
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A table with this name already exists in this database.");
            self.set_custom_error_code(ERR_TBL_CREATE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("id_database", get_database_id(), false);
}

void Tables::Add::InsertTableMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("INSERT INTO tables (identifier, name, state, public_form, description, id_database) VALUES (?, ?, ?, ?, ?, ?)");

    action->AddParameter_("identifier", "", false);
    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kString))
        {
            param->set_error("The name must be a string.");
            return false;
        }
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        if(param->get_value()->ToString_().size() < 3)
        {
            param->set_error("The name must be at least 3 characters.");
            return false;
        }
        return true;
    });
    action->AddParameter_("state", std::string(Core::ResourceState::Active), true)
    ->SetupCondition_("condition-state", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!Core::ResourceState::IsValid_(param->ToString_()))
        {
            param->set_error("The table status is not valid.");
            return false;
        }
        return true;
    });
    action->AddParameter_("public_form", 0, true);
    action->AddParameter_("description", "", true);
    action->AddParameter_("id_database", get_database_id(), false);
}

void Tables::Add::GrantCreatorFullPermissions(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO tables_permissions (identifier, `read`, `add`, `modify`, `delete`, id_user, id_table) " \
        "SELECT ?, 1, 1, 1, 1, ?, ?"
    );

    auto identifier = Tools::RandomGenerator().GenerateAlphanumericID_(20);
    action->AddParameter_("identifier", identifier, false);
    action->AddParameter_("user_id", get_id_user(), false);
    action->AddParameter_("table_identifier", 0, false);
}

void Tables::Add::AddView(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO views (identifier, name, id_table) " \
        "VALUES (?, ?, ?)"
    );

    action->AddParameter_("identifier", "", false);
    action->AddParameter_("name", "Default", false);
    action->AddParameter_("table_identifier", 0, false);
}

void Tables::Add::AddDefaultColumn(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO tables_columns (identifier, name, column_type, id_table) " \
        "VALUES (?, ?, ?, ?)"
    );

    action->AddParameter_("identifier", "", false);
    action->AddParameter_("name", "Default", false);
    action->AddParameter_("column_type", std::string(ColumnType::Text), false);
    action->AddParameter_("table_identifier", 0, false);
}

void Tables::Add::SetDefaultColumnDisplay(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE tables SET id_column_display = ? WHERE identifier = ?"
    );

    action->AddParameter_("id_column_display", "", false);
    action->AddParameter_("table_identifier", 0, false);
}

Tables::Modify::Modify(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/tables/modify
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.modify");

    // Action 1: Verify tables existence
    auto action1 = function->AddAction_("verify_table_exists");
    VerifyTableExists(action1);

    // Action 2: Verify that the table identifier don't exists
    auto action2 = function->AddAction_("verify_table_new_name");
    VerifyTableNewName(action2);

    // Action 3: Modify table
    auto action3 = function->AddAction_("update_table_metadata");
    UpdateTableMetadata(action3);

    get_functions()->push_back(function);
}

void Tables::Modify::VerifyTableExists(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("SELECT id FROM tables WHERE identifier = ? AND id_database = ? AND deleted_at IS NULL");
    action->set_final(false);
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() != 1)
        {
            self.set_custom_error("The requested table does not exist.");
            self.set_custom_error_code(ERR_TBL_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-id", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_identifier", get_database_id(), false);
}

void Tables::Modify::VerifyTableNewName(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT id FROM tables WHERE name = ? AND identifier != ? AND id_database = ? AND deleted_at IS NULL");
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A table with this name already exists in this database.");
            self.set_custom_error_code(ERR_TBL_UPDATE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_id", get_database_id(), false);
}

void Tables::Modify::UpdateTableMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE tables " \
        "SET name = ?, state = ?, public_form = ?, description = ?, id_column_display = ?, date_format = ? " \
        "WHERE identifier = ? AND id_database = ?"
    );

    // Parameters and conditions
    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kString))
        {
            param->set_error("The name must be a string.");
            return false;
        }
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        if(param->get_value()->ToString_().size() < 3)
        {
            param->set_error("The name must be at least 3 characters.");
            return false;
        }
        return true;
    });
    action->AddParameter_("state", std::string(Core::ResourceState::Active), true)
    ->SetupCondition_("condition-state", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!Core::ResourceState::IsValid_(param->ToString_()))
        {
            param->set_error("The table status is not valid.");
            return false;
        }
        return true;
    });
    action->AddParameter_("public_form", 0, true);
    action->AddParameter_("description", "", true);
    action->AddParameter_("id_column_display", Tools::DValue::Ptr(new Tools::DValue()), true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
    if(param->get_value()->ToString_() == "")
            param->set_value(Tools::DValue::Ptr(new Tools::DValue()));
        return true;
    });

    // Date format preference. Only a known key is accepted so the frontend
    // never sends an arbitrary pattern to the formatter (#170).
    action->AddParameter_("date_format", std::string("locale"), true)
    ->SetupCondition_("condition-date-format", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        auto value = param->get_value();
        if(value->TypeIsIqual_(StructBX::Tools::DValue::Type::kEmpty) || value->ToString_() == "")
        {
            param->set_value(Tools::DValue::Ptr(new Tools::DValue("locale")));
            return true;
        }

        const std::string selected = value->ToString_();
        if(selected != "locale" && selected != "iso" && selected != "dmy" && selected != "mdy")
        {
            param->set_error("The date format is not valid.");
            return false;
        }
        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_id", get_database_id(), false);
}

Tables::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function DEL /api/tables/delete
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.delete");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Verify table existence
    auto action1 = function->AddAction_("verify_table_exists_for_delete");
    VerifyTableExistsForDelete(action1);

    // Action 2: Delete table record
    auto action2 = function->AddAction_("delete_table_metadata");
    DeleteTableMetadata(action2);

    // Setup Custom Process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action1, action2](StructBX::Functions::Function& self)
    {
        // Action 1: Verify tables existence
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Table existence verification failed.", ERR_TBL_NOT_FOUND);
            return;
        }

        auto identifier = self.GetParameter_("identifier");
        if(identifier == action1->get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Table identifier not provided.", ERR_TBL_ID_EMPTY);
            return;
        }

        // Action 2: Mark the table as deleted. The physical table, its records and
        // its uploaded files stay until the purge, which is what makes the deletion
        // recoverable. Every read of the metadata already hides a deleted table.
        self.IdentifyParameters_(action2);
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to delete table record.", ERR_TBL_DELETE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Tables::Delete::VerifyTableExistsForDelete(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("SELECT identifier FROM tables WHERE identifier = ? AND id_database = ? AND deleted_at IS NULL");
    action->set_final(false);
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() != 1)
        {
            self.set_custom_error("The requested table does not exist.");
            self.set_custom_error_code(ERR_TBL_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_identifier", get_database_id(), false);
}

void Tables::Delete::DeleteTableMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("UPDATE tables SET deleted_at = current_timestamp() WHERE identifier = ? AND id_database = ?");
    action->AddParameter_("identifier", "", true);
    action->AddParameter_("database_identifier", get_database_id(), false);
}

Tables::Restore::Restore(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/tables/restore
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/restore", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.restore");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action1 = function->AddAction_("verify_deleted_table_exists");
    VerifyDeletedTableOwnership(action1);

    // The name of a table is free again once it is in the trash, so another
    // table of the database can take it while this one waits. That is checked
    // apart from the existence one: the two failures need different messages,
    // and telling the user the table is not in the trash when it is would send
    // them looking in the wrong place.
    auto action_name = function->AddAction_("verify_table_name_available");
    VerifyTableNameAvailable(action_name);

    auto action2 = function->AddAction_("restore_table_metadata");
    RestoreTable(action2);

    function->SetupCustomProcess_([action1, action_name, action2](StructBX::Functions::Function& self)
    {
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        self.IdentifyParameters_(action_name);
        if(!action_name->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_name->get_custom_error(), action_name->get_custom_error_code());
            return;
        }

        self.IdentifyParameters_(action2);
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to restore the table.", ERR_TBL_RESTORE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Tables::Restore::VerifyDeletedTableOwnership(StructBX::Functions::Action::Ptr action)
{
    // Only a table that is really in the trash of the active database can come
    // back. Any other identifier is rejected here, before the name check runs.
    action->set_sql_code(
        "SELECT t.identifier " \
        "FROM tables t " \
        "WHERE t.identifier = ? AND t.id_database = ? AND t.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-deleted-table", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The requested table cannot be restored from the trash.");
            self.set_custom_error_code(ERR_TBL_RESTORE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_identifier", get_database_id(), false);
}

void Tables::Restore::VerifyTableNameAvailable(StructBX::Functions::Action::Ptr action)
{
    // The name is looked up among the live tables of the same database, exactly
    // like the add and the modify do, so the three agree on what a taken name is.
    action->set_sql_code(
        "SELECT t.identifier " \
        "FROM tables t " \
        "WHERE t.identifier = ? AND t.id_database = ? AND t.deleted_at IS NOT NULL " \
            "AND EXISTS (SELECT 1 FROM tables o WHERE o.id_database = t.id_database " \
                "AND o.deleted_at IS NULL AND o.name = t.name)"
    );
    action->set_final(false);
    action->SetupCondition_("verify-table-name-available", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("Another table of this database already uses that name.");
            self.set_custom_error_code(ERR_TBL_RESTORE_NAME_TAKEN);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true);
    action->AddParameter_("database_identifier", get_database_id(), false);
}

void Tables::Restore::RestoreTable(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE tables SET deleted_at = NULL, state = ? " \
        "WHERE identifier = ? AND id_database = ? AND deleted_at IS NOT NULL"
    );
    action->AddParameter_("state", std::string(Core::ResourceState::Active), false);
    action->AddParameter_("identifier", "", true);
    action->AddParameter_("database_identifier", get_database_id(), false);
}

Tables::Purge::Purge(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function DEL /api/tables/purge
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/purge", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.purge");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action1 = function->AddAction_("verify_deleted_table_for_purge");
    VerifyDeletedTableForPurge(action1);

    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action1](StructBX::Functions::Function& self)
    {
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        const std::string identifier =
            action1->get_results()->begin()->get()->ExtractField_("identifier")->ToString_();

        const std::string error = PurgeTable_(self, database_id, identifier);
        if(!error.empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, error, ERR_TBL_PURGE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Tables::Purge::VerifyDeletedTableForPurge(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier FROM tables " \
        "WHERE identifier = ? AND id_database = ? AND deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-deleted-table", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The requested table is not in the trash.");
            self.set_custom_error_code(ERR_TBL_PURGE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_identifier", get_database_id(), false);
}

std::string Tables::Purge::PurgeTable_(StructBX::Functions::Function& self, const std::string& id_database, const std::string& identifier)
{
    // The purge is the destructive path the old delete was: physical first,
    // metadata second, so a failure never leaves a physical table no metadata
    // claims. Every step is idempotent because DDL cannot be rolled back.

    // Record snapshots of the table
    auto delete_trash = self.AddAction_("purge_table_trash_rows");
    delete_trash->set_suppress_debug(true);
    delete_trash->set_sql_code("DELETE FROM `trash_rows` WHERE `id_table` = ?");
    delete_trash->AddParameter_("identifier", identifier, false);
    if(!delete_trash->Work_())
        return "Failed to delete the trashed records of the table.";

    // Physical table, with its records
    auto drop = self.AddAction_("purge_drop_table");
    drop->set_suppress_debug(true);
    drop->set_sql_code("DROP TABLE IF EXISTS `" + id_database + "`.`" + identifier + "`");
    if(!drop->Work_())
        return "Failed to drop the physical table.";

    // Metadata row: cascades to columns, views, permissions and changes
    auto delete_table = self.AddAction_("purge_table_metadata");
    delete_table->set_suppress_debug(true);
    delete_table->set_sql_code("DELETE FROM tables WHERE identifier = ? AND id_database = ? AND deleted_at IS NOT NULL");
    delete_table->AddParameter_("identifier", identifier, false);
    delete_table->AddParameter_("database_identifier", id_database, false);
    if(!delete_table->Work_())
        return "Failed to delete the table metadata.";

    // Uploaded files of the table
    try
    {
        auto directory = StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
        directory += "/" + id_database + "/" + identifier;
        Poco::File file(directory);
        if(file.exists())
            file.remove(true);
    }
    catch(Poco::FileException& e)
    {
        StructBX::Tools::OutputLogger::Debug_("Error on controllers/tables/tables.cpp on Purge::PurgeTable_(): " + e.displayText());
        return "Failed to delete the table file directory.";
    }
    catch(std::exception& e)
    {
        StructBX::Tools::OutputLogger::Debug_("Error on controllers/tables/tables.cpp on Purge::PurgeTable_(): " + std::string(e.what()));
        return "Failed to delete the table file directory.";
    }

    return "";
}

Tables::Duplicate::Duplicate(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/tables/duplicate
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/duplicate", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.duplicate");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: verify that the source table exists in the current database
    auto action1 = function->AddAction_("verify_source_table");
    VerifySourceTable(action1);

    // Action 2: verify that the new name is free in the current database
    auto action2 = function->AddAction_("verify_new_table_name");
    VerifyNewNameNotTaken(action2);

    auto database_id = get_database_id();

    // Setup Custom Process
    function->SetupCustomProcess_([database_id, action1, action2](StructBX::Functions::Function& self)
    {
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

        auto source_param = self.GetParameter_("source-identifier");
        auto name_param = self.GetParameter_("name");
        if(source_param == self.get_parameters().end() || name_param == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The source table identifier and the new name are required.", ERR_TBL_ID_EMPTY);
            return;
        }

        const std::string source_identifier = source_param->get()->ToString_();
        const std::string new_name = name_param->get()->ToString_();

        Tools::RandomGenerator rg;
        const std::string new_identifier = rg.GenerateAlphanumericID_(20);
        const std::string source_path = database_id + "." + source_identifier;
        const std::string new_path = database_id + "." + new_identifier;
        bool physical_table_created = false;

        // Removes every trace of the duplicate. Called on any failure so a
        // half copied table never stays behind (#189).
        auto cleanup = [&self, &new_identifier, &new_path, &physical_table_created]()
        {
            if(physical_table_created)
            {
                auto drop = self.AddAction_("duplicate_cleanup_drop");
                drop->set_suppress_debug(true);
                drop->set_sql_code("DROP TABLE IF EXISTS " + new_path);
                drop->Work_();
            }

            // Child rows of the copied views are removed first, otherwise the
            // DELETE on views would leave them orphaned (#189).
            const std::vector<std::string> views_children =
            {
                "views_columns", "views_filters", "views_sorts", "views_permissions"
            };

            for(const auto& child : views_children)
            {
                auto cleanup_child = self.AddAction_("duplicate_cleanup_views_" + child);
                cleanup_child->set_suppress_debug(true);
                cleanup_child->set_sql_code(
                    "DELETE FROM " + child + " WHERE id_view IN (SELECT identifier FROM views WHERE id_table = ?)"
                );
                cleanup_child->AddParameter_("identifier", new_identifier, false);
                cleanup_child->Work_();
            }

            auto cleanup_view = self.AddAction_("duplicate_cleanup_views");
            cleanup_view->set_suppress_debug(true);
            cleanup_view->set_sql_code("DELETE FROM views WHERE id_table = ?");
            cleanup_view->AddParameter_("identifier", new_identifier, false);
            cleanup_view->Work_();

            auto cleanup_permissions = self.AddAction_("duplicate_cleanup_permissions");
            cleanup_permissions->set_suppress_debug(true);
            cleanup_permissions->set_sql_code("DELETE FROM tables_permissions WHERE id_table = ?");
            cleanup_permissions->AddParameter_("identifier", new_identifier, false);
            cleanup_permissions->Work_();

            auto cleanup_columns = self.AddAction_("duplicate_cleanup_columns");
            cleanup_columns->set_suppress_debug(true);
            cleanup_columns->set_sql_code("DELETE FROM tables_columns WHERE id_table = ?");
            cleanup_columns->AddParameter_("identifier", new_identifier, false);
            cleanup_columns->Work_();

            auto cleanup_table = self.AddAction_("duplicate_cleanup_table");
            cleanup_table->set_suppress_debug(true);
            cleanup_table->set_sql_code("DELETE FROM tables WHERE identifier = ?");
            cleanup_table->AddParameter_("identifier", new_identifier, false);
            cleanup_table->Work_();
        };

        // Action: read the source table metadata
        auto read_table = self.AddAction_("duplicate_read_source_table");
        read_table->set_suppress_debug(true);
        read_table->set_sql_code(
            "SELECT state, public_form, description, id_column_display, date_format " \
            "FROM tables WHERE identifier = ? AND id_database = ?"
        );
        read_table->AddParameter_("identifier", source_identifier, false);
        read_table->AddParameter_("database_identifier", database_id, false);
        if(!read_table->Work_() || read_table->get_results()->size() < 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The requested table does not exist.", ERR_TBL_NOT_FOUND);
            return;
        }

        auto source_metadata = (*read_table->get_results()->begin());
        std::string source_state = Tables::Duplicate::ReadField_(source_metadata, "state");
        std::string source_public_form = Tables::Duplicate::ReadField_(source_metadata, "public_form");
        std::string source_description = Tables::Duplicate::ReadField_(source_metadata, "description");
        std::string source_display = Tables::Duplicate::ReadField_(source_metadata, "id_column_display");
        std::string source_date_format = Tables::Duplicate::ReadField_(source_metadata, "date_format");

        // Action: insert the new table metadata
        auto insert_table = self.AddAction_("duplicate_insert_table");
        insert_table->set_suppress_debug(true);
        insert_table->set_sql_code(
            "INSERT INTO tables (identifier, name, state, public_form, description, date_format, id_database) " \
            "VALUES (?, ?, ?, ?, ?, ?, ?)"
        );
        insert_table->AddParameter_("identifier", new_identifier, false);
        insert_table->AddParameter_("name", new_name, false);
        // The copy always starts active: copying the state of the source would
        // produce an invisible duplicate when the source is archived or paused.
        insert_table->AddParameter_("state", std::string(Core::ResourceState::Active), false);
        insert_table->AddParameter_("public_form", source_public_form.empty() ? std::string("0") : source_public_form, false);
        insert_table->AddParameter_("description", source_description, false);

        // The display preference follows the copy, so both tables render their
        // dates the same way (#170).
        if(source_date_format.empty())
            insert_table->AddParameter_("date_format", Tools::DValue::Ptr(new Tools::DValue()), false);
        else
            insert_table->AddParameter_("date_format", source_date_format, false);

        insert_table->AddParameter_("database_identifier", database_id, false);
        if(!insert_table->Work_())
        {
            cleanup();
            self.JSONResponse_(
                HTTP::Status::kHTTP_BAD_REQUEST,
                "Failed to create the metadata of the duplicated table.",
                ERR_TBL_DUPLICATE_FAIL
            );
            return;
        }

        // Action: read the source columns
        auto read_columns = self.AddAction_("duplicate_read_source_columns");
        read_columns->set_suppress_debug(true);
        read_columns->set_sql_code(
            "SELECT identifier, name, column_type, position, required, default_value, link_to, description, multiple " \
            "FROM tables_columns WHERE id_table = ? ORDER BY position ASC"
        );
        read_columns->AddParameter_("identifier", source_identifier, false);
        if(!read_columns->Work_())
        {
            cleanup();
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Failed to read the source table columns.", ERR_TBL_DUPLICATE_FAIL);
            return;
        }

        // Copy the metadata of each column with a fresh identifier, because the
        // identifier is also the physical column name and must stay unique.
        std::vector<std::pair<std::string, std::string>> column_map;
        std::string new_display_column = "";

        for(auto& row : *read_columns->get_results())
        {
            std::string old_column = Tables::Duplicate::ReadField_(row, "identifier");
            std::string column_name = Tables::Duplicate::ReadField_(row, "name");
            std::string column_type = Tables::Duplicate::ReadField_(row, "column_type");
            std::string column_position = Tables::Duplicate::ReadField_(row, "position");
            std::string column_required = Tables::Duplicate::ReadField_(row, "required");
            std::string column_default = Tables::Duplicate::ReadField_(row, "default_value");
            std::string column_link_to = Tables::Duplicate::ReadField_(row, "link_to");
            std::string column_description = Tables::Duplicate::ReadField_(row, "description");
            std::string column_multiple = Tables::Duplicate::ReadField_(row, "multiple");

            // Self references follow the duplicate, not the original (#189).
            if(column_link_to == source_identifier)
                column_link_to = new_identifier;

            const std::string new_column = rg.GenerateAlphanumericID_(20);
            column_map.emplace_back(old_column, new_column);

            if(!source_display.empty() && old_column == source_display)
                new_display_column = new_column;

            auto insert_column = self.AddAction_("duplicate_insert_column");
            insert_column->set_suppress_debug(true);
            insert_column->set_sql_code(
                "INSERT INTO tables_columns " \
                "(identifier, name, column_type, position, required, default_value, link_to, description, id_table, multiple) " \
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            insert_column->AddParameter_("identifier", new_column, false);
            insert_column->AddParameter_("name", column_name, false);
            insert_column->AddParameter_("column_type", column_type, false);
            insert_column->AddParameter_("position", column_position.empty() ? std::string("1") : column_position, false);
            insert_column->AddParameter_("required", column_required.empty() ? std::string("0") : column_required, false);

            // An empty value must reach the driver as NULL: link_to is a foreign
            // key and default_value/description are nullable columns (#189).
            if(column_default.empty())
                insert_column->AddParameter_("column_default", Tools::DValue::Ptr(new Tools::DValue()), false);
            else
                insert_column->AddParameter_("column_default", column_default, false);

            if(column_link_to.empty())
                insert_column->AddParameter_("link_to", Tools::DValue::Ptr(new Tools::DValue()), false);
            else
                insert_column->AddParameter_("link_to", column_link_to, false);

            insert_column->AddParameter_("description", column_description, false);
            insert_column->AddParameter_("table_identifier", new_identifier, false);
            insert_column->AddParameter_("multiple", column_multiple.empty() ? std::string("0") : column_multiple, false);
            if(!insert_column->Work_())
            {
                cleanup();
                self.JSONResponse_(
                    HTTP::Status::kHTTP_BAD_REQUEST,
                    "Failed to duplicate the column \"" + column_name + "\".",
                    ERR_TBL_DUPLICATE_FAIL
                );
                return;
            }

            // The options of a simple-selection column live in the metadata, so
            // they are copied with the fresh identifier of the new column.
            if(column_type == ColumnType::SimpleSelection)
            {
                auto insert_options = self.AddAction_("duplicate_insert_column_options");
                insert_options->set_suppress_debug(true);
                insert_options->set_sql_code(
                    "INSERT INTO tables_columns_options (id_column, value, position) " \
                    "SELECT ?, value, position FROM tables_columns_options " \
                    "WHERE id_column = ? ORDER BY position ASC"
                );
                insert_options->AddParameter_("id_column", new_column, false);
                insert_options->AddParameter_("source_column", old_column, false);
                if(!insert_options->Work_())
                {
                    cleanup();
                    self.JSONResponse_(
                        HTTP::Status::kHTTP_BAD_REQUEST,
                        "Failed to duplicate the options of the column \"" + column_name + "\".",
                        ERR_TBL_DUPLICATE_FAIL
                    );
                    return;
                }
            }
        }

        // Action: create the physical table with the source structure
        auto create_table = self.AddAction_("duplicate_create_mysql_table");
        create_table->set_suppress_debug(true);
        create_table->set_sql_code("CREATE TABLE " + new_path + " LIKE " + source_path);
        if(!create_table->Work_())
        {
            cleanup();
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create the duplicated table.", ERR_TBL_DUPLICATE_FAIL);
            return;
        }
        physical_table_created = true;

        // Rename the copied physical columns to the new identifiers so the
        // metadata and the real columns stay in sync.
        for(auto& mapping : column_map)
        {
            std::string old_column = mapping.first;
            std::string new_column = mapping.second;

            std::string definition = "NULL DEFAULT NULL";
            std::string base_type = "";

            auto rename_column = self.AddAction_("duplicate_rename_column");
            rename_column->set_suppress_debug(true);

            auto column_info = self.AddAction_("duplicate_read_column_type");
            column_info->set_suppress_debug(true);
            column_info->set_sql_code("SELECT column_type, default_value, multiple FROM tables_columns WHERE identifier = ?");
            column_info->AddParameter_("identifier", new_column, false);
            if(!column_info->Work_() || column_info->get_results()->size() < 1)
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the duplicated column metadata.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }

            auto column_row = (*column_info->get_results()->begin());
            std::string column_type = Tables::Duplicate::ReadField_(column_row, "column_type");
            std::string column_default = Tables::Duplicate::ReadField_(column_row, "default_value");
            std::string column_multiple = Tables::Duplicate::ReadField_(column_row, "multiple");

            Columns::ColumnTypeSetup().Setup(column_type, base_type, column_multiple == "1");

            // The default must be valid for the resulting type: numbers stay
            // unquoted, TEXT/BLOB cannot carry one and every other type needs
            // the literal quoted and escaped (#189).
            if(column_type == ColumnType::UpdatedDate)
                definition = "DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP";
            else if(column_type == ColumnType::CreatedDate)
                definition = "DEFAULT CURRENT_TIMESTAMP";
            else if(!column_default.empty())
            {
                if(base_type == "TEXT")
                    definition = "NULL DEFAULT NULL";
                else if(Tables::Duplicate::IsNumericColumnType_(column_type))
                    definition = "DEFAULT " + column_default;
                else
                    definition = "DEFAULT '" + Tables::Duplicate::EscapeSqlString_(column_default) + "'";
            }

            rename_column->set_sql_code(
                "ALTER TABLE " + new_path + " CHANGE `" + old_column + "` `" + new_column + "` " + base_type + " " + definition
            );
            if(!rename_column->Work_())
            {
                cleanup();
                self.JSONResponse_(
                    HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                    "Failed to prepare the duplicated column \"" + old_column + "\".",
                    ERR_TBL_DUPLICATE_FAIL
                );
                return;
            }
        }

        // Action: set the display column of the duplicate
        if(!new_display_column.empty())
        {
            auto set_display = self.AddAction_("duplicate_set_display_column");
            set_display->set_suppress_debug(true);
            set_display->set_sql_code("UPDATE tables SET id_column_display = ? WHERE identifier = ?");
            set_display->AddParameter_("id_column_display", new_display_column, false);
            set_display->AddParameter_("identifier", new_identifier, false);
            if(!set_display->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to set the display column of the duplicated table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }
        }

        // Translates a source column identifier into the identifier of its copy.
        auto column_lookup = [&column_map](const std::string& old_column) -> std::string
        {
            for(const auto& mapping : column_map)
            {
                if(mapping.first == old_column)
                    return mapping.second;
            }

            return "";
        };

        // Reads the views of the source table. Every view and its children
        // (columns, filters, sorts and permissions) are copied with fresh
        // identifiers, so the duplicate is independent of the original (#189).
        auto read_views = self.AddAction_("duplicate_read_source_views");
        read_views->set_suppress_debug(true);
        read_views->set_sql_code("SELECT identifier, name FROM views WHERE id_table = ? ORDER BY id ASC");
        read_views->AddParameter_("identifier", source_identifier, false);
        if(!read_views->Work_())
        {
            cleanup();
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the source table views.", ERR_TBL_DUPLICATE_FAIL);
            return;
        }

        for(auto& view_row : *read_views->get_results())
        {
            const std::string old_view = Tables::Duplicate::ReadField_(view_row, "identifier");
            const std::string view_name = Tables::Duplicate::ReadField_(view_row, "name");
            const std::string new_view = rg.GenerateAlphanumericID_(20);

            auto add_view = self.AddAction_("duplicate_add_view");
            add_view->set_suppress_debug(true);
            add_view->set_sql_code("INSERT INTO views (identifier, name, id_table) VALUES (?, ?, ?)");
            add_view->AddParameter_("identifier", new_view, false);
            add_view->AddParameter_("name", view_name.empty() ? std::string("Default") : view_name, false);
            add_view->AddParameter_("table_identifier", new_identifier, false);
            if(!add_view->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to add the view of the duplicated table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }

            // Views: columns (position and visibility)
            auto read_view_columns = self.AddAction_("duplicate_read_view_columns");
            read_view_columns->set_suppress_debug(true);
            read_view_columns->set_sql_code("SELECT id_column, position, visible FROM views_columns WHERE id_view = ?");
            read_view_columns->AddParameter_("identifier", old_view, false);
            if(!read_view_columns->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the view columns of the table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }

            for(auto& child : *read_view_columns->get_results())
            {
                const std::string new_column = column_lookup(Tables::Duplicate::ReadField_(child, "id_column"));
                if(new_column.empty())
                    continue;

                auto insert_view_column = self.AddAction_("duplicate_insert_view_column");
                insert_view_column->set_suppress_debug(true);
                insert_view_column->set_sql_code(
                    "INSERT INTO views_columns (id_view, id_column, position, visible) VALUES (?, ?, ?, ?)"
                );
                insert_view_column->AddParameter_("view_identifier", new_view, false);
                insert_view_column->AddParameter_("column_identifier", new_column, false);
                insert_view_column->AddParameter_("position", Tables::Duplicate::ReadField_(child, "position"), false);

                const std::string visible = Tables::Duplicate::ReadField_(child, "visible");
                if(visible.empty())
                    insert_view_column->AddParameter_("visible", Tools::DValue::Ptr(new Tools::DValue()), false);
                else
                    insert_view_column->AddParameter_("visible", visible, false);

                if(!insert_view_column->Work_())
                {
                    cleanup();
                    self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to copy the view columns of the table.", ERR_TBL_DUPLICATE_FAIL);
                    return;
                }
            }

            // Views: filters
            auto read_view_filters = self.AddAction_("duplicate_read_view_filters");
            read_view_filters->set_suppress_debug(true);
            read_view_filters->set_sql_code(
                "SELECT id_column, op, value, position, is_active FROM views_filters WHERE id_view = ?"
            );
            read_view_filters->AddParameter_("identifier", old_view, false);
            if(!read_view_filters->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the view filters of the table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }

            for(auto& child : *read_view_filters->get_results())
            {
                const std::string new_column = column_lookup(Tables::Duplicate::ReadField_(child, "id_column"));
                if(new_column.empty())
                    continue;

                auto insert_view_filter = self.AddAction_("duplicate_insert_view_filter");
                insert_view_filter->set_suppress_debug(true);
                insert_view_filter->set_sql_code(
                    "INSERT INTO views_filters (identifier, id_view, id_column, op, value, position, is_active) " \
                    "VALUES (?, ?, ?, ?, ?, ?, ?)"
                );
                insert_view_filter->AddParameter_("identifier", rg.GenerateAlphanumericID_(20), false);
                insert_view_filter->AddParameter_("view_identifier", new_view, false);
                insert_view_filter->AddParameter_("column_identifier", new_column, false);
                insert_view_filter->AddParameter_("op", Tables::Duplicate::ReadField_(child, "op"), false);

                const std::string filter_value = Tables::Duplicate::ReadField_(child, "value");
                if(filter_value.empty())
                    insert_view_filter->AddParameter_("value", Tools::DValue::Ptr(new Tools::DValue()), false);
                else
                    insert_view_filter->AddParameter_("value", filter_value, false);

                const std::string filter_position = Tables::Duplicate::ReadField_(child, "position");
                if(filter_position.empty())
                    insert_view_filter->AddParameter_("position", Tools::DValue::Ptr(new Tools::DValue()), false);
                else
                    insert_view_filter->AddParameter_("position", filter_position, false);

                insert_view_filter->AddParameter_("is_active", Tables::Duplicate::ReadField_(child, "is_active"), false);
                if(!insert_view_filter->Work_())
                {
                    cleanup();
                    self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to copy the view filters of the table.", ERR_TBL_DUPLICATE_FAIL);
                    return;
                }
            }

            // Views: sorts
            auto read_view_sorts = self.AddAction_("duplicate_read_view_sorts");
            read_view_sorts->set_suppress_debug(true);
            read_view_sorts->set_sql_code(
                "SELECT id_column, sort, position, is_active FROM views_sorts WHERE id_view = ?"
            );
            read_view_sorts->AddParameter_("identifier", old_view, false);
            if(!read_view_sorts->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the view sorts of the table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }

            for(auto& child : *read_view_sorts->get_results())
            {
                const std::string new_column = column_lookup(Tables::Duplicate::ReadField_(child, "id_column"));
                if(new_column.empty())
                    continue;

                auto insert_view_sort = self.AddAction_("duplicate_insert_view_sort");
                insert_view_sort->set_suppress_debug(true);
                insert_view_sort->set_sql_code(
                    "INSERT INTO views_sorts (identifier, id_view, id_column, sort, position, is_active) " \
                    "VALUES (?, ?, ?, ?, ?, ?)"
                );
                insert_view_sort->AddParameter_("identifier", rg.GenerateAlphanumericID_(20), false);
                insert_view_sort->AddParameter_("view_identifier", new_view, false);
                insert_view_sort->AddParameter_("column_identifier", new_column, false);
                insert_view_sort->AddParameter_("sort", Tables::Duplicate::ReadField_(child, "sort"), false);
                insert_view_sort->AddParameter_("position", Tables::Duplicate::ReadField_(child, "position"), false);
                insert_view_sort->AddParameter_("is_active", Tables::Duplicate::ReadField_(child, "is_active"), false);
                if(!insert_view_sort->Work_())
                {
                    cleanup();
                    self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to copy the view sorts of the table.", ERR_TBL_DUPLICATE_FAIL);
                    return;
                }
            }

            // Views: permissions
            auto read_view_permissions = self.AddAction_("duplicate_read_view_permissions");
            read_view_permissions->set_suppress_debug(true);
            read_view_permissions->set_sql_code(
                "SELECT id_user, `read`, `add`, `modify`, `delete` FROM views_permissions WHERE id_view = ?"
            );
            read_view_permissions->AddParameter_("identifier", old_view, false);
            if(!read_view_permissions->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the view permissions of the table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }

            for(auto& child : *read_view_permissions->get_results())
            {
                auto insert_view_permission = self.AddAction_("duplicate_insert_view_permission");
                insert_view_permission->set_suppress_debug(true);
                insert_view_permission->set_sql_code(
                    "INSERT INTO views_permissions (identifier, id_view, id_user, `read`, `add`, `modify`, `delete`) " \
                    "VALUES (?, ?, ?, ?, ?, ?, ?)"
                );
                insert_view_permission->AddParameter_("identifier", rg.GenerateAlphanumericID_(20), false);
                insert_view_permission->AddParameter_("view_identifier", new_view, false);
                insert_view_permission->AddParameter_("id_user", Tables::Duplicate::ReadField_(child, "id_user"), false);
                insert_view_permission->AddParameter_("permission_read", Tables::Duplicate::ReadField_(child, "read"), false);
                insert_view_permission->AddParameter_("permission_add", Tables::Duplicate::ReadField_(child, "add"), false);
                insert_view_permission->AddParameter_("permission_modify", Tables::Duplicate::ReadField_(child, "modify"), false);
                insert_view_permission->AddParameter_("permission_delete", Tables::Duplicate::ReadField_(child, "delete"), false);
                if(!insert_view_permission->Work_())
                {
                    cleanup();
                    self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to copy the view permissions of the table.", ERR_TBL_DUPLICATE_FAIL);
                    return;
                }
            }
        }

        // Every table needs at least one view, so a default one is created when
        // the source has none (#189).
        if(read_views->get_results()->size() < 1)
        {
            auto add_default_view = self.AddAction_("duplicate_add_default_view");
            add_default_view->set_suppress_debug(true);
            add_default_view->set_sql_code("INSERT INTO views (identifier, name, id_table) VALUES (?, 'Default', ?)");
            add_default_view->AddParameter_("identifier", rg.GenerateAlphanumericID_(20), false);
            add_default_view->AddParameter_("table_identifier", new_identifier, false);
            if(!add_default_view->Work_())
            {
                cleanup();
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to add the view of the duplicated table.", ERR_TBL_DUPLICATE_FAIL);
                return;
            }
        }

        // Action: copy the permissions of the source table
        auto read_permissions = self.AddAction_("duplicate_read_permissions");
        read_permissions->set_suppress_debug(true);
        read_permissions->set_sql_code(
            "SELECT `read`, `add`, `modify`, `delete`, just_owner, id_user " \
            "FROM tables_permissions WHERE id_table = ?"
        );
        read_permissions->AddParameter_("identifier", source_identifier, false);
        if(!read_permissions->Work_())
        {
            cleanup();
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the source table permissions.", ERR_TBL_DUPLICATE_FAIL);
            return;
        }

        for(auto& row : *read_permissions->get_results())
        {
            auto insert_permission = self.AddAction_("duplicate_insert_permission");
            insert_permission->set_suppress_debug(true);
            insert_permission->set_sql_code(
                "INSERT INTO tables_permissions (identifier, `read`, `add`, `modify`, `delete`, just_owner, id_table, id_user) " \
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
            );
            insert_permission->AddParameter_("identifier", rg.GenerateAlphanumericID_(20), false);
            insert_permission->AddParameter_("permission_read", row->ExtractField_("read")->ToString_(), false);
            insert_permission->AddParameter_("permission_add", row->ExtractField_("add")->ToString_(), false);
            insert_permission->AddParameter_("permission_modify", row->ExtractField_("modify")->ToString_(), false);
            insert_permission->AddParameter_("permission_delete", row->ExtractField_("delete")->ToString_(), false);
            insert_permission->AddParameter_("just_owner", row->ExtractField_("just_owner")->ToString_(), false);
            insert_permission->AddParameter_("table_identifier", new_identifier, false);
            insert_permission->AddParameter_("id_user", row->ExtractField_("id_user")->ToString_(), false);
            if(!insert_permission->Work_())
            {
                cleanup();
                self.JSONResponse_(
                    HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                    "Failed to copy the permissions of the table.",
                    ERR_TBL_DUPLICATE_FAIL
                );
                return;
            }
        }

        // Create the directory used to store the files of the new table
        try
        {
            auto directory = Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
            directory += "/" + database_id + "/" + new_identifier;
            Poco::File file(directory);
            if(!file.exists())
                file.createDirectory();
        }
        catch(std::exception& e)
        {
            cleanup();
            StructBX::Tools::OutputLogger::Debug_("Error on controllers/tables/tables.cpp on Duplicate::Duplicate(): " + std::string(e.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create the duplicated table directory.", ERR_TBL_DUPLICATE_FAIL);
            return;
        }

        // Send the identifier of the duplicated table, so the frontend can
        // open the copy instead of reloading the whole list (#189).
        auto json_result = JSON::Object::Ptr(new JSON::Object());
        json_result->set("identifier", new_identifier);
        json_result->set("name", new_name);
        self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, json_result, "Table duplicated.");
    });

    get_functions()->push_back(function);
}

void Tables::Duplicate::VerifySourceTable(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT identifier FROM tables WHERE identifier = ? AND id_database = ? AND deleted_at IS NULL");
    action->SetupCondition_("verify-source-table", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() != 1)
        {
            self.set_custom_error("The requested table does not exist.");
            self.set_custom_error_code(ERR_TBL_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("source-identifier", "", true)
    ->SetupCondition_("condition-source-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The source table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("database_identifier", get_database_id(), false);
}

void Tables::Duplicate::VerifyNewNameNotTaken(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT id FROM tables WHERE name = ? AND id_database = (SELECT id FROM `databases` WHERE identifier = ?) AND deleted_at IS NULL");
    action->SetupCondition_("verify-new-name", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A table with this name already exists in this database.");
            self.set_custom_error_code(ERR_TBL_DUPLICATE_NAME_TAKEN);
            return false;
        }

        return true;
    });

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        if(param->get_value()->ToString_().size() < 3)
        {
            param->set_error("The name must be at least 3 characters.");
            return false;
        }
        return true;
    });
    action->AddParameter_("id_database", get_database_id(), false);
}

// Reads a nullable column without throwing. A NULL field cannot be converted to
// a string (dvalue.cpp throws "Error to convert Empty value to String"), so the
// empty value is resolved to an empty string and the caller decides what to do
// with it (#189).
std::string Tables::Duplicate::ReadField_(Query::Row::Ptr row, std::string column_name)
{
    auto field = row->ExtractField_(column_name);
    if(!field || field->IsNull_())
        return "";

    auto value = field->get_value();
    if(!value || value->TypeIsIqual_(Tools::DValue::Type::kEmpty))
        return "";

    return field->ToString_();
}

bool Tables::Duplicate::IsNumericColumnType_(const std::string& column_type)
{
    return column_type == ColumnType::IntNumber || column_type == ColumnType::DecimalNumber;
}

std::string Tables::Duplicate::EscapeSqlString_(const std::string& value)
{
    std::string escaped;
    escaped.reserve(value.size());

    for(const char character : value)
    {
        if(character == '\'' || character == '\\')
            escaped.push_back('\\');

        escaped.push_back(character);
    }

    return escaped;
}

Tables::Trash::Trash(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/trash/elements/read
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/trash/elements/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.trash.elements.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action = function->AddAction_("read_trash_tables");
    ReadTrashTables(action);

    function->SetupCustomProcess_([action](StructBX::Functions::Function& self)
    {
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trashed tables.", ERR_ACTION_FAILED);
            return;
        }

        auto json_results = action->CreateJSONResult_();
        if(json_results.isNull())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trashed tables.", ERR_ACTION_FAILED);
            return;
        }

        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_results);
    });

    get_functions()->push_back(function);
}

void Tables::Trash::ReadTrashTables(StructBX::Functions::Action::Ptr action)
{
    // The listing is keyed on the active database of the session, like every
    // other read of the Settings screen. A database in the trash hides its
    // tables along with it, so there is no point in listing them apart.
    action->set_sql_code(
        "SELECT t.identifier, t.name, t.description, t.deleted_at " \
        "FROM `tables` t " \
        "WHERE t.id_database = ? AND t.deleted_at IS NOT NULL " \
        "ORDER BY t.deleted_at DESC, t.id DESC"
    );

    action->AddParameter_("database_identifier", get_database_id(), false);
}
