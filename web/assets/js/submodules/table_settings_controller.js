import { BaseController } from '../modules/base_controller.js';
import { ResponseManager } from '../classes/response_manager.js';
import { CleanForm, formatDateTime, setDateFormatPreference } from '../classes/tools.js';
import { I18n } from '../i18n/i18n.js';

import { Table } from '../models/Table.js';
import { TableColumn } from '../models/TableColumn.js';
import { TablePermission } from '../models/TablePermission.js';
import { RowPolicy } from '../models/RowPolicy.js';
import { TableData } from '../models/TableData.js';
import { View } from '../models/View.js';
import { User } from '../models/User.js';
import { Group } from '../models/Group.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification, setFlash } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { SelectOptions, OptionValue } from '../core/select.js';
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';
import { Tabs } from '../core/tabs.js';
import { ColumnType } from '../constants/column_types.js';
import { RESOURCE_STATE_OPTIONS, normalizeResourceState } from '../constants/resource_states.js';

// Mirrors jQuery's .text(value) on a collection that may be empty.
function setText(target, text)
{
    for (const element of dom.toElements(target))
        element.textContent = text ?? '';
}

// jQuery .show()/.hide() toggled the inline display style, not a class.
function showElements(target)
{
    for (const element of dom.toElements(target))
        element.style.display = '';
}

function hideElements(target)
{
    for (const element of dom.toElements(target))
        element.style.display = 'none';
}

export class TableSettingsController extends BaseController{
    constructor(onChangedCallback = () => {}) {
        super();
        this.onChanged = onChangedCallback;

        this.table = new Table;
        this.tableColumn = new TableColumn;
        this.tablePermission = new TablePermission;
        this.rowPolicy = new RowPolicy;
        this.tableData = new TableData;
        this.view = new View;
        this.user = new User;
        this.group = new Group;

        this.notification.read = new Notification('WARNING', 5000, '#component_settings_general .notifications');
        this.notification.add = new Notification('WARNING', 5000, '#component_settings_permissions_add .notifications');
        this.notification.modify = new Notification('WARNING', 5000, '#component_settings_permissions_modify .notifications');
        this.notification.delete = new Notification('WARNING', 5000, '#component_settings_delete .notifications');
        this.notification.row_policy_add = new Notification('WARNING', 5000, '#component_settings_row_policies_add .notifications');
        this.notification.row_policy_modify = new Notification('WARNING', 5000, '#component_settings_row_policies_modify .notifications');
        this.notification.row_policy_delete = new Notification('WARNING', 5000, '#component_settings_row_policies_delete .notifications');
        this.notification.trash = new Notification('WARNING', 5000, '#component_settings_trash .notifications');

        this.options_permissions = new SelectOptions([
            new OptionValue("0", window.structbxI18n ? window.structbxI18n.t('columns.no') : 'No', true),
            new OptionValue("1", window.structbxI18n ? window.structbxI18n.t('columns.yes') : 'Yes')
        ]);

        const perm_selectors = ['read', 'add', 'modify', 'delete'];
        for(const perm of perm_selectors){
            this.options_permissions.Build_(`#component_settings_permissions_add select[name="${perm}"]`);
            this.options_permissions.Build_(`#component_settings_permissions_modify select[name="${perm}"]`);
        }

        this.options_public_form = new SelectOptions([
            new OptionValue("0", window.structbxI18n ? window.structbxI18n.t('columns.no') : 'No', true),
            new OptionValue("1", window.structbxI18n ? window.structbxI18n.t('columns.yes') : 'Yes')
        ]);
        this.options_public_form.Build_('#component_settings_general select[name="public_form"]');

        // The status decides whether the records can be read and written, so the
        // options come from the shared list used by the backend validation.
        this.options_state = new SelectOptions(
            RESOURCE_STATE_OPTIONS.map(option => new OptionValue(
                option.value
                ,window.structbxI18n ? window.structbxI18n.t(option.labelKey) : option.label
            ))
        );
        this.options_state.Build_('#component_settings_general select[name="state"]');
    }

    build(){
    }

    bindEvents(){
        super.bindEvents();

        // The modal is built once, so its single-read sections are refreshed on
        // every open. Otherwise a column created after the page load would not
        // appear in the display-column selector (#169).
        // Section tabs. Reopening the modal always lands on General, never on
        // the tab the user left behind (the danger zone in particular).
        this.tabs = new Tabs('#component_settings .app-tabs');

        dom.bind(document, 'click', '.go_settings', (e) => {
            e.preventDefault();
            this.readSettings();
            this.tabs.select_('general');
            showModal('#component_settings');
        });

        dom.bind(document, 'submit', '#component_settings_general form', e => this.modifySettings(e));

        dom.bind(document, 'change', '#component_settings_general select[name="public_form"]', e => this.togglePublicFormAdvisory());

        dom.bind(document, 'click', '#component_settings_general_delete .delete', e => {
            e.preventDefault();
            this.preDeleteTable();
        });

        dom.bind(document, 'submit', '#component_settings_delete form', e => this.deleteTable(e));

        dom.bind(document, 'click', '#component_settings_duplicate .duplicate', e => {
            e.preventDefault();
            this.duplicateTable();
        });

        dom.bind(document, 'click', '#component_settings_metadata .copy_metadata', e => {
            e.preventDefault();
            this.copyMetadata();
        });

        dom.bind(document, 'change', '#component_settings_api select[name="api_client"]', () => this.renderApiSnippets_());
        dom.bind(document, 'change', '#component_settings_api select[name="api_auth"]', () => this.renderApiSnippets_());
        dom.bind(document, 'change', '#component_settings_api select[name="api_columns"]', () => this.renderApiSnippets_());

        dom.bind(document, 'click', '#component_settings_api .copy_api_snippet', e => {
            e.preventDefault();
            this.copyApiSnippet(e.delegateTarget);
        });

        dom.bind(document, 'click', '#component_settings_permissions .add', e => {
            e.preventDefault();
            this.preAddPermission();
        });

        dom.bind(document, 'submit', '#component_settings_permissions_add form', e => this.addPermission(e));

        dom.bind(document, 'click', '#component_settings_permissions table tbody tr', e => {
            e.preventDefault();
            this.preModifyPermission(e);
        });

        dom.bind(document, 'submit', '#component_settings_permissions_modify form', e => this.modifyPermission(e));

        dom.bind(document, 'click', '#component_settings_permissions_modify .delete', e => {
            e.preventDefault();
            this.preDeletePermission();
        });

        dom.bind(document, 'submit', '#component_settings_permissions_delete form', e => this.deletePermission(e));

        dom.bind(document, 'click', '#component_settings_row_policies .add', e => {
            e.preventDefault();
            this.preAddRowPolicy();
        });

        dom.bind(document, 'change', '#component_settings_row_policies_add select[name="target_type"]', e => this.toggleTargetIdInput(e));
        dom.bind(document, 'change', '#component_settings_row_policies_add select[name="action_type"]', e => this.toggleFilterRows(e));
        dom.bind(document, 'change', '#component_settings_row_policies_add .filter-column-path-container select', e => this.onPathLevelChange(e));
        dom.bind(document, 'change', '#component_settings_row_policies_modify select[name="target_type"]', e => this.toggleTargetIdInput(e));
        dom.bind(document, 'change', '#component_settings_row_policies_modify select[name="action_type"]', e => this.toggleFilterRows(e));
        dom.bind(document, 'change', '#component_settings_row_policies_modify .filter-column-path-container select', e => this.onPathLevelChange(e));

        dom.bind(document, 'submit', '#component_settings_row_policies_add form', e => this.addRowPolicy(e));

        dom.bind(document, 'click', '#component_settings_row_policies table tbody tr', e => {
            e.preventDefault();
            this.preModifyRowPolicy(e);
        });

        dom.bind(document, 'submit', '#component_settings_row_policies_modify form', e => this.modifyRowPolicy(e));

        dom.bind(document, 'click', '#component_settings_row_policies_modify .delete', e => {
            e.preventDefault();
            this.preDeleteRowPolicy();
        });

        dom.bind(document, 'submit', '#component_settings_row_policies_delete form', e => this.deleteRowPolicy(e));

        // The trash is read on demand: it is a tab almost nobody opens, so it
        // never loads while the modal reads its general section.
        dom.on(dom.qs('#component_settings .app-tabs'), 'app-tabs:change', (e) => {
            const id = e.detail ? e.detail.id : null;
            if(id === 'trash')
            {
                this.readTrash(0);
                this.readTrashColumns();
                this.readTrashViews();
            }
        });

        dom.bind(document, 'click', '#component_settings_trash .restore', e => {
            e.preventDefault();
            this.restoreFromTrash(e);
        });

        dom.bind(document, 'click', '#component_settings_trash .purge', e => {
            e.preventDefault();
            this.purgeFromTrash(e);
        });

        dom.bind(document, 'click', '#component_settings_trash .purge_all', e => {
            e.preventDefault();
            this.purgeAllFromTrash(e);
        });

        dom.bind(document, 'click', '#component_settings_trash_pagination .trash-page', e => {
            e.preventDefault();
            const page = parseInt(e.delegateTarget.dataset.page, 10);
            if(Number.isInteger(page) && page >= 0)
                this.readTrash(page);
        });

        // Deleted columns and views of the database. They live next to the
        // records in the same tab, so the whole trash of the database is one
        // screen and no table has to be opened to see what is missing.
        dom.bind(document, 'click', '#component_settings_trash_columns .column-restore', e => {
            e.preventDefault();
            this.restoreTrashColumn(e.delegateTarget.dataset.identifier, e.delegateTarget.dataset.tableIdentifier);
        });

        dom.bind(document, 'click', '#component_settings_trash_columns .column-purge', e => {
            e.preventDefault();
            this.purgeTrashColumn(e.delegateTarget.dataset.identifier, e.delegateTarget.dataset.tableIdentifier);
        });

        dom.bind(document, 'click', '#component_settings_trash_views .view-restore', e => {
            e.preventDefault();
            this.restoreTrashView(e.delegateTarget.dataset.identifier, e.delegateTarget.dataset.tableIdentifier);
        });

        dom.bind(document, 'click', '#component_settings_trash_views .view-purge', e => {
            e.preventDefault();
            this.purgeTrashView(e.delegateTarget.dataset.identifier, e.delegateTarget.dataset.tableIdentifier);
        });
    }

