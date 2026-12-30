import { BaseController } from './base_controller.js';
import * as Tools from '../classes/tools.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { I18n } from '../i18n/i18n.js';
import { setIcon } from '../core/icons.js';

// Data models
import { Session } from '../models/Session.js';
import { Instance } from '../models/Instance.js';
import { Group } from '../models/Group.js';
import { Permission } from '../models/Permission.js';
import { User } from '../models/User.js';
import { Database } from '../models/Database.js';
import { DatabaseUser } from '../models/DatabaseUser.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { SelectOptions, OptionValue } from '../core/select.js';
import * as DOME from '../classes/dom_elements.js';
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import { MenuManager } from '../core/menu.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';
import { initShell } from '../core/shell.js';
import { Tabs } from '../core/tabs.js';
import { initInlineEdit, commitInlineEdit, setInlineValue } from '../core/inline_edit.js';
import { GroupsPermissions, comparePermissions_, endpointTitle_ } from './groups_permissions.js';
import { RESOURCE_STATE_OPTIONS, ResourceState, normalizeResourceState, stateLabel, stateLabelKey, stateBadgeClass } from '../constants/resource_states.js';

export class SettingsController extends BaseController{
    constructor() {
        super();

        // Models
        this.session = new Session;
        this.instance = new Instance;
        this.group = new Group;
        this.permission = new Permission;
        this.user = new User;
        this.database = new Database;
        this.databaseUser = new DatabaseUser;
        this.groupsPermissions = new GroupsPermissions(this.permission);
        this.currentDatabaseIdentifier = null;
        this.currentDatabaseName = null;
        this.currentDatabaseDescription = null;
        this.currentDatabaseState = null;

        // Destination selectors of the schema and transfer cards, built once in
        // build() and refilled every time the list of databases is read.
        this.select_schema_target = null;
        this.select_transfer_target = null;
        // Readable label of every database, used by the confirmation prompts.
        this.database_labels = new Map();

        // Notifications for each entity
        this.notifications = {
            groups: {
                read: new Notification('WARNING', 5000, '#component_groups_read .notifications'),
                add: new Notification('WARNING', 5000, '#component_groups_add .notifications'),
                delete: new Notification('WARNING', 5000, '#component_groups_delete .notifications'),
                compare: new Notification('WARNING', 5000, '#component_groups_compare .notifications')
            },
            users: {
                read: new Notification('WARNING', 5000, '#component_users_read .notifications'),
                add: new Notification('WARNING', 5000, '#component_users_add .notifications'),
                modify: new Notification('WARNING', 5000, '#component_users_modify .notifications'),
                delete: new Notification('WARNING', 5000, '#component_users_delete .notifications'),
                current: new Notification('WARNING', 5000, '#component_my_account_general .notifications'),
                changePassword: new Notification('WARNING', 5000, '#component_my_account_change_password .notifications')
            },
            databases: {
                read: new Notification('WARNING', 5000, '#component_databases_read .notifications'),
                add: new Notification('WARNING', 5000, '#component_databases_add .notifications'),
                modify: new Notification('WARNING', 5000, '#component_databases_detail_general .notifications'),
                delete: new Notification('WARNING', 5000, '#component_databases_delete .notifications')
            },
            databasesUsers: {
                read: new Notification('WARNING', 5000, '#component_databases_users_read .notifications'),
                add: new Notification('WARNING', 5000, '#component_databases_users_add .notifications'),
                delete: new Notification('WARNING', 5000, '#component_databases_users_delete .notifications')
            },
            apikey: {
                read: new Notification('WARNING', 5000, '#component_my_account_apikey .notifications'),
                generate: new Notification('WARNING', 5000, '#component_my_account_apikey .notifications'),
                revoke: new Notification('WARNING', 5000, '#component_my_account_apikey .notifications')
            }
        }

        this.options_user_status = new SelectOptions
        ([
            new OptionValue("active", window.structbxI18n ? window.structbxI18n.t('start.active') : 'Active', true)
            ,new OptionValue("inactive", window.structbxI18n ? window.structbxI18n.t('start.inactive') : 'Inactive')
        ]);
        this.options_user_status.Build_('#component_users_add select[name="status"]');
        this.options_user_status.Build_('#component_users_modify select[name="status"]');

        // Database status. The options come from the shared list, so the form,
        // the badges and the validation of the backend never drift apart.
        this.options_database_state = new SelectOptions(
            RESOURCE_STATE_OPTIONS.map(option => new OptionValue(
                option.value
                ,window.structbxI18n ? window.structbxI18n.t(option.labelKey) : option.label
            ))
        );
        this.options_database_state.Build_('#component_databases_detail_general select[name="state"]');

    }

    build() {
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        super.verifySession().then((result) => {
            if(!result){
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = "/login/";
                return;
            }
        });

        initShell();
        new MenuManager('#section_settings .sidebar', true);
        initInlineEdit();

        this.buildDestinationSelects_();

        // Every panel of settings is painted after the boot sequence: the
        // header, the active database and the endpoint permissions come from
        // there, so nothing here repeats a read the pipeline already did.
        super.start_().then(() => {
            this.readInstanceName();
            this.readGroups();
            this.readUsers();
            this.readCurrentUser();
            this.readApiKey();
            this.readDatabases();

            wait.Off_();
        }).catch(() => wait.Off());
    }

