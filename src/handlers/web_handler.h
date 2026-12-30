
#ifndef STRUCTBX_HANDLERS_WEBHANDLER
#define STRUCTBX_HANDLERS_WEBHANDLER

#include <string>

#include <Poco/Timestamp.h>

#include "handlers/root_handler.h"

namespace StructBX
{
    namespace Handlers
    {
        class WebHandler;
    }
}

using namespace StructBX;

class StructBX::Handlers::WebHandler : public Handlers::RootHandler
{
    public:
        WebHandler();

        void Process_();
        void DownloadProcess_();

    private:
        bool IsHeadRequest_();
        bool IsHtml_(Files::File& file);
        void AddValidationHeaders_(Files::File& file);
        bool IsNotModified_();
        bool IfNoneMatchMatches_(const std::string& header_value);
        std::string ReadFile_(Files::File& file);
        void SubstituteVersion_(std::string& content);

        Files::FileManager file_manager_;
        std::string etag_;
        Poco::Timestamp last_modified_;
        bool has_validators_;
};

#endif //STRUCTBX_HANDLERS_WEBHANDLER
