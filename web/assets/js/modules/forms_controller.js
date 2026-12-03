import { BaseController } from './base_controller.js';
import { CleanForm } from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { Form } from '../models/Form.js';
import { I18n } from '../i18n/i18n.js';

import { ColumnType } from '../constants/column_types.js';
import { ifUndefined, getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation, showFullScreenError } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { FormDraft } from '../core/form_draft.js';
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import * as dom from '../core/dom.js';
import { showModal } from '../core/modal.js';

// Translation helper with an English fallback for the texts this page needs
// before the dictionary is ready.
function t_(key, fallback)
{
    const i18n = window.structbxI18n;
    return i18n ? i18n.t(key) : fallback;
}

export class FormsController extends BaseController
{
    constructor()
    {
        super();
        this.notification.warning = new Notification('WARNING', 5000, '#component_form_addData .notifications');
        this.form = new Form();
    }

    build()
    {
        this.readTableInfo();
    }

    bindEvents()
    {
        super.bindEvents();
        dom.on('#component_form_addData form', 'submit', (e) =>
        {
            this.addData(e);
        });
    }

    getTableIdentifier()
    {
        const table_identifier = getUrlSearchParam('identifier');
        if(table_identifier == undefined)
            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('forms.identifier_not_found') : 'Form identifier not found.');
        return table_identifier;
    }

    getViewIdentifier()
    {
        return undefined;
    }

    // Single exit point for a form that cannot be displayed: the spinner is
    // stopped and an opaque overlay replaces the whole page.
    cannotDisplayForm_(reason)
    {
        console.error('FormsController:', reason);

        showFullScreenError({
            title: t_('forms.cannot_display_title', 'This form cannot be displayed'),
            message: t_('forms.cannot_display_message', 'The form you are trying to open is not available. Check the link or try again in a moment.'),
            detail: reason,
            retryLabel: t_('forms.retry', 'Try again'),
            homeLabel: t_('forms.go_home', 'Go to Home')
        });
    }

    readTableInfo()
    {
        const wait = new ElementState('.form-title', false, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined)
        {
            wait.Off_();
            this.cannotDisplayForm_(t_('forms.identifier_not_found', 'Form identifier not found.'));
            return;
        }

        // A rejection inside a .then() callback is not caught by a surrounding
        // try/catch, so every failure travels down the chain and ends in catch().
        this.form.readTableInfo(table_identifier)
        .then((response_data) =>
        {
            wait.Off_();
            dom.empty('.form-title');

            const result = new ResponseManager(response_data, '', 'target.data_add');
            if(!result.Verify_())
                throw new Error(`${t_('forms.response_unverified', 'The server response could not be verified.')} (${response_data.status})`);

            if(response_data.body == undefined || response_data.body.data == undefined || response_data.body.data.length < 1)
                throw new Error(t_('forms.not_found', 'The requested form was not found.'));

            const form = response_data.body.data[0].name;
            if(form == undefined)
                throw new Error(t_('forms.no_name', 'The form has no name defined.'));

            const id_column_display = response_data.body.data[0].id_column_display || '';

            dom.setHTML('.form-title', form);
            return this.readDataColumns(id_column_display);
        })
        .catch((error) => this.cannotDisplayForm_(error && error.message ? error.message : String(error)));
    }

    readDataColumns(id_column_display = '')
    {
        dom.empty('#component_form_addData .notifications');

        const wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined)
        {
            wait.Off_();
            this.cannotDisplayForm_(t_('forms.identifier_not_found', 'Form identifier not found.'));
            return;
        }

        // Draft of this form: it lives in the browser, so a reload or an
        // accidentally closed tab brings the answers back.
        this.draft = new FormDraft(table_identifier);
        this.draft.load();

        // Column identifier -> CustomSelect, and the option requests, so the
        // restoration happens once the options really exist.
        const selects = new Map();
        const options_loading = [];

        dom.empty('#component_form_addData table tbody');

        this.form.readColumns(table_identifier)
        .then((response_data) =>
        {
            const result = new ResponseManager(response_data, '', 'target.form_columns_read');
            if(!result.Verify_())
                throw new Error(`${t_('forms.response_unverified', 'The server response could not be verified.')} (${response_data.status})`);

            if(response_data.body == undefined || response_data.body.data == undefined || response_data.body.data.length < 1)
                throw new Error(t_('forms.no_columns', 'The form has no columns defined.'));

            let data = response_data.body.data;

            // Reorder: put display column first
            if(id_column_display){
                let displayIndex = data.findIndex(col => col.identifier === id_column_display);
                if(displayIndex > 0){
                    let displayCol = data.splice(displayIndex, 1)[0];
                    data.unshift(displayCol);
                }
            }

            new UIElementsCreator('#component_form_addData table tbody', data).Build_((row) =>
            {
                // Auto-managed columns are never requested to the visitor: the
                // current-user selector would be empty and, when required, it
                // blocks the submission forever
                if(row.identifier == "identifier"
                    || row.column_type == ColumnType.CreatedDate
                    || row.column_type == ColumnType.UpdatedDate
                    || row.column_type == ColumnType.CurrentUser)
                    return undefined;

                const column_type = ifUndefined(row.column_type, ColumnType.Text);
                let table_element_object = new TableElements(column_type, row, table_identifier);
                let table_element = dom.toNode(table_element_object.Get_());
                let table_icon = table_element_object.GetIcon_();

                if(table_element == undefined)
                    return undefined;

                if(row.column_type == ColumnType.Selection)
                {
                    table_element = document.createElement('td');
                    let customSelect = new DOME.CustomSelect(table_element);
                    customSelect.hiddenInput.setAttribute('name', row.identifier);
                    selects.set(row.identifier, customSelect);
                    options_loading.push(
                        this.linkSelectionOptions(customSelect, row.link_to, row.name, '#component_form_addData .notifications', undefined, '/forms')
                    );
                }
                else if(row.column_type == ColumnType.User)
                {
                    table_element = document.createElement('td');
                    let customSelect = new DOME.CustomSelect(table_element);
                    customSelect.hiddenInput.setAttribute('name', row.identifier);
                    selects.set(row.identifier, customSelect);
                    options_loading.push(
                        this.linkUsersInDatabaseOptions(customSelect, '#component_form_addData .notifications', undefined, '/forms', table_identifier)
                    );
                }

                let elements = [
                    `<th scope="row" data-bs-toggle="tooltip" data-bs-placement="top" title="${row.description}">${table_icon}${row.name}</th>`
                    ,table_element
                ];

                return new UIElementsPackage('<tr></tr>', elements).Pack_();
            });

            // Text fields are restored right away; the selects need their
            // options, so they wait for the linked requests to settle.
            const restored_text = this.draft.restoreTextFields(dom.qs('#component_form_addData form'));
            this.restoreSimpleSelections_(dom.qs('#component_form_addData form'));

            return Promise.allSettled(options_loading).then(() =>
            {
                const restored_selects = this.draft.restoreSelects(selects);

                // Listeners are attached after the restore, otherwise the
                // restored values would be recorded as visitor changes.
                this.draft.attach(dom.qs('#component_form_addData form'));

                wait.Off_();
                dom.removeClass('#component_form_addData form', 'was-validated');

                if(restored_text + restored_selects > 0)
                    new Notification('SUCCESS', 5000, '#component_form_addData .notifications')
                        .Show_(t_('form.draft_restored', 'Your previous answers were restored.'));
            });
        })
        .catch((error) => this.cannotDisplayForm_(error && error.message ? error.message : String(error)));
    }

    addData(e)
    {
        e.preventDefault();

        let wait = new ElementState('#component_form_addData form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check)
        {
            wait.Off_();
            dom.empty('#component_form_addData .notifications');
            new Notification('WARNING', 5000, '#component_form_addData .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined)
        {
            wait.Off_();
            return;
        }

        this.syncSimpleSelections_(dom.qs('#component_form_addData form'));
        let new_data = new FormData(dom.qs('#component_form_addData form'));
        new_data.append('table-identifier', table_identifier);

        this.form.addData(new_data).then((response_data) =>
        {
            wait.Off_();

            const result = new ResponseManager(response_data, '#component_form_addData .notifications', 'target.data_add');
            if(!result.Verify_())
                return;

            // The record is stored: the draft has nothing left to protect.
            if(this.draft)
                this.draft.clear();

            CleanForm(dom.qs('#component_form_addData form'));
            showModal('#component_form_successModal');
        })
        .catch(() =>
        {
            wait.Off_();
            new Notification('ERROR', 0, '#component_form_addData .notifications')
                .Show_(t_('forms.submit_failed', 'The form could not be sent. Please try again.'));
        });
    }
}
