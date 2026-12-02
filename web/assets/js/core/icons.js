// Semantic icon layer.
// Controllers must never build "bi bi-*" strings by hand: they ask for a
// meaning (database, add, delete…) and this module resolves the Bootstrap
// Icon that represents it. Swapping the icon set later only touches ICONS.

export const ICONS = {
    // Data model
    database: 'database',
    table: 'table',
    column: 'columns-gap',
    view: 'eye',
    hidden: 'eye-slash',
    record: 'journal-text',
    server: 'hdd-stack',
    key: 'key-fill',
    link: 'link-45deg',

    // CRUD
    add: 'plus-lg',
    add_circle: 'plus-circle',
    create: 'plus-circle',
    edit: 'pencil',
    delete: 'trash',
    save: 'check-lg',
    close: 'x-lg',
    cancel: 'arrow-left',
    copy: 'files',
    download: 'download',
    upload: 'upload',
    duplicate: 'files',
    refresh: 'arrow-clockwise',

    // Navigation / chrome
    menu: 'list',
    search: 'search',
    filter: 'funnel',
    sort: 'grip-vertical',
    sort_up: 'sort-up',
    sort_numeric: 'sort-numeric-up',
    settings: 'gear',
    logout: 'box-arrow-right',
    user: 'person',
    users: 'people',
    group: 'person-gear',
    permissions: 'shield-lock',
    language: 'globe',
    home: 'house',
    more: 'three-dots',
    select: 'check2-square',
    select_all: 'check2-all',
    selected: 'check-circle',

    // Theme
    theme_dark: 'moon-stars',
    theme_light: 'sun',

    // States / feedback
    success: 'check-circle',
    warning: 'exclamation-triangle',
    error: 'exclamation-circle',
    info: 'info-circle',
    help: 'question-circle',
    empty: 'inbox',
    loading: 'arrow-repeat',

    // Column types
    type_text: 'fonts',
    type_textarea: 'textarea-resize',
    type_number: 'sort-numeric-up',
    type_date: 'calendar-event',
    type_datetime: 'clock',
    type_time: 'clock-history',
    type_file: 'file-earmark',
    type_image: 'image',
    type_select: 'hand-index',
    type_multiple: 'check2-square',
    type_user: 'person',
    type_created: 'calendar-plus',
    type_updated: 'calendar-check',
    type_boolean: 'toggle-on'
};

// Returns the class list for a semantic name, or '' when it is unknown.
export function iconClass(name)
{
    const icon = ICONS[name] || name;
    if (!icon)
        return '';

    return `bi bi-${icon}`;
}

// Replaces the icon of an <i> element keeping its size/spacing classes.
export function setIcon(element, name)
{
    if (!element)
        return element;

    for (const token of Array.from(element.classList))
    {
        if (token === 'bi' || token.startsWith('bi-'))
            element.classList.remove(token);
    }

    const classes = iconClass(name);
    if (classes)
        element.classList.add(...classes.split(' '));

    return element;
}

// Swaps between two semantic icons on the same element.
export function toggleIcon(element, first, second)
{
    if (!element)
        return element;

    return setIcon(element, element.classList.contains(`bi-${ICONS[first] || first}`) ? second : first);
}

// Builds an <i> node ready to be embedded in a template string.
export function icon(name, extra_classes = '')
{
    return `<i class="${iconClass(name)}${extra_classes ? ` ${extra_classes}` : ''}"></i>`;
}
