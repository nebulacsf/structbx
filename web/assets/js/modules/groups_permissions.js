// Permission matrix of a group.
// The matrix merges the two lists the backend already exposes (granted endpoints
// and available ones) into a single checkbox model, groups the rows by API area
// and keeps the pending changes in memory until the whole diff is sent to
// /api/general/permissions/sync in one request.

import * as dom from '../core/dom.js';

const CATEGORIES = [
    { key: 'tables', prefix: '/api/tables/', label: 'settings.cat_tables', fallback: 'Tables' },
    { key: 'general', prefix: '/api/general/', label: 'settings.cat_general', fallback: 'General' },
    { key: 'databases', prefix: '/api/databases/', label: 'settings.cat_databases', fallback: 'Databases' },
    { key: 'forms', prefix: '/api/forms/', label: 'settings.cat_forms', fallback: 'Forms' },
    { key: 'other', prefix: '', label: 'settings.cat_other', fallback: 'Other' }
];

function t_(key, params = {}, fallback = '')
{
    const i18n = window.structbxI18n;
    if (!i18n)
        return fallback || key;

    const value = i18n.t(key, params);
    return value && value !== key ? value : (fallback || value);
}

// The endpoints table stores an i18n key ("endpoint.tables.add"), never the text:
// the key is kept for reference and resolved for display, sorting and filtering.
export function endpointTitle_(row)
{
    const key = row && row.title ? String(row.title) : '';
    if (key === '')
        return String((row && row.endpoint) || '');

    return t_(key, {}, key);
}

// The stored action keeps the historical "DEL" spelling, the badge shows the
// HTTP verb everyone recognises.
export function displayMethod_(action)
{
    const method = String(action || '').toUpperCase();
    return method === 'DEL' ? 'DELETE' : method;
}

function categoryOf_(endpoint)
{
    for (const category of CATEGORIES)
    {
        if (category.prefix === '' || endpoint.startsWith(category.prefix))
            return category.key;
    }

    return 'other';
}

// Sorted endpoint list keyed by area, built from the two backend reads.
export function buildMatrix_(granted_rows, available_rows)
{
    const rows = [];

    for (const row of granted_rows || [])
        rows.push({ endpoint: row.endpoint, title_key: row.title || row.endpoint, title: endpointTitle_(row), action: row.action, granted: true, original: true });

    for (const row of available_rows || [])
        rows.push({ endpoint: row.endpoint, title_key: row.title || row.endpoint, title: endpointTitle_(row), action: row.action, granted: false, original: false });

    // Sorted by the resolved text, so a Spanish matrix sorts in Spanish
    rows.sort((a, b) => a.title.localeCompare(b.title));

    for (const row of rows)
        row.category = categoryOf_(row.endpoint);

    return rows;
}

export function pendingDiff_(rows)
{
    const add = [];
    const remove = [];

    for (const row of rows)
    {
        if (row.granted === row.original)
            continue;

        if (row.granted)
            add.push(row.endpoint);
        else
            remove.push(row.endpoint);
    }

    return { add, remove };
}

// Endpoints one group has and the other does not.
export function comparePermissions_(rows_a, rows_b)
{
    rows_a = (rows_a || []).map(row => ({ ...row, title: endpointTitle_(row) }));
    rows_b = (rows_b || []).map(row => ({ ...row, title: endpointTitle_(row) }));

    const map_a = new Map((rows_a || []).map(row => [row.endpoint, row]));
    const map_b = new Map((rows_b || []).map(row => [row.endpoint, row]));

    const only_a = [];
    const only_b = [];

    for (const [endpoint, row] of map_a)
    {
        if (!map_b.has(endpoint))
            only_a.push(row);
    }

    for (const [endpoint, row] of map_b)
    {
        if (!map_a.has(endpoint))
            only_b.push(row);
    }

    only_a.sort((x, y) => x.title.localeCompare(y.title));
    only_b.sort((x, y) => x.title.localeCompare(y.title));

    return { only_a, only_b };
}

export class GroupsPermissions
{
    constructor(permission)
    {
        this.permission = permission;

        // Only one group is expanded at a time, so the DOM stays light
        this.id_group = null;
        this.rows = [];
        this.filter = '';
        this.filter_raw = '';
        this.container = null;
    }

    isOpen(id_group)
    {
        return this.id_group === id_group;
    }

    id()
    {
        return this.id_group;
    }

    // Reads both endpoint lists and returns the failed response, or null.
    async open(id_group)
    {
        const [granted, available] = await Promise.all([
            this.permission.readByGroup(id_group),
            this.permission.readAvailableEndpoints(id_group)
        ]);

        if (!granted || granted.error || !granted.body || granted.body.data === undefined)
            return granted || {};

        if (!available || available.error || !available.body || available.body.data === undefined)
            return available || {};

        this.id_group = id_group;
        this.rows = buildMatrix_(granted.body.data, available.body.data);
        this.filter = '';
        this.filter_raw = '';

        return null;
    }

