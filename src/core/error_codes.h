// ═══════════════════════════════════════════════════════════════════════
// ERROR CODE SYSTEM
// ═══════════════════════════════════════════════════════════════════════
//
// Every error uses the ERR_CODE macro which produces:
//     "file:func:task:error_id"
//
//   file     — the .cpp file name (e.g. "databases.cpp")
//   func     — the method name     (e.g. "createDatabase")
//   task     — the step that failed (e.g. "validate_input")
//   error_id — short error identifier (e.g. "name_empty")
//
// HOW TO ADD A NEW ERROR CODE:
//   1. Define the constant with the pattern ERR_AREA_DESCRIPTION
//   2. Group it under the relevant controller comment section
//   3. Example:
//        #define ERR_DB_NAME_EMPTY ERR_CODE("databases.cpp", "createDatabase", "validate_input", "name_empty")
//
// USAGE IN C++:
//   action()->set_custom_error_code(ERR_DB_NAME_EMPTY);
//   return JSONResponse_(..., ERR_DB_NAME_EMPTY);   (optional third parameter)
//
// SYNC REQUIREMENT:
//   Every constant here MUST have a matching entry in:
//     web/assets/js/i18n/errorCodes.js
//   using the exact same key string, with en/es translations.
// ═══════════════════════════════════════════════════════════════════════

#ifndef STRUCTBX_CORE_ERRORCODES
#define STRUCTBX_CORE_ERRORCODES

#define ERR_CODE(file, func, task, err_id) \
    file ":" func ":" task ":" err_id

// Databases controller
#define ERR_DB_NAME_EMPTY ERR_CODE("databases.cpp", "createDatabase", "validate_input", "name_empty")
#define ERR_DB_LAST_DELETE ERR_CODE("databases.cpp", "deleteDatabase", "validate_last", "cannot_delete_last")
#define ERR_DB_IDENT_EMPTY ERR_CODE("databases.cpp", "createDatabase", "validate_input", "ident_empty")
#define ERR_DB_NAME_SHORT ERR_CODE("databases.cpp", "createDatabase", "validate_input", "name_too_short")
#define ERR_DB_USER_NOT_OWNED ERR_CODE("databases.cpp", "modifyDatabase", "validate_ownership", "user_not_owner")
#define ERR_DB_DUP_IDENT ERR_CODE("databases.cpp", "createDatabase", "validate_uniqueness", "duplicate_ident")
#define ERR_DB_DUP_NAME ERR_CODE("databases.cpp", "createDatabase", "validate_uniqueness", "duplicate_name")
#define ERR_DB_SWITCH_IDENT_EMPTY ERR_CODE("databases.cpp", "switchDatabase", "validate_input", "ident_empty")
#define ERR_DB_NOT_FOUND ERR_CODE("databases.cpp", "switchDatabase", "validate_existence", "not_found")
#define ERR_DB_UPDATE_FAIL ERR_CODE("databases.cpp", "modifyDatabase", "execute_update", "update_failed")
#define ERR_DB_CREATE_FAIL ERR_CODE("databases.cpp", "createDatabase", "execute_create", "create_failed")
#define ERR_DB_DELETE_FAIL ERR_CODE("databases.cpp", "deleteDatabase", "execute_delete", "delete_failed")
#define ERR_DB_DIR_CREATE_FAIL ERR_CODE("databases.cpp", "createDatabase", "create_directory", "dir_create_failed")
#define ERR_DB_RESTORE_FAIL ERR_CODE("databases.cpp", "restoreDatabase", "validate_existence", "not_in_trash")
#define ERR_DB_PURGE_FAIL ERR_CODE("databases.cpp", "purgeDatabase", "execute_purge", "purge_failed")

