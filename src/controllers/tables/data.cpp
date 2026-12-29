
#include <algorithm>
#include <cctype>
#include <chrono>
#include <sstream>
#include <thread>
#include <unordered_map>
#include <unordered_set>

#include <Poco/JSON/Array.h>
#include <Poco/JSON/Object.h>
#include <Poco/JSON/Parser.h>
#include <Poco/File.h>

#include "controllers/tables/data.h"
#include "controllers/tables/column_types.h"
#include "controllers/tables/columns.h"
#include "core/error_codes.h"
#include "core/resource_state.h"

using namespace StructBX::Controllers;
using namespace StructBX::Controllers::Tables;

namespace
{
// Column names are compared without surrounding spaces and without case,
// because the metadata allows two columns called "Name" and "name" and the
// import mapping cannot tell them apart.
std::string NormalizeColumnName_(const std::string& value)
{
    size_t start = value.find_first_not_of(" \t\r\n");
    if(start == std::string::npos)
        return "";

    size_t end = value.find_last_not_of(" \t\r\n");
    std::string result = value.substr(start, end - start + 1);

    std::transform(result.begin(), result.end(), result.begin(), [](unsigned char character)
    {
        return static_cast<char>(std::tolower(character));
    });

    return result;
}

// Resource state matrix for the data plane.
//
// The permission queries read the state of the table and of its database in the
// same statement, and the most restrictive of the two decides: an active table
// inside a database under maintenance is under maintenance. Every data endpoint
// already runs one of these verification actions, so the lock is applied once
// here instead of once per controller.
//
// The metadata plane is deliberately left out: tables, columns and settings stay
// reachable so the state can always be reverted.
bool VerifyResourceState_(
    StructBX::Functions::Action& action
    ,bool requires_write
    ,StructBX::Query::Row::Ptr row
)
{
    using namespace StructBX::Core::ResourceState;

    if(row == nullptr)
        return true;

    const std::string table_state = row->ExtractField_("state")->ToString_();
    const std::string database_state = row->ExtractField_("database_state")->ToString_();
    const std::string state = MostRestrictive_(table_state, database_state);

    const bool denied = requires_write ? DeniesWrite_(state) : DeniesRead_(state);
    if(!denied)
        return true;

    if(Severity_(state) >= 3)
    {
        action.set_custom_error("This resource is archived: its records are not available.");
        action.set_custom_error_code(ERR_DATA_RESOURCE_ARCHIVED);
        return false;
    }
    if(Severity_(state) == 2)
    {
        action.set_custom_error("This resource is under maintenance: its records are temporarily unavailable.");
        action.set_custom_error_code(ERR_DATA_RESOURCE_MAINTENANCE);
        return false;
    }

    action.set_custom_error("This resource is in read-only mode: its records can be read but not changed.");
    action.set_custom_error_code(ERR_DATA_RESOURCE_READ_ONLY);
    return false;
}

std::string BuildInClauseValues(const std::string& value)
{
    std::string result;
    std::istringstream stream(value);
    std::string token;
    while(std::getline(stream, token, ','))
    {
        size_t start = token.find_first_not_of(" \t");
        if(start == std::string::npos)
            continue;
        size_t end = token.find_last_not_of(" \t");
        token = token.substr(start, end - start + 1);

        std::string escaped;
        escaped.reserve(token.size());
        for(char ch : token)
        {
            if(ch == '\'')
                escaped += "''";
            else
                escaped += ch;
        }
        if(!result.empty())
            result += ", ";
        result += "'" + escaped + "'";
    }
    return result;
}

// A snapshot has to stay well below the MEDIUMTEXT ceiling of the column that
// stores it, because the restore reads it back through a prepared statement.
// A value over this size is truncated: a partially restored record is better
// than a snapshot that cannot be read at all.
constexpr std::size_t kSnapshotMaxValueBytes = 65535;

// Cuts a value to at most max_bytes without breaking a UTF-8 sequence, because
// the snapshot travels as JSON and a broken sequence would corrupt it.
std::string TruncateSnapshotValue_(const std::string& value, std::size_t max_bytes)
{
    if(value.size() <= max_bytes)
        return value;

    std::size_t end = max_bytes;
    // A continuation byte starts with 10xxxxxx: step back to the lead byte of
    // the character it belongs to, so the character is dropped whole.
    while(end > 0 && (static_cast<unsigned char>(value[end]) & 0xC0) == 0x80)
        --end;

    return value.substr(0, end);
}

// Serializes a record into the JSON snapshot the trash keeps. NULLs travel as
// JSON null and every other value as text, so the restore reads the snapshot
// back with a single INSERT and lets MySQL cast each value to its column type.
std::string BuildRecordSnapshot_(StructBX::Query::Row::Ptr row)
{
    Poco::JSON::Object::Ptr snapshot = new Poco::JSON::Object();

    for(auto& field : *row)
    {
        const std::string column_name = field->get_column_name();
        if(field->IsNull_())
        {
            snapshot->set(column_name, Poco::Dynamic::Var());
            continue;
        }

        snapshot->set(column_name, TruncateSnapshotValue_(field->ToString_(), kSnapshotMaxValueBytes));
    }

    std::ostringstream out;
    snapshot->stringify(out);
    return out.str();
}
}

Tables::Data::Data(Tools::FunctionData& function_data) :
    FunctionData(function_data)
    ,struct_read_(function_data)
    ,struct_read_change_int_(function_data)
    ,struct_read_file_(function_data)
    ,struct_add_(function_data)
    ,struct_duplicate_(function_data)
    ,struct_import_(function_data)
    ,struct_modify_(function_data)
    ,struct_delete_(function_data)
    ,struct_trash_(function_data)
{
    
}

