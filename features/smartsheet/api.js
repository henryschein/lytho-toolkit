// api.js
// Talks to the Smartsheet API through background.js, which holds the token, and
// remembers things for the other scripts in this folder.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { sleep } = toolkit.page;

    /* ---------- Remembered on this computer ---------- */

    // lastTracker: { title, rows }        rows from the last import
    // lastCopy:    { text, rows, at }     rows last copied, to link after pasting
    // lastTeams:   { title, sheetUrl, … } links for the Teams message
    // sheetIds:    { [part of the address]: sheet ID }
    const memory = { lastTracker: null, lastCopy: null, lastTeams: null, sheetIds: {} };
    const listeners = [];
    const ready = chrome.storage.local.get(memory).then(saved => {
        Object.assign(memory, saved);
        listeners.forEach(run => run());
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        const keys = Object.keys(memory).filter(key => key in changes);
        keys.forEach(key => { memory[key] = changes[key].newValue ?? (key === 'sheetIds' ? {} : null); });
        if (keys.length) listeners.forEach(run => run());
    });

    function remember(key, value) {
        memory[key] = value;
        listeners.forEach(run => run());
        if (toolkit.isConnected()) return chrome.storage.local.set({ [key]: value });
    }

    /* ---------- API ---------- */

    const RETRY_AFTER = [5000, 20000, 60000];

    // Tries again when Smartsheet is busy. Other changes are never sent twice, because
    // they may have gone through even without an answer.
    async function api(method, path, body) {
        for (let attempt = 0; ; attempt++) {
            if (!toolkit.isConnected()) throw new Error('The toolkit was updated. Refresh this page.');
            const answer = await chrome.runtime.sendMessage({ type: 'smartsheet', method, path, body });
            if (answer?.ok) return answer.data;
            const canRetry = answer?.status === 429 || (method === 'GET' && (!answer || answer.status >= 500));
            if (!canRetry || attempt >= RETRY_AFTER.length) {
                throw Object.assign(new Error(answer?.error || 'No answer from the toolkit. Try again.'), { code: answer?.code });
            }
            await sleep(RETRY_AFTER[attempt]);
        }
    }

    // The address has a code that isn't the sheet ID, so look it up once
    async function getSheetId() {
        const code = location.pathname.match(/\/sheets\/([^/?#]+)/)?.[1];
        if (!code) throw new Error('Open a sheet first.');
        if (/^\d+$/.test(code)) return code;
        await ready;
        if (memory.sheetIds[code]) return memory.sheetIds[code];

        const save = id => {
            remember('sheetIds', { ...memory.sheetIds, [code]: id });
            return id;
        };
        for (let page = 1; page < 50; page++) {
            const result = await api('GET', `/sheets?pageSize=500&page=${page}`);
            const sheet = (result.data || []).find(s => s.permalink?.split(/[/?#]/).includes(code));
            if (sheet) return save(String(sheet.id));
            if (page >= (result.totalPages || 1)) break;
        }
        const typed = prompt('Smartsheet didn\'t list this sheet. Paste its Sheet ID (File > Properties):')?.trim();
        if (!typed) throw new Error('No sheet ID.');
        if (!/^\d+$/.test(typed)) throw new Error('A sheet ID has only digits.');
        return save(typed);
    }

    const isOnSheet = () => /^\/sheets\//.test(location.pathname);

    globalThis.LythoToolkitSmartsheet = {
        memory, ready, remember, onMemoryChange: run => listeners.push(run), api, getSheetId, isOnSheet
    };
})();
