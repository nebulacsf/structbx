
#include "query/transfer_bundle.h"

#include <array>
#include <cstring>
#include <exception>
#include <iomanip>
#include <sstream>

#include <Poco/File.h>
#include <Poco/Path.h>

#include "tools/output_logger.h"

using namespace StructBX::Query;

namespace
{
    const std::size_t kBlockSize = 512;

    std::string ToOctal_(std::uint64_t value, std::size_t width)
    {
        std::ostringstream stream;
        stream << std::oct << value;
        const std::string digits = stream.str();

        if(digits.size() + 1 > width)
            return "";

        std::string field(width - 1, '0');
        field.replace(field.size() - digits.size(), digits.size(), digits);
        field.push_back('\0');
        return field;
    }

    void SetField_(char* header, std::size_t offset, std::size_t size, const std::string& value)
    {
        if(value.size() >= size)
            return;
        std::memcpy(header + offset, value.data(), value.size());
    }

    std::uint64_t ReadOctal_(const char* field, std::size_t size)
    {
        std::uint64_t value = 0;
        for(std::size_t index = 0; index < size && field[index] != '\0'; index++)
        {
            if(field[index] == ' ')
                continue;
            if(field[index] < '0' || field[index] > '7')
                return 0;
            value = value * 8 + static_cast<std::uint64_t>(field[index] - '0');
        }
        return value;
    }

    bool SafeName_(const std::string& name)
    {
        if(name.empty() || name.size() > 255)
            return false;
        if(name.front() == '/')
            return false;

        std::size_t position = 0;
        while(position < name.size())
        {
            const std::size_t slash = name.find('/', position);
            const std::size_t length = slash == std::string::npos ? std::string::npos : slash - position;
            const std::string segment = name.substr(position, length);
            if(segment.empty() || segment == "." || segment == "..")
                return false;
            if(slash == std::string::npos)
                break;
            position = slash + 1;
        }
        return true;
    }
}

// ---------------------------------------------------------------------------
// Writer
// ---------------------------------------------------------------------------

TransferBundleWriter::TransferBundleWriter(const std::string& path, std::uint64_t max_uncompressed_bytes) :
    path_(path)
    ,max_bytes_(max_uncompressed_bytes)
{
}

bool TransferBundleWriter::Open_()
{
    file_.open(path_, std::ios::binary | std::ios::trunc);
    if(!file_.is_open())
    {
        error_ = "The transfer file could not be created.";
        return false;
    }

    // The gzip member wraps the whole tar stream; nothing below needs to know
    // that it is writing compressed data.
    compressor_ = std::make_unique<Poco::DeflatingOutputStream>(file_, Poco::DeflatingStreamBuf::STREAM_GZIP);
    return true;
}

bool TransferBundleWriter::AddBytes_(const std::string& name, const std::string& content)
{
    if(!SafeName_(name))
    {
        error_ = "The archive entry '" + name + "' is not a safe name.";
        return false;
    }

    if(!WriteHeader_(name, content.size(), '0'))
        return false;
    if(!WriteData_(content.data(), content.size(), true))
        return false;

    return PadEntry_();
}

bool TransferBundleWriter::AddFile_(const std::string& name, const std::string& source_path)
{
    Poco::File source(source_path);
    if(!source.exists() || !source.isFile())
    {
        error_ = "The file '" + source_path + "' does not exist.";
        return false;
    }

    if(!SafeName_(name))
    {
        error_ = "The archive entry '" + name + "' is not a safe name.";
        return false;
    }

    const std::uint64_t size = static_cast<std::uint64_t>(source.getSize());
    if(!WriteHeader_(name, size, '0'))
        return false;

    std::ifstream input(source_path, std::ios::binary);
    if(!input.is_open())
    {
        error_ = "The file '" + source_path + "' could not be opened.";
        return false;
    }

    std::array<char, 65536> buffer;
    std::uint64_t copied = 0;
    while(input)
    {
        input.read(buffer.data(), static_cast<std::streamsize>(buffer.size()));
        const std::streamsize count = input.gcount();
        if(count <= 0)
            break;
        if(!WriteData_(buffer.data(), static_cast<std::size_t>(count), true))
            return false;
        copied += static_cast<std::uint64_t>(count);
    }

    // The header declares the size read before copying; a mismatch would leave
    // every following entry misaligned, so it is a hard error.
    if(copied != size)
    {
        error_ = "The file '" + source_path + "' changed size while it was being archived.";
        return false;
    }

    return PadEntry_();
}