Tables::Data::VerifyPermissionsRead::VerifyPermissionsRead(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{

}

void Tables::Data::VerifyPermissionsRead::CheckReadPermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT f.identifier, f.state AS state, d.state AS database_state " \
        "FROM tables f " \
        "JOIN tables_permissions fp ON fp.id_table = f.identifier " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ? " \
            "AND fp.read = 1 AND fp.id_user = ?"
    );
    action->SetupCondition_("verify-permissions", Query::ConditionType::kError, [](StructBX::Functions::Action& action)
    {
        if(action.get_results()->size() < 1)
        {
            action.set_custom_error("You do not have the required permissions.");
            action.set_custom_error_code(ERR_DATA_NO_PERMISSION);
            return false;
        }

        // The state of the table and of its database lock the data plane
        return VerifyResourceState_(action, false, action.get_results()->at(0));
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

    action->AddParameter_("id_user", get_id_user(), false);
}

Tables::Data::VerifyPermissionsReadFromLink::VerifyPermissionsReadFromLink(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{

}

void Tables::Data::VerifyPermissionsReadFromLink::CheckReadViaLinkPermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT f.identifier, f.state AS state, d.state AS database_state " \
        "FROM tables f " \
        "JOIN tables_permissions fp ON fp.id_table = f.identifier " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ? " \
            "AND fp.id_user = ? " \
            "AND (SELECT COUNT(1) FROM tables_columns fc WHERE fc.link_to = f.identifier AND fc.deleted_at IS NULL) > 0"
    );
    action->SetupCondition_("verify-permissions", Query::ConditionType::kError, [](StructBX::Functions::Action& action)
    {
        if(action.get_results()->size() < 1)
        {
            action.set_custom_error("You do not have the required permissions.");
            action.set_custom_error_code(ERR_DATA_NO_PERMISSION);
            return false;
        }

        // The state of the table and of its database lock the data plane
        return VerifyResourceState_(action, false, action.get_results()->at(0));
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

    action->AddParameter_("id_user", get_id_user(), false);
}

Tables::Data::VerifyPermissionsAdd::VerifyPermissionsAdd(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    
}

void Tables::Data::VerifyPermissionsAdd::CheckAddPermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT f.identifier, f.state AS state, d.state AS database_state " \
        "FROM tables f " \
        "JOIN tables_permissions fp ON fp.id_table = f.identifier " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ? " \
            "AND fp.add = 1 AND fp.id_user = ?"
    );
    action->SetupCondition_("verify-permissions", Query::ConditionType::kError, [](StructBX::Functions::Action& action)
    {
        if(action.get_results()->size() < 1)
        {
            action.set_custom_error("You do not have the required permissions.");
            action.set_custom_error_code(ERR_DATA_NO_PERMISSION);
            return false;
        }

        // The state of the table and of its database lock the data plane
        return VerifyResourceState_(action, true, action.get_results()->at(0));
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

    action->AddParameter_("id_user", get_id_user(), false);
}

Tables::Data::VerifyPermissionsModify::VerifyPermissionsModify(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    
}

void Tables::Data::VerifyPermissionsModify::CheckModifyPermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT f.identifier, f.state AS state, d.state AS database_state " \
        "FROM tables f " \
        "JOIN tables_permissions fp ON fp.id_table = f.identifier " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ? " \
            "AND fp.modify = 1 AND fp.id_user = ?"
    );
    action->SetupCondition_("verify-permissions", Query::ConditionType::kError, [](StructBX::Functions::Action& action)
    {
        if(action.get_results()->size() < 1)
        {
            action.set_custom_error("You do not have the required permissions.");
            action.set_custom_error_code(ERR_DATA_NO_PERMISSION);
            return false;
        }

        // The state of the table and of its database lock the data plane
        return VerifyResourceState_(action, true, action.get_results()->at(0));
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

    action->AddParameter_("id_user", get_id_user(), false);
}

Tables::Data::VerifyPermissionsDelete::VerifyPermissionsDelete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    
}

void Tables::Data::VerifyPermissionsDelete::CheckDeletePermission(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT f.identifier, f.state AS state, d.state AS database_state " \
        "FROM tables f " \
        "JOIN tables_permissions fp ON fp.id_table = f.identifier " \
        "JOIN `databases` d ON d.identifier = f.id_database " \
        "WHERE f.identifier = ? " \
            "AND fp.delete = 1 AND fp.id_user = ?"
    );
    action->SetupCondition_("verify-permissions", Query::ConditionType::kError, [](StructBX::Functions::Action& action)
    {
        if(action.get_results()->size() < 1)
        {
            action.set_custom_error("You do not have the required permissions.");
            action.set_custom_error_code(ERR_DATA_NO_PERMISSION);
            return false;
        }

        // The state of the table and of its database lock the data plane
        return VerifyResourceState_(action, true, action.get_results()->at(0));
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

    action->AddParameter_("id_user", get_id_user(), false);
}

Tables::Data::RowPolicyEvaluator::RowPolicyEvaluator() 
{
    
}

bool Tables::Data::RowPolicyEvaluator::LoadPolicies(
    Functions::Function& self, std::string table_identifier)
{
    auto load_action = self.AddAction_("load_row_policies");
    load_action->set_suppress_debug(true);
    load_action->set_sql_code(
        "SELECT identifier, target_type, target_id, action_type, "
        "filter_column, filter_operator, filter_value, priority "
        "FROM tables_row_policies "
        "WHERE id_table = ? AND is_active = 1 "
        "ORDER BY priority ASC"
    );
    load_action->AddParameter_("id_table", table_identifier, false);

    if(!load_action->Work_())
    {
        return false;
    }

    policies_.clear();
    for(auto& row : *load_action->get_results())
    {
        PolicyInfo info;
        info.identifier = row->ExtractField_("identifier")->ToString_();
        info.target_type = row->ExtractField_("target_type")->ToString_();
        info.target_id = row->ExtractField_("target_id")->ToString_();
        info.action_type = row->ExtractField_("action_type")->ToString_();
        info.filter_column = row->ExtractField_("filter_column")->ToString_();
        info.filter_operator = row->ExtractField_("filter_operator")->ToString_();
        info.filter_value = row->ExtractField_("filter_value")->ToString_();
        info.priority = row->ExtractField_("priority")->Int_();
        policies_.push_back(info);
    }

    return true;
}

void Tables::Data::RowPolicyEvaluator::SetValidColumns(Query::Results::Ptr columns_results)
{
    valid_columns_.clear();
    for(auto& row : *columns_results)
    {
        auto id_field = row->ExtractField_("identifier");
        if(!id_field->IsNull_())
        {
            ColumnInfo info;
            auto type_field = row->ExtractField_("column_type");
            info.type = (!type_field->IsNull_()) ? type_field->ToString_() : "";
            auto link_field = row->ExtractField_("link_to");
            info.link_to = (!link_field->IsNull_()) ? link_field->ToString_() : "";
            valid_columns_[id_field->ToString_()] = info;
        }
    }
}

bool Tables::Data::RowPolicyEvaluator::MatchPolicyTarget(
    const PolicyInfo& policy, Functions::Function& self, std::string current_user_id)
{
    if(policy.target_type == "all")
        return true;

    if(policy.target_type == "user")
        return policy.target_id == current_user_id;

    if(policy.target_type == "user_type")
        return policy.target_id == self.get_current_user().get_type();

    if(policy.target_type == "group")
        return policy.target_id == self.get_current_user().get_id_group();

    return false;
}

bool Tables::Data::RowPolicyEvaluator::HasBypass(
    Functions::Function& self, std::string current_user_id)
{
    for(auto& p : policies_)
    {
        if(p.action_type != "bypass")
            continue;

        if(MatchPolicyTarget(p, self, current_user_id))
            return true;
    }
    return false;
}

std::string Tables::Data::RowPolicyEvaluator::BuildCondition(
    Functions::Function& self, std::string table_alias, std::string current_user_id, std::string id_database, std::string table_identifier)
{
    std::string condition = "";
    bool first = true;

    for(auto& policy : policies_)
    {
        if(policy.action_type != "filter")
            continue;

        if(!MatchPolicyTarget(policy, self, current_user_id))
            continue;

        if(valid_filters_ops.find(policy.filter_operator) == valid_filters_ops.end())
            continue;

        std::string op = policy.filter_operator;
        std::string val = policy.filter_value;
        std::string col;

        // Check if filter_column is a multi-segment path (contains '>')
        bool is_path = (policy.filter_column.find('>') != std::string::npos);

        if(is_path)
        {
            // Multi-segment path: build nested subqueries
            std::vector<std::string> segments;
            std::string segment;
            std::istringstream path_stream(policy.filter_column);
            while(std::getline(path_stream, segment, '>'))
            {
                if(!segment.empty())
                    segments.push_back(segment);
            }

            if(segments.size() < 2)
                continue;

            // Validate all intermediate segments are selection columns with link_to
            bool valid_path = true;
            std::vector<std::string> table_chain;
            std::string current_table = table_identifier;
            for(size_t i = 0; i < segments.size() - 1; ++i)
            {
                std::string col_type, col_link_to;

                if(i == 0)
                {
                    auto it = valid_columns_.find(segments[i]);
                    if(it == valid_columns_.end())
                    {
                        valid_path = false;
                        break;
                    }
                    col_type = it->second.type;
                    col_link_to = it->second.link_to;
                }
                else
                {
                    auto resolve = self.AddAction_("rpe_path_col_" + policy.identifier + "_" + std::to_string(i));
                    resolve->set_suppress_debug(true);
                    resolve->set_sql_code(
                        "SELECT column_type, link_to FROM tables_columns WHERE identifier = ? AND id_table = ?"
                    );
                    resolve->AddParameter_("col_id", segments[i], false);
                    resolve->AddParameter_("table_id", current_table, false);
                    if(!resolve->Work_() || resolve->get_results()->size() < 1)
                    {
                        valid_path = false;
                        break;
                    }
                    auto row = resolve->get_results()->begin()->get();
                    auto type_f = row->ExtractField_("column_type");
                    auto link_f = row->ExtractField_("link_to");
                    col_type = (!type_f->IsNull_()) ? type_f->ToString_() : "";
                    col_link_to = (!link_f->IsNull_()) ? link_f->ToString_() : "";
                }

                if(col_type != "selection" || col_link_to.empty())
                {
                    valid_path = false;
                    break;
                }

                table_chain.push_back(col_link_to);
                current_table = col_link_to;
            }
            if(!valid_path) continue;

            // Replace placeholders in value
            {
                auto pos = val.find("{current_user_id}");
                if(pos != std::string::npos)
                    val.replace(pos, 17, current_user_id);
            }
            {
                auto pos = val.find("{current_username}");
                if(pos != std::string::npos)
                    val.replace(pos, 18, self.get_current_user().get_username());
            }
            {
                auto pos = val.find("{user_type}");
                if(pos != std::string::npos)
                    val.replace(pos, 11, self.get_current_user().get_type());
            }
            {
                auto pos = val.find("{user_group}");
                if(pos != std::string::npos)
                    val.replace(pos, 12, self.get_current_user().get_id_group());
            }

            // Build innermost subquery first
            std::string subquery;
            std::string escaped_val;
            escaped_val.reserve(val.size());
            for(char ch : val)
            {
                if(ch == '\'')
                    escaped_val += "''";
                else
                    escaped_val += ch;
            }

            // Innermost: SELECT identifier FROM table WHERE last_col op 'val'
            std::string last_segment = segments.back();
            std::string last_table = table_chain.back();
            if(op == "IS NULL" || op == "IS NOT NULL")
                subquery = "SELECT identifier FROM " + id_database + "." + last_table + " WHERE " + last_segment + " " + op;
            else if(op == "LIKE" || op == "NOT LIKE")
                subquery = "SELECT identifier FROM " + id_database + "." + last_table + " WHERE " + last_segment + " " + op + " '%" + escaped_val + "%'";
            else if(op == "IN" || op == "NOT IN")
                subquery = "SELECT identifier FROM " + id_database + "." + last_table + " WHERE " + last_segment + " " + op + " (" + BuildInClauseValues(escaped_val) + ")";
            else
                subquery = "SELECT identifier FROM " + id_database + "." + last_table + " WHERE " + last_segment + " " + op + " '" + escaped_val + "'";

            // Intermediate subqueries (from inner to outer)
            for(int i = (int)table_chain.size() - 2; i >= 0; --i)
            {
                subquery = "SELECT identifier FROM " + id_database + "." + table_chain[i] +
                    " WHERE " + segments[i + 1] + " IN (" + subquery + ")";
            }

            // Outer condition: first segment in the main table
            col = table_alias.empty() ? segments[0] : table_alias + "." + segments[0];
            std::string part = col + " IN (" + subquery + ")";

            if(first)
            {
                condition = part;
                first = false;
            }
            else
            {
                condition += " AND " + part;
            }
        }
        else
        {
            // Single column — existing logic
            auto col_it = valid_columns_.find(policy.filter_column);
            if(!valid_columns_.empty() && col_it == valid_columns_.end())
                continue;

            col = table_alias.empty() ?
                policy.filter_column :
                table_alias + "." + policy.filter_column;

            bool has_placeholder = (val.find('{') != std::string::npos);
            if(!has_placeholder && col_it != valid_columns_.end())
            {
                const auto& col_info = col_it->second;
                if(col_info.type == "user" || col_info.type == "current-user")
                {
                    auto resolve = self.AddAction_("resolve_policy_user_" + policy.identifier);
                    resolve->set_suppress_debug(true);
                    resolve->set_sql_code("SELECT identifier FROM users WHERE username = ?");
                    resolve->AddParameter_("username", val, false);
                    if(resolve->Work_() && resolve->get_results()->size() > 0)
                    {
                        val = resolve->get_results()->begin()->get()->ExtractField_("identifier")->ToString_();
                    }
                }
                else if(col_info.type == "selection" && !col_info.link_to.empty())
                {
                    auto disp = self.AddAction_("resolve_policy_disp_" + policy.identifier);
                    disp->set_suppress_debug(true);
                    disp->set_sql_code(
                        "SELECT COALESCE(tc.identifier, "
                        "  (SELECT identifier FROM tables_columns WHERE id_table = t.identifier LIMIT 1)) AS col "
                        "FROM tables t "
                        "LEFT JOIN tables_columns tc ON tc.identifier = t.id_column_display "
                        "WHERE t.identifier = ?"
                    );
                    disp->AddParameter_("link_to", col_info.link_to, false);
                    std::string display_col = "identifier";
                    if(disp->Work_() && disp->get_results()->size() > 0)
                    {
                        auto f = disp->get_results()->begin()->get()->ExtractField_("col");
                        if(!f->IsNull_())
                            display_col = f->ToString_();
                    }

                    auto resolve = self.AddAction_("resolve_policy_sel_" + policy.identifier);
                    resolve->set_suppress_debug(true);
                    resolve->set_sql_code(
                        "SELECT identifier FROM " + id_database + "." + col_info.link_to +
                        " WHERE " + display_col + " = ?"
                    );
                    resolve->AddParameter_("display_val", val, false);
                    if(resolve->Work_() && resolve->get_results()->size() > 0)
                    {
                        val = resolve->get_results()->begin()->get()->ExtractField_("identifier")->ToString_();
                    }
                }
            }

            // Replace placeholders in value
            {
                auto pos = val.find("{current_user_id}");
                if(pos != std::string::npos)
                    val.replace(pos, 17, current_user_id);
            }
            {
                auto pos = val.find("{current_username}");
                if(pos != std::string::npos)
                    val.replace(pos, 18, self.get_current_user().get_username());
            }
            {
                auto pos = val.find("{user_type}");
                if(pos != std::string::npos)
                    val.replace(pos, 11, self.get_current_user().get_type());
            }
            {
                auto pos = val.find("{user_group}");
                if(pos != std::string::npos)
                    val.replace(pos, 12, self.get_current_user().get_id_group());
            }

            // Build condition part
            std::string part;
            if(op == "IS NULL" || op == "IS NOT NULL")
            {
                part = col + " " + op;
            }
            else if(op == "IN" || op == "NOT IN")
            {
                part = col + " " + op + " (" + BuildInClauseValues(val) + ")";
            }
            else if(op == "LIKE" || op == "NOT LIKE")
            {
                std::string escaped_val;
                escaped_val.reserve(val.size());
                for(char ch : val)
                {
                    if(ch == '\'')
                        escaped_val += "''";
                    else
                        escaped_val += ch;
                }
                part = col + " " + op + " '%" + escaped_val + "%'";
            }
            else
            {
                std::string escaped_val;
                escaped_val.reserve(val.size());
                for(char ch : val)
                {
                    if(ch == '\'')
                        escaped_val += "''";
                    else
                        escaped_val += ch;
                }
                part = col + " " + op + " '" + escaped_val + "'";
            }

            if(first)
            {
                condition = part;
                first = false;
            }
            else
            {
                condition += " AND " + part;
            }
        }
    }

    return condition;
}

std::string Tables::Data::Read::GetFilters::Get(Functions::Function& self, std::string view_identifier)
{
    std::string conditions = "";

    // 1. Declaration
    auto get_filters_action = self.AddAction_("get_view_filters");

    // 2. SQL Setup
    get_filters_action->set_sql_code(
        "SELECT id_column, op, value FROM views_filters "
        "WHERE id_view = ? AND is_active = 1 "
        "ORDER BY position ASC"
    );

    // 3. Parameters
    get_filters_action->AddParameter_("view_identifier", view_identifier, false);

    // 4. Execution
    if (!get_filters_action->Work_())
    {
        Tools::OutputLogger::Error_("Error to get filters");
        return "";
    }

    // 5. Validation
    auto results = get_filters_action->get_results();
    if (results->size() < 1)
    {
        // No filters found - set empty condition
        conditions = "";
        return "";
    }

    // 6. Result Extraction and condition building
    bool first_condition = true;
    conditions = " WHERE ";

    for (const auto& row : *results)
    {
        auto id_column = row->ExtractField_("id_column")->ToString_();
        auto op = row->ExtractField_("op")->ToString_();
        auto value = row->ExtractField_("value")->ToString_();

        // Validate operator to prevent SQL injection
        if (valid_filters_ops.find(op) == valid_filters_ops.end())
            op = "=";

        // Build condition
        if (!first_condition)
            conditions += " AND ";

        // Handle special operators
        if (op == "IS NULL" || op == "IS NOT NULL")
        {
            conditions += id_column + " " + op;
        }
        else if (op == "IN" || op == "NOT IN")
        {
            conditions += id_column + " " + op + " (" + BuildInClauseValues(value) + ")";
        }
        else if (op == "LIKE" || op == "NOT LIKE")
        {
            conditions += id_column + " " + op + " '%" + value + "%'";
        }
        else
        {
            // For =, !=, <, >, <=, >=, LIKE, NOT LIKE
            conditions += id_column + " " + op + " '" + value + "'";
        }

        first_condition = false;
    }

    return conditions;
}

std::string Tables::Data::Read::GetSorts::Get(Functions::Function& self, std::string view_identifier)
{
    std::string order_clause = "";

    // 1. Declaration
    auto get_sorts_action = self.AddAction_("get_view_sorts");

    // 2. SQL Setup
    get_sorts_action->set_sql_code(
        "SELECT id_column, sort FROM views_sorts "
        "WHERE id_view = ? AND is_active = 1 "
        "ORDER BY position ASC"
    );

    // 3. Parameters
    get_sorts_action->AddParameter_("view_identifier", view_identifier, false);

    // 4. Execution
    if (!get_sorts_action->Work_())
    {
        Tools::OutputLogger::Error_("Error to get sorts");
        return "";
    }

    // 5. Validation
    auto results = get_sorts_action->get_results();
    if (results->size() < 1)
        return "";

    // 6. Result Extraction and order building
    bool first_sort = true;
    order_clause = " ORDER BY ";

    for (const auto& row : *results)
    {
        auto id_column = row->ExtractField_("id_column")->ToString_();
        auto sort = row->ExtractField_("sort")->ToString_();

        // Validate sort direction to prevent SQL injection
        if (sort != "ASC" && sort != "DESC")
            sort = "ASC";

        // Build order clause
        if (!first_sort)
            order_clause += ", ";

        order_clause += id_column + " " + sort;

        first_sort = false;
    }

    return order_clause;
}

bool Tables::Data::Read::Export::Start(Functions::Function& self, Functions::Action::Ptr table_data)
{
    // Setup file
    auto fm = Files::FileManager();
    fm.set_operation_type(Files::OperationType::kUpload);
    fm.AddSupportedFile_("csv", Files::FileProperties{"text/csv", false, {""}});
    Files::File file_naf("tmp_export", "tmp_export.csv", "", 0);

    // Change filename
    if(!fm.ChangePathAndFilename_(file_naf, "/tmp"))
        return false;

    // File setup
    std::ofstream tmp_file;
    tmp_file.open (file_naf.get_requested_file()->path());

    // Write file
    bool first = true;
    for(auto row : *table_data->get_results())
    {
        // Save columns
        if(first)
        {
            for(auto field : *row)
            {
                tmp_file << field->get_column_name() + "\t";
            }
            tmp_file << "\n";
            first = false;
        }
        
        // Save data
        for(auto field : *row)
        {
            if(field->IsNull_())
                tmp_file << "\t";
            else
                tmp_file << field->ToString_() + "\t";
        }
        tmp_file << "\n";

    }
    tmp_file.close();

    // Send JSON results
    auto fm2 = Files::FileManager(Files::OperationType::kDownload);
    fm2.AddSupportedFile_("csv", Files::FileProperties{"text/csv", false, {""}});
    self.FileResponse_(HTTP::Status::kHTTP_OK, file_naf.get_requested_file()->path(), fm2);

    return true;
}

Tables::Data::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.data.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Table permissions verifications
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsRead(function_data).CheckReadPermission(fpv);

    auto fpv2 = function->AddAction_("fpv2");
    VerifyPermissionsReadFromLink(function_data).CheckReadViaLinkPermission(fpv2);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, fpv, fpv2](StructBX::Functions::Function& self)
    {
        ProcessTableRead_(self, id_database, fpv, fpv2);
    });

    get_functions()->push_back(function);
}