// Users controller
#define ERR_USR_ID_EMPTY ERR_CODE("users.cpp", "modifyUser", "validate_input", "id_empty")
#define ERR_USR_SELF_DELETE ERR_CODE("users.cpp", "deleteUser", "validate_self_delete", "cannot_delete_self")
#define ERR_USR_LAST_DELETE ERR_CODE("users.cpp", "deleteUser", "validate_last", "cannot_delete_last")
#define ERR_USR_USERNAME_EMPTY ERR_CODE("users.cpp", "Create_", "validate_input", "username_empty")
#define ERR_USR_USERNAME_INVALID ERR_CODE("users.cpp", "Create_", "validate_format", "username_invalid")
#define ERR_USR_PASSWORD_EMPTY ERR_CODE("users.cpp", "Create_", "validate_input", "password_empty")
#define ERR_USR_PASSWORD_SHORT ERR_CODE("users.cpp", "Create_", "validate_input", "password_too_short")
#define ERR_USR_PASSWORD_MISMATCH ERR_CODE("users.cpp", "modifyPassword", "validate_input", "passwords_mismatch")
#define ERR_USR_STATUS_EMPTY ERR_CODE("users.cpp", "modifyUser", "validate_input", "status_empty")
#define ERR_USR_DUP_USERNAME ERR_CODE("users.cpp", "Create_", "validate_uniqueness", "duplicate_username")
#define ERR_USR_UPDATE_FAIL ERR_CODE("users.cpp", "modifyUser", "execute_update", "update_failed")
#define ERR_USR_CREATE_FAIL ERR_CODE("users.cpp", "Create_", "execute_create", "create_failed")
#define ERR_USR_PASSWORD_UPDATE_FAIL ERR_CODE("users.cpp", "modifyPassword", "execute_update", "update_failed")
#define ERR_USR_CURRENT_PASSWORD_WRONG ERR_CODE("users.cpp", "modifyPassword", "validate_current", "current_password_incorrect")

// Groups controller
#define ERR_GRP_NAME_EMPTY ERR_CODE("groups.cpp", "Create_", "validate_input", "name_empty")
#define ERR_GRP_DUP_NAME ERR_CODE("groups.cpp", "Create_", "validate_uniqueness", "duplicate_name")
#define ERR_GRP_CREATE_FAIL ERR_CODE("groups.cpp", "Create_", "execute_create", "create_failed")
#define ERR_GRP_LAST_DELETE ERR_CODE("groups.cpp", "deleteGroup", "validate_last", "cannot_delete_last")
#define ERR_GRP_PRESET_INVALID ERR_CODE("groups.cpp", "Add", "validate_input", "preset_invalid")
#define ERR_GRP_COPY_FROM_NOT_FOUND ERR_CODE("groups.cpp", "Add", "validate_existence", "copy_from_not_found")

// Permissions controller
#define ERR_PER_ENDPOINT_EMPTY ERR_CODE("permissions.cpp", "Create_", "validate_input", "endpoint_empty")
#define ERR_PER_DUP_IN_GROUP ERR_CODE("permissions.cpp", "Create_", "validate_uniqueness", "duplicate_in_group")
#define ERR_PER_NOT_OWNED ERR_CODE("permissions.cpp", "Create_", "validate_ownership", "user_not_owner")
#define ERR_PER_CREATE_FAIL ERR_CODE("permissions.cpp", "Create_", "execute_create", "create_failed")
#define ERR_PER_SYNC_GROUP_EMPTY ERR_CODE("permissions.cpp", "Sync", "validate_input", "group_empty")
#define ERR_PER_SYNC_GROUP_NOT_FOUND ERR_CODE("permissions.cpp", "Sync", "validate_existence", "group_not_found")
#define ERR_PER_SYNC_FAIL ERR_CODE("permissions.cpp", "Sync", "execute_sync", "sync_failed")

