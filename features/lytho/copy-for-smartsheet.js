// copy-for-smartsheet.js
// Copies the open project as one row for the Smartsheet project tracker.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, button, waitFor, copy, openDialog, openSettings } = toolkit.page;
    const { TRACKER, mmddyy, parseDateParts, emailFromName, contactText, rowText } = globalThis.LythoToolkitTracker;

    // Request form name -> tracker Type. The first match wins.
    const TYPES = [
        [/multi-?channel/i, 'Multi-channel Campaign'],
        [/landing page/i, 'Landing Page'],
        [/e-?mail/i, 'Email']
    ];
    const DEFAULT_TYPE = 'Landing Page';

    const ICON = '<svg viewBox="0 0 97 119" fill="currentColor" aria-hidden="true"><path d="M18.2,48.5c0,0,5.1-7.2,11.9-7.4c10.5-0.2,19,18.7,20.3,21.4C62,36.6,81.1,14.6,96.7,0H1.1 c0,9,0.1,99.7,0.1,107.1c0,5.9-0.8,10.1-1.2,11.9c4.2-0.7,20.3-3.4,36.7-9.3c29-10.4,40.4-21.6,40.5-21.7l0.7-0.7l0.4,0.9 c0,0.1,3.6,8.1,7.2,12.3c4,4.7,6.3,5.3,7.5,4.9c1.6-0.5,2.7-3.1,3.2-7.6c0.4-4.3,0.8-14.1,0.8-25.9c0-21.4,0-49.6,0-63.8 C68.8,42.7,48.1,94.5,48.1,94.5S34.5,48.2,18.2,48.5z"/></svg>';

    let settings = null;
    LythoToolkitSettings.watch(value => { settings = value; });

    /* ---------- Reading the page ---------- */

    const norm = text => String(text || '').replace(/\s+/g, ' ').trim();
    const formLabels = () => [...document.querySelectorAll('label.mds-c-control-group__label')];

    // Request tab: the value comes right before its label
    function formField(pattern) {
        const label = formLabels().find(l => pattern.test(norm(l.textContent)) && l.previousElementSibling);
        return label ? norm(label.previousElementSibling.textContent) : '';
    }

    // Overview tab: <dt>label</dt><dd>value</dd>
    function overviewField(pattern) {
        const title = [...document.querySelectorAll('dt.mds-c-description-list__title')]
            .find(dt => pattern.test(norm(dt.textContent)) && dt.nextElementSibling);
        return title ? norm(title.nextElementSibling.textContent) : '';
    }

    const requestIsLoaded = () =>
        formLabels().some(l => /^(Your Name Here:?|Is this an urgent request\??)$/i.test(norm(l.textContent)));

    function toDate(text) {
        const parts = parseDateParts(text);
        return parts && new Date(parts.y ?? new Date().getFullYear(), parts.m, parts.d);
    }

    function readProject() {
        // The name repeats around the avatar's initials: "Jane DoeJDJane Doe"
        const shown = overviewField(/^Requester Name$/i);
        const requester = shown.match(/^(.+?)([A-Z]{1,3})\1$/)?.[1] || shown || formField(/^Your Name Here:?$/i);

        // Any date field about urgency, other than the yes/no question
        const urgentLabel = formLabels().find(l => {
            const text = norm(l.textContent);
            return /urgent/i.test(text) && /date|deadline|need(ed)? by/i.test(text) && toDate(l.previousElementSibling?.textContent);
        });
        const form = overviewField(/^Request Form$/i);
        return {
            name: norm(document.title.replace(/\s*\|\s*Lytho.*$/i, '')),
            url: location.origin + location.pathname, // without the open tab
            requester,
            due: toDate(formField(/^Due Date$/i) || overviewField(/^Due Date$/i)),
            urgentDue: urgentLabel ? toDate(urgentLabel.previousElementSibling.textContent) : null,
            isUrgent: /^yes/i.test(formField(/urgent request/i)),
            type: TYPES.find(([pattern]) => pattern.test(form))?.[1] || DEFAULT_TYPE,
            requestIsLoaded: requestIsLoaded()
        };
    }

    const buildRow = project => ({
        assigned: contactText(settings),
        desc: project.name,
        recd: mmddyy(new Date()),
        mktg: mmddyy(project.urgentDue),
        live: mmddyy(project.due),
        lytho: project.url, // Smartsheet makes a pasted address a link, but drops other links
        status: TRACKER.status,
        client: project.requester ? contactText({ name: project.requester, email: emailFromName(project.requester) }) : '',
        sched: TRACKER.sched,
        type: project.type,
        loe: TRACKER.defaultLoe
    });

    /* ---------- Dialog ---------- */

    const FIELDS = [
        ['assigned', 'Assigned'], ['desc', 'Job # / Desc'], ['recd', "Rec'd"], ['mktg', '1st to Mktg'], ['live', 'Live'],
        ['lytho', 'Lytho'], ['client', 'Client'], ['type', 'Type']
    ];

    async function openRequestTab() {
        const tab = [...document.querySelectorAll('[role=tab]')].find(t => /^Request$/i.test(norm(t.textContent)));
        tab?.click();
        await waitFor(requestIsLoaded, 5000);
        open();
    }

    function open() {
        if (!settings) return;
        const project = readProject();
        const row = buildRow(project);
        const dialog = openDialog({ title: 'Copy for Smartsheet' });

        const inputs = {};
        const form = el('div', { className: 'lyt-form' });
        const addField = (key, label, input) => {
            input.id = `lyt-copy-${key}`;
            inputs[key] = input;
            form.append(el('label', { htmlFor: input.id }, label), input);
        };
        FIELDS.forEach(([key, label]) => addField(key, label, el('input', { type: 'text', value: row[key] })));
        const loe = el('select', {}, ...TRACKER.loeOptions.map(option => el('option', {}, option)));
        loe.value = row.loe;
        addField('loe', 'LOE', loe);
        dialog.body.append(form);

        const warnings = [];
        if (!settings.name) warnings.push('Add your name in the toolkit settings to fill in Assigned.');
        if (!project.due) warnings.push('No due date found.');
        if (!project.requestIsLoaded) warnings.push('The Request tab hasn\'t been opened yet, so urgent due dates weren\'t checked.');
        else if (project.isUrgent && !project.urgentDue) warnings.push('Marked urgent, but no urgent due date was found. Fill in 1st to Mktg by hand.');
        const showHelp = () => dialog.setMessage(
            [...warnings, 'After copying, click the Assigned cell of an empty tracker row and press Ctrl+V.'].join('\n'),
            warnings.length ? 'warn' : '');
        showHelp();
        form.addEventListener('input', showHelp);

        const copyButton = button('Copy row', async () => {
            const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value.trim()]));
            const copied = await copy(rowText({ ...row, ...values }));
            if (copied) dialog.setMessage('Copied. Click the Assigned cell of an empty tracker row and press Ctrl+V.', 'ok');
            else dialog.setMessage('The browser blocked copying. Click the page and try again.', 'error');
        }, true);
        dialog.footer.append(...[
            button('Close', dialog.close),
            !settings.name && button('Open settings', () => openSettings('you')),
            !project.requestIsLoaded && button('Load Request tab', () => {
                dialog.close();
                openRequestTab();
            }),
            copyButton
        ].filter(Boolean));
        copyButton.focus();
    }

    toolkit.addProjectButton({
        feature: 'copyForSmartsheet',
        label: 'Copy for Smartsheet',
        title: 'Copy this project as a row for the Smartsheet tracker',
        icon: ICON,
        primary: true,
        onClick: open
    });
})();
