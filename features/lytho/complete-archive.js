// complete-archive.js
// Checks off a project's tasks, marks it Completed and archives it, by clicking
// Lytho's own controls. Every step waits until Lytho shows the result. If one
// doesn't work, it stops there, so an unfinished project is never archived.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, button, sleep, waitFor, openDialog } = toolkit.page;

    const STATUS = 'button[data-testid="project-details-project-status"]';
    const MENU = 'button[data-testid="project-details-ellipsis-menu"]';
    const ARCHIVE = '[data-testid="project-details-project-menu-archive"], [data-tracking="project-details-project-menu-archive"]';
    const UNARCHIVE = '[data-tracking="project-bar-unarchive"]'; // in the bar on archived projects
    const REQUEST_FORM_BUTTON = 'button[form="request-complete-form"]';

    const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18v5H3zM5 9v11h14V9M9 14.5l2 2 4-4"/></svg>';

    let confirmFirst = true;
    LythoToolkitSettings.watch(settings => { confirmFirst = settings.confirmArchive; });

    const isArchived = () => Boolean(document.querySelector(UNARCHIVE));
    const isCompleted = () => /(^|[^a-z])completed\b/i.test(document.querySelector(STATUS)?.textContent || '');

    // Tasks that can be checked off. Blocked tasks and proofs in review can't be.
    const openTasks = () => [...document.querySelectorAll('label[data-testid="task-chircle"]')].filter(label => {
        const box = label.querySelector('input[type="checkbox"]');
        return box && !box.checked && !box.disabled && !label.classList.contains('mds-c-toggle--locked');
    });

    const lythoDialog = () => [...document.querySelectorAll('[role=dialog]')]
        .find(d => !d.closest('.lyt-overlay') && d.getClientRects().length) || null;

    // The reason a step stopped. Shown to the person, so it isn't logged as an error.
    class Stopped extends Error {}

    // Lytho asks to complete the request that a project or task came from. Completing
    // the project includes that, so confirm it.
    function completeRequest() {
        const submit = document.querySelector(REQUEST_FORM_BUTTON);
        if (submit && !submit.disabled && !submit.dataset.lytClicked) {
            submit.dataset.lytClicked = 'true';
            submit.click();
        }
    }

    const asksForSomething = action =>
        `${action} Lytho is asking for something. Close this message, answer it, then try again.`;

    /* ---------- Steps ---------- */

    async function showOverview() {
        const found = document.querySelector('[data-testid="project-details-overview-tab"]');
        const tab = found?.closest('[role=tab]') || found?.querySelector('[role=tab]') || found;
        if (!tab || tab.getAttribute('aria-selected') === 'true') return;
        tab.click();
        await waitFor(() => document.querySelector('label[data-testid="task-chircle"]'), 3000);
    }

    async function checkTasks(check, progress) {
        await showOverview();
        let done = 0;
        // Finishing a task can unblock others, so look again after each one
        for (let left = openTasks().length * 3 + 30; openTasks().length; left--) {
            check();
            if (!left) throw new Stopped('Some tasks keep reopening. Check them in Lytho, then try again.');
            const task = openTasks()[0];
            progress(`${done} done, ${openTasks().length} to go`);
            task.querySelector('input').click();
            const worked = await waitFor(() => {
                completeRequest();
                return !task.isConnected || task.querySelector('input')?.checked;
            }, 10000);
            if (!worked) {
                throw new Stopped(lythoDialog() ? asksForSomething('A task wasn\'t checked off.')
                    : 'Lytho didn\'t check off a task. Nothing was archived.');
            }
            done++;
            if (!openTasks().length) await sleep(800); // time for Lytho to undo a change it couldn't save
        }
        return done ? `${done} checked off` : 'None open';
    }

    async function complete() {
        if (isCompleted()) return 'Already completed';
        const status = document.querySelector(STATUS);
        if (!status || status.disabled) throw new Stopped('Can\'t change the project status. You may not have permission.');
        status.click();
        const options = () => [...document.querySelectorAll('.mds-c-menu__action')]
            .filter(option => option.getAttribute('aria-disabled') !== 'true');
        const option = await waitFor(() => options().find(o => /^\s*completed\s*$/i.test(o.textContent)) ||
            options().find(o => /(^|[^a-z])completed\b/i.test(o.textContent)), 3000);
        if (!option) {
            if (status.getAttribute('aria-expanded') === 'true') status.click();
            throw new Stopped('Lytho doesn\'t offer Completed for this project. It may have unfinished tasks or an open change request.');
        }
        option.click();

        let hasOpenWork = false;
        const worked = await waitFor(() => {
            completeRequest();
            hasOpenWork = [...lythoDialog()?.querySelectorAll('button') || []].some(b => /^\s*complete project\s*$/i.test(b.textContent));
            return hasOpenWork || isCompleted();
        }, 15000);
        if (hasOpenWork) {
            throw new Stopped('Lytho says some tasks or proofs are still open, such as blocked tasks or proofs in review. ' +
                'Close this message, then finish them or click Complete Project in Lytho.');
        }
        if (!worked) throw new Stopped(lythoDialog() ? asksForSomething('The project wasn\'t completed.') : 'Lytho didn\'t change the status. Nothing was archived.');
        await sleep(800);
        if (!isCompleted()) throw new Stopped('Lytho changed the status back. Nothing was archived.');
        return 'Completed';
    }

    async function archive() {
        const menu = document.querySelector(MENU);
        if (!menu) throw new Stopped('The project menu wasn\'t found, so the project is completed but not archived.');
        if (!document.querySelector(ARCHIVE)) menu.click();
        const item = await waitFor(() => document.querySelector(ARCHIVE), 3000);
        if (!item) throw new Stopped('The menu has no Archive option, so the project is completed but not archived.');
        item.click();
        if (!await waitFor(isArchived, 15000)) {
            throw new Stopped('Lytho hasn\'t confirmed the archiving. Refresh the page to check.');
        }
        return 'Archived';
    }

    /* ---------- Dialog ---------- */

    function open() {
        const project = document.title.replace(/\s*\|\s*Lytho.*$/i, '').trim();
        const path = location.pathname;
        const dialog = openDialog({ title: 'Complete & archive' });
        dialog.body.append(el('p', {}, el('b', {}, project)));

        const steps = [['Check off open tasks', checkTasks], ['Mark the project as Completed', complete], ['Archive the project', archive]]
            .map(([label, run]) => {
                const detail = el('span', { className: 'lyt-step-detail' });
                return { run, detail, row: el('li', { data: { state: '' } }, el('span', {}, label), detail) };
            });
        dialog.body.append(el('ol', { className: 'lyt-steps' }, ...steps.map(step => step.row)));

        let stopRequested = false;
        const close = button('Cancel', () => dialog.close());

        async function run() {
            const start = Date.now();
            stopRequested = false;
            dialog.setLocked(true);
            dialog.setMessage('');
            const stop = button('Stop', () => {
                stopRequested = true;
                stop.disabled = true;
                dialog.setMessage('Stopping after this step…');
            });
            dialog.footer.replaceChildren(stop);
            const check = () => {
                if (stopRequested) throw new Stopped('Stopped. Steps already done were kept.');
                if (location.pathname.split('/')[2] !== path.split('/')[2]) throw new Stopped('Stopped, because another page was opened.');
            };
            let current = null;
            try {
                for (current of steps) {
                    check();
                    current.row.dataset.state = 'busy';
                    current.detail.textContent = 'Working…';
                    current.detail.textContent = await current.run(check, text => { current.detail.textContent = text; });
                    current.row.dataset.state = 'done';
                }
                dialog.setMessage('Done. The project is completed and archived.', 'ok');
                toolkit.log('info', 'completeArchive', `Finished in ${Math.round((Date.now() - start) / 1000)} s`);
            } catch (error) {
                if (current.row.dataset.state === 'busy') {
                    current.row.dataset.state = 'failed';
                    current.detail.textContent = 'Not done';
                }
                const expected = error instanceof Stopped;
                dialog.setMessage(expected ? error.message : 'Something went wrong. Check the project in Lytho.', 'error');
                toolkit.log(expected ? 'warn' : 'error', 'completeArchive', expected ? error.message : 'Failed', expected ? undefined : error);
            }
            dialog.setLocked(false);
            close.textContent = 'Close';
            dialog.footer.replaceChildren(close);
            close.focus();
        }

        if (!confirmFirst) {
            run();
            return;
        }
        dialog.setMessage('To undo this later, unarchive the project and reopen its tasks in Lytho.');
        const go = button('Complete & archive', run, true);
        dialog.footer.append(close, go);
        go.focus();
    }

    toolkit.addProjectButton({
        feature: 'completeArchive',
        label: 'Complete & archive',
        title: 'Check off the tasks, complete this project and archive it',
        icon: ICON,
        isVisible: () => !isArchived(),
        onClick: open
    });
})();
