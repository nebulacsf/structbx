// Bootstrap 5 modal helpers.
// Replaces the jQuery based $(...).modal('show' | 'hide') API.

import * as dom from './dom.js';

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
