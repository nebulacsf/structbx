// HTTP client.
// Replaces wtools.Request / wtools.ResponseData: every model in models/ awaits
// an object shaped as {error, status, body}, never a raw Response.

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
    const verb = String(method || 'GET').toUpperCase();

    if (stringify)
        options.headers = { 'Content-Type': 'application/json' };

    if (verb === 'GET')
    {
        const url = stringify ? `${endpoint}?json=${encodeURIComponent(JSON.stringify(data))}` : endpoint;
        return fetch(url, options);
    }

    if (verb === 'POST' || verb === 'PUT' || verb === 'PATCH')
    {
        options.headers = options.headers || {};
        options.body = stringify ? JSON.stringify(data) : data;
    }

    // DEL and DELETE are both accepted because the backend routes both.
    return fetch(endpoint, options);
}

export class Request
{
    constructor(endpoint = '', method = 'GET', data = undefined, stringify = false)
    {
        this.endpoint = endpoint;
        this.method = method;
        this.data = data;
        this.stringify = stringify;
    }

    // Raw fetch response, used by the CSV export which needs a Blob.
    async MakeHTTPRequest()
    {
        return send_(this.endpoint, this.method, this.data, this.stringify);
    }

    async Exec_()
    {
        const response_data = new ResponseData();

        try
        {
            const response = await this.MakeHTTPRequest();

            response_data.status = response.status;
            response_data.body = await parseBody_(response);

            if (!response.ok && response_data.body && response_data.body.message === undefined)
                response_data.body = { message: response.statusText, data: response_data.body };
        }
        catch (error)
        {
            // Network failures become an error payload so the UI can report
            // them instead of failing silently (the previous client swallowed
            // the exception and returned an empty body).
            console.error('HTTP Request Error:', error);
            response_data.error = true;
            response_data.body = { message: error.message };
        }

        return response_data;
    }
}

// Convenience wrapper for single calls.
export function request(endpoint = '', method = 'GET', data = undefined, stringify = false)
{
    return new Request(endpoint, method, data, stringify).Exec_();
}
