
#include "controllers/databases/schema.h"

#include <exception>
#include <fstream>
#include <sstream>
#include <string>

#include <Poco/JSON/Object.h>
#include <Poco/Net/HTTPResponse.h>

#include "core/error_codes.h"
#include "files/file_manager.h"
#include "query/schema_importer.h"
#include "query/schema_serializer.h"

using namespace StructBX::Controllers::Databases;

namespace
{
    const std::string kImportParameter = "schema_file";
    const std::size_t kMaxSchemaFileSize = 5000000;

    std::string GetParameterText_(StructBX::Functions::Function& self, const std::string& name)
    {
        auto parameter = self.GetParameter_(name);
        if(parameter == self.get_parameters().end())
            return "";

        return parameter->get()->ToString_();
    }

    bool EndsWith_(const std::string& value, const std::string& suffix)
    {
        if(value.size() < suffix.size())
            return false;

        return value.compare(value.size() - suffix.size(), suffix.size(), suffix) == 0;
    }

    // The uploaded file is not stored, only parsed, so it is read straight from
    // the temporary file the multipart handler already wrote.
    bool ReadUploadedFile_(StructBX::Files::File& file, std::string& content)
    {
        if(file.get_tmp_file() == nullptr)
            return false;

        std::ifstream stream(file.get_tmp_file()->path(), std::ios::binary);
        if(!stream.is_open())
            return false;

        std::ostringstream buffer;
        buffer << stream.rdbuf();
        content = buffer.str();
        return true;
    }
}

Schema::Schema(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,struct_export_(function_data)
    ,struct_import_(function_data)
{
}

Schema::Export::Export(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/schema/export
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/schema/export", HTTP::EnumMethods::kHTTP_GET, "endpoint.databases.schema.export");
    function->set_response_type(Functions::Function::ResponseType::kCustom);

    auto user_id = get_id_user();

    function->SetupCustomProcess_([user_id](Functions::Function& self)
    {
        const std::string database_identifier = GetParameterText_(self, "database-identifier");
        if(database_identifier.empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The database identifier cannot be empty.", ERR_SCHEMA_EXPORT_FAIL);
            return;
        }

        // The export only reads databases the user belongs to, otherwise it would
        // become a way to list the schema of any database of the instance.
        Functions::Action membership("verify_database_membership");
        membership.set_sql_code("SELECT `id` FROM `databases_users` WHERE `id_user` = ? AND `id_database` = ?");
        membership.AddParameter_("id_user", user_id, false);
        membership.AddParameter_("id_database", database_identifier, false);
        if(!membership.Work_() || membership.get_results()->size() < 1)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_FORBIDDEN, "The user does not have access to this database.", ERR_DB_TABLE_NO_ACCESS);
            return;
        }

        StructBX::Query::SchemaSerializer serializer;
        if(!serializer.Export_(database_identifier))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, serializer.get_error(), ERR_SCHEMA_EXPORT_FAIL);
            return;
        }

        std::ostringstream content;
        serializer.ToJson_()->stringify(content, 2);

        // The client receives the document as a download, never as a rendered body
        self.AddHeader_(
            "Content-Disposition",
            "attachment; filename=\"" + database_identifier + ".structbx-schema.json\""
        );
        self.CustomResponse_(HTTP::Status::kHTTP_OK, content.str(), "application/json");
    });

    get_functions()->push_back(function);
}

Schema::Import::Import(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function POST /api/databases/schema/import
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/schema/import", HTTP::EnumMethods::kHTTP_POST, "endpoint.databases.schema.import");
    function->set_response_type(Functions::Function::ResponseType::kCustom);

    auto user_id = get_id_user();

    function->SetupCustomProcess_([user_id](Functions::Function& self)
    {
        auto file_manager = self.get_file_manager();
        if(file_manager.get() == nullptr || file_manager->get_files().empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Attach a .json file with the schema to import.", ERR_SCHEMA_IMPORT_FILE_MISSING);
            return;
        }

        auto& file = file_manager->get_files().front();

        if(!EndsWith_(file.get_filename(), ".json"))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The file must be a .json document.", ERR_FILE_NOT_SUPPORTED);
            return;
        }

        if(file.get_tmp_file() == nullptr || file.get_tmp_file()->getSize() > kMaxSchemaFileSize)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The schema file must be less than 5 MB.", ERR_SCHEMA_IMPORT_FILE_TOO_BIG);
            return;
        }

        std::string content;
        if(!ReadUploadedFile_(file, content) || content.empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The file is not a valid JSON document.", ERR_SCHEMA_IMPORT_INVALID);
            return;
        }

        StructBX::Query::Schema::ImportOptions options;

        const std::string mode = GetParameterText_(self, "mode");
        const std::string target = GetParameterText_(self, "target-database");
        const std::string dry_run = GetParameterText_(self, "dry_run");

        options.dry_run = (dry_run == "1" || dry_run == "true");

        // An installation that sends neither field keeps the behaviour it had:
        // the database of the file is created as it was exported.
        if(mode == "into")
        {
            if(target.empty())
            {
                self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The destination database is required to import into an existing database.", ERR_SCHEMA_TARGET_INVALID);
                return;
            }

            options.mode = StructBX::Query::Schema::ImportMode::kInto;
            options.target_database = target;
        }
        else if(!mode.empty() && mode != "full")
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The import mode '" + mode + "' is not supported.", ERR_SCHEMA_IMPORT_INVALID);
            return;
        }

        StructBX::Query::SchemaImporter importer(user_id);
        StructBX::Query::Schema::ImportReport report;

        if(!importer.Import_(content, report, options))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, importer.get_error(), importer.get_error_code());
            return;
        }

        self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, report.ToJson_(), "Schema imported.");
    });

    get_functions()->push_back(function);
}
