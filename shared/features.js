// features.js
// The list of features that can be switched on and off. The popup builds one
// checkbox per entry, and each content script calls watchFeature() to follow
// its own setting. Loaded before the feature script (see manifest.json).
(() => {
    if (globalThis.LythoToolkit) return;

    // key:     storage key. Never rename one: users would lose their setting.
    // group:   heading in the popup. Keep features of a group together.
    // needs:   key of another feature this one depends on (optional).
    // setup:   link to a section of the options page (optional).
    // default: true unless stated.
    const FEATURES = [
        { group: 'Projects', key: 'copyForSmartsheet', title: 'Copy for Smartsheet',
          description: 'Copies a project as a row for the Smartsheet tracker',
          setup: { text: 'Set your name', section: 'you' } },
        { group: 'Projects', key: 'completeArchive', title: 'Complete & archive',
          description: 'Checks off the tasks, completes the project and archives it' },
        { group: 'Projects', key: 'openSelected', title: 'Open selected projects',
          description: 'Opens the projects you select in a list in new tabs' },

        { group: 'Timesheet', key: 'myJobs', title: 'My jobs',
          description: 'Shows only the jobs you own or work on',
          setup: { text: 'Choose my jobs', section: 'jobs' } },
        { group: 'Timesheet', key: 'showAllRows', title: 'Load every job',
          description: 'No more clicking Show Remaining. Refresh Lytho after changing' },
        { group: 'Timesheet', key: 'quickTime', title: 'Quick time entry', default: false,
          description: 'Click a cell, type hours such as 1.5 and press Enter' },

        { group: 'Smartsheet', key: 'campaignImporter', title: 'Campaign importer',
          description: 'Fills in a campaign sheet from a Lytho request',
          setup: { text: 'Add your API token', section: 'smartsheet' } },
        { group: 'Smartsheet', key: 'trackerLinks', title: 'Link tracker rows', needs: 'campaignImporter',
          description: 'Adds the job and Lytho links after you paste tracker rows' },
        { group: 'Smartsheet', key: 'teamsMessage', title: 'Teams message', needs: 'campaignImporter',
          description: 'Writes the new campaign message for Teams' }
    ];

    const defaults = Object.fromEntries(FEATURES.map(f => [f.key, f.default ?? true]));

    // Calls onChange(enabled) once with the saved setting, then on every change.
    // A feature is also off while the feature it needs is off.
    function watchFeature(key, onChange) {
        if (!(key in defaults)) throw new Error(`Unknown feature: ${key}`);
        const { needs } = FEATURES.find(f => f.key === key);
        const keys = [key, needs].filter(Boolean);
        const values = Object.fromEntries(keys.map(k => [k, defaults[k]]));
        const isOn = () => keys.every(k => values[k]);

        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'sync' || !keys.some(k => k in changes)) return;
            const before = isOn();
            keys.filter(k => k in changes).forEach(k => { values[k] = changes[k].newValue ?? defaults[k]; });
            if (isOn() !== before) onChange(isOn());
        });
        chrome.storage.sync.get(values, result => {
            Object.assign(values, result);
            onChange(isOn());
        });
    }

    globalThis.LythoToolkit = { FEATURES, defaults, watchFeature };
})();
