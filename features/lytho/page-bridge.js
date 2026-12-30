// page-bridge.js
// Runs in the page itself (world: MAIN), before Lytho starts. It does two things
// an extension script can't:
//
//   1. Makes the timesheet list every job at once instead of 50 at a time.
//   2. Looks up projects and tasks the way Lytho does. my-jobs.js asks for them
//      with a "lyt-call" event. The sign-in details never leave this file.
(() => {
    /* ---------- Load every job ----------
       Lytho is a webpack app. Its timesheet lists start with useState(50) and grow
       by 50 per click, although the browser already has the whole list. Creating
       the array webpack loads its code through lets us change that number first.
       If Lytho changes and this no longer matches, nothing happens here and
       my-jobs.js clicks "Show Remaining" instead. */
    const CHUNKS = 'webpackChunkopus';
    const PAGE_SIZE = 5000;
    const LIST_STATE = /(\[\w+,\w+\]=\w+\.useState\()50(\))/g;

    function patchChunk(chunk) {
        const modules = chunk?.[1];
        if (!modules) return;
        for (const id of Object.keys(modules)) {
            const original = modules[id];
            if (typeof original !== 'function') continue;
            const source = original.toString();
            if (!source.includes('SHOW_MORE_WORKITEMS')) continue;
            const patched = source.replace(LIST_STATE, `$1${PAGE_SIZE}$2`);
            if (patched === source) continue;
            try {
                const code = /^(function|\(|async|\w+\s*=>)/.test(patched) ? patched : `function ${patched}`;
                modules[id] = (0, eval)(`(${code})`);
            } catch (error) {
                console.warn('[Lytho Toolkit] Page size not changed:', error);
            }
        }
    }

    let showAllRows = true;
    try {
        showAllRows = localStorage.getItem('lythoToolkit.showAllRows') !== '0'; // written by my-jobs.js
    } catch { /* storage blocked: keep the default */ }

    if (showAllRows && !window[CHUNKS]) {
        const chunks = [];
        let push = Array.prototype.push;
        // Webpack replaces push with its own. Keep our step in front of it.
        Object.defineProperty(chunks, 'push', {
            configurable: true,
            get() {
                const next = push; // webpack keeps the push it finds here and calls it from its own
                return (...added) => {
                    added.forEach(patchChunk);
                    return next.apply(chunks, added);
                };
            },
            set: value => { push = value; }
        });
        window[CHUNKS] = chunks;
    }

    /* ---------- Lookups ---------- */

    const API = 'https://phasma.wf.lytho.us/optimus/api/';
    const HEADERS = ['authorization', 'x-session', 'x-application-name', 'x-application-code-version'];
    const signIn = {}; // the headers Lytho sent last

    const setRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
        const key = String(name).toLowerCase();
        if (HEADERS.includes(key)) signIn[key] = value;
        return setRequestHeader.apply(this, arguments);
    };
    const pageFetch = window.fetch;
    window.fetch = function (input, init) {
        try {
            const url = new URL(input instanceof Request ? input.url : input, location.href);
            if (url.hostname.endsWith('.wf.lytho.us')) {
                const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
                HEADERS.forEach(key => {
                    if (headers.get(key)) signIn[key] = headers.get(key);
                });
            }
        } catch { /* not ours to report */ }
        return pageFetch.apply(this, arguments);
    };

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function until(check, timeout) {
        for (const end = Date.now() + timeout; !check(); await sleep(250)) {
            if (Date.now() > end) return false;
        }
        return true;
    }

    async function list(path, ids, retry = true) {
        if (!await until(() => signIn.authorization, 30000)) throw new Error('Lytho has not signed in yet');
        const used = signIn.authorization;
        const response = await pageFetch.call(window, API + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...signIn },
            body: JSON.stringify(ids),
            signal: AbortSignal.timeout(30000)
        });
        if (response.status === 401 && retry) { // expired: wait for Lytho to renew it
            await until(() => signIn.authorization !== used, 10000);
            return list(path, ids, false);
        }
        if (!response.ok) throw new Error(`Lytho returned ${response.status}`);
        return (await response.json()).Data || [];
    }

    // Only what my-jobs.js needs
    const actions = {
        projects: async ids => (await list('project-unified/list', ids)).map(project => ({
            id: project.ProjectUID, fields: project.CustomFieldData || '[]', tasks: project.TaskUIDs || []
        })),
        tasks: async ids => (await list('work-unified/list', ids)).map(task => ({
            project: task.ProjectUID, name: task.Name || '', users: task.UserUIDs || []
        }))
    };

    document.addEventListener('lyt-call', async event => {
        const { call, action, ids } = JSON.parse(event.detail);
        const reply = { call };
        try {
            reply.data = await actions[action](ids);
        } catch (error) {
            reply.error = error.message;
        }
        document.dispatchEvent(new CustomEvent('lyt-reply', { detail: JSON.stringify(reply) }));
    });
})();
