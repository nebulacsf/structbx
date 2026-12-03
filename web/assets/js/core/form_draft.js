// Draft persistence for the public form (web/form/index.html).
// Every change made by the visitor is stored in the browser, so reloading the
// page (accidental refresh, closed tab, Ctrl+F5) brings the answers back even
// when the form was never submitted. The draft is per form identifier and
// lives only on this device: no backend, no schema changes.

import * as dom from './dom.js';

const PREFIX = 'structbx_form_draft:';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
// A single field can never need more than this: keeps the record small enough
// for localStorage and avoids a QuotaExceededError from one pasted document.
const MAX_FIELD_LENGTH = 8 * 1024;
// Typing fires one input event per keystroke, writing on each one would hit the
// storage on every character.
const SAVE_DELAY = 400;

function storage_()
{
    try
    {
        const storage = window.localStorage;
        // Private mode exposes the object but throws on write.
        const probe = `${PREFIX}probe`;
        storage.setItem(probe, '1');
        storage.removeItem(probe);
        return storage;
    }
    catch (error)
    {
        return null;
    }
}

export class FormDraft
{
    constructor(identifier, storage = storage_())
    {
        this.identifier = identifier;
        this.key = `${PREFIX}${identifier}`;
        this.storage = storage;
        // { fields: { <name>: { value, text } } }
        this.data = null;
        // Fields the visitor already touched in this page load are never
        // overwritten by an asynchronous restore.
        this.touched = new Set();
        this.form = null;
        this.timer = null;
        this.bound = false;
        this.listeners = [];
        this.flushListener = null;
        this.visibilityListener = null;
    }

    // Reads the stored draft. Returns true when there is something to restore.
    load()
    {
        this.data = null;

        if (!this.storage || this.identifier === undefined || this.identifier === null || this.identifier === '')
            return false;

        let parsed = null;
        try
        {
            const raw = this.storage.getItem(this.key);
            if (!raw)
                return false;

            parsed = JSON.parse(raw);
        }
        catch (error)
        {
            this.clear();
            return false;
        }

        if (!parsed || parsed.identifier !== this.identifier || typeof parsed.saved_at !== 'number')
        {
            this.clear();
            return false;
        }

        if (Date.now() - parsed.saved_at > TTL_MS)
        {
            this.clear();
            return false;
        }

        if (!parsed.fields || typeof parsed.fields !== 'object')
            return false;

        this.data = { fields: parsed.fields };

        return Object.keys(this.data.fields).length > 0;
    }

    // True when the field has a value worth restoring.
    has(name)
    {
        const record = this.record_(name);
        return record !== null;
    }

    record_(name)
    {
        if (!this.data || !name)
            return null;

        const record = this.data.fields[name];
        if (!record || typeof record !== 'object')
            return null;

        if (typeof record.value !== 'string' || record.value === '')
            return null;

        return record;
    }

    // Fields the visitor edited are protected: a late restore must not undo
    // what is already on screen.
    markTouched(name)
    {
        if (name)
            this.touched.add(name);
    }

    // Textual field value, or the hidden value plus visible text of a
    // CustomSelect.
    readField_(element)
    {
        if (!element || typeof element.tagName !== 'string')
            return null;

        const name = element.getAttribute('name');
        if (!name)
            return null;

        if (element.classList && element.classList.contains('selectValue'))
        {
            const select = element.closest('.custom-select-container');
            const text = select ? dom.qs('.selectedText', select) : null;

            return { value: element.value || '', text: text ? text.textContent : '' };
        }

        // A File cannot be rebuilt after a reload, storing it would only
        // produce a broken value.
        if (element.tagName === 'INPUT' && (element.type === 'file' || element.type === 'submit' || element.type === 'button'))
            return null;

        if (typeof element.value !== 'string')
            return null;

        return { value: element.value.slice(0, MAX_FIELD_LENGTH) };
    }

