import * as dom from '../core/dom.js';

// Only one panel may be open at a time: opening a select closes the previous
// one even when the click never reaches the document listener.
let openInstance = null;

// Combobox with an internal search field.
// The visible value lives in .custom-select-display (a button-like trigger);
// the text input of the panel is the ARIA combobox, the <ul> is its listbox and
// the items are role="option". The panel is positioned with `position: fixed`
// because it is rendered inside .modal-body, whose `overflow-y: auto` would clip
// an absolutely positioned dropdown.
export class CustomSelect
{
    constructor(element, options = {})
    {
        if (element === undefined || element === null)
            throw new TypeError('CustomSelect cannot be created without an element or a selector.');

        const self = this;
        const i18n = window.structbxI18n;

        // 1. Identity and state
        this.uid = `custom-select-${CustomSelect.counter_ = (CustomSelect.counter_ || 0) + 1}`;
        this.listboxId = `${this.uid}-listbox`;
        this.optionId = 0;
        this.open = false;
        this.activeItem = null;

        this.selectText = options.selectText || (i18n ? i18n.t('custom_select.select_option') : 'Select an Option...');
        this.searchText = options.searchText || (i18n ? i18n.t('custom_select.search') : 'Search options...');
        this.emptyText = options.emptyText || (i18n ? i18n.t('custom_select.no_options') : 'No options available');

        // Size of the panel. The defaults keep the previous behaviour (as wide as
        // the trigger, 250px prefetched); an explicit minWidth is needed by the
        // selects whose options carry a hint under the label.
        this.minWidth = options.minWidth || 0;
        this.maxHeight = options.maxHeight || 250;

        // Free-value mode: the typed text can be accepted as a new record of the
        // linked table. The callback resolves the created value (#177).
        this.onFreeValue = options.onFreeValue || null;
        this.freeItem = null;
        this.freeItemLink = null;

        // Original innerHTML of every option, needed to undo the search
        // highlighting and to keep the display free of <mark> fragments.
        this.originalHTML = new WeakMap();

        // Reduced markup of an option (icon and label only), used as the text of
        // the trigger when the option shows more than that, like a hint line.
        this.displayHTML = new WeakMap();

        // 2. Save the original selector/element
        this.originalElement = element;
        this.containerSelector = element;

        // 3. Create the markup
        this.html_element = dom.createFromHTML(`
            <div class="custom-select-container">
                <input type="hidden" class="selectValue" name="selected_option" value="">
                <div class="custom-select-display form-control d-flex justify-content-between align-items-center shadow-sm"
                     tabindex="0" role="button" aria-haspopup="listbox" aria-expanded="false">
                    <span class="selectedText">${this.selectText}</span>
                    <i class="bi bi-chevron-down" aria-hidden="true"></i>
                </div>
                <div class="custom-select-dropdown shadow-lg d-none">
                    <div class="p-2 border-bottom">
                        <input type="text" class="form-control searchBox" autocomplete="off"
                               role="combobox" aria-expanded="false" aria-autocomplete="list"
                               aria-controls="${this.listboxId}" aria-label="${this.searchText}"
                               placeholder="${this.searchText}">
                    </div>
                    <ul class="selectOptions custom-select-list list-unstyled mb-0"
                        id="${this.listboxId}" role="listbox" aria-label="${this.searchText}">
                        <li class="custom-select-empty" role="presentation">${this.emptyText}</li>
                    </ul>
                    <div class="custom-select-free d-none border-top">
                        <a href="#" class="d-block p-2 text-decoration-none">
                            <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>
                            <span class="free-text"></span>
                        </a>
                    </div>
                </div>
            </div>
        `);

        // 4. Add to DOM first
        this.Build_();

        // 5. Search elements INSIDE the already created container
        const root = dom.toElements(element)[0];
        this.container = dom.qs('.custom-select-container', root);
        this.display = dom.qs('.custom-select-display', this.container);
        this.dropdown = dom.qs('.custom-select-dropdown', this.container);
        this.options = dom.qs('.selectOptions', this.container);
        this.emptyState = dom.qs('.custom-select-empty', this.container);
        this.searchBox = dom.qs('.searchBox', this.container);
        this.hiddenInput = dom.qs('.selectValue', this.container);
        this.selectedText = dom.qs('.selectedText', this.container);
        this.freeContainer = dom.qs('.custom-select-free', this.container);
        this.freeText = dom.qs('.free-text', this.container);
        this.freeLink = dom.qs('a', this.freeContainer);

        // Listeners owned by this instance, removed only in destroy()
        this.listeners = [];
        // Extra teardown callbacks for listeners that need capture/passive flags.
        this.cleanups = [];

        // --- 1. Open the panel from the display (mouse and keyboard) ---
        this.listeners.push(dom.on(this.display, 'click', (e) =>
        {
            e.stopPropagation(); // Prevent click from propagating to document
            this.open ? this.closePanel_() : this.openPanel_();
        }));

        this.listeners.push(dom.on(this.display, 'keydown', (e) =>
        {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')
            {
                e.preventDefault();
                this.openPanel_();
            }
            else if (e.key === 'Escape')
            {
                this.closePanel_();
            }
        }));

        // --- 2. Close the panel when clicking outside ---
        this.listeners.push(dom.on(document, 'click', function(e)
        {
            if (!self.open)
                return;

            // Clicks inside this select (or inside the portalled panel) are
            // handled by their own listeners.
            if (self.container.contains(e.target) || self.dropdown.contains(e.target))
                return;

            self.closePanel_();
        }));

        // --- 3. Option selection ---
        this.listeners.push(dom.on(this.options, 'click', '.custom-select-item', (e) =>
        {
            self.selectItem_(e.delegateTarget);
        }));

        // --- 4. Instant search (filters, highlights and moves the active item) ---
        this.listeners.push(dom.on(this.searchBox, 'input', function()
        {
            self.filter_(this.value.trim());
            self.updateFreeOption_(this.value.trim());
        }));

        // --- 5. Keyboard navigation of the listbox ---
        this.listeners.push(dom.on(this.searchBox, 'keydown', function(e)
        {
            switch (e.key)
            {
                case 'ArrowDown':
                    e.preventDefault();
                    self.moveActive_(1);
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    self.moveActive_(-1);
                    break;
                case 'Home':
                    e.preventDefault();
                    self.moveActive_('first');
                    break;
                case 'End':
                    e.preventDefault();
                    self.moveActive_('last');
                    break;
                case 'Enter':
                    e.preventDefault();
                    if (self.activeItem)
                        self.selectItem_(self.activeItem);
                    else
                        self.confirmFreeValue_();
                    break;
                case 'Escape':
                    e.preventDefault();
                    // The panel lives inside the modal, so the event would
                    // otherwise bubble up and dismiss the whole modal.
                    e.stopPropagation();
                    self.closePanel_(true);
                    break;
                case 'Tab':
                    // Leave the default tabbing untouched, only collapse the panel
                    self.closePanel_();
                    break;
            }
        }));

        // --- 6. Free value (creates the record in the linked table) ---
        this.listeners.push(dom.on(this.freeLink, 'click', function(e)
        {
            e.preventDefault();
            e.stopPropagation();
            self.confirmFreeValue_();
        }));

        // --- 7. Keep a fixed panel glued to its trigger ---
        // Scroll does not bubble, so the listener is registered in capture
        // phase to catch the inner scrolling of .modal-body as well.
        const reposition = () =>
        {
            if (this.open)
                this.position_();
        };

        const track = (target, type, flags) =>
        {
            target.addEventListener(type, reposition, flags);
            this.cleanups.push(() => target.removeEventListener(type, reposition, flags));
        };

        track(document, 'scroll', true);
        track(window, 'resize', { passive: true });

        // Hiding the modal that owns the select would leave the portalled panel
        // floating on top of the page.
        this.listeners.push(dom.on(document, 'hidden.bs.modal', () => this.closePanel_()));
    }

