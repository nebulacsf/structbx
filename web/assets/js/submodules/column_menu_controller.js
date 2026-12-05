import { BaseController } from '../modules/base_controller.js';
import { ResponseManager } from '../classes/response_manager.js';

import { TableColumn } from '../models/TableColumn.js';
import { ViewSort } from '../models/ViewSort.js';
import { Notification } from '../core/notification.js';
import * as dom from '../core/dom.js';

// The menu is a single panel declared in the page, not one dropdown per cell:
// #component_data_read .dynamic-table-wrapper clips its content, so anything
// rendered inside a header cell would be cut. The panel is position:fixed and
// is placed from the trigger's client rect.
const MENU = '#component_column_menu';
const TRIGGER = '#component_data_read .header-menu-toggle';

export class ColumnMenuController extends BaseController {
    constructor(callbacks = {}) {
        super();

        this.onEdit = callbacks.onEdit || (() => {});
        this.onFilter = callbacks.onFilter || (() => {});
        this.onColumnsChanged = callbacks.onColumnsChanged || (() => {});
        this.onSortsChanged = callbacks.onSortsChanged || (() => {});

        this.tableColumn = new TableColumn;
        this.viewSort = new ViewSort;

        // Column the menu is currently open for. It is captured when an action
        // runs, because the panel is shared and the next open replaces it.
        this.column_identifier = '';
        this.is_display = false;

        this.trigger_ = null;
        this.sorts_ = [];
    }

    build(){

    }

    bindEvents(){
        dom.bind(document, 'click', TRIGGER, (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._toggleMenu_(e.delegateTarget);
        });

        // Clicks inside the panel act on it and must not reach the handler that
        // closes the menu on any other click.
        dom.on(MENU, 'click', (e) => {
            e.stopPropagation();
            const item = e.target instanceof Element ? e.target.closest('[data-action]') : null;
            if(!item)
                return;
            e.preventDefault();
            this._runAction_(item.getAttribute('data-action'));
        });

        dom.on(document, 'click', (e) => {
            const origin = e.target instanceof Element ? e.target : null;
            if(origin && (origin.closest(MENU) || origin.closest(TRIGGER)))
                return;
            this._closeMenu_();
        });

        dom.on(document, 'keydown', (e) => {
            if(e.key !== 'Escape' || !this._isOpen_())
                return;
            const previous = this.trigger_;
            this._closeMenu_();
            if(previous && previous.isConnected)
                previous.focus();
        });

        // A fixed panel cannot follow the grid, so scrolling it closes the menu.
        dom.on('#component_data_read .dynamic-table-wrapper', 'scroll', () => this._closeMenu_());
        window.addEventListener('resize', () => this._closeMenu_());
    }

    // ── Panel ───────────────────────────────────────────────────────────────

    _isOpen_(){
        const panel = dom.qs(MENU);
        return panel ? !panel.hidden : false;
    }

    _toggleMenu_(button){
        if(this._isOpen_() && this.trigger_ === button){
            this._closeMenu_();
            return;
        }

        this._openMenu_(button);
    }

    _openMenu_(button){
        const panel = dom.qs(MENU);
        if(!panel || !button)
            return;

        const column_identifier = button.getAttribute('data-column-identifier') || '';
        if(!column_identifier){
            new Notification('WARNING').Show_(this._t_('table.column_menu_missing_column', 'Column not found.'));
            return;
        }

        this.trigger_ = button;
        this.column_identifier = column_identifier;
        this.is_display = button.getAttribute('data-column-is-display') === '1';

        dom.setHTML(`${MENU} .contents`, this._menuMarkup_());
        panel.hidden = false;
        this._positionPanel_(button);
        button.setAttribute('aria-expanded', 'true');

        dom.qs(`${MENU} [data-action="edit"]`)?.focus({preventScroll: true});
        this._loadSorts_(column_identifier).then((sorts) => {
            this.sorts_ = sorts;
            if(this._isOpen_())
                this._markSorts_();
        });
    }

    _closeMenu_(){
        const panel = dom.qs(MENU);
        if(panel && !panel.hidden){
            panel.hidden = true;
            dom.empty(`${MENU} .contents`);
        }

        if(this.trigger_)
            this.trigger_.setAttribute('aria-expanded', 'false');

        this.trigger_ = null;
    }

    // Places the panel below the trigger and flips it above when there is no
    // room, so it never leaves the viewport.
    _positionPanel_(button){
        const panel = dom.qs(MENU);
        if(!panel || !button)
            return;

        const rect = button.getBoundingClientRect();
        const margin = 8;
        const width = panel.offsetWidth;
        const height = panel.offsetHeight;

        let left = rect.left;
        if(left + width > window.innerWidth - margin)
            left = window.innerWidth - margin - width;
        if(left < margin)
            left = margin;

        let top = rect.bottom + 4;
        if(top + height > window.innerHeight - margin)
            top = rect.top - height - 4;
        if(top < margin)
            top = margin;

        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
    }

    _menuMarkup_(){
        const item = (action, icon, label, role_name = 'menuitem') => {
            const checked = role_name === 'menuitemcheckbox' ? ' aria-checked="false"' : '';
            return `
            <button type="button" class="column-menu-item" role="${role_name}" data-action="${action}"${checked}>
                <i class="bi ${icon}" aria-hidden="true"></i>
                <span class="column-menu-label">${label}</span>
                <i class="bi bi-check2 column-menu-check d-none" aria-hidden="true"></i>
            </button>`;
        };

        const divider = '<div class="column-menu-divider" role="separator"></div>';

        const display_label = this.is_display
            ? this._t_('table.column_menu_display_unset', 'Remove display column')
            : this._t_('table.column_menu_display_set', 'Set as display column');
        const display_icon = this.is_display ? 'bi-star' : 'bi-star-fill';

        return [
            item('edit', 'bi-pencil', this._t_('table.column_menu_edit', 'Edit column'))
            ,item('filter', 'bi-funnel', this._t_('table.column_menu_filter', 'Filter'))
            ,divider
            ,item('sort-asc', 'bi-sort-down-alt', this._t_('table.column_menu_sort_asc', 'Sort ascending'), 'menuitemcheckbox')
            ,item('sort-desc', 'bi-sort-down', this._t_('table.column_menu_sort_desc', 'Sort descending'), 'menuitemcheckbox')
            ,divider
            ,item('hide', 'bi-eye-slash', this._t_('table.column_menu_hide', 'Hide column'))
            ,item('display', display_icon, display_label)
        ].join('');
    }

