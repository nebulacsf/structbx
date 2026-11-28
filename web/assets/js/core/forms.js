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

// Validation helpers

export function isValid(target)
{
    return new FormChecker(target).Check_();
}

export function resetValidation(target)
{
    for (const form of dom.toElements(target))
        form.classList.remove('was-validated');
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

// Clears every value of a form without firing a native reset.
export function clearFormValues(target)
{
    for (const form of dom.toElements(target))
    {
        for (const field of dom.qsa('input, select, textarea', form))
        {
            if (field.type === 'button' || field.type === 'submit' || field.type === 'reset' || field.type === 'hidden')
                continue;

            if (field.type === 'checkbox' || field.type === 'radio')
            {
                field.checked = false;
                continue;
            }

            field.value = '';
        }
    }
}
