
#include "controllers/forms/forms.h"
#include "core/error_codes.h"
#include "functions/action.h"
#include "security/permissions_manager.h"
#include "sessions/sessions_manager.h"
#include <Poco/Exception.h>
#include <Poco/JSON/Array.h>
#include <Poco/JSON/Object.h>
#include <Poco/JSON/Parser.h>
#include <Poco/Net/SSLException.h>
#include <algorithm>
#include <sstream>
#include <vector>

using namespace StructBX::Controllers::Forms;

namespace
{
    // The internal endpoints answer with a real HTTP status, so the proxy
    // forwards it instead of masking every failure behind a 200. Only the
    // statuses registered in ResponseManager are mapped, any other value would
    // be an unknown key in the responses table.
    HTTP::Status StatusFromResponse_(const Net::HTTPResponse& http_response)
    {
        switch(http_response.getStatus())
        {
            case Net::HTTPResponse::HTTP_OK: return HTTP::Status::kHTTP_OK;
            case Net::HTTPResponse::HTTP_BAD_REQUEST: return HTTP::Status::kHTTP_BAD_REQUEST;
            case Net::HTTPResponse::HTTP_UNAUTHORIZED: return HTTP::Status::kHTTP_UNAUTHORIZED;
            case Net::HTTPResponse::HTTP_FORBIDDEN: return HTTP::Status::kHTTP_FORBIDDEN;
            case Net::HTTPResponse::HTTP_NOT_FOUND: return HTTP::Status::kHTTP_NOT_FOUND;
            case Net::HTTPResponse::HTTP_BAD_GATEWAY: return HTTP::Status::kHTTP_BAD_GATEWAY;
            case Net::HTTPResponse::HTTP_SERVICE_UNAVAILABLE: return HTTP::Status::kHTTP_SERVICE_UNAVAILABLE;
            default: return HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR;
        }
    }
}

