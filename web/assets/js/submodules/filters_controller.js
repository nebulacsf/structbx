import { BaseController } from '../modules/base_controller.js';
import * as Tools from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { I18n } from '../i18n/i18n.js';

import { ViewFilter } from '../models/ViewFilter.js';
import { TableColumn } from '../models/TableColumn.js';

import { ColumnType } from '../constants/column_types.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { createSortable } from '../core/sortable.js';
import * as dom from '../core/dom.js';
import { escapeHTML } from '../core/dom.js';
import { setIcon } from '../core/icons.js';
import { showModal } from '../core/modal.js';

const OPERATORS_BY_TYPE = {
    [ColumnType.Text]: ['LIKE', '=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.LongText]: ['LIKE', '=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.User]: ['LIKE', '=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.CurrentUser]: ['LIKE', '=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.File]: ['LIKE', '=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.Image]: ['LIKE', '=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.IntNumber]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.DecimalNumber]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.Date]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.Time]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.Timestamp]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.CreatedDate]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.UpdatedDate]: ['=', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.Selection]: ['=', '!=', 'IN', 'NOT IN', 'IS NULL', 'IS NOT NULL'],
    [ColumnType.SimpleSelection]: ['=', '!=', 'LIKE', 'NOT LIKE', 'IS NULL', 'IS NOT NULL']
};

const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;

const OPERATOR_LABELS = {
    'LIKE': t('filters.op_contains', 'Contains'),
    '=': t('filters.op_equals', 'Equals'),
    '!=': t('filters.op_not_equals', 'Not Equal'),
    '>': t('filters.op_greater_than', 'Greater Than'),
    '<': t('filters.op_less_than', 'Less Than'),
    '>=': t('filters.op_greater_equal', 'Greater or Equal'),
    '<=': t('filters.op_less_equal', 'Less or Equal'),
    'IN': t('filters.op_in', 'In'),
    'NOT IN': t('filters.op_not_in', 'Not In'),
    'IS NULL': t('filters.op_is_null', 'Is Null'),
    'IS NOT NULL': t('filters.op_is_not_null', 'Is Not Null')
};

export class FilterType
{
    constructor()
    {
        this.like = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_contains') : 'Contains', value: 'LIKE'};
        this.equal = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_equals') : 'Equals', value: '='};
        this.not_equal = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_not_equals') : 'Not Equal', value: '!='};
        this.greater = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_greater_than') : 'Greater Than', value: '>'};
        this.less = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_less_than') : 'Less Than', value: '<'};
        this.greater_equal = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_greater_equal') : 'Greater or Equal', value: '>='};
        this.less_equal = {title: window.structbxI18n ? window.structbxI18n.t('filters.op_less_equal') : 'Less or Equal', value: '<='};
        this.array = [this.like, this.equal, this.not_equal, this.greater, this.less, this.greater_equal, this.less_equal];
    }
}

export class FiltersController extends BaseController{
    constructor(onChangedCallback = () => {}) {
        super();
        this.onChanged = onChangedCallback;

        this.viewFilter = new ViewFilter;
        this.tableColumn = new TableColumn;

        this.notification.read = new Notification('WARNING', 5000, '#component_filters_read .notifications');
        this.notification.add = new Notification('WARNING', 5000, '#component_filters_read .notifications');
        this.notification.modify = new Notification('WARNING', 5000, '#component_filters_read .notifications');
        this.notification.delete = new Notification('WARNING', 5000, '#component_filters_read .notifications');
    }

    build(){

    }