// Tables controller
#define ERR_TBL_ID_EMPTY ERR_CODE("tables.cpp", "readTable", "validate_input", "id_empty")
#define ERR_TBL_NOT_FOUND ERR_CODE("tables.cpp", "readTable", "validate_existence", "not_found")
#define ERR_TBL_CREATE_FAIL ERR_CODE("tables.cpp", "Create_", "execute_create", "create_failed")
#define ERR_TBL_UPDATE_FAIL ERR_CODE("tables.cpp", "modifyTable", "execute_update", "update_failed")
#define ERR_TBL_DELETE_FAIL ERR_CODE("tables.cpp", "deleteTable", "execute_delete", "delete_failed")
#define ERR_TBL_DUPLICATE_FAIL ERR_CODE("tables.cpp", "duplicateTable", "execute_duplicate", "duplicate_failed")
#define ERR_TBL_DUPLICATE_NAME_TAKEN ERR_CODE("tables.cpp", "duplicateTable", "validate_uniqueness", "name_taken")
#define ERR_TBL_NAME_TAKEN ERR_CODE("tables.cpp", "validateTableName", "validate_uniqueness", "name_taken")
#define ERR_TBL_RESTORE_FAIL ERR_CODE("tables.cpp", "restoreTable", "validate_existence", "not_in_trash")
#define ERR_TBL_PURGE_FAIL ERR_CODE("tables.cpp", "purgeTable", "execute_purge", "purge_failed")

// Data controller
#define ERR_DATA_TABLE_ID_EMPTY ERR_CODE("data.cpp", "readRecords", "validate_input", "table_id_empty")
#define ERR_DATA_NO_PERMISSION ERR_CODE("data.cpp", "readRecords", "validate_permission", "no_permission")
#define ERR_DATA_IMPORT_COLUMNS_NO_PERMISSION ERR_CODE("data.cpp", "importData", "validate_permission", "columns_add_no_permission")
#define ERR_DATA_IMPORT_COLUMN_INVALID ERR_CODE("data.cpp", "importData", "validate_new_columns", "invalid_definition")
#define ERR_DATA_IMPORT_COLUMN_NAME_EMPTY ERR_CODE("data.cpp", "importData", "validate_new_columns", "column_name_empty")
#define ERR_DATA_IMPORT_COLUMN_NAME_TOO_LONG ERR_CODE("data.cpp", "importData", "validate_new_columns", "column_name_too_long")
#define ERR_DATA_IMPORT_COLUMN_NAME_DUPLICATE ERR_CODE("data.cpp", "importData", "validate_new_columns", "column_name_duplicate")
#define ERR_DATA_IMPORT_COLUMN_CREATE_FAILED ERR_CODE("data.cpp", "importData", "create_new_columns", "column_create_failed")
#define ERR_DATA_DUPLICATE_IDENTIFIER_EMPTY ERR_CODE("data.cpp", "duplicateRecords", "validate_input", "record_identifier_empty")
#define ERR_DATA_DUPLICATE_RECORD_NOT_FOUND ERR_CODE("data.cpp", "duplicateRecords", "validate_existence", "record_not_found")
#define ERR_DATA_DUPLICATE_FAIL ERR_CODE("data.cpp", "duplicateRecords", "execute_duplicate", "duplicate_failed")
#define ERR_DATA_RESOURCE_READ_ONLY ERR_CODE("data.cpp", "checkPermissions", "verify_state", "resource_read_only")
#define ERR_DATA_RESOURCE_MAINTENANCE ERR_CODE("data.cpp", "checkPermissions", "verify_state", "resource_maintenance")
#define ERR_DATA_RESOURCE_ARCHIVED ERR_CODE("data.cpp", "checkPermissions", "verify_state", "resource_archived")
#define ERR_DATA_DELETE_FAIL ERR_CODE("data.cpp", "deleteRecord", "execute_delete", "delete_failed")
#define ERR_DATA_TRASH_NOT_FOUND ERR_CODE("data.cpp", "trashRecord", "validate_existence", "not_in_trash")
#define ERR_DATA_TRASH_RESTORE_FAIL ERR_CODE("data.cpp", "restoreRecord", "execute_restore", "restore_failed")
#define ERR_DATA_TRASH_PURGE_FAIL ERR_CODE("data.cpp", "purgeRecord", "execute_purge", "purge_failed")

