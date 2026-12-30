import { BaseController } from '../modules/base_controller.js';
import * as Tools from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { I18n } from '../i18n/i18n.js';

import { Table } from '../models/Table.js';
import { TableColumn } from '../models/TableColumn.js';

import { ColumnType } from '../constants/column_types.js';
import { COLUMN_TYPE_OPTIONS } from '../constants/column_type_options.js';
import { Request } from '../core/http.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { SelectOptions, OptionValue } from '../core/select.js';
import { UIElementsCreator } from '../core/ui.js';
import { createSortable } from '../core/sortable.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';

// Sentinel option of the "Link to" select that creates a new table instead of
// pointing to an existing one (#185).
const NEW_TABLE_VALUE = '__new_table__';

// Column types whose value is written by the database or by the backend. Their
// required flag and default value cannot be chosen by the user (#187).
const AUTO_MANAGED_TYPES = [
    ColumnType.CreatedDate,
    ColumnType.UpdatedDate,
    ColumnType.CurrentUser
];

function isAutoManagedType(column_type)
{
    return AUTO_MANAGED_TYPES.includes(column_type);
}

// The date types read the stored text with the date_input_format the user
// declares, so only they offer a format to choose.
const DATE_INPUT_FORMATS = [
    "yyyy-mm-dd",
    "dd/mm/yyyy",
    "dd-mm-yyyy",
    "mm/dd/yyyy",
    "dd.mm.yyyy",
    "yyyy/mm/dd"
];

function isDateInputType(column_type)
{
    return [ColumnType.Date, ColumnType.Timestamp, ColumnType.CreatedDate, ColumnType.UpdatedDate].includes(column_type);
}

// Icon of a column type, without the margin and the muted colour that
// TableElements.GetIcon_() appends: the option layout places the icon with its
// own gap and lets it inherit the colour of the label.
function columnTypeIcon_(column_type)
{
    return new TableElements(column_type, undefined, '')
        .GetIcon_()
        .replace(' me-2 text-secondary', '')
        .replace(' me-2 text-white', '')
        .replace('class="bi ', 'class="custom-select-option-icon bi ');
}

