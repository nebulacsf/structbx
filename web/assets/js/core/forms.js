// Form helpers.
// Replaces wtools.FormChecker, wtools.CleanForm and classes/tools.js CleanForm.

import * as dom from './dom.js';

export class FormChecker
{
    constructor(form)
    {
        this.form = form;
        this.validity = true;
    }

    Check_()
    {
        for (const form of dom.toElements(this.form))
        {
            if (!form.checkValidity())
                this.validity = false;

            form.classList.add('was-validated');
        }

        return this.validity;
    }
}

// Resets the form and clears the Bootstrap validation state.
export function cleanForm(target)
{
    for (const form of dom.toElements(target))
    {
        if (typeof form.reset === 'function')
            form.reset();

        form.classList.remove('was-validated');
        for (const field of dom.qsa('.is-invalid', form))
            field.classList.remove('is-invalid');
    }
}
