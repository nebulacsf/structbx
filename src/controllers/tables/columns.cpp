
#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <string>
#include <vector>

#include <Poco/JSON/Object.h>

#include "controllers/tables/columns.h"
#include "controllers/tables/column_types.h"
#include "controllers/tables/filters.h"
#include "tools/dvalue.h"
#include "core/error_codes.h"

using namespace StructBX::Controllers::Tables;

namespace
{
    // Removes the blanks around an option so "  Yes  " and "Yes" are the same
    // value and the stored labels stay clean.
    std::string TrimColumnOption_(const std::string& value)
    {
        const auto start = value.find_first_not_of(" \t");
        if(start == std::string::npos)
            return "";

        const auto end = value.find_last_not_of(" \t");
        return value.substr(start, end - start + 1);
    }

    // Splits the options sent by the client into the list of allowed values of
    // a simple-selection column. A label never contains a comma or a semicolon,
    // because both are separators, so the stored value stays unambiguous.
    std::vector<std::string> ParseColumnOptions_(const std::string& raw_options)
    {
        std::vector<std::string> options;
        std::string current = "";

        for(const char character : raw_options)
        {
            if(character == '\n' || character == '\r' || character == ',' || character == ';')
            {
                auto option = TrimColumnOption_(current);
                if(!option.empty())
                    options.push_back(option);

                current.clear();
                continue;
            }

            current.push_back(character);
        }

        auto last_option = TrimColumnOption_(current);
        if(!last_option.empty())
            options.push_back(last_option);

        return options;
    }

    // Reads the stored options of a column as the newline separated text the
    // client sends, so a request that omits them keeps the current list.
    std::string ReadColumnOptions_(const std::string& column_identifier)
    {
        StructBX::Functions::Action read_options("action_read_column_options");
        read_options.set_suppress_debug(true);
        read_options.set_sql_code(
            "SELECT value FROM tables_columns_options WHERE id_column = ? ORDER BY position ASC"
        );
        read_options.AddParameter_("id_column", column_identifier, false);
        if(!read_options.Work_())
            return "";

        std::string result = "";
        for(auto& row : *read_options.get_results())
        {
            auto value = row->ExtractField_("value");
            if(value->IsNull_())
                continue;

            if(!result.empty())
                result += "\n";

            result += value->ToString_();
        }

        return result;
    }

    // Replaces the stored options of a column: the whole list is rewritten so a
    // removed option disappears and the order is the one sent by the client.
    bool SaveColumnOptions_(const std::string& column_identifier, const std::vector<std::string>& options)
    {
        {
            StructBX::Functions::Action delete_options("action_delete_column_options");
            delete_options.set_suppress_debug(true);
            delete_options.set_sql_code("DELETE FROM tables_columns_options WHERE id_column = ?");
            delete_options.AddParameter_("id_column", column_identifier, false);
            if(!delete_options.Work_())
                return false;
        }

        int position = 1;
        for(const auto& option : options)
        {
            StructBX::Functions::Action insert_option("action_insert_column_option");
            insert_option.set_suppress_debug(true);
            insert_option.set_sql_code(
                "INSERT INTO tables_columns_options (id_column, value, position) VALUES (?, ?, ?)"
            );
            insert_option.AddParameter_("id_column", column_identifier, false);
            insert_option.AddParameter_("value", option, false);
            insert_option.AddParameter_("position", position, false);
            if(!insert_option.Work_())
                return false;

            position++;
        }

        return true;
    }

    // Escapes a literal so it can be quoted inside a single quoted SQL string:
    // option labels are written by the user, so they can contain quotes.
    std::string EscapeSqlLiteral_(const std::string& value)
    {
        std::string escaped = "";
        for(const char character : value)
        {
            if(character == '\\' || character == '\'')
                escaped.push_back(character);

            escaped.push_back(character);
        }

        return escaped;
    }

    // Reads a counter of a query without depending on the type the driver
    // reports. SUM() answers DECIMAL, which arrives as a float, and any other
    // aggregate of the future could arrive as text: a count is always a whole
    // number, so a float is truncated instead of throwing.
    long ReadCounter_(StructBX::Query::Row::Ptr row, const std::string& column_name)
    {
        if(!row)
            return 0;

        auto field = row->ExtractField_(column_name);
        if(!field || field->IsNull_())
            return 0;

        auto value = field->get_value();
        if(!value)
            return 0;

        switch(value->get_type())
        {
            case Tools::DValue::Type::kInteger:
                return value->Int_();
            case Tools::DValue::Type::kFloat:
                return static_cast<long>(value->Float_());
            case Tools::DValue::Type::kString:
                return std::strtol(value->ToString_().c_str(), nullptr, 10);
            default:
                return 0;
        }
    }

    // How a stored value becomes a value of the target type. The guard is the
    // single source of truth of the migration: a value that does not satisfy it
    // cannot be represented exactly by the new type, so it is cleared instead of
    // being silently truncated by MySQL.
    struct ColumnConversion_
    {
        // Boolean expression over the stored column that tells whether a value
        // survives the change. "1" means every value survives.
        std::string guard = "1";

        // Expression that produces the converted value of a row.
        std::string value = "";

        // A reference guard resolves an identifier instead of casting a value,
        // so the column always has to be copied through a temporary column: a
        // plain CHANGE COLUMN would keep the old text.
        bool resolves_reference = false;

        // The values are read with a format declared by the request instead of
        // the one the engine assumes, so a plain CHANGE COLUMN would let MySQL
        // parse the text its own way and ignore the chosen format.
        bool needs_explicit_copy = false;

        // Display column of the linked table. It is where a plain text value is
        // stored when the migration has to create the missing records.
        std::string display_column = "";

        // Table the reference points to, and the column that holds its labels.
        std::string link_to = "";

        // A missing record of the linked table can be created, so an unknown
        // text value becomes a new record instead of a cleared value.
        bool can_materialize = false;

        // Set when the conversion cannot be built at all.
        std::string error = "";
        std::string error_code = "";
    };

    // Identifier of the column a table shows as its display column, falling back
    // to its first column when the table has no display column set.
    std::string ResolveDisplayColumn_(const std::string& link_to)
    {
        if(link_to.empty())
            return "";

        StructBX::Functions::Action action("resolve_linked_display_column");
        action.set_suppress_debug(true);
        action.set_sql_code(
            "SELECT COALESCE(tc.identifier, "
            "  (SELECT identifier FROM tables_columns WHERE id_table = t.identifier AND deleted_at IS NULL LIMIT 1)) AS identifier "
            "FROM tables t "
            "LEFT JOIN tables_columns tc ON tc.identifier = t.id_column_display "
            "WHERE t.identifier = ?"
        );
        action.AddParameter_("link_to", link_to, false);
        if(!action.Work_() || action.get_results()->size() < 1)
            return "";

        auto identifier = action.get_results()->begin()->get()->ExtractField_("identifier");
        if(identifier->IsNull_())
            return "";

        return identifier->ToString_();
    }

    // Format of the stored text of a date column, as the user writes it. It is an
    // intent of the migration and not a property of the column, so it travels as
    // a request parameter instead of being stored as metadata. The engine writes
    // the result as YYYY-MM-DD whatever the chosen format is.
    const std::string kDateInputFormatIso = "yyyy-mm-dd";

    // One shape in which a stored value can be written: the structural pattern
    // that tells whether the value looks like that shape, and the format MySQL
    // needs to read it. Both are always used together, so a value is never parsed
    // with a format its pattern does not describe. A shape whose value cannot be
    // read with STR_TO_DATE, like a Unix epoch, declares its own expression over
    // the placeholder {value} instead of a format.
    struct DateParsingBranch_
    {
        std::string pattern = "";
        std::string format = "";
        std::string expression = "";
    };

    // Shapes a stored value may have for one chosen format, in the order the
    // migration tries them. The order is the tie breaker of the ambiguous
    // day/month pairs: the chosen format always wins over the ISO fallback, so
    // "05/03/2024" is read the way the user declared it. An empty list means the
    // format identifier is not supported.
    std::vector<DateParsingBranch_> BuildDateParsingBranches_(const std::string& date_input_format)
    {
        std::vector<DateParsingBranch_> branches;

        // Adds the three shapes of one day pattern: the day alone, the day with a
        // time and the day with a time and seconds. Every shape carries the format
        // that describes it exactly, because a value with fewer parts than the
        // format declares is only read by the servers that choose to be lenient.
        auto add_time_shapes = [&branches](const std::string& day_pattern, const std::string& day_format)
        {
            branches.push_back({day_pattern + "$", day_format});
            branches.push_back({day_pattern + " [0-9]{1,2}:[0-9]{2}$", day_format + " %H:%i"});
            branches.push_back({day_pattern + " [0-9]{1,2}:[0-9]{2}:[0-9]{2}$", day_format + " %H:%i:%s"});
        };

        // The chosen format, with a four digit and with a two digit year. A two
        // digit year can only mean the MySQL window 1970-2069 (%y). Every shape is
        // also accepted with a time, because a column that is being migrated to a
        // date or to a timestamp usually mixes both: a DATE target keeps the day
        // and a timestamp target keeps the time.
        if(date_input_format == "dd/mm/yyyy")
        {
            add_time_shapes("^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}", "%d/%m/%Y");
            add_time_shapes("^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}", "%d/%m/%y");
        }
        else if(date_input_format == "dd-mm-yyyy")
        {
            add_time_shapes("^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}", "%d-%m-%Y");
            add_time_shapes("^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}", "%d-%m-%y");
        }
        else if(date_input_format == "mm/dd/yyyy")
        {
            add_time_shapes("^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}", "%m/%d/%Y");
            add_time_shapes("^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}", "%m/%d/%y");
        }
        else if(date_input_format == "dd.mm.yyyy")
        {
            add_time_shapes("^[0-9]{1,2}[.][0-9]{1,2}[.][0-9]{4}", "%d.%m.%Y");
            add_time_shapes("^[0-9]{1,2}[.][0-9]{1,2}[.][0-9]{2}", "%d.%m.%y");
        }
        else if(date_input_format == "yyyy/mm/dd")
        {
            add_time_shapes("^[0-9]{4}/[0-9]{1,2}/[0-9]{1,2}", "%Y/%m/%d");
            add_time_shapes("^[0-9]{2}/[0-9]{1,2}/[0-9]{1,2}", "%y/%m/%d");
        }

        if(branches.empty() && date_input_format != kDateInputFormatIso)
            return branches;

        // The ISO shape is always accepted, because it is what the column holds
        // today: a row already written as YYYY-MM-DD is never a casualty of a
        // migration that chose another format. The ISO 8601 variants (a "T"
        // separator and a final "Z") are the shape many exports produce, so they
        // are accepted whatever the chosen format is.
        branches.push_back({"^[0-9]{4}-[0-9]{2}-[0-9]{2}$", "%Y-%m-%d"});
        branches.push_back({"^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}$", "%Y-%m-%d %H:%i"});
        branches.push_back({"^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}:[0-9]{2}$", "%Y-%m-%d %H:%i:%s"});

        // A trailing "Z" marks a UTC value. The stored DATETIME has no zone, so the
        // marker is only stripped: the digits are read exactly like the same value
        // without it.
        branches.push_back({"^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}[Zz]$", "%Y-%m-%d %H:%i"});
        branches.push_back({"^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}:[0-9]{2}[Zz]$", "%Y-%m-%d %H:%i:%s"});

        // A fractional second is truncated: DATETIME keeps whole seconds and the
        // date itself is not affected.
        branches.push_back({"^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}:[0-9]{2}[.][0-9]{1,6}$", "%Y-%m-%d %H:%i:%s"});

        // A Unix epoch cannot be read with STR_TO_DATE, so the branch declares the
        // expression that converts it. Ten digits are seconds and thirteen are
        // milliseconds; the patterns do not overlap, so a value only ever matches
        // one of them.
        branches.push_back({"^[0-9]{10}$", "", "FROM_UNIXTIME({value})"});
        branches.push_back({"^[0-9]{13}$", "", "FROM_UNIXTIME({value} DIV 1000)"});

        // A two digit ISO year only makes sense when ISO is the chosen format,
        // because another format already spent its two digit branch.
        if(date_input_format == kDateInputFormatIso)
        {
            branches.push_back({"^[0-9]{2}-[0-9]{2}-[0-9]{2}$", "%y-%m-%d"});
            branches.push_back({"^[0-9]{2}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}$", "%y-%m-%d %H:%i"});
            branches.push_back({"^[0-9]{2}-[0-9]{2}-[0-9]{2}[ T][0-9]{1,2}:[0-9]{2}:[0-9]{2}$", "%y-%m-%d %H:%i:%s"});
        }

        return branches;
    }

