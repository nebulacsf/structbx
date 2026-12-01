// Shared UI helpers.

import { cleanForm } from '../core/forms.js';

export function CleanForm(formSelector)
{
    cleanForm(formSelector);
}

export function randomGenerator(l)
{
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let randomName = '';
    for (let i = 0; i < l; i++) {
        const randI = Math.floor(Math.random() * chars.length);
        randomName += chars[randI];
    }
    return randomName;
}

export function headerRowContrastColor(hexColor)
{
    // Convertir hex a RGB
    const r = parseInt(hexColor.substr(1, 2), 16);
    const g = parseInt(hexColor.substr(3, 2), 16);
    const b = parseInt(hexColor.substr(5, 2), 16);
    
    // Calcular luminancia (fórmula WCAG)
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    
    // Si el fondo es oscuro (luminancia < 0.5), usar texto blanco
    // Si el fondo es claro (luminancia >= 0.5), usar texto negro
    return luminance < 0.5 ? '#fff' : '#333';
}

export function headerRowColor(link_color, value)
{
    return  `
        <span class='small' style='background-color:${link_color};color:${headerRowContrastColor(link_color)};padding:2px 8px;border-radius:4px;'>
            ${value}
        </span>
    `;
}

// ── Date display format ─────────────────────────────────────────────────────
//
// Dates are received from the API as ISO strings ("YYYY-MM-DD" or
// "YYYY-MM-DD HH:MM:SS") and are shown in the language of the UI. Only the
// rendered text is formatted: the raw value is still used for requests and
// edition (#170, #184).

// Accepts the shapes the API can return for a date column: "YYYY-MM-DD",
// "YYYY/MM/DD", "YYYY-MM-DD HH:MM", with seconds and with a fractional part,
// because a DATETIME can arrive as "2024-05-31 13:45:00.000". Values that do
// not match are rendered untouched (#170, #184).
const ISO_DATE_PATTERN = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

// Supported display formats. They are symbolic keys, not free patterns,
// because the table stores the preference and the backend only accepts one of
// them (#170).
export const DateFormat = {
    Locale: 'locale',
    Iso: 'iso',
    DayFirst: 'dmy',
    MonthFirst: 'mdy'
};

let date_formatter = null;
let date_time_formatter = null;
let formatter_lang = null;
let date_format_preference = DateFormat.Locale;

export function setDateFormatPreference(format)
{
    const value = Object.values(DateFormat).includes(format) ? format : DateFormat.Locale;

    if(date_format_preference !== value)
    {
        date_format_preference = value;
        date_formatter = null;
        date_time_formatter = null;
        formatter_lang = null;
    }
}

export function getDateFormatPreference()
{
    return date_format_preference;
}

function localeCode()
{
    const lang = window.structbxI18n ? window.structbxI18n.getLang() : 'en';
    return lang === 'es' ? 'es-ES' : 'en-US';
}

// Each preference maps to the locale and the time zone that produce the
// requested order. "locale" keeps the language default (#170).
function formatterLocale()
{
    if(date_format_preference === DateFormat.Iso)
        return 'sv-SE';
    if(date_format_preference === DateFormat.DayFirst)
        return 'es-ES';
    if(date_format_preference === DateFormat.MonthFirst)
        return 'en-US';

    return localeCode();
}

function getFormatters()
{
    const lang = formatterLocale() + '|' + date_format_preference;

    if (formatter_lang !== lang)
    {
        formatter_lang = lang;
        date_formatter = new Intl.DateTimeFormat(formatterLocale(), { year: 'numeric', month: '2-digit', day: '2-digit' });
        date_time_formatter = new Intl.DateTimeFormat(formatterLocale(), {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', hour12: false
        });
    }

    return { date: date_formatter, date_time: date_time_formatter };
}

function parseDateValue(value)
{
    if (typeof value !== 'string')
        return null;

    const match = ISO_DATE_PATTERN.exec(value.trim());

    if (!match)
        return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hours = Number(match[4] || 0);
    const minutes = Number(match[5] || 0);
    const seconds = Number(match[6] || 0);

    const date = new Date(year, month - 1, day, hours, minutes, seconds);

    if (Number.isNaN(date.getTime()))
        return null;

    // Rejects impossible values such as the "0000-00-00" zero date.
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day)
        return null;

    return date;
}

// "2024-05-01" -> "05/01/2024" (en) / "01/05/2024" (es)
export function formatDate(value)
{
    const date = parseDateValue(value);

    if (!date)
        return value;

    return getFormatters().date.format(date);
}

// "2024-05-01 13:45:00" -> "05/01/2024, 13:45" (en) / "01/05/2024, 13:45" (es)
export function formatDateTime(value)
{
    const date = parseDateValue(value);

    if (!date)
        return value;

    return getFormatters().date_time.format(date);
}

// ── Import value normalization ──────────────────────────────────────────────
//
// Spreadsheets saved in Spanish/European locales write decimals with a comma
// ("3,14"), which the API rejects for decimal columns. The value is converted
// to the dot notation used by the server before it is sent (#171).

export function normalizeDecimal(value)
{
    if (typeof value !== 'string')
        return value;

    let text = value.trim().replace(/\s/g, '');

    if (text === '' || !/^[+-]?[\d.,]+$/.test(text))
        return value;

    const commas = (text.match(/,/g) || []).length;
    const dots = (text.match(/\./g) || []).length;

    if (commas > 0 && dots > 0)
    {
        // Both separators present: the last one is the decimal separator.
        text = text.lastIndexOf(',') > text.lastIndexOf('.')
            ? text.replace(/\./g, '').replace(/,/g, '.')
            : text.replace(/,/g, '');
    }
    else if (commas === 1 && dots === 0)
        text = text.replace(',', '.');
    else if (commas > 1 && dots === 0)
        // Several commas without dot: they are thousands separators.
        text = text.replace(/,/g, '');

    return text;
}
