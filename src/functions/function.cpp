
#include "functions/function.h"

#include "core/error_codes.h"

using namespace StructBX;
using namespace StructBX::Functions;

Function::Function() :
    endpoint_("")
    ,title_("")
    ,target_("")
    ,error_(false)
    ,error_message_("")
    ,error_code_("")
    ,response_type_(ResponseType::kJSON)
    ,method_(HTTP::EnumMethods::kHTTP_GET)
    ,file_manager_(new Files::FileManager())
    ,custom_process_([](Function&){})
    ,json_array_(new JSON::Array())
    ,json_object_(new JSON::Object())
    ,data_(new JSON::Array())
{
    
}

Function::Function(std::string endpoint, HTTP::EnumMethods method, ResponseType response_type) :
    endpoint_(endpoint)
    ,title_("")
    ,target_("")
    ,error_(false)
    ,error_message_("")
    ,error_code_("")
    ,response_type_(response_type)
    ,method_(method)
    ,file_manager_(new Files::FileManager())
    ,custom_process_([](Function&){})
    ,json_array_(new JSON::Array())
    ,json_object_(new JSON::Object())
    ,data_(new JSON::Array())
{
    
}

Function::Function(std::string endpoint, HTTP::EnumMethods method, std::string title, ResponseType response_type) :
    endpoint_(endpoint)
    ,title_(title)
    ,target_("")
    ,error_(false)
    ,error_message_("")
    ,error_code_("")
    ,response_type_(response_type)
    ,method_(method)
    ,file_manager_(new Files::FileManager())
    ,custom_process_([](Function&){})
    ,json_array_(new JSON::Array())
    ,json_object_(new JSON::Object())
    ,data_(new JSON::Array())
{
    
}

std::vector<Query::Parameter::Ptr>::iterator Function::GetParameter_(std::string name)
{
    auto found = std::find_if(parameters_.begin(), parameters_.end(), [&name](Query::Parameter::Ptr parameter)
    {
        return parameter->get_name() == name;
    });

    return found;
}

Action::Ptr Function::AddAction_(std::string identifier)
{
    Action::Ptr action = std::make_shared<Action>(identifier);
    actions_.push_back(action);
    return action;
}

void Function::Setup_(HTTP::Request::HTTPServerRequestPtr request, HTTP::Request::HTTPServerResponsePtr response)
{
    if(request.has_value())
        SetupRequest_(*request.value());
    else
    {
        JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Error to setup Request in Function", ERR_FUNCTION_SETUP_REQ);
        return;
    }
    if(response.has_value())
        SetupResponse_(*response.value());
    else
    {
        JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Error to setup Response in Function", ERR_FUNCTION_SETUP_RES);
        return;
    }
}

void Function::Process_(HTTP::Request::HTTPServerRequestPtr request, HTTP::Request::HTTPServerResponsePtr response)
{
    // Reset the error state, functions are shared between requests
    error_ = false;
    error_message_ = "";
    error_code_ = "";

    Tools::OutputLogger::Debug_("Function " + endpoint_);

    try
    {
        Setup_(request, response);

        switch(response_type_)
        {
            case Functions::Function::ResponseType::kJSON:
            {
                JSON::Object::Ptr json_result;
                if(!ProcessJSON_(json_result))
                {
                    if(error_)
                    {
                        JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, error_message_, error_code_);
                        Tools::OutputLogger::Debug_("Error on function.cpp on Process_(): " + error_message_);
                        return;
                    }
                }

                // A JSON function without a final action has nothing to send
                if(json_result.get() == nullptr)
                {
                    error_message_ = "The function does not have a final action to respond with.";
                    error_code_ = ERR_FUN_NO_FINAL;
                    JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, error_message_, error_code_);
                    Tools::OutputLogger::Error_("Error on function.cpp on Process_(): " + error_message_);
                    return;
                }

                // Send JSON results
                CompoundResponse_(HTTP::Status::kHTTP_OK, json_result);

                break;
            }
            case Functions::Function::ResponseType::kCustom:
            {
                // A custom function without a process cannot respond
                if(!custom_process_set_)
                {
                    error_message_ = "The function does not have a custom process to respond with.";
                    error_code_ = ERR_FUN_NO_PROCESS;
                    JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, error_message_, error_code_);
                    Tools::OutputLogger::Error_("Error on function.cpp on Process_(): " + error_message_);
                    return;
                }

                custom_process_(*this);
                break;
            }
        }
    }
    catch(std::runtime_error& error)
    {
        if(error_message_.empty())
        {
            error_message_ = error.what();
            error_code_ = ERR_FUN_UNKNOWN;
        }

        JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, error_message_, error_code_);
        Tools::OutputLogger::Error_("Error on function.cpp on Process_(): " + error_message_);
        return;
    }
    catch(std::exception& error)
    {
        if(error_message_.empty())
        {
            error_message_ = error.what();
            error_code_ = ERR_FUN_UNKNOWN;
        }

        JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, error_message_, error_code_);
        Tools::OutputLogger::Error_("Error on function.cpp on Process_(): " + error_message_);
        return;
    }
    catch(...)
    {
        JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Unknown error", ERR_FUN_UNKNOWN);
        Tools::OutputLogger::Error_("Error on function.cpp on Process_(): Unknown error");
        return;
    }
}