    // Guard of a date migration: every branch contributes its pattern and the
    // check that the pattern is a real date. A value that matches no branch, or
    // that matches one but is an impossible date like 31/02/2024, cannot become a
    // DATE and is cleared instead of being silently zeroed.
    std::string BuildDateGuard_(
        const std::string& as_text,
        const std::vector<DateParsingBranch_>& branches
    )
    {
        std::string guard = "";

        for(const auto& branch : branches)
        {
            if(!guard.empty())
                guard += " OR ";

            // A branch that declares its own expression is validated with it,
            // because the value it reads cannot be parsed by STR_TO_DATE.
            std::string value = "";
            if(!branch.expression.empty())
            {
                value = branch.expression;
                const std::string placeholder = "{value}";
                auto position = value.find(placeholder);
                while(position != std::string::npos)
                {
                    value.replace(position, placeholder.size(), as_text);
                    position = value.find(placeholder, position + as_text.size());
                }
            }
            else
            {
                value = "STR_TO_DATE(" + as_text + ", '" + branch.format + "')";
            }

            guard += "(" + as_text + " REGEXP '" + branch.pattern + "' AND " + value + " IS NOT NULL)";
        }

        return guard.empty() ? "0" : "(" + guard + ")";
    }

    // Value of a date migration: the first branch whose pattern matches produces
    // it, in the same order the guard uses, so the guard can never accept a row
    // that the value leaves empty. A DATE target keeps only the date part, which
    // is the most it can hold.
    std::string BuildDateValue_(
        const std::string& as_text,
        const std::vector<DateParsingBranch_>& branches,
        bool date_only
    )
    {
        std::string value = "COALESCE(";

        for(const auto& branch : branches)
        {
            // The expression of the branch wins over its format, so a branch that
            // reads an epoch produces the same value the guard validated.
            std::string branch_value = "";
            if(!branch.expression.empty())
            {
                branch_value = branch.expression;
                const std::string placeholder = "{value}";
                auto position = branch_value.find(placeholder);
                while(position != std::string::npos)
                {
                    branch_value.replace(position, placeholder.size(), as_text);
                    position = branch_value.find(placeholder, position + as_text.size());
                }
            }
            else
            {
                branch_value = "STR_TO_DATE(" + as_text + ", '" + branch.format + "')";
            }

            value += "CASE WHEN " + as_text + " REGEXP '" + branch.pattern + "' THEN ";
            value += date_only ? "DATE(" + branch_value + ")" : branch_value;
            value += " END, ";
        }

        // A value that matches no branch stays empty, exactly like the guard says.
        value += "NULL)";

        return value;
    }

    ColumnConversion_ BuildColumnConversion_(
        const std::string& column,
        const std::string& new_type,
        const std::string& multiple,
        const std::vector<std::string>& options,
        const std::string& database_id,
        const std::string& link_to,
        const std::string& date_input_format
    )
    {
        const std::string stored = "`" + column + "`";
        const std::string as_text = "CAST(" + stored + " AS CHAR)";

        ColumnConversion_ conversion;
        conversion.value = as_text;

        // The lossless targets keep every value: only the fixed length targets
        // need a length guard, because VARCHAR (500) cannot hold a longer value.
        if(new_type == ColumnType::Text)
        {
            conversion.guard = "CHAR_LENGTH(" + as_text + ") <= 500";
        }
        else if(new_type == ColumnType::LongText || new_type == ColumnType::File || new_type == ColumnType::Image)
        {
            // A TEXT column holds any stored value, so nothing is cleared.
            conversion.guard = "1";
        }
        else if(new_type == ColumnType::User || new_type == ColumnType::CurrentUser)
        {
            // A user column holds the identifier of a row of users, so a text
            // value is only kept when it names a real user, either by identifier
            // or by username. Anything else would render as an empty cell.
            conversion.resolves_reference = true;
            conversion.guard =
                "EXISTS (SELECT 1 FROM users us WHERE us.identifier = " + as_text +
                " OR us.username = " + as_text + ")";
            conversion.value =
                "COALESCE((SELECT MIN(us.identifier) FROM users us WHERE us.identifier = " + as_text + "), "
                "(SELECT MIN(us.identifier) FROM users us WHERE us.username = " + as_text + "))";
        }
        else if(new_type == ColumnType::IntNumber)
        {
            // Only an exact integer fits in an INT: "3.7" is cleared instead of
            // being truncated to 3. The range is checked before the cast so a
            // value outside the INT limits never lands in the column.
            conversion.guard =
                stored + " REGEXP '^[+-]?[0-9]{1,10}([.]0+)?$' "
                "AND CAST(" + stored + " AS SIGNED) BETWEEN -2147483648 AND 2147483647";
            conversion.value = "CAST(" + stored + " AS SIGNED)";
        }
        else if(new_type == ColumnType::DecimalNumber)
        {
            // DECIMAL (20, 5) holds up to 15 integer digits and 5 decimals, so a
            // value with more decimals would be rounded and one with more digits
            // would overflow.
            conversion.guard = stored + " REGEXP '^[+-]?[0-9]{1,15}([.][0-9]{1,5})?$'";
            conversion.value = "CAST(" + stored + " AS DECIMAL (20, 5))";
        }
        else if(new_type == ColumnType::Date)
        {
            // The stored text is read with the shapes of the chosen format, and a
            // stored datetime keeps its date part because that is the most a DATE
            // can hold. Anything that is not a valid date is a casualty instead of
            // a silently zeroed date.
            auto branches = BuildDateParsingBranches_(date_input_format);
            if(branches.empty())
            {
                conversion.error = "The date format of the stored values is not supported.";
                conversion.error_code = ERR_COL_DATE_FORMAT_INVALID;
                return conversion;
            }

            conversion.guard = BuildDateGuard_(as_text, branches);
            conversion.value = BuildDateValue_(as_text, branches, true);

            // MySQL would read the stored text with its own format and ignore the
            // chosen one, so every date target is copied through our expressions.
            conversion.needs_explicit_copy = true;
        }
        else if(new_type == ColumnType::Time)
        {
            conversion.guard = "(" + as_text + " REGEXP '^[0-9]{1,3}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?$') AND TIME(" + stored + ") IS NOT NULL";
            conversion.value = "TIME(" + stored + ")";
        }
        else if(new_type == ColumnType::Timestamp || new_type == ColumnType::CreatedDate || new_type == ColumnType::UpdatedDate)
        {
            // These types hold a date and a time, so the same shapes are read but
            // the time part is kept instead of being dropped. A timestamp column is
            // the editable counterpart of the created-date and updated-date ones:
            // only those two are filled by the engine.
            auto branches = BuildDateParsingBranches_(date_input_format);
            if(branches.empty())
            {
                conversion.error = "The date format of the stored values is not supported.";
                conversion.error_code = ERR_COL_DATE_FORMAT_INVALID;
                return conversion;
            }

            conversion.guard = BuildDateGuard_(as_text, branches);
            conversion.value = BuildDateValue_(as_text, branches, false);

            // MySQL cannot read an epoch nor a "T" separator, so the copy is always
            // done with our expressions instead of a plain CHANGE COLUMN.
            conversion.needs_explicit_copy = true;
        }
        else if(new_type == ColumnType::Selection)
        {
            // A selection column holds the identifier of a row of the linked
            // table. A plain text value is only kept when it already names a row
            // of that table, either by identifier or by its display value;
            // anything else would render as an empty cell.
            if(link_to.empty())
            {
                conversion.error = "The column must link to a table to hold references.";
                conversion.error_code = ERR_COL_LINK_TABLE_MISSING;
                return conversion;
            }

            conversion.link_to = link_to;
            conversion.display_column = ResolveDisplayColumn_(link_to);
            if(conversion.display_column.empty())
            {
                conversion.error = "The linked table has no column to show its records.";
                conversion.error_code = ERR_COL_LINK_NO_DISPLAY;
                return conversion;
            }

            const std::string linked = "`" + database_id + "`.`" + link_to + "`";
            const std::string display = "`" + conversion.display_column + "`";

            conversion.resolves_reference = true;
            conversion.can_materialize = true;
            conversion.guard =
                "EXISTS (SELECT 1 FROM " + linked + " lk WHERE lk.identifier = " + as_text +
                " OR lk." + display + " = " + as_text + ")";
            conversion.value =
                "COALESCE((SELECT MIN(lk.identifier) FROM " + linked + " lk WHERE lk.identifier = " + as_text + "), "
                "(SELECT MIN(lk.identifier) FROM " + linked + " lk WHERE lk." + display + " = " + as_text + "))";
        }
        else if(new_type == ColumnType::SimpleSelection)
        {
            if(multiple == "1")
            {
                // Several options are stored as a comma separated list in a TEXT
                // column, so any previous value fits and nothing is lost.
                conversion.guard = "1";
            }
            else if(!options.empty())
            {
                std::string option_list = "";
                for(std::size_t i = 0; i < options.size(); ++i)
                {
                    if(i > 0)
                        option_list += ",";

                    option_list += "'" + EscapeSqlLiteral_(options[i]) + "'";
                }

                // A column that holds one option cannot keep a value that is not
                // in the list, nor a comma separated list of several options.
                conversion.guard = as_text + " IN (" + option_list + ")";
            }
            else
            {
                conversion.guard = "CHAR_LENGTH(" + as_text + ") <= 500";
            }
        }

        return conversion;
    }
}

