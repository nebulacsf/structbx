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
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import { MenuManager } from '../core/menu.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';
import { initShell } from '../core/shell.js';
import { initInlineEdit, commitInlineEdit, setInlineValue } from '../core/inline_edit.js';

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
        this.currentDatabaseIdentifier = null;
        this.currentDatabaseName = null;
        this.currentDatabaseDescription = null;

        // Notifications for each entity
        this.notifications = {
            groups: {
                read: new Notification('WARNING', 5000, '#component_groups_read .notifications'),
                add: new Notification('WARNING', 5000, '#component_groups_add .notifications'),
                modify: new Notification('WARNING', 5000, '#component_groups_modify .notifications'),
                delete: new Notification('WARNING', 5000, '#component_groups_delete .notifications')
            },
            permissions: {
                read: new Notification('WARNING', 5000, '#component_permissions_read .notifications'),
                add: new Notification('WARNING', 5000, '#component_permissions_add .notifications'),
                delete: new Notification('WARNING', 5000, '#component_permissions_delete .notifications')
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
                modify: new Notification('WARNING', 5000, '#component_databases_modify .notifications'),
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

        super.hideWithoutPermission();
        super.readInstanceName();
        super.readCurrentDatabase();
        super.readCurrentUser();

        this.readInstanceName();
        this.readGroups();
        this.readUsers();
        this.readCurrentUser();
        this.readApiKey();
        this.readDatabases();
        this.initPermissionsGroupSelect();

        wait.Off_();
    }

    bindEvents(){
        super.bindEvents();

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
            showModal('#component_groups_add');
        });
        dom.bind(document, 'submit', '#component_groups_add form', e => this.addGroup(e));
        dom.bind(document, 'click', '#component_groups_read table tbody tr', e => {
            e.preventDefault();
            this.preModifyGroup(e);
        });
        dom.bind(document, 'submit', '#component_groups_modify form', e => this.modifyGroup(e));
        dom.bind(document, 'click', '#component_groups_modify .delete', e => {
            e.preventDefault();
            this.preDeleteGroup();
        });
        dom.bind(document, 'submit', '#component_groups_delete form', e => this.deleteGroup(e));

        // ---- DATABASES ----
        dom.bind(document, 'click', '#component_databases_read .add', (e) => {
            e.preventDefault();
            showModal('#component_databases_add');
        });
        dom.bind(document, 'submit', '#component_databases_add form', e => this.addDatabase(e));
        dom.bind(document, 'click', '#component_databases_read table tbody tr', e => {
            e.preventDefault();
            this.showDatabaseUsers(e);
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
        dom.bind(document, 'click', '#component_databases_modify .delete', (e) => {
            e.preventDefault();
            this.preDeleteDatabase();
        });
        dom.bind(document, 'submit', '#component_databases_modify form', e => this.modifyDatabase(e));
        dom.bind(document, 'submit', '#component_databases_delete form', e => this.deleteDatabase(e));
        dom.bind(document, 'input', '#component_databases_delete input[name="confirm_name"]', function(e) {
            const expected = dom.qs('#component_databases_delete .database-name')?.textContent;
            const typed = e.delegateTarget.value;
            const submit = dom.qs('#component_databases_delete button[type="submit"]');
            if (submit)
                submit.disabled = typed !== expected;
        });

        // ---- PERMISSIONS ----
        dom.bind(document, 'change', '#component_permissions_read select[name=id_group]', () => {
            this.readPermissions();
        });
        dom.bind(document, 'click', '#component_permissions_read .add', (e) => {
            e.preventDefault();
            this.preAddPermission();
        });
        dom.bind(document, 'submit', '#component_permissions_add form', e => this.addPermission(e));
        dom.bind(document, 'click', '#component_permissions_read table tbody tr', e => {
            e.preventDefault();
            this.preDeletePermission(e);
        });
        dom.bind(document, 'submit', '#component_permissions_delete form', e => this.deletePermission(e));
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
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            location.reload();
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
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            location.reload();
        });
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
            dom.empty('#component_groups_read .notifications');
            dom.empty('#component_groups_read table tbody');
            new UIElementsCreator('#component_groups_read table tbody', response.body.data).Build_(row => {
                const elements = [
                    `<td scope="row">${row.group}</td>`
                ];
                return new UIElementsPackage(`<tr group-identifier="${row.identifier}"></tr>`, elements).Pack_();
            });
        });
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
        const group = dom.value('#component_groups_add form input[name=group]');
        this.group.add(group).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_add .notifications', 'target.groups_add');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_added') : 'Group added successfully.');
            this.readGroups();
            Tools.CleanForm(e.target);
            hideModal('#component_groups_add');
        });
    }
    preModifyGroup(e){
        const identifier = e.delegateTarget.getAttribute('group-identifier');
        if (!identifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_identifier_not_found') : 'Group identifier not found.');
            return;
        }
        const wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
        this.group.readByIdentifier(identifier).then(response => {
            const result = new ResponseManager(response, '', 'target.groups_modify');
            if (!result.Verify_()) return;
            if (response.body.data.length < 1) {
                new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }
            Tools.CleanForm('#component_groups_modify form');
            dom.value('#component_groups_modify input[name="identifier"]', response.body.data[0].identifier);
            dom.value('#component_groups_modify input[name="group"]', response.body.data[0].group);
            showModal('#component_groups_modify');
            wait.Off_();
        });
    }
    modifyGroup(e) {
        e.preventDefault();
        const wait = new ElementState('#component_groups_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        const check = new FormChecker(e.target).Check_();
        if (!check) {
            dom.empty('#component_groups_modify .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_groups_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }
        const identifier = dom.value('#component_groups_modify form input[name=identifier]');
        const group = dom.value('#component_groups_modify form input[name=group]');
        this.group.modify(identifier, group).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_groups_modify .notifications', 'target.groups_modify');
            if (!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.group_updated') : 'Group updated successfully.');
            this.readGroups();
            hideModal('#component_groups_modify');
        });
    }

    preDeleteGroup(){
        const data = new FormData(dom.qs('#component_groups_modify form'));
        dom.value('#component_groups_delete input[name=identifier]', data.get('identifier'));
        dom.setHTML('#component_groups_delete strong.group', data.get('group'));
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
            hideModal('#component_groups_modify');
            hideModal('#component_groups_delete');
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
            dom.empty('#component_databases_read table tbody');

            const result = new ResponseManager(response, '#component_databases_read .notifications', 'target.databases_read');
            if(!result.Verify_())
                return;

            if(response.body.data.length < 1) {
                new Notification('SUCCESS', 0, '#component_databases_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }

            new UIElementsCreator('#component_databases_read table tbody', response.body.data).Build_(row => {
                const elements = [
                    `<th scope="row">${row.name}</th>`,
                    `<td scope="row">${row.size} MB</td>`,
                    `<td scope="row">${row.directory_size} MB</td>`,
                    `<td scope="row">${row.description}</td>`,
                    `<td scope="row">${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`
                ];
                return new UIElementsPackage(`<tr database-identifier="${row.identifier}" database-name="${row.name}" database-description="${row.description ?? ''}"></tr>`, elements).Pack_();
            });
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
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            location.reload();
        });
    }

    modifyDatabase(e) {
        e.preventDefault();

        const wait = new ElementState('#component_databases_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check) {
            dom.empty('#component_databases_modify .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_databases_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const identifier = dom.value('#component_databases_modify input[name="identifier"]');
        const name = dom.value('#component_databases_modify input[name="name"]');
        const description = dom.value('#component_databases_modify textarea[name="description"]');

        this.database.modify(identifier, name, description).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_databases_modify .notifications', 'target.databases_modify');
            if(!result.Verify_())
                return;

            this.currentDatabaseName = name;
            this.currentDatabaseDescription = description;
            const users_name = dom.qs('#component_databases_users_read .database-name');
            if (users_name)
                users_name.textContent = name;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_modified') : 'Database modified successfully.');
            hideModal('#component_databases_modify');
            this.readDatabases();
        });
    }

    preDeleteDatabase() {
        const identifier = dom.value('#component_databases_modify input[name="identifier"]');
        const name = dom.qs('#component_databases_modify .database-name')?.textContent;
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

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_deleted') : 'Database deleted.');
            hideModal('#component_databases_delete');
            hideModal('#component_databases_modify');
            dom.addClass('#component_databases_users_read', 'd-none');
            this.currentDatabaseIdentifier = null;
            this.currentDatabaseName = null;
            this.currentDatabaseDescription = null;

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
    showDatabaseUsers(e){
        const identifier = e.delegateTarget.getAttribute('database-identifier');
        const name = e.delegateTarget.getAttribute('database-name');
        // The description travels as a row attribute, not as a column index:
        // the listing stays free to reorder or drop columns.
        const description = e.delegateTarget.getAttribute('database-description') ?? '';
        if (!identifier) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.database_identifier_not_found') : 'Database identifier not found.');
            return;
        }
        this.currentDatabaseIdentifier = identifier;
        this.currentDatabaseName = name;
        this.currentDatabaseDescription = description;
        const modify_name = dom.qs('#component_databases_modify .database-name');
        if (modify_name)
            modify_name.textContent = name;
        dom.value('#component_databases_modify input[name="identifier"]', identifier);
        dom.value('#component_databases_modify input[name="name"]', name);
        dom.value('#component_databases_modify textarea[name="description"]', description);
        dom.empty('#component_databases_modify .notifications');
        const users_name = dom.qs('#component_databases_users_read .database-name');
        if (users_name)
            users_name.textContent = name;
        dom.removeClass('#component_databases_users_read', 'd-none');
        showModal('#component_databases_modify');
        this.readDatabaseUsers();
    }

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
    // PERMISSIONS
    // --------------------------------------------------
    initPermissionsGroupSelect() {
        const select = new SelectOptions();
        this.group.readAll().then(response => {
            try {
                const tmp = [];
                for (const row of response.body.data) {
                    tmp.push(new OptionValue(row.identifier, row.group));
                }
                select.options = tmp;
                select.Build_('#component_permissions_read select[name="id_group"]');
                this.readPermissions();
            } catch (error) {
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.groups_read_failed') : 'Could not access groups.');
            }
        });
    }

    readPermissions() {
        const wait = new ElementState('#component_permissions_read .notifications', false, 'block', new WaitAnimation().for_block);

        const id_group = dom.value('#component_permissions_read select[name=id_group]');
        if (!id_group) {
            wait.Off_();
            return;
        }

        this.permission.readByGroup(id_group).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_permissions_read .notifications', 'target.permissions_read');
            if(!result.Verify_())
                return;

            if(response.body.data.length < 1) {
                dom.empty('#component_permissions_read table tbody');
                dom.empty('#component_permissions_read .notifications');
                new Notification('SUCCESS', 0, '#component_permissions_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }

            dom.empty('#component_permissions_read .notifications');
            dom.empty('#component_permissions_read table tbody');
            new UIElementsCreator('#component_permissions_read table tbody', response.body.data).Build_(row => {
                const elements = [
                    `<td scope="row">${row.title}</td>`,
                    `<td scope="row">${row.action}</td>`,
                    `<td scope="row">${row.created_at ? Tools.formatDateTime(row.created_at) : ''}</td>`
                ];
                return new UIElementsPackage(`<tr permission-endpoint="${row.endpoint}" permission-endpoint-name="${row.title}"></tr>`, elements).Pack_();
            });
        });
    }

    preAddPermission() {
        const id_group = dom.value('#component_permissions_read select[name=id_group]');
        if (!id_group) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.select_group_first') : 'You must select a group first.');
            return;
        }

        const select = new SelectOptions();
        this.permission.readAvailableEndpoints(id_group).then(response => {
            try {
                const tmp = [];
                if (response.body.data.length < 1) {
                    tmp.push(new OptionValue("", window.structbxI18n ? window.structbxI18n.t('settings.no_endpoints_available') : 'No endpoints available.'));
                } else {
                    for (const row of response.body.data) {
                        tmp.push(new OptionValue(row.endpoint, row.title));
                    }
                }
                select.options = tmp;
                select.Build_('#component_permissions_add select[name="endpoint"]');

                dom.value('#component_permissions_add input[name=id_group]', id_group);
                showModal('#component_permissions_add');
            } catch (error) {
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.endpoints_read_failed') : 'Could not access endpoints.');
            }
        });
    }

    addPermission(e) {
        e.preventDefault();

        const wait = new ElementState('#component_permissions_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check) {
            dom.empty('#component_permissions_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_permissions_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);

        this.permission.add(data.get('id_group'), data.get('endpoint')).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_permissions_add .notifications', 'target.permissions_add');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.permission_added') : 'Permission added successfully.');
            this.readPermissions();
            Tools.CleanForm(e.target);
            hideModal('#component_permissions_add');
        });
    }

    preDeletePermission(e) {
        const endpoint = e.delegateTarget.getAttribute('permission-endpoint');
        const endpoint_name = e.delegateTarget.getAttribute('permission-endpoint-name');
        if (!endpoint) {
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('settings.permission_endpoint_not_found') : 'Permission endpoint not found.');
            return;
        }

        dom.value('#component_permissions_delete input[name=endpoint]', endpoint);
        dom.setHTML('#component_permissions_delete strong.value', endpoint_name);
        showModal('#component_permissions_delete');
    }

    deletePermission(e) {
        e.preventDefault();

        const wait = new ElementState('#component_permissions_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const endpoint = dom.value('#component_permissions_delete input[name=endpoint]');
        const id_group = dom.value('#component_permissions_read select[name=id_group]');

        this.permission.delete(endpoint, id_group).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_permissions_delete .notifications', 'target.permissions_delete');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('settings.permission_deleted') : 'Permission deleted.');
            hideModal('#component_permissions_delete');
            this.readPermissions();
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
