
#include "controllers/databases/databases.h"
#include "core/error_codes.h"
#include "core/resource_state.h"

using namespace StructBX::Controllers::Databases;

Databases::Databases(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,function_users_(function_data)
    ,function_schema_(function_data)
    ,function_transfer_(function_data)
    ,struct_read_(function_data)
    ,struct_read_specific_(function_data)
    ,struct_change_(function_data)
    ,struct_add_(function_data)
    ,struct_modify_(function_data)
    ,struct_delete_(function_data)
    ,struct_restore_(function_data)
    ,struct_purge_(function_data)
    ,struct_trash_(function_data)
{
    
}

Databases::Read::Read(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/databases/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.databases.read");
    
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action = function->AddAction_("read_databases");
    ReadDatabases(action);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The user is not in any database.", ERR_DB_NOT_FOUND);
            return;
        }

        // Iterate over results
        for(auto row : *action->get_results())
        {
            // Get database identifier
            auto identifier = row->ExtractField_("identifier");
            if(identifier->IsNull_())
                continue;

            // Action 2: Size
            auto action2 = StructBX::Functions::Action("get_databases_size");
            action2.set_sql_code(
                "SELECT ROUND(SUM((DATA_LENGTH + INDEX_LENGTH)) / 1024 / 1024, 2) AS 'size' " \
                "FROM information_schema.TABLES " \
                "WHERE TABLE_SCHEMA = '" + identifier->ToString_() + "'"
            );
            if(!action2.Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Action failed.", ERR_ACTION_FAILED);
                return;
            }

            // Size of database directory
            auto directory = StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
            directory += "/" + identifier->ToString_();
            float directory_size = 0;

            // Verify if directory exists
            Poco::File file(directory);
            if(!file.exists())
            {
                try
                {
                    file.createDirectory();
                }
                catch(Poco::FileException& e)
                {
                    StructBX::Tools::OutputLogger::Error_("Could not create directory " + directory + ": " + e.displayText());
                }
            }
            if(file.isDirectory())
            {
                DirectoryIterator it(directory);
                DirectoryIterator end;
                while (it != end)
                {
                    if(it->isDirectory())
                    {
                        directory_size += it->getSize();
                        DirectoryIterator it2(it.path());
                        while (it2 != end)
                        {
                            directory_size += it2->getSize();
                            ++it2;
                        }
                    }
                    else
                        directory_size += it->getSize();

                    ++it;
                }
                directory_size = directory_size / 1024.f / 1024.f;
            }

            // Get results
            auto size = action2.get_results()->First_();
            if(size->IsNull_())
            {
                row->AddField_("size", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(0)));
                row->AddField_("directory_size", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(directory_size)));
            }
            else
            {
                row->AddField_("size", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(size->Float_())));
                row->AddField_("directory_size", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(directory_size)));
            }

        }

        // JSON Results
        auto json_results = action->CreateJSONResult_();

        // Send results
        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_results);
    });

    get_functions()->push_back(function);
}

void Databases::Read::ReadDatabases(StructBX::Functions::Action::Ptr action)
{
    // Without the optional state parameter the listing hides the archived
    // databases, so the sidebar and the header selector never offer a workspace
    // that cannot be opened. The archived ones are read with state=archived,
    // which is what lets the settings screen list and restore them.
    //
    // The placeholder appears twice because the same value decides both branches
    // of the condition, and every placeholder consumes its own bound parameter.
    action->set_sql_code(
        "SELECT s.identifier, s.name, s.state, s.logo, s.description, s.created_at " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? " \
            "AND s.deleted_at IS NULL " \
            "AND ((? = '' AND s.state != 'archived') OR s.state = ?)"
    );
    action->AddParameter_("id_user", get_id_user(), false);

    // An empty value means "no filter": only a state of the shared vocabulary
    // narrows the listing.
    auto state_condition = [](Query::Parameter::Ptr param)
    {
        const std::string selected = param->ToString_();
        if(selected == "" || Core::ResourceState::IsValid_(selected))
            return true;

        param->set_error("The database status is not valid.");
        return false;
    };

    action->AddParameter_("state", "", true)->SetupCondition_("condition-state", Query::ConditionType::kError, state_condition);
    action->AddParameter_("state", "", true)->SetupCondition_("condition-state", Query::ConditionType::kError, state_condition);
}

