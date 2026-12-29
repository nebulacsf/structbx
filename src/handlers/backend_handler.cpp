
#include "handlers/backend_handler.h"
#include "functions/function_registry.h"
#include "core/error_codes.h"

using namespace StructBX;
using namespace StructBX::Handlers;
using namespace StructBX::Controllers;

BackendHandler::BackendHandler() :
    RootHandler::RootHandler()
    ,database_id_cookie_("structbx-database", "")
    ,add_database_id_cookie_(false)
{

}

void BackendHandler::SetupFunctionRegistry_()
{
    // The tree of functions is built once per thread and user/database pair
    // instead of once per request
    set_functions_manager
    (
        &Functions::FunctionRegistry::Get_(function_data_.get_id_user(), function_data_.get_database_id())
    );
}

void BackendHandler::Process_()
{
    get_files_parameters()->set_directory_base(StructBX::Tools::SettingsManager::GetSetting_("directory_base", "/var/www"));
    
    // Set security type and verify open endpoints
    AddOpenEndpoints_();
    auto found = std::find(open_endpoints_.begin(), open_endpoints_.end(), get_requested_route()->get_route());
    if(found == open_endpoints_.end())
        set_security_type(Security::SecurityType::kDisableAll);
    else
        set_security_type(Security::SecurityType::kEnableAll);
    
    // Process the request body
    ManageRequestBody_();

    // Verify sessions
    if(!VerifySession_() && get_security_type() == Security::SecurityType::kDisableAll)
    {
        JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_AUTH_SESSION_NOT_FOUND);
        return;
    }

    // Setup Function Data
    if(!SetupFunctionData_())
    {
        JSONResponse_(HTTP::Status::kHTTP_FORBIDDEN, "The user does not have access to the database of this table.", ERR_DB_TABLE_NO_ACCESS);
        return;
    }

    // Add functions
    SetupFunctionRegistry_();

    // Route identification
    if(!IdentifyRoute_())
    {
        JSONResponse_(HTTP::Status::kHTTP_NOT_FOUND, ERR_AUTH_ENDPOINT_NOT_FOUND);
        return;
    }

    // Setup database id cookie
    if(add_database_id_cookie_)
        get_current_function()->AddCookie_(database_id_cookie_);

    // Verify permissions
    if(!VerifyPermissions_() && get_security_type() == Security::SecurityType::kDisableAll)
    {
        JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, ERR_AUTH_NO_PERMISSION);
        return;
    }

    // Verify if user is active
    if(!VerifyActiveUser_() && get_security_type() == Security::SecurityType::kDisableAll)
    {
        JSONResponse_(HTTP::Status::kHTTP_FORBIDDEN, ERR_AUTH_USER_INACTIVE);
        return;
    }

    // Process actions
    ProcessActions_();
}

void BackendHandler::AddOpenEndpoints_()
{
    open_endpoints_.push_back("/api/forms/columns/read");
    open_endpoints_.push_back("/api/forms/tables/read/identifier");
    open_endpoints_.push_back("/api/forms/tables/data/read");
    open_endpoints_.push_back("/api/forms/tables/data/add");
    open_endpoints_.push_back("/api/forms/databases/users/read");
    open_endpoints_.push_back("/api/general/permissions/current/read");
    open_endpoints_.push_back("/api/general/version/read");
}

void BackendHandler::ProcessActions_()
{
    // Identify parameters
    IdentifyParameters_();

    // Set file parameters to current function
    get_current_function()->get_file_manager() = get_files_parameters();

    // Set json array and object to current function
    get_current_function()->set_json_array(get_json_array());
    get_current_function()->set_json_object(get_json_object());
    get_current_function()->set_data(get_data());

    // Set current user
    get_current_function()->set_current_user(get_users_manager().get_current_user());

    // Process current function
    get_current_function()->Process_(get_http_server_request(), get_http_server_response());
}

