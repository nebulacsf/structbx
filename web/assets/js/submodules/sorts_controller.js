import { BaseController } from '../modules/base_controller.js';
import * as Tools from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { I18n } from '../i18n/i18n.js';

import { ViewSort } from '../models/ViewSort.js';
import { TableColumn } from '../models/TableColumn.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { createSortable } from '../core/sortable.js';
import * as dom from '../core/dom.js';
import { setIcon } from '../core/icons.js';
import { showModal } from '../core/modal.js';

export class SortType
{
    constructor()
    {
        this.ASC = {title: 'ASC', value: 'ASC'};
        this.DESC = {title: 'DESC', value: 'DESC'};
        this.array = [this.ASC, this.DESC];
    }
}

export class SortsController extends BaseController{
    constructor(onChangedCallback = () => {}) {
        super();
        this.onChanged = onChangedCallback;

        this.viewSort = new ViewSort;
        this.tableColumn = new TableColumn;

        this.notification.read = new Notification('WARNING', 5000, '#component_sorts_read .notifications');
        this.notification.add = new Notification('WARNING', 5000, '#component_sorts_read .notifications');
        this.notification.modify = new Notification('WARNING', 5000, '#component_sorts_read .notifications');
        this.notification.delete = new Notification('WARNING', 5000, '#component_sorts_read .notifications');
    }

    build(){

    }

    bindEvents(){
        // Show sort modal
        const show_modal = (e) => {
            e.preventDefault();
            showModal('#component_sorts_read');
        }
        dom.bind('.sorts_read', 'click', e => show_modal(e));

        dom.bind('#component_sorts_read .add', 'click', e => {
            e.preventDefault();
            this.setupNewSortElement("save");
        });

        dom.bind(document, 'click', '#component_sorts_read .save', e => {
            e.preventDefault();
            this.add(e);
        });

        dom.bind(document, 'click', '#component_sorts_read .modify', e => {
            e.preventDefault();
            this.modify(e);
        });

        dom.bind(document, 'click', '#component_sorts_read .delete', e => {
            e.preventDefault();
            this.delete(e);
        });

        // Sort sorts position in view
        if(this.sortable)
            this.sortable.destroy();

        this.sortable = createSortable('#component_sorts_read .contents', {
            onUpdate: (info) => {
                this.modifyPosition(info);
            }
        });

        // Sort field change
        const changesNotSaved = (element) => {
            const modify_button = dom.qs('.modify', element);
            if(modify_button)
                modify_button.style.backgroundColor = '#bbb';
        }
        dom.bind(document, 'change', '#component_sorts_read input[name=is_active]', e => {
            this.updateSortCount();
            changesNotSaved(e.delegateTarget.parentElement.parentElement);
        });
        dom.bind(document, 'change', '#component_sorts_read select[name=column]', e => {
            changesNotSaved(e.delegateTarget.parentElement);
        });
        dom.bind(document, 'change', '#component_sorts_read select[name=sort]', e => {
            changesNotSaved(e.delegateTarget.parentElement);
        });

    }