    _markSorts_(){
        for(const button of dom.qsa(`${MENU} [data-action^="sort-"]`)){
            const direction = button.getAttribute('data-action') === 'sort-asc' ? 'ASC' : 'DESC';
            const active = this.sorts_.some(sort =>
                String(sort.sort).toUpperCase() === direction && sort.is_active != 0);

            button.classList.toggle('is-active', active);
            button.setAttribute('aria-checked', active ? 'true' : 'false');
            const check = button.querySelector('.column-menu-check');
            if(check)
                check.classList.toggle('d-none', !active);
        }
    }

    // ── Actions ─────────────────────────────────────────────────────────────

    _runAction_(action){
        const column_identifier = this.column_identifier;
        const is_display = this.is_display;

        this._closeMenu_();

        if(!column_identifier)
            return;

        if(action === 'edit')
            this.openEdit(column_identifier);
        else if(action === 'filter')
            this.openFilter(column_identifier);
        else if(action === 'sort-asc')
            this.toggleSort(column_identifier, 'ASC');
        else if(action === 'sort-desc')
            this.toggleSort(column_identifier, 'DESC');
        else if(action === 'hide')
            this.hideColumn(column_identifier);
        else if(action === 'display')
            this.setDisplayColumn(column_identifier, is_display);
    }

    openEdit(column_identifier){
        this.onEdit(column_identifier);
    }

    openFilter(column_identifier){
        this.onFilter(column_identifier);
    }

    // Hides the column in the current view. Only the header and the body must be
    // rebuilt afterwards, which is what onColumnsChanged() already does.
    async hideColumn(column_identifier){
        const response = await this.tableColumn.modifyVisible(
            column_identifier, this.getViewIdentifier(), 0);

        const result = new ResponseManager(response, '#notifications', 'target.columns_visibility_modify');
        if(!result.Verify_())
            return;

        new Notification('SUCCESS').Show_(this._t_('table.column_hidden', 'Column hidden.'));
        this.onColumnsChanged();
    }

    // Sets (or clears, when the column already is the display column) the
    // display column of the table. tables/modify replaces the whole row, so the
    // current values are read first.
    async setDisplayColumn(column_identifier, is_display){
        const table_identifier = this.getTableIdentifier();

        const table_response = await this.table.read(table_identifier);
        const row = table_response.body && table_response.body.data ? table_response.body.data[0] : null;

        if(!row){
            new Notification('ERROR').Show_(this._t_('base.table_identifier_not_found', 'Table identifier not found.'));
            return;
        }

        const response = await this.table.modify(
            table_identifier
            ,row.name
            ,row.public_form
            ,row.description || ''
            ,is_display ? '' : column_identifier
            ,row.state
            ,row.date_format
        );

        const result = new ResponseManager(response, '#notifications', 'target.table_edit');
        if(!result.Verify_())
            return;

        new Notification('SUCCESS').Show_(
            this._t_('table.column_display_updated', 'Display column updated.'));
        this.onColumnsChanged();
    }

    // Sorts the view by the column. Clicking the direction that is already
    // applied removes the sort.
    async toggleSort(column_identifier, direction){
        const table_identifier = this.getTableIdentifier();
        const view_identifier = this.getViewIdentifier();
        const sorts = await this._loadSorts_(column_identifier);
        const current = sorts.find(sort => String(sort.id_column) === String(column_identifier));
        const same_direction = current && String(current.sort).toUpperCase() === direction;

        let response;
        let message_key;
        let fallback;

        if(current && same_direction && current.is_active != 0){
            response = await this.viewSort.delete(current.identifier, view_identifier);
            message_key = 'table.sort_removed';
            fallback = 'Sort removed.';
        }
        else if(current){
            response = await this.viewSort.modify(
                current.identifier, table_identifier, view_identifier, column_identifier, direction, 1);
            message_key = 'table.sort_applied';
            fallback = 'Sort applied.';
        }
        else{
            response = await this.viewSort.add(table_identifier, view_identifier, column_identifier, direction, 1);
            message_key = 'table.sort_applied';
            fallback = 'Sort applied.';
        }

        const result = new ResponseManager(response, '#notifications', 'target.sorts_modify');
        if(!result.Verify_())
            return;

        new Notification('SUCCESS').Show_(this._t_(message_key, fallback));
        this.onSortsChanged();
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    // Sorts of one column in the current view. It is read on every open and on
    // every sort action instead of keeping a mirror in memory, so the menu never
    // shows a direction the view no longer has.
    async _loadSorts_(column_identifier){
        const response = await this.viewSort.readAll(this.getTableIdentifier(), this.getViewIdentifier());

        const result = new ResponseManager(response, '', 'target.sorts_read');
        if(!result.Verify_())
            return [];

        const rows = (response.body && response.body.data) || [];
        return rows.filter(row => String(row.id_column) === String(column_identifier));
    }

    _t_(key, fallback){
        const i18n = window.structbxI18n;
        return i18n ? i18n.t(key) : fallback;
    }
}
