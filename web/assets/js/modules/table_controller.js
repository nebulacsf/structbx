import { BaseController } from './base_controller.js';
import * as Tools from '../classes/tools.js';
import { ResponseManager } from '../classes/response_manager.js';
import { I18n } from '../i18n/i18n.js';

import { Session } from '../models/Session.js';

import { ViewsController } from '../submodules/views_controller.js';
import { TableSettingsController } from '../submodules/table_settings_controller.js';
import { DataImportController } from '../submodules/data_import_controller.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import * as dom from '../core/dom.js';
import { showModal } from '../core/modal.js';
import { initShell } from '../core/shell.js';

export class TableController extends BaseController {
    constructor() {
        super();
        this.session = new Session;

        this.views_controller = new ViewsController;
        this.table_settings_controller = new TableSettingsController(() => {
            // Date format is table-wide; when it changes, the grid must reload
            // with the new preference applied (#170).
            this.views_controller.refreshData();
        });
        // An import that creates columns changes the table schema, so the grid
        // header and the columns list must be rebuilt, not only the rows.
        this.data_import_controller = new DataImportController(() => {
            this.views_controller.refreshAll();
        });
    }

    build(){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        super.verifySession().then((result) => {
            if(!result){
                new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
                window.location.href = "/login/";
                return;
            }
        });

        initShell();

        // Everything that paints waits for the boot sequence: the sidebar list
        // is filtered with the permissions already known and the grid is only
        // requested once the view has been resolved.
        super.start_().then(() => {
            this.readCurrentTableInfo().then(() => {
                this.views_controller.read();
            });
            this.readSidebarTables();

            this.table_settings_controller.readSettings();
            this.table_settings_controller.readPermissions();

            wait.Off_();
        }).catch(() => wait.Off());
    }

    // The open table belongs to the previous database, so it does not exist in
    // the new one and there is no view to repaint in place: the page navigates
    // to the start page, which reads everything again for the new database.
    onDatabaseChanged_(){
        new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
        window.location.href = '/';
    }

    bindEvents() {
        super.bindEvents();
        this.views_controller.bindEvents();
        this.table_settings_controller.bindEvents();
        this.data_import_controller.bindEvents();

        // Go to table
        dom.bind(document, 'click', '.go_table', (e) => {
            e.preventDefault();

            const table_identifier = super.getTableIdentifier();
            new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);
            document.location.href = `/table?t=${table_identifier}`;
        });

        dom.bind(document, 'submit', '#component_tables_add form', (e) => {
            e.preventDefault();
            this.addTable(e, () => this.readSidebarTables());
        });

        // ── Sidebar bulk actions (#190) ─────────────────────────────────────
        //
        // Selection is an explicit mode: the checkboxes stay hidden until the
        // user presses the toggle, so the sidebar keeps only navigation and the
        // bulk bar never competes with the table list. The actions reuse the
        // existing endpoints: /api/tables/modify for the state and
        // /api/tables/delete for the removal, applied one table at a time.

        dom.bind(document, 'click', '#sidebar_selection_toggle', (e) => {
            e.preventDefault();
            this.toggleSelectionMode();
        });

        dom.bind(document, 'change', '#component_sidebar_tables .sidebar-table-select', () => this._syncSidebarBulkBar());

        dom.bind(document, 'click', '#sidebar_bulk_bar .sidebar-bulk-select-all', (e) => {
            e.preventDefault();
            this.selectAllSidebarTables(true);
        });

        dom.bind(document, 'click', '#sidebar_bulk_bar .sidebar-bulk-select-none', (e) => {
            e.preventDefault();
            this.selectAllSidebarTables(false);
        });

        dom.bind(document, 'click', '#sidebar_bulk_bar .sidebar-bulk-exit', (e) => {
            e.preventDefault();
            this.exitSelectionMode();
        });

        // One button per state of the shared vocabulary: the backend rejects any
        // value outside it, so the bulk actions cannot send a free text status.
        dom.bind(document, 'click', '#sidebar_bulk_bar .sidebar-bulk-state', (e) => {
            e.preventDefault();
            this.sidebarBulkState(e.delegateTarget.getAttribute('data-bulk-state'));
        });

