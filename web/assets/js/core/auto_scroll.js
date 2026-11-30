// Edge auto-scrolling for drag gestures.
//
// While a row/column list is being reordered or a table selection is being
// dragged, reaching the border of the scroll container keeps scrolling it so
// the gesture can reach content that is outside the visible area (#183).
//
// The scroll is driven by requestAnimationFrame instead of the pointer events
// alone, so a stationary pointer near the edge keeps scrolling.

const EDGE_MARGIN = 48;
const MAX_STEP = 22;

// Nearest ancestor that can scroll, or null when the page itself is the
// scroll container. With include_self the starting element is checked too.
export function nearestScrollable(element, include_self = false)
{
    let node = element instanceof Element
        ? (include_self ? element : element.parentElement)
        : null;

    while (node && node !== document.body && node !== document.documentElement)
    {
        const style = window.getComputedStyle(node);
        const scrollable = /(auto|scroll|overlay)/.test(style.overflowY);

        if (scrollable && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth))
            return node;

        node = node.parentElement;
    }

    return null;
}

// resolve_target returns the element whose edges drive the scroll. A function
// is used because the container may not exist yet when the gesture starts.
// When it resolves to nothing, the window becomes the scroll target.
export function createEdgeAutoScroller(resolve_target, options = {})
{
    const margin = options.margin || EDGE_MARGIN;
    const max_step = options.max_step || MAX_STEP;

    let target = null;
    let last_x = null;
    let last_y = null;
    let frame = null;

    const is_window = () => target === window;
    const bounds = () => is_window()
        ? { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth }
        : target.getBoundingClientRect();

    const stepFor = (distance) =>
        Math.max(1, Math.round(max_step * Math.min(distance / margin, 1)));

    const tick = () =>
    {
        frame = null;

        if (target === null || last_y === null)
            return;

        const rect = bounds();
        let delta_y = 0;
        let delta_x = 0;

        if (last_y < rect.top + margin)
            delta_y = -stepFor(rect.top + margin - last_y);
        else if (last_y > rect.bottom - margin)
            delta_y = stepFor(last_y - (rect.bottom - margin));

        // The window only scrolls vertically; a container scrolls both ways.
        if (!is_window() && last_x !== null)
        {
            if (last_x < rect.left + margin)
                delta_x = -stepFor(rect.left + margin - last_x);
            else if (last_x > rect.right - margin)
                delta_x = stepFor(last_x - (rect.right - margin));
        }

        if (delta_x === 0 && delta_y === 0)
            return;

        const before_top = is_window() ? window.scrollY : target.scrollTop;
        const before_left = is_window() ? window.scrollX : target.scrollLeft;

        if (is_window())
            window.scrollBy(delta_x, delta_y);
        else
        {
            target.scrollTop += delta_y;
            target.scrollLeft += delta_x;
        }

        const after_top = is_window() ? window.scrollY : target.scrollTop;
        const after_left = is_window() ? window.scrollX : target.scrollLeft;

        // Stop at the boundaries; a new pointer move starts the loop again.
        if (after_top !== before_top || after_left !== before_left)
        {
            // Scrolled content moved under a stationary pointer, so listeners
            // that depend on what is below the pointer must be notified.
            if (typeof options.on_scroll === 'function')
                options.on_scroll(last_x, last_y);

            frame = requestAnimationFrame(tick);
        }
    };

    return {
        update(client_x, client_y)
        {
            if (target === null)
                target = (typeof resolve_target === 'function' ? resolve_target() : resolve_target) || window;

            last_x = client_x === undefined ? null : client_x;
            last_y = client_y;

            if (frame === null)
                frame = requestAnimationFrame(tick);
        },
        stop()
        {
            if (frame !== null)
                cancelAnimationFrame(frame);

            frame = null;
            last_x = null;
            last_y = null;
            target = null;
        }
    };
}
