// Generic helpers.
// Replaces the small utility functions that used to live in wtools.

// Returns the fallback for both undefined and null, matching the loose
// comparison the previous helper used.
export function ifUndefined(value, fallback)
{
    return (value === undefined || value === null) ? fallback : value;
}

export function getUrlSearchParam(param)
{
    return new URLSearchParams(window.location.search).get(param);
}
