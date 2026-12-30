// options.js
// Edits a person's details (see shared/settings.js), the Smartsheet API token, and
// the settings file.
const { load, save, normalize, KEY } = LythoToolkitSettings;
const { emailFromName } = LythoToolkitTracker;
const { FEATURES } = LythoToolkit;
const byId = id => document.getElementById(id);

function say(id, text, isError = false) {
    byId(id).textContent = text;
    byId(id).classList.toggle('error', isError);
}

/* ---------- Details ---------- */

const toLines = text => text.split('\n').map(line => line.trim()).filter(Boolean);
const EMAILS = [['name', 'email'], ['emailRowsName', 'emailRowsEmail'], ['adRowsName', 'adRowsEmail']];

// Shows what a blank field means
function showExamples() {
    EMAILS.forEach(([name, email]) => {
        byId(email).placeholder = emailFromName(byId(name).value) || 'Email address';
    });
    const first = byId('name').value.trim().split(/\s+/)[0];
    byId('myTasks').placeholder = first ? `Production - ${first}` : 'Production - Jane';
}

function show(settings) {
    for (const key of ['name', 'email', 'userNumber']) byId(key).value = settings[key];
    byId('myTasks').value = settings.myTasks.join('\n');
    byId('sharedTasks').value = settings.sharedTasks.join('\n');
    byId('pinnedJobs').value = settings.pinnedJobs.map(({ code, note }) => `${code} ${note}`.trim()).join('\n');
    byId('confirmArchive').checked = settings.confirmArchive;
    for (const key of ['emailRows', 'adRows']) {
        byId(`${key}Name`).value = settings[key].name;
        byId(`${key}Email`).value = settings[key].email;
    }
    document.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
    showExamples();
}

// Reads the form and marks anything that needs fixing
function read() {
    const problems = [];
    const check = (id, isWrong, problem) => {
        byId(id).setAttribute('aria-invalid', isWrong);
        if (isWrong) problems.push([id, problem]);
    };
    for (const [, id] of EMAILS) {
        const value = byId(id).value.trim();
        check(id, Boolean(value) && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value), 'Enter an address such as jane.doe@example.com.');
    }
    check('userNumber', !/^\d*$/.test(byId('userNumber').value.trim()), 'The Lytho user number has only digits.');

    const pinnedJobs = toLines(byId('pinnedJobs').value).map(line => {
        const [code, ...note] = line.split(/\s+/);
        return { code, note: note.join(' ') };
    });
    const badJob = pinnedJobs.find(({ code }) => !/^[a-z]*\d[a-z0-9]*$/i.test(code));
    check('pinnedJobs', Boolean(badJob), `Start each line with a job code such as AB1234. Check "${badJob?.code}".`);

    const person = key => ({ name: byId(`${key}Name`).value, email: byId(`${key}Email`).value });
    return {
        problem: problems[0],
        settings: {
            name: byId('name').value.replace(/\s+/g, ' '), email: byId('email').value, userNumber: byId('userNumber').value,
            myTasks: toLines(byId('myTasks').value), sharedTasks: toLines(byId('sharedTasks').value), pinnedJobs,
            confirmArchive: byId('confirmArchive').checked, emailRows: person('emailRows'), adRows: person('adRows')
        }
    };
}

byId('form').addEventListener('submit', async event => {
    event.preventDefault();
    const { settings, problem } = read();
    if (problem) {
        byId(problem[0]).focus();
        return say('message', problem[1], true);
    }
    try {
        await save(settings);
        show(await load());
        say('message', 'Saved');
    } catch (error) {
        say('message', `Couldn't save: ${error.message}`, true);
    }
});
byId('form').addEventListener('input', () => {
    showExamples();
    say('message', 'Not saved yet');
});

/* ---------- Smartsheet API token ---------- */

async function showToken() {
    const { smartsheetToken } = await chrome.storage.local.get('smartsheetToken');
    byId('token-state').textContent = smartsheetToken ? 'Saved' : 'Not set';
    byId('token').placeholder = smartsheetToken ? 'Paste a new token to replace the saved one' : 'Paste a token';
    byId('token-remove').hidden = !smartsheetToken;
}

byId('token-form').addEventListener('submit', async event => {
    event.preventDefault();
    const token = byId('token').value.trim();
    if (/[^\x21-\x7e]/.test(token)) return say('token-message', 'That doesn\'t look like a token. Copy only the token itself.', true);
    if (token) await chrome.storage.local.set({ smartsheetToken: token });
    byId('token').value = '';
    await showToken();
    say('token-message', 'Testing…');
    const answer = await chrome.runtime.sendMessage({ type: 'smartsheet', method: 'GET', path: '/users/me' });
    if (answer?.ok) say('token-message', `Working. Connected as ${answer.data.email}.`);
    else say('token-message', answer?.error || 'No answer. Try again.', true);
});
byId('token-remove').addEventListener('click', async () => {
    await chrome.storage.local.remove('smartsheetToken');
    await showToken();
    say('token-message', 'Removed. You can also revoke it in Smartsheet.');
});

/* ---------- Settings file ---------- */

byId('export').addEventListener('click', async () => {
    const features = await chrome.storage.sync.get(LythoToolkit.defaults);
    const file = { app: 'lytho-toolkit', settings: await load(), features };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lytho-toolkit-settings.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    say('backup-message', 'Exported');
});
byId('import').addEventListener('click', () => byId('import-file').click());
byId('import-file').addEventListener('change', async event => {
    const [file] = event.target.files;
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    try {
        const data = JSON.parse(await file.text().catch(() => ''));
        if (data?.app !== 'lytho-toolkit') throw new Error('not ours');
        const features = Object.fromEntries(FEATURES
            .filter(f => typeof data.features?.[f.key] === 'boolean').map(f => [f.key, data.features[f.key]]));
        const settings = normalize(data.settings);
        await chrome.storage.sync.set({ [KEY]: settings, ...features });
        show(settings);
        say('message', '');
        say('backup-message', 'Imported');
    } catch {
        say('backup-message', 'Couldn\'t import that file. Choose one exported from this page.', true);
    }
});

load().then(show);
showToken();
