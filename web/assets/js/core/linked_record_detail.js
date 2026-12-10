// Preview card and read-only detail dialog for the values of selection
// columns.
//
// A selection cell only shows the display column of the linked record, which
// is often a numeric value or an identifier such as a document number. The
// full record is fetched on demand from the regular read endpoint
// (`identifier` + `table-identifier`), which validates the real read
// permission of the linked table. The payload used to fill the dropdown
// options (`from=link`) only proves a permission over the display column, so
// it can never be used to show the rest of the record.
//
// The card is a progressive disclosure: hovering a value opens it after a
// short delay, clicking the value opens the full read-only dialog. When the
// reader has no permission over the linked table, the card stays hidden and
// the dialog explains why instead of staying empty.

import { Request } from './http.js';
import * as dom from './dom.js';
import * as tools from '../classes/tools.js';
import { showModal } from './modal.js';
import { ColumnType } from '../constants/column_types.js';

// Delay before the preview card appears, long enough to ignore the pointer
// crossing the table while the mouse moves to another row.
const HOVER_DELAY = 400;

// Delay before the card is removed, so moving the pointer from the cell into
// the card itself does not close it.
const HIDE_DELAY = 150;

// Fields shown in the preview card. The dialog lists every visible one.
const CARD_MAX_FIELDS = 8;

// "table:record" -> entry | null. A null entry means the record cannot be
// shown (no permission, deleted or an unexpected payload), so the preview
// stops asking for it.
const cache = new Map();

let card = null;
let card_cell = null;
let show_timer = null;
let hide_timer = null;

function t_(key, fallback, params = {})
{
    return window.structbxI18n ? window.structbxI18n.t(key, params) : fallback;
}

function cacheKey_(table_identifier, record_identifier)
{
    return `${table_identifier}:${record_identifier}`;
}

function fieldsFrom_(response, table_identifier)
{
    const body = response ? response.body : null;

    if (!body || !Array.isArray(body.data) || body.data.length < 1)
        return null;

    const metas = (body.columns_meta && body.columns_meta.data) || [];
    const row = body.data[0];
    const fields = [];

    for (const meta of metas)
    {
        if (!meta || !meta.name)
            continue;

        // The identifier of the record is an internal value, and the aliases
        // added by the read endpoint are not part of the record.
        if (meta.name === 'identifier' || meta.identifier === 'identifier')
            continue;

        if (meta.visible !== undefined && Number(meta.visible) === 0)
            continue;

        const type = meta.column_type || '';

        let value = row[meta.name];

        // A user column carries the identifier of the user, because the edit
        // form needs it to preselect the option of its dropdown. The username
        // travels beside it in an internal column, which is what this read-only
        // view shows. The plain value stays as a fallback for a payload from a
        // server that does not send the alias.
        if (type === ColumnType.User || type === ColumnType.CurrentUser)
        {
            const username = row[`_structbx_user_${meta.identifier}`];

            if (username !== undefined && username !== null && String(username) !== '')
                value = username;
        }

        if (value === undefined || value === null || String(value) === '')
            continue;

        fields.push({
            label: meta.name,
            value: String(value),
            type
        });
    }

    return { fields, table_identifier };
}

// Loads one record of a linked table. Concurrent calls for the same record
// share the cache entry once the first request resolves.
async function loadRecord_(table_identifier, record_identifier)
{
    const key = cacheKey_(table_identifier, record_identifier);

    if (cache.has(key))
        return cache.get(key);

    let entry = null;

    try
    {
        const response = await new Request(
            `/api/tables/data/read?identifier=${encodeURIComponent(record_identifier)}`
            + `&table-identifier=${encodeURIComponent(table_identifier)}`
        ).Exec_();

        entry = fieldsFrom_(response, table_identifier);
    }
    catch (error)
    {
        // A failed request degrades exactly like a forbidden one.
        entry = null;
    }

    cache.set(key, entry);

    return entry;
}

function fileUrl_(table_identifier, filepath)
{
    return `/api/tables/data/file/read?filepath=${encodeURIComponent(filepath)}`
        + `&table-identifier=${encodeURIComponent(table_identifier)}`;
}

// HTML for the value of one field. Every piece of text is escaped and file
// values are the only markup added on top of it.
function renderValue_(field, table_identifier, compact = false)
{
    const value = field.value;
    const type = field.type;

    if (type === ColumnType.Date)
        return dom.escapeHTML(tools.formatDate(value));

    if (type === ColumnType.Timestamp || type === ColumnType.CreatedDate || type === ColumnType.UpdatedDate)
        return dom.escapeHTML(tools.formatDateTime(value));

    if (type === ColumnType.Image)
    {
        if (compact)
            return dom.escapeHTML(value);

        return `<img class="linked-detail-image" src="${dom.escapeHTML(fileUrl_(table_identifier, value))}"`
            + ` alt="${dom.escapeHTML(value)}" loading="lazy">`;
    }

    if (type === ColumnType.File)
    {
        if (compact)
            return dom.escapeHTML(value);

        const label = t_('table_elements.view', 'View');

        return `<a class="link" target="_blank" rel="noopener"`
            + ` href="${dom.escapeHTML(fileUrl_(table_identifier, value))}">${dom.escapeHTML(label)}</a>`;
    }

    return dom.escapeHTML(value);
}

