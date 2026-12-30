// job-rules.js
// Decides which timesheet jobs are a person's own. Used by my-jobs.js.
(() => {
    // Capitals, extra spaces and the kind of dash don't matter
    const norm = text => String(text ?? '').toLowerCase().replace(/\s*[-–—]\s*/g, ' - ').replace(/\s+/g, ' ').trim();

    // fields: the project's custom fields, as JSON text from Lytho
    function ownsProject(fields, name) {
        if (!name) return false;
        let list = [];
        try { list = JSON.parse(fields); } catch { /* no custom fields */ }
        const owner = Array.isArray(list) && list.find(field => field?.ColumnName === 'Project Owner');
        return Boolean(owner) && norm(owner.ColumnValue).includes(norm(name));
    }

    // Prepares the settings for getTaskReason()
    function getTaskRules({ name, myTasks, sharedTasks, userNumber }) {
        const first = name.split(/\s+/)[0];
        const mine = myTasks.length ? myTasks : first ? [`Production - ${first}`] : [];
        return { mine: mine.map(norm), shared: sharedTasks.map(norm), user: Number(userNumber) || 0 };
    }

    // The task's name when it makes the job mine, or ''
    function getTaskReason(task, { mine, shared, user }) {
        const name = norm(task.name);
        const isMine = mine.some(m => name === m || (name.startsWith(m) && !/[\p{L}\p{N}]/u.test(name[m.length])));
        const isShared = Boolean(user) && shared.includes(name) && task.users.includes(user);
        return isMine || isShared ? task.name.trim() : '';
    }

    // text: the job's name on the timesheet, which contains its code
    const isPinned = (text, jobs) =>
        jobs.some(({ code }) => new RegExp(`(?:^|[^a-z0-9])${code}(?![a-z0-9])`, 'i').test(text));

    globalThis.LythoToolkitJobs = { ownsProject, getTaskRules, getTaskReason, isPinned };
})();