bool TransferBundleWriter::End_()
{
    // Two zero blocks terminate the ustar stream before the gzip trailer.
    const std::array<char, kBlockSize * 2> zero{};
    if(!WriteData_(zero.data(), zero.size()))
        return false;

    // Flush and finalise the gzip member before the raw file is closed. The
    // destructor is empty in this Poco version, so close() must be explicit.
    compressor_->close();
    compressor_.reset();
    file_.close();
    return true;
}

bool TransferBundleWriter::WriteHeader_(const std::string& name, std::uint64_t size, char type)
{
    if(name.size() >= 100)
    {
        error_ = "The archive entry name '" + name + "' is too long.";
        return false;
    }

    std::array<char, kBlockSize> header{};

    SetField_(header.data(), 0, 100, name);
    SetField_(header.data(), 100, 8, "0000644");
    SetField_(header.data(), 108, 8, "0000000");
    SetField_(header.data(), 116, 8, "0000000");

    const std::string size_field = ToOctal_(size, 12);
    if(size_field.empty())
    {
        error_ = "The archive entry '" + name + "' is too large for the ustar format.";
        return false;
    }
    std::memcpy(header.data() + 124, size_field.data(), size_field.size());

    const std::string mtime_field = ToOctal_(0, 12);
    std::memcpy(header.data() + 136, mtime_field.data(), mtime_field.size());

    std::memset(header.data() + 148, ' ', 8);
    header[156] = type;

    // ustar magic and version
    std::memcpy(header.data() + 257, "ustar", 5);
    std::memcpy(header.data() + 263, "00", 2);

    // Checksum: the field is spaces while summing, then 6 octal digits + NUL + space.
    std::memset(header.data() + 148, ' ', 8);
    std::uint64_t checksum = 0;
    for(const char byte : header)
        checksum += static_cast<unsigned char>(byte);

    std::ostringstream checksum_stream;
    checksum_stream << std::oct << std::setw(6) << std::setfill('0') << checksum << '\0' << ' ';
    std::memcpy(header.data() + 148, checksum_stream.str().data(), 8);

    return WriteData_(header.data(), header.size());
}

bool TransferBundleWriter::WriteData_(const char* data, std::size_t size, bool entry_data)
{
    if(size > 0 && written_bytes_ + size > max_bytes_)
    {
        error_ = "The transfer exceeds the configured maximum size.";
        return false;
    }

    try
    {
        compressor_->write(data, static_cast<std::streamsize>(size));
        if(!compressor_->good())
        {
            error_ = "The transfer could not be compressed.";
            return false;
        }

        written_bytes_ += size;
        if(entry_data)
            entry_data_written_ += size;
        return true;
    }
    catch(std::exception& exception)
    {
        error_ = std::string(exception.what());
        return false;
    }
}

bool TransferBundleWriter::PadEntry_()
{
    const std::size_t padding = (kBlockSize - (entry_data_written_ % kBlockSize)) % kBlockSize;
    entry_data_written_ = 0;

    if(padding == 0)
        return true;

    const std::array<char, kBlockSize> zero{};
    return WriteData_(zero.data(), padding, false);
}

// ---------------------------------------------------------------------------
// Reader
// ---------------------------------------------------------------------------

TransferBundleReader::TransferBundleReader(const std::string& path, std::uint64_t max_uncompressed_bytes) :
    path_(path)
    ,max_bytes_(max_uncompressed_bytes)
{
}

