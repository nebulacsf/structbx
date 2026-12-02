// Bootstrap 5 modal helpers.
// Replaces the jQuery based $(...).modal('show' | 'hide') API.

import * as dom from './dom.js';

// Two modals can be open at the same time: the CRUD dialogs of the table
// settings are declared inside #component_settings, so one Escape keydown
// bubbles through both and Bootstrap hides the whole stack in the same tick.
// Whichever modal loses that race keeps its .modal-backdrop: a fixed overlay
// with nothing above it that swallows every click on the page.
// When more than one modal is open, the guard below closes only the top of the
// stack and stops the event before the ancestors' own handlers see it. A single
// open modal is left entirely to Bootstrap.
const openModals = [];
let guardInstalled = false;

function installEscapeGuard_()
{
    if (guardInstalled)
        return;

    guardInstalled = true;

    dom.on(document, 'shown.bs.modal', (event) =>
    {
        const modal = event.target;
        if (modal instanceof Element && !openModals.includes(modal))
            openModals.push(modal);
    });

    dom.on(document, 'hidden.bs.modal', (event) =>
    {
        const index = openModals.indexOf(event.target);
        if (index >= 0)
            openModals.splice(index, 1);
    });

    // Capture phase on purpose: Bootstrap listens on the modal element itself,
    // so this has to run before the event reaches it.
    document.addEventListener('keydown', (event) =>
    {
        if (event.key !== 'Escape' || event.defaultPrevented || openModals.length < 2)
            return;

        // The custom selects own the key while their panel is open.
        if (event.target instanceof Element &&
            event.target.closest('.custom-select-dropdown, .searchBox'))
            return;

        event.stopPropagation();
        hideModal(openModals[openModals.length - 1]);
    }, true);
}

function instance_(target)
{
    const element = dom.toElements(target)[0];
    if (!element)
        return null;

    if (!window.bootstrap || !window.bootstrap.Modal)
    {
        console.error('Bootstrap Modal API is not available.');
        return null;
    }

    installEscapeGuard_();

    return window.bootstrap.Modal.getOrCreateInstance(element);
}

export function showModal(target)
{
    const modal = instance_(target);
    if (modal)
        modal.show();

    return modal;
}

export function hideModal(target)
{
    const modal = instance_(target);
    if (modal)
        modal.hide();

    return modal;
}

export function toggleModal(target)
{
    const modal = instance_(target);
    if (modal)
        modal.toggle();

    return modal;
}

// Native replacement for the delegated 'shown.bs.modal' handler.
export function onModalShown(target, callback)
{
    return dom.on(target, 'shown.bs.modal', callback);
}

export function onModalHidden(target, callback)
{
    return dom.on(target, 'hidden.bs.modal', callback);
}

// Resets every form inside the modal and clears the notification area.
export function resetModal(target)
{
    for (const modal of dom.toElements(target))
    {
        for (const form of dom.qsa('form', modal))
        {
            if (typeof form.reset === 'function')
                form.reset();

            form.classList.remove('was-validated');
        }

        dom.empty(dom.qsa('.notifications', modal));
    }
}