// Columns controller
#define ERR_COL_TABLE_ID_EMPTY ERR_CODE("columns.cpp", "readColumns", "validate_input", "table_id_empty")
#define ERR_COL_LAST_DELETE ERR_CODE("columns.cpp", "deleteColumn", "validate_last", "cannot_delete_last")
#define ERR_COL_COL_ID_EMPTY ERR_CODE("columns.cpp", "validateColumn", "validate_input", "col_id_empty")
#define ERR_COL_NAME_NOT_STRING ERR_CODE("columns.cpp", "validateName", "validate_input", "name_not_string")
#define ERR_COL_NAME_EMPTY ERR_CODE("columns.cpp", "validateName", "validate_input", "name_empty")
#define ERR_COL_NAME_SHORT ERR_CODE("columns.cpp", "validateName", "validate_input", "name_too_short")
#define ERR_COL_REQUIRED_NOT_BOOL ERR_CODE("columns.cpp", "validateRequired", "validate_input", "required_not_bool")
#define ERR_COL_TYPE_EMPTY ERR_CODE("columns.cpp", "validateType", "validate_input", "type_empty")
#define ERR_COL_NOT_FOUND ERR_CODE("columns.cpp", "modifyColumn", "validate_existence", "not_found")
#define ERR_COL_NOT_IN_TABLE ERR_CODE("columns.cpp", "deleteColumn", "validate_existence", "not_in_table")
#define ERR_COL_POSITION_MOVE_FAIL ERR_CODE("columns.cpp", "modifyPosition", "execute", "position_move_failed")
#define ERR_COL_VISIBLE_EMPTY ERR_CODE("columns.cpp", "modifyVisible", "validate_input", "visible_empty")
#define ERR_COL_TYPE_CHANGE_DATA_LOSS ERR_CODE("columns.cpp", "modifyColumn", "validate_type_change", "data_loss_risk")
#define ERR_COL_DEFAULT_INCOMPATIBLE ERR_CODE("columns.cpp", "modifyColumn", "validate_default", "incompatible_with_type")
#define ERR_COL_IS_DISPLAY ERR_CODE("columns.cpp", "deleteColumn", "validate_display", "is_display_column")
#define ERR_COL_REQUIRED_HAS_NULLS ERR_CODE("columns.cpp", "modifyColumn", "validate_required", "existing_nulls")
#define ERR_COL_OPTIONS_EMPTY ERR_CODE("columns.cpp", "validateColumn", "validate_options", "options_empty")
#define ERR_COL_OPTIONS_INVALID ERR_CODE("columns.cpp", "validateColumn", "validate_options", "options_invalid")
#define ERR_COL_DEFAULT_NOT_IN_OPTIONS ERR_CODE("columns.cpp", "validateColumn", "validate_options", "default_not_in_options")
#define ERR_COL_REQUIRED_WOULD_LOSE_DATA ERR_CODE("columns.cpp", "modifyColumn", "validate_type_change", "required_would_lose_data")
#define ERR_COL_TYPE_MIGRATION_FAIL ERR_CODE("columns.cpp", "modifyColumn", "execute_type_change", "migration_failed")
#define ERR_COL_LINK_TABLE_MISSING ERR_CODE("columns.cpp", "modifyColumn", "validate_link", "link_table_missing")
#define ERR_COL_LINK_NO_DISPLAY ERR_CODE("columns.cpp", "modifyColumn", "validate_link", "linked_table_without_display")
#define ERR_COL_CREATE_RECORDS_CONFIRM ERR_CODE("columns.cpp", "modifyColumn", "validate_type_change", "create_records_confirm")
#define ERR_COL_CREATE_RECORDS_FAIL ERR_CODE("columns.cpp", "modifyColumn", "execute_type_change", "create_records_failed")
#define ERR_COL_DATE_FORMAT_INVALID ERR_CODE("columns.cpp", "modifyColumn", "validate_type_change", "date_format_invalid")
#define ERR_COL_DELETE_FAIL ERR_CODE("columns.cpp", "deleteColumn", "execute_delete", "delete_failed")
#define ERR_COL_NAME_TAKEN ERR_CODE("columns.cpp", "validateColumnName", "validate_uniqueness", "name_taken")
#define ERR_COL_RESTORE_FAIL ERR_CODE("columns.cpp", "restoreColumn", "validate_existence", "not_in_trash")
#define ERR_COL_PURGE_FAIL ERR_CODE("columns.cpp", "purgeColumn", "execute_purge", "purge_failed")