    bindEvents(){
        super.bindEvents();

        // ---- SECTION TABS ----
        // One switcher per section plus the one of the database detail. The
        // strip is a direct child of the container that owns the panels, which
        // is the scope core/tabs.js resolves.
        this.tabs_databases = new Tabs('#component_databases_tabs');
        this.tabs_database_detail = new Tabs('#component_databases_detail_tabs');
        this.tabs_my_account = new Tabs('#component_my_account_tabs');
        this.tabs_instance = new Tabs('#component_instance_tabs');

        // Archived tables belong to the current database, so they are read
        // when their tab becomes visible. Archived databases live in the main
        // panel next to the database grid and are read with the listing.
        dom.on(dom.qs('#component_databases_tabs'), 'app-tabs:change', (e) => {
            const id = e.detail ? e.detail.id : null;
            if (id === 'archived_tables')
                this.readArchivedTables();
            if (id === 'trash')
                this.readTrashResources();
        });

        // ---- INSTANCE ----
        dom.bind(document, 'submit', '#component_instance_name_read form', (e) => {
            e.preventDefault();
            this.modifyInstanceName();
        });
        dom.bind(document, 'submit', '#component_instance_logo_read form', (e) => {
            e.preventDefault();
            this.modifyInstanceLogo();
        });

        // ---- USERS ----
        dom.bind(document, 'click', '#component_users_read .add', () => {
            this.initGroupSelect('#component_users_add form select[name=id_group]', () => {
                showModal('#component_users_add');
            })
        });
        dom.bind(document, 'submit', '#component_users_add form', e => this.addUser(e));
        dom.bind(document, 'click', '#component_users_read table tbody tr', e => {
            this.preModifyUser(e)
        });
        dom.bind(document, 'submit', '#component_users_modify form', e => this.modifyUser(e));
        dom.bind(document, 'click', '#component_users_modify .delete', e => {
            e.preventDefault();
            const data = new FormData(dom.qs('#component_users_modify form'));
            dom.value('#component_users_delete input[name=identifier]', data.get('identifier'));
            dom.setHTML('#component_users_delete strong.username', data.get('username'));
            showModal('#component_users_delete');
        });
        dom.bind(document, 'submit', '#component_users_delete form', e => this.deleteUser(e));

        // My Account
        dom.bind(document, 'submit', '#component_my_account_general form', e => this.modifyCurrentUser(e));
        dom.bind(document, 'submit', '#component_my_account_change_password form', e => this.changePassword(e));

        // API Key
        dom.bind(document, 'click', '#component_my_account_apikey .generate', () => this.generateApiKey());
        dom.bind(document, 'click', '#component_my_account_apikey .revoke', () => this.revokeApiKey());
        dom.bind(document, 'click', '#component_my_account_apikey .toggle-show', function(e) {
            const input = dom.qs('#component_my_account_apikey input[name="api_key"]');
            if (!input)
                return;

            const icon = dom.qs('i', e.delegateTarget);
            const hidden = input.getAttribute('type') === 'password';
            input.setAttribute('type', hidden ? 'text' : 'password');
            setIcon(icon, hidden ? 'hidden' : 'view');
        });
        dom.bind(document, 'click', '#component_my_account_apikey .copy', function() {
            const input = dom.qs('#component_my_account_apikey input[name="api_key"]');
            if (!input)
                return;

            input.select();
            document.execCommand('copy');
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.api_key_copied') : 'API key copied to clipboard.');
        });

        // ---- GROUPS ----
        dom.bind(document, 'click', '#component_groups_read .add', (e) => {
            e.preventDefault();
            this.preAddGroup();
        });
        dom.bind(document, 'submit', '#component_groups_add form', e => this.addGroup(e));
        dom.bind(document, 'change', '#component_groups_add input[name=preset]', () => this.togglePreset_());
        dom.bind(document, 'click', '#component_groups_read .groups-table__toggle', e => {
            e.preventDefault();
            this.toggleGroupMatrix(e);
        });
        dom.bind(document, 'click', '#component_groups_read .groups-table__compare', e => {
            e.preventDefault();
            this.openCompare(e);
        });
        dom.bind(document, 'change', '#groups_compare_a, #groups_compare_b', () => this.readCompare());
        dom.bind(document, 'click', '#component_groups_read .groups-table__delete', e => {
            e.preventDefault();
            this.preDeleteGroup(e);
        });
        dom.bind(document, 'submit', '#component_groups_delete form', e => this.deleteGroup(e));

        // The group name is renamed in place; the row form owns the request
        dom.bind(document, 'click', '#component_groups_read .groups-table__rename', e => {
            e.preventDefault();
            this.startRename(e);
        });
        dom.bind(document, 'click', '#component_groups_read .groups-table__rename-cancel', e => {
            e.preventDefault();
            this.cancelRename(e);
        });
        dom.bind(document, 'submit', '#component_groups_read .groups-table__rename-form', e => {
            e.preventDefault();
            this.renameGroup(e);
        });
        dom.bind(document, 'keydown', '#component_groups_read .groups-table__rename-input', e => {
            if (e.key === 'Escape') {
                e.preventDefault();
                this.cancelRename(e);
            }
        });

        // ---- PERMISSIONS MATRIX ----
        // The checkboxes are updated in place; only the filter rewrites the list.
        dom.bind(document, 'change', '#component_groups_read .permissions-matrix__check', e => {
            this.groupsPermissions.toggleEndpoint(e.delegateTarget.value, e.delegateTarget.checked);
            this.groupsPermissions.sync();
        });
        dom.bind(document, 'change', '#component_groups_read .permissions-matrix__category-check', e => {
            this.groupsPermissions.setVisible(e.delegateTarget.checked, e.delegateTarget.getAttribute('data-category'));
            this.groupsPermissions.sync();
        });
        dom.bind(document, 'input', '#component_groups_read .permissions-matrix__filter', e => {
            this.filterMatrix(e.delegateTarget.value);
        });
        dom.bind(document, 'click', '#component_groups_read .permissions-matrix__select-all', e => {
            e.preventDefault();
            this.groupsPermissions.setVisible(true);
            this.paintMatrix();
        });
        dom.bind(document, 'click', '#component_groups_read .permissions-matrix__select-none', e => {
            e.preventDefault();
            this.groupsPermissions.setVisible(false);
            this.paintMatrix();
        });
        dom.bind(document, 'click', '#component_groups_read .permissions-matrix__discard', e => {
            e.preventDefault();
            this.groupsPermissions.discard();
            this.groupsPermissions.sync();
            this.updateGroupCount_();
        });
        dom.bind(document, 'click', '#component_groups_read .permissions-matrix__save', e => {
            e.preventDefault();
            this.saveMatrix(e.delegateTarget);
        });
        dom.bind(document, 'click', '#component_groups_read .group-detail__copy-btn', e => {
            e.preventDefault();
            this.stageCopyFrom(e);
        });

        // ---- DATABASES ----
        dom.bind(document, 'click', '#component_databases_read .add', (e) => {
            e.preventDefault();
            showModal('#component_databases_add');
        });
        dom.bind(document, 'submit', '#component_databases_add form', e => this.addDatabase(e));
        // One delegated listener on the grid: "Activate" must not also open the
        // detail, so the branch is resolved before anything else.
        dom.bind(document, 'click', '#component_databases_read .database-cards .database-card', e => {
            const button = e.target instanceof Element ? e.target.closest('.database-activate') : null;
            if (button) {
                e.preventDefault();
                // dataset writes `data-database-identifier`, so the identifier
                // lives in the dataset of the button (or of the card it is in).
                this.preActivateDatabase(button.dataset.databaseIdentifier || e.delegateTarget.dataset.databaseIdentifier);
                return;
            }
            e.preventDefault();
            this.openDatabaseDetail(e.delegateTarget);
        });
        dom.bind(document, 'submit', '#component_databases_activate form', e => this.activateDatabase(e));
        dom.bind(document, 'click', '#component_databases_detail .db-detail__back', e => {
            e.preventDefault();
            this.closeDatabaseDetail();
        });
        dom.bind(document, 'click', '#component_databases_users_read .add', (e) => {
            e.preventDefault();
            this.preAddDatabaseUser();
        });
        dom.bind(document, 'submit', '#component_databases_users_add form', e => this.addDatabaseUser(e));
        dom.bind(document, 'click', '#component_databases_users_read table tbody tr', e => {
            e.preventDefault();
            this.preDeleteDatabaseUser(e);
        });
        dom.bind(document, 'submit', '#component_databases_users_delete form', e => this.deleteDatabaseUser(e));
        dom.bind(document, 'click', '#component_databases_detail_general .delete', (e) => {
            e.preventDefault();
            this.preDeleteDatabase();
        });
        dom.bind(document, 'submit', '#component_databases_detail_general form', e => this.modifyDatabase(e));
        dom.bind(document, 'submit', '#component_databases_delete form', e => this.deleteDatabase(e));
        dom.bind(document, 'input', '#component_databases_delete input[name="confirm_name"]', function(e) {
            const expected = dom.qs('#component_databases_delete .database-name')?.textContent;
            const typed = e.delegateTarget.value;
            const submit = dom.qs('#component_databases_delete button[type="submit"]');
            if (submit)
                submit.disabled = typed !== expected;
        });

        // ---- ARCHIVED ----
        // Restoring reuses the modify endpoints with state=active, so no new
        // permission is needed and the row keeps every other value it had.
        dom.bind(document, 'click', '#component_databases_archived .archived-table-restore', e => {
            e.preventDefault();
            this.restoreArchivedTable(e.delegateTarget.getAttribute('table-identifier'));
        });
        dom.bind(document, 'click', '#component_databases_archived_databases .archived-database-restore', e => {
            e.preventDefault();
            this.restoreArchivedDatabase(e.delegateTarget.getAttribute('database-identifier'));
        });

        // ---- TRASH ----
        // The deleted elements are restored and purged through the endpoints
        // that already exist for each of them, so the trash adds no permission
        // of its own beyond the listings it reads.
        dom.bind(document, 'click', '#component_databases_trash_databases .trash-database-restore', e => {
            e.preventDefault();
            this.restoreTrashDatabase(e.delegateTarget.getAttribute('database-identifier'));
        });
        dom.bind(document, 'click', '#component_databases_trash_databases .trash-database-purge', e => {
            e.preventDefault();
            this.purgeTrashDatabase(e.delegateTarget.getAttribute('database-identifier'));
        });
        dom.bind(document, 'click', '#component_databases_trash_tables .trash-table-restore', e => {
            e.preventDefault();
            this.restoreTrashTable(e.delegateTarget.getAttribute('table-identifier'));
        });
        dom.bind(document, 'click', '#component_databases_trash_tables .trash-table-purge', e => {
            e.preventDefault();
            this.purgeTrashTable(e.delegateTarget.getAttribute('table-identifier'));
        });

        // ---- SCHEMA ----
        dom.bind(document, 'submit', '#component_database_schema_export', e => this.exportSchema(e));
        dom.bind(document, 'submit', '#component_database_schema_import', e => this.importSchema(e));
        dom.bind(document, 'change', '#database_schema_import_mode', () => this.syncSchemaImportMode());

        // ---- TRANSFER ----
        dom.bind(document, 'submit', '#component_database_transfer_export', e => this.exportTransfer(e));
        dom.bind(document, 'submit', '#component_database_transfer_import', e => this.importTransfer(e));
        dom.bind(document, 'change', '#database_transfer_import_mode', () => this.syncTransferImportMode());

    }

    // --------------------------------------------------
    // INSTANCE
    // --------------------------------------------------
    readInstanceName(){
        // Wait animation
        let wait = new ElementState('#component_instance_name_read .notifications', false, 'block', new WaitAnimation().for_block);

        // Request
        this.instance.readName().then((response_data) => {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_instance_name_read .notifications', 'target.instance_name_read');
            if(!result.Verify_())
                return;

            // Handle zero results
            if(response_data.body.data.length < 1){
                new Notification('WARNING', 0, '#component_instance_name_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('base.instance_name_failed') : 'Could not access instance name.');
                return;
            }

            dom.value('#component_instance_name_read input[name="name"]', response_data.body.data[0].value);
            setInlineValue('#component_instance_name_read .app-setting', response_data.body.data[0].value);
        });
    }

    modifyInstanceName(){
        // Wait animation
        let wait = new ElementState('#component_instance_name_read form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(dom.qs('#component_instance_name_read form')).Check_();
        if(!check){
            wait.Off_();
            dom.empty('#component_instance_name_read .notifications');
            new Notification('WARNING', 5000, '#component_instance_name_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const name = dom.value('#component_instance_name_read input[name="name"]');

        // Request
        this.instance.modifyName(name).then((response_data) =>
        {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_instance_name_read .notifications', 'target.instance_name_modify');
            if(!result.Verify_())
                return;

            commitInlineEdit('#component_instance_name_read .app-setting');
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.instance_name_updated') : 'Instance name updated successfully.');

            // The name is shown in three places: the settings panel, the header
            // of every page and the inline value. Each read repaints its own,
            // so the page does not need to be reloaded.
            this.readInstanceName();
            super.readInstanceName();
        });
    }

    // Modify instance logo
    modifyInstanceLogo(){
        // Wait animation
        let wait = new ElementState('#component_instance_logo_read form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(dom.qs('#component_instance_logo_read form')).Check_();
        if(!check){
            wait.Off_();
            dom.empty('#component_instance_logo_read .notifications');
            new Notification('WARNING', 5000, '#component_instance_logo_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const data = new FormData(dom.qs('#component_instance_logo_read form'));

        // Request
        this.instance.modifyLogo(data).then((response_data) => {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_instance_logo_read .notifications', 'target.instance_logo_modify');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.logo_updated') : 'Instance logo updated successfully.');

            // The logo URL is fixed, so the browser would serve the cached image:
            // every <img> that reads it is pointed to the same endpoint with a
            // cache busting parameter instead of reloading the page.
            this.refreshInstanceLogo_();
        });
    }

    // Reassigning the src with a new query value forces a fresh download of the
    // instance logo, in the header of every page and in the settings panel.
    refreshInstanceLogo_(){
        const stamp = Date.now();

        for (const image of dom.qsa('img[src^="/api/general/instanceLogo/read"]')) {
            const url = new URL(image.getAttribute('src'), window.location.origin);
            url.searchParams.set('v', stamp);
            image.setAttribute('src', url.pathname + url.search);
        }
    }

    // --------------------------------------------------
    // USERS
    // --------------------------------------------------
    readUsers() {
        const wait = new ElementState('#component_users_read .notifications', false, 'block', new WaitAnimation().for_block);
        this.user.readAll().then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_users_read .notifications', 'target.users_read');
            if (!result.Verify_()) return;
            if (response.body.data.length < 1) {
                new Notification('SUCCESS', 0, '#component_users_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('response.no_results') : 'No results.');
                return;
            }
            dom.empty('#component_users_read .notifications');
            dom.empty('#component_users_read table tbody');
            new UIElementsCreator('#component_users_read table tbody', response.body.data).Build_(row => {
                const statusText = row.status === 'active'
                    ? (window.structbxI18n ? window.structbxI18n.t('start.active') : 'Active')
                    : (window.structbxI18n ? window.structbxI18n.t('start.inactive') : 'Inactive');
                const elements = [
                    `<td scope="row">${row.username}</td>`,
                    `<td scope="row">${statusText}</td>`,
                    `<td scope="row">${row.group}</td>`,
                    `<td scope="row">${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`
                ];
                return new UIElementsPackage(`<tr user-identifier="${row.identifier}"></tr>`, elements).Pack_();
            });
        });
    }

    readCurrentUser() {
        const wait = new ElementState('#component_my_account_general .notifications', false, 'block', new WaitAnimation().for_block);
        this.user.current().then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_my_account_general .notifications', 'target.current_user_read');
            if (!result.Verify_()) return;
            if (response.body.data.length < 1) {
                new Notification('WARNING', 0, '#component_my_account_general .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.current_user_read_failed') : 'Could not access current user.');
                return;
            }
            dom.value('#component_my_account_general input[name="username"]', response.body.data[0].username);
            setInlineValue('#component_my_account_general .app-setting', response.body.data[0].username);
        });
    }

    modifyCurrentUser(e) {
        e.preventDefault();
        const wait = new ElementState('#component_my_account_general form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_my_account_general .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_my_account_general .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }
        const data = new FormData(e.target);
        this.user.modifyCurrentUsername(data.get('username')).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_my_account_general .notifications', 'target.current_user_modify');
            if (!result.Verify_()) return;
            commitInlineEdit('#component_my_account_general .app-setting');
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.current_user_updated') : 'Current user updated successfully.');
        });
    }

