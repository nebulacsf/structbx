
#include "functions/action.h"
#include <algorithm>
#include <cctype>
#include <Poco/Nullable.h>

#include "core/error_codes.h"

using namespace StructBX;
using namespace StructBX::Functions;

Action::Action(std::string identifier) :
    identifier_(identifier)
    ,status_("OK.")
    ,message_("OK.")
    ,custom_error_(ERR_ACT_INTERNAL)
    ,custom_error_code_("")
    ,last_insert_id_(0)
    ,final_(true)
    ,error_(false)
    ,json_result_valid_(false)
    ,sql_code_("SELECT 1")
    ,affected_rows_(0)
{
    results_ = std::make_shared<Query::Results>();
}

Action::~Action()
{
}

void Action::SetValueToParamater_(Tools::DValue::Ptr value, std::string name)
{
    // Find if exists parameter
    auto found_param = std::find_if(parameters_.begin(), parameters_.end(), [name](Query::Parameter::Ptr& param)
    {
        return param->get_name() == name;
    });

    // Remplace parameter value
    if(found_param != parameters_.end())
    {
        found_param->get()->set_value(value);
    }
}

std::vector<Query::Parameter::Ptr>::iterator Action::GetParameter_(std::string name)
{
    auto found = std::find_if(parameters_.begin(), parameters_.end(), [name](Query::Parameter::Ptr param)
    {
        return param->get_name() == name;
    });

    return found;
}

void Action::SetupCondition_(std::string identifier, Query::ConditionType type, Query::Condition<Action&>::Functor functor)
{
    condition_ = std::make_shared<Query::Condition<Action&>>(identifier, type, functor);
}

void Action::CaptureBlueprint_()
{
    // The controller setup is the blueprint: the configuration values written while
    // the action is built are restored on every request reuse
    blueprint_captured_ = true;
    blueprint_parameters_ = parameters_.size();
    default_custom_error_ = custom_error_;
    default_custom_error_code_ = custom_error_code_;
    default_final_ = final_;
}

void Action::ResetForRequest_()
{
    // Runtime state of the previous request
    status_ = "OK.";
    message_ = "OK.";
    error_ = false;
    affected_rows_ = 0;
    last_insert_id_ = 0;
    json_result_valid_ = false;
    json_result_ = nullptr;
    actions_container_.clear();

    // The statement and the borrowed session are released: the pooled session
    // returns to the pool instead of being kept alive by the action
    ReleaseSession_();

    // A new container, the previous results must not be appended again
    results_ = std::make_shared<Query::Results>();

    // Parameters added while serving a request are not part of the blueprint, so
    // they are dropped instead of being accumulated by the next request
    if(blueprint_captured_ && parameters_.size() > blueprint_parameters_)
        parameters_.erase(parameters_.begin() + static_cast<std::ptrdiff_t>(blueprint_parameters_), parameters_.end());

    for(auto& parameter : parameters_)
        parameter->ResetValue_();

    // Configuration values written by the controller setup
    if(blueprint_captured_)
    {
        custom_error_ = default_custom_error_;
        custom_error_code_ = default_custom_error_code_;
        final_ = default_final_;
    }
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, std::string value_string, bool editable)
{
    Tools::DValue::Ptr value = std::make_shared<Tools::DValue>(value_string);
    parameters_.push_back(std::make_shared<Query::Parameter>(name, value, editable));
    return parameters_.back();
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, const char* value_string, bool editable)
{
    Tools::DValue::Ptr value = std::make_shared<Tools::DValue>(value_string);
    parameters_.push_back(std::make_shared<Query::Parameter>(name, value, editable));
    return parameters_.back();
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, int value_int, bool editable)
{
    Tools::DValue::Ptr value = std::make_shared<Tools::DValue>(value_int);
    parameters_.push_back(std::make_shared<Query::Parameter>(name, value, editable));
    return parameters_.back();
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, float value_float, bool editable)
{
    Tools::DValue::Ptr value = std::make_shared<Tools::DValue>(value_float);
    parameters_.push_back(std::make_shared<Query::Parameter>(name, value, editable));
    return parameters_.back();
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, bool value_bool, bool editable)
{
    Tools::DValue::Ptr value = std::make_shared<Tools::DValue>(value_bool);
    parameters_.push_back(std::make_shared<Query::Parameter>(name, value, editable));
    return parameters_.back();
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, Tools::DValue::Ptr value, bool editable)
{
    parameters_.push_back(std::make_shared<Query::Parameter>(name, value, editable));
    return parameters_.back();
}

