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
import { Favorite } from '../models/Favorite.js';
import { normalizeResourceState, stateBadgeClass, stateLabel } from '../constants/resource_states.js';
import { getUrlSearchParam } from '../core/utils.js';
import { getActiveView } from '../core/view_context.js';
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
        this.favorite = new Favorite;

        // Favorites are global to the instance and cached per page so the
        // render order and the star state never wait for a second request.
        this.favorites = {
            table: new Set()
            ,database: new Set()
        };
        this.favorites_loaded = false;

        // Last payload of each list, so re-rendering never needs another
        // request (the favorite toggle only changes the order and the star).
        this.tables_rows_ = null;
        this.databases_rows_ = null;

        // State the renders read instead of the markup: the record of the
        // active database and the last values painted in the header.
        this.current_database_ = null;
        this.instance_name_ = null;
        this.current_user_ = null;

        // Ordered boot sequence shared by every page (see start_()).
        this.boot_ = null;

        // Permissions. The *_loaded_ flags say the read succeeded, so a failed
        // read never hides anything on a guess.
        this.endpoint_permissions_loaded_ = false;
        this.endpoint_permissions_request_ = null;
        this.tables_permissions_loaded_ = false;
        this.tables_permissions_request_ = null;

        // Reentrancy guards. Two overlapping reads of the same region would
        // nest ElementState instances and one of them would leave its spinner
        // on screen for good, so a late call shares the promise already in
        // flight and queues one more read instead of being dropped.
        this.sidebar_tables_read_ = null;
        this.sidebar_tables_pending_ = false;
        this.databases_selector_read_ = null;
        this.databases_selector_pending_ = false;
        this.database_refresh_read_ = null;
        this.database_refresh_pending_ = false;
        this.tables_read_ = null;
        this.tables_pending_ = false;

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

    // Ordered boot sequence. Every page awaits this before painting, so no
    // render depends on which request happens to answer first. The promise is
    // cached, so a second call reuses the same work instead of repeating it.
    // The base implementations are called explicitly: /settings overrides
    // readInstanceName() and readCurrentUser() to fill its own panels, and the
    // header of the boot sequence must stay the shared one.
    start_(){
        if(this.boot_)
            return this.boot_;

        const boot = BaseController.prototype;

        this.boot_ = Promise.resolve()
            .then(() => boot.readCurrentUser.call(this))
            .then(() => this.readCurrentUserPermissions())
            .then(() => this.readCurrentUserTablePermissions())
            .then(() => this.readFavorites_())
            .then(() => boot.readCurrentDatabase.call(this))
            .then(() => this.readDatabasesSelector())
            .then(() => boot.readInstanceName.call(this))
            .then(() => this.applyEndpointPermissions_())
            .then(() => ({
                user: this.current_user_
                ,endpoint_permissions: this.user_permissions
                ,tables_permissions: this.tables_permissions
                ,favorites: this.favorites
                ,database: this.current_database_
            }));

        return this.boot_;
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

        // Pin / unpin a table or a database. The star is a sibling of the link,
        // so the click never navigates and never reaches the delegated handlers
        // of the sidebar lists.
        dom.bind(document, 'click', '[data-favorite-kind]', (e) => {
            e.preventDefault();
            e.stopPropagation();

            this.toggleFavorite_(e.delegateTarget);
        });
    }

    // ── Favorites ───────────────────────────────────────────────────────────
    //
    // Favorites are global to the instance and only change the presentation:
    // the lists are sorted with the favorites first and the star is filled.
    // The state is cached on the controller because readDatabasesSelector and
    // readSidebarTables render after an asynchronous read.

    readFavorites_(){
        if(this.favorites_loaded)
            return Promise.resolve(this.favorites);

        // Silent on purpose: a group without the favorites permission must keep
        // the lists working, so a failed read only means "no favorites yet" and
        // never an error toast on every page load.
        return this.favorite.read().then((response_data) => {
            if(response_data.status == 200 && response_data.body && response_data.body.data)
            {
                for(const row of response_data.body.data)
                {
                    const kind = row.kind;
                    const target = row.target_identifier;
                    if(this.favorites[kind] instanceof Set && target)
                        this.favorites[kind].add(target);
                }
            }

            this.favorites_loaded = true;
            return this.favorites;
        }).catch(() => {
            this.favorites_loaded = true;
            return this.favorites;
        });
    }

    isFavorite_(kind, target){
        const set = this.favorites[kind];
        return set instanceof Set ? set.has(target) : false;
    }

    // Stable sort: the favorites go first and the relative order of both groups
    // is preserved, so the order returned by the API stays visible inside each.
    sortFavoritesFirst_(rows, kind){
        if(!Array.isArray(rows))
            return rows;

        const favorites = [];
        const rest = [];
        for(const row of rows)
        {
            if(this.isFavorite_(kind, row.identifier))
                favorites.push(row);
            else
                rest.push(row);
        }

        return favorites.concat(rest);
    }

    toggleFavorite_(button){
        const kind = button.getAttribute('data-favorite-kind');
        const target = button.getAttribute('data-favorite-target');
        if(!kind || !target || !(this.favorites[kind] instanceof Set))
            return;

        const was_favorite = this.isFavorite_(kind, target);
        const request = was_favorite
            ? this.favorite.remove(kind, target)
            : this.favorite.add(kind, target);

        // The UI follows the click immediately and is reverted if the server
        // rejects it, so the toggle never feels laggy.
        this.applyFavoriteState_(kind, target, !was_favorite);

        request.then((response_data) => {
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
            {
                this.applyFavoriteState_(kind, target, was_favorite);
                return;
            }

            if(was_favorite)
                this.favorites[kind].delete(target);
            else
                this.favorites[kind].add(target);

            // The pinned item must move to the top of its list right away, so
            // the visible lists are rendered again with the new order.
            this.onFavoriteChanged_(kind, target);
        });
    }

    // Repaints the lists already present in the page from the cached payload:
    // no request and no ElementState, so a toggle cannot leave a spinner behind.
    onFavoriteChanged_(kind){
        if(kind === 'database')
        {
            if(this.databases_rows_ && dom.qs('#component_sidebar_databases'))
                this.renderDatabasesSelector_(this.databases_rows_);
            return;
        }

        if(!this.tables_rows_)
            return;

        if(dom.qs('#component_sidebar_tables'))
            this.renderSidebarTables_(this.tables_rows_);

        if(dom.qs('#component_tables_read') && typeof this.renderTables_ === 'function')
            this.renderTables_(this.tables_rows_);
    }

    // Divider between the pinned group and the rest of a sidebar list.
    favoritesSeparator_(){
        return '<div class="sidebar-favorites-separator" role="separator"></div>';
    }

    // Star markup shared by the three lists. It is always a sibling of the
    // link, never a child: the links wrap the whole card or row and a nested
    // interactive element would break both the HTML and the delegated clicks.
    favoriteButton_(kind, target, extra_class = ''){
        const is_favorite = this.isFavorite_(kind, target);
        const label = window.structbxI18n.t(is_favorite ? 'favorite.remove' : 'favorite.add');

        return `
            <button type="button" class="favorite-toggle${extra_class ? ' ' + extra_class : ''}${is_favorite ? ' is-favorite' : ''}"
                    data-favorite-kind="${kind}" data-favorite-target="${target}"
                    aria-pressed="${is_favorite ? 'true' : 'false'}"
                    title="${label}" aria-label="${label}">
                <i class="bi ${is_favorite ? 'bi-star-fill' : 'bi-star'}"></i>
            </button>
        `;
    }

    // Mirrors the state on every element that points to the same target: the
    // same table can be listed as a card and as a sidebar row at once.
    applyFavoriteState_(kind, target, is_favorite){
        const selector = `[data-favorite-kind="${kind}"][data-favorite-target="${target}"]`;

        for(const button of dom.qsa(selector))
        {
            dom.toggleClass(button, 'is-favorite', is_favorite);
            button.setAttribute('aria-pressed', is_favorite ? 'true' : 'false');
            button.setAttribute('title', window.structbxI18n.t(is_favorite ? 'favorite.remove' : 'favorite.add'));
            button.setAttribute('aria-label', window.structbxI18n.t(is_favorite ? 'favorite.remove' : 'favorite.add'));

            const icon = dom.qs('i', button);
            if(icon)
            {
                dom.toggleClass(icon, 'bi-star-fill', is_favorite);
                dom.toggleClass(icon, 'bi-star', !is_favorite);
            }

            const holder = button.closest('.card-table-item') || button.closest('.sidebar-table-item') || button.closest('.nav-item');
            if(holder)
                dom.toggleClass(holder, 'is-favorite', is_favorite);
        }
    }

    handleError(error_message, type = "warning") {
        switch(type){
            case "warning":{
                new Notification('WARNING').Show_(error_message);
                break;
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

    readCurrentUserPermissions (){
        // Request
        return this.permission.currentUser().then((response_data) => {
            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
                return;

            for(let i = 0; i < response_data.body.data.length; i++)
                this.user_permissions.push(response_data.body.data[i].endpoint);

            this.endpoint_permissions_loaded_ = true;
        });
    }

    verifyUserHasPermission(permission_endpoint){
        return this.user_permissions.includes(permission_endpoint);
    }

    // Only elements whose endpoint the group may call survive. A failed read
    // leaves the markup untouched: an unknown permission is not a denial.
    applyEndpointPermissions_(root = document){
        if(!this.endpoint_permissions_loaded_)
            return;

        for (const element of dom.qsa('[permission-endpoint]', root))
        {
            const endpoint = element.getAttribute('permission-endpoint');
            if(!this.verifyUserHasPermission(endpoint))
                element.remove();
        }
    }

    hideWithoutPermission(){
        return this.start_().then(() => this.applyEndpointPermissions_());
    }

    readCurrentUserTablePermissions(){
        // Read once per page. The list was pushed on every call, so repeated
        // renders of a sidebar accumulated duplicates and fired one request
        // each time instead of reusing the already known permissions.
        if(this.tables_permissions_loaded_)
            return Promise.resolve();

        // A request already in flight is shared instead of duplicated.
        if(this.tables_permissions_request_)
            return this.tables_permissions_request_;

        this.tables_permissions_request_ = this.table_permission.readCurrent().then((response_data) => {
            const result = new ResponseManager(response_data, '');

            // A failed read keeps *_loaded_ false and leaves the list empty:
            // the renderers treat that case as "no filter", never as "no
            // permission", so a network error cannot hide every table.
            if(!result.Verify_() || !response_data.body || !response_data.body.data)
            {
                this.tables_permissions_request_ = null;
                return;
            }

            this.tables_permissions = response_data.body.data.map(row => row.table_identifier);
            this.tables_permissions_loaded_ = true;
        });

        return this.tables_permissions_request_;
    }

    verifyUserHasTablePermission(permission_endpoint){
        return this.tables_permissions.includes(permission_endpoint);
    }

    // Rows the current user may see. The permissions are applied to the data
    // before the markup is built, so a restricted table never reaches the page.
    visibleTables_(rows){
        if(!Array.isArray(rows))
            return [];

        if(!this.tables_permissions_loaded_)
            return rows;

        return rows.filter(row => this.verifyUserHasTablePermission(row.identifier));
    }

    // Safety net: it only trims markup that is already on screen, it is not the
    // mechanism that decides what a render is allowed to paint.
    hideTablesWithoutPermission(callback = undefined){
        const filter = () => {
            if(this.tables_permissions_loaded_)
            {
                for (const element of dom.qsa('[table-identifier]'))
                {
                    const table_identifier = element.getAttribute('table-identifier');
                    if(!this.verifyUserHasTablePermission(table_identifier))
                        element.remove();
                }
            }

            if(typeof callback === 'function')
                callback();
        };

        // Synchronous once the permissions are known: a re-render caused by a
        // favorite toggle must not hit the network again.
        if(this.tables_permissions_loaded_)
        {
            filter();
            return Promise.resolve();
        }

        return this.readCurrentUserTablePermissions().then(filter);
    }

    // A separator only makes sense while there is a group on each side. When the
    // permissions hide a whole group it would be left behind as a stray line.
    pruneFavoritesSeparators_(container){
        const root = dom.qs(container);
        if(!root)
            return;

        for (const separator of dom.qsa('.sidebar-favorites-separator', root))
        {
            if(!separator.previousElementSibling || !separator.nextElementSibling)
                separator.remove();
        }
    }

    readInstanceName(){
        // Wait animation
        let wait = new ElementState('#instance_name', false, 'button', new WaitAnimation().for_button);

        return this.instance.readName().then(response_data => {
            // Clean
            wait.Off_();

            // Manage error
            if(response_data.status == 401 || response_data.status != 200 || response_data.body.data == undefined || response_data.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.instance_name_failed') : 'Could not access the instance name.');
                return null;
            }

            // Setup instance name
            this.instance_name_ = response_data.body.data[0].value;
            dom.setHTML('#instance_name', this.instance_name_);

            return this.instance_name_;
        });
    };

    // Read current Database
    readCurrentDatabase(){
        // Wait animation
        let wait = new ElementState('#database_name', false, 'button', new WaitAnimation().for_button);

        return this.database.current().then((response_data) => {
            // Clean
            wait.Off_();

            // Manage error
            if(response_data.status == 401 || response_data.status != 200
                || response_data.body.data == undefined || response_data.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.database_access_failed') : 'Could not access the database.');
                return null;
            }

            // The active database is kept as data: every render compares
            // identifiers instead of reading the text painted in the header.
            const row = response_data.body.data[0];
            this.current_database_ = row;
            this.currentDatabaseFullData = row;

            // Setup database name
            dom.setHTML('.database_name', row.name);

            return row;
        })
    };

    // Read databases
    readDatabasesSelector(){
        // One read at a time: overlapping reads nest the ElementState of the
        // sidebar and the inner one leaves its spinner on screen for good. A
        // late call shares the read in flight and asks for one more pass, so
        // the list always ends up matching the state the caller saw.
        if(this.databases_selector_read_)
        {
            this.databases_selector_pending_ = true;
            return this.databases_selector_read_;
        }

        // Wait animation
        let wait_sidebar = new ElementState('#component_sidebar_databases .contents', false, 'block', new WaitAnimation().for_block);
        let wait_header = new ElementState('#component_databases_selector', false, 'block', new WaitAnimation().for_block);

        const clean = () => {
            wait_sidebar.Off_();
            wait_header.Off_();
        };

        // Request: the favorites are read first, because they decide the order
        // of the list and the state of every star.
        this.databases_selector_read_ = this.readFavorites_()
            .then(() => this.database.read())
            .then((response_data) => {
                clean();

                // Manage error
                const result = new ResponseManager(response_data, '');
                if(!result.Verify_())
                    return;

                this.databases_rows_ = response_data.body.data;

                // The active database is resolved by start_() before this point
                // and kept as a record, so the painting never guesses it from
                // the text of the header.
                if(typeof this.onDatabaseInfoLoaded === 'function')
                    this.onDatabaseInfoLoaded();

                this.renderDatabasesSelector_(response_data.body.data);
            })
            .catch(() => clean())
            .then(() => {
                this.databases_selector_read_ = null;

                if(this.databases_selector_pending_)
                {
                    this.databases_selector_pending_ = false;
                    return this.readDatabasesSelector();
                }
            });

        return this.databases_selector_read_;
    };

    // A database row is the open one when it matches the record read for this
    // page; the name of the header is only a fallback for the reads that ran
    // before it was known.
    isCurrentDatabase_(row, current_identifier, current_db_name){
        if(current_identifier)
            return row.identifier === current_identifier;

        return current_db_name !== '' && row.name === current_db_name;
    }

    // Renders the sidebar and the header selector from an already read payload.
    // Each region is optional: /table and /settings only carry the header
    // dropdown, /index.html carries the sidebar as well.
    renderDatabasesSelector_(rows){
        if(!Array.isArray(rows))
            return;

        const current_identifier = this.current_database_ ? this.current_database_.identifier : '';
        const current_db_name = this.current_database_ ? this.current_database_.name : '';

        this.renderSidebarDatabases_(rows, current_identifier, current_db_name);
        this.renderDatabasesDropdown_(rows, current_identifier, current_db_name);
    }

    // Sidebar list: favorites first, then the rest in the order returned by the
    // API, with a divider between both groups.
    renderSidebarDatabases_(rows, current_identifier, current_db_name){
        if(!dom.qs('#component_sidebar_databases'))
            return;

        dom.empty('#component_sidebar_databases .contents');

        const sorted = this.sortFavoritesFirst_(rows, 'database');
        const favorites_count = sorted.filter(row => this.isFavorite_('database', row.identifier)).length;
        const show_separator = favorites_count > 0 && favorites_count < sorted.length;

        const elements = [];
        let index = 0;
        for(const row of sorted){
            // The divider sits once, right after the last pinned database.
            if(show_separator && index === favorites_count)
                elements.push(this.favoritesSeparator_());

            const is_favorite = this.isFavorite_('database', row.identifier);
            const active_class = this.isCurrentDatabase_(row, current_identifier, current_db_name) ? 'active' : '';

            elements.push(`
                <li>
                    <div class="nav-item d-flex align-items-center${is_favorite ? ' is-favorite' : ''}">
                        <a class="nav-link mb-2 flex-grow-1 text-truncate ${active_class}" href="#" database_id="${row.identifier}">
                            <i class="bi bi-database"></i>
                            <span class="ms-2">${row.name}</span>
                        </a>
                        ${this.favoriteButton_('database', row.identifier, 'favorite-toggle--sidebar')}
                    </div>
                </li>
            `);

            index++;
        }

        dom.appendHTML('#component_sidebar_databases .contents', elements.join(''));
    }

    // Header dropdown: one entry per database other than the open one.
    renderDatabasesDropdown_(rows, current_identifier, current_db_name){
        if(!dom.qs('#component_databases_selector'))
            return;

        dom.empty('#component_databases_selector');

        if(rows.length < 2)
            dom.appendHTML('#component_databases_selector', '<li class="p-2"><span class="text-white">' + window.structbxI18n.t('base.no_more_databases') + '</span></li>');

        new UIElementsCreator('#component_databases_selector', rows)
        .Build_((row) => {
            let element = '';
            if(!this.isCurrentDatabase_(row, current_identifier, current_db_name)){
                element = `
                    <li>
                        <a class="dropdown-item btn btn-ligth" href="#" database_id="${row.identifier}">
                            ${row.name}
                        </a>
                    </li>`
            }

            return new UIElementsPackage('<li></li>', [element]).Pack_();
        });
    }

    changeCurrentDatabase(database_id){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        // The overlay is switched off once the new database is painted: the
        // page is not left behind, so nothing else would remove it.
        return this.database.change(database_id).then((response_data) => {
            // Manage error
            const result = new ResponseManager(response_data, '');
            if(!result.Verify_())
            {
                wait.Off_();
                return null;
            }

            return this.refreshCurrentDatabase_().then(() => {
                wait.Off_();
                return result;
            });
        });
    }

    // Re-reads the database lists of the shell without invalidating anything:
    // used when a database is created or renamed and the open one did not
    // change, so the sidebar and the header selector show the new name.
    refreshDatabaseLists_(){
        return this.readDatabasesSelector();
    }

    // Path shared by every place that switches the open database. The data
    // that belongs to the previous database is dropped first, the shell is
    // repainted, and each page reloads its own region through the
    // onDatabaseChanged_() hook. The page is never reloaded.
    refreshCurrentDatabase_(){
        // A second switch while the first one is still painting shares the read
        // in flight and asks for one more pass, so the last database wins.
        if(this.database_refresh_read_)
        {
            this.database_refresh_pending_ = true;
            return this.database_refresh_read_;
        }

        // Tables and table permissions belong to the open database: the rows
        // kept for the favorite toggle and the permissions read for the
        // previous database are no longer valid.
        this.tables_rows_ = null;
        this.tables_permissions = [];
        this.tables_permissions_loaded_ = false;
        this.tables_permissions_request_ = null;

        this.database_refresh_read_ = this.readCurrentDatabase()
            .then(() => this.readDatabasesSelector())
            .then(() => this.readCurrentUserTablePermissions())
            .then(() => {
                if(typeof this.onDatabaseChanged_ === 'function')
                    return this.onDatabaseChanged_();
            })
            .catch(() => {})
            .then(() => {
                this.database_refresh_read_ = null;

                if(this.database_refresh_pending_)
                {
                    this.database_refresh_pending_ = false;
                    return this.refreshCurrentDatabase_();
                }
            });

        return this.database_refresh_read_;
    }

    // Hook of refreshCurrentDatabase_(): each page reloads the regions that
    // depend on the open database, in the same way onDatabaseInfoLoaded() lets
    // it repaint the parts that only need the database row.
    onDatabaseChanged_(){
    }

    readCurrentUser(){
        // Wait animation
        let wait = new ElementState('.username_logued', false, 'button', new WaitAnimation().for_button);

        // Request
        return this.user.current().then((response_data) => {
            // Clean
            wait.Off_();

            // Manage error
            if(response_data.status == 403 || response_data.status == 401
                || response_data.status != 200 || response_data.body.data == undefined
                || response_data.body.data.length < 1){
                this.logout();
                return null;
            }

            // Setup username logued
            this.current_user_ = response_data.body.data[0];
            dom.setHTML('.username_logued', this.current_user_.username);

            return this.current_user_;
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

    // A multiple simple-selection field is a group of checkboxes that share one
    // named hidden input, so the comma separated value is rebuilt right before
    // the form is serialized.
    syncSimpleSelections_(form){
        if(!form)
            return;

        for(const group of dom.qsa('.simple-selection-group', form)){
            const hidden = group.parentElement ? dom.qs('input[data-simple-selection]', group.parentElement) : null;
            if(!hidden)
                continue;

            const selected = dom.qsa('input[type=checkbox]:checked', group).map(checkbox => checkbox.value);
            hidden.value = selected.join(',');
        }
    }

    // Restores a multiple simple-selection from a draft: the stored value is a
    // comma separated list, so the matching checkboxes are checked again.
    restoreSimpleSelections_(form){
        if(!form)
            return;

        for(const hidden of dom.qsa('input[data-simple-selection]', form)){
            const group = hidden.parentElement ? dom.qs('.simple-selection-group', hidden.parentElement) : null;
            if(!group || !hidden.value)
                continue;

            const selected = String(hidden.value).split(',').map(label => label.trim());
            for(const checkbox of dom.qsa('input[type=checkbox]', group))
                checkbox.checked = selected.indexOf(checkbox.value) >= 0;
        }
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
        // The URL parameter is written once the views controller resolves the
        // active view, so the context covers the requests made before that.
        const view_identifier = getUrlSearchParam('v') || getActiveView();
        if(view_identifier == undefined || view_identifier == ''){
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
                const state_badge_class = stateBadgeClass(row.state);
                const state_text = stateLabel(row.state);
                dom.setHTML('.table_title', table_name + ' <span class="badge ' + state_badge_class + ' ms-1">' + state_text + '</span>');
                dom.setHTML('.table_identifier', "(" + identifier + ")");
            }
        });
    }

    readSidebarTables(){
        // One read at a time: overlapping reads nest the ElementState of the
        // sidebar and the inner one leaves its spinner on screen for good. A
        // late call shares the read in flight and asks for one more pass, so a
        // table added meanwhile always shows up.
        if(this.sidebar_tables_read_)
        {
            this.sidebar_tables_pending_ = true;
            return this.sidebar_tables_read_;
        }

        // Wait animation
        let wait = new ElementState('#component_sidebar_tables .notifications', false, 'block', new WaitAnimation().for_block);

        // Request: the favorites decide the order of the list, so they are read
        // before the tables.
        this.sidebar_tables_read_ = this.readFavorites_()
            .then(() => this.table.readAll())
            .then((response_data) => {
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

                this.tables_rows_ = response_data.body.data;
                this.renderSidebarTables_(response_data.body.data);
            })
            .catch(() => wait.Off_())
            .then(() => {
                this.sidebar_tables_read_ = null;

                if(this.sidebar_tables_pending_)
                {
                    this.sidebar_tables_pending_ = false;
                    return this.readSidebarTables();
                }
            });

        return this.sidebar_tables_read_;
    };

    // Renders the sidebar table list from an already read payload, with the
    // pinned tables first and a divider before the rest. The rows the current
    // user may not see are dropped before the markup is built, so they never
    // reach the page.
    renderSidebarTables_(rows){
        if(!Array.isArray(rows) || !dom.qs('#component_sidebar_tables'))
            return;

        const table_identifier = this.getTableIdentifier();
        const sorted = this.sortFavoritesFirst_(this.visibleTables_(rows), 'table');
        const favorites_count = sorted.filter(row => this.isFavorite_('table', row.identifier)).length;
        const show_separator = favorites_count > 0 && favorites_count < sorted.length;

        dom.empty('#component_sidebar_tables .contents');
        dom.addClass('#component_sidebar_tables .contents', 'd-none');

        const elements = [];
        let index = 0;
        for(const row of sorted){
            // The divider sits once, right after the last pinned table.
            if(show_separator && index === favorites_count)
                elements.push(this.favoritesSeparator_());

            // Each table gets a checkbox that is only visible inside the
            // sidebar selection mode (#190). The star is a sibling of the
            // link, so it never navigates and never toggles the checkbox.
            elements.push(`
                <div class="sidebar-table-item d-flex align-items-center${this.isFavorite_('table', row.identifier) ? ' is-favorite' : ''}" table-identifier="${row.identifier}">
                    <input type="checkbox" class="form-check-input sidebar-table-select me-1" value="${row.identifier}" aria-label="${row.name}">
                    <a class="menu_table nav-link mb-2 flex-grow-1 text-truncate ${row.identifier == table_identifier ? "active" : ""}" href="/table?t=${row.identifier}" table-identifier="${row.identifier}" table-name="${row.name}" table-state="${normalizeResourceState(row.state)}">
                        <i class="bi bi-table"></i>
                        <span class="ms-2">${row.name}</span>
                    </a>
                    ${this.favoriteButton_('table', row.identifier, 'favorite-toggle--sidebar')}
                </div>
            `);

            index++;
        }

        let ui_element = new UIElementsPackage('<div class="nav-item"></div>', elements).Pack_();
        dom.appendHTML('#component_sidebar_tables .contents', ui_element);

        // The rows were already filtered, so the separators are pruned here
        // instead of waiting for a second pass over the painted list.
        this.pruneFavoritesSeparators_('#component_sidebar_tables .contents');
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
    };
}
