
#ifndef STRUCTBX_CONTROLLERS_TABLES_DATA_H
#define STRUCTBX_CONTROLLERS_TABLES_DATA_H

#include <fstream>
#include <functional>
#include <unordered_map>
#include <unordered_set>

#include "tools/base_action.h"
#include "tools/function_data.h"
#include <functions/action.h>
#include <functions/function.h>
#include <query/field.h>
#include <query/results.h>
#include "controllers/tables/filters.h"

namespace StructBX
{
    namespace Controllers
    {
        namespace Tables
        {
            class Data;
        }
    }
}

using namespace StructBX;

class StructBX::Controllers::Tables::Data : public Tools::FunctionData
{
    public:
        Data(FunctionData& function_data);

        // Shared with the public form controller, so the table read and the row
        // insertion only exist once. The permission actions are optional: an
        // empty pointer skips the verification, which is what the public form
        // needs, it has no session and its own gates already verified access.
        static void ProcessTableRead_(
            Functions::Function& self
            ,const std::string& id_database
            ,Functions::Action::Ptr read_permissions
            ,Functions::Action::Ptr linked_read_permissions
        );
        static void AddRow_(
            Functions::Function& self
            ,const std::string& id_database
            ,Functions::Action::Ptr add_permissions
        );
        // Duplicates a list of records of the same table. Every record is copied
        // with a single INSERT ... SELECT, so multi-value and formatted columns
        // keep their exact value and the new identifiers can be returned to the
        // client for highlighting.
        static void DuplicateRows_(
            Functions::Function& self
            ,const std::string& id_database
            ,Functions::Action::Ptr add_permissions
        );

    protected:
        struct ParameterConfiguration
        {
            enum class Type {kAdd, kModify};

            ParameterConfiguration(Type type, std::string& columns, std::string& values, std::string id_database) :
                type(type)
                ,columns(columns)
                ,values(values)
                ,id_database(id_database)
            {}
            void Setup(StructBX::Functions::Function& self, StructBX::Query::Results::Ptr results, std::string table_id, StructBX::Functions::Action::Ptr action3);

            Type type;
            std::string& columns;
            std::string& values;
            std::string id_database;
        };
        struct FileProcessing
        {
            bool Save();
            bool Delete();

            StructBX::Files::FileManager::Ptr file_manager;
            std::string filepath = "";
            std::string name = "";
            std::string error = "";
        };
        struct ParameterVerification
        {
            ParameterVerification(
                Query::Field::Ptr required
                ,Query::Field::Ptr default_value
                ,Query::Field::Ptr column_type
                ,Query::Field::Ptr options = nullptr
                ,Query::Field::Ptr multiple = nullptr
            ) :
                required(required)
                ,default_value(default_value)
                ,column_type(column_type)
                ,options(options)
                ,multiple(multiple)
            {
                
            }
            bool Verify(Query::Parameter::Ptr param);
            bool VerifySimpleSelection_(Query::Parameter::Ptr param);

            Query::Field::Ptr required;
            Query::Field::Ptr default_value;
            Query::Field::Ptr column_type;
            Query::Field::Ptr options;
            Query::Field::Ptr multiple;
        };
        struct ChangeInt
        {
            void Change(std::string row_id, std::string operation, std::string table_identifier);
        };
        struct SelectionResolver
        {
            struct SelectionColMeta
            {
                std::string link_to;
                std::string display_col;
            };

            SelectionResolver(Query::Results::Ptr columns_results, std::string id_database);

            std::string ResolveValue(std::string column_identifier, std::string value);
            void ResolveActionParams(Functions::Action::Ptr action);
            bool IsSelectionColumn(const std::string& column_id) const;
            std::string CreateSelectionValue(
                const std::string& column_id,
                const std::string& display_value,
                Functions::Function& self,
                const std::string& id_database);

            std::unordered_map<std::string, std::unordered_map<std::string, std::string>> selection_maps;
            std::unordered_map<std::string, SelectionColMeta> selection_meta;
        };

        struct VerifyPermissionsRead : public Tools::FunctionData
        {
            VerifyPermissionsRead(Tools::FunctionData& function_data);

            void CheckReadPermission(StructBX::Functions::Action::Ptr action);
        };
        struct VerifyPermissionsReadFromLink : public Tools::FunctionData
        {
            VerifyPermissionsReadFromLink(Tools::FunctionData& function_data);

            void CheckReadViaLinkPermission(StructBX::Functions::Action::Ptr action);
        };
        struct VerifyPermissionsAdd : public Tools::FunctionData
        {
            VerifyPermissionsAdd(Tools::FunctionData& function_data);

            void CheckAddPermission(StructBX::Functions::Action::Ptr action);
        };
        struct VerifyPermissionsModify : public Tools::FunctionData
        {
            VerifyPermissionsModify(Tools::FunctionData& function_data);

            void CheckModifyPermission(StructBX::Functions::Action::Ptr action);
        };
        struct VerifyPermissionsDelete : public Tools::FunctionData
        {
            VerifyPermissionsDelete(Tools::FunctionData& function_data);