void Tables::Data::ProcessTableRead_(
    Functions::Function& self
    ,const std::string& id_database
    ,Functions::Action::Ptr read_permissions
    ,Functions::Action::Ptr linked_read_permissions)
{
    // Action: Get table columns info
    auto table_columns = self.AddAction_("table_columns");

    // Action: Link to table info
    auto link_to_action = self.AddAction_("link_to_action");
    Read::LinkToAction(link_to_action);

    // Get table IDENTIFIER
    auto table_identifier = self.GetParameter_("table-identifier");
    if(table_identifier == self.get_parameters().end())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
        return;
    }

    // Get View Identifier — optional: if not provided, skip view dependency
    auto view_identifier = self.GetParameter_("view-identifier");
    bool has_view = (view_identifier != self.get_parameters().end());

    // Configure columns query based on view availability
    if(has_view)
    {
        table_columns->set_sql_code(
            "SELECT " \
                "fc.identifier, fc.name, fc.column_type, fc.required, fc.default_value, fc.description, link_to " \
                ",fc.multiple AS multiple " \
                ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
                    "FROM tables_columns_options o WHERE o.id_column = fc.identifier) AS options " \
                ",(SELECT name FROM tables WHERE identifier = fc.link_to) AS link_to_table_name " \
                ",COALESCE(vc.visible, 1) AS visible " \
                ",COALESCE(vc.position, fc.position) AS final_position " \
            "FROM tables_columns fc " \
            "JOIN tables f ON f.identifier = fc.id_table " \
            "LEFT JOIN views_columns vc ON vc.id_column = fc.identifier AND vc.id_view = ? " \
            "WHERE f.identifier = ? AND fc.deleted_at IS NULL " \
            "ORDER BY COALESCE(vc.position, fc.position) ASC "
        );
        table_columns->set_final(false);
        table_columns->AddParameter_("view-identifier", view_identifier->get()->ToString_(), true);
        table_columns->AddParameter_("table-identifier", table_identifier->get()->ToString_(), true);
    }
    else
    {
        table_columns->set_sql_code(
            "SELECT " \
                "fc.identifier, fc.name, fc.column_type, fc.required, fc.default_value, fc.description, link_to " \
                ",fc.multiple AS multiple " \
                ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
                    "FROM tables_columns_options o WHERE o.id_column = fc.identifier) AS options " \
                ",(SELECT name FROM tables WHERE identifier = fc.link_to) AS link_to_table_name " \
                ",1 AS visible " \
                ",fc.position AS final_position " \
            "FROM tables_columns fc " \
            "JOIN tables f ON f.identifier = fc.id_table " \
            "WHERE f.identifier = ? AND fc.deleted_at IS NULL " \
            "ORDER BY fc.position ASC "
        );
        table_columns->set_final(false);
        table_columns->AddParameter_("table-identifier", table_identifier->get()->ToString_(), true);
    }

    if(!table_columns->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, table_columns->get_custom_error(), table_columns->get_custom_error_code());
        return;
    }

    // Get from/link parameter
    auto from = self.GetParameter_("from");
    const bool from_link = (from != self.get_parameters().end() && from->get()->ToString_() == "link");

    // Verify permissions
    // The public form reaches this point without a permission action: it has
    // no session and its own verification already allowed the read
    if(from_link)
    {
        if(linked_read_permissions != nullptr && !linked_read_permissions->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, linked_read_permissions->get_custom_error(), linked_read_permissions->get_custom_error_code());
            return;
        }
    }
    else if(read_permissions != nullptr && !read_permissions->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, read_permissions->get_custom_error(), read_permissions->get_custom_error_code());
        return;
    }

    // Export param
    auto export_param = self.GetParameter_("export");
    bool export_data = false;
    if(export_param != self.get_parameters().end() && export_param->get()->ToString_() == "true")
        export_data = true;

    // Check if record identifier is specified
    auto record_identifier = self.GetParameter_("identifier");
    bool has_record_identifier = (record_identifier != self.get_parameters().end()
                                  && record_identifier->get()->ToString_() != "");

    // Get columns
    std::string columns = "";
    std::string joins = "";

    // Resolve display column for from_link requests
    std::string display_column_id = "";
    if(from_link) {
        auto display_action = self.AddAction_("resolve_display_col");
        display_action->set_suppress_debug(true);
        display_action->set_sql_code(
            "SELECT COALESCE(tc.identifier, "
            "  (SELECT identifier FROM tables_columns WHERE id_table = t.identifier LIMIT 1)) AS identifier "
            "FROM tables t "
            "LEFT JOIN tables_columns tc ON tc.identifier = t.id_column_display "
            "WHERE t.identifier = ?"
        );
        display_action->AddParameter_("table-identifier", table_identifier->get()->ToString_(), false);
        if(display_action->Work_() && display_action->get_results()->size() > 0) {
            auto disp_field = display_action->get_results()->begin()->get()->ExtractField_("identifier");
            if(!disp_field->IsNull_())
                display_column_id = disp_field->ToString_();
        }
    }

    int count = 0;
    for(auto it : *table_columns->get_results())
    {

        Query::Field::Ptr identifier = it.get()->ExtractField_("identifier");
        Query::Field::Ptr name = it.get()->ExtractField_("name");
        Query::Field::Ptr link_to = it.get()->ExtractField_("link_to");
        Query::Field::Ptr visible = it.get()->ExtractField_("visible");
        Query::Field::Ptr column_type = it.get()->ExtractField_("column_type");
        if(identifier->IsNull_() || name->IsNull_())
            continue;

        // Hide column just if the request is not from link (link_to column)
        if(visible->Int_() == 0 && !from_link)
            continue;

        // When from_link, skip columns until we find the display column
        if(from_link && !display_column_id.empty() && identifier->ToString_() != display_column_id)
            continue;

        std::string column = "_" + table_identifier->get()->ToString_() + "." + identifier->ToString_() + " AS '" + name->ToString_() + "'";

        // Get LINK TO column (recursive display column resolution)
        if(!link_to->IsNull_())
        {
            const int kMaxDisplayDepth = 5;

            std::string current_table = link_to->ToString_();
            std::string current_alias = "_" + current_table + "_" + identifier->ToString_();
            std::string prev_alias = "_" + table_identifier->get()->ToString_();

            // Build first level join
            std::string accumulated_joins = " LEFT JOIN " + id_database + "." + current_table +
                " AS " + current_alias + " ON " + current_alias + ".identifier = " +
                prev_alias + "." + identifier->ToString_();

            // Get display column of the first linked table (reuse link_to_action)
            link_to_action->get_results()->clear();
            link_to_action->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(current_table)), "link_to");
            if(!link_to_action->Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Action failed.", ERR_ACTION_FAILED);
                return;
            }
            if(link_to_action->get_results()->size() < 1)
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The requested table does not exist.", ERR_TBL_NOT_FOUND);
                return;
            }
            auto display_value = link_to_action->get_results()->begin()->get()->ExtractField_("identifier");
            if(display_value->IsNull_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The requested table does not exist.", ERR_TBL_NOT_FOUND);
                return;
            }

            std::string current_display_col = display_value->ToString_();
            std::string final_column_expr;

            auto create_action = [&self](const std::string& name) -> Functions::Action::Ptr {
                return self.AddAction_(name);
            };
            Data::ResolveDisplayChain(
                create_action, id_database, identifier->ToString_(),
                current_table, current_alias, current_display_col,
                accumulated_joins, kMaxDisplayDepth, final_column_expr
            );

            // Setup column expression
            column = final_column_expr + " AS '" + name->ToString_() + "'";
            if(!export_data)
                column += ", " + current_alias + "._structbx_column_colorHeader AS '_structbx_column_" + identifier->ToString_() + "_colorHeader'";

            // The identifier of the linked record travels with every row as an
            // internal column, so the client can request that record on demand
            // (hover card and read-only detail). It is left out of the column
            // options payload (from=link) and of the exported files, which must
            // keep their original shape.
            if(!export_data && !from_link)
                column += ", " + current_alias + ".identifier AS '_structbx_link_" + identifier->ToString_() + "'";

            joins += accumulated_joins;
        }
        else if(!column_type->IsNull_() && (column_type->ToString_() == ColumnType::User || column_type->ToString_() == ColumnType::CurrentUser))
        {
            // The user table is joined in both branches: the visible value needs
            // it when the whole grid is read, and the read-only detail of a
            // linked record needs it when a single record is read.
            std::string user_alias = "_users_" + identifier->ToString_();
            joins += " LEFT JOIN users AS " + user_alias + " ON " + user_alias + ".identifier = _" +
                table_identifier->get()->ToString_() + "." + identifier->ToString_();

            if(has_record_identifier)
            {
                // The edit form needs the identifier to preselect the user of
                // the dropdown, so the visible value keeps it. The username
                // travels beside it in an internal column, which is what the
                // read-only detail of a linked record shows.
                column = "_" + table_identifier->get()->ToString_() + "." + identifier->ToString_() + " AS '" + name->ToString_() + "'";
                if(!export_data)
                    column += ", " + user_alias + ".username AS '_structbx_user_" + identifier->ToString_() + "'";
            }
            else
            {
                column = user_alias + ".username AS '" + name->ToString_() + "'";
            }
        }

        if(count == 0)
            columns += column;
        else
            columns += ", " + column;

        count++;

        // When from_link, break after including the display column
        if(from_link && count > 0)
            break;
    }

    // Verify if columns is empty
    if(columns == "")
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "There are no columns in this table.", ERR_ACTION_FAILED);
        return;
    }

    // Filters and Sorts (only from view when view is provided)
    std::string filters_query = "";
    std::string sorts_query = "";
    if(has_view)
    {
        filters_query = Read::GetFilters().Get(self, view_identifier->get()->ToString_());
        sorts_query = Read::GetSorts().Get(self, view_identifier->get()->ToString_());
    }

    // Dynamic filters from query parameters
    {
        static const std::unordered_set<std::string> kReservedParams = {
            "table-identifier", "view-identifier", "from", "export",
            "page", "limit", "identifier"
        };

        std::unordered_set<std::string> valid_columns;
        for (auto& row : *table_columns->get_results())
        {
            auto col_id = row->ExtractField_("identifier");
            if (!col_id->IsNull_())
                valid_columns.insert(col_id->ToString_());
        }

        for (auto& param : self.get_parameters())
        {
            if (kReservedParams.find(param->get_name()) != kReservedParams.end())
                continue;
            if (param->get_parameter_type() != Query::ParameterType::kField)
                continue;
            if (valid_columns.find(param->get_name()) == valid_columns.end())
                continue;

            auto param_value = param->get_value()->ToString_();
            if (param_value.empty())
                continue;

            std::string escaped_value;
            escaped_value.reserve(param_value.size());
            for (char ch : param_value)
            {
                if (ch == '\'')
                    escaped_value += "''";
                else
                    escaped_value += ch;
            }

            std::string condition = "_" + table_identifier->get()->ToString_() + "."
                                  + param->get_name() + " = '" + escaped_value + "'";

            if (filters_query.empty())
                filters_query = " WHERE " + condition;
            else
                filters_query += " AND " + condition;
        }
    }
    
    // Evaluate row-level security policies
    {
        RowPolicyEvaluator rpe;
        rpe.SetValidColumns(table_columns->get_results());
        if(!rpe.LoadPolicies(self, table_identifier->get()->ToString_()))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to load row policies.", ERR_SRV_INTERNAL);
            return;
        }
        if(!rpe.HasBypass(self, self.get_current_user().get_id()))
        {
            std::string policy_condition = rpe.BuildCondition(
                self, "_" + table_identifier->get()->ToString_(), self.get_current_user().get_id(), id_database, table_identifier->get()->ToString_());
            if(!policy_condition.empty())
            {
                if(filters_query == "")
                    filters_query = " WHERE " + policy_condition;
                else
                    filters_query += " AND " + policy_condition;
            }
        }
    }

    // Setup color header
    if(!export_data)
        columns += ",_" + table_identifier->get()->ToString_() + "._structbx_column_colorHeader AS _structbx_column_colorHeader"; 

    // Get page
    // The linked column reader cannot paginate, so it receives a larger page
    // to fill the whole selection with the available options
    auto page = self.GetParameter_("page");
    int page_size = from_link ? 500 : 20;
    int offset = 0;
    std::string limit_query = " LIMIT " + std::to_string(page_size) + " ";
    if(page != self.get_parameters().end())
    {
        try
        {
            // LIMIT M, N
            offset = std::stoi(page->get()->ToString_()) * page_size;
            limit_query = " LIMIT " + std::to_string(offset) + ", " + std::to_string(page_size);
        }
        catch(std::exception&){StructBX::Tools::OutputLogger::Debug_("Error on controllers/tables/data.cpp: Page parameter is not an integer");}
    }

    // Action: Table data
    auto table_data = self.AddAction_("table_data");

    // Set record identifier condition
    if(has_record_identifier)
    {
        std::string record_identifier_condition = "_"+ table_identifier->get()->ToString_() + ".identifier = ?";
        if(filters_query == "")
            filters_query = " WHERE " + record_identifier_condition;
        else
            filters_query += " AND " + record_identifier_condition;

        table_data->AddParameter_("identifier", record_identifier->get()->ToString_(), false);
    }

    // Add identifier
    std::string add_identifier =  "_" + table_identifier->get()->ToString_() + ".identifier, ";
    if(export_data)
        add_identifier = "";

    // Final SQL Code
    std::string sql_code = 
        "SELECT " + add_identifier + columns + " " \
        "FROM " + id_database + "." + table_identifier->get()->ToString_() + 
            " AS _" + table_identifier->get()->ToString_()
    ;

    // Prepare JOIN if there are links or user joins
    if(!joins.empty())
        sql_code += joins;

    // Filters and sorts
    sql_code += filters_query;
    sql_code += sorts_query;

    // Limit
    if(!export_data)
    {
        sql_code += limit_query;
    }

    // Execute
    table_data->set_sql_code(sql_code);
    if(!table_data->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "An internal error occurred.", ERR_SRV_INTERNAL);
        return;
    }

    // Send results lambda function
    auto send = [table_columns, table_data](StructBX::Functions::Function& self)
    {
        // Results
        auto json_result1 = table_columns->get_json_result();
        auto json_result2 = table_data->get_json_result();
        json_result2->set("status", table_data->get_status());
        json_result2->set("message", table_data->get_message());
        json_result2->set("columns_meta", json_result1);

        // Send JSON results
        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_result2);
    };

    // Get export
    if(export_data)
    {
        Read::Export _export;
        if(!_export.Start(self, table_data))
            send(self);
    }
    else
    {
        send(self);
    }
}

void Tables::Data::Read::GetTableColumns(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "fc.identifier, fc.name, fc.column_type, fc.required, fc.default_value, fc.description, link_to " \
            ",(SELECT name FROM tables WHERE id = fc.link_to) AS link_to_table_name " \
            ",COALESCE(vc.visible, 1) AS visible " \
            ",COALESCE(vc.position, fc.position) AS final_position " \
        "FROM tables_columns fc " \
        "JOIN tables f ON f.identifier = fc.id_table " \
        "LEFT JOIN views_columns vc ON vc.id_column = fc.identifier AND vc.id_view = ? " \
        "WHERE f.identifier = ? AND fc.deleted_at IS NULL " \
        "ORDER BY COALESCE(vc.position, fc.position) ASC "
    );
    action->set_final(false);
    action->AddParameter_("view-identifier", "", true)
    ->SetupCondition_("condition-view-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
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

void Tables::Data::Read::LinkToAction(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT "
            "COALESCE(tc.identifier, (SELECT identifier FROM tables_columns WHERE id_table = t.identifier LIMIT 1)) "
            "AS identifier " 
        "FROM tables t "
        "LEFT JOIN tables_columns tc ON tc.identifier = t.id_column_display "
        "WHERE t.identifier = ?"
    );
    action->AddParameter_("link_to", "", false);
}