    bindEvents(){
        // Show filter modal
        const show_filter_modal = (e) => {
            e.preventDefault();
            showModal('#component_filters_read');
        }
        dom.bind('.filters_read', 'click', e => show_filter_modal(e));

        dom.bind('#component_filters_read .add', 'click', e => {
            e.preventDefault();
            this.setupNewFilterElement("save");
        });

        dom.bind(document, 'click', '#component_filters_read .save', e => {
            e.preventDefault();
            this.add(e);
        });

        dom.bind(document, 'click', '#component_filters_read .modify', e => {
            e.preventDefault();
            this.modify(e);
        });

        dom.bind(document, 'click', '#component_filters_read .delete', e => {
            e.preventDefault();
            this.delete(e);
        });

        // Sort filters position in view
        if(this.sortable)
            this.sortable.destroy();

        this.sortable = createSortable('#component_filters_read .contents', {
            onUpdate: (info) => {
                this.modifyPosition(info);
            }
        });

        // Filter field change
        const changesNotSaved = (element) => {
            const modify_button = dom.qs('.modify', element);
            if(modify_button)
                modify_button.style.backgroundColor = '#bbb';
        }
        dom.bind(document, 'change', '#component_filters_read input[name=is_active]', e => {
            this.updateFilterCount();
            changesNotSaved(e.delegateTarget.parentElement.parentElement);
        });
        dom.bind(document, 'change', '#component_filters_read select[name=column]', e => {
            const filterElement = e.delegateTarget.closest('.input-group');
            this.updateFilterInputs(filterElement);
            changesNotSaved(e.delegateTarget.parentElement);
        });
        dom.bind(document, 'change', '#component_filters_read select[name=op]', e => {
            const filterElement = e.delegateTarget.closest('.input-group');
            const value_element = dom.qs('[name=value]', filterElement);
            let savedValue = undefined;
            if(value_element){
                if(value_element instanceof HTMLSelectElement && value_element.multiple)
                    savedValue = Array.from(value_element.selectedOptions).map(option => option.value).join(',');
                else
                    savedValue = value_element.value;
                if(value_element.hasAttribute('data-null-op'))
                    savedValue = undefined;
            }
            this.updateValueInput(filterElement, savedValue);
            changesNotSaved(e.delegateTarget.parentElement);
        });
        dom.bind(document, 'change', '#component_filters_read [name=value]', e => {
            changesNotSaved(e.delegateTarget.parentElement);
        });

    }

    getFilterElement(type = "modify")
    {
        let options = '';
        for(const option of new FilterType().array){
            options += `<option value="${option.value}">${option.title}</option>`;
        }
        const drag_title = window.structbxI18n ? window.structbxI18n.t('common.drag_to_reorder') : 'Drag to reorder';
        return dom.createFromHTML(`
            <div class="input-group mb-2">
                <a class="btn me-2"><i class="bi bi-grip-vertical" title="${drag_title}" aria-label="${drag_title}"></i></a>
                <div class="form-check d-flex align-items-center">
                    <input class="form-check-input" type="checkbox" name="is_active"/>
                </div>
                <select class="form-select" name="column" required></select>
                <select class="form-select" name="op" required>
                    ${options}
                </select>
                <input type="text" class="form-control" name="value" placeholder="${window.structbxI18n ? window.structbxI18n.t('filters.value_placeholder') : 'Value'}" required/>
                <button type="button" class="btn btn-sm btn-dark-shadow ${type}"><i class="bi bi-${type=="modify" ? "pencil" : "check-lg"}"></i></button>
                <button type="button" class="btn btn-sm btn-dark-shadow me-2 delete"><i class="bi bi-trash"></i></button>
            </div>
        `);
    }

    // Opens the filters panel with a brand new row already bound to the column
    // chosen in the header menu, so the user only picks operator and value.
    openWithColumn(column_identifier)
    {
        const button = dom.qs('#filters_button');
        if(button && window.bootstrap && window.bootstrap.Dropdown)
            window.bootstrap.Dropdown.getOrCreateInstance(button).show();

        this.setupNewFilterElement("save", undefined, column_identifier);
    }

    // `preselected_column` selects the column of a new (unsaved) row. The options
    // are rendered asynchronously, so the selection happens after they exist.
    setupNewFilterElement(type="modify", filter_row = undefined, preselected_column = undefined)
    {
        let filter = this.getFilterElement(type)
        let savedValue = filter_row ? filter_row.value : undefined;
        let savedOp = filter_row ? filter_row.op : undefined;

        this.tableColumn.read(this.getTableIdentifier(), this.getViewIdentifier()).then((response_data) => {

            const column_select = dom.qs('select[name=column]', filter);
            for(let column of response_data.body.data){
                const option = dom.createFromHTML(`<option value="${column.identifier}">${column.name}</option>`);
                option.setAttribute('data-column-type', column.column_type);
                if(column.link_to){
                    option.setAttribute('data-link-to', column.link_to);
                }
                if(column.options){
                    option.setAttribute('data-options', column.options);
                }
                column_select.append(option);
            }

            if(filter_row){
                if(filter_row.identifier != undefined){
                    filter.setAttribute('filter-identifier', filter_row.identifier);
                }
                if(filter_row.id_column != undefined){
                    column_select.value = filter_row.id_column;
                }
                if(filter_row.is_active != undefined){
                    dom.qs('input[name=is_active]', filter).checked = filter_row.is_active == 0 ? false : true;
                }
            }

            // The column chosen in the header menu arrives preselected, so the
            // new row starts with its operators and value input already built.
            if(preselected_column != undefined && !filter_row)
                column_select.value = preselected_column;

            dom.appendHTML('#component_filters_read .contents', filter);

            if(column_select.value){
                this.updateFilterInputs(filter, savedValue, savedOp);
            }
        });
    }

