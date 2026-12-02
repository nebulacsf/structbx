// Inline edit for the .app-setting rows.
// The row shows the current value in plain text; the edit button swaps it for
// the form that already owns the submit handler. This module only manages the
// visual state (.is-editing, focus, Escape, Cancel) and never knows about
// entities or endpoints: saving is still the host's own submit listener.

import * as dom from './dom.js';

const ROW = '.app-setting[data-setting-row]';
const VALUE = '.app-setting__value';

function row_(target)
{
    const element = dom.toElements(target)[0];
    if (!element)
        return null;

    return element.closest(ROW);
}

function input_(row)
{
    return row ? dom.qs('input, select, textarea', row) : null;
}

// Restores the input from the last committed value. The placeholder dash the
// markup ships with is not a value, so it is never copied into the field.
function remember_(row)
{
    const value = dom.qs(VALUE, row);
    const input = input_(row);

    if (value && input && value.dataset.value !== undefined)
        input.value = value.dataset.value;
}

// Writes the value shown in the row and remembers it as the base the Cancel
// button restores from.
export function setInlineValue(target, value)
{
    const row = row_(target);
    const display = row ? dom.qs(VALUE, row) : null;

    if (!display)
        return;

    display.textContent = value ?? '';
    display.dataset.value = value ?? '';
}

// Copies the input back into the row after the host confirms the change.
// Accepts the row, a node inside it or a selector.
export function commitInlineEdit(target)
{
    const row = row_(target);
    if (!row)
        return;

    const input = input_(row);
    if (input)
        setInlineValue(row, input.value);

    dom.removeClass(row, 'is-editing');
}

export function cancelInlineEdit(target)
{
    const row = row_(target);
    if (!row)
        return;

    remember_(row);
    dom.removeClass(row, 'is-editing');
    dom.removeClass(dom.qs('form', row), 'was-validated');
}

function start_(row)
{
    if (!row)
        return;

    remember_(row);
    dom.addClass(row, 'is-editing');

    const input = input_(row);
    if (input)
    {
        input.focus();
        if (typeof input.select === 'function')
            input.select();
    }
}

// Delegation is installed once per page: rows may be re-rendered by the host
// without losing the behaviour.
let installed = false;

export function initInlineEdit()
{
    if (installed)
        return;

    installed = true;

    dom.bind(document, 'click', `${ROW} .app-setting__edit`, (event) =>
    {
        event.preventDefault();
        start_(event.delegateTarget.closest(ROW));
    });

    dom.bind(document, 'click', `${ROW} .app-setting__cancel`, (event) =>
    {
        event.preventDefault();
        cancelInlineEdit(event.delegateTarget.closest(ROW));
    });

    dom.bind(document, 'keydown', ROW, (event) =>
    {
        if (event.key !== 'Escape' || !dom.hasClass(event.delegateTarget, 'is-editing'))
            return;

        if (!dom.matches(event.target, 'input, select, textarea'))
            return;

        event.preventDefault();
        cancelInlineEdit(event.delegateTarget);
    });
}