Tables::Data::ReadChangeInt::ReadChangeInt(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/read/changeInt
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/read/changeInt", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.data.read.changeInt");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    function->SetupCustomProcess_([](StructBX::Functions::Function& self)
    {
        // Read parameters from function parameters
        std::string changeInt_val;
        std::string tableId_val;
        int timeout = 25000;

        auto changeInt_param = self.GetParameter_("changeInt");
        if (changeInt_param == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST,
                "The changeInt parameter is required.", ERR_ACTION_FAILED);
            return;
        }
        changeInt_val = changeInt_param->get()->ToString_();

        auto tableId_param = self.GetParameter_("table-identifier");
        if (tableId_param == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST,
                "The table-identifier parameter is required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }
        tableId_val = tableId_param->get()->ToString_();

        auto timeout_param = self.GetParameter_("timeout");
        if (timeout_param != self.get_parameters().end())
            timeout = std::stoi(timeout_param->get()->ToString_());

        auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout);

        while (true)
        {
            StructBX::Functions::Action action("poll_changes");
            action.set_suppress_debug(true);
            action.set_sql_code(
                "SELECT id, id_row, operation, id_table "
                "FROM changes "
                "WHERE id > ? AND id_table = ?"
            );
            action.AddParameter_("changeInt", changeInt_val, false);
            action.AddParameter_("table-identifier", tableId_val, false);

            if (!action.Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST,
                    action.get_custom_error(), ERR_ACTION_FAILED);
                return;
            }

            if (action.get_results()->size() > 0)
            {
                self.CompoundResponse_(HTTP::Status::kHTTP_OK,
                    action.CreateJSONResult_());
                return;
            }

            if (std::chrono::steady_clock::now() >= deadline)
            {
                self.CompoundResponse_(HTTP::Status::kHTTP_OK,
                    action.CreateJSONResult_());
                return;
            }

            std::this_thread::sleep_for(std::chrono::milliseconds(1500));
        }
    });

    get_functions()->push_back(function);
}

Tables::Data::ReadFile::ReadFile(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/file/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/file/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.data.file.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Get table id
    auto action1 = function->AddAction_("verify_table_for_file_read");
    VerifyTableForFileRead(action1);

    // Table permissions verifications
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsRead struct_verify_permissions_read(function_data);
    struct_verify_permissions_read.CheckReadPermission(fpv);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, action1, fpv](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_())
        {
            self.HTMLResponse_(HTTP::Status::kHTTP_NOT_FOUND, "File not found in the current table.");
            return;
        }
        if(!fpv->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv->get_custom_error(), fpv->get_custom_error_code());
            return;
        }

        // Get filepath
        auto filepath = self.GetParameter_("filepath");
        if(filepath == self.get_parameters().end())
        {
            self.HTMLResponse_(HTTP::Status::kHTTP_NOT_FOUND, "File not found in the current table.");
            return;
        }

        // Get table_identifier
        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.HTMLResponse_(HTTP::Status::kHTTP_NOT_FOUND, "File not found in the current table.");
            return;
        }

        // Setup file manager
        self.get_file_manager()->AddBasicSupportedFiles_();
        self.get_file_manager()->set_directory_base(
            StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded") 
            + "/" + std::string(id_database) + "/" + table_identifier->get()->ToString_()
        );

        // Download process
        auto string_path = filepath->get()->ToString_();
        self.DownloadProcess_(string_path);
    });

    get_functions()->push_back(function);
}

void Tables::Data::ReadFile::VerifyTableForFileRead(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT f.identifier " \
        "FROM tables f " \
        "WHERE f.identifier = ? AND f.id_database = (SELECT id FROM `databases` WHERE identifier = ?)"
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

    action->AddParameter_("id_database", get_database_id(), false);
}

Tables::Data::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.data.add");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Table permissions verifications
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsAdd(function_data).CheckAddPermission(fpv);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, fpv](StructBX::Functions::Function& self)
    {
        AddRow_(self, id_database, fpv);
    });

    get_functions()->push_back(function);
}

void Tables::Data::AddRow_(
    Functions::Function& self
    ,const std::string& id_database
    ,Functions::Action::Ptr add_permissions)
{
    // Action: Get Table info
    auto table_info = self.AddAction_("table_info");
    Add::GetTableInfo(table_info);

    // Action: Get table columns
    auto table_columns = self.AddAction_("table_columns");
    Add::GetTableColumnsInfo(table_columns);

    // Action: Save new record
    auto save_record = self.AddAction_("save_record");

    // The actions are created in process, so their editable parameters are
    // copied from the function by hand before executing them
    self.IdentifyParameters_(table_info);
    self.IdentifyParameters_(table_columns);

    // Execute actions
    if(!table_info->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
        return;
    }
    if(!table_columns->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
        return;
    }
    // The public form reaches this point without a permission action: it has
    // no session and its own verification already allowed the insertion
    if(add_permissions != nullptr && !add_permissions->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, add_permissions->get_custom_error(), add_permissions->get_custom_error_code());
        return;
    }

    // Get table IDENTIFIER
    auto table_identifier = self.GetParameter_("table-identifier");
    if(table_identifier == self.get_parameters().end())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
        return;
    }

    // Configure parameters
    std::string columns = "";
    std::string values = "";
    ParameterConfiguration pc(ParameterConfiguration::Type::kAdd, columns, values, id_database);
    pc.Setup(self, table_columns->get_results(), table_identifier->get()->ToString_(), save_record);

    // Auto-fill current-user columns with the authenticated user's ID
    for(auto it : *table_columns->get_results())
    {
        auto col_type = it.get()->ExtractField_("column_type");
        auto col_id = it.get()->ExtractField_("identifier");
        if(col_type->IsNull_() || col_id->IsNull_())
            continue;
        if(col_type->ToString_() != ColumnType::CurrentUser)
            continue;
        if(columns == "")
        {
            columns = col_id->ToString_();
            values = "?";
        }
        else
        {
            columns += ", " + col_id->ToString_();
            values += ", ?";
        }
        save_record->AddParameter_(col_id->ToString_(), self.get_current_user().get_id(), false);
    }

    // Verify that columns is not empty
    if(columns == "")
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "You must create columns to be able to save data.", ERR_ACTION_FAILED);
        return;
    }

    // Set record identifier
    auto identifier = Tools::RandomGenerator().GenerateAlphanumericID_(20);
    save_record->AddParameter_("identifier", identifier, false);

    // Get color header parameter
    auto color_header_param = self.GetParameter_("_structbx_column_colorHeader");
    std::string color_header = "";
    if(color_header_param != self.get_parameters().end())
    {
        color_header = color_header_param->get()->ToString_();
    }
    save_record->AddParameter_("user_id", self.get_current_user().get_id(), false);
    save_record->AddParameter_("color_header", color_header, false);

    // Set SQL Code to action 3
    save_record->set_sql_code(
        "INSERT INTO " + id_database + "." + table_identifier->get()->ToString_() + " " \
        "(" + columns + ", identifier, _structbx_column_user_owner, _structbx_column_colorHeader) " \
        " VALUES (" + values + ", ?, ?, ?) "
    );

    // Execute action 3
    self.IdentifyParameters_(save_record);

    // Resolve selection column display values to identifiers
    SelectionResolver resolver(table_columns->get_results(), id_database);
    resolver.ResolveActionParams(save_record);

    if(!save_record->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to save the record. " + save_record->get_custom_error(), ERR_ACTION_FAILED);
        return;
    }

    // ChangeInt
    auto changeInt = ChangeInt();
    changeInt.Change(identifier, "insert",table_identifier->get()->ToString_());

    // Send results
    self.JSONResponse_(HTTP::Status::kHTTP_OK, identifier);
}

void Tables::Data::Add::GetTableInfo(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("SELECT * FROM tables WHERE identifier = ?");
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

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-identifier-table", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Tables::Data::Add::GetTableColumnsInfo(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT fc.* " \
        ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
            "FROM tables_columns_options o WHERE o.id_column = fc.identifier) AS options " \
        "FROM tables_columns fc " \
        "JOIN tables f ON f.identifier = fc.id_table " \
        "WHERE f.identifier = ? AND fc.deleted_at IS NULL "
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

Tables::Data::Duplicate::Duplicate(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/tables/data/duplicate
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/duplicate", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.data.duplicate");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Table permissions verifications. Duplicating creates records, so the add
    // permission is the one that applies.
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsAdd(function_data).CheckAddPermission(fpv);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, fpv](StructBX::Functions::Function& self)
    {
        DuplicateRows_(self, id_database, fpv);
    });

    get_functions()->push_back(function);
}

void Tables::Data::DuplicateRows_(
    Functions::Function& self
    ,const std::string& id_database
    ,Functions::Action::Ptr add_permissions
)
{
    // Action: Get Table info
    auto table_info = self.AddAction_("table_info");
    Add::GetTableInfo(table_info);

    // Action: Get table columns
    auto table_columns = self.AddAction_("table_columns");
    Add::GetTableColumnsInfo(table_columns);

    // The actions are created in process, so their editable parameters are
    // copied from the function by hand before executing them
    self.IdentifyParameters_(table_info);
    self.IdentifyParameters_(table_columns);

    // Execute actions
    if(!table_info->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
        return;
    }
    if(!table_columns->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
        return;
    }
    if(add_permissions != nullptr && !add_permissions->Work_())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, add_permissions->get_custom_error(), add_permissions->get_custom_error_code());
        return;
    }

    // Get table IDENTIFIER
    auto table_identifier = self.GetParameter_("table-identifier");
    if(table_identifier == self.get_parameters().end())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
        return;
    }

    const std::string table_name = table_identifier->get()->ToString_();

    // Columns of the INSERT ... SELECT. Every metadata column is copied as it
    // is, except the identifier (a new one is generated), the current-user
    // column (the copy belongs to the authenticated user) and the date columns
    // (a copy is a new record, so they are regenerated).
    std::string insert_columns = "";
    std::string select_values = "";

    // Parameters of the SELECT list. They are added before the rest because
    // their placeholders appear first in the statement.
    std::vector<std::pair<std::string, std::string>> select_parameters;

    for(auto it : *table_columns->get_results())
    {
        auto identifier = it.get()->ExtractField_("identifier");
        auto column_type = it.get()->ExtractField_("column_type");

        if(identifier->IsNull_())
            continue;

        const std::string column = identifier->ToString_();

        // The identifier is regenerated for every copy
        if(column == "identifier")
            continue;

        std::string select_value = column;

        if(!column_type->IsNull_() && column_type->ToString_() == ColumnType::CurrentUser)
        {
            select_value = "?";
            select_parameters.emplace_back(
                "current_user_" + column
                ,self.get_current_user().get_id()
            );
        }
        else if(!column_type->IsNull_()
            && (column_type->ToString_() == ColumnType::CreatedDate || column_type->ToString_() == ColumnType::UpdatedDate))
        {
            select_value = "NOW()";
        }

        if(insert_columns == "")
        {
            insert_columns = column;
            select_values = select_value;
        }
        else
        {
            insert_columns += ", " + column;
            select_values += ", " + select_value;
        }
    }

    // Auto-managed columns that do not come from the metadata
    auto append_column = [](std::string& target, const std::string& value)
    {
        if(!target.empty())
            target += ", ";
        target += value;
    };
    append_column(insert_columns, "identifier");
    append_column(select_values, "?");
    append_column(insert_columns, "_structbx_column_user_owner");
    append_column(select_values, "?");
    append_column(insert_columns, "_structbx_column_colorHeader");
    append_column(select_values, "_structbx_column_colorHeader");

    // Records to duplicate. The client may send the parameter once per record or
    // as a comma separated list, so both forms are accepted.
    std::vector<std::string> source_identifiers;
    for(auto& param : self.get_parameters())
    {
        if(param->get_name() != "identifier")
            continue;

        std::istringstream stream(param->get_value()->ToString_());
        std::string token;
        while(std::getline(stream, token, ','))
        {
            const size_t start = token.find_first_not_of(" \t\r\n");
            if(start == std::string::npos)
                continue;
            const size_t end = token.find_last_not_of(" \t\r\n");
            source_identifiers.push_back(token.substr(start, end - start + 1));
        }
    }

    if(source_identifiers.empty())
    {
        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Select at least one record to duplicate.", ERR_DATA_DUPLICATE_IDENTIFIER_EMPTY);
        return;
    }

    JSON::Array::Ptr created_identifiers = new JSON::Array();
    int missing = 0;
    int failed = 0;

    const std::string sql_code =
        "INSERT INTO " + id_database + "." + table_name + " "
        "(" + insert_columns + ") "
        "SELECT " + select_values + " "
        "FROM " + id_database + "." + table_name + " "
        "WHERE identifier = ?";

    for(const auto& source_identifier : source_identifiers)
    {
        const std::string new_identifier = Tools::RandomGenerator().GenerateAlphanumericID_(20);

        auto duplicate_record = self.AddAction_("duplicate_record_" + new_identifier);
        duplicate_record->set_suppress_debug(true);
        duplicate_record->set_sql_code(sql_code);

        // The parameters are added in the same order their placeholders appear
        // in the statement.
        for(const auto& parameter : select_parameters)
            duplicate_record->AddParameter_(parameter.first, parameter.second, false);
        duplicate_record->AddParameter_("new_identifier", new_identifier, false);
        duplicate_record->AddParameter_("user_owner", self.get_current_user().get_id(), false);
        duplicate_record->AddParameter_("source_identifier", source_identifier, false);

        if(!duplicate_record->Work_())
        {
            failed++;
            continue;
        }

        // An INSERT ... SELECT that matches no row inserts nothing, which means
        // the source record is gone.
        if(duplicate_record->get_affected_rows_() < 1)
        {
            missing++;
            continue;
        }

        created_identifiers->add(new_identifier);

        // ChangeInt
        ChangeInt().Change(new_identifier, "insert", table_name);
    }

    if(created_identifiers->size() < 1)
    {
        if(missing == static_cast<int>(source_identifiers.size()))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The records to duplicate no longer exist.", ERR_DATA_DUPLICATE_RECORD_NOT_FOUND);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to duplicate the records.", ERR_DATA_DUPLICATE_FAIL);
        return;
    }

    // Send the new identifiers so the frontend can highlight the copies
    auto json_result = JSON::Object::Ptr(new JSON::Object());
    json_result->set("identifiers", created_identifiers);
    json_result->set("duplicated", static_cast<int>(created_identifiers->size()));
    json_result->set("missing", missing);
    json_result->set("failed", failed);
    self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, json_result, "Ok.");
}

