// Application shell behaviour.
// The header / sidebar / footer markup is static HTML on every page (that is
// what removes the "empty page until JS runs" flash). This module only wires
// the interactive parts: theme switch, language switch and the mobile sidebar.

import * as dom from './dom.js';
import { setIcon } from './icons.js';

const THEME_KEY = 'structbx_theme';
const LANG_KEY = 'structbx_lang';

function systemTheme_()
{
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
}

export function currentTheme()
{
    return document.documentElement.getAttribute('data-theme')
        || localStorage.getItem(THEME_KEY)
        || systemTheme_();
}

// Keeps the toggle icon, the tooltip and the <html> attribute in sync.
export function applyTheme(theme, persist = false)
{
    document.documentElement.setAttribute('data-theme', theme);

    if (persist)
        localStorage.setItem(THEME_KEY, theme);

    const toggle = dom.qs('#theme_toggle');
    if (toggle)
    {
        const icon = dom.qs('i', toggle);
        setIcon(icon, theme === 'dark' ? 'theme_light' : 'theme_dark');

        const i18n = window.structbxI18n;
        const key = theme === 'dark' ? 'theme.dark' : 'theme.light';
        const label = i18n ? i18n.t(key) : (theme === 'dark' ? 'Dark mode' : 'Light mode');
        toggle.setAttribute('aria-label', label);
        toggle.setAttribute('title', label);
        toggle.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    }

    return theme;
}

export function toggleTheme()
{
    return applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
}

function setLanguage_(lang)
{
    if (lang !== 'en' && lang !== 'es')
        return;

    localStorage.setItem(LANG_KEY, lang);
    window.location.reload();
}

function closeSidebar_()
{
    const sidebar = dom.qs('#menu_main');
    if (!sidebar)
        return;

    sidebar.classList.remove('is-open');
    dom.qs('.app-sidebar-backdrop')?.remove();

    const toggle = dom.qs('#sidebar_toggle');
    toggle?.setAttribute('aria-expanded', 'false');
}

function openSidebar_()
{
    const sidebar = dom.qs('#menu_main');
    if (!sidebar)
        return;

    sidebar.classList.add('is-open');

    if (!dom.qs('.app-sidebar-backdrop'))
    {
        const backdrop = document.createElement('button');
        backdrop.type = 'button';
        backdrop.className = 'app-sidebar-backdrop';
        backdrop.setAttribute('aria-hidden', 'true');
        backdrop.tabIndex = -1;
        backdrop.addEventListener('click', closeSidebar_);
        document.body.append(backdrop);
    }

    dom.qs('#sidebar_toggle')?.setAttribute('aria-expanded', 'true');
}

function toggleSidebar_()
{
    if (dom.qs('#menu_main')?.classList.contains('is-open'))
        closeSidebar_();
    else
        openSidebar_();
}

// Mirrors the stored theme/language into the static markup.
function syncChrome_()
{
    const lang = localStorage.getItem(LANG_KEY) || 'en';
    const label = dom.qs('#language_selector_text');
    if (label)
        label.textContent = lang.toUpperCase();

    for (const option of dom.qsa('.language-option'))
        option.classList.toggle('active', option.dataset.lang === lang);

    applyTheme(currentTheme());
}

let bound = false;

// Idempotent: every page controller may call it from build().
export function initShell()
{
    syncChrome_();

    if (bound)
        return;

    bound = true;

    dom.on(document, 'click', '#theme_toggle', (event) =>
    {
        event.preventDefault();
        toggleTheme();
    });

    dom.on(document, 'click', '.language-option', (event) =>
    {
        event.preventDefault();
        setLanguage_(event.delegateTarget.dataset.lang);
    });

    dom.on(document, 'click', '#sidebar_toggle', (event) =>
    {
        event.preventDefault();
        toggleSidebar_();
    });

    // Navigating inside the sidebar closes the off-canvas panel on mobile.
    dom.on(document, 'click', '#menu_main a', () => closeSidebar_());

    dom.on(document, 'keydown', (event) =>
    {
        if (event.key === 'Escape')
            closeSidebar_();
    });

    // Another tab changed the theme or the language.
    window.addEventListener('storage', (event) =>
    {
        if (event.key === THEME_KEY)
            applyTheme(event.newValue || systemTheme_());

        if (event.key === LANG_KEY)
            window.location.reload();
    });
}
