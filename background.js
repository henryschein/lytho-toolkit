// background.js
// Does what a page script isn't allowed to: open tabs and call the Smartsheet
// API. Also keeps the log.
importScripts('shared/features.js');

/* ---------- Log ---------- */

const LOG_SIZE = 500;
let writing = Promise.resolve();

// One at a time, so entries that arrive together don't overwrite each other
function addToLog({ level, source, text, count = 1, stack = '', page = '' }, tab) {
    const entry = {
        level, source, page, count, tab,
        version: chrome.runtime.getManifest().version,
        text: String(text).slice(0, 500), stack: String(stack).slice(0, 1500)
    };
    const at = Date.now();
    writing = writing.then(async () => {
        const { log = [] } = await chrome.storage.local.get('log');
        log.push({ at, ...entry });
        await chrome.storage.local.set({ log: log.slice(-LOG_SIZE) });
    }).catch(error => console.warn('[Lytho Toolkit] Log:', error));
    return writing;
}

const note = text => addToLog({ level: 'info', source: 'toolkit', text });
const report = error => addToLog({ level: 'error', source: 'background', text: error?.message || error, stack: error?.stack });
addEventListener('error', event => report(event.error || event.message));
addEventListener('unhandledrejection', event => report(event.reason));

chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason === 'install') note('Installed');
    if (reason === 'update') note(`Updated or reloaded (was ${previousVersion})`);
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    LythoToolkit.FEATURES.filter(f => f.key in changes).forEach(({ key, title }) => {
        note(`${title} turned ${changes[key].newValue ?? LythoToolkit.defaults[key] ? 'on' : 'off'}`);
    });
});

/* ---------- Messages from the pages ---------- */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'log') {
        addToLog(message.entry, sender.tab?.id);
        return;
    }
    if (message.type === 'openSettings') {
        chrome.tabs.create({ url: chrome.runtime.getURL(`options/options.html#${message.section}`) });
        return;
    }
    if (message.type === 'openTabs') {
        openTabs(message.urls, sender.tab);
        return;
    }
    if (message.type === 'smartsheet') {
        callSmartsheet(message).then(sendResponse);
        return true; // answers later
    }
});

// In order, right after the current tab
async function openTabs(urls, tab) {
    const isLytho = url => {
        const { protocol, hostname } = new URL(url);
        return protocol === 'https:' && hostname.endsWith('.wf.lytho.us');
    };
    let index = tab.index;
    for (const url of urls.filter(isLytho)) {
        await chrome.tabs.create({ url, active: false, index: ++index, openerTabId: tab.id });
    }
}

/* ---------- Smartsheet API ---------- */

const API = 'https://api.smartsheet.com/2.0';

// Returns { ok, status, data, error }. The token never leaves this file, except to
// Smartsheet. A page can only ask for sheets, and the options page for its user.
async function callSmartsheet({ method, path, body }) {
    if (!['GET', 'PUT', 'POST', 'DELETE'].includes(method) || !/^\/(sheets([/?]|$)|users\/me$)/.test(path) || path.includes('..')) {
        return { ok: false, status: 0, error: 'Request not allowed' };
    }
    const { smartsheetToken } = await chrome.storage.local.get('smartsheetToken');
    if (!smartsheetToken) {
        return { ok: false, status: 0, code: 'noToken', error: 'Add your Smartsheet API token in the toolkit settings first.' };
    }
    const fail = (status, error) => {
        const place = path.split('?')[0].replace(/\d{6,}/g, '#');
        addToLog({ level: 'warn', source: 'smartsheetApi', text: `${method} ${place} returned ${status || 'no answer'}` });
        return { ok: false, status, error };
    };
    try {
        const response = await fetch(API + path, {
            method, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(120000),
            headers: { Authorization: `Bearer ${smartsheetToken}`, 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await response.json().catch(() => null);
        if (response.ok) return { ok: true, status: response.status, data };
        if (response.status === 401) return fail(401, 'Smartsheet didn\'t accept the API token. Add a new one in the toolkit settings.');
        return fail(response.status, `${data?.message || 'Smartsheet returned an error'} (${response.status})`);
    } catch (error) {
        return fail(0, error.name === 'TimeoutError' ? 'Smartsheet took too long to answer.' : 'Couldn\'t reach Smartsheet. Check your connection.');
    }
}
