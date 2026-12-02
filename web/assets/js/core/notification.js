// Toast notifications.
// Replaces wtools.Notification / wtools.NotificationType with the same public
// shape (constructor(type, time, element, clean) + Show_ / ShowNoClose_). The
// render is an accessible stack of toasts: the stylesheet (notifications.css)
// owns the layout, this module only produces the markup.

import * as dom from './dom.js';
import { iconClass } from './icons.js';

const VARIANTS = {
    SUCCESS: 'success',
    WARNING: 'warning',
    ERROR: 'danger'
};

// One icon per resolved Bootstrap variant.
const VARIANT_ICONS = {
    success: 'success',
    warning: 'warning',
    danger: 'error'
};

// Older toasts of the same stack are discarded beyond this depth, otherwise a
// long session piles them up until they cover the page.
const MAX_STACKED = 4;

function label_(key, fallback)
{
    const i18n = window.structbxI18n;
    return i18n ? i18n.t(key) : fallback;
}

export class Notification
{
    constructor(notification_type = 'WARNING', time = 5000, element = '#notifications', clean = false, title = '')
    {
        this.notification_type = notification_type;
        this.time = time;
        this.element = element;
        this.clean = clean;
        this.title = title;
        this.notification = null;
        this.timeout = null;
        this.deadline = 0;
        this.remaining = null;
        this.listeners = [];
    }

    variant_()
    {
        return VARIANTS[this.notification_type] || VARIANTS.WARNING;
    }

    // Renders the toast markup, without attaching it.
    build_(message, close)
    {
        const variant = this.variant_();

        const toast = document.createElement('div');
        toast.className = `app-toast alert alert-${variant}`;

        const icon = document.createElement('i');
        icon.className = `${iconClass(VARIANT_ICONS[variant])} app-toast__icon`;
        icon.setAttribute('aria-hidden', 'true');

        const body = document.createElement('div');
        body.className = 'app-toast__body';

        if (this.title)
        {
            const heading = document.createElement('p');
            heading.className = 'app-toast__title';
            heading.textContent = this.title;
            body.append(heading);
        }

        // The message is trusted markup: ResponseManager injects badges and a
        // collapsible detail block, so it must be wrapped, never escaped.
        const text = document.createElement('div');
        text.className = 'app-toast__message';
        text.innerHTML = String(message ?? '');
        body.append(text);

        toast.append(icon, body);

        if (close)
        {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-close app-toast__close';
            button.setAttribute('aria-label', label_('common.close', 'Close'));
            button.addEventListener('click', () => this.close_(toast));
            toast.append(button);
        }

        // The bar only exists when the toast closes itself: errors (time: 0)
        // stay on screen until the user dismisses them.
        if (this.time > 0)
        {
            const progress = document.createElement('span');
            progress.className = 'app-toast__progress';
            progress.setAttribute('aria-hidden', 'true');
            progress.style.setProperty('--toast-duration', `${this.time}ms`);
            toast.append(progress);
        }

        return toast;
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

        // Containers declared in HTML already carry these attributes; the ones
        // created on the fly by the controllers do not.
        if (!target.hasAttribute('role'))
            target.setAttribute('role', 'status');

        if (!target.hasAttribute('aria-live'))
            target.setAttribute('aria-live', 'polite');

        this.trim_();
        this.notification = this.build_(message, close);
        target.append(this.notification);
        this.listen_();
        this.timeout_();

        return this;
    }

    ShowNoClose_(message)
    {
        return this.Show_(message, false);
    }

    // Drops the oldest toasts of the same stack, keeping room for the new one.
    trim_()
    {
        const target = dom.toElements(this.element)[0];
        if (!target)
            return;

        const stacked = Array.from(target.children);
        while (stacked.length >= MAX_STACKED)
            stacked.shift().remove();
    }

    // Hovering or focusing a toast pauses its auto-close, so a message with a
    // link or a collapsible detail is not yanked away while being read.
    listen_()
    {
        if (!this.notification)
            return;

        this.listeners.push(dom.on(this.notification, 'mouseenter', () => this.pause_()));
        this.listeners.push(dom.on(this.notification, 'mouseleave', () => this.resume_()));
        this.listeners.push(dom.on(this.notification, 'focusin', () => this.pause_()));
        this.listeners.push(dom.on(this.notification, 'focusout', () => this.resume_()));
    }

    timeout_()
    {
        if (!(this.time > 0))
            return;

        this.remaining = null;
        this.deadline = Date.now() + this.time;
        this.timeout = setTimeout(() =>
        {
            this.close_(this.notification);
        }, this.time);
    }

    pause_()
    {
        if (!this.timeout || !this.notification)
            return;

        clearTimeout(this.timeout);
        this.timeout = null;
        this.remaining = Math.max(0, this.deadline - Date.now());
        this.notification.classList.add('is-paused');
    }

    resume_()
    {
        if (this.remaining === null || !this.notification || !(this.time > 0))
            return;

        this.notification.classList.remove('is-paused');
        this.deadline = Date.now() + this.remaining;
        this.timeout = setTimeout(() =>
        {
            this.close_(this.notification);
        }, this.remaining);
        this.remaining = null;
    }

    close_(notification)
    {
        if (!notification)
            return;

        if (this.timeout)
            clearTimeout(this.timeout);

        this.timeout = null;
        this.remaining = null;

        notification.classList.add('is-closing');
        setTimeout(() => notification.remove(), 200);
    }

    // Removes the notification and cancels its pending auto-close.
    Clear_()
    {
        if (this.timeout)
            clearTimeout(this.timeout);

        dom.off(this.listeners);
        this.listeners = [];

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
