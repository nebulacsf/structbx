import { BaseController } from '../modules/base_controller.js';
import { CleanForm, normalizeDecimal } from '../classes/tools.js';
import { ResponseManager } from '../classes/response_manager.js';
import { ColumnType } from '../constants/column_types.js';
import { CSVReader } from '../classes/csv_reader.js';
import { I18n } from '../i18n/i18n.js';

import { TableData } from '../models/TableData.js';
import { TableColumn } from '../models/TableColumn.js';
import { getUrlSearchParam } from '../core/utils.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import * as dom from '../core/dom.js';
import { showModal } from '../core/modal.js';

export class DataImportController extends BaseController{
    constructor() {
        super();

        this.tableData = new TableData;
        this.tableColumn = new TableColumn;

        this.file_data = [];
        this.map_columns = {sources: [], targets: [], map: {}};
        this.column_names = {};
        this.column_types = {};
    }

    build(){
    }

    bindEvents(){
        dom.bind(document, 'click', '.data_import', (e) => {
            e.preventDefault();
            showModal('#component_data_import');
        });

        dom.bind(document, 'change', '#component_data_import input[name=file]', () => this.readFile());
        dom.bind(document, 'change', '#component_data_import select[name=separator]', () => this.readFile());
        dom.bind(document, 'change', '#component_data_import select.column', () => this.previsualizeData());

        dom.bind(document, 'submit', '#component_data_import form', e => this.submitImport(e));
    }

    readFile(){
        const file_input = dom.qs('#component_data_import input[name=file]');
        const separator = dom.value('#component_data_import select[name=separator]');

        new CSVReader(file_input, separator).Read((state, data) => {
            if(state == "ERROR"){
                dom.empty('#component_data_import .notifications');
                new Notification('WARNING', 5000, '#component_data_import .notifications').Show_(data);
                return;
            }

            this.file_data = data;
            this.setupMapColumns();
        });
    }

    setupMapColumns(){
        dom.empty('#component_data_import table.map tbody');

        const view_identifier = getUrlSearchParam('v');
        this.tableColumn.read(this.getTableIdentifier(), view_identifier || '').then(response => {
            const columns = response.body.data || [];
            let options = '';
            for(const column of columns){
                this.column_names[column.identifier] = column.name;
                this.column_types[column.identifier] = column.column_type;
                options += `<option value="${column.identifier}">${column.name}</option>`;
            }
            options += `<option value="">${window.structbxI18n ? window.structbxI18n.t('import.skip') : '-- SKIP --'}</option>`;

            for(const header of Object.keys(this.file_data[0])){
                const select = dom.createFromHTML(`<select class="form-select column" name="${header}">${options}</select>`);

                // Preselect the target column whose name matches the CSV header
                for (const option of dom.qsa('option', select))
                {
                    if (header.toLowerCase() == option.textContent.toLowerCase())
                    {
                        select.value = option.value;
                        break;
                    }
                }

                const row = dom.createFromHTML('<tr></tr>');
                dom.appendHTML(row, `<th scope="row">${header}</th>`);
                const cell = dom.createFromHTML('<td></td>');
                cell.append(select);
                dom.appendHTML(row, cell);
                dom.appendHTML('#component_data_import table.map tbody', row);
            }

            this.previsualizeData();
        });
    }

    previsualizeData(){
        dom.empty('#component_data_import table.previsualization thead tr');
        dom.empty('#component_data_import table.previsualization tbody');
        this.map_columns.sources = [];
        this.map_columns.map = {};

        for (const element of dom.qsa('#component_data_import .map .column'))
        {
            if (element.value == '')
                continue;
            const source = element.getAttribute('name');
            this.map_columns.sources.push(source);
            this.map_columns.map[source] = element.value;
        }

        let cont = 0;
        for(const row of this.file_data){
            if(cont > 5) break;

            if(cont == 0){
                let headers = '';
                for(const header of Object.keys(row)){
                    if(this.map_columns.sources.includes(header)){
                        const target = this.map_columns.map[header];
                        const target_name = this.column_names[target] || target;
                        headers += `<th>${window.structbxI18n ? window.structbxI18n.t('import.preview_header', {source: header, target: target_name}) : `${header} -> ${target_name}`}</th>`;
                    }
                }
                dom.appendHTML('#component_data_import table.previsualization thead tr', headers);
            }

            let elements = '';
            for(const header of Object.keys(row)){
                if(!this.map_columns.sources.includes(header))
                    continue;

                const target = this.map_columns.map[header];
                // The preview shows the value as it will be imported, so decimal
                // columns already show the normalized separator (#171).
                const value = this.column_types[target] == ColumnType.DecimalNumber
                    ? normalizeDecimal(row[header])
                    : row[header];

                elements += `<td>${value}</td>`;
            }
            dom.appendHTML('#component_data_import table.previsualization tbody', `<tr>${elements}</tr>`);
            cont++;
        }
    }

    sendData(){
        const final_data = [];
        for(const row of this.file_data){
            const elements = {};
            for(const header of Object.keys(row)){
                if(!this.map_columns.sources.includes(header))
                    continue;

                const target = this.map_columns.map[header];
                const value = row[header];

                // Decimal columns accept a dot as the decimal separator only,
                // so values imported from European spreadsheets ("3,14") are
                // normalized before sending them to the API (#171).
                elements[target] = this.column_types[target] == ColumnType.DecimalNumber
                    ? normalizeDecimal(value)
                    : value;
            }
            final_data.push(elements);
        }
        return final_data;
    }

    submitImport(e){
        e.preventDefault();

        dom.empty('#component_data_import_message .contents');

        const wait = new ElementState('#component_data_import form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('import.table_identifier_not_found') : 'Table identifier not found.');
            return;
        }

        const data = [
            {name: "table-identifier", value: table_identifier},
            {data: this.sendData()}
        ];

        this.tableData.importData(data).then(response => {
            wait.Off_();

            const result = new ResponseManager(response, '#component_data_import .notifications', 'target.data_import');
            if(!result.Verify_()) return;

            CleanForm(dom.qs('#component_data_import form'));
            const reload = dom.qs('#component_data_reload');
            if (reload)
                reload.click();
            showModal('#component_data_import_message');
            dom.appendHTML('#component_data_import_message .contents', `<p>${window.structbxI18n ? window.structbxI18n.t('import.message', {message: response.body.message}) : 'Message: ' + response.body.message}</p>`);
            dom.appendHTML('#component_data_import_message .contents', `<p>${window.structbxI18n ? window.structbxI18n.t('import.saved', {saved: response.body.saved}) : 'Total saved: ' + response.body.saved}</p>`);
            dom.appendHTML('#component_data_import_message .contents', `<p>${window.structbxI18n ? window.structbxI18n.t('import.errors', {errors: response.body.errors}) : 'Total not saved: ' + response.body.errors}</p>`);
            dom.appendHTML('#component_data_import_message .contents', `<p>${window.structbxI18n ? window.structbxI18n.t('import.error_lines', {error_lines: response.body.error_lines}) : 'Rows not saved: ' + response.body.error_lines}</p>`);
        });
    }
}
