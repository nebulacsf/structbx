import * as dom from '../core/dom.js';
import { toNodes } from '../core/ui.js';

export class CustomSelect
{
    constructor(element, options = {})
    {
        // 1. Variables
        const self = this;
        this.open = false;
        const i18n = window.structbxI18n;
        this.selectText = options.selectText || (i18n ? i18n.t('custom_select.select_option') : 'Select an Option...');
        this.searchText = options.searchText || (i18n ? i18n.t('custom_select.search') : 'Search options...');

        // 2. Save the original selector/element
        this.originalElement = element;
        this.containerSelector = element;

        // 3. Create HTML first
        this.html_element = dom.createFromHTML(`
            <div class="custom-select-container">
                <input type="hidden" class="selectValue" name="selected_option" value="">
                <div class="custom-select-display form-control d-flex justify-content-between align-items-center shadow-sm" tabindex="0">
                    <span class="selectedText">${this.selectText}</span>
                    <i class="fas fa-chevron-down"></i>
                </div>
                <div class="custom-select-dropdown shadow-lg d-none">
                    <div class="p-2 border-bottom">
                        <input type="text" class="form-control searchBox" placeholder="${this.searchText}">
                    </div>
                    <ul class="selectOptions custom-select-list list-unstyled mb-0">
                    </ul>
                </div>
            </div>
        `);

        // 4. Add to DOM first
        this.Build_();

        // 5. Search elements INSIDE the already created container
        // Use find() instead of concatenated selectors
        const root = dom.toElements(element)[0];
        this.container = dom.qs('.custom-select-container', root);
        this.display = dom.qs('.custom-select-display', this.container);
        this.dropdown = dom.qs('.custom-select-dropdown', this.container);
        this.options = dom.qs('.selectOptions', this.container);
        this.searchBox = dom.qs('.searchBox', this.container);
        this.hiddenInput = dom.qs('.selectValue', this.container);
        this.selectedText = dom.qs('.selectedText', this.container);

        // Listeners owned by this instance, removed only in destroy()
        this.listeners = [];

        // --- 1. Dropdown Toggle Handling ---
        this.listeners.push(dom.on(this.display, 'click', (e) =>
        {
            e.stopPropagation(); // Prevent click from propagating to document
            this.dropdown.classList.toggle('d-none');
            this.open = !this.dropdown.classList.contains('d-none');

            // Focus on search box when opening
            if (!this.dropdown.classList.contains('d-none'))
            {
                setTimeout(() => this.searchBox.focus(), 50); // Small delay to ensure visibility
            }
        }));

        // --- 2. Close Dropdown when clicking outside ---
        this.listeners.push(dom.on(document, 'click', function(e)
        {
            if (!self.open)
                return;

            // Clicks inside this select are handled by their own listeners
            if (self.container.contains(e.target))
                return;

            self.CloseDropdown_();
        }));

        // --- 3. Option Selection and Update ---
        this.listeners.push(dom.on(this.options, 'click', '.custom-select-item', (e) =>
        {
            self.selectItem_(e.delegateTarget);
        }));

        // --- 4. Instant Search Functionality ---
        this.listeners.push(dom.on(this.searchBox, 'keyup', function()
        {
            const searchText = this.value.toLowerCase().trim();

            for (const item of dom.qsa('.custom-select-item', self.options))
            {
                const itemText = item.textContent.toLowerCase();
                item.classList.toggle('d-none', !itemText.includes(searchText));
            }
        }));

        // 6. Handle Escape key to close
        this.listeners.push(dom.on(this.searchBox, 'keydown', function(e)
        {
            if (e.key === 'Escape')
            {
                self.CloseDropdown_();
            }
        }));
    }

    // Applies one option: value, display text, visual state and change event
    selectItem_(item)
    {
        if (!item)
            return;

        // a) Get data value and enriched HTML content
        const selectedValue = item.dataset.value;
        const selectedHtml = item.innerHTML;

        // b) Update hidden field for form submission
        this.hiddenInput.value = selectedValue;

        // c) Update visible display text with HTML content
        this.selectedText.innerHTML = selectedHtml;

        // d) Mark item as selected (visual style)
        for (const option of dom.qsa('.custom-select-item', this.options))
            option.classList.remove('selected');
        item.classList.add('selected');

        // e) Close dropdown using method
        this.CloseDropdown_();

        // f) Trigger custom event so other scripts know
        dom.emit(this.container, 'customselect:change', [selectedValue, selectedHtml]);
    }

