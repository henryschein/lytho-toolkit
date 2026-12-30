// teams-message.js
// The message that tells the team about a new campaign, ready to paste into Teams.
(() => {
    const { el, button, link, copy, openDialog } = globalThis.LythoToolkit.page;
    const { memory } = globalThis.LythoToolkitSmartsheet;

    function openTeams() {
        const details = memory.lastTeams;
        if (!details) return;
        // Lines without a link are left out
        const lines = [['Smartsheet', details.sheetUrl], ['Lytho', details.lythoUrl], ['DY Smartsheet', details.dySheetUrl]]
            .filter(([, url]) => url);
        const message = el('div', { className: 'lyt-teams', contentEditable: 'true', role: 'textbox', 'aria-label': 'Message' },
            'Hi all! New campaign.', el('br'),
            ...lines.flatMap(([label, url]) => [el('br'), el('b', {}, `${label}:`), ' ', link(url, url)]));

        const dialog = openDialog({ title: `Teams message${details.title ? `: ${details.title}` : ''}` });
        dialog.body.append(el('p', { className: 'lyt-hint' }, 'Change anything you like, then copy it and paste it into Teams.'), message);
        if (!details.lythoUrl) dialog.setMessage('No Lytho link was entered in the importer, so that line is left out.', 'warn');
        dialog.footer.append(button('Close', dialog.close), button('Copy message', async () => {
            const copied = await copy(message.innerText, message.innerHTML);
            if (copied) dialog.setMessage('Copied. Paste it into Teams.', 'ok');
            else dialog.setMessage('The browser blocked copying. Click the page and try again.', 'error');
        }, true));
    }

    globalThis.LythoToolkitTeams = { openTeams };
})();