Tables::Data::Import::Import(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/import", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.data.import");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Verify table existence
    auto action1 = function->AddAction_("verify_table_exists_for_import");
    VerifyTableExistsForImport(action1);

    // Action 2: Get table columns
    auto action2 = function->AddAction_("get_columns_for_import");
    GetColumnsForImport(action2);

    // Table permissions verifications
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsAdd(function_data).CheckAddPermission(fpv);

    // Columns permissions verification. Only executed when the request creates
    // columns, because the import itself is already covered by fpv.
    auto fpc = function->AddAction_("fpc");
    VerifyColumnsAddPermission(fpc);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, action1, action2, fpv, fpc](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
            return;
        }
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
            return;
        }
        if(!fpv->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv->get_custom_error(), fpv->get_custom_error_code());
            return;
        }

        // Get table IDENTIFIER
        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }
        auto table_id = table_identifier->get()->ToString_();

        // Columns that the import form asks to create from the CSV headers
        auto new_columns = std::vector<Import::NewColumn>();
        auto error_message = std::string();
        auto error_code = std::string();
        if(!ReadNewColumnsParameter_(self, new_columns, error_message, error_code))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, error_message, error_code);
            return;
        }

        auto columns_created = JSON::Array::Ptr(new JSON::Array());
        if(!new_columns.empty())
        {
            // Adding a column changes the schema of the table, so the columns
            // endpoint permission is required in addition to the import one.
            // A superuser is exempt, exactly like in the router, so the action
            // is not even executed for them.
            if(!IsSuperuser_(self.get_current_user()))
            {
                fpc->SetValueToParamater_(
                    Tools::DValue::Ptr(new Tools::DValue(self.get_current_user().get_id_group())), "id_group");
                if(!fpc->Work_())
                {
                    self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpc->get_custom_error(), fpc->get_custom_error_code());
                    return;
                }
            }

            if(!CreateColumnsFromRequest_(table_id, id_database, action2->get_results(), new_columns, error_message, error_code))
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, error_message, error_code);
                return;
            }

            // The insert statement only binds the columns known by action2, so
            // the results have to be refreshed to include the new identifiers.
            action2->get_results()->clear();
            if(!action2->Work_())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
                return;
            }

            for(auto& column : new_columns)
            {
                auto created = JSON::Object::Ptr(new JSON::Object());
                created->set("name", column.name);
                created->set("header", column.header);
                columns_created->set(columns_created->size(), created);
            }
        }

        // Pre-compute selection value maps
        SelectionResolver selection_resolver(action2->get_results(), id_database);

        // CSV header -> identifier of the columns created on demand
        auto rename_map = BuildColumnRenameMap_(new_columns);

        // Identify JSON Parameters
        int saved = 0;
        auto error_lines = JSON::Array::Ptr(new JSON::Array());
        for (std::size_t a = 0; a < self.get_data()->size(); a++)
        {
            // Action 3: Save new record
            auto action3 = std::make_shared<Functions::Action>("import_insert_row");

            // Configure parameters
            std::string columns = "";
            std::string values = "";
            ParameterConfiguration pc(ParameterConfiguration::Type::kAdd, columns, values, id_database);

            // Setup parameters
            pc.Setup(self, action2->get_results(), table_identifier->get()->ToString_(), action3);

            // Add system columns
            auto row_identifier = Tools::RandomGenerator().GenerateAlphanumericID_(20);
            if(columns == "")
            {
                columns = "identifier, _structbx_column_user_owner";
                values = "?, ?";
            }
            else
            {
                columns += ", identifier, _structbx_column_user_owner";
                values += ", ?, ?";
            }

            // Add system parameters to action3
            action3->AddParameter_("identifier", row_identifier, false);
            action3->AddParameter_("_structbx_column_user_owner", self.get_current_user().get_id(), false);

            // Set SQL Code to action 3
            action3->set_sql_code(
                "INSERT INTO " + id_database + "." + table_identifier->get()->ToString_() + " " \
                "(" + columns + ") VALUES (" + values + ") ");

            // Get Parameter object
            auto parameter_object = self.get_data()->getObject(a);
            if(parameter_object == nullptr)
            {
                error_lines->set(error_lines->size(), a + 2);
                continue;
            }
            auto names = parameter_object->getNames();
            if(names.size() == 0)
            {
                error_lines->set(error_lines->size(), a + 2);
                continue;
            }
            // Store row parameters
            std::vector<Query::Parameter::Ptr> row_parameters;
            for (std::size_t b = 0; b < names.size(); b++)
            {
                // Get name and value
                auto name = names.at(b);
                if(parameter_object->get(name).isEmpty())
                {
                    Tools::OutputLogger::Debug_("Parameter JSON object value is null, skipping.");
                    continue;
                }
                auto value = parameter_object->get(name);

                // A value that belongs to a column created by this request arrives
                // keyed by the CSV header, so it is translated to the identifier
                // before the parameter is built.
                auto renamed = rename_map.find(name);
                if(renamed != rename_map.end())
                    name = renamed->second;

                // Resolve selection display value to identifier
                auto resolved = selection_resolver.ResolveValue(name, value.toString());
                if(resolved != value.toString())
                {
                    value = resolved;
                }
                else if(selection_resolver.IsSelectionColumn(name))
                {
                    resolved = selection_resolver.CreateSelectionValue(name, value.toString(), self, id_database);
                    if(resolved != value.toString())
                        value = resolved;
                }

                // Add parameter
                auto new_parameter = std::make_shared<Query::Parameter>(name, Tools::DValue::Ptr(new Tools::DValue(value)), true);
                row_parameters.push_back(new_parameter);
            }
            // Add system parameters
            row_parameters.push_back(std::make_shared<Query::Parameter>("identifier",
                Tools::DValue::Ptr(new Tools::DValue(row_identifier)), false));
            row_parameters.push_back(std::make_shared<Query::Parameter>("_structbx_column_user_owner",
                Tools::DValue::Ptr(new Tools::DValue(self.get_current_user().get_id())), false));
            // Execute action 3
            self.IdentifyParameters_(action3, row_parameters);
            if(!action3->Work_())
            {
                error_lines->set(error_lines->size(), a + 2);
                continue;
            }
            saved++;
        }

        // ChangeInt
        auto changeInt = ChangeInt();
        changeInt.Change("1", "import", table_identifier->get()->ToString_());

        // Send results
        auto json_result = JSON::Object::Ptr(new JSON::Object());
        json_result->set("status", "OK.");
        json_result->set("message", "OK.");
        json_result->set("saved", saved);
        json_result->set("errors", error_lines->size());
        json_result->set("error_lines", error_lines);
        json_result->set("columns_created", columns_created);
        
        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_result);
    });

    get_functions()->push_back(function);
}

void Tables::Data::Import::VerifyTableExistsForImport(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("SELECT identifier FROM tables WHERE identifier = ? AND id_database = ?");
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

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-identifier-table", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("id_database", get_database_id(), false);

}

void Tables::Data::Import::GetColumnsForImport(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT fc.* " \
        ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
            "FROM tables_columns_options o WHERE o.id_column = fc.identifier) AS options " \
        "FROM tables_columns fc " \
        "JOIN tables f ON f.identifier = fc.id_table " \
        "WHERE f.identifier = ? AND f.id_database = ? AND fc.deleted_at IS NULL "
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

    action->AddParameter_("id_database", get_database_id(), false);
}

bool Tables::Data::Import::IsSuperuser_(const StructBX::Security::User& user)
{
    // Replica of the router rule (security_verification.cpp): an admin and the
    // system user skip every endpoint permission. Their user row usually has no
    // group, so a group based verification could never succeed for them.
    auto type = user.get_type();
    return type == "admin" || type == "system";
}

void Tables::Data::Import::VerifyColumnsAddPermission(StructBX::Functions::Action::Ptr action)
{
    // The permission lives in the same table as every other endpoint one. The
    // "Columns: Add" endpoint already exists in the seed, so no schema patch is
    // needed; only the group of the current user is verified. The action is only
    // executed when the user is not a superuser, because an admin can have an
    // empty group and that is not a permission failure.
    action->set_sql_code(
        "SELECT p.id " \
        "FROM permissions p " \
        "WHERE p.endpoint = ? AND p.action = ? AND p.id_group = ?"
    );
    action->set_final(false);
    action->SetupCondition_("verify-columns-add-permission", Query::ConditionType::kError, [](StructBX::Functions::Action& action)
    {
        if(action.get_results()->size() < 1)
        {
            action.set_custom_error("You do not have the required permissions.");
            action.set_custom_error_code(ERR_DATA_IMPORT_COLUMNS_NO_PERMISSION);
            return false;
        }

        return true;
    });
    action->AddParameter_("endpoint", "/api/tables/columns/add", false);
    action->AddParameter_("action", "POST", false);
    action->AddParameter_("id_group", "", false);
}

bool Tables::Data::Import::ReadNewColumnsParameter_(
    StructBX::Functions::Function& self
    ,std::vector<NewColumn>& new_columns
    ,std::string& error_message
    ,std::string& error_code
)
{
    new_columns.clear();

    auto parameter = self.GetParameter_("new-columns");
    if(parameter == self.get_parameters().end())
        return true;

    auto raw_value = parameter->get()->ToString_();
    if(raw_value.empty())
        return true;

    // The parameter arrives as a JSON string because every function parameter is
    // a plain name/value pair; a malformed value is reported instead of ignored.
    JSON::Array::Ptr requested;
    try
    {
        JSON::Parser parser;
        auto parsed = parser.parse(raw_value);
        if(!parsed.isArray())
        {
            error_message = "The new columns parameter is not valid.";
            error_code = ERR_DATA_IMPORT_COLUMN_INVALID;
            return false;
        }
        requested = parsed.extract<JSON::Array::Ptr>();
    }
    catch(const Poco::Exception& error)
    {
        error_message = "The new columns parameter is not valid.";
        error_code = ERR_DATA_IMPORT_COLUMN_INVALID;
        return false;
    }

    for(std::size_t a = 0; a < requested->size(); a++)
    {
        auto object = requested->getObject(a);
        if(object == nullptr || object->get("header").isEmpty())
        {
            error_message = "The new columns parameter is not valid.";
            error_code = ERR_DATA_IMPORT_COLUMN_INVALID;
            return false;
        }

        NewColumn column;
        column.header = object->getValue<std::string>("header");
        column.name = object->get("name").isEmpty() ? column.header : object->getValue<std::string>("name");

        auto trimmed_name = column.name;
        trimmed_name.erase(0, trimmed_name.find_first_not_of(" \t\r\n"));
        auto last = trimmed_name.find_last_not_of(" \t\r\n");
        trimmed_name = (last == std::string::npos) ? "" : trimmed_name.substr(0, last + 1);
        column.name = trimmed_name;

        if(column.name.empty())
        {
            error_message = "The name of a new column cannot be empty.";
            error_code = ERR_DATA_IMPORT_COLUMN_NAME_EMPTY;
            return false;
        }

        // tables_columns.name is VARCHAR (100)
        if(column.name.size() > 100)
        {
            error_message = "The name of the new column (" + column.name + ") is too long.";
            error_code = ERR_DATA_IMPORT_COLUMN_NAME_TOO_LONG;
            return false;
        }

        new_columns.push_back(column);
    }

    return true;
}

bool Tables::Data::Import::CreateColumnsFromRequest_(
    const std::string& table_identifier
    ,const std::string& id_database
    ,Query::Results::Ptr existing_columns
    ,std::vector<NewColumn>& new_columns
    ,std::string& error_message
    ,std::string& error_code
)
{
    if(new_columns.empty())
        return true;

    // A new column cannot share its name with another new column or with a
    // column that already exists, the mapping of the import form would be
    // ambiguous.
    std::unordered_set<std::string> used_names;
    for(auto& row : *existing_columns)
    {
        auto name_field = row->ExtractField_("name");
        if(name_field != nullptr && !name_field->IsNull_())
            used_names.insert(NormalizeColumnName_(name_field->ToString_()));
    }

    for(auto& column : new_columns)
    {
        auto normalized = NormalizeColumnName_(column.name);
        auto found = used_names.find(normalized);
        if(found != used_names.end())
        {
            error_message = "The column name (" + column.name + ") is already used by another column.";
            error_code = ERR_DATA_IMPORT_COLUMN_NAME_DUPLICATE;
            return false;
        }
        used_names.insert(normalized);
    }

    // Every new column is created as text: the import cannot know the intended
    // type, and a text column never rejects the value of a CSV cell.
    auto column_type_setup = Columns::ColumnTypeSetup();
    auto sql_column_type = std::string();
    if(!column_type_setup.Setup(std::string(ColumnType::Text), sql_column_type))
    {
        error_message = "The column type is not valid.";
        error_code = ERR_DATA_IMPORT_COLUMN_CREATE_FAILED;
        return false;
    }

    Tools::RandomGenerator rg;

    for(auto& column : new_columns)
    {
        auto column_identifier = rg.GenerateAlphanumericID_(20);

        // Step 1: metadata
        Functions::Action insert_metadata("import_new_column_metadata");
        insert_metadata.set_suppress_debug(true);
        insert_metadata.set_sql_code(
            "INSERT INTO tables_columns (identifier, name, position "
                ",required, default_value, description, column_type, link_to, id_table, multiple) "
            "SELECT ?,? "
                ",MAX(position) + 10 "
                ",0,NULL,NULL,?,NULL,id_table,0 "
            "FROM tables_columns WHERE id_table = ?"
        );
        insert_metadata.AddParameter_("identifier", column_identifier, false);
        insert_metadata.AddParameter_("name", column.name, false);
        insert_metadata.AddParameter_("column_type", std::string(ColumnType::Text), false);
        insert_metadata.AddParameter_("id_table", table_identifier, false);
        if(!insert_metadata.Work_())
        {
            error_message = "The column " + column.name + " could not be created.";
            error_code = ERR_DATA_IMPORT_COLUMN_CREATE_FAILED;
            return false;
        }

        // Step 2: physical column. A column created from the import is always
        // nullable: an empty cell of the CSV must not block the row.
        Functions::Action add_column("import_new_column_alter");
        add_column.set_suppress_debug(true);
        add_column.set_sql_code(
            "ALTER TABLE `" + id_database + "`.`" + table_identifier + "` "
            "ADD `" + column_identifier + "` " + sql_column_type + " NULL"
        );
        if(!add_column.Work_())
        {
            // Rollback of the metadata so the column is not listed without
            // existing in the physical table.
            Functions::Action delete_metadata("import_new_column_rollback");
            delete_metadata.set_suppress_debug(true);
            delete_metadata.set_sql_code("DELETE FROM tables_columns WHERE identifier = ?");
            delete_metadata.AddParameter_("identifier", column_identifier, false);
            delete_metadata.Work_();

            error_message = "The column " + column.name + " could not be created.";
            error_code = ERR_DATA_IMPORT_COLUMN_CREATE_FAILED;
            return false;
        }

        column.identifier = column_identifier;
    }

    return true;
}

