// tracker-rows.js
// Rows for the team tracker: copy them from the campaign sheet, paste them into the
// tracker, and the links are added right after.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, button, link, copy, toast, sleep, openDialog } = toolkit.page;
    const { TRACKER, mmddyy, emailFromName, contactText, rowText } = globalThis.LythoToolkitTracker;
    const { memory, remember, api, getSheetId } = globalThis.LythoToolkitSmartsheet;

    // Smartsheet drops links from pasted text, so these columns are linked afterward
    const LINK_COLUMNS = { desc: 'Job Number Extended Description', lytho: 'PROJECT LYTHO LINK' };
    const LINK_WITHIN_MS = 12 * 60 * 60 * 1000;

    // One row for the campaign, one for its emails, and one for DY, social and display
    function buildRows(request, sheetUrl, createdAt, settings) {
        const base = {
            recd: mmddyy(createdAt ? new Date(createdAt) : new Date()),
            mktg: mmddyy(request.due),
            live: mmddyy(request.start),
            sheetUrl: sheetUrl || '',
            lythoUrl: request.lythoUrl || '',
            client: request.requester ? contactText({ name: request.requester, email: request.requesterEmail || emailFromName(request.requester) }) : '',
            sched: TRACKER.sched, status: TRACKER.status, loe: TRACKER.defaultLoe, include: true
        };
        const rows = [{ ...base, assigned: contactText(settings), desc: request.jobName, type: 'Multi-channel Campaign' }];
        if (request.channels.email) {
            rows.push({ ...base, assigned: contactText(settings.emailRows),
                desc: `${request.jobName} - Emails (${request.emailCount || 1})`, type: 'Email' });
        }
        const ads = [['dy', 'DY'], ['social', 'Social'], ['display', 'Display']]
            .filter(([key]) => request.channels[key]).map(([, label]) => label);
        if (ads.length) {
            rows.push({ ...base, assigned: contactText(settings.adRows),
                desc: `${request.jobName} - ${ads.join(', ')}`, type: 'Multi-channel Campaign' });
        }
        return rows;
    }

    const rowsText = rows => rows.map(row => rowText({ ...row, lytho: 'Lytho' })).join('\n');

    /* ---------- Links ---------- */

    // Finds the rows on a sheet by their description. Returns { updates, missing }.
    function planLinks(sheet, rows) {
        const column = title => sheet.columns.find(c => c.title.trim().toLowerCase() === title.toLowerCase());
        const desc = column(LINK_COLUMNS.desc);
        const lytho = column(LINK_COLUMNS.lytho);
        if (!desc) throw new Error(`This sheet has no "${LINK_COLUMNS.desc}" column. Open the tracker first.`);
        const text = row => String(row.cells.find(c => c.columnId === desc.id)?.value ?? '').trim();
        const updates = [];
        const missing = [];
        for (const row of rows) {
            const matches = sheet.rows.filter(r => text(r) === row.desc.trim());
            if (!matches.length) missing.push(row.desc);
            for (const match of matches) {
                const cells = [];
                if (row.sheetUrl) cells.push({ columnId: desc.id, value: row.desc, hyperlink: { url: row.sheetUrl } });
                if (lytho && row.lythoUrl) cells.push({ columnId: lytho.id, value: 'Lytho', hyperlink: { url: row.lythoUrl } });
                if (cells.length) updates.push({ id: match.id, cells });
            }
        }
        return { updates, missing };
    }

    const clickSave = () => document.querySelector('[data-client-id="tlb-1"]')?.click(); // Smartsheet's toolbar

    let linking = false;
    // Saves the sheet, waits until the API has the pasted rows, then links them
    async function addLinks(rows, say) {
        if (linking) return;
        linking = true;
        try {
            const page = location.pathname;
            const sheetId = await getSheetId();
            say('Saving the sheet so the rows can be linked…');
            clickSave();
            for (let attempt = 0; attempt < 12; attempt++) {
                await sleep(attempt ? 2500 : 3000);
                if (location.pathname !== page) throw new Error('Another sheet was opened, so the links weren\'t added.');
                const { updates, missing } = planLinks(await api('GET', `/sheets/${sheetId}`), rows);
                if (!missing.length) {
                    if (updates.length) await api('PUT', `/sheets/${sheetId}/rows`, updates);
                    say(`Links added to ${updates.length} ${updates.length === 1 ? 'row' : 'rows'}. Reloading…`);
                    setTimeout(() => location.reload(), 1200);
                    return;
                }
                say('Waiting for Smartsheet to save…');
                if (attempt === 3) clickSave();
            }
            say('The pasted rows weren\'t found on this sheet. Save it, then use Tracker rows > Add links.', 'error');
        } catch (error) {
            say(`Links not added: ${error.message}`, 'error');
        } finally {
            linking = false;
        }
    }

    // Links rows by themselves when the rows that were just copied are pasted
    let autoLink = false;
    toolkit.watchFeature('trackerLinks', enabled => { autoLink = enabled; });
    window.addEventListener('paste', event => {
        const last = memory.lastCopy;
        if (!autoLink || !last?.rows || Date.now() - last.at > LINK_WITHIN_MS || !toolkit.isConnected()) return;
        if (event.composedPath()[0]?.closest?.('.lyt-overlay')) return;
        const norm = text => String(text || '').replace(/\r/g, '').trim();
        if (norm(event.clipboardData?.getData('text/plain')) !== norm(last.text)) return;
        setTimeout(() => addLinks(last.rows, (text, kind) => toast(text, kind ? 9000 : 0)), 1000);
    }, true);

    /* ---------- Dialog ---------- */

    const nameOnly = contact => contact.replace(/\s*<.*$/, '');

    function openTracker() {
        const { title, rows: saved } = memory.lastTracker || {};
        if (!saved) return;
        const rows = saved.map(row => ({ ...row }));
        const change = (row, key, value) => {
            row[key] = value;
            remember('lastTracker', { title, rows });
        };
        const dialog = openDialog({ title: `Tracker rows${title ? `: ${title}` : ''}`, wide: true });

        async function copyRows(list) {
            if (!list.length) return dialog.setMessage('No rows are selected.', 'warn');
            const text = rowsText(list);
            if (!await copy(text)) return dialog.setMessage('The browser blocked copying. Click the page and try again.', 'error');
            remember('lastCopy', { text, rows: list, at: Date.now() });
            dialog.setMessage(`Copied ${list.length} ${list.length === 1 ? 'row' : 'rows'}. In the tracker, click the Assigned cell of an empty row and press Ctrl+V.${autoLink ? ' The links are added right after.' : ''}`, 'ok');
        }

        const cell = (...children) => el('td', {}, ...children);
        const table = el('table', { className: 'lyt-table' },
            el('thead', {}, el('tr', {}, ...['', 'Assigned', 'Job Number Extended Description', 'Rec\'d', '1st Mktg', 'Live', 'Lytho',
                'Status', 'Client', 'Type', 'LOE', ''].map(text => el('th', {}, text)))),
            el('tbody', {}, ...rows.map(row => {
                const include = el('input', { type: 'checkbox', checked: row.include !== false, 'aria-label': 'Copy this row' });
                include.addEventListener('change', () => change(row, 'include', include.checked));
                const desc = el('input', { type: 'text', value: row.desc, 'aria-label': 'Description' });
                desc.addEventListener('input', () => change(row, 'desc', desc.value));
                const loe = el('select', { 'aria-label': 'LOE' }, ...TRACKER.loeOptions.map(option => el('option', {}, option)));
                loe.value = row.loe;
                loe.addEventListener('change', () => change(row, 'loe', loe.value));
                return el('tr', {}, cell(include), cell(nameOnly(row.assigned) || '(not set)'),
                    cell(desc, el('div', { className: 'lyt-hint' }, link('Campaign sheet', row.sheetUrl))),
                    cell(row.recd), cell(row.mktg), cell(row.live), cell(row.lythoUrl ? link('Lytho', row.lythoUrl) : 'No link'),
                    cell(TRACKER.status), cell(nameOnly(row.client)), cell(row.type), cell(loe),
                    cell(button('Copy', () => copyRows([row]))));
            })));
        dialog.body.append(el('p', { className: 'lyt-hint' },
            'Copy the rows. In the tracker, click the Assigned cell of an empty row and press Ctrl+V. Use the keyboard, because Smartsheet\'s Paste menu ignores rows copied outside it.'), table);

        const selected = () => rows.filter(row => row.include !== false);
        const linkButton = button('Add links', async () => {
            linkButton.disabled = true;
            await addLinks(selected(), (text, kind = '') => dialog.setMessage(text, kind));
            linkButton.disabled = false;
        });
        linkButton.title = 'Use this on the tracker if the links were not added after pasting';
        dialog.footer.append(button('Close', dialog.close), linkButton, button('Copy selected rows', () => copyRows(selected()), true));

        const problems = [];
        if (rows.some(row => !row.assigned)) problems.push('Some rows have nobody assigned. Add names in the toolkit settings, then import again.');
        if (rows.some(row => !row.lythoUrl)) problems.push('No Lytho link was entered in the importer, so that link can\'t be added.');
        dialog.setMessage(problems.join('\n'), 'warn');
    }

    globalThis.LythoToolkitTrackerRows = { buildRows, rowsText, planLinks, openTracker };
})();
