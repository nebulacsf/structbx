// Loading states.
// Replaces wtools.ElementState, wtools.WaitAnimation and wtools.FullScreenMessage.
// A missing target is a no-op, some pages do not render #wait_animation_page.

import * as dom from './dom.js';

function waitText_()
{
    const i18n = window.structbxI18n;
    return i18n ? i18n.t('common.please_wait') : 'Please wait...';
}

export class WaitAnimation
{
    get for_button()
    {
        return '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>';
    }

    get for_block()
    {
        return `
            <div class="spinner_wait d-flex justify-content-center p-2">
                <div class="spinner_wait_content spinner-border" role="status">
                    <span class="visually-hidden">...</span>
                </div>
            </div>`;
    }

    get for_select()
    {
        return `
            <option class="d-flex justify-content-center p-2 disabled">
                <div class="spinner-border" role="status">
                    <span class="visually-hidden">...</span>
                </div>
            </option>`;
    }

    get for_page()
    {
        return `
            <div class="app-overlay" role="status" aria-live="polite">
                <div class="app-overlay__box">
                    <div class="app-overlay__spinner spinner-border" aria-hidden="true"></div>
                    <p class="app-overlay__text">${waitText_()}</p>
                </div>
            </div>`;
    }

    // Grey blocks used while a region is still loading.
    get for_skeleton()
    {
        return '<div class="app-skeleton w-100" aria-hidden="true"></div>';
    }
}

export class ElementState
{
    constructor(element, change = false, type = 'button', content_to_change = '')
    {
        this.element = element;
        this.change = change;
        this.type = type;
        this.content_to_change = content_to_change;
        this.active = false;
        this.originals = dom.toElements(element).map(node => ({
            node,
            fragment: null,
            placeholder: null,
            disabled: node.hasAttribute('disabled')
        }));

        this.On_();
    }

    On_()
    {
        this.active = true;

        for (const original of this.originals)
        {
            const node = original.node;

            if (this.type === 'button' && this.change === true)
                node.setAttribute('disabled', '');
            else if (this.type === 'block' && this.change === true)
                node.classList.remove('d-none');

            // The original children are moved to a fragment instead of being
            // re-serialized: Off_() puts back the very same nodes and, when the
            // region was painted by someone else meanwhile, leaves it alone.
            original.fragment = document.createDocumentFragment();
            while (node.firstChild)
                original.fragment.appendChild(node.firstChild);

            if (this.content_to_change)
            {
                original.placeholder = dom.toNode(this.content_to_change);
                node.append(original.placeholder);
            }
        }
    }

    Off_()
    {
        this.active = false;

        for (const original of this.originals)
        {
            const node = original.node;

            if (this.type === 'button' && this.change === true)
            {
                if (!original.disabled)
                    node.removeAttribute('disabled');
            }
            else if (this.type === 'block' && this.change === true)
            {
                node.classList.add('d-none');
            }

            // A late Off_() must never erase content painted by another read, so
            // the original children come back only while this placeholder is
            // still the one and only content of the node.
            const holds_placeholder = original.placeholder
                ? original.placeholder.parentNode === node && node.childNodes.length === 1
                : node.childNodes.length === 0;

            if (!holds_placeholder || !original.fragment)
                continue;

            if (original.placeholder)
                original.placeholder.remove();

            node.append(original.fragment);
            original.fragment = null;
        }

        return this;
    }
}

// Full screen error: the page cannot render its content at all, so the visitor
// gets an opaque overlay with the reason and a way out (retry or home).
// The waiting overlay is switched off first, otherwise it would stay on top of
// the message and the page would look stuck.
export function showFullScreenError({ title = '', message = '', detail = '', retryLabel = '', homeLabel = '', icon = 'bi-exclamation-triangle' } = {})
{
    // 1. Stop any spinner already on screen
    for (const node of dom.toElements('#wait_animation_page'))
    {
        node.replaceChildren();
        node.classList.add('d-none');
    }

    // 2. Remove a previous fatal overlay, showFullScreenError may be called twice
    for (const node of dom.toElements('.app-overlay--fatal'))
        node.remove();

    const container = document.createElement('div');
    container.className = 'app-overlay app-overlay--fatal';
    container.setAttribute('role', 'alertdialog');
    container.setAttribute('aria-live', 'assertive');

    const box = document.createElement('div');
    box.className = 'app-overlay__box app-overlay__box--fatal';

    const logo = document.createElement('img');
    logo.src = '/assets/images/logo.png';
    logo.alt = 'StructBX';
    logo.width = 56;
    logo.height = 56;
    logo.className = 'app-overlay__logo';

    const heading = document.createElement('h1');
    heading.className = 'app-overlay__heading';
    heading.textContent = title;

    const text = document.createElement('p');
    text.className = 'app-overlay__description';
    text.textContent = message;

    // Technical reason, kept small: it helps whoever has to report the problem
    // without replacing the human readable message.
    const reason = document.createElement('p');
    reason.className = 'app-overlay__detail';
    reason.textContent = detail;

    const actions = document.createElement('div');
    actions.className = 'app-overlay__actions';

    if (retryLabel)
    {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn btn-primary';
        retry.textContent = retryLabel;
        retry.addEventListener('click', () => window.location.reload());
        actions.append(retry);
    }

    if (homeLabel)
    {
        const home = document.createElement('a');
        home.className = 'btn btn-outline-secondary';
        home.href = '/';
        home.textContent = homeLabel;
        actions.append(home);
    }

    const badge = document.createElement('i');
    badge.className = `bi ${icon} app-overlay__icon`;
    badge.setAttribute('aria-hidden', 'true');

    box.append(badge, logo, heading, text);

    if (detail)
        box.append(reason);

    box.append(actions);
    container.append(box);

    document.body.append(container);
    document.body.classList.add('has-fatal-overlay');

    return container;
}

// Full page message used to block the UI with an informative text.
export class FullScreenMessage
{
    constructor(message = '')
    {
        this.message = `
            <div class="app-overlay app-overlay--message" role="status" aria-live="polite">
                <div class="app-overlay__box">
                    <h4 class="app-overlay__title">${message}</h4>
                </div>
            </div>`;
    }

    Get_()
    {
        return dom.toNode(this.message);
    }
}
