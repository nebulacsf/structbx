// Menu / section switcher.
// Replaces wtools.MenuManager: links carrying a [menu="name"] attribute toggle
// the .menu_<name> active state and the .section_<name> visibility.

import * as dom from './dom.js';

export class MenuManager
{
    constructor(menu, main_menu = false)
    {
        this.menu = menu;
        this.main_menu = main_menu;
        this.menus = [];
        this.current_menu = null;

        this.collect_();
        this.bind_();
        this.restore_();
    }

    links_()
    {
        return dom.qsa(`${this.menu} a`).filter(link => link.hasAttribute('menu'));
    }

    collect_()
    {
        this.menus = [];

        for (const link of this.links_())
        {
            const target = link.getAttribute('menu');
            if (target && !this.menus.includes(target))
                this.menus.push(target);
        }
    }

    bind_()
    {
        dom.on(this.menu, 'click', 'a[menu]', (event) =>
        {
            event.preventDefault();
            this.ManageMenus_(event.currentTarget.getAttribute('menu'));
        });
    }

    restore_()
    {
        const hash = window.location.hash.replace('#', '');

        if (hash !== '' && this.menus.includes(hash))
        {
            this.ManageMenus_(hash);
            return;
        }

        if (this.menus.length > 0)
            this.ManageMenus_(this.menus[0]);
    }

    ManageMenus_(menu_target)
    {
        if (!menu_target)
            return;

        for (const name of this.menus)
        {
            const is_current = name === menu_target;
            const links = dom.qsa(`${this.menu} .menu_${name}`);

            for (const link of links)
            {
                link.classList.toggle('active', is_current);

                if (is_current && this.main_menu)
                {
                    const href = link.getAttribute('href');
                    if (href)
                        window.location.hash = href;
                }
            }

            for (const section of dom.qsa(`.section_${name}`))
                section.classList.toggle('d-none', !is_current);
        }

        this.current_menu = menu_target;
    }
}