    close()
    {
        this.id_group = null;
        this.rows = [];
        this.filter = '';
        this.filter_raw = '';
        this.container = null;
    }

    visibleRows(category = null)
    {
        return this.rows.filter((row) =>
        {
            if (category && row.category !== category)
                return false;

            if (this.filter === '')
                return true;

            return row.title.toLowerCase().includes(this.filter) || row.endpoint.toLowerCase().includes(this.filter);
        });
    }

    // The raw value is kept for the input, so the text the user typed is not
    // rewritten (the match uses the trimmed lowercase version).
    setFilter(text)
    {
        this.filter_raw = String(text ?? '');
        this.filter = this.filter_raw.trim().toLowerCase();
    }

    toggleEndpoint(endpoint, granted)
    {
        const row = this.rows.find(item => item.endpoint === endpoint);
        if (row)
            row.granted = granted;
    }

    // Applies a value to every row the filter currently shows, optionally
    // restricted to one category (the "select all" of a section).
    setVisible(granted, category = null)
    {
        for (const row of this.visibleRows(category))
            row.granted = granted;
    }

    // Grants in the matrix exactly what another group has, without touching the
    // database: the change stays pending until the user saves.
    stageFrom(other_rows)
    {
        const source = new Set((other_rows || []).map(row => row.endpoint));

        for (const row of this.rows)
            row.granted = source.has(row.endpoint);
    }

    diff()
    {
        return pendingDiff_(this.rows);
    }

    discard()
    {
        for (const row of this.rows)
            row.granted = row.original;

        this.paint();
    }

    // Sends the whole pending diff in one request and re-bases the model on the
    // server state, so a second save only sends what changed again.
    async save()
    {
        const diff = this.diff();
        if (diff.add.length + diff.remove.length === 0)
            return null;

        const response = await this.permission.sync(this.id_group, diff.add, diff.remove);

        if (response && !response.error && response.status >= 200 && response.status < 300)
        {
            const granted = new Set(diff.add);
            const revoked = new Set(diff.remove);

            for (const row of this.rows)
            {
                if (granted.has(row.endpoint))
                    row.original = true;
                if (revoked.has(row.endpoint))
                    row.original = false;

                row.granted = row.original;
            }
        }

        return response;
    }

    // Number of endpoints the group holds right now, the pending diff included.
    grantedCount()
    {
        return this.rows.filter(row => row.granted).length;
    }

    renderToolbar_()
    {
        const diff = this.diff();
        const pending = diff.add.length + diff.remove.length;
        const filter_label = t_('settings.matrix_filter', {}, 'Filter endpoints');

        return `
            <div class="permissions-matrix__toolbar">
                <input class="form-control form-control-sm permissions-matrix__filter" type="search"
                       placeholder="${dom.escapeHTML(filter_label)}"
                       aria-label="${dom.escapeHTML(filter_label)}"
                       value="${dom.escapeHTML(this.filter_raw)}">
                <div class="permissions-matrix__tools">
                    <button type="button" class="btn btn-sm btn-secondary permissions-matrix__select-all">
                        <i class="bi bi-check2-square me-1"></i>${dom.escapeHTML(t_('settings.select_all', {}, 'Select all'))}
                    </button>
                    <button type="button" class="btn btn-sm btn-secondary permissions-matrix__select-none">
                        <i class="bi bi-square me-1"></i>${dom.escapeHTML(t_('settings.select_none', {}, 'Clear selection'))}
                    </button>
                </div>
                <span class="permissions-matrix__pending${pending > 0 ? '' : ' d-none'}">
                    ${dom.escapeHTML(t_('settings.pending_changes', { count: pending }, `${pending} pending changes`))}
                </span>
                <button type="button" class="btn btn-sm btn-secondary permissions-matrix__discard"${pending > 0 ? '' : ' disabled'}>
                    <i class="bi bi-arrow-counterclockwise me-1"></i>${dom.escapeHTML(t_('settings.discard_changes', {}, 'Discard'))}
                </button>
                <button type="button" class="btn btn-sm btn-primary permissions-matrix__save"${pending > 0 ? '' : ' disabled'}>
                    <i class="bi bi-check-lg me-1"></i>${dom.escapeHTML(t_('settings.save_changes', {}, 'Save changes'))}
                </button>
            </div>
        `;
    }

