// Base building block for page components (modals, blocks, dropdowns).

import * as dom from '../core/dom.js';
import { hideModal } from '../core/modal.js';

export class ComponentTypes
{
    static get BLOCK() { return 'block'; }
    static get MODAL() { return 'modal'; }
    static get DROPDOWN() { return 'dropdown'; }
}

export class Component
{
    constructor(identifier, type = ComponentTypes.MODAL)
    {
        this.identifier = identifier;
        this.notifications = `${identifier} .notifications`;
        this.type = type;
    }

    ClearNotifications_()
    {
        dom.empty(this.notifications);
    }

    CloseModal_()
    {
        hideModal(this.identifier);
    }

    ResetForms_()
    {
        for (const form of dom.qsa(`${this.identifier} form`))
        {
            if (typeof form.reset === 'function')
                form.reset();
        }
    }
}
