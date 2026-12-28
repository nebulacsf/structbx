
#include "controllers/databases/transfer.h"

#include <exception>
#include <string>

#include <Poco/File.h>

#include "core/error_codes.h"
#include "files/file_manager.h"
#include "query/database_transfer_exporter.h"
#include "query/database_transfer_importer.h"

using namespace StructBX::Controllers::Databases;

namespace
{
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

    // The bundle is streamed straight from the temporary file the multipart
    // handler wrote, so a large upload is never loaded into a string.
    std::string ReadTempPath_(StructBX::Files::File& file)
    {
        if(file.get_tmp_file() == nullptr)
            return "";

        return file.get_tmp_file()->path();
    }
}

Transfer::Transfer(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
    ,struct_export_(function_data)
    ,struct_import_(function_data)
{
}

Transfer::Export::Export(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function GET /api/databases/transfer/export
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/transfer/export", HTTP::EnumMethods::kHTTP_GET, "endpoint.databases.transfer.export");
    function->set_response_type(Functions::Function::ResponseType::kCustom);

    auto user_id = get_id_user();

    function->SetupCustomProcess_([user_id](Functions::Function& self)
    {
        const std::string database_identifier = GetParameterText_(self, "database-identifier");
        if(database_identifier.empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The database identifier cannot be empty.", ERR_TRANSFER_EXPORT_FAIL);
            return;
        }

        StructBX::Query::DatabaseTransferExporter exporter(user_id);
        std::string bundle_path;

        if(!exporter.Export_(database_identifier, bundle_path))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, exporter.get_error(), exporter.get_error_code());
            return;
        }

        // The bundle is a download, never a rendered body
        self.AddHeader_(
            "Content-Disposition",
            "attachment; filename=\"" + database_identifier + ".structbx\""
        );

        auto file_manager = std::make_shared<StructBX::Files::FileManager>(StructBX::Files::OperationType::kDownload);
        file_manager->AddSupportedFile_("structbx", StructBX::Files::FileProperties{"application/x-gzip", true, {""}});
        self.FileResponse_(HTTP::Status::kHTTP_OK, bundle_path, *file_manager);

        // The transfer was streamed above, the temporary file can be discarded
        try
        {
            Poco::File bundle(bundle_path);
            if(bundle.exists())
                bundle.remove();
        }
        catch(std::exception& exception)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on transfer.cpp on Export: " + std::string(exception.what()));
        }
    });

    get_functions()->push_back(function);
}

Transfer::Import::Import(Tools::FunctionData& function_data) :
    Tools::FunctionData(function_data)
{
    // Function POST /api/databases/transfer/import
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/databases/transfer/import", HTTP::EnumMethods::kHTTP_POST, "endpoint.databases.transfer.import");
    function->set_response_type(Functions::Function::ResponseType::kCustom);

    // A transfer bundle is allowed to be larger than a regular upload; the global
    // max_file_size is not relaxed, only this endpoint raises its own cap.
    const std::uint64_t max_upload_mb = static_cast<std::uint64_t>(
        StructBX::Tools::SettingsManager::GetSetting_("transfer_max_upload_mb", 50));
    function->set_max_upload_size(max_upload_mb);

    auto user_id = get_id_user();

    function->SetupCustomProcess_([user_id, max_upload_mb](Functions::Function& self)
    {
        auto file_manager = self.get_file_manager();
        if(file_manager.get() == nullptr || file_manager->get_files().empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Attach a .structbx file with the database transfer.", ERR_TRANSFER_IMPORT_FILE_MISSING);
            return;
        }

        auto& file = file_manager->get_files().front();

        if(!EndsWith_(file.get_filename(), ".structbx"))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The file must be a .structbx bundle.", ERR_FILE_NOT_SUPPORTED);
            return;
        }

        const std::uint64_t max_bytes = max_upload_mb * 1000000;
        if(file.get_tmp_file() == nullptr || file.get_tmp_file()->getSize() > max_bytes)
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The transfer file exceeds the configured maximum size.", ERR_TRANSFER_IMPORT_FILE_TOO_BIG);
            return;
        }

        const std::string bundle_path = ReadTempPath_(file);
        if(bundle_path.empty())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The uploaded transfer file could not be read by the server.", ERR_TRANSFER_IMPORT_TEMP_MISSING);
            return;
        }

        StructBX::Query::TransferImportOptions options;

        const std::string mode = GetParameterText_(self, "mode");
        const std::string target = GetParameterText_(self, "target-database");
        const std::string conflict = GetParameterText_(self, "conflict");
        const std::string dry_run = GetParameterText_(self, "dry_run");

        options.dry_run = (dry_run == "1" || dry_run == "true");

        // An installation that sends neither field keeps the behaviour it had:
        // the database of the bundle is created as it was exported.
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
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The import mode '" + mode + "' is not supported.", ERR_TRANSFER_BUNDLE_INVALID);
            return;
        }

        if(conflict.empty() || conflict == "add_only")
            options.conflict = StructBX::Query::TransferConflict::kAddOnly;
        else if(conflict == "upsert")
            options.conflict = StructBX::Query::TransferConflict::kUpsert;
        else if(conflict == "replace")
            options.conflict = StructBX::Query::TransferConflict::kReplace;
        else
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The conflict mode '" + conflict + "' is not supported.", ERR_TRANSFER_CONFLICT_INVALID);
            return;
        }

        StructBX::Query::DatabaseTransferImporter importer(user_id);
        StructBX::Query::TransferImportReport report;

        if(!importer.Import_(bundle_path, report, options))
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, importer.get_error(), importer.get_error_code());
            return;
        }

        self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, report.ToJson_(), "Database transfer imported.");
    });

    get_functions()->push_back(function);
}