Forms::Forms(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,struct_read_table_specific_(function_data)
    ,struct_read_table_data_(function_data)
    ,struct_read_columns_(function_data)
    ,struct_read_database_users_(function_data)
    ,struct_add_data_(function_data)
{
    
}

Forms::VerifyPublicFormEnabled::VerifyPublicFormEnabled(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{

}

void Forms::VerifyPublicFormEnabled::CheckPublicFormEnabled(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "f.public_form AS public_form, d.identifier AS database_id " \
        "FROM tables f " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ?"
    );
    action->set_final(false);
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

Forms::VerifyLinkedTableReadable::VerifyLinkedTableReadable(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{

}

void Forms::VerifyLinkedTableReadable::CheckLinkedTableReadable(StructBX::Functions::Action::Ptr action)
{
    // A table is readable through a public form when it is a public form itself
    // or when a selection column of a public form points to it. The response is
    // always limited to the identifier and the display column of the linked
    // table, so the whole content is never exposed.
    action->set_sql_code(
        "SELECT " \
            "CASE " \
                "WHEN t.public_form = 1 THEN 1 " \
                "WHEN EXISTS (" \
                    "SELECT 1 FROM tables_columns fc " \
                    "JOIN tables mt ON mt.identifier = fc.id_table " \
                    "WHERE fc.link_to = t.identifier " \
                        "AND fc.column_type = 'selection' " \
                        "AND mt.public_form = 1" \
                ") THEN 1 " \
                "ELSE 0 " \
            "END AS allowed " \
            ",d.identifier AS database_id " \
        "FROM tables t " \
        "JOIN `databases` d ON d.identifier = t.id_database " \
        "WHERE t.identifier = ?"
    );
    action->set_final(false);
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

Forms::CreateSystemUser::CreateSystemUser() :
    user_id("")
    ,session_id("")
    ,error(false)
{
    // Generate random credentials
    Tools::Credentials credentials;
    credentials.GenerateRandomCredentials_(12, 16);
    credentials.set_user("_structbx_system_" + credentials.get_user());

    Tools::RandomGenerator rg;
    user_id = rg.GenerateAlphanumericID_(20);
    
    // Save in DB credentials
    Functions::Action save_credentials_action("save_credentials_action");
    save_credentials_action.set_sql_code(
        "INSERT INTO users (identifier, username, password, status, type)"
        "VALUES (?, ?, ?, 'active', 'system')"
    );
    save_credentials_action.AddParameter_("identifier", user_id, false);
    save_credentials_action.AddParameter_("username", credentials.get_user(), false);
    save_credentials_action.AddParameter_("password", credentials.get_password(), false);

    if(!save_credentials_action.Work_())
    {
        error = true;
        return;
    }

    // The permissions cache is not reloaded here: system users bypass the
    // permission verification and a reload clears the global cache while other
    // threads are reading it.

    // Save in DB Session
    auto& session = Sessions::SessionsManager::CreateSession_(user_id, "/", 300);
    session_id = session.get_id();
}

void Forms::CreateSystemUser::DeleteSystemUser()
{
    // The session in memory is removed too, otherwise every form load leaves a
    // temporary session behind
    if(!session_id.empty())
        Sessions::SessionsManager::DeleteSession_(session_id);

    Functions::Action delete_user_action("delete_user_action");
    delete_user_action.set_sql_code(
        "DELETE FROM users WHERE identifier = ?"
    );
    delete_user_action.AddParameter_("id", user_id, false);

    if(!delete_user_action.Work_())
    {
        Tools::OutputLogger::Error_("Error deleting temporary user in Forms::CreateSystemUser::DeleteSystemUser: xhSo4FleZp");
    }
}

Forms::ReadTableSpecific::ReadTableSpecific(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/tables/read/identifier
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/tables/read/identifier", HTTP::EnumMethods::kHTTP_GET);

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, pfv](StructBX::Functions::Function& self)
    {
        // Get table id
        auto table_identifier_param = self.GetParameter_("table-identifier");
        if(table_identifier_param == self.get_parameters().end() ||
            table_identifier_param->get()->ToString_() == "")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_FORM_TABLE_ID_EMPTY);
            return;
        }

        // Public form verification
        if(!pfv->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, ERR_FORM_NOT_FOUND);
            return;
        }

        // Get public_form result
        auto public_form = pfv->get_results()->First_();
        if(public_form->IsNull_() || public_form->Int_() != 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Get Database ID
        auto database_id = pfv->get_results()->ExtractField_(0, 1);
        if(database_id->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Create system user
        CreateSystemUser system_user;
        if(system_user.error)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // HTTP Request to /api/tables/read/identifier
        HTTP::Client client
        (
            "https://127.0.0.1:" + Tools::SettingsManager::GetSetting_("port", "3001") + "/api/tables/read/identifier?identifier=" + table_identifier_param->get()->ToString_()
            ,HTTP::HTTP_GET
        );
        
        // Add Cookies
        client.AddCookie_("structbx-sid", system_user.session_id);
        client.AddCookie_("structbx-database", database_id->ToString_());

        // Response handler
        client.set_response_handler([&](std::stringstream& response, Net::HTTPRequest&, Net::HTTPResponse& http_response)
        {
            self.CustomResponse_(StatusFromResponse_(http_response), response.str(), "application/json");
        });

        // Send
        try
        {
            client.SendHTTPSRequest_();
        }
        catch(std::exception& error)
        {
            // The temporary user and its session are always released, an
            // exception on the internal request must not leak them
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: " + std::string(error.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Only the response handler sends the answer, so a request that never
        // reached it must not reply with an empty body
        if(!client.get_handler_executed())
        {
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: the response handler was not executed");
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_GATEWAY, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Delete system user
        system_user.DeleteSystemUser();
    });

    get_functions()->push_back(function);
}

Forms::ReadTableData::ReadTableData(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/tables/data/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/tables/data/read", HTTP::EnumMethods::kHTTP_GET);

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Linked table verification
    auto ltv = function->AddAction_("ltv");
    VerifyLinkedTableReadable struct_verify_linked_table_readable(function_data);
    struct_verify_linked_table_readable.CheckLinkedTableReadable(ltv);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, ltv](StructBX::Functions::Function& self)
    {
        // Get table id
        auto table_identifier_param = self.GetParameter_("table-identifier");
        if(table_identifier_param == self.get_parameters().end() ||
            table_identifier_param->get()->ToString_() == "")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_FORM_TABLE_ID_EMPTY);
            return;
        }

        // Linked table verification
        if(!ltv->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, ERR_FORM_NOT_FOUND, ERR_FORM_NOT_FOUND);
            return;
        }

        // The public form always reads linked tables to fill the selection
        // options, so the unrestricted listing is never exposed here
        auto from_param = self.GetParameter_("from");
        if(from_param == self.get_parameters().end() || from_param->get()->ToString_() != "link")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "This endpoint is only available for linked column data.", ERR_FORM_LINK_REQUIRED);
            return;
        }

        // Verify the linked table is readable and get its database
        auto linked_table = ltv->get_results()->First_();
        if(linked_table->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_NOT_FOUND, ERR_FORM_NOT_FOUND, ERR_FORM_NOT_FOUND);
            return;
        }

        // The CASE expression may be delivered as text, so the flag is compared
        // as a string instead of relying on the numeric conversion
        auto allowed = ltv->get_results()->ExtractField_(0, 0);
        const std::string allowed_value = allowed->IsNull_() ? std::string("<null>") : allowed->ToString_();
        Tools::OutputLogger::Debug_(
            "Forms::ReadTableData: table " + table_identifier_param->get()->ToString_() + " allowed=" + allowed_value);

        if(allowed->IsNull_() || allowed_value != "1")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_FORBIDDEN, "The linked table is not available on this form.", ERR_FORM_LINKED_TABLE_NOT_ALLOWED);
            return;
        }

        auto linked_database_id = ltv->get_results()->ExtractField_(0, 1);
        if(linked_database_id->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND, ERR_FORM_NOT_FOUND);
            return;
        }

        // Create system user
        CreateSystemUser system_user;
        if(system_user.error)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, ERR_FORM_REQUEST_FAILED, ERR_FORM_REQUEST_FAILED);
            return;
        }

        try
        {
            // HTTP Request to /api/tables/data/read
            HTTP::Client client
            (
                "https://127.0.0.1:" + Tools::SettingsManager::GetSetting_("port", "3001") + "/api/tables/data/read?table-identifier=" + table_identifier_param->get()->ToString_() + "&from=link"
                ,HTTP::HTTP_GET
            );

            // Add Cookies
            client.AddCookie_("structbx-sid", system_user.session_id);
            client.AddCookie_("structbx-database", linked_database_id->ToString_());

            // Response handler
            client.set_response_handler([&](std::stringstream& response, Net::HTTPRequest&, Net::HTTPResponse& http_response)
            {
                self.CustomResponse_(StatusFromResponse_(http_response), response.str(), "application/json");
            });

            // Send
            client.SendHTTPSRequest_();

            // Only the response handler sends the answer, so a request that never
            // reached it must not reply with an empty body
            if(!client.get_handler_executed())
            {
                system_user.DeleteSystemUser();
                Tools::OutputLogger::Error_("Error on forms.cpp on ReadTableData: the response handler was not executed");
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_GATEWAY, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
                return;
            }
        }
        catch(std::exception& error)
        {
            Tools::OutputLogger::Error_("Error on forms.cpp on ReadTableData: " + std::string(error.what()));
            system_user.DeleteSystemUser();
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Delete system user
        system_user.DeleteSystemUser();
    });

    get_functions()->push_back(function);
}