std::unordered_map<std::string, std::string> Tables::Data::Import::BuildColumnRenameMap_(
    const std::vector<NewColumn>& new_columns
)
{
    std::unordered_map<std::string, std::string> rename_map;

    for(auto& column : new_columns)
    {
        if(column.identifier.empty())
            continue;

        // The row values are keyed by the CSV header, which the client sends as
        // received, so both the raw and the normalized forms are registered.
        rename_map[column.header] = column.identifier;
        rename_map[NormalizeColumnName_(column.header)] = column.identifier;
    }

    return rename_map;
}

Tables::Data::Modify::Modify(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.data.modify");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action: Get table columns
    auto table_columns = function->AddAction_("table_columns");
    GetTableColumns(table_columns);

    // Action: Update record
    auto modify_record = function->AddAction_("modify_record");

    // Table permissions verifications
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsModify(function_data).CheckModifyPermission(fpv);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, table_columns, modify_record, fpv](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!table_columns->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
            return;
        }
        if(!fpv->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv->get_custom_error(), fpv->get_custom_error_code());
            return;
        }

        // Get table and column identifier
        auto table_identifier = self.GetParameter_("table-identifier");
        auto column_identifier = self.GetParameter_("identifier");
        if(table_identifier == self.get_parameters().end() || column_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }

        // Configure parameters
        std::string columns = "";
        std::string values = "";
        ParameterConfiguration pc(ParameterConfiguration::Type::kModify, columns, values, id_database);
        pc.Setup(self, table_columns->get_results(), table_identifier->get()->ToString_(), modify_record);

        // Get color header parameter
        auto color_header_param = self.GetParameter_("_structbx_column_colorHeader");
        const bool color_header_sent = color_header_param != self.get_parameters().end();
        std::string color_header = "";
        if(color_header_sent)
        {
            color_header = color_header_param->get()->ToString_();
        }

        // Changing only the row color is a valid modification, so the column
        // requirement applies only when no color was sent (#186).
        if(columns == "" && !color_header_sent)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "You must create columns to be able to save data.", ERR_ACTION_FAILED);
            return;
        }

        modify_record->AddParameter_("color_header", color_header, false);

        // Action3: Add id parameter
        modify_record->AddParameter_("identifier", "", true)
        ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
        {
            if(param->get_value()->ToString_() == "")
            {
                param->set_error("The identifier cannot be empty.");
            }

            return true;
        });

        // Final SQL Code. When only the color was sent there are no columns to
        // assign, so the comma must not be emitted (#186).
        modify_record->set_sql_code(
            "UPDATE " + id_database + "." + table_identifier->get()->ToString_() + " " \
            "SET " + (columns.empty() ? std::string("") : columns + ", ") +
            "_structbx_column_colorHeader = ? WHERE identifier = ?");

        // Evaluate row-level security policies
        {
            RowPolicyEvaluator rpe;
            rpe.SetValidColumns(table_columns->get_results());
            if(!rpe.LoadPolicies(self, table_identifier->get()->ToString_()))
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to load row policies.", ERR_SRV_INTERNAL);
                return;
            }
            if(!rpe.HasBypass(self, self.get_current_user().get_id()))
            {
                std::string policy_condition = rpe.BuildCondition(
                    self, table_identifier->get()->ToString_(), self.get_current_user().get_id(), id_database, table_identifier->get()->ToString_());
                if(!policy_condition.empty())
                {
                    modify_record->set_sql_code(modify_record->get_sql_code() + " AND " + policy_condition);
                }
            }
        }

        // Execute action 3
        self.IdentifyParameters_(modify_record);

        // Resolve selection column display values to identifiers
        SelectionResolver resolver(table_columns->get_results(), id_database);
        resolver.ResolveActionParams(modify_record);

        if(!modify_record->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to save the record.", ERR_ACTION_FAILED);
            return;
        }

        // ChangeInt
        auto changeInt = ChangeInt();
        changeInt.Change(column_identifier->get()->ToString_(), "update", table_identifier->get()->ToString_());

        // Send results
        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Tables::Data::Modify::GetTableColumns(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT fc.* " \
        ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
            "FROM tables_columns_options o WHERE o.id_column = fc.identifier) AS options " \
        "FROM tables_columns fc " \
        "JOIN tables f ON f.identifier = fc.id_table " \
        "WHERE f.identifier = ? AND fc.deleted_at IS NULL "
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

Tables::Data::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/data/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/data/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.data.delete");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action: Get table columns
    auto table_columns = function->AddAction_("table_columns");
    GetTableColumns(table_columns);

    // Action: Delete record from table
    auto delete_record = function->AddAction_("delete_record");
    SetIdentifierParam(delete_record);

    // Table permissions verifications
    auto fpv = function->AddAction_("fpv");
    VerifyPermissionsDelete(function_data).CheckDeletePermission(fpv);

    // Setup Custom Process
    auto id_database = get_database_id();
    function->SetupCustomProcess_([id_database, table_columns, delete_record, fpv](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!table_columns->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
            return;
        }
        if(!fpv->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv->get_custom_error(), fpv->get_custom_error_code());
            return;
        }

        // Get table IDENTIFIER
        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }

        const std::string table_id = table_identifier->get()->ToString_();

        auto identifier_parameter = self.GetParameter_("identifier");
        if(identifier_parameter == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The record identifier is required.", ERR_DATA_DELETE_FAIL);
            return;
        }
        const std::string record_identifier = identifier_parameter->get()->ToString_();

        // Build the delete SQL and the row policy condition that also limits the
        // snapshot: a record the policies hide is neither read nor trashed.
        std::string delete_sql = "DELETE FROM " + id_database + "." + table_id + " WHERE identifier = ?";
        std::string policy_condition = "";
        {
            RowPolicyEvaluator rpe;
            rpe.SetValidColumns(table_columns->get_results());
            if(!rpe.LoadPolicies(self, table_id))
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to load row policies.", ERR_SRV_INTERNAL);
                return;
            }
            if(!rpe.HasBypass(self, self.get_current_user().get_id()))
            {
                policy_condition = rpe.BuildCondition(
                    self, table_id, self.get_current_user().get_id(), id_database, table_id);
            }
        }
        if(!policy_condition.empty())
            delete_sql += " AND " + policy_condition;

        // Snapshot of the record, read with the same condition the delete uses so
        // the trash never keeps a record the policies hide.
        std::string snapshot_sql = "SELECT * FROM " + id_database + "." + table_id + " WHERE identifier = ?";
        if(!policy_condition.empty())
            snapshot_sql += " AND " + policy_condition;

        auto read_record = self.AddAction_("read_record_for_trash");
        read_record->set_suppress_debug(true);
        read_record->set_sql_code(snapshot_sql);
        read_record->AddParameter_("identifier", record_identifier, false);
        if(!read_record->Work_() || read_record->get_results()->size() < 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The requested record does not exist.", ERR_DATA_DELETE_FAIL);
            return;
        }
        auto record_row = *(read_record->get_results()->begin());

        // Label of the trash row: the value of the display column, which is what
        // identifies the record to a person without reading the snapshot.
        std::string label = "";
        auto display_action = self.AddAction_("read_display_column_for_trash");
        display_action->set_suppress_debug(true);
        display_action->set_sql_code("SELECT id_column_display FROM tables WHERE identifier = ?");
        display_action->AddParameter_("identifier", table_id, false);
        if(display_action->Work_() && display_action->get_results()->size() > 0)
        {
            auto display_field = display_action->get_results()->First_();
            if(!display_field->IsNull_() && display_field->ToString_() != "")
            {
                auto label_field = record_row->ExtractField_(display_field->ToString_());
                if(!label_field->IsNull_())
                    label = label_field->ToString_();
            }
        }
        if(label.empty())
            label = record_identifier;

        // Uploaded files of the record. The paths travel in the trash row so the
        // purge can delete them, while the delete keeps the files on disk so a
        // restore still finds them.
        auto files_array = JSON::Array::Ptr(new JSON::Array());
        for(auto it : *table_columns->get_results())
        {
            auto column_identifier = it.get()->ExtractField_("identifier");
            auto column_type = it.get()->ExtractField_("column_type");
            if(column_identifier->IsNull_() || column_type->IsNull_())
                continue;
            if(column_type->ToString_() != ColumnType::Image && column_type->ToString_() != ColumnType::File)
                continue;

            auto file_field = record_row->ExtractField_(column_identifier->ToString_());
            if(file_field->IsNull_() || file_field->ToString_() == "")
                continue;

            files_array->set(files_array->size(), file_field->ToString_());
        }
        std::ostringstream files_stream;
        files_array->stringify(files_stream);

        // Save the snapshot before the DELETE, so a failure never loses the record
        const std::string trash_identifier = Tools::RandomGenerator().GenerateAlphanumericID_(20);
        auto save_trash = self.AddAction_("save_record_trash");
        save_trash->set_suppress_debug(true);
        save_trash->set_sql_code(
            "INSERT INTO `trash_rows` " \
                "(`identifier`, `id_database`, `id_table`, `id_row`, `label`, `snapshot`, `files`, `deleted_by`, `deleted_at`) " \
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, current_timestamp())"
        );
        save_trash->AddParameter_("identifier", trash_identifier, false);
        save_trash->AddParameter_("id_database", id_database, false);
        save_trash->AddParameter_("id_table", table_id, false);
        save_trash->AddParameter_("id_row", record_identifier, false);
        save_trash->AddParameter_("label", label, false);
        save_trash->AddParameter_("snapshot", BuildRecordSnapshot_(record_row), false);
        save_trash->AddParameter_("files", files_stream.str(), false);
        save_trash->AddParameter_("deleted_by", self.get_current_user().get_id(), false);
        if(!save_trash->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to save the record in the trash.", ERR_DATA_DELETE_FAIL);
            return;
        }

        delete_record->set_sql_code(delete_sql);

        // Execute action 2
        self.IdentifyParameters_(delete_record);
        if(!delete_record->Work_())
        {
            // The record stays, so the snapshot would be a ghost: it is removed
            auto rollback_trash = self.AddAction_("rollback_record_trash");
            rollback_trash->set_suppress_debug(true);
            rollback_trash->set_sql_code("DELETE FROM `trash_rows` WHERE `identifier` = ?");
            rollback_trash->AddParameter_("identifier", trash_identifier, false);
            rollback_trash->Work_();

            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Action failed.", ERR_ACTION_FAILED);
            return;
        }

        // ChangeInt
        auto identifier = delete_record->GetParameter_("identifier");
        auto changeInt = ChangeInt();
        changeInt.Change(identifier->get()->ToString_(), "delete", table_id);

        // The trash identifier travels back so the client can undo the deletion
        auto json_result = JSON::Object::Ptr(new JSON::Object());
        json_result->set("trash_identifier", trash_identifier);
        self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, json_result, "Ok.");
    });

    get_functions()->push_back(function);
}