bool BackendHandler::SetupFunctionData_()
{
    // Setup User ID
    function_data_.set_id_user(get_users_manager().get_current_user().get_id());

    // The table identifier of the request wins over the cookie: a request that
    // already names a table states which database it belongs to, so a missing or
    // stale structbx-database cookie cannot send the query to another database.
    auto resolution = ResolveDatabaseFromTable_();
    if(resolution == DatabaseResolution::kDenied)
        return false;
    if(resolution == DatabaseResolution::kResolved)
        return true;

    // Get Cookie Database ID
    // The browser can keep several cookies with the same name but different paths, so
    // the first non empty value is used and the ones without value are ignored.
    Poco::Net::NameValueCollection cookies;
    get_http_server_request().value()->getCookies(cookies);

    bool database_id_from_cookie = false;
    for(auto it = cookies.begin(); it != cookies.end(); ++it)
    {
        if(it->first != "structbx-database" || it->second.empty())
            continue;

        function_data_.set_database_id(it->second);
        database_id_from_cookie = true;
        break;
    }

    // The cookie is only refreshed when a new database id is resolved, an empty value is never sent
    add_database_id_cookie_ = false;

    if(!database_id_from_cookie)
    {
        // Get Database IDENTIFIER Cookie if not exists in Cookies
        auto action = StructBX::Functions::Action("get_database_for_cookie");
        action.set_sql_code(
            "SELECT s.identifier " \
            "FROM `databases` s " \
            "JOIN databases_users su ON su.id_database = s.identifier " \
            "WHERE su.id_user = ? AND s.state != 'archived' AND s.deleted_at IS NULL LIMIT 1"
        );
        action.AddParameter_("id_user", function_data_.get_id_user(), false);
        if(action.Work_())
        {
            auto database_id = action.get_results()->First_();
            if(!database_id->IsNull_())
            {
                // Set Database ID
                function_data_.set_database_id(database_id->ToString_());

                // Save Database ID to Cookie
                Net::HTTPCookie cookie("structbx-database", database_id->ToString_());
                cookie.setPath("/");
                cookie.setSecure(true);
                database_id_cookie_ = HTTP::Cookie(cookie);
            }
        }
    }

    return true;
}

BackendHandler::DatabaseResolution BackendHandler::ResolveDatabaseFromTable_()
{
    // Only authenticated backend requests are resolved: the open endpoints are
    // marked with kEnableAll and resolve their own database from the table
    if(get_security_type() == Security::SecurityType::kEnableAll)
        return DatabaseResolution::kNotApplicable;

    // Without a user there is nothing to verify the access against
    if(function_data_.get_id_user().empty())
        return DatabaseResolution::kNotApplicable;

    // The table identifier is optional: endpoints without it keep the cookie
    auto table_identifier = FindRequestParameter_("table-identifier");
    if(table_identifier.empty())
        return DatabaseResolution::kNotApplicable;

    // The table identifier is unique among databases, so it resolves the database
    // in one round trip. The access of the current user is verified in the same
    // query to avoid a second one per request.
    auto action = StructBX::Functions::Action("resolve_database_from_table");
    action.set_sql_code(
        "SELECT s.id_database " \
        ",(SELECT COUNT(1) FROM databases_users su " \
        "  WHERE su.id_database = s.id_database AND su.id_user = ?) AS user_access " \
        "FROM `tables` s " \
        "WHERE s.identifier = ? AND s.state != 'archived' LIMIT 1"
    );
    action.AddParameter_("id_user", function_data_.get_id_user(), false);
    action.AddParameter_("table-identifier", table_identifier, false);

    if(!action.Work_())
        return DatabaseResolution::kNotApplicable;

    auto first = action.get_results()->First_();
    if(first->IsNull_())
        return DatabaseResolution::kNotApplicable;

    // The system user is not bound to databases_users, same bypass as the actions
    if(get_users_manager().get_current_user().get_type() != "system")
    {
        auto user_access = action.get_results()->ExtractField_(0, 1);
        if(user_access->IsNull_() || user_access->Int_() < 1)
            return DatabaseResolution::kDenied;
    }

    // The resolved database replaces the cookie for this request only: the cookie
    // is not rewritten, so the database selected in the UI is not changed behind it
    function_data_.set_database_id(first->ToString_());
    add_database_id_cookie_ = false;

    return DatabaseResolution::kResolved;
}

std::string BackendHandler::FindRequestParameter_(const std::string& name)
{
    // Query parameters cover GET requests and the URL encoded bodies
    for(auto& parameter : get_query_parameters())
    {
        if(parameter.first == name)
            return parameter.second;
    }

    // Multipart bodies
    if(get_form() != nullptr)
    {
        auto found = get_form()->find(name);
        if(found != get_form()->end())
            return found->second;
    }

    // JSON bodies: [{name, value}, ...], the same shape IdentifyParameters_ reads
    auto json_array = get_json_array();
    if(json_array != nullptr)
    {
        for(std::size_t a = 0; a < json_array->size(); a++)
        {
            auto parameter_object = json_array->getObject(a);
            if(parameter_object == nullptr)
                continue;

            auto parameter_name = parameter_object->get("name");
            if(parameter_name.isEmpty() || parameter_name.toString() != name)
                continue;

            auto value = parameter_object->get("value");
            if(value.isEmpty())
                continue;

            return value.toString();
        }
    }

    return "";
}

bool BackendHandler::VerifyActiveUser_()
{
    if (get_users_manager().get_current_user().get_status() == "active")
        return true;
    else
        return false;
}