    updateFilterInputs(filterElement, savedValue = undefined, savedOp = undefined)
    {
        this.updateOperators(filterElement, savedOp);
        this.updateValueInput(filterElement, savedValue);
    }

    updateOperators(filterElement, savedOp = undefined)
    {
        const columnSelect = dom.qs('select[name=column]', filterElement);
        const opSelect = dom.qs('select[name=op]', filterElement);
        if(!columnSelect || !opSelect)
            return;

        const selectedOp = savedOp !== undefined ? savedOp : opSelect.value;
        const columnIdentifier = columnSelect.value;

        if(!columnIdentifier){
            return;
        }

        const selectedOption = columnSelect.selectedOptions[0];
        const columnType = selectedOption ? selectedOption.getAttribute('data-column-type') : null;

        if(!columnType){
            return;
        }

        const validOps = OPERATORS_BY_TYPE[columnType] || OPERATORS_BY_TYPE.text;

        opSelect.replaceChildren();
        for(const op of validOps){
            const label = OPERATOR_LABELS[op] || op;
            opSelect.insertAdjacentHTML('beforeend', `<option value="${op}">${label}</option>`);
        }

        if(validOps.includes(selectedOp)){
            opSelect.value = selectedOp;
        }
    }

    updateValueInput(filterElement, savedValue = undefined)
    {
        const columnSelect = dom.qs('select[name=column]', filterElement);
        const columnIdentifier = columnSelect ? columnSelect.value : '';

        if(!columnIdentifier){
            return;
        }

        const selectedOption = columnSelect.selectedOptions[0];
        const columnType = selectedOption ? selectedOption.getAttribute('data-column-type') : null;
        const linkTo = selectedOption ? selectedOption.getAttribute('data-link-to') : null;
        const options = selectedOption ? selectedOption.getAttribute('data-options') : null;
        const opSelect = dom.qs('select[name=op]', filterElement);
        const op = opSelect ? opSelect.value : undefined;
        const isMulti = (op === 'IN' || op === 'NOT IN');
        const isNullOp = (op === 'IS NULL' || op === 'IS NOT NULL');
        const isRestore = savedValue !== undefined;
        const currentValue = isRestore ? savedValue : '';

        let newInput;

        if(isNullOp){
            newInput = dom.createFromHTML(`<input type="hidden" name="value" value="NULL" data-null-op="1"/>`);
        }
        else if(isMulti && columnType === ColumnType.Selection && linkTo){
            newInput = dom.createFromHTML(`<select multiple class="form-select" name="value"></select>`);
            this.loadSelectionOptions(linkTo, newInput, isRestore ? currentValue : undefined);
        }
        else if(isMulti){
            newInput = dom.createFromHTML(`<input type="text" class="form-control" name="value" placeholder="${window.structbxI18n ? window.structbxI18n.t('filters.value_placeholder_multi') : 'Values separated by commas'}" required/>`);
        }
        else if(columnType === ColumnType.SimpleSelection){
            // The values of a simple selection are declared by the column, so
            // the filter offers exactly those labels.
            const labels = String(options || '')
                .split('\n')
                .map(label => label.trim())
                .filter(label => label !== '');
            let options_html = `<option value="">${window.structbxI18n ? window.structbxI18n.t('base.none_option') : '-- None --'}</option>`;
            for(const label of labels)
                options_html += `<option value="${escapeHTML(label)}">${escapeHTML(label)}</option>`;
            newInput = dom.createFromHTML(`<select class="form-select" name="value" required>${options_html}</select>`);
            if(isRestore && currentValue)
                newInput.value = currentValue;
        }
        else if(columnType === ColumnType.Selection && linkTo){
            newInput = dom.createFromHTML(`<select class="form-select" name="value" required><option value="">${window.structbxI18n ? window.structbxI18n.t('base.none_option') : '-- None --'}</option></select>`);
            this.loadSelectionOptions(linkTo, newInput, isRestore ? currentValue : undefined);
        }
        else if(columnType === ColumnType.IntNumber){
            newInput = dom.createFromHTML(`<input type="number" step="1" class="form-control" name="value" placeholder="${window.structbxI18n ? window.structbxI18n.t('filters.value_placeholder') : 'Value'}" required/>`);
        }
        else if(columnType === ColumnType.DecimalNumber){
            newInput = dom.createFromHTML(`<input type="number" step="any" class="form-control" name="value" placeholder="${window.structbxI18n ? window.structbxI18n.t('filters.value_placeholder') : 'Value'}" required/>`);
        }
        else if(columnType === ColumnType.Date){
            newInput = dom.createFromHTML(`<input type="date" class="form-control" name="value" required/>`);
        }
        else if(columnType === ColumnType.Time){
            newInput = dom.createFromHTML(`<input type="time" class="form-control" name="value" required/>`);
        }
        else if(columnType === ColumnType.CreatedDate || columnType === ColumnType.UpdatedDate || columnType === ColumnType.Timestamp){
            newInput = dom.createFromHTML(`<input type="datetime-local" class="form-control" name="value" required/>`);
        }
        else {
            newInput = dom.createFromHTML(`<input type="text" class="form-control" name="value" placeholder="${window.structbxI18n ? window.structbxI18n.t('filters.value_placeholder') : 'Value'}" required/>`);
        }

        const value_input = dom.qs('[name=value]', filterElement);
        if(value_input)
            value_input.replaceWith(newInput);

        if(isRestore && currentValue && !isMulti && columnType !== 'selection'){
            const restored_input = dom.qs('[name=value]', filterElement);
            if(restored_input)
                restored_input.value = currentValue;
        }
    }