    // Method to close dropdown (reusable)
    CloseDropdown_()
    {
        this.dropdown.classList.add('d-none');
        this.open = false;

        // Clear search when closing
        this.searchBox.value = '';
        for (const item of dom.qsa('.custom-select-item', this.options))
            item.classList.remove('d-none');
    }

    // Improved Build method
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
        const item = dom.qs(`[data-value="${value}"]`, this.options);
        if (item)
        {
            this.selectItem_(item);
            return true;
        }
        return false;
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
            <li data-value="${value}" class="custom-select-item p-2">
                ${html}
            </li>
        `);

        // Add additional data if exists
        if (data.class)
            newItem.classList.add(...String(data.class).trim().split(/\s+/).filter(Boolean));
        if (data.icon)
            newItem.prepend(dom.createFromHTML(`<i class="${data.icon} me-2"></i>`));

        this.options.append(newItem);
        return newItem;
    }

    // Remove option
    RemoveOption_(value)
    {
        const item = dom.qs(`[data-value="${value}"]`, this.options);
        if (item)
        {
            // If it's the selected item, clear selection
            if (item.classList.contains('selected'))
            {
                this.hiddenInput.value = '';
                this.selectedText.innerHTML = this.selectText;
            }
            item.remove();
            return true;
        }
        return false;
    }

    // Enable/disable
    setDisabled(disabled)
    {
        if (disabled)
        {
            this.display.classList.add('disabled');
            this.display.setAttribute('tabindex', '-1');
            this.container.classList.add('disabled');
        }
        else
        {
            this.display.classList.remove('disabled');
            this.display.setAttribute('tabindex', '0');
            this.container.classList.remove('disabled');
        }
    }

    // Destructor
    destroy()
    {
        // Remove only the event listeners owned by this instance
        dom.off(this.listeners);
        this.listeners = [];

        // Remove HTML
        const root = dom.toElements(this.originalElement)[0];
        if (root)
            root.replaceChildren();

        // Clear references
        this.container = null;
        this.display = null;
        this.dropdown = null;
        this.options = null;
        this.searchBox = null;
        this.hiddenInput = null;
        this.selectedText = null;
    }
};

export class Footers
{
    constructor()
    {

    }
    footer()
    {
        let year = new Date().getFullYear();
        const i18n = window.structbxI18n;
        const copyright = i18n ? i18n.t('footer.copyright', { year }) : `Copyright &copy; ${year} StructBX.`;
        const privacy = i18n ? i18n.t('footer.privacy_policy') : 'Pol&iacute;tica de privacidad';
        const terms = i18n ? i18n.t('footer.terms_conditions') : 'T&eacute;rminos y condiciones';
        const license = i18n ? i18n.t('footer.license') : 'Licencia Apache 2.0';
        dom.appendHTML(".main_footer", `
            <div class="py-3 my-4">
                <div class="d-flex align-items-center justify-content-between small">
                    <div class="text-muted">${copyright}</div>
                    <div>
                        <a target="_blank" href="https://structbx.com">structbx.com</a>
                        &middot;
                        <a target="_blank" href="https://structbx.com/assets/files/terms_and_conditions.pdf">${privacy}</a>
                        &middot;
                        <a target="_blank" href="https://structbx.com/assets/files/privacy_policy.pdf">${terms}</a>
                        &middot;
                        <a target="_blank" href="https://www.apache.org/licenses/LICENSE-2.0">${license}</a>
                    </div>
                </div>
            </div>
        `);
    }
}

export class Headers
{
    constructor(){}
    header()
    {
        const currentLang = localStorage.getItem('structbx_lang') || 'en';
        const currentTheme = localStorage.getItem('structbx_theme') || 'dark';
        dom.appendHTML("#header_main", `
            <div class="container-xxl d-flex justify-content-between">
                <a class="navbar-brand d-flex align-items-center m-0 user-select-none" href="/">
                    <div class="container">
                        <img width="40px;" src="/api/general/instanceLogo/read?logo-color=white" alt="Logo">
                    </div>
                </a>
                <button class="navbar-toggler d-md-none collapsed btn-ligth text-end user-select-none" type="button" data-bs-toggle="collapse" data-bs-target=".sidebar" aria-controls="sidebar" aria-expanded="false" aria-label="Toggle navigation">
                    <i class="fas fa-bars" style="color:#fff;"></i>
                </button>
                <div class="sidebar d-md-flex justify-content-between collapse navbar-collapse text-center text-md-left user-select-none">
                    <ul class="navbar-nav">
                        <li class="nav-item ms-md-2 mt-2 mt-md-0">
                            <div class="d-flex align-items-center h-100">
                                <h5 id="instance_name" class="m-0 fw-bold"></h5>
                            </div>
                        </li>
                    </ul>
                </div>
                <div class="sidebar d-md-flex collapse navbar-collapse text-center text-md-left">
                    <ul class="navbar-nav ms-md-auto me-3 me-lg-4">
                        <li class="nav-item me-2">
                            <div class="dropdown">
                                <a class="btn btn-ligth dropdown-toggle" type="button" id="component_databases_selector_btn" data-bs-toggle="dropdown" aria-expanded="false">
                                    <i class="fas fa-building me-2"></i>
                                    <span class="database_name"></span>
                                </a>
                                <ul id="component_databases_selector" class="dropdown-menu" aria-labelledby="component_databases_selector_btn">
                                </ul>
                            </div>
                        </li>
                        <div class="vr mx-4 d-none d-md-inline-block"></div>
                        <li class="nav-item me-2">
                            <div class="dropdown">
                                <a class="btn btn-ligth dropdown-toggle" type="button" id="language_selector_btn" data-bs-toggle="dropdown" aria-expanded="false">
                                    <i class="fas fa-globe me-1"></i>
                                    <span id="language_selector_text">${currentLang === 'es' ? 'ES' : 'EN'}</span>
                                </a>
                                <ul class="dropdown-menu" aria-labelledby="language_selector_btn">
                                    <li><a class="dropdown-item language-option ${currentLang === 'en' ? 'active' : ''}" href="#" data-lang="en">EN - English</a></li>
                                    <li><a class="dropdown-item language-option ${currentLang === 'es' ? 'active' : ''}" href="#" data-lang="es">ES - Español</a></li>
                                </ul>
                            </div>
                        </li>
                        <div class="vr mx-4 d-none d-md-inline-block"></div>
                        <li class="nav-item me-2">
                            <button class="btn btn-ligth" id="theme_toggle" type="button" data-i18n-title="theme.toggle" title="Toggle theme">
                                <i class="fas ${currentTheme === 'dark' ? 'fa-moon' : 'fa-sun'}"></i>
                            </button>
                        </li>
                        <div class="vr mx-4 d-none d-md-inline-block"></div>
                        <li class="nav-item me-2">
                            <div class="d-flex align-items-center h-100 text-center">
                                <a class="btn btn-sm btn-outline-light py-2 px-4 d-block d-md-inline-block w-100 mb-2 mb-md-0 go-button" go-path="/settings" go-hash="#my_account" href="#">
                                    <span class="me-2"><i class="fas fa-user"></i></span>
                                    <span class="username_logued"></span>
                                </a>
                            </div>
                        </li>
                        <div class="vr mx-4 d-none d-md-inline-block"></div>
                        <li class="nav-item me-2 text-light">
                            <a class="nav-link" href="/settings">
                                <i class="fas fa-cog fa-fw text-light"></i>
                            </a>
                        </li>
                        <li class="nav-item me-2">
                            <a class="nav-link" href="#" id="logout-button">
                                <i class="fas fa-sign-out-alt text-light"></i>
                            </a>
                        </li>
                    </ul>
                </div>
            </div>
        `);

        dom.bind(document, 'click', '.language-option', function(e)
        {
            e.preventDefault();
            const lang = e.delegateTarget.dataset.lang;
            localStorage.setItem('structbx_lang', lang);
            location.reload();
        });

        dom.bind(document, 'click', '#theme_toggle', function()
        {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', newTheme);
            localStorage.setItem('structbx_theme', newTheme);
            const icon = dom.qs('i', e.delegateTarget);
            if (icon)
            {
                icon.classList.toggle('fa-moon');
                icon.classList.toggle('fa-sun');
            }
        });
    }
}

export class Sidebars
{
    constructor() {}
    sidebarMenu ()
    {
        const i18n = window.structbxI18n;
        const dbHeading = i18n ? i18n.t('sidebar.databases') : 'DATABASES';
        const sidebar_menu = dom.createFromHTML('<nav class="nav nav-pills flex-column justify-contents-between pt-4"></nav>');
        sidebar_menu.append(...toNodes(`
            <h5 class="small text-uppercase text-muted">${dbHeading}</h5>
            <div id="component_sidebar_databases">
                <div class="notifications"></div>
                <div class="contents"></div>
            </div>
        `));

        const menu = dom.qs("#menu_main");
        if (menu)
            menu.append(sidebar_menu);
    }
}
