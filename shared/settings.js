// settings.js
// A person's own details, edited on the options page. They sync with the
// browser profile. This repository is public, so names, email addresses and job
// numbers belong here and never in the code.
//
// The Smartsheet API token is not one of these: it stays on this computer, in
// chrome.storage.local, and only background.js and the options page read it.
(() => {
    const KEY = 'settings';

    const DEFAULTS = {
        name: '',            // as written in Lytho's Project Owner field
        email: '',           // blank: worked out from the name
        userNumber: '',      // Lytho's number for this person, to match shared tasks
        myTasks: [],         // task names that are always mine. Blank: "Production - <first name>"
        sharedTasks: ['Production'], // task names that are mine only when assigned to me
        pinnedJobs: [],      // [{ code, note }] always shown on the timesheet
        confirmArchive: true,
        emailRows: { name: '', email: '' }, // who the tracker's email row is assigned to
        adRows: { name: '', email: '' }     // who the DY, social and display row is assigned to
    };

    const text = value => (typeof value === 'string' ? value.trim() : '');
    const list = value => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
    const contact = value => ({ name: text(value?.name), email: text(value?.email) });

    // Fills gaps and drops anything unexpected, so a bad import can't break the features
    function normalize(value) {
        const v = value && typeof value === 'object' ? value : {};
        const jobs = Array.isArray(v.pinnedJobs) ? v.pinnedJobs : [];
        return {
            name: text(v.name),
            email: text(v.email),
            userNumber: String(v.userNumber ?? '').replace(/\D/g, ''),
            myTasks: list(v.myTasks),
            sharedTasks: Array.isArray(v.sharedTasks) ? list(v.sharedTasks) : [...DEFAULTS.sharedTasks],
            pinnedJobs: jobs.map(job => ({ code: text(job?.code).toUpperCase(), note: text(job?.note) }))
                .filter(job => /^[A-Z0-9]+$/.test(job.code)),
            confirmArchive: v.confirmArchive !== false,
            emailRows: contact(v.emailRows),
            adRows: contact(v.adRows)
        };
    }

    const load = async () => normalize((await chrome.storage.sync.get(KEY))[KEY]);
    const save = settings => chrome.storage.sync.set({ [KEY]: normalize(settings) });

    // Calls onChange(settings) now and whenever they are edited
    function watch(onChange) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'sync' && KEY in changes) onChange(normalize(changes[KEY].newValue));
        });
        load().then(onChange);
    }

    globalThis.LythoToolkitSettings = { KEY, DEFAULTS, normalize, load, save, watch };
})();