Query::Parameter::Ptr Action::AddParameter_(std::string name, Query::Field::Position field_position, std::string related_action, bool editable)
{
    parameters_.push_back(std::make_shared<Query::Parameter>(name, field_position, related_action, editable));
    return parameters_.back();
}

bool Action::Work_()
{
    if (!suppress_debug_)
        Tools::OutputLogger::Debug_("Action " + identifier_);

    // Compose query
    ComposeQuery_();
    if(error_) { ReleaseSession_(); return false; }

    // Execute query
    ExecuteQuery_();
    if(error_) { ReleaseSession_(); return false; }

    // Make results
    MakeResults_();
    if(error_) { ReleaseSession_(); return false; }

    // Get LAST_INSERT_ID (only INSERT statements generate one)
    if(IsInsertStatement_())
    {
        GetLastInsertID_();
        if(error_) { ReleaseSession_(); return false; }
    }

    // Release session
    ReleaseSession_();
    if(error_) return false;
    
    // Verify condition
    if(!VerifyCondition_())
        return false;

    // Invalidate the JSON result, it is built on demand by get_json_result()
    json_result_valid_ = false;

    return true;
}

bool Action::IsInsertStatement_() const
{
    // Find the first non blank character of the statement
    auto it = std::find_if_not(sql_code_.begin(), sql_code_.end(), [](unsigned char character)
    {
        return std::isspace(character) != 0;
    });

    // Compare the statement prefix ignoring case
    static const std::string kInsert = "INSERT";
    if(static_cast<std::size_t>(std::distance(it, sql_code_.end())) < kInsert.size())
        return false;

    return std::equal(kInsert.begin(), kInsert.end(), it, [](char expected, char found)
    {
        return std::toupper(static_cast<unsigned char>(found)) == expected;
    });
}

JSON::Object::Ptr Action::get_json_result()
{
    // Reuse the cached result when the action has not changed it
    if(json_result_valid_ && json_result_.get() != nullptr)
        return json_result_;

    json_result_ = CreateJSONResult_();
    if(json_result_.get() == nullptr)
    {
        json_result_valid_ = false;
        return json_result_;
    }

    json_result_->set("status", get_status());
    json_result_->set("message", get_message());
    json_result_valid_ = true;

    return json_result_;
}

