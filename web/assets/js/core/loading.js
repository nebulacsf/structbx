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
            <div class="d-flex justify-content-center align-items-center position-fixed top-0 w-100 h-100 bg-white" style="z-index: 100000;">
                <div class="spinner-border" role="status"></div>
                <p class="ms-4">${waitText_()}</p>
            </div>`;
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
            <div class="d-flex justify-content-center align-items-center position-fixed top-0 w-100 h-100 bg-white" style="z-index: 100000;">
                <h4 class="ms-4 fw-bold">${message}</h4>
            </div>`;
    }

    Get_()
    {
        return dom.toNode(this.message);
    }
}
