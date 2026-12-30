// importer.js
// The buttons on a Smartsheet page, and the dialog that fills in a campaign sheet
// from a pasted Lytho request.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, button, openDialog, openSettings, watchPage } = toolkit.page;
    const { parseDateParts, emailFromName } = globalThis.LythoToolkitTracker;
    const { parseLytho } = globalThis.LythoToolkitRequest;
    const { buildPlan, iso } = globalThis.LythoToolkitPlan;
    const { memory, remember, onMemoryChange, api, getSheetId, isOnSheet } = globalThis.LythoToolkitSmartsheet;
    const { buildRows, openTracker } = globalThis.LythoToolkitTrackerRows;
    const { openTeams } = globalThis.LythoToolkitTeams;

    /* ---------- Buttons ---------- */

    let enabled = false;
    let teamsEnabled = false;
    let settings = null;

    const teamsButton = el('button', { type: 'button', onclick: openTeams }, 'Teams message');
    const trackerButton = el('button', { type: 'button', onclick: openTracker }, 'Tracker rows');
    const importButton = el('button', { type: 'button', onclick: openImporter }, 'Import from Lytho');
    const pills = el('div', { className: 'lyt-pills' }, teamsButton, trackerButton, importButton);

    function update() {
        const show = enabled && settings && isOnSheet();
        if (!show) {
            pills.remove();
            return;
        }
        teamsButton.hidden = !teamsEnabled || !memory.lastTeams;
        trackerButton.hidden = !memory.lastTracker?.rows;
        teamsButton.title = memory.lastTeams?.title || '';
        trackerButton.title = memory.lastTracker?.title || '';
        if (!pills.isConnected) document.body?.append(pills);
    }

    const schedule = watchPage(update, { delay: 500, onDisconnect: () => pills.remove() });
    onMemoryChange(schedule);
    toolkit.watchFeature('campaignImporter', value => { enabled = value; schedule(); });
    toolkit.watchFeature('teamsMessage', value => { teamsEnabled = value; schedule(); });
    LythoToolkitSettings.watch(value => { settings = value; schedule(); });

    /* ---------- Applying ---------- */

    async function applyPlan(sheetId, plan, say) {
        for (let i = 0; i < plan.rowUpdates.length; i += 200) {
            say(`Updating rows ${i + 1}–${Math.min(i + 200, plan.rowUpdates.length)} of ${plan.rowUpdates.length}…`);
            await api('PUT', `/sheets/${sheetId}/rows`, plan.rowUpdates.slice(i, i + 200));
        }
        if (plan.adds) {
            const { rows, ...start } = plan.adds;
            let place = start;
            for (const row of rows) { // one at a time, to keep them in order
                say('Adding email rows…');
                const answer = await api('POST', `/sheets/${sheetId}/rows`, [{ ...row, ...place }]);
                place = { siblingId: answer.result[0].id };
            }
        }
        for (let i = 0; i < plan.deletes.length; i += 100) {
            say('Deleting unused rows…');
            await api('DELETE', `/sheets/${sheetId}/rows?ids=${plan.deletes.slice(i, i + 100).join(',')}&ignoreRowsNotFound=true`);
        }
        if (plan.rename) {
            say('Renaming the sheet…');
            await api('PUT', `/sheets/${sheetId}`, { name: plan.rename });
        }
    }

    /* ---------- Importer ---------- */

    const CHANNELS = [['web', 'Web page'], ['dy', 'DY web ads'], ['email', 'Email'], ['social', 'Social'], ['display', 'Display']];
    const DATES = ['due', 'start', 'end'];

    // [key, label, placeholder]. A function shows a value worked out from the others.
    const FIELDS = [
        ['jobName', 'Job name'],
        ['fileName', 'Sheet name'],
        ['lythoUrl', 'Lytho link', 'Paste the address of the Lytho project'],
        ['slug', 'URL slug'],
        ['division', 'Division', 'dental, medical or zahn'],
        ['yyyymm', 'Year and month', 'YYYYMM'],
        ['path', 'URL path', request => request.path],
        ['due', 'Due date', 'YYYY-MM-DD'],
        ['start', 'Promo start', 'YYYY-MM-DD'],
        ['end', 'End date', 'YYYY-MM-DD'],
        ['promo', 'Promo code'],
        ['requester', 'Requester (Client)'],
        ['requesterEmail', 'Requester email', request => request.requesterEmail || 'None'],
        ['channels', 'Channels'],
        ['emailCount', 'Number of emails'],
        ['emailDates', 'Email dates', 'YYYY-MM-DD, YYYY-MM-DD'],
        ['dySheetUrl', 'DY ad Smartsheet'],
        ['socialSizes', 'Social sizes'],
        ['displaySizes', 'Display sizes']
    ];

    function openImporter() {
        const page = location.pathname;
        let request = null;
        let sheetId = null;
        let sheet = null; // { permalink, createdAt }
        let plan = null;
        const inputs = {};

        const dialog = openDialog({ title: 'Import from Lytho' });
        const text = el('textarea', { rows: 10, spellcheck: false, 'aria-label': 'Lytho request',
            placeholder: 'Paste the whole Lytho request here: Overview and Request Details' });
        const form = el('div', { className: 'lyt-form' });
        const log = el('div', { className: 'lyt-log', hidden: true });
        dialog.body.append(text, form, log);

        function toDate(value) {
            const parts = parseDateParts(value);
            return parts && new Date(parts.y || request.billingYear, parts.m, parts.d);
        }

        function buildForm() {
            form.replaceChildren();
            for (const [key, label, hint] of FIELDS) {
                const id = `lyt-import-${key}`;
                let control;
                if (key === 'channels') {
                    control = el('div', { className: 'lyt-channels' }, ...CHANNELS.map(([channel, name]) => {
                        const box = el('input', { type: 'checkbox', checked: request.channels[channel], data: { channel } });
                        return el('label', {}, box, channel === 'web' ? `${name} (${request.webType.toLowerCase()})` : name);
                    }));
                } else if (typeof hint === 'function') {
                    control = el('span', { className: 'lyt-computed' }, hint(request));
                } else {
                    const value = key === 'emailDates' ? request.emailDates.map(d => iso(d) || '').filter(Boolean).join(', ') :
                        DATES.includes(key) ? iso(request[key]) || '' : request[key] ?? '';
                    control = el('input', { type: 'text', id, value: String(value), placeholder: hint || '' });
                }
                inputs[key] = control;
                form.append(el('label', { htmlFor: id }, label), control);
            }
        }

        // Copies the form into the request. Returns the first problem, or ''.
        function readForm() {
            let problem = '';
            for (const [key, label, hint] of FIELDS) {
                if (key === 'channels' || typeof hint === 'function') continue;
                const value = inputs[key].value.trim();
                let isWrong = false;
                if (DATES.includes(key)) {
                    request[key] = toDate(value);
                    isWrong = Boolean(value) && !request[key];
                } else if (key === 'emailDates') {
                    const dates = value.split(',').map(s => s.trim()).filter(Boolean).map(toDate);
                    request[key] = dates.filter(Boolean);
                    isWrong = dates.length !== request[key].length;
                } else if (key === 'emailCount') {
                    isWrong = !/^\d{0,2}$/.test(value);
                    request[key] = isWrong ? 0 : Number(value);
                } else if (key === 'division') {
                    request[key] = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                } else {
                    request[key] = value;
                    if (key === 'yyyymm') isWrong = !/^\d{6}$/.test(value);
                    if (key === 'slug' || key === 'jobName' || key === 'fileName') isWrong = !value;
                    if (key === 'lythoUrl' || key === 'dySheetUrl') isWrong = Boolean(value) && !/^https:\/\//i.test(value);
                }
                inputs[key].setAttribute('aria-invalid', String(isWrong));
                if (isWrong) problem ||= `Check "${label}".`;
            }
            form.querySelectorAll('[data-channel]').forEach(box => { request.channels[box.dataset.channel] = box.checked; });
            if (request.channels.email && !request.emailCount) problem ||= 'Enter the number of emails, or uncheck Email.';
            request.requesterEmail = emailFromName(request.requester);
            for (const [key, , hint] of FIELDS) if (typeof hint === 'function') inputs[key].textContent = hint(request);
            return problem;
        }

        const saveResults = () => {
            remember('lastTracker', { title: request.fileName, rows: buildRows(request, sheet.permalink, sheet.createdAt, settings) });
            remember('lastTeams', { title: request.fileName, sheetUrl: sheet.permalink, lythoUrl: request.lythoUrl, dySheetUrl: request.dySheetUrl });
        };

        const showLog = lines => {
            log.textContent = lines.join('\n');
            log.hidden = !lines.length;
            log.scrollIntoView({ block: 'nearest' });
        };

        const closeButton = button('Close', dialog.close);
        const readButton = button('Read request', () => {
            if (!text.value.trim()) return dialog.setMessage('Paste the Lytho request first.', 'warn');
            request = parseLytho(text.value);
            buildForm();
            readForm();
            changed();
            dialog.setMessage('Check the details, then preview the changes.');
        }, true);
        const previewButton = button('Preview changes', preview);
        const applyButton = button('Apply to sheet', apply, true);
        dialog.footer.append(closeButton, readButton, previewButton, applyButton);

        // The preview no longer matches the form
        function changed() {
            plan = null;
            applyButton.disabled = true;
            previewButton.disabled = !request;
            readButton.classList.toggle('lyt-btn-primary', !request);
            previewButton.classList.toggle('lyt-btn-primary', Boolean(request));
            showLog([]);
        }
        changed();
        text.focus();
        form.addEventListener('input', () => {
            readForm();
            changed();
            dialog.setMessage('');
        });

        function showError(error, extra = '') {
            dialog.setMessage(`${error.message}${extra}`, 'error');
            if (error.code === 'noToken' && !dialog.footer.querySelector('.lyt-token')) {
                const open = button('Open settings', () => openSettings('smartsheet'));
                open.classList.add('lyt-token');
                dialog.footer.prepend(open);
            }
        }

        const setBusy = busy => {
            dialog.setLocked(busy);
            form.inert = busy;
            text.disabled = busy;
            [closeButton, readButton, previewButton].forEach(b => { b.disabled = busy; });
            applyButton.disabled = busy || !plan;
        };

        async function preview() {
            const problem = readForm();
            if (problem) return dialog.setMessage(problem, 'error');
            plan = null;
            setBusy(true);
            dialog.setMessage('Loading the sheet…');
            try {
                sheetId = await getSheetId();
                const loaded = await api('GET', `/sheets/${sheetId}?include=objectValue,format`);
                sheet = { permalink: loaded.permalink || location.origin + location.pathname, createdAt: loaded.createdAt };
                plan = buildPlan(loaded, request);
                previewButton.classList.remove('lyt-btn-primary'); // Apply is next
                saveResults();
                showLog(plan.log);
                const counts = [`${plan.rowUpdates.length} rows to update`, `${plan.deletes.length} to delete`];
                if (plan.adds) counts.push(`${plan.adds.rows.length} to add`);
                dialog.setMessage(`Nothing has changed yet. ${counts.join(', ')}.`);
            } catch (error) {
                showError(error);
            }
            setBusy(false);
        }

        async function apply() {
            if (!plan) return;
            if (location.pathname !== page) return dialog.setMessage('Another sheet was opened. Close this and start again.', 'error');
            if (plan.deletes.length && !confirm(`This deletes ${plan.deletes.length} ${plan.deletes.length === 1 ? 'row' : 'rows'}. Continue?`)) return;
            setBusy(true);
            try {
                await applyPlan(sheetId, plan, message => dialog.setMessage(message));
                saveResults();
                plan = null;
                setBusy(false);
                dialog.setMessage('Done. Reload to see the changes. The tracker rows and Teams message stay available after that.', 'ok');
                dialog.footer.replaceChildren(...[
                    closeButton,
                    teamsEnabled && button('Teams message', openTeams),
                    button('Tracker rows', openTracker),
                    button('Reload sheet', () => location.reload(), true)
                ].filter(Boolean));
            } catch (error) {
                toolkit.log('warn', 'campaignImporter', 'Applying stopped partway');
                plan = null; // part of it may be done, so preview again first
                setBusy(false);
                showError(error, '\nSome changes may have been made. Preview again to see what is left.');
            }
        }
    }
})();
