// ═══════════════════════════════════════════════════════════════════════
// BACKEND ERROR CODE TRANSLATIONS
// ═══════════════════════════════════════════════════════════════════════
//
// Each key MUST exactly match the string produced by ERR_CODE in
// src/core/error_codes.h (format: "file:func:task:error_id").
//
// HOW TO ADD:
//   1. Find the new constant in error_codes.h (e.g. ERR_DB_NAME_EMPTY)
//   2. The macro produces: "databases.cpp:createDatabase:validate_input:name_empty"
//   3. Add an entry with that exact string as key:
//        "databases.cpp:createDatabase:validate_input:name_empty": {
//            en: "English message.",
//            es: "Spanish message."
//        }
//
// RULES:
//   - Always provide both "en" (default) and "es".
//   - Plain text only — no HTML allowed.
//   - Group entries by section (// Databases, // Users, etc.).
//   - Keep alphabetical order within each section.
// ═══════════════════════════════════════════════════════════════════════

export const errorCodes = {
    // Databases
    "databases.cpp:createDatabase:validate_input:name_empty": {
        en: "The database name cannot be empty.",
        es: "El nombre de la base de datos no puede estar vacío."
    },
    "databases.cpp:createDatabase:validate_input:ident_empty": {
        en: "The database identifier cannot be empty.",
        es: "El identificador de base de datos no puede estar vacío."
    },
    "databases.cpp:createDatabase:validate_input:name_too_short": {
        en: "The database name must be more than 3 characters.",
        es: "El nombre de la base de datos debe tener más de 3 caracteres."
    },
    "databases.cpp:modifyDatabase:validate_ownership:user_not_owner": {
        en: "The current user does not belong to the database they are trying to modify.",
        es: "El usuario actual no pertenece a la base de datos que intenta modificar."
    },
    "databases.cpp:createDatabase:validate_uniqueness:duplicate_ident": {
        en: "A database with this identifier already exists.",
        es: "Una base de datos con este identificador ya existe."
    },
    "databases.cpp:createDatabase:validate_uniqueness:duplicate_name": {
        en: "A database with this name already exists.",
        es: "Una base de datos con este nombre ya existe."
    },
    "databases.cpp:switchDatabase:validate_input:ident_empty": {
        en: "The database switch identifier cannot be empty.",
        es: "El identificador de cambio de base de datos no puede estar vacío."
    },
    "databases.cpp:switchDatabase:validate_existence:not_found": {
        en: "The user is not in any database.",
        es: "El usuario no está en alguna base de datos."
    },
    "backend_handler.cpp:setupFunctionData:validate_permission:no_database_access": {
        en: "You do not have access to the database of this table.",
        es: "No tienes acceso a la base de datos de esta tabla."
    },
    "databases.cpp:modifyDatabase:execute_update:update_failed": {
        en: "Failed to update database.",
        es: "Error al actualizar la base de datos."
    },
    "databases.cpp:createDatabase:execute_create:create_failed": {
        en: "Failed to create the database.",
        es: "No se pudo crear la base de datos."
    },
    "databases.cpp:deleteDatabase:execute_delete:delete_failed": {
        en: "Failed to delete database.",
        es: "Error al eliminar la base de datos."
    },
    "databases.cpp:createDatabase:create_directory:dir_create_failed": {
        en: "Database file directory could not be created.",
        es: "No se pudo crear el directorio de archivos de la base de datos."
    },
    "databases.cpp:deleteDatabase:validate_last:cannot_delete_last": {
        en: "Cannot delete the last database. You must belong to at least one database.",
        es: "No se puede eliminar la última base de datos. Debes pertenecer al menos a una base de datos."
    },
    "databases.cpp:restoreDatabase:validate_existence:not_in_trash": {
        en: "The requested database is not in the trash.",
        es: "La base de datos solicitada no está en la papelera."
    },
    "databases.cpp:purgeDatabase:execute_purge:purge_failed": {
        en: "The database could not be purged.",
        es: "No se pudo purgar la base de datos."
    },

    // Users
    "users.cpp:deleteUser:validate_self_delete:cannot_delete_self": {
        en: "You cannot delete yourself.",
        es: "No puedes eliminarte a ti mismo."
    },
    "users.cpp:deleteUser:validate_last:cannot_delete_last": {
        en: "Cannot delete the last user. There must be at least one user.",
        es: "No se puede eliminar el último usuario. Debe existir al menos un usuario."
    },
    "users.cpp:modifyUser:validate_input:id_empty": {
        en: "The user ID cannot be empty.",
        es: "El id de usuario no puede estar vacío."
    },
    "users.cpp:Create_:validate_input:username_empty": {
        en: "The username cannot be empty.",
        es: "El nombre de usuario no puede estar vacío."
    },
    "users.cpp:Create_:validate_format:username_invalid": {
        en: "The username can only contain a-z, A-Z, 0-9, '_', '.', '@', no spaces.",
        es: "El nombre de usuario solo puede tener a-z, A-Z, 0-9, '_', '.', '@', sin espacios en blanco."
    },
    "users.cpp:Create_:validate_input:password_empty": {
        en: "The password cannot be empty.",
        es: "La contraseña no puede estar vacía."
    },
    "users.cpp:Create_:validate_input:password_too_short": {
        en: "The password must be at least 8 characters.",
        es: "La contraseña no puede ser menor a 8 dígitos."
    },
    "users.cpp:modifyPassword:validate_input:passwords_mismatch": {
        en: "The passwords do not match.",
        es: "Las contraseñas no coinciden."
    },
    "users.cpp:modifyPassword:validate_current:current_password_incorrect": {
        en: "The current password is incorrect.",
        es: "La contraseña actual es incorrecta."
    },
    "users.cpp:modifyUser:validate_input:status_empty": {
        en: "The status cannot be empty.",
        es: "El estado no puede estar vacío."
    },
    "users.cpp:Create_:validate_uniqueness:duplicate_username": {
        en: "This username is already registered.",
        es: "Este nombre de usuario ya está registrado."
    },
    "users.cpp:modifyUser:execute_update:update_failed": {
        en: "Failed to update user.",
        es: "Error al modificar el usuario."
    },
    "users.cpp:Create_:execute_create:create_failed": {
        en: "An error occurred while saving the user.",
        es: "Hubo un error al guardar el usuario."
    },
    "users.cpp:modifyPassword:execute_update:update_failed": {
        en: "An error occurred while modifying the password.",
        es: "Hubo un error al modificar la contraseña."
    },

    // Groups
    "groups.cpp:deleteGroup:validate_last:cannot_delete_last": {
        en: "Cannot delete the last group. There must be at least one group.",
        es: "No se puede eliminar el último grupo. Debe existir al menos un grupo."
    },
    "groups.cpp:Create_:validate_input:name_empty": {
        en: "The group name cannot be empty.",
        es: "El nombre de grupo no puede estar vacío."
    },
    "groups.cpp:Create_:validate_uniqueness:duplicate_name": {
        en: "This group is already registered.",
        es: "Este grupo ya está registrado."
    },
    "groups.cpp:Create_:execute_create:create_failed": {
        en: "Failed to create group.",
        es: "Error al crear el grupo."
    },
    "groups.cpp:Add:validate_input:preset_invalid": {
        en: "The permissions preset is not valid.",
        es: "El preset de permisos no es válido."
    },
    "groups.cpp:Add:validate_existence:copy_from_not_found": {
        en: "The group you are trying to copy the permissions from does not exist.",
        es: "El grupo del que intenta copiar los permisos no existe."
    },

    // Permissions
    "permissions.cpp:Create_:validate_input:endpoint_empty": {
        en: "The endpoint cannot be empty.",
        es: "El endpoint no puede estar vacío."
    },
    "permissions.cpp:Create_:validate_uniqueness:duplicate_in_group": {
        en: "This permission is already registered in this group.",
        es: "Este permiso ya está registrado en este grupo."
    },
    "permissions.cpp:Create_:validate_ownership:user_not_owner": {
        en: "The permission you are trying to delete does not exist.",
        es: "El permiso al que intenta borrar no existe."
    },
    "permissions.cpp:Create_:execute_create:create_failed": {
        en: "Failed to create permission.",
        es: "Error al crear el permiso."
    },
    "permissions.cpp:Sync:validate_input:group_empty": {
        en: "The group ID cannot be empty.",
        es: "El identificador del grupo no puede estar vacío."
    },
    "permissions.cpp:Sync:validate_existence:group_not_found": {
        en: "The group you are trying to synchronize does not exist.",
        es: "El grupo que intenta sincronizar no existe."
    },
    "permissions.cpp:Sync:execute_sync:sync_failed": {
        en: "Failed to synchronize the permissions of the group.",
        es: "Error al sincronizar los permisos del grupo."
    },

    // Data
    "data.cpp:importData:validate_permission:columns_add_no_permission": {
        en: "You do not have permission to add columns, so the new columns of this import cannot be created.",
        es: "No tiene permiso para agregar columnas, por lo que no se pueden crear las columnas nuevas de esta importación."
    },
    "data.cpp:importData:validate_new_columns:invalid_definition": {
        en: "The definition of the new columns is not valid.",
        es: "La definición de las columnas nuevas no es válida."
    },
    "data.cpp:importData:validate_new_columns:column_name_empty": {
        en: "The name of a new column cannot be empty.",
        es: "El nombre de una columna nueva no puede estar vacío."
    },
    "data.cpp:importData:validate_new_columns:column_name_too_long": {
        en: "The name of a new column cannot be longer than 100 characters.",
        es: "El nombre de una columna nueva no puede superar los 100 caracteres."
    },
    "data.cpp:importData:validate_new_columns:column_name_duplicate": {
        en: "The name of a new column is already used by another column of this table.",
        es: "El nombre de una columna nueva ya está en uso por otra columna de esta tabla."
    },
    "data.cpp:importData:create_new_columns:column_create_failed": {
        en: "The new column could not be created.",
        es: "No se pudo crear la columna nueva."
    },
    "data.cpp:duplicateRecords:validate_input:record_identifier_empty": {
        en: "Select at least one record to duplicate.",
        es: "Selecciona al menos un registro para duplicar."
    },
    "data.cpp:duplicateRecords:validate_existence:record_not_found": {
        en: "The record to duplicate no longer exists.",
        es: "El registro que se quiere duplicar ya no existe."
    },
    "data.cpp:duplicateRecords:execute_duplicate:duplicate_failed": {
        en: "The record could not be duplicated. Check the unique values of the table.",
        es: "No se pudo duplicar el registro. Revisa los valores únicos de la tabla."
    },
    "data.cpp:checkPermissions:verify_state:resource_read_only": {
        en: "This resource is in read-only mode: its records can be read but not changed.",
        es: "Este recurso está en modo solo lectura: sus registros se pueden leer pero no modificar."
    },
    "data.cpp:checkPermissions:verify_state:resource_maintenance": {
        en: "This resource is under maintenance: its records are temporarily unavailable.",
        es: "Este recurso está en mantenimiento: sus registros no están disponibles temporalmente."
    },
    "data.cpp:checkPermissions:verify_state:resource_archived": {
        en: "This resource is archived: its records are not available.",
        es: "Este recurso está archivado: sus registros no están disponibles."
    },
    "data.cpp:deleteRecord:execute_delete:delete_failed": {
        en: "The record could not be deleted.",
        es: "No se pudo eliminar el registro."
    },
    "data.cpp:trashRecord:validate_existence:not_in_trash": {
        en: "The requested record is not in the trash.",
        es: "El registro solicitado no está en la papelera."
    },
    "data.cpp:restoreRecord:execute_restore:restore_failed": {
        en: "The record could not be restored.",
        es: "No se pudo restaurar el registro."
    },
    "data.cpp:purgeRecord:execute_purge:purge_failed": {
        en: "The trash could not be purged.",
        es: "No se pudo purgar la papelera."
    },

    // Columns
    "columns.cpp:deleteColumn:validate_last:cannot_delete_last": {
        en: "Cannot delete the last column. A table must have at least one column.",
        es: "No se puede eliminar la última columna. Una tabla debe tener al menos una columna."
    },
    "columns.cpp:modifyColumn:validate_type_change:data_loss_risk": {
        en: "Changing the column type would clear some existing values. Send the request again with confirm_data_loss=true to proceed.",
        es: "Cambiar el tipo de columna borraría algunos valores existentes. Envíe la solicitud nuevamente con confirm_data_loss=true para continuar."
    },
    "columns.cpp:modifyColumn:validate_type_change:required_would_lose_data": {
        en: "The column cannot be required because some values cannot be converted to the new type. Use a nullable column or fix those values first.",
        es: "La columna no puede ser obligatoria porque algunos valores no se pueden convertir al nuevo tipo. Use una columna opcional o corrija esos valores primero."
    },
    "columns.cpp:modifyColumn:execute_type_change:migration_failed": {
        en: "The column type could not be changed. The original data was kept unchanged.",
        es: "No se pudo cambiar el tipo de columna. Los datos originales se conservaron sin cambios."
    },
    "columns.cpp:modifyColumn:validate_link:link_table_missing": {
        en: "A selection column must link to a table to hold references.",
        es: "Una columna de selección debe enlazar a una tabla para contener referencias."
    },
    "columns.cpp:modifyColumn:validate_link:linked_table_without_display": {
        en: "The linked table has no column that can show its records. Add a column to that table first.",
        es: "La tabla enlazada no tiene ninguna columna para mostrar sus registros. Agregue primero una columna a esa tabla."
    },
    "columns.cpp:modifyColumn:validate_type_change:create_records_confirm": {
        en: "The change would create ${values_to_create} records in the linked table and link ${values_to_link} existing values. Send the request again with confirm_create_records=true to proceed.",
        es: "El cambio crearía ${values_to_create} registros en la tabla enlazada y enlazaría ${values_to_link} valores existentes. Envíe la solicitud nuevamente con confirm_create_records=true para continuar."
    },
    "columns.cpp:modifyColumn:execute_type_change:create_records_failed": {
        en: "The records needed by the linked column could not be created. Nothing was changed.",
        es: "No se pudieron crear los registros necesarios para la columna enlazada. No se cambió nada."
    },
    "columns.cpp:modifyColumn:validate_type_change:date_format_invalid": {
        en: "The format of the stored dates is not supported. The accepted formats are YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, MM/DD/YYYY, DD.MM.YYYY and YYYY/MM/DD.",
        es: "El formato de las fechas almacenadas no es compatible. Los formatos aceptados son YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, MM/DD/YYYY, DD.MM.YYYY y YYYY/MM/DD."
    },
    "columns.cpp:modifyColumn:validate_default:incompatible_with_type": {
        en: "The default value is not compatible with the column type.",
        es: "El valor por defecto no es compatible con el tipo de columna."
    },
    "columns.cpp:deleteColumn:validate_display:is_display_column": {
        en: "Cannot delete this column because it is set as the display column for the table. Please set another column as the display column first.",
        es: "No se puede eliminar esta columna porque está configurada como columna de visualización de la tabla. Configure otra columna como columna de visualización primero."
    },
    "columns.cpp:modifyColumn:validate_required:existing_nulls": {
        en: "The column cannot be required because it already contains empty values. Fill them before changing it.",
        es: "La columna no puede ser obligatoria porque ya contiene valores vacíos. Complételos antes de cambiarla."
    },
    "columns.cpp:validateColumn:validate_options:options_empty": {
        en: "A simple selection column must have at least one option.",
        es: "Una columna de selección simple debe tener al menos una opción."
    },
    "columns.cpp:validateColumn:validate_options:options_invalid": {
        en: "The options of the column are not valid.",
        es: "Las opciones de la columna no son válidas."
    },
    "columns.cpp:validateColumn:validate_options:default_not_in_options": {
        en: "The default value must be one of the column options.",
        es: "El valor por defecto debe ser una de las opciones de la columna."
    },
    "columns.cpp:deleteColumn:execute_delete:delete_failed": {
        en: "The column could not be deleted.",
        es: "No se pudo eliminar la columna."
    },
    "columns.cpp:validateColumnName:validate_uniqueness:name_taken": {
        en: "A column with this name already exists in this table.",
        es: "Ya existe una columna con este nombre en esta tabla."
    },
    "columns.cpp:restoreColumn:validate_existence:not_in_trash": {
        en: "The requested column cannot be restored from the trash.",
        es: "La columna solicitada no se puede restaurar desde la papelera."
    },
    "columns.cpp:purgeColumn:execute_purge:purge_failed": {
        en: "The column could not be purged.",
        es: "No se pudo purgar la columna."
    },

    // Views
    "views.cpp:deleteView:validate_last:cannot_delete_last": {
        en: "Cannot delete the last view. A table must have at least one view.",
        es: "No se puede eliminar la última vista. Una tabla debe tener al menos una vista."
    },
    "views.cpp:setDefaultView:validate_existence:not_in_table": {
        en: "The view you are trying to set as default does not exist in this table.",
        es: "La vista que intentas marcar como predeterminada no existe en esta tabla."
    },
    "views.cpp:setDefaultView:validate_input:table_id_empty": {
        en: "The table identifier cannot be empty.",
        es: "El identificador de la tabla no puede estar vacío."
    },
    "views.cpp:validateViewName:validate_uniqueness:name_taken": {
        en: "A view with this name already exists in this table.",
        es: "Ya existe una vista con este nombre en esta tabla."
    },
    "views.cpp:restoreView:validate_existence:not_in_trash": {
        en: "The requested view cannot be restored from the trash.",
        es: "La vista solicitada no se puede restaurar desde la papelera."
    },
    "views.cpp:purgeView:execute_purge:purge_failed": {
        en: "The view could not be purged.",
        es: "No se pudo purgar la vista."
    },

    // Tables
    "tables.cpp:readTable:validate_input:id_empty": {
        en: "The table identifier cannot be empty.",
        es: "El identificador de tabla no puede estar vacío."
    },
    "tables.cpp:readTable:validate_existence:not_found": {
        en: "The requested table does not exist.",
        es: "La tabla solicitada no existe."
    },
    "tables.cpp:Create_:execute_create:create_failed": {
        en: "Failed to create the table.",
        es: "No se pudo crear la tabla."
    },
    "tables.cpp:modifyTable:execute_update:update_failed": {
        en: "Failed to update the table.",
        es: "Error al actualizar la tabla."
    },
    "tables.cpp:deleteTable:execute_delete:delete_failed": {
        en: "Failed to delete the table.",
        es: "Error al eliminar la tabla."
    },
    "tables.cpp:duplicateTable:execute_duplicate:duplicate_failed": {
        en: "Failed to duplicate the table.",
        es: "No se pudo duplicar la tabla."
    },
    "tables.cpp:duplicateTable:validate_uniqueness:name_taken": {
        en: "A table with this name already exists in this database.",
        es: "Ya existe una tabla con este nombre en esta base de datos."
    },
    "tables.cpp:validateTableName:validate_uniqueness:name_taken": {
        en: "A table with this name already exists in this database.",
        es: "Ya existe una tabla con este nombre en esta base de datos."
    },
    "tables.cpp:restoreTable:validate_existence:not_in_trash": {
        en: "The requested table cannot be restored from the trash.",
        es: "La tabla solicitada no se puede restaurar desde la papelera."
    },
    "tables.cpp:purgeTable:execute_purge:purge_failed": {
        en: "The table could not be purged.",
        es: "No se pudo purgar la tabla."
    },

    // Auth
    "backend_handler.cpp:handleRequest:validate_session:session_not_found": {
        en: "Session not found.",
        es: "Sesión no encontrada."
    },
    "backend_handler.cpp:handleRequest:validate_endpoint:endpoint_not_found": {
        en: "The requested endpoint is not available.",
        es: "El endpoint solicitado no está disponible."
    },
    "backend_handler.cpp:handleRequest:validate_permission:no_permission": {
        en: "The user does not have permissions to perform this operation.",
        es: "No posee los permisos para realizar esta operación."
    },
    "backend_handler.cpp:handleRequest:validate_user:user_inactive": {
        en: "The user is inactive.",
        es: "El usuario está inactivo."
    },
    "backend_handler.cpp:handleRequest:validate_method:bad_method": {
        en: "The client provided a bad HTTP method.",
        es: "El cliente proporcionó un método HTTP incorrecto."
    },
    "login_handler.cpp:handleLogin:authenticate:login_failed": {
        en: "Login failed. Invalid credentials.",
        es: "Error de inicio de sesión. Credenciales inválidas."
    },
    "login_handler.cpp:handleLogin:authorize:unauthorized": {
        en: "Unauthorized user or wrong username/password.",
        es: "Usuario no autorizado o usuario/contraseña incorrectos."
    },

    // Server
    "root_handler.cpp:handleRequest:catch_all:internal_error": {
        en: "An unexpected error occurred.",
        es: "Ocurrió un error inesperado."
    },
    "root_handler.cpp:handleRequest:catch_mysql:mysql_error": {
        en: "MySQL error occurred.",
        es: "Error de MySQL."
    },
    "root_handler.cpp:handleRequest:catch_json:json_error": {
        en: "JSON error occurred.",
        es: "Error de JSON."
    },
    "root_handler.cpp:handleRequest:catch_runtime:runtime_error": {
        en: "Runtime error occurred.",
        es: "Error de ejecución."
    },
    "root_handler.cpp:handleRequest:catch_out_of_range:out_of_range": {
        en: "Out of range error occurred.",
        es: "Error de fuera de rango."
    },
    "root_handler.cpp:handleRequest:unexpected:service_unavailable": {
        en: "Service unavailable.",
        es: "Servicio no disponible."
    },
    "root_handler.cpp:handleRequest:setup:no_request": {
        en: "Server request not available.",
        es: "Solicitud del servidor no disponible."
    },
    "root_handler.cpp:handleRequest:setup:no_response": {
        en: "Server response not available.",
        es: "Respuesta del servidor no disponible."
    },
    "function.cpp:Process_:switch_method:bad_http_method": {
        en: "The client provided a bad HTTP method.",
        es: "El cliente proporcionó un método HTTP incorrecto."
    },

    // General
    "general.cpp:readLogo:execute_read:logo_read_failed": {
        en: "Error reading the logo.",
        es: "Error al leer el logo."
    },
    "general.cpp:saveLogo:execute_save:logo_save_failed": {
        en: "Error saving the logo.",
        es: "Error al guardar el logo."
    },
    "general.cpp:generateApiKey:execute_generate:api_key_failed": {
        en: "Error generating the API key.",
        es: "Error al generar la API key."
    },
    "general.cpp:uploadFile:validate_type:file_not_supported": {
        en: "File not supported, must be png, jpg or jpeg format.",
        es: "Archivo no soportado, debe ser formato png, jpg o jpeg."
    },
    "general.cpp:uploadFile:validate_size:size_exceeded": {
        en: "The file must be less than 5 MB.",
        es: "El archivo debe ser de menos de 5 MB."
    },

    // Forms
    "forms.cpp:readForm:validate_existence:form_not_found": {
        en: "Form not found.",
        es: "Formulario no encontrado."
    },
    "forms.cpp:readForm:validate_input:table_identifier_empty": {
        en: "The table identifier is required.",
        es: "El identificador de la tabla es obligatorio."
    },
    "forms.cpp:readLinkedTableData:validate_input:link_origin_required": {
        en: "This endpoint is only available for linked column data.",
        es: "Este endpoint solo está disponible para datos de columnas enlazadas."
    },
    "forms.cpp:readLinkedTableData:validate_link:linked_table_not_allowed": {
        en: "The linked table is not available on this form.",
        es: "La tabla enlazada no está disponible en este formulario."
    },
    "forms.cpp:readForm:execute_request:internal_request_failed": {
        en: "The form could not be processed.",
        es: "No se pudo procesar el formulario."
    },
    "forms.cpp:checkPublicFormEnabled:verify_state:resource_unavailable": {
        en: "This form is temporarily unavailable.",
        es: "Este formulario no está disponible temporalmente."
    },

    // Action/Function
    "action.cpp:Work_:execute_action:action_failed": {
        en: "Action failed.",
        es: "La acción falló."
    },
    "action.cpp:Work_:setup_request:setup_request_failed": {
        en: "Failed to set up the request.",
        es: "Error al configurar la solicitud."
    },
    "action.cpp:Work_:setup_response:setup_response_failed": {
        en: "Failed to set up the response.",
        es: "Error al configurar la respuesta."
    },
    "action.cpp:Work_:execute_action:internal_error": {
        en: "An internal error occurred while executing the action.",
        es: "Ocurrió un error interno al ejecutar la acción."
    },
    "function.cpp:Process_:setup_request:setup_request_failed": {
        en: "Failed to set up the request.",
        es: "Error al configurar la solicitud."
    },
    "function.cpp:Process_:setup_response:setup_response_failed": {
        en: "Failed to set up the response.",
        es: "Error al configurar la respuesta."
    },
    "function.cpp:Process_:dispatch:no_final_action": {
        en: "The function does not have a final action to respond with.",
        es: "La función no tiene una acción final con la que responder."
    },
    "function.cpp:Process_:dispatch:no_custom_process": {
        en: "The function does not have a custom process to respond with.",
        es: "La función no tiene un proceso personalizado con el que responder."
    },
    "function.cpp:Process_:catch_unknown:unknown_error": {
        en: "An unknown error occurred while processing the request.",
        es: "Ocurrió un error desconocido al procesar la solicitud."
    },

    // Row Policies
    "row_policy.cpp:validatePolicy:validate_input:table_id_empty": {
        en: "The table identifier cannot be empty.",
        es: "El identificador de tabla no puede estar vacío."
    },
    "row_policy.cpp:validatePolicy:validate_input:column_empty": {
        en: "The filter column cannot be empty.",
        es: "La columna de filtro no puede estar vacía."
    },
    "row_policy.cpp:validatePolicy:validate_input:operator_invalid": {
        en: "The filter operator is invalid.",
        es: "El operador de filtro no es válido."
    },
    "row_policy.cpp:validatePolicy:validate_input:value_empty": {
        en: "The filter value cannot be empty.",
        es: "El valor de filtro no puede estar vacío."
    },
    "row_policy.cpp:validatePolicy:validate_input:target_type_invalid": {
        en: "The target type is invalid.",
        es: "El tipo de destino no es válido."
    },
    "row_policy.cpp:validatePolicy:validate_input:action_type_invalid": {
        en: "The action type is invalid.",
        es: "El tipo de acción no es válido."
    },
    "row_policy.cpp:modifyPolicy:validate_existence:not_found": {
        en: "The row policy was not found.",
        es: "La política de fila no fue encontrada."
    },
    "row_policy.cpp:validatePolicyName:validate_uniqueness:name_taken": {
        en: "A row policy with this name already exists in this table.",
        es: "Ya existe una política de fila con este nombre en esta tabla."
    },
    "row_policy.cpp:addPolicy:execute_create:create_failed": {
        en: "Failed to create the row policy.",
        es: "Error al crear la política de fila."
    },
    "row_policy.cpp:modifyPolicy:execute_update:update_failed": {
        en: "Failed to update the row policy.",
        es: "Error al actualizar la política de fila."
    },
    "row_policy.cpp:deletePolicy:execute_delete:delete_failed": {
        en: "Failed to delete the row policy.",
        es: "Error al eliminar la política de fila."
    },
    "row_policy.cpp:loadPolicies:execute_load:load_failed": {
        en: "Failed to load row policies.",
        es: "Error al cargar las políticas de fila."
    },

    // Favorites
    "favorites.cpp:addFavorite:execute_create:create_failed": {
        en: "Failed to add the favorite.",
        es: "Error al añadir el favorito."
    },
    "favorites.cpp:deleteFavorite:execute_delete:delete_failed": {
        en: "Failed to delete the favorite.",
        es: "Error al eliminar el favorito."
    },

    // Schema export/import
    "schema.cpp:Export:execute_export:export_failed": {
        en: "The database schema could not be exported.",
        es: "No se pudo exportar el esquema de la base de datos."
    },
    "schema.cpp:Import:validate_input:file_missing": {
        en: "Attach a .json file with the schema to import.",
        es: "Adjunta un archivo .json con el esquema a importar."
    },
    "schema.cpp:Import:validate_input:file_too_big": {
        en: "The schema file must be less than 5 MB.",
        es: "El archivo de esquema debe pesar menos de 5 MB."
    },
    "schema_importer.cpp:Import_:validate_envelope:invalid_document": {
        en: "The file is not a valid StructBX schema document.",
        es: "El archivo no es un documento de esquema de StructBX válido."
    },
    "schema_importer.cpp:Import_:validate_envelope:unsupported_version": {
        en: "The schema format version of the file is not supported by this installation.",
        es: "La versión de formato del esquema no está soportada por esta instalación."
    },
    "schema_importer.cpp:Import_:validate_identifiers:identifier_invalid": {
        en: "The file contains an identifier that is not valid.",
        es: "El archivo contiene un identificador que no es válido."
    },
    "schema_importer.cpp:Import_:execute_import:import_failed": {
        en: "The schema could not be imported.",
        es: "No se pudo importar el esquema."
    },
    "schema_importer.cpp:Import_:validate_destination:target_invalid": {
        en: "The destination database identifier is not valid.",
        es: "El identificador de la base de datos de destino no es válido."
    },
    "schema_importer.cpp:Import_:validate_destination:no_database_access": {
        en: "The user does not have access to the destination database.",
        es: "El usuario no tiene acceso a la base de datos de destino."
    },

    // Database transfer (schema + rows + files as a single .structbx bundle)
    "database_transfer_exporter.cpp:Export_:execute_export:export_failed": {
        en: "The database could not be exported.",
        es: "No se pudo exportar la base de datos."
    },
    "database_transfer_exporter.cpp:Export_:validate_access:no_database_access": {
        en: "The user does not have access to this database.",
        es: "El usuario no tiene acceso a esta base de datos."
    },
    "transfer.cpp:Import:validate_input:file_missing": {
        en: "Attach a .structbx file with the database transfer.",
        es: "Adjunta un archivo .structbx con la transferencia de la base de datos."
    },
    "transfer.cpp:Import:validate_input:file_too_big": {
        en: "The transfer file exceeds the configured maximum size.",
        es: "El archivo de transferencia supera el tamaño máximo configurado."
    },
    "transfer.cpp:Import:validate_input:temp_file_missing": {
        en: "The uploaded transfer file could not be read by the server.",
        es: "El servidor no pudo leer el archivo de transferencia subido."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:invalid_bundle": {
        en: "The file is not a valid StructBX database transfer.",
        es: "El archivo no es una transferencia de base de datos de StructBX válida."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:archive_unreadable": {
        en: "The transfer archive could not be read; the file may be incomplete or corrupted.",
        es: "No se pudo leer el archivo de transferencia; el archivo puede estar incompleto o dañado."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:archive_incomplete": {
        en: "The transfer archive ended before all its entries were read.",
        es: "El archivo de transferencia terminó antes de leerse todas sus entradas."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:archive_too_large": {
        en: "The transfer exceeds the configured maximum size.",
        es: "La transferencia supera el tamaño máximo configurado."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:entry_unsafe": {
        en: "The transfer archive contains an entry with an unsafe name.",
        es: "El archivo de transferencia contiene una entrada con un nombre no seguro."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:entry_extract_failed": {
        en: "An entry of the transfer archive could not be written to disk.",
        es: "No se pudo escribir en disco una entrada del archivo de transferencia."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:schema_missing": {
        en: "The transfer does not contain a schema document.",
        es: "La transferencia no contiene un documento de esquema."
    },
    "database_transfer_importer.cpp:Import_:validate_bundle:unsupported_version": {
        en: "The transfer format version of the file is not supported by this installation.",
        es: "La versión de formato de la transferencia no está soportada por esta instalación."
    },
    "database_transfer_importer.cpp:Import_:validate_options:conflict_invalid": {
        en: "The conflict mode is not supported.",
        es: "El modo de conflicto no está soportado."
    },
    "database_transfer_importer.cpp:Import_:execute_import:import_failed": {
        en: "The database transfer could not be imported.",
        es: "No se pudo importar la transferencia de la base de datos."
    }
};