        dom.bind(document, 'click', '#sidebar_bulk_bar .sidebar-bulk-delete', (e) => {
            e.preventDefault();
            this.preSidebarBulkDelete();
        });

        // Sidebar table search / filter
        const filterSidebarTables = () => {
            const search = dom.qs('#sidebar_table_search');
            const query = search ? search.value.toLowerCase().trim() : '';
            const items = dom.qsa('#component_sidebar_tables .contents a.menu_table');
            let visibleCount = 0;

            for (const item of items) {
                const name = (dom.qs('span', item)?.textContent || '').toLowerCase();
                const match = name.includes(query);
                // Hide the whole row so the checkbox is filtered too (#190).
                const holder = item.closest('.sidebar-table-item') || item;
                holder.style.display = match ? '' : 'none';
                if (match) visibleCount++;
            }

            dom.remove('#component_sidebar_tables .contents .sidebar-search-no-results');

            if (query !== '' && visibleCount === 0) {
                const note = items.length === 0
                    ? window.structbxI18n ? window.structbxI18n.t('table.no_tables') : 'No tables available.'
                    : window.structbxI18n ? window.structbxI18n.t('table.no_search_match') : 'No tables match.';
                dom.appendHTML('#component_sidebar_tables .contents', `
                    <div class="sidebar-search-no-results text-muted small text-center py-2">
                        ${note}
                    </div>
                `);
            }
        };

        dom.bind(document, 'keyup', '#sidebar_table_search', filterSidebarTables);