    getSortElement(type = "modify")
    {
        let options = '';
        for(const option of new SortType().array){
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
                <select class="form-select" name="sort" required>
                    ${options}
                </select>
                <button type="button" class="btn btn-sm btn-dark-shadow ${type}"><i class="bi bi-${type=="modify" ? "pencil" : "check-lg"}"></i></button>
                <button type="button" class="btn btn-sm btn-dark-shadow me-2 delete"><i class="bi bi-trash"></i></button>
            </div>
        `);
    }

    setupNewSortElement(type="modify", sort_row = undefined)
    {
        // Create sort
        let sort = this.getSortElement(type)

        // Setup row 'columns'
        this.tableColumn.read(this.getTableIdentifier(), this.getViewIdentifier()).then((response_data) => {

            const column_select = dom.qs('select[name=column]', sort);
            for(let column of response_data.body.data){
                column_select.append(dom.createFromHTML(`<option value="${column.identifier}">${column.name}</option>`))
            }
            if(sort_row){
                if(sort_row.identifier != undefined){
                    sort.setAttribute('sort-identifier', sort_row.identifier);
                }
                if(sort_row.id_column != undefined){
                    column_select.value = sort_row.id_column;
                }
                // Legacy setters kept from the original implementation: sorts render
                // neither select[name=op] nor input[name=value], both stay as no-ops.
                if(sort_row.op != undefined){
                    const op_select = dom.qs('select[name=op]', sort);
                    if(op_select)
                        op_select.value = sort_row.op;
                }
                if(sort_row.value != undefined){
                    const value_input = dom.qs('input[name=value]', sort);
                    if(value_input)
                        value_input.value = sort_row.value;
                }
                if(sort_row.is_active != undefined){
                    dom.qs('input[name=is_active]', sort).checked = sort_row.is_active == 0 ? false : true;
                }
            }

            // Add sort
            dom.appendHTML('#component_sorts_read .contents', sort);
        });
    }

    updateSortCount()
    {
        const count = dom.qsa('#component_sorts_read .contents input[name=is_active]:checked').length;
        const badge = dom.qs('#sorts_count');
        if(!badge) return;
        badge.textContent = count || '';
        badge.classList.toggle('d-none', count === 0);
    }

    read(){
        // Wait animation
        let wait = new ElementState('#component_sorts_read .notifications', false, 'block', new WaitAnimation().for_block);

        // Request. The promise is returned so the caller can wait for the list
        // before rebuilding the grid.
        return this.viewSort.readAll(this.getTableIdentifier(), this.getViewIdentifier()).then((response_data) =>
        {
            // Clean
            wait.Off_();
            dom.setHTML('#component_sorts_read .notifications', '');
            dom.setHTML('#component_sorts_read .contents', '');

            // Manage response
            const result = new ResponseManager(response_data, '#component_sorts_read .notifications', 'target.sorts_read');
            if(!result.Verify_())
                return;

            // Handle zero results
            if(response_data.body.data.length < 1){
                const badge = dom.qs('#sorts_count');
                if(badge){
                    badge.textContent = '';
                    badge.classList.add('d-none');
                }
                dom.setHTML('#component_sorts_read .contents', `<span class="text-muted p-2">${window.structbxI18n ? window.structbxI18n.t('sorts.no_sorts') : 'No sorts.'}</span>`);
                return;
            }

            // Results elements creator
            wait.Off_();
            dom.setHTML('#component_sorts_read .notifications', '');

            for(const sort of response_data.body.data){
                this.setupNewSortElement("modify", sort);
            }
            const activeCount = response_data.body.data.filter(s => s.is_active == 1).length;
            const badge = dom.qs('#sorts_count');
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
        dom.setHTML('#component_sorts_read .notifications', '');

        const parent = e.delegateTarget.parentElement;
        const column_identifier = dom.qs('select[name=column]', parent)?.value;
        const sort = dom.qs('select[name=sort]', parent)?.value;
        const is_active = dom.qs('input[name=is_active]', parent)?.checked;

        // Validate inputs
        if (column_identifier === "" || sort === ""){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.all_fields_required') : 'All sort fields are required.');
            wait.Off_();
            return;
        }
        
        // Validate sort value (ASC or DESC)
        if (sort !== 'ASC' && sort !== 'DESC'){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.invalid_type') : 'Sort type must be ASC or DESC.');
            wait.Off_();
            return;
        }
        
        // Request
        this.viewSort.add(this.getTableIdentifier(), this.getViewIdentifier(), column_identifier, sort, is_active).
        then((response_data) => {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_sorts_read .notifications', 'target.sorts_add');
            if(!result.Verify_())
                return;
            
            e.target.classList.remove('save');
            e.target.classList.add('modify');
            setIcon(dom.qs('i', e.target), 'edit');

            parent.setAttribute('sort-identifier', response_data.body.message);
            this.updateSortCount();
            this.onChanged();
        });
    }

    modify(e){
        // Clean notifications
        dom.setHTML('#component_sorts_read .notifications', '');

        // Get sort identifier from the parent element
        const sort_element = e.delegateTarget.parentElement;
        const sort_identifier = sort_element.getAttribute('sort-identifier');
        if(sort_identifier === undefined || sort_identifier === null){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.identifier_not_found') : 'Sort identifier not found.');
            return;
        }

        // Get current values from the sort element
        const column_identifier = dom.qs('select[name=column]', sort_element)?.value;
        const sort = dom.qs('select[name=sort]', sort_element)?.value;
        const is_active = dom.qs('input[name=is_active]', sort_element)?.checked;

        // Validate inputs
        if (column_identifier === "" || sort === ""){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.all_fields_required') : 'All sort fields are required.');
            return;
        }
        
        // Validate sort value (ASC or DESC)
        if (sort !== 'ASC' && sort !== 'DESC'){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.invalid_type') : 'Sort type must be ASC or DESC.');
            return;
        }
        
        this.viewSort.modify(sort_identifier, this.getTableIdentifier(), this.getViewIdentifier(), column_identifier, sort, is_active)
        .then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_sorts_read .notifications', 'target.sorts_modify');
            if(!result.Verify_())
                return;

            const modify_button = dom.qs('.modify', sort_element);
            if(modify_button)
                modify_button.style.backgroundColor = '#fff';
            this.updateSortCount();
            this.onChanged();
        });
    }

    modifyPosition({ item, previous, next }){
        let sort_identifier = item.getAttribute('sort-identifier');
        let sortPrev = previous ? previous.getAttribute('sort-identifier') : undefined;
        let sortNext = next ? next.getAttribute('sort-identifier') : undefined;

        // Request
        this.viewSort.modifyPosition(sort_identifier, this.getViewIdentifier(), sortPrev, sortNext).then((response_data) =>{
            // Manage response
            const result = new ResponseManager(response_data, '#notifications', 'target.sorts_position_modify');
            if(!result.Verify_()){
                this.read();
                return;
            }
            this.onChanged();
        });
    }

    modifyVisible(e){
        // Clean notifications
        dom.setHTML('#component_sorts_read .notifications', '');

        // Get sort identifier from the parent element
        const sort_element = e.delegateTarget.parentElement;
        const sort_identifier = sort_element.getAttribute('sort-identifier');
        if(sort_identifier === undefined || sort_identifier === null){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.identifier_not_found') : 'Sort identifier not found.');
            return;
        }

        // Get current is_active value
        const is_active = e.delegateTarget.checked;

        this.viewSort.modifyVisible(sort_identifier, this.getViewIdentifier(), is_active)
        .then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_sorts_read .notifications', 'target.sorts_visibility_modify');
            if(!result.Verify_())
                return;
            this.updateSortCount();
            this.onChanged();
        });
    }

    delete(e){
        // Clean notifications
        dom.setHTML('#component_sorts_read .notifications', '');

        // Get sort identifier from the parent element
        const sort_element = e.delegateTarget.parentElement;
        const sort_identifier = sort_element.getAttribute('sort-identifier');
        if(sort_identifier === undefined || sort_identifier === null){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('sorts.identifier_not_found') : 'Sort identifier not found.');
            return;
        }

        // Request
        this.viewSort.delete(sort_identifier, this.getViewIdentifier()).then((response_data) => {
            // Manage response
            const result = new ResponseManager(response_data, '#component_sorts_read .notifications', 'target.sorts_delete');
            if(!result.Verify_())
                return;

            sort_element.remove();
            this.updateSortCount();
            this.onChanged();
        });
    }
}
