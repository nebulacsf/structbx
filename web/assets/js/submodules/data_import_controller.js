import { BaseController } from '../modules/base_controller.js';
import { CleanForm, normalizeDecimal } from '../classes/tools.js';
import { ResponseManager } from '../classes/response_manager.js';
import { ColumnType } from '../constants/column_types.js';
import { CSVReader } from '../classes/csv_reader.js';

import { TableData } from '../models/TableData.js';
import { TableColumn } from '../models/TableColumn.js';
import { getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import * as dom from '../core/dom.js';
import { showModal } from '../core/modal.js';

// Value of the "create a new column" option of the mapping select.
const NEW_COLUMN = '__new__';

const STEP_SOURCE = 1;
const STEP_MAPPING = 2;
const STEP_SUMMARY = 3;

function t_(key, params = undefined, fallback = '')
{
    if (window.structbxI18n)
        return window.structbxI18n.t(key, params);

    return fallback;
}

export class DataImportController extends BaseController{
    // onStructureChanged is called when the import created columns: the grid
    // header and the columns list only rebuild on a hard refresh, so a row-only
    // reload would leave the new columns out of the table.
    constructor(onStructureChanged = () => {}) {
        super();

        this.onStructureChanged = onStructureChanged;
        this.tableData = new TableData;
        this.tableColumn = new TableColumn;

        this.file_data = [];
        this.file_meta = {headers: [], file_name: '', skipped_rows: 0};
        this.map_columns = {sources: [], targets: [], map: {}};
        this.column_names = {};
        this.column_types = {};
        this.columns = [];
        this.step = STEP_SOURCE;
    }

    build(){
    }

    bindEvents(){
        dom.bind(document, 'click', '.data_import', (e) => {
            e.preventDefault();
            this.resetWizard();
            showModal('#component_data_import');
        });

        dom.bind(document, 'change', '#component_data_import input[name=file]', () => this.readFile());
        dom.bind(document, 'change', '#component_data_import select[name=separator]', () => this.readFile());
        dom.bind(document, 'change', '#component_data_import select.column', (e) => this.onColumnChange(e));
        dom.bind(document, 'input', '#component_data_import input.new-column-name', () => this.previsualizeData());

        dom.bind(document, 'click', '#component_data_import [data-import-action=next]', () => this.goNext());
        dom.bind(document, 'click', '#component_data_import [data-import-action=back]', () => this.goBack());

        dom.bind(document, 'submit', '#component_data_import form', e => this.submitImport(e));
    }

    resetWizard(){
        this.file_data = [];
        this.file_meta = {headers: [], file_name: '', skipped_rows: 0};
        this.map_columns = {sources: [], targets: [], map: {}};
        this.column_names = {};
        this.column_types = {};
        this.columns = [];
        this.step = STEP_SOURCE;

        dom.empty('#component_data_import .notifications');
        dom.empty('#component_data_import table.map tbody');
        dom.empty('#component_data_import table.previsualization thead tr');
        dom.empty('#component_data_import table.previsualization tbody');
        dom.empty('#component_data_import [data-import-summary=file]');

        CleanForm(dom.qs('#component_data_import form'));
        this.renderStep();
    }

    readFile(){
        const file_input = dom.qs('#component_data_import input[name=file]');
        const separator = dom.value('#component_data_import select[name=separator]');

        dom.empty('#component_data_import .notifications');

        new CSVReader(file_input, separator).Read((state, data, meta) => {
            if(state == "ERROR"){
                new Notification('WARNING', 5000, '#component_data_import .notifications').Show_(data);
                this.file_data = [];
                this.file_meta = {headers: [], file_name: '', skipped_rows: 0};
                this.renderFileSummary_();
                return;
            }

            this.file_data = data;
            this.file_meta = meta || {headers: [], file_name: '', skipped_rows: 0};

            if(this.file_meta.skipped_rows > 0)
            {
                new Notification('WARNING', 8000, '#component_data_import .notifications').Show_(
                    t_('import.rows_skipped_warning', {rows: this.file_meta.skipped_rows},
                        `${this.file_meta.skipped_rows} row(s) of the file were skipped because they do not match the number of columns of the header.`)
                );
            }

            this.renderFileSummary_();
            this.setupMapColumns();
        });
    }

    renderFileSummary_(){
        const container = dom.qs('#component_data_import [data-import-summary=file]');
        if(container == null)
            return;

        if(this.file_data.length == 0){
            dom.setHTML(container, this.file_meta.file_name == ''
                ? t_('import.no_file', {}, 'Select a file to continue.')
                : t_('import.no_rows', {}, 'The file does not contain any row with data.'));
            return;
        }

        dom.setHTML(container, t_('import.rows_detected',
            {rows: this.file_data.length, columns: this.file_meta.headers.length},
            `${this.file_data.length} rows and ${this.file_meta.headers.length} columns detected.`));
    }

    setupMapColumns(){
        dom.empty('#component_data_import table.map tbody');

        const view_identifier = getUrlSearchParam('v');
        this.tableColumn.read(this.getTableIdentifier(), view_identifier || '').then(response => {
            this.columns = response.body.data || [];
            this.column_names = {};
            this.column_types = {};

            let options = '';
            for(const column of this.columns){
                this.column_names[column.identifier] = column.name;
                this.column_types[column.identifier] = column.column_type;
                options += `<option value="${dom.escapeHTML(column.identifier)}">${dom.escapeHTML(column.name)}</option>`;
            }
            options += `<option value="${NEW_COLUMN}">${dom.escapeHTML(t_('import.create_new_column', {}, 'Create new column'))}</option>`;
            options += `<option value="">${dom.escapeHTML(t_('import.skip', {}, '-- SKIP --'))}</option>`;

            for(const header of Object.keys(this.file_data[0] || {})){
                const select = dom.createFromHTML(`<select class="form-select column" name="${dom.escapeHTML(header)}">${options}</select>`);

                // Preselect the target column whose name matches the CSV header
                let matched = false;
                for (const option of dom.qsa('option', select))
                {
                    if (option.value != NEW_COLUMN && option.value != '' &&
                        header.toLowerCase() == option.textContent.toLowerCase())
                    {
                        select.value = option.value;
                        matched = true;
                        break;
                    }
                }

                // A header without a target column is proposed as a new column
                // instead of being discarded silently.
                if (!matched)
                    select.value = NEW_COLUMN;

                const row = dom.createFromHTML('<tr></tr>');
                dom.appendHTML(row, `<th scope="row">${dom.escapeHTML(header)}</th>`);
                const cell = dom.createFromHTML('<td class="import-target"></td>');
                cell.append(select);

                const name_wrapper = dom.createFromHTML('<div class="import-new-column d-none"></div>');
                dom.appendHTML(name_wrapper,
                    `<input type="text" class="form-control new-column-name" maxlength="100" ` +
                    `placeholder="${dom.escapeHTML(t_('import.new_column_name', {}, 'New column name'))}" ` +
                    `value="${dom.escapeHTML(header)}">` +
                    `<span class="import-new-column__type">${dom.escapeHTML(t_('import.new_column_type', {}, 'Text'))}</span>`);

                cell.append(name_wrapper);
                dom.appendHTML(row, cell);
                dom.appendHTML('#component_data_import table.map tbody', row);
            }

            this.refreshNewColumnInputs_();
            this.previsualizeData();
            this.renderStep();
        });
    }

    // Shows the name input only for the headers that will create a column.
    refreshNewColumnInputs_(){
        for(const element of dom.qsa('#component_data_import .map .column')){
            const wrapper = element.closest('td')?.querySelector('.import-new-column');
            if(wrapper == null)
                continue;

            dom.toggleClass(wrapper, 'd-none', element.value != NEW_COLUMN);
        }
    }

    onColumnChange(){
        this.refreshNewColumnInputs_();
        this.previsualizeData();
    }

    // Collects the current state of the mapping form. Each source header is
    // either skipped, mapped to an existing column or mapped to a new one.
    collectMapping_(){
        const mapping = [];
        for (const element of dom.qsa('#component_data_import .map .column'))
        {
            const source = element.getAttribute('name');
            const target = element.value;
            if(target == '')
                continue;

            const name_input = element.closest('td')?.querySelector('input.new-column-name');
            mapping.push({
                source: source,
                target: target,
                is_new: target == NEW_COLUMN,
                name: name_input ? name_input.value.trim() : ''
            });
        }
        return mapping;
    }

    // Returns the first validation error of the mapping, or null when it is
    // valid: duplicate targets, empty or taken new column names, and required
    // columns without a source.
    validateMapping_(){
        const mapping = this.collectMapping_();
        const seen_targets = {};
        const used_names = {};

        for(const column of this.columns){
            used_names[String(column.name).toLowerCase()] = true;
        }

        for(const item of mapping){
            if(item.is_new){
                if(item.name == '')
                    return t_('import.mapping_empty_name', {source: item.source},
                        `The new column of ${item.source} needs a name.`);

                const normalized = item.name.toLowerCase();
                if(used_names[normalized])
                    return t_('import.mapping_taken_name', {name: item.name},
                        `The name ${item.name} is already used by another column.`);

                used_names[normalized] = true;
                continue;
            }

            if(seen_targets[item.target])
            {
                const target_name = this.column_names[item.target] || item.target;
                return t_('import.mapping_duplicate_target', {target: target_name},
                    `The target column ${target_name} is assigned to more than one source column.`);
            }
            seen_targets[item.target] = true;
        }

        for(const column of this.columns){
            if(column.required != 1 && column.required != '1')
                continue;

            if(!seen_targets[column.identifier])
                return t_('import.mapping_required_missing', {name: column.name},
                    `The required column ${column.name} is not mapped.`);
        }

        return null;
    }

    previsualizeData(){
        dom.empty('#component_data_import table.previsualization thead tr');
        dom.empty('#component_data_import table.previsualization tbody');

        const mapping = this.collectMapping_();
        this.map_columns.sources = mapping.map(item => item.source);
        this.map_columns.map = {};
        for(const item of mapping)
            this.map_columns.map[item.source] = item.target;

        let cont = 0;
        for(const row of this.file_data){
            if(cont > 5) break;

            if(cont == 0){
                let headers = '';
                for(const item of mapping){
                    const target_name = item.is_new
                        ? `${item.name || item.source} (${t_('import.new_column_type', {}, 'Text')})`
                        : (this.column_names[item.target] || item.target);
                    headers += `<th>${dom.escapeHTML(t_('import.preview_header', {source: item.source, target: target_name},
                        `${item.source} -> ${target_name}`))}</th>`;
                }
                dom.appendHTML('#component_data_import table.previsualization thead tr', headers);
            }

            let elements = '';
            for(const item of mapping){
                // The preview shows the value as it will be imported, so decimal
                // columns already show the normalized separator (#171).
                const value = this.isDecimalColumn_(item)
                    ? normalizeDecimal(row[item.source])
                    : (row[item.source] ?? '');

                elements += `<td>${dom.escapeHTML(value)}</td>`;
            }
            dom.appendHTML('#component_data_import table.previsualization tbody', `<tr>${elements}</tr>`);
            cont++;
        }
    }

    isDecimalColumn_(item){
        if(item.is_new)
            return false;

        return this.column_types[item.target] == ColumnType.DecimalNumber;
    }

    renderStep(){
        for(const panel of dom.qsa('#component_data_import .import-step')){
            dom.toggleClass(panel, 'd-none', Number(panel.getAttribute('data-import-step')) != this.step);
        }

        for(const marker of dom.qsa('#component_data_import .import-steps__item')){
            const marker_step = Number(marker.getAttribute('data-import-step-marker'));
            dom.toggleClass(marker, 'is-active', marker_step == this.step);
            dom.toggleClass(marker, 'is-done', marker_step < this.step);
        }

        dom.toggleClass(dom.qs('#component_data_import [data-import-action=back]'), 'd-none', this.step == STEP_SOURCE);
        dom.toggleClass(dom.qs('#component_data_import [data-import-action=next]'), 'd-none', this.step == STEP_SUMMARY);
        dom.toggleClass(dom.qs('#component_data_import [data-import-action=import]'), 'd-none', this.step != STEP_SUMMARY);

        if(this.step == STEP_SUMMARY)
            this.renderSummary_();
    }

    renderSummary_(){
        const container = dom.qs('#component_data_import #component_data_import_summary');
        if(container == null)
            return;

        const mapping = this.collectMapping_();
        const new_columns = mapping.filter(item => item.is_new);
        const skipped = (this.file_meta.headers || []).filter(header => !mapping.some(item => item.source == header));

        let contents = '';
        contents += `<dt>${dom.escapeHTML(t_('import.summary_source', {}, 'Source file'))}</dt>`;
        contents += `<dd>${dom.escapeHTML(this.file_meta.file_name || '')}</dd>`;
        contents += `<dt>${dom.escapeHTML(t_('import.summary_rows', {}, 'Rows to import'))}</dt>`;
        contents += `<dd>${this.file_data.length}</dd>`;
        contents += `<dt>${dom.escapeHTML(t_('import.summary_mapping', {}, 'Mapped columns'))}</dt>`;
        contents += `<dd>${mapping.length - new_columns.length}</dd>`;
        contents += `<dt>${dom.escapeHTML(t_('import.summary_new_columns', {}, 'Columns to create'))}</dt>`;
        contents += `<dd>${new_columns.length == 0 ? 0 : new_columns.map(item => dom.escapeHTML(item.name)).join(', ')}</dd>`;
        contents += `<dt>${dom.escapeHTML(t_('import.summary_skipped', {}, 'Skipped source columns'))}</dt>`;
        contents += `<dd>${skipped.length == 0 ? '0' : skipped.map(header => dom.escapeHTML(header)).join(', ')}</dd>`;

        dom.setHTML(container, contents);
    }

    goNext(){
        dom.empty('#component_data_import .notifications');

        if(this.step == STEP_SOURCE){
            if(this.file_data.length == 0){
                new Notification('WARNING', 5000, '#component_data_import .notifications').Show_(
                    this.file_meta.file_name == ''
                        ? t_('import.no_file', {}, 'Select a file to continue.')
                        : t_('import.no_rows', {}, 'The file does not contain any row with data.')
                );
                return;
            }
        }

        if(this.step == STEP_MAPPING){
            if(this.collectMapping_().length == 0){
                new Notification('WARNING', 6000, '#component_data_import .notifications').Show_(
                    t_('import.no_mapping', {}, 'Map at least one column to continue.')
                );
                return;
            }

            const error = this.validateMapping_();
            if(error != null){
                new Notification('WARNING', 6000, '#component_data_import .notifications').Show_(error);
                return;
            }
        }

        this.step = Math.min(this.step + 1, STEP_SUMMARY);
        this.renderStep();
    }

    goBack(){
        dom.empty('#component_data_import .notifications');
        this.step = Math.max(this.step - 1, STEP_SOURCE);
        this.renderStep();
    }

    // Rows are sent keyed by the target identifier for the existing columns and
    // by the CSV header for the new ones: the backend creates the columns first
    // and then translates those headers to the assigned identifiers.
    sendData(){
        const mapping = this.collectMapping_();
        const final_data = [];

        for(const row of this.file_data){
            const elements = {};
            for(const item of mapping){
                const value = row[item.source];

                // Decimal columns accept a dot as the decimal separator only,
                // so values imported from European spreadsheets ("3,14") are
                // normalized before sending them to the API (#171).
                elements[item.is_new ? item.source : item.target] = this.isDecimalColumn_(item)
                    ? normalizeDecimal(value)
                    : value;
            }
            final_data.push(elements);
        }

        return final_data;
    }

    buildNewColumnsPayload_(){
        return this.collectMapping_()
            .filter(item => item.is_new)
            .map(item => ({header: item.source, name: item.name}));
    }

    submitImport(e){
        e.preventDefault();

        if(this.step != STEP_SUMMARY)
            return;

        dom.empty('#component_data_import .notifications');

        const error = this.validateMapping_();
        if(error != null){
            new Notification('WARNING', 6000, '#component_data_import .notifications').Show_(error);
            return;
        }

        const wait = new ElementState('#component_data_import form button[data-import-action=import]', true, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(t_('import.table_identifier_not_found', {}, 'Table identifier not found.'));
            return;
        }

        const data = [
            {name: "table-identifier", value: table_identifier}
        ];

        const new_columns = this.buildNewColumnsPayload_();
        if(new_columns.length > 0)
            data.push({name: "new-columns", value: JSON.stringify(new_columns)});

        data.push({data: this.sendData()});

        this.tableData.importData(data).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_data_import .notifications', 'target.data_import');
            if(!result.Verify_()) return;

            const columns_created = Array.isArray(response.body.columns_created) ? response.body.columns_created : [];

            CleanForm(dom.qs('#component_data_import form'));

            if(columns_created.length > 0)
            {
                // New columns change the schema of the table, so the header and
                // the columns list have to be rebuilt, not only the rows.
                this.onStructureChanged();
            }
            else
            {
                const reload = dom.qs('#component_data_reload');
                if (reload)
                    reload.click();
            }

            dom.empty('#component_data_import_message .contents');
            dom.appendHTML('#component_data_import_message .contents',
                `<p>${dom.escapeHTML(t_('import.message', {message: response.body.message}, 'Message: ' + response.body.message))}</p>`);
            dom.appendHTML('#component_data_import_message .contents',
                `<p>${dom.escapeHTML(t_('import.saved', {saved: response.body.saved}, 'Total saved: ' + response.body.saved))}</p>`);
            dom.appendHTML('#component_data_import_message .contents',
                `<p>${dom.escapeHTML(t_('import.errors', {errors: response.body.errors}, 'Total not saved: ' + response.body.errors))}</p>`);
            dom.appendHTML('#component_data_import_message .contents',
                `<p>${dom.escapeHTML(t_('import.error_lines', {error_lines: response.body.error_lines}, 'Rows not saved: ' + response.body.error_lines))}</p>`);

            if(columns_created.length > 0)
            {
                const names = columns_created.map(column => column.name).join(', ');
                dom.appendHTML('#component_data_import_message .contents',
                    `<p>${dom.escapeHTML(t_('import.columns_created', {columns_created: names}, 'Columns created: ' + names))}</p>`);
            }

            this.resetWizard();
            showModal('#component_data_import_message');
        });
    }
}