// Views controller
#define ERR_VIEW_TABLE_ID_EMPTY ERR_CODE("views.cpp", "readViews", "validate_input", "table_id_empty")
#define ERR_VIEW_VIEW_ID_EMPTY ERR_CODE("views.cpp", "readViews", "validate_input", "view_id_empty")
#define ERR_VIEW_NAME_EMPTY ERR_CODE("views.cpp", "addView", "validate_input", "name_empty")
#define ERR_VIEW_LAST_DELETE ERR_CODE("views.cpp", "deleteView", "validate_last", "cannot_delete_last")
#define ERR_VIEW_DEFAULT_NOT_FOUND ERR_CODE("views.cpp", "setDefaultView", "validate_existence", "not_in_table")
#define ERR_VIEW_DEFAULT_TABLE_EMPTY ERR_CODE("views.cpp", "setDefaultView", "validate_input", "table_id_empty")
#define ERR_VIEW_NAME_TAKEN ERR_CODE("views.cpp", "validateViewName", "validate_uniqueness", "name_taken")
#define ERR_VIEW_RESTORE_FAIL ERR_CODE("views.cpp", "restoreView", "validate_existence", "not_in_trash")
#define ERR_VIEW_PURGE_FAIL ERR_CODE("views.cpp", "purgeView", "execute_purge", "purge_failed")

// Filters controller
#define ERR_FILT_VIEW_ID_EMPTY ERR_CODE("filters.cpp", "readFilters", "validate_input", "view_id_empty")
#define ERR_FILT_TABLE_ID_EMPTY ERR_CODE("filters.cpp", "readFilters", "validate_input", "table_id_empty")
#define ERR_FILT_OP_EMPTY ERR_CODE("filters.cpp", "validateFilter", "validate_input", "op_empty")
#define ERR_FILT_VALUE_EMPTY ERR_CODE("filters.cpp", "validateFilter", "validate_input", "value_empty")
#define ERR_FILT_POSITION_EMPTY ERR_CODE("filters.cpp", "validateFilter", "validate_input", "position_empty")
#define ERR_FILT_ACTIVE_EMPTY ERR_CODE("filters.cpp", "validateFilter", "validate_input", "active_empty")
#define ERR_FILT_COL_ID_EMPTY ERR_CODE("filters.cpp", "validateFilter", "validate_input", "col_id_empty")
#define ERR_FILT_ID_EMPTY ERR_CODE("filters.cpp", "validateFilter", "validate_input", "id_empty")
#define ERR_FILT_POSITION_MOVE_FAIL ERR_CODE("filters.cpp", "modifyPosition", "execute", "position_move_failed")

// Sorts controller
#define ERR_SORT_VIEW_ID_EMPTY ERR_CODE("sorts.cpp", "readSorts", "validate_input", "view_id_empty")
#define ERR_SORT_TABLE_ID_EMPTY ERR_CODE("sorts.cpp", "readSorts", "validate_input", "table_id_empty")
#define ERR_SORT_TYPE_EMPTY ERR_CODE("sorts.cpp", "validateSort", "validate_input", "type_empty")
#define ERR_SORT_TYPE_INVALID ERR_CODE("sorts.cpp", "validateSort", "validate_input", "type_invalid")
#define ERR_SORT_POSITION_EMPTY ERR_CODE("sorts.cpp", "validateSort", "validate_input", "position_empty")
#define ERR_SORT_ACTIVE_EMPTY ERR_CODE("sorts.cpp", "validateSort", "validate_input", "active_empty")
#define ERR_SORT_COL_ID_EMPTY ERR_CODE("sorts.cpp", "validateSort", "validate_input", "col_id_empty")
#define ERR_SORT_ID_EMPTY ERR_CODE("sorts.cpp", "validateSort", "validate_input", "id_empty")
#define ERR_SORT_POSITION_MOVE_FAIL ERR_CODE("sorts.cpp", "modifyPosition", "execute", "position_move_failed")