Forms::ReadColumns::ReadColumns(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/columns/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/columns/read", HTTP::EnumMethods::kHTTP_GET);

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, pfv](StructBX::Functions::Function& self)
    {
        // Get table id
        auto table_identifier_param = self.GetParameter_("table-identifier");
        if(table_identifier_param == self.get_parameters().end() ||
            table_identifier_param->get()->ToString_() == "")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_FORM_TABLE_ID_EMPTY);
            return;
        }

        // Public form verification
        if(!pfv->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, ERR_FORM_NOT_FOUND);
            return;
        }

        // Get public_form result
        auto public_form = pfv->get_results()->First_();
        if(public_form->IsNull_() || public_form->Int_() != 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Get Database ID
        auto database_id = pfv->get_results()->ExtractField_(0, 1);
        if(database_id->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Create system user
        CreateSystemUser system_user;
        if(system_user.error)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // HTTP Request to /api/tables/columns/read
        HTTP::Client client
        (
            "https://127.0.0.1:" + Tools::SettingsManager::GetSetting_("port", "3001") + "/api/tables/columns/read?table-identifier=" + table_identifier_param->get()->ToString_()
            ,HTTP::HTTP_GET
        );

        // Add Cookies
        client.AddCookie_("structbx-sid", system_user.session_id);
        client.AddCookie_("structbx-database", database_id->ToString_());

        // Response handler
        client.set_response_handler([&](std::stringstream& response, Net::HTTPRequest&, Net::HTTPResponse& http_response)
        {
            // An error from the internal endpoint is forwarded as it is, the
            // filter below only applies to a successful columns listing
            if(http_response.getStatus() != Net::HTTPResponse::HTTP_OK)
            {
                self.CustomResponse_(StatusFromResponse_(http_response), response.str(), "application/json");
                return;
            }

            // Only the fields required to render the form are exposed, any other
            // value returned by /api/tables/columns/read stays on the server
            static const std::vector<std::string> kPublicFields =
            {
                "identifier", "name", "required", "default_value", "description",
                "link_to", "link_to_table_name", "column_type"
            };

            std::string filtered_response = response.str();
            try
            {
                JSON::Parser parser;
                JSON::Object::Ptr result = parser.parse(filtered_response).extract<JSON::Object::Ptr>();
                if(result.get() != nullptr && result->has("data"))
                {
                    JSON::Array::Ptr data = result->getArray("data");
                    if(data.get() != nullptr)
                    {
                        for(auto& row_value : *data)
                        {
                            JSON::Object::Ptr row = row_value.extract<JSON::Object::Ptr>();
                            if(row.get() == nullptr)
                                continue;

                            std::vector<std::string> row_keys;
                            row->getNames(row_keys);
                            for(auto& key : row_keys)
                            {
                                if(std::find(kPublicFields.begin(), kPublicFields.end(), key) == kPublicFields.end())
                                    row->remove(key);
                            }
                        }

                        std::ostringstream filtered;
                        result->stringify(filtered);
                        filtered_response = filtered.str();
                    }
                }
            }
            catch(std::exception& error)
            {
                Tools::OutputLogger::Error_("Error filtering the columns response on forms.cpp on ReadColumns: " + std::string(error.what()));
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
                return;
            }

            self.CustomResponse_(HTTP::Status::kHTTP_OK, filtered_response, "application/json");
        });

        // Send
        try
        {
            client.SendHTTPSRequest_();
        }
        catch(std::exception& error)
        {
            // The temporary user and its session are always released, an
            // exception on the internal request must not leak them
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: " + std::string(error.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Only the response handler sends the answer, so a request that never
        // reached it must not reply with an empty body
        if(!client.get_handler_executed())
        {
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: the response handler was not executed");
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_GATEWAY, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Delete system user
        system_user.DeleteSystemUser();
    });

    get_functions()->push_back(function);
}

Forms::ReadDatabaseUsers::ReadDatabaseUsers(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/databases/users/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/databases/users/read", HTTP::EnumMethods::kHTTP_GET);

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, pfv](StructBX::Functions::Function& self)
    {
        // Get table id
        auto table_identifier_param = self.GetParameter_("table-identifier");
        if(table_identifier_param == self.get_parameters().end() ||
            table_identifier_param->get()->ToString_() == "")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_FORM_TABLE_ID_EMPTY);
            return;
        }

        // Public form verification
        if(!pfv->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, ERR_FORM_NOT_FOUND);
            return;
        }

        // Get public_form result
        auto public_form = pfv->get_results()->First_();
        if(public_form->IsNull_() || public_form->Int_() != 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Get Database ID
        auto database_id = pfv->get_results()->ExtractField_(0, 1);
        if(database_id->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Create system user
        CreateSystemUser system_user;
        if(system_user.error)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // HTTP Request to /api/databases/users/read
        HTTP::Client client
        (
            "https://127.0.0.1:" + Tools::SettingsManager::GetSetting_("port", "3001") + "/api/databases/users/read?identifier=" + database_id->ToString_()
            ,HTTP::HTTP_GET
        );
        
        // Add Cookies
        client.AddCookie_("structbx-sid", system_user.session_id);
        client.AddCookie_("structbx-database", database_id->ToString_());

        // Response handler
        client.set_response_handler([&](std::stringstream& response, Net::HTTPRequest&, Net::HTTPResponse& http_response)
        {
            self.CustomResponse_(StatusFromResponse_(http_response), response.str(), "application/json");
        });

        // Send
        try
        {
            client.SendHTTPSRequest_();
        }
        catch(std::exception& error)
        {
            // The temporary user and its session are always released, an
            // exception on the internal request must not leak them
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: " + std::string(error.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Only the response handler sends the answer, so a request that never
        // reached it must not reply with an empty body
        if(!client.get_handler_executed())
        {
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: the response handler was not executed");
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_GATEWAY, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Delete system user
        system_user.DeleteSystemUser();
    });

    get_functions()->push_back(function);
}

Forms::AddData::AddData(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/tables/data/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/tables/data/add", HTTP::EnumMethods::kHTTP_POST);

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, pfv](StructBX::Functions::Function& self)
    {
        // Get table id
        auto table_identifier_param = self.GetParameter_("table-identifier");
        if(table_identifier_param == self.get_parameters().end() ||
            table_identifier_param->get()->ToString_() == "")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_FORM_TABLE_ID_EMPTY);
            return;
        }

        // Public form verification
        if(!pfv->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, ERR_FORM_NOT_FOUND);
            return;
        }

        // Get public_form result
        auto public_form = pfv->get_results()->First_();
        if(public_form->IsNull_() || public_form->Int_() != 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }

        // Get Database ID
        auto database_id = pfv->get_results()->ExtractField_(0, 1);
        if(database_id->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_FORM_NOT_FOUND);
            return;
        }
        
        // Create system user
        CreateSystemUser system_user;
        if(system_user.error)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // HTTP Request to /api/tables/data/add
        HTTP::Client client
        (
            "https://127.0.0.1:" + Tools::SettingsManager::GetSetting_("port", "3001") + "/api/tables/data/add"
            ,HTTP::HTTP_POST
        );

        // Add Cookies
        client.AddCookie_("structbx-sid", system_user.session_id);
        client.AddCookie_("structbx-database", database_id->ToString_());

        // Response handler
        client.set_response_handler([&](std::stringstream& response, Net::HTTPRequest&, Net::HTTPResponse& http_response)
        {
            self.CustomResponse_(StatusFromResponse_(http_response), response.str(), "application/json");
        });

        // Add form parameters
        for(auto& param : self.get_parameters())
        {
            client.get_form().add(param->get_name(), param->ToString_());
        }

        // Send
        try
        {
            client.SendHTTPSRequest_();
        }
        catch(std::exception& error)
        {
            // The temporary user and its session are always released, an
            // exception on the internal request must not leak them
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: " + std::string(error.what()));
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Only the response handler sends the answer, so a request that never
        // reached it must not reply with an empty body
        if(!client.get_handler_executed())
        {
            system_user.DeleteSystemUser();
            Tools::OutputLogger::Error_("Error on forms.cpp on the internal request: the response handler was not executed");
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_GATEWAY, "The form could not be processed.", ERR_FORM_REQUEST_FAILED);
            return;
        }

        // Delete system user
        system_user.DeleteSystemUser();
    });

    get_functions()->push_back(function);
}