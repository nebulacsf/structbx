// ═══════════════════════════════════════════════════════════════════════
// FRONTEND UI TEXT TRANSLATIONS
// ═══════════════════════════════════════════════════════════════════════
//
// Two usage patterns:
//
// 1. FROM JAVASCRIPT (controllers / submodules):
//      i18n.t('section.key')                   → "textContent"
//      i18n.t('section.key', {param: value})   → with ${param} interpolation
//      structbxi18n.t('section.key')                   → "textContent"
//      structbxi18n.t('section.key', {param: value})   → with ${param} interpolation
//
// 2. FROM HTML (data-i18n attributes):
//      data-i18n="section.key"                 → replaces textContent
//      data-i18n-html="section.key"            → replaces innerHTML
//      data-i18n-placeholder="section.key"     → replaces placeholder
//      data-i18n-title="section.key"           → replaces title
//      data-i18n-alt="section.key"             → replaces alt
//      data-i18n-aria-label="section.key"      → replaces aria-label
//
// HOW TO ADD A NEW TRANSLATION:
//   1. Pick a key with format:  section.descriptive_name
//      (e.g. "settings.database_name", "table.modal_add_column")
//   2. Decide whether it is used from JS (i18n.t()) or HTML (data-i18n)
//   3. Add it under the relevant section:
//        "settings.database_name": {
//            en: "Database",
//            es: "Base de datos"
//        }
//   4. For text containing HTML, suffix the key with _html
//      and use data-i18n-html in the HTML element.
//   5. For variable interpolation use ${name} in the string
//      and pass values as the second argument to i18n.t().
//
// NOTE: HTML-only keys are grouped at the bottom under "HTML static text".
// ═══════════════════════════════════════════════════════════════════════

export const uiTexts = {
    // Response Manager
    "response.no_permissions": {
        en: "You do not have permissions to access this resource.",
        es: "No tiene permisos para acceder a este recurso."
    },
    "response.server_error": {
        en: "There was an error communicating with the server.",
        es: "Hubo un error en la comunicación con el servidor."
    },
    "response.operation_error": {
        en: "There was an error performing the operation.",
        es: "Hubo un error al realizar la operación."
    },
    "response.target": {
        en: "Target",
        es: "Destino"
    },
    "response.server_response": {
        en: "Server response",
        es: "Respuesta del servidor"
    },
    "response.no_results": {
        en: "No results.",
        es: "Sin resultados."
    },
    "response.http_status": {
        en: "HTTP Status",
        es: "Estado HTTP"
    },
    "response.error_code": {
        en: "Error code",
        es: "Código de error"
    },
    "response.file": {
        en: "File",
        es: "Archivo"
    },
    "response.function_": {
        en: "Function",
        es: "Función"
    },
    "response.task": {
        en: "Task",
        es: "Tarea"
    },
    "response.error_id": {
        en: "Error ID",
        es: "ID de error"
    },
    "response.category": {
        en: "Category",
        es: "Categoría"
    },
    "response.error": {
        en: "Error",
        es: "Error"
    },

    // Response Manager - Targets
    "target.data_read": {
        en: "Data: Read",
        es: "Data: Leer"
    },
    "target.data_read_secondary": {
        en: "Data: Read",
        es: "Data: Leer (1)"
    },
    "target.data_add": {
        en: "Data: Add",
        es: "Data: Añadir"
    },
    "target.data_modify": {
        en: "Data: Modify",
        es: "Data: Modificar"
    },
    "target.data_delete": {
        en: "Data: Delete",
        es: "Data: Eliminar"
    },
    "target.data_duplicate": {
        en: "Data: Duplicate",
        es: "Data: Duplicar"
    },
    "target.data_import": {
        en: "Data: Import",
        es: "Data: Importar"
    },
    "target.data_columns_read": {
        en: "Data: Columns: Read",
        es: "Data: Columnas: Leer"
    },
    "target.tables_read": {
        en: "Tables: Read",
        es: "Tablas: Leer"
    },
    "target.tables_add": {
        en: "Tables: Add",
        es: "Tablas: Añadir"
    },
    "target.table_edit": {
        en: "Table: Edit",
        es: "Tablas: Editar"
    },
    "target.table_delete": {
        en: "Table: Delete",
        es: "Tablas: Eliminar"
    },
    "target.columns_read": {
        en: "Columns: Read",
        es: "Columnas: Leer"
    },
    "target.columns_add": {
        en: "Columns: Add",
        es: "Columnas: Añadir"
    },
    "target.columns_modify": {
        en: "Columns: Modify",
        es: "Columnas: Modificar"
    },
    "target.columns_delete": {
        en: "Columns: Delete",
        es: "Columnas: Eliminar"
    },
    "target.columns_visibility_modify": {
        en: "Columns: Visibility: Modify",
        es: "Columnas: Visible: Modificar"
    },
    "target.columns_position_modify": {
        en: "Columns: Position: Modify",
        es: "Columnas: Posición: Modificar"
    },
    "target.views_read": {
        en: "Views: Read",
        es: "Vistas: Leer"
    },
    "target.views_add": {
        en: "Views: Add",
        es: "Vistas: Añadir"
    },
    "target.views_modify": {
        en: "Views: Modify",
        es: "Vistas: Modificar"
    },
    "target.sorts_read": {
        en: "Sorts: Read",
        es: "Ordenamientos: Leer"
    },
    "target.sorts_add": {
        en: "Sorts: Add",
        es: "Ordenamientos: Añadir"
    },
    "target.sorts_modify": {
        en: "Sorts: Modify",
        es: "Ordenamientos: Modificar"
    },
    "target.sorts_delete": {
        en: "Sorts: Delete",
        es: "Ordenamientos: Eliminar"
    },
    "target.sorts_position_modify": {
        en: "Sorts: Position: Modify",
        es: "Ordenamientos: Posición: Modificar"
    },
    "target.sorts_visibility_modify": {
        en: "Sorts: Visibility: Modify",
        es: "Ordenamientos: Visibilidad: Modificar"
    },
    "target.filters_read": {
        en: "Filters: Read",
        es: "Filtros: Leer"
    },
    "target.filters_add": {
        en: "Filters: Add",
        es: "Filtros: Añadir"
    },
    "target.filters_modify": {
        en: "Filters: Modify",
        es: "Filtros: Modificar"
    },
    "target.filters_position_modify": {
        en: "Filters: Position: Modify",
        es: "Filtros: Posición: Modificar"
    },
    "target.instance_name_read": {
        en: "Instance name: Read",
        es: "Nombre de instancia: Leer"
    },
    "target.instance_name_modify": {
        en: "Instance name: Modify",
        es: "Nombre de instancia: Modificar"
    },
    "target.instance_logo_modify": {
        en: "Instance logo: Modify",
        es: "Logo de instancia: Modificar"
    },
    "target.current_user_read": {
        en: "Current user: Read",
        es: "Usuario actual: Leer"
    },
    "target.current_user_modify": {
        en: "Current user: Modify",
        es: "Usuario actual: Modificar"
    },
    "target.password_modify": {
        en: "Password: Modify",
        es: "Contraseña: Modificar"
    },
    "target.users_read": {
        en: "Users: Read",
        es: "Usuarios: Leer"
    },
    "target.users_add": {
        en: "Users: Add",
        es: "Usuarios: Añadir"
    },
    "target.users_modify": {
        en: "Users: Modify",
        es: "Usuarios: Modificar"
    },
    "target.users_delete": {
        en: "Users: Delete",
        es: "Usuarios: Eliminar"
    },
    "target.groups_read": {
        en: "Groups: Read",
        es: "Grupos: Leer"
    },
    "target.groups_add": {
        en: "Groups: Add",
        es: "Grupos: Añadir"
    },
    "target.groups_modify": {
        en: "Groups: Modify",
        es: "Grupos: Modificar"
    },
    "target.groups_delete": {
        en: "Groups: Delete",
        es: "Grupos: Eliminar"
    },
    "target.databases_read": {
        en: "Databases: Read",
        es: "Bases de datos: Leer"
    },
    "target.databases_add": {
        en: "Databases: Add",
        es: "Bases de datos: Añadir"
    },
    "target.db_users_read": {
        en: "DB Users: Read",
        es: "Usuarios de BD: Leer"
    },
    "target.db_users_add": {
        en: "DB Users: Add",
        es: "Usuarios de BD: Añadir"
    },
    "target.db_users_delete": {
        en: "DB Users: Delete",
        es: "Usuarios de BD: Eliminar"
    },
    "target.permissions_read": {
        en: "Permissions: Read",
        es: "Permisos: Leer"
    },
    "target.permissions_add": {
        en: "Permissions: Add",
        es: "Permisos: Añadir"
    },
    "target.permissions_delete": {
        en: "Permissions: Delete",
        es: "Permisos: Eliminar"
    },
    "target.permissions_sync": {
        en: "Permissions: Sync",
        es: "Permisos: Sincronizar"
    },
    "target.api_key_read": {
        en: "API Key: Read",
        es: "API Key: Leer"
    },
    "target.api_key_generate": {
        en: "API Key: Generate",
        es: "API Key: Generar"
    },
    "target.api_key_revoke": {
        en: "API Key: Revoke",
        es: "API Key: Revocar"
    },
    "target.settings_general": {
        en: "Settings: General",
        es: "Configuraciones: General"
    },
    "target.settings_permissions": {
        en: "Settings: Permissions",
        es: "Configuraciones: Permisos"
    },
    "target.table_permissions_add": {
        en: "Table permissions: Add",
        es: "Permisos de tabla: Añadir"
    },
    "target.table_permissions_modify": {
        en: "Table permissions: Modify",
        es: "Permisos de tabla: Modificar"
    },
    "target.table_permission_modify": {
        en: "Table permission: Modify",
        es: "Permiso de tabla: Modificar"
    },
    "target.table_permission_delete": {
        en: "Table permission: Delete",
        es: "Permiso de tabla: Eliminar"
    },
    "target.form_columns_read": {
        en: "Form: Columns: Read",
        es: "Formulario: Columnas: Leer"
    },

    // Login
    "login.database_access_failed": {
        en: "Could not access the database.",
        es: "No se pudo acceder a la base de datos."
    },
    "login.logout_failed": {
        en: "Could not log out.",
        es: "No se pudo cerrar la sesión."
    },
    "login.invalid_fields": {
        en: "There are invalid fields.",
        es: "Hay campos inválidos."
    },
    "login.success": {
        en: "Login successful. Please wait...",
        es: "Inicio de sesión exitoso. Espere..."
    },
    "login.invalid_credentials": {
        en: "Incorrect username or password.",
        es: "Usuario o contraseña incorrectos."
    },
    "login.error": {
        en: "Error logging in.",
        es: "Error al iniciar sesión."
    },

    // Base Controller
    "base.instance_name_failed": {
        en: "Could not access the instance name.",
        es: "No se pudo acceder al nombre de la instancia."
    },
    "base.database_access_failed": {
        en: "Could not access the database.",
        es: "No se pudo acceder a la base de datos."
    },
    "base.logout_failed": {
        en: "Could not log out.",
        es: "No se pudo cerrar la sesión."
    },
    "base.table_identifier_not_found": {
        en: "Table identifier not found.",
        es: "No se encontró el identificador de la tabla."
    },
    "base.none_option": {
        en: "-- None --",
        es: "-- Ninguno --"
    },
    "base.no_more_databases": {
        en: "No more databases",
        es: "No hay más bases de datos"
    },
    "base.linked_column_no_permission": {
        en: "You do not have the necessary permissions to access <b>${column_name}</b>",
        es: "No posee los permisos necesarios para acceder a <b>${column_name}</b>"
    },
    "base.linked_column_error": {
        en: "An error occurred while accessing the linked column <b>${column_name}</b>",
        es: "Hubo un error al acceder a la columna enlazada <b>${column_name}</b>"
    },
    "base.linked_column_no_data": {
        en: "No data found in the linked column <b>${column_name}</b>",
        es: "No se encontraron datos en la columna enlazada <b>${column_name}</b>"
    },
    "base.db_users_no_permission": {
        en: "You do not have the necessary permissions to access database users.",
        es: "No posee los permisos necesarios para acceder a los usuarios de la base de datos"
    },
    "base.db_users_error": {
        en: "An error occurred while accessing database users.",
        es: "Hubo un error al acceder a los usuarios de la base de datos"
    },
    "base.db_users_no_data": {
        en: "No data found when querying database users.",
        es: "No se encontraron datos al consultar los usuarios de la base de datos"
    },
    "base.confirm_title": {
        en: "Confirm",
        es: "Confirmar"
    },
    "base.confirm_continue": {
        en: "Continue",
        es: "Continuar"
    },
    "base.linked_record_created": {
        en: "\"${text}\" created.",
        es: "\"${text}\" creado."
    },
    "base.linked_record_failed": {
        en: "The record could not be created in <b>${table}</b>.",
        es: "No se pudo crear el registro en <b>${table}</b>."
    },

    // Start Controller
    "start.active": {
        en: "Active",
        es: "Activo"
    },
    "start.inactive": {
        en: "Inactive",
        es: "Inactivo"
    },
    "start.public": {
        en: "Public",
        es: "Público"
    },
    "start.internal": {
        en: "Internal",
        es: "Interno"
    },
    "start.no_tables": {
        en: "No tables available.",
        es: "No hay tablas disponibles."
    },
    "start.no_search_match": {
        en: "No tables match the search.",
        es: "Ninguna tabla coincide con la búsqueda."
    },
    "start.create_table": {
        en: "Create table",
        es: "Crear tabla"
    },
    "start.table_created": {
        en: "Table created successfully.",
        es: "Tabla creada exitosamente."
    },
    "start.table_state": {
        en: "Status",
        es: "Estado"
    },
    "start.table_records": {
        en: "Records",
        es: "Registros"
    },
    "start.created_at": {
        en: "Created at",
        es: "Creada el"
    },
    "start.database_info": {
        en: "Database Information",
        es: "Información de la base de datos"
    },
    "start.db_state": {
        en: "State",
        es: "Estado"
    },
    "start.db_size": {
        en: "DB Size",
        es: "Tamaño BD"
    },
    "start.files_size": {
        en: "Files Storage",
        es: "Almacenamiento archivos"
    },
    "start.db_description": {
        en: "Description",
        es: "Descripción"
    },
    "start.state_active": {
        en: "Active",
        es: "Activo"
    },
    "start.state_inactive": {
        en: "Inactive",
        es: "Inactivo"
    },

    // Resource state (databases and tables)
    "resource_state.label": {
        en: "Status",
        es: "Estado"
    },
    "resource_state.hint": {
        en: "The status decides whether the records of this resource can be read and changed. The structure and the settings always stay editable, so the status can be reverted.",
        es: "El estado decide si los registros de este recurso se pueden leer y modificar. La estructura y los ajustes siempre permanecen editables, de modo que el estado se puede revertir."
    },
    "resource_state.active": {
        en: "Active",
        es: "Activo"
    },
    "resource_state.active_hint": {
        en: "The records can be read and changed.",
        es: "Los registros se pueden leer y modificar."
    },
    "resource_state.read_only": {
        en: "Read only",
        es: "Solo lectura"
    },
    "resource_state.read_only_hint": {
        en: "The records can be read, but nothing can be added, changed or deleted.",
        es: "Los registros se pueden leer, pero no se puede agregar, modificar ni eliminar nada."
    },
    "resource_state.maintenance": {
        en: "Maintenance",
        es: "Mantenimiento"
    },
    "resource_state.maintenance_hint": {
        en: "The records are unavailable, but the structure and the settings stay editable.",
        es: "Los registros no están disponibles, pero la estructura y los ajustes permanecen editables."
    },
    "resource_state.archived": {
        en: "Archived",
        es: "Archivado"
    },
    "resource_state.archived_hint": {
        en: "It is hidden from the listings and unreachable; restore it from the archived section.",
        es: "Queda oculto en los listados y no es accesible; restáuralo desde la sección de archivados."
    },
    "start.public_form_enabled": {
        en: "Public form enabled",
        es: "Formulario público habilitado"
    },

    // Table Controller
    "table.no_results": {
        en: "No results.",
        es: "Sin resultados."
    },
    "table.no_tables": {
        en: "No tables available.",
        es: "Sin tablas disponibles."
    },
    "table.no_search_match": {
        en: "No tables match.",
        es: "Ninguna tabla coincide."
    },
    "table.table_state": {
        en: "Status",
        es: "Estado"
    },
    "table.table_created": {
        en: "Created",
        es: "Creada"
    },
    "table.type_label": {
        en: "Type",
        es: "Tipo"
    },
    "table.required_label": {
        en: "Required",
        es: "Obligatorio"
    },
    "table.default_label": {
        en: "Default",
        es: "Por defecto"
    },
    "table.created_label": {
        en: "Created at",
        es: "Creada el"
    },
    "table.state_active": {
        en: "Active",
        es: "Activo"
    },
    "table.state_inactive": {
        en: "Inactive",
        es: "Inactivo"
    },

    // Forms Controller
    "forms.identifier_not_found": {
        en: "Form identifier not found.",
        es: "No se encontró el identificador del formulario."
    },
    "forms.cannot_access": {
        en: 'Cannot access the form, go to <a href="/">Home</a>',
        es: 'No se puede acceder al formulario, ve a <a href="/">Inicio</a>'
    },
    "forms.cannot_display_title": {
        en: "This form cannot be displayed",
        es: "No se puede visualizar este formulario"
    },
    "forms.cannot_display_message": {
        en: "The form you are trying to open is not available. Check the link or try again in a moment.",
        es: "El formulario que intentas abrir no está disponible. Revisa el enlace o inténtalo de nuevo en unos momentos."
    },
    "forms.retry": {
        en: "Try again",
        es: "Reintentar"
    },
    "forms.go_home": {
        en: "Go to Home",
        es: "Ir a Inicio"
    },
    "forms.not_found": {
        en: "The requested form was not found.",
        es: "No se encontró el formulario solicitado."
    },
    "forms.no_columns": {
        en: "The form has no columns defined.",
        es: "El formulario no tiene columnas definidas."
    },
    "forms.no_name": {
        en: "The form has no name defined.",
        es: "El formulario no tiene un nombre definido."
    },
    "forms.response_unverified": {
        en: "The server response could not be verified.",
        es: "No se pudo verificar la respuesta del servidor."
    },
    "forms.submit_failed": {
        en: "The form could not be sent. Please try again.",
        es: "No se pudo enviar el formulario. Inténtalo de nuevo."
    },

    // Settings Controller
    "settings.api_key_copied": {
        en: "API key copied to clipboard.",
        es: "API key copiada al portapapeles."
    },
    "settings.instance_name_updated": {
        en: "Instance name updated successfully.",
        es: "Nombre de instancia modificada exitosamente."
    },
    "settings.logo_updated": {
        en: "Instance logo updated successfully.",
        es: "Logo de instancia modificada exitosamente."
    },
    "settings.users_read_failed": {
        en: "Could not access users.",
        es: "No se pudo acceder a los usuarios."
    },
    "settings.current_user_read_failed": {
        en: "Could not access the current user.",
        es: "No se pudo acceder al usuario actual."
    },
    "settings.current_user_updated": {
        en: "Current user updated successfully.",
        es: "Usuario actual modificado exitosamente."
    },
    "settings.password_updated": {
        en: "Password updated successfully.",
        es: "Contraseña modificada exitosamente."
    },
    "settings.user_created": {
        en: "User created successfully.",
        es: "Usuario creado exitosamente."
    },
    "settings.user_identifier_not_found": {
        en: "User identifier not found.",
        es: "No se encontró el identificador de usuario."
    },
    "settings.user_updated": {
        en: "User updated successfully.",
        es: "Usuario modificado exitosamente."
    },
    "settings.user_deleted": {
        en: "User deleted.",
        es: "Usuario eliminado."
    },
    "settings.groups_read_failed": {
        en: "Could not access groups.",
        es: "No se pudo acceder a grupos."
    },
    "settings.group_added": {
        en: "Group added successfully.",
        es: "Grupo agregado exitosamente."
    },
    "settings.group_identifier_not_found": {
        en: "Group identifier not found.",
        es: "No se encontró el identificador de grupo."
    },
    "settings.group_updated": {
        en: "Group updated successfully.",
        es: "Grupo modificado exitosamente."
    },
    "settings.group_deleted": {
        en: "Group deleted.",
        es: "Grupo eliminado."
    },
    "settings.database_created": {
        en: "Database created successfully.",
        es: "Base de datos creada exitosamente."
    },
    "settings.database_identifier_not_found": {
        en: "Database identifier not found.",
        es: "No se encontró el identificador de la base de datos."
    },
    "settings.database_not_found": {
        en: "Selected database not found.",
        es: "No se encontró la base de datos seleccionada."
    },
    "settings.users_available_read_failed": {
        en: "Could not access available users.",
        es: "No se pudo acceder a los usuarios disponibles."
    },
    "settings.no_users_available": {
        en: "No users available.",
        es: "No hay usuarios disponibles."
    },
    "settings.user_added": {
        en: "User added successfully.",
        es: "Usuario agregado exitosamente."
    },
    "settings.user_info_not_found": {
        en: "User information not found.",
        es: "No se encontró la información del usuario."
    },
    "settings.select_group_first": {
        en: "You must select a group first.",
        es: "Debe seleccionar un grupo primero."
    },
    "settings.database_modified": {
        en: "Database modified successfully.",
        es: "Base de datos modificada exitosamente."
    },
    "settings.database_deleted": {
        en: "Database deleted.",
        es: "Base de datos eliminada."
    },
    "settings.database_deleted_undo": {
        en: "Database deleted. You can undo this.",
        es: "Base de datos eliminada. Puedes deshacerlo."
    },
    "settings.endpoints_read_failed": {
        en: "Could not access endpoints.",
        es: "No se pudo acceder a los endpoints."
    },
    "settings.no_endpoints_available": {
        en: "No endpoints available.",
        es: "No hay endpoints disponibles."
    },
    "settings.permission_added": {
        en: "Permission added successfully.",
        es: "Permiso agregado exitosamente."
    },
    "settings.permission_endpoint_not_found": {
        en: "Permission endpoint not found.",
        es: "No se encontró el endpoint de permiso."
    },
    "settings.permission_deleted": {
        en: "Permission deleted.",
        es: "Permiso eliminado."
    },
    "settings.api_key_generated": {
        en: "API key generated successfully.",
        es: "API key generada exitosamente."
    },
    "settings.api_key_revoked": {
        en: "API key revoked successfully.",
        es: "API key revocada exitosamente."
    },

    // Data Controller
    "data.error_occurred": {
        en: "An error occurred.",
        es: "Ocurrió un error."
    },
    "data.record_identifier_not_found": {
        en: "Record identifier not found.",
        es: "No se encontró el identificador del registro."
    },
    "data.error_with_detail": {
        en: "An error occurred: ${error}.",
        es: "Ocurrió un error: ${error}."
    },
    "data.table_element_create_error": {
        en: "Error creating a table element.",
        es: "Error al crear un elemento de tabla."
    },
    "data.create_columns_first": {
        en: "You must create columns to add records.",
        es: "Debe crear columnas para agregar registros."
    },
    "data.record_saved": {
        en: "Record saved.",
        es: "Registro guardado."
    },
    "data.record_saved_hidden": {
        en: "The record was saved but is outside the current view (filter, sort or page not loaded).",
        es: "El registro se guardó, pero está fuera de la vista actual (filtro, orden o página no cargada)."
    },
    "data.record_updated": {
        en: "Record updated.",
        es: "Registro Actualizado."
    },
    "data.record_deleted": {
        en: "Record deleted.",
        es: "Registro eliminado."
    },
    "data.export_successful": {
        en: "Export successful.",
        es: "Exportación exitosa."
    },
    "data.copied": {
        en: "Copied to clipboard.",
        es: "Copiado al portapapeles."
    },
    "data.copy_identifier_title": {
        en: "Copy identifier to clipboard",
        es: "Copiar identificador al portapapeles"
    },
    "data.copy_identifier_failed": {
        en: "Could not copy the identifier.",
        es: "No se pudo copiar el identificador."
    },
    "data.download_error": {
        en: "Error downloading file: ${error}.",
        es: "Error al descargar el archivo: ${error}."
    },
    "data.linked_detail_title": {
        en: "Linked record",
        es: "Registro enlazado"
    },
    "data.linked_detail_loading": {
        en: "Loading record...",
        es: "Cargando registro..."
    },
    "data.linked_detail_from": {
        en: "From ${table}",
        es: "De ${table}"
    },
    "data.linked_preview_hint": {
        en: "Click the value to see the full record",
        es: "Haz clic en el valor para ver el registro completo"
    },
    "data.linked_detail_unavailable": {
        en: "This record cannot be shown. It may have been deleted or you do not have permission to read the linked table.",
        es: "No se puede mostrar este registro. Puede haber sido eliminado o no tener permiso para leer la tabla enlazada."
    },

    // Color names (for data_controller.js color picker)
    "color.primary_blue": { en: "Primary Blue", es: "Azul Principal" },
    "color.dark_blue": { en: "Dark Blue", es: "Azul Oscuro" },
    "color.light_blue": { en: "Light Blue", es: "Azul Claro" },
    "color.purple": { en: "Purple", es: "Púrpura" },
    "color.pink": { en: "Pink", es: "Rosa" },
    "color.turquoise": { en: "Turquoise", es: "Turquesa" },
    "color.red": { en: "Red", es: "Rojo" },
    "color.orange": { en: "Orange", es: "Naranja" },
    "color.yellow": { en: "Yellow", es: "Amarillo" },
    "color.green": { en: "Green", es: "Verde" },
    "color.navy_blue": { en: "Navy Blue", es: "Azul Marino" },
    "color.night_blue": { en: "Night Blue", es: "Azul Noche" },
    "color.coral": { en: "Coral", es: "Coral" },
    "color.lilac": { en: "Lilac", es: "Lila" },
    "color.sky_blue": { en: "Sky Blue", es: "Celeste" },
    "color.cyan": { en: "Cyan", es: "Cian" },
    "color.lime_yellow": { en: "Lime Yellow", es: "Amarillo Limón" },
    "color.hot_pink": { en: "Hot Pink", es: "Rosa Fuerte" },
    "color.wine_red": { en: "Wine Red", es: "Rojo Vino" },
    "color.teal": { en: "Teal", es: "Verde Azulado" },
    "color.sea_green": { en: "Sea Green", es: "Verde Mar" },
    "color.pastel_green": { en: "Pastel Green", es: "Verde Pastel" },
    "color.beige": { en: "Beige", es: "Beige" },
    "color.ochre": { en: "Ochre", es: "Ocre" },
    "color.brown": { en: "Brown", es: "Marrón" },
    "color.terracotta": { en: "Terracotta", es: "Terracota" },
    "color.rust_red": { en: "Rust Red", es: "Rojo Óxido" },
    "color.vibrant_purple": { en: "Vibrant Purple", es: "Púrpura Vibrante" },
    "color.burnt_orange": { en: "Burnt Orange", es: "Naranja Quemado" },
    "color.blue_gray": { en: "Blue Gray", es: "Gris Azulado" },
    "color.jade_green": { en: "Jade Green", es: "Verde Jade" },
    "color.lime_green": { en: "Lime Green", es: "Verde Lima" },
    "color.mustard_yellow": { en: "Mustard Yellow", es: "Amarillo Mostaza" },
    "color.pumpkin_orange": { en: "Pumpkin Orange", es: "Naranja Calabaza" },
    "color.fire_red": { en: "Fire Red", es: "Rojo Fuego" },
    "color.cobalt_blue": { en: "Cobalt Blue", es: "Azul Cobalto" },
    "color.violet": { en: "Violet", es: "Violeta" },
    "color.bright_blue": { en: "Bright Blue", es: "Azul Brillante" },
    "color.neon_orange": { en: "Neon Orange", es: "Naranja Neón" },
    "color.neon_pink": { en: "Neon Pink", es: "Rosa Neón" },
    "color.electric_purple": { en: "Electric Purple", es: "Púrpura Eléctrico" },
    "color.electric_blue": { en: "Electric Blue", es: "Azul Eléctrico" },
    "color.electric_yellow": { en: "Electric Yellow", es: "Amarillo Eléctrico" },
    "color.electric_orange": { en: "Electric Orange", es: "Naranja Eléctrico" },
    "color.magenta": { en: "Magenta", es: "Magenta" },
    "color.grayish_green": { en: "Grayish Green", es: "Verde Grisáceo" },
    "color.gray_blue": { en: "Gray Blue", es: "Azul Gris" },
    "color.salmon": { en: "Salmon", es: "Salmón" },
    "color.apple_green": { en: "Apple Green", es: "Verde Manzana" },
    "color.gold": { en: "Gold", es: "Oro" },
    "color.emerald": { en: "Emerald", es: "Esmeralda" },
    "color.pumpkin": { en: "Pumpkin", es: "Calabaza" },
    "color.slate": { en: "Slate", es: "Pizarra" },
    "color.steel_blue": { en: "Steel Blue", es: "Azul Acero" },
    "color.crimson": { en: "Crimson", es: "Carmesí" },

    // Columns Controller
    "columns.no": { en: "No", es: "No" },
    "columns.yes": { en: "Yes", es: "Sí" },
    "columns.type_text": { en: "Text", es: "Texto" },
    "columns.type_long_text": { en: "Long Text", es: "Texto largo" },
    "columns.type_integer": { en: "Integer", es: "Número entero" },
    "columns.type_decimal": { en: "Decimal", es: "Número decimal" },
    "columns.type_date": { en: "Date", es: "Fecha" },
    "columns.type_time": { en: "Time", es: "Hora" },
    "columns.type_timestamp": { en: "Date and time", es: "Fecha y hora" },
    "columns.type_file": { en: "File", es: "Archivo" },
    "columns.type_image": { en: "Image", es: "Imagen" },
    "columns.type_select": { en: "Selection", es: "Selección" },
    "columns.type_simple_selection": { en: "Simple Selection", es: "Selección simple" },
    "columns.options": { en: "Options", es: "Opciones" },
    "columns.options_placeholder": { en: "One option per line", es: "Una opción por línea" },
    "columns.options_hint": { en: "Each line becomes an available value. Commas and semicolons are also separators.", es: "Cada línea se convierte en un valor disponible. Las comas y los punto y coma también son separadores." },
    "columns.multiple": { en: "Allow multiple values", es: "Permitir varios valores" },
    "columns.options_required": { en: "You must add at least one option.", es: "Debe agregar al menos una opción." },
    "columns.type_user": { en: "User", es: "Usuario" },
    "columns.type_current_user": { en: "Current User", es: "Usuario actual" },
    "columns.type_created_at": { en: "Created At", es: "Fecha de creación" },
    "columns.type_updated_at": { en: "Updated At", es: "Fecha de actualización" },
    "columns.type_text_hint": {
        en: "Short text of up to 500 characters.",
        es: "Texto corto de hasta 500 caracteres."
    },
    "columns.type_long_text_hint": {
        en: "Long text without a fixed limit.",
        es: "Texto largo sin un límite fijo."
    },
    "columns.type_integer_hint": {
        en: "Whole number, without decimals.",
        es: "Número entero, sin decimales."
    },
    "columns.type_decimal_hint": {
        en: "Number with decimals.",
        es: "Número con decimales."
    },
    "columns.type_date_hint": {
        en: "Calendar date, stored as YYYY-MM-DD.",
        es: "Fecha del calendario, guardada como AAAA-MM-DD."
    },
    "columns.type_time_hint": {
        en: "Time of day, without a date.",
        es: "Hora del día, sin fecha."
    },
    "columns.type_timestamp_hint": {
        en: "A date and a time together.",
        es: "Una fecha y una hora juntas."
    },
    "columns.type_file_hint": {
        en: "Keeps a file attached to the record.",
        es: "Guarda un archivo adjunto al registro."
    },
    "columns.type_image_hint": {
        en: "Keeps an image and shows it in the record.",
        es: "Guarda una imagen y la muestra en el registro."
    },
    "columns.type_select_hint": {
        en: "Values taken from records of another table.",
        es: "Valores tomados de registros de otra tabla."
    },
    "columns.type_simple_selection_hint": {
        en: "Fixed list of values defined in this column.",
        es: "Lista fija de valores definida en esta columna."
    },
    "columns.type_user_hint": {
        en: "Links the record to a user of the instance.",
        es: "Enlaza el registro con un usuario de la instancia."
    },
    "columns.type_current_user_hint": {
        en: "Written automatically with the user who saves the record.",
        es: "Se escribe automáticamente con el usuario que guarda el registro."
    },
    "columns.type_created_at_hint": {
        en: "Written automatically when the record is created.",
        es: "Se escribe automáticamente al crear el registro."
    },
    "columns.type_updated_at_hint": {
        en: "Written automatically every time the record is updated.",
        es: "Se escribe automáticamente cada vez que se actualiza el registro."
    },
    "columns.link_tables_failed": {
        en: "Could not access tables to link.",
        es: "No se pudo acceder a los tabla a enlazar."
    },
    "columns.link_table_required": {
        en: "You must specify the table to link.",
        es: "Debe especificar la tabla a enlazar."
    },
    "columns.column_created": {
        en: "Column created successfully.",
        es: "Columna creada exitosamente."
    },
    "columns.new_table_name_required": {
        en: "The new table name must be at least 3 characters.",
        es: "El nombre de la nueva tabla debe tener al menos 3 caracteres."
    },
    "columns.new_table_failed": {
        en: "The new table could not be created.",
        es: "No se pudo crear la nueva tabla."
    },
    "columns.new_table_created": {
        en: "Table \"${name}\" created.",
        es: "Tabla \"${name}\" creada."
    },
    "columns.new_column": {
        en: "New column",
        es: "Nueva columna"
    },
    "columns.column_identifier_not_found": {
        en: "Column identifier not found.",
        es: "No se encontró el identificador de la columna."
    },
    "columns.column_updated": {
        en: "Column updated successfully.",
        es: "Columna modificada exitosamente."
    },
    "columns.column_deleted": {
        en: "Column deleted.",
        es: "Columna eliminada."
    },
    "columns.type_change_data_loss_warning": {
        en: "${count} of ${total} existing values cannot be converted to the new type and will be cleared. Do you want to continue?",
        es: "${count} de ${total} valores existentes no se pueden convertir al nuevo tipo y serán borrados. ¿Desea continuar?"
    },
    "columns.type_change_values_lost": {
        en: "${count} existing values could not be converted and were cleared.",
        es: "${count} valores existentes no se pudieron convertir y fueron borrados."
    },
    "columns.type_change_create_records_warning": {
        en: "${create} new records will be created in \"${table}\" and ${link} values will be linked to existing records. Do you want to continue?",
        es: "Se crearán ${create} registros nuevos en \"${table}\" y se enlazarán ${link} valores con registros existentes. ¿Desea continuar?"
    },
    "columns.type_change_records_created": {
        en: "${count} records were created in \"${table}\".",
        es: "Se crearon ${count} registros en \"${table}\"."
    },
    "columns.create_records_intent": {
        en: "Create missing records",
        es: "Crear registros faltantes"
    },
    "columns.create_records_hint": {
        en: "Values that do not match a record of the linked table will be created there.",
        es: "Los valores que no coincidan con un registro de la tabla enlazada se crearán en ella."
    },
    "columns.date_input_format": {
        en: "Format of the stored dates",
        es: "Formato de las fechas almacenadas"
    },
    "columns.date_input_format_hint": {
        en: "How the current values are written. Values with a time, ISO 8601 with T and Z, fractional seconds and Unix epochs are also accepted; anything in another shape is cleared.",
        es: "Cómo están escritos los valores actuales. También se aceptan valores con hora, ISO 8601 con T y Z, fracciones de segundo y epoch de Unix; cualquier otra forma se borra."
    },
    "columns.date_input_format_iso": { en: "YYYY-MM-DD", es: "YYYY-MM-DD" },
    "columns.date_input_format_dmy_slash": { en: "DD/MM/YYYY", es: "DD/MM/YYYY" },
    "columns.date_input_format_dmy_dash": { en: "DD-MM-YYYY", es: "DD-MM-YYYY" },
    "columns.date_input_format_mdy_slash": { en: "MM/DD/YYYY", es: "MM/DD/YYYY" },
    "columns.date_input_format_dmy_dot": { en: "DD.MM.YYYY", es: "DD.MM.YYYY" },
    "columns.date_input_format_ymd_slash": { en: "YYYY/MM/DD", es: "YYYY/MM/DD" },
    "columns.type_change_filters_warning": {
        en: "Some filters on this column may have been deactivated due to the type change.",
        es: "Algunos filtros en esta columna pueden haber sido desactivados debido al cambio de tipo."
    },

    // Sorts Controller
    "sorts.no_sorts": {
        en: "No sorts.",
        es: "No hay ordenamientos"
    },
    "sorts.all_fields_required": {
        en: "All sort fields are required.",
        es: "Todos los campos del ordenamiento son obligatorios."
    },
    "sorts.invalid_type": {
        en: "Sort type must be ASC or DESC.",
        es: "El tipo de ordenamiento debe ser ASC o DESC."
    },
    "sorts.identifier_not_found": {
        en: "Sort identifier not found.",
        es: "No se encontró el identificador del ordenamiento."
    },

    // Filters Controller
    "filters.op_contains": { en: "Contains", es: "Contiene" },
    "filters.op_equals": { en: "Equals", es: "Igual" },
    "filters.op_not_equals": { en: "Not Equal", es: "No igual" },
    "filters.op_greater_than": { en: "Greater Than", es: "Mayor que" },
    "filters.op_less_than": { en: "Less Than", es: "Menor que" },
    "filters.op_greater_equal": { en: "Greater or Equal", es: "Mayor o igual que" },
    "filters.op_less_equal": { en: "Less or Equal", es: "Menor o igual que" },
    "filters.op_in": { en: "In", es: "Dentro de" },
    "filters.op_not_in": { en: "Not In", es: "No dentro de" },
    "filters.op_is_null": { en: "Is Null", es: "Es nulo" },
    "filters.op_is_not_null": { en: "Is Not Null", es: "No es nulo" },
    "filters.value_placeholder": {
        en: "Value",
        es: "Valor"
    },
    "filters.value_placeholder_multi": {
        en: "Values separated by commas",
        es: "Valores separados por coma"
    },
    "filters.no_filters": {
        en: "No filters.",
        es: "No hay filtros"
    },
    "filters.all_fields_required": {
        en: "All filter fields are required.",
        es: "Todos los campos del filtro son obligatorios."
    },
    "filters.identifier_not_found": {
        en: "Filter identifier not found.",
        es: "No se encontró el identificador del filtro."
    },

    // Views Controller
    "views.not_found": {
        en: "View not found.",
        es: "No se encontró la vista."
    },
    "views.created": {
        en: "View created successfully.",
        es: "Vista creada exitosamente."
    },
    "views.updated": {
        en: "View updated successfully.",
        es: "Vista modificada exitosamente."
    },
    "views.deleted": {
        en: "View deleted successfully.",
        es: "Vista eliminada exitosamente."
    },
    "views.no_views_available": {
        en: "No views available.",
        es: "No se encontró ninguna vista disponible."
    },
    "views.more_options": {
        en: "More options",
        es: "Más opciones"
    },
    "views.set_default": {
        en: "Set as default",
        es: "Marcar como predeterminada"
    },
    "views.default_badge": {
        en: "Default",
        es: "Predeterminada"
    },
    "views.default_set": {
        en: "Default view updated.",
        es: "Vista predeterminada actualizada."
    },

    // Data Import Controller
    "import.table_identifier_not_found": {
        en: "Table identifier not found.",
        es: "No se encontró el identificador de la tabla."
    },
    "import.skip": {
        en: "-- SKIP --",
        es: "-- SKIP --"
    },
    "import.preview_header": {
        en: "${source} → ${target}",
        es: "${source} → ${target}"
    },
    "import.message": {
        en: "Message: ${message}",
        es: "Mensaje: ${message}"
    },
    "import.saved": {
        en: "Total saved: ${saved}",
        es: "Total guardados: ${saved}"
    },
    "import.errors": {
        en: "Total not saved: ${errors}",
        es: "Total no guardados: ${errors}"
    },
    "import.error_lines": {
        en: "Rows not saved: ${error_lines}",
        es: "Filas no guardadas: ${error_lines}"
    },
    "import.create_new_column": {
        en: "Create new column",
        es: "Crear columna nueva"
    },
    "import.new_column_name": {
        en: "New column name",
        es: "Nombre de la columna nueva"
    },
    "import.new_column_type": {
        en: "Text",
        es: "Texto"
    },
    "import.new_column_hint": {
        en: "The column is created as text, so every value of the file is accepted.",
        es: "La columna se crea como texto, por lo que se acepta cualquier valor del archivo."
    },
    "import.step_source": {
        en: "File",
        es: "Archivo"
    },
    "import.step_mapping": {
        en: "Mapping",
        es: "Mapeo"
    },
    "import.step_summary": {
        en: "Summary",
        es: "Resumen"
    },
    "import.back": {
        en: "Back",
        es: "Atrás"
    },
    "import.next": {
        en: "Next",
        es: "Siguiente"
    },
    "import.rows_detected": {
        en: "${rows} rows and ${columns} columns detected.",
        es: "${rows} filas y ${columns} columnas detectadas."
    },
    "import.no_file": {
        en: "Select a file to continue.",
        es: "Seleccione un archivo para continuar."
    },
    "import.no_mapping": {
        en: "Map at least one column to continue.",
        es: "Mapee al menos una columna para continuar."
    },
    "import.no_rows": {
        en: "The file does not contain any row with data.",
        es: "El archivo no contiene ninguna fila con datos."
    },
    "import.mapping_duplicate_target": {
        en: "The target column ${target} is assigned to more than one source column.",
        es: "La columna destino ${target} está asignada a más de una columna fuente."
    },
    "import.mapping_empty_name": {
        en: "The new column of ${source} needs a name.",
        es: "La columna nueva de ${source} necesita un nombre."
    },
    "import.mapping_taken_name": {
        en: "The name ${name} is already used by another column.",
        es: "El nombre ${name} ya está en uso por otra columna."
    },
    "import.mapping_required_missing": {
        en: "The required column ${name} is not mapped.",
        es: "La columna obligatoria ${name} no está mapeada."
    },
    "import.summary_source": {
        en: "Source file",
        es: "Archivo fuente"
    },
    "import.summary_rows": {
        en: "Rows to import",
        es: "Filas a importar"
    },
    "import.summary_mapping": {
        en: "Mapped columns",
        es: "Columnas mapeadas"
    },
    "import.summary_new_columns": {
        en: "Columns to create",
        es: "Columnas a crear"
    },
    "import.summary_skipped": {
        en: "Skipped source columns",
        es: "Columnas fuente omitidas"
    },
    "import.columns_created": {
        en: "Columns created: ${columns_created}",
        es: "Columnas creadas: ${columns_created}"
    },
    "import.rows_skipped_warning": {
        en: "${rows} row(s) of the file were skipped because they do not match the number of columns of the header.",
        es: "Se omitieron ${rows} fila(s) del archivo porque no coinciden con el número de columnas de la cabecera."
    },

    // Table Settings Controller
    "table_settings.table_updated": {
        en: "Table updated successfully.",
        es: "Tabla actualizada correctamente."
    },
    "table_settings.identifier": {
        en: "Identifier",
        es: "Identificador"
    },
    "table_settings.state": {
        en: "Status",
        es: "Estado"
    },
    "table_settings.created_at": {
        en: "Created at",
        es: "Creada el"
    },
    "table_settings.state_active": {
        en: "Active",
        es: "Activo"
    },
    "table_settings.state_inactive": {
        en: "Inactive",
        es: "Inactivo"
    },
    "table_settings.table_deleted": {
        en: "Table deleted successfully.",
        es: "Tabla eliminada exitosamente."
    },
    "table_settings.table_deleted_undo": {
        en: "Table deleted. It stays in the trash until it is purged.",
        es: "Tabla eliminada. Permanece en la papelera hasta que se purgue."
    },
    "table_settings.go_to_public_form": {
        en: "Go to public form",
        es: "Ir al formulario público"
    },
    "table_settings.public_form_advisory": {
        en: "While this form is public, the display column of every table linked from its selection columns can be read by visitors to fill the options. The rest of those tables stays private.",
        es: "Mientras este formulario sea público, la columna display de cada tabla enlazada desde sus columnas selection podrá ser leída por los visitantes para rellenar las opciones. El resto de esas tablas permanece privado."
    },
    "table_settings.permission_created": {
        en: "Table permission created successfully.",
        es: "Permiso de tabla creado exitosamente."
    },
    "table_settings.permission_identifier_not_found": {
        en: "Table permission identifier not found.",
        es: "No se encontró el identificador de permiso de tabla."
    },
    "table_settings.permission_not_found": {
        en: "Table permission not found.",
        es: "No se encontró el permiso de tabla."
    },
    "table_settings.permission_updated": {
        en: "Table permission updated successfully.",
        es: "Permiso de tabla modificado exitosamente."
    },
    "table_settings.permission_deleted": {
        en: "Table permission deleted.",
        es: "Permiso de tabla eliminado."
    },
    "table_settings.db_users_failed": {
        en: "Could not access database users.",
        es: "No se pudo acceder a los usuarios de la base de datos."
    },

    // Common
    "common.close": {
        en: "Close",
        es: "Cerrar"
    },
    "common.please_wait": {
        en: "Please wait...",
        es: "Espere..."
    },
    "common.drag_to_reorder": {
        en: "Drag to reorder",
        es: "Arrastra para reordenar"
    },

    // Custom Select
    "custom_select.select_option": {
        en: "Select an Option...",
        es: "Seleccione una opción..."
    },
    "custom_select.search": {
        en: "Search options...",
        es: "Buscar opciones..."
    },
    "custom_select.no_options": {
        en: "No options available",
        es: "No hay opciones disponibles"
    },
    "custom_select.create_option": {
        en: "Create \"${text}\"",
        es: "Crear \"${text}\""
    },

    // Footer
    "footer.copyright": {
        en: "Copyright &copy; ${year} StructBX.",
        es: "Copyright &copy; ${year} StructBX."
    },
    "footer.privacy_policy": {
        en: "Privacy Policy",
        es: "Política de privacidad"
    },
    "footer.terms_conditions": {
        en: "Terms and Conditions",
        es: "Términos y condiciones"
    },
    "footer.license": {
        en: "Apache 2.0 License",
        es: "Licencia Apache 2.0"
    },
    "footer.rights": {
        en: "All rights reserved.",
        es: "Todos los derechos reservados."
    },

    // Sidebar
    "sidebar.databases": {
        en: "DATABASES",
        es: "BASES DE DATOS"
    },
    "sidebar.tables": {
        en: "TABLES",
        es: "TABLAS"
    },

    // Application shell (static header on every page)
    "shell.toggle_navigation": {
        en: "Toggle navigation",
        es: "Mostrar u ocultar el menú"
    },
    "shell.home": {
        en: "Go to the dashboard",
        es: "Ir al panel principal"
    },
    "shell.logo_alt": {
        en: "StructBX",
        es: "StructBX"
    },
    "shell.switch_database": {
        en: "Switch database",
        es: "Cambiar de base de datos"
    },
    "shell.change_language": {
        en: "Change language",
        es: "Cambiar idioma"
    },
    "shell.my_account": {
        en: "My account",
        es: "Mi cuenta"
    },
    "shell.settings": {
        en: "Settings",
        es: "Configuración"
    },
    "shell.logout": {
        en: "Log out",
        es: "Cerrar sesión"
    },
    "shell.version": {
        en: "StructBX version",
        es: "Versión de StructBX"
    },

    // Table elements
    "table_elements.view": {
        en: "View",
        es: "Ver"
    },

    // CSV Reader
    "csv.select_file": {
        en: "Please select a CSV file.",
        es: "Por favor, selecciona un archivo CSV."
    },
    "csv.read_error": {
        en: "Error reading file: ${error}",
        es: "Error al leer el archivo: ${error}"
    },

    // Language selector
    "language.en": {
        en: "English",
        es: "Inglés"
    },
    "language.es": {
        en: "Spanish",
        es: "Español"
    },

    // Theme
    "theme.toggle": {
        en: "Toggle theme",
        es: "Cambiar tema"
    },
    "theme.dark": {
        en: "Dark mode",
        es: "Modo oscuro"
    },
    "theme.light": {
        en: "Light mode",
        es: "Modo claro"
    },

    // ──────────────────────────────
    // HTML static text (data-i18n)
    // ──────────────────────────────

    // Login page
    "login.page_title": { en: "Login - StructBX", es: "Iniciar sesión - StructBX" },
    "login.welcome_back": { en: "Welcome back", es: "Bienvenido de nuevo" },
    "login.welcome_message": { en: "Log in to build your No Code database on MariaDB/MySQL", es: "Inicia sesión para crear tu base de datos No Code sobre MariaDB/MySQL" },
    "login.email_label": { en: "Email", es: "Correo electrónico" },
    "login.email_placeholder": { en: "name@example.com", es: "nombre@ejemplo.com" },
    "login.email_invalid": { en: "Please enter a valid email.", es: "Por favor ingresa un correo electrónico válido." },
    "login.password_label": { en: "Password", es: "Contraseña" },
    "login.password_placeholder": { en: "Enter your password", es: "Ingresa tu contraseña" },
    "login.password_required": { en: "Please enter your password.", es: "Por favor ingresa tu contraseña." },
    "login.submit": { en: "Log in", es: "Iniciar sesión" },
    "login.feature_db_title": { en: "No Code Databases", es: "Bases de Datos No Code" },
    "login.feature_db_desc": { en: "Create MariaDB/MySQL databases without writing SQL", es: "Crea bases de datos MariaDB/MySQL sin escribir SQL" },
    "login.feature_table_title": { en: "Related Tables", es: "Tablas Relacionadas" },
    "login.feature_table_desc": { en: "Easily establish relationships between tables", es: "Establece relaciones entre tablas fácilmente" },
    "login.feature_views_title": { en: "Custom Views", es: "Vistas Personalizadas" },
    "login.feature_views_desc": { en: "Create views with predefined filters for quick access", es: "Crea vistas con filtros predefinidos para un acceso rápido" },
    "login.feature_discover_html": { en: 'Don\'t know StructBX yet? <a href="https://structbx.com" class="text-white fw-bold">Discover more</a>', es: '¿Aún no conoces StructBX? <a href="https://structbx.com" class="text-white fw-bold">Descubre más</a>' },
    "login.brand_logo_alt": { en: "StructBX Logo", es: "StructBX Logo" },
    "login.select_database_title": { en: "Choose a database", es: "Elige una base de datos" },
    "login.select_database_message": { en: "Your account has access to more than one database. Pick the one you want to work on.", es: "Tu cuenta tiene acceso a más de una base de datos. Elige con la que quieres trabajar." },
    "login.select_database_failed": { en: "Could not open the selected database.", es: "No se pudo abrir la base de datos seleccionada." },
    "login.database_item_label": { en: "Open ${name}", es: "Abrir ${name}" },
    "login.use_another_account": { en: "Log in with another account", es: "Iniciar sesión con otra cuenta" },

    // Home page (index.html)
    "index.page_title": { en: "Home - StructBX", es: "Inicio - StructBX" },
    "index.breadcrumb_tables": { en: "Tables", es: "Tablas" },
    "index.search_label": { en: "Search tables", es: "Buscar tablas" },
    "index.search_placeholder": { en: "Search tables by name...", es: "Buscar tablas por nombre..." },
    "index.search_clear_title": { en: "Clear search", es: "Limpiar búsqueda" },
    "index.add_table_title": { en: "Add new table", es: "Añadir nueva tabla" },
    "index.modal_add_title": { en: "Add new table", es: "Añadir nueva tabla" },
    "index.modal_name": { en: "Name", es: "Nombre" },
    "index.modal_description": { en: "Description", es: "Descripción" },
    "index.cancel": { en: "Cancel", es: "Cancelar" },
    "index.create": { en: "Create", es: "Crear" },

    // Form page
    "form.page_title": { en: "Form - StructBX", es: "Formulario - StructBX" },
    "form.form_description": { en: "Add a new record by submitting this form", es: "Agrega un nuevo registro enviando este formulario" },
    "form.required_indicator_html": { en: '<span class="required-indicator">*</span> Indicates a required field', es: '<span class="required-indicator">*</span> Indica un campo requerido' },
    "form.submit": { en: "Submit form", es: "Enviar formulario" },
    "form.success_title": { en: "Form submitted!", es: "¡Formulario enviado!" },
    "form.success_message": { en: "Your record has been saved in the corresponding table.", es: "Su registro ha sido guardado en la correspondiente tabla." },
    "form.form_continue": { en: "Continue", es: "Continuar" },
    "form.draft_restored": { en: "Your previous answers were restored.", es: "Se restauraron tus respuestas anteriores." },

    // Table page
    "table.page_title": { en: "Table - StructBX", es: "Tabla - StructBX" },
    "table.sidebar_search": { en: "Search...", es: "Buscar..." },
    "table.select_all": { en: "Select all", es: "Seleccionar todo" },
    "table.row_number": { en: "Row", es: "Fila" },
    "table.records_shown": { en: "${count} records loaded", es: "${count} registros cargados" },
    "table.records_counter_title": { en: "Records loaded in the current view", es: "Registros cargados en la vista actual" },
    "table.bulk_activate": { en: "Activate selected tables", es: "Activar tablas seleccionadas" },
    "table.bulk_deactivate": { en: "Deactivate selected tables", es: "Desactivar tablas seleccionadas" },
    "table.bulk_state": { en: "Change the status of the selected tables", es: "Cambiar el estado de las tablas seleccionadas" },
    "table.bulk_delete": { en: "Delete selected tables", es: "Eliminar tablas seleccionadas" },
    "table.selection_enter": { en: "Select tables", es: "Seleccionar tablas" },
    "table.selection_exit": { en: "Exit selection", es: "Salir de la selección" },
    "table.select_none": { en: "None", es: "Ninguna" },
    "table.activate": { en: "Activate", es: "Activar" },
    "table.deactivate": { en: "Deactivate", es: "Desactivar" },
    "table.bulk_delete_confirm": { en: "Are you sure you want to delete ${count} tables? All their records will be deleted.", es: "¿Seguro que deseas eliminar ${count} tablas? Todos sus registros serán eliminados." },
    "table.bulk_state_success": { en: "${count} tables updated.", es: "${count} tablas actualizadas." },
    "table.bulk_state_error": { en: "${count} tables could not be updated.", es: "No se pudieron actualizar ${count} tablas." },
    "table.bulk_delete_success": { en: "${count} tables deleted.", es: "${count} tablas eliminadas." },
    "table.bulk_delete_error": { en: "${count} tables could not be deleted.", es: "No se pudieron eliminar ${count} tablas." },
    "table.create_view": { en: "Create new view", es: "Crear nueva vista" },
    "table.no_views": { en: "No views", es: "No hay vistas" },
    "table.add_column": { en: "New column", es: "Nueva columna" },
    "table.no_columns": { en: "No columns", es: "No hay columnas" },
    "table.add_filter": { en: "Add filter", es: "Agregar filtro" },
    "table.no_filters": { en: "No filters", es: "No hay filtros" },
    "table.add_sort": { en: "Add sort", es: "Agregar ordenamiento" },
    "table.no_sorts": { en: "No sorts", es: "No hay ordenamientos" },
    "table.import_data": { en: "Import data", es: "Importar data" },
    "table.export_data": { en: "Export data", es: "Exportar data" },
    "table.go_settings": { en: "Settings", es: "Configuración" },
    "table.modal_add_column": { en: "Add column", es: "Añadir columna" },
    "table.modal_column_name": { en: "Column name", es: "Nombre de columna" },
    "table.modal_column_type": { en: "Type", es: "Tipo" },
    "table.modal_column_link": { en: "Link to", es: "Enlazar a" },
    "table.modal_column_new_table_option": { en: "+ Create a new table...", es: "+ Crear una nueva tabla..." },
    "table.modal_column_new_table": { en: "New table name", es: "Nombre de la nueva tabla" },
    "table.modal_column_new_table_hint": { en: "A table with this name and a default column will be created.", es: "Se creará una tabla con este nombre y una columna por defecto." },
    "table.modal_column_advanced": { en: "Advanced", es: "Avanzado" },
    "table.modal_column_description": { en: "Description", es: "Descripción" },
    "table.modal_column_required": { en: "Required", es: "Obligatorio" },
    "table.modal_column_default": { en: "Default value", es: "Valor por defecto" },
    "table.modal_add_column_btn": { en: "Add column", es: "Agregar columna" },
    "table.modal_modify_column": { en: "Modify column", es: "Modificar columna" },
    "table.modal_identifier": { en: "Identifier", es: "Identificador" },
    "table.modal_delete_column": { en: "Delete column", es: "Borrar columna" },
    "table.modal_modify": { en: "Modify", es: "Modificar" },
    "table.modal_confirm_delete_column": { en: "Are you sure you want to delete the column", es: "Seguro desea eliminar la columna" },
    "table.modal_delete_table_title": { en: "Delete table <strong class=\"header\"></strong>", es: "Borrar tabla <strong class=\"header\"></strong>" },
    "table.yes": { en: "Yes", es: "Sí" },
    "table.no": { en: "No", es: "No" },
    "table.cancel": { en: "Cancel", es: "Cancelar" },
    "table.modal_add_record": { en: "New record", es: "Nuevo registro" },
    "table.modal_options": { en: "Options", es: "Opciones" },
    "table.modal_color": { en: "Color", es: "Color" },
    "table.modal_add_record_btn": { en: "Add record", es: "Agregar registro" },
    "table.modal_modify_record": { en: "Modify record", es: "Modificar registro" },
    "table.modal_modify_record_btn": { en: "Save", es: "Guardar" },
    "table.modal_delete_record": { en: "Delete record", es: "Borrar registro" },
    "table.modal_confirm_delete_record": { en: "Are you sure you want to delete the record ID", es: "Seguro desea eliminar el registro ID" },
    "table.modal_import_title": { en: "Import data", es: "Importar data" },
    "table.import_data_source": { en: "Data source", es: "Fuente de datos" },
    "table.import_source_file": { en: "Source file", es: "Archivo fuente" },
    "table.import_separator": { en: "Separator", es: "Separador" },
    "table.import_tab": { en: "TAB", es: "TAB" },
    "table.import_space": { en: "Space", es: "Espacio" },
    "table.import_map_columns": { en: "Map columns", es: "Mapear columnas" },
    "table.import_source_col": { en: "Source column", es: "Columna fuente" },
    "table.import_target_col": { en: "Target column", es: "Columna objetivo" },
    "table.import_preview": { en: "Preview", es: "Previsualización" },
    "table.import_import": { en: "Import data", es: "Importar data" },
    "table.import_message_title": { en: "Import message", es: "Mensaje de importación" },
    "table.close": { en: "Close", es: "Cerrar" },
    "table.export_confirm": { en: "Confirm to export the data along with the applied filters:", es: "Confirmar exportar la data junto con los filtros aplicados:" },
    "table.export_export": { en: "Export data", es: "Exportar data" },
    "table.modal_add_view": { en: "New view", es: "Nueva vista" },
    "table.modal_view_name_placeholder": { en: "View name", es: "Nombre de la vista" },
    "table.add": { en: "Add", es: "Agregar" },
    "table.modal_modify_view": { en: "Modify view", es: "Modificar vista" },
    "table.modal_view_change_name": { en: "Change the view name", es: "Cambie el nombre de la vista" },
    "table.update": { en: "Update", es: "Actualizar" },
    "table.modal_delete_view": { en: "Delete view", es: "Borrar vista" },
    "table.modal_confirm_delete_view": { en: "Are you sure you want to delete the view", es: "Seguro desea eliminar la vista" },
    "table.modal_settings_title": { en: "Settings", es: "Configuraciones" },
    "table.settings_general": { en: "General", es: "General" },
    "table.settings_general_hint": { en: "Name, status and how this table presents its data.", es: "Nombre, estado y cómo presenta sus datos esta tabla." },
    "table.settings_metadata": { en: "Metadata", es: "Metadatos" },
    "table.settings_metadata_hint": { en: "JSON description of this table and its columns, ready to be consumed by another application.", es: "Descripción JSON de esta tabla y sus columnas, lista para ser consumida por otra aplicación." },
    "table.settings_metadata_copy": { en: "Copy JSON", es: "Copiar JSON" },
    "table.settings_metadata_copied": { en: "Metadata copied to clipboard.", es: "Metadatos copiados al portapapeles." },
    "table.settings_metadata_copy_failed": { en: "Could not copy the metadata.", es: "No se pudieron copiar los metadatos." },
    "table.settings_metadata_endpoints": { en: "Same data available at GET /api/tables/read/identifier and GET /api/tables/columns/read", es: "Los mismos datos están disponibles en GET /api/tables/read/identifier y GET /api/tables/columns/read" },
    "table.settings_metadata_database": { en: "Database", es: "Base de datos" },
    "table.settings_metadata_database_identifier": { en: "Database identifier", es: "Identificador de la base de datos" },
    "table.settings_api_tab": { en: "API", es: "API" },
    "table.settings_api": { en: "API", es: "API" },
    "table.settings_api_hint": { en: "Ready to run examples for reading, adding, modifying and deleting records in this table.", es: "Ejemplos listos para ejecutar que leen, agregan, modifican y eliminan registros de esta tabla." },
    "table.settings_api_client": { en: "Client", es: "Cliente" },
    "table.settings_api_client_curl": { en: "cURL", es: "cURL" },
    "table.settings_api_client_fetch": { en: "fetch (JavaScript)", es: "fetch (JavaScript)" },
    "table.settings_api_auth": { en: "Authentication", es: "Autenticación" },
    "table.settings_api_auth_session": { en: "Session (username and password)", es: "Sesión (usuario y contraseña)" },
    "table.settings_api_auth_apikey": { en: "API key", es: "API key" },
    "table.settings_api_columns": { en: "Column keys", es: "Claves de columna" },
    "table.settings_api_columns_name": { en: "Column names", es: "Nombres de columna" },
    "table.settings_api_columns_identifier": { en: "Column identifiers", es: "Identificadores de columna" },
    "table.settings_api_note_columns_name": { en: "The examples send the readable column names. The server resolves them to the internal identifiers, so the calls keep working while the names stay stable.", es: "Los ejemplos envían los nombres legibles de las columnas. El servidor los resuelve a los identificadores internos, así que las llamadas siguen funcionando mientras los nombres no cambien." },
    "table.settings_api_note_columns_identifier": { en: "The examples send the internal identifiers of the columns, which never change when a column is renamed. The read response is still keyed by column name.", es: "Los ejemplos envían los identificadores internos de las columnas, que no cambian aunque se renombre la columna. La respuesta de lectura sigue indexada por nombre de columna." },
    "table.settings_api_read_response_keys": { en: "The response is keyed by column name.", es: "La respuesta está indexada por nombre de columna." },
    "table.settings_api_note_session": { en: "The first request opens a session with POST /api/auth/login and every other request reuses the structbx-sid cookie.", es: "La primera petición abre una sesión con POST /api/auth/login y el resto reutilizan la cookie structbx-sid." },
    "table.settings_api_note_apikey": { en: "Every request sends the X-API-Key header, so no session cookie is needed.", es: "Cada petición envía la cabecera X-API-Key, así que no hace falta cookie de sesión." },
    "table.settings_api_note_database": { en: "The examples do not send the structbx-database cookie: the server resolves the database from table-identifier. Only endpoints without a table identifier, such as /api/tables/read or /api/databases/read, still use that cookie.", es: "Los ejemplos no envían la cookie structbx-database: el servidor resuelve la base de datos a partir de table-identifier. Solo los endpoints sin identificador de tabla, como /api/tables/read o /api/databases/read, siguen usando esa cookie." },
    "table.settings_api_read": { en: "Read records", es: "Leer registros" },
    "table.settings_api_read_hint": { en: "Returns the records of this table. Filters, sorts and pagination are optional.", es: "Devuelve los registros de esta tabla. Los filtros, el orden y la paginación son opcionales." },
    "table.settings_api_add": { en: "Add a record", es: "Agregar un registro" },
    "table.settings_api_add_hint": { en: "One field per column of the table. The identifier is generated by the server.", es: "Un campo por columna de la tabla. El identificador lo genera el servidor." },
    "table.settings_api_modify": { en: "Modify a record", es: "Modificar un registro" },
    "table.settings_api_modify_hint": { en: "Sends the record identifier plus the columns to change. Not every column is required.", es: "Envía el identificador del registro y las columnas a cambiar. No todas las columnas son obligatorias." },
    "table.settings_api_delete": { en: "Delete a record", es: "Eliminar un registro" },
    "table.settings_api_delete_hint": { en: "Deletes a single record of this table.", es: "Elimina un registro de esta tabla." },
    "table.settings_api_copy": { en: "Copy", es: "Copiar" },
    "table.settings_api_copied": { en: "Snippet copied to clipboard.", es: "Fragmento copiado al portapapeles." },
    "table.settings_api_copy_failed": { en: "Could not copy the snippet.", es: "No se pudo copiar el fragmento." },
    "table.settings_api_apikey_hint": { en: "The API key is read from the X-API-Key header and can be generated in Settings, under My account.", es: "La API key se lee de la cabecera X-API-Key y se puede generar en Configuraciones, dentro de Mi cuenta." },
    "table.settings_name": { en: "Name", es: "Nombre" },
    "table.settings_public_form": { en: "Public form", es: "Formulario público" },
    "table.settings_column_display": { en: "Column display", es: "Columna de visualización" },
    "table.settings_column_display_none": { en: "None", es: "Ninguna" },
    "table.settings_column_display_hint": { en: "Column shown in selection type fields", es: "Columna que se muestra en campos tipo selección" },
    "table.settings_description": { en: "Description", es: "Descripción" },
    "table.settings_date_format": { en: "Date format", es: "Formato de fecha" },
    "table.settings_date_format_locale": { en: "Language default", es: "Predeterminado del idioma" },
    "table.settings_date_format_iso": { en: "ISO (2024-05-31)", es: "ISO (2024-05-31)" },
    "table.settings_date_format_dmy": { en: "Day first (31/05/2024)", es: "Día primero (31/05/2024)" },
    "table.settings_date_format_mdy": { en: "Month first (05/31/2024)", es: "Mes primero (05/31/2024)" },
    "table.settings_date_format_hint": { en: "Format used to display date columns in this table", es: "Formato usado para mostrar las columnas de fecha en esta tabla" },
    "table.column_display_indicator": { en: "Display column", es: "Columna de visualización" },
    "table.column_menu_label": { en: "Column options", es: "Opciones de la columna" },
    "table.column_menu_edit": { en: "Edit column", es: "Editar columna" },
    "table.column_menu_filter": { en: "Filter", es: "Filtrar" },
    "table.column_menu_sort_asc": { en: "Sort ascending", es: "Ordenar ascendente" },
    "table.column_menu_sort_desc": { en: "Sort descending", es: "Ordenar descendente" },
    "table.column_menu_hide": { en: "Hide column", es: "Ocultar columna" },
    "table.column_menu_display_set": { en: "Set as display column", es: "Marcar como columna de visualización" },
    "table.column_menu_display_unset": { en: "Remove display column", es: "Quitar columna de visualización" },
    "table.column_menu_missing_column": { en: "Column not found.", es: "Columna no encontrada." },
    "table.column_hidden": { en: "Column hidden.", es: "Columna ocultada." },
    "table.column_display_updated": { en: "Display column updated.", es: "Columna de visualización actualizada." },
    "table.sort_applied": { en: "Sort applied.", es: "Ordenamiento aplicado." },
    "table.sort_removed": { en: "Sort removed.", es: "Ordenamiento eliminado." },
    "table.settings_save": { en: "Save", es: "Guardar" },
    "table.settings_permissions": { en: "Table permissions", es: "Permisos de la tabla" },
    "table.settings_permissions_hint": { en: "Which users may read, add, modify or delete records in this table.", es: "Qué usuarios pueden leer, añadir, modificar o eliminar registros en esta tabla." },
    "table.settings_permissions_add_btn": { en: "Add permission", es: "Añadir permiso" },
    "table.settings_permissions_user": { en: "User", es: "Usuario" },
    "table.settings_permissions_read": { en: "Read", es: "Leer" },
    "table.settings_permissions_add": { en: "Add", es: "Añadir" },
    "table.settings_permissions_modify": { en: "Modify", es: "Modificar" },
    "table.settings_permissions_delete": { en: "Delete", es: "Eliminar" },
    "table.settings_row_policies": { en: "Row security policies", es: "Políticas de seguridad por fila" },
    "table.settings_row_policies_hint": { en: "Filter the rows each user can see, edit or delete.", es: "Filtra las filas que cada usuario puede ver, editar o eliminar." },
    "table.settings_row_policies_add_btn": { en: "Add policy", es: "Añadir política" },
    "table.settings_row_policy_name": { en: "Policy", es: "Política" },
    "table.settings_row_policy_target": { en: "Target", es: "Destino" },
    "table.settings_row_policy_action": { en: "Action", es: "Acción" },
    "table.settings_row_policy_condition": { en: "Condition", es: "Condición" },
    "table.settings_row_policy_active": { en: "Active", es: "Activa" },
    "table.settings_row_policy_target_all": { en: "All users", es: "Todos los usuarios" },
    "table.settings_row_policy_target_user": { en: "Specific user", es: "Usuario específico" },
    "table.settings_row_policy_target_group": { en: "Specific group", es: "Grupo específico" },
    "table.settings_row_policy_target_type": { en: "User type", es: "Tipo de usuario" },
    "table.settings_row_policy_target_id": { en: "Target ID", es: "ID del destino" },
    "table.settings_row_policy_action_filter": { en: "Apply filter", es: "Aplicar filtro" },
    "table.settings_row_policy_action_bypass": { en: "Bypass (no filter)", es: "Sin filtro" },
    "table.settings_row_policy_column": { en: "Column", es: "Columna" },
    "table.settings_row_policy_operator": { en: "Operator", es: "Operador" },
    "table.settings_row_policy_value": { en: "Value", es: "Valor" },
    "table.settings_row_policy_value_hint": { en: "Available placeholders: <code>{current_user_id}</code>, <code>{current_username}</code>, <code>{user_type}</code>, <code>{user_group}</code>", es: "Placeholders disponibles: <code>{current_user_id}</code>, <code>{current_username}</code>, <code>{user_type}</code>, <code>{user_group}</code>" },
    "table.settings_row_policy_priority": { en: "Priority", es: "Prioridad" },
    "table.settings_row_policy_select_column": { en: "Select column...", es: "Seleccionar columna..." },
    "table.settings_row_policy_select_user": { en: "Select user...", es: "Seleccionar usuario..." },
    "table.settings_row_policy_select_group": { en: "Select group...", es: "Seleccionar grupo..." },
    "table.settings_row_policy_select_value": { en: "Select value or placeholder...", es: "Seleccionar valor o marcador..." },
    "table.modal_add_row_policy": { en: "Add row policy", es: "Añadir política de fila" },
    "table.modal_modify_row_policy": { en: "Modify row policy", es: "Modificar política de fila" },
    "table.modal_delete_row_policy": { en: "Delete row policy", es: "Eliminar política de fila" },
    "table.modal_confirm_delete_row_policy": { en: "Are you sure you want to delete this row policy?", es: "¿Seguro desea eliminar esta política de fila?" },
    "table.modal_add_permission": { en: "Add table permission", es: "Añadir permiso de tabla" },
    "table.modal_permission_read": { en: "Read permission", es: "Permiso de lectura" },
    "table.modal_permission_create": { en: "Permission to create entries", es: "Permiso para crear entradas" },
    "table.modal_permission_modify": { en: "Permission to modify entries", es: "Permiso para modificar entradas" },
    "table.modal_permission_delete": { en: "Permission to delete entries", es: "Permiso para borrar entradas" },
    "table.modal_modify_permission": { en: "Modify table permission", es: "Modificar permiso de tabla" },
    "table.modal_user": { en: "User", es: "Usuario" },
    "table.modal_delete_permission": { en: "Delete table permission", es: "Eliminar permiso de tabla" },
    "table.modal_confirm_delete_permission": { en: "Are you sure you want to delete this table permission:", es: "Seguro desea eliminar este permiso de tabla:" },
    "table.settings_permissions_tab": { en: "Permissions", es: "Permisos" },
    "table.settings_row_policies_tab": { en: "Policies", es: "Políticas" },
    "table.settings_danger_tab": { en: "Danger zone", es: "Zona de riesgo" },
    "table.settings_trash_tab": { en: "Trash", es: "Papelera" },
    "table.settings_trash": { en: "Trash", es: "Papelera" },
    "table.settings_trash_hint": { en: "Records deleted from this table. Restoring them brings the record back, purging removes it for good.", es: "Registros eliminados de esta tabla. Restaurarlos devuelve el registro, purgarlos lo elimina definitivamente." },
    "table.settings_trash_purge_all_btn": { en: "Empty trash", es: "Vaciar papelera" },
    "table.settings_trash_record": { en: "Record", es: "Registro" },
    "table.settings_trash_deleted_at": { en: "Deleted", es: "Eliminado" },
    "table.settings_trash_actions": { en: "Actions", es: "Acciones" },
    "table.settings_trash_restore_btn": { en: "Restore", es: "Restaurar" },
    "table.settings_trash_purge_btn": { en: "Purge", es: "Purgar" },
    "table.settings_trash_restored": { en: "Record restored.", es: "Registro restaurado." },
    "table.settings_trash_purged": { en: "Trash purged.", es: "Papelera purgada." },
    "table.settings_trash_empty": { en: "The trash is empty.", es: "La papelera está vacía." },
    "table.settings_trash_columns": { en: "Deleted columns", es: "Columnas eliminadas" },
    "table.settings_trash_columns_hint": { en: "Columns deleted from this database. Restoring a column brings it back with its data, purging removes it for good.", es: "Columnas eliminadas de esta base de datos. Restaurar una columna la devuelve con sus datos, purgarla la elimina definitivamente." },
    "table.settings_trash_columns_empty": { en: "No deleted columns in this database.", es: "No hay columnas eliminadas en esta base de datos." },
    "table.settings_trash_views": { en: "Deleted views", es: "Vistas eliminadas" },
    "table.settings_trash_views_hint": { en: "Views deleted from this database. Restoring a view brings it back, purging removes it for good.", es: "Vistas eliminadas de esta base de datos. Restaurar una vista la devuelve, purgarla la elimina definitivamente." },
    "table.settings_trash_views_empty": { en: "No deleted views in this database.", es: "No hay vistas eliminadas en esta base de datos." },
    "table.settings_trash_column": { en: "Column", es: "Columna" },
    "table.settings_trash_view": { en: "View", es: "Vista" },
    "table.settings_trash_table": { en: "Table", es: "Tabla" },
    "table.settings_trash_column_restored": { en: "Column restored.", es: "Columna restaurada." },
    "table.settings_trash_column_purged": { en: "Column purged. Its data is gone.", es: "Columna purgada. Sus datos ya no existen." },
    "table.settings_trash_view_restored": { en: "View restored.", es: "Vista restaurada." },
    "table.settings_trash_view_purged": { en: "View purged.", es: "Vista purgada." },
    "table.deleted_undo": { en: "Deleted. You can undo this.", es: "Eliminado. Puedes deshacerlo." },
    "common.undo": { en: "Undo", es: "Deshacer" },
    "table.settings_delete_table": { en: "Delete table", es: "Eliminar tabla" },
    "table.settings_delete_table_hint": { en: "Deletes the table and every record in it. The table stays in the trash until it is purged.", es: "Elimina la tabla y todos sus registros. La tabla queda en la papelera hasta que se purgue." },
    "table.settings_irreversible": { en: "Purge the trash to remove it for good:", es: "Purga la papelera para eliminarlo definitivamente:" },
    "table.settings_delete_btn": { en: "Delete table", es: "Eliminar tabla" },
    "table.settings_duplicate_table": { en: "Duplicate table", es: "Duplicar tabla" },
    "table.settings_duplicate_hint": { en: "Creates a copy of this table with its columns, views, filters and permissions. Records are not copied.", es: "Crea una copia de esta tabla con sus columnas, vistas, filtros y permisos. Los registros no se copian." },
    "table.settings_duplicate_name": { en: "New table name", es: "Nombre de la nueva tabla" },
    "table.settings_duplicate_btn": { en: "Duplicate table", es: "Duplicar tabla" },
    "table.settings_duplicate_name_required": { en: "The new table name must be at least 3 characters.", es: "El nombre de la nueva tabla debe tener al menos 3 caracteres." },
    "table.settings_duplicate_success": { en: "Table \"${name}\" created.", es: "Tabla \"${name}\" creada." },
    "table.modal_confirm_delete_table": { en: "Are you sure you want to delete the table <strong class=\"name\"></strong>, this will delete all records in it", es: "Seguro desea eliminar la tabla <strong class=\"name\"></strong>, esto eliminará todos los registros en él" },
    "table.delete": { en: "Delete", es: "Eliminar" },

    // Batch selection
    "table.x_selected": { en: "<span class=\"batch-count-num\">${count}</span> selected", es: "<span class=\"batch-count-num\">${count}</span> seleccionados" },
    "table.selected": { en: "selected", es: "seleccionados" },
    "table.edit_selected": { en: "Edit Selected", es: "Editar seleccionados" },
    "table.delete_selected": { en: "Delete Selected", es: "Eliminar seleccionados" },
    "table.copy_selected": { en: "Copy", es: "Copiar" },
    "table.clear_selection": { en: "Clear", es: "Limpiar" },
    "table.modal_batch_edit_title": { en: "Edit <span class=\"batch-count-target\"></span> records", es: "Editar <span class=\"batch-count-target\"></span> registros" },
    "table.modal_batch_edit_desc": { en: "Select the columns you want to modify and set their new values.", es: "Selecciona las columnas que deseas modificar y establece sus nuevos valores." },
    "table.modal_batch_edit_btn": { en: "Update all selected", es: "Actualizar todos los seleccionados" },
    "table.modal_batch_delete_confirm": { en: "Are you sure you want to delete <strong class=\"batch-count-target\"></strong> records?", es: "¿Seguro que deseas eliminar <strong class=\"batch-count-target\"></strong> registros?" },
    "table.batch_color_keep": { en: "-- Keep current color --", es: "-- Mantener color actual --" },
    "table.batch_color_none": { en: "-- No color --", es: "-- Sin color --" },
    "table.batch_edit_nothing": { en: "Select at least one column or change the color.", es: "Selecciona al menos una columna o cambia el color." },
    "table.batch_edit_success": { en: "${success} records updated.", es: "${success} registros actualizados." },
    "table.batch_delete_success": { en: "${success} records deleted.", es: "${success} registros eliminados." },
    "table.batch_edit_error": { en: "Error updating record ${identifier}: ${error}", es: "Error al actualizar el registro ${identifier}: ${error}" },
    "table.batch_delete_error": { en: "Error deleting record ${identifier}: ${error}", es: "Error al eliminar el registro ${identifier}: ${error}" },
    "table.duplicate_selected": { en: "Duplicate Selected", es: "Duplicar seleccionados" },
    "table.batch_duplicate_success": { en: "${success} records duplicated.", es: "${success} registros duplicados." },
    "table.batch_duplicate_error": { en: "The records could not be duplicated.", es: "No se pudieron duplicar los registros." },
    "table.batch_duplicate_partial": { en: "${success} records duplicated, ${failed} failed.", es: "${success} registros duplicados, ${failed} fallaron." },
    "table.batch_duplicate_hidden": { en: "The copies are outside the current view (filter, sort or page not loaded).", es: "Las copias están fuera de la vista actual (filtro, orden o página no cargada)." },

    // Settings page
    "settings.page_title": { en: "Settings - StructBX", es: "Configuraciones - StructBX" },
    "settings.breadcrumb": { en: "Settings", es: "Configuraciones" },
    "settings.menu_databases": { en: "Databases", es: "Bases de datos" },
    "settings.menu_my_account": { en: "My Account", es: "Mi cuenta" },
    "settings.menu_instance": { en: "Instance", es: "Instancia" },
    "settings.menu_users": { en: "Users", es: "Usuarios" },
    "settings.menu_groups": { en: "Groups", es: "Grupos" },
    "settings.my_databases": { en: "My databases", es: "Mis bases de datos" },
    "settings.database_name": { en: "Database", es: "Base de datos" },
    "settings.db_storage_db": { en: "DB Storage", es: "Almacenamiento en DB" },
    "settings.db_storage_disk": { en: "Disk Storage", es: "Almacenamiento en Disco" },
    "settings.description": { en: "Description", es: "Descripción" },
    "settings.created_at": { en: "Created at", es: "Fecha de creación" },
    "settings.modal_create_db": { en: "Create new database", es: "Crear nueva base de datos" },
    "settings.name": { en: "Name", es: "Nombre" },
    "settings.cancel": { en: "Cancel", es: "Cancelar" },
    "settings.create": { en: "Create", es: "Crear" },
    "settings.db_users": { en: "Database users:", es: "Usuarios de base de datos:" },
    "settings.user": { en: "User", es: "Usuario" },
    "settings.created": { en: "Created", es: "Creado" },
    "settings.modal_add_db_user": { en: "Add user to database", es: "Añadir usuario a base de datos" },
    "settings.add": { en: "Add", es: "Añadir" },
    "settings.modal_remove_db_user": { en: "Remove user from database", es: "Eliminar usuario de base de datos" },
    "settings.confirm_remove_user": { en: "Are you sure you want to remove the user <strong class=\"username\"></strong> from this database?", es: "Seguro desea eliminar al usuario <strong class=\"username\"></strong> de esta base de datos?" },
    "settings.delete": { en: "Delete", es: "Eliminar" },
    "settings.my_account_general": { en: "General Information", es: "Información general" },
    "settings.email": { en: "Email", es: "Correo electrónico" },
    "settings.save": { en: "Save", es: "Guardar" },
    "settings.change_password": { en: "Change password", es: "Cambiar contraseña" },
    "settings.current_password": { en: "Current password", es: "Contraseña actual" },
    "settings.new_password": { en: "New password", es: "Nueva contraseña" },
    "settings.repeat_password": { en: "Repeat new password", es: "Repetir contraseña actual" },
    "settings.api_key": { en: "API Key", es: "API Key" },
    "settings.your_api_key": { en: "Your API Key", es: "Tu API Key" },
    "settings.copy_clipboard_title": { en: "Copy to clipboard", es: "Copiar al portapapeles" },
    "settings.toggle_show_title": { en: "Show/Hide", es: "Mostrar/Ocultar" },
    "settings.api_key_usage_html": { en: "Use this header in your requests: <code>X-API-Key: &lt;your_key&gt;</code>", es: "Usa este header en tus peticiones: <code>X-API-Key: &lt;tu_key&gt;</code>" },
    "settings.generate_new": { en: "Generate new", es: "Generar nueva" },
    "settings.revoke": { en: "Revoke", es: "Revocar" },
    "settings.instance_name": { en: "Instance name", es: "Nombre de instancia" },
    "settings.instance_name_label": { en: "Instance name", es: "Nombre de la instancia" },
    "settings.instance_logo": { en: "Instance logo", es: "Logo de la instancia" },
    "settings.instance_logo_current_alt": { en: "Current instance logo", es: "Logo actual de la instancia" },
    "settings.instance_logo_upload": { en: "Image (Only .png, .jpeg or .jpg < 5 MB)", es: "Imagen (Solo .png, jpeg o jpg < 5 MB)" },
    "settings.users": { en: "Users", es: "Usuarios" },
    "settings.status": { en: "Status", es: "Estado" },
    "settings.group": { en: "Group", es: "Grupo" },
    "settings.modal_add_user": { en: "Add new user", es: "Añadir nuevo usuario" },
    "settings.password": { en: "Password", es: "Contraseña" },
    "settings.modal_edit_user": { en: "Edit user", es: "Editar usuario" },
    "settings.modal_delete_user": { en: "Delete user", es: "Eliminar usuario" },
    "settings.confirm_delete_user": { en: "Are you sure you want to delete the user", es: "Seguro desea eliminar el usuario" },
    "settings.groups": { en: "Groups", es: "Grupos" },
    "settings.modal_add_group": { en: "Add new group", es: "Añadir nuevo grupo" },
    "settings.eliminar_grupo": { en: "Delete group", es: "Eliminar grupo" },
    "settings.confirm_delete_group": { en: "Are you sure you want to delete the group", es: "Seguro desea eliminar el grupo" },
    "settings.borrar": { en: "Delete", es: "Borrar" },
    "settings.modal_edit_db": { en: "Edit database", es: "Editar base de datos" },
    "settings.modal_delete_db": { en: "Delete database", es: "Eliminar base de datos" },
    "settings.confirm_delete_db": { en: "To delete this database, type its name: <strong class=\"database-name\"></strong>", es: "Para eliminar esta base de datos, escriba su nombre: <strong class=\"database-name\"></strong>" },
    "settings.type_name_to_confirm": { en: "Type the database name to confirm", es: "Escriba el nombre de la base de datos para confirmar" },

    // Settings: card descriptions, inline edit and section actions
    "settings.databases_hint": { en: "Create, edit and delete the databases this instance stores its tables in.", es: "Crea, edita y elimina las bases de datos donde esta instancia guarda sus tablas." },
    "settings.archived_tables": { en: "Archived tables", es: "Tablas archivadas" },
    "settings.archived_tables_hint": { en: "Tables of the current database that were archived. Restoring one makes it available again without losing its records.", es: "Tablas de la base de datos actual que fueron archivadas. Restaurar una la vuelve a dejar disponible sin perder sus registros." },
    "settings.archived_tables_empty": { en: "No archived tables in this database.", es: "No hay tablas archivadas en esta base de datos." },
    "settings.archived_databases": { en: "Archived databases", es: "Bases de datos archivadas" },
    "settings.archived_databases_hint": { en: "Databases you belong to that were archived. Restoring one brings it back to the database selector.", es: "Bases de datos a las que perteneces que fueron archivadas. Restaurar una la devuelve al selector de bases de datos." },
    "settings.archived_databases_empty": { en: "No archived databases.", es: "No hay bases de datos archivadas." },
    "settings.schema": { en: "Database schema", es: "Esquema de la base de datos" },
    "settings.schema_hint": { en: "Export the schema of a database as a JSON file and import it into another instance. The import only adds what is missing: existing databases, tables and columns are left untouched.", es: "Exporta el esquema de una base de datos como archivo JSON e impórtalo en otra instancia. La importación solo añade lo que falta: las bases de datos, tablas y columnas existentes no se tocan." },
    "settings.schema_export_database": { en: "Database to export", es: "Base de datos a exportar" },
    "settings.schema_export": { en: "Export schema", es: "Exportar esquema" },
    "settings.schema_import_file": { en: "Schema file (.json, up to 5 MB)", es: "Archivo de esquema (.json, hasta 5 MB)" },
    "settings.schema_import_mode": { en: "Import mode", es: "Modo de importación" },
    "settings.schema_import_mode_full": { en: "Create the database of the file", es: "Crear la base de datos del archivo" },
    "settings.schema_import_mode_into": { en: "Import into an existing database", es: "Importar dentro de una base de datos existente" },
    "settings.schema_import_target": { en: "Destination database", es: "Base de datos de destino" },
    "settings.schema_import_target_hint": { en: "Pick a database of this instance or type a new identifier to create it. Only what is missing is added: existing tables, columns and views of the destination are left untouched.", es: "Elige una base de datos de esta instancia o escribe un identificador nuevo para crearla. Solo se añade lo que falta: las tablas, columnas y vistas existentes en el destino no se tocan." },
    "settings.schema_import_identifier": { en: "Identifier", es: "Identificador" },
    "settings.schema_import_source_identifier": { en: "Original identifier", es: "Identificador original" },
    "settings.schema_import": { en: "Import schema", es: "Importar esquema" },
    "settings.schema_exported": { en: "Schema exported.", es: "Esquema exportado." },
    "settings.schema_export_failed": { en: "The schema could not be exported: ${error}", es: "No se pudo exportar el esquema: ${error}" },
    "settings.schema_invalid_fields": { en: "Select a database and a .json file.", es: "Selecciona una base de datos y un archivo .json." },
    "settings.schema_import_summary": { en: "Created: ${created} · Skipped: ${skipped} · Failed: ${failed}", es: "Creados: ${created} · Omitidos: ${skipped} · Fallidos: ${failed}" },
    "settings.schema_import_kind_database": { en: "Database", es: "Base de datos" },
    "settings.schema_import_kind_table": { en: "Table", es: "Tabla" },
    "settings.schema_import_kind_column": { en: "Column", es: "Columna" },
    "settings.schema_import_kind_view": { en: "View", es: "Vista" },
    "settings.schema_import_kind_filter": { en: "Filter", es: "Filtro" },
    "settings.schema_import_kind_sort": { en: "Sort", es: "Orden" },
    "settings.schema_import_status_created": { en: "Created", es: "Creado" },
    "settings.schema_import_status_skipped": { en: "Skipped", es: "Omitido" },
    "settings.schema_import_status_failed": { en: "Failed", es: "Fallido" },
    "settings.transfer": { en: "Database transfer", es: "Transferencia de base de datos" },
    "settings.transfer_hint": { en: "Download a database as a single .structbx bundle with its schema, its rows and its files, and import that bundle into this instance.", es: "Descarga una base de datos como un único archivo .structbx con su esquema, sus filas y sus archivos, e importa ese archivo en esta instancia." },
    "settings.transfer_export_database": { en: "Database to export", es: "Base de datos a exportar" },
    "settings.transfer_export": { en: "Export database", es: "Exportar base de datos" },
    "settings.transfer_exported": { en: "Database exported.", es: "Base de datos exportada." },
    "settings.transfer_export_failed": { en: "The database could not be exported: ${error}", es: "No se pudo exportar la base de datos: ${error}" },
    "settings.transfer_import": { en: "Import database", es: "Importar base de datos" },
    "settings.transfer_import_file": { en: "Transfer file (.structbx)", es: "Archivo de transferencia (.structbx)" },
    "settings.transfer_import_conflict": { en: "On existing rows", es: "Ante filas existentes" },
    "settings.transfer_import_conflict_add_only": { en: "Only add missing rows", es: "Solo añadir las filas que faltan" },
    "settings.transfer_import_conflict_upsert": { en: "Update existing rows", es: "Actualizar las filas existentes" },
    "settings.transfer_import_conflict_replace": { en: "Empty the tables first", es: "Vaciar las tablas primero" },
    "settings.transfer_import_dry_run": { en: "Preview only (do not apply anything)", es: "Solo vista previa (no aplicar nada)" },
    "settings.transfer_import_summary": { en: "Rows created: ${created} · Rows skipped: ${skipped} · Rows failed: ${failed} · Files: ${files_created} · Files failed: ${files_failed} · Schema created: ${schema_created} · Skipped: ${schema_skipped} · Failed: ${schema_failed}", es: "Filas creadas: ${created} · Filas omitidas: ${skipped} · Filas fallidas: ${failed} · Archivos: ${files_created} · Archivos fallidos: ${files_failed} · Esquema creado: ${schema_created} · Omitidos: ${schema_skipped} · Fallidos: ${schema_failed}" },
    "settings.transfer_invalid_fields": { en: "Select a database and a .structbx file.", es: "Selecciona una base de datos y un archivo .structbx." },
    "settings.transfer_import_failed": { en: "The database could not be imported: ${error}", es: "No se pudo importar la base de datos: ${error}" },
    "settings.transfer_import_target_hint": { en: "Pick a database of this instance or type a new identifier to create it.", es: "Elige una base de datos de esta instancia o escribe un identificador nuevo para crearla." },
    "settings.transfer_import_replace_confirm_word": { en: "REPLACE", es: "REEMPLAZAR" },
    "settings.transfer_import_replace_confirm": { en: "This empties the tables of ${database} before loading the bundle. Type ${identifier} to confirm:", es: "Esto vacía las tablas de ${database} antes de cargar el archivo. Escribe ${identifier} para confirmar:" },
    "settings.transfer_import_replace_confirm_full": { en: "This empties the tables of the database of the bundle before loading it. Type ${identifier} to confirm:", es: "Esto vacía las tablas de la base de datos del archivo antes de cargarlo. Escribe ${identifier} para confirmar:" },
    "settings.transfer_import_replace_mismatch": { en: "The confirmation does not match. Nothing was imported.", es: "La confirmación no coincide. No se importó nada." },
    "settings.archived_name": { en: "Table", es: "Tabla" },
    "settings.archived_action": { en: "Action", es: "Acción" },
    "settings.archived_restore": { en: "Restore", es: "Restaurar" },
    "settings.archived_table_restored": { en: "Table restored. It is available again in the table list.", es: "Tabla restaurada. Ya está disponible de nuevo en la lista de tablas." },
    "settings.archived_table_restore_failed": { en: "The table could not be restored.", es: "No se pudo restaurar la tabla." },
    "settings.archived_database_restored": { en: "Database restored. It is available again in the database selector.", es: "Base de datos restaurada. Ya está disponible de nuevo en el selector de bases de datos." },
    "settings.archived_database_restore_failed": { en: "The database could not be restored.", es: "No se pudo restaurar la base de datos." },
    "settings.trash": { en: "Trash", es: "Papelera" },
    "settings.trash_hint": { en: "Deleted databases and tables. Restoring them brings them back to the database selector and the table list, purging removes them for good.", es: "Bases de datos y tablas eliminadas. Restaurarlas las devuelve al selector de bases de datos y a la lista de tablas, purgarlas las elimina definitivamente." },
    "settings.trash_databases": { en: "Deleted databases", es: "Bases de datos eliminadas" },
    "settings.trash_databases_hint": { en: "Databases you belong to that were deleted. Restoring one brings it back to the database selector: its tables and records are untouched.", es: "Bases de datos a las que perteneces que fueron eliminadas. Restaurar una la devuelve al selector de bases de datos: sus tablas y registros están intactos." },
    "settings.trash_databases_empty": { en: "No deleted databases.", es: "No hay bases de datos eliminadas." },
    "settings.trash_tables": { en: "Deleted tables", es: "Tablas eliminadas" },
    "settings.trash_tables_hint": { en: "Tables of the current database that were deleted. Restoring one makes it available again without losing its records.", es: "Tablas de la base de datos actual que fueron eliminadas. Restaurar una la vuelve a dejar disponible sin perder sus registros." },
    "settings.trash_tables_empty": { en: "No deleted tables in this database.", es: "No hay tablas eliminadas en esta base de datos." },
    "settings.trash_name": { en: "Name", es: "Nombre" },
    "settings.trash_deleted_at": { en: "Deleted", es: "Eliminado" },
    "settings.trash_actions": { en: "Actions", es: "Acciones" },
    "settings.trash_restore": { en: "Restore", es: "Restaurar" },
    "settings.trash_purge": { en: "Purge", es: "Purgar" },
    "settings.trash_purge_confirm": { en: "Purge this element permanently? Its records and uploaded files are removed and there is no way back.", es: "¿Purgar este elemento definitivamente? Sus registros y archivos subidos se eliminan y no hay vuelta atrás." },
    "settings.trash_database_restored": { en: "Database restored. It is available again in the database selector.", es: "Base de datos restaurada. Ya está disponible de nuevo en el selector de bases de datos." },
    "settings.trash_database_purged": { en: "Database purged. Its tables and records are gone.", es: "Base de datos purgada. Sus tablas y registros ya no existen." },
    "settings.trash_table_restored": { en: "Table restored. It is available again in the table list.", es: "Tabla restaurada. Ya está disponible de nuevo en la lista de tablas." },
    "settings.trash_table_purged": { en: "Table purged. Its records and uploaded files are gone.", es: "Tabla purgada. Sus registros y archivos subidos ya no existen." },
    "settings.db_users_hint": { en: "Users allowed to open this database and manage its tables.", es: "Usuarios con permiso para abrir esta base de datos y gestionar sus tablas." },
    "settings.email_hint": { en: "The email address you use to sign in.", es: "El correo electrónico que usas para iniciar sesión." },
    "settings.change_password_hint": { en: "Use at least eight characters. You will stay signed in after the change.", es: "Usa al menos ocho caracteres. La sesión se mantiene abierta tras el cambio." },
    "settings.api_key_hint": { en: "Authenticate scripts and integrations without sending your password.", es: "Autentica scripts e integraciones sin enviar tu contraseña." },
    "settings.instance_name_hint": { en: "Shown in the browser tab and in the header of every page.", es: "Se muestra en la pestaña del navegador y en el encabezado de cada página." },
    "settings.instance_logo_hint": { en: "PNG, JPG or JPEG up to 5 MB. A transparent PNG works best on both themes.", es: "PNG, JPG o JPEG de hasta 5 MB. Un PNG transparente se ve mejor en ambos temas." },
    "settings.users_hint": { en: "Every account that can sign in to this instance.", es: "Todas las cuentas que pueden iniciar sesión en esta instancia." },
    "settings.groups_hint": { en: "Each group holds the endpoints its users may call. Expand a group to edit its whole permission matrix at once.", es: "Cada grupo contiene los endpoints que sus usuarios pueden invocar. Expande un grupo para editar toda su matriz de permisos de una vez." },
    "settings.password_keep_hint": { en: "Leave it empty to keep the current password.", es: "Déjalo vacío para conservar la contraseña actual." },
    "settings.edit": { en: "Edit", es: "Editar" },
    "settings.cancel_edit": { en: "Cancel", es: "Cancelar" },
    "settings.new_database": { en: "New database", es: "Nueva base de datos" },
    "settings.new_db_user": { en: "Add user", es: "Añadir usuario" },
    "settings.new_user": { en: "New user", es: "Nuevo usuario" },
    "settings.new_group": { en: "New group", es: "Nuevo grupo" },

    // Settings: section tabs and database cards
    "settings.tab_general": { en: "General", es: "General" },
    "settings.tab_password": { en: "Password", es: "Contraseña" },
    "settings.tab_api_key": { en: "API Key", es: "API Key" },
    "settings.tab_name": { en: "Name", es: "Nombre" },
    "settings.tab_logo": { en: "Logo", es: "Logo" },
    "settings.tab_users": { en: "Users", es: "Usuarios" },
    "settings.databases_empty": { en: "You do not have access to any database yet.", es: "Todavía no tienes acceso a ninguna base de datos." },
    "settings.database_settings": { en: "Database settings", es: "Configuración de la base de datos" },
    "settings.database_settings_hint": { en: "Name, description and status of this database.", es: "Nombre, descripción y estado de esta base de datos." },
    "settings.back_to_databases": { en: "Back to databases", es: "Volver a las bases de datos" },
    "settings.activate": { en: "Activate", es: "Activar" },
    "settings.modal_activate_db": { en: "Activate database", es: "Activar base de datos" },
    "settings.confirm_activate_db": { en: "Activate <strong class=\"database-name\"></strong>? The application opens this database and reloads the view.", es: "¿Activar <strong class=\"database-name\"></strong>? La aplicación abre esta base de datos y recarga la vista." },

    // Settings: group permission matrix
    "settings.permissions_column": { en: "Permissions", es: "Permisos" },
    "settings.actions": { en: "Actions", es: "Acciones" },
    "settings.expand_group": { en: "Show permissions", es: "Mostrar permisos" },
    "settings.rename_group": { en: "Rename group", es: "Renombrar grupo" },
    "settings.group_name_empty": { en: "The group name cannot be empty.", es: "El nombre del grupo no puede estar vacío." },
    "settings.group_added": { en: "Group added successfully.", es: "Grupo añadido correctamente." },
    "settings.group_updated": { en: "Group updated successfully.", es: "Grupo actualizado correctamente." },
    "settings.group_deleted": { en: "Group deleted.", es: "Grupo eliminado." },
    "settings.group_identifier_not_found": { en: "Group identifier not found.", es: "No se encontró el identificador del grupo." },
    "settings.groups_read_failed": { en: "Could not access groups.", es: "No se pudieron obtener los grupos." },
    "settings.preset_label": { en: "Starting permissions", es: "Permisos iniciales" },
    "settings.preset_all": { en: "Grant every endpoint", es: "Conceder todos los endpoints" },
    "settings.preset_none": { en: "Start empty", es: "Empezar sin permisos" },
    "settings.preset_copy": { en: "Copy from another group", es: "Copiar de otro grupo" },
    "settings.copy_from_select": { en: "Source group", es: "Grupo de origen" },
    "settings.copy_from": { en: "Copy from group", es: "Copiar de grupo" },
    "settings.no_copy_source": { en: "Select the group to copy the permissions from.", es: "Selecciona el grupo del que copiar los permisos." },
    "settings.copy_staged": { en: "Permissions copied. Review the changes and save them.", es: "Permisos copiados. Revisa los cambios y guárdalos." },
    "settings.matrix_title": { en: "Endpoint permissions", es: "Permisos de endpoints" },
    "settings.matrix_filter": { en: "Filter endpoints", es: "Filtrar endpoints" },
    "settings.matrix_empty": { en: "No endpoints match the filter.", es: "Ningún endpoint coincide con el filtro." },
    "settings.select_all": { en: "Select all", es: "Seleccionar todo" },
    "settings.select_none": { en: "Clear selection", es: "Limpiar selección" },
    "settings.save_changes": { en: "Save changes", es: "Guardar cambios" },
    "settings.discard_changes": { en: "Discard", es: "Descartar" },
    "settings.pending_changes": { en: "${count} pending changes", es: "${count} cambios pendientes" },
    "settings.permissions_saved": { en: "${granted} endpoints granted and ${revoked} revoked.", es: "${granted} endpoints concedidos y ${revoked} revocados." },
    "settings.cat_tables": { en: "Tables", es: "Tablas" },
    "settings.cat_general": { en: "General", es: "General" },
    "settings.cat_databases": { en: "Databases", es: "Bases de datos" },
    "settings.cat_forms": { en: "Forms", es: "Formularios" },
    "settings.cat_other": { en: "Other", es: "Otros" },
    "settings.compare_title": { en: "Compare permissions", es: "Comparar permisos" },
    "settings.compare_group_a": { en: "Group A", es: "Grupo A" },
    "settings.compare_group_b": { en: "Group B", es: "Grupo B" },
    "settings.compare_hint": { en: "Pick two groups to see what one has and the other does not.", es: "Elige dos grupos para ver qué tiene uno y el otro no." },
    "settings.only_in_a": { en: "Only in A", es: "Solo en A" },
    "settings.only_in_b": { en: "Only in B", es: "Solo en B" },
    "settings.no_differences": { en: "Both groups have the same permissions.", es: "Ambos grupos tienen los mismos permisos." },
    "settings.close": { en: "Close", es: "Cerrar" },

    // Endpoint titles (endpoints.title stores the key, the browser resolves it)
    "endpoint.databases.add": { en: "Databases: Add", es: "Bases de datos: Añadir" },
    "endpoint.databases.change": { en: "Databases: Change", es: "Bases de datos: Cambiar" },
    "endpoint.databases.delete": { en: "Databases: Delete", es: "Bases de datos: Eliminar" },
    "endpoint.databases.modify": { en: "Databases: Modify", es: "Bases de datos: Modificar" },
    "endpoint.databases.read": { en: "Databases: Read", es: "Bases de datos: Leer" },
    "endpoint.databases.read.identifier": { en: "Databases: Read (1)", es: "Bases de datos: Leer (1)" },
    "endpoint.databases.purge": { en: "Databases: Purge", es: "Bases de datos: Purgar" },
    "endpoint.databases.restore": { en: "Databases: Restore", es: "Bases de datos: Restaurar" },
    "endpoint.databases.trash.read": { en: "Databases: Trash: Read", es: "Bases de datos: Papelera: Leer" },
    "endpoint.databases.schema.export": { en: "Databases: Schema: Export", es: "Bases de datos: Esquema: Exportar" },
    "endpoint.databases.schema.import": { en: "Databases: Schema: Import", es: "Bases de datos: Esquema: Importar" },
    "endpoint.databases.transfer.export": { en: "Databases: Transfer: Export", es: "Bases de datos: Transferencia: Exportar" },
    "endpoint.databases.transfer.import": { en: "Databases: Transfer: Import", es: "Bases de datos: Transferencia: Importar" },
    "endpoint.databases.users.add": { en: "Databases: Users: Add", es: "Bases de datos: Usuarios: Añadir" },
    "endpoint.databases.users.current.read": { en: "Databases: Users: Current: Read", es: "Bases de datos: Usuarios: Actual: Leer" },
    "endpoint.databases.users.delete": { en: "Databases: Users: Delete", es: "Bases de datos: Usuarios: Eliminar" },
    "endpoint.databases.users.out.read": { en: "Databases: Users Out: Read", es: "Bases de datos: Usuarios fuera: Leer" },
    "endpoint.databases.users.read": { en: "Databases: Users: Read", es: "Bases de datos: Usuarios: Leer" },
    "endpoint.forms.columns.read": { en: "Forms: Columns: Read", es: "Formularios: Columnas: Leer" },
    "endpoint.forms.databases.users.read": { en: "Forms: Databases Users: Read", es: "Formularios: Usuarios de bases de datos: Leer" },
    "endpoint.forms.tables.data.add": { en: "Forms: Tables: Data: Add", es: "Formularios: Tablas: Datos: Añadir" },
    "endpoint.forms.tables.data.read": { en: "Forms: Tables: Data: Read", es: "Formularios: Tablas: Datos: Leer" },
    "endpoint.forms.tables.read.identifier": { en: "Forms: Tables: Read (1)", es: "Formularios: Tablas: Leer (1)" },
    "endpoint.general.favorites.add": { en: "Favorites: Add", es: "Favoritos: Añadir" },
    "endpoint.general.favorites.delete": { en: "Favorites: Delete", es: "Favoritos: Eliminar" },
    "endpoint.general.favorites.read": { en: "Favorites: Read", es: "Favoritos: Leer" },
    "endpoint.general.groups.add": { en: "Groups: Add", es: "Grupos: Añadir" },
    "endpoint.general.groups.delete": { en: "Groups: Delete", es: "Grupos: Eliminar" },
    "endpoint.general.groups.modify": { en: "Groups: Modify", es: "Grupos: Modificar" },
    "endpoint.general.groups.read": { en: "Groups: Read", es: "Grupos: Leer" },
    "endpoint.general.groups.read.identifier": { en: "Groups: Read (1)", es: "Grupos: Leer (1)" },
    "endpoint.general.instanceLogo.modify": { en: "Instance: Logo: Modify", es: "Instancia: Logo: Modificar" },
    "endpoint.general.instanceLogo.read": { en: "Instance: Logo: Read", es: "Instancia: Logo: Leer" },
    "endpoint.general.instanceName.modify": { en: "Instance: Name: Modify", es: "Instancia: Nombre: Modificar" },
    "endpoint.general.instanceName.read": { en: "Instance: Name: Read", es: "Instancia: Nombre: Leer" },
    "endpoint.general.permissions.add": { en: "Permissions: Add", es: "Permisos: Añadir" },
    "endpoint.general.permissions.current.read": { en: "Permissions: Current: Read", es: "Permisos: Actuales: Leer" },
    "endpoint.general.permissions.delete": { en: "Permissions: Delete", es: "Permisos: Eliminar" },
    "endpoint.general.permissions.out.read": { en: "Permissions: Out: Read", es: "Permisos: Fuera: Leer" },
    "endpoint.general.permissions.read": { en: "Permissions: Read", es: "Permisos: Leer" },
    "endpoint.general.permissions.sync": { en: "Permissions: Sync", es: "Permisos: Sincronizar" },
    "endpoint.general.users.add": { en: "Users: Add", es: "Usuarios: Añadir" },
    "endpoint.general.users.apikey.generate": { en: "Users: API Key: Generate", es: "Usuarios: Clave API: Generar" },
    "endpoint.general.users.apikey.read": { en: "Users: API Key: Read", es: "Usuarios: Clave API: Leer" },
    "endpoint.general.users.apikey.revoke": { en: "Users: API Key: Revoke", es: "Usuarios: Clave API: Revocar" },
    "endpoint.general.users.current.password.modify": { en: "Users: Current Password: Modify", es: "Usuarios: Contraseña actual: Modificar" },
    "endpoint.general.users.current.read": { en: "Users: Current User: Read", es: "Usuarios: Usuario actual: Leer" },
    "endpoint.general.users.current.username.modify": { en: "Users: Current Username: Modify", es: "Usuarios: Nombre de usuario actual: Modificar" },
    "endpoint.general.users.delete": { en: "Users: Delete", es: "Usuarios: Eliminar" },
    "endpoint.general.users.modify": { en: "Users: Modify", es: "Usuarios: Modificar" },
    "endpoint.general.users.read": { en: "Users: Read", es: "Usuarios: Leer" },
    "endpoint.general.users.read.identifier": { en: "Users: Read (1)", es: "Usuarios: Leer (1)" },
    "endpoint.general.version.read": { en: "Instance: Version: Read", es: "Instancia: Versión: Leer" },
    "endpoint.tables.add": { en: "Tables: Add", es: "Tablas: Añadir" },
    "endpoint.tables.columns.add": { en: "Columns: Add", es: "Columnas: Añadir" },
    "endpoint.tables.columns.delete": { en: "Columns: Delete", es: "Columnas: Eliminar" },
    "endpoint.tables.columns.modify": { en: "Columns: Modify", es: "Columnas: Modificar" },
    "endpoint.tables.columns.position.modify": { en: "Columns: Position: Modify", es: "Columnas: Posición: Modificar" },
    "endpoint.tables.columns.read": { en: "Columns: Read", es: "Columnas: Leer" },
    "endpoint.tables.columns.read.identifier": { en: "Columns: Read (1)", es: "Columnas: Leer (1)" },
    "endpoint.tables.columns.purge": { en: "Columns: Purge", es: "Columnas: Purgar" },
    "endpoint.tables.columns.restore": { en: "Columns: Restore", es: "Columnas: Restaurar" },
    "endpoint.tables.columns.trash.read": { en: "Columns: Trash: Read", es: "Columnas: Papelera: Leer" },
    "endpoint.tables.columns.visible.modify": { en: "Columns: Visible: Modify", es: "Columnas: Visibilidad: Modificar" },
    "endpoint.tables.data.add": { en: "Data: Add", es: "Datos: Añadir" },
    "endpoint.tables.data.delete": { en: "Data: Delete", es: "Datos: Eliminar" },
    "endpoint.tables.data.duplicate": { en: "Data: Duplicate", es: "Datos: Duplicar" },
    "endpoint.tables.data.file.read": { en: "Data: File: Read", es: "Datos: Archivo: Leer" },
    "endpoint.tables.data.import": { en: "Data: Import", es: "Datos: Importar" },
    "endpoint.tables.data.modify": { en: "Data: Modify", es: "Datos: Modificar" },
    "endpoint.tables.data.read": { en: "Data: Read", es: "Datos: Leer" },
    "endpoint.tables.data.read.changeInt": { en: "Data: Changes: Read", es: "Datos: Cambios: Leer" },
    "endpoint.tables.delete": { en: "Tables: Delete", es: "Tablas: Eliminar" },
    "endpoint.tables.purge": { en: "Tables: Purge", es: "Tablas: Purgar" },
    "endpoint.tables.restore": { en: "Tables: Restore", es: "Tablas: Restaurar" },
    "endpoint.tables.trash.read": { en: "Trash: Read", es: "Papelera: Leer" },
    "endpoint.tables.trash.elements.read": { en: "Trash: Elements: Read", es: "Papelera: Elementos: Leer" },
    "endpoint.tables.trash.restore": { en: "Trash: Restore", es: "Papelera: Restaurar" },
    "endpoint.tables.trash.purge": { en: "Trash: Purge", es: "Papelera: Purgar" },
    "endpoint.tables.duplicate": { en: "Tables: Duplicate", es: "Tablas: Duplicar" },
    "endpoint.tables.filters.add": { en: "Filters: Add", es: "Filtros: Añadir" },
    "endpoint.tables.filters.delete": { en: "Filters: Delete", es: "Filtros: Eliminar" },
    "endpoint.tables.filters.modify": { en: "Filters: Modify", es: "Filtros: Modificar" },
    "endpoint.tables.filters.position.modify": { en: "Filters: Position: Modify", es: "Filtros: Posición: Modificar" },
    "endpoint.tables.filters.read": { en: "Filters: Read", es: "Filtros: Leer" },
    "endpoint.tables.filters.visible.modify": { en: "Filters: Visible: Modify", es: "Filtros: Visibilidad: Modificar" },
    "endpoint.tables.modify": { en: "Tables: Modify", es: "Tablas: Modificar" },
    "endpoint.tables.permissions.add": { en: "Tables: Permissions: Add", es: "Tablas: Permisos: Añadir" },
    "endpoint.tables.permissions.current.read": { en: "Tables: Permissions: Current: Read", es: "Tablas: Permisos: Actuales: Leer" },
    "endpoint.tables.permissions.delete": { en: "Tables: Permissions: Delete", es: "Tablas: Permisos: Eliminar" },
    "endpoint.tables.permissions.modify": { en: "Tables: Permissions: Modify", es: "Tablas: Permisos: Modificar" },
    "endpoint.tables.permissions.read": { en: "Tables: Permissions: Read", es: "Tablas: Permisos: Leer" },
    "endpoint.tables.permissions.read.identifier": { en: "Tables: Permissions: Read (1)", es: "Tablas: Permisos: Leer (1)" },
    "endpoint.tables.permissions.users.out.read": { en: "Tables: Permissions: Users Out: Read", es: "Tablas: Permisos: Usuarios fuera: Leer" },
    "endpoint.tables.read": { en: "Tables: Read", es: "Tablas: Leer" },
    "endpoint.tables.read.identifier": { en: "Tables: Read (1)", es: "Tablas: Leer (1)" },
    "endpoint.tables.row-policy.add": { en: "Tables: Row Policy: Add", es: "Tablas: Políticas de fila: Añadir" },
    "endpoint.tables.row-policy.delete": { en: "Tables: Row Policy: Delete", es: "Tablas: Políticas de fila: Eliminar" },
    "endpoint.tables.row-policy.modify": { en: "Tables: Row Policy: Modify", es: "Tablas: Políticas de fila: Modificar" },
    "endpoint.tables.row-policy.read": { en: "Tables: Row Policy: Read", es: "Tablas: Políticas de fila: Leer" },
    "endpoint.tables.row-policy.read.identifier": { en: "Tables: Row Policy: Read (1)", es: "Tablas: Políticas de fila: Leer (1)" },
    "endpoint.tables.sorts.add": { en: "Sorts: Add", es: "Ordenaciones: Añadir" },
    "endpoint.tables.sorts.delete": { en: "Sorts: Delete", es: "Ordenaciones: Eliminar" },
    "endpoint.tables.sorts.modify": { en: "Sorts: Modify", es: "Ordenaciones: Modificar" },
    "endpoint.tables.sorts.position.modify": { en: "Sorts: Position: Modify", es: "Ordenaciones: Posición: Modificar" },
    "endpoint.tables.sorts.read": { en: "Sorts: Read", es: "Ordenaciones: Leer" },
    "endpoint.tables.sorts.visible.modify": { en: "Sorts: Visible: Modify", es: "Ordenaciones: Visibilidad: Modificar" },
    "endpoint.tables.views.add": { en: "Views: Add", es: "Vistas: Añadir" },
    "endpoint.tables.views.default": { en: "Views: Default", es: "Vistas: Predeterminada" },
    "endpoint.tables.views.delete": { en: "Views: Delete", es: "Vistas: Eliminar" },
    "endpoint.tables.views.purge": { en: "Views: Purge", es: "Vistas: Purgar" },
    "endpoint.tables.views.restore": { en: "Views: Restore", es: "Vistas: Restaurar" },
    "endpoint.tables.views.trash.read": { en: "Views: Trash: Read", es: "Vistas: Papelera: Leer" },
    "endpoint.tables.views.modify": { en: "Views: Modify", es: "Vistas: Modificar" },
    "endpoint.tables.views.read": { en: "Views: Read", es: "Vistas: Leer" },
    "endpoint.tables.views.read.identifier": { en: "Views: Read (1)", es: "Vistas: Leer (1)" },

    // Favorites (pinned tables and databases)
    "favorite.add": { en: "Pin as favorite", es: "Marcar como favorito" },
    "favorite.remove": { en: "Remove from favorites", es: "Quitar de favoritos" },
    "favorite.added": { en: "Added to favorites.", es: "Añadido a favoritos." },
    "favorite.removed": { en: "Removed from favorites.", es: "Eliminado de favoritos." },
};