bool Function::ProcessAction_(Action::Ptr action)
{
    // Copy actions references
    action->get_actions_container().clear();
    action->get_actions_container().insert(action->get_actions_container().end(), actions_.begin(), actions_.end());
    
    // Identify parameters
    if(action->get_error())
    {
        error_ = true;
        error_message_ = action->get_custom_error();
        error_code_ = action->get_custom_error_code();
        return false;
    }

    // Execute action
    if(!action->Work_())
    {
        error_ = true;
        error_message_ = action->get_custom_error();
        error_code_ = action->get_custom_error_code();
        return false;
    }
    return true;
}

bool Function::ProcessJSON_(JSON::Object::Ptr& json_result)
{
    // Process actions of the function
    for(auto& action : actions_)
    {
        // Process Action
        if(!ProcessAction_(action))
        {
            error_ = true;
            return false;
        }

        // Set JSON results
        if(action->get_final())
            json_result = action->get_json_result();
    }

    return true;
}

void Function::DownloadProcess_(std::string& filepath)
{
    // Manage the file
    file_manager_->set_operation_type(Files::OperationType::kDownload);
    file_manager_->get_files().push_back(file_manager_->CreateTempFile_("/" + filepath));
    auto& tmp_file = file_manager_->get_files().front();

    // Check file
    if(!file_manager_->CheckFiles_())
    {
        HTMLResponse_(HTTP::Status::kHTTP_NOT_FOUND, "Requested file bad check.");
        return;
    }

    // Is supported
    if(!file_manager_->IsSupported_(tmp_file))
    {
        HTMLResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Requested file is not supported.");
        return;
    }
    file_manager_->ProcessContentLength_();

    // Reponse
    auto& response = get_http_server_response().value();
    response->setStatus(HTTPResponse::HTTP_OK);
    response->setContentType(tmp_file.get_content_type());
    response->setContentLength(tmp_file.get_content_length());
    
    std::ostream& out_reponse = response->send();

    // Download file
    file_manager_->DownloadFile_(out_reponse);
}

void Function::ResetForRequest_()
{
    // The function is reused by the next request served by this thread, so every
    // value that belongs to a single request is cleared here
    error_ = false;
    error_message_ = "";
    error_code_ = "";

    parameters_.clear();
    json_array_ = new JSON::Array();
    json_object_ = new JSON::Object();
    data_ = new JSON::Array();
    file_manager_ = std::make_shared<Files::FileManager>();

    // Actions created while serving a request (row policies, duplicate records,
    // selection values) belong to that request only
    if(actions_.size() > blueprint_actions_)
        actions_.erase(actions_.begin() + static_cast<std::ptrdiff_t>(blueprint_actions_), actions_.end());

    for(auto& action : actions_)
        action->ResetForRequest_();
}

void Function::CaptureBlueprint_()
{
    // The state right after the controller setup is the reference that every
    // request restores from
    blueprint_actions_ = actions_.size();
    for(auto& action : actions_)
        action->CaptureBlueprint_();
}

void Function::SetupCustomProcess_(std::function<void(Function&)> custom_process)
{
    custom_process_ = custom_process;
    custom_process_set_ = true;
}

void Function::IdentifyParameters_(Functions::Action::Ptr action)
{
    // Iterate over action parameters
    for(auto it : action->get_parameters())
    {
        // Iterate over Function parameters
        for(auto it2 : parameters_)
        {
            if(it2->get_name() == it->get_name() && it->get_editable())
            {
                // Copy function parameter value to action parameter value (Shared)
                it->set_value(it2->get_value());
            }
        }
    }
}

void Function::IdentifyParameters_(Functions::Action::Ptr action, std::vector<Query::Parameter::Ptr> parameters)
{
    // Iterate over action parameters
    for(auto it : action->get_parameters())
    {
        // Iterate over Function parameters
        for(auto it2 : parameters)
        {
            if(it2->get_name() == it->get_name() && it->get_editable())
            {
                // Copy function parameter value to action parameter value (Shared)
                it->set_value(it2->get_value());
            }
        }
    }
}