// HTTP client.
// Drop-in replacement for wtools.Request / wtools.ResponseData: every model in
// models/ expects a {error, status, body} object and never a raw Response.

const DEFAULT_OPTIONS = {
    mode: 'cors',
    cache: 'no-cache',
    credentials: 'same-origin',
    redirect: 'follow',
    referrerPolicy: 'no-referrer'
};

export class ResponseData
{
    constructor(error = false, status = '', body = [])
    {
        this.error = error;
        this.status = status;
        this.body = body;
    }
}

async function parseBody_(response)
{
    const text = await response.text();
    if (text === '')
        return [];

    try
    {
        return JSON.parse(text);
    }
    catch (error)
    {
        console.error('HTTP Response Parse Error:', error);
        return { message: text };
    }
}

async function send_(endpoint, method, data, stringify)
{
    const options = { ...DEFAULT_OPTIONS, method };

    if (stringify)
        options.headers = { 'Content-Type': 'application/json' };

    const verb = String(method || 'GET').toUpperCase();

    if (verb === 'GET')
        return fetch(stringify ? `${endpoint}?json=${encodeURIComponent(JSON.stringify(data))}` : endpoint, options);

    if (verb === 'POST' || verb === 'PUT' || verb === 'PATCH')
    {
        options.headers = options.headers || {};
        options.body = stringify ? JSON.stringify(data) : data;
        return fetch(endpoint, options);
    }

    // DEL and DELETE are both supported because the backend accepts both.
    return fetch(endpoint, options);
}

// request('/api/...', 'POST', formData, false) -> ResponseData
export async function request(endpoint = '', method = 'GET', data = undefined, stringify = false)
{
    const response_data = new ResponseData();

    try
    {
        const response = await send_(endpoint, method, data, stringify);

        response_data.status = response.status;
        response_data.body = await parseBody_(response);

        if (!response.ok && response_data.body && response_data.body.message === undefined)
            response_data.body = { message: response.statusText, data: response_data.body };
    }
    catch (error)
    {
        // Network failures are reported as an error payload so the UI can show
        // them instead of failing silently (wtools swallowed them).
        console.error('HTTP Request Error:', error);
        response_data.error = true;
        response_data.body = { message: error.message };
    }

    return response_data;
}

export function get(endpoint)
{
    return request(endpoint, 'GET');
}

export function post(endpoint, data, stringify = false)
{
    return request(endpoint, 'POST', data, stringify);
}

export function put(endpoint, data, stringify = false)
{
    return request(endpoint, 'PUT', data, stringify);
}

export function del(endpoint)
{
    return request(endpoint, 'DELETE');
}
