
#include "query/trash_manager.h"

#include <iostream>
#include <string>
#include <vector>

#include <Poco/Data/Session.h>
#include <Poco/Data/Statement.h>
#include <Poco/Data/MySQL/Connector.h>
#include <Poco/Exception.h>
#include <Poco/File.h>
#include <Poco/JSON/Array.h>
#include <Poco/JSON/Parser.h>

#include "tools/output_logger.h"
#include "tools/settings_manager.h"

using namespace StructBX::Query;

namespace
{
    // The whitelist of the exclusion the query needs, kept out of the SQL text
    // so the parameter is always bound, never concatenated.
    std::string BuildSessionConnection_()
    {
        return "host=" + StructBX::Tools::SettingsManager::GetSetting_("db_host", "127.0.0.1")
            + ";port=" + StructBX::Tools::SettingsManager::GetSetting_("db_port", "3306")
            + ";db=" + StructBX::Tools::SettingsManager::GetSetting_("db_name", "")
            + ";user=" + StructBX::Tools::SettingsManager::GetSetting_("db_user", "")
            + ";password=" + StructBX::Tools::SettingsManager::GetSetting_("db_password", "") + ";";
    }

    // Deletes the uploaded files a trashed record pointed to. The paths travel in
    // the snapshot row as a JSON array of file names relative to the table
    // directory, so the purge is the only place that removes them.
    void RemoveTrashedFiles_(
        const std::string& base_directory,
        const std::string& id_database,
        const std::string& id_table,
        const std::string& files_json)
    {
        if(files_json.empty())
            return;

        try
        {
            Poco::JSON::Parser parser;
            auto parsed = parser.parse(files_json);
            if(parsed.isEmpty() || parsed.type() != typeid(Poco::JSON::Array::Ptr))
                return;

            auto files = parsed.extract<Poco::JSON::Array::Ptr>();
            for(std::size_t index = 0; index < files->size(); index++)
            {
                auto file_name = files->get(index);
                if(file_name.isEmpty())
                    continue;

                Poco::File file(
                    base_directory + "/" + id_database + "/" + id_table + "/" + file_name.convert<std::string>());
                if(file.exists())
                    file.remove();
            }
        }
        catch(const Poco::Exception& error)
        {
            StructBX::Tools::OutputLogger::Debug_(
                "Error on query/trash_manager.cpp on RemoveTrashedFiles_(): " + error.displayText());
        }
    }

    // One purge of a whole database: physical first, metadata second, so a failure
    // never leaves a physical database that no metadata claims.
    std::string PurgeDatabase_(
        Poco::Data::Session& session,
        const std::string& identifier,
        const std::string& base_directory)
    {
        // Poco binds by non-const reference, so the parameters are copied into
        // local variables the keywords can write to.
        std::string database_identifier = identifier;

        try
        {
            session << "DELETE FROM `trash_rows` WHERE `id_database` = ?",
                Poco::Data::Keywords::use(database_identifier), Poco::Data::Keywords::now;

            std::vector<std::string> table_identifiers;
            {
                Poco::Data::Statement stmt(session);
                stmt << "SELECT `identifier` FROM `tables` WHERE `id_database` = ?",
                    Poco::Data::Keywords::into(table_identifiers),
                    Poco::Data::Keywords::use(database_identifier);
                stmt.execute();
            }

            for(const auto& table_identifier : table_identifiers)
            {
                session << "DROP TABLE IF EXISTS `" + identifier + "`.`" + table_identifier + "`",
                    Poco::Data::Keywords::now;
            }

            session << "DROP DATABASE IF EXISTS `" + identifier + "`", Poco::Data::Keywords::now;

            session << "DELETE FROM `databases` WHERE `identifier` = ? AND `deleted_at` IS NOT NULL",
                Poco::Data::Keywords::use(database_identifier), Poco::Data::Keywords::now;

            Poco::File directory(base_directory + "/" + identifier);
            if(directory.exists())
                directory.remove(true);

            return "";
        }
        catch(const Poco::Exception& error)
        {
            return error.displayText();
        }
    }

    // One purge of a table: snapshots, physical table, metadata, uploaded files.
    std::string PurgeTable_(
        Poco::Data::Session& session,
        const std::string& id_database,
        const std::string& identifier,
        const std::string& base_directory)
    {
        std::string database_identifier = id_database;
        std::string table_identifier = identifier;

        try
        {
            session << "DELETE FROM `trash_rows` WHERE `id_table` = ?",
                Poco::Data::Keywords::use(table_identifier), Poco::Data::Keywords::now;

            session << "DROP TABLE IF EXISTS `" + id_database + "`.`" + identifier + "`",
                Poco::Data::Keywords::now;

            session << "DELETE FROM `tables` WHERE `identifier` = ? AND `id_database` = ? AND `deleted_at` IS NOT NULL",
                Poco::Data::Keywords::use(table_identifier),
                Poco::Data::Keywords::use(database_identifier),
                Poco::Data::Keywords::now;

            Poco::File directory(base_directory + "/" + id_database + "/" + identifier);
            if(directory.exists())
                directory.remove(true);

            return "";
        }
        catch(const Poco::Exception& error)
        {
            return error.displayText();
        }
    }
}

