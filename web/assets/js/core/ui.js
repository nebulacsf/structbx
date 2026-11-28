// Element list builders.
// Replaces wtools.UIElementsCreator and wtools.UIElementsPackage without
// relying on jQuery: the produced value is always a plain Element.

import * as dom from './dom.js';

// Accepts an Element, a string or any array-like of nodes (NodeList, Array,
// jQuery collection) and returns a flat Array of Nodes.
export function toNodes(value)
{
    if (value === null || value === undefined)
        return [];

    if (value instanceof Node)
        return [value];

    if (typeof value === 'string')
    {
        // A fragment may hold more than one root node, all of them are kept.
        const template = document.createElement('template');
        template.innerHTML = value.trim();
        return Array.from(template.content.children);
    }

    // jQuery collections expose get(); unwrapped before iterating.
    if (typeof value.get === 'function' && typeof value.length === 'number' && !(value instanceof NodeList))
        return toNodes(value.get());

    if (value instanceof NodeList || value instanceof HTMLCollection || Array.isArray(value))
        return Array.from(value).flatMap(item => toNodes(item));

    return [];
}

export class UIElementsPackage
{
    constructor(package_e, elements = [])
    {
        this.package_e = package_e;
        this.elements = elements;
    }

    Pack_()
    {
        const container = dom.toNode(this.package_e);

        if (!container)
            return null;

        for (const node of toNodes(this.elements))
            container.append(node);

        return container;
    }
}

export class UIElementsCreator
{
    constructor(target, data)
    {
        this.target = target;
        this.data = data;
    }

    Build_(callback_creator = (row = {}) => [])
    {
        const targets = dom.toElements(this.target);

        for (const row of this.data)
        {
            const results = toNodes(callback_creator(row));

            if (results.length === 0)
                continue;

            for (const target of targets)
            {
                const nodes = targets.length > 1
                    ? results.map(node => node.cloneNode(true))
                    : results;

                target.append(...nodes);
            }
        }

        return this;
    }
}
