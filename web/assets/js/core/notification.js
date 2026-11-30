// Bootstrap alerts used as floating notifications.
// Replaces wtools.Notification / wtools.NotificationType with the same public
// shape (constructor(type, time, element, clean) + Show_ / ShowNoClose_).

import * as dom from './dom.js';

const VARIANTS = {
    SUCCESS: 'success',
    WARNING: 'warning',
    ERROR: 'danger'
};

function label_(key, fallback)
{
    const i18n = window.structbxI18n;
    return i18n ? i18n.t(key) : fallback;
}

export class Notification
{
    constructor(notification_type = 'WARNING', time = 5000, element = '#notifications', clean = false)
    {
        this.notification_type = notification_type;
        this.time = time;
        this.element = element;
        this.clean = clean;
        this.notification = null;
        this.timeout = null;
    }

    variant_()
    {
        return VARIANTS[this.notification_type] || VARIANTS.WARNING;
    }

    // Renders the alert markup, without attaching it.
    build_(message, close)
    {
        const alert = document.createElement('div');
        alert.className = `alert alert-${this.variant_()} alert-dismissible fade show`;
        alert.setAttribute('role', 'alert');
        alert.innerHTML = String(message ?? '');

        if (close)
        {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-close';
            button.setAttribute('data-bs-dismiss', 'alert');
            button.setAttribute('aria-label', label_('common.close', 'Close'));
            alert.append(button);
        }

        return alert;
    }

    Show_(message, close = true)
    {
        // An empty selector means "no target", the caller only wants the
        // returned notification object.
        if (!this.element)
            return this;

        const target = dom.toElements(this.element)[0];
        if (!target)
        {
            console.warn('Notification target not found:', this.element);
            return this;
        }

        if (this.clean)
            dom.empty(target);

        this.notification = this.build_(message, close);
        target.append(this.notification);
        this.timeout_();

        return this;
    }

    ShowNoClose_(message)
    {
        return this.Show_(message, false);
    }

    timeout_()
    {
        if (!(this.time > 0))
            return;

        this.timeout = setTimeout(() =>
        {
            this.close_(this.notification);
        }, this.time);
    }

    close_(notification)
    {
        if (!notification)
            return;

        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 200);
    }

    // Removes the notification and cancels its pending auto-close.
    Clear_()
    {
        if (this.timeout)
            clearTimeout(this.timeout);

        this.close_(this.notification);
        this.notification = null;
        this.timeout = null;

        return this;
    }
}

export function notify(type, message, element = '#notifications', time = 5000)
{
    return new Notification(type, time, element).Show_(message);
}

export function clearNotifications(element = '#notifications')
{
    dom.empty(element);
}

// Flash messages survive a full page navigation, so an action that reloads the
// page can still report its result once the new document is ready (#189).
const FLASH_KEY = 'structbx_flash';

export function setFlash(type, message)
{
    try
    {
        sessionStorage.setItem(FLASH_KEY, JSON.stringify({ type, message }));
    }
    catch (error)
    {
        // Storage unavailable (private mode or quota): the message is lost,
        // the navigation must still happen.
    }
}

export function consumeFlash()
{
    try
    {
        const raw = sessionStorage.getItem(FLASH_KEY);
        if (!raw)
            return null;

        sessionStorage.removeItem(FLASH_KEY);
        return JSON.parse(raw);
    }
    catch (error)
    {
        return null;
    }
}