Databases::ReadSpecific::ReadSpecific(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/read/identifier
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/databases/read/identifier", HTTP::EnumMethods::kHTTP_GET, "endpoint.databases.read.identifier");
    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action = function->AddAction_("read_database_by_identifier");
    ReadDatabaseByIdentifier(action);

    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action](StructBX::Functions::Function& self)
    {
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The user is not in any database.", ERR_DB_NOT_FOUND);
            return;
        }
        
        self.CompoundResponse_(HTTP::Status::kHTTP_OK, action->get_json_result());
    });

    get_functions()->push_back(function);
}

void Databases::ReadSpecific::ReadDatabaseByIdentifier(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT s.identifier, s.name, s.state, s.logo, s.description, s.created_at " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? AND s.identifier = ? " \
            "AND s.deleted_at IS NULL" \
    );
    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", get_database_id(), true);
}

Databases::Add::Add(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/databases/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.databases.add");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Lambda function to delete database (error case)
    auto delete_database = [](const std::string& database_identifier)
    {
        // Delete database from table
        StructBX::Functions::Action action("action_delete_database");
        action.set_sql_code("DELETE FROM `databases` WHERE identifier = ?");
        action.AddParameter_("identifier", database_identifier, false);
        action.Work_();
    };

    // Action1: Verify database if exists
    auto action1 = function->AddAction_("verify_identifier_uniqueness");
    VerifyIdentifierUniqueness(action1);

    // Action: The visible name is unique among the live databases of the instance
    auto action_name = function->AddAction_("verify_database_name_not_taken");
    VerifyDatabaseNameNotTaken(action_name);

    // Action2: Add database
    auto action2 = function->AddAction_("insert_database");
    InsertDatabase(action2);

    // Action3: Add current user to the new database
    auto action3 = function->AddAction_("insert_database_user");
    InsertDatabaseUser(action3);

    // Action4: Create database
    auto action4 = function->AddAction_("create_mysql_database");

    // Setup Custom Process
    function->SetupCustomProcess_([delete_database, action1, action_name, action2, action3, action4](StructBX::Functions::Function& self)
    {
        Tools::RandomGenerator rg;
        auto database_identifier = rg.GenerateAlphanumericID_(20);
        
        // Action1: Verify database if exists
        action1->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(database_identifier)), "identifier");
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }
        // Action: The name must be free among the live databases
        self.IdentifyParameters_(action_name);
        if(!action_name->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_name->get_custom_error(), action_name->get_custom_error_code());
            return;
        }
        // Action2: Add database
        action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(database_identifier)), "identifier");
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }
        // Action3: Add current user to the new database
        action3->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(database_identifier)), "identifier");
        if(!action3->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action3->get_custom_error(), action3->get_custom_error_code());
            return;
        }

        // Create database
        action4->set_sql_code("CREATE DATABASE IF NOT EXISTS " + database_identifier + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        if(!action4->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create database.", ERR_DB_CREATE_FAIL);
            delete_database(database_identifier);

            return;
        }

        // Create the directory to store files
        try
        {
            auto directory = StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
            directory += "/" + database_identifier;
            Poco::File file(directory);
            if(file.exists())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
                return;
            }
            if(!file.createDirectory())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create database file directory.", ERR_DB_DIR_CREATE_FAIL);
                delete_database(database_identifier);
                return;
            }

            // Send results
            self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
        }
        catch(Poco::FileException& e)
        {
            StructBX::Tools::OutputLogger::Debug_("Error on controllers/databases/databases.cpp on Add::Add(): " + e.displayText());
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create database file directory.", ERR_DB_DIR_CREATE_FAIL);
            delete_database(database_identifier);
            return;
        }
        catch(std::exception& e)
        {
            StructBX::Tools::OutputLogger::Debug_("Error on controllers/databases/databases.cpp on Add::Add(): " + std::string(e.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to create database file directory.", ERR_DB_DIR_CREATE_FAIL);
            delete_database(database_identifier);
            return;
        }
    });

    get_functions()->push_back(function);
}

