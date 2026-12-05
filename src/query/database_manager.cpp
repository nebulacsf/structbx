
#include "query/database_manager.h"
#include "tools/output_logger.h"

using namespace StructBX::Query;

bool DatabaseManager::initialized_ = false;
std::mutex DatabaseManager::mutex_;
std::shared_ptr<Data::SessionPool> DatabaseManager::pool_ = nullptr;

DatabaseManager::DatabaseManager()
{

}

DatabaseManager::~DatabaseManager()
{

}

std::string DatabaseManager::BuildConnectionString_()
{
    return "host=" + Tools::SettingsManager::GetSetting_("db_host", "127.0.0.1")
        + ";port=" + Tools::SettingsManager::GetSetting_("db_port", "3306")
        + ";db=" + Tools::SettingsManager::GetSetting_("db_name", "")
        + ";user=" + Tools::SettingsManager::GetSetting_("db_user", "")
        + ";password=" + Tools::SettingsManager::GetSetting_("db_password", "") + ";";
}

void DatabaseManager::StartMySQL_()
{
    std::lock_guard<std::mutex> lock(mutex_);

    if(initialized_)
        return;

    Data::MySQL::Connector::registerConnector();
    initialized_ = true;

    StartPool_();
}

void DatabaseManager::StartPool_()
{
    try
    {
        auto min_sessions = Tools::SettingsManager::GetSetting_("db_pool_min", 2);
        auto max_sessions = Tools::SettingsManager::GetSetting_("db_pool_max", 16);
        auto idle_time = Tools::SettingsManager::GetSetting_("db_pool_idle_time", 60);

        // The pool cannot be smaller than one session and cannot be larger than the max
        if(min_sessions < 1)
            min_sessions = 1;
        if(max_sessions < min_sessions)
            max_sessions = min_sessions;

        pool_ = std::make_shared<Data::SessionPool>("MySQL", BuildConnectionString_(), min_sessions, max_sessions, idle_time);
        Tools::OutputLogger::Log_(
            "Database session pool ready (min: " + std::to_string(min_sessions)
            + ", max: " + std::to_string(max_sessions)
            + ", idle time: " + std::to_string(idle_time) + "s)"
        );
    }
    catch(std::exception& error)
    {
        // Without a pool the server keeps working with one session per action
        pool_ = nullptr;
        Tools::OutputLogger::Error_("Error on database_manager.cpp on StartPool_(): " + std::string(error.what()));
    }
}

void DatabaseManager::StopMySQL_()
{
    std::lock_guard<std::mutex> lock(mutex_);

    if(pool_.get() != nullptr)
    {
        try
        {
            pool_->shutdown();
        }
        catch(std::exception& error)
        {
            Tools::OutputLogger::Error_("Error on database_manager.cpp on StopMySQL_(): " + std::string(error.what()));
        }

        pool_ = nullptr;
    }

    if(initialized_)
        Data::MySQL::Connector::unregisterConnector();

    initialized_ = false;
}

std::shared_ptr<Data::Session> DatabaseManager::StartSessionMySQL_()
{
    // A pooled session returns to the pool when the action closes it
    if(pool_.get() != nullptr)
    {
        try
        {
            return std::make_shared<Data::Session>(pool_->get());
        }
        catch(std::exception& error)
        {
            // The pool can be exhausted or hold dead sessions; a direct session keeps the request alive
            Tools::OutputLogger::Error_("Error on database_manager.cpp on StartSessionMySQL_(): " + std::string(error.what()));
        }
    }

    return std::make_shared<Data::Session>("MySQL", BuildConnectionString_());
}