// General controller
#define ERR_GEN_LOGO_READ_FAIL ERR_CODE("general.cpp", "readLogo", "execute_read", "logo_read_failed")
#define ERR_GEN_LOGO_SAVE_FAIL ERR_CODE("general.cpp", "saveLogo", "execute_save", "logo_save_failed")
#define ERR_GEN_API_KEY_FAIL ERR_CODE("general.cpp", "generateApiKey", "execute_generate", "api_key_failed")

// Favorites controller
#define ERR_FAV_ADD_FAIL ERR_CODE("favorites.cpp", "addFavorite", "execute_create", "create_failed")
#define ERR_FAV_DELETE_FAIL ERR_CODE("favorites.cpp", "deleteFavorite", "execute_delete", "delete_failed")

// File upload
#define ERR_FILE_NOT_SUPPORTED ERR_CODE("general.cpp", "uploadFile", "validate_type", "file_not_supported")
#define ERR_FILE_SIZE_EXCEEDED ERR_CODE("general.cpp", "uploadFile", "validate_size", "size_exceeded")

// Auth / Login
#define ERR_AUTH_SESSION_NOT_FOUND ERR_CODE("backend_handler.cpp", "handleRequest", "validate_session", "session_not_found")
#define ERR_AUTH_ENDPOINT_NOT_FOUND ERR_CODE("backend_handler.cpp", "handleRequest", "validate_endpoint", "endpoint_not_found")
#define ERR_AUTH_NO_PERMISSION ERR_CODE("backend_handler.cpp", "handleRequest", "validate_permission", "no_permission")
#define ERR_AUTH_USER_INACTIVE ERR_CODE("backend_handler.cpp", "handleRequest", "validate_user", "user_inactive")
#define ERR_DB_TABLE_NO_ACCESS ERR_CODE("backend_handler.cpp", "setupFunctionData", "validate_permission", "no_database_access")
#define ERR_AUTH_BAD_METHOD ERR_CODE("backend_handler.cpp", "handleRequest", "validate_method", "bad_method")
#define ERR_AUTH_LOGIN_FAIL ERR_CODE("login_handler.cpp", "handleLogin", "authenticate", "login_failed")
#define ERR_AUTH_UNAUTHORIZED ERR_CODE("login_handler.cpp", "handleLogin", "authorize", "unauthorized")

// Server errors
#define ERR_SRV_INTERNAL ERR_CODE("root_handler.cpp", "handleRequest", "catch_all", "internal_error")
#define ERR_SRV_BAD_GATEWAY ERR_CODE("root_handler.cpp", "handleRequest", "upstream", "bad_gateway")
#define ERR_SRV_UNAVAILABLE ERR_CODE("root_handler.cpp", "handleRequest", "unexpected", "service_unavailable")
#define ERR_SRV_OUT_OF_RANGE ERR_CODE("root_handler.cpp", "handleRequest", "catch_out_of_range", "out_of_range")
#define ERR_SRV_RUNTIME ERR_CODE("root_handler.cpp", "handleRequest", "catch_runtime", "runtime_error")
#define ERR_SRV_MYSQL ERR_CODE("root_handler.cpp", "handleRequest", "catch_mysql", "mysql_error")
#define ERR_SRV_JSON ERR_CODE("root_handler.cpp", "handleRequest", "catch_json", "json_error")
#define ERR_SRV_BAD_METHOD ERR_CODE("function.cpp", "Process_", "switch_method", "bad_http_method")
#define ERR_SRV_NO_REQUEST ERR_CODE("root_handler.cpp", "handleRequest", "setup", "no_request")
#define ERR_SRV_NO_RESPONSE ERR_CODE("root_handler.cpp", "handleRequest", "setup", "no_response")

