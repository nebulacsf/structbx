// <select> population helpers.
// Replaces wtools.SelectOptions / wtools.OptionValue keeping the same API so
// the controllers only change the import.

import * as dom from './dom.js';

export class OptionValue
{
    constructor(value, option, selected = false)
    {
        this.value = value;
        this.option = option;
        this.selected = selected;
    }
}

export class SelectOptions
{
    constructor(options = [])
    {
        this.options = options;
    }

    Build_(target)
    {
        for (const select of dom.toElements(target))
        {
            select.replaceChildren();

            for (const option of this.options)
            {
                const element = document.createElement('option');
                element.value = option.value;
                element.innerHTML = String(option.option ?? '');

                if (option.selected)
                    element.selected = true;

                select.append(element);
            }
        }

        return this;
    }

    ValueToOption_(value)
    {
        for (const option of this.options)
        {
            if (String(option.value) === String(value))
                return option.option;
        }

        return undefined;
    }

    OptionToValue_(option_name)
    {
        for (const option of this.options)
        {
            if (option.option === option_name)
                return option.value;
        }

        return undefined;
    }
}