void TransferBundleReader::Fail_(ErrorKind kind, const std::string& message)
{
    // The first failure is the one that explains the import, later ones are
    // side effects of an already broken stream.
    if(error_.empty())
    {
        error_ = message;
        error_kind_ = kind;
    }
}

bool TransferBundleReader::Open_()
{
    error_.clear();
    error_kind_ = ErrorKind::kNone;

    file_.open(path_, std::ios::binary);
    if(!file_.is_open())
    {
        Fail_(ErrorKind::kOpenFailed, "The transfer file could not be opened.");
        return false;
    }

    decompressor_ = std::make_unique<Poco::InflatingInputStream>(file_, Poco::InflatingStreamBuf::STREAM_GZIP);
    return true;
}

bool TransferBundleReader::ReadExact_(char* destination, std::size_t size, std::size_t& obtained)
{
    obtained = 0;
    while(obtained < size)
    {
        try
        {
            decompressor_->read(destination + obtained, static_cast<std::streamsize>(size - obtained));
        }
        catch(std::exception& exception)
        {
            Fail_(ErrorKind::kReadFailed, std::string("The transfer could not be read: ") + exception.what());
            return false;
        }

        const std::streamsize count = decompressor_->gcount();
        if(count <= 0)
        {
            // eof is a clean end of the stream; anything else is a broken gzip.
            if(!decompressor_->eof() && !decompressor_->good())
            {
                Fail_(ErrorKind::kReadFailed, "The transfer could not be read.");
                return false;
            }
            return false;
        }

        obtained += static_cast<std::size_t>(count);
    }

    return true;
}

bool TransferBundleReader::Discard_(std::uint64_t size)
{
    std::array<char, kBlockSize> buffer;
    std::uint64_t remaining = size;
    while(remaining > 0)
    {
        const std::size_t wanted = static_cast<std::size_t>(std::min<std::uint64_t>(remaining, buffer.size()));
        std::size_t obtained = 0;
        if(!ReadExact_(buffer.data(), wanted, obtained))
        {
            if(error_.empty())
                Fail_(ErrorKind::kEntryIncomplete, "The transfer ended before the entry was complete.");
            return false;
        }

        remaining -= obtained;
        read_bytes_ += obtained;
    }

    return true;
}

bool TransferBundleReader::ReadNextEntry_(std::string& name, std::uint64_t& size, bool& last)
{
    name.clear();
    size = 0;
    last = false;

    std::array<char, kBlockSize> header{};
    std::size_t obtained = 0;
    if(!ReadExact_(header.data(), header.size(), obtained))
    {
        if(error_.empty() && obtained == 0)
        {
            Fail_(ErrorKind::kEntryIncomplete, "The transfer ended before the archive was complete.");
            return false;
        }
        if(error_.empty())
            Fail_(ErrorKind::kEntryIncomplete, "The transfer ended in the middle of an entry header.");
        return false;
    }

    bool zero = true;
    for(const char byte : header)
    {
        if(byte != 0)
        {
            zero = false;
            break;
        }
    }

    if(zero)
    {
        // A single zero block ends the archive; the second one is optional.
        std::array<char, kBlockSize> second{};
        std::size_t second_obtained = 0;
        ReadExact_(second.data(), second.size(), second_obtained);
        last = true;
        return false;
    }

    // The ustar checksum covers the whole header with its own field read as
    // spaces. A mismatch means the stream is misaligned or corrupted, which is a
    // different problem from an entry with an unexpected name.
    const std::uint64_t declared_checksum = ReadOctal_(header.data() + 148, 8);
    std::uint64_t computed_checksum = 0;
    for(std::size_t index = 0; index < header.size(); index++)
    {
        const bool in_checksum_field = (index >= 148 && index < 156);
        computed_checksum += in_checksum_field
            ? static_cast<unsigned char>(' ')
            : static_cast<unsigned char>(header[index]);
    }

    if(declared_checksum != computed_checksum)
    {
        Fail_(ErrorKind::kReadFailed, "The transfer archive is corrupted: an entry header has an invalid checksum.");
        return false;
    }

    char name_buffer[100]{};
    std::memcpy(name_buffer, header.data(), 100);
    current_name_ = name_buffer;
    if(!SafeName_(current_name_))
    {
        Fail_(ErrorKind::kUnsafeName, "The archive contains an unsafe entry name: " + current_name_);
        return false;
    }

    current_size_ = ReadOctal_(header.data() + 124, 12);
    name = current_name_;
    size = current_size_;

    if(read_bytes_ + current_size_ > max_bytes_)
    {
        Fail_(ErrorKind::kTooLarge, "The transfer exceeds the configured maximum size.");
        return false;
    }

    return true;
}