// Permissions controller (tables)
#define ERR_PERM_TABLE_ID_EMPTY ERR_CODE("permissions.cpp", "validatePermission", "validate_input", "table_id_empty")
#define ERR_PERM_ID_EMPTY ERR_CODE("permissions.cpp", "validatePermission", "validate_input", "perm_id_empty")
#define ERR_PERM_USER_ID_EMPTY ERR_CODE("permissions.cpp", "validatePermission", "validate_input", "user_id_empty")

// Row Policy controller
#define ERR_ROW_POLICY_TABLE_ID_EMPTY ERR_CODE("row_policy.cpp", "validatePolicy", "validate_input", "table_id_empty")
#define ERR_ROW_POLICY_COLUMN_EMPTY ERR_CODE("row_policy.cpp", "validatePolicy", "validate_input", "column_empty")
#define ERR_ROW_POLICY_OP_INVALID ERR_CODE("row_policy.cpp", "validatePolicy", "validate_input", "operator_invalid")
#define ERR_ROW_POLICY_VALUE_EMPTY ERR_CODE("row_policy.cpp", "validatePolicy", "validate_input", "value_empty")
#define ERR_ROW_POLICY_TARGET_INVALID ERR_CODE("row_policy.cpp", "validatePolicy", "validate_input", "target_type_invalid")
#define ERR_ROW_POLICY_ACTION_INVALID ERR_CODE("row_policy.cpp", "validatePolicy", "validate_input", "action_type_invalid")
#define ERR_ROW_POLICY_NOT_FOUND ERR_CODE("row_policy.cpp", "modifyPolicy", "validate_existence", "not_found")
#define ERR_ROW_POLICY_NAME_TAKEN ERR_CODE("row_policy.cpp", "validatePolicyName", "validate_uniqueness", "name_taken")
#define ERR_ROW_POLICY_CREATE_FAIL ERR_CODE("row_policy.cpp", "addPolicy", "execute_create", "create_failed")
#define ERR_ROW_POLICY_UPDATE_FAIL ERR_CODE("row_policy.cpp", "modifyPolicy", "execute_update", "update_failed")
#define ERR_ROW_POLICY_DELETE_FAIL ERR_CODE("row_policy.cpp", "deletePolicy", "execute_delete", "delete_failed")
#define ERR_ROW_POLICY_LOAD_FAIL ERR_CODE("row_policy.cpp", "loadPolicies", "execute_load", "load_failed")

// Forms controller
#define ERR_FORM_NOT_FOUND ERR_CODE("forms.cpp", "readForm", "validate_existence", "form_not_found")
#define ERR_FORM_TABLE_ID_EMPTY ERR_CODE("forms.cpp", "readForm", "validate_input", "table_identifier_empty")
#define ERR_FORM_LINK_REQUIRED ERR_CODE("forms.cpp", "readLinkedTableData", "validate_input", "link_origin_required")
#define ERR_FORM_LINKED_TABLE_NOT_ALLOWED ERR_CODE("forms.cpp", "readLinkedTableData", "validate_link", "linked_table_not_allowed")
#define ERR_FORM_REQUEST_FAILED ERR_CODE("forms.cpp", "readForm", "execute_request", "internal_request_failed")
#define ERR_FORM_RESOURCE_UNAVAILABLE ERR_CODE("forms.cpp", "checkPublicFormEnabled", "verify_state", "resource_unavailable")

// Database users
#define ERR_DBUSR_ID_EMPTY ERR_CODE("database_users.cpp", "modifyDatabaseUser", "validate_input", "user_id_empty")