    // ── Trash ───────────────────────────────────────────────────────────────

    readTrash(page){
        const wait = new ElementState('#component_settings_trash .notifications', false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }

        this.tableData.readTrash(table_identifier, page).then(response => {
            wait.Off_();
            dom.empty('#component_settings_trash .notifications');
            dom.empty('#component_settings_trash table tbody');
            dom.empty('#component_settings_trash_pagination');

            const result = new ResponseManager(response, '#component_settings_trash .notifications', 'target.settings_trash');
            if(!result.Verify_()) return;

            const rows = (response.body && response.body.data) || [];
            if(rows.length < 1){
                new Notification('SUCCESS', 5000, '#component_settings_trash .notifications').Show_(
                    window.structbxI18n ? window.structbxI18n.t('table.settings_trash_empty') : 'The trash is empty.'
                );
                return;
            }

            const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;

            new UIElementsCreator('#component_settings_trash table tbody', rows).Build_(row => {
                const tr = document.createElement('tr');
                tr.dataset.identifier = row.identifier;

                const label = document.createElement('td');
                label.textContent = row.label || row.id_row || '-';
                tr.append(label);

                const deleted_at = document.createElement('td');
                deleted_at.textContent = row.deleted_at ? formatDateTime(row.deleted_at) : '-';
                tr.append(deleted_at);

                const actions = document.createElement('td');
                actions.className = 'text-nowrap text-center';

                const restore = document.createElement('button');
                restore.type = 'button';
                restore.className = 'btn btn-sm btn-primary restore me-1';
                restore.textContent = t('table.settings_trash_restore_btn', 'Restore');
                restore.dataset.identifier = row.identifier;

                const purge = document.createElement('button');
                purge.type = 'button';
                purge.className = 'btn btn-sm btn-danger purge';
                purge.textContent = t('table.settings_trash_purge_btn', 'Purge');
                purge.dataset.identifier = row.identifier;

                actions.append(restore, purge);
                tr.append(actions);

                return tr;
            });

            this.renderTrashPagination_(page, rows.length);
        });
    }

    renderTrashPagination_(page, count){
        const container = dom.qs('#component_settings_trash_pagination');
        if(!container) return;

        const page_size = 20;

        const previous = document.createElement('li');
        previous.className = 'page-item' + (page <= 0 ? ' disabled' : '');
        const previous_button = document.createElement('button');
        previous_button.type = 'button';
        previous_button.className = 'page-link trash-page';
        previous_button.textContent = page;
        previous_button.dataset.page = page - 1;
        previous.append(previous_button);
        container.append(previous);

        const next = document.createElement('li');
        next.className = 'page-item' + (count < page_size ? ' disabled' : '');
        const next_button = document.createElement('button');
        next_button.type = 'button';
        next_button.className = 'page-link trash-page';
        next_button.textContent = page + 2;
        next_button.dataset.page = page + 1;
        next.append(next_button);
        container.append(next);
    }

    restoreFromTrash(e){
        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined) return;

        const identifier = e.delegateTarget.dataset.identifier;