            void CheckDeletePermission(StructBX::Functions::Action::Ptr action);
        };
        struct PolicyInfo
        {
            std::string identifier;
            std::string target_type;
            std::string target_id;
            std::string action_type;
            std::string filter_column;
            std::string filter_operator;
            std::string filter_value;
            int priority;
        };
        struct ColumnInfo
        {
            std::string type;
            std::string link_to;
        };
        struct RowPolicyEvaluator
        {
            RowPolicyEvaluator();

            bool LoadPolicies(Functions::Function& self, std::string table_identifier);
            void SetValidColumns(Query::Results::Ptr columns_results);
            bool HasBypass(Functions::Function& self, std::string current_user_id);
            std::string BuildCondition(Functions::Function& self, std::string table_alias, std::string current_user_id, std::string id_database, std::string table_identifier);

        private:
            bool MatchPolicyTarget(const PolicyInfo& policy, Functions::Function& self, std::string current_user_id);

            std::vector<PolicyInfo> policies_;
            std::map<std::string, ColumnInfo> valid_columns_;
        };
        struct Read : public Tools::FunctionData
        {
            struct GetFilters
            {
                GetFilters(){}
                std::string Get(Functions::Function& self, std::string view_identifier);
            };
            struct GetSorts
            {
                GetSorts(){}
                std::string Get(Functions::Function& self, std::string view_identifier);
            };
            struct Export
            {
                Export(){}
                bool Start(Functions::Function& self, Functions::Action::Ptr table_data);
            };

            Read(Tools::FunctionData& function_data);

            void GetTableColumns(StructBX::Functions::Action::Ptr action);
            static void LinkToAction(StructBX::Functions::Action::Ptr action);
        };
        struct ReadChangeInt : public Tools::FunctionData
        {
            ReadChangeInt(Tools::FunctionData& function_data);
        };
        struct ReadFile : public Tools::FunctionData
        {
            ReadFile(Tools::FunctionData& function_data);

            void VerifyTableForFileRead(StructBX::Functions::Action::Ptr action);
        };
        struct Add : public Tools::FunctionData
        {
            Add(Tools::FunctionData& function_data);

            static void GetTableInfo(StructBX::Functions::Action::Ptr action);
            static void GetTableColumnsInfo(StructBX::Functions::Action::Ptr action);
        };
        struct Duplicate : public Tools::FunctionData
        {
            Duplicate(Tools::FunctionData& function_data);
        };
        struct Import : public Tools::FunctionData
        {
            Import(Tools::FunctionData& function_data);

            void VerifyTableExistsForImport(StructBX::Functions::Action::Ptr action);
            void GetColumnsForImport(StructBX::Functions::Action::Ptr action);
            void VerifyColumnsAddPermission(StructBX::Functions::Action::Ptr action);

            // An admin and the system user bypass every endpoint permission, so
            // the import has to skip the same verifications the router skips
            // (security_verification.cpp). Their user row has no group either,
            // so a group based verification could never succeed for them.
            static bool IsSuperuser_(const StructBX::Security::User& user);

            // New columns asked by the import form. The CSV header is used as
            // the key of every row value, so the identifier assigned here is
            // needed to rename those values before the insert.
            struct NewColumn
            {
                std::string header;
                std::string name;
                std::string identifier;
            };

            static bool ReadNewColumnsParameter_(
                StructBX::Functions::Function& self
                ,std::vector<NewColumn>& new_columns
                ,std::string& error_message
                ,std::string& error_code
            );
            static bool CreateColumnsFromRequest_(
                const std::string& table_identifier
                ,const std::string& id_database
                ,Query::Results::Ptr existing_columns
                ,std::vector<NewColumn>& new_columns
                ,std::string& error_message
                ,std::string& error_code
            );
            static std::unordered_map<std::string, std::string> BuildColumnRenameMap_(
                const std::vector<NewColumn>& new_columns
            );
        };
        struct Modify : public Tools::FunctionData
        {
            Modify(Tools::FunctionData& function_data);

            void GetTableColumns(StructBX::Functions::Action::Ptr action);
        };
        struct Delete : public Tools::FunctionData
        {
            Delete(Tools::FunctionData& function_data);

            void GetTableColumns(StructBX::Functions::Action::Ptr action);
            void SetIdentifierParam(StructBX::Functions::Action::Ptr action);
        };
        struct Trash : public Tools::FunctionData
        {
            Trash(Tools::FunctionData& function_data);
        };

    private:
        static void ResolveDisplayChain(
            const std::function<Functions::Action::Ptr(const std::string&)>& create_action,
            const std::string& id_database,
            const std::string& col_identifier,
            std::string& current_table,
            std::string& current_alias,
            std::string& current_display_col,
            std::string& accumulated_joins,
            int max_depth,
            std::string& out_column_expr
        );

        Read struct_read_;
        ReadChangeInt struct_read_change_int_;
        ReadFile struct_read_file_;
        Add struct_add_;
        Duplicate struct_duplicate_;
        Import struct_import_;
        Modify struct_modify_;
        Delete struct_delete_;
        Trash struct_trash_;
};

#endif //STRUCTBX_CONTROLLERS_TABLES_DATA_H