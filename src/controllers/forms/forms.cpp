
#include "controllers/forms/forms.h"
#include "controllers/tables/data.h"
#include "core/error_codes.h"
#include "core/resource_state.h"
#include "functions/action.h"
#include "tools/random_generator.h"

using namespace StructBX::Controllers::Forms;

namespace
{
    // The public form runs the same queries as the private endpoints, but in
    // process: there is no session, so the only gate is the verification already
    // done by the pfv/ltv actions. The answer reproduces the shape of a JSON
    // endpoint, so the frontend receives exactly the same body as before.
    void SendActionResult_(StructBX::Functions::Function& self, StructBX::Functions::Action::Ptr action)
    {
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action->get_custom_error(), action->get_custom_error_code());
            return;
        }

        self.CompoundResponse_(HTTP::Status::kHTTP_OK, action->get_json_result());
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

void Forms::VerifyPublicFormEnabled::CheckPublicFormEnabled(StructBX::Functions::Action::Ptr action, bool requires_write)
{
    // The state of the table and of its database are read with the form flag, so
    // the public form follows the same matrix as the private data endpoints: an
    // archived table disappears, a table under maintenance is temporarily
    // unavailable and a read-only table only accepts reads.
    action->set_sql_code(
        "SELECT " \
            "f.public_form AS public_form, d.identifier AS database_id " \
            ",f.state AS state, d.state AS database_state " \
        "FROM tables f " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ?"
    );
    action->set_final(false);

    // The form endpoints answer with their own code, because a visitor of a
    // public form never sees a permission error
    action->SetupCondition_("verify-resource-state", Query::ConditionType::kError, [requires_write](StructBX::Functions::Action& self)
    {
        using namespace StructBX::Core::ResourceState;

        auto row = self.get_results()->size() < 1 ? nullptr : self.get_results()->at(0);
        if(row == nullptr)
            return true;

        const std::string state = MostRestrictive_(
            row->ExtractField_("state")->ToString_()
            ,row->ExtractField_("database_state")->ToString_()
        );

        const bool denied = requires_write ? DeniesWrite_(state) : DeniesRead_(state);
        if(!denied)
            return true;

        self.set_custom_error("This form is temporarily unavailable.");
        self.set_custom_error_code(ERR_FORM_RESOURCE_UNAVAILABLE);
        return false;
    });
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
            ",t.state AS state, d.state AS database_state " \
        "FROM tables t " \
        "JOIN `databases` d ON d.identifier = t.id_database " \
        "WHERE t.identifier = ?"
    );
    action->set_final(false);

    // The options of a selection column are only filled while the linked table
    // can be read: an archived or paused table stops being offered instead of
    // failing the whole form when the visitor tries to submit it.
    action->SetupCondition_("verify-linked-resource-state", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        using namespace StructBX::Core::ResourceState;

        auto row = self.get_results()->size() < 1 ? nullptr : self.get_results()->at(0);
        if(row == nullptr)
            return true;

        const std::string state = MostRestrictive_(
            row->ExtractField_("state")->ToString_()
            ,row->ExtractField_("database_state")->ToString_()
        );
        if(!DeniesRead_(state))
            return true;

        self.set_custom_error("The linked table is not available on this form.");
        self.set_custom_error_code(ERR_FORM_RESOURCE_UNAVAILABLE);
        return false;
    });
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

Forms::ReadTableSpecific::ReadTableSpecific(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/tables/read/identifier
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/tables/read/identifier", HTTP::EnumMethods::kHTTP_GET, "endpoint.forms.tables.read.identifier");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    function->SetupCustomProcess_([pfv](StructBX::Functions::Function& self)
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

        // The table is only reachable through its identifier, so the query of the
        // private endpoint is repeated here with the requested value
        auto read_table = std::make_shared<StructBX::Functions::Action>("read_table_by_identifier");
        read_table->set_sql_code(
            "SELECT " \
                "identifier, name, state, public_form, description, id_column_display, date_format, created_at " \
            "FROM tables " \
            "WHERE " \
                "identifier = ? "
        );
        read_table->AddParameter_("identifier", table_identifier_param->get()->ToString_(), false);

        SendActionResult_(self, read_table);
    });

    get_functions()->push_back(function);
}

