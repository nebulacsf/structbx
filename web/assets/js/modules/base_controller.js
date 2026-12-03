import * as tools from '../classes/tools.js';
import {ResponseManager} from '../classes/response_manager.js';
import { I18n } from '../i18n/i18n.js';

import { Instance } from '../models/Instance.js';
import { Permission } from '../models/Permission.js';
import { TablePermission } from '../models/TablePermission.js';
import { Database } from '../models/Database.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { TableData } from '../models/TableData.js';
import { DatabaseUser } from '../models/DatabaseUser.js';
import { Table } from '../models/Table.js';
import { getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';

export class BaseController {
    constructor(){
        if (!window.structbxI18n)
        {
            window.structbxI18n = new I18n();
        }
        this.apiBase = "/api";
        this.user_permissions = [];
        this.tables_permissions = [];

        this.instance = new Instance;
        this.permission = new Permission;
        this.table_permission = new TablePermission;
        this.database = new Database;
        this.user = new User;
        this.session = new Session;
        this.table_data = new TableData;
        this.database_user = new DatabaseUser;
        this.table = new Table;

        this.notification = {
            warning: new Notification('WARNING')
            ,error: new Notification('ERROR')
            ,ok: new Notification('SUCCESS')
            ,read: new Notification('WARNING')
            ,add: new Notification('WARNING')
            ,modify: new Notification('WARNING')
            ,delete: new Notification('WARNING')
        };
    }

    init(){
        this.bindEvents();
        this.build();
    }

    build(){

    }
    
    bindEvents(){
        dom.bind(document, 'click', '#logout-button', (e) => {
            e.preventDefault();
            this.logout();
        });
        
        dom.bind(document, 'click', '.go-button', (e) => {
            e.preventDefault();
            const path = e.delegateTarget.getAttribute('go-path');
            const hash = e.delegateTarget.getAttribute('go-hash');
            if(window.location.pathname == path || window.location.pathname == path + "/"){
                location.hash = hash;
                location.reload();
            } else {
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = path + hash;
            }
        });

        dom.bind(document, 'click', '.go-form-button', (e) => {
            e.preventDefault();
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            window.location.href = `/table?identifier=${getUrlSearchParam('identifier')}`;
        });

        // Change current database
        dom.bind(document, 'click', '#component_sidebar_databases .contents a', (e) => {
            e.preventDefault();

            this.changeCurrentDatabase(e.delegateTarget.getAttribute('database_id'));
        });
        dom.bind(document, 'click', '#component_databases_selector li a', (e) => {
            e.preventDefault();

            this.changeCurrentDatabase(e.delegateTarget.getAttribute('database_id'));
        });

        // Click on Add Table button
        dom.bind(document, 'click', '.table_add', (e) => {
            e.preventDefault();
            dom.empty('#component_tables_add .notifications');
            showModal('#component_tables_add');
        });
    }

    handleError(error_message, type = "warning") {
        switch(type){
            case "warning":{
                new Notification('WARNING').Show_(message);
            }
            case "error":{
                new ElementState('#wait_animation_page', true, 'block', 
                    `
                        <div class="app-overlay app-overlay--message" role="status" aria-live="polite">
                            <div class="app-overlay__box">
                                <p class="app-overlay__text">
                                    <i class="bi bi-people me-2"></i>
                                    ${error_message}
                                </p>
                            </div>
                        </div>
                    `
                );
            }
        }
    }

    async verifySession(){
        const response_data = await this.session.login()
        return response_data.status == 200;
    };

    readCurrentUserPermissions (callback){
        // Request
        this.permission.currentUser().then((response_data) => {
            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
                return;
            
            for(let i = 0; i < response_data.body.data.length; i++)
                this.user_permissions.push(response_data.body.data[i].endpoint);

            callback();
        });
    }

    verifyUserHasPermission(permission_endpoint){
        return this.user_permissions.includes(permission_endpoint);
    }

    hideWithoutPermission(){
        this.readCurrentUserPermissions(() => {
            for (const element of dom.qsa('[permission-endpoint]'))
            {
                const endpoint = element.getAttribute('permission-endpoint');
                if(!this.verifyUserHasPermission(endpoint))
                    element.remove();
            }
        });
    }

    readCurrentUserTablePermissions(callback){
        this.table_permission.readCurrent().then((response_data) => {
            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
                return;
            
            for(let i = 0; i < response_data.body.data.length; i++)
                this.tables_permissions.push(response_data.body.data[i].table_identifier);
            
            callback();
        })
    }

    verifyUserHasTablePermission(permission_endpoint){
        return this.tables_permissions.includes(permission_endpoint);
    }

    hideTablesWithoutPermission(){
        this.readCurrentUserTablePermissions(() => {
            for (const element of dom.qsa('[table-identifier]'))
            {
                const table_identifier = element.getAttribute('table-identifier');
                if(!this.verifyUserHasTablePermission(table_identifier))
                    element.remove();
            }
        });
    }

    readInstanceName(){
        // Wait animation
        let wait = new ElementState('#instance_name', false, 'button', new WaitAnimation().for_button);

        this.instance.readName().then(response_data => {
            // Clean
            wait.Off_();

            // Manage error
            if(response_data.status == 401 || response_data.status != 200 || response_data.body.data == undefined || response_data.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.instance_name_failed') : 'Could not access the instance name.');
                return;
            }
            
            // Setup database name
            dom.setHTML('#instance_name', response_data.body.data[0].value);
        });
    };

    // Read current Database
    readCurrentDatabase(){
        // Wait animation
        let wait = new ElementState('#database_name', false, 'button', new WaitAnimation().for_button);

        this.database.current().then((response_data) => {
            // Clean
            wait.Off_();

            // Manage error
            if(response_data.status == 401 || response_data.status != 200 
                || response_data.body.data == undefined || response_data.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.database_access_failed') : 'Could not access the database.');
                return;
            }
            
            // Setup database name
            dom.setHTML('.database_name', response_data.body.data[0].name);

            this.readDatabasesSelector();
        })
    };

    // Read databases
    readDatabasesSelector(){
        // Wait animation
        let wait_sidebar = new ElementState('#component_sidebar_databases .contents', false, 'block', new WaitAnimation().for_block);
        let wait_header = new ElementState('#component_databases_selector', false, 'block', new WaitAnimation().for_block);

        // Request
        this.database.read().then((response_data) => {
            // Clean
            wait_sidebar.Off_();
            wait_header.Off_();
            dom.empty('#component_sidebar_databases .contents');
            dom.empty('#component_databases_selector');

            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
                return;

            // Store current database full data for child controllers
            const current_db_name = dom.qs('.database_name')?.textContent;
            for(const row of response_data.body.data){
                if(row.name == current_db_name){
                    this.currentDatabaseFullData = row;
                    break;
                }
            }
            if(typeof this.onDatabaseInfoLoaded === 'function')
                this.onDatabaseInfoLoaded();
            
            // Results elements creator (Sidebar)
            new UIElementsCreator('#component_sidebar_databases .contents', response_data.body.data)
            .Build_((row) => {
                let element = '';
                if(current_db_name == row.name){
                    element = `
                        <div class="nav-item">
                            <a class="nav-link mb-2 active" href="#" database_id="${row.identifier}">
                                <i class="bi bi-database"></i>
                                <span class="ms-2">${row.name}</span>
                            </a>
                        </div>`
                } else {
                    element = `
                        <div class="nav-item">
                            <a class="nav-link mb-2" href="#" database_id="${row.identifier}">
                                <i class="bi bi-database"></i>
                                <span class="ms-2">${row.name}</span>
                            </a>
                        </div>`
                }

                return new UIElementsPackage('<li></li>', [element]).Pack_();
            });

            // Results elements creator (Header)
            if(response_data.body.data.length < 2)
                dom.appendHTML('#component_databases_selector', '<li class="p-2"><span class="text-white">' + window.structbxI18n.t('base.no_more_databases') + '</span></li>');

            new UIElementsCreator('#component_databases_selector', response_data.body.data)
            .Build_((row) => {
                let element = '';
                if(current_db_name != row.name){
                    element = `
                        <li>
                            <a class="dropdown-item btn btn-ligth" href="#" database_id="${row.identifier}">
                                ${row.name}
                            </a>
                        </li>`
                }

                return new UIElementsPackage('<li></li>', [element]).Pack_();
            });
        });
    };

    changeCurrentDatabase(database_id){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        // Read dashboard to modify
        this.database.change(database_id).then((response_data) => {
            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
                return;
            
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            location.href = "/";

            wait.Off_();
        });
    }

    readCurrentUser(){
        // Wait animation
        let wait = new ElementState('.username_logued', false, 'button', new WaitAnimation().for_button);

        // Request
        this.user.current().then((response_data) => {
            // Clean
            wait.Off_();

            // Manage error
            if(response_data.status == 403 || response_data.status == 401 
                || response_data.status != 200 || response_data.body.data == undefined 
                || response_data.body.data.length < 1){
                this.logout();
                return;
            }
            
            // Setup username logued
            dom.setHTML('.username_logued', response_data.body.data[0].username);
        });
    
    };

    logout(){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        // Request
        this.session.logout().then((response_data) => {
            wait.Off_();

            // Notifications
            if(response_data.status == 200){
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = "/login/";
            }
            else
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.logout_failed') : 'Could not log out.');
        });
        
    }

    getTableIdentifier(){
        const table_identifier = getUrlSearchParam('identifier');
        if(table_identifier == undefined)
            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');

        return table_identifier;
    }

    linkSelectionOptions(element, link_to_table, column_name, target, selected = undefined, form = '', allow_create = false){
        // The promise is returned so callers know when the options exist and a
        // selection can be restored (the public form restores its draft).
        return this.table_data.readToLinkSelectionOptions(link_to_table, form)
        .then((response_data) => {
            try{
                const i18n = window.structbxI18n;
                const t = (key, params) => i18n ? i18n.t(key, params) : key;

                // Add empty <option>
                element.AddOption_('', t('base.none_option'));

                // Verify status
                if(response_data.status == 401) throw new Error(t('base.linked_column_no_permission', {column_name: column_name}));
                if(response_data.status != 200) throw new Error(t('base.linked_column_error', {column_name: column_name}));
                if(response_data.body == undefined || response_data.body.data == undefined) throw new Error(t('base.linked_column_no_data', {column_name: column_name}));

                // Add select or not selected <option>
                for(let row of response_data.body.data)
                {
                    const col_id = response_data.body.columns[0];
                    const col_name = response_data.body.columns[1];
                    
                    let final_value = row[col_name];
                    if(row._structbx_column_colorHeader != "")
                        final_value = tools.headerRowColor(row._structbx_column_colorHeader, row[col_name]);

                    element.AddOption_(row[col_id], final_value);
                    if(selected == row[col_name])
                        element.setValue(row[col_id]);
                }

                // Free-value mode: a value that does not exist yet becomes a new
                // record of the linked table (#177).
                if(allow_create && typeof element.enableFreeValue_ === 'function')
                {
                    element.enableFreeValue_((text, select) => {
                        this._createLinkedRecord(link_to_table, text, form).then((created) => {
                            if(!created){
                                new Notification('WARNING', 0, target).Show_(
                                    window.structbxI18n ? window.structbxI18n.t('base.linked_record_failed', {table: column_name}) : `The record could not be created in <b>${column_name}</b>.`);
                                return;
                            }

                            const i18n = window.structbxI18n;
                            const option = select.AddOption_(created.identifier, created.text);
                            select.selectItem_(option);
                            new Notification('SUCCESS', 4000, target).Show_(
                                i18n ? i18n.t('base.linked_record_created', {text: created.text}) : `"${created.text}" created.`);
                        });
                    });
                }
            }catch(error){
                new Notification('WARNING', 0, target).Show_(error);
            }
        });
    }

    // Creates a record in a linked table using its display column, and returns
    // the identifier together with the text that was typed (#177).
    async _createLinkedRecord(link_to_table, text, form = ''){
        const table_response = await this.table.read(link_to_table);
        const table_row = table_response.body && table_response.body.data ? table_response.body.data[0] : null;
        const display_column = table_row ? table_row.id_column_display : '';

        if(!display_column)
            return null;

        const data = new FormData();
        data.append('table-identifier', link_to_table);
        data.append(display_column, text);

        const response = await this.table_data.add(data, form);
        if(!response || response.status != 200 || !response.body || !response.body.message)
            return null;

        return { identifier: response.body.message, text: text };
    }

    async linkUsersInDatabaseOptions(element, target, selected = undefined, form = '', table_identifier = undefined){
        let promise;
        if(table_identifier)
            promise = this.database_user.readForm(table_identifier, form);
        else
            promise = this.database_user.current(form);
        // Returned so callers can wait for the options before restoring a value.
        return promise.then((response_data) => {
            const i18n = window.structbxI18n;
            const t = (key, params) => i18n ? i18n.t(key, params) : key;

            // Add empty <option>
            element.AddOption_('', t('base.none_option'));

            try{
                let tmp_options = [];

                // Verify status
                if(response_data.status == 401) throw new Error(t('base.db_users_no_permission'));
                if(response_data.status != 200) throw new Error(t('base.db_users_error'));
                if(response_data.body == undefined || response_data.body.data == undefined) throw new Error(t('base.db_users_no_data'));

                // Add select or not selected <option>
                for(let row of response_data.body.data){
                    element.AddOption_(row.identifier, row.username);
                    if(selected == row.identifier)
                        element.setValue(row.identifier);
                }
            } catch(error) {
                new Notification('WARNING', 0, target).Show_(error);
            }
        });
    }

    getTableIdentifier(){
        const table_identifier = getUrlSearchParam('t');
        if(table_identifier == undefined){
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            window.location.href = "/";
            return;
        }
        return table_identifier;
    }

    getViewIdentifier(){
        const view_identifier = getUrlSearchParam('v');
        if(view_identifier == undefined){
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            window.location.href = "/";
            return;
        }
        return view_identifier;
    }

    addTable(e, f = () => {}){
        // Wait animation
        let wait = new ElementState('#component_tables_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check)
        {
            dom.empty('#component_tables_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_tables_add .notifications').Show_(window.structbxI18n.t('login.invalid_fields'));
            return;
        }

        // Request
        const name = dom.value('#component_tables_add form input[name=name]');
        const description = dom.value('#component_tables_add form textarea[name=description]');
        this.table.add(name, description).then((response_data) => {
            wait.Off_();

            // Manage error
            const result = new ResponseManager(response_data, '#component_tables_add .notifications', 'target.tables_add');
            if(!result.Verify_())
                return;
            
            new Notification('SUCCESS').Show_(window.structbxI18n.t('start.table_created'));
            hideModal('#component_tables_add');
            tools.CleanForm('#component_tables_add form');
            f();
        });
    }

    readCurrentTableInfo(){
        // Wait animation
        let wait = new ElementState('.table_title', false, 'button', new WaitAnimation().for_button);

        // Get Form identifier
        const table_identifier = this.getTableIdentifier();

        // Request. The promise is returned so callers can wait for the date
        // format preference to be applied before rendering the data grid (#170).
        return this.table.read(table_identifier).then((response_data) => {
            // Clean
            wait.Off_();
            dom.empty('.table_title');
            dom.remove('.table_meta_info');

            // Manage response
            const result = new ResponseManager(response_data, '#wait_animation_page', 'target.data_add');
            if(!result.Verify_()){
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = "/";
                return;
            }
            
            // Setup table name
            const row = response_data.body.data[0];

            // The date format is a per table preference, so it is applied as
            // soon as the table metadata is available (#170).
            tools.setDateFormatPreference(row.date_format);

            const table_name = row.name;
            const identifier = row.identifier;
            if(table_name == undefined){
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = "/";
            }else{
                const state_badge_class = row.state == 'active' ? 'bg-success' : 'bg-secondary';
                const state_text = row.state == 'active'
                    ? window.structbxI18n.t('table.state_active')
                    : window.structbxI18n.t('table.state_inactive');
                dom.setHTML('.table_title', table_name + ' <span class="badge ' + state_badge_class + ' ms-1">' + state_text + '</span>');
                dom.setHTML('.table_identifier', "(" + identifier + ")");
            }
        });
    }

    readSidebarTables(){
        // Wait animation
        let wait = new ElementState('#component_sidebar_tables .notifications', false, 'block', new WaitAnimation().for_block);

        // Get Form identifier
        const table_identifier = this.getTableIdentifier();

        // Request
        this.table.readAll().then((response_data) => {
            // Clean
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#notifications', '');
            if(!result.Verify_())
                return;

            // Handle zero results
            if(response_data.body.data == undefined || response_data.body.data.length < 1){
                new Notification('SUCCESS', 0, '#component_sidebar_tables .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }

            // Results elements creator: Sidebar
            dom.empty('#component_sidebar_tables .contents');
            dom.addClass('#component_sidebar_tables .contents', 'd-none');
            let elements = [];
            for(let row of response_data.body.data){
                // Each table gets a checkbox that is only visible inside the
                // sidebar selection mode (#190).
                elements.push(`
                    <div class="sidebar-table-item d-flex align-items-start" table-identifier="${row.identifier}">
                        <input type="checkbox" class="form-check-input sidebar-table-select mt-2 me-1" value="${row.identifier}" aria-label="${row.name}">
                        <a class="menu_table nav-link mb-2 flex-grow-1 ${row.identifier == table_identifier ? "active" : ""}" href="/table?t=${row.identifier}" table-identifier="${row.identifier}" table-name="${row.name}" table-state="${row.state || 'active'}">
                            <i class="bi bi-table"></i>
                            <span class="ms-2">${row.name}</span>
                        </a>
                    </div>
                `);
            }

            let ui_element = new UIElementsPackage('<div class="nav-item"></div>', elements).Pack_();
            dom.appendHTML('#component_sidebar_tables .contents', ui_element);

            this.hideTablesWithoutPermission();
            dom.removeClass('#component_sidebar_tables .contents', 'd-none');

            // The selection mode lives in the controller, so it is restored
            // after every re-render of the list (#190).
            if(typeof this.isSelectionMode === 'function' && this.isSelectionMode())
            {
                dom.addClass('#component_sidebar_tables', 'selection-mode');
                if(typeof this._syncSidebarBulkBar === 'function')
                    this._syncSidebarBulkBar();
            }

            const search = dom.qs('#sidebar_table_search');
            if (search && search.value.trim() !== '') {
                dom.trigger(search, 'keyup');
            }
        });
    };
}