// Schema export/import
#define ERR_SCHEMA_EXPORT_FAIL ERR_CODE("schema.cpp", "Export", "execute_export", "export_failed")
#define ERR_SCHEMA_IMPORT_FILE_MISSING ERR_CODE("schema.cpp", "Import", "validate_input", "file_missing")
#define ERR_SCHEMA_IMPORT_FILE_TOO_BIG ERR_CODE("schema.cpp", "Import", "validate_input", "file_too_big")
#define ERR_SCHEMA_IMPORT_INVALID ERR_CODE("schema_importer.cpp", "Import_", "validate_envelope", "invalid_document")
#define ERR_SCHEMA_IMPORT_VERSION ERR_CODE("schema_importer.cpp", "Import_", "validate_envelope", "unsupported_version")
#define ERR_SCHEMA_IDENTIFIER_INVALID ERR_CODE("schema_importer.cpp", "Import_", "validate_identifiers", "identifier_invalid")
#define ERR_SCHEMA_IMPORT_FAIL ERR_CODE("schema_importer.cpp", "Import_", "execute_import", "import_failed")
#define ERR_SCHEMA_TARGET_INVALID ERR_CODE("schema_importer.cpp", "Import_", "validate_destination", "target_invalid")
#define ERR_SCHEMA_TARGET_NO_ACCESS ERR_CODE("schema_importer.cpp", "Import_", "validate_destination", "no_database_access")

// Database transfer (schema + rows + files as a single .structbx bundle)
#define ERR_TRANSFER_EXPORT_FAIL ERR_CODE("database_transfer_exporter.cpp", "Export_", "execute_export", "export_failed")
#define ERR_TRANSFER_NO_ACCESS ERR_CODE("database_transfer_exporter.cpp", "Export_", "validate_access", "no_database_access")
#define ERR_TRANSFER_IMPORT_FILE_MISSING ERR_CODE("transfer.cpp", "Import", "validate_input", "file_missing")
#define ERR_TRANSFER_IMPORT_FILE_TOO_BIG ERR_CODE("transfer.cpp", "Import", "validate_input", "file_too_big")
#define ERR_TRANSFER_IMPORT_TEMP_MISSING ERR_CODE("transfer.cpp", "Import", "validate_input", "temp_file_missing")
#define ERR_TRANSFER_BUNDLE_INVALID ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "invalid_bundle")
#define ERR_TRANSFER_ARCHIVE_UNREADABLE ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "archive_unreadable")
#define ERR_TRANSFER_ARCHIVE_INCOMPLETE ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "archive_incomplete")
#define ERR_TRANSFER_ARCHIVE_TOO_LARGE ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "archive_too_large")
#define ERR_TRANSFER_ENTRY_UNSAFE ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "entry_unsafe")
#define ERR_TRANSFER_ENTRY_EXTRACT_FAIL ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "entry_extract_failed")
#define ERR_TRANSFER_SCHEMA_MISSING ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "schema_missing")
#define ERR_TRANSFER_VERSION ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_bundle", "unsupported_version")
#define ERR_TRANSFER_CONFLICT_INVALID ERR_CODE("database_transfer_importer.cpp", "Import_", "validate_options", "conflict_invalid")
#define ERR_TRANSFER_IMPORT_FAIL ERR_CODE("database_transfer_importer.cpp", "Import_", "execute_import", "import_failed")

// Function / Action errors
#define ERR_ACTION_FAILED ERR_CODE("action.cpp", "Work_", "execute_action", "action_failed")
#define ERR_ACTION_SETUP_REQ ERR_CODE("action.cpp", "Work_", "setup_request", "setup_request_failed")
#define ERR_ACTION_SETUP_RES ERR_CODE("action.cpp", "Work_", "setup_response", "setup_response_failed")
#define ERR_ACT_INTERNAL ERR_CODE("action.cpp", "Work_", "execute_action", "internal_error")
#define ERR_FUNCTION_SETUP_REQ ERR_CODE("function.cpp", "Process_", "setup_request", "setup_request_failed")
#define ERR_FUNCTION_SETUP_RES ERR_CODE("function.cpp", "Process_", "setup_response", "setup_response_failed")
#define ERR_FUN_NO_FINAL ERR_CODE("function.cpp", "Process_", "dispatch", "no_final_action")
#define ERR_FUN_NO_PROCESS ERR_CODE("function.cpp", "Process_", "dispatch", "no_custom_process")
#define ERR_FUN_UNKNOWN ERR_CODE("function.cpp", "Process_", "catch_unknown", "unknown_error")

#endif // STRUCTBX_CORE_ERRORCODES