export class ColumnsController extends BaseController{
    constructor(onChangedCallback = () => {}) {
        super();
        this.onChanged = onChangedCallback;

        this.table = new Table;
        this.tableColumn = new TableColumn;

        this.notification.read = new Notification('WARNING', 5000, '#component_columns_read .notifications');
        this.notification.add = new Notification('WARNING', 5000, '#component_columns_add .notifications');
        this.notification.modify = new Notification('WARNING', 5000, '#component_columns_modify .notifications');
        this.notification.delete = new Notification('WARNING', 5000, '#component_columns_delete .notifications');

        this.columns = []

        this.options_required = new SelectOptions([
            new OptionValue("0", window.structbxI18n ? window.structbxI18n.t('columns.no') : 'No', true)
            ,new OptionValue("1", window.structbxI18n ? window.structbxI18n.t('columns.yes') : 'Yes')
        ]);
        this.options_required.Build_('#component_columns_add select[name="required"]');
        this.options_required.Build_('#component_columns_modify select[name="required"]');

        this.options_multiple = new SelectOptions([
            new OptionValue("0", window.structbxI18n ? window.structbxI18n.t('columns.no') : 'No', true)
            ,new OptionValue("1", window.structbxI18n ? window.structbxI18n.t('columns.yes') : 'Yes')
        ]);
        this.options_multiple.Build_('#component_columns_add select[name="multiple"]');
        this.options_multiple.Build_('#component_columns_modify select[name="multiple"]');

        this.options_column_type = new SelectOptions([
            new OptionValue(ColumnType.Text, window.structbxI18n ? window.structbxI18n.t('columns.type_text') : 'Text', true),
            new OptionValue(ColumnType.LongText, window.structbxI18n ? window.structbxI18n.t('columns.type_long_text') : 'Long Text', false),
            new OptionValue(ColumnType.IntNumber, window.structbxI18n ? window.structbxI18n.t('columns.type_integer') : 'Integer', false),
            new OptionValue(ColumnType.DecimalNumber, window.structbxI18n ? window.structbxI18n.t('columns.type_decimal') : 'Decimal', false),
            new OptionValue(ColumnType.Date, window.structbxI18n ? window.structbxI18n.t('columns.type_date') : 'Date', false),
            new OptionValue(ColumnType.Time, window.structbxI18n ? window.structbxI18n.t('columns.type_time') : 'Time', false),
            new OptionValue(ColumnType.Timestamp, window.structbxI18n ? window.structbxI18n.t('columns.type_timestamp') : 'Date and time', false),
            new OptionValue(ColumnType.File, window.structbxI18n ? window.structbxI18n.t('columns.type_file') : 'File', false),
            new OptionValue(ColumnType.Image, window.structbxI18n ? window.structbxI18n.t('columns.type_image') : 'Image', false),
            new OptionValue(ColumnType.Selection, window.structbxI18n ? window.structbxI18n.t('columns.type_select') : 'Selection', false),
            new OptionValue(ColumnType.SimpleSelection, window.structbxI18n ? window.structbxI18n.t('columns.type_simple_selection') : 'Simple Selection', false),
            new OptionValue(ColumnType.User, window.structbxI18n ? window.structbxI18n.t('columns.type_user') : 'User', false),
            new OptionValue(ColumnType.CurrentUser, window.structbxI18n ? window.structbxI18n.t('columns.type_current_user') : 'Current User', false),
            new OptionValue(ColumnType.CreatedDate, window.structbxI18n ? window.structbxI18n.t('columns.type_created_at') : 'Created At', false),
            new OptionValue(ColumnType.UpdatedDate, window.structbxI18n ? window.structbxI18n.t('columns.type_updated_at') : 'Updated At', false)
        ]);
        this.options_column_type.Build_('#component_columns_add select[name="column_type"]');
        this.options_column_type.Build_('#component_columns_modify select[name="column_type"]');

        // Visible selectors of the type, one per modal. The native <select> is
        // only the hidden mirror of their value, so the rest of the controller
        // keeps reading it exactly as before.
        this.column_type_selects = {
            '#component_columns_add': this.buildColumnTypeSelect_(
                '#component_columns_add_column_type',
                '#component_columns_add select[name="column_type"]'
            ),
            '#component_columns_modify': this.buildColumnTypeSelect_(
                '#component_columns_modify_column_type',
                '#component_columns_modify select[name="column_type"]'
            )
        };

        this.options_link_to = new SelectOptions();
        this.options_link_to_init = (options, callback) => this.table.readAll().then((response_data) =>
        {
            try
            {
                let tmp_options = [];
                tmp_options.push(new OptionValue('', window.structbxI18n ? window.structbxI18n.t('base.none_option') : '-- None --', true));
                for(let row of response_data.body.data)
                    tmp_options.push(new OptionValue(row.identifier, row.name));

                options.options = tmp_options;
                options.Build_('#component_columns_add select[name="link_to"]');

                // Both modals can create the table a selection column links to (#185).
                const new_table_option = `
                    <option value="${NEW_TABLE_VALUE}">
                        ${window.structbxI18n ? window.structbxI18n.t('table.modal_column_new_table_option') : '+ Create a new table...'}
                    </option>
                `;
                dom.appendHTML('#component_columns_add select[name="link_to"]', new_table_option);

                options.Build_('#component_columns_modify select[name="link_to"]');
                dom.appendHTML('#component_columns_modify select[name="link_to"]', new_table_option);
                callback();
            }
            catch(error){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('columns.link_tables_failed') : 'Could not access tables to link.');
                new Notification('WARNING', 0, '#component_columns_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('columns.link_tables_failed') : 'Could not access tables to link.');
                new Notification('WARNING', 0, '#component_columns_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('columns.link_tables_failed') : 'Could not access tables to link.');
            }
        });
        this.options_link_to_init(this.options_link_to, () => {})

    }

    build(){

    }

    // Builds the searchable selector of the column type: every option shows the
    // icon of the type, its name and a hint that explains what it is for. The
    // native <select> stays in the form as a hidden mirror of the value: the
    // visible control writes it and fires a change, so every read and every
    // handler of this controller keeps working unchanged.
    buildColumnTypeSelect_(container_selector, mirror_selector)
    {
        const container = dom.qs(container_selector);
        if(!container)
            return null;

        const select = new DOME.CustomSelect(container, {minWidth: 340, maxHeight: 320});

        // The value submitted by the form is the mirror, never an extra field.
        select.hiddenInput.removeAttribute('name');

        for(const option of COLUMN_TYPE_OPTIONS)
        {
            const label = window.structbxI18n ? window.structbxI18n.t(option.labelKey) : option.label;
            const hint = window.structbxI18n ? window.structbxI18n.t(option.hintKey) : option.hint;
            const icon = columnTypeIcon_(option.value);

            select.AddOption_(
                option.value
                ,`<span class="custom-select-option">
                    ${icon}
                    <span class="custom-select-option-text">
                        <span class="custom-select-option-label">${dom.escapeHTML(label)}</span>
                        <span class="custom-select-option-hint">${dom.escapeHTML(hint)}</span>
                    </span>
                </span>`
                ,{
                    // The hint is the help the user asked for, and it is also
                    // searchable because the filter reads the whole item.
                    title: `${label}: ${hint}`,
                    // The trigger keeps the icon and the name, so it stays on one
                    // line while the panel shows the hint under it.
                    displayHtml: `<span class="custom-select-option">
                        ${icon}
                        <span class="custom-select-option-label">${dom.escapeHTML(label)}</span>
                    </span>`
                }
            );
        }

        select.container.addEventListener('customselect:change', () => {
            const mirror = dom.qs(mirror_selector);
            if(!mirror)
                return;

            mirror.value = select.getValue();
            mirror.dispatchEvent(new Event('change', {bubbles: true}));
        });

        select.setValue(ColumnType.Text);
        return select;
    }

    // Writes the type into both controls without it being a user choice. The
    // visible selector owns the value, so it falls back to the mirror only when
    // the type is not one of the offered ones.
    setColumnType_(target, column_type)
    {
        const select = this.column_type_selects ? this.column_type_selects[target] : null;
        if(select && select.setValue(column_type))
            return;

        dom.value(`${target} select[name="column_type"]`, column_type);
    }

    bindEvents(){
        // Sort columns position in view
        if(this.sortable)
            this.sortable.destroy();

        this.sortable = createSortable('#component_columns_read .contents', {
            onUpdate: (info) => {
                this.setPosition(info);
            }
        });

        // Set visible column in view
        dom.bind(document, 'change'
            ,`#component_columns_read .contents input.form-check-input`, (e) => {
                this.setVisible(e);
        });

        // Column type selection on/off
        const change_column_type = (target) => {
            const link_to_tr = dom.qs(`${target} .link_to_tr`);
            const link_to_select = dom.qs(`${target} form select[name="link_to"]`);
            const is_simple_selection = dom.value(`${target} select[name=column_type]`) == ColumnType.SimpleSelection;
            const options_tr = dom.qs(`${target} .options_tr`);
            const multiple_tr = dom.qs(`${target} .multiple_tr`);
            if(options_tr)
                options_tr.classList.toggle('d-none', !is_simple_selection);
            if(multiple_tr)
                multiple_tr.classList.toggle('d-none', !is_simple_selection);

            if(is_simple_selection)
            {
                // A simple selection keeps its values in the column metadata, so
                // it never links to another table.
                if(link_to_tr)
                    link_to_tr.classList.add('d-none');
                if(link_to_select)
                {
                    link_to_select.value = "";
                    link_to_select.disabled = true;
                }
                toggle_new_table_row(target, false);
            }
            else if(dom.value(`${target} select[name=column_type]`) == ColumnType.Selection)
            {
                if(link_to_tr)
                    link_to_tr.classList.remove('d-none');
                if(link_to_select)
                    link_to_select.disabled = false;
            } else {
                if(link_to_tr)
                    link_to_tr.classList.add('d-none');
                if(link_to_select)
                {
                    link_to_select.value = "";
                    link_to_select.disabled = true;
                }
                toggle_new_table_row(target, false);
            }
            toggle_new_table_row(target, dom.value(`${target} select[name=link_to]`) === NEW_TABLE_VALUE);
            toggle_create_records_row(target, dom.value(`${target} select[name=column_type]`) == ColumnType.Selection);
            toggle_date_format_row(target, isDateInputType(dom.value(`${target} select[name=column_type]`)));

            this.syncAutoManagedRows(target);
        }

        // The "create a new table" choice creates the linked table before the
        // column request, so it works while adding and while modifying (#185).
        const toggle_new_table_row = (target, show) => {
            const row = dom.qs(`${target} .new_table_tr`);
            if(!row) return;
            row.classList.toggle('d-none', !show);
        }

        // The intent of creating the missing records only exists for a selection
        // column, because it writes rows in the linked table.
        const toggle_create_records_row = (target, show) => {
            const row = dom.qs(`${target} .create_records_tr`);
            if(!row) return;
            row.classList.toggle('d-none', !show);
        }

        // The row that declares the format of the stored dates only exists for
        // the date types, which are the ones that read it.
        const toggle_date_format_row = (target, show) => {
            const row = dom.qs(`${target} .date_format_tr`);
            if(!row) return;
            row.classList.toggle('d-none', !show);
        }

        dom.bind(document, 'change', '#component_columns_add select[name=link_to]', (e) => {
            toggle_new_table_row('#component_columns_add', e.delegateTarget.value === NEW_TABLE_VALUE);
        });
        dom.bind(document, 'change', '#component_columns_modify select[name=link_to]', (e) => {
            toggle_new_table_row('#component_columns_modify', e.delegateTarget.value === NEW_TABLE_VALUE);
        });
        dom.bind(document, 'change', `#component_columns_add select[name=column_type]`, () => {
            change_column_type('#component_columns_add');
        });
        dom.bind(document, 'change', `#component_columns_modify select[name=column_type]`, () => {
            change_column_type('#component_columns_modify');
        });

        // Click on Add Button
        const read_table_columns_add = () => {
            dom.empty('#component_columns_add .notifications');
            dom.value('#component_columns_add form select[name="id_column_type"]', "1");
            // A new column always starts as text, so the visible selector never
            // keeps the type of the previous attempt.
            this.setColumnType_('#component_columns_add', ColumnType.Text);
            const link_to_add = dom.qs('#component_columns_add form select[name="link_to"]');
            if(link_to_add)
            {
                link_to_add.value = "";
                link_to_add.disabled = true;
            }
            showModal('#component_columns_add');
            this.syncAutoManagedRows('#component_columns_add');
        }

        dom.bind(document, 'click', '#component_columns_read .add', () => {
            read_table_columns_add();
        });
        dom.bind(document, 'click', 'a.column_add', () => {
            read_table_columns_add();
        });

        // Add Column
        dom.bind(document, 'submit', '#component_columns_add form', (e) => {
            e.preventDefault();
            this.add(e);
        });

        // Read column to modify
        dom.bind(document, 'click', '#component_columns_read a', (e) => {
            e.preventDefault();
            this.preModify(e);
        });

        // Modify column
        dom.bind(document, 'submit', '#component_columns_modify form', (e) => {
            e.preventDefault();
            this.modify(e);
        });
        
        // Read column to Delete
        dom.bind(document, 'click', '#component_columns_modify .delete', (e) => {
            e.preventDefault();
            this.preDelete();
        });
        
        // Delete column
        dom.bind(document, 'submit', '#component_columns_delete form', (e) => {
            e.preventDefault();
            this.delete();
        });

        // Generic confirm modal
        dom.bind(document, 'click', '#component_confirm_modal .confirm-yes', function() {
            if(typeof window._confirmCallback === 'function') {
                window._confirmCallback();
                window._confirmCallback = null;
            }
            hideModal('#component_confirm_modal');
        });
        dom.on('#component_confirm_modal', 'hidden.bs.modal', function() {
            window._confirmCallback = null;
        });
    }

    read()
    {
        // Wait animation
        let wait = new ElementState('#component_columns_read .notifications'
            ,false, 'block', new WaitAnimation().for_block);

        // Fetch table info to get id_column_display. The promise is returned so
        // the caller can wait for the list before rebuilding the grid.
        return this.table.read(this.getTableIdentifier()).then((table_response) => {
            let id_column_display = '';
            if(table_response.body && table_response.body.data && table_response.body.data.length > 0){
                id_column_display = table_response.body.data[0].id_column_display || '';
            }

            // Request columns
            return this.tableColumn.read(this.getTableIdentifier(), this.getViewIdentifier()).then((response_data) => {
                // Clean
                wait.Off_();
                dom.empty('#component_columns_read .notifications');
                dom.empty('#component_columns_read .contents');

                // Manage response
                const result = new ResponseManager(response_data, '#component_columns_read .notifications', 'target.columns_read');
                if(!result.Verify_())
                    return;

                // Handle zero results
                if(response_data.body.data.length < 1){
                    new Notification('SUCCESS', 0, '#component_columns_read .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                    return;
                }

                // Results elements creator
                dom.empty('#component_columns_read .notifications');
                dom.empty('#component_columns_read .contents');

                new UIElementsCreator(`#component_columns_read .contents`, response_data.body.data).Build_((row) =>{
                    let table_icon = new TableElements(row.column_type, undefined, '').GetIcon_();
                    let description_title = row.description ? row.description : row.column_type;
                    let required_mark = row.required == 1 ? ' <span class="text-danger fw-bold">*</span>' : '';
                    let default_text = row.default_value ? ' <small class="text-muted">(' + window.structbxI18n.t('table.default_label') + ': ' + row.default_value + ')</small>' : '';

                    let display_mark = '';
                    if(id_column_display && row.identifier === id_column_display){
                        let tooltip = window.structbxI18n ? window.structbxI18n.t('table.column_display_indicator') : 'Display column';
                        display_mark = ` <i class="bi bi-star-fill ms-1" style="color:#f59e0b;font-size:0.7rem;" title="${tooltip}"></i>`;
                    }

                    // Add column
                    this.columns.push({identifier: row.identifier, name: row.name, icon: table_icon});

                    // DOM element
                    let drag_title = window.structbxI18n ? window.structbxI18n.t('common.drag_to_reorder') : 'Drag to reorder';

                    return `
                        <div column-identifier="${row.identifier}" class="p-0 dropdown-item d-flex align-items-center" style="cursor:pointer;">
                            <a column-identifier="${row.identifier}" href="#" class="py-2 ps-4 text-dark text-decoration-none flex-fill me-2" title="${description_title}">
                                <i class="bi bi-grip-vertical me-2" title="${drag_title}" aria-label="${drag_title}"></i>${table_icon}${row.name}${required_mark}${display_mark}
                                <small class="text-muted ms-1">(${row.column_type})</small>${default_text}
                            </a>
                            <div class="form-check form-switch pe-4">
                                <input class="form-check-input" type="checkbox" ${row.visible == 1? 'checked' : ""} column-identifier="${row.identifier}" column-name="${row.name}">
                                <label class="form-check-label"><i class="bi bi-eye"></i></label>
                            </div>
                        </div>
                    `;
                });
            });
        });
    }

    add(e){
        // Wait animation
        let wait = new ElementState('#component_columns_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_columns_add .notifications');
            wait.Off_();
            this.notification.add.Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const column_name = dom.value('#component_columns_add input[name=name]');
        const column_type = dom.value('#component_columns_add select[name=column_type]');
        const description = dom.value('#component_columns_add textarea[name=description]');
        const required = dom.value('#component_columns_add select[name=required]');
        const default_value = dom.value('#component_columns_add input[name=default_value]');
        const multiple = dom.value('#component_columns_add select[name=multiple]');
        const options = dom.value('#component_columns_add textarea[name=options]');
        let link_to = dom.value('#component_columns_add select[name=link_to]');

        // A simple selection keeps its own values, so it must declare at least
        // one option and it never links to a table.
        const is_simple_selection = column_type == ColumnType.SimpleSelection;
        if(is_simple_selection){
            if((options || '').trim() === ""){
                wait.Off_();
                this.notification.add.Show_(window.structbxI18n ? window.structbxI18n.t('columns.options_required') : 'You must add at least one option.');
                return;
            }
            link_to = "";
        }

        // Verify if column type is selection then link_to is required
        if(column_type == ColumnType.Selection && (link_to == null || link_to == "" || link_to == undefined || link_to == NEW_TABLE_VALUE)){
            if(link_to != NEW_TABLE_VALUE){
                wait.Off_();
                this.notification.add.Show_(window.structbxI18n ? window.structbxI18n.t('columns.link_table_required') : 'You must specify the table to link.');
                return;
            }
        }

        // The linked table can be created from here (#185). The column is added
        // only after the table exists, so a failure never leaves a broken link.
        const addColumn = (link_identifier) => {
            this.tableColumn.add(this.getTableIdentifier(), column_name, column_type, description, required, default_value, link_identifier, is_simple_selection ? multiple : "", is_simple_selection ? options : "").then((response_data) =>
            {
                wait.Off_();

                // Manage response
                const result = new ResponseManager(response_data, '#component_columns_add .notifications', 'target.columns_add');
                if(!result.Verify_())
                    return;

                this.notification.ok.Show_(window.structbxI18n ? window.structbxI18n.t('columns.column_created') : 'Column created successfully.');
                hideModal('#component_columns_add');
                Tools.CleanForm('#component_columns_add form');
                this.setColumnType_('#component_columns_add', ColumnType.Text);
                this._reloadLinkOptions();
                this.read();
                this.onChanged();
            });
        };

        if(column_type == ColumnType.Selection && link_to == NEW_TABLE_VALUE){
            const new_table_name = (dom.value('#component_columns_add input[name=new_table_name]') || '').trim();
            if(new_table_name.length < 3){
                wait.Off_();
                this.notification.add.Show_(window.structbxI18n ? window.structbxI18n.t('columns.new_table_name_required') : 'The new table name must be at least 3 characters.');
                return;
            }

            this._createLinkedTable(new_table_name).then((new_identifier) => {
                if(!new_identifier){
                    wait.Off_();
                    this.notification.add.Show_(window.structbxI18n ? window.structbxI18n.t('columns.new_table_failed') : 'The new table could not be created.');
                    return;
                }
                addColumn(new_identifier);
            });
            return;
        }

        // Request
        addColumn(link_to);
    }

    // Creates an empty table and resolves the identifier the API assigned to it.
    // POST /api/tables/add answers only "Ok.", so the identifier is looked up in
    // the freshly read table list (#185).
    async _createLinkedTable(name, target = '#component_columns_add'){
        const response = await this.table.add(name, '');
        const result = new ResponseManager(response, `${target} .notifications`, 'target.tables_add');
        if(!result.Verify_())
            return null;

        this.notification.ok.Show_(window.structbxI18n ? window.structbxI18n.t('columns.new_table_created', {name: name}) : `Table "${name}" created.`);

        const read_response = await this.table.readAll();
        const tables = (read_response.body && read_response.body.data) || [];
        const created = tables.find(row => row.name === name);

        return created ? created.identifier : null;
    }

    // Refreshes the "Link to" options so a table created from the modal can be
    // picked without reloading the page (#185).
    _reloadLinkOptions(){
        this.options_link_to_init(this.options_link_to, () => {});
    }

    // Hides the required and default value rows when the selected column type is
    // written automatically by the database or the backend (#187).
    syncAutoManagedRows(target){
        const auto_managed = isAutoManagedType(dom.value(`${target} select[name=column_type]`));
        const required_tr = dom.qs(`${target} .required_tr`);
        const default_tr = dom.qs(`${target} .default_value_tr`);

        if(required_tr)
            required_tr.classList.toggle('d-none', auto_managed);
        if(default_tr)
            default_tr.classList.toggle('d-none', auto_managed);
    }

    setVisible(e){
        let column_identifier = e.delegateTarget.getAttribute('column-identifier');
        let visible = e.delegateTarget.checked;

        // Request
        this.tableColumn.modifyVisible(column_identifier, this.getViewIdentifier(), visible ? 1 : 0).then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#notifications', 'target.columns_visibility_modify');
            if(!result.Verify_())
                return;
            this.onChanged();
        });
    }