bool Action::ComposeQuery_()
{
    try
    {
        if(error_) {return false;}

        // Initialize de query statement
            if(!InitializeQuery_())
                return false;

        // Set the query
            *query_ << sql_code_;

        // Set the parameters
            for(auto& param : parameters_)
            {
                if (!suppress_debug_)
                {
                    if(param->get_value()->TypeIsIqual_(Tools::DValue::Type::kEmpty))
                        Tools::OutputLogger::Debug_("Parameter in ComposeQuery_(): " + param->get_name() + ": -- EMPTY VALUE --");
                    else if(param->ToString_().size() < 1000)
                        Tools::OutputLogger::Debug_("Parameter in ComposeQuery_(): " + param->get_name() + ": " + param->ToString_());
                    else
                        Tools::OutputLogger::Debug_("Parameter in ComposeQuery_(): " + param->get_name() + ": -- BIG STRING --");
                }
                
                // Setup positional parameter
                SetupPositionParameter_(param);

                // Verify Parameter condition
                if(!VerifyParameterCondition_(param))
                    return false;

                // Add final value to query
                switch(param->get_value()->get_type())
                {
                    case Tools::DValue::Type::kEmpty:
                    {
                        Poco::NullType value;
                        *query_ , use(value);
                        break;
                    }
                    case Tools::DValue::Type::kString:
                    {
                        auto& value = param->StringValue_();
                        *query_ , use(value);
                        break;
                    }
                    case Tools::DValue::Type::kInteger:
                    {
                        auto& value = param->IntValue_();
                        *query_ , use(value);
                        break;
                    }
                    case Tools::DValue::Type::kFloat:
                    {
                        auto& value = param->FloatValue_();
                        *query_ , use(value);
                        break;
                    }
                    case Tools::DValue::Type::kBoolean:
                    {
                        auto& value = param->BoolValue_();
                        *query_ , use(value);
                        break;
                    }
                }
            }

        // Return
            if (!suppress_debug_)
                Tools::OutputLogger::Debug_("Final query: " + query_->toString());
            return true;
    }
    catch(MySQL::MySQLException& error)
    {
        NotifyError_("Error on action.cpp on ComposeQuery_(): " + std::string(error.message()));
        return false;
    }
    catch(std::runtime_error& error)
    {
        NotifyError_("Error on action.cpp on ComposeQuery_(): " + std::string(error.what()));
        return false;
    }
    catch(std::exception& error)
    {
        NotifyError_("Error on action.cpp on ComposeQuery_(): " + std::string(error.what()));
        return false;
    }
    return false;
}

void Action::ExecuteQuery_()
{
    try
    {
        if(error_)
            return;

        affected_rows_ = query_->execute();
    }
    catch(Poco::DataException& ce)
    {
        NotifyError_("Error on action.cpp on ExecuteQuery_(): " + std::string(ce.message()));
        return;
    }
    catch(MySQL::MySQLException& error)
    {
        NotifyError_("Error on action.cpp on ExecuteQuery_(): " + std::string(error.message()));
        return;
    }
    catch(std::runtime_error& error)
    {
        NotifyError_("Error on action.cpp on ExecuteQuery_(): " + std::string(error.what()));
        return;
    }
    catch(std::exception& error)
    {
        NotifyError_("Error on action.cpp on ExecuteQuery_(): " + std::string(error.what()));
        return;
    }
}

void Action::ExtractResults_(Data::RecordSet& results_dataquery, Query::Results::Ptr& results)
{
    for(auto& it : results_dataquery)
    {
        Query::Row::Ptr row_fields(new Query::Row);

        std::size_t col = 0;
        for(size_t a = 0; a < it.fieldCount(); a++)
        {
            auto column_name = results_dataquery.columnName(col);
            auto value = it.get(a);
            // Create shared Query::Field
            row_fields->push_back(std::make_shared<Query::Field>(column_name, Tools::DValue::Ptr(new Tools::DValue(value))));
            col++;
        }

        results->push_back(std::move(row_fields));
    }
}

void Action::MakeResults_()
{
    try
    {
        if(error_)
            return;

        // Default values
            if(query_.get() == nullptr)
                return;

        // Variables
            Data::RecordSet results_dataquery(*query_);

        // Make Results
            ExtractResults_(results_dataquery, results_);
    }
    catch(JSON::JSONException& error)
    {
        NotifyError_("Error on action.cpp on MakeResults_(): " + std::string(error.message()));
        return;
    }
    catch(std::runtime_error& error)
    {
        NotifyError_("Error on action.cpp on MakeResults_(): " + std::string(error.what()));
        return;
    }
    catch(std::exception& error)
    {
        NotifyError_("Error on action.cpp on MakeResults_(): " + std::string(error.what()));
        return;
    }

    return;
}

