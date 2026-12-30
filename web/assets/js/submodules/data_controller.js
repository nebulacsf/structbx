import { BaseController } from '../modules/base_controller.js';
import * as tools from '../classes/tools.js';
import * as DOME from '../classes/dom_elements.js';
import { ResponseManager } from '../classes/response_manager.js';
import { TableElements } from '../classes/table_elements.js';
import { I18n } from '../i18n/i18n.js';

import { TableData } from '../models/TableData.js';
import { TableColumn } from '../models/TableColumn.js';
import { Table } from '../models/Table.js';

import { ColumnType } from '../constants/column_types.js';
import { Request } from '../core/http.js';
import { ifUndefined } from '../core/utils.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { Notification } from '../core/notification.js';
import { FormChecker } from '../core/forms.js';
import { UIElementsCreator, UIElementsPackage } from '../core/ui.js';
import { createEdgeAutoScroller, nearestScrollable } from '../core/auto_scroll.js';
import * as dom from '../core/dom.js';
import { showModal, hideModal } from '../core/modal.js';
import { LinkedRecordDetail } from '../core/linked_record_detail.js';

// Sentinel used by the batch edit color selector to mean "keep the color each
// record already has", which is different from an empty value (clear) (#186).
const BATCH_COLOR_KEEP = '__keep__';

export class DataController extends BaseController{
    constructor(onChangedCallback = () => {}) {
        super();
        this.onChanged = onChangedCallback;

        this.tableData = new TableData;
        this.tableColumn = new TableColumn;
        this.table = new Table;

        this.notification.read = new Notification('WARNING', 5000, '#component_data_read .notifications');
        this.notification.add = new Notification('WARNING', 5000, '#component_data_add .notifications');
        this.notification.modify = new Notification('WARNING', 5000, '#component_data_modify .notifications');
        this.notification.delete = new Notification('WARNING', 5000, '#component_data_delete .notifications');

        this.changeInt = 0;
        this.changeIntInit = false;
        this.data_read_page = 1;
        this.data_read_limit = 20;
        this.data_read_page_end = false;
        // Signature (outerHTML) of every rendered row, keyed by record
        // identifier. A reload reuses the nodes that did not change instead of
        // rebuilding the whole table.
        this._renderedRowMarkup = new Map();
        // Context of the rendered table, used to detect a table or view change.
        this._renderedTableIdentifier = '';
        this._renderedViewIdentifier = '';
        this.users_in_database = {};
        this.read_mutex = false;
        // Last read requested while another one was in flight (see read()).
        this.pending_read_ = null;
        this.selectedRecords = new Set();
        // Identifiers of the records that must be highlighted once their row is
        // rendered, keyed by identifier with the reason of the highlight: a new
        // record, a modified one or a copy. The entry is consumed after the rows
        // are rendered, so the highlight works both when the reload is triggered
        // by the action itself and when it arrives through the long-poll.
        this.pendingHighlight = new Map();
        this._highlightTimer = null;
        this.batchEditIdentifiers = [];
        this.columnWidths = {};
        this.isDraggingCells = false;
        this.dragStartCell = null;
        this.cellSelectionRows = [];
        this.cellSelectionCols = [];
        this._justDraggedCells = false;
        this.colorsSelect =
        [
            {color: '#4361ee', html: `<span class='small' style='background-color:#4361ee;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.primary_blue') : 'Primary Blue'}</span>`},
            {color: '#3a0ca3', html: `<span class='small' style='background-color:#3a0ca3;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.dark_blue') : 'Dark Blue'}</span>`},
            {color: '#4cc9f0', html: `<span class='small' style='background-color:#4cc9f0;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.light_blue') : 'Light Blue'}</span>`},
            {color: '#7209b7', html: `<span class='small' style='background-color:#7209b7;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.purple') : 'Purple'}</span>`},
            {color: '#f72585', html: `<span class='small' style='background-color:#f72585;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.pink') : 'Pink'}</span>`},
            {color: '#2ec4b6', html: `<span class='small' style='background-color:#2ec4b6;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.turquoise') : 'Turquoise'}</span>`},
            {color: '#e71d36', html: `<span class='small' style='background-color:#e71d36;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.red') : 'Red'}</span>`},
            {color: '#ff9f1c', html: `<span class='small' style='background-color:#ff9f1c;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.orange') : 'Orange'}</span>`},
            {color: '#ffd166', html: `<span class='small' style='background-color:#ffd166;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.yellow') : 'Yellow'}</span>`},
            {color: '#06d6a0', html: `<span class='small' style='background-color:#06d6a0;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.green') : 'Green'}</span>`},
            {color: '#118ab2', html: `<span class='small' style='background-color:#118ab2;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.navy_blue') : 'Navy Blue'}</span>`},
            {color: '#073b4c', html: `<span class='small' style='background-color:#073b4c;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.night_blue') : 'Night Blue'}</span>`},
            {color: '#ef476f', html: `<span class='small' style='background-color:#ef476f;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.coral') : 'Coral'}</span>`},
            {color: '#9b5de5', html: `<span class='small' style='background-color:#9b5de5;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.lilac') : 'Lilac'}</span>`},
            {color: '#00bbf9', html: `<span class='small' style='background-color:#00bbf9;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.sky_blue') : 'Sky Blue'}</span>`},
            {color: '#00f5d4', html: `<span class='small' style='background-color:#00f5d4;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.cyan') : 'Cyan'}</span>`},
            {color: '#fee440', html: `<span class='small' style='background-color:#fee440;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.lime_yellow') : 'Lime Yellow'}</span>`},
            {color: '#f15bb5', html: `<span class='small' style='background-color:#f15bb5;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.hot_pink') : 'Hot Pink'}</span>`},
            {color: '#9b2226', html: `<span class='small' style='background-color:#9b2226;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.wine_red') : 'Wine Red'}</span>`},
            {color: '#005f73', html: `<span class='small' style='background-color:#005f73;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.teal') : 'Teal'}</span>`},
            {color: '#0a9396', html: `<span class='small' style='background-color:#0a9396;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.sea_green') : 'Sea Green'}</span>`},
            {color: '#94d2bd', html: `<span class='small' style='background-color:#94d2bd;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.pastel_green') : 'Pastel Green'}</span>`},
            {color: '#e9d8a6', html: `<span class='small' style='background-color:#e9d8a6;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.beige') : 'Beige'}</span>`},
            {color: '#ee9b00', html: `<span class='small' style='background-color:#ee9b00;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.ochre') : 'Ochre'}</span>`},
            {color: '#ca6702', html: `<span class='small' style='background-color:#ca6702;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.brown') : 'Brown'}</span>`},
            {color: '#bb3e03', html: `<span class='small' style='background-color:#bb3e03;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.terracotta') : 'Terracotta'}</span>`},
            {color: '#ae2012', html: `<span class='small' style='background-color:#ae2012;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.rust_red') : 'Rust Red'}</span>`},
            {color: '#9b5de5', html: `<span class='small' style='background-color:#9b5de5;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.vibrant_purple') : 'Vibrant Purple'}</span>`},
            {color: '#f3722c', html: `<span class='small' style='background-color:#f3722c;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.burnt_orange') : 'Burnt Orange'}</span>`},
            {color: '#577590', html: `<span class='small' style='background-color:#577590;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.blue_gray') : 'Blue Gray'}</span>`},
            {color: '#43aa8b', html: `<span class='small' style='background-color:#43aa8b;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.jade_green') : 'Jade Green'}</span>`},
            {color: '#90be6d', html: `<span class='small' style='background-color:#90be6d;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.lime_green') : 'Lime Green'}</span>`},
            {color: '#f9c74f', html: `<span class='small' style='background-color:#f9c74f;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.mustard_yellow') : 'Mustard Yellow'}</span>`},
            {color: '#f8961e', html: `<span class='small' style='background-color:#f8961e;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.pumpkin_orange') : 'Pumpkin Orange'}</span>`},
            {color: '#f94144', html: `<span class='small' style='background-color:#f94144;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.fire_red') : 'Fire Red'}</span>`},
            {color: '#277da1', html: `<span class='small' style='background-color:#277da1;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.cobalt_blue') : 'Cobalt Blue'}</span>`},
            {color: '#8338ec', html: `<span class='small' style='background-color:#8338ec;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.violet') : 'Violet'}</span>`},
            {color: '#3a86ff', html: `<span class='small' style='background-color:#3a86ff;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.bright_blue') : 'Bright Blue'}</span>`},
            {color: '#fb5607', html: `<span class='small' style='background-color:#fb5607;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.neon_orange') : 'Neon Orange'}</span>`},
            {color: '#ff006e', html: `<span class='small' style='background-color:#ff006e;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.neon_pink') : 'Neon Pink'}</span>`},
            {color: '#8338ec', html: `<span class='small' style='background-color:#8338ec;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.electric_purple') : 'Electric Purple'}</span>`},
            {color: '#3a86ff', html: `<span class='small' style='background-color:#3a86ff;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.electric_blue') : 'Electric Blue'}</span>`},
            {color: '#ffbe0b', html: `<span class='small' style='background-color:#ffbe0b;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.electric_yellow') : 'Electric Yellow'}</span>`},
            {color: '#fb5607', html: `<span class='small' style='background-color:#fb5607;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.electric_orange') : 'Electric Orange'}</span>`},
            {color: '#ff006e', html: `<span class='small' style='background-color:#ff006e;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.magenta') : 'Magenta'}</span>`},
            {color: '#4d908e', html: `<span class='small' style='background-color:#4d908e;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.grayish_green') : 'Grayish Green'}</span>`},
            {color: '#577590', html: `<span class='small' style='background-color:#577590;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.gray_blue') : 'Gray Blue'}</span>`},
            {color: '#f9844a', html: `<span class='small' style='background-color:#f9844a;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.salmon') : 'Salmon'}</span>`},
            {color: '#90be6d', html: `<span class='small' style='background-color:#90be6d;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.apple_green') : 'Apple Green'}</span>`},
            {color: '#f9c74f', html: `<span class='small' style='background-color:#f9c74f;color:#000;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.gold') : 'Gold'}</span>`},
            {color: '#43aa8b', html: `<span class='small' style='background-color:#43aa8b;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.emerald') : 'Emerald'}</span>`},
            {color: '#f3722c', html: `<span class='small' style='background-color:#f3722c;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.pumpkin') : 'Pumpkin'}</span>`},
            {color: '#577590', html: `<span class='small' style='background-color:#577590;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.slate') : 'Slate'}</span>`},
            {color: '#277da1', html: `<span class='small' style='background-color:#277da1;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.steel_blue') : 'Steel Blue'}</span>`},
            {color: '#f94144', html: `<span class='small' style='background-color:#f94144;color:#fff;padding:2px 8px;border-radius:4px;'>${window.structbxI18n ? window.structbxI18n.t('color.crimson') : 'Crimson'}</span>`}
        ];

        this.row_cell = (contents, columnIdentifier) => {
            const width = this.columnWidths[columnIdentifier] || 200;
            return `<div class="data-cell editable" column-identifier="${columnIdentifier}" style="width: ${width}px; flex: 0 0 ${width}px;">${contents}</div>`;
        }
        this.checkbox_cell = (identifier) => {
            return `<div class="data-cell checkbox-cell"><input type="checkbox" class="row-selector" value="${identifier}"></div>`;
        }
        // Row numbering cell (#175). It is intentionally not a .data-cell so it
        // stays out of the cell selection, copy and resize logic.
        this.row_number_cell = () => {
            return `<div class="row-number-cell" aria-hidden="true"></div>`;
        }
        // Header cell of a data column. `is_display` marks the column that holds
        // the display value of the table, so the shared column menu can offer
        // "remove display column" instead of "set as display column".
        this.column_cell = (identifier, contents, is_display = false) => {
            const width = this.columnWidths[identifier] || 200;
            const menu_label = window.structbxI18n ? window.structbxI18n.t('table.column_menu_label') : 'Column options';
            return `
                <div class="header-cell" column-identifier="${identifier}" style="width: ${width}px; flex: 0 0 ${width}px;">
                    <div class="header-content">
                        <span>${contents}</span>
                    </div>
                    <button type="button" class="header-menu-toggle"
                            data-column-identifier="${identifier}"
                            data-column-is-display="${is_display ? '1' : '0'}"
                            aria-haspopup="menu" aria-expanded="false"
                            title="${menu_label}" aria-label="${menu_label}">
                        <i class="bi bi-three-dots-vertical" aria-hidden="true"></i>
                    </button>
                    <div class="resize-handle"></div>
                </div>`;
        }

        this.column_placeholder = () => {
            return `
                <div class="" style="width: 200px; flex: 0 0 200px;">
                    <div class="placeholder-glow">
                        <span class="placeholder col-7 rounded-pill bg-secondary"></span>
                    </div>
                </div>`;
        }
        this.row_placeholder = () => {
            let cells = [
                `<div class="placeholder-glow" style="width: 200px; flex: 0 0 200px;">
                    <span class="placeholder col-9 rounded-pill bg-secondary"></span>
                </div>`
                ,`<div class="placeholder-glow" style="width: 200px; flex: 0 0 200px;">
                    <span class="placeholder col-5 rounded-pill bg-secondary"></span>
                </div>`
                ,`<div class="placeholder-glow" style="width: 200px; flex: 0 0 200px;">
                    <span class="placeholder col-9 rounded-pill bg-secondary"></span>
                </div>`
                ,`<div class="placeholder-glow" style="width: 200px; flex: 0 0 200px;">
                    <span class="placeholder col-5 rounded-pill bg-secondary"></span>
                </div>`
                ,`<div class="placeholder-glow" style="width: 200px; flex: 0 0 200px;">
                    <span class="placeholder col-9 rounded-pill bg-secondary"></span>
                </div>`
            ];
            cells.sort(() => Math.random() - 0.5);
            let final = '';
            for(const cell of cells)
                final += cell;
            return `<div class="data-row">${final}</div>`;
        }

        // Basic <td> row - creates a standard text cell with no special formatting.
        this.basic_row = (elements, row, column, link_color = undefined, columnIdentifier = '') => {
            // Get the header value from the row object using the specified column name.
            let header = row[column];

            // If a specific link color is provided and not an empty string, apply it to the header.
            if(link_color != undefined && link_color != "")
                header = tools.headerRowColor(link_color, row[column]);

            // Append the formatted header cell to the elements array.
            elements.push(this.row_cell(header, columnIdentifier));
        };

        // Header <td> row - creates a cell with styled text and color based on metadata.
        this.header_row = (elements, row, column, columnIdentifier = '') => {
            // Create a span element for the header.
            let header = `<span class="row-header">${row[column]}</span>`;

            // If there's specific color metadata for this column, apply it to the header.
            if(row["_structbx_column_colorHeader"] != undefined && row["_structbx_column_colorHeader"] != "")
                header = tools.headerRowColor(row["_structbx_column_colorHeader"], row[column]);

            // Append the formatted header cell to the elements array.
            elements.push(this.row_cell(header, columnIdentifier));
        };

        // User <td> row - creates a cell with user names based on their IDs in the users_in_database object.
        this.user_row = (elements, row, column, columnIdentifier = '') => {
            // Check if the user ID exists in the users_in_database object. If so, display the user's name; otherwise, display the user ID itself.
            if(this.users_in_database[row[column]] != undefined)
                elements.push(this.row_cell(this.users_in_database[row[column]], columnIdentifier));
            else
                elements.push(this.row_cell(row[column], columnIdentifier));
        };

        // Image <td> row - creates a cell with an image based on the filepath provided in the row object.
        this.image_row = (elements, row, column, columnIdentifier = '') => {
            // Construct the URL for the image file and append it to the elements array.
            elements.push(this.row_cell(`<img class="" src="/api/tables/data/file/read?filepath=${row[column]}&table-identifier=${this.getTableIdentifier()}" alt="${column}" width="100px">`, columnIdentifier));
        };

        // Date <td> row - renders Date, CreatedDate and UpdatedDate values with
        // the format of the UI language while the raw value is kept untouched
        // in the response data, so editing still sends the original (#170, #184).
        // The time is only appended when the value actually carries one, so a
        // value stored as "2024-05-31" is not shown as "13:45" or "00:00".
        this.date_row = (elements, row, column, columnIdentifier = '', with_time = false) => {
            const raw = row[column];
            const has_time = with_time && typeof raw === 'string' && /[ T]\d{1,2}:\d{2}/.test(raw);
            const formatted = has_time ? tools.formatDateTime(raw) : tools.formatDate(raw);
            elements.push(this.row_cell(`<span class="date-value">${formatted}</span>`, columnIdentifier));
        };

        // File <td> row - creates a cell with truncated text for files longer than 10 characters.
        this.file_row = (elements, row, column, columnIdentifier = '') => {
            // If the file length exceeds 10 characters, truncate it and append to the elements array.
            if(row[column].length > 10){
                let new_content = "";
                let max = row[column].length - 1;
                for(let i = max; i > max - 10; i--)
                    new_content = row[column][i] + new_content;

                elements.push(this.row_cell(new_content, columnIdentifier));
            }
            else
                // Otherwise, create a basic row with the file name.
                this.basic_row(elements, row, column, undefined, columnIdentifier);
        };

        // Selection <td> row - shows the display value of the linked record and
        // keeps the identifier of that record in the cell, so the preview card
        // and the read-only detail can load the whole record on demand. The
        // value is the only part of the row that opens a different dialog, so
        // it is the only one that carries the linked record data attributes.
        this.selection_row = (elements, row, column, columnMeta, link_color = undefined, is_header = false) => {
            const record_identifier = row[`_structbx_link_${columnMeta.identifier}`];

            // A value with no record behind it (an unresolved link or a
            // payload without the internal alias) keeps the plain cell.
            if(record_identifier == undefined || record_identifier === ''){
                if(is_header)
                    this.header_row(elements, row, column, columnMeta.identifier);
                else
                    this.basic_row(elements, row, column, link_color, columnMeta.identifier);
                return;
            }

            const color = is_header ? row["_structbx_column_colorHeader"] : link_color;
            const hint = window.structbxI18n ? window.structbxI18n.t('data.linked_preview_hint') : 'Click the value to see the full record';
            const classes = is_header ? 'selection-link-cell row-header' : 'selection-link-cell';

            let contents = `<span class="${classes}"`
                + ` data-linked-table="${dom.escapeHTML(columnMeta.link_to || '')}"`
                + ` data-linked-record="${dom.escapeHTML(record_identifier)}"`
                + ` data-linked-table-name="${dom.escapeHTML(columnMeta.link_to_table_name || '')}"`
                + ` title="${dom.escapeHTML(hint)}"`
                + ` role="button" tabindex="0">${dom.escapeHTML(row[column])}</span>`;

            if(color != undefined && color != "")
                contents = tools.headerRowColor(color, contents);

            elements.push(this.row_cell(contents, columnMeta.identifier));
        };

        this.build();
    }