Columns::Columns(Tools::FunctionData& function_data) :
    FunctionData(function_data)
    ,struct_read_(function_data)
    ,struct_read_specific_(function_data)
    ,struct_add_(function_data)
    ,struct_modify_(function_data)
    ,struct_modify_position_(function_data)
    ,struct_modify_visible_(function_data)
    ,struct_delete_(function_data)
    ,struct_restore_(function_data)
    ,struct_purge_(function_data)
    ,struct_trash_(function_data)
{
    
}

Columns::Read::Read(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/columns/read
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.columns.read");

    // Action 1: Get table id
    auto action1 = function->AddAction_("read_columns_by_table");
    ReadColumnsByTable(action1);

    get_functions()->push_back(function);
}

void Columns::Read::ReadColumnsByTable(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "tc.identifier, tc.name, tc.required, tc.default_value, tc.description, tc.link_to, tc.column_type, tc.multiple, " \
            "t.identifier AS table_identifier " \
            ",(SELECT name FROM tables WHERE identifier = tc.link_to) AS link_to_table_name " \
            ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
                "FROM tables_columns_options o WHERE o.id_column = tc.identifier) AS options " \
            ",COALESCE(vc.position, tc.position) AS final_position " \
            ",COALESCE(vc.visible, 1) AS visible " \
        "FROM tables_columns tc " \
        "JOIN tables t ON t.identifier = tc.id_table " \
        "LEFT JOIN views_columns vc ON vc.id_column = tc.identifier AND vc.id_view = ? " \
        "WHERE " \
            "t.identifier = ? " \
            "AND tc.deleted_at IS NULL "
        "ORDER BY COALESCE(vc.position, tc.position) ASC"
    );
    action->AddParameter_("view-identifier", "", true);
    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Columns::ReadSpecific::ReadSpecific(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/columns/read/identifier
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/read/identifier", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.columns.read.identifier");

    auto action = function->AddAction_("read_column_by_identifier");
    ReadColumnByIdentifier(action);

    get_functions()->push_back(function);
}

void Columns::ReadSpecific::ReadColumnByIdentifier(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT " \
            "tc.identifier, tc.name, tc.required, tc.default_value, tc.description, tc.link_to, tc.column_type, tc.multiple, " \
            "t.identifier AS table_identifier " \
            ",(SELECT name FROM tables WHERE identifier = tc.link_to) AS link_to_table_name " \
            ",(SELECT GROUP_CONCAT(o.value ORDER BY o.position ASC SEPARATOR '\\n') " \
                "FROM tables_columns_options o WHERE o.id_column = tc.identifier) AS options " \
        "FROM tables_columns tc " \
        "JOIN tables t ON t.identifier = tc.id_table " \
        "WHERE " \
            "tc.identifier = ? AND t.identifier = ? " \
            "AND tc.deleted_at IS NULL"
    );
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Columns::Add::Add(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/tables/columns/add
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/add", HTTP::EnumMethods::kHTTP_POST, "endpoint.tables.columns.add");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Verify that the table exists
    auto action1 = function->AddAction_("verify_table_exists_for_column");
    VerifyTableExistsForColumn(action1);

    // Action: The visible name is unique among the live columns of the table
    auto action_name = function->AddAction_("verify_column_name_not_taken");
    VerifyColumnNameNotTaken(action_name);

    // Action 3: Save the column
    auto action2 = function->AddAction_("insert_column_metadata");
    InsertColumnMetadata(action2);

    // Action 4: Add the column in the table
    auto action4 = function->AddAction_("add_mysql_column");

    // Setup Custom Process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action1, action_name, action2, action4](StructBX::Functions::Function& self)
    {
        // If error, delete the column from the table
        auto delete_column_table = [](std::string column_id)
        {
            // Delete database from table
            StructBX::Functions::Action action("action_delete_column");
            action.set_sql_code("DELETE FROM tables_columns WHERE identifier = ?");
            action.AddParameter_("identifier", column_id, false);
            action.Work_();
        };

        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // Setup column variables. The column is validated before anything is
        // written, so an invalid definition never leaves a half created column.
        // The visible name is checked first, against the live columns of the
        // table: a homonym would make the two columns indistinguishable.
        self.IdentifyParameters_(action_name);
        if(!action_name->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_name->get_custom_error(), action_name->get_custom_error_code());
            return;
        }

        auto column_setup = ColumnSetup();
        auto variables = ColumnVariables();
        if(!column_setup.Setup(self, variables))
        {
            self.JSONResponse_(
                HTTP::Status::kHTTP_BAD_REQUEST,
                variables.error_message.empty() ? "The column definition is not valid." : variables.error_message,
                variables.error_code.empty() ? ERR_COL_DEFAULT_INCOMPATIBLE : variables.error_code
            );
            return;
        }

        // Set column identifier
        Tools::RandomGenerator rg;
        auto column_identifier = rg.GenerateAlphanumericID_(20);
        action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(column_identifier)), "identifier");
        action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(variables.multiple)), "multiple");
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        // Get table IDENTIFIER
        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Error nh39HIiJkd");
            return;
        }

        // Save the options of a simple-selection column: they live in the
        // metadata, so the column is usable right after it is created.
        if(!SaveColumnOptions_(column_identifier, variables.options))
        {
            delete_column_table(column_identifier);
            self.JSONResponse_(
                HTTP::Status::kHTTP_BAD_REQUEST,
                "The options of the column could not be saved.",
                ERR_COL_OPTIONS_INVALID
            );
            return;
        }

        // Action 4: Add the column in the table. The nullability comes from the
        // column setup: a required column is created as NOT NULL (#187).
        action4->set_sql_code(
            "ALTER TABLE `" + database_id + "`.`" + table_identifier->get()->ToString_() + "` " +
            "ADD `" + column_identifier + "` " + variables.column_type + " " +
            variables.required + " " + variables.default_value + " " + variables.on_update
        );
        if(!action4->Work_())
        {
            delete_column_table(column_identifier);
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action4->get_custom_error(), action4->get_custom_error_code());
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });

    get_functions()->push_back(function);
}

void Columns::Add::VerifyTableExistsForColumn(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT identifier FROM tables WHERE identifier = ?");
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The requested table does not exist.");
            self.set_custom_error_code(ERR_TBL_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Columns::Add::VerifyColumnNameNotTaken(StructBX::Functions::Action::Ptr action)
{
    // The visible name is unique inside its table and only among the live
    // columns: a column waiting in the trash does not reserve the name.
    action->set_final(false);
    action->set_sql_code(
        "SELECT identifier FROM tables_columns WHERE id_table = ? AND name = ? AND deleted_at IS NULL"
    );
    action->SetupCondition_("verify-column-name", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A column with this name already exists in this table.");
            self.set_custom_error_code(ERR_COL_NAME_TAKEN);
            return false;
        }

        return true;
    });

    action->AddParameter_("table-identifier", "", true);
    action->AddParameter_("name", "", true);
}