JSON::Object::Ptr Action::CreateJSONResult_()
{
    try
    {
        // Variables
            JSON::Object::Ptr result_json = new JSON::Object();
            JSON::Array::Ptr columns_array = new JSON::Array();
            JSON::Array::Ptr data_array = new JSON::Array();

        if(error_)
        {
            return result_json;
        }
        
        // Make columns array
            if(results_->size() > 0)
            {
                auto first_row = results_->front();
                for(auto field : *first_row)
                {
                    columns_array->set(columns_array->size(), field.get()->get_column_name());
                }
            }

        // Make JSON data
            for(auto& rows : *results_)
            {
                JSON::Object::Ptr row_fields = new JSON::Object();
                
                // Iterate over rows
                for(auto& field : *rows)
                {
                    auto column_name = field->get_column_name();
                    auto& field_value = field->get_value();
                    switch(field->get_value()->get_type())
                    {
                        case Tools::DValue::Type::kBoolean:
                            row_fields->set(column_name, field_value->Bool_());
                            break;
                        case Tools::DValue::Type::kFloat:
                            row_fields->set(column_name, field_value->Float_());
                            break;
                        case Tools::DValue::Type::kInteger:
                            row_fields->set(column_name, field_value->Int_());
                            break;
                        case Tools::DValue::Type::kString:
                            row_fields->set(column_name, field_value->String_());
                            break;
                        case Tools::DValue::Type::kEmpty:
                            row_fields->set(column_name, "");
                            break;
                    }
                }

                data_array->set(data_array->size(), row_fields);
            }

            result_json->set("columns", columns_array);
            result_json->set("data", data_array);

            return result_json;
    }
    catch(JSON::JSONException& error)
    {
        Tools::OutputLogger::Error_("Error on action.cpp on CreateJSONResult_(): " + std::string(error.message()));
        return JSON::Object::Ptr{};
    }
    catch(std::runtime_error& error)
    {
        Tools::OutputLogger::Error_("Error on action.cpp on CreateJSONResult_(): " + std::string(error.what()));
        return JSON::Object::Ptr{};
    }
    catch(std::exception& error)
    {
        Tools::OutputLogger::Error_("Error on action.cpp on CreateJSONResult_(): " + std::string(error.what()));
        return JSON::Object::Ptr{};
    }
}

void Action::GetLastInsertID_()
{
    try
    {
        query_ = std::make_shared<Data::Statement>(*session_);
        *query_ << "SELECT LAST_INSERT_ID()";
        ExecuteQuery_();
        if(error_)
            return;

        // Default values
        if(query_.get() == nullptr)
            return;

        // Variables
        Data::RecordSet results_dataquery(*query_);
        auto results = Query::Results::Ptr(new Query::Results());

        // Make Results
        ExtractResults_(results_dataquery, results);

        // Get LastInsertID
        auto id = results->First_();
        if(!id->IsNull_() && id->get_value()->TypeIsIqual_(Tools::DValue::Type::kInteger))
            last_insert_id_ = id->Int_();

    }
    catch(JSON::JSONException& error)
    {
        NotifyError_("Error on action.cpp on GetLastInsertID_(): " + std::string(error.message()));
        return;
    }
    catch(std::runtime_error& error)
    {
        NotifyError_("Error on action.cpp on GetLastInsertID_(): " + std::string(error.what()));
        return;
    }
    catch(std::exception& error)
    {
        NotifyError_("Error on action.cpp on GetLastInsertID_(): " + std::string(error.what()));
        return;
    }
}

void Action::NotifyError_(std::string message)
{
    Tools::OutputLogger::Error_(message);
    set_error(true);
}

void Action::ReleaseSession_()
{
    // The statement holds the prepared mysql_stmt of the connection: it has to be
    // destroyed while the session still belongs to this action, otherwise its
    // destructor touches a connection that the pool already gave to another thread
    query_ = nullptr;

    if(session_.get() == nullptr)
        return;

    try
    {
        // In a pooled session close() returns the connection to the pool
        session_->close();
    }
    catch(std::exception& error)
    {
        // A failing close must never abort the request, the session is dropped
        NotifyError_("Error on action.cpp on ReleaseSession_(): " + std::string(error.what()));
    }

    session_ = nullptr;
}

