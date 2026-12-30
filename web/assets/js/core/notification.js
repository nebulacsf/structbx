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

// A success toast is the receipt of something the user has just seen happen in
// the table, so it stays on screen half as long as a warning. Errors are sent
// with time 0 and stay until they are dismissed.
const DEFAULT_TIMES = {
    success: 2500,
    warning: 5000,
    danger: 5000
};

// Timer state of every toast currently on screen, keyed by the card element.
// The element is the identity of the toast: one Notification instance shared
// between several messages cannot leak a pending timer, and a timeout that
// already fired can never close a card it no longer owns.
const TOAST_STATE = new WeakMap();

function state_(toast)
{
    let state = TOAST_STATE.get(toast);
    if (!state)
    {
        state = {
            signature: '',
            duration: 0,
            remaining: null,
            deadline: 0,
            timeout: null,
            listeners: []
        };
        TOAST_STATE.set(toast, state);
    }

    return state;
}

function schedule_(toast, duration)
{
    const state = state_(toast);

    if (state.timeout)
        clearTimeout(state.timeout);

    state.timeout = null;
    state.duration = duration;
    state.remaining = null;

    if (!(duration > 0))
        return;

    state.deadline = Date.now() + duration;
    state.timeout = setTimeout(() => close_(toast), duration);
}

// Hovering or focusing a toast pauses its auto-close, so a message with a link
// or a collapsible detail is not yanked away while being read.
function pause_(toast)
{
    const state = TOAST_STATE.get(toast);
    if (!state || !state.timeout)
        return;

    clearTimeout(state.timeout);
    state.timeout = null;
    state.remaining = Math.max(0, state.deadline - Date.now());
    toast.classList.add('is-paused');
}

function resume_(toast)
{
    const state = TOAST_STATE.get(toast);
    if (!state || state.remaining === null || !(state.duration > 0))
        return;

    toast.classList.remove('is-paused');

    const remaining = state.remaining;
    state.remaining = null;
    state.deadline = Date.now() + remaining;
    state.timeout = setTimeout(() => close_(toast), remaining);
}

function listen_(toast)
{
    const state = state_(toast);

    // dom.on() answers one wrapper per matched element, and dom.off() expects
    // that flat shape, so the wrappers are spread into the toast state.
    state.listeners.push(...dom.on(toast, 'mouseenter', () => pause_(toast)));
    state.listeners.push(...dom.on(toast, 'mouseleave', () => resume_(toast)));
    state.listeners.push(...dom.on(toast, 'focusin', () => pause_(toast)));
    state.listeners.push(...dom.on(toast, 'focusout', () => resume_(toast)));
}

// Restarts the visual countdown of a card that is being reused, so the bar
// matches the time the toast actually has left.
function restartProgress_(toast, duration)
{
    const progress = toast.querySelector('.app-toast__progress');

    if (!(duration > 0))
    {
        if (progress)
            progress.remove();
        return;
    }

    if (!progress)
        return;

    progress.style.setProperty('--toast-duration', `${duration}ms`);
    progress.style.animation = 'none';
    // Reflow so the animation restarts from zero on the same element.
    void progress.offsetWidth;
    progress.style.animation = '';
}

function close_(toast)
{
    if (!toast)
        return;

    const state = TOAST_STATE.get(toast);
    if (state)
    {
        if (state.timeout)
            clearTimeout(state.timeout);

        dom.off(state.listeners);
        TOAST_STATE.delete(toast);
    }

    toast.classList.add('is-closing');
    setTimeout(() => toast.remove(), 200);
}

function label_(key, fallback)
{
    const i18n = window.structbxI18n;
    return i18n ? i18n.t(key) : fallback;
}

export class Notification
{
    // `time` undefined means "use the default of the variant"; a caller that
    // passes 0 (errors) or an explicit millisecond value keeps it.
    constructor(notification_type = 'WARNING', time = undefined, element = '#notifications', clean = false, title = '')
    {
        this.notification_type = notification_type;
        this.time = time;
        this.element = element;
        this.clean = clean;
        this.title = title;
        this.notification = null;
        this.has_action_ = false;
        this.action_label_ = '';
        this.action_handler_ = null;
    }

    variant_()
    {
        return VARIANTS[this.notification_type] || VARIANTS.WARNING;
    }

    duration_()
    {
        const variant = this.variant_();
        const fallback = DEFAULT_TIMES[variant] ?? DEFAULT_TIMES.warning;

        if (this.time === undefined || this.time === null)
            return fallback;

        const time = Number(this.time);
        return Number.isFinite(time) ? Math.max(0, time) : fallback;
    }