    setPosition({ item, previous, next }){
        let column_identifier = item.getAttribute('column-identifier');
        let columnPrev = previous ? previous.getAttribute('column-identifier') : undefined;
        let columnNext = next ? next.getAttribute('column-identifier') : undefined;

        // Request
        this.tableColumn.modifyPosition(column_identifier, this.getViewIdentifier(), columnPrev, columnNext).then((response_data) =>{
            // Manage response
            const result = new ResponseManager(response_data, '#notifications', 'target.columns_position_modify');
            if(!result.Verify_())
                return;
            this.onChanged();
        });
    }

    preModify(e){
        this.openModifyModal(e.delegateTarget.getAttribute('column-identifier'));
    }

    // Opens the modify modal of one column. It is the entry point of the
    // columns panel and of the shared header menu, which has no event to read
    // the identifier from.
    openModifyModal(identifier){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        // Get ID
        if(identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('columns.column_identifier_not_found') : 'Column identifier not found.');
            return;
        }

        // Request
        dom.empty('#component_data_modify table tbody');
        this.tableColumn.readByIdentifier(identifier, this.getTableIdentifier()).then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '', 'target.columns_modify');
            if(!result.Verify_())
                return;

            // Handle no results or zero results
            if(response_data.body.data.length < 1){
                new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }

            // Set data
            const identifier_label = dom.qs('#component_columns_modify .identifier');
            if(identifier_label)
                identifier_label.textContent = response_data.body.data[0].identifier;
            dom.value('#component_columns_modify input[name="identifier"]', response_data.body.data[0].identifier);
            dom.value('#component_columns_modify input[name="name"]', response_data.body.data[0].name);
            dom.value('#component_columns_modify select[name="required"]', response_data.body.data[0].required);
            dom.value('#component_columns_modify input[name="position"]', response_data.body.data[0].position);
            dom.value('#component_columns_modify input[name="default_value"]', response_data.body.data[0].default_value);
            dom.value('#component_columns_modify textarea[name="description"]', response_data.body.data[0].description);
            const type_select = dom.qs('#component_columns_modify select[name="column_type"]');
            if(type_select)
                type_select.dataset.oldType = response_data.body.data[0].column_type;
            this.setColumnType_('#component_columns_modify', response_data.body.data[0].column_type);
            dom.value('#component_columns_modify select[name="multiple"]', response_data.body.data[0].multiple == 1 ? "1" : "0");
            dom.value('#component_columns_modify textarea[name="options"]', response_data.body.data[0].options || "");
            dom.value('#component_columns_modify select[name="link_to"]', response_data.body.data[0].link_to);
            const link_to_modify = dom.qs('#component_columns_modify form select[name="link_to"]');
            if(response_data.body.data[0].link_to == "" && link_to_modify)
                link_to_modify.disabled = true;

            // The intent of creating records is never inherited from a previous
            // attempt, because it writes rows in another table.
            const create_records_check = dom.qs('#component_columns_modify input[name="create_records"]');
            if(create_records_check)
                create_records_check.checked = false;

            // The format of the stored dates describes this migration only, so a
            // previous attempt never decides how the values are read.
            const date_format_select = dom.qs('#component_columns_modify select[name="date_input_format"]');
            if(date_format_select)
                date_format_select.value = DATE_INPUT_FORMATS[0];

            wait.Off_();
            dom.removeClass('#component_columns_modify form', 'was-validated');
            showModal('#component_columns_modify');
            this.syncAutoManagedRows('#component_columns_modify');
            dom.qs('#component_columns_modify select[name="column_type"]')?.dispatchEvent(new Event('change', {bubbles: true}));
        });
    }

    modify(e)
    {
        // Wait animation
        let wait = new ElementState('#component_columns_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            wait.Off_();
            dom.empty('#component_columns_modify .notifications');
            new Notification('WARNING', 5000, '#component_columns_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        const identifier = dom.value('#component_columns_modify input[name=identifier]');
        const column_name = dom.value('#component_columns_modify input[name=name]');
        const column_type = dom.value('#component_columns_modify select[name=column_type]');
        const description = dom.value('#component_columns_modify textarea[name=description]');
        const required = dom.value('#component_columns_modify select[name=required]');
        const default_value = dom.value('#component_columns_modify input[name=default_value]');
        const multiple = dom.value('#component_columns_modify select[name=multiple]');
        const options = dom.value('#component_columns_modify textarea[name=options]');
        const link_to = dom.value('#component_columns_modify select[name=link_to]');

        // The user asked for the values that do not name a record to become one.
        const is_create_records = dom.qs('#component_columns_modify input[name=create_records]')?.checked === true;

        // A simple selection keeps its own values, so it must declare at least
        // one option and it never links to a table.
        const is_simple_selection = column_type == ColumnType.SimpleSelection;
        if(is_simple_selection && (options || '').trim() === ""){
            wait.Off_();
            this.notification.modify.Show_(window.structbxI18n ? window.structbxI18n.t('columns.options_required') : 'You must add at least one option.');
            return;
        }

        // Verify if column type is selection then link_to is required
        if(column_type == ColumnType.Selection && (link_to == null || link_to == "" || link_to == undefined)){
            wait.Off_();
            this.notification.modify.Show_(window.structbxI18n ? window.structbxI18n.t('columns.link_table_required') : 'You must specify the table to link.');
            return;
        }

        // Shared success handling of the modify request: it reports the cleared
        // values when the migration had to discard some of them.
        const handleModifySuccess = (response) => {
            if(response.body && response.body.lost_values !== undefined && response.body.lost_values > 0){
                new Notification('INFO', 8000, '#component_columns_modify .notifications').Show_(
                    window.structbxI18n
                        ? window.structbxI18n.t('columns.type_change_values_lost', {count: response.body.lost_values})
                        : `${response.body.lost_values} existing values could not be converted and were cleared.`
                );
            }
            if(response.body && response.body.created_records !== undefined && response.body.created_records > 0){
                const table_name = dom.qs('#component_columns_modify select[name="link_to"]')?.selectedOptions?.[0]?.text || '';
                new Notification('INFO', 8000, '#component_columns_modify .notifications').Show_(
                    window.structbxI18n
                        ? window.structbxI18n.t('columns.type_change_records_created', {count: response.body.created_records, table: table_name})
                        : `${response.body.created_records} records were created in "${table_name}".`
                );
            }
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('columns.column_updated') : 'Column updated successfully.');
            const oldType = dom.qs('#component_columns_modify select[name="column_type"]')?.dataset.oldType;
            if(oldType && oldType !== column_type){
                new Notification('INFO', 8000, '#component_columns_modify .notifications').Show_(
                    window.structbxI18n ? window.structbxI18n.t('columns.type_change_filters_warning') : 'Some filters on this column may have been deactivated due to the type change.'
                );
            }
            hideModal('#component_columns_modify');
            this.onChanged();
            this.read();
        };

        // The confirmations are remembered between attempts: the backend may ask
        // for them one after the other, and a confirmation that is not resent
        // would make the dialog appear again forever.
        const confirmed = {loss: false, create: false};

        // Shows the confirmation modal and runs the callback if the user accepts.
        const showConfirm = (message, callback) => {
            let title = window.structbxI18n ? window.structbxI18n.t('base.confirm_title') : 'Confirm';
            let yesText = window.structbxI18n ? window.structbxI18n.t('base.confirm_continue') : 'Continue';
            window._confirmCallback = callback;
            const title_el = dom.qs('#component_confirm_modal .confirm-title-text');
            if(title_el)
                title_el.textContent = title;
            const message_el = dom.qs('#component_confirm_modal .confirm-message');
            if(message_el)
                message_el.textContent = message;
            const yes_el = dom.qs('#component_confirm_modal .confirm-yes-text');
            if(yes_el)
                yes_el.textContent = yesText;
            showModal('#component_confirm_modal');
        };

        // Name of the linked table as the user sees it, used by the dialogs that
        // explain what will happen in that table.
        const linkedTableName = () => {
            const select = dom.qs('#component_columns_modify select[name="link_to"]');
            const option = select ? select.selectedOptions[0] : null;
            return option ? option.text.trim() : '';
        };

        // Turns the confirmation the backend asked for into a dialog. It returns
        // true when a dialog was shown, so the caller does not treat the answer
        // as an error.
        const handleConfirmation = (response, retry) => {
            const body = response.body || {};
            const error_code = body.error_code || '';

            if(error_code.indexOf('create_records_confirm') !== -1)
            {
                // Creating rows in another table is not a loss, so it has its own
                // message with the exact number of records and links.
                const message = window.structbxI18n
                    ? window.structbxI18n.t('columns.type_change_create_records_warning', {
                        create: body.values_to_create, link: body.values_to_link, table: linkedTableName()
                    })
                    : `${body.values_to_create} new records will be created in "${linkedTableName()}" and ${body.values_to_link} values will be linked to existing records. Do you want to continue?`;
                showConfirm(message, () => {
                    confirmed.create = true;
                    retry();
                });
                return true;
            }

            if(error_code.indexOf('data_loss_risk') !== -1)
            {
                const message = (window.structbxI18n && body.incompatible_rows !== undefined && body.total_rows !== undefined)
                    ? window.structbxI18n.t('columns.type_change_data_loss_warning', {count: body.incompatible_rows, total: body.total_rows})
                    : (window.structbxI18n ? window.structbxI18n.t('columns.type_change_data_loss_warning') : 'Changing the column type may cause data loss. Existing data could be truncated or lost. Do you want to continue.');
                showConfirm(message, () => {
                    confirmed.loss = true;
                    retry();
                });
                return true;
            }

            return false;
        };

        // The button of this modal has a single owner: the wait animation created
        // at the top of modify(). Building a second ElementState on the same
        // button would capture the spinner and the disabled attribute as the
        // "original" state, and its Off_() would restore the spinner forever.
        const startWait = () => {
            if(!wait.active)
                wait = new ElementState('#component_columns_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);
        };

        // Turned off as soon as the answer arrives, before the confirmations, so
        // cancelling a dialog never leaves the button blocked.
        const stopWait = () => wait.Off_();

        // Sends the modify request. The linked table travels as an identifier, so
        // a table created from this modal is used on the first attempt.
        const sendModify = (link_identifier) => {
            let data = new FormData();
            data.append("identifier", identifier);
            data.append("table-identifier", this.getTableIdentifier());
            data.append("name", column_name);
            data.append("column_type", column_type);
            data.append("description", description);
            data.append("required", required);
            data.append("default_value", default_value);
            data.append("link_to", is_simple_selection ? "" : (link_identifier || ""));
            data.append("multiple", is_simple_selection ? multiple : "");
            data.append("options", is_simple_selection ? options : "");
            // Creating the records is only accepted when the user asked for it,
            // so an untouched checkbox never writes rows in the linked table.
            if(is_create_records && !is_simple_selection)
                data.append("create_records", "1");
            // The format only describes the text of a date column, so it travels
            // with the migration of those types and never becomes metadata.
            if(isDateInputType(column_type))
                data.append("date_input_format", dom.value('#component_columns_modify select[name="date_input_format"]') || DATE_INPUT_FORMATS[0]);
            if(confirmed.loss)
                data.append("confirm_data_loss", "1");
            if(confirmed.create)
                data.append("confirm_create_records", "1");

            startWait();

            new Request("/api/tables/columns/modify", "PUT", data, false).Exec_().then((response_data2) => {
                stopWait();

                if(handleConfirmation(response_data2, () => sendModify(link_identifier)))
                    return;

                const result = new ResponseManager(response_data2, '#component_columns_modify .notifications', 'target.columns_modify');
                if(!result.Verify_())
                    return;

                handleModifySuccess(response_data2);
            });
        };

        // The linked table can be created from this modal too, so the column is
        // saved only after the table exists (#185).
        if(column_type == ColumnType.Selection && link_to == NEW_TABLE_VALUE){
            const new_table_name = (dom.value('#component_columns_modify input[name=new_table_name]') || '').trim();
            if(new_table_name.length < 3){
                wait.Off_();
                this.notification.modify.Show_(window.structbxI18n ? window.structbxI18n.t('columns.new_table_name_required') : 'The new table name must be at least 3 characters.');
                return;
            }

            this._createLinkedTable(new_table_name, '#component_columns_modify').then((new_identifier) => {
                if(!new_identifier){
                    wait.Off_();
                    this.notification.modify.Show_(window.structbxI18n ? window.structbxI18n.t('columns.new_table_failed') : 'The new table could not be created.');
                    return;
                }
                this._reloadLinkOptions();
                sendModify(new_identifier);
            });
            return;
        }

        // Request
        sendModify(link_to);
    }

    preDelete()
    {
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        // Data
        const identifier = dom.value('#component_columns_modify input[name=identifier]');
        const name = dom.value('#component_columns_modify input[name=name]');

        // Setup data to delete
        dom.value('#component_columns_delete input[name=identifier]', identifier);
        dom.setHTML('#component_columns_delete strong.name', name);
        showModal('#component_columns_delete');
        wait.Off_();
    }

    delete()
    {
        // Wait animation
        let wait = new ElementState('#component_columns_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Data
        const identifier = dom.value('#component_columns_delete input[name=identifier]');

        // Request
        this.tableColumn.delete(identifier, this.getTableIdentifier()).then((response_data) =>
        {
            wait.Off_();
            
            // Manage response
            const result = new ResponseManager(response_data, '#component_columns_delete .notifications', 'target.columns_delete');
            if(!result.Verify_())
                return;

            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('columns.column_deleted') : 'Column deleted.');
            hideModal('#component_columns_delete');
            hideModal('#component_columns_modify');
            this.read();
            this.onChanged();
        });
    }
}