void Columns::Add::InsertColumnMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO tables_columns (identifier, name, position "
            ",required, default_value, description, column_type, link_to, id_table, multiple) "
        "SELECT ?,? "
            ",MAX(position) + 10 "
            ",?,?,?,?,?,id_table,? "
        "FROM tables_columns WHERE id_table = ? AND deleted_at IS NULL"
    );

    action->AddParameter_("identifier", "", false);
    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kString))
        {
            param->set_error("The name must be a text string.");
            return false;
        }
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("required", "", true)
    ->SetupCondition_("condition-required", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "1" || param->get_value()->ToString_() == "0")
        {
            return true;
        }
        else
        {
            param->set_error("The required value must be boolean.");
            return false;
        }
        return true;
    });
    action->AddParameter_("default_value", "", true);
    action->AddParameter_("description", "", true);
    action->AddParameter_("column_type", "", true)
    ->SetupCondition_("condition-column_type", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column type cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("link_to", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()), true)
    ->SetupCondition_("condition-link_to", Query::ConditionType::kWarning, [](Query::Parameter::Ptr param)
    {
        if(!param->get_value()->TypeIsIqual_(Tools::DValue::Type::kEmpty) && param->get_value()->ToString_() == "")
        {
            param->set_value(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()));
        }
        return true;
    });
    action->AddParameter_("multiple", "0", true)
    ->SetupCondition_("condition-multiple", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "1" || param->get_value()->ToString_() == "0")
        {
            return true;
        }

        param->set_error("The multiple value must be boolean.");
        return false;
    });
    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Columns::Modify::Modify(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function POST /api/tables/columns/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.columns.modify");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Get column info
    auto action1 = function->AddAction_("get_column_current_info");
    GetColumnCurrentInfo(action1);

    // Action: The visible name is unique among the live columns of the table
    auto action_name = function->AddAction_("verify_column_new_name");
    VerifyColumnNewName(action_name);

    // Action 2: Update the column
    auto action2 = function->AddAction_("update_column_metadata");
    UpdateColumnMetadata(action2);

    // Setup Custom Process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action1, action_name, action2](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_() || action1->get_results()->begin() == action1->get_results()->end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // The visible name must be free among the live columns of the table
        self.IdentifyParameters_(action_name);
        if(!action_name->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_name->get_custom_error(), action_name->get_custom_error_code());
            return;
        }

        // Get parameters
        auto table_identifier = self.GetParameter_("table-identifier");
        auto column_identifier = self.GetParameter_("identifier");
        if(table_identifier == self.get_parameters().end() || column_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Error KOBE4bH6qL");
            return;
        }

        // Get current column type, default value and multiple flag
        auto column_type = action1->get_results()->begin()->get()->ExtractField_("column_type");
        auto default_value = action1->get_results()->begin()->get()->ExtractField_("default_value");
        auto current_multiple_field = action1->get_results()->begin()->get()->ExtractField_("multiple");
        const std::string current_multiple = current_multiple_field->IsNull_() ? "0" : current_multiple_field->ToString_();

        // The linked table is part of the change: pointing a selection column to
        // another table keeps identifiers that belong to the previous one, so it
        // has to go through the same migration as a type change.
        auto current_link_field = action1->get_results()->begin()->get()->ExtractField_("link_to");
        const std::string current_link = current_link_field->IsNull_() ? "" : current_link_field->ToString_();

        // Get new column type and default value
        auto new_default_value = self.GetParameter_("default_value");
        auto new_column_type = self.GetParameter_("column_type");
        if(new_default_value == self.get_parameters().end() || new_column_type == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "8FP97U8fjCyb");
            return;
        }

        // The multiple flag only exists for the simple-selection type. A client
        // that does not send it keeps the stored value instead of resetting it.
        std::string new_multiple = current_multiple;
        auto new_multiple_param = self.GetParameter_("multiple");
        if(new_multiple_param != self.get_parameters().end())
        {
            auto multiple_value = new_multiple_param->get()->ToString_();
            if(multiple_value == "1" || multiple_value == "0")
                new_multiple = multiple_value;
        }
        action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_multiple)), "multiple");

        // The options of the column are rewritten with every modification; an
        // omitted list keeps the stored ones.
        auto options_param = self.GetParameter_("options");
        if(options_param == self.get_parameters().end())
        {
            self.get_parameters().push_back(
                Query::Parameter::Ptr(
                    new Query::Parameter(
                        "options",
                        StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue(ReadColumnOptions_(column_identifier->get()->ToString_()))),
                        false
                    )
                )
            );
        }

        // The format of the text a date column holds is an intent of the
        // migration and not a property of the column, so it travels as a request
        // parameter and it is never stored. It is validated here, before any DDL:
        // a shape the migration cannot read would clear every date of the column.
        std::string date_input_format = kDateInputFormatIso;
        auto date_format_param = self.GetParameter_("date_input_format");
        if(date_format_param != self.get_parameters().end())
        {
            std::string date_format_value = TrimColumnOption_(date_format_param->get()->ToString_());
            for(auto& character : date_format_value)
                character = static_cast<char>(std::tolower(static_cast<unsigned char>(character)));

            if(!date_format_value.empty())
                date_input_format = date_format_value;
        }
        if(BuildDateParsingBranches_(date_input_format).empty())
        {
            self.JSONResponse_(
                HTTP::Status::kHTTP_BAD_REQUEST,
                "The format of the stored dates is not supported.",
                ERR_COL_DATE_FORMAT_INVALID
            );
            return;
        }

        // A simple-selection column stores its own values, so it never links to
        // another table even when the request still carries a link.
        if(new_column_type->get()->ToString_() == ColumnType::SimpleSelection)
            action2->SetValueToParamater_(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()), "link_to");

        // The options are validated on every request, even when nothing else
        // changes, so an invalid list never reaches the metadata.
        auto options_setup = ColumnSetup();
        auto options_variables = ColumnVariables();
        if(
            new_column_type->get()->ToString_() == ColumnType::SimpleSelection
            && !options_setup.Setup(self, options_variables)
        )
        {
            self.JSONResponse_(
                HTTP::Status::kHTTP_BAD_REQUEST,
                options_variables.error_message.empty() ? "The column options are not valid." : options_variables.error_message,
                options_variables.error_code.empty() ? ERR_COL_OPTIONS_INVALID : options_variables.error_code
            );
            return;
        }

        // Number of values cleared by a type change, reported to the client so
        // the real cost of the change is visible instead of a generic warning.
        long lost_values = 0;

        // Number of records added to the linked table, reported to the client
        // because the change created rows outside this table.
        long created_records = 0;

        // The linked table sent by the client, or the stored one when the request
        // does not carry a link (a simple selection never has one).
        auto new_link_param = self.GetParameter_("link_to");
        std::string new_link = current_link;
        if(new_column_type->get()->ToString_() == ColumnType::SimpleSelection)
            new_link = "";
        else if(new_link_param != self.get_parameters().end()
            && !new_link_param->get()->get_value()->TypeIsIqual_(Tools::DValue::Type::kEmpty))
            new_link = new_link_param->get()->ToString_();

        // if column type, default value, multiple flag or linked table changes,
        // alter table
        if(
            column_type->ToString_() != new_column_type->get()->ToString_()
            || default_value->ToString_() != new_default_value->get()->ToString_()
            || current_multiple != new_multiple
            || current_link != new_link
        )
        {
            // Setup column variables
            auto column_setup = ColumnSetup();
            auto variables = ColumnVariables();
            if(!column_setup.Setup(self, variables))
            {
                self.JSONResponse_(
                    HTTP::Status::kHTTP_BAD_REQUEST,
                    variables.error_message.empty() ? "The default value is not compatible with the column type." : variables.error_message,
                    variables.error_code.empty() ? ERR_COL_DEFAULT_INCOMPATIBLE : variables.error_code
                );
                return;
            }
            std::string column = column_identifier->get()->ToString_();
            std::string table_id = table_identifier->get()->ToString_();

            // Case 1: Only default value changed — use ALTER COLUMN SET DEFAULT.
            // A change of the multiple flag alters the physical type, so it is
            // handled as a type change.
            if(
                column_type->ToString_() == new_column_type->get()->ToString_()
                && current_multiple == new_multiple
            )
            {
                auto action_alter_default = self.AddAction_("action_alter_default");
                std::string default_clause;
                if(!variables.default_option.empty())
                {
                    // The default of a simple-selection column is a label, so it
                    // needs the same quoting the column creation uses.
                    default_clause = "SET DEFAULT '" + variables.default_option + "'";
                }
                else if(new_default_value->get()->ToString_() != "")
                {
                    default_clause = "SET DEFAULT " + new_default_value->get()->ToString_();
                }
                else
                {
                    default_clause = "DROP DEFAULT";
                }
                action_alter_default->set_sql_code(
                    "ALTER TABLE `" + database_id + "`.`" + table_id + "` " +
                    "ALTER COLUMN `" + column + "` " + default_clause
                );
                if(!action_alter_default->Work_())
                {
                    self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_alter_default->get_custom_error(), action_alter_default->get_custom_error_code());
                    return;
                }
            }
            else
            {
                // Case 2: Column type changed. A single guarded expression
                // decides, row by row, which stored values survive the change, so
                // the preview and the migration can never disagree.
                const std::string new_type = new_column_type->get()->ToString_();
                const std::string stored = "`" + column + "`";
                const std::string as_text = "CAST(" + stored + " AS CHAR)";
                auto conversion = BuildColumnConversion_(
                    column, new_type, new_multiple, options_variables.options, database_id, new_link, date_input_format
                );
                if(!conversion.error.empty())
                {
                    self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, conversion.error, conversion.error_code);
                    return;
                }

                // Creating the missing records is an intent of the user, not a
                // consequence of the type change: without it an unknown value is
                // cleared instead of turning into a record.
                auto create_intent_param = self.GetParameter_("create_records");
                if(create_intent_param == self.get_parameters().end()
                    || create_intent_param->get()->ToString_() != "1")
                    conversion.can_materialize = false;

                // A value that does not name a record yet can become one: when
                // the migration may create the missing records, only a blank, an
                // oversized or an identifier shaped value stays a casualty. An
                // identifier shaped value is what a re-pointed column holds, and
                // turning it into a label would create meaningless records.
                std::string creatable = "0";
                if(conversion.can_materialize)
                {
                    creatable =
                        "(" + as_text + " <> '' AND CHAR_LENGTH(" + as_text + ") <= 500 "
                        "AND NOT (" + as_text + " REGEXP '^[A-Za-z0-9]{20}$'))";
                }

                // Pre-flight: how many rows exist, how many of their values
                // cannot be represented by the new type, how many already name a
                // record and how many need a new one. A NULL is not a casualty,
                // it is already empty and it stays empty.
                // SUM() answers DECIMAL, so the aggregate is cast to SIGNED to
                // arrive as a plain integer: a DECIMAL has no exact counterpart
                // in the value reader and would be rejected as a casualty count.
                auto action_preflight = self.AddAction_("count_incompatible_values");
                action_preflight->set_suppress_debug(true);
                action_preflight->set_sql_code(
                    std::string("SELECT COUNT(1) AS total_rows, ") +
                    "CAST(COALESCE(SUM(CASE WHEN " + stored + " IS NOT NULL AND NOT (" + conversion.guard + ") AND NOT " + creatable + " THEN 1 ELSE 0 END), 0) AS SIGNED) AS incompatible_rows, " +
                    "COUNT(DISTINCT CASE WHEN " + stored + " IS NOT NULL AND (" + conversion.guard + ") THEN " + as_text + " END) AS values_to_link, " +
                    "COUNT(DISTINCT CASE WHEN " + stored + " IS NOT NULL AND NOT (" + conversion.guard + ") AND " + creatable + " THEN " + as_text + " END) AS values_to_create " +
                    "FROM `" + database_id + "`.`" + table_id + "`"
                );
                if(!action_preflight->Work_())
                {
                    self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to verify the existing data of the column.", ERR_ACTION_FAILED);
                    return;
                }

                long total_rows = 0;
                long incompatible_rows = 0;
                long values_to_link = 0;
                long values_to_create = 0;
                if(!action_preflight->get_results()->empty())
                {
                    auto preflight_row = action_preflight->get_results()->front();
                    total_rows = ReadCounter_(preflight_row, "total_rows");
                    incompatible_rows = ReadCounter_(preflight_row, "incompatible_rows");
                    values_to_link = ReadCounter_(preflight_row, "values_to_link");
                    values_to_create = ReadCounter_(preflight_row, "values_to_create");
                }

                // Check if user confirmed data loss
                auto confirm_loss_param = self.GetParameter_("confirm_data_loss");
                bool confirm_loss = false;
                if(confirm_loss_param != self.get_parameters().end())
                {
                    auto val = confirm_loss_param->get()->ToString_();
                    confirm_loss = (val == "1" || val == "true");
                }

                // Creating the missing records is a different operation than
                // clearing values, so it has its own confirmation: it writes rows
                // into another table instead of discarding data.
                auto confirm_create_param = self.GetParameter_("confirm_create_records");
                bool confirm_create = false;
                if(confirm_create_param != self.get_parameters().end())
                {
                    auto val = confirm_create_param->get()->ToString_();
                    confirm_create = (val == "1" || val == "true");
                }

                if(values_to_create > 0 && !confirm_create)
                {
                    auto json_result = JSON::Object::Ptr(new JSON::Object());
                    json_result->set("values_to_create", static_cast<int>(values_to_create));
                    json_result->set("values_to_link", static_cast<int>(values_to_link));
                    json_result->set("total_rows", static_cast<int>(total_rows));
                    self.CompoundFillResponse_(
                        HTTP::Status::kHTTP_BAD_REQUEST,
                        json_result,
                        "The change would create " + std::to_string(values_to_create) +
                        " records in the linked table. Set confirm_create_records=true to proceed.",
                        ERR_COL_CREATE_RECORDS_CONFIRM
                    );
                    return;
                }

                // A required column cannot absorb casualties: the cleared values
                // would violate NOT NULL, so the setup is refused before any DDL.
                if(variables.required == "NOT NULL" && incompatible_rows > 0)
                {
                    auto json_result = JSON::Object::Ptr(new JSON::Object());
                    json_result->set("incompatible_rows", static_cast<int>(incompatible_rows));
                    json_result->set("total_rows", static_cast<int>(total_rows));
                    self.CompoundFillResponse_(
                        HTTP::Status::kHTTP_BAD_REQUEST,
                        json_result,
                        "The column cannot be required because " + std::to_string(incompatible_rows) +
                        " of " + std::to_string(total_rows) + " values cannot be converted to the new type. Choose a nullable column or fix those values first.",
                        ERR_COL_REQUIRED_WOULD_LOSE_DATA
                    );
                    return;
                }

                if(incompatible_rows > 0 && !confirm_loss)
                {
                    // The exact number of casualties travels with the error, so
                    // the confirmation dialog shows the real cost of the change
                    // instead of a generic warning.
                    auto json_result = JSON::Object::Ptr(new JSON::Object());
                    json_result->set("incompatible_rows", static_cast<int>(incompatible_rows));
                    json_result->set("total_rows", static_cast<int>(total_rows));
                    self.CompoundFillResponse_(
                        HTTP::Status::kHTTP_BAD_REQUEST,
                        json_result,
                        "Changing the column type would clear " + std::to_string(incompatible_rows) +
                        " of " + std::to_string(total_rows) + " existing values. Set confirm_data_loss=true to proceed.",
                        ERR_COL_TYPE_CHANGE_DATA_LOSS
                    );
                    return;
                }

                // A required column cannot be created while the table already
                // stores NULLs in it: MySQL would answer with an opaque error
                // instead of explaining what has to be fixed (#187).
                if(variables.required == "NOT NULL")
                {
                    auto null_count = self.AddAction_("count_nulls_for_required_column");
                    null_count->set_suppress_debug(true);
                    null_count->set_sql_code(
                        "SELECT COUNT(1) AS cnt FROM `" + database_id + "`.`" + table_id + "` " +
                        "WHERE `" + column + "` IS NULL"
                    );
                    if(!null_count->Work_())
                    {
                        self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to verify the existing data of the column.", ERR_ACTION_FAILED);
                        return;
                    }

                    if(
                        !null_count->get_results()->empty()
                        && ReadCounter_(null_count->get_results()->front(), "cnt") > 0
                    )
                    {
                        self.JSONResponse_(
                            HTTP::Status::kHTTP_BAD_REQUEST,
                            "The column cannot be required because it already contains empty values. Fill them before changing it.",
                            ERR_COL_REQUIRED_HAS_NULLS
                        );
                        return;
                    }
                }

                // Records of the linked table created by this migration. Anything
                // that fails later deletes exactly these, never a record matched
                // by its label, so the rollback cannot touch foreign data.
                std::vector<std::string> created_identifiers;
                auto rollback_created_records = [&self, &created_identifiers, &new_link]()
                {
                    const std::size_t batch = 200;
                    for(std::size_t start = 0; start < created_identifiers.size(); start += batch)
                    {
                        std::string id_list;
                        const std::size_t end = std::min(start + batch, created_identifiers.size());
                        for(std::size_t i = start; i < end; ++i)
                        {
                            if(i > start)
                                id_list += ",";

                            id_list += "'" + created_identifiers[i] + "'";
                        }

                        auto cleanup = self.AddAction_("rollback_created_records");
                        cleanup->set_suppress_debug(true);
                        cleanup->set_sql_code("DELETE FROM " + new_link + " WHERE identifier IN (" + id_list + ")");
                        cleanup->Work_();
                    }
                };

                // A reference column cannot be filled by a plain CHANGE COLUMN,
                // because the stored text has to be resolved to an identifier. It
                // always goes through the temporary column, even when every value
                // already names a record. A date read with a declared format needs
                // the same treatment, because MySQL would parse the text with its
                // own format and ignore the chosen one.
                const bool needs_migration =
                    incompatible_rows > 0 || conversion.resolves_reference || conversion.needs_explicit_copy;

                if(!needs_migration)
                {
                    // Every stored value satisfies the guard, so the single atomic
                    // CHANGE COLUMN cannot hit a conversion error under strict mode
                    // and it needs no confirmation at all. This path is only reached
                    // when the engine already reads the text the way it is stored.
                    auto action_alter_table = self.AddAction_("action_alter_table");
                    action_alter_table->set_sql_code(
                        "ALTER TABLE `" + database_id + "`.`" + table_id + "` " +
                        "CHANGE COLUMN `" + column + "` `" + column + "` " +
                        variables.column_type + " " + variables.required +
                        " " + variables.default_value + " " + variables.on_update
                    );
                    if(!action_alter_table->Work_())
                    {
                        self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_alter_table->get_custom_error(), action_alter_table->get_custom_error_code());
                        return;
                    }
                }
                else
                {
                    // Confirmed data loss: the values are copied into a temporary
                    // column of the new type and the column is swapped in one
                    // atomic ALTER, so the change never fails and a compatible
                    // value is never truncated by the server (#183).
                    const std::string temp_column = column + "_tmp";
                    const std::string alter_prefix =
                        "ALTER TABLE `" + database_id + "`.`" + table_id + "` ";

                    // A leftover temp column of an interrupted attempt would make
                    // the ADD fail, so it is removed first. The failure is ignored
                    // because the column usually does not exist yet.
                    auto action_drop_leftover = self.AddAction_("drop_leftover_type_change_column");
                    action_drop_leftover->set_suppress_debug(true);
                    action_drop_leftover->set_sql_code(
                        alter_prefix + "DROP COLUMN `" + temp_column + "`"
                    );
                    action_drop_leftover->Work_();

                    // The temporary column is always nullable and has no default,
                    // so the copy below can never violate the target definition.
                    auto action_add_temp = self.AddAction_("add_type_change_column");
                    action_add_temp->set_suppress_debug(true);
                    action_add_temp->set_sql_code(
                        alter_prefix + "ADD COLUMN `" + temp_column + "` " +
                        variables.column_type + " NULL DEFAULT NULL"
                    );
                    if(!action_add_temp->Work_())
                    {
                        self.JSONResponse_(
                            HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                            "The temporary column needed by the type change could not be created.",
                            ERR_COL_TYPE_MIGRATION_FAIL
                        );
                        return;
                    }

                    // A text value that does not name any record of the linked
                    // table becomes a new record, so the column points at it
                    // instead of losing the value. The records are created before
                    // the copy, so the guard below resolves them like any other.
                    if(conversion.can_materialize && values_to_create > 0)
                    {
                        const std::string linked_table = "`" + database_id + "`.`" + new_link + "`";
                        const std::string display = "`" + conversion.display_column + "`";

                        auto action_pending = self.AddAction_("read_values_to_create");
                        action_pending->set_suppress_debug(true);
                        action_pending->set_sql_code(
                            "SELECT DISTINCT " + as_text + " AS value FROM `" + database_id + "`.`" + table_id + "` " +
                            "WHERE " + stored + " IS NOT NULL AND NOT (" + conversion.guard + ") AND " + creatable
                        );
                        if(!action_pending->Work_())
                        {
                            auto action_rollback = self.AddAction_("rollback_type_change_column");
                            action_rollback->set_suppress_debug(true);
                            action_rollback->set_sql_code(alter_prefix + "DROP COLUMN `" + temp_column + "`");
                            action_rollback->Work_();

                            self.JSONResponse_(
                                HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                                "The values of the column could not be read to create the missing records.",
                                ERR_COL_CREATE_RECORDS_FAIL
                            );
                            return;
                        }

                        std::vector<std::string> pending_values;
                        for(auto& row : *action_pending->get_results())
                        {
                            auto value = row->ExtractField_("value");
                            if(value && !value->IsNull_())
                                pending_values.push_back(value->ToString_());
                        }

                        // Batched insert: one statement per couple of hundred
                        // records instead of one round trip per value.
                        Tools::RandomGenerator generator;
                        const std::size_t batch_size = 200;
                        bool insert_failed = false;
                        for(std::size_t start = 0; start < pending_values.size() && !insert_failed; start += batch_size)
                        {
                            std::string values_sql = "";
                            const std::size_t end = std::min(start + batch_size, pending_values.size());
                            for(std::size_t i = start; i < end; ++i)
                            {
                                auto identifier = generator.GenerateAlphanumericID_(20);
                                created_identifiers.push_back(identifier);

                                if(!values_sql.empty())
                                    values_sql += ",";

                                values_sql += "('" + identifier + "','" + EscapeSqlLiteral_(pending_values[i]) + "')";
                            }

                            auto action_insert = self.AddAction_("create_records_for_type_change");
                            action_insert->set_suppress_debug(true);
                            action_insert->set_sql_code(
                                "INSERT INTO " + linked_table + " (identifier, " + display + ") VALUES " + values_sql
                            );
                            if(!action_insert->Work_())
                                insert_failed = true;
                        }

                        if(insert_failed)
                        {
                            auto action_rollback = self.AddAction_("rollback_type_change_column");
                            action_rollback->set_suppress_debug(true);
                            action_rollback->set_sql_code(alter_prefix + "DROP COLUMN `" + temp_column + "`");
                            action_rollback->Work_();

                            rollback_created_records();

                            self.JSONResponse_(
                                HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                                "The records needed by the linked column could not be created. Nothing was changed.",
                                ERR_COL_CREATE_RECORDS_FAIL
                            );
                            return;
                        }

                        created_records = static_cast<long>(created_identifiers.size());
                    }

                    // Copy every value through the same guarded expression used by
                    // the preview: a value that cannot be represented exactly is
                    // left NULL instead of being truncated.
                    auto action_copy_values = self.AddAction_("copy_values_for_type_change");
                    action_copy_values->set_suppress_debug(true);
                    action_copy_values->set_sql_code(
                        "UPDATE `" + database_id + "`.`" + table_id + "` " +
                        "SET `" + temp_column + "` = CASE WHEN " + stored + " IS NOT NULL " +
                        "AND (" + conversion.guard + ") THEN " + conversion.value + " ELSE NULL END"
                    );
                    if(!action_copy_values->Work_())
                    {
                        auto action_rollback = self.AddAction_("rollback_type_change_column");
                        action_rollback->set_suppress_debug(true);
                        action_rollback->set_sql_code(alter_prefix + "DROP COLUMN `" + temp_column + "`");
                        action_rollback->Work_();
                        rollback_created_records();

                        self.JSONResponse_(
                            HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                            "The column type could not be changed. The original data was kept.",
                            ERR_COL_TYPE_MIGRATION_FAIL
                        );
                        return;
                    }

                    // Real casualty count, so the client reports what was actually
                    // cleared instead of what the pre-flight estimated.
                    auto action_count_lost = self.AddAction_("count_lost_values_for_type_change");
                    action_count_lost->set_suppress_debug(true);
                    action_count_lost->set_sql_code(
                        "SELECT COUNT(1) AS cnt FROM `" + database_id + "`.`" + table_id + "` " +
                        "WHERE `" + temp_column + "` IS NULL AND " + stored + " IS NOT NULL"
                    );
                    if(action_count_lost->Work_() && !action_count_lost->get_results()->empty())
                        lost_values = ReadCounter_(action_count_lost->get_results()->front(), "cnt");

                    // One statement for the swap: there is no window in which the
                    // column does not exist, and the identifier is preserved so
                    // views, forms and filters keep pointing at it.
                    auto action_swap_column = self.AddAction_("swap_type_change_column");
                    action_swap_column->set_sql_code(
                        alter_prefix + "DROP COLUMN `" + column + "`, " +
                        "CHANGE COLUMN `" + temp_column + "` `" + column + "` " +
                        variables.column_type + " " + variables.required +
                        " " + variables.default_value + " " + variables.on_update
                    );
                    if(!action_swap_column->Work_())
                    {
                        auto action_rollback = self.AddAction_("rollback_type_change_column");
                        action_rollback->set_suppress_debug(true);
                        action_rollback->set_sql_code(alter_prefix + "DROP COLUMN `" + temp_column + "`");
                        action_rollback->Work_();
                        rollback_created_records();

                        self.JSONResponse_(
                            HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR,
                            "The column type could not be changed. The original data was kept.",
                            ERR_COL_TYPE_MIGRATION_FAIL
                        );
                        return;
                    }
                }

                // Deactivate filters with operators invalid for the new column type
                {
                    auto new_type_str = new_column_type->get()->ToString_();
                    auto valid_ops_it = filters_ops_by_column_type.find(new_type_str);
                    if(valid_ops_it != filters_ops_by_column_type.end())
                    {
                        auto action_get_filters = self.AddAction_("get_filters_for_type_check");
                        action_get_filters->set_suppress_debug(true);
                        action_get_filters->set_sql_code(
                            "SELECT identifier, op FROM views_filters WHERE id_column = ?"
                        );
                        action_get_filters->AddParameter_("column_id", column_identifier->get()->ToString_(), false);

                        if(action_get_filters->Work_() && action_get_filters->get_results()->size() > 0)
                        {
                            std::vector<std::string> invalid_ids;
                            for(auto& row : *action_get_filters->get_results())
                            {
                                auto filter_id = row->ExtractField_("identifier");
                                auto filter_op = row->ExtractField_("op");
                                if(filter_id->IsNull_() || filter_op->IsNull_())
                                    continue;

                                if(valid_ops_it->second.find(filter_op->ToString_()) == valid_ops_it->second.end())
                                {
                                    invalid_ids.push_back(filter_id->ToString_());
                                }
                            }

                            if(!invalid_ids.empty())
                            {
                                std::string id_list;
                                for(size_t i = 0; i < invalid_ids.size(); ++i)
                                {
                                    if(i > 0) id_list += ",";
                                    id_list += "'" + invalid_ids[i] + "'";
                                }
                                auto action_deactivate = self.AddAction_("deactivate_invalid_filters");
                                action_deactivate->set_suppress_debug(true);
                                action_deactivate->set_sql_code(
                                    "UPDATE views_filters SET is_active = 0 WHERE identifier IN (" + id_list + ")"
                                );
                                action_deactivate->Work_();
                            }
                        }
                    }
                }
            }
        }
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        // The stored options always follow the type: a simple-selection column
        // keeps its own list and any other type drops the ones it had.
        if(!SaveColumnOptions_(column_identifier->get()->ToString_(), options_variables.options))
        {
            self.JSONResponse_(
                HTTP::Status::kHTTP_BAD_REQUEST,
                "The options of the column could not be saved.",
                ERR_COL_OPTIONS_INVALID
            );
            return;
        }

        // The migration reports what it did outside the column: the values it
        // had to clear and the records it added to the linked table.
        if(lost_values > 0 || created_records > 0)
        {
            auto json_result = JSON::Object::Ptr(new JSON::Object());
            json_result->set("lost_values", static_cast<int>(lost_values));
            json_result->set("created_records", static_cast<int>(created_records));
            self.CompoundFillResponse_(HTTP::Status::kHTTP_OK, json_result, "OK.");
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });

    get_functions()->push_back(function);
}