        this.tableData.restoreFromTrash(identifier, table_identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash .notifications', 'target.settings_trash');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash .notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_restored') : 'Record restored.'
            );

            this.readTrash(0);
            this.onChanged();
        });
    }

    purgeFromTrash(e){
        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined) return;

        const identifier = e.delegateTarget.dataset.identifier;

        this.tableData.purgeFromTrash(table_identifier, identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash .notifications', 'target.settings_trash');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash .notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_purged') : 'Trash purged.'
            );

            this.readTrash(0);
        });
    }

    purgeAllFromTrash(e){
        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined) return;

        this.tableData.purgeFromTrash(table_identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash .notifications', 'target.settings_trash');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash .notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_purged') : 'Trash purged.'
            );

            this.readTrash(0);
        });
    }

    // ── Trash: columns and views ────────────────────────────────────────────

    readTrashColumns(){
        const container = '#component_settings_trash_columns';
        const notifications = `${container} .trash-columns-notifications`;
        const wait = new ElementState(notifications, false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }

        this.tableColumn.readTrash(table_identifier).then(response => {
            wait.Off_();
            dom.empty(notifications);
            dom.empty(`${container} table.trash-columns tbody`);
            dom.addClass(`${container} .trash_columns_empty`, 'd-none');

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_()) return;

            const rows = (response.body && response.body.data) || [];
            if(rows.length < 1){
                dom.removeClass(`${container} .trash_columns_empty`, 'd-none');
                return;
            }

            const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;

            new UIElementsCreator(`${container} table.trash-columns tbody`, rows).Build_(row => {
                const tr = document.createElement('tr');
                tr.dataset.identifier = row.identifier;
                tr.dataset.tableIdentifier = row.id_table || table_identifier;

                const name = row.name || row.identifier || '-';
                const table_name = row.table_name || '-';
                const deleted_at = row.deleted_at ? formatDateTime(row.deleted_at) : '-';

                const restore = document.createElement('button');
                restore.type = 'button';
                restore.className = 'btn btn-sm btn-primary column-restore me-1';
                restore.dataset.identifier = row.identifier;
                restore.dataset.tableIdentifier = row.id_table || table_identifier;
                restore.textContent = t('table.settings_trash_restore_btn', 'Restore');

                const purge = document.createElement('button');
                purge.type = 'button';
                purge.className = 'btn btn-sm btn-danger column-purge';
                purge.dataset.identifier = row.identifier;
                purge.dataset.tableIdentifier = row.id_table || table_identifier;
                purge.textContent = t('table.settings_trash_purge_btn', 'Purge');

                const actions = document.createElement('td');
                actions.className = 'text-nowrap text-center';
                actions.append(restore, purge);

                const name_cell = document.createElement('td');
                name_cell.textContent = name;
                const table_cell = document.createElement('td');
                table_cell.textContent = table_name;
                const deleted_cell = document.createElement('td');
                deleted_cell.textContent = deleted_at;

                tr.append(name_cell, table_cell, deleted_cell, actions);
                return tr;
            });
        });
    }

    readTrashViews(){
        const container = '#component_settings_trash_views';
        const notifications = `${container} .trash-views-notifications`;
        const wait = new ElementState(notifications, false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }

        this.view.readTrash(table_identifier).then(response => {
            wait.Off_();
            dom.empty(notifications);
            dom.empty(`${container} table.trash-views tbody`);
            dom.addClass(`${container} .trash_views_empty`, 'd-none');

            const result = new ResponseManager(response, notifications, '');
            if(!result.Verify_()) return;

            const rows = (response.body && response.body.data) || [];
            if(rows.length < 1){
                dom.removeClass(`${container} .trash_views_empty`, 'd-none');
                return;
            }

            const t = (key, fallback) => window.structbxI18n ? window.structbxI18n.t(key) : fallback;

            new UIElementsCreator(`${container} table.trash-views tbody`, rows).Build_(row => {
                const tr = document.createElement('tr');
                tr.dataset.identifier = row.identifier;
                tr.dataset.tableIdentifier = row.id_table || table_identifier;

                const restore = document.createElement('button');
                restore.type = 'button';
                restore.className = 'btn btn-sm btn-primary view-restore me-1';
                restore.dataset.identifier = row.identifier;
                restore.dataset.tableIdentifier = row.id_table || table_identifier;
                restore.textContent = t('table.settings_trash_restore_btn', 'Restore');

                const purge = document.createElement('button');
                purge.type = 'button';
                purge.className = 'btn btn-sm btn-danger view-purge';
                purge.dataset.identifier = row.identifier;
                purge.dataset.tableIdentifier = row.id_table || table_identifier;
                purge.textContent = t('table.settings_trash_purge_btn', 'Purge');

                const actions = document.createElement('td');
                actions.className = 'text-nowrap text-center';
                actions.append(restore, purge);

                const name_cell = document.createElement('td');
                name_cell.textContent = row.name || row.identifier || '-';
                const table_cell = document.createElement('td');
                table_cell.textContent = row.table_name || '-';
                const deleted_cell = document.createElement('td');
                deleted_cell.textContent = row.deleted_at ? formatDateTime(row.deleted_at) : '-';

                tr.append(name_cell, table_cell, deleted_cell, actions);
                return tr;
            });
        });
    }

    restoreTrashColumn(identifier, table_identifier){
        if(identifier == undefined || table_identifier == undefined) return;

        this.tableColumn.restore(identifier, table_identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash_columns .trash-columns-notifications', '');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash_columns .trash-columns-notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_column_restored') : 'Column restored.'
            );

            this.readTrashColumns();
            this.onChanged();
        });
    }

    purgeTrashColumn(identifier, table_identifier){
        if(identifier == undefined || table_identifier == undefined) return;

        this.tableColumn.purge(identifier, table_identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash_columns .trash-columns-notifications', '');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash_columns .trash-columns-notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_column_purged') : 'Column purged.'
            );

            this.readTrashColumns();
        });
    }

    restoreTrashView(identifier, table_identifier){
        if(identifier == undefined || table_identifier == undefined) return;

        this.view.restore(identifier, table_identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash_views .trash-views-notifications', '');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash_views .trash-views-notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_view_restored') : 'View restored.'
            );

            this.readTrashViews();
            this.onChanged();
        });
    }

    purgeTrashView(identifier, table_identifier){
        if(identifier == undefined || table_identifier == undefined) return;

        this.view.purge(identifier, table_identifier).then(response => {
            const result = new ResponseManager(response, '#component_settings_trash_views .trash-views-notifications', '');
            if(!result.Verify_()) return;

            new Notification('SUCCESS', 5000, '#component_settings_trash_views .trash-views-notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_trash_view_purged') : 'View purged.'
            );

            this.readTrashViews();
        });
    }

    readSettings(){
        const wait = new ElementState('#component_settings_general .notifications', false, 'block', new WaitAnimation().for_block);
        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }
        this.table.read(table_identifier).then(response => {
            wait.Off_();
            dom.empty('#component_settings_general .notifications');
            CleanForm('#component_settings_general form');
            const result = new ResponseManager(response, '#component_settings_general .notifications', 'target.settings_general');
            if(!result.Verify_()) return;
            if(response.body.data.length < 1){
                new Notification('SUCCESS', 5000, '#component_settings_general .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }
            this.readPermissions();
            this.readRowPolicies();
            const row = response.body.data[0];
            dom.value('#component_settings_general input[name="name"]', row.name);
            dom.value('#component_settings_general select[name="public_form"]', row.public_form);
            dom.value('#component_settings_general textarea[name="description"]', row.description);
            dom.value('#component_settings_general select[name="state"]', normalizeResourceState(row.state));
            dom.value('#component_settings_general select[name="date_format"]', row.date_format || 'locale');
            setText('#component_settings_general .table_identifier_display', row.identifier);
            setText('#component_settings_general .table_created_at_display', row.created_at ? formatDateTime(row.created_at) : '-');

            dom.setHTML('#component_settings_general span.link_form', `
                <a href="/form?identifier=${row.identifier}" target="_blank" class="mt-2 d-block form-link">
                    ${window.structbxI18n ? window.structbxI18n.t('table_settings.go_to_public_form') : 'Go to public form'}
                </a>
            `);

            this.populateColumnDisplaySelect(table_identifier, row.id_column_display, row);
            this.togglePublicFormAdvisory();
        });
    }

    // Linked tables of a public form expose their display column to anonymous
    // visitors, so the advisory is only shown while the form is public (#public_form)
    togglePublicFormAdvisory(){
        const advisory = dom.qs('#component_settings_general .app-field__hint[data-i18n="table_settings.public_form_advisory"]');
        if(!advisory)
            return;

        const is_public = dom.value('#component_settings_general select[name="public_form"]') == '1';
        advisory.classList.toggle('d-none', !is_public);
    }

    // Builds the machine readable description of the table (#178). It is
    // composed in the browser with the two responses the settings modal already
    // has, so no extra endpoint is requested and the JSON stays stable for
    // external consumers. Only the identifiers, names and types are exposed,
    // because those are what another application needs to connect. The database
    // comes from the read/identifier endpoint, so the JSON explains on its own
    // which database the table belongs to.
    buildMetadata(row, columns){
        return {
            database: {
                identifier: row.id_database || null,
                name: row.database_name || null
            },
            table: {
                identifier: row.identifier || '',
                name: row.name || '',
                state: normalizeResourceState(row.state),
                public_form: Number(row.public_form) === 1,
                description: row.description || '',
                display_column: row.id_column_display || null
            },
            columns: (columns || []).map(col => {
                return {
                    identifier: col.identifier,
                    name: col.name,
                    column_type: col.column_type,
                    required: Number(col.required) === 1,
                    default_value: col.default_value === null || col.default_value === undefined ? null : col.default_value,
                    link_to: col.link_to || null,
                    link_to_table_name: col.link_to_table_name || null
                };
            })
        };
    }

    // Renders the JSON in the metadata card plus the owning database in the two
    // meta rows above it, so the panel explains where the table lives without
    // having to read the JSON (#178).
    renderMetadataJson(row, columns){
        const metadata = this.buildMetadata(row, columns);
        const element = dom.qs('#component_settings_metadata .table_metadata_json');
        if(element)
            element.textContent = JSON.stringify(metadata, null, 2);

        setText('#component_settings_metadata .table_database_display', metadata.database.name || '-');
        setText('#component_settings_metadata .table_database_identifier_display', metadata.database.identifier || '-');
    }

    // Copies the metadata JSON to the clipboard (#178).
    copyMetadata(){
        const element = dom.qs('#component_settings_metadata .table_metadata_json');
        if(!element) return;

        const text = element.textContent || '';
        const done = () => {
            new Notification('SUCCESS', 4000, '#component_settings_metadata .notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_metadata_copied') : 'Metadata copied to clipboard.');
        };

        this.copyText_(
            text
            ,done
            ,'#component_settings_metadata .notifications'
            ,window.structbxI18n ? window.structbxI18n.t('table.settings_metadata_copy_failed') : 'Could not copy the metadata.'
        );
    }

    // Writes text to the clipboard. The fallback covers browsers where the
    // async clipboard API is unavailable (#178).
    copyText_(text, done, container, failed_text){
        if(!navigator.clipboard || !navigator.clipboard.writeText)
        {
            this.copyFallback_(text, done, container, failed_text);
            return;
        }

        navigator.clipboard.writeText(text).then(done).catch(() => this.copyFallback_(text, done, container, failed_text));
    }

    copyFallback_(text, done, container, failed_text){
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try {
            document.execCommand('copy');
            done();
        } catch(error) {
            new Notification('WARNING', 6000, container).Show_(failed_text);
        }
        document.body.removeChild(area);
    }

    // Keeps the table and its columns so the API snippets can be regenerated
    // every time the client or the authentication selects change.
    renderApiDocs(row, columns){
        this.api_row = row || null;
        this.api_columns = columns || [];

        this.renderApiSnippets_();
    }

    renderApiSnippets_(){
        const client = dom.value('#component_settings_api select[name="api_client"]') || 'curl';
        const auth = dom.value('#component_settings_api select[name="api_auth"]') || 'apikey';
        const columns_mode = dom.value('#component_settings_api select[name="api_columns"]') || 'name';

        setText(
            '#component_settings_api .api_auth_note'
            ,window.structbxI18n
                ? window.structbxI18n.t(auth === 'apikey' ? 'table.settings_api_note_apikey' : 'table.settings_api_note_session')
                : ''
        );

        setText(
            '#component_settings_api .api_columns_note'
            ,window.structbxI18n
                ? window.structbxI18n.t(columns_mode === 'identifier' ? 'table.settings_api_note_columns_identifier' : 'table.settings_api_note_columns_name')
                : ''
        );

        for(const operation of ['read', 'add', 'modify', 'delete'])
        {
            const element = dom.qs(`#component_settings_api [data-api-operation="${operation}"] .api_snippet`);
            if(element)
                element.textContent = this.buildApiSnippet_(operation, client, auth, columns_mode);
        }
    }

    // Key used for a column field in the write examples: the readable name (the
    // backend resolves it to the identifier) or the internal identifier, which
    // survives a rename.
    apiColumnKey_(column, columns_mode){
        if(columns_mode === 'identifier')
            return column.identifier;
        return column.name || column.identifier;
    }

    // Columns the caller has to send by hand: the owner, the current user and
    // the timestamps are filled by the backend, and files and images need a real
    // file instead of a form value.
    apiWritableColumns_(){
        const skipped = [ColumnType.CurrentUser, ColumnType.CreatedDate, ColumnType.UpdatedDate, ColumnType.File, ColumnType.Image];
        return (this.api_columns || []).filter(column => skipped.indexOf(column.column_type) < 0);
    }

    apiSampleValue_(column){
        switch(column.column_type)
        {
            case ColumnType.IntNumber:
                return '1';
            case ColumnType.DecimalNumber:
                return '1.00';
            case ColumnType.Date:
                return '2024-05-31';
            case ColumnType.Time:
                return '12:00';
            case ColumnType.Timestamp:
                return '2024-05-31 13:45:00';
            case ColumnType.Selection:
            case ColumnType.User:
                return 'RECORD_IDENTIFIER';
            case ColumnType.SimpleSelection:
            {
                // The example shows a real option of the column, because a label
                // outside the declared list is rejected on write.
                const labels = String(column.options || '')
                    .split('\n')
                    .map(label => label.trim())
                    .filter(label => label !== '');
                return labels.length > 0 ? labels[0] : 'OPTION';
            }
            default:
                return 'Example ' + (column.name || column.identifier);
        }
    }

    // Builds one runnable example with the real identifiers of the table. The
    // API key is never printed: the placeholder keeps the snippet shareable.
    buildApiSnippet_(operation, client, auth, columns_mode = 'name'){
        const row = this.api_row || {};
        const origin = window.location.origin;
        const table = row.identifier || 'TABLE_IDENTIFIER';
        const columns = this.apiWritableColumns_();

        const read_url = `${origin}/api/tables/data/read?table-identifier=${table}&page=0`;
        const delete_url = `${origin}/api/tables/data/delete?identifier=RECORD_IDENTIFIER&table-identifier=${table}`;

        // The read response is always keyed by column name, because the backend
        // aliases every column with its name. The note is only needed when the
        // examples write columns by identifier, which is when the mismatch shows.
        const read_note = columns_mode !== 'identifier'
            ? ''
            : (client === 'curl' ? '# ' : '// ')
                + (window.structbxI18n ? window.structbxI18n.t('table.settings_api_read_response_keys') : 'The response is keyed by column name.') + '\n';

        if(client === 'curl')
        {
            const login = auth === 'session'
                ? `# 1. Open the session, the cookie is stored in cookies.txt\n`
                  + `curl -k -c cookies.txt -X POST ${origin}/api/auth/login \\\n`
                  + `  -F "username=<USERNAME>" -F "password=<PASSWORD>"\n\n`
                : '';

            // Session requests reuse the cookie, API key requests send the header.
            const curl = auth === 'session'
                ? (suffix) => `curl -k -b cookies.txt ${suffix}`
                : (suffix) => `curl -k -H "X-API-Key: <YOUR_API_KEY>" ${suffix}`;

            switch(operation)
            {
                case 'read':
                    return login
                        + (auth === 'session' ? '# 2. Read the records\n' : '')
                        + read_note
                        + curl(`"${read_url}"`);
                case 'add':
                {
                    let args = `  -F "table-identifier=${table}"`;
                    for(const column of columns)
                        args += ` \\\n  -F "${this.apiColumnKey_(column, columns_mode)}=${this.apiSampleValue_(column)}"`;

                    return login
                        + (auth === 'session' ? '# 2. Add the record\n' : '')
                        + curl(`-X POST ${origin}/api/tables/data/add \\\n`) + args;
                }
                case 'modify':
                {
                    let args = `  -F "table-identifier=${table}" -F "identifier=RECORD_IDENTIFIER"`;
                    for(const column of columns)
                        args += ` \\\n  -F "${this.apiColumnKey_(column, columns_mode)}=${this.apiSampleValue_(column)}"`;

                    return login
                        + (auth === 'session' ? '# 2. Modify the record\n' : '')
                        + curl(`-X PUT ${origin}/api/tables/data/modify \\\n`) + args;
                }
                case 'delete':
                    return login
                        + (auth === 'session' ? '# 2. Delete the record\n' : '')
                        + curl(`-X DELETE "${delete_url}"`);
            }

            return '';
        }

        // fetch: the same call the frontend makes, so cookies and FormData work.
        const login = auth === 'session'
            ? `// 1. Open the session, the browser keeps the structbx-sid cookie\n`
              + `await fetch('${origin}/api/auth/login', {\n`
              + `    method: 'POST',\n`
              + `    credentials: 'same-origin',\n`
              + `    body: new URLSearchParams({ username: '<USERNAME>', password: '<PASSWORD>' })\n`
              + `});\n\n`
            : '';

        const credentials = auth === 'session'
            ? `    credentials: 'same-origin'`
            : `    headers: { 'X-API-Key': '<YOUR_API_KEY>' }`;

        const form_body = () =>
        {
            let body = `const body = new FormData();\n`;
            body += `body.append('table-identifier', '${table}');\n`;
            return body;
        };

        switch(operation)
        {
            case 'read':
                return login
                    + (auth === 'session' ? '// 2. Read the records\n' : '')
                    + read_note
                    + `const response = await fetch('${read_url}', {\n`
                    + credentials + `\n});\n`
                    + `const data = await response.json();\n`
                    + `console.log(data);`;
            case 'add':
            {
                let body = form_body();
                for(const column of columns)
                    body += `body.append('${this.apiColumnKey_(column, columns_mode)}', '${this.apiSampleValue_(column)}');\n`;

                return login
                    + (auth === 'session' ? '// 2. Add the record\n' : '')
                    + body + `\nconst response = await fetch('${origin}/api/tables/data/add', {\n`
                    + `    method: 'POST',\n`
                    + credentials + `,\n`
                    + `    body: body\n`
                    + `});`;
            }
            case 'modify':
            {
                let body = form_body();
                body += `body.append('identifier', 'RECORD_IDENTIFIER');\n`;
                for(const column of columns)
                    body += `body.append('${this.apiColumnKey_(column, columns_mode)}', '${this.apiSampleValue_(column)}');\n`;

                return login
                    + (auth === 'session' ? '// 2. Modify the record\n' : '')
                    + body + `\nconst response = await fetch('${origin}/api/tables/data/modify', {\n`
                    + `    method: 'PUT',\n`
                    + credentials + `,\n`
                    + `    body: body\n`
                    + `});`;
            }
            case 'delete':
                return login
                    + (auth === 'session' ? '// 2. Delete the record\n' : '')
                    + `const response = await fetch('${delete_url}', {\n`
                    + `    method: 'DELETE',\n`
                    + credentials + `\n});`;
        }

        return '';
    }

    copyApiSnippet(button){
        const operation = button ? button.getAttribute('data-copy-operation') : null;
        const element = operation
            ? dom.qs(`#component_settings_api [data-api-operation="${operation}"] .api_snippet`)
            : null;
        if(!element) return;

        const container = '#component_settings_api .notifications';
        this.copyText_(
            element.textContent || ''
            ,() => new Notification('SUCCESS', 4000, container).Show_(
                window.structbxI18n ? window.structbxI18n.t('table.settings_api_copied') : 'Snippet copied to clipboard.')
            ,container
            ,window.structbxI18n ? window.structbxI18n.t('table.settings_api_copy_failed') : 'Could not copy the snippet.'
        );
    }

    populateColumnDisplaySelect(table_identifier, current_value, row){
        const select = dom.qs('#component_settings_general select[name="id_column_display"]');
        if(!select) return;
        const none_text = window.structbxI18n ? window.structbxI18n.t('table.settings_column_display_none') : 'None';
        dom.setHTML(select, `<option value="">${none_text}</option>`);

        this.tableColumn.read(table_identifier, '').then(response => {
            const columns = response.body.data || [];

            // The metadata JSON and the API snippets reuse this response to
            // avoid an extra request just to read the columns (#178).
            this.renderMetadataJson(row, columns);
            this.renderApiDocs(row, columns);

            if(columns.length < 1) return;
            for(const col of columns){
                dom.appendHTML(select, `<option value="${col.identifier}">${col.name}</option>`);
            }
            select.value = current_value || '';
        });
    }

    modifySettings(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_general form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check){
            wait.Off_();
            dom.empty('#component_settings_general .notifications');
            new Notification('WARNING', 5000, '#component_settings_general .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const name = dom.value('#component_settings_general input[name="name"]');
        const public_form = dom.value('#component_settings_general select[name="public_form"]');
        const description = dom.value('#component_settings_general textarea[name="description"]');
        const id_column_display = dom.value('#component_settings_general select[name="id_column_display"]');
        const state = dom.value('#component_settings_general select[name="state"]');
        const date_format = dom.value('#component_settings_general select[name="date_format"]');

        this.table.modify(table_identifier, name, public_form, description, id_column_display, state, date_format).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_general .notifications', 'target.table_edit');
            if(!result.Verify_()) return;
            dom.empty('#component_settings_general .notifications');
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.table_updated') : 'Table updated successfully.');

            // Apply the new preference synchronously so the data grid re-renders
            // with it, instead of waiting for readCurrentTableInfo's request to
            // return (#170).
            setDateFormatPreference(date_format);

            this.readSettings();
            this.readCurrentTableInfo();
            this.readSidebarTables();
            this.onChanged();
        });
    }

    preDeleteTable(){
        const table_name = dom.value('#component_settings_general input[name="name"]');
        dom.setHTML('#component_settings_delete strong.header', table_name);
        dom.setHTML('#component_settings_delete strong.name', table_name);
        dom.empty('#component_settings_delete .notifications');
        showModal('#component_settings_delete');
    }

    deleteTable(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        this.table.delete(table_identifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_delete .notifications', 'target.table_delete');
            if(!result.Verify_()) return;

            // The table keeps its metadata with a deleted_at mark, so the user can
            // undo the deletion from the table page instead of losing it.
            const i18n = window.structbxI18n;
            setFlash(
                'SUCCESS'
                ,i18n ? i18n.t('table_settings.table_deleted_undo') : 'Table deleted. You can restore it from the trash.'
            );
            window.location.href = `/`;
        });
    }

    // Duplicates the current table with its metadata (#189). The backend
    // answers the identifier of the copy, so the new table is added to the
    // sidebar without reloading the page.
    duplicateTable(){
        const i18n = window.structbxI18n;
        const source_identifier = this.getTableIdentifier();
        if(source_identifier == undefined){
            new Notification('WARNING').Show_(i18n ? i18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const name_input = dom.qs('#component_settings_duplicate input[name="duplicate_name"]');
        const new_name = (name_input ? name_input.value : '').trim();
        if(new_name.length < 3){
            new Notification('WARNING', 5000, '#component_settings_duplicate .notifications').Show_(
                i18n ? i18n.t('table.settings_duplicate_name_required') : 'The new table name must be at least 3 characters.');
            return;
        }

        const wait = new ElementState('#component_settings_duplicate .duplicate', true, 'button', new WaitAnimation().for_button);
        dom.empty('#component_settings_duplicate .notifications');

        this.table.duplicate(source_identifier, new_name).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_duplicate .notifications', 'target.table_duplicate');
            if(!result.Verify_()) return;

            if (name_input)
                name_input.value = '';

            // The copy is opened right away, so the user sees the new table
            // instead of a silent sidebar refresh (#189).
            const new_identifier = response.body ? response.body.identifier : '';
            const success_message = i18n ? i18n.t('table.settings_duplicate_success', {name: new_name}) : `Table "${new_name}" created.`;

            if(!new_identifier){
                new Notification('SUCCESS').Show_(success_message);
                this.readSidebarTables();
                return;
            }

            hideModal('#component_settings');
            setFlash('SUCCESS', success_message);
            window.location.href = `/table?t=${new_identifier}`;
        });
    }

    readPermissions(){
        const wait = new ElementState('#component_settings_permissions .notifications', false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }

        this.tablePermission.read(table_identifier).then(response => {
            wait.Off_();
            dom.empty('#component_settings_permissions .notifications');
            dom.empty('#component_settings_permissions table tbody');

            const result = new ResponseManager(response, '#component_settings_permissions .notifications', 'target.settings_permissions');
            if(!result.Verify_()) return;

            if(response.body.data.length < 1){
                new Notification('SUCCESS', 5000, '#component_settings_permissions .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }

            new UIElementsCreator('#component_settings_permissions table tbody', response.body.data).Build_(row => {
                const elements = [
                    `<th scope="row">${row.username}</th>`,
                    `<td scope="row">${this.options_permissions.ValueToOption_(row.read)}</td>`,
                    `<td scope="row">${this.options_permissions.ValueToOption_(row.add)}</td>`,
                    `<td scope="row">${this.options_permissions.ValueToOption_(row.modify)}</td>`,
                    `<td scope="row">${this.options_permissions.ValueToOption_(row.delete)}</td>`
                ];
                return new UIElementsPackage(`<tr permission-identifier="${row.identifier}"></tr>`, elements).Pack_();
            });
        });
    }

    preAddPermission(){
        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const select = new SelectOptions();
        this.tablePermission.readUsersOut(table_identifier).then(response => {
            try {
                const tmp = [];
                if(response.body.data.length < 1){
                    tmp.push(new OptionValue("", window.structbxI18n ? window.structbxI18n.t('settings.no_users_available') : 'No users available.'));
                } else {
                    for(const row of response.body.data){
                        tmp.push(new OptionValue(row.identifier, row.username));
                    }
                }
                select.options = tmp;
                select.Build_('#component_settings_permissions_add select[name="id_user"]');
                dom.empty('#component_settings_permissions_add .notifications');
                dom.value('#component_settings_permissions_add form select[name="read"]', "1");
                dom.value('#component_settings_permissions_add form select[name="add"]', "1");
                dom.value('#component_settings_permissions_add form select[name="modify"]', "1");
                dom.value('#component_settings_permissions_add form select[name="delete"]', "1");
                showModal('#component_settings_permissions_add');
            } catch(error){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.db_users_failed') : 'Could not access database users.');
                new Notification('WARNING', 0, '#component_settings_permissions_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.db_users_failed') : 'Could not access database users.');
            }
        });
    }

    addPermission(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_permissions_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_settings_permissions_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_settings_permissions_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);
        data.append('table-identifier', this.getTableIdentifier());

        this.tablePermission.add(data).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_permissions_add .notifications', 'target.table_permissions_add');
            if(!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.permission_created') : 'Table permission created successfully.');
            this.readPermissions();
            CleanForm('#component_settings_permissions_add form');
            hideModal('#component_settings_permissions_add');
        });
    }

    preModifyPermission(e){
        const wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const identifier = e.delegateTarget.getAttribute('permission-identifier');
        if(identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.permission_identifier_not_found') : 'Table permission identifier not found.');
            return;
        }

        this.tablePermission.readByIdentifier(identifier, table_identifier).then(response => {
            const result = new ResponseManager(response, '', 'target.table_permissions_modify');
            if(!result.Verify_()){
                wait.Off_();
                return;
            }

            if(response.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.permission_not_found') : 'Table permission not found.');
                wait.Off_();
                return;
            }

            dom.value('#component_settings_permissions_modify input[name="identifier"]', response.body.data[0].identifier);
            dom.value('#component_settings_permissions_modify input[name="id_user"]', response.body.data[0].username);
            dom.value('#component_settings_permissions_modify select[name="read"]', response.body.data[0].read);
            dom.value('#component_settings_permissions_modify select[name="add"]', response.body.data[0].add);
            dom.value('#component_settings_permissions_modify select[name="modify"]', response.body.data[0].modify);
            dom.value('#component_settings_permissions_modify select[name="delete"]', response.body.data[0].delete);

            wait.Off_();
            dom.removeClass('#component_settings_permissions_modify form', 'was-validated');
            showModal('#component_settings_permissions_modify');
        });
    }

    modifyPermission(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_permissions_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_settings_permissions_modify .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_settings_permissions_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);
        data.append('table-identifier', this.getTableIdentifier());

        this.tablePermission.modify(data).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_permissions_modify .notifications', 'target.table_permission_modify');
            if(!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.permission_updated') : 'Table permission updated successfully.');
            hideModal('#component_settings_permissions_modify');
            this.readPermissions();
        });
    }

    preDeletePermission(){
        const form = dom.qs('#component_settings_permissions_modify form');
        const data = form ? new FormData(form) : new FormData();
        const identifier = data.get('identifier');
        dom.value('#component_settings_permissions_delete input[name=identifier]', identifier);
        showModal('#component_settings_permissions_delete');
    }

    deletePermission(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_permissions_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const identifier = dom.value('#component_settings_permissions_delete input[name=identifier]');

        this.tablePermission.delete(identifier, table_identifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_permissions_delete .notifications', 'target.table_permission_delete');
            if(!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.permission_deleted') : 'Table permission deleted.');
            hideModal('#component_settings_permissions_delete');
            hideModal('#component_settings_permissions_modify');
            this.readPermissions();
        });
    }

    readRowPolicies(){
        const wait = new ElementState('#component_settings_row_policies .notifications', false, 'block', new WaitAnimation().for_block);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }

        this.rowPolicy.read(table_identifier).then(response => {
            wait.Off_();
            dom.empty('#component_settings_row_policies .notifications');
            dom.empty('#component_settings_row_policies table tbody');

            const result = new ResponseManager(response, '#component_settings_row_policies .notifications', 'target.settings_row_policies');
            if(!result.Verify_()) return;

            if(response.body.data.length < 1){
                new Notification('SUCCESS', 5000, '#component_settings_row_policies .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                return;
            }

            const policies = response.body.data;

            // Load current table columns, users, and groups in parallel
            Promise.all([
                this.tableColumn.read(table_identifier, ''),
                this.user.readAll(),
                this.group.readAll()
            ]).then(([colResponse, userResponse, groupResponse]) => {
                const tablesColMaps = {};
                const currentCols = (colResponse.body && colResponse.body.data) || [];
                tablesColMaps[table_identifier] = {};
                for(const col of currentCols){
                    tablesColMaps[table_identifier][col.identifier] = col;
                }

                // Build user map: identifier → username
                const userMap = {};
                if(userResponse.body && userResponse.body.data){
                    for(const u of userResponse.body.data){
                        userMap[u.identifier] = u.username;
                    }
                }

                // Build group map: identifier → group name
                const groupMap = {};
                if(groupResponse.body && groupResponse.body.data){
                    for(const g of groupResponse.body.data){
                        groupMap[g.identifier] = g.group;
                    }
                }

                // Iteratively load all linked table columns (for any path depth)
                const allLoadedTables = new Set([table_identifier]);

                const loadLinkedTablesIteratively = (callback) => {
                    const tablesToLoad = new Set();
                    for(const policy of policies){
                        if(!policy.filter_column || policy.filter_column.indexOf('>') === -1) continue;
                        const segments = policy.filter_column.split('>');
                        let curTableId = table_identifier;
                        for(let i = 0; i < segments.length - 1; i++){
                            const colMeta = tablesColMaps[curTableId] && tablesColMaps[curTableId][segments[i]];
                            if(colMeta && colMeta.link_to && !allLoadedTables.has(colMeta.link_to)){
                                tablesToLoad.add(colMeta.link_to);
                                allLoadedTables.add(colMeta.link_to);
                            }
                            if(colMeta){
                                curTableId = colMeta.link_to || curTableId;
                            } else {
                                break;
                            }
                        }
                    }

                    if(tablesToLoad.size === 0){
                        callback();
                        return;
                    }

                    const promises = Array.from(tablesToLoad).map(linkTo => {
                        return this.tableColumn.read(linkTo, '').then(resp => {
                            const cols = (resp.body && resp.body.data) || [];
                            tablesColMaps[linkTo] = {};
                            for(const col of cols){
                                tablesColMaps[linkTo][col.identifier] = col;
                            }
                        }).catch(() => {
                            tablesColMaps[linkTo] = {};
                        });
                    });

                    Promise.all(promises).then(() => {
                        loadLinkedTablesIteratively(callback);
                    });
                };

                loadLinkedTablesIteratively(() => {
                    // Resolve filter_column paths for all policies
                    for(const policy of policies){
                        if(!policy.filter_column){
                            policy.filter_column_name_full = '';
                            continue;
                        }
                        const segments = policy.filter_column.split('>');
                        const names = [];
                        let curTableId = table_identifier;
                        let prevLinkToTableName = '';
                        for(let i = 0; i < segments.length; i++){
                            const segId = segments[i];
                            const colMeta = tablesColMaps[curTableId] && tablesColMaps[curTableId][segId];
                            if(colMeta){
                                if(i === 0){
                                    names.push(colMeta.name);
                                } else {
                                    names.push(prevLinkToTableName ? colMeta.name + ' (' + prevLinkToTableName + ')' : colMeta.name);
                                }
                                prevLinkToTableName = colMeta.link_to_table_name || '';
                                curTableId = colMeta.link_to || curTableId;
                            } else {
                                names.push(segId);
                                break;
                            }
                        }
                        policy.filter_column_name_full = names.join(' > ');
                    }

                    // Resolve filter_value display for selection/user column types
                    const policyResolutions = {};
                    const linkToQuerySet = new Set();

                    for(const policy of policies){
                        if(policy.action_type !== 'filter' || !policy.filter_value) continue;
                        const placeholders = ['{current_user_id}', '{current_username}', '{user_type}', '{user_group}'];
                        if(placeholders.includes(policy.filter_value)) continue;

                        const segments = policy.filter_column ? policy.filter_column.split('>') : [];
                        let curTableId = table_identifier;
                        let finalColType = '';
                        let finalLinkTo = '';
                        for(let i = 0; i < segments.length; i++){
                            const colMeta = tablesColMaps[curTableId] && tablesColMaps[curTableId][segments[i]];
                            if(colMeta){
                                finalColType = colMeta.column_type || '';
                                finalLinkTo = colMeta.link_to || '';
                                curTableId = colMeta.link_to || curTableId;
                            } else break;
                        }
                        policyResolutions[policy.identifier] = {type: finalColType, linkTo: finalLinkTo};
                        if(finalColType === 'selection' && finalLinkTo) linkToQuerySet.add(finalLinkTo);
                    }

                    const doRender = (optionsMap) => {
                        new UIElementsCreator('#component_settings_row_policies table tbody', policies).Build_(row => {
                            const target_label = row.target_type == 'all'
                                ? (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_target_all') : 'All')
                                : row.target_type == 'user'
                                    ? (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_target_user') : 'User') + ': ' + (userMap[row.target_id] || row.target_id || '-')
                                    : row.target_type == 'group'
                                        ? (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_target_group') : 'Group') + ': ' + (groupMap[row.target_id] || row.target_id || '-')
                                        : row.target_type + ': ' + (row.target_id || '-');
                            const action_label = row.action_type == 'bypass'
                                ? (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_action_bypass') : 'Bypass')
                                : (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_action_filter') : 'Filter');
                            const columnDisplay = row.filter_column_name_full || row.filter_column_name || row.filter_column;
                            const policyRes = policyResolutions[row.identifier] || {};
                            let filterValueDisplay = row.filter_value;
                            if(policyRes.type === 'selection' && policyRes.linkTo && optionsMap[policyRes.linkTo] && optionsMap[policyRes.linkTo][row.filter_value]){
                                filterValueDisplay = optionsMap[policyRes.linkTo][row.filter_value];
                            } else if((policyRes.type === 'user' || policyRes.type === 'current-user') && userMap[row.filter_value]){
                                filterValueDisplay = userMap[row.filter_value];
                            }
                            const condition = row.action_type == 'filter'
                                ? (columnDisplay + ' ' + row.filter_operator + ' ' + filterValueDisplay)
                                : '-';
                            const active = row.is_active == 1
                                ? (window.structbxI18n ? window.structbxI18n.t('columns.yes') : 'Yes')
                                : (window.structbxI18n ? window.structbxI18n.t('columns.no') : 'No');

                            const elements = [
                                `<th scope="row">${row.policy_name || '-'}</th>`,
                                `<td>${target_label}</td>`,
                                `<td>${action_label}</td>`,
                                `<td>${condition}</td>`,
                                `<td>${active}</td>`
                            ];
                            return new UIElementsPackage(`<tr policy-identifier="${row.identifier}"></tr>`, elements).Pack_();
                        });
                    };

                    if(linkToQuerySet.size === 0){
                        doRender({});
                    } else {
                        const optionsMap = {};
                        const promises = Array.from(linkToQuerySet).map(linkTo => {
                            return this.table_data.readToLinkSelectionOptions(linkTo, '').then(response => {
                                optionsMap[linkTo] = {};
                                if(response.body.data && response.body.columns && response.body.columns.length > 1){
                                    const idCol = response.body.columns[0];
                                    const displayCol = response.body.columns[1];
                                    for(const row of response.body.data){
                                        optionsMap[linkTo][row[idCol]] = row[displayCol] || row[idCol];
                                    }
                                }
                            }).catch(() => {
                                optionsMap[linkTo] = {};
                            });
                        });
                        Promise.all(promises).then(() => doRender(optionsMap));
                    }
                });
            });
        });
    }

    preAddRowPolicy(){
        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const container = dom.qs('#component_settings_row_policies_add .filter-column-path-container');
        const hiddenInput = dom.qs('#component_settings_row_policies_add input[name="filter_column"]');
        this.renderColumnPathSelects(container, hiddenInput, table_identifier, '', (lastColType, lastLinkTo) => {
            dom.empty('#component_settings_row_policies_add .notifications');
            CleanForm('#component_settings_row_policies_add form');
            dom.value('#component_settings_row_policies_add select[name="is_active"]', "1");
            dom.value('#component_settings_row_policies_add select[name="priority"]', "0");
            dom.addClass('#component_settings_row_policies_add .target-id-row', 'd-none');
            dom.empty('#component_settings_row_policies_add .target-id-wrapper');
            dom.value('#component_settings_row_policies_add select[name="target_type"]', 'all');
            showElements('#component_settings_row_policies_add .filter-row');
            this.populateFilterValueField(
                dom.qs('#component_settings_row_policies_add .filter-value-wrapper'),
                '',
                '',
                ''
            );
            showModal('#component_settings_row_policies_add');
        });
    }

    populateTargetIdField(container, targetType, selectedValue){
        if(!container) return;
        dom.empty(container);
        if(targetType == 'all') return;

        if(targetType == 'user'){
            const select = dom.createFromHTML('<select class="form-select" name="target_id" required></select>');
            dom.appendHTML(select, '<option value="">' + (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_select_user') : 'Select user...') + '</option>');
            container.append(select);
            this.user.readAll().then(response => {
                if(response.body.data){
                    for(const user of response.body.data){
                        dom.appendHTML(select, `<option value="${user.identifier}">${user.username}</option>`);
                    }
                }
                if(selectedValue) select.value = selectedValue;
            });
        } else if(targetType == 'group'){
            const select = dom.createFromHTML('<select class="form-select" name="target_id" required></select>');
            dom.appendHTML(select, '<option value="">' + (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_select_group') : 'Select group...') + '</option>');
            container.append(select);
            this.group.readAll().then(response => {
                if(response.body.data){
                    for(const group of response.body.data){
                        dom.appendHTML(select, `<option value="${group.identifier}">${group.group}</option>`);
                    }
                }
                if(selectedValue) select.value = selectedValue;
            });
        } else if(targetType == 'user_type'){
            const select = dom.createFromHTML('<select class="form-select" name="target_id" required></select>');
            dom.appendHTML(select, '<option value="admin">admin</option>');
            dom.appendHTML(select, '<option value="default">default</option>');
            container.append(select);
            if(selectedValue) select.value = selectedValue;
        }
    }

    populateFilterValueField(wrapper, columnType, linkTo, selectedValue){
        dom.empty(wrapper);
        if(columnType == 'selection' || columnType == 'user' || columnType == 'current-user'){
            const select = dom.createFromHTML('<select class="form-select" name="filter_value"></select>');
            dom.appendHTML(select, '<option value="">' + (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_select_value') : 'Select value or placeholder...') + '</option>');
            dom.appendHTML(select, '<option value="{current_user_id}">{current_user_id}</option>');
            dom.appendHTML(select, '<option value="{current_username}">{current_username}</option>');
            dom.appendHTML(select, '<option value="{user_type}">{user_type}</option>');
            dom.appendHTML(select, '<option value="{user_group}">{user_group}</option>');
            dom.appendHTML(select, '<option value="" disabled>──────────</option>');
            if (wrapper) wrapper.append(select);
            if(columnType == 'user' || columnType == 'current-user'){
                this.user.readAll().then(response => {
                    if(response.body.data){
                        for(const user of response.body.data){
                            dom.appendHTML(select, `<option value="${user.identifier}">${user.username}</option>`);
                        }
                    }
                    if(selectedValue) select.value = selectedValue;
                });
            } else if(columnType == 'selection' && linkTo){
                this.linkSelectionOptionsSimple(select, linkTo, selectedValue);
            }
        } else {
            const input = dom.createFromHTML('<input type="text" class="form-control" name="filter_value" placeholder="e.g. {current_user_id}">');
            if (wrapper) wrapper.append(input);
            if(selectedValue) input.value = selectedValue;
        }
    }

    linkSelectionOptionsSimple(select, linkTo, selectedValue){
        this.table_data.readToLinkSelectionOptions(linkTo, '').then(response => {
            if(response.body.data && response.body.columns && response.body.columns.length > 1){
                const idCol = response.body.columns[0];
                const displayCol = response.body.columns[1];
                for(const row of response.body.data){
                    dom.appendHTML(select, `<option value="${row[idCol]}">${row[displayCol] || row[idCol]}</option>`);
                }
            }
            if(selectedValue) select.value = selectedValue;
        });
    }

    renderColumnPathSelects(container, hiddenInput, tableIdentifier, existingPath, callback){
        dom.empty(container);
        if (hiddenInput) hiddenInput.value = '';

        const segments = existingPath ? existingPath.split('>') : [];
        this.tableColumn.read(tableIdentifier, '').then(response => {
            if(!response.body.data || response.body.data.length === 0){
                if(callback) callback('', '');
                return;
            }
            const columns = response.body.data;
            this._buildPathLevel(container, hiddenInput, columns, tableIdentifier, segments, 0, callback);
        });
    }

    _buildPathLevel(container, hiddenInput, columns, tableIdentifier, segments, level, callback){
        const select = dom.createFromHTML(`<select class="form-select form-select-sm mb-1" data-level="${level}"></select>`);
        let options_html = '<option value="">' + (window.structbxI18n ? window.structbxI18n.t('table.settings_row_policy_select_column') : 'Select column...') + '</option>';
        for(const col of columns){
            const selected = (segments[level] === col.identifier) ? ' selected' : '';
            options_html += `<option value="${col.identifier}" data-column-type="${col.column_type || ''}" data-link-to="${col.link_to || ''}" data-table-name="${col.link_to_table_name || ''}"${selected}>${col.name}</option>`;
        }
        dom.setHTML(select, options_html);
        if (container) container.append(select);
        this._updatePathAndContinue(container, hiddenInput, columns, tableIdentifier, segments, level, callback);
    }

    _updatePathAndContinue(container, hiddenInput, columns, tableIdentifier, segments, level, callback){
        const selects = dom.qsa('select', container);
        const path = [];
        let lastColType = '';
        let lastLinkTo = '';
        for(const sel of selects){
            const val = sel.value;
            if(val){
                path.push(val);
                const opt = sel.selectedOptions[0];
                if(opt){
                    lastColType = opt.dataset.columnType || '';
                    lastLinkTo = opt.dataset.linkTo || '';
                }
            }
        }
        if (hiddenInput) hiddenInput.value = path.join('>');

        const currentSelect = dom.qs(`select[data-level="${level}"]`, container);
        if(!currentSelect || !currentSelect.value){
            if(callback) callback(lastColType, lastLinkTo);
            return;
        }

        const isLastSegment = (level === segments.length - 1);
        if(!isLastSegment && lastColType === 'selection' && lastLinkTo){
            this.tableColumn.read(lastLinkTo, '').then(linkedResp => {
                if(linkedResp.body.data){
                    this._buildPathLevel(container, hiddenInput, linkedResp.body.data, tableIdentifier, segments, level + 1, callback);
                }
            });
        } else if(level < segments.length - 1){
            const nextTable = lastLinkTo || tableIdentifier;
            this.tableColumn.read(nextTable, '').then(linkedResp => {
                if(linkedResp.body.data){
                    this._buildPathLevel(container, hiddenInput, linkedResp.body.data, tableIdentifier, segments, level + 1, callback);
                }
            });
        } else {
            if(callback) callback(lastColType, lastLinkTo);
        }
    }

    onPathLevelChange(e){
        const changedSelect = e.delegateTarget;
        const modal = changedSelect.closest('.modal');
        const container = dom.qs('.filter-column-path-container', modal);
        const hiddenInput = dom.qs('input[name="filter_column"]', modal);
        const level = parseInt(changedSelect.dataset.level, 10);
        const selectedOption = changedSelect.selectedOptions[0];
        const columnType = (selectedOption && selectedOption.dataset.columnType) || '';
        const linkTo = (selectedOption && selectedOption.dataset.linkTo) || '';

        for(const sel of dom.qsa('select', container)){
            if(parseInt(sel.dataset.level, 10) > level){
                sel.remove();
            }
        }

        const path = [];
        for(const sel of dom.qsa('select', container)){
            if(sel.value) path.push(sel.value);
        }
        if (hiddenInput) hiddenInput.value = path.join('>');

        if(columnType === 'selection' && linkTo){
            const tableIdentifier = this.getTableIdentifier();
            this.tableColumn.read(tableIdentifier, '').then(response => {
                if(!response.body.data) return;
                this.tableColumn.read(linkTo, '').then(linkedResp => {
                    if(linkedResp.body.data){
                        this._buildPathLevel(container, hiddenInput, linkedResp.body.data, tableIdentifier, [], level + 1, (lastType, lastLink) => {
                            const wrapper = dom.qs('.filter-value-wrapper', modal);
                            this.populateFilterValueField(wrapper, lastType || columnType, lastLink || linkTo, '');
                        });
                    }
                });
            });
        } else {
            const wrapper = dom.qs('.filter-value-wrapper', modal);
            this.populateFilterValueField(wrapper, columnType, linkTo, '');
        }
    }

    toggleTargetIdInput(e){
        const target_type = e.delegateTarget.value;
        const modal = e.delegateTarget.closest('.modal');
        const target_rows = dom.qsa('.target-id-row', modal);
        const container = dom.qs('.target-id-wrapper', modal);
        if(target_type == 'all'){
            dom.addClass(target_rows, 'd-none');
            dom.empty(container);
        } else {
            dom.removeClass(target_rows, 'd-none');
            this.populateTargetIdField(container, target_type);
        }
    }

    toggleFilterRows(e){
        const action_type = e.delegateTarget.value;
        const modal = e.delegateTarget.closest('.modal');
        if(action_type == 'bypass'){
            hideElements(dom.qsa('.filter-row', modal));
        } else {
            showElements(dom.qsa('.filter-row', modal));
        }
    }

    addRowPolicy(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_row_policies_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_settings_row_policies_add .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_settings_row_policies_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);
        data.append('table-identifier', this.getTableIdentifier());

        this.rowPolicy.add(data).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_row_policies_add .notifications', 'target.row_policy_add');
            if(!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.row_policy_created') : 'Row policy created successfully.');
            this.readRowPolicies();
            CleanForm('#component_settings_row_policies_add form');
            hideModal('#component_settings_row_policies_add');
        });
    }

    preModifyRowPolicy(e){
        const wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const identifier = e.delegateTarget.getAttribute('policy-identifier');
        if(identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.policy_identifier_not_found') : 'Row policy identifier not found.');
            return;
        }

        this.rowPolicy.readByIdentifier(identifier).then(response => {
            const result = new ResponseManager(response, '', 'target.row_policy_modify');
            if(!result.Verify_()){
                wait.Off_();
                return;
            }

            if(response.body.data.length < 1){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.policy_not_found') : 'Row policy not found.');
                wait.Off_();
                return;
            }

            const data = response.body.data[0];
            dom.value('#component_settings_row_policies_modify input[name="identifier"]', data.identifier);
            dom.value('#component_settings_row_policies_modify input[name="policy_name"]', data.policy_name || '');
            dom.value('#component_settings_row_policies_modify select[name="target_type"]', data.target_type);
            dom.value('#component_settings_row_policies_modify select[name="action_type"]', data.action_type);
            dom.value('#component_settings_row_policies_modify select[name="is_active"]', String(data.is_active));
            dom.value('#component_settings_row_policies_modify input[name="priority"]', data.priority || 0);

            if(data.target_type == 'all'){
                dom.addClass('#component_settings_row_policies_modify .target-id-row', 'd-none');
                dom.empty('#component_settings_row_policies_modify .target-id-wrapper');
            } else {
                dom.removeClass('#component_settings_row_policies_modify .target-id-row', 'd-none');
            }

            if(data.action_type == 'bypass'){
                hideElements('#component_settings_row_policies_modify .filter-row');
            } else {
                showElements('#component_settings_row_policies_modify .filter-row');
            }

            const filterPathContainer = dom.qs('#component_settings_row_policies_modify .filter-column-path-container');
            const filterHiddenInput = dom.qs('#component_settings_row_policies_modify input[name="filter_column"]');
            const filterPath = data.filter_column || '';

            this.renderColumnPathSelects(filterPathContainer, filterHiddenInput, table_identifier, filterPath, (lastColType, lastLinkTo) => {
                dom.value('#component_settings_row_policies_modify select[name="filter_operator"]', data.filter_operator || '=');
                this.populateFilterValueField(
                    dom.qs('#component_settings_row_policies_modify .filter-value-wrapper'),
                    lastColType,
                    lastLinkTo,
                    data.filter_value || ''
                );

                this.populateTargetIdField(
                    dom.qs('#component_settings_row_policies_modify .target-id-wrapper'),
                    data.target_type,
                    data.target_id || ''
                );

                wait.Off_();
                dom.removeClass('#component_settings_row_policies_modify form', 'was-validated');
                showModal('#component_settings_row_policies_modify');
            });
        });
    }

    modifyRowPolicy(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_row_policies_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const check = new FormChecker(e.target).Check_();
        if(!check){
            dom.empty('#component_settings_row_policies_modify .notifications');
            wait.Off_();
            new Notification('WARNING', 5000, '#component_settings_row_policies_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        const data = new FormData(e.target);
        data.append('table-identifier', this.getTableIdentifier());

        this.rowPolicy.modify(data).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_row_policies_modify .notifications', 'target.row_policy_modify');
            if(!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.row_policy_updated') : 'Row policy updated successfully.');
            hideModal('#component_settings_row_policies_modify');
            this.readRowPolicies();
        });
    }

    preDeleteRowPolicy(){
        const form = dom.qs('#component_settings_row_policies_modify form');
        const data = form ? new FormData(form) : new FormData();
        const identifier = data.get('identifier');
        dom.value('#component_settings_row_policies_delete input[name=identifier]', identifier);
        showModal('#component_settings_row_policies_delete');
    }

    deleteRowPolicy(e){
        e.preventDefault();

        const wait = new ElementState('#component_settings_row_policies_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('base.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const identifier = dom.value('#component_settings_row_policies_delete input[name=identifier]');

        this.rowPolicy.delete(identifier, table_identifier).then(response => {
            wait.Off_();
            const result = new ResponseManager(response, '#component_settings_row_policies_delete .notifications', 'target.row_policy_delete');
            if(!result.Verify_()) return;
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table_settings.row_policy_deleted') : 'Row policy deleted.');
            hideModal('#component_settings_row_policies_delete');
            hideModal('#component_settings_row_policies_modify');
            this.readRowPolicies();
        });
    }
}