void Databases::Add::VerifyIdentifierUniqueness(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("SELECT s.identifier FROM `databases` s WHERE s.identifier = ?");
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A database with this identifier already exists.");
            self.set_custom_error_code(ERR_DB_DUP_IDENT);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", false);
}

void Databases::Add::VerifyDatabaseNameNotTaken(StructBX::Functions::Action::Ptr action)
{
    // The visible name is unique across the whole instance and only among the
    // live databases: a database in the trash does not reserve its name, so
    // another one can take it while it waits to be restored or purged.
    action->set_final(false);
    action->set_sql_code(
        "SELECT identifier FROM `databases` WHERE name = ? AND deleted_at IS NULL"
    );
    action->SetupCondition_("verify-database-name", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A database with this name already exists.");
            self.set_custom_error_code(ERR_DB_DUP_NAME);
            return false;
        }

        return true;
    });

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The database name cannot be empty.");
            return false;
        }
        return true;
    });
}

void Databases::Add::InsertDatabase(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT IGNORE INTO `databases` (identifier, name, description) VALUES (?, ?, ?)"
    );
    action->AddParameter_("identifier", "", false);
    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database name cannot be empty.");
            return false;
        }
        if(param->ToString_().size() <= 3)
        {
            param->set_error("The database name must be more than 3 characters.");
            return false;
        }
        return true;
    });
    action->AddParameter_("description", "", true);
}

void Databases::Add::InsertDatabaseUser(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO databases_users (id_user, id_database) " \
        "VALUES (?, ?)"
    );
    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", "", false);
}

Databases::Change::Change(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/change
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/databases/change", HTTP::EnumMethods::kHTTP_POST, "endpoint.databases.change");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action1: Database info
    auto action = function->AddAction_("get_database_for_switch");
    GetDatabaseForSwitch(action);

    function->SetupCustomProcess_([action](StructBX::Functions::Function& self)
    {   
        // Action1: Database info
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action->get_custom_error(), action->get_custom_error_code());
            return;
        }
        auto first = action->get_results()->begin();

        // Set Database ID Cookie to the client
        if(first != action->get_results()->end() && !first->get()->ExtractField_("identifier")->IsNull_())
        {
            auto database_identifier = first->get()->ExtractField_("identifier");

            // Set Cookie Database ID
            Net::HTTPCookie cookie("structbx-database", database_identifier->ToString_());
            cookie.setPath("/");
            cookie.setSecure(true);

            auto& response = self.get_http_server_response().value();
            response->addCookie(cookie);
            
            // Send results
            self.CompoundResponse_(HTTP::Status::kHTTP_OK, action->get_json_result());
        }
        else
            self.JSONResponse_(HTTP::Status::kHTTP_FORBIDDEN, "The user is not in any database.", ERR_DB_NOT_FOUND);
    });

    get_functions()->push_back(function);
}

void Databases::Change::GetDatabaseForSwitch(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT s.identifier, s.name, s.state, s.logo, s.description, s.created_at " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? AND s.identifier = ? " \
            "AND s.deleted_at IS NULL" \
    );
    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("id_database", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()), true)
    ->SetupCondition_("condition-id_database", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database switch identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Databases::Modify::Modify(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function PUT /api/databases/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/databases/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.databases.modify");

    // Action 1: Verify that current user is in the database
    auto action1 = function->AddAction_("verify_user_database_membership");
    VerifyUserDatabaseMembership(action1);

    // Action 2: Verify database identifier
    auto action2 = function->AddAction_("verify_database_new_name");
    VerifyDatabaseNewName(action2);

    // Action 3: Modify database
    auto action3 = function->AddAction_("update_database_metadata");
    UpdateDatabaseMetadata(action3);

    get_functions()->push_back(function);
}

void Databases::Modify::VerifyUserDatabaseMembership(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT s.identifier " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ?"
    );
    action->SetupCondition_("verify-user-in-database", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The current user does not belong to the database they are trying to modify.");
            self.set_custom_error_code(ERR_DB_USER_NOT_OWNED);
            return false;
        }

        return true;
    });

    action->AddParameter_("id_user", get_id_user(), false);
}