void Tables::Data::Delete::GetTableColumns(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT * " \
        "FROM tables_columns " \
        "WHERE id_table = ? AND deleted_at IS NULL"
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

void Tables::Data::Delete::SetIdentifierParam(StructBX::Functions::Action::Ptr action)
{
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The record identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Tables::Data::Trash::Trash(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/trash/read
    StructBX::Functions::Function::Ptr function_read =
        std::make_shared<StructBX::Functions::Function>("/api/tables/trash/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.trash.read");

    function_read->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Reading the trash of a table is a read of that table: without the read
    // permission the deleted records must not be listed either.
    auto fpv_read = function_read->AddAction_("trash_read_permission");
    VerifyPermissionsRead(function_data).CheckReadPermission(fpv_read);

    function_read->SetupCustomProcess_([fpv_read](StructBX::Functions::Function& self)
    {
        if(!fpv_read->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv_read->get_custom_error(), fpv_read->get_custom_error_code());
            return;
        }

        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }

        // The trash is paginated like the table itself: a table can accumulate
        // thousands of deleted records and the modal shows the newest first.
        const int page_size = 20;
        int offset = 0;
        auto page = self.GetParameter_("page");
        if(page != self.get_parameters().end())
        {
            try
            {
                offset = std::stoi(page->get()->ToString_()) * page_size;
            }
            catch(std::exception&)
            {
                offset = 0;
            }
            if(offset < 0)
                offset = 0;
        }

        auto read_trash = self.AddAction_("read_trash_rows");
        read_trash->set_sql_code(
            "SELECT `identifier`, `id_row`, `label`, `deleted_by`, `deleted_at` " \
            "FROM `trash_rows` WHERE `id_table` = ? " \
            "ORDER BY `deleted_at` DESC, `id` DESC " \
            "LIMIT " + std::to_string(offset) + ", " + std::to_string(page_size)
        );
        read_trash->AddParameter_("table-identifier", table_identifier->get()->ToString_(), false);
        if(!read_trash->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trash.", ERR_ACTION_FAILED);
            return;
        }

        auto json_result = read_trash->CreateJSONResult_();
        if(json_result.isNull())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trash.", ERR_ACTION_FAILED);
            return;
        }

        json_result->set("retention_days", Tools::SettingsManager::GetSetting_("trash_retention_days", 30));
        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_result);
    });

    get_functions()->push_back(function_read);

    // Function PUT /api/tables/trash/restore
    StructBX::Functions::Function::Ptr function_restore =
        std::make_shared<StructBX::Functions::Function>("/api/tables/trash/restore", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.trash.restore");

    function_restore->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Restoring a record inserts data back into the table, so it asks for the
    // same permission the add endpoint asks for.
    auto fpv_restore = function_restore->AddAction_("trash_restore_permission");
    VerifyPermissionsAdd(function_data).CheckAddPermission(fpv_restore);

    auto id_database = get_database_id();
    function_restore->SetupCustomProcess_([id_database, fpv_restore](StructBX::Functions::Function& self)
    {
        if(!fpv_restore->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv_restore->get_custom_error(), fpv_restore->get_custom_error_code());
            return;
        }

        auto table_identifier = self.GetParameter_("table-identifier");
        auto trash_identifier = self.GetParameter_("identifier");
        if(table_identifier == self.get_parameters().end() || trash_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table and trash identifiers are required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }
        const std::string table_id = table_identifier->get()->ToString_();

        // The snapshot is read with an explicit column list, never SELECT *, and
        // the column must stay MEDIUMTEXT: the reported length of a LONGTEXT
        // overflows the fetch buffer of libmysqlclient and aborts the process on
        // the assertion `param->buffer_length != 0` of setup_one_fetch_function.
        auto read_trash = self.AddAction_("read_trash_row_for_restore");
        read_trash->set_sql_code(
            "SELECT `id_row`, `snapshot` FROM `trash_rows` " \
            "WHERE `identifier` = ? AND `id_table` = ? AND `id_database` = ?"
        );
        read_trash->AddParameter_("identifier", trash_identifier->get()->ToString_(), false);
        read_trash->AddParameter_("id_table", table_id, false);
        read_trash->AddParameter_("id_database", id_database, false);
        if(!read_trash->Work_() || read_trash->get_results()->size() < 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The requested record is not in the trash.", ERR_DATA_TRASH_NOT_FOUND);
            return;
        }

        auto trash_row = *(read_trash->get_results()->begin());
        auto snapshot_field = trash_row->ExtractField_("snapshot");
        auto row_identifier_field = trash_row->ExtractField_("id_row");
        if(snapshot_field->IsNull_() || row_identifier_field->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The snapshot of the record is not valid.", ERR_DATA_TRASH_RESTORE_FAIL);
            return;
        }

        // The snapshot is read back as JSON. Only the columns that still exist in
        // the table are restored, so a column deleted after the record was trashed
        // does not break the INSERT.
        JSON::Object::Ptr snapshot;
        try
        {
            JSON::Parser parser;
            auto parsed = parser.parse(snapshot_field->ToString_());
            if(parsed.isEmpty() || parsed.type() != typeid(JSON::Object::Ptr))
            {
                self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The snapshot of the record is not valid.", ERR_DATA_TRASH_RESTORE_FAIL);
                return;
            }
            snapshot = parsed.extract<JSON::Object::Ptr>();
        }
        catch(const Poco::Exception& error)
        {
            Tools::OutputLogger::Error_("Error on controllers/tables/data.cpp on Trash::Trash(): " + error.displayText());
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "The snapshot of the record is not valid.", ERR_DATA_TRASH_RESTORE_FAIL);
            return;
        }

        auto read_columns = self.AddAction_("read_live_columns_for_restore");
        read_columns->set_sql_code(
            "SELECT `identifier` FROM `tables_columns` " \
            "WHERE `id_table` = ? AND `deleted_at` IS NULL ORDER BY `position` ASC"
        );
        read_columns->AddParameter_("id_table", table_id, false);
        if(!read_columns->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the table columns.", ERR_DATA_TRASH_RESTORE_FAIL);
            return;
        }

        std::vector<std::string> column_names;
        std::vector<std::string> column_values;
        std::vector<bool> column_is_null;

        auto push_value = [&](const std::string& column_name)
        {
            if(!snapshot->has(column_name))
                return;

            Poco::Dynamic::Var value = snapshot->get(column_name);
            column_names.push_back(column_name);
            if(value.isEmpty())
            {
                column_values.push_back("");
                column_is_null.push_back(true);
                return;
            }

            try
            {
                column_values.push_back(value.convert<std::string>());
            }
            catch(std::exception&)
            {
                column_values.push_back("");
            }
            column_is_null.push_back(false);
        };

        // The identifier of the record is restored exactly as it was, so every
        // relation that points to it keeps working.
        column_names.push_back("identifier");
        column_values.push_back(row_identifier_field->ToString_());
        column_is_null.push_back(false);

        for(auto& row : *read_columns->get_results())
        {
            auto column_identifier = row->ExtractField_("identifier");
            if(column_identifier->IsNull_())
                continue;

            push_value(column_identifier->ToString_());
        }

        // The engine columns are not metadata columns, so they are added by hand
        push_value("_structbx_column_user_owner");
        push_value("_structbx_column_colorHeader");

        std::string columns_sql = "";
        std::string values_sql = "";
        for(std::size_t index = 0; index < column_names.size(); index++)
        {
            if(index > 0)
            {
                columns_sql += ", ";
                values_sql += ", ";
            }
            columns_sql += "`" + column_names[index] + "`";
            values_sql += "?";
        }

        auto insert_record = self.AddAction_("restore_record");
        insert_record->set_sql_code(
            "INSERT INTO `" + id_database + "`.`" + table_id + "` (" + columns_sql + ") VALUES (" + values_sql + ")"
        );
        for(std::size_t index = 0; index < column_names.size(); index++)
        {
            if(column_is_null[index])
            {
                insert_record->AddParameter_("c" + std::to_string(index), Tools::DValue::Ptr(new Tools::DValue()), false);
                continue;
            }
            insert_record->AddParameter_("c" + std::to_string(index), column_values[index], false);
        }

        if(!insert_record->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The record could not be restored.", ERR_DATA_TRASH_RESTORE_FAIL);
            return;
        }

        // The record is back, so its trash row is not needed anymore
        auto delete_trash = self.AddAction_("delete_restored_trash_row");
        delete_trash->set_suppress_debug(true);
        delete_trash->set_sql_code("DELETE FROM `trash_rows` WHERE `identifier` = ?");
        delete_trash->AddParameter_("identifier", trash_identifier->get()->ToString_(), false);
        delete_trash->Work_();

        ChangeInt().Change(row_identifier_field->ToString_(), "insert", table_id);

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function_restore);

    // Function DEL /api/tables/trash/purge
    StructBX::Functions::Function::Ptr function_purge =
        std::make_shared<StructBX::Functions::Function>("/api/tables/trash/purge", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.trash.purge");

    function_purge->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Purging destroys the snapshot and the uploaded files for good, so it asks
    // for the delete permission of the table.
    auto fpv_purge = function_purge->AddAction_("trash_purge_permission");
    VerifyPermissionsDelete(function_data).CheckDeletePermission(fpv_purge);

    function_purge->SetupCustomProcess_([fpv_purge](StructBX::Functions::Function& self)
    {
        if(!fpv_purge->Work_() && self.get_current_user().get_type() != "system")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_UNAUTHORIZED, fpv_purge->get_custom_error(), fpv_purge->get_custom_error_code());
            return;
        }

        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table identifier is required.", ERR_DATA_TABLE_ID_EMPTY);
            return;
        }
        const std::string table_id = table_identifier->get()->ToString_();

        // Purge is the only destructive path of a trashed record: the uploaded
        // files and the snapshot are removed, and there is no way back.
        const std::string base_directory =
            Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");

        auto purge_files = [&](const std::string& id_database, const std::string& files_json)
        {
            if(files_json.empty())
                return;

            try
            {
                JSON::Parser parser;
                auto parsed = parser.parse(files_json);
                if(!parsed.isArray())
                    return;

                auto files = parsed.extract<JSON::Array::Ptr>();
                for(std::size_t index = 0; index < files->size(); index++)
                {
                    auto file_name = files->get(index);
                    if(file_name.isEmpty())
                        continue;

                    std::string path = base_directory + "/" + id_database + "/" + table_id + "/" + file_name.convert<std::string>();
                    Poco::File file(path);
                    if(file.exists())
                        file.remove();
                }
            }
            catch(const Poco::Exception& error)
            {
                Tools::OutputLogger::Debug_("Error on controllers/tables/data.cpp on Trash::Trash(): " + error.displayText());
            }
        };

        auto trash_identifier = self.GetParameter_("identifier");
        const bool single = (trash_identifier != self.get_parameters().end() && trash_identifier->get()->ToString_() != "");

        auto read_trash = self.AddAction_("read_trash_rows_for_purge");
        read_trash->set_suppress_debug(true);
        read_trash->set_sql_code(
            single ?
                "SELECT `identifier`, `id_database`, `files` FROM `trash_rows` WHERE `identifier` = ? AND `id_table` = ?"
                : "SELECT `identifier`, `id_database`, `files` FROM `trash_rows` WHERE `id_table` = ?"
        );
        if(single)
            read_trash->AddParameter_("identifier", trash_identifier->get()->ToString_(), false);
        read_trash->AddParameter_("id_table", table_id, false);
        if(!read_trash->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trash.", ERR_DATA_TRASH_PURGE_FAIL);
            return;
        }

        if(single && read_trash->get_results()->size() < 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The requested record is not in the trash.", ERR_DATA_TRASH_NOT_FOUND);
            return;
        }

        for(auto& row : *read_trash->get_results())
        {
            auto id_database = row->ExtractField_("id_database");
            auto files = row->ExtractField_("files");
            if(!id_database->IsNull_() && !files->IsNull_())
                purge_files(id_database->ToString_(), files->ToString_());
        }

        auto delete_trash = self.AddAction_("purge_trash_rows");
        delete_trash->set_suppress_debug(true);
        if(single)
        {
            delete_trash->set_sql_code("DELETE FROM `trash_rows` WHERE `identifier` = ? AND `id_table` = ?");
            delete_trash->AddParameter_("identifier", trash_identifier->get()->ToString_(), false);
        }
        else
        {
            delete_trash->set_sql_code("DELETE FROM `trash_rows` WHERE `id_table` = ?");
        }
        delete_trash->AddParameter_("id_table", table_id, false);
        if(!delete_trash->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to purge the trash.", ERR_DATA_TRASH_PURGE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function_purge);
}

bool Tables::Data::ParameterVerification::VerifySimpleSelection_(Query::Parameter::Ptr param)
{
    // A simple-selection column only accepts the labels declared in its
    // metadata: a single label or, when the column is multiple, a comma
    // separated list where every element is a declared label.
    if(param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kEmpty))
        return true;

    const std::string value = param->get_value()->ToString_();
    if(value == "")
        return true;

    // Collect the declared options
    std::unordered_set<std::string> declared;
    if(options != nullptr && !options->IsNull_())
    {
        std::istringstream stream(options->ToString_());
        std::string label;
        while(std::getline(stream, label))
        {
            const auto start = label.find_first_not_of(" \t\r");
            if(start == std::string::npos)
                continue;

            const auto end = label.find_last_not_of(" \t\r");
            declared.insert(label.substr(start, end - start + 1));
        }
    }

    if(declared.empty())
        return true;

    const bool is_multiple = (multiple != nullptr && !multiple->IsNull_() && multiple->ToString_() == "1");
    if(!is_multiple && declared.find(value) == declared.end())
    {
        param->set_error("The parameter " + param->get_name() + " must be one of the available options.");
        return false;
    }

    if(is_multiple)
    {
        std::istringstream stream(value);
        std::string label;
        while(std::getline(stream, label, ','))
        {
            const auto start = label.find_first_not_of(" \t");
            if(start == std::string::npos)
                continue;

            const auto end = label.find_last_not_of(" \t");
            if(declared.find(label.substr(start, end - start + 1)) == declared.end())
            {
                param->set_error("The parameter " + param->get_name() + " contains a value that is not one of the available options.");
                return false;
            }
        }
    }

    return true;
}

bool Tables::Data::ParameterVerification::Verify(Query::Parameter::Ptr param)
{
    // The selection values are verified before the generic rules, because the
    // stored default is already one of the declared options.
    if(column_type != nullptr && !column_type->IsNull_() && column_type->ToString_() == ColumnType::SimpleSelection)
    {
        if(!VerifySimpleSelection_(param))
            return false;
    }

    if(param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kEmpty))
    {
        // If value is empty
        if(required->Int_() == 1)
        {
            // If value is required
            if(default_value->ToString_() == "")
            {
                // default value is empty
                param->set_error("The parameter " + param->get_name() + " is required.");
                return false;
            }
            else
                param->set_value(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(default_value->ToString_())));
        }
        else
        {
            // value is not required
            if(default_value->ToString_() == "")
                return true;
            else
                param->set_value(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(default_value->ToString_())));
        }
    }
    else if (param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kString))
    {
        // value is a string
        if(param->get_value()->ToString_() == "")
        {
            // if value is empty
            if(default_value->ToString_() == "")
            {
                // if default value is empty
                if(required->Int_() == 1)
                {
                    // if value is required
                param->set_error("The parameter " + param->get_name() + " is required.");
                    return false;
                }
                else
                    param->set_value(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()));
            }
            else
                param->set_value(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(default_value->ToString_())));
        }
    }

    return true;
}

