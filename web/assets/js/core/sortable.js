// Drag & drop reordering with the native HTML5 API.
// Replaces the three $(...).sortable({ update }) calls that were the only
// reason jQuery UI was loaded.
//
// Usage:
//   const sortable = createSortable('#component_columns_read .contents', {
//       onUpdate: ({ item, from, to }) => persist(item)
//   });
//   sortable.destroy();
//
// Items are the direct children of the container. Keyboard support: focus an
// item and press Alt + Arrow keys to move it.

import { createEdgeAutoScroller, nearestScrollable } from './auto_scroll.js';

const DRAGGING_CLASS = 'structbx-sortable-dragging';

export function createSortable(container_target, options = {})
{
    const container = Array.isArray(container_target)
        ? container_target[0]
        : (typeof container_target === 'string' ? document.querySelector(container_target) : container_target);

    if (!container)
    {
        console.warn('Sortable container not found:', container_target);
        return { refresh: () => {}, destroy: () => {} };
    }

    const config = { handle: '', onUpdate: null, ...options };
    let dragged = null;
    let start_index = -1;
    let moved = false;
    let press_target = null;
    let last_pointer = null;

    const items = () => Array.from(container.children);

    const itemFrom = (target) =>
    {
        let node = target instanceof Element ? target : null;

        while (node && node.parentNode !== container)
            node = node.parentNode;

        return node && node.parentNode === container ? node : null;
    };

    // The item itself must be draggable for the native API to fire dragstart.
    // When a handle is configured, drags started outside it are rejected in
    // onDragStart instead of relying on per-child draggable attributes.
    // Links and images inside an item have their own native drag behaviour, so
    // the drag origin must be the item itself. Marking them as not draggable
    // keeps dragstart on the row even when the gesture starts over them.
    const markDescendants = (item) =>
    {
        for (const descendant of item.querySelectorAll('a[href], img'))
            descendant.setAttribute('draggable', 'false');
    };

    const markItems = () =>
    {
        for (const item of items())
        {
            item.setAttribute('draggable', 'true');

            if (!item.hasAttribute('tabindex'))
                item.setAttribute('tabindex', '0');

            markDescendants(item);
        }
    };

    const notify = (item, from, to) =>
    {
        if (typeof config.onUpdate === 'function' && from !== to && from > -1 && to > -1)
            config.onUpdate({ item, from, to, previous: items()[to - 1] || null, next: items()[to + 1] || null });
    };

    const onPointerDown = (event) =>
    {
        press_target = event.target instanceof Element ? event.target : null;
    };

    // dragstart cannot tell where the gesture started, so the element pressed
    // first is remembered and used to validate the configured handle.
    const allowedFrom = () =>
    {
        if (!config.handle)
            return true;

        return press_target ? press_target.closest(config.handle) !== null : false;
    };

    // Moves the dragged item before/after the item under the pointer.
    const placeRelativeTo = (over, client_x, client_y) =>
    {
        if (!dragged || !over || over === dragged)
            return;

        const rect = over.getBoundingClientRect();
        const vertical = rect.height >= rect.width;
        const after = vertical
            ? (client_y - rect.top) > rect.height / 2
            : (client_x - rect.left) > rect.width / 2;

        container.insertBefore(dragged, after ? over.nextSibling : over);
        moved = true;
    };

    // Re-evaluates the drop position from the last known pointer coordinates.
    // Used while the container auto-scrolls, because the item under a
    // stationary pointer changes without a new dragover event (#183).
    const refreshOrder = () =>
    {
        if (!dragged || !last_pointer)
            return;

        const under_pointer = document.elementFromPoint(last_pointer.x, last_pointer.y);

        placeRelativeTo(itemFrom(under_pointer), last_pointer.x, last_pointer.y);
    };

    // Keeps the list scrolling while the dragged item stays near the border of
    // its scroll container, so long lists can be reordered in one gesture (#183).
    const auto_scroller = createEdgeAutoScroller(
        () => nearestScrollable(container, true),
        { on_scroll: () => refreshOrder() }
    );

    const onDragStart = (event) =>
    {
        const item = itemFrom(event.target);
        if (!item || !allowedFrom())
        {
            press_target = null;
            event.preventDefault();
            return;
        }

        dragged = item;
        moved = false;
        last_pointer = null;
        start_index = items().indexOf(item);

        item.classList.add(DRAGGING_CLASS);
        event.dataTransfer.effectAllowed = 'move';
        // Required by Firefox to start a drag.
        event.dataTransfer.setData('text/plain', '');
    };

    const onDragOver = (event) =>
    {
        if (!dragged)
            return;

        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';

        last_pointer = { x: event.clientX, y: event.clientY };
        placeRelativeTo(itemFrom(event.target), event.clientX, event.clientY);
        auto_scroller.update(event.clientX, event.clientY);
    };

    const onDrop = (event) =>
    {
        if (dragged)
            event.preventDefault();
    };

    const onDragEnd = () =>
    {
        auto_scroller.stop();
        last_pointer = null;

        if (!dragged)
            return;

        const item = dragged;
        dragged.classList.remove(DRAGGING_CLASS);
        dragged = null;

        const end_index = items().indexOf(item);

        if (moved)
            notify(item, start_index, end_index);
        else
            start_index = -1;
    };

    const onKeyDown = (event) =>
    {
        if (!event.altKey)
            return;

        const directions = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
        const step = directions[event.key];

        if (!step)
            return;

        const item = itemFrom(event.target);
        if (!item)
            return;

        const list = items();
        const index = list.indexOf(item);
        const target_index = index + step;

        if (target_index < 0 || target_index >= list.length)
            return;

        event.preventDefault();

        const reference = list[target_index];
        if (step > 0)
            container.insertBefore(item, reference.nextSibling);
        else
            container.insertBefore(item, reference);

        item.focus();
        notify(item, index, target_index);
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('dragstart', onDragStart);
    container.addEventListener('dragover', onDragOver);
    container.addEventListener('drop', onDrop);
    container.addEventListener('dragend', onDragEnd);
    container.addEventListener('keydown', onKeyDown);

    // The lists are re-rendered on every request, so new children must be
    // marked as draggable too.
    const observer = new MutationObserver(() => markItems());
    observer.observe(container, { childList: true });

    markItems();

    return {
        refresh: markItems,
        destroy()
        {
            auto_scroller.stop();
            observer.disconnect();
            container.removeEventListener('pointerdown', onPointerDown);
            container.removeEventListener('dragstart', onDragStart);
            container.removeEventListener('dragover', onDragOver);
            container.removeEventListener('drop', onDrop);
            container.removeEventListener('dragend', onDragEnd);
            container.removeEventListener('keydown', onKeyDown);

            press_target = null;
            last_pointer = null;

            for (const item of items())
            {
                item.removeAttribute('draggable');

                for (const descendant of item.querySelectorAll('a[href][draggable="false"], img[draggable="false"]'))
                    descendant.removeAttribute('draggable');
            }
        }
    };
}
