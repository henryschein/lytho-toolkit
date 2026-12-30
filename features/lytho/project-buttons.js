// project-buttons.js
// Puts the toolkit's buttons on a project page, to the left of the project status
// ("To Do"). Lytho redraws the header, so they are put back whenever they go.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, watchPage } = toolkit.page;
    const buttons = [];

    const isProjectPage = () => /^\/projects\/\d+/.test(location.pathname);

    function findStatus() {
        return document.querySelector('button[data-testid="project-details-project-status"]') ||
            [...document.querySelectorAll('header button')].find(b => /^\s*To Do\s*$/i.test(b.textContent)) || null;
    }

    function update() {
        const status = isProjectPage() ? findStatus() : null;
        const wanted = status ? buttons.filter(b => b.enabled && (!b.isVisible || b.isVisible())) : [];
        const bars = [...document.querySelectorAll('.lyt-project-buttons')];
        const bar = bars.find(b => b.nextElementSibling === status) || null;
        bars.filter(b => b !== bar || !wanted.length).forEach(b => b.remove());
        if (!wanted.length) return;

        const holder = bar || el('span', { className: 'lyt-project-buttons' });
        if (!bar) status.before(holder);
        const height = Math.round(status.getBoundingClientRect().height);
        if (height && holder.style.getPropertyValue('--lyt-height') !== `${height}px`) {
            holder.style.setProperty('--lyt-height', `${height}px`);
        }
        if (holder.children.length !== wanted.length || wanted.some((b, i) => holder.children[i] !== b.element)) {
            holder.replaceChildren(...wanted.map(b => b.element));
        }
    }

    const schedule = watchPage(update, {
        delay: 100,
        onDisconnect: () => document.querySelectorAll('.lyt-project-buttons').forEach(b => b.remove())
    });

    // Adds a button that follows a feature's checkbox. icon is SVG markup. Buttons
    // appear in the order they are added.
    function addProjectButton({ feature, label, title, icon, primary = false, isVisible, onClick }) {
        const element = el('button', { type: 'button', title, 'aria-label': label, className: primary ? 'lyt-primary' : '' });
        element.innerHTML = icon;
        element.append(el('span', {}, label));
        element.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            onClick();
        });
        const entry = { element, isVisible, enabled: false };
        buttons.push(entry);
        toolkit.watchFeature(feature, enabled => {
            entry.enabled = enabled;
            schedule();
        });
    }

    Object.assign(toolkit, { addProjectButton });
})();