Forms::ReadTableData::ReadTableData(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/tables/data/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/tables/data/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.forms.tables.data.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Linked table verification
    auto ltv = function->AddAction_("ltv");
    VerifyLinkedTableReadable struct_verify_linked_table_readable(function_data);
    struct_verify_linked_table_readable.CheckLinkedTableReadable(ltv);

    // Setup custom process
    function->SetupCustomProcess_([ltv](StructBX::Functions::Function& self)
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

        // The linked read is shared with the private endpoint, it runs in process
        // without the permission actions: the ltv gate above already allowed it
        Tables::Data::ProcessTableRead_(self, linked_database_id->ToString_(), nullptr, nullptr);
    });

    get_functions()->push_back(function);
}

Forms::ReadColumns::ReadColumns(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/columns/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/columns/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.forms.columns.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    function->SetupCustomProcess_([pfv](StructBX::Functions::Function& self)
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

        // Only the fields required to render the form are selected, any other
        // value of the private columns listing never leaves the server
        auto read_columns = std::make_shared<StructBX::Functions::Action>("read_columns_by_table");
        read_columns->set_sql_code(
            "SELECT " \
                "tc.identifier, tc.name, tc.required, tc.default_value, tc.description, tc.link_to, tc.column_type, tc.multiple, " \
                "(SELECT name FROM tables WHERE identifier = tc.link_to) AS link_to_table_name " \
                ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
                    "FROM tables_columns_options o WHERE o.id_column = tc.identifier) AS options " \
            "FROM tables_columns tc " \
            "JOIN tables t ON t.identifier = tc.id_table " \
            "WHERE " \
                "t.identifier = ? "
            "ORDER BY tc.position ASC"
        );
        read_columns->AddParameter_("table-identifier", table_identifier_param->get()->ToString_(), false);

        SendActionResult_(self, read_columns);
    });

    get_functions()->push_back(function);
}

Forms::ReadDatabaseUsers::ReadDatabaseUsers(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/databases/users/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/databases/users/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.forms.databases.users.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv);

    // Setup custom process
    function->SetupCustomProcess_([pfv](StructBX::Functions::Function& self)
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

        // The users of the database of the form are the only ones available to
        // the user columns, the query is the same one of the private endpoint
        auto read_users = std::make_shared<StructBX::Functions::Action>("read_database_users");
        read_users->set_sql_code(
            "SELECT nu.identifier, nu.username, sp.created_at " \
            "FROM users nu " \
            "JOIN databases_users sp ON sp.id_user = nu.identifier " \
            "WHERE sp.id_database = ? AND nu.type = 'default'"
        );
        read_users->AddParameter_("identifier", database_id->ToString_(), false);

        SendActionResult_(self, read_users);
    });

    get_functions()->push_back(function);
}

Forms::AddData::AddData(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/forms/tables/data/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/forms/tables/data/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.forms.tables.data.add");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Public form verification
    auto pfv = function->AddAction_("pfv");
    VerifyPublicFormEnabled struct_verify_public_form_enabled(function_data);
    struct_verify_public_form_enabled.CheckPublicFormEnabled(pfv, true);

    // Setup custom process
    function->SetupCustomProcess_([pfv](StructBX::Functions::Function& self)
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

        // The visitor has no account, so the row is stored with an anonymous
        // identifier and no user is created in the database. The owner column
        // and the current-user columns receive this value, exactly like the
        // random identifier the old temporary system user provided
        Security::User anonymous_user;
        anonymous_user.set_id(Tools::RandomGenerator().GenerateAlphanumericID_(20));
        self.set_current_user(anonymous_user);

        // The insertion is shared with the private endpoint, it runs in process
        // without the permission action: the pfv gate above already allowed it
        Tables::Data::AddRow_(self, database_id->ToString_(), nullptr);
    });

    get_functions()->push_back(function);
}