bool TransferBundleReader::ReadEntryBytes_(std::string& content)
{
    content.clear();
    content.reserve(static_cast<std::size_t>(current_size_));

    std::array<char, 65536> buffer;
    std::uint64_t remaining = current_size_;
    while(remaining > 0)
    {
        const std::size_t wanted = static_cast<std::size_t>(std::min<std::uint64_t>(remaining, buffer.size()));
        std::size_t obtained = 0;
        if(!ReadExact_(buffer.data(), wanted, obtained))
        {
            if(error_.empty())
                Fail_(ErrorKind::kEntryIncomplete, "The transfer ended before the entry was complete.");
            return false;
        }

        content.append(buffer.data(), obtained);
        remaining -= static_cast<std::uint64_t>(obtained);
        read_bytes_ += static_cast<std::uint64_t>(obtained);
    }

    return SkipCurrentEntry_();
}

bool TransferBundleReader::ExtractEntry_(const std::string& destination)
{
    // The destination is assembled explicitly: Poco::Path::makeDirectory() only
    // marks the path as a directory, it does not create anything, and using it
    // here turned the entry name into a directory path.
    std::string base = destination;
    while(base.size() > 1 && base.back() == '/')
        base.pop_back();

    return ExtractEntryTo_(base + "/" + current_name_);
}

bool TransferBundleReader::ExtractEntryTo_(const std::string& file_path)
{
    Poco::File target_file(file_path);

    try
    {
        Poco::Path target_path(file_path);
        Poco::File parent(target_path.parent());
        parent.createDirectories();
    }
    catch(std::exception& exception)
    {
        Fail_(ErrorKind::kExtractFailed, std::string("The destination directory could not be created: ") + exception.what());
        return false;
    }

    std::ofstream output(file_path, std::ios::binary | std::ios::trunc);
    if(!output.is_open())
    {
        Fail_(ErrorKind::kExtractFailed, "The destination file could not be created: " + file_path);
        return false;
    }

    std::array<char, 65536> buffer;
    std::uint64_t remaining = current_size_;
    while(remaining > 0)
    {
        const std::size_t wanted = static_cast<std::size_t>(std::min<std::uint64_t>(remaining, buffer.size()));
        std::size_t obtained = 0;
        if(!ReadExact_(buffer.data(), wanted, obtained))
        {
            output.close();
            if(error_.empty())
                Fail_(ErrorKind::kEntryIncomplete, "The transfer ended before the entry was complete.");
            return false;
        }

        output.write(buffer.data(), static_cast<std::streamsize>(obtained));
        remaining -= static_cast<std::uint64_t>(obtained);
        read_bytes_ += static_cast<std::uint64_t>(obtained);
    }

    output.close();
    return SkipCurrentEntry_();
}

bool TransferBundleReader::SkipEntry_()
{
    if(current_name_.empty() && current_size_ == 0)
        return true;

    if(current_size_ > 0 && !Discard_(current_size_))
        return false;

    return SkipCurrentEntry_();
}

bool TransferBundleReader::SkipCurrentEntry_()
{
    const std::uint64_t padding = (kBlockSize - (current_size_ % kBlockSize)) % kBlockSize;
    if(padding > 0 && !Discard_(padding))
        return false;

    current_name_.clear();
    current_size_ = 0;
    return true;
}

void TransferBundleReader::Close_()
{
    decompressor_.reset();
    file_.close();
}
