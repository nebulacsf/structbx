import { BaseController } from '../modules/base_controller.js';
import * as Tools from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { I18n } from '../i18n/i18n.js';

import { View } from '../models/View.js';

import { ColumnsController } from '../submodules/columns_controller.js';
import { FiltersController } from '../submodules/filters_controller.js';
import { SortsController } from '../submodules/sorts_controller.js';
import { DataController } from '../submodules/data_controller.js';
import { ColumnMenuController } from '../submodules/column_menu_controller.js';
import { getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { UIElementsCreator } from '../core/ui.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';
import { setActiveView, clearActiveView } from '../core/view_context.js';

export class ViewsController extends BaseController{
    constructor() {
        super();
        this.view = new View;

        this.notification.read = new Notification('WARNING', 5000, '#component_views_read .notifications');
        this.notification.add = new Notification('WARNING', 5000, '#component_views_add .notifications');
        this.notification.modify = new Notification('WARNING', 5000, '#component_views_modify .notifications');
        this.notification.delete = new Notification('WARNING', 5000, '#component_views_delete .notifications');

        this.columns_controller = new ColumnsController(() => {this.refreshAll()});
        this.filters_controller = new FiltersController(() => {this.refreshData()});
        this.sorts_controller = new SortsController(() => {this.refreshData()});
        this.data_controller = new DataController;

        // Shared menu of the grid header: every column offers the same actions
        // over the panel declared in the page.
        this.column_menu_controller = new ColumnMenuController({
            onEdit: (column_identifier) => this.columns_controller.openModifyModal(column_identifier)
            ,onFilter: (column_identifier) => this.filters_controller.openWithColumn(column_identifier)
            ,onColumnsChanged: () => this.refreshAll()
            ,onSortsChanged: () => {
                this.sorts_controller.read();
                this.refreshData();
            }
        });
    }

    build(){

    }

    bindEvents(){
        super.bindEvents();

        this.columns_controller.bindEvents();
        this.filters_controller.bindEvents();
        this.sorts_controller.bindEvents();
        this.data_controller.bindEvents();
        this.column_menu_controller.bindEvents();

        // Select a view
        dom.bind(document, 'click', '#component_views_read .view-select', (e) => {
            e.preventDefault();
            this.closeMenus_();
            const view_identifier = e.delegateTarget.getAttribute('view-identifier');
            this.selectView(view_identifier);
        });

        // Mark a view as the default (main) view of the table
        dom.bind(document, 'click', '#component_views_read .set-default', (e) => {
            e.preventDefault();
            this.closeMenus_();
            const view_identifier = e.delegateTarget.getAttribute('view-identifier');
            if(view_identifier == undefined){
                this.notification.error.Show_(window.structbxI18n ? window.structbxI18n.t('views.not_found') : 'View not found.');
                return;
            }
            this.setDefault(view_identifier);
        });

        // Add a view
        dom.on('#component_views_read .add', 'click', () => {
            this.closeMenus_();
            showModal('#component_views_add');
        });

        dom.on('#component_views_add form', 'submit', (e) => {
            e.preventDefault();
            this.add(e);
        });

        // Modify a view
        dom.bind(document, 'click', '#component_views_read .contents .modify', (e) => {
            const view_identifier = e.delegateTarget.getAttribute('view-identifier');
            const view_name = e.delegateTarget.getAttribute('view-name');
            if(view_identifier == undefined || view_name == undefined){
                this.notification.error.Show_(window.structbxI18n ? window.structbxI18n.t('views.not_found') : 'View not found.');
                return;
            }
            this.closeMenus_();
            dom.value('#component_views_modify input[name="name"]', view_name);
            dom.value('#component_views_modify input[name="identifier"]', view_identifier);
            showModal('#component_views_modify');
        });

        dom.on('#component_views_modify form', 'submit', (e) => {
            e.preventDefault();
            this.modify(e);
        });

        // Delete a view
        dom.bind(document, 'click', '#component_views_read .contents .delete', (e) => {
            const view_identifier = e.delegateTarget.getAttribute('view-identifier');
            const view_name = e.delegateTarget.getAttribute('view-name');
            if(view_identifier == undefined || view_name == undefined){
                this.notification.error.Show_(window.structbxI18n ? window.structbxI18n.t('views.not_found') : 'View not found.');
                return;
            }
            this.closeMenus_();
            const name_element = dom.qs('#component_views_delete .name');
            if (name_element)
                name_element.textContent = view_name;
            dom.value('#component_views_delete input[name="identifier"]', view_identifier);
            showModal('#component_views_delete');
        });

        dom.on('#component_views_delete form', 'submit', (e) => {
            e.preventDefault();
            this.delete(e);
        });
    }
    refreshAll(){
        // The columns may have changed, so the header has to be rebuilt: this
        // route keeps the hard reset, unlike the data-only refreshes. The grid
        // is requested once every list has been painted, so it reads the
        // columns, filters and sorts that are already on screen.
        return Promise.all([
            this.columns_controller.read()
            ,this.filters_controller.read()
            ,this.sorts_controller.read()
        ]).then(() => this.data_controller.read(true, {hard: true}));
    }
    refreshData(){
        return this.data_controller.read(true);
    }
    read(){
        // Wait animation
        let wait = new ElementState('#component_views_read .notifications', false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();

        // Request. The promise is returned so the caller knows when the view has
        // been resolved and the grid can be requested.
        return this.view.readAll(table_identifier).then((response_data) => {
            // Clean
            wait.Off_();
            dom.empty('#component_views_read .notifications');
            dom.empty('#component_views_read .contents');

            // Manage response
            const result = new ResponseManager(response_data, '#component_views_read .notifications', 'target.views_read');
            if(!result.Verify_())
                return;

            // Results elements creator
            wait.Off_();
            dom.empty('#component_views_read .notifications');
            dom.empty('#component_views_read .contents');

            const rows = response_data.body.data;
            if(rows.length < 1){
                dom.appendHTML('#component_views_read .contents',
                    `<span class="text-muted p-2">${dom.escapeHTML(this.t_('table.no_views', 'No views'))}</span>`);
                dom.setHTML('.view_name', '');
                clearActiveView();
                this.notification.warning.Show_(this.t_('views.no_views_available', 'No views available.'));
                return;
            }

            new UIElementsCreator('#component_views_read .contents', rows).Build_((row) => {
                const is_default = this.isDefault_(row);
                const identifier = dom.escapeHTML(row.identifier);
                const name = dom.escapeHTML(row.name);
                const default_badge = is_default
                    ? `<span class="badge bg-success ms-2">${dom.escapeHTML(this.t_('views.default_badge', 'Default'))}</span>`
                    : '';

                return `
                    <div class="p-0 dropdown-item d-flex align-items-center">
                        <a class="view-select py-2 ps-4 text-dark text-decoration-none flex-fill me-2" view-identifier="${identifier}" href="#">
                            ${name}${default_badge}
                        </a>
                        <div class="dropdown dropend py-2 pe-4">
                            <button type="button" class="btn btn-sm btn-dark-shadow" data-bs-toggle="dropdown"
                                    aria-expanded="false" title="${dom.escapeHTML(this.t_('views.more_options', 'More options'))}"
                                    aria-label="${dom.escapeHTML(this.t_('views.more_options', 'More options'))}">
                                <i class="bi bi-three-dots-vertical"></i>
                            </button>
                            <ul class="dropdown-menu">
                                <li>
                                    <button type="button" class="dropdown-item modify" view-identifier="${identifier}" view-name="${name}">
                                        <i class="bi bi-pencil me-2"></i>${dom.escapeHTML(this.t_('table.update', 'Update'))}
                                    </button>
                                </li>
                                <li>
                                    <button type="button" class="dropdown-item set-default" view-identifier="${identifier}" ${is_default ? 'disabled' : ''}>
                                        <i class="bi bi-star me-2"></i>${dom.escapeHTML(this.t_('views.set_default', 'Set as default'))}
                                    </button>
                                </li>
                                <li><hr class="dropdown-divider"></li>
                                <li>
                                    <button type="button" class="dropdown-item text-danger delete" view-identifier="${identifier}" view-name="${name}">
                                        <i class="bi bi-trash me-2"></i>${dom.escapeHTML(this.t_('table.delete', 'Delete'))}
                                    </button>
                                </li>
                            </ul>
                        </div>
                    </div>
                `;
            });

            // Set view name in dropdown, it is filled by selectView()
            dom.setHTML('.view_name', '');

            // Active view resolution: the URL parameter wins, then the default
            // view of the table and finally the first view found.
            const requested = getUrlSearchParam('v');
            let view_identifier = rows.some(row => row.identifier == requested) ? requested : undefined;
            if(view_identifier == undefined){
                const default_row = rows.find(row => this.isDefault_(row));
                view_identifier = default_row ? default_row.identifier : rows[0].identifier;
            }

            this.selectView(view_identifier);
        });
    }

    isDefault_(row){
        const value = row ? row.is_default : undefined;
        return value === true || value === 1 || value === '1' || value === 'true';
    }

    t_(key, fallback){
        return window.structbxI18n ? window.structbxI18n.t(key) : fallback;
    }

    // The dropdown stays open while the actions run (auto close is set to
    // outside), so the panel and the per-row menu are closed by hand.
    closeMenus_(){
        const menus = dom.qsa('#component_views_read .dropdown-menu.show');
        if(!window.bootstrap || !window.bootstrap.Dropdown)
            return;

        for(const menu of menus){
            const toggle = menu.parentElement ? menu.parentElement.querySelector('[data-bs-toggle="dropdown"]') : null;
            if(toggle)
                window.bootstrap.Dropdown.getOrCreateInstance(toggle).hide();
        }

        const views_button = dom.qs('#views_button');
        if(views_button)
            window.bootstrap.Dropdown.getOrCreateInstance(views_button).hide();
    }

    selectView(view_identifier){
        // Request
        this.view.readByIdentifier(view_identifier, this.getTableIdentifier())
        .then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_views_read .notifications', 'target.views_read');
            if(!result.Verify_())
                return;

            // Handle zero results: the view is not part of this table anymore,
            // so fall back once to the first view rendered in the dropdown.
            if(response_data.body.data.length < 1){
                const first_view = dom.qs('#component_views_read .contents .view-select');
                const first_view_identifier = first_view ? first_view.getAttribute('view-identifier') : undefined;
                if(first_view_identifier == undefined || first_view_identifier == view_identifier){
                    this.notification.warning.Show_(this.t_('views.no_views_available', 'No views available.'));
                    return;
                }

                this.selectView(first_view_identifier);
                return;
            }
            const row = response_data.body.data[0];

            // Build URL params
            const url = new URL(window.location.href);
            url.searchParams.set('t', this.getTableIdentifier());
            url.searchParams.set('v', row.identifier);
            history.pushState({}, '', url.toString());

            // Keep the resolved view available to the submodules that read the
            // URL before this point of the boot sequence
            setActiveView(row.identifier);

            // Set view name in dropdown
            dom.setHTML('.view_name', dom.escapeHTML(row.name));

            // Read columns
            this.refreshAll();
        });
    }

    setDefault(view_identifier){
        this.view.setDefault(view_identifier, this.getTableIdentifier()).then((response_data) =>
        {
            // Manage response
            const result = new ResponseManager(response_data, '#component_views_read .notifications', 'target.views_modify');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(this.t_('views.default_set', 'Default view updated.'));
            this.read();
        });
    }

    add(e)
    {
        // Clean notifications
        dom.empty('#component_views_add .notifications');

        // Wait animation
        let wait = new ElementState(
            '#component_views_add form button[type=submit]'
            , true, 'button', new WaitAnimation().for_button
        );

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_views_add .notifications');
            wait.Off_();
            this.notification.add.Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const view_name = dom.value('#component_views_add input[name=name]');
        const table_identifier = this.getTableIdentifier();

        // Request
        this.view.add(view_name, table_identifier).then((response_data) =>
        {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_views_add .notifications', 'target.views_add');
            if(!result.Verify_())
                return;

            this.notification.ok.Show_(window.structbxI18n ? window.structbxI18n.t('views.created') : 'View created successfully.');
            hideModal('#component_views_add');
            Tools.CleanForm(dom.qs('#component_views_add form'));
            this.read();
        });
    }

    modify(e){
        // Clean notifications
        dom.empty('#component_views_modify .notifications');

        // Wait animation
        let wait = new ElementState('#component_views_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_views_modify .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_views_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const view_identifier = dom.value('#component_views_modify input[name=identifier]');
        const view_name = dom.value('#component_views_modify input[name=name]');

        // Request
        this.view.modify(view_name, view_identifier).then((response_data) =>
        {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_views_modify .notifications', 'target.views_modify');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('views.updated') : 'View updated successfully.');
            hideModal('#component_views_modify');
            this.read();
        });
    }

    delete(e)
    {
        // Wait animation
        let wait = new ElementState('#component_views_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_views_delete .notifications');
            wait.Off_();
            this.notification.warning.Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Request
        const current_view = getUrlSearchParam('v');
        const view_identifier = dom.value('#component_views_delete input[name="identifier"]');
        this.view.delete(view_identifier).then((response_data) =>
        {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_views_delete .notifications', 'target.views_modify');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('views.deleted') : 'View deleted successfully.');
            hideModal('#component_views_delete');

            // The deleted view cannot stay in the URL: read() resolves the
            // active view again, falling back to the default view of the table
            if(current_view == view_identifier)
            {
                const url = new URL(window.location.href);
                url.searchParams.set('t', this.getTableIdentifier());
                url.searchParams.delete('v');
                history.pushState({}, '', url.toString());
                clearActiveView();
            }

            this.read();

        });
    }
}