    // Identity of the message inside a container: an identical repetition
    // refreshes the card already on screen instead of stacking a new one.
    signature_(message)
    {
        return `${this.variant_()}|${this.title}|${String(message ?? '')}`;
    }

    findDuplicate_(target, signature)
    {
        for (const card of Array.from(target.children))
        {
            if (card.classList.contains('is-closing'))
                continue;

            const state = TOAST_STATE.get(card);
            if (state && state.signature === signature)
                return card;
        }

        return null;
    }

    // Renders the toast markup, without attaching it.
    build_(message, close, duration)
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

        const action = this.action_button_();
        if (action)
            toast.append(action);

        if (close)
        {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-close app-toast__close';
            button.setAttribute('aria-label', label_('common.close', 'Close'));
            button.addEventListener('click', () => close_(toast));
            toast.append(button);
        }

        // The bar only exists when the toast closes itself: errors (time: 0)
        // stay on screen until the user dismisses them.
        if (duration > 0)
        {
            const progress = document.createElement('span');
            progress.className = 'app-toast__progress';
            progress.setAttribute('aria-hidden', 'true');
            progress.style.setProperty('--toast-duration', `${duration}ms`);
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

        const duration = this.action_duration_(this.duration_());
        const signature = this.signature_(message);

        // Repeating the message that is already on top of the stack refreshes
        // that card instead of piling up duplicates.
        const duplicate = this.findDuplicate_(target, signature);
        if (duplicate)
        {
            target.append(duplicate);
            duplicate.classList.remove('is-paused');
            state_(duplicate).signature = signature;
            restartProgress_(duplicate, duration);
            schedule_(duplicate, duration);
            this.notification = duplicate;
            return this;
        }

        this.trim_();
        this.notification = this.build_(message, close, duration);
        state_(this.notification).signature = signature;
        target.append(this.notification);
        listen_(this.notification);
        schedule_(this.notification, duration);

        return this;
    }

    ShowNoClose_(message)
    {
        return this.Show_(message, false);
    }

    // A toast that carries an action (today only "Undo") cannot close itself
    // before the user reaches the button, so the auto-close is disabled and the
    // countdown bar is dropped. The message signature stays the same, so an
    // identical repetition refreshes the card already on screen.
    ShowWithAction_(message, label, on_action)
    {
        this.has_action_ = true;
        this.action_label_ = label;
        this.action_handler_ = on_action;

        const result = this.Show_(message, true);

        this.has_action_ = false;
        this.action_label_ = '';
        this.action_handler_ = null;

        return result;
    }

    // The duration of a toast that carries an action is zero: it stays until
    // the user dismisses it or presses the button.
    action_duration_(duration)
    {
        if (!this.has_action_ || !this.action_handler_)
            return duration;

        return 0;
    }

    action_button_()
    {
        if (!this.has_action_ || !this.action_handler_)
            return null;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-link btn-sm app-toast__action';
        button.textContent = this.action_label_;
        button.addEventListener('click', (event) =>
        {
            event.preventDefault();
            const handler = this.action_handler_;
            if (handler)
                handler();
            close_(button.closest('.app-toast'));
        });

        return button;
    }

    // Drops the oldest toasts of the same stack, keeping room for the new one.
    trim_()
    {
        const target = dom.toElements(this.element)[0];
        if (!target)
            return;

        const stacked = Array.from(target.children);
        while (stacked.length >= MAX_STACKED)
        {
            const oldest = stacked.shift();
            const state = TOAST_STATE.get(oldest);
            if (state)
            {
                if (state.timeout)
                    clearTimeout(state.timeout);
                dom.off(state.listeners);
                TOAST_STATE.delete(oldest);
            }
            oldest.remove();
        }
    }

    // Removes the notification and cancels its pending auto-close.
    Clear_()
    {
        if (!this.notification)
            return this;

        const notification = this.notification;
        this.notification = null;
        close_(notification);

        return this;
    }
}

export function notify(type, message, element = '#notifications', time = undefined)
{
    return new Notification(type, time, element).Show_(message);
}

export function clearNotifications(element = '#notifications')
{
    dom.empty(element);
}

// Flash messages survive a full page navigation, so an action that reloads the
// page can still report its result once the new document is ready (#189).
// The canonical consumer is the bootstrap in structbx.js: it runs on every
// page, so a pending flash is shown once on whatever page the user lands on.
// Never move that call into a single page controller, or a flash stored before
// navigating to another page stays alive until that controller runs.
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
