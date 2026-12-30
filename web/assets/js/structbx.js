// Entry point for every authenticated page.
// Only the page controller is fetched: importing the four controllers
// statically pulled the whole model/core graph into every navigation (#UI).

import { I18n } from './i18n/i18n.js';
import { on, whenReady, qs, qsa } from './core/dom.js';
import { initShell } from './core/shell.js';
import { Notification, consumeFlash } from './core/notification.js';

const savedTheme = localStorage.getItem('structbx_theme');
if (savedTheme)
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

            // A field inside an inactive tab panel has no layout box. Focusing
            // it would leave the modal without a visible caret.
            if (field.getClientRects().length === 0)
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

// Lazy controller per page. The dynamic import keeps the initial bundle down
// to the i18n dictionaries plus the shell behaviour.
const PAGES = {
    'Login': () => import('./modules/login_controller.js').then(m => m.LoginController),
    'Start': () => import('./modules/start_controller.js').then(m => m.StartController),
    'Table': () => import('./modules/table_controller.js').then(m => m.TableController),
    'Settings': () => import('./modules/settings_controller.js').then(m => m.SettingsController)
};

whenReady(async () => {
    if (!window.structbxI18n)
    {
        window.structbxI18n = new I18n();
    }
    window.structbxI18n.translateDOM();

    initShell();

    // Shows the result of an action that reloaded the page, such as a deleted
    // table whose landing page is the start page (#189). It runs here, before
    // the lazy controller, so the message appears once on the page the user
    // lands on instead of staying alive until some other page consumes it.
    const flash = consumeFlash();
    if (flash && flash.message)
        new Notification(flash.type || 'SUCCESS').Show_(flash.message);

    const pageName = document.body.dataset.page;
    const loader = PAGES[pageName];

    if (!loader)
    {
        console.warn(`Controller not found: ${pageName}`);
        return;
    }

    try
    {
        const ControllerClass = await loader();
        new ControllerClass().init();
    }
    catch (error)
    {
        console.error(`Could not start the ${pageName} page.`, error);
    }
});