    // ── Panel placement ──────────────────────────────────────────────────

    // Fixed rectangle under (or above) the display, never wider than it.
    position_()
    {
        if (!this.dropdown || !this.display)
            return;

        const rect = this.display.getBoundingClientRect();
        const gap = 2;
        const margin = 8;
        const preferred = this.maxHeight;
        const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
        const spaceAbove = rect.top - gap - margin;
        // Flip upwards only when there is clearly more room there.
        const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
        const maxHeight = Math.max(96, Math.min(preferred, openUp ? spaceAbove : spaceBelow));

        // The panel is never narrower than the trigger, but an option with a hint
        // needs more room than the trigger usually has.
        const width = Math.min(
            Math.max(rect.width, this.minWidth),
            window.innerWidth - margin * 2
        );
        const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));

        this.dropdown.style.width = `${width}px`;
        this.dropdown.style.left = `${left}px`;
        this.dropdown.style.maxHeight = `${maxHeight}px`;
        this.dropdown.classList.toggle('is-flipped', openUp);

        if (openUp)
        {
            this.dropdown.style.top = '';
            this.dropdown.style.bottom = `${window.innerHeight - rect.top + gap}px`;
        }
        else
        {
            this.dropdown.style.bottom = '';
            this.dropdown.style.top = `${rect.bottom + gap}px`;
        }
    }

    // The panel is reparented the first time it opens. It must leave
    // .custom-select-container because that chain carries the sliding
    // .modal-dialog `transform`, which becomes the containing block of every
    // `position: fixed` descendant (the viewport coordinates and the escape from
    // the modal `overflow: auto` would both be lost).
    //
    // Inside a modal it is attached to the .modal element itself, never to
    // <body>: Bootstrap traps the focus on that element and its `focusin`
    // listener on document pulls the focus back into the modal, which made the
    // search field impossible to type into. The .modal has no transform, so it
    // is still not the containing block of the fixed panel, and fixed children
    // are not clipped by its overflow.
    mount_()
    {
        if (!this.dropdown)
            return;

        const host = this.container.closest('.modal') || document.body;

        if (this.dropdown.parentElement !== host)
            host.append(this.dropdown);
    }

    openPanel_()
    {
        if (this.open || !this.dropdown)
            return;

        if (this.display.classList.contains('disabled'))
            return;

        // Another instance may still be showing its panel.
        if (openInstance && openInstance !== this)
            openInstance.closePanel_();
        openInstance = this;

        this.mount_();

        this.open = true;
        this.dropdown.classList.remove('d-none');
        this.display.setAttribute('aria-expanded', 'true');
        this.display.classList.add('is-open');
        this.searchBox.setAttribute('aria-expanded', 'true');

        this.position_();

        // Reopen with a clean list, active item on the current selection.
        this.searchBox.value = '';
        this.filter_('');

        const selected = dom.qs('.custom-select-item.selected', this.options);
        this.setActive_(selected || this.visibleItems_()[0] || null);

        setTimeout(() => this.searchBox.focus(), 0);
    }

    closePanel_(focusDisplay = false)
    {
        if (!this.dropdown)
            return;

        if (openInstance === this)
            openInstance = null;

        this.open = false;
        this.dropdown.classList.add('d-none');
        this.dropdown.classList.remove('is-flipped');
        this.display.setAttribute('aria-expanded', 'false');
        this.display.classList.remove('is-open');
        this.searchBox.setAttribute('aria-expanded', 'false');
        this.searchBox.removeAttribute('aria-activedescendant');
        this.setActive_(null);

        // Clear search when closing
        this.searchBox.value = '';
        this.freeContainer.classList.add('d-none');
        this.freeText.textContent = '';
        this.filter_('');

        if (focusDisplay)
            this.display.focus();
    }

    // Kept for backwards compatibility with the previous public name.
    CloseDropdown_()
    {
        this.closePanel_();
    }

    // ── Filtering and keyboard state ─────────────────────────────────────

    allItems_()
    {
        return dom.qsa('.custom-select-item', this.options);
    }

    visibleItems_()
    {
        return this.allItems_().filter(item => !item.classList.contains('d-none'));
    }

    // Hides the items that do not match and highlights the match inside the
    // ones that do. The original markup is cached so the highlighting is
    // reversible (options may carry icons or colour swatches).
    filter_(query)
    {
        const needle = String(query ?? '').toLowerCase();

        for (const item of this.allItems_())
        {
            if (!this.originalHTML.has(item))
                this.originalHTML.set(item, item.innerHTML);

            const text = item.textContent.toLowerCase();
            const match = needle === '' || text.includes(needle);

            item.classList.toggle('d-none', !match);
            this.restore_(item);

            if (match && needle !== '')
                this.highlight_(item, needle);

            if (!match && item === this.activeItem)
                this.setActive_(null);
        }

        if (this.emptyState)
            this.emptyState.classList.toggle('d-none', this.visibleItems_().length > 0);

        // The active item may have been filtered out
        if (!this.activeItem && this.open)
            this.setActive_(this.visibleItems_()[0] || null);
    }

    restore_(item)
    {
        const html = this.originalHTML.get(item);
        if (html !== undefined && item.innerHTML !== html)
            item.innerHTML = html;
    }

    // Wraps the matched substring of every text node in a <mark>.
    highlight_(item, needle)
    {
        const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
        const nodes = [];

        while (walker.nextNode())
            nodes.push(walker.currentNode);

        for (const node of nodes)
        {
            const text = node.nodeValue;
            const index = text.toLowerCase().indexOf(needle);
            if (index < 0)
                continue;

            const mark = document.createElement('mark');
            mark.className = 'custom-select-match';
            mark.textContent = text.slice(index, index + needle.length);

            const fragment = document.createDocumentFragment();
            if (index > 0)
                fragment.append(text.slice(0, index));
            fragment.append(mark);

            const rest = text.slice(index + needle.length);
            if (rest)
                fragment.append(rest);

            node.parentNode.replaceChild(fragment, node);
        }
    }

    setActive_(item)
    {
        if (this.activeItem)
            this.activeItem.classList.remove('is-active');

        this.activeItem = item || null;

        if (!this.activeItem)
        {
            this.searchBox.removeAttribute('aria-activedescendant');
            return;
        }

        this.activeItem.classList.add('is-active');

        if (this.activeItem.id)
            this.searchBox.setAttribute('aria-activedescendant', this.activeItem.id);

        this.activeItem.scrollIntoView({ block: 'nearest' });
    }

    moveActive_(step)
    {
        const items = this.visibleItems_();
        if (items.length === 0)
            return;

        if (step === 'first')
            return this.setActive_(items[0]);

        if (step === 'last')
            return this.setActive_(items[items.length - 1]);

        const current = items.indexOf(this.activeItem);
        const next = current < 0
            ? (step > 0 ? 0 : items.length - 1)
            : (current + step + items.length) % items.length;

        this.setActive_(items[next]);
    }

    // ── Selection ────────────────────────────────────────────────────────

    // Applies one option: value, display text, visual state and change event
    selectItem_(item)
    {
        if (!item)
            return;

        // a) Get data value and the un-highlighted HTML content
        const selectedValue = item.dataset.value;
        if (!this.originalHTML.has(item))
            this.originalHTML.set(item, item.innerHTML);
        const selectedHtml = this.originalHTML.get(item);

        // b) Update hidden field for form submission
        this.hiddenInput.value = selectedValue;

        // c) Update visible display text with HTML content. An option may declare
        // a reduced markup for the trigger, so a hint line never leaks into it.
        this.selectedText.innerHTML = this.displayHTML.get(item) ?? selectedHtml;

        // The native tooltip of the option explains the choice on the trigger too.
        const selectedTitle = item.getAttribute('title');
        if (selectedTitle)
            this.display.setAttribute('title', selectedTitle);
        else
            this.display.removeAttribute('title');

        // d) Mark item as selected (visual + ARIA state)
        for (const option of this.allItems_())
        {
            option.classList.remove('selected');
            option.setAttribute('aria-selected', 'false');
        }
        item.classList.add('selected');
        item.setAttribute('aria-selected', 'true');

        // e) Close dropdown using method
        this.closePanel_();

        // f) Trigger custom event so other scripts know
        dom.emit(this.container, 'customselect:change', [selectedValue, selectedHtml]);
    }

    // Enables free-value mode: the typed text can become a new record of the
    // linked table through the onFreeValue callback (#177).
    enableFreeValue_(callback)
    {
        this.onFreeValue = callback || null;

        if (!this.onFreeValue)
            this.freeContainer.classList.add('d-none');
    }

    // Shows/hides the "create <text>" entry according to what was typed.
    updateFreeOption_(text)
    {
        if (!this.onFreeValue)
            return;

        if (text === '')
        {
            this.freeContainer.classList.add('d-none');
            this.freeText.textContent = '';
            return;
        }

        const i18n = window.structbxI18n;
        this.freeText.textContent = i18n
            ? i18n.t('custom_select.create_option', { text: text })
            : `Create "${text}"`;
        this.freeContainer.classList.remove('d-none');
    }

    // Sends the typed text to the owner controller, which creates the record
    // and resolves the new option value.
    confirmFreeValue_()
    {
        if (!this.onFreeValue)
            return;

        const text = this.searchBox.value.trim();
        if (text === '')
            return;

        this.freeContainer.classList.add('d-none');
        this.closePanel_();
        this.onFreeValue(text, this);
    }

    // ── Build / public API ───────────────────────────────────────────────

    Build_()
    {
        const root = dom.toElements(this.originalElement)[0];
        if (!root)
            return;

        // Clear original element first
        root.replaceChildren();
        root.append(this.html_element);

        // If it's an existing input, copy initial value
        const originalInput = dom.qs('input[type="hidden"]', root);
        if (originalInput && originalInput.value)
        {
            this.setValue(originalInput.value);
        }
    }

    // Set value programmatically
    setValue(value)
    {
        const item = this.findItem_(value);
        if (item)
        {
            this.selectItem_(item);
            return true;
        }
        return false;
    }

    // Clears the current selection: the field goes back to the placeholder text
    // and the hidden input empties so it is not submitted.
    clearValue()
    {
        if (this.hiddenInput.value === '' && !dom.qs('.custom-select-item.selected', this.options))
            return false;

        this.hiddenInput.value = '';
        this.selectedText.innerHTML = this.selectText;
        this.display.removeAttribute('title');

        for (const option of this.allItems_())
        {
            option.classList.remove('selected');
            option.setAttribute('aria-selected', 'false');
        }

        dom.emit(this.container, 'customselect:change', ['', this.selectedText.innerHTML]);
        return true;
    }

    // Removes every option and restores the empty state. The selection goes with
    // the options it pointed to, so the field ends up cleared.
    ClearOptions_()
    {
        this.clearValue();

        for (const item of this.allItems_())
            item.remove();

        this.setActive_(null);

        if (this.emptyState)
            this.emptyState.classList.remove('d-none');

        return this;
    }

    // Restores a previous selection. When the option still exists it is
    // selected normally; when it disappeared from the linked table the stored
    // text is kept so the field is not left visually empty while the hidden
    // value still satisfies `required`.
    setValueWithText(value, text = '')
    {
        if (this.setValue(value))
            return true;

        if ((value === undefined || value === null || value === '')
            && (text === undefined || text === null || text === ''))
            return false;

        this.hiddenInput.value = value === undefined || value === null ? '' : String(value);
        this.selectedText.textContent = text === undefined || text === null || text === '' ? String(value ?? '') : String(text);
        this.container.classList.add('is-restored');
        dom.emit(this.container, 'customselect:change', [this.hiddenInput.value, this.selectedText.innerHTML]);

        return true;
    }

    findItem_(value)
    {
        return this.allItems_().find(item => String(item.dataset.value) === String(value)) || null;
    }

    // Get current value
    getValue()
    {
        return this.hiddenInput.value;
    }

    // Get current text
    getText()
    {
        return this.selectedText.textContent;
    }

    // Add option dynamically
    AddOption_(value, html, data = {})
    {
        const newItem = dom.createFromHTML(`
            <li data-value="${value}" class="custom-select-item p-2" role="option" aria-selected="false">
                ${html}
            </li>
        `);

        newItem.id = `${this.uid}-option-${++this.optionId}`;

        // Add additional data if exists
        if (data.class)
            newItem.classList.add(...String(data.class).trim().split(/\s+/).filter(Boolean));
        if (data.icon)
            newItem.prepend(dom.createFromHTML(`<i class="${data.icon} me-2"></i>`));

        // Native tooltip of the option, so the panel and the trigger can explain
        // the choice without loading a tooltip runtime.
        if (data.title)
            newItem.setAttribute('title', data.title);

        // Reduced markup used as the text of the trigger. An option that shows a
        // second line (a hint) declares here the icon and the label only.
        if (data.displayHtml !== undefined && data.displayHtml !== null)
            this.displayHTML.set(newItem, data.displayHtml);

        // Keep the empty-state entry as the only placeholder
        if (this.emptyState && this.emptyState.parentNode === this.options)
            this.emptyState.classList.add('d-none');

        this.options.append(newItem);
        return newItem;
    }

    // Remove option
    RemoveOption_(value)
    {
        const item = this.findItem_(value);
        if (item)
        {
            // If it's the selected item, clear selection
            if (item.classList.contains('selected'))
            {
                this.hiddenInput.value = '';
                this.selectedText.innerHTML = this.selectText;
            }

            if (item === this.activeItem)
                this.setActive_(null);

            item.remove();

            if (this.emptyState && this.allItems_().length === 0)
                this.emptyState.classList.remove('d-none');

            return true;
        }
        return false;
    }

    // Enable/disable
    setDisabled(disabled)
    {
        if (disabled)
        {
            this.closePanel_();
            this.display.classList.add('disabled');
            this.display.setAttribute('tabindex', '-1');
            this.display.setAttribute('aria-disabled', 'true');
            this.searchBox.setAttribute('disabled', '');
            this.container.classList.add('disabled');
        }
        else
        {
            this.display.classList.remove('disabled');
            this.display.setAttribute('tabindex', '0');
            this.display.removeAttribute('aria-disabled');
            this.searchBox.removeAttribute('disabled');
            this.container.classList.remove('disabled');
        }
    }

    // Destructor
    destroy()
    {
        // Remove only the event listeners owned by this instance
        dom.off(this.listeners);
        this.listeners = [];

        for (const cleanup of this.cleanups)
            cleanup();
        this.cleanups = [];

        if (openInstance === this)
            openInstance = null;

        // Remove HTML: the panel lives outside the container (see constructor).
        if (this.dropdown)
            this.dropdown.remove();

        const root = dom.toElements(this.originalElement)[0];
        if (root)
            root.replaceChildren();

        // Clear references
        this.container = null;
        this.display = null;
        this.dropdown = null;
        this.options = null;
        this.emptyState = null;
        this.searchBox = null;
        this.hiddenInput = null;
        this.selectedText = null;
        this.freeContainer = null;
        this.freeText = null;
        this.freeLink = null;
        this.activeItem = null;
        this.onFreeValue = null;
        this.originalHTML = null;
    }
}