bool Action::InitializeQuery_()
{
    // A statement left over from a previous failed cycle is destroyed while its
    // connection is still ours
    ReleaseSession_();

    try
    {
        session_ = Query::DatabaseManager::StartSessionMySQL_();
        if(session_.get() == nullptr)
        {
            throw MySQL::MySQLException("Error to connect to database server.");
            return false;
        }

        query_ = std::make_shared<Data::Statement>(*session_);
        return true;
    }
    catch(MySQL::MySQLException& error)
    {
        NotifyError_("Error on action.cpp on InitializeQuery_(): " + std::string(error.message()));
        return false;
    }
    catch(std::runtime_error& error)
    {
        NotifyError_("Error on action.cpp on InitializeQuery_(): " + std::string(error.what()));
        return false;
    }
    catch(std::exception& error)
    {
        NotifyError_("Error on action.cpp on InitializeQuery_(): " + std::string(error.what()));
        return false;
    }
    return false;
}

void Action::SetupPositionParameter_(Query::Parameter::Ptr parameter)
{
    if(parameter->get_parameter_type() == Query::ParameterType::kPosition)
    {
        // Find action results
        auto action_found = std::find_if(actions_container_.begin(), actions_container_.end(),[&parameter](Functions::Action::Ptr action)
        {
            return action->get_identifier() == parameter->get_related_action();
        });

        // Set DValue found
        if(action_found != actions_container_.end())
        {
            auto row_value = action_found->get()->get_results()->ExtractField_(parameter->get_field_position());
            if(!row_value->IsNull_())
                parameter->set_value(row_value->get_value());
        }
    }
}

bool Action::VerifyParameterCondition_(Query::Parameter::Ptr parameter)
{
    bool result = true;
    if(parameter->get_condition() == nullptr)
        result = true;
    else if(!parameter->get_condition()->VerifyCondition_(parameter))
    {
        switch(parameter->get_condition()->get_type())
        {
            case Query::ConditionType::kWarning:
            {
                if(parameter->get_error() == "")
                    Tools::OutputLogger::Debug_("Parameter condition warning (Identifier: " + parameter->get_condition()->get_identifier() + ", Parameter name: " + parameter->get_name() + ").");
                else
                    Tools::OutputLogger::Debug_(parameter->get_error());
                result = true;
                break;
            }
            case Query::ConditionType::kError:
            {
                if(parameter->get_error() == "")
                {
                    Tools::OutputLogger::Debug_("Parameter condition error (Identifier: " + parameter->get_condition()->get_identifier() + ", Parameter name: " + parameter->get_name() + ").");
                    set_custom_error("Parameter condition error (Identifier: " + parameter->get_condition()->get_identifier() + ", Parameter name: " + parameter->get_name() + ").");
                }
                else
                {
                    Tools::OutputLogger::Debug_(parameter->get_error());
                    set_custom_error(parameter->get_error());
                }
                error_ = true;
                result = false;
                break;
            }
        }
    }
    return result;
}

bool Action::VerifyCondition_()
{
    bool result = true;
    if(condition_ == nullptr)
        result = true;
    else if(!condition_->VerifyCondition_(*this))
    {
        switch(condition_->get_type())
        {
            case Query::ConditionType::kWarning:
            {
                if(custom_error_ == "")
                    Tools::OutputLogger::Debug_("Action condition warning (Identifier: " + condition_->get_identifier() + ", Action: " + identifier_ + ").");
                else
                    Tools::OutputLogger::Debug_(custom_error_);
                result = true;
                break;
            }
            case Query::ConditionType::kError:
            {
                if(custom_error_ == "")
                {
                    Tools::OutputLogger::Debug_("Action condition error (Identifier: " + condition_->get_identifier() + ", Action: " + identifier_ + ").");
                    set_custom_error("Action condition error (Identifier: " + condition_->get_identifier() + ", Action: " + identifier_ + ").");
                }
                else
                {
                    Tools::OutputLogger::Debug_(custom_error_);
                    set_custom_error(custom_error_);
                }
                error_ = true;
                result = false;
                break;
            }
        }
    }
    return result;
}