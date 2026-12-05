import { BaseController } from './base_controller.js';
import { setIcon } from '../core/icons.js';
import * as Tools from '../classes/tools.js';
import { I18n } from '../i18n/i18n.js';
import { ResponseManager } from '../classes/response_manager.js';

import { Session } from '../models/Session.js';
import { Database } from '../models/Database.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import * as dom from '../core/dom.js';

export class LoginController extends BaseController {
    constructor() {
        super();
        this.session = new Session;
        this.database = new Database;

        // Two clicks on the database list must not fire two change requests.
        this.changing_database_ = false;
    }

    build(){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        super.verifySession().then((result) => {
            if(result){
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = "/";
                return;
            }
        });

        wait.Off_();
    }

    bindEvents() {
        super.bindEvents();
        
        // Toggle password visibility
        dom.on('#togglePassword', 'click', function()
        {
            const passwordInput = dom.qs('#password');
            if (!passwordInput)
                return;

            const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
            passwordInput.setAttribute('type', type);
            
            // Toggle eye icon
            setIcon(dom.qs('i', this), type === 'password' ? 'view' : 'hidden');
        });
        
        // Add focus effects to form inputs
        for (const input of dom.qsa('.form-control'))
        {
            input.addEventListener('focus', () => input.parentElement.classList.add('focused'));
            input.addEventListener('blur', () =>
            {
                if (input.value === '')
                    input.parentElement.classList.remove('focused');
            });
        }

        // Login
        dom.on('#component_login form', 'submit', async (e) =>
        {
            e.preventDefault();
            this.login();
        });

        // Database selection (second step)
        dom.on('#login_databases_list', 'click', '[data-database-id]', (e) =>
        {
            e.preventDefault();
            this.changeDatabase_(e.delegateTarget.getAttribute('data-database-id'));
        });

        // The session was already created to read the list, so choosing another
        // account means closing it before showing the form again.
        dom.on('#login_use_another_account', 'click', (e) =>
        {
            e.preventDefault();

            let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            this.session.logout().then((response_data) => {
                wait.Off_();

                if(response_data.status == 200){
                    new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                    window.location.href = "/login/";
                }
                else
                    new Notification('WARNING', 5000, '#component_login_databases .notifications')
                        .Show_(window.structbxI18n ? window.structbxI18n.t('login.logout_failed') : 'Could not close the session.');
            });
        });
    }

    // The user is in more than one database, so the login form is replaced by a
    // list and the chosen database is written in the cookie before entering.
    selectDatabase_(){
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        this.database.read().then((response_data) => {
            // Manage error: without the databases permission the server still
            // resolves the first database of the user, so the previous behaviour
            // is kept instead of breaking the login.
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
            {
                wait.Off_();
                this.setupDatabaseIdentifier();
                return;
            }

            const rows = (response_data.body && Array.isArray(response_data.body.data)) ? response_data.body.data : [];

            // The user is not assigned to any database
            if(rows.length < 1)
            {
                wait.Off_();
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('login.database_access_failed') : 'Could not access the database.');

                // Logout
                this.session.logout().then((logout_response) => {
                    if(logout_response.status == 200){
                        new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                        window.location.href = "/login/";
                    }
                    else
                        new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('login.logout_failed') : 'Could not close the session.');

                    return;
                });
                return;
            }

            // A single database: it is written in the cookie and the app opens
            if(rows.length == 1)
            {
                wait.Off_();
                this.changeDatabase_(rows[0].identifier);
                return;
            }

            // Several databases: the user chooses
            wait.Off_();
            this.renderDatabaseStep_(rows);
        }).catch(() => {
            wait.Off_();
            this.setupDatabaseIdentifier();
        });
    }

    // Replaces the login form with the list of databases of the user.
    renderDatabaseStep_(rows){
        const form = dom.qs('#component_login form');
        if(form)
            form.classList.add('d-none');

        dom.addClass('#login_form_header', 'd-none');
        dom.empty('#component_login .notifications');
        dom.removeClass('#component_login_databases', 'd-none');

        const i18n = window.structbxI18n;
        const label = (name) => i18n ? i18n.t('login.database_item_label', {name: name}) : name;
        const elements = [];

        for(const row of rows)
        {
            const name = dom.escapeHTML(row.name ?? '');
            const description = row.description ? dom.escapeHTML(row.description) : '';
            const identifier = dom.escapeHTML(row.identifier ?? '');

            elements.push(`
                <li>
                    <button type="button" class="login-database-item" data-database-id="${identifier}"
                            title="${dom.escapeHTML(label(row.name ?? ''))}" aria-label="${dom.escapeHTML(label(row.name ?? ''))}">
                        <i class="bi bi-database"></i>
                        <span class="login-database-item__body">
                            <span class="login-database-item__name">${name}</span>
                            ${description ? `<span class="login-database-item__description">${description}</span>` : ''}
                        </span>
                        <i class="bi bi-chevron-right login-database-item__chevron"></i>
                    </button>
                </li>
            `);
        }

        dom.setHTML('#login_databases_list', elements.join(''));
    }

    // Writes the chosen database in the structbx-database cookie and enters the app.
    changeDatabase_(database_id){
        if(this.changing_database_ || !database_id)
            return;

        this.changing_database_ = true;

        // Wait animation on the clicked item when the list is already visible
        const item = dom.qs(`#login_databases_list [data-database-id="${database_id}"]`);
        let wait = item ? null : new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
        if(item)
        {
            item.setAttribute('disabled', '');
            item.classList.add('is-loading');
        }
        dom.empty('#component_login_databases .notifications');

        this.database.change(database_id).then((response_data) => {
            this.changing_database_ = false;

            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
            {
                if(wait)
                    wait.Off_();

                if(item)
                {
                    item.classList.remove('is-loading');
                    item.removeAttribute('disabled');
                }

                new Notification('WARNING', 5000, '#component_login_databases .notifications')
                    .Show_(window.structbxI18n ? window.structbxI18n.t('login.select_database_failed') : 'Could not open the selected database.');
                return;
            }

            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            window.location.href = "/";
        }).catch(() => {
            this.changing_database_ = false;

            if(wait)
                wait.Off_();

            if(item)
            {
                item.classList.remove('is-loading');
                item.removeAttribute('disabled');
            }
        });
    }

    // Kept as a fallback: the server resolves the first database of the user.
    setupDatabaseIdentifier(){
        // Request
        this.database.current().then((response_data) => {
            // Manage error
            if(response_data.status == 401 || response_data.status != 200 
                || response_data.body.data == undefined 
                || response_data.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('login.database_access_failed') : 'Could not access the database.');

                // Logout
                this.session.logout().then((logout_response) => {
                    // Notifications
                    if(logout_response.status == 200){
                        new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                        window.location.href = "/login/";
                    }
                    else
                        new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('login.logout_failed') : 'Could not close the session.');

                    return;
                })
            }
            else
                window.location.href = "/";
        });

    };

    login(){
        // Wait animation
        let wait = new ElementState('#component_login form button[type=submit]'
            , true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(dom.qs('#component_login form')).Check_();
        if(!check)
        {
            dom.empty('#component_login .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_login .notifications')
                .Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const username = dom.value('#component_login form #user');
        const password = dom.value('#component_login form #password');

        // Request
        this.session.login(username, password).then((response_data) => {
            wait.Off_();
            dom.empty('#component_login .notifications');

            // Notifications
            if(response_data.status == 200){
                new Notification('SUCCESS', 0, '#component_login .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.success') : 'Login successful. Please wait...');
                this.selectDatabase_();
                return;
            } else if(response_data.status == 401){
                dom.value('#component_login form input[name=password]', '');
                new Notification('ERROR', 0, '#component_login .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_credentials') : 'Invalid username or password.');
            } else {
                dom.value('#component_login form input[name=password]', '');
                new Notification('ERROR', 0, '#component_login .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.error') : 'Error logging in.');
            }
        });
    }
}
