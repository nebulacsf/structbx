
#ifndef STRUCTBX_QUERY_TRANSFERBUNDLE_H
#define STRUCTBX_QUERY_TRANSFERBUNDLE_H

#include <cstdint>
#include <fstream>
#include <memory>
#include <string>

#include <Poco/DeflatingStream.h>
#include <Poco/InflatingStream.h>

namespace StructBX
{
    namespace Query
    {
        class TransferBundleWriter;
        class TransferBundleReader;
    }
}

// A `.structbx` transfer is a ustar tar whose byte stream is gzip-compressed as
// a whole. The entries are:
//
//   manifest.json             format, version, table order and row counts
//   schema.json               the existing schema document
//   data/{table}.ndjson       one JSON object per line, keys are identifiers
//   files/{db}/{table}/{name} physical File/Image columns
//
// The tar code is intentionally minimal: no GNU extensions, only regular files,
// and every extracted path is validated so an archive cannot escape the
// destination directory.
class StructBX::Query::TransferBundleWriter
{
    public:
        TransferBundleWriter(const std::string& path, std::uint64_t max_uncompressed_bytes);

        bool Open_();
        bool AddBytes_(const std::string& name, const std::string& content);
        bool AddFile_(const std::string& name, const std::string& source_path);
        bool End_();

        const std::string& get_error() const { return error_; }
        std::uint64_t get_written_bytes() const { return written_bytes_; }

    private:
        bool WriteHeader_(const std::string& name, std::uint64_t size, char type);
        bool WriteData_(const char* data, std::size_t size);
        bool PadEntry_();

        std::string path_;
        std::uint64_t max_bytes_;
        std::uint64_t written_bytes_ = 0;
        std::uint64_t entry_data_written_ = 0;
        std::ofstream file_;
        std::unique_ptr<Poco::DeflatingOutputStream> compressor_;
        std::string error_;
};

class StructBX::Query::TransferBundleReader
{
    public:
        TransferBundleReader(const std::string& path, std::uint64_t max_uncompressed_bytes);

        bool Open_();

        // Returns false on end-of-archive or error; `last` distinguishes the two.
        bool ReadNextEntry_(std::string& name, std::uint64_t& size, bool& last);

        // Copies the current entry into a string (data entries).
        bool ReadEntryBytes_(std::string& content);

        // Extracts the current entry to a file path, creating parent directories
        // and refusing names that escape the archive root.
        bool ExtractEntry_(const std::string& destination);

        // Extracts the current entry to an exact file path (the archive name is
        // ignored for the destination, but still validated as safe).
        bool ExtractEntryTo_(const std::string& file_path);

        void Close_();
        const std::string& get_error() const { return error_; }

    private:
        bool SkipCurrentEntry_();

        std::string path_;
        std::uint64_t max_bytes_;
        std::uint64_t read_bytes_ = 0;
        std::ifstream file_;
        std::unique_ptr<Poco::InflatingInputStream> decompressor_;
        std::string current_name_;
        std::uint64_t current_size_ = 0;
        std::string error_;
};

#endif //STRUCTBX_QUERY_TRANSFERBUNDLE_H