std::string TrashManager::PurgeExpired_(int older_than_days, bool dry_run, Result& result)
{
    if(older_than_days < 0)
        older_than_days = 0;

    const std::string base_directory =
        StructBX::Tools::SettingsManager::GetSetting_("directory_for_uploaded_files", "/var/www/structbx-web-uploaded");
    const std::string days = std::to_string(older_than_days);

    Poco::Data::Session session("MySQL", BuildSessionConnection_());

    try
    {
        // 1. Record snapshots. The files of the snapshot are removed before the
        // row, because the row is the only place their paths are written down.
        {
            std::vector<std::string> ids;
            std::vector<std::string> databases;
            std::vector<std::string> tables;
            std::vector<std::string> files;

            Poco::Data::Statement stmt(session);
            stmt << "SELECT `identifier`, `id_database`, `id_table`, `files` FROM `trash_rows` "
                    "WHERE `deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                Poco::Data::Keywords::into(ids),
                Poco::Data::Keywords::into(databases),
                Poco::Data::Keywords::into(tables),
                Poco::Data::Keywords::into(files);
            stmt.execute();

            result.rows = static_cast<int>(ids.size());
            if(!dry_run && result.rows > 0)
            {
                for(std::size_t index = 0; index < ids.size(); index++)
                    RemoveTrashedFiles_(base_directory, databases[index], tables[index], files[index]);

                session << "DELETE FROM `trash_rows` "
                        "WHERE `deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                    Poco::Data::Keywords::now;
            }
        }

        // 2. Columns: the physical column first, the metadata second.
        {
            std::vector<std::string> identifiers;
            std::vector<std::string> databases;
            std::vector<std::string> tables;

            Poco::Data::Statement stmt(session);
            stmt << "SELECT c.`identifier`, t.`id_database`, c.`id_table` "
                    "FROM `tables_columns` c "
                    "JOIN `tables` t ON t.`identifier` = c.`id_table` "
                    "WHERE c.`deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                Poco::Data::Keywords::into(identifiers),
                Poco::Data::Keywords::into(databases),
                Poco::Data::Keywords::into(tables);
            stmt.execute();

            result.columns = static_cast<int>(identifiers.size());
            if(!dry_run)
            {
                for(std::size_t index = 0; index < identifiers.size(); index++)
                {
                    try
                    {
                        session << "ALTER TABLE `" + databases[index] + "`.`" + tables[index] + "` "
                                "DROP COLUMN IF EXISTS `" + identifiers[index] + "`",
                            Poco::Data::Keywords::now;
                        session << "DELETE FROM `tables_columns` WHERE `identifier` = ? AND `deleted_at` IS NOT NULL",
                            Poco::Data::Keywords::use(identifiers[index]), Poco::Data::Keywords::now;
                    }
                    catch(const Poco::Exception& error)
                    {
                        std::cerr << "[TrashManager] Warning (column " << identifiers[index] << "): "
                                  << error.displayText() << std::endl;
                    }
                }
            }
        }

        // 3. Views: the definition lives in metadata only, so the row goes.
        {
            std::vector<std::string> identifiers;
            Poco::Data::Statement stmt(session);
            stmt << "SELECT `identifier` FROM `views` "
                    "WHERE `deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                Poco::Data::Keywords::into(identifiers);
            stmt.execute();

            result.views = static_cast<int>(identifiers.size());
            if(!dry_run)
            {
                session << "DELETE FROM `views` "
                        "WHERE `deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                    Poco::Data::Keywords::now;
            }
        }

        // 4. Tables.
        {
            std::vector<std::string> identifiers;
            std::vector<std::string> databases;

            Poco::Data::Statement stmt(session);
            stmt << "SELECT `identifier`, `id_database` FROM `tables` "
                    "WHERE `deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                Poco::Data::Keywords::into(identifiers),
                Poco::Data::Keywords::into(databases);
            stmt.execute();

            result.tables = static_cast<int>(identifiers.size());
            if(!dry_run)
            {
                for(std::size_t index = 0; index < identifiers.size(); index++)
                {
                    const std::string error = PurgeTable_(session, databases[index], identifiers[index], base_directory);
                    if(!error.empty())
                        std::cerr << "[TrashManager] Warning (table " << identifiers[index] << "): "
                                  << error << std::endl;
                }
            }
        }

        // 5. Databases, last: they own everything purged above.
        {
            std::vector<std::string> identifiers;
            Poco::Data::Statement stmt(session);
            stmt << "SELECT `identifier` FROM `databases` "
                    "WHERE `deleted_at` < DATE_SUB(NOW(), INTERVAL " + days + " DAY)",
                Poco::Data::Keywords::into(identifiers);
            stmt.execute();

            result.databases = static_cast<int>(identifiers.size());
            if(!dry_run)
            {
                for(std::size_t index = 0; index < identifiers.size(); index++)
                {
                    const std::string error = PurgeDatabase_(session, identifiers[index], base_directory);
                    if(!error.empty())
                        std::cerr << "[TrashManager] Warning (database " << identifiers[index] << "): "
                                  << error << std::endl;
                }
            }
        }
    }
    catch(const Poco::Exception& error)
    {
        return error.displayText();
    }

    return "";
}