    changePassword(e) {
        e.preventDefault();
        const wait = new ElementState('#component_my_account_change_password form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_my_account_change_password .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_my_account_change_password .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }
        const data = new FormData(e.target);
        this.user.changePassword(data.get('current_password'), data.get('new_password'), data.get('new_password2')).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_my_account_change_password .notifications', 'target.password_modify');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.password_updated') : 'Password updated successfully.');
            Tools.CleanForm(e.target);
        });
    }

    addUser(e) {
        e.preventDefault();
        const wait = new ElementState('#component_users_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_users_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_users_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }
        const data = new FormData(e.target);
        this.user.add(data.get('username'), data.get('password'), data.get('id_group')).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_users_add .notifications', 'target.users_add');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_created') : 'User created successfully.');
            this.readUsers();
            Tools.CleanForm(e.target);
            hideModal('#component_users_add');
        });
    }

    preModifyUser(e){
        const identifier = e.delegateTarget.getAttribute('user-identifier');
        if (!identifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_identifier_not_found') : 'User identifier not found.');
            return;
        }
        const wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
        this.initGroupSelect('#component_users_modify form select[name=id_group]', () => {
            this.user.readByIdentifier(identifier).then(response => {
                const result = new ResponseManager(response, '', 'target.users_modify');
                if (!result.Verify_()) return;
                if (response.body.data.length < 1) {
                    new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                    wait.Off_();
                    return;
                }
                Tools.CleanForm('#component_users_modify form');
                dom.value('#component_users_modify input[name="identifier"]', response.body.data[0].identifier);
                dom.value('#component_users_modify input[name="username"]', response.body.data[0].username);
                dom.value('#component_users_modify select[name="status"]', response.body.data[0].status);
                dom.value('#component_users_modify select[name="id_group"]', response.body.data[0].id_group);
                wait.Off_();
                showModal('#component_users_modify');
            });
        });
    }

    modifyUser(e) {
        e.preventDefault();
        const wait = new ElementState('#component_users_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_users_modify .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_users_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }
        const data = new FormData(e.target);
        this.user.modify(data.get('identifier'), data.get('username'), data.get('status'), data.get('id_group'), data.get('password')).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_users_modify .notifications', 'target.users_modify');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_updated') : 'User updated successfully.');
            this.readUsers();
            hideModal('#component_users_modify');
        });
    }

    deleteUser(e) {
        e.preventDefault();
        const wait = new ElementState('#component_users_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const identifier = dom.value('#component_users_delete input[name=identifier]');
        this.user.delete(identifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_users_delete .notifications', 'target.users_delete');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_deleted') : 'User deleted.');
            hideModal('#component_users_delete');
            hideModal('#component_users_modify');
            this.readUsers();
        });
    }

    // --------------------------------------------------
    // GROUPS
    // --------------------------------------------------
    initGroupSelect(selector, callback) {
        const select = new SelectOptions();
        this.group.readAll().then(response => {
            try {
                const tmp = [];
                for (const row of response.body.data) {
                    tmp.push(new OptionValue(row.identifier, row.group));
                }
                select.options = tmp;
                select.Build_(selector);
                if (callback) callback();
            } catch (error) {
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.groups_read_failed') : 'Could not access groups.');
            }
        });
    }

    label_(key, fallback) {
        return window.structbxI18n ? window.structbxI18n.t(key) : fallback;
    }

    readGroups() {
        const wait = new ElementState('#component_groups_read .notifications', false, 'block', new WaitAnimation().for_block);
        this.group.readAll().then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_read .notifications', 'target.groups_read');
            if (!result.Verify_()) return;
            if (response.body.data.length < 1) {
                new Notification('SUCCESS', 0, '#component_groups_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('response.no_results') : 'No results.');
                return;
            }

            // The listing feeds the "copy from" and the comparison selects
            this.groups = response.body.data;

            dom.empty('#component_groups_read .notifications');
            dom.empty('#component_groups_read table tbody');

            new UIElementsCreator('#component_groups_read table tbody', response.body.data).Build_(row => {
                const name = dom.escapeHTML(row.group);
                const count = row.permissions_count ?? 0;

                const elements = [
                    `<td class="groups-table__expand">
                        <button type="button" class="btn btn-sm btn-secondary groups-table__toggle"
                                aria-expanded="false"
                                title="${dom.escapeHTML(this.label_('settings.expand_group', 'Show permissions'))}">
                            <i class="bi bi-chevron-right"></i>
                        </button>
                    </td>`,
                    `<td class="groups-table__name">
                        <span class="groups-table__name-value">${name}</span>
                        <form class="groups-table__rename-form d-none">
                            <input class="form-control form-control-sm groups-table__rename-input" type="text"
                                   name="group" maxlength="100" value="${name}">
                            <button type="submit" class="btn btn-sm btn-primary"
                                    title="${dom.escapeHTML(this.label_('settings.save', 'Save'))}">
                                <i class="bi bi-check-lg"></i>
                            </button>
                            <button type="button" class="btn btn-sm btn-secondary groups-table__rename-cancel"
                                    title="${dom.escapeHTML(this.label_('settings.cancel', 'Cancel'))}">
                                <i class="bi bi-x-lg"></i>
                            </button>
                        </form>
                    </td>`,
                    `<td class="groups-table__count">${count}</td>`,
                    `<td>${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`,
                    `<td class="groups-table__actions">
                        <button type="button" class="btn btn-sm btn-secondary groups-table__rename"
                                title="${dom.escapeHTML(this.label_('settings.rename_group', 'Rename group'))}">
                            <i class="bi bi-pencil"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-secondary groups-table__compare"
                                title="${dom.escapeHTML(this.label_('settings.compare_title', 'Compare permissions'))}">
                            <i class="bi bi-intersect"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-danger groups-table__delete"
                                title="${dom.escapeHTML(this.label_('settings.eliminar_grupo', 'Delete group'))}">
                            <i class="bi bi-trash"></i>
                        </button>
                    </td>`
                ];

                return new UIElementsPackage(
                    `<tr class="groups-table__row" group-identifier="${dom.escapeHTML(row.identifier)}" group-name="${name}"></tr>`,
                    elements
                ).Pack_();
            });
        });
    }

    preAddGroup() {
        // A group cannot be copied from itself, so every existing group is offered
        const select = dom.qs('#component_groups_add select[name=copy_from]');
        if (select) {
            select.innerHTML = '';
            for (const row of this.groups || []) {
                const option = document.createElement('option');
                option.value = row.identifier;
                option.textContent = row.group;
                select.append(option);
            }
        }

        const preset_all = dom.qs('#component_groups_add input[name=preset][value=all]');
        if (preset_all)
            preset_all.checked = true;

        this.togglePreset_();
        dom.empty('#component_groups_add .notifications');
        showModal('#component_groups_add');
    }

    togglePreset_() {
        const checked = dom.qs('#component_groups_add input[name=preset]:checked');
        const field = dom.qs('#group_add_copy_from_field');
        if (!field)
            return;

        dom.toggleClass(field, 'd-none', !checked || checked.value !== 'copy');
    }

    addGroup(e) {
        e.preventDefault();
        const wait = new ElementState('#component_groups_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_groups_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_groups_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);
        const preset = data.get('preset') || 'all';
        const copy_from = preset === 'copy' ? (data.get('copy_from') || '') : '';

        this.group.add(data.get('group'), preset, copy_from).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_add .notifications', 'target.groups_add');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_added') : 'Group added successfully.');
            this.readGroups();
            Tools.CleanForm(e.target);
            hideModal('#component_groups_add');
        });
    }

    groupRow_(target) {
        const element = target instanceof Element ? target : null;
        return element ? element.closest('tr[group-identifier]') : null;
    }

    // --------------------------------------------------
    // GROUPS: permission matrix
    // --------------------------------------------------
    closeMatrix() {
        for (const detail of dom.qsa('#component_groups_read .groups-table__detail'))
            detail.remove();

        for (const toggle of dom.qsa('#component_groups_read .groups-table__toggle'))
        {
            toggle.setAttribute('aria-expanded', 'false');
            const icon = dom.qs('i', toggle);
            if (icon)
                setIcon(icon, 'chevron-right');
        }

        this.groupsPermissions.close();
    }

    toggleGroupMatrix(e) {
        const row = this.groupRow_(e.delegateTarget);
        if (!row)
            return;

        const identifier = row.getAttribute('group-identifier');
        if (this.groupsPermissions.isOpen(identifier)) {
            this.closeMatrix();
            return;
        }

        this.closeMatrix();

        const toggle = dom.qs('.groups-table__toggle', row);
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'true');
            const icon = dom.qs('i', toggle);
            if (icon)
                setIcon(icon, 'chevron-down');
        }

        const detail = document.createElement('tr');
        detail.className = 'groups-table__detail';
        detail.setAttribute('group-detail', identifier);
        detail.innerHTML = `<td colspan="5">
            <div class="group-detail">
                <div class="group-detail__head">
                    <span class="group-detail__title">
                        <i class="bi bi-shield-lock me-1"></i>${dom.escapeHTML(this.label_('settings.matrix_title', 'Endpoint permissions'))}
                    </span>
                    <div class="group-detail__copy">
                        <select class="form-select form-select-sm group-detail__copy-select">
                            ${(this.groups || []).filter(item => item.identifier !== identifier)
                                .map(item => `<option value="${dom.escapeHTML(item.identifier)}">${dom.escapeHTML(item.group)}</option>`)
                                .join('')}
                        </select>
                        <button type="button" class="btn btn-sm btn-secondary group-detail__copy-btn">
                            <i class="bi bi-files me-1"></i>${dom.escapeHTML(this.label_('settings.copy_from', 'Copy from group'))}
                        </button>
                    </div>
                </div>
                <div class="group-detail__matrix"></div>
            </div>
        </td>`;
        row.after(detail);

        const wait = new ElementState('#component_groups_read .notifications', false, 'block', new WaitAnimation().for_block);
        this.groupsPermissions.open(identifier).then(failed => {
            wait.Off_();
            if (failed) {
                const result = new ResponseManager(failed, '#component_groups_read .notifications', 'target.permissions_read');
                result.Verify_();
                this.closeMatrix();
                return;
            }

            this.paintMatrix();
        });
    }

    paintMatrix() {
        const slot = dom.qs('#component_groups_read .group-detail__matrix');
        this.groupsPermissions.paint(slot);
    }

    filterMatrix(text) {
        this.groupsPermissions.setFilter(text);
        this.paintMatrix();
    }

    saveMatrix(button) {
        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);
        this.groupsPermissions.save().then(response => {
            wait.Off_();
            if (!response)
                return;

            const result = new ResponseManager(response, '#component_groups_read .notifications', 'target.permissions_sync');
            if (!result.Verify_()) {
                this.paintMatrix();
                return;
            }

            const body = response.body || {};
            const granted = body.granted ? String(body.granted).split(',').filter(Boolean).length : 0;
            const revoked = body.revoked ? String(body.revoked).split(',').filter(Boolean).length : 0;

            new Notification('SUCCESS').Show_(window.structbxI18n
                ? window.structbxI18n.t('settings.permissions_saved', { granted: granted, revoked: revoked })
                : `${granted} endpoints granted and ${revoked} revoked.`);

            this.updateGroupCount_();
            this.paintMatrix();
        });
    }

    updateGroupCount_() {
        const row = dom.qs(`#component_groups_read tr[group-identifier="${this.groupsPermissions.id()}"]`);
        if (!row)
            return;

        const cell = dom.qs('.groups-table__count', row);
        if (cell)
            cell.textContent = this.groupsPermissions.grantedCount();

        const cached = (this.groups || []).find(item => item.identifier === this.groupsPermissions.id());
        if (cached)
            cached.permissions_count = this.groupsPermissions.grantedCount();
    }

    // Copies another group into the matrix without saving: the user reviews the
    // pending diff and confirms it with the regular save button.
    stageCopyFrom(e) {
        const select = dom.qs('#component_groups_read .group-detail__copy-select');
        const source = select ? select.value : '';
        if (!source) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.no_copy_source') : 'Select the group to copy the permissions from.');
            return;
        }

        const wait = new ElementState('#component_groups_read .notifications', false, 'block', new WaitAnimation().for_block);
        this.permission.readByGroup(source).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_read .notifications', 'target.permissions_read');
            if (!result.Verify_())
                return;

            this.groupsPermissions.stageFrom(response.body.data);
            this.paintMatrix();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.copy_staged') : 'Permissions copied. Review the changes and save them.');
        });
    }

    // --------------------------------------------------
    // GROUPS: comparison
    // --------------------------------------------------
    openCompare(e) {
        const row = this.groupRow_(e.delegateTarget);

        const fill = (selector, selected) => {
            const select = dom.qs(selector);
            if (!select)
                return;

            select.innerHTML = '';
            for (const item of this.groups || []) {
                const option = document.createElement('option');
                option.value = item.identifier;
                option.textContent = item.group;
                option.selected = item.identifier === selected;
                select.append(option);
            }
        };

        const current = row ? row.getAttribute('group-identifier') : '';
        const other = (this.groups || []).find(item => item.identifier !== current);

        fill('#groups_compare_a', current);
        fill('#groups_compare_b', other ? other.identifier : '');

        dom.empty('#component_groups_compare .notifications');
        showModal('#component_groups_compare');
        this.readCompare();
    }

    readCompare() {
        const id_a = dom.value('#groups_compare_a');
        const id_b = dom.value('#groups_compare_b');
        if (!id_a || !id_b)
            return;

        const empty = dom.qs('#component_groups_compare .compare-result__empty');
        const lists = dom.qs('#component_groups_compare .compare-result__lists');
        const same = dom.qs('#component_groups_compare .compare-result__same');

        Promise.all([this.permission.readByGroup(id_a), this.permission.readByGroup(id_b)]).then(([response_a, response_b]) => {
            const failed = [response_a, response_b].find(response =>
                !response || response.error || !response.body || response.body.data === undefined);

            if (failed) {
                const result = new ResponseManager(failed, '#component_groups_compare .notifications', 'target.permissions_read');
                result.Verify_();
                return;
            }

            const { only_a, only_b } = comparePermissions_(response_a.body.data, response_b.body.data);

            const item = (row) => `<li>
                <span class="permissions-matrix__title">${dom.escapeHTML(endpointTitle_(row))}</span>
                <code class="permissions-matrix__endpoint">${dom.escapeHTML(row.endpoint)}</code>
                <span class="method-badge method-badge--${(row.action === 'DEL' ? 'delete' : String(row.action || '').toLowerCase())}">${row.action === 'DEL' ? 'DELETE' : row.action}</span>
            </li>`;

            dom.setHTML('#component_groups_compare .compare-result__list--a', only_a.map(item).join(''));
            dom.setHTML('#component_groups_compare .compare-result__list--b', only_b.map(item).join(''));

            dom.addClass(empty, 'd-none');
            const identical = only_a.length === 0 && only_b.length === 0;
            dom.toggleClass(lists, 'd-none', identical);
            dom.toggleClass(same, 'd-none', !identical);
        });
    }

    // --------------------------------------------------
    // GROUPS: rename and delete
    // --------------------------------------------------
    startRename(e) {
        const row = this.groupRow_(e.delegateTarget);
        if (!row)
            return;

        const form = dom.qs('.groups-table__rename-form', row);
        const value = dom.qs('.groups-table__name-value', row);
        if (!form || !value)
            return;

        dom.addClass(value, 'd-none');
        dom.removeClass(form, 'd-none');

        const input = dom.qs('.groups-table__rename-input', row);
        if (input) {
            input.focus();
            input.select();
        }
    }

    cancelRename(e) {
        const element = e.target instanceof Element ? e.target : null;
        const row = element ? element.closest('tr[group-identifier]') : null;
        if (!row)
            return;

        const form = dom.qs('.groups-table__rename-form', row);
        const value = dom.qs('.groups-table__name-value', row);

        if (form) {
            const input = dom.qs('.groups-table__rename-input', row);
            if (input)
                input.value = row.getAttribute('group-name') || '';
            dom.addClass(form, 'd-none');
        }
        if (value)
            dom.removeClass(value, 'd-none');
    }

    renameGroup(e) {
        const form = e.target instanceof Element ? e.target.closest('form') : null;
        const row = form ? form.closest('tr[group-identifier]') : null;
        if (!row || !form)
            return;

        const input = dom.qs('.groups-table__rename-input', form);
        const name = input ? input.value.trim() : '';
        if (!name) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_name_empty') : 'The group name cannot be empty.');
            return;
        }

        const identifier = row.getAttribute('group-identifier');
        const wait = new ElementState(dom.qs('button[type=submit]', form), true, 'button', new WaitAnimation().for_button);

        this.group.modify(identifier, name).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_read .notifications', 'target.groups_modify');
            if (!result.Verify_())
                return;

            row.setAttribute('group-name', name);

            const value = dom.qs('.groups-table__name-value', row);
            if (value)
                value.textContent = name;

            if (input)
                input.value = name;

            dom.addClass(form, 'd-none');
            if (value)
                dom.removeClass(value, 'd-none');

            const cached = (this.groups || []).find(item => item.identifier === identifier);
            if (cached)
                cached.group = name;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_updated') : 'Group updated successfully.');
        });
    }

    preDeleteGroup(e) {
        const row = this.groupRow_(e.delegateTarget);
        const identifier = row ? row.getAttribute('group-identifier') : '';
        const name = row ? row.getAttribute('group-name') : '';

        if (!identifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_identifier_not_found') : 'Group identifier not found.');
            return;
        }

        dom.value('#component_groups_delete input[name=identifier]', identifier);
        dom.setHTML('#component_groups_delete strong.group', dom.escapeHTML(name));
        dom.empty('#component_groups_delete .notifications');
        showModal('#component_groups_delete');
    }

    deleteGroup(e) {
        e.preventDefault();
        const wait = new ElementState('#component_groups_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const identifier = dom.value('#component_groups_delete input[name=identifier]');
        this.group.delete(identifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_delete .notifications', 'target.groups_delete');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_deleted') : 'Group deleted.');
            hideModal('#component_groups_delete');
            this.closeMatrix();
            this.readGroups();
        });
    }

    // --------------------------------------------------
    // DATABASES
    // --------------------------------------------------
    readDatabases() {
        const wait = new ElementState('#component_databases_read .notifications', false, 'block', new WaitAnimation().for_block);

        this.database.read().then(response => {
            wait.Off_();
            dom.empty('#component_databases_read .notifications');
            dom.empty('#component_databases_read .database-cards');
            dom.addClass('#component_databases_read .databases_empty', 'd-none');

            const result = new ResponseManager(response, '#component_databases_read .notifications', 'target.databases_read');

            // The archived sections are read even when no database is listed
            // above: a user whose databases are all archived would otherwise
            // never see the only screen that can bring them back.
            this.readArchivedResources();

            if(!result.Verify_())
                return;

            if(response.body.data.length < 1) {
                dom.removeClass('#component_databases_read .databases_empty', 'd-none');
                return;
            }

            // The export selector offers the same databases this instance lists.
            this.buildSchemaDatabaseSelector(response.body.data);
            this.renderDatabaseCards_(response.body.data);
        });
    }

    // Cards are built node by node instead of interpolating a string template:
    // the name and the description are user input and would otherwise land
    // unescaped inside HTML attributes.
    renderDatabaseCards_(rows) {
        const container = dom.qs('#component_databases_read .database-cards');
        if (!container)
            return;

        const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;
        const active_identifier = this.currentDatabaseFullData?.identifier;

        for (const row of rows) {
            const state = normalizeResourceState(row.state);
            const card = document.createElement('article');
            card.className = 'database-card';
            card.dataset.databaseIdentifier = row.identifier;
            card.dataset.databaseName = row.name ?? '';
            card.dataset.databaseDescription = row.description ?? '';
            card.dataset.databaseState = state;

            if (active_identifier && active_identifier === row.identifier)
                card.classList.add('is-active');

            const head = document.createElement('div');
            head.className = 'database-card__head';

            const name = document.createElement('h3');
            name.className = 'database-card__name';
            name.textContent = row.name ?? '';
            head.appendChild(name);

            const badge = document.createElement('span');
            badge.className = `badge ${stateBadgeClass(state)}`;
            badge.dataset.i18n = stateLabelKey(state);
            badge.textContent = stateLabel(state);
            head.appendChild(badge);
            card.appendChild(head);

            if (row.description) {
                const description = document.createElement('p');
                description.className = 'database-card__description';
                description.textContent = row.description;
                card.appendChild(description);
            }

            const meta = document.createElement('div');
            meta.className = 'database-card__meta';
            const created = row.created_at ? Tools.formatDateTime(row.created_at) : '';
            for (const text of [`${row.size ?? 0} MB`, `${row.directory_size ?? 0} MB`, created]) {
                if (!text)
                    continue;
                const item = document.createElement('span');
                item.textContent = text;
                meta.appendChild(item);
            }
            card.appendChild(meta);

            const actions = document.createElement('div');
            actions.className = 'database-card__actions';
            const activate = document.createElement('button');
            activate.type = 'button';
            activate.className = 'btn btn-sm btn-primary database-activate';
            activate.dataset.databaseIdentifier = row.identifier;
            activate.title = t('settings.activate', 'Activate');
            activate.textContent = t('settings.activate', 'Activate');
            actions.appendChild(activate);
            card.appendChild(actions);

            container.appendChild(card);
        }
    }

    // Hook of BaseController.readDatabasesSelector(): the selector resolves the
    // current database after the listing of settings may have arrived, so the
    // active card is marked here instead of racing the order of both reads.
    onDatabaseInfoLoaded() {
        this.paintActiveDatabase_();
    }

    // Hook of BaseController.refreshCurrentDatabase_(): the open database
    // changed, so every panel that lists a per database resource is read again.
    // The grid also repopulates the export/import selectors and the archived
    // sections, and the trash is read because its tables belong to a database.
    onDatabaseChanged_() {
        this.closeDatabaseDetail();
        this.readDatabases();
        this.readTrashResources();
    }

    paintActiveDatabase_() {
        const active_identifier = this.currentDatabaseFullData?.identifier;
        for (const card of dom.qsa('#component_databases_read .database-card'))
            card.classList.toggle('is-active', !!active_identifier && card.dataset.databaseIdentifier === active_identifier);
    }

    // --------------------------------------------------
    // DATABASE DETAIL
    // --------------------------------------------------
    openDatabaseDetail(card) {
        const identifier = card?.dataset.databaseIdentifier;
        const name = card?.dataset.databaseName ?? '';
        const description = card?.dataset.databaseDescription ?? '';
        const state = normalizeResourceState(card?.dataset.databaseState);

        if (!identifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_identifier_not_found') : 'Database identifier not found.');
            return;
        }

        this.currentDatabaseIdentifier = identifier;
        this.currentDatabaseName = name;
        this.currentDatabaseDescription = description;
        this.currentDatabaseState = state;

        const detail_name = dom.qs('#component_databases_detail .database-name');
        if (detail_name)
            detail_name.textContent = name;

        dom.value('#component_databases_detail_general input[name="identifier"]', identifier);
        dom.value('#component_databases_detail_general input[name="name"]', name);
        dom.value('#component_databases_detail_general textarea[name="description"]', description);
        dom.value('#component_databases_detail_general select[name="state"]', state);
        dom.empty('#component_databases_detail_general .notifications');

        const users_name = dom.qs('#component_databases_users_read .database-name');
        if (users_name)
            users_name.textContent = name;

        dom.addClass('#component_databases_list', 'd-none');
        dom.removeClass('#component_databases_detail', 'd-none');

        if (this.tabs_database_detail)
            this.tabs_database_detail.select_('general');

        this.readDatabaseUsers();
    }

    closeDatabaseDetail() {
        dom.addClass('#component_databases_detail', 'd-none');
        dom.removeClass('#component_databases_list', 'd-none');
        this.currentDatabaseIdentifier = null;
        this.currentDatabaseName = null;
        this.currentDatabaseDescription = null;
    }

    // --------------------------------------------------
    // DATABASE ACTIVATION
    // --------------------------------------------------
    preActivateDatabase(identifier) {
        if (!identifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_identifier_not_found') : 'Database identifier not found.');
            return;
        }

        const card = dom.qs(`#component_databases_read .database-card[data-database-identifier="${identifier}"]`);
        const name = card?.dataset.databaseName ?? '';

        dom.value('#component_databases_activate input[name="identifier"]', identifier);
        const label = dom.qs('#component_databases_activate .database-name');
        if (label)
            label.textContent = name;
        dom.empty('#component_databases_activate .notifications');
        showModal('#component_databases_activate');
    }

    // Local on purpose: BaseController.changeCurrentDatabase() reports the
    // error with an empty selector, which would surface it outside the modal.
    activateDatabase(e) {
        e.preventDefault();

        const identifier = dom.value('#component_databases_activate input[name="identifier"]');
        const wait = new ElementState('#component_databases_activate button[type="submit"]', true, 'button', new WaitAnimation().for_button);

        this.database.change(identifier).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_databases_activate .notifications', 'target.databases_change');
            if (!result.Verify_())
                return;

            hideModal('#component_databases_activate');
            this.closeDatabaseDetail();

            // The page stays open: the shell and the panels of settings are
            // repainted in place for the database that is now active.
            const page_wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            this.refreshCurrentDatabase_().then(() => page_wait.Off_());
        });
    }

    // --------------------------------------------------
    // SCHEMA EXPORT / IMPORT
    // --------------------------------------------------
    //
    // The destination of an import is a CustomSelect fed with the databases of
    // the instance: the visible label is the name and the identifier travels as
    // a hint, because the identifier is what the server receives and what a new
    // database would be called. Typing an identifier that does not exist yet
    // creates the database, which is how a database is duplicated inside one
    // instance, so the free value of the component is enabled.
    buildDestinationSelects_() {
        this.select_schema_target = this.buildDestinationSelect_('#database_schema_import_target');
        this.select_transfer_target = this.buildDestinationSelect_('#database_transfer_import_target');
    }

    buildDestinationSelect_(selector) {
        const container = dom.qs(selector);
        if (!container)
            return null;

        const select = new DOME.CustomSelect(container, {minWidth: 320, maxHeight: 320});

        // The value of the component is submitted under the field the server
        // already reads, so no extra hidden mirror is needed.
        select.hiddenInput.setAttribute('name', 'target-database');

        select.enableFreeValue_((text) => {
            const identifier = String(text ?? '').trim();
            if (!identifier)
                return;

            if (!select.findItem_(identifier))
                this.addDestinationOption_(select, identifier, identifier);

            select.setValue(identifier);
        });

        return select;
    }

    addDestinationOption_(select, identifier, name) {
        const label = name || identifier;
        const option = dom.escapeHTML(label);
        const escaped_identifier = dom.escapeHTML(identifier);

        select.AddOption_(escaped_identifier
            ,`<span class="custom-select-option">
                <span class="custom-select-option-text">
                    <span class="custom-select-option-label">${option}</span>
                    <span class="custom-select-option-hint">${escaped_identifier}</span>
                </span>
            </span>`
            ,{
                title: label === identifier ? identifier : `${label} (${identifier})`,
                // The trigger stays on one line with the name only.
                displayHtml: `<span class="custom-select-option">
                    <span class="custom-select-option-label">${option}</span>
                </span>`
            });
    }

    populateDestinationSelects_(rows) {
        // The confirmation prompts name the database the way the user sees it.
        this.database_labels = new Map(rows.map(row => [row.identifier, row.name || row.identifier]));

        for (const select of [this.select_schema_target, this.select_transfer_target]) {
            if (!select)
                continue;

            // The listing is read again after every create and import: refilling
            // must not drop the choice nor show an option twice.
            const current = select.getValue();
            select.ClearOptions_();

            for (const row of rows)
                this.addDestinationOption_(select, row.identifier, row.name);

            if (!current)
                continue;

            if (!select.setValue(current))
            {
                // A typed identifier has no row of its own until the import runs.
                this.addDestinationOption_(select, current, current);
                select.setValue(current);
            }
        }
    }

    buildSchemaDatabaseSelector(rows) {
        const select = dom.qs('#database_schema_export_identifier');
        if (!select)
            return;

        const options = new SelectOptions(
            rows.map(row => new OptionValue(row.identifier, row.name))
        );
        options.Build_(select);

        this.populateDestinationSelects_(rows);

        // The transfer card mirrors the schema one: the same databases feed its
        // export selector.
        const transfer_select = dom.qs('#database_transfer_export_identifier');
        if (transfer_select) {
            const transfer_options = new SelectOptions(
                rows.map(row => new OptionValue(row.identifier, row.name))
            );
            transfer_options.Build_(transfer_select);
        }
    }

    // The destination is only meaningful when the schema goes inside a database
    // that already exists: in full mode the database of the file is created.
    syncSchemaImportMode() {
        const field = dom.qs('#database_schema_import_target_field');
        if (!field)
            return;

        const into = dom.value('#database_schema_import_mode') === 'into';
        field.classList.toggle('d-none', !into);
        this.syncDestinationSelection_(this.select_schema_target, into);
    }

    // A destination left behind while the field is hidden would travel with the
    // form and land in a confirmation prompt the user is not looking at.
    syncDestinationSelection_(select, into) {
        if (!select)
            return;

        select.hiddenInput.required = into;
        if (!into)
            select.clearValue();
    }

    exportSchema(e) {
        e.preventDefault();

        const wait = new ElementState('#component_database_schema_export button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const identifier = dom.value('#database_schema_export_identifier');

        if (!identifier) {
            wait.Off_();
            dom.empty('#component_database_schema .notifications');
            new Notification('WARNING', 5000, '#component_database_schema .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.schema_invalid_fields') : 'Select a database and a .json file.');
            return;
        }

        this.database.exportSchema(identifier).then(async response => {
            wait.Off_();

            // A rejected export answers with the JSON envelope of the server, not
            // with the file, so the failure is reported as a notification.
            if (!response.ok) {
                const result = new ResponseManager({ status: response.status, body: await response.json().catch(() => ({})) }, '#component_database_schema .notifications', 'target.schema_export');
                result.Verify_();
                return;
            }

            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            document.body.appendChild(link);
            link.style.display = 'none';
            link.href = url;
            link.download = `${identifier}.structbx-schema.json`;
            link.click();
            URL.revokeObjectURL(url);
            document.body.removeChild(link);

            new Notification('SUCCESS', 5000, '#component_database_schema .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.schema_exported') : 'Schema exported.');
        }).catch(error => {
            wait.Off_();
            new Notification('WARNING', 5000, '#component_database_schema .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.schema_export_failed', { error: error }) : `The schema could not be exported: ${error}`);
        });
    }

    importSchema(e) {
        e.preventDefault();

        const wait = new ElementState('#component_database_schema_import button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const data = new FormData(e.target);
        const file = data.get('schema_file');
        const mode = data.get('mode') || 'full';
        const target = (data.get('target-database') || '').trim();

        if (!file || !file.name || (mode === 'into' && !target)) {
            wait.Off_();
            dom.empty('#component_database_schema .notifications');
            new Notification('WARNING', 5000, '#component_database_schema .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.schema_invalid_fields') : 'Select a database and a .json file.');
            return;
        }

        data.set('mode', mode);
        data.set('target-database', target);
        if (!data.has('dry_run'))
            data.set('dry_run', '0');

        this.database.importSchema(data).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_database_schema .notifications', 'target.schema_import');
            if (!result.Verify_())
                return;

            this.paintSchemaReport_(response.body);
            this.readDatabases();
        });
    }

    paintSchemaReport_(report) {
        const container = dom.qs('#component_database_schema .schema-report');
        if (!container)
            return;

        const i18n = window.structbxI18n;
        const t = (key, params) => i18n ? i18n.t(key, params) : key;
        const entries = Array.isArray(report.entries) ? report.entries : [];

        // The summary counts what happened per object: DDL commits implicitly in
        // MySQL, so a partial import is normal and the report is the only record.
        const summary = document.createElement('p');
        summary.className = 'app-card__desc mb-2';
        summary.textContent = t('settings.schema_import_summary', { created: report.created, skipped: report.skipped, failed: report.failed });

        const table = document.createElement('table');
        table.className = 'table table-sm table-bordered align-middle';
        table.innerHTML = `<thead><tr>
            <th scope="col">${t('settings.schema_import_kind_table')}</th>
            <th scope="col">${t('settings.database_name')}</th>
            <th scope="col">${t('settings.schema_import_identifier')}</th>
            <th scope="col">${t('settings.schema_import_source_identifier')}</th>
            <th scope="col">${t('settings.status')}</th>
            <th scope="col">${t('settings.description')}</th>
        </tr></thead>`;

        const body = document.createElement('tbody');
        for (const entry of entries) {
            const row = document.createElement('tr');
            // The identifier of the file only differs when it was already taken
            // in the instance and had to be regenerated, which is exactly what
            // the user needs to know after duplicating a database.
            const renamed = entry.source_identifier && entry.source_identifier !== entry.identifier;
            for (const value of [
                t(`settings.schema_import_kind_${entry.kind}`),
                entry.name || entry.identifier,
                entry.identifier || '',
                renamed ? entry.source_identifier : '',
                t(`settings.schema_import_status_${entry.status}`),
                entry.message || ''
            ]) {
                const cell = document.createElement('td');
                cell.textContent = value;
                row.appendChild(cell);
            }
            body.appendChild(row);
        }
        table.appendChild(body);

        container.replaceChildren(summary, table);
        container.classList.remove('d-none');
    }

    // --------------------------------------------------
    // TRANSFER EXPORT / IMPORT
    // --------------------------------------------------
    syncTransferImportMode() {
        const field = dom.qs('#database_transfer_import_target_field');
        if (!field)
            return;

        const into = dom.value('#database_transfer_import_mode') === 'into';
        field.classList.toggle('d-none', !into);
        this.syncDestinationSelection_(this.select_transfer_target, into);
    }

    exportTransfer(e) {
        e.preventDefault();

        const wait = new ElementState('#component_database_transfer_export button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const identifier = dom.value('#database_transfer_export_identifier');

        if (!identifier) {
            wait.Off_();
            dom.empty('#component_database_transfer .notifications');
            new Notification('WARNING', 5000, '#component_database_transfer .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.transfer_invalid_fields') : 'Select a database.');
            return;
        }

        this.database.exportTransfer(identifier).then(async response => {
            wait.Off_();

            if (!response.ok) {
                const result = new ResponseManager({ status: response.status, body: await response.json().catch(() => ({})) }, '#component_database_transfer .notifications', 'target.transfer_export');
                result.Verify_();
                return;
            }

            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            document.body.appendChild(link);
            link.style.display = 'none';
            link.href = url;
            link.download = `${identifier}.structbx`;
            link.click();
            URL.revokeObjectURL(url);
            document.body.removeChild(link);

            new Notification('SUCCESS', 5000, '#component_database_transfer .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.transfer_exported') : 'Database exported.');
        }).catch(error => {
            wait.Off_();
            new Notification('WARNING', 5000, '#component_database_transfer .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.transfer_export_failed', { error: error }) : `The database could not be exported: ${error}`);
        });
    }

    // Readable label of a destination: the name and, in parentheses, the
    // identifier the prompt asks for. A typed identifier has no name of its own.
    destinationLabel_(identifier) {
        const name = this.database_labels.get(identifier);
        return name ? `${name} (${identifier})` : identifier;
    }

    importTransfer(e) {
        e.preventDefault();

        const data = new FormData(e.target);
        const file = data.get('transfer_file');
        const mode = data.get('mode') || 'full';
        const target = (data.get('target-database') || '').trim();
        const conflict = data.get('conflict') || 'add_only';
        const dry_run = data.has('dry_run');

        if (!file || !file.name || (mode === 'into' && !target)) {
            dom.empty('#component_database_transfer .notifications');
            new Notification('WARNING', 5000, '#component_database_transfer .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.transfer_invalid_fields') : 'Select a database and a .structbx file.');
            return;
        }

        // Emptying the tables of the destination cannot be undone and is the only
        // destructive branch of a transfer, so it is confirmed before anything is
        // sent to the server. A dry run never deletes anything and skips it.
        if (!dry_run && conflict === 'replace') {
            const t = (key, params) => window.structbxI18n ? window.structbxI18n.t(key, params) : key;
            // The prompt names the database the way the user picked it (the name
            // and the identifier), while what has to be typed is always the
            // identifier: a name is not unique and would not identify anything.
            const label = mode === 'into' ? this.destinationLabel_(target) : '';
            const expected = mode === 'into' ? target : t('settings.transfer_import_replace_confirm_word');
            const message = mode === 'into'
                ? t('settings.transfer_import_replace_confirm', { database: label, identifier: expected })
                : t('settings.transfer_import_replace_confirm_full', { identifier: expected });
            const typed = window.prompt(message);
            if (typed === null)
                return;
            if (typed.trim() !== expected) {
                dom.empty('#component_database_transfer .notifications');
                new Notification('WARNING', 5000, '#component_database_transfer .notifications').Show_(t('settings.transfer_import_replace_mismatch'));
                return;
            }
        }

        const wait = new ElementState('#component_database_transfer_import button[type=submit]', true, 'button', new WaitAnimation().for_button);

        data.set('mode', mode);
        data.set('target-database', target);
        data.set('conflict', conflict);
        if (!dry_run)
            data.set('dry_run', '0');

        this.database.importTransfer(data).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_database_transfer .notifications', 'target.transfer_import');
            if (!result.Verify_())
                return;

            this.paintTransferReport_(response.body);
            this.readDatabases();
        }).catch(error => {
            wait.Off_();
            new Notification('WARNING', 5000, '#component_database_transfer .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('settings.transfer_import_failed', { error: error }) : `The database could not be imported: ${error}`);
        });
    }

    paintTransferReport_(report) {
        const container = dom.qs('#component_database_transfer .transfer-report');
        if (!container)
            return;

        const t = (key, params) => window.structbxI18n ? window.structbxI18n.t(key, params) : key;

        const summary = document.createElement('p');
        summary.className = 'app-card__desc mb-2';
        summary.textContent = t('settings.transfer_import_summary', {
            created: report.created,
            skipped: report.skipped,
            failed: report.failed,
            files_created: report.files_created,
            files_failed: report.files_failed,
            schema_created: report.schema_created,
            schema_skipped: report.schema_skipped,
            schema_failed: report.schema_failed
        });

        const children = [summary];

        // The object report of the schema phase is the same table the schema card
        // paints, so both cards tell the same story about identifiers and renames.
        const entries = Array.isArray(report.schema_entries) ? report.schema_entries : [];
        if (entries.length > 0) {
            const table = document.createElement('table');
            table.className = 'table table-sm table-bordered align-middle';
            table.innerHTML = `<thead><tr>
                <th scope="col">${t('settings.schema_import_kind_table')}</th>
                <th scope="col">${t('settings.database_name')}</th>
                <th scope="col">${t('settings.schema_import_identifier')}</th>
                <th scope="col">${t('settings.schema_import_source_identifier')}</th>
                <th scope="col">${t('settings.status')}</th>
                <th scope="col">${t('settings.description')}</th>
            </tr></thead>`;

            const body = document.createElement('tbody');
            for (const entry of entries) {
                const row = document.createElement('tr');
                const renamed = entry.source_identifier && entry.source_identifier !== entry.identifier;
                for (const value of [
                    t(`settings.schema_import_kind_${entry.kind}`),
                    entry.name || entry.identifier,
                    entry.identifier || '',
                    renamed ? entry.source_identifier : '',
                    t(`settings.schema_import_status_${entry.status}`),
                    entry.message || ''
                ]) {
                    const cell = document.createElement('td');
                    cell.textContent = value;
                    row.appendChild(cell);
                }
                body.appendChild(row);
            }
            table.appendChild(body);
            children.push(table);
        }

        container.replaceChildren(...children);
        container.classList.remove('d-none');
    }

    // --------------------------------------------------
    // ARCHIVED RESOURCES
    // --------------------------------------------------
    //
    // An archived table or database is hidden from every listing, so this
    // section is the only route back: it reads them with state=archived and
    // restores them through the modify endpoints, which already exist and are
    // already granted.

    readArchivedResources(){
        this.readArchivedTables();
        this.readArchivedDatabases();
    }

    readArchivedTables(){
        const container = '#component_databases_archived';
        const notifications = `${container} .archived-tables-notifications`;
        const wait = new ElementState(notifications, false, 'block', new WaitAnimation().for_block);

        this.table.readAll(ResourceState.Archived).then(response => {
            wait.Off_();
            dom.empty(notifications);
            dom.empty(`${container} table.archived-tables tbody`);
            dom.addClass(`${container} .archived_tables_empty`, 'd-none');

            const result = new ResponseManager(response, notifications, 'target.archived_tables');
            if(!result.Verify_())
                return;

            const rows = response.body.data || [];
            if(rows.length < 1){
                dom.removeClass(`${container} .archived_tables_empty`, 'd-none');
                return;
            }

            new UIElementsCreator(`${container} table.archived-tables tbody`, rows).Build_(row => {
                const elements = [
                    `<th scope="row">${row.name}</th>`,
                    `<td scope="row"><span class="badge ${stateBadgeClass(row.state)}" data-i18n="${stateLabelKey(row.state)}">${stateLabel(row.state)}</span></td>`,
                    `<td scope="row">${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`,
                    `<td scope="row">
                        <button type="button" class="btn btn-sm btn-primary archived-table-restore"
                                table-identifier="${row.identifier}"
                                data-i18n-title="settings.archived_restore" title="Restore">
                            <i class="bi bi-arrow-counterclockwise me-1"></i>
                            <span data-i18n="settings.archived_restore">Restore</span>
                        </button>
                    </td>`
                ];
                return new UIElementsPackage(`<tr table-identifier="${row.identifier}"></tr>`, elements).Pack_();
            });
        });
    }

    readArchivedDatabases(){
        const container = '#component_databases_archived_databases';
        const notifications = `${container} .archived-databases-notifications`;
        const wait = new ElementState(notifications, false, 'block', new WaitAnimation().for_block);

        this.database.read(ResourceState.Archived).then(response => {
            wait.Off_();
            dom.empty(notifications);
            dom.empty(`${container} table.archived-databases tbody`);
            dom.addClass(`${container} .archived_databases_empty`, 'd-none');

            const result = new ResponseManager(response, notifications, 'target.archived_databases');
            if(!result.Verify_())
                return;

            const rows = response.body.data || [];
            if(rows.length < 1){
                dom.removeClass(`${container} .archived_databases_empty`, 'd-none');
                return;
            }

            new UIElementsCreator(`${container} table.archived-databases tbody`, rows).Build_(row => {
                const elements = [
                    `<th scope="row">${row.name}</th>`,
                    `<td scope="row">${row.description ?? ''}</td>`,
                    `<td scope="row">${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`,
                    `<td scope="row">
                        <button type="button" class="btn btn-sm btn-primary archived-database-restore"
                                database-identifier="${row.identifier}"
                                data-i18n-title="settings.archived_restore" title="Restore">
                            <i class="bi bi-arrow-counterclockwise me-1"></i>
                            <span data-i18n="settings.archived_restore">Restore</span>
                        </button>
                    </td>`
                ];
                return new UIElementsPackage(`<tr database-identifier="${row.identifier}" database-name="${row.name}" database-description="${row.description ?? ''}"></tr>`, elements).Pack_();
            });
        });
    }

    // tables/modify replaces the whole row, so the current values are read first
    // and only the state changes.
    restoreArchivedTable(identifier){
        if(!identifier)
            return;

        const notifications = '#component_databases_archived .archived-tables-notifications';
        const button = dom.qs(`.archived-table-restore[table-identifier="${identifier}"]`);
        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);

        this.table.read(identifier).then(response => {
            const row = response.body && response.body.data ? response.body.data[0] : null;
            if(!row){
                wait.Off_();
                new Notification('ERROR', 8000, notifications).Show_(
                    window.structbxI18n ? window.structbxI18n.t('settings.archived_table_restore_failed') : 'The table could not be restored.');
                return;
            }

            this.table.modify(
                identifier
                ,row.name
                ,row.public_form
                ,row.description || ''
                ,row.id_column_display || ''
                ,ResourceState.Active
                ,row.date_format
            ).then(modify_response => {
                wait.Off_();

                const result = new ResponseManager(modify_response, notifications, 'target.archived_table_restore');
                if(!result.Verify_())
                    return;

                new Notification('SUCCESS', 5000, notifications).Show_(
                    window.structbxI18n ? window.structbxI18n.t('settings.archived_table_restored') : 'Table restored.');
                this.readArchivedResources();
            });
        });
    }

    // The database is restored with the values the row already carries, so no
    // second read is needed: the name and the description travel as attributes
    // of the row, not as the text of a column that may be reordered.
    restoreArchivedDatabase(identifier){
        if(!identifier)
            return;

        const notifications = '#component_databases_archived_databases .archived-databases-notifications';
        const button = dom.qs(`.archived-database-restore[database-identifier="${identifier}"]`);
        const row = dom.qs(`#component_databases_archived_databases table.archived-databases tbody tr[database-identifier="${identifier}"]`);
        const name = row?.getAttribute('database-name') || '';
        const description = row?.getAttribute('database-description') || '';

        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);

        this.database.modify(identifier, name, description, ResourceState.Active).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, notifications, 'target.archived_database_restore');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS', 5000, notifications).Show_(
                window.structbxI18n ? window.structbxI18n.t('settings.archived_database_restored') : 'Database restored.');
            this.readArchivedResources();
            this.readDatabases();
        });
    }

    // --------------------------------------------------
    // TRASH
    // --------------------------------------------------
    //
    // A deleted database or table is hidden from every listing, so this tab is
    // the only place where they can be found again. The listings are read when
    // the tab becomes visible, like the archived ones: the trash is a screen
    // almost nobody opens.

    readTrashResources(){
        this.readTrashDatabases();
        this.readTrashTables();
    }

    readTrashDatabases(){
        const container = '#component_databases_trash_databases';
        const notifications = `${container} .trash-databases-notifications`;
        const wait = new ElementState(notifications, false, 'block', new WaitAnimation().for_block);

        this.database.readTrash().then(response => {
            wait.Off_();
            dom.empty(notifications);
            dom.empty(`${container} table.trash-databases tbody`);
            dom.addClass(`${container} .trash_databases_empty`, 'd-none');

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_())
                return;

            const rows = (response.body && response.body.data) || [];
            if(rows.length < 1){
                dom.removeClass(`${container} .trash_databases_empty`, 'd-none');
                return;
            }

            const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;

            new UIElementsCreator(`${container} table.trash-databases tbody`, rows).Build_(row => {
                const elements = [
                    `<th scope="row">${row.name}</th>`,
                    `<td scope="row">${row.description ?? ''}</td>`,
                    `<td scope="row">${row.deleted_at ? Tools.formatDateTime(row.deleted_at) : ''}</td>`,
                    `<td scope="row">
                        <button type="button" class="btn btn-sm btn-primary trash-database-restore me-1"
                                database-identifier="${row.identifier}">
                            <i class="bi bi-arrow-counterclockwise me-1"></i>
                            <span>${t('settings.trash_restore', 'Restore')}</span>
                        </button>
                        <button type="button" class="btn btn-sm btn-danger trash-database-purge"
                                database-identifier="${row.identifier}">
                            <i class="bi bi-trash3 me-1"></i>
                            <span>${t('settings.trash_purge', 'Purge')}</span>
                        </button>
                    </td>`
                ];
                return new UIElementsPackage(`<tr database-identifier="${row.identifier}"></tr>`, elements).Pack_();
            });
        });
    }

    readTrashTables(){
        const container = '#component_databases_trash_tables';
        const notifications = `${container} .trash-tables-notifications`;
        const wait = new ElementState(notifications, false, 'block', new WaitAnimation().for_block);

        this.table.readTrashElements().then(response => {
            wait.Off_();
            dom.empty(notifications);
            dom.empty(`${container} table.trash-tables tbody`);
            dom.addClass(`${container} .trash_tables_empty`, 'd-none');

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_())
                return;

            const rows = (response.body && response.body.data) || [];
            if(rows.length < 1){
                dom.removeClass(`${container} .trash_tables_empty`, 'd-none');
                return;
            }

            const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;

            new UIElementsCreator(`${container} table.trash-tables tbody`, rows).Build_(row => {
                const elements = [
                    `<th scope="row">${row.name}</th>`,
                    `<td scope="row">${row.description ?? ''}</td>`,
                    `<td scope="row">${row.deleted_at ? Tools.formatDateTime(row.deleted_at) : ''}</td>`,
                    `<td scope="row">
                        <button type="button" class="btn btn-sm btn-primary trash-table-restore me-1"
                                table-identifier="${row.identifier}">
                            <i class="bi bi-arrow-counterclockwise me-1"></i>
                            <span>${t('settings.trash_restore', 'Restore')}</span>
                        </button>
                        <button type="button" class="btn btn-sm btn-danger trash-table-purge"
                                table-identifier="${row.identifier}">
                            <i class="bi bi-trash3 me-1"></i>
                            <span>${t('settings.trash_purge', 'Purge')}</span>
                        </button>
                    </td>`
                ];
                return new UIElementsPackage(`<tr table-identifier="${row.identifier}"></tr>`, elements).Pack_();
            });
        });
    }

    restoreTrashDatabase(identifier){
        if(!identifier)
            return;

        const notifications = '#component_databases_trash_databases .trash-databases-notifications';
        const button = dom.qs(`.trash-database-restore[database-identifier="${identifier}"]`);
        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);

        this.database.restore(identifier).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS', 5000, notifications).Show_(
                window.structbxI18n ? window.structbxI18n.t('settings.trash_database_restored') : 'Database restored.');
            this.readTrashResources();
            this.readDatabases();
        });
    }

    purgeTrashDatabase(identifier){
        if(!identifier)
            return;

        const notifications = '#component_databases_trash_databases .trash-databases-notifications';
        const message = window.structbxI18n
            ? window.structbxI18n.t('settings.trash_purge_confirm')
            : 'Purge this element permanently? Its records and uploaded files are removed and there is no way back.';
        if(!window.confirm(message))
            return;

        const button = dom.qs(`.trash-database-purge[database-identifier="${identifier}"]`);
        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);

        this.database.purge(identifier).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS', 5000, notifications).Show_(
                window.structbxI18n ? window.structbxI18n.t('settings.trash_database_purged') : 'Database purged.');
            this.readTrashResources();
        });
    }

    restoreTrashTable(identifier){
        if(!identifier)
            return;

        const notifications = '#component_databases_trash_tables .trash-tables-notifications';
        const button = dom.qs(`.trash-table-restore[table-identifier="${identifier}"]`);
        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);

        this.table.restore(identifier).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS', 5000, notifications).Show_(
                window.structbxI18n ? window.structbxI18n.t('settings.trash_table_restored') : 'Table restored.');
            this.readTrashResources();
        });
    }

    purgeTrashTable(identifier){
        if(!identifier)
            return;

        const notifications = '#component_databases_trash_tables .trash-tables-notifications';
        const message = window.structbxI18n
            ? window.structbxI18n.t('settings.trash_purge_confirm')
            : 'Purge this element permanently? Its records and uploaded files are removed and there is no way back.';
        if(!window.confirm(message))
            return;

        const button = dom.qs(`.trash-table-purge[table-identifier="${identifier}"]`);
        const wait = new ElementState(button, true, 'button', new WaitAnimation().for_button);

        this.table.purge(identifier).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS', 5000, notifications).Show_(
                window.structbxI18n ? window.structbxI18n.t('settings.trash_table_purged') : 'Table purged.');
            this.readTrashResources();
        });
    }

    addDatabase(e) {
        e.preventDefault();

        const wait = new ElementState('#component_databases_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check) {
            dom.empty('#component_databases_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_databases_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);

        this.database.add(data.get('name'), data.get('description')).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_databases_add .notifications', 'target.databases_add');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_created') : 'Database created successfully.');
            hideModal('#component_databases_add');
            Tools.CleanForm('#component_databases_add form');

            // The page stays open: the new database shows up in the grid and in
            // the shell lists without a full reload.
            this.refreshDatabaseLists_();
            this.readDatabases();
        });
    }

    modifyDatabase(e) {
        e.preventDefault();

        const wait = new ElementState('#component_databases_detail_general form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check) {
            dom.empty('#component_databases_detail_general .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_databases_detail_general .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const identifier = dom.value('#component_databases_detail_general input[name="identifier"]');
        const name = dom.value('#component_databases_detail_general input[name="name"]');
        const description = dom.value('#component_databases_detail_general textarea[name="description"]');
        const state = normalizeResourceState(dom.value('#component_databases_detail_general select[name="state"]'));

        this.database.modify(identifier, name, description, state).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_databases_detail_general .notifications', 'target.databases_modify');
            if(!result.Verify_())
                return;

            this.currentDatabaseName = name;
            this.currentDatabaseDescription = description;
            this.currentDatabaseState = state;
            const detail_name = dom.qs('#component_databases_detail .database-name');
            if (detail_name)
                detail_name.textContent = name;
            const users_name = dom.qs('#component_databases_users_read .database-name');
            if (users_name)
                users_name.textContent = name;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_modified') : 'Database modified successfully.');

            // The renamed database is also listed in the sidebar and in the
            // header: the shell lists are read again, and the grid too because
            // the export selector feeds from the same listing.
            this.refreshDatabaseLists_();
            this.readDatabases();
        });
    }

    preDeleteDatabase() {
        const identifier = dom.value('#component_databases_detail_general input[name="identifier"]');
        const name = dom.qs('#component_databases_detail .database-name')?.textContent;
        if (!identifier || !name) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_identifier_not_found') : 'Database identifier not found.');
            return;
        }
        dom.value('#component_databases_delete input[name="identifier"]', identifier);
        const delete_name = dom.qs('#component_databases_delete .database-name');
        if (delete_name)
            delete_name.textContent = name;
        dom.value('#component_databases_delete input[name="confirm_name"]', '');
        const submit = dom.qs('#component_databases_delete button[type="submit"]');
        if (submit)
            submit.disabled = true;
        dom.empty('#component_databases_delete .notifications');
        showModal('#component_databases_delete');
    }

    deleteDatabase(e) {
        e.preventDefault();

        const identifier = dom.value('#component_databases_delete input[name="identifier"]');
        const typed = dom.value('#component_databases_delete input[name="confirm_name"]');
        const expected = dom.qs('#component_databases_delete .database-name')?.textContent;

        if (typed !== expected) {
            new Notification('WARNING', 5000, '#component_databases_delete .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'The database name does not match.');
            return;
        }

        const wait = new ElementState('#component_databases_delete button[type="submit"]', true, 'button', new WaitAnimation().for_button);

        this.database.delete(identifier).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_databases_delete .notifications', 'target.databases_delete');
            if(!result.Verify_())
                return;

            // The database is kept in the metadata with a deleted_at mark, so the
            // toast can offer an undo that restores it without reloading the page.
            const i18n = window.structbxI18n;

            new Notification('SUCCESS').ShowWithAction_(
                i18n ? i18n.t('settings.database_deleted_undo') : 'Database deleted. You can undo this.',
                i18n ? i18n.t('common.undo') : 'Undo',
                () => {
                    this.database.restore(identifier).then(restore_response => {
                        const restore_result = new ResponseManager(restore_response, '', 'target.databases_restore');
                        if(restore_result.Verify_())
                            this.readDatabases();
                    });
                }
            );
            hideModal('#component_databases_delete');
            this.closeDatabaseDetail();

            const currentDbId = this.currentDatabaseFullData?.identifier;
            if (currentDbId && identifier === currentDbId) {
                this.database.read().then(dbResponse => {
                    if (dbResponse.body.data && dbResponse.body.data.length > 0) {
                        this.changeCurrentDatabase(dbResponse.body.data[0].identifier);
                    } else {
                        this.logout();
                    }
                });
            } else {
                this.readDatabases();
            }
        });
    }

    // --------------------------------------------------
    // DATABASE USERS
    // --------------------------------------------------
    readDatabaseUsers(){
        const wait = new ElementState('#component_databases_users_read .notifications', false, 'block', new WaitAnimation().for_block);
        this.databaseUser.read(this.currentDatabaseIdentifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_databases_users_read .notifications', 'target.db_users_read');
            if (!result.Verify_()) return;
            if (response.body.data.length < 1) {
                dom.empty('#component_databases_users_read table tbody');
                dom.empty('#component_databases_users_read .notifications');
                new Notification('SUCCESS', 0, '#component_databases_users_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }
            dom.empty('#component_databases_users_read .notifications');
            dom.empty('#component_databases_users_read table tbody');
            new UIElementsCreator('#component_databases_users_read table tbody', response.body.data).Build_(row => {
                const elements = [
                    `<td scope="row">${row.username}</td>`,
                    `<td scope="row">${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`
                ];
                return new UIElementsPackage(`<tr user-identifier="${row.identifier}" user-username="${row.username}"></tr>`, elements).Pack_();
            });
        });
    }

    preAddDatabaseUser(){
        if (!this.currentDatabaseIdentifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_not_found') : 'Selected database not found.');
            return;
        }
        const select = new SelectOptions();
        this.databaseUser.readOut(this.currentDatabaseIdentifier).then(response => {
            try {
                const tmp = [];
                if (response.body.data.length < 1) {
                    tmp.push(new OptionValue("", window.structbxI18n ? window.structbxI18n.t('settings.no_users_available') : 'No users available.'));
                } else {
                    for (const row of response.body.data) {
                        tmp.push(new OptionValue(row.identifier, row.username));
                    }
                }
                select.options = tmp;
                select.Build_('#component_databases_users_add select[name="id_user"]');
                showModal('#component_databases_users_add');
            } catch (error) {
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.users_available_read_failed') : 'Could not access available users.');
            }
        });
    }

    addDatabaseUser(e){
        e.preventDefault();
        const wait = new ElementState('#component_databases_users_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_databases_users_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_databases_users_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }
        const id_user = dom.value('#component_databases_users_add select[name=id_user]');
        this.databaseUser.add(id_user, this.currentDatabaseIdentifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_databases_users_add .notifications', 'target.db_users_add');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_added') : 'User added successfully.');
            this.readDatabaseUsers();
            Tools.CleanForm(e.target);
            hideModal('#component_databases_users_add');
        });
    }

    preDeleteDatabaseUser(e){
        const identifier = e.delegateTarget.getAttribute('user-identifier');
        const username = e.delegateTarget.getAttribute('user-username');
        if (!identifier || !username) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_info_not_found') : 'User information not found.');
            return;
        }
        dom.value('#component_databases_users_delete input[name=id]', identifier);
        dom.setHTML('#component_databases_users_delete strong.username', username);
        showModal('#component_databases_users_delete');
    }

    deleteDatabaseUser(e){
        e.preventDefault();
        const wait = new ElementState('#component_databases_users_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const identifier = dom.value('#component_databases_users_delete input[name=id]');
        this.databaseUser.delete(identifier, this.currentDatabaseIdentifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_databases_users_delete .notifications', 'target.db_users_delete');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.user_deleted') : 'User deleted.');
            hideModal('#component_databases_users_delete');
            this.readDatabaseUsers();
        });
    }

    // --------------------------------------------------
    // API KEY
    // --------------------------------------------------
    readApiKey() {
        const wait = new ElementState('#component_my_account_apikey .notifications', false, 'block', new WaitAnimation().for_block);
        this.user.apiKeyRead().then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_my_account_apikey .notifications', 'target.api_key_read');
            if (!result.Verify_()) return;

            const input = dom.qs('#component_my_account_apikey input[name="api_key"]');
            if (!input)
                return;

            if (response.body.data.length > 0 && response.body.data[0].api_key) {
                const key = response.body.data[0].api_key;
                const masked = '*'.repeat(key.length - 4) + key.slice(-4);
                input.value = masked;
                input.dataset.full = key;
                input.setAttribute('type', 'password');
            } else {
                input.value = '';
                input.dataset.full = '';
            }
        });
    }

    generateApiKey() {
        const wait = new ElementState('#component_my_account_apikey .generate', true, 'button', new WaitAnimation().for_button);
        this.user.apiKeyGenerate().then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_my_account_apikey .notifications', 'target.api_key_generate');
            if (!result.Verify_()) return;

            const key = response.body.api_key;
            const input = dom.qs('#component_my_account_apikey input[name="api_key"]');
            if (!input)
                return;

            input.value = key;
            input.dataset.full = key;
            input.setAttribute('type', 'text');
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.api_key_generated') : 'API key generated successfully.');
        });
    }

    revokeApiKey() {
        const wait = new ElementState('#component_my_account_apikey .revoke', true, 'button', new WaitAnimation().for_button);
        this.user.apiKeyRevoke().then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_my_account_apikey .notifications', 'target.api_key_revoke');
            if (!result.Verify_()) return;

            const input = dom.qs('#component_my_account_apikey input[name="api_key"]');
            if (!input)
                return;

            input.value = '';
            input.dataset.full = '';
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.api_key_revoked') : 'API key revoked successfully.');
        });
    }
}
