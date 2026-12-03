import { BaseController } from './base_controller.js';
import { CleanForm } from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { Form } from '../models/Form.js';
import { I18n } from '../i18n/i18n.js';

import { ColumnType } from '../constants/column_types.js';
import { ifUndefined, getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation, FullScreenMessage } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import * as dom from '../core/dom.js';
import { showModal } from '../core/modal.js';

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

    readTableInfo()
    {
        let wait = new ElementState('.form-title', false, 'button', new WaitAnimation().for_button);

        try
        {
            const table_identifier = this.getTableIdentifier();
            if(table_identifier == undefined)
                throw new Error('Identificador de formulario no proporcionado.');

            this.form.readTableInfo(table_identifier).then((response_data) =>
            {
                wait.Off_();
                dom.empty('.form-title');

                const result = new ResponseManager(response_data, '#wait_animation_page', 'target.data_add');
                if(!result.Verify_())
                    throw new Error('No se pudo verificar la respuesta del servidor.');

                if(response_data.body.data == undefined || response_data.body.data.length < 1)
                    throw new Error('No se encontr&oacute; el formulario solicitado.');

                const form = response_data.body.data[0].name;
                if(form == undefined)
                    throw new Error('El formulario no tiene un nombre definido.');

                const id_column_display = response_data.body.data[0].id_column_display || '';

                dom.setHTML('.form-title', form);
                this.readDataColumns(id_column_display);
            });
        }
        catch(error)
        {
            wait.Off_();
            new ElementState('#wait_animation_page', true, 'block',
                new FullScreenMessage(`
                    <img src="/assets/images/logo.png" alt="StructBX Logo" width="50" height="50" class="d-inline-block align-text-top me-2">
                    ${window.structbxI18n ? window.structbxI18n.t('forms.cannot_access') : 'Cannot access the form, go to <a href="/">Home</a>'}
                `).message
            );
            console.error(error);
        }
    }

    readDataColumns(id_column_display = '')
    {
        try
        {
            dom.empty('#component_form_addData .notifications');

            let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

            const table_identifier = this.getTableIdentifier();
            if(table_identifier == undefined)
                throw new Error('Identificador de formulario no proporcionado.');

            dom.empty('#component_form_addData table tbody');

            this.form.readColumns(table_identifier).then((response_data) =>
            {
                const result = new ResponseManager(response_data, '', 'target.form_columns_read');
                if(!result.Verify_())
                    throw new Error('No se pudo verificar la respuesta del servidor.');

                if(response_data.body.data == undefined || response_data.body.data.length < 1)
                    throw new Error('El formulario no tiene columnas definidas.');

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
                        this.linkSelectionOptions(customSelect, row.link_to, row.name, '#component_form_addData .notifications', undefined, '/forms');
                    }
                    else if(row.column_type == ColumnType.User)
                    {
                        table_element = document.createElement('td');
                        let customSelect = new DOME.CustomSelect(table_element);
                        customSelect.hiddenInput.setAttribute('name', row.identifier);
                        this.linkUsersInDatabaseOptions(customSelect, '#component_form_addData .notifications', undefined, '/forms', this.getTableIdentifier());
                    }

                    let elements = [
                        `<th scope="row" data-bs-toggle="tooltip" data-bs-placement="top" title="${row.description}">${table_icon}${row.name}</th>`
                        ,table_element
                    ];

                    return new UIElementsPackage('<tr></tr>', elements).Pack_();
                });

                wait.Off_();
                dom.removeClass('#component_form_addData form', 'was-validated');
            });
        }
        catch(error)
        {
            new ElementState('#wait_animation_page', true, 'block',
                new FullScreenMessage(`
                    <img src="/assets/images/logo.png" alt="StructBX Logo" width="50" height="50" class="d-inline-block align-text-top me-2">
                    ${window.structbxI18n ? window.structbxI18n.t('forms.cannot_access') : 'Cannot access the form, go to <a href="/">Home</a>'}
                `).message
            );
            console.error(error);
        }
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

        let new_data = new FormData(dom.qs('#component_form_addData form'));
        new_data.append('table-identifier', table_identifier);

        this.form.addData(new_data).then((response_data) =>
        {
            wait.Off_();

            const result = new ResponseManager(response_data, '#component_form_addData .notifications', 'target.data_add');
            if(!result.Verify_())
                return;

            CleanForm(dom.qs('#component_form_addData form'));
            showModal('#component_form_successModal');
        });
    }
}