    snapshot()
    {
        const fields = {};

        if (!this.form)
            return fields;

        for (const element of dom.qsa('[name]', this.form))
        {
            const record = this.readField_(element);
            if (!record)
                continue;

            // Empty fields are not drafts, storing them would rebuild the
            // record after a submission that already cleaned the form.
            if (!record.value && !record.text)
                continue;

            fields[element.getAttribute('name')] = record;
        }

        return fields;
    }

    // Writes the current state; empty forms remove the record instead of
    // leaving an empty object behind.
    save_()
    {
        clearTimeout(this.timer);
        this.timer = null;

        if (!this.storage || !this.form)
            return;

        const fields = this.snapshot();

        try
        {
            if (Object.keys(fields).length === 0)
            {
                this.storage.removeItem(this.key);
                return;
            }

            this.storage.setItem(this.key, JSON.stringify({
                identifier: this.identifier,
                saved_at: Date.now(),
                fields: fields
            }));
        }
        catch (error)
        {
            // Quota exceeded or storage revoked: the form must keep working,
            // the draft is the only thing lost.
        }
    }

    scheduleSave_()
    {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.save_(), SAVE_DELAY);
    }

    // Starts listening to every change of the form. Safe to call twice.
    attach(form)
    {
        if (!form || this.bound)
            return;

        this.form = form;
        this.bound = true;

        const onChange = (event) =>
        {
            const origin = event.target instanceof Element ? event.target : null;
            if (!origin)
                return;

            // customselect:change is emitted on the container, the named input
            // lives inside it.
            const field = origin.closest('[name]') || origin.querySelector('[name]');
            if (!field || !form.contains(field))
                return;

            this.markTouched(field.getAttribute('name'));
            this.scheduleSave_();
        };

        this.listeners.push(dom.on(form, 'input', onChange));
        this.listeners.push(dom.on(form, 'change', onChange));
        this.listeners.push(dom.on(form, 'customselect:change', onChange));

        // The page may be closed before the debounce fires.
        this.flushListener = () => this.save_();
        window.addEventListener('pagehide', this.flushListener);

        this.visibilityListener = () =>
        {
            if (document.visibilityState === 'hidden')
                this.save_();
        };
        document.addEventListener('visibilitychange', this.visibilityListener);
    }

    // Restores inputs and textareas. Must run after the rows are built and
    // before attach(), so the restore is not recorded as a user change.
    restoreTextFields(form = this.form)
    {
        const root = form || this.form;
        if (!root || !this.data)
            return 0;

        let restored = 0;

        for (const element of dom.qsa('[name]', root))
        {
            if (element.classList && element.classList.contains('selectValue'))
                continue;

            const name = element.getAttribute('name');
            if (!name || this.touched.has(name))
                continue;

            const record = this.record_(name);
            if (!record)
                continue;

            const field = this.readField_(element);
            if (!field)
                continue;

            element.value = record.value;
            restored++;
        }

        return restored;
    }

    // Restores custom selects once their options exist. `selects` maps a column
    // identifier to its CustomSelect instance.
    restoreSelects(selects = new Map())
    {
        if (!this.data)
            return 0;

        const entries = selects instanceof Map ? selects.entries() : Object.entries(selects);
        let restored = 0;

        for (const [name, select] of entries)
        {
            if (!name || !select || this.touched.has(name))
                continue;

            const record = this.record_(name);
            if (!record)
                continue;

            if (typeof select.setValueWithText === 'function'
                && select.setValueWithText(record.value, record.text))
                restored++;
        }

        return restored;
    }

    // Removes the draft: after a successful submission or when the stored
    // record does not belong to this form anymore.
    clear()
    {
        this.data = null;

        if (!this.storage)
            return;

        try
        {
            this.storage.removeItem(this.key);
        }
        catch (error)
        {
            // Storage unavailable, nothing to clean.
        }
    }
}
