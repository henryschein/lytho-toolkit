// my-jobs.js
// Shows only a person's own jobs on the timesheet: projects they own, projects
// with a task that is theirs, and the jobs they pinned. job-rules.js decides
// which, and page-bridge.js looks up the projects. Also loads the whole list when that is switched on.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, watchPage, openSettings } = toolkit.page;
    const { ownsProject, getTaskReason, getTaskRules, isPinned } = globalThis.LythoToolkitJobs;

    const CACHE_KEY = 'lythoToolkit.jobs';
    const CACHE_MS = 60 * 60 * 1000;
    const RETRY_MS = 60 * 1000;
    const PROJECTS_PER_CALL = 150;
    const TASKS_PER_CALL = 300;
    const HIDDEN = 'data-lyt-hidden';
    const ONLY_KEY = 'myJobsOnly'; // the switch on the timesheet, per computer

    let enabled = false;
    let loadAll = false;
    let onlyMine = true;
    let settings = null;
    let schedule = () => {};

    const onTimesheet = () => location.pathname.startsWith('/timesheets');
    const isSetUp = () => Boolean(settings && (settings.name || settings.myTasks.length || settings.pinnedJobs.length));

    /* ---------- Looking up projects ---------- */

    let calls = 0;
    const waiting = new Map();
    document.addEventListener('lyt-reply', event => {
        const { call, data, error } = JSON.parse(event.detail);
        waiting.get(call)?.(data, error);
    });

    function ask(action, ids) {
        return new Promise((resolve, reject) => {
            const call = ++calls;
            const finish = (data, error) => {
                clearTimeout(timer);
                waiting.delete(call);
                if (data) resolve(data);
                else reject(new Error(error));
            };
            const timer = setTimeout(() => finish(null, 'No answer'), 90000);
            waiting.set(call, finish);
            document.dispatchEvent(new CustomEvent('lyt-call', { detail: JSON.stringify({ call, action, ids }) }));
        });
    }

    let rulesKey = '';
    let cache = {};  // project id -> { reasons, at }
    const pending = new Set();
    const failed = new Map(); // project id -> when

    const isFresh = id => cache[id] && Date.now() - cache[id].at < CACHE_MS;

    function loadCache() {
        rulesKey = JSON.stringify([settings.name, settings.userNumber, settings.myTasks, settings.sharedTasks]);
        cache = {};
        try {
            const saved = JSON.parse(localStorage.getItem(CACHE_KEY));
            if (saved?.rulesKey === rulesKey) cache = saved.cache;
        } catch { /* start again */ }
    }

    function saveCache() {
        for (const id of Object.keys(cache)) if (!isFresh(id)) delete cache[id];
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ rulesKey, cache })); } catch { /* full: works without */ }
    }

    const split = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

    async function lookUp(ids) {
        const usedKey = rulesKey;
        const rules = getTaskRules(settings);
        const { name } = settings;
        ids.forEach(id => pending.add(id));
        for (const part of split(ids, PROJECTS_PER_CALL)) {
            try {
                const projects = await ask('projects', part);
                const reasons = new Map(part.map(id => [id, new Set()]));
                projects.filter(p => ownsProject(p.fields, name)).forEach(p => reasons.get(p.id)?.add('Owner'));
                for (const tasks of split(projects.flatMap(p => p.tasks), TASKS_PER_CALL)) {
                    for (const task of await ask('tasks', tasks)) {
                        const reason = getTaskReason(task, rules);
                        if (reason) reasons.get(task.project)?.add(reason);
                    }
                }
                if (usedKey === rulesKey) { // else the settings changed meanwhile
                    reasons.forEach((set, id) => { cache[id] = { reasons: [...set], at: Date.now() }; failed.delete(id); });
                    saveCache();
                }
            } catch (error) {
                part.forEach(id => failed.set(id, Date.now()));
                setTimeout(schedule, RETRY_MS + 1000);
                toolkit.log('warn', 'myJobs', 'Lookup failed', error);
            }
            part.forEach(id => pending.delete(id));
            schedule();
        }
    }

    /* ---------- The list ----------
       One flat grid of 4 columns: color, name with the project link, expand button,
       days. Task rows follow when a project is expanded. A job starts at the cell
       before the one with the link, and runs until the next job. */
    function getJobs() {
        const link = document.querySelector('[data-testid="timesheet-details-view-project-group"] a[href^="/projects/"]');
        const cells = [...link?.parentElement?.parentElement?.children || []];
        const jobs = [];
        cells.forEach((cell, i) => {
            const next = cells[i + 1];
            const nextLink = next?.querySelector(':scope > a[href^="/projects/"]');
            if (nextLink) jobs.push({ id: Number(nextLink.getAttribute('href').split('/')[2]), nameCell: next, cells: [] });
            jobs[jobs.length - 1]?.cells.push(cell);
        });
        return jobs;
    }

    function setBadge(cell, text) {
        let badge = cell.querySelector(':scope > .lyt-badge');
        if (!text) {
            badge?.remove();
        } else {
            if (!badge) {
                badge = el('span', { className: 'lyt-badge' });
                cell.append(badge);
            }
            if (badge.textContent !== text) badge.textContent = text;
        }
    }

    // For when page-bridge.js couldn't change the page size
    let lastClick = 0;
    let clicks = 0;
    function showMore() {
        const more = [...document.querySelectorAll('main button')]
            .find(b => !b.disabled && /^\s*show\s+(remaining|\d+\s+more\s+of)\b/i.test(b.textContent));
        if (!more || clicks >= 200) return;
        if (Date.now() - lastClick < 700) { // let the last batch appear first
            setTimeout(schedule, 700);
            return;
        }
        lastClick = Date.now();
        clicks++;
        more.click();
    }

    function update() {
        if (!onTimesheet()) {
            clicks = 0;
            panel.remove();
            return;
        }
        if (loadAll) showMore();
        if (!enabled || !settings) {
            clear();
            return;
        }

        const jobs = getJobs();
        const filter = onlyMine && isSetUp();
        const toCheck = [];
        let shown = 0;
        let checking = 0;
        let unknown = 0;
        for (const job of jobs) {
            const pinned = isPinned(job.nameCell.textContent, settings.pinnedJobs);
            const result = pinned ? { reasons: ['Pinned'] } : cache[job.id];
            const hasFailed = Date.now() - (failed.get(job.id) || 0) < RETRY_MS;
            if (!pinned && isSetUp() && !isFresh(job.id) && !pending.has(job.id) && !hasFailed) toCheck.push(job.id);
            if (!result && hasFailed) unknown++;
            else if (!result) checking++;
            // A job that couldn't be checked stays visible, so none go missing
            const hide = filter && !(result ? result.reasons.length : hasFailed);
            job.cells.forEach(cell => cell.toggleAttribute(HIDDEN, hide));
            if (!hide) shown++;
            setBadge(job.nameCell, result?.reasons.join(' · ') || '');
        }
        if (toCheck.length) lookUp([...new Set(toCheck)]);
        renderPanel({ total: jobs.length, shown, checking, unknown });
    }

    function clear() {
        document.querySelectorAll(`[${HIDDEN}]`).forEach(cell => cell.removeAttribute(HIDDEN));
        document.querySelectorAll('.lyt-badge').forEach(badge => badge.remove());
        panel.remove();
    }

    /* ---------- Bar in the corner ---------- */

    const toggle = el('input', { type: 'checkbox', className: 'lyt-switch', role: 'switch' });
    const status = el('span', { className: 'lyt-jobs-status', role: 'status' });
    const recheck = el('button', { type: 'button', className: 'lyt-btn-text', title: 'Look up every job again' }, 'Refresh');
    const choose = el('button', { type: 'button', className: 'lyt-btn-text' }, 'Choose jobs');
    const panel = el('div', { className: 'lyt-jobs' }, el('label', {}, toggle, 'My jobs only'), status, recheck, choose);

    toggle.addEventListener('change', () => {
        onlyMine = toggle.checked;
        if (toolkit.isConnected()) chrome.storage.local.set({ [ONLY_KEY]: onlyMine });
        schedule();
    });
    recheck.addEventListener('click', () => {
        cache = {};
        failed.clear();
        saveCache();
        schedule();
    });
    choose.addEventListener('click', () => openSettings('jobs'));

    function renderPanel({ total, shown, checking, unknown }) {
        const ready = isSetUp();
        const text = !ready ? 'Add your name first' :
            checking ? `Checking ${checking}…` :
                `${shown} of ${total} shown${unknown ? `, ${unknown} not checked` : ''}`;
        if (status.textContent !== text) status.textContent = text;
        toggle.checked = onlyMine && ready;
        toggle.disabled = !ready;
        recheck.hidden = !ready;
        if (!panel.isConnected) document.body.append(panel);
    }

    /* ---------- Start ---------- */

    schedule = watchPage(update, { delay: 250, onDisconnect: clear });

    LythoToolkitSettings.watch(value => {
        settings = value;
        failed.clear();
        loadCache();
        schedule();
    });
    chrome.storage.local.get({ [ONLY_KEY]: true }, result => {
        onlyMine = result[ONLY_KEY];
        schedule();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && ONLY_KEY in changes) {
            onlyMine = changes[ONLY_KEY].newValue ?? true;
            schedule();
        }
    });
    toolkit.watchFeature('myJobs', value => {
        enabled = value;
        schedule();
    });
    toolkit.watchFeature('showAllRows', value => {
        loadAll = value;
        // page-bridge.js starts before settings can be read, so leave it a note
        try { localStorage.setItem('lythoToolkit.showAllRows', value ? '1' : '0'); } catch { /* keeps the default */ }
        schedule();
    });
})();
