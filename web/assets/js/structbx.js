import { LoginController } from './modules/login_controller.js';
import { StartController } from './modules/start_controller.js';
import { TableController } from './modules/table_controller.js';
import { SettingsController } from './modules/settings_controller.js';
import { I18n } from './i18n/i18n.js';
import { on, whenReady, qs, qsa } from './core/dom.js';

const savedTheme = localStorage.getItem('structbx_theme') || 'dark';
document.documentElement.setAttribute('data-theme', savedTheme);

const FOCUSABLE_MODAL_SELECTOR = [
    'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=checkbox]):not([type=radio]):not(:disabled)',
    'select:not(:disabled)',
    'textarea:not(:disabled)',
    '.custom-select-display'
].join(', ');

// Focuses the first usable field of the modal form. Fields living inside a
// dropdown menu are skipped (they are not visible yet) as well as the internal
// search box of the custom selects.
function focusFirstField(modal)
{
    for (const form of qsa('form', modal))
    {
        for (const field of qsa(FOCUSABLE_MODAL_SELECTOR, form))
        {
            if (field.classList.contains('searchBox'))
                continue;

            if (field.classList.contains('custom-select-display') && field.closest('.dropdown-menu'))
                continue;

            field.focus();
            return true;
        }
    }

    return false;
}

on(document, 'shown.bs.modal', '.modal', (event) => {
    const modal = event.delegateTarget;

    if (focusFirstField(modal))
        return;

    // The form may still be rendering its fields, watch until one appears.
    const body = qs('.modal-body', modal);
    if (!body)
        return;

    const observer = new MutationObserver(() => {
        if (focusFirstField(modal))
            observer.disconnect();
    });
    observer.observe(body, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 4000);
});

const Pages = {
    'Login': LoginController
    ,'Start': StartController
    ,'Table': TableController
    ,'Settings': SettingsController
};

whenReady(() => {
    if (!window.structbxI18n)
    {
        window.structbxI18n = new I18n();
    }
    window.structbxI18n.translateDOM();

    const pageName = document.body.dataset.page;
    const ControllerClass = Pages[pageName];

    if (ControllerClass) {
        const app = new ControllerClass();
        app.init();
    } else {
        console.warn(`Controller not found: ${pageName}`);
    }
});