    build(){
        this.clear();
        this.setupPlaceholders();

        this.colorSelectAdd = new DOME.CustomSelect('#component_data_add_colorHeader');
        this.colorSelectModify = new DOME.CustomSelect('#component_data_modify_colorHeader');

        this.colorSelectAdd.AddOption_('', window.structbxI18n ? window.structbxI18n.t('base.none_option') : '-- None --');
        this.colorSelectModify.AddOption_('', window.structbxI18n ? window.structbxI18n.t('base.none_option') : '-- None --');
        this.colorsSelect.forEach(colorOption => {
            this.colorSelectAdd.AddOption_(colorOption.color, colorOption.html);
            this.colorSelectModify.AddOption_(colorOption.color, colorOption.html);
        });
        this.colorSelectAdd.hiddenInput.setAttribute('name', '_structbx_column_colorHeader');
        this.colorSelectModify.hiddenInput.setAttribute('name', '_structbx_column_colorHeader');

        this._loadUsersInDatabase();
    }

    bindEvents(){
        // Pagination
        dom.on('#component_data_read .dynamic-table-wrapper', 'scroll', (e) => {
            const wrapper = e.currentTarget;
            if(wrapper.scrollTop + wrapper.clientHeight >= wrapper.scrollHeight){
                const body = dom.qs('#component_data_read #tableBody');
                if(body && body.children.length > 0)
                    this.read();
            }
        });

        // Data reload button
        dom.on('#component_data_reload', 'click', () => this.read(true));

        // Click on add data button
        dom.on(document, 'click', '.data_add', (e) => {
            e.preventDefault();
            this.preAdd();
        });

        // Add record
        dom.on('#component_data_add form', 'submit', (e) => {
            e.preventDefault();
            this.add(e);
        });

        // Read columns and data to modify (ignore checkbox clicks, cell drag
        // selection and the value of a selection cell, which opens the detail
        // of the linked record instead)
        dom.on(document, 'click', '#component_data_read .data-row', (e) => {
            if(e.target instanceof Element && e.target.closest('.row-selector, .checkbox-cell, .selection-link-cell'))
                return;
            if(this._justDraggedCells) return;
            e.preventDefault();
            this.preModify(e);
        });

        // ── Linked record preview and detail ────────────────────────────────

        // Hovering a selection value opens a preview card after a short delay.
        // mouseover/mouseout bubble, unlike mouseenter/mouseleave, so they can
        // be delegated from the document like the rest of the table events.
        dom.on(document, 'mouseover', '#component_data_read .selection-link-cell', (e) => {
            if(this.isDraggingCells) return;
            LinkedRecordDetail.showCard(e.delegateTarget);
        });

        dom.on(document, 'mouseout', '#component_data_read .selection-link-cell', (e) => {
            // Moving inside the same value, or into the card itself, must not
            // close the preview.
            const related = e.relatedTarget;
            if(related instanceof Element &&
                (e.delegateTarget.contains(related) || related.closest('.linked-record-card')))
                return;

            LinkedRecordDetail.scheduleHide();
        });

        // Clicking the value opens the read-only dialog of the linked record.
        // The drag guard keeps a cell selection from opening it.
        dom.on(document, 'click', '#component_data_read .selection-link-cell', (e) => {
            if(this._justDraggedCells) return;
            e.preventDefault();
            LinkedRecordDetail.openModal(
                e.delegateTarget.getAttribute('data-linked-table')
                ,e.delegateTarget.getAttribute('data-linked-record')
                ,e.delegateTarget.getAttribute('data-linked-table-name')
            );
        });

        // The value is focusable, so the dialog is also reachable from the keyboard.
        dom.on(document, 'keydown', '#component_data_read .selection-link-cell', (e) => {
            if(e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            LinkedRecordDetail.openModal(
                e.delegateTarget.getAttribute('data-linked-table')
                ,e.delegateTarget.getAttribute('data-linked-record')
                ,e.delegateTarget.getAttribute('data-linked-table-name')
            );
        });

        // Modify record
        dom.on('#component_data_modify form', 'submit', (e) => {
            e.preventDefault();
            this.modify(e);
        });

        // Read record to Delete
        dom.on('#component_data_modify .delete', 'click', (e) => {
            e.preventDefault();
            this.preDelete(e);
        });

        // Copy record identifier to the clipboard
        dom.on(document, 'click', '#component_data_modify .record_identifier', (e) => {
            e.preventDefault();
            this.copyRecordIdentifier_();
        });

        // Delete record (single or batch)
        dom.on('#component_data_delete form', 'submit', (e) => {
            e.preventDefault();
            const form = dom.qs('#component_data_delete form');
            if(form && form.getAttribute('data-batch-mode') === '1')
                this.batchDeleteRecords();
            else
                this.delete();
        });

        // Export Data
        dom.on(document, 'click', '.data_export', (e) => {
            e.preventDefault();
            showModal('#component_data_export');
        });

        dom.on('#component_data_export .export', 'click', (e) => {
            e.preventDefault();
            this.export();
        });

        // ── Selection events ────────────────────────────────────────────────

        // Row checkbox toggle
        dom.on(document, 'change', '#tableBody .row-selector', (e) => {
            const cb = e.delegateTarget;
            this.toggleSelection(cb.value, cb.checked);
        });

        // Select all checkbox (rendered with the header row, hence delegated)
        dom.on(document, 'change', '#selectAll', (e) => {
            if(e.target.checked)
                this.selectAll();
            else
                this.deselectAll();
        });

        // Batch Edit button
        dom.on('#batchActionsBar .batch-edit-mass', 'click', (e) => {
            e.preventDefault();
            this.preBatchEdit();
        });

        // Batch Edit form submit
        dom.on('#component_data_batch_edit form', 'submit', (e) => {
            e.preventDefault();
            this.batchEdit(e);
        });

        // Batch Delete button
        dom.on('#batchActionsBar .batch-delete-mass', 'click', (e) => {
            e.preventDefault();
            this.preBatchDelete();
        });

        // Batch Clear button
        dom.on('#batchActionsBar .batch-clear', 'click', (e) => {
            e.preventDefault();
            this.deselectAll();
        });

        // Batch Copy button
        dom.on('#batchActionsBar .batch-copy', 'click', (e) => {
            e.preventDefault();
            this.copySelectedCells();
        });

        // Batch Duplicate button
        dom.on('#batchActionsBar .batch-duplicate', 'click', (e) => {
            e.preventDefault();
            this.batchDuplicate();
        });

        // ── Cell drag-selection events ──────────────────────────────────────

        let dragStartPos = null;
        let hasDraggedCells = false;

        dom.on(document, 'mousedown', '#tableBody .data-cell:not(.checkbox-cell)', (e) => {
            // jQuery: $(e.target).is('.row-selector, .row-selector *, .editable *')
            // Only strict descendants of an .editable element cancel the drag.
            if(e.target instanceof Element && e.target.closest('.row-selector'))
                return;
            if(e.target instanceof Element && e.target !== e.delegateTarget && e.target.closest('.editable'))
                return;

            const cell = e.delegateTarget;
            const row = cell.closest('.data-row');
            const rows = dom.qsa('#tableBody .data-row');
            const rowIndex = rows.indexOf(row);
            const row_cells = row ? dom.qsa('.data-cell:not(.checkbox-cell)', row) : [];
            const colIndex = row_cells.indexOf(cell);

            dragStartPos = { x: e.clientX, y: e.clientY };
            hasDraggedCells = false;
            this.isDraggingCells = true;
            this.dragStartCell = { row: rowIndex, col: colIndex };
            this.cellSelectionRows = [rowIndex];
            this.cellSelectionCols = [colIndex];
            e.preventDefault();
        });

        // Keeps scrolling the table while the pointer stays near its border, so
        // cells outside the visible area can be selected in one gesture (#183).
        const cellAutoScroller = createEdgeAutoScroller(
            () => nearestScrollable(dom.qs('#component_data_read .dynamic-table-wrapper'), true),
            { on_scroll: (x, y) => this._extendCellSelection(x, y) }
        );

        dom.on(document, 'mousemove', (e) => {
            if(!this.isDraggingCells) return;
            if(!hasDraggedCells && dragStartPos) {
                const dx = Math.abs(e.clientX - dragStartPos.x);
                const dy = Math.abs(e.clientY - dragStartPos.y);
                if(dx < 3 && dy < 3) return;
                hasDraggedCells = true;
                this._applyCellSelection();
            }
            if(!hasDraggedCells) return;

            this._extendCellSelection(e.clientX, e.clientY);
            cellAutoScroller.update(e.clientX, e.clientY);
        });

        dom.on(document, 'mouseup', () => {
            if(!this.isDraggingCells) return;
            cellAutoScroller.stop();
            this.isDraggingCells = false;
            if(!hasDraggedCells) {
                this._clearCellSelection();
                this.updateBatchActions();
            } else {
                dom.removeClass('#dynamicTable', 'is-cell-selecting');
                this._syncRowCheckboxesFromCellSelection();
                this._justDraggedCells = true;
                setTimeout(() => { this._justDraggedCells = false; }, 0);
            }
            dragStartPos = null;
            hasDraggedCells = false;
        });

        window.addEventListener('keydown', (e) => {
            if((e.ctrlKey || e.metaKey) && e.key === 'c') {
                if(dom.qsa('#tableBody .data-cell.cell-selected').length > 0) {
                    e.preventDefault();
                    this.copySelectedCells();
                }
            }
            if(e.key === 'Escape') {
                this.deselectAll();
            }
        }, true);

        // mouseleave does not bubble, so the (static) #dynamicTable element is
        // bound directly instead of delegating through document.
        dom.on('#dynamicTable', 'mouseleave', () => {
            if(this.isDraggingCells && hasDraggedCells) {
                cellAutoScroller.stop();
                this.isDraggingCells = false;
                dom.removeClass('#dynamicTable', 'is-cell-selecting');
                this._syncRowCheckboxesFromCellSelection();
                this._justDraggedCells = true;
                setTimeout(() => { this._justDraggedCells = false; }, 0);
                dragStartPos = null;
                hasDraggedCells = false;
            }
        });

        // ── Column resize events ────────────────────────────────────────────

        let resizeData = null;

        dom.on(document, 'mousedown', '#component_data_read .resize-handle', (e) => {
            e.preventDefault();
            const handle = e.delegateTarget;
            const headerCell = handle.closest('.header-cell');
            const colIdentifier = headerCell ? headerCell.getAttribute('column-identifier') : null;
            if(!colIdentifier) return;

            const startX = e.clientX;
            const startWidth = headerCell.offsetWidth;

            resizeData = {
                headerCell,
                colIdentifier,
                startX,
                startWidth
            };

            handle.classList.add('active');
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
        });

        dom.on(document, 'mousemove', (e) => {
            if(!resizeData) return;

            const diff = e.clientX - resizeData.startX;
            let newWidth = resizeData.startWidth + diff;
            if(newWidth < 50) newWidth = 50;

            resizeData.headerCell.style.width = `${newWidth}px`;
            resizeData.headerCell.style.flex = `0 0 ${newWidth}px`;

            for(const cell of dom.qsa(`#tableBody .data-cell[column-identifier="${resizeData.colIdentifier}"]`)) {
                cell.style.width = `${newWidth}px`;
                cell.style.flex = `0 0 ${newWidth}px`;
            }

            resizeData.currentWidth = newWidth;
        });

        dom.on(document, 'mouseup', () => {
            if(!resizeData) return;

            if(resizeData.colIdentifier && resizeData.currentWidth){
                this.columnWidths[resizeData.colIdentifier] = Math.round(resizeData.currentWidth);
                this._saveColumnWidths();
            }

            const handle = dom.qs('.resize-handle', resizeData.headerCell);
            if(handle)
                handle.classList.remove('active');
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            resizeData = null;
        });

        // Start long polling for real-time updates
        const longPoll = () => {
            try {
                this.changeIntVerification().finally(() => {
                    setTimeout(longPoll, 500);
                });
            } catch(e) {
                console.error('Error en long-poll:', e);
                setTimeout(longPoll, 5000);
            }
        };
        longPoll();
    }

    clear()
    {
        // Clear previous data
        dom.empty('#component_data_read #headerRow');
        dom.empty('#component_data_read #tableBody');
        // A hard reset never keeps old signatures behind. The table/view
        // context is not reset here: clear() also runs in the middle of a hard
        // reload, where the context was already updated.
        this._renderedRowMarkup.clear();
        this._clearCellSelection();
        this._updateRecordsCounter();
        // Nothing rendered means nothing to highlight, so a hard reset drops the
        // pending copies instead of painting rows of another context later.
        this._clearPendingHighlight_();
    }

    _clearPendingHighlight_(){
        this.pendingHighlight.clear();
        if(this._highlightTimer){
            clearTimeout(this._highlightTimer);
            this._highlightTimer = null;
        }
    }

    // Number every rendered row after the checkbox column (#175).
    _refreshRowNumbers(){
        const rows = dom.qsa('#tableBody .data-row');
        let cont = 0;
        for(const row of rows){
            const cell = dom.qs('.row-number-cell', row);
            if(!cell) continue;
            cont++;
            cell.textContent = cont;
        }
    }

    // Records counter shown in the data header (#179).
    _updateRecordsCounter(){
        const counter = dom.qs('#records_counter');
        if(!counter)
            return;

        const num = dom.qs('.records-counter-num', counter);
        const total = dom.qsa('#tableBody .data-row .row-number-cell').length;
        const title = window.structbxI18n
            ? window.structbxI18n.t('table.records_shown', {count: total})
            : `${total} records loaded`;

        if(num) num.textContent = total;
        counter.setAttribute('title', title);
        counter.classList.toggle('d-none', total < 1);
    }

    setupPlaceholders(){
        for(let cont = 0; cont < 5; cont++){
            dom.appendHTML('#component_data_read #headerRow', this.column_placeholder());
            dom.appendHTML('#component_data_read #tableBody', this.row_placeholder());
        }
    }

    createColumn(response_data, id_column_display = ''){
        // Variables
        let keys = response_data.body.columns_meta.data;

        // Add checkbox column header as first column
        dom.appendHTML('#component_data_read #headerRow', `
            <div class="header-cell checkbox-cell" style="width:40px;flex:0 0 40px;">
                <input type="checkbox" id="selectAll" title="${window.structbxI18n ? window.structbxI18n.t('table.select_all') : 'Select all'}">
            </div>`
        );

        // Add row numbering header (#175)
        dom.appendHTML('#component_data_read #headerRow', `
            <div class="header-cell row-number-cell" title="${window.structbxI18n ? window.structbxI18n.t('table.row_number') : 'Row'}">#</div>`
        );

        // Setup columns meta
        new UIElementsCreator('#component_data_read #headerRow', keys)
        .Build_((column) => {
            if(column.identifier == "identifier")
                return undefined;

            if(column.visible == 0)
                return undefined;

            // Setup columns and icon
            let table_element_object = new TableElements(ifUndefined(column.column_type, ColumnType.Text), column, this.getTableIdentifier());
            let table_icon = table_element_object.GetIcon_(false);

            // Display column star indicator
            const is_display = !!(id_column_display && column.identifier === id_column_display);
            let display_mark = '';
            if(is_display){
                let tooltip = window.structbxI18n ? window.structbxI18n.t('table.column_display_indicator') : 'Display column';
                display_mark = ` <i class="bi bi-star-fill ms-1" style="color:#f59e0b;font-size:0.7rem;" title="${tooltip}"></i>`;
            }

            return [this.column_cell(column.identifier, table_icon + column.name + display_mark, is_display)];
        });
    }

    // Header color of a record, as returned by the data read endpoint.
    _rowColorHeader(row){
        const color = row ? (row._structbx_column_colorHeader || '') : '';
        return typeof color === 'string' ? color : '';
    }

    // Color each selected record currently has, read from the rows already
    // rendered in the table (#186).
    _selectedRowColors(){
        const colors = new Map();
        for(const identifier of this.selectedRecords){
            const row = document.getElementById(identifier);
            if(row)
                colors.set(identifier, row.getAttribute('data-color-header') || '');
        }
        return colors;
    }

    createRow(response_data, row)
    {
        let elements = [];

        // Add checkbox cell as first element for row selection
        elements.push(this.checkbox_cell(row.identifier));

        // Add row number cell (#175)
        elements.push(this.row_number_cell());

        // Loop through each column in the response_data.body.columns array.
        let key = 0;
        for(let column of response_data.body.columns){
            // Skip the internal aliases added by the read endpoint
            // (_structbx_column_*, the linked record identifiers and the
            // usernames of the user columns) and the identifier column, which
            // is rendered by its own cell.
            if(column.includes("_structbx_column") || column.includes("_structbx_link") || column.includes("_structbx_user") || column == "identifier")
                continue;

            // Get the metadata for this column. It is matched by name instead
            // of by index: columns_meta also contains hidden columns, so the
            // position inside the data response can diverge and point a date
            // cell at the metadata of a different column (#170).
            const columns_meta = (response_data.body.columns_meta && response_data.body.columns_meta.data) || [];
            let column_meta = columns_meta.find(meta => meta.name === column);

            // If there's metadata and a value exists for this column, process it based on its type.
            if(column_meta != undefined && row[column] != ""){
                let link_color = row[`_structbx_column_${column_meta.identifier}_colorHeader`];
                let colId = column_meta.identifier;

                // Determine the appropriate function to create the cell based on the column type.
                if(column_meta.column_type == ColumnType.Date)
                    this.date_row(elements, row, column, colId, false);
                else if(column_meta.column_type == ColumnType.Timestamp || column_meta.column_type == ColumnType.CreatedDate || column_meta.column_type == ColumnType.UpdatedDate)
                    this.date_row(elements, row, column, colId, true);
                else if(column_meta.column_type == ColumnType.Image)
                    this.image_row(elements, row, column, colId);
                else if(column_meta.column_type == ColumnType.File)
                    this.file_row(elements, row, column, colId);
                else if(column_meta.column_type == ColumnType.User || column_meta.column_type == ColumnType.CurrentUser)
                    this.user_row(elements, row, column, colId);
                else if(column_meta.column_type == ColumnType.Selection)
                    // Evaluated before the header branch: a selection column can
                    // also be the display column of the table, and it keeps the
                    // header style while gaining the clickable affordance.
                    this.selection_row(elements, row, column, column_meta, link_color, key == 0);
                else if(key == 0)
                    this.header_row(elements, row, column, colId);
                else
                    this.basic_row(elements, row, column, link_color, colId);
            }
            else
                // If no metadata or the value is empty, create a basic row.
                this.basic_row(elements, row, column, undefined, column_meta ? column_meta.identifier : '');

            key++;
        }

        // Return the array of formatted <td> cells.
        return elements;
    }

    // Builds the row element of a record outside the DOM, so it can be compared
    // with the rendered one before touching the table.
    _createRowNode_(response_data, row){
        const elements = this.createRow(response_data, row);
        // The record color is cached in the row so the batch edit can keep it
        // without one request per selected record (#186).
        return new UIElementsPackage(`<div id="${row.identifier}" class="data-row" identifier="${row.identifier}" data-color-header="${this._rowColorHeader(row)}"></div>`, elements).Pack_();
    }

    // Applies the fetched records to the body: rows whose markup did not change
    // keep their existing node, so a reload does not repaint them. In append
    // mode (infinite scroll) the rows already on screen are left untouched and
    // the new page is added at the end.
    _reconcileRows_(response_data, rows, append = false){
        const body = dom.qs('#component_data_read #tableBody');
        if(!body)
            return;

        const desired = [];
        for(const row of rows){
            const identifier = String(row.identifier);
            const candidate = this._createRowNode_(response_data, row);
            if(!candidate)
                continue;

            const markup = candidate.outerHTML;
            const current = document.getElementById(identifier);

            if(current && this._renderedRowMarkup.get(identifier) === markup){
                // Unchanged: the existing node keeps its checkbox state, its
                // images and its position.
                if(!append)
                    desired.push(current);
                continue;
            }

            if(current)
                current.replaceWith(candidate);

            // Selection is re-applied on the nodes that had to be rebuilt.
            if(this.selectedRecords.has(identifier)){
                candidate.classList.add('selected');
                const cb = dom.qs('.row-selector', candidate);
                if(cb) cb.checked = true;
            }

            // A brand new row fades in; a replaced one is already on screen.
            if(!current){
                candidate.classList.add('row-entering');
                candidate.addEventListener('animationend', () => candidate.classList.remove('row-entering'), {once: true});
                if(append)
                    body.appendChild(candidate);
            }

            this._renderedRowMarkup.set(identifier, markup);
            if(!append)
                desired.push(candidate);
        }

        if(!append)
            this._reorderBody_(desired);

        // Keep the signature map in sync with the rows the body actually holds.
        const rendered = new Set();
        for(const child of body.children){
            const identifier = child.getAttribute('identifier');
            if(identifier != null)
                rendered.add(identifier);
        }
        for(const identifier of [...this._renderedRowMarkup.keys()]){
            if(!rendered.has(identifier))
                this._renderedRowMarkup.delete(identifier);
        }
    }

    // Moves the body children into the requested order with the fewest possible
    // insertions. Moving a node preserves its state, unlike recreating it.
    _reorderBody_(nodes){
        const body = dom.qs('#component_data_read #tableBody');
        if(!body)
            return;

        let previous = null;
        for(const node of nodes){
            const next = previous ? previous.nextElementSibling : body.firstElementChild;
            if(next !== node)
                body.insertBefore(node, next);
            previous = node;
        }
    }

    // Removes the skeleton rows rendered while a page is being fetched.
    _removePlaceholders_(){
        const body = dom.qs('#component_data_read #tableBody');
        if(body){
            for(const child of [...body.children]){
                if(child.getAttribute('identifier') == null && child.classList.contains('data-row'))
                    child.remove();
            }
        }

        // The header skeletons live next to the real header cells, so they are
        // the children that are not a .header-cell.
        const header = dom.qs('#component_data_read #headerRow');
        if(header){
            for(const child of [...header.children]){
                if(!child.classList.contains('header-cell'))
                    child.remove();
            }
        }
    }

    // Removes the rows that are not part of the current result set.
    _removeStaleRows_(valid_identifiers){
        const body = dom.qs('#component_data_read #tableBody');
        if(!body)
            return;

        for(const child of [...body.children]){
            const identifier = child.getAttribute('identifier');
            if(identifier == null || valid_identifiers.has(identifier))
                continue;
            child.remove();
            this._renderedRowMarkup.delete(identifier);
        }
    }


    // `page` is the 0-based page index understood by the backend. Page 0 omits
    // the parameter, which is the same as asking for the first page.
    getPath = (page = 0) => {
        if(page < 1)
            return "";
        return `&page=${page}`;
    }

    // True when the table or the view changed since the body was rendered: the
    // header belongs to the previous dataset, so it must be rebuilt.
    _contextChanged_(){
        const table_identifier = this.getTableIdentifier() || '';
        const view_identifier = this.getViewIdentifier() || '';
        // Nothing rendered yet, the first load always renders everything.
        if(this._renderedTableIdentifier === '')
            return false;
        return table_identifier !== this._renderedTableIdentifier
            || view_identifier !== this._renderedViewIdentifier;
    }

    getBodyData = (response_data) => {
        if (response_data.body == undefined || response_data.body.data == undefined)
            return [];
        else
            return response_data.body.data;
    }

    freeMutex(){
        this.read_mutex = false;

        // A read asked for while this one was running is honoured now, with the
        // options of the last caller.
        if(this.pending_read_)
        {
            const pending = this.pending_read_;
            this.pending_read_ = null;
            this.read(pending.reload, pending.options);
        }
    }

    read = (reload = false, options = {}) => {
        try{
            // Verify mutex: a read already in flight cannot be nested, because
            // both would write the same body. The request is queued instead of
            // dropped, and the last caller wins, so a reload asked for while
            // another is running still happens.
            if(this.read_mutex){
                this.pending_read_ = {reload, options};
                return;
            }

            // Set mutex
            this.read_mutex = true;

            // A reload refreshes records, so cached linked records may be
            // outdated: the preview card must not reuse them.
            LinkedRecordDetail.clearCache();

            // Exit if end of results and no reload
            if(this.data_read_page_end && reload == false){
                this.freeMutex();
                return;
            }

            // A table or view change rebuilds the header, so it always needs a
            // hard reset even when the caller asked for a soft reload.
            const hard = (options && options.hard === true) || this._contextChanged_();

            // Page indexes to request. A reload refreshes every page that was
            // already loaded, the infinite scroll asks only for the next one.
            // The backend uses a fixed page size, so one request per page.
            const page_indexes = [];
            if(hard)
                page_indexes.push(0);
            else if(reload){
                for(let i = 0, total = Math.max(1, this.data_read_page); i < total; i++)
                    page_indexes.push(i);
            }
            else
                // The infinite scroll continues after the last rendered record.
                // With an empty body (only skeletons or nothing at all) the
                // first page is the correct one.
                page_indexes.push(dom.qs('#component_data_read #tableBody .data-row[identifier]') ? this.data_read_page : 0);

            if(hard)
                this.clear();

            // Skeletons are only rendered when the body has nothing to show: a
            // soft reload keeps the current rows on screen until the new ones
            // are reconciled.
            const body = dom.qs('#component_data_read #tableBody');
            if(!body || body.children.length < 1)
                this.setupPlaceholders();

            // A soft reload keeps the scroll position: recreating the rows
            // collapses the container and jumps back to the top.
            const wrapper = dom.qs('#component_data_read .dynamic-table-wrapper');
            const scroll_top = (!hard && wrapper) ? wrapper.scrollTop : 0;

            const responses = [];

            const fetch_page = (position) => {
                // Get path
                const path = this.getPath(page_indexes[position]);

                // Request
                this.tableData.readAll(this.getTableIdentifier(), this.getViewIdentifier(), path)
                .then((response_data) => {
                    // Clean
                    dom.empty('#component_data_read .notifications');

                    // Manage response
                    const result = new ResponseManager(response_data, '#component_data_read .notifications', 'target.data_read');
                    if(!result.Verify_()){
                        this.freeMutex();
                        return;
                    }

                    const data = this.getBodyData(response_data);
                    responses.push({response_data, data});

                    // A short page means the dataset ended, so the requested
                    // range stops there.
                    if(data.length >= this.data_read_limit && position + 1 < page_indexes.length)
                        fetch_page(position + 1);
                    else
                        this._commitRead_(reload, hard, responses, wrapper, scroll_top, page_indexes);
                })
                .catch(() => {
                    // Free mutex
                    this.freeMutex();

                    new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('data.error_occurred') : 'An error occurred.');
                });
            };

            fetch_page(0);
        } catch(error) {
            // Free mutex
            this.freeMutex();

            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('data.error_occurred') : 'An error occurred.');
            return;
        }
    };

    // Applies the pages fetched by read() to the table. Rows that did not change
    // keep their node, so a reload no longer repaints the whole body.
    _commitRead_(reload, hard, responses, wrapper, scroll_top, page_indexes = []){
        // Load cached column widths before rendering headers and rows
        this._loadColumnWidths();

        const response_data = responses.length > 0 ? responses[0].response_data : undefined;

        // Merge every fetched page into a single row list.
        let data = [];
        let last_page_full = false;
        for(const entry of responses){
            data = data.concat(entry.data);
            last_page_full = entry.data.length >= this.data_read_limit;
        }

        // The end of the dataset is only known when a page came back short.
        this.data_read_page_end = !last_page_full;

        // The skeletons of the first load are always replaced by real content.
        this._removePlaceholders_();

        // Results elements creator (Columns): the header is built only when it
        // has no real cells yet, which happens on a first load or after a hard
        // reset. A soft reload keeps the header it already has.
        const header_row = dom.qs('#component_data_read #headerRow');
        if(header_row && !dom.qs('.header-cell', header_row) && response_data && response_data.body.columns_meta != undefined){
            this.table.read(this.getTableIdentifier()).then((table_response) => {
                let id_column_display = '';
                if(table_response.body && table_response.body.data && table_response.body.data.length > 0){
                    id_column_display = table_response.body.data[0].id_column_display || '';
                }
                this.createColumn(response_data, id_column_display);
            });
        }

        // Rows that are no longer part of the result set (deleted or filtered
        // out) leave the body. The infinite scroll only appends a new page, so
        // nothing is removed in that route.
        const append = !reload && !hard;

        if(!append){
            const identifiers = new Set(data.map(row => String(row.identifier)));
            this._removeStaleRows_(identifiers);
        }

        // Row and column indexes of the cell selection are stale after a reload.
        if(reload && !hard)
            this._clearCellSelection();

        // Results elements creator (Rows): only new or changed rows are painted.
        if(data.length > 0)
            this._reconcileRows_(response_data, data, append);

        // Selection may hold records that are gone from the result set; the
        // batch actions must only count rows that are still on screen.
        if(!append){
            for(const identifier of [...this.selectedRecords]){
                if(!document.getElementById(identifier))
                    this.selectedRecords.delete(identifier);
            }
        }

        // Context of what is now rendered, so the next read can tell whether the
        // table or the view changed.
        this._renderedTableIdentifier = this.getTableIdentifier() || '';
        this._renderedViewIdentifier = this.getViewIdentifier() || '';

        // Row numbering and records counter (#175 / #179)
        this._refreshRowNumbers();
        this._updateRecordsCounter();
        this.updateBatchActions();

        // Restore the scroll position of a soft reload.
        if(scroll_top > 0 && wrapper)
            wrapper.scrollTop = scroll_top;

        // The copies of the batch duplicate action are painted once the rows are
        // rendered and the scroll is restored, so the highlight and its scroll
        // are not undone. Works on both reload routes (action or long-poll).
        this._highlightNewRows_();

        // Pagination state for the infinite scroll: the next request continues
        // right after the last page that was fetched.
        const last_page = page_indexes.length > 0 ? page_indexes[page_indexes.length - 1] : 0;
        this.data_read_page = last_page + 1;

        // Free mutex
        this.freeMutex();
    }

    updateRow(row_identifier){
        try{
            // Get Data Identifier
            if(row_identifier == undefined){
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('data.record_identifier_not_found') : 'Record identifier not found.');
                return;
            }

            dom.empty('#component_data_modify .notifications');

            // Request row
            this.tableData.readByIdentifier(row_identifier, this.getTableIdentifier(), this.getViewIdentifier())
            .then((response_data) => {
                // Manage response
                const result = new ResponseManager(response_data, '', 'target.data_read_secondary');
                if(!result.Verify_())
                    return;

                // Handle no results or zero results
                if(response_data.body.data.length < 1)
                    return;

                // Update row
                const row = document.getElementById(row_identifier);
                if(row){
                    const candidate = this._createRowNode_(response_data, response_data.body.data[0]);
                    if(!candidate)
                        return;

                    // The signature is taken before the selection classes are
                    // applied, so it matches the markup a later reload builds.
                    const markup = candidate.outerHTML;

                    // Selection is re-applied on the new node.
                    if(this.selectedRecords.has(row_identifier)){
                        candidate.classList.add('selected');
                        const cb = dom.qs('.row-selector', candidate);
                        if(cb) cb.checked = true;
                    }

                    row.replaceWith(candidate);

                    // The signature keeps the reconciliation from repainting a
                    // row that was just updated.
                    this._renderedRowMarkup.set(String(row_identifier), markup);

                    this._refreshRowNumbers();
                    this._updateRecordsCounter();

                    // A row that was just modified is marked right away, without
                    // waiting for a full reload. Only this row's pending entry is
                    // consumed, so entries of other rows stay queued for the read
                    // that paints them.
                    const identifier = String(row_identifier);
                    if(this.pendingHighlight.delete(identifier))
                        this._paintHighlight_([candidate]);
                }
            });

        }
        catch(error){
            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('data.error_with_detail', {error: error}) : `An error occurred: ${error}.`);
            return;
        }
    };

    _viewHasFilterOrSort(){
        const filters = dom.qs('#filters_count');
        const sorts = dom.qs('#sorts_count');
        return (filters && filters.textContent.trim() !== '') || (sorts && sorts.textContent.trim() !== '');
    }

    _getColumnWidthsCacheKey(){
        const tableId = this.getTableIdentifier();
        const viewId = this.getViewIdentifier();
        return `structbx_column_widths_${tableId}_${viewId || 'none'}`;
    }

    _loadColumnWidths(){
        const key = this._getColumnWidthsCacheKey();
        try {
            const stored = localStorage.getItem(key);
            this.columnWidths = stored ? JSON.parse(stored) : {};
        } catch(e) {
            this.columnWidths = {};
        }
    }

    _saveColumnWidths(){
        const key = this._getColumnWidthsCacheKey();
        try {
            localStorage.setItem(key, JSON.stringify(this.columnWidths));
        } catch(e) {
            // localStorage full or unavailable — silently ignore
        }
    }

    _loadUsersInDatabase(){
        this.database_user.readForm(this.getTableIdentifier()).then((response_data) => {
            if(response_data.body && response_data.body.data){
                for(const user of response_data.body.data){
                    this.users_in_database[user.identifier] = user.username;
                }
            }
        }).catch(() => {
            // Silently fail — user_row will fall back to showing the raw value
        });
    }

    changeIntVerification(){
        // Request
        return this.tableData.changeInt(this.changeInt, this.getTableIdentifier()).then((response_data) =>
        {
            const data = response_data.body.data;
            if(data != undefined && data.length > 0){
                if(!this.changeIntInit){
                    // Firs init of changeInit (only update changeInt value to the last element id)
                    this.changeInt = data[data.length - 1].id;
                    this.changeIntInit = true;
                } else {
                    // If there is new changeInt, refresh rows
                    let reload = false;
                    let updates = [];
                    let deletes = [];
                    for(let row of data) {
                        this.changeInt = row.id;
                        switch(row.operation){
                            case "insert":
                                reload = true;
                                break;
                            case "update":
                                updates.push(row.id_row);
                                break;
                            case "delete":
                                deletes.push(row.id_row);
                                break;
                            case "import":
                                reload = true;
                                break;
                        }
                    }
                    // If there are active filters/sorts, updateRow() is not safe:
                    // a changed row might no longer match the filter, or might
                    // need to move to a different sort position. Force a full
                    // reload to keep the view consistent.
                    if(reload || (updates.length > 0 && this._viewHasFilterOrSort())) {
                        // The reload reconciles the rows in place, so the
                        // selection and the scroll position survive a change
                        // coming from the long-poll.
                        this.read(true);
                    } else {
                        for(const id of deletes){
                            const row = document.getElementById(id);
                            if(row) row.remove();
                            this._renderedRowMarkup.delete(String(id));
                            this.selectedRecords.delete(id);
                        }
                        for(const id of updates)
                            this.updateRow(id);
                        this._refreshRowNumbers();
                        this._updateRecordsCounter();
                        this.updateBatchActions();
                    }
                }
            }
        });
    };

    // ── Selection methods ──────────────────────────────────────────────────

    toggleSelection(identifier, checked){
        if(checked){
            this.selectedRecords.add(identifier);
            const row = document.getElementById(identifier);
            if(row) row.classList.add('selected');
        } else {
            this.selectedRecords.delete(identifier);
            const row = document.getElementById(identifier);
            if(row) row.classList.remove('selected');
            const select_all = dom.qs('#selectAll');
            if(select_all) select_all.checked = false;
        }
        this.updateBatchActions();
    }

    selectAll(){
        for(const cb of dom.qsa('#tableBody .row-selector')){
            cb.checked = true;
            this.toggleSelection(cb.value, true);
        }
    }

    deselectAll(){
        for(const cb of dom.qsa('#tableBody .row-selector')){
            cb.checked = false;
        }
        this.selectedRecords.clear();
        const select_all = dom.qs('#selectAll');
        if(select_all) select_all.checked = false;
        dom.removeClass('#tableBody .data-row', 'selected');
        this._clearCellSelection();
        this.updateBatchActions();
    }

    updateBatchActions(){
        const rowCount = this.selectedRecords.size;
        const cellCount = dom.qsa('#tableBody .data-cell.cell-selected').length;
        const displayCount = rowCount || cellCount;
        const bar = dom.qs('#batchActionsBar');
        if(!bar) return;
        const editBtn = dom.qs('.batch-edit-mass', bar);
        const deleteBtn = dom.qs('.batch-delete-mass', bar);
        const copyBtn = dom.qs('.batch-copy', bar);
        const duplicateBtn = dom.qs('.batch-duplicate', bar);
        const countEl = dom.qs('.batch-count-num', bar);

        if(countEl) countEl.textContent = displayCount;
        if(displayCount > 0){
            bar.classList.remove('d-none');
            if(editBtn) editBtn.disabled = (rowCount === 0);
            if(deleteBtn) deleteBtn.disabled = (rowCount === 0);
            if(copyBtn) copyBtn.disabled = (cellCount === 0);
            if(duplicateBtn) duplicateBtn.disabled = (rowCount === 0);
        } else {
            bar.classList.add('d-none');
            if(editBtn) editBtn.disabled = true;
            if(deleteBtn) deleteBtn.disabled = true;
            if(copyBtn) copyBtn.disabled = true;
            if(duplicateBtn) duplicateBtn.disabled = true;
        }
    }

    // ── Cell selection helpers ────────────────────────────────────────────

    _applyCellSelection(){
        dom.addClass('#dynamicTable', 'is-cell-selecting');
        dom.removeClass('#tableBody .data-cell', 'cell-selected');
        const rows = dom.qsa('#tableBody .data-row');
        for(const r of this.cellSelectionRows){
            const row = rows[r];
            if(!row) continue;
            const cells = dom.qsa('.data-cell:not(.checkbox-cell)', row);
            for(const c of this.cellSelectionCols){
                if(cells[c]) cells[c].classList.add('cell-selected');
            }
        }
        this.updateBatchActions();
    }

    // Extends the current drag selection up to the cell under the pointer.
    // Also used while the container auto-scrolls, where the cell under the
    // pointer changes without a mousemove event (#183).
    _extendCellSelection(client_x, client_y){
        if(!this.dragStartCell) return;

        const target_cell = document.elementFromPoint(client_x, client_y);
        const cell = target_cell instanceof Element
            ? target_cell.closest('#tableBody .data-cell:not(.checkbox-cell)')
            : null;

        if(!cell) return;

        const row = cell.closest('.data-row');
        const rows = dom.qsa('#tableBody .data-row');
        const rowIndex = rows.indexOf(row);
        const row_cells = row ? dom.qsa('.data-cell:not(.checkbox-cell)', row) : [];
        const colIndex = row_cells.indexOf(cell);

        if(rowIndex < 0 || colIndex < 0) return;

        const start = this.dragStartCell;
        const minRow = Math.min(start.row, rowIndex);
        const maxRow = Math.max(start.row, rowIndex);
        const minCol = Math.min(start.col, colIndex);
        const maxCol = Math.max(start.col, colIndex);

        this.cellSelectionRows = [];
        this.cellSelectionCols = [];
        for(let r = minRow; r <= maxRow; r++) this.cellSelectionRows.push(r);
        for(let c = minCol; c <= maxCol; c++) this.cellSelectionCols.push(c);
        this._applyCellSelection();
    }

    _clearCellSelection(){
        dom.removeClass('#tableBody .data-cell', 'cell-selected');
        this.isDraggingCells = false;
        this.dragStartCell = null;
        this.cellSelectionRows = [];
        this.cellSelectionCols = [];
    }

    _syncRowCheckboxesFromCellSelection(){
        const rows = dom.qsa('#tableBody .data-row');
        for(const r of this.cellSelectionRows){
            const row = rows[r];
            if(!row) continue;
            const id = row.getAttribute('identifier');
            if(id && !this.selectedRecords.has(id)){
                const cb = dom.qs('.row-selector', row);
                if(cb) cb.checked = true;
                this.toggleSelection(id, true);
            }
        }
    }

    copySelectedCells(){
        const rows = dom.qsa('#tableBody .data-row');
        const selectedRows = this.cellSelectionRows;
        const selectedCols = this.cellSelectionCols;
        if(!selectedRows.length || !selectedCols.length) return;

        const lines = [];
        for(const r of selectedRows){
            const cells = dom.qsa('.data-cell:not(.checkbox-cell)', rows[r]);
            const cellTexts = [];
            for(const c of selectedCols){
                cellTexts.push(cells[c] ? cells[c].textContent : '');
            }
            lines.push(cellTexts.join('\t'));
        }
        const text = lines.join('\n');

        navigator.clipboard.writeText(text).then(() => {
            new Notification('SUCCESS').Show_(
                window.structbxI18n ? window.structbxI18n.t('data.copied') : 'Copied to clipboard.'
            );
        }).catch(() => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            new Notification('SUCCESS').Show_(
                window.structbxI18n ? window.structbxI18n.t('data.copied') : 'Copied to clipboard.'
            );
        });
    }

    // Copies the identifier of the record open in the modify modal (#record
    // identifier). The click handler is bound to the whole .record_identifier
    // row, so clicking the code or the button copies it.
    copyRecordIdentifier_(){
        const identifier_input = dom.qs('#component_data_modify input[name="identifier"]');
        const identifier = identifier_input ? identifier_input.value : '';
        const container = '#component_data_modify .notifications';

        if(!identifier){
            dom.empty(container);
            new Notification('WARNING', 5000, container).Show_(
                window.structbxI18n ? window.structbxI18n.t('data.record_identifier_not_found') : 'Record identifier not found.'
            );
            return;
        }

        const done = () => {
            dom.empty(container);
            new Notification('SUCCESS', 5000, container).Show_(
                window.structbxI18n ? window.structbxI18n.t('data.copied') : 'Copied to clipboard.'
            );
        };

        const failed = () => {
            dom.empty(container);
            new Notification('WARNING', 5000, container).Show_(
                window.structbxI18n ? window.structbxI18n.t('data.copy_identifier_failed') : 'Could not copy the identifier.'
            );
        };

        if(!navigator.clipboard || !navigator.clipboard.writeText){
            this.copyRecordIdentifierFallback_(identifier) ? done() : failed();
            return;
        }

        navigator.clipboard.writeText(identifier).then(done).catch(() => {
            this.copyRecordIdentifierFallback_(identifier) ? done() : failed();
        });
    }

    // Hidden textarea fallback for browsers without the async clipboard API.
    copyRecordIdentifierFallback_(text){
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        let copied = false;
        try {
            ta.select();
            copied = document.execCommand('copy');
        } catch(error) {
            copied = false;
        }
        document.body.removeChild(ta);
        return copied;
    }

    // ── Batch Edit ──────────────────────────────────────────────────────────

    preBatchEdit(){
        dom.empty('#component_data_batch_edit .notifications');
        const count_target = dom.qs('#component_data_batch_edit .batch-count-target');
        if(count_target) count_target.textContent = this.selectedRecords.size;

        this.batchEditIdentifiers = [...this.selectedRecords];

        // Setup form
        dom.empty('#component_data_batch_edit .form_input_header');
        dom.empty('#component_data_batch_edit table tbody');

        // Read columns
        this.tableColumn.read(this.getTableIdentifier(), this.getViewIdentifier())
        .then((response_data) => {
            const result = new ResponseManager(response_data, '', 'target.data_columns_read');
            if(!result.Verify_()) return;

            if(response_data.body.data.length < 1){
                new Notification('WARNING').Show_(
                    window.structbxI18n ? window.structbxI18n.t('data.create_columns_first') : 'You must create columns to add records.');
                return;
            }

            // Get color select for batch edit. "Keep" is the default so editing
            // columns does not wipe the color of every selected record (#186).
            dom.empty('#component_data_batch_edit_colorHeader');
            this.colorSelectBatchEdit = new DOME.CustomSelect('#component_data_batch_edit_colorHeader');
            this.colorSelectBatchEdit.AddOption_(BATCH_COLOR_KEEP, window.structbxI18n ? window.structbxI18n.t('table.batch_color_keep') : '-- Keep current color --');
            this.colorSelectBatchEdit.AddOption_('', window.structbxI18n ? window.structbxI18n.t('table.batch_color_none') : '-- No color --');
            this.colorsSelect.forEach(co => {
                this.colorSelectBatchEdit.AddOption_(co.color, co.html);
            });
            this.colorSelectBatchEdit.hiddenInput.setAttribute('name', '_structbx_column_colorHeader');
            this.colorSelectBatchEdit.setValue(BATCH_COLOR_KEEP);

            // Build rows: checkbox + field for each column
            new UIElementsCreator('#component_data_batch_edit table tbody', response_data.body.data)
            .Build_((row) => {
                if(row.identifier == "identifier"
                    || row.column_type == ColumnType.CreatedDate
                    || row.column_type == ColumnType.UpdatedDate
                    || row.column_type == ColumnType.Image
                    || row.column_type == ColumnType.File
                    || row.column_type == ColumnType.CurrentUser)
                    return undefined;

                let table_element_object = new TableElements(
                    ifUndefined(row.column_type, ColumnType.Text), row, this.getTableIdentifier());
                let table_icon = table_element_object.GetIcon_();
                let table_element;
                let elements = [];

                if(row.column_type == ColumnType.Selection){
                    table_element = dom.createFromHTML('<td></td>');
                    let cs = new DOME.CustomSelect(table_element);
                    cs.hiddenInput.setAttribute('name', row.identifier);
                    this.linkSelectionOptions(cs, row.link_to, row.name, '#component_data_batch_edit .notifications', '');
                } else if(row.column_type == ColumnType.User || row.column_type == ColumnType.CurrentUser) {
                    table_element = dom.createFromHTML('<td></td>');
                    let cs = new DOME.CustomSelect(table_element);
                    cs.hiddenInput.setAttribute('name', row.identifier);
                    this.linkUsersInDatabaseOptions(cs, '#component_data_batch_edit .notifications', '');
                } else {
                    table_element = dom.createFromHTML(table_element_object.Get_());
                    table_element.setAttribute('name', row.identifier);
                }

                elements.push(`<td class="batch-col-check"><input type="checkbox" name="_modify_col_${row.identifier}" value="${row.identifier}"></td>`);
                elements.push(`<th scope="row" class="batch-col-field">${table_icon}${row.name}</th>`);
                const field_cell = dom.createFromHTML('<td class="batch-col-field"></td>');
                field_cell.append(table_element);
                elements.push(field_cell);

                return new UIElementsPackage('<tr></tr>', elements).Pack_();
            });

            dom.removeClass('#component_data_batch_edit form', 'was-validated');
            showModal('#component_data_batch_edit');
        });
    }

    batchEdit(e){
        // Get form data
        const form = e.target;
        this.syncSimpleSelections_(form);
        const formData = new FormData(form);
        const checkedColumns = [];
        form.querySelectorAll('input[type="checkbox"][name^="_modify_col_"]:checked').forEach(cb => {
            checkedColumns.push(cb.value);
        });

        // A color change alone is a valid batch operation, so the column
        // requirement only applies when the color is left untouched (#186).
        const color_selection = formData.get('_structbx_column_colorHeader') || BATCH_COLOR_KEEP;
        const color_changed = color_selection !== BATCH_COLOR_KEEP;

        if(checkedColumns.length === 0 && !color_changed){
            dom.empty('#component_data_batch_edit .notifications');
            new Notification('WARNING', 5000, '#component_data_batch_edit .notifications').Show_(
                window.structbxI18n ? window.structbxI18n.t('table.batch_edit_nothing') : 'Select at least one column or change the color.');
            return;
        }

        let wait = new ElementState('#component_data_batch_edit form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        const current_colors = this._selectedRowColors();
        let success = 0;
        let errors = 0;
        let errorDetails = [];

        const processNext = (index) => {
            if(index >= this.batchEditIdentifiers.length){
                // Done
                wait.Off_();
                hideModal('#component_data_batch_edit');
                tools.CleanForm('#component_data_batch_edit form');
                if(success > 0){
                    new Notification('SUCCESS').Show_(
                        window.structbxI18n ? window.structbxI18n.t('table.batch_edit_success', {success: success}) : `${success} records updated.`);
                    this.deselectAll();
                    this.changeIntVerification();
                }
                if(errorDetails.length > 0){
                    new Notification('WARNING', 8000, '#component_data_batch_edit .notifications').Show_(
                        errorDetails.join('; '));
                }
                return;
            }

            const id = this.batchEditIdentifiers[index];
            // "Keep" resends each record's own color, otherwise the chosen one.
            const color_header = color_changed
                ? color_selection
                : (current_colors.has(id) ? current_colors.get(id) : '');

            const data = new FormData();
            data.append('table-identifier', table_identifier);
            data.append('identifier', id);
            data.append('_structbx_column_colorHeader', color_header);
            for(const colId of checkedColumns){
                data.append(colId, formData.get(colId) || '');
            }

            this.tableData.modify(data).then((rd) => {
                const result = new ResponseManager(rd, '', 'target.data_modify');
                if(result.Verify_()){
                    success++;
                } else {
                    errors++;
                    errorDetails.push(window.structbxI18n
                        ? window.structbxI18n.t('table.batch_edit_error', {identifier: id, error: rd.body.message || 'Unknown'})
                        : `Error updating ${id}: ${rd.body.message || 'Unknown'}`);
                }
                processNext(index + 1);
            });
        };

        processNext(0);
    }

    // ── Batch Delete ────────────────────────────────────────────────────────

    preBatchDelete(){
        const count = this.selectedRecords.size;
        for(const el of dom.qsa('.batch-delete-msg .batch-count-target'))
            el.textContent = count;
        dom.removeClass('.batch-delete-msg', 'd-none');
        dom.addClass('.single-delete-msg', 'd-none');
        const form = dom.qs('#component_data_delete form');
        if(form) form.setAttribute('data-batch-mode', '1');
        showModal('#component_data_delete');
    }

    batchDeleteRecords(){
        const identifiers = [...this.selectedRecords];
        const table_identifier = this.getTableIdentifier();
        let success = 0;
        let errors = 0;
        let wait = new ElementState('#component_data_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        const processNext = (index) => {
            if(index >= identifiers.length){
                wait.Off_();
                hideModal('#component_data_delete');
                dom.addClass('.batch-delete-msg', 'd-none');
                dom.removeClass('.single-delete-msg', 'd-none');
                const form = dom.qs('#component_data_delete form');
                if(form) form.removeAttribute('data-batch-mode');
                if(success > 0){
                    new Notification('SUCCESS').Show_(
                        window.structbxI18n ? window.structbxI18n.t('table.batch_delete_success', {success: success}) : `${success} records deleted.`);
                    this.deselectAll();
                    this.changeIntVerification();
                }
                if(errors > 0){
                    new Notification('WARNING', 8000, '#component_data_delete .notifications').Show_(
                        `${errors} deletion errors.`);
                }
                return;
            }

            const id = identifiers[index];
            this.tableData.delete(id, table_identifier).then((rd) => {
                const result = new ResponseManager(rd, '', 'target.data_delete');
                if(result.Verify_()){
                    success++;
                } else {
                    errors++;
                }
                processNext(index + 1);
            });
        };

        processNext(0);
    }

    // ── Batch Duplicate ─────────────────────────────────────────────────────

    batchDuplicate(){
        const identifiers = [...this.selectedRecords];
        if(identifiers.length < 1)
            return;

        const i18n = window.structbxI18n;
        const button = dom.qs('#batchActionsBar .batch-duplicate');
        const wait = new ElementState('#batchActionsBar .batch-duplicate', true, 'button', new WaitAnimation().for_button);
        dom.empty('#component_data_read .notifications');

        // One request for the whole selection: the backend copies every record
        // with a single INSERT ... SELECT and answers the new identifiers.
        const data = new FormData();
        data.append('table-identifier', this.getTableIdentifier());
        for(const identifier of identifiers)
            data.append('identifier', identifier);

        this.tableData.duplicate(data).then((response_data) => {
            wait.Off_();
            if(button) button.disabled = this.selectedRecords.size < 1;

            const result = new ResponseManager(response_data, '#component_data_read .notifications', 'target.data_duplicate');
            if(!result.Verify_())
                return;

            const body = response_data.body || {};
            const created = Array.isArray(body.identifiers) ? body.identifiers : [];
            const failed = parseInt(body.failed, 10) || 0;
            const missing = parseInt(body.missing, 10) || 0;
            const success = created.length;

            if(success > 0){
                for(const identifier of created)
                    this.pendingHighlight.set(String(identifier), 'duplicate');

                new Notification('SUCCESS').Show_(i18n
                    ? i18n.t('table.batch_duplicate_success', {success: success})
                    : `${success} records duplicated.`);
            }
            if(failed > 0 || missing > 0){
                const key = success > 0 ? 'table.batch_duplicate_partial' : 'table.batch_duplicate_error';
                const message = i18n
                    ? i18n.t(key, {success: success, failed: failed + missing})
                    : `${success} records duplicated, ${failed + missing} failed.`;
                new Notification('WARNING', 8000, '#component_data_read .notifications').Show_(message);
            }

            this.deselectAll();

            // The reload renders the copies, so the highlight can point at them
            // without waiting for the long-poll.
            if(success > 0)
                this.read(true);
        });
    }

    // Paints and reveals the records that were just written (created, modified
    // or duplicated). It runs after the rows of a reload are reconciled, so it
    // finds the nodes that were just painted.
    _highlightNewRows_(){
        if(this.pendingHighlight.size < 1)
            return;

        const body = dom.qs('#component_data_read #tableBody');
        if(!body)
            return;

        const nodes = [];
        // Only the creations and the copies deserve a warning when they are not
        // on screen: a modified row that left the view is the normal result of
        // a filter or a sort, and saying so would be noise.
        let hidden_add = 0;
        let hidden_duplicate = 0;
        for(const [identifier, reason] of this.pendingHighlight){
            const row = document.getElementById(identifier);
            if(!row || !body.contains(row)){
                if(reason === 'add')
                    hidden_add++;
                else if(reason === 'duplicate')
                    hidden_duplicate++;
                continue;
            }
            nodes.push(row);
        }

        const i18n = window.structbxI18n;
        const notify_hidden_ = (key, fallback) => {
            new Notification('WARNING', 8000, '#component_data_read .notifications').Show_(i18n ? i18n.t(key) : fallback);
        };

        if(nodes.length < 1){
            // Nothing to paint: the records were filtered out, moved away by the
            // active sort or live in a page that is not loaded yet.
            this.pendingHighlight.clear();
            if(hidden_add > 0)
                notify_hidden_('data.record_saved_hidden', 'The record was saved but is outside the current view.');
            else if(hidden_duplicate > 0)
                notify_hidden_('table.batch_duplicate_hidden', 'The copies are outside the current view.');
            return;
        }

        // Everything found is painted now, so the entries are dropped before the
        // animation ends to avoid painting the same rows again on the next read.
        this.pendingHighlight.clear();
        this._paintHighlight_(nodes);

        // Part of the written records is on screen, the rest is not.
        if(hidden_add > 0)
            notify_hidden_('data.record_saved_hidden', 'The record was saved but is outside the current view.');
        else if(hidden_duplicate > 0)
            notify_hidden_('table.batch_duplicate_hidden', 'The copies are outside the current view.');
    }

    // Runs the highlight animation on the given rows. It is the whole
    // confirmation of a write, so the view is only moved when the row is out of
    // sight: during a quick data entry the table must not jump away from where
    // the user is.
    _paintHighlight_(nodes){
        if(!nodes || nodes.length < 1)
            return;

        for(const row of nodes){
            row.classList.remove('row-highlight');
            // Reflow so the animation restarts when the same row is highlighted
            // twice in a row.
            void row.offsetWidth;
            row.classList.add('row-highlight');
        }

        if(!this._isRowInView_(nodes[0]))
            nodes[0].scrollIntoView({block: 'center', behavior: 'smooth'});

        if(this._highlightTimer)
            clearTimeout(this._highlightTimer);
        this._highlightTimer = setTimeout(() => {
            for(const row of nodes)
                row.classList.remove('row-highlight');
            this._highlightTimer = null;
        }, 1400);
    }

    // Tells whether a row is fully visible inside the scrollable area of the
    // table, so the highlight does not scroll a view the user is already seeing.
    _isRowInView_(row){
        const rect = row.getBoundingClientRect();
        const wrapper = dom.qs('#component_data_read .dynamic-table-wrapper');

        if(wrapper){
            const area = wrapper.getBoundingClientRect();
            return rect.top >= area.top && rect.bottom <= area.bottom;
        }

        const height = window.innerHeight || document.documentElement.clientHeight;
        return rect.top >= 0 && rect.bottom <= height;
    }

    setupColumn(row, elements, first, target, value = undefined, id_column_display = ''){
        // If column type is a NORMAL type
        let table_element_object = new TableElements(ifUndefined(row.column_type, ColumnType.Text), row, this.getTableIdentifier());
        let table_icon = table_element_object.GetIcon_();
        let table_element;

        if(row.column_type == ColumnType.Selection){
            table_element = dom.createFromHTML('<td></td>');
            let customSelect = new DOME.CustomSelect(table_element);
            customSelect.hiddenInput.setAttribute('name', row.identifier);
            // A value that does not exist yet is created in the linked table
            // without asking, as requested in #177.
            this.linkSelectionOptions(customSelect, row.link_to, row.name, `${target} .notifications`, value, '', true);
        }
        else if(row.column_type == ColumnType.User)
        {
            table_element = dom.createFromHTML('<td></td>');
            let customSelect = new DOME.CustomSelect(table_element);
            customSelect.hiddenInput.setAttribute('name', row.identifier);
            this.linkUsersInDatabaseOptions(customSelect, `${target} .notifications`, value);
        }
        else
        {
            table_element = dom.createFromHTML(table_element_object.Get_());
        }

        if(!table_element){
            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('data.table_element_create_error') : 'Error creating a table element.');
            return false;
        }

        // Display column star indicator
        let display_mark = '';
        if(id_column_display && row.identifier === id_column_display){
            let tooltip = window.structbxI18n ? window.structbxI18n.t('table.column_display_indicator') : 'Display column';
            display_mark = ` <i class="bi bi-star-fill ms-1" style="color:#f59e0b;font-size:0.7rem;" title="${tooltip}"></i>`;
        }

        // Final elements
        elements.push(`<th scope="row">${table_icon}${row.name}${display_mark}</th>`);
        elements.push(table_element);

        if(first){
            dom.appendHTML(`${target} .form_input_header`, `<h5 class="mb-2">${table_icon}${row.name}${display_mark}</h5>`);
            const header_target = dom.qs(`${target} .form_input_header`);
            if(header_target && table_element.firstElementChild)
                header_target.append(table_element.firstElementChild);
            return false;
        }

        return true;
    }

    preAdd(){
        try{
            dom.empty('#component_data_add .notifications');

            // Wait animation
            let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

            // Setup data columns
            dom.empty('#component_data_add .form_input_header');
            dom.empty('#component_data_add table tbody');

            // Fetch table info to get id_column_display
            this.table.read(this.getTableIdentifier()).then((table_response) => {
                let id_column_display = '';
                if(table_response.body && table_response.body.data && table_response.body.data.length > 0){
                    id_column_display = table_response.body.data[0].id_column_display || '';
                }

                // Read and setup columns
                this.tableColumn.read(this.getTableIdentifier(), this.getViewIdentifier())
                .then((response_data) => {
                    // Manage response
                    const result = new ResponseManager(response_data, '', 'target.data_columns_read');
                    if(!result.Verify_())
                        return;

                    // Handle zero results
                    if(response_data.body.data.length < 1){
                        wait.Off_();
                        new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('data.create_columns_first') : 'You must create columns to add records.');
                        return;
                    }

                    // Reorder: put display column first
                    let data = response_data.body.data;
                    if(id_column_display){
                        let displayIndex = data.findIndex(col => col.identifier === id_column_display);
                        if(displayIndex > 0){
                            let displayCol = data.splice(displayIndex, 1)[0];
                            data.unshift(displayCol);
                        }
                    }

                    // Results elements creator
                    let first = true;
                    new UIElementsCreator('#component_data_add table tbody', data)
                    .Build_((row) => {
                        if(row.identifier == "identifier" || row.column_type == ColumnType.CreatedDate || row.column_type == ColumnType.UpdatedDate || row.column_type == ColumnType.CurrentUser)
                            return undefined;

                        let elements = [];
                        if(!this.setupColumn(row, elements, first, '#component_data_add', undefined, id_column_display)){
                            first = false;
                            return;
                        }

                        return new UIElementsPackage('<tr></tr>', elements).Pack_();
                    });

                    wait.Off_();
                    dom.removeClass('#component_data_add form', 'was-validated');
                    showModal('#component_data_add');
                });
            });

        } catch(error) {
            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('data.error_with_detail', {error: error}) : `An error occurred: ${error}.`);
            return;
        }
    };

    add(e){
        // Wait animation
        let wait = new ElementState('#component_data_add form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            wait.Off_();
            dom.empty('#component_data_add .notifications');
            new Notification('WARNING', 5000, '#component_data_add .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        this.syncSimpleSelections_(dom.qs('#component_data_add form'));
        let data = new FormData(dom.qs('#component_data_add form'));
        data.append('table-identifier', this.getTableIdentifier());

        // Request
        this.tableData.add(data).then((response_data) =>
        {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_data_add .notifications', 'target.data_add');
            if(!result.Verify_())
                return;

            // The add endpoint answers the identifier of the new record. The row
            // highlight is the confirmation, so no toast is shown here: the
            // pending entry only warns if the new row lands outside the view.
            const created_identifier = response_data.body && response_data.body.message != undefined
                ? String(response_data.body.message).trim()
                : '';
            if(created_identifier !== '')
                this.pendingHighlight.set(created_identifier, 'add');

            hideModal('#component_data_add');
            tools.CleanForm('#component_data_add form');
            this.changeIntVerification();
        });
    }

    preModify(e){
        try{
            // Wait animation
            let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

            // Get Data ID
            let identifier = e.delegateTarget.getAttribute('identifier');
            const identifier_label = dom.qs('#component_data_modify .record_identifier .identifier');
            if(identifier == undefined){
                wait.Off_();
                if(identifier_label) identifier_label.textContent = '';
                new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('data.record_identifier_not_found') : 'Record identifier not found.');
                return;
            }
            const identifier_input = dom.qs('#component_data_modify input[name="identifier"]');
            if(identifier_input) identifier_input.value = identifier;
            // Read only display of the identifier so it can be reused against
            // the API (modify or delete by identifier). textContent keeps the
            // value from being parsed as HTML.
            if(identifier_label) identifier_label.textContent = identifier;

            // Setup form to modify
            dom.empty('#component_data_modify .form_input_header');
            dom.empty('#component_data_modify table tbody');
            dom.empty('#component_data_modify .notifications');

            // Fetch table info to get id_column_display
            this.table.read(this.getTableIdentifier()).then((table_response) => {
                let id_column_display = '';
                if(table_response.body && table_response.body.data && table_response.body.data.length > 0){
                    id_column_display = table_response.body.data[0].id_column_display || '';
                }

                // Read form to modify
                this.tableData.readByIdentifier(identifier, this.getTableIdentifier(), this.getViewIdentifier())
                .then((response_data) => {
                    // Manage response
                    const result = new ResponseManager(response_data, '', 'target.data_modify');
                    if(!result.Verify_()){
                        wait.Off_();
                        return;
                    }

                    // Handle no results or zero results
                    if(response_data.body.data.length < 1){
                        wait.Off_();
                        new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('table.no_results') : 'No results.');
                        return;
                    }

                    // Add values to columns_data
                    let data = response_data.body.columns_meta.data;
                    for(let it of data)
                        it.value = response_data.body.data[0][it.name];

                    // Reorder: put display column first
                    if(id_column_display){
                        let displayIndex = data.findIndex(col => col.identifier === id_column_display);
                        if(displayIndex > 0){
                            let displayCol = data.splice(displayIndex, 1)[0];
                            data.unshift(displayCol);
                        }
                    }

                    // Setup color header
                    this.colorSelectModify.setValue(response_data.body.data[0]._structbx_column_colorHeader);

                    // Results elements creator
                    let first = true;
                    new UIElementsCreator('#component_data_modify table tbody', data)
                    .Build_((row) => {
                        if(row.column_type == ColumnType.CreatedDate || row.column_type == ColumnType.UpdatedDate || row.column_type == ColumnType.CurrentUser)
                            return;

                        let elements = [];
                        if(!this.setupColumn(row, elements, first, '#component_data_modify', row.value, id_column_display)){
                            first = false;
                            return;
                        }

                        return new UIElementsPackage('<tr></tr>', elements).Pack_();
                    });

                    wait.Off_();
                    dom.removeClass('#component_data_modify form', 'was-validated');
                    showModal('#component_data_modify');
                });
            });

        } catch(error) {
            new Notification('ERROR').Show_(window.structbxI18n ? window.structbxI18n.t('data.error_with_detail', {error: error}) : `An error occurred: ${error}.`);
            return;
        }
    }

    modify(e){
        // Wait animation
        let wait = new ElementState('#component_data_modify form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Form check
        const check = new FormChecker(e.target).Check_();
        if(!check){
            wait.Off_();
            dom.empty('#component_data_modify .notifications');
            new Notification('WARNING', 5000, '#component_data_modify .notifications').Show_(window.structbxI18n ? window.structbxI18n.t('login.invalid_fields') : 'There are invalid fields.');
            return;
        }

        // Data collection
        this.syncSimpleSelections_(dom.qs('#component_data_modify form'));
        let data = new FormData(dom.qs('#component_data_modify form'));
        data.append('table-identifier', this.getTableIdentifier());

        // Request
        this.tableData.modify(data).then((response_data) => {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_data_modify .notifications', 'target.data_modify');
            if(!result.Verify_())
                return;

            // The long-poll repaints the row right away and the highlight is the
            // confirmation, so no toast is shown here.
            const modified_identifier = data.get('identifier');
            if(modified_identifier != undefined && String(modified_identifier).trim() !== '')
                this.pendingHighlight.set(String(modified_identifier).trim(), 'modify');

            hideModal('#component_data_modify');
            this.changeIntVerification();
        });
    }

    preDelete(){
        // Wait animation
        let wait = new ElementState('#wait_animation_page', true, 'block', new WaitAnimation().for_page);

        // Data
        let data = new FormData(dom.qs('#component_data_modify form'));
        const identifier = data.get('identifier');

        // Setup data to delete
        const identifier_input = dom.qs('#component_data_delete input[name=identifier]');
        if(identifier_input) identifier_input.value = identifier;
        dom.setHTML('#component_data_delete strong.identifier', identifier);
        showModal('#component_data_delete');
        wait.Off_();
    }

    delete(){
        // Wait animation
        let wait = new ElementState('#component_data_delete form button[type=submit]', true, 'button', new WaitAnimation().for_button);

        // Data
        const identifier = dom.value('#component_data_delete input[name=identifier]');

        // Request
        this.tableData.delete(identifier, this.getTableIdentifier())
        .then((response_data) => {
            wait.Off_();

            // Manage response
            const result = new ResponseManager(response_data, '#component_data_delete .notifications', 'target.data_delete');
            if(!result.Verify_())
                return;

            // The record is in the trash, so the toast carries an Undo that
            // restores it without leaving the grid. The request is only sent
            // when the user presses the button.
            const table_identifier = this.getTableIdentifier();
            const trash_identifier = response_data.body ? response_data.body.trash_identifier : '';
            const i18n = window.structbxI18n;

            if(trash_identifier)
            {
                new Notification('SUCCESS').ShowWithAction_(
                    i18n ? i18n.t('table.deleted_undo') : 'Deleted. You can undo this.',
                    i18n ? i18n.t('common.undo') : 'Undo',
                    () =>
                    {
                        this.tableData.restoreFromTrash(trash_identifier, table_identifier).then((restore_response) =>
                        {
                            const restore_result = new ResponseManager(restore_response, '', 'target.data_trash_restore');
                            if(restore_result.Verify_())
                                this.changeIntVerification();
                        });
                    }
                );
            }
            else
            {
                new Notification('SUCCESS').Show_(i18n ? i18n.t('data.record_deleted') : 'Record deleted.');
            }

            hideModal('#component_data_delete');
            hideModal('#component_data_modify');
            this.changeIntVerification();
        });
    }

    async export(){
        const wait = new ElementState('#component_data_export .export', false, 'button', new WaitAnimation().for_button);

        const table_identifier = this.getTableIdentifier();
        if(table_identifier == undefined){
            wait.Off_();
            return;
        }

        try {
            const response = await new Request(`/api/tables/data/read?table-identifier=${this.getTableIdentifier()}&view-identifier=${this.getViewIdentifier()}&export=true`).MakeHTTPRequest();
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            document.body.appendChild(a);
            a.style.display = 'none';
            a.href = url;
            const timestamp = new Date().getTime();
            a.download = `export_${timestamp}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            document.body.removeChild(a);

            wait.Off_();
            new Notification('SUCCESS').Show_(window.structbxI18n ? window.structbxI18n.t('data.export_successful') : 'Export successful.');
        } catch(error) {
            wait.Off_();
            new Notification('WARNING').Show_(window.structbxI18n ? window.structbxI18n.t('data.download_error', {error: error}) : `Error downloading file: ${error}.`);
        }
    }
}