void Columns::Modify::GetColumnCurrentInfo(StructBX::Functions::Action::Ptr action)
{
    action->set_final(false);
    action->set_sql_code("SELECT * FROM tables_columns WHERE identifier = ?");
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() < 1)
        {
            self.set_custom_error("The requested column does not exist.");
            self.set_custom_error_code(ERR_COL_NOT_FOUND);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Columns::Modify::VerifyColumnNewName(StructBX::Functions::Action::Ptr action)
{
    // Same rule as the add: the name is unique among the live columns of the
    // table, and the column being modified does not collide with itself.
    action->set_final(false);
    action->set_sql_code(
        "SELECT identifier FROM tables_columns " \
        "WHERE id_table = ? AND name = ? AND identifier != ? AND deleted_at IS NULL"
    );
    action->SetupCondition_("verify-column-name", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A column with this name already exists in this table.");
            self.set_custom_error_code(ERR_COL_NAME_TAKEN);
            return false;
        }

        return true;
    });

    action->AddParameter_("table-identifier", "", true);
    action->AddParameter_("name", "", true);
    action->AddParameter_("identifier", "", true);
}

void Columns::Modify::UpdateColumnMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE tables_columns SET " \
            "name = ?, required = ? " \
            ",default_value = ?, description = ?, column_type = ?, link_to = ?, multiple = ? " \
        "WHERE identifier = ? AND id_table = ?"
    );

    action->AddParameter_("name", "", true)
    ->SetupCondition_("condition-name", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(!param->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kString))
        {
            param->set_error("The name must be a text string.");
            return false;
        }
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The name cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("required", "", true)
    ->SetupCondition_("condition-required", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "1" || param->get_value()->ToString_() == "0")
        {
            return true;
        }
        else
        {
            param->set_error("The required value must be boolean.");
            return false;
        }
        return true;
    });
    action->AddParameter_("default_value", "", true);
    action->AddParameter_("description", "", true);
    action->AddParameter_("column_type", "", true)
    ->SetupCondition_("condition-column_type", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column type cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("link_to", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()), true)
    ->SetupCondition_("condition-link_to", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_value(StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()));
        }
        return true;
    });
    action->AddParameter_("multiple", "0", true)
    ->SetupCondition_("condition-multiple", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "1" || param->get_value()->ToString_() == "0")
        {
            return true;
        }

        param->set_error("The multiple value must be boolean.");
        return false;
    });
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}
Columns::ModifyPosition::ModifyPosition(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/columns/position/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/position/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.columns.position.modify");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Get new position
    auto action1 = function->AddAction_("calculate_new_column_position");
    CalculateNewColumnPosition(action1);

    // Action 2: Modify position
    auto action2 = function->AddAction_("update_column_position");
    UpdateColumnPosition(action2);

    // Action: Insert column override
    auto insert_column_override = function->AddAction_("insert_column_override");
    InsertColumnOverride(insert_column_override);

    // Setup Custom Process
    function->SetupCustomProcess_([action1, action2, insert_column_override](StructBX::Functions::Function& self)
    {
        // Get columnPrev and columnNext parameters
        auto column_prev_param = self.GetParameter_("columnPrev");
        auto column_next_param = self.GetParameter_("columnNext");
        
        // Validate that both parameters are not null at the same time
        if(column_prev_param == self.get_parameters().end() && 
           column_next_param == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, 
                              "Error: Both columnPrev and columnNext cannot be null");
            return;
        }

        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // Get new position
        auto new_position = action1->get_results()->First_();
        if(new_position->IsNull_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Could not move the column position.");
            return;
        }

        // Calculate new_position_float based on the parameters
        float new_position_float = 0.0;
        
        if(column_prev_param == self.get_parameters().end())
        {
            // columnNext is null, use /2 logic
            new_position_float = new_position->Float_() / 2.0;
            action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_position_float)), "position");
            insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_position_float)), "position");
        }
        else if(column_next_param == self.get_parameters().end())
        {
            // columnPrev is null, use +5 logic
            new_position_float = new_position->Float_() + 5.0;
            action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_position_float)), "position");
            insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_position_float)), "position");
        }
        else
        {
            action2->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_position->ToString_())), "position");
            insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(new_position->ToString_())), "position");
        }

        auto column_identifier = self.GetParameter_("identifier");
        auto view_identifier = self.GetParameter_("view-identifier");
        if(column_identifier == self.get_parameters().end() || view_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "There is empty parameters.");
            return;
        }
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(column_identifier->get()->ToString_())), "identifier2");
        insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(view_identifier->get()->ToString_())), "view-identifier2");
        if(!insert_column_override->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, insert_column_override->get_custom_error(), insert_column_override->get_custom_error_code());
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");

    });
    get_functions()->push_back(function);
}

