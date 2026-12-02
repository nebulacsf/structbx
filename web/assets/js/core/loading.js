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
            html: node.innerHTML,
            disabled: node.hasAttribute('disabled')
        }));

        this.On_();
    }

    On_()
    {
        this.active = true;

        for (const { node } of this.originals)
        {
            if (this.type === 'button' && this.change === true)
                node.setAttribute('disabled', '');
            else if (this.type === 'block' && this.change === true)
                node.classList.remove('d-none');

            node.replaceChildren();
            if (this.content_to_change)
                node.append(dom.toNode(this.content_to_change));
        }
    }

    Off_()
    {
        this.active = false;

        for (const { node, html, disabled } of this.originals)
        {
            if (this.type === 'button' && this.change === true)
            {
                if (!disabled)
                    node.removeAttribute('disabled');
            }
            else if (this.type === 'block' && this.change === true)
            {
                node.classList.add('d-none');
            }

            node.innerHTML = html;
        }

        return this;
    }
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
