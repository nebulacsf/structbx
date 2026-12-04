// Remembers the view that the table page resolved as active.
//
// The URL parameter is the source of truth, but the submodules ask for data as
// soon as the page boots, before the views controller has written the value
// into the URL. This context bridges that gap without touching the URL.

let active_view_identifier_ = '';

export function setActiveView(view_identifier)
{
    active_view_identifier_ = view_identifier || '';
}

export function getActiveView()
{
    return active_view_identifier_;
}

export function clearActiveView()
{
    active_view_identifier_ = '';
}