        // Click on TABLE (sidebar menu)
        dom.bind(document, 'click', '#component_sidebar_tables .contents a.menu_table', (e) => {
            e.preventDefault();

            // Get table identifier
            const new_table_identifier = e.delegateTarget.getAttribute('table-identifier');

            // Reset URL parameters and set new table identifier
            const url = new URL(window.location.href);
            url.searchParams.delete('v');
            url.searchParams.set('t', new_table_identifier);
            history.pushState({}, '', url.toString());

            // Reset table info and settings
            this.readCurrentTableInfo();
            
            this.views_controller.read();
            this.table_settings_controller.readSettings();
            this.table_settings_controller.readPermissions();

            // Set to active current tab
            dom.removeClass('#component_sidebar_tables .contents a.menu_table', 'active');
            e.delegateTarget.classList.add('active');
        });
    }

    // ── Sidebar selection mode (#190) ───────────────────────────────────────
    //
    // The mode is stored on the controller instead of the DOM because the
    // sidebar list is re-rendered after any change (readSidebarTables), and the
    // mode must survive that refresh.

    isSelectionMode(){
        return this.selectionMode === true;
    }

    toggleSelectionMode(){
        if(this.isSelectionMode())
            this.exitSelectionMode();
        else
            this.enterSelectionMode();
    }

    enterSelectionMode(){
        this.selectionMode = true;
        dom.addClass('#component_sidebar_tables', 'selection-mode');
        dom.addClass('#sidebar_selection_toggle', 'active');
        dom.qs('#sidebar_selection_toggle')?.setAttribute('aria-pressed', 'true');
        this._syncSidebarBulkBar();
    }

    exitSelectionMode(){
        this.selectionMode = false;
        dom.removeClass('#component_sidebar_tables', 'selection-mode');
        dom.removeClass('#sidebar_selection_toggle', 'active');
        dom.qs('#sidebar_selection_toggle')?.setAttribute('aria-pressed', 'false');
        this._clearSidebarSelection();
        this._syncSidebarBulkBar();
    }

    selectAllSidebarTables(checked){
        for(const checkbox of dom.qsa('#component_sidebar_tables .sidebar-table-select'))
            checkbox.checked = checked;
        this._syncSidebarBulkBar();
    }

    // Shows the footer only inside the selection mode and disables the actions
    // while nothing is selected, so the buttons never look available.
    _syncSidebarBulkBar(){
        const bar = dom.qs('#sidebar_bulk_bar');
        const selected = dom.qsa('#component_sidebar_tables .sidebar-table-select:checked');

        if(bar)
            bar.classList.toggle('d-none', !this.isSelectionMode());

        const count = dom.qs('#sidebar_bulk_bar .sidebar-bulk-count');
        if(count)
            count.textContent = selected.length;

        const disabled = selected.length < 1;
        for(const button of dom.qsa('#sidebar_bulk_bar .sidebar-bulk-state, #sidebar_bulk_bar .sidebar-bulk-delete'))
            button.disabled = disabled;
    }

    // Selected table identifiers, in sidebar order (#190).
    _selectedSidebarTables(){
        return dom.qsa('#component_sidebar_tables .sidebar-table-select:checked').map(checkbox => checkbox.value);
    }

    _clearSidebarSelection(){
        for (const checkbox of dom.qsa('#component_sidebar_tables .sidebar-table-select'))
            checkbox.checked = false;
        this._syncSidebarBulkBar();
    }

    // Applies a new state to every selected table. tables/modify replaces the
    // whole row, so the current values are read first and only the state
    // changes (#190).
    async sidebarBulkState(state){
        const identifiers = this._selectedSidebarTables();
        if(identifiers.length < 1)
            return;

        const wait = new ElementState('#sidebar_bulk_bar', true, 'block', new WaitAnimation().for_block);
        let success = 0;
        let errors = 0;

        for(const identifier of identifiers){
            const current = await this.table.read(identifier);
            const row = current.body && current.body.data ? current.body.data[0] : null;

            if(!row){
                errors++;
                continue;
            }

            const response = await this.table.modify(
                identifier,
                row.name,
                row.public_form,
                row.description || '',
                row.id_column_display || '',
                state
            );

            if(response.status == 200)
                success++;
            else
                errors++;
        }

        wait.Off_();
        this._reportSidebarBulk(success, errors, 'table.bulk_state_success', 'state');
        this._clearSidebarSelection();
        this.readSidebarTables();
    }

    preSidebarBulkDelete(){
        const identifiers = this._selectedSidebarTables();
        if(identifiers.length < 1)
            return;

        const i18n = window.structbxI18n;
        const setText = (selector, text) => {
            const element = dom.qs(selector);
            if(element)
                element.textContent = text;
        };

        setText('#component_confirm_modal .confirm-title-text', i18n ? i18n.t('table.settings_delete_table') : 'Delete table');
        setText('#component_confirm_modal .confirm-message',
            i18n ? i18n.t('table.bulk_delete_confirm', {count: identifiers.length}) : `Are you sure you want to delete ${identifiers.length} tables?`);
        setText('#component_confirm_modal .confirm-yes-text', i18n ? i18n.t('table.delete') : 'Delete');

        window._confirmCallback = () => this.sidebarBulkDelete(identifiers);
        showModal('#component_confirm_modal');
    }

    async sidebarBulkDelete(identifiers){
        const wait = new ElementState('#sidebar_bulk_bar', true, 'block', new WaitAnimation().for_block);
        const current_table = this.getTableIdentifier();
        let success = 0;
        let errors = 0;
        let deleted_current = false;

        for(const identifier of identifiers){
            const response = await this.table.delete(identifier);

            if(response.status == 200){
                success++;
                if(identifier === current_table)
                    deleted_current = true;
            }
            else
                errors++;
        }

        wait.Off_();
        this._reportSidebarBulk(success, errors, 'table.bulk_delete_success', 'delete');
        this._clearSidebarSelection();

        // The open table no longer exists, so the first remaining one is opened.
        if(deleted_current){
            const tables = await this.table.readAll();
            const first = tables.body && tables.body.data ? tables.body.data[0] : null;

            if(first){
                const url = new URL(window.location.href);
                url.searchParams.delete('v');
                url.searchParams.set('t', first.identifier);
                window.location.href = url.toString();
                return;
            }

            window.location.href = '/';
            return;
        }

        this.readSidebarTables();
    }

    _reportSidebarBulk(success, errors, key, kind){
        const i18n = window.structbxI18n;

        if(success > 0)
            new Notification('SUCCESS', 5000, '#sidebar_bulk_bar .notifications').Show_(
                i18n ? i18n.t(key, {count: success}) : `${success} tables updated.`);

        if(errors > 0)
            new Notification('WARNING', 8000, '#sidebar_bulk_bar .notifications').Show_(
                i18n
                    ? i18n.t(kind === 'delete' ? 'table.bulk_delete_error' : 'table.bulk_state_error', {count: errors})
                    : `${errors} tables could not be updated.`);
    }
}