void Tables::Data::ParameterConfiguration::Setup(StructBX::Functions::Function& self, StructBX::Query::Results::Ptr results, std::string table_id, StructBX::Functions::Action::Ptr action3)
{
    // Setp 1: Iterate over columns
    for(auto it : *results)
    {
        // Get column
        auto identifier = it.get()->ExtractField_("identifier");
        auto column_type = it.get()->ExtractField_("column_type");
        auto name = it.get()->ExtractField_("name");
        auto required = it.get()->ExtractField_("required");
        auto default_value = it.get()->ExtractField_("default_value");
        auto options = it.get()->ExtractField_("options");
        auto multiple = it.get()->ExtractField_("multiple");

        // Verify identifier is not null
        if(identifier->IsNull_())
            continue;

        // Remap function parameters that use column name instead of identifier
        for (auto& param : self.get_parameters())
        {
            if (!name->IsNull_() && param->get_name() == name->ToString_())
            {
                param->set_name(identifier->ToString_());
            }
        }

        // Skip auto-managed columns (handled by DB defaults/triggers or backend)
        if(column_type->ToString_() == ColumnType::CreatedDate || column_type->ToString_() == ColumnType::UpdatedDate || column_type->ToString_() == ColumnType::CurrentUser)
            continue;

        // Partial update: for kModify, skip columns not present in the request
        // so that only explicitly sent columns are updated (supports batch edit)
        if(type == Type::kModify)
        {
            auto func_param = self.GetParameter_(identifier->ToString_());
            if(func_param == self.get_parameters().end())
                continue;
        }

        // Step 2: Search column type image or file
        if(column_type->ToString_() == ColumnType::Image || column_type->ToString_() == ColumnType::File)
        {
            // Get file manager
            auto file_manager = self.get_file_manager();
            auto new_file_manager = std::make_shared<StructBX::Files::FileManager>();
            file_manager->set_directory_base(
                StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded") + "/" + std::string(id_database) + "/" + table_id
            );
            new_file_manager->set_directory_base(file_manager->get_directory_base());

            // Setup current file to new file manager
            auto found = std::find_if(file_manager->get_files().begin(), file_manager->get_files().end(), [identifier](StructBX::Files::File& file)
            {
                return file.get_name() == identifier->ToString_();
            });

            // Step 4: If there is not file, do not touch the column (or filename is empty)
            if(found == file_manager->get_files().end() || found->get_filename() == "")
                continue;
            new_file_manager->get_files().push_back(*found);

            // Process file
            FileProcessing fp;
            fp.file_manager = new_file_manager;

            // Setup columns and values string
            std::string filepath_string = "";
            if(type == Type::kAdd)
            {
                // Setup columns and values string
                if(columns == "")
                {
                    columns = identifier->ToString_();
                    values = "?";
                }
                else
                {
                    columns += "," + identifier->ToString_();
                    values += ", ?";
                }
            }
            else if(type == Type::kModify)
            {
                if(columns == "")
                {
                    columns = "" + identifier->ToString_() + " = ?";
                }
                else
                {
                    columns += "," + identifier->ToString_() + " = ?";
                }

                // Step 5: Verify old file saved
                auto action2_1 = StructBX::Functions::Action::Ptr(new StructBX::Functions::Action("get_old_file_path"));
                action2_1->set_sql_code(
                    "SELECT " + identifier->ToString_() + " "
                    "FROM " + id_database + "." + table_id + " " \
                    "WHERE identifier = ?"
                );
                action2_1->AddParameter_("identifier", "", true)
                ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
                {
                    if(param->get_value()->ToString_() == "")
                    {
                        param->set_error("The identifier cannot be empty.");
                    }

                    return true;
                });
                self.IdentifyParameters_(action2_1);
                if(!action2_1->Work_())
                {
                    self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Action failed.", ERR_ACTION_FAILED);
                    return;
                }
                auto filepath = action2_1->get_results()->First_();
                if(!filepath->IsNull_())
                {
                    if(found == file_manager->get_files().end())
                        continue;
                    else
                        filepath_string = filepath->ToString_();
                }
                
                // Save filepath found
                fp.filepath = filepath_string;

                // Step 6: if there is old file, delete it
                if(fp.filepath != "")
                {
                    if(!fp.Delete())
                    {
                        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Error in parameter (" + identifier->ToString_() + "): " + fp.error, ERR_ACTION_FAILED);
                        return;
                    }
                }
            }

            // Step 7: Save the new file
            if(!fp.Save())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Error in parameter (" + identifier->ToString_() + "): " + fp.error, ERR_ACTION_FAILED);
                return;
            }

            // Setup static parameter
            action3->AddParameter_(identifier->ToString_(), fp.filepath, false)
            ->SetupCondition_(identifier->ToString_(), Query::ConditionType::kError, [required, default_value, column_type, options, multiple](Query::Parameter::Ptr param)
            {
                ParameterVerification pv(required, default_value, column_type, options, multiple);
                return pv.Verify(param);
            });
        }
        else
        {
            // The type is not image or file
            if(type == Type::kAdd)
            {
                // Setup columns and values string
                if(columns == "")
                {
                    columns = identifier->ToString_();
                    values = "?";
                }
                else
                {
                    columns += "," + identifier->ToString_();
                    values += ", ?";
                }
            }
            else if(type == Type::kModify)
            {
                // Setup columns and values string
                if(columns == "")
                {
                    columns = "" + identifier->ToString_() + " = ?";
                }
                else
                {
                    columns += "," + identifier->ToString_() + " = ?";
                }
            }
            
            // Setup parameter
            action3->AddParameter_(identifier->ToString_(), StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()), true)
            ->SetupCondition_(identifier->ToString_(), Query::ConditionType::kError, [required, default_value, column_type, options, multiple](Query::Parameter::Ptr param)
            {
                ParameterVerification pv(required, default_value, column_type, options, multiple);
                return pv.Verify(param);
            });
        }
    }
}

bool Tables::Data::FileProcessing::Save()
{
    filepath = "";

    // Setup file manager
    file_manager->AddBasicSupportedFiles_();

    // Upload new file
    file_manager->set_operation_type(Files::OperationType::kUpload);
    auto& front_file = file_manager->get_files().front();
    
    if(!file_manager->ChangePathAndFilename_(front_file, file_manager->get_directory_base()))
    {
        error = "Error uploading the file.";
        return false;
    }
    if(!file_manager->IsSupported_())
    {
        error = "Unsupported file.";
        return false;
    }
    if(!file_manager->VerifyMaxFileSize_())
    {
        error = "The file must be less than 5MB.";
        return false;
    }
    file_manager->UploadFile_();
    
    filepath = front_file.get_requested_path()->getFileName();
    return true; 
}

bool Tables::Data::FileProcessing::Delete()
{
    // Verify logo exists and remove it
    Files::FileManager file_manager;
    file_manager.set_directory_base(this->file_manager->get_directory_base());
    file_manager.set_operation_type(Files::OperationType::kDelete);
    file_manager.get_files().push_back(file_manager.CreateTempFile_("/" + filepath));

    if(file_manager.CheckFiles_())
    {
        file_manager.RemoveFile_();
    }
    else
        return false;
    
    return true;
}

void Tables::Data::ChangeInt::Change(std::string row_id, std::string operation, std::string table_identifier)
{
    // Action 1: Get Change int
    auto action1 = StructBX::Functions::Action("log_data_change");
    action1.set_sql_code(
        "INSERT INTO changes (id_row, operation, id_table) "
        "VALUES (?, ?, ?)"
    );

    action1.AddParameter_("id_row", row_id, false);
    action1.AddParameter_("operation", operation, false);
    action1.AddParameter_("table-identifier", table_identifier, false);

    // Execute action
    action1.Work_();
}

void Tables::Data::ResolveDisplayChain(
    const std::function<Functions::Action::Ptr(const std::string&)>& create_action,
    const std::string& id_database,
    const std::string& col_identifier,
    std::string& current_table,
    std::string& current_alias,
    std::string& current_display_col,
    std::string& accumulated_joins,
    int max_depth,
    std::string& out_column_expr)
{
    int depth = 0;
    while(depth < max_depth)
    {
        auto type_action = create_action("resolve_disp_type_" + col_identifier + "_d" + std::to_string(depth));
        type_action->set_suppress_debug(true);
        type_action->set_sql_code(
            "SELECT column_type, link_to FROM tables_columns WHERE identifier = ? AND id_table = ?"
        );
        type_action->AddParameter_("col_id", current_display_col, false);
        type_action->AddParameter_("table_id", current_table, false);

        if(!type_action->Work_() || type_action->get_results()->size() < 1)
        {
            out_column_expr = current_alias + "." + current_display_col;
            return;
        }

        auto type_field = type_action->get_results()->begin()->get()->ExtractField_("column_type");
        auto link_field = type_action->get_results()->begin()->get()->ExtractField_("link_to");

        std::string col_type_str = (!type_field->IsNull_()) ? type_field->ToString_() : "";
        std::string col_link_str = (!link_field->IsNull_()) ? link_field->ToString_() : "";

        if(col_type_str == ColumnType::Selection && !col_link_str.empty())
        {
            std::string next_alias = current_alias + "_d" + std::to_string(depth);

            accumulated_joins += " LEFT JOIN " + id_database + "." + col_link_str +
                " AS " + next_alias + " ON " + next_alias + ".identifier = " +
                current_alias + "." + current_display_col;

            auto next_disp_action = create_action("resolve_disp_next_" + col_identifier + "_d" + std::to_string(depth));
            next_disp_action->set_suppress_debug(true);
            next_disp_action->set_sql_code(
                "SELECT COALESCE(tc.identifier, "
                "  (SELECT identifier FROM tables_columns WHERE id_table = t.identifier LIMIT 1)) AS identifier "
                "FROM tables t "
                "LEFT JOIN tables_columns tc ON tc.identifier = t.id_column_display "
                "WHERE t.identifier = ?"
            );
            next_disp_action->AddParameter_("link_to", col_link_str, false);

            if(!next_disp_action->Work_() || next_disp_action->get_results()->size() < 1)
            {
                out_column_expr = current_alias + "." + current_display_col;
                return;
            }

            auto next_disp_field = next_disp_action->get_results()->begin()->get()->ExtractField_("identifier");
            if(next_disp_field->IsNull_())
            {
                out_column_expr = current_alias + "." + current_display_col;
                return;
            }

            current_table = col_link_str;
            current_alias = next_alias;
            current_display_col = next_disp_field->ToString_();
            depth++;
            continue;
        }
        else if(col_type_str == ColumnType::User || col_type_str == ColumnType::CurrentUser)
        {
            std::string user_alias = current_alias + "_user_" + col_identifier;
            accumulated_joins += " LEFT JOIN users AS " + user_alias +
                " ON " + user_alias + ".identifier = " +
                current_alias + "." + current_display_col;
            out_column_expr = user_alias + ".username";
            return;
        }
        else
        {
            out_column_expr = current_alias + "." + current_display_col;
            return;
        }
    }

    out_column_expr = current_alias + "." + current_display_col;
}

Tables::Data::SelectionResolver::SelectionResolver(Query::Results::Ptr columns_results, std::string id_database)
{
    for(auto it : *columns_results)
    {
        auto col_id = it->ExtractField_("identifier");
        auto col_type = it->ExtractField_("column_type");
        auto link_to = it->ExtractField_("link_to");

        if(col_id->IsNull_() || col_type->IsNull_() || link_to->IsNull_())
            continue;
        if(col_type->ToString_() != ColumnType::Selection)
            continue;

        // Find display column for linked table
        auto link_action = Functions::Action("resolve_link_display_" + col_id->ToString_());
        link_action.set_suppress_debug(true);
        link_action.set_sql_code(
            "SELECT COALESCE(tc.identifier, "
            "  (SELECT identifier FROM tables_columns WHERE id_table = t.identifier LIMIT 1)) AS identifier "
            "FROM tables t "
            "LEFT JOIN tables_columns tc ON tc.identifier = t.id_column_display "
            "WHERE t.identifier = ?"
        );
        link_action.AddParameter_("link_to", link_to->ToString_(), false);
        if(!link_action.Work_() || link_action.get_results()->size() < 1)
            continue;
        auto disp_col = (*link_action.get_results()->begin())->ExtractField_("identifier");
        if(disp_col->IsNull_())
            continue;

        // Resolve display column chain recursively
        const int kMaxSelDepth = 5;

        std::string current_table = link_to->ToString_();
        std::string current_alias = "t0";
        std::string current_display_col = disp_col->ToString_();
        std::string accumulated_joins;
        std::string resolved_expr;

        auto create_action = [](const std::string& name) -> Functions::Action::Ptr {
            return std::make_shared<Functions::Action>(name);
        };
        Data::ResolveDisplayChain(
            create_action, id_database, col_id->ToString_(),
            current_table, current_alias, current_display_col,
            accumulated_joins, kMaxSelDepth, resolved_expr
        );

        // Store metadata for potential auto-creation of new values during import
        // Only if the display column is simple (no chained joins)
        if(accumulated_joins.empty())
        {
            SelectionColMeta meta;
            meta.link_to = link_to->ToString_();
            meta.display_col = disp_col->ToString_();
            selection_meta[col_id->ToString_()] = std::move(meta);
        }

        // Load all records from linked table with resolved display expression
        auto load_action = Functions::Action("load_selection_options_" + col_id->ToString_());
        load_action.set_suppress_debug(true);
        load_action.set_sql_code(
            "SELECT t0.identifier, " + resolved_expr + " AS display_value "
            "FROM " + id_database + "." + link_to->ToString_() + " AS t0" +
            accumulated_joins
        );
        if(!load_action.Work_())
            continue;

        std::unordered_map<std::string, std::string> value_map;
        for(auto& row : *load_action.get_results())
        {
            auto rec_id = row->ExtractField_("identifier");
            auto disp_val = row->ExtractField_("display_value");
            if(!rec_id->IsNull_() && !disp_val->IsNull_())
                value_map[disp_val->ToString_()] = rec_id->ToString_();
        }
        selection_maps[col_id->ToString_()] = std::move(value_map);
    }
}

std::string Tables::Data::SelectionResolver::ResolveValue(std::string column_identifier, std::string value)
{
    auto sel_it = selection_maps.find(column_identifier);
    if(sel_it != selection_maps.end())
    {
        auto map_it = sel_it->second.find(value);
        if(map_it != sel_it->second.end())
            return map_it->second;
    }
    return value;
}

void Tables::Data::SelectionResolver::ResolveActionParams(Functions::Action::Ptr action)
{
    for(auto& param : action->get_parameters())
    {
        if(!param->get_editable() || param->get_value()->TypeIsIqual_(Tools::DValue::Type::kEmpty))
            continue;
        auto resolved = ResolveValue(param->get_name(), param->get_value()->ToString_());
        if(resolved != param->get_value()->ToString_())
        {
            param->set_value(Tools::DValue::Ptr(new Tools::DValue(resolved)));
        }
    }
}

bool Tables::Data::SelectionResolver::IsSelectionColumn(const std::string& column_id) const
{
    return selection_meta.find(column_id) != selection_meta.end();
}

std::string Tables::Data::SelectionResolver::CreateSelectionValue(
    const std::string& column_id,
    const std::string& display_value,
    Functions::Function& self,
    const std::string& id_database)
{
    auto meta_it = selection_meta.find(column_id);
    if(meta_it == selection_meta.end())
        return display_value;

    auto& meta = meta_it->second;
    auto new_id = Tools::RandomGenerator().GenerateAlphanumericID_(20);

    auto insert_action = self.AddAction_("create_sel_val_" + column_id);
    insert_action->set_suppress_debug(true);
    insert_action->set_sql_code(
        "INSERT INTO " + id_database + "." + meta.link_to +
        " (identifier, " + meta.display_col + ", _structbx_column_user_owner) VALUES (?, ?, ?)"
    );
    insert_action->AddParameter_("id", new_id, false);
    insert_action->AddParameter_("display_val", display_value, false);
    insert_action->AddParameter_("user_owner", self.get_current_user().get_id(), false);

    if(!insert_action->Work_())
        return display_value;

    selection_maps[column_id][display_value] = new_id;

    return new_id;
}
