
#include "handlers/web_handler.h"

#include <fstream>
#include <sstream>

#include <Poco/DateTime.h>
#include <Poco/DateTimeFormat.h>
#include <Poco/DateTimeFormatter.h>
#include <Poco/DateTimeParser.h>
#include <Poco/File.h>
#include <Poco/Timestamp.h>

using namespace StructBX;
using namespace StructBX::Handlers;

namespace
{
    // Marker replaced on every served HTML so the browser and the edge ask for a
    // new copy whenever the binary changes. The HTML pages are static files, so
    // the substitution is the only way to version their URLs without a build step.
    const std::string kVersionMarker = "__STRUCTBX_VERSION__";
    const std::string kCacheControlNoCache = "no-cache";
}

WebHandler::WebHandler() : 
    RootHandler()
    ,has_validators_(false)
{
    
}

void WebHandler::Process_()
{
    SetupHeaders_();
    file_manager_.AddBasicSupportedFiles_();
    auto method = GetMethod_(get_properties().method);
    switch(method)
    {
        case HTTP::EnumMethods::kHTTP_GET:
        case HTTP::EnumMethods::kHTTP_HEAD:
            DownloadProcess_();
            break;
        case HTTP::EnumMethods::kHTTP_POST:
        case HTTP::EnumMethods::kHTTP_PUT:
        case HTTP::EnumMethods::kHTTP_DEL:
        case HTTP::EnumMethods::kHTTP_OPTIONS:
        case HTTP::EnumMethods::kHTTP_PATCH:
        case HTTP::EnumMethods::kNULL:
            JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The client provided a bad HTTP method.");
            break;
    }
}

void WebHandler::DownloadProcess_()
{
    // Manage the file
        auto& request = get_http_server_request().value();
        file_manager_.set_operation_type(Files::OperationType::kDownload);
        file_manager_.get_files().push_back(file_manager_.CreateTempFile_(request->getURI()));
        auto& tmp_file = file_manager_.get_files().front();

    // Check file
        if(!file_manager_.CheckFiles_())
        {
            HTMLResponse_(HTTP::Status::kHTTP_NOT_FOUND, "Requested file bad check.");
            return;
        }

    // Is supported
        if(!file_manager_.IsSupported_(tmp_file))
        {
            HTMLResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Requested file is not supported.");
            return;
        }
        file_manager_.ProcessContentLength_();

    // Response: the file is read from disk on every request, so the validators
    // describe the bytes that are about to be served, not a cached copy
        auto& response = get_http_server_response().value();
        AddValidationHeaders_(tmp_file);

        if(IsNotModified_())
        {
            response->setStatus(HTTPResponse::HTTP_NOT_MODIFIED);
            response->set("Cache-Control", kCacheControlNoCache);
            response->set("Vary", "Accept-Encoding");
            response->send();
            return;
        }

    // HTML carries the version marker that versions the asset URLs
        if(IsHtml_(tmp_file))
        {
            std::string content = ReadFile_(tmp_file);
            if(!content.empty())
            {
                SubstituteVersion_(content);

                response->setStatus(HTTPResponse::HTTP_OK);
                response->setContentType(tmp_file.get_content_type());
                response->setContentLength(content.length());

                std::ostream& out_response = response->send();
                if(!IsHeadRequest_())
                    out_response.write(content.data(), static_cast<std::streamsize>(content.length()));
                return;
            }
        }

    // Reponse
        response->setStatus(HTTPResponse::HTTP_OK);
        response->setContentType(tmp_file.get_content_type());
        response->setContentLength(tmp_file.get_content_length());
        
        std::ostream& out_reponse = response->send();

    // Download file
        if(!IsHeadRequest_())
            file_manager_.DownloadFile_(out_reponse);
}

bool WebHandler::IsHeadRequest_()
{
    return GetMethod_(get_properties().method) == HTTP::EnumMethods::kHTTP_HEAD;
}

bool WebHandler::IsHtml_(Files::File& file)
{
    if(file.get_requested_path() == nullptr)
        return false;

    return file.get_requested_path()->getExtension() == "html";
}

// A weak validator derived from size and modification time: it is enough to
// invalidate the browser and the edge caches, and it costs one stat instead of
// hashing the whole file on every request.
void WebHandler::AddValidationHeaders_(Files::File& file)
{
    auto& requested_file = file.get_requested_file();
    if(requested_file == nullptr)
        return;

    try
    {
        last_modified_ = requested_file->getLastModified();
        etag_ = "W/\"" + std::to_string(requested_file->getSize())
            + "-" + std::to_string(last_modified_.epochMicroseconds()) + "\"";
        has_validators_ = true;
    }
    catch(Poco::Exception&)
    {
        has_validators_ = false;
        return;
    }

    auto& response = get_http_server_response().value();
    response->set("ETag", etag_);
    response->set("Last-Modified", DateTimeFormatter::format(last_modified_, DateTimeFormat::HTTP_FORMAT));

    // no-cache means "store it, but ask the origin before using it": the edge
    // and the browser revalidate and get a 304 when the file did not change
    response->set("Cache-Control", kCacheControlNoCache);
    response->set("Vary", "Accept-Encoding");
}

bool WebHandler::IsNotModified_()
{
    if(!has_validators_)
        return false;

    auto& request = get_http_server_request().value();

    // If-None-Match wins over If-Modified-Since, as RFC 9110 requires
    if(request->has("If-None-Match"))
        return IfNoneMatchMatches_(request->get("If-None-Match"));

    if(!request->has("If-Modified-Since"))
        return false;

    DateTime since;
    int time_zone = 0;
    if(!DateTimeParser::tryParse(DateTimeFormat::HTTP_FORMAT, request->get("If-Modified-Since"), since, time_zone))
        return false;

    // The header carries seconds of precision, so the comparison drops the
    // sub-second part of the file timestamp
    return last_modified_.epochTime() <= static_cast<std::time_t>(since.timestamp().epochTime());
}

bool WebHandler::IfNoneMatchMatches_(const std::string& header_value)
{
    // A weak comparison ignores the W/ prefix: the same weak tag is a match
    std::string value = header_value;
    if(value == "*")
        return true;

    auto strip = [](std::string& text)
    {
        if(text.rfind("W/", 0) == 0)
            text.erase(0, 2);
        if(text.size() >= 2 && text.front() == '"' && text.back() == '"')
            text = text.substr(1, text.size() - 2);
    };

    std::string target = etag_;
    strip(target);

    std::stringstream candidates(value);
    std::string candidate;
    while(std::getline(candidates, candidate, ','))
    {
        // Trim the separator spaces and the optional weak prefix
        auto start = candidate.find_first_not_of(" \t");
        if(start == std::string::npos)
            continue;
        candidate = candidate.substr(start);
        strip(candidate);

        if(candidate == target)
            return true;
    }

    return false;
}

std::string WebHandler::ReadFile_(Files::File& file)
{
    auto& requested_file = file.get_requested_file();
    if(requested_file == nullptr)
        return "";

    std::ifstream input(requested_file->path(), std::ios::binary);
    if(!input.is_open())
        return "";

    std::ostringstream buffer;
    buffer << input.rdbuf();

    return buffer.str();
}

void WebHandler::SubstituteVersion_(std::string& content)
{
    static const std::size_t kMarkerLength = kVersionMarker.length();
    const std::string version = STRUCTBX_VERSION;

    std::string::size_type position = 0;
    while((position = content.find(kVersionMarker, position)) != std::string::npos)
    {
        content.replace(position, kMarkerLength, version);
        position += version.length();
    }
}
