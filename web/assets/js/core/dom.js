// Low level DOM helpers.
// This module is the Vanilla JS replacement for the jQuery usage that spread
// across the whole frontend. It only exposes primitives, no framework.

export function qs(selector, root = document)
{
    if (selector instanceof Element)
        return selector;

    return root.querySelector(selector);
}

export function qsa(selector, root = document)
{
    if (selector instanceof Element)
        return [selector];

    return Array.from(root.querySelectorAll(selector));
}

// Accepts a selector, an Element, an array-like collection of nodes or an Array
// and always returns a plain Array of Elements. Keeps call sites tolerant to
// missing nodes.
export function toElements(target, root = document)
{
    if (!target)
        return [];

    if (target instanceof Element)
        return [target];

    if (typeof target === 'string')
        return qsa(target, root);

    if (typeof target.length === 'number')
        return Array.from(target).filter(node => node instanceof Element);

    return [];
}

export function createFromHTML(html)
{
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
}

export function toNode(content)
{
    if (content instanceof Element)
        return content;

    return createFromHTML(String(content ?? ''));
}

export function setHTML(target, content)
{
    for (const element of toElements(target))
    {
        element.replaceChildren();
        if (content === '' || content === null || content === undefined)
            continue;

        if (content instanceof Node)
        {
            element.append(content);
            continue;
        }

        // jQuery .html(string) parses the markup and keeps every resulting
        // node, plain text included. toNode() alone would drop text only
        // strings, so the whole fragment content is moved instead.
        const template = document.createElement('template');
        template.innerHTML = String(content);
        element.append(...template.content.childNodes);
    }
}

export function appendHTML(target, html)
{
    for (const element of toElements(target))
    {
        // Nodes are moved (same as jQuery append), strings are parsed as HTML.
        if (html instanceof Node)
            element.append(html);
        else
            element.insertAdjacentHTML('beforeend', String(html ?? ''));
    }
}

export function empty(target)
{
    for (const element of toElements(target))
        element.replaceChildren();
}

export function remove(target)
{
    for (const element of toElements(target))
        element.remove();
}

export function addClass(target, ...classes)
{
    for (const element of toElements(target))
        element.classList.add(...classes);
}

export function removeClass(target, ...classes)
{
    for (const element of toElements(target))
        element.classList.remove(...classes);
}

export function toggleClass(target, className, force)
{
    for (const element of toElements(target))
        element.classList.toggle(className, force);
}

export function hasClass(target, className)
{
    const element = toElements(target)[0];
    return element ? element.classList.contains(className) : false;
}

// Event targets may be Elements, Document or Window, unlike the rest of the
// helpers that only operate on Elements.
function eventTargets_(target)
{
    if (!target)
        return [];

    if (typeof target === 'string')
        return qsa(target);

    if (target instanceof EventTarget)
        return [target];

    return [];
}

// Handlers registered through on() receive the matched element in
// event.delegateTarget, the same property jQuery exposes. event.currentTarget
// stays native (the element the listener is attached to) and cannot be
// reassigned, so delegated handlers must read delegateTarget instead.
function setDelegateTarget_(event, element)
{
    // Always overwritten: during the same event several delegated listeners
    // may fire (nested containers) and each one must see its own match.
    event.delegateTarget = element;

    return event.delegateTarget;
}

// attachEventListener(target, 'click', handler)
// attachEventListener(target, 'click', '.selector', handler) -> delegation
export function on(target, type, selectorOrHandler, handler)
{
    const delegated = typeof selectorOrHandler === 'string';
    const selector = delegated ? selectorOrHandler : null;
    const listener = delegated ? handler : selectorOrHandler;

    const wrappers = eventTargets_(target).map(element =>
    {
        const wrapper = (event) =>
        {
            if (!selector)
            {
                setDelegateTarget_(event, element);
                listener.call(element, event);
                return;
            }

            const origin = event.target instanceof Element ? event.target : null;
            const match = origin ? origin.closest(selector) : null;
            if (!match || !element.contains(match))
                return;

            setDelegateTarget_(event, match);
            listener.call(match, event);
        };

        element.addEventListener(type, wrapper);
        return { element, type, wrapper };
    });

    return wrappers;
}

// on() may match several targets, this is the counterpart that removes them.
export function off(wrappers)
{
    if (!wrappers)
        return;

    for (const { element, type, wrapper } of wrappers)
        element.removeEventListener(type, wrapper);
}

// Same as on() but the result is ignored (for long living delegated handlers).
export function bind(target, type, selectorOrHandler, handler)
{
    on(target, type, selectorOrHandler, handler);
}

export function whenReady(callback)
{
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', callback, { once: true });
    else
        callback();
}

export function emit(target, name, detail = undefined)
{
    const element = toElements(target)[0];
    if (!element)
        return;

    element.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
}

// Minimal replacement for jQuery's .trigger(type). The synthetic event bubbles
// so delegated handlers registered through on() still receive it. Use
// element.focus() instead of trigger('focus') when focusing is the goal.
export function trigger(target, type)
{
    for (const element of toElements(target))
        element.dispatchEvent(new Event(type, { bubbles: true }));
}

export function closest(element, selector)
{
    if (!(element instanceof Element))
        return null;

    return element.closest(selector);
}

export function matches(element, selector)
{
    return element instanceof Element && element.matches(selector);
}

export function value(target, newValue = undefined)
{
    const element = toElements(target)[0];
    if (!element)
        return undefined;

    if (newValue === undefined)
        return element.value;

    element.value = newValue;
    return newValue;
}

export function escapeHTML(text)
{
    return String(text ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}
