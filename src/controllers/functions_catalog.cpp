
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

            // The title is required by the endpoints table, so a forgotten one is derived
            std::string title = function->get_title();
            if(title.empty())
            {
                title = DeriveTitle_(endpoint);
                Tools::OutputLogger::Warning_(
                    "The function '" + endpoint + "' does not declare a title. Using '" + title + "'.");
            }

            auto method = function->get_method();
            std::string action = methods.GetMethod_(method);

            try
            {
                *session << "INSERT IGNORE INTO `endpoints` (`endpoint`, `title`, `action`) VALUES (?, ?, ?)",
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

std::string FunctionsCatalog::DeriveTitle_(const std::string& endpoint)
{
    // "/api/tables/columns/add" becomes "Tables: Columns: Add"
    std::vector<std::string> parts;
    std::string part;

    for(char character : endpoint)
    {
        if(character == '/')
        {
            if(!part.empty())
                parts.push_back(part);
            part.clear();
            continue;
        }

        part += character;
    }

    if(!part.empty())
        parts.push_back(part);

    // The first segment is the API prefix and adds nothing to the title
    if(!parts.empty() && parts.front() == "api")
        parts.erase(parts.begin());

    std::string title;
    for(auto& segment : parts)
    {
        if(!title.empty())
            title += ": ";

        segment.front() = static_cast<char>(std::toupper(static_cast<unsigned char>(segment.front())));
        title += segment;
    }

    return title.empty() ? endpoint : title;
}