    renderBody_()
    {
        const sections = [];
        for (const category of CATEGORIES)
        {
            const rows = this.visibleRows(category.key);
            if (rows.length === 0)
                continue;

            const granted = rows.filter(row => row.granted).length;

            const head = `
                <div class="permissions-matrix__category-head">
                    <div class="form-check">
                        <input class="form-check-input permissions-matrix__category-check" type="checkbox"
                               data-category="${category.key}" id="permissions_cat_${dom.escapeHTML(this.id_group)}_${category.key}"
                               ${granted === rows.length ? 'checked' : ''}>
                        <label class="form-check-label permissions-matrix__category-label"
                               for="permissions_cat_${dom.escapeHTML(this.id_group)}_${category.key}">
                            ${dom.escapeHTML(t_(category.label, {}, category.fallback))}
                        </label>
                    </div>
                    <span class="permissions-matrix__category-count">${granted}/${rows.length}</span>
                </div>
            `;

            const items = rows.map((row) => `
                <label class="permissions-matrix__item${row.granted ? ' is-granted' : ''}">
                    <input class="form-check-input permissions-matrix__check" type="checkbox"
                           value="${dom.escapeHTML(row.endpoint)}" ${row.granted ? 'checked' : ''}>
                    <span class="permissions-matrix__text">
                        <span class="permissions-matrix__title">${dom.escapeHTML(row.title)}</span>
                        <code class="permissions-matrix__endpoint">${dom.escapeHTML(row.endpoint)}</code>
                    </span>
                    <span class="method-badge method-badge--${displayMethod_(row.action).toLowerCase()}">${displayMethod_(row.action)}</span>
                </label>
            `).join('');

            sections.push(`
                <section class="permissions-matrix__category" data-category-section="${category.key}">
                    ${head}
                    <div class="permissions-matrix__items">${items}</div>
                </section>
            `);
        }

        return sections.length > 0
            ? sections.join('')
            : `<p class="permissions-matrix__empty text-muted">${dom.escapeHTML(t_('settings.matrix_empty', {}, 'No endpoints match the filter.'))}</p>`;
    }

    // Applies the model to the checkboxes that are already rendered. Toggling a
    // permission never rebuilds the list, so the row keeps the focus and the
    // scroll position.
    sync()
    {
        if (!this.container)
            return;

        const rows = new Map(this.rows.map(row => [row.endpoint, row]));

        for (const input of dom.qsa('.permissions-matrix__check', this.container))
        {
            const row = rows.get(input.value);
            if (!row)
                continue;

            input.checked = row.granted;

            const item = input.closest('.permissions-matrix__item');
            if (item)
                dom.toggleClass(item, 'is-granted', row.granted);
        }

        for (const section of dom.qsa('[data-category-section]', this.container))
        {
            const key = section.getAttribute('data-category-section');
            const visible = this.visibleRows(key);
            const granted = visible.filter(row => row.granted).length;

            const check = dom.qs('.permissions-matrix__category-check', section);
            if (check)
            {
                check.checked = visible.length > 0 && granted === visible.length;
                check.indeterminate = granted > 0 && granted < visible.length;
            }

            const count = dom.qs('.permissions-matrix__category-count', section);
            if (count)
                count.textContent = `${granted}/${visible.length}`;
        }

        this.updateToolbar_();
    }

    // The toolbar is only rebuilt when the matrix is created and the counters are
    // refreshed in place afterwards, so typing in the filter keeps the focus and
    // the caret position.
    paint(container = null)
    {
        if (container)
            this.container = container;

        if (!this.container)
            return;

        if (!dom.qs('.permissions-matrix', this.container))
        {
            dom.setHTML(this.container, `
                <div class="permissions-matrix" data-group-matrix="${dom.escapeHTML(this.id_group)}">
                    <div class="permissions-matrix__toolbar"></div>
                    <div class="permissions-matrix__body"></div>
                </div>
            `);
        }

        const toolbar = dom.qs('.permissions-matrix__toolbar', this.container);
        if (toolbar && !dom.qs('.permissions-matrix__filter', toolbar))
            dom.setHTML(toolbar, this.renderToolbar_().trim());

        const body = dom.qs('.permissions-matrix__body', this.container);
        if (body)
            dom.setHTML(body, this.renderBody_());

        this.updateToolbar_();
    }

    // Keeps the pending pill and the two action buttons in sync without
    // touching the filter input.
    updateToolbar_()
    {
        const toolbar = dom.qs('.permissions-matrix__toolbar', this.container);
        if (!toolbar)
            return;

        const diff = this.diff();
        const pending = diff.add.length + diff.remove.length;

        const pill = dom.qs('.permissions-matrix__pending', toolbar);
        if (pill)
        {
            pill.textContent = t_('settings.pending_changes', { count: pending }, `${pending} pending changes`);
            dom.toggleClass(pill, 'd-none', pending === 0);
        }

        const discard = dom.qs('.permissions-matrix__discard', toolbar);
        if (discard)
            discard.disabled = pending === 0;

        const save = dom.qs('.permissions-matrix__save', toolbar);
        if (save)
            save.disabled = pending === 0;
    }
}