void Columns::ModifyPosition::CalculateNewColumnPosition(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT AVG(COALESCE(vc2.position, vc.position)) "
        "FROM tables_columns vc "
        "LEFT JOIN views_columns vc2 ON vc2.id_column = vc.identifier AND vc2.id_view = ? "
        "WHERE vc.identifier IN (?, ?) "
    );

    action->AddParameter_("view-identifier", "", true);
    action->AddParameter_("columnPrev", "", true);
    action->AddParameter_("columnNext", "", true);
}

void Columns::ModifyPosition::UpdateColumnPosition(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE views_columns "
        "SET position = ? "
        "WHERE id_column = ? AND id_view = ? "
    );

    action->AddParameter_("position", "", false);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("view-identifier", "", true);
}

void Columns::ModifyPosition::InsertColumnOverride(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO views_columns (id_view, id_column, position, visible) "
        "SELECT ?, ?, ?, NULL "
        "WHERE NOT EXISTS ("
        "   SELECT 1 FROM views_columns "
        "   WHERE id_view = ? AND id_column = ?)"
    );

    action->AddParameter_("view-identifier", "", true);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("position", "", false);
    action->AddParameter_("view-identifier2", "", true);
    action->AddParameter_("identifier2", "", true);
}

Columns::ModifyVisible::ModifyVisible(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/columns/visible/modify
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/visible/modify", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.columns.visible.modify");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 1: Set visible
    auto action1 = function->AddAction_("toggle_column_visibility");
    ToggleColumnVisibility(action1);

    // Action: Insert column override
    auto insert_column_override = function->AddAction_("insert_column_override");
    InsertColumnOverride(insert_column_override);

    // Setup Custom Process
    function->SetupCustomProcess_([action1, insert_column_override](StructBX::Functions::Function& self)
    {
        // Execute actions
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        auto column_identifier = self.GetParameter_("identifier");
        auto view_identifier = self.GetParameter_("view-identifier");
        if(column_identifier == self.get_parameters().end() || view_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "There is empty parameters.");
            return;
        }
        insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(column_identifier->get()->ToString_())), "identifier2");
        insert_column_override->SetValueToParamater_(Tools::DValue::Ptr(new Tools::DValue(view_identifier->get()->ToString_())), "view-identifier2");
        if(!insert_column_override->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, insert_column_override->get_custom_error(), insert_column_override->get_custom_error_code());
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "OK.");
    });
    
    get_functions()->push_back(function);
}

