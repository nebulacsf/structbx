
#include "controllers/functions_catalog.h"

#include <cctype>
#include <exception>
#include <string>
#include <vector>

#include <Poco/Data/Session.h>
#include <Poco/Data/Statement.h>
#include <Poco/Exception.h>

#include "controllers/databases/databases.h"
#include "controllers/forms/forms.h"
#include "controllers/general/general.h"
#include "controllers/tables/tables.h"
#include "http/methods.h"
#include "query/database_manager.h"
#include "tools/output_logger.h"

using namespace StructBX;
using namespace StructBX::Controllers;

Tools::FunctionData::FunctionsList FunctionsCatalog::Build_(Tools::FunctionData& function_data)
{
    // Every controller copies the function data, so they all push into the same list
    auto general = General::General(function_data);
    auto databases = Databases::Databases(function_data);
    auto tables = Tables::Tables(function_data);
    auto forms = Forms::Forms(function_data);

    return function_data.get_functions();
}

void FunctionsCatalog::Register_()
{
    try
    {
        Tools::FunctionData function_data;
        auto functions = Build_(function_data);

        auto session = Query::DatabaseManager::StartSessionMySQL_();
        HTTP::Methods methods;

        std::size_t registered = 0;
        for(auto& function : *functions)
        {
            if(function.get() == nullptr)
                continue;

            // A function without endpoint cannot be registered
            std::string endpoint = function->get_endpoint();
            if(endpoint.empty())
                continue;

            // The title is the i18n key the frontend resolves, never the text itself
            std::string title = function->get_title();
            if(title.empty())
            {
                // A visible path is an evident bug, unlike an invented readable title
                title = endpoint;
                Tools::OutputLogger::Warning_(
                    "The function '" + endpoint + "' does not declare a title. Using its path as the title.");
            }
            else if(title.rfind("endpoint.", 0) != 0)
            {
                Tools::OutputLogger::Warning_(
                    "The title of '" + endpoint + "' is not an i18n key ('" + title
                    + "'). It must start with 'endpoint.' and exist in web/assets/js/i18n/uiTexts.js.");
            }

            auto method = function->get_method();
            std::string action = methods.GetMethod_(method);

            try
            {
                // The code wins: renaming a title in a controller reaches every installation
                *session << "INSERT INTO `endpoints` (`endpoint`, `title`, `action`) VALUES (?, ?, ?) "
                    "ON DUPLICATE KEY UPDATE `title` = VALUES(`title`), `action` = VALUES(`action`)",
                    Poco::Data::Keywords::use(endpoint),
                    Poco::Data::Keywords::use(title),
                    Poco::Data::Keywords::use(action),
                    Poco::Data::Keywords::now;

                registered++;
            }
            catch(Poco::Exception& error)
            {
                Tools::OutputLogger::Error_(
                    "Error on functions_catalog.cpp on Register_() registering '" + endpoint + "': " + error.displayText());
            }
        }

        Tools::OutputLogger::Log_(
            "Endpoints synchronized at startup (" + std::to_string(registered) + " endpoints checked).");
    }
    catch(Poco::Exception& error)
    {
        // A missing endpoints table or an unavailable database must not stop the server
        Tools::OutputLogger::Error_(
            "Error on functions_catalog.cpp on Register_(): " + error.displayText());
    }
    catch(std::exception& error)
    {
        Tools::OutputLogger::Error_(
            "Error on functions_catalog.cpp on Register_(): " + std::string(error.what()));
    }
}