void Databases::Modify::VerifyDatabaseNewName(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT id FROM `databases` WHERE name = ? AND identifier != ? AND deleted_at IS NULL");
    action->SetupCondition_("verify-database-name", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A database with this name already exists.");
            self.set_custom_error_code(ERR_DB_DUP_NAME);
            return false;
        }

        return true;
    });

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The database name cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The database identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Databases::Modify::UpdateDatabaseMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "SET s.name = ?, s.description = ?, s.state = ? " \
        "WHERE su.id_user = ? AND s.identifier = ?"
    );

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kString))
        {
            param->set_error("The name must be a text string.");
            return false;
        }
        if(param->ToString_() == "")
        {
            param->set_error("The database name cannot be empty.");
            return false;
        }
        if(param->ToString_().size() < 3)
        {
            param->set_error("The database name must be more than 3 characters.");
            return false;
        }
        return true;
    });
    action->AddParameter_("description", "", true);

    // Status of the database. Only a value of the shared vocabulary is accepted,
    // so the column never stores a free text state again.
    action->AddParameter_("state", std::string(Core::ResourceState::Active), true)
    ->SetupCondition_("condition-state", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!Core::ResourceState::IsValid_(param->ToString_()))
        {
            param->set_error("The database status is not valid.");
            return false;
        }
        return true;
    });

    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-id", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Databases::Delete::Delete(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/databases/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.databases.delete");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 0: Count user databases (prevent deleting last database)
    auto action0 = function->AddAction_("count_user_databases");
    CountUserDatabases(action0);

    // Action 1: Verify that current user is in the database
    auto action1 = function->AddAction_("verify_user_database_ownership");
    VerifyUserDatabaseOwnership(action1);

    // Action 2: Mark database like "deleted"
    auto action2 = function->AddAction_("mark_database_deleted");
    MarkDatabaseDeleted(action2);

    // Setup Custom Process
    auto id_user = get_id_user();
    function->SetupCustomProcess_([id_user, action0, action1, action2](StructBX::Functions::Function& self)
    {
        // Action 0: Count user databases
        if(!action0->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action0->get_custom_error(), action0->get_custom_error_code());
            return;
        }

        // Action 1: Verify ownership
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // Action 2: Mark database as deleted. The membership is kept on purpose:
        // it is what keeps the database recoverable, and the reads already hide
        // a database whose deleted_at is set.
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

void Databases::Delete::CountUserDatabases(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT COUNT(*) AS cnt "
        "FROM databases_users su "
        "JOIN `databases` s ON s.identifier = su.id_database "
        "WHERE su.id_user = ? AND s.deleted_at IS NULL"
    );
    action->SetupCondition_("count-user-databases", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        auto first = self.get_results()->First_();
        if(first->IsNull_() || first->Int_() <= 1)
        {
            self.set_custom_error("Cannot delete the last database. You must belong to at least one database.");
            self.set_custom_error_code(ERR_DB_LAST_DELETE);
            return false;
        }

        return true;
    });

    action->AddParameter_("id_user", get_id_user(), false);
}

