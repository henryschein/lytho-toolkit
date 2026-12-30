// open-selected.js
// Shows a button while projects are selected in a table, to open them all in new tabs.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, watchPage } = toolkit.page;
    const ASK_ABOVE = 15;

    let enabled = false;
    const open = el('button', { type: 'button' });
    const holder = el('div', { className: 'lyt-pills' }, open);

    function getUrls() {
        const links = [...document.querySelectorAll('.rt-tr.mds-c-table__row--selected')]
            .map(row => row.querySelector('a[href*="/projects/"]') || row.querySelector('a.mds-c-text[href]'))
            .filter(link => link && link.origin === location.origin);
        return [...new Set(links.map(link => link.href))];
    }

    function update() {
        const count = enabled ? getUrls().length : 0;
        const text = count === 1 ? 'Open project in a new tab' : `Open ${count} projects in new tabs`;
        if (count && open.textContent !== text) open.textContent = text;
        if (count && !holder.isConnected) document.body.append(holder);
        if (!count && holder.isConnected) holder.remove();
    }

    open.addEventListener('click', () => {
        const urls = getUrls();
        if (urls.length > ASK_ABOVE && !confirm(`Open ${urls.length} tabs?`)) return;
        if (toolkit.isConnected()) chrome.runtime.sendMessage({ type: 'openTabs', urls });
    });

    const schedule = watchPage(update, {
        attributes: true, attributeFilter: ['class'], onDisconnect: () => holder.remove()
    });
    toolkit.watchFeature('openSelected', value => {
        enabled = value;
        schedule();
    });
})();
