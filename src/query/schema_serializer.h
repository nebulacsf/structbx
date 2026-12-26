
#ifndef STRUCTBX_QUERY_SCHEMASERIALIZER_H
#define STRUCTBX_QUERY_SCHEMASERIALIZER_H

#include <string>
#include <vector>

#include <Poco/JSON/Object.h>

namespace StructBX
{
    namespace Query
    {
        namespace Schema
        {
            struct ColumnOption;
            struct Column;
            struct ViewColumn;
            struct ViewFilter;
            struct ViewSort;
            struct View;
            struct Table;
            struct Document;
        }
        class SchemaSerializer;
    }
}

// The schema travels as logical metadata, never as a SQL dump: the physical DDL
// is derived by the engine from these rows, and the instance tables (users,
// sessions, endpoints, settings, patches) do not belong to a database schema.
struct StructBX::Query::Schema::ColumnOption
{
    std::string value;
    std::string position;
};

struct StructBX::Query::Schema::Column
{
    std::string identifier;
    std::string name;
    std::string column_type;
    std::string position;
    std::string required;
    std::string default_value;
    std::string link_to;
    std::string description;
    std::string multiple;
    std::vector<ColumnOption> options;
};

struct StructBX::Query::Schema::ViewColumn
{
    std::string id_column;
    std::string position;
    std::string visible;
};

struct StructBX::Query::Schema::ViewFilter
{
    std::string identifier;
    std::string id_column;
    std::string op;
    std::string value;
    std::string position;
    std::string is_active;
};

struct StructBX::Query::Schema::ViewSort
{
    std::string identifier;
    std::string id_column;
    std::string sort;
    std::string position;
    std::string is_active;
};

struct StructBX::Query::Schema::View
{
    std::string identifier;
    std::string name;
    std::vector<ViewColumn> columns;
    std::vector<ViewFilter> filters;
    std::vector<ViewSort> sorts;
};

struct StructBX::Query::Schema::Table
{
    std::string identifier;
    std::string name;
    std::string state;
    std::string public_form;
    std::string description;
    std::string id_column_display;
    std::string id_view_default;
    std::vector<Column> columns;
    std::vector<View> views;
};

struct StructBX::Query::Schema::Document
{
    // Bumped when the shape of the document changes in a way an older
    // installation cannot read. Unknown keys are ignored, missing ones take
    // the default of the destination table.
    std::string format_version = "1";
    std::string structbx_version;
    std::string exported_at;
    std::string database_identifier;
    std::string database_name;
    std::string database_description;
    std::vector<Table> tables;
};

class StructBX::Query::SchemaSerializer
{
    public:
        SchemaSerializer();

        bool Export_(const std::string& database_identifier);

        std::string get_error() const { return error_; }
        const Schema::Document& get_document() const { return document_; }
        Poco::JSON::Object::Ptr ToJson_() const;

        static const char* FormatVersion_() { return "1"; }

    private:
        Schema::Document document_;
        std::string error_;
};

#endif //STRUCTBX_QUERY_SCHEMASERIALIZER_H