    updateFilterCount()
    {
        const count = dom.qsa('#component_filters_read .contents input[name=is_active]:checked').length;
        const badge = dom.qs('#filters_count');
        if(!badge) return;
        badge.textContent = count || '';
        badge.classList.toggle('d-none', count === 0);
    }

    loadSelectionOptions(linkTo, select, selectedValue)
    {
        this.table_data.readToLinkSelectionOptions(linkTo).then((response_data) => {
            if(response_data.body && response_data.body.data){
                for(let row of response_data.body.data){
                    const colId = response_data.body.columns[0];
                    const colName = response_data.body.columns[1];
                    let label = row[colName];
                    if(row._structbx_column_colorHeader){
                        label = Tools.headerRowColor(row._structbx_column_colorHeader, label);
                    }
                    select.insertAdjacentHTML('beforeend', `<option value="${row[colId]}">${label}</option>`);
                }
            }
            if(selectedValue){
                if(select.multiple){
                    const values = String(selectedValue).split(',').map(s => s.trim());
                    for(const option of select.options)
                        option.selected = values.includes(option.value);
                }
                else{
                    select.value = selectedValue;
                }
            }
        });
    }

    read(){
        // Wait animation
        let wait = new ElementState('#component_filters_read .notifications', false, 'block', new WaitAnimation().for_block);

        // Request. The promise is returned so the caller can wait for the list
        // before rebuilding the grid.
        return this.viewFilter.readAll(this.getTableIdentifier(), this.getViewIdentifier()).then((response_data) =>
        {
            // Clean
            wait.Off_();
            dom.setHTML('#component_filters_read .notifications', '');
            dom.setHTML('#component_filters_read .contents', '');

            // Manage response
            const result = new ResponseManager(response_data, '#component_filters_read .notifications', 'target.filters_read');
            if(!result.Verify_())
                return;

            // Handle zero results
            if(response_data.body.data.length < 1){
                const badge = dom.qs('#filters_count');
                if(badge){
                    badge.textContent = '';
                    badge.classList.add('d-none');
                }
                dom.setHTML('#component_filters_read .contents', `<span class="text-muted p-2">${window.structbxI18n ? window.structbxI18n.t('filters.no_filters') : 'No filters.'}</span>`);
                return;
            }

            // Results elements creator
            wait.Off_();
            dom.setHTML('#component_filters_read .notifications', '');

            for(const filter of response_data.body.data){
                this.setupNewFilterElement("modify", filter);
            }
            const activeCount = response_data.body.data.filter(f => f.is_active == 1).length;
            const badge = dom.qs('#filters_count');
            if(badge){
                badge.textContent = activeCount || '';
                badge.classList.toggle('d-none', activeCount === 0);
            }
        });
    }

