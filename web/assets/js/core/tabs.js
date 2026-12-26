// Section tabs.
// Small switcher on purpose: the Bootstrap 5 Tab plugin resolves its siblings
// through `:scope > li > .active`, so it only works with a `<ul class="nav">`
// list and would not retire the previous .active on plain buttons. This module
// maps `[role="tab"][data-tab]` to `[data-tab-panel]` panels by key,
// keeps aria-selected / roving tabindex in sync and dispatches
// `app-tabs:change` so a host can react to the switch.

import * as dom from './dom.js';

export class Tabs
{
    constructor(selector)
    {
        this.root = dom.qs(selector);
        this.tabs = [];
        this.index = -1;

        if (!this.root)
            return;

        // Panels are siblings of the tablist (the modal body), never its
        // descendants, so the lookup has to start at the shared container.
        this.scope = this.root.closest('.modal-content') || this.root.parentElement || document;
        this.tabs = dom.qsa('[role="tab"]', this.root);

        if (this.tabs.length === 0)
            return;

        dom.on(this.root, 'click', '[role="tab"]', (event) =>
        {
            const tab = event.delegateTarget
                || (event.target instanceof Element ? event.target.closest('[role="tab"]') : null);

            if (tab)
                this.select_(this.tabs.indexOf(tab));
        });

        dom.on(this.root, 'keydown', '[role="tab"]', (event) => this.onKeyDown_(event));

        const initial = this.tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
        this.select_(initial < 0 ? 0 : initial);
    }

    onKeyDown_(event)
    {
        // A tab removed from the DOM (permission filtering) stays in the
        // collection: it must never receive focus.
        this.tabs = this.tabs.filter(tab => tab.isConnected);

        const current = this.tabs.indexOf(event.delegateTarget);
        if (current < 0)
            return;

        let next = null;

        switch (event.key)
        {
            case 'ArrowRight':
                next = (current + 1) % this.tabs.length;
                break;
            case 'ArrowLeft':
                next = (current - 1 + this.tabs.length) % this.tabs.length;
                break;
            case 'Home':
                next = 0;
                break;
            case 'End':
                next = this.tabs.length - 1;
                break;
            default:
                return;
        }

        event.preventDefault();
        this.select_(next);
        this.tabs[next].focus();
    }

    // select_(index) or select_(panel_key)
    select_(target)
    {
        this.tabs = this.tabs.filter(tab => tab.isConnected);

        if (this.tabs.length === 0)
            return;

        let index = typeof target === 'number'
            ? target
            : this.tabs.findIndex(tab => tab.dataset.tab === target);

        if (!Number.isInteger(index) || index < 0 || index >= this.tabs.length)
            index = 0;

        for (let i = 0; i < this.tabs.length; i++)
        {
            const tab = this.tabs[i];
            const selected = i === index;

            tab.setAttribute('aria-selected', selected ? 'true' : 'false');
            tab.tabIndex = selected ? 0 : -1;

            for (const panel of this.panels_(tab.dataset.tab))
                dom.toggleClass(panel, 'is-active', selected);
        }

        this.index = index;
        dom.emit(this.root, 'app-tabs:change', {
            index: index,
            id: this.tabs[index].dataset.tab
        });
    }

    // A tab may own several panels: the settings modal keeps "Duplicate table"
    // in General next to the rest of the non destructive actions.
    panels_(key)
    {
        if (!key)
            return [];

        return dom.qsa(`[data-tab-panel="${key}"]`, this.scope)
            .filter(panel => panel.isConnected);
    }
}