void Databases::Delete::VerifyUserDatabaseOwnership(StructBX::Functions::Action::Ptr action)
{
    // Only the database the request names is verified, and only while it is
    // alive: a deleted database stays recoverable but must never be modified.
    action->set_sql_code(
        "SELECT s.identifier " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? AND s.identifier = ? AND s.deleted_at IS NULL"
    );
    action->SetupCondition_("verify-user-in-database", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The current user does not belong to the database they are trying to modify.");
            self.set_custom_error_code(ERR_DB_USER_NOT_OWNED);
            return false;
        }

        return true;
    });

    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Databases::Delete::MarkDatabaseDeleted(StructBX::Functions::Action::Ptr action)
{
    // Deleting a database is a soft delete: the marker is written and the
    // membership is kept, because losing it is what made the old deletion
    // unrecoverable. The physical database and its records stay until a purge.
    action->set_sql_code(
        "UPDATE `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "SET s.deleted_at = current_timestamp() " \
        "WHERE su.id_user = ? AND s.identifier = ? AND s.deleted_at IS NULL"
    );

    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Databases::Restore::Restore(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function PUT /api/databases/restore
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/restore", HTTP::EnumMethods::kHTTP_PUT, "endpoint.databases.restore");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Verify the membership over the deleted database
    auto action1 = function->AddAction_("verify_deleted_database_ownership");
    VerifyDeletedDatabaseOwnership(action1);

    // Action: The name of the database is free again while it waits in the
    // trash, so another database can take it. The two failures need their own
    // message: one says the database is not in the trash, the other that the
    // name is taken.
    auto action_name = function->AddAction_("verify_database_name_available");
    VerifyDatabaseNameAvailable(action_name);

    // Action 2: Clear the deletion mark
    auto action2 = function->AddAction_("restore_database");
    RestoreDatabase(action2);

    function->SetupCustomProcess_([action1, action_name, action2](StructBX::Functions::Function& self)
    {
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        const std::string identifier =
            action1->get_results()->begin()->get()->ExtractField_("identifier")->ToString_();

        action_name->SetValueToParamater_(
            StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(identifier)),
            "identifier"
        );
        if(!action_name->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_name->get_custom_error(), action_name->get_custom_error_code());
            return;
        }

        // The membership is shared, so every other user of the database sees it
        // again: the update keys on the identifier, not on the current user.
        action2->SetValueToParamater_(
            StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(identifier)),
            "identifier"
        );
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Databases::Restore::VerifyDeletedDatabaseOwnership(StructBX::Functions::Action::Ptr action)
{
    // Only a database that is actually deleted can be restored, so an arbitrary
    // identifier cannot be used to probe or to touch a live database.
    action->set_sql_code(
        "SELECT s.identifier " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? AND s.identifier = ? AND s.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-deleted-database", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The requested database is not in the trash.");
            self.set_custom_error_code(ERR_DB_RESTORE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Databases::Restore::VerifyDatabaseNameAvailable(StructBX::Functions::Action::Ptr action)
{
    // The name is looked up among the live databases of the instance, exactly
    // like the add and the modify do, so the three agree on what a taken name is.
    action->set_sql_code(
        "SELECT o.identifier " \
        "FROM `databases` s " \
        "JOIN `databases` o ON o.name = s.name AND o.deleted_at IS NULL AND o.identifier != s.identifier " \
        "WHERE s.identifier = ? AND s.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-database-name-available", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("Another database already uses that name.");
            self.set_custom_error_code(ERR_DB_DUP_NAME);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true);
}

void Databases::Restore::RestoreDatabase(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE `databases` SET deleted_at = NULL, state = 'active' WHERE identifier = ?"
    );
    action->AddParameter_("identifier", "", true);
}

Databases::Purge::Purge(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function DEL /api/databases/purge
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/purge", HTTP::EnumMethods::kHTTP_DEL, "endpoint.databases.purge");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Verify the membership over a deleted database
    auto action1 = function->AddAction_("verify_deleted_database_for_purge");
    VerifyDeletedDatabaseForPurge(action1);

    function->SetupCustomProcess_([action1](StructBX::Functions::Function& self)
    {
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        const std::string identifier =
            action1->get_results()->begin()->get()->ExtractField_("identifier")->ToString_();

        const std::string error = PurgeDatabase_(self, identifier);
        if(!error.empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, error, ERR_DB_PURGE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Databases::Purge::VerifyDeletedDatabaseForPurge(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT s.identifier " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? AND s.identifier = ? AND s.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-deleted-database", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The requested database is not in the trash.");
            self.set_custom_error_code(ERR_DB_PURGE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("id_user", get_id_user(), false);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->ToString_() == "")
        {
            param->set_error("The database identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

std::string Databases::Purge::PurgeDatabase_(StructBX::Functions::Function& self, const std::string& identifier)
{
    // The purge is the destructive path the old delete used to be: physical
    // first, metadata second, so a failure never leaves a physical database that
    // no metadata claims. Every step is idempotent, which is the only defense
    // available because DDL cannot be rolled back.

    // Snapshots of the records of every table of the database
    auto delete_trash = self.AddAction_("purge_database_trash_rows");
    delete_trash->set_suppress_debug(true);
    delete_trash->set_sql_code("DELETE FROM `trash_rows` WHERE `id_database` = ?");
    delete_trash->AddParameter_("identifier", identifier, false);
    if(!delete_trash->Work_())
        return "Failed to delete the trashed records of the database.";

    // Physical tables of the database. The metadata rows fall by cascade once the
    // database row is deleted, so they are not deleted one by one here.
    auto tables_action = self.AddAction_("purge_database_tables");
    tables_action->set_suppress_debug(true);
    tables_action->set_sql_code("SELECT identifier FROM `tables` WHERE id_database = ?");
    tables_action->AddParameter_("identifier", identifier, false);
    if(!tables_action->Work_())
        return "Failed to read the tables of the database.";

    std::vector<std::string> table_identifiers;
    for(auto& row : *tables_action->get_results())
    {
        auto table_identifier = row->ExtractField_("identifier");
        if(!table_identifier->IsNull_())
            table_identifiers.push_back(table_identifier->ToString_());
    }

    for(const auto& table_identifier : table_identifiers)
    {
        auto drop = self.AddAction_("purge_database_drop_table");
        drop->set_suppress_debug(true);
        drop->set_sql_code("DROP TABLE IF EXISTS `" + identifier + "`.`" + table_identifier + "`");
        if(!drop->Work_())
            return "Failed to drop the table '" + table_identifier + "' of the database.";
    }

    // Physical database
    auto drop_database = self.AddAction_("purge_drop_database");
    drop_database->set_suppress_debug(true);
    drop_database->set_sql_code("DROP DATABASE IF EXISTS `" + identifier + "`");
    if(!drop_database->Work_())
        return "Failed to drop the database.";

    // Metadata row: cascades to tables, columns, views and the membership
    auto delete_database = self.AddAction_("purge_database_metadata");
    delete_database->set_suppress_debug(true);
    delete_database->set_sql_code("DELETE FROM `databases` WHERE identifier = ? AND deleted_at IS NOT NULL");
    delete_database->AddParameter_("identifier", identifier, false);
    if(!delete_database->Work_())
        return "Failed to delete the database metadata.";

    // Uploaded files of the database
    try
    {
        auto directory = StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
        directory += "/" + identifier;
        Poco::File file(directory);
        if(file.exists())
            file.remove(true);
    }
    catch(Poco::FileException& e)
    {
        StructBX::Tools::OutputLogger::Debug_("Error on controllers/databases/databases.cpp on Purge::PurgeDatabase_(): " + e.displayText());
        return "Failed to delete the database file directory.";
    }
    catch(std::exception& e)
    {
        StructBX::Tools::OutputLogger::Debug_("Error on controllers/databases/databases.cpp on Purge::PurgeDatabase_(): " + std::string(e.what()));
        return "Failed to delete the database file directory.";
    }

    return "";
}

Databases::Trash::Trash(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/trash/read
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/trash/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.databases.trash.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action = function->AddAction_("read_trash_databases");
    ReadTrashDatabases(action);

    function->SetupCustomProcess_([action](StructBX::Functions::Function& self)
    {
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trashed databases.", ERR_ACTION_FAILED);
            return;
        }

        auto json_results = action->CreateJSONResult_();
        if(json_results.isNull())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trashed databases.", ERR_ACTION_FAILED);
            return;
        }

        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_results);
    });

    get_functions()->push_back(function);
}

void Databases::Trash::ReadTrashDatabases(StructBX::Functions::Action::Ptr action)
{
    // A deleted database keeps its membership, so the listing is keyed on the
    // user like the live one: a database the user never belonged to is not
    // theirs to see in the trash either.
    action->set_sql_code(
        "SELECT s.identifier, s.name, s.description, s.deleted_at " \
        "FROM `databases` s " \
        "JOIN databases_users su ON su.id_database = s.identifier " \
        "WHERE su.id_user = ? AND s.deleted_at IS NOT NULL " \
        "ORDER BY s.deleted_at DESC, s.id DESC"
    );

    action->AddParameter_("id_user", get_id_user(), false);
}
