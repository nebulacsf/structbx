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
import { getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { UIElementsCreator } from '../core/ui.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';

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
    }

    build(){

    }

    bindEvents(){
        super.bindEvents();

        this.columns_controller.bindEvents();
        this.filters_controller.bindEvents();
        this.sorts_controller.bindEvents();
        this.data_controller.bindEvents();

        // Select a view
        dom.bind(document, 'click', '#component_views_read .dropdown-item a', (e) => {
            e.preventDefault();
            const view_identifier = e.delegateTarget.getAttribute('view-identifier');
            this.selectView(view_identifier);
        });

        // Add a view
        dom.on('#component_views_read .add', 'click', () => {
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
        this.columns_controller.read();
        this.filters_controller.read();
        this.sorts_controller.read();
        // The columns may have changed, so the header has to be rebuilt: this
        // route keeps the hard reset, unlike the data-only refreshes.
        this.data_controller.read(true, {hard: true});
    }
    refreshData(){
        this.data_controller.read(true);
    }
    read(){
        // Wait animation
        let wait = new ElementState('#component_views_read .notifications', false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();

        // Request
        this.view.readAll(table_identifier).then((response_data) => {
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
            new UIElementsCreator('#component_views_read .contents', response_data.body.data).Build_((row) => {
                return `
                    <div class="p-0 dropdown-item d-flex align-items-center" style="cursor:pointer;">
                        <a class="py-2 ps-4 text-dark text-decoration-none flex-fill me-2" view-identifier="${row.identifier}" href="#">
                            ${row.name}
                        </a>
                        <div class="py-2 pe-4 btn-group" role="group">
                            <button type="button" class="btn btn-sm btn-dark-shadow modify" view-identifier="${row.identifier}" view-name="${row.name}"><i class="bi bi-pencil"></i></button>
                            <button type="button" class="btn btn-sm btn-dark-shadow delete" view-identifier="${row.identifier}" view-name="${row.name}"><i class="bi bi-trash"></i></button>
                        </div>
                    </div>
                `;
            });

            // Set view name in dropdown
            dom.setHTML('.view_name', '');

            // Set current view as active
            const view_identifier = getUrlSearchParam('v');
            if(view_identifier != undefined) {
                this.selectView(view_identifier);
            } else {
                // Set the first view as active
                const first_view = dom.qs('#component_views_read .contents .dropdown-item a');
                const first_view_identifier = first_view ? first_view.getAttribute('view-identifier') : undefined;
                if(first_view_identifier == undefined) {
                    //dataObject.Clear_();
                    //columnsObject.Clear_();
                    this.notification.warning.Show_(window.structbxI18n ? window.structbxI18n.t('views.no_views_available') : 'No views available.');

                    // Create default view...
                }
                else
                    // Preserved from the jQuery version: view_identifier is
                    // undefined in this branch, the first view is selected
                    // through the zero-results fallback inside selectView().
                    this.selectView(view_identifier);
            }

        });
    }

    selectView(view_identifier){
        // Request
        this.view.readByIdentifier(view_identifier, this.getTableIdentifier())
        .then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_views_read .notifications', 'target.views_read');
            if(!result.Verify_())
                return;

            // Handle zero results
            if(response_data.body.data.length < 1){
                // Set the first view as active
                const first_view = dom.qs('#component_views_read .contents .dropdown-item a');
                this.selectView(first_view ? first_view.getAttribute('view-identifier') : undefined);
                return;
            }
            const row = response_data.body.data[0];

            // Build URL params
            const url = new URL(window.location.href);
            url.searchParams.set('t', this.getTableIdentifier());
            url.searchParams.set('v', row.identifier);
            history.pushState({}, '', url.toString());

            // Set view name in dropdown
            dom.setHTML('.view_name', row.name);

            // Read columns
            this.refreshAll();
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
            this.read();
            if(current_view == view_identifier)
            {
                const url = new URL(window.location.href);
                url.searchParams.set('t', this.getTableIdentifier());
                history.pushState({}, '', url.toString());
            }

        });
    }
}