void Columns::ModifyVisible::ToggleColumnVisibility(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE views_columns "
        "SET visible = ? "
        "WHERE id_column = ? AND id_view = ? "
    );

    action->AddParameter_("visible", "", true)
    ->SetupCondition_("condition-visible", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The visible parameter cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("view-identifier", "", true)
    ->SetupCondition_("condition-view-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The view identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Columns::ModifyVisible::InsertColumnOverride(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "INSERT INTO views_columns (id_view, id_column, visible, position) "
        "SELECT ?, ?, ?, NULL "
        "WHERE NOT EXISTS ("
        "   SELECT 1 FROM views_columns "
        "   WHERE id_view = ? AND id_column = ?)"
    );

    action->AddParameter_("view-identifier", "", true);
    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
    action->AddParameter_("visible", "", true);
    action->AddParameter_("view-identifier2", "", true);
    action->AddParameter_("identifier2", "", true);
}

Columns::Delete::Delete(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/columns/delete
    StructBX::Functions::Function::Ptr function = 
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/delete", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.columns.delete");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    // Action 0: Count columns (prevent deleting last column)
    auto action0 = function->AddAction_("count_columns_by_table");
    CountColumnsByTable(action0);

    // Action 1: Verify column existence
    auto action1 = function->AddAction_("verify_column_exists");
    VerifyColumnExists(action1);

    // Action 2: Delete column metadata
    auto action2 = function->AddAction_("delete_column_metadata");
    DeleteColumnMetadata(action2);

    // Setup Custom Process
    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action0, action1, action2](StructBX::Functions::Function& self)
    {
        // Execute action 0: Count columns
        if(!action0->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action0->get_custom_error(), action0->get_custom_error_code());
            return;
        }

        // Execute action 1: Verify column existence
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        // Get Table IDENTIFIER
        auto table_identifier = self.GetParameter_("table-identifier");
        if(table_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Error t3YFqJvX9W");
            return;
        }

        // Get Column identifier
        auto column_identifier = self.GetParameter_("identifier");
        if(column_identifier == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "Error sk28skvX9W");
            return;
        }

        // A deleted column must never leave the table without a display column,
        // because the display column is what every linked read and every listing
        // shows. When the deleted column is the display one, another live column
        // of the table takes its place automatically.
        auto action_reassign_display = self.AddAction_("reassign_display_column");
        action_reassign_display->set_suppress_debug(true);
        action_reassign_display->set_sql_code(
            "UPDATE `tables` t " \
            "SET t.`id_column_display` = (" \
                "SELECT c.`identifier` FROM `tables_columns` c " \
                "WHERE c.`id_table` = t.`identifier` AND c.`deleted_at` IS NULL " \
                    "AND c.`identifier` != ? " \
                "ORDER BY c.`position` ASC, c.`id` ASC LIMIT 1" \
            ") " \
            "WHERE t.`identifier` = ? AND t.`id_column_display` = ?"
        );
        action_reassign_display->AddParameter_("column_identifier", column_identifier->get()->ToString_(), false);
        action_reassign_display->AddParameter_("table_identifier", table_identifier->get()->ToString_(), false);
        action_reassign_display->AddParameter_("current_display_column", column_identifier->get()->ToString_(), false);

        // Delete metadata: the column is marked, not removed. The physical column
        // and its data stay, which is what makes the deletion recoverable, and the
        // reads already hide a marked column.
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action2->get_custom_error(), action2->get_custom_error_code());
            return;
        }

        if(!action_reassign_display->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to reassign the display column.", ERR_COL_DELETE_FAIL);
            return;
        }

        // Send results
        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Columns::Delete::VerifyColumnExists(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT identifier AS column_identifier " \
        "FROM tables_columns " \
        "WHERE identifier = ? AND id_table = ? AND deleted_at IS NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-table-existence", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() != 1)
        {
            self.set_custom_error("The requested column does not exist in the current table.");
            self.set_custom_error_code(ERR_COL_NOT_IN_TABLE);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-identifier-table", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Columns::Delete::CountColumnsByTable(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "SELECT COUNT(*) AS cnt "
        "FROM tables_columns "
        "WHERE id_table = ? AND deleted_at IS NULL"
    );
    action->set_final(false);
    action->SetupCondition_("count-columns", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        auto first = self.get_results()->First_();
        if(first->IsNull_() || first->Int_() <= 1)
        {
            self.set_custom_error("Cannot delete the last column. A table must have at least one column.");
            self.set_custom_error_code(ERR_COL_LAST_DELETE);
            return false;
        }

        return true;
    });

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-table-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Columns::Delete::DeleteColumnMetadata(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code("UPDATE tables_columns SET deleted_at = current_timestamp() WHERE identifier = ? AND deleted_at IS NULL");

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

Columns::Restore::Restore(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function PUT /api/tables/columns/restore
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/restore", HTTP::EnumMethods::kHTTP_PUT, "endpoint.tables.columns.restore");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action1 = function->AddAction_("verify_deleted_column_exists");
    VerifyDeletedColumnExists(action1);

    // The name of a column is free again while it waits in the trash, so another
    // column of the table can take it. That is checked apart from the existence
    // one: the two failures need their own message.
    auto action_name = function->AddAction_("verify_column_name_available");
    VerifyColumnNameAvailable(action_name);

    auto action2 = function->AddAction_("restore_column_metadata");
    RestoreColumn(action2);

    function->SetupCustomProcess_([action1, action_name, action2](StructBX::Functions::Function& self)
    {
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        self.IdentifyParameters_(action_name);
        if(!action_name->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action_name->get_custom_error(), action_name->get_custom_error_code());
            return;
        }

        self.IdentifyParameters_(action2);
        if(!action2->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to restore the column.", ERR_COL_RESTORE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Columns::Restore::VerifyDeletedColumnExists(StructBX::Functions::Action::Ptr action)
{
    // The physical column is still in the table while it is in the trash, so a
    // restore only has to clear the mark. Any other identifier is rejected here,
    // before the name check runs.
    action->set_sql_code(
        "SELECT c.identifier AS column_identifier " \
        "FROM tables_columns c " \
        "WHERE c.identifier = ? AND c.id_table = ? AND c.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-deleted-column", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() != 1)
        {
            self.set_custom_error("The requested column cannot be restored from the trash.");
            self.set_custom_error_code(ERR_COL_RESTORE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-identifier-table", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

void Columns::Restore::VerifyColumnNameAvailable(StructBX::Functions::Action::Ptr action)
{
    // The name is looked up among the live columns of the same table, exactly
    // like the add and the modify do, so the three agree on what a taken name is.
    action->set_sql_code(
        "SELECT o.identifier " \
        "FROM tables_columns c " \
        "JOIN tables_columns o ON o.id_table = c.id_table AND o.name = c.name " \
            "AND o.deleted_at IS NULL AND o.identifier != c.identifier " \
        "WHERE c.identifier = ? AND c.id_table = ? AND c.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-column-name-available", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() > 0)
        {
            self.set_custom_error("A column with this name already exists in this table.");
            self.set_custom_error_code(ERR_COL_NAME_TAKEN);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true);
    action->AddParameter_("table-identifier", "", true);
}

void Columns::Restore::RestoreColumn(StructBX::Functions::Action::Ptr action)
{
    action->set_sql_code(
        "UPDATE tables_columns SET deleted_at = NULL " \
        "WHERE identifier = ? AND id_table = ? AND deleted_at IS NOT NULL"
    );
    action->AddParameter_("identifier", "", true);
    action->AddParameter_("table-identifier", "", true);
}

Columns::Purge::Purge(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function DEL /api/tables/columns/purge
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/purge", HTTP::EnumMethods::kHTTP_DEL, "endpoint.tables.columns.purge");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action1 = function->AddAction_("verify_deleted_column_for_purge");
    VerifyDeletedColumnForPurge(action1);

    auto database_id = get_database_id();
    function->SetupCustomProcess_([database_id, action1](StructBX::Functions::Function& self)
    {
        if(!action1->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, action1->get_custom_error(), action1->get_custom_error_code());
            return;
        }

        auto table_parameter = self.GetParameter_("table-identifier");
        auto column_parameter = self.GetParameter_("identifier");
        if(table_parameter == self.get_parameters().end() || column_parameter == self.get_parameters().end())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_BAD_REQUEST, "The table and column identifiers are required.", ERR_COL_COL_ID_EMPTY);
            return;
        }

        // Physical column first, metadata second: a failure never leaves a
        // metadata row whose physical column is already gone.
        auto drop_column = self.AddAction_("purge_drop_column");
        drop_column->set_suppress_debug(true);
        drop_column->set_sql_code(
            "ALTER TABLE `" + database_id + "`.`" + table_parameter->get()->ToString_() + "` " +
            "DROP COLUMN IF EXISTS `" + column_parameter->get()->ToString_() + "`");
        if(!drop_column->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to drop the physical column.", ERR_COL_PURGE_FAIL);
            return;
        }

        auto delete_metadata = self.AddAction_("purge_delete_column_metadata");
        delete_metadata->set_suppress_debug(true);
        delete_metadata->set_sql_code(
            "DELETE FROM tables_columns WHERE identifier = ? AND id_table = ? AND deleted_at IS NOT NULL");
        delete_metadata->AddParameter_("identifier", column_parameter->get()->ToString_(), false);
        delete_metadata->AddParameter_("table-identifier", table_parameter->get()->ToString_(), false);
        if(!delete_metadata->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to delete the column metadata.", ERR_COL_PURGE_FAIL);
            return;
        }

        self.JSONResponse_(HTTP::Status::kHTTP_OK, "Ok.");
    });

    get_functions()->push_back(function);
}

void Columns::Purge::VerifyDeletedColumnForPurge(StructBX::Functions::Action::Ptr action)
{
    // A column that is still the display column of the table cannot be purged:
    // dropping it would leave the table without the column every listing shows.
    action->set_sql_code(
        "SELECT c.identifier AS column_identifier " \
        "FROM tables_columns c " \
        "WHERE c.identifier = ? AND c.id_table = ? AND c.deleted_at IS NOT NULL"
    );
    action->set_final(false);
    action->SetupCondition_("verify-deleted-column", Query::ConditionType::kError, [](StructBX::Functions::Action& self)
    {
        if(self.get_results()->size() != 1)
        {
            self.set_custom_error("The requested column is not in the trash.");
            self.set_custom_error_code(ERR_COL_PURGE_FAIL);
            return false;
        }

        return true;
    });

    action->AddParameter_("identifier", "", true)
    ->SetupCondition_("condition-identifier", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The column identifier cannot be empty.");
            return false;
        }
        return true;
    });

    action->AddParameter_("table-identifier", "", true)
    ->SetupCondition_("condition-identifier-table", Query::ConditionType::kError, [](Query::Parameter::Ptr param)
    {
        if(param->get_value()->ToString_() == "")
        {
            param->set_error("The table identifier cannot be empty.");
            return false;
        }
        return true;
    });
}

bool Columns::ColumnSetup::Setup(StructBX::Functions::Function& self, ColumnVariables& variables)
{
    // link_to parameter setup
    auto end = self.get_parameters().end();
    auto link_to = self.GetParameter_("link_to");
    if(link_to == end)
    {
        // Add null value link_to
        self.get_parameters().push_back(
            Query::Parameter::Ptr(
                new Query::Parameter("link_to", StructBX::Tools::DValue::Ptr(new StructBX::Tools::DValue()), false)
            )
        );
        auto end = self.get_parameters().end();
        link_to = self.GetParameter_("link_to");
        if(link_to == end)
            return false;
    }

    // Get parameters
    auto name = self.GetParameter_("name");
    auto required = self.GetParameter_("required");
    auto default_value = self.GetParameter_("default_value");
    auto column_type = self.GetParameter_("column_type");
    auto table_identifier = self.GetParameter_("table-identifier");
    if(
        name == end || required == end ||
        default_value == end || column_type == end || table_identifier == end
    )
        return false;

    // Optional parameters of the simple-selection type: a column of any other
    // type keeps the defaults, so the flag is always written.
    auto multiple = self.GetParameter_("multiple");
    if(multiple != end && multiple->get()->ToString_() == "1")
        variables.multiple = "1";

    auto options = self.GetParameter_("options");
    if(options != end)
        variables.options = ParseColumnOptions_(options->get()->ToString_());

    // Column Type setup
    std::string column_type_str = column_type->get()->ToString_();
    auto column_type_setup = ColumnTypeSetup();
    if(!column_type_setup.Setup(column_type_str, variables.column_type, variables.multiple == "1"))
    {
        variables.error_message = "The column type is not valid.";
        variables.error_code = ERR_COL_TYPE_EMPTY;
        return false;
    }

    // A simple-selection column stores its own options, so it never points to a
    // linked table and it cannot exist without at least one option.
    if(column_type_str == ColumnType::SimpleSelection)
    {
        variables.link_to = "";
        variables.multiple = (variables.multiple == "1") ? "1" : "0";

        if(variables.options.empty())
        {
            variables.error_message = "The column must have at least one option.";
            variables.error_code = ERR_COL_OPTIONS_EMPTY;
            return false;
        }

        if(variables.options.size() > 100)
        {
            variables.error_message = "The column cannot have more than 100 options.";
            variables.error_code = ERR_COL_OPTIONS_INVALID;
            return false;
        }

        // The default has to be one of the options, otherwise the stored value
        // would not be a valid selection.
        auto dv_option = TrimColumnOption_(default_value->get()->ToString_());
        if(!dv_option.empty())
        {
            if(variables.multiple == "1"
                || std::find(variables.options.begin(), variables.options.end(), dv_option) == variables.options.end())
            {
                variables.error_message = "The default value must be one of the column options.";
                variables.error_code = ERR_COL_DEFAULT_NOT_IN_OPTIONS;
                return false;
            }
        }
    }
    else if(!variables.options.empty())
    {
        // Options only belong to the simple-selection type
        variables.options.clear();
    }

    // Default value validation against column type
    auto dv = default_value->get()->ToString_();
    if(!dv.empty())
    {
        if(column_type_str == ColumnType::IntNumber)
        {
            char* end = nullptr;
            std::strtoll(dv.c_str(), &end, 10);
            if(*end != '\0')
            {
                return false;
            }
        }
        else if(column_type_str == ColumnType::DecimalNumber)
        {
            char* end = nullptr;
            std::strtod(dv.c_str(), &end);
            if(*end != '\0')
            {
                return false;
            }
        }
        else if(column_type_str == ColumnType::Date && dv != "CURRENT_TIMESTAMP")
        {
            if(dv.size() != 10 || dv[4] != '-' || dv[7] != '-')
            {
                return false;
            }
        }
        else if(column_type_str == ColumnType::Timestamp && dv != "CURRENT_TIMESTAMP")
        {
            // A timestamp default is written as YYYY-MM-DD HH:MM or with seconds,
            // so the day is validated like a date and the time must follow it.
            if(dv.size() != 16 && dv.size() != 19)
            {
                return false;
            }
            if(dv[4] != '-' || dv[7] != '-' || dv[10] != ' ' || dv[13] != ':')
            {
                return false;
            }
            if(dv.size() == 19 && dv[16] != ':')
            {
                return false;
            }
        }
    }

    // Auto-managed column types. Their value is written by the database or by
    // the backend, so neither the default nor the required flag can come from
    // the client: a user supplied default would replace CURRENT_TIMESTAMP and
    // a nullable created-date column has no meaning (#187).
    if(column_type_str == ColumnType::CreatedDate || column_type_str == ColumnType::UpdatedDate)
    {
        variables.required = "NOT NULL";
        variables.default_value = "DEFAULT CURRENT_TIMESTAMP";

        if(column_type_str == ColumnType::UpdatedDate)
            variables.on_update = "ON UPDATE CURRENT_TIMESTAMP";

        return true;
    }

    if(column_type_str == ColumnType::CurrentUser)
    {
        // The backend resolves the user on every write, so the column stays
        // nullable: rows created before the column existed have no value.
        variables.required = "NULL";
        variables.default_value = "DEFAULT NULL";
        return true;
    }

    // A simple-selection default is a literal label, so it is always quoted
    if(column_type_str == ColumnType::SimpleSelection)
    {
        variables.required = (required->get()->ToString_() == "1") ? "NOT NULL" : "NULL";

        variables.default_option = TrimColumnOption_(default_value->get()->ToString_());
        if(!variables.default_option.empty())
            variables.default_value = "DEFAULT '" + variables.default_option + "'";
        else
            variables.default_value = "DEFAULT NULL";

        return true;
    }

    // Required setup
    if(required->get()->ToString_() == "1")
    {
        variables.required = "NOT NULL";
        variables.cascade_key_condition = "ON DELETE CASCADE ON UPDATE CASCADE";
    }
    else
    {
        variables.required = "NULL";
    }

    // Default setup
    if(default_value->get()->ToString_() != "")
    {
        // A timestamp default is a literal date and time, so it is quoted like
        // any other literal instead of ending up in the DDL as an arithmetic
        // expression. CURRENT_TIMESTAMP is an expression and stays bare.
        const std::string default_text = default_value->get()->ToString_();
        if(column_type_str == ColumnType::Timestamp && default_text != "CURRENT_TIMESTAMP")
            variables.default_value = "DEFAULT '" + default_text + "'";
        else
            variables.default_value = "DEFAULT " + default_text;
    }
    else
    {
        if(variables.required == "NULL")
            variables.default_value = "DEFAULT NULL";
        else
            variables.default_value = "";
    }

    // Link to
    if(!link_to->get()->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kEmpty) && link_to->get()->ToString_() != "")
        variables.link_to = link_to->get()->ToString_();

    // Verify if column type is selection and link_to is empty
    if(
        (column_type_str == ColumnType::Selection) &&
        (
            variables.link_to == "" 
            || link_to->get()->get_value()->TypeIsIqual_(StructBX::Tools::DValue::Type::kEmpty)
        )
    )
        return false;
    
    return true;
}

bool Columns::ColumnTypeSetup::Setup(std::string column_type_str, std::string& column_type, bool multiple)
{
    if(column_type_str == ColumnType::Text || column_type_str == ColumnType::User || column_type_str == ColumnType::CurrentUser)
    {
        column_type = "VARCHAR (500)";
        return true;
    }
    else if(column_type_str == ColumnType::LongText || column_type_str == ColumnType::File || column_type_str == ColumnType::Image)
    {
        column_type = "TEXT";
        return true;
    }
    else if(column_type_str == ColumnType::IntNumber)
    {
        column_type = "INT";
        return true;
    }
    else if(column_type_str == ColumnType::DecimalNumber)
    {
        column_type = "DECIMAL (20, 5)";
        return true;
    }
    else if(column_type_str == ColumnType::Date)
    {
        column_type = "DATE";
        return true;
    }
    else if(column_type_str == ColumnType::Time)
    {
        column_type = "TIME";
        return true;
    }
    else if(column_type_str == ColumnType::Timestamp)
    {
        // DATETIME instead of TIMESTAMP: the user data is not converted to UTC and
        // it is not limited to the year 2038, like the created-date columns.
        column_type = "DATETIME";
        return true;
    }
    else if(column_type_str == ColumnType::Selection)
    {
        column_type = "VARCHAR (20)";
        return true;
    }
    else if(column_type_str == ColumnType::SimpleSelection)
    {
        // A single option is a label, several options are stored comma
        // separated, so only the multiple variant needs an unbounded type.
        column_type = multiple ? "TEXT" : "VARCHAR (500)";
        return true;
    }
    else if(column_type_str == ColumnType::CreatedDate || column_type_str == ColumnType::UpdatedDate)
    {
        column_type = "DATETIME";
        return true;
    }
    else
    {
        return false;
    } 
}

Columns::Trash::Trash(Tools::FunctionData& function_data) : Tools::FunctionData(function_data)
{
    // Function GET /api/tables/columns/trash/read
    StructBX::Functions::Function::Ptr function =
        std::make_shared<StructBX::Functions::Function>("/api/tables/columns/trash/read", HTTP::EnumMethods::kHTTP_GET, "endpoint.tables.columns.trash.read");

    function->set_response_type(StructBX::Functions::Function::ResponseType::kCustom);

    auto action = function->AddAction_("read_trash_columns");
    ReadTrashColumns(action);

    function->SetupCustomProcess_([action](StructBX::Functions::Function& self)
    {
        if(!action->Work_())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trashed columns.", ERR_ACTION_FAILED);
            return;
        }

        auto json_results = action->CreateJSONResult_();
        if(json_results.isNull())
        {
            self.JSONResponse_(HTTP::Status::kHTTP_INTERNAL_SERVER_ERROR, "Failed to read the trashed columns.", ERR_ACTION_FAILED);
            return;
        }

        self.CompoundResponse_(HTTP::Status::kHTTP_OK, json_results);
    });

    get_functions()->push_back(function);
}

void Columns::Trash::ReadTrashColumns(StructBX::Functions::Action::Ptr action)
{
    // The listing covers the columns of the whole database, not only the ones of
    // one table: a deleted table takes its columns with it, and those columns are
    // still rows the user can see listed next to the table. The optional
    // table-identifier narrows the result to a single table.
    //
    // The database is resolved through the table of the column and matched
    // against the active database the caller captured, so a column of another
    // database is never listed.
    action->set_sql_code(
        "SELECT c.identifier, c.name, c.column_type, c.position, c.deleted_at, " \
            "c.id_table, t.name AS table_name, t.deleted_at AS table_deleted_at " \
        "FROM `tables_columns` c " \
        "JOIN `tables` t ON t.identifier = c.id_table " \
        "WHERE c.deleted_at IS NOT NULL " \
            "AND t.id_database = ? " \
            "AND (? = '' OR c.id_table = ?) " \
        "ORDER BY c.deleted_at DESC, c.id DESC"
    );

    action->AddParameter_("database_identifier", get_database_id(), false);
    action->AddParameter_("table-identifier", "", true);
    action->AddParameter_("table-identifier", "", true);
}