function hideCard()
{
    if (show_timer)
    {
        clearTimeout(show_timer);
        show_timer = null;
    }

    if (hide_timer)
    {
        clearTimeout(hide_timer);
        hide_timer = null;
    }

    card_cell = null;

    if (card)
        card.classList.add('d-none');
}

function scheduleHide()
{
    if (hide_timer)
        clearTimeout(hide_timer);

    hide_timer = setTimeout(() => {
        hide_timer = null;
        hideCard();
    }, HIDE_DELAY);
}

function cancelHide()
{
    if (hide_timer)
    {
        clearTimeout(hide_timer);
        hide_timer = null;
    }
}

function cardElement_()
{
    if (card)
        return card;

    card = document.createElement('div');
    card.className = 'linked-record-card d-none';
    card.setAttribute('role', 'tooltip');
    card.addEventListener('mouseenter', cancelHide);
    card.addEventListener('mouseleave', scheduleHide);
    document.body.append(card);

    return card;
}

// Places the card under the cell, flipping it up and to the left when it
// would overflow the viewport.
function positionCard_(rect)
{
    const element = cardElement_();

    // The card is measured while visible but hidden from the eye, so the
    // viewport edges can be checked before the final position is applied.
    element.style.visibility = 'hidden';
    element.classList.remove('d-none');

    const card_rect = element.getBoundingClientRect();
    const margin = 8;

    let left = rect.left;
    let top = rect.bottom + 6;

    if (left + card_rect.width + margin > window.innerWidth)
        left = Math.max(margin, window.innerWidth - card_rect.width - margin);

    if (top + card_rect.height + margin > window.innerHeight)
        top = Math.max(margin, rect.top - card_rect.height - 6);

    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    element.style.visibility = 'visible';
}

function renderCard_(entry, table_name)
{
    const element = cardElement_();
    const items = entry.fields.slice(0, CARD_MAX_FIELDS).map(field =>
        `<li>
            <span class="linked-record-card-label">${dom.escapeHTML(field.label)}</span>
            <span class="linked-record-card-value">${renderValue_(field, entry.table_identifier, true)}</span>
        </li>`
    ).join('');

    dom.setHTML(element, `
        <div class="linked-record-card-header">${dom.escapeHTML(table_name || '')}</div>
        <ul class="linked-record-card-list">${items}</ul>
        <div class="linked-record-card-footer">
            <i class="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>${dom.escapeHTML(t_('data.linked_preview_hint', 'Click to see the full record'))}
        </div>
    `);
}

// Opens the preview card of a selection cell after the hover delay.
function showCard(cell)
{
    if (!cell)
        return;

    // The pointer is already over the cell this card belongs to: a pending
    // hide is cancelled so the preview does not vanish while it is read.
    if (card_cell === cell)
    {
        cancelHide();
        return;
    }

    hideCard();
    card_cell = cell;

    const table_identifier = cell.getAttribute('data-linked-table');
    const record_identifier = cell.getAttribute('data-linked-record');

    if (!table_identifier || !record_identifier)
        return;

    const table_name = cell.getAttribute('data-linked-table-name') || '';

    show_timer = setTimeout(() => {
        show_timer = null;

        loadRecord_(table_identifier, record_identifier).then((entry) => {
            // The pointer may have left the cell while the record was loading.
            if (!entry || card_cell !== cell)
                return;

            renderCard_(entry, table_name);
            positionCard_(cell.getBoundingClientRect());
        });
    }, HOVER_DELAY);
}

// Fills the read-only dialog. A null entry means the record is still loading,
// anything else is the loaded record (or null when it cannot be shown).
function renderModal_(entry, table_name, loading = false)
{
    const subtitle = dom.qs('#component_data_linked_detail [data-linked-table-name]');
    const list = dom.qs('#component_data_linked_detail .linked-detail-list');
    const empty = dom.qs('#component_data_linked_detail .linked-detail-empty');
    const spinner = dom.qs('#component_data_linked_detail .linked-detail-loading');

    if (subtitle)
        subtitle.textContent = table_name
            ? t_('data.linked_detail_from', `From ${table_name}`, { table: table_name })
            : '';

    if (!list || !empty)
        return;

    dom.empty(list);

    const available = !loading && entry && entry.fields.length > 0;

    if (spinner)
        spinner.classList.toggle('d-none', !loading);
    list.classList.toggle('d-none', !available);
    empty.classList.toggle('d-none', loading || available);

    if (!available)
        return;

    for (const field of entry.fields)
    {
        const term = document.createElement('dt');
        term.textContent = field.label;

        const description = document.createElement('dd');
        dom.setHTML(description, renderValue_(field, entry.table_identifier));

        list.append(term, description);
    }
}

// Opens the read-only dialog of a linked record.
function openModal(table_identifier, record_identifier, table_name = '')
{
    hideCard();

    if (!table_identifier || !record_identifier)
        return;

    // The dialog is shown right away with a spinner and filled when the record
    // arrives, so the click always has an immediate response.
    renderModal_(null, table_name, true);
    showModal('#component_data_linked_detail');

    loadRecord_(table_identifier, record_identifier).then((entry) => {
        renderModal_(entry, table_name);
    });
}

// Drops every cached record, so a table reload never shows a stale preview.
// The card itself is left alone: this runs on every grid reload, including the
// ones triggered by the long-poll, and closing the card there would make it
// unusable while the table keeps refreshing.
function clearCache()
{
    cache.clear();
}

export const LinkedRecordDetail = {
    showCard,
    hideCard,
    scheduleHide,
    openModal,
    clearCache
};
