export class CSVReaderState
{
    constructor()
    {
        this.OK = "OK";
        this.ERROR = "ERROR";
    }
}

export class CSVReader
{
    constructor(file_input, separator = ',')
    {
        this.file_input = file_input;
        this.separator = separator;
    }

    Read(callback)
    {
        // Accepts an Element, a selector or any array-like collection.
        const input = this.file_input instanceof Element
            ? this.file_input
            : document.querySelector(this.file_input);

        if (!input || !input.files || !input.files[0])
        {
            callback(new CSVReaderState().ERROR, window.structbxI18n ? window.structbxI18n.t('csv.select_file') : 'Please select a CSV file.');
            return;
        }

        const file = input.files[0];
        const separator = this.separator;
        const reader = new FileReader();

        reader.onload = function(event)
        {
            const csv = event.target.result;
            const lines = String(csv).split(/\r?\n/);

            // The header is trimmed and de-duplicated: the mapping of the import
            // form is keyed by the header text, so two equal names would collide
            // and a trailing space would never match a column of the table.
            const raw_headers = String(lines[0] ?? '').split(separator == 'TAB' ? '\t' : separator);
            const headers = [];
            const used_headers = {};
            for (let i = 0; i < raw_headers.length; i++)
            {
                let header = raw_headers[i].trim();
                if (header === '')
                    header = `column_${i + 1}`;

                // Suffixes are checked against the names already taken, so a
                // file with "a, a, a_1" still yields three distinct headers.
                if (used_headers[header] !== undefined)
                {
                    let suffix = 1;
                    while (used_headers[`${header}_${suffix}`] !== undefined)
                        suffix++;

                    header = `${header}_${suffix}`;
                }

                used_headers[header] = true;
                headers.push(header);
            }

            const data = [];
            let skipped_rows = 0;

            for (let i = 1; i < lines.length; i++)
            {
                // A trailing empty line is not a discarded row.
                if (lines[i].trim() === '')
                    continue;

                const currentLine = lines[i].split(separator == 'TAB' ? '\t' : separator);

                if (currentLine.length !== headers.length)
                {
                    // Rows with a different number of cells are reported as a
                    // warning instead of disappearing silently.
                    skipped_rows++;
                    continue;
                }

                const obj = {};
                for (let j = 0; j < headers.length; j++)
                    obj[headers[j]] = currentLine[j].trim();

                data.push(obj);
            }

            const meta = {
                headers: headers,
                file_name: file.name,
                skipped_rows: skipped_rows
            };

            callback(new CSVReaderState().OK, data, meta);
        };

        reader.onerror = function(event)
        {
            callback(new CSVReaderState().ERROR, window.structbxI18n ? window.structbxI18n.t('csv.read_error', {error: event.target.error}) : 'Error reading file: ' + event.target.error);
        };

        reader.readAsText(file);
    }
}
