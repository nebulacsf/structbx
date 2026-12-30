import { BaseController } from './base_controller.js';
import { I18n } from '../i18n/i18n.js';
import { ResponseManager } from '../classes/response_manager.js';
import * as Tools from '../classes/tools.js';

import { Session } from '../models/Session.js';
import { ElementState, WaitAnimation } from '../core/loading.js';
import { SelectOptions, OptionValue } from '../core/select.js';
import { UIElementsPackage } from '../core/ui.js';
import { MenuManager } from '../core/menu.js';
import * as dom from '../core/dom.js';
import { initShell } from '../core/shell.js';
import { RESOURCE_STATE_OPTIONS, normalizeResourceState, stateBadgeClass, stateLabel } from '../constants/resource_states.js';

export class StartController extends BaseController {
    constructor() {
        super();
        this.session = new Session;
    }

    onDatabaseInfoLoaded(){
        this.readDatabaseInfo();
    }

    // The table cards belong to the open database, so they are read again
    // after the switch. The database information card is repainted by
    // readDatabaseInfo(), which runs through onDatabaseInfoLoaded().
    onDatabaseChanged_(){
        return this.readTables();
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
        new MenuManager('#menu_main', true);

        // The cards are painted once the boot sequence has resolved, so the
        // table list is filtered with the permissions already known instead of
        // being trimmed after the markup reached the page.
        super.start_().then(() => {
            this.readTables();
            wait.Off_();
        }).catch(() => wait.Off_());
    }

    readDatabaseInfo(){
        if(!this.currentDatabaseFullData) return;

        const data = this.currentDatabaseFullData;
        const card = dom.qs('#database_info_card');
        if (!card) return;

        const state_dot = dom.qs('.database_state_dot', card);
        const state_text = dom.qs('.database_state_text', card);
        if (state_dot)
            state_dot.dataset.state = normalizeResourceState(data.state);
        if (state_text)
            state_text.textContent = stateLabel(data.state);

        const setFieldText = (selector, value) => {
            const field = dom.qs(selector, card);
            if (field)
                field.textContent = value;
        };
        setFieldText('.database_created_at', data.created_at ? Tools.formatDateTime(data.created_at) : '-');
        setFieldText('.database_size', data.size != null ? data.size + ' MB' : '-');
        setFieldText('.database_directory_size', data.directory_size != null ? data.directory_size + ' MB' : '-');

        const description_row = dom.qs('.database_description_row', card);
        if(data.description){
            dom.removeClass(description_row, 'd-none');
            setFieldText('.database_description', data.description);
        } else {
            dom.addClass(description_row, 'd-none');
        }
        dom.removeClass(card, 'd-none');
    }

    bindEvents() {
        super.bindEvents();

        // SELECT options
        const options_states = new SelectOptions(
            RESOURCE_STATE_OPTIONS.map(option => new OptionValue(
                option.value
                ,window.structbxI18n ? window.structbxI18n.t(option.labelKey) : option.label
            ))
        );
        options_states.Build_('#component_tables_add select[name="state"]');
        options_states.Build_('#component_tables_modify select[name="state"]');

        const options_privacity = new SelectOptions
        ([
            new OptionValue("publico", window.structbxI18n.t('start.public'), true)
            ,new OptionValue("interno", window.structbxI18n.t('start.internal'))
        ]);
        options_privacity.Build_('#component_tables_add select[name="privacity"]');
        options_privacity.Build_('#component_tables_modify select[name="privacity"]');

        dom.bind(document, 'submit', '#component_tables_add form', (e) => {
            e.preventDefault();
            this.addTable(e, () => this.readTables());
        });

        // Table search / filter
        dom.bind(document, 'input', '#table_search', () => this.filterTables_());

        dom.bind(document, 'click', '#table_search_clear', () => {
            const search = dom.qs('#table_search');
            if (!search)
                return;

            search.value = '';
            dom.trigger(search, 'input');
            search.focus();
        });
    }

    // Hides the table cards whose name does not match the search box and shows
    // the clear button only while there is something to clear.
    filterTables_(){
        const search = dom.qs('#table_search');
        const query = search ? search.value.toLowerCase().trim() : '';
        const items = dom.qsa('#component_tables_read .contents [table-identifier]');
        let visibleCount = 0;

        for (const item of items) {
            const name = (dom.qs('h5', item)?.textContent || '').toLowerCase();
            const match = name.includes(query);
            item.style.display = match ? '' : 'none';
            if (match) visibleCount++;
        }

        const clear = dom.qs('#table_search_clear');
        if (clear)
            dom.toggleClass(clear, 'd-none', query === '');

        dom.remove('#component_tables_read .contents .app-empty__search');

        // With no tables at all readTables() already renders the empty state,
        // so the filter only reports a miss when there was something to filter.
        if (query !== '' && items.length > 0 && visibleCount === 0) {
            const note = window.structbxI18n.t('start.no_search_match');
            dom.appendHTML('#component_tables_read .contents', `
                <div class="app-empty app-empty__search">
                    <i class="bi bi-search"></i>
                    <span class="app-empty__text">${note}</span>
                </div>
            `);
        }
    }