    add(e){
        // Wait animation
        let wait = new ElementState(
            e.delegateTarget
            , true, 'button', new WaitAnimation().for_button
        );

        // Clean notifications
        dom.setHTML('#component_filters_read .notifications', '');

        const parent = e.delegateTarget.parentElement;
        const column_identifier = dom.qs('select[name=column]', parent)?.value;
        const op = dom.qs('select[name=op]', parent)?.value;
        const value_element = dom.qs('[name=value]', parent);
        let value;
        if(value_element instanceof HTMLSelectElement && value_element.multiple)
            value = Array.from(value_element.selectedOptions).map(option => option.value).join(',');
        else
            value = value_element ? value_element.value : undefined;
        const is_active = dom.qs('input[name=is_active]', parent)?.checked;

        // Validate inputs
        if (column_identifier === "" || op === "" || value === ""){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('filters.all_fields_required') : 'All filter fields are required.');
            return;
        }
        
        // Request
        this.viewFilter.add(this.getTableIdentifier(), this.getViewIdentifier(), column_identifier, op, value, is_active).
        then((response_data) => {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_filters_read .notifications', 'target.filters_add');
            if(!result.Verify_())
                return;

            e.target.classList.remove('save');
            e.target.classList.add('modify');
            setIcon(dom.qs('i', e.target), 'edit');

            parent.setAttribute('filter-identifier', response_data.body.message);
            this.updateFilterCount();
            this.onChanged();
        });
    }

    modify(e){
        // Clean notifications
        dom.setHTML('#component_filters_read .notifications', '');

        // Get filter identifier from the parent element
        const filter_element = e.delegateTarget.parentElement;
        const filter_identifier = filter_element.getAttribute('filter-identifier');
        if(filter_identifier == undefined){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('filters.identifier_not_found') : 'Filter identifier not found.');
            return;
        }

        // Get current values from the filter element
        const column_identifier = dom.qs('select[name=column]', filter_element)?.value;
        const op = dom.qs('select[name=op]', filter_element)?.value;
        const value_element = dom.qs('[name=value]', filter_element);
        let value;
        if(value_element instanceof HTMLSelectElement && value_element.multiple)
            value = Array.from(value_element.selectedOptions).map(option => option.value).join(',');
        else
            value = value_element ? value_element.value : undefined;
        const is_active = dom.qs('input[name=is_active]', filter_element)?.checked;

        // Validate inputs
        if (column_identifier === "" || op === "" || value === ""){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('filters.all_fields_required') : 'All filter fields are required.');
            return;
        }
        
        this.viewFilter.modify(filter_identifier, this.getTableIdentifier(), this.getViewIdentifier(), column_identifier, op, value, is_active)
        .then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_filters_read .notifications', 'target.filters_modify');
            if(!result.Verify_())
                return;

            const modify_button = dom.qs('.modify', filter_element);
            if(modify_button)
                modify_button.style.backgroundColor = '#fff';
            this.updateFilterCount();
            this.onChanged();
        });
    }

    modifyPosition({ item, previous, next }){
        let filter_identifier = item.getAttribute('filter-identifier');
        let filterPrev = previous ? previous.getAttribute('filter-identifier') : undefined;
        let filterNext = next ? next.getAttribute('filter-identifier') : undefined;

        // Request
        this.viewFilter.modifyPosition(filter_identifier, this.getViewIdentifier(), filterPrev, filterNext).then((response_data) =>{
            // Manage response
            const result = new ResponseManager(response_data, '#notifications', 'target.filters_position_modify');
            if(!result.Verify_()){
                this.read();
                return;
            }
            this.onChanged();
        });
    }

    delete(e){
        // Clean notifications
        dom.setHTML('#component_filters_read .notifications', '');

        // Get filter identifier from the parent element
        const filter_element = e.delegateTarget.parentElement;
        const filter_identifier = filter_element.getAttribute('filter-identifier');
        if(filter_identifier == undefined){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('filters.identifier_not_found') : 'Filter identifier not found.');
            return;
        }

        // Request
        this.viewFilter.delete(filter_identifier, this.getViewIdentifier()).then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_filters_read .notifications', 'target.filters_modify');
            if(!result.Verify_())
                return;

            filter_element.remove();
            this.updateFilterCount();
            this.onChanged();
        });
    }
}