    readTables(){
        // One read at a time: overlapping reads nest the ElementState of the
        // region and the inner one leaves its spinner on screen for good. A
        // late call shares the read in flight and asks for one more pass, so a
        // table added meanwhile always shows up.
        if(this.tables_read_)
        {
            this.tables_pending_ = true;
            return this.tables_read_;
        }

        // Wait animation
        let wait = new ElementState('#component_tables_read .notifications', false, 'block', new WaitAnimation().for_block);

        // Request: the favorites decide the order of the cards, so they are read
        // before the tables.
        this.tables_read_ = this.readFavorites_()
            .then(() => this.table.readAll())
            .then((response_data) => {
                // Clean
                wait.Off_();
                dom.empty('#component_tables_read .notifications');

                // Manage response
                const result = new ResponseManager(response_data, '#component_tables_read .notifications', 'target.tables_read');
                if(!result.Verify_())
                    return;

                // Cached so pinning a table only repaints the cards.
                this.tables_rows_ = response_data.body.data;
                this.renderTables_(this.tables_rows_);
            })
            .catch(() => wait.Off_())
            .then(() => {
                this.tables_read_ = null;

                if(this.tables_pending_)
                {
                    this.tables_pending_ = false;
                    return this.readTables();
                }
            });

        return this.tables_read_;
    };

    // Renders the table cards from an already read payload, so pinning a table
    // only repaints them instead of asking the server again.
    renderTables_(rows){
        if(!Array.isArray(rows) || !dom.qs('#component_tables_read'))
            return;

        // The permission filter runs on the data, not on the painted markup: a
        // table the group may not see is never inserted.
        rows = this.visibleTables_(rows);

        dom.empty('#component_tables_read .contents');

        if(rows.length < 1)
        {
            dom.appendHTML('#component_tables_read .contents', `
                <div class="app-empty">
                    <i class="bi bi-table"></i>
                    <p class="app-empty__text">${window.structbxI18n.t('start.no_tables')}</p>
                    <button class="btn btn-primary table_add">
                        <i class="bi bi-plus-lg me-1"></i>
                        ${window.structbxI18n.t('start.create_table')}
                    </button>
                </div>
            `);
            return;
        }

        // Results elements creator
        dom.addClass('#component_tables_read .contents', 'd-none');
        let elements = []; let cont = 0;
        for(let row of this.sortFavoritesFirst_(rows, 'table'))
        {
            const state_badge_class = stateBadgeClass(row.state);
            const state_text = stateLabel(row.state);
            const public_icon = row.public_form == 1
                ? '<span class="badge bg-info ms-1" title="' + window.structbxI18n.t('start.public_form_enabled') + '"><i class="bi bi-globe"></i></span>'
                : '';
            const created_html = row.created_at
                ? '<small class="text-muted d-block mt-1"><i class="bi bi-calendar-event"></i> ' + window.structbxI18n.t('start.created_at') + ': ' + Tools.formatDateTime(row.created_at) + '</small>'
                : '';

            if(cont < 2)
            {
                    elements.push(`
                        <div class="col-md-4 col-lg-3 mb-4" table-identifier="${row.identifier}">
                            <div class="card card-table-item h-100 shadow-sm d-flex flex-column${this.isFavorite_('table', row.identifier) ? ' is-favorite' : ''}">
                                ${this.favoriteButton_('table', row.identifier, 'favorite-toggle--card')}
                                <a href="/table?t=${row.identifier}" class="p-3 flex-grow-1 text-decoration-none text-dark">
                                    <div class="d-flex align-items-center gap-2 mb-2">
                                        <span class="badge ${state_badge_class}">${state_text}</span>
                                        ${public_icon}
                                    </div>
                                    <div class="border-start border-3 border-primary ps-2">
                                        <h5 class="mb-1">${row.name}</h5>
                                        <p class="text-muted small mb-3">${row.description}</p>
                                    </div>
                                    
                                    <div class="mt-2 d-flex align-items-center gap-2 flex-wrap">
                                        <span class="badge rounded-pill bg-dark me-2"><i class="bi bi-pencil icon-fw"></i> ${row.total}</span>
                                    </div>
                                    ${created_html}
                                </a>
                            </div>
                        </div>
                    `);
            }
            else
            {
                let ui_element = new UIElementsPackage('<div class="row row-cols-1 row-cols-sm-2 row-cols-md-4 g-4"></div>', elements).Pack_();
                dom.appendHTML('#component_tables_read .contents', ui_element);
                cont = 0;
                elements = [];
            }
        }
        if(elements.length > 0)
        {
            let ui_element = new UIElementsPackage('<div class="row"></div>', elements).Pack_();
            dom.appendHTML('#component_tables_read .contents', ui_element);
        }
        dom.removeClass('#component_tables_read .contents', 'd-none');
        const search = dom.qs('#table_search');
        if (search && search.value.trim() !== '') {
            dom.trigger(search, 'input');
        }
    };
}
