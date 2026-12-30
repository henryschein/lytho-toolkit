// quick-time.js
// Click a timesheet cell, type hours such as 1.5 and press Enter. Fills in
// Lytho's own Add Time window behind the scenes. Alt+click works as before.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const { el, sleep, waitFor, toast } = toolkit.page;

    const CELL = 'button:has(.mds-c-button__TimesheetLabel)';
    const FORM = 'user-work-item-time-log-create-work-details-add-section';
    const INVISIBLE = 'lyt-invisible';

    let enabled = false;
    let ownClick = false; // lets our own clicks through
    let busy = false;
    toolkit.watchFeature('quickTime', value => { enabled = value; });

    // Hours as typed -> minutes, or 0 when it isn't a time up to 24 hours
    function toMinutes(text) {
        if (!/^(\d{1,2}(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return 0;
        const minutes = Math.round(Number(text) * 60);
        return minutes <= 24 * 60 ? minutes : 0;
    }

    function click(element) {
        ownClick = true;
        try { element.click(); } finally { ownClick = false; }
    }

    // Goes around React's own copy of the value, so it notices the change
    function setValue(input, value) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    document.addEventListener('click', event => {
        if (!enabled || ownClick || busy || event.altKey || !toolkit.isConnected()) return;
        if (!location.pathname.startsWith('/timesheets')) return;
        const cell = event.target.closest?.(CELL);
        if (!cell || cell.disabled) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        openEditor(cell);
    }, true);

    function openEditor(cell) {
        document.querySelectorAll('.lyt-time').forEach(input => input.remove());
        const { left, top, width, height } = cell.getBoundingClientRect();
        const input = el('input', { type: 'text', inputMode: 'decimal', placeholder: 'hrs', className: 'lyt-time',
            'aria-label': 'Hours to add' });
        Object.assign(input.style, {
            left: `${left}px`, top: `${top}px`, width: `${Math.max(width, 60)}px`, height: `${Math.max(height, 30)}px`
        });
        const close = () => {
            input.removeEventListener('blur', close); // removing it causes a blur too
            window.removeEventListener('scroll', close, true);
            input.remove();
        };
        input.addEventListener('keydown', event => {
            event.stopPropagation();
            if (event.key === 'Escape') {
                close();
                cell.focus();
            }
            if (event.key !== 'Enter') return;
            event.preventDefault();
            const minutes = toMinutes(input.value.trim());
            input.setAttribute('aria-invalid', String(!minutes));
            if (!minutes) return;
            close();
            addTime(cell, minutes);
        });
        input.addEventListener('blur', close);
        window.addEventListener('scroll', close, true); // it would no longer be over its cell
        document.body.append(input);
        input.focus();
    }

    async function addTime(cell, minutes) {
        busy = true;
        const hidden = new Set();
        // Hides the menu or window Lytho opened, but never the app itself
        const hide = element => {
            let root = element;
            while (root.parentElement && root.parentElement !== document.body) root = root.parentElement;
            if (root.contains(cell)) return;
            root.classList.add(INVISIBLE);
            hidden.add(root);
        };
        const showAll = () => hidden.forEach(root => root.classList.remove(INVISIBLE));
        const stop = message => {
            showAll();
            toast(message, 6000);
        };

        try {
            click(cell);
            const add = await waitFor(() => [...document.querySelectorAll('[role=menuitem]')]
                .find(item => item.textContent.trim() === 'Add Time'));
            if (!add) return stop('Lytho has no Add Time option for this cell.');
            hide(add);
            click(add);

            const hoursInput = await waitFor(() => document.getElementById(`${FORM}-hours`));
            if (!hoursInput) return stop('Lytho\'s Add Time window didn\'t open.');
            const dialog = hoursInput.closest('[role=dialog]') || hoursInput.closest('form') || document;
            if (dialog !== document) hide(dialog);

            const minutesInput = document.getElementById(`${FORM}-minutes`);
            // Never save 1 hour when 1.5 was typed
            if (!minutesInput && minutes % 60) return stop('The minutes field wasn\'t found. Finish in Lytho\'s window.');
            setValue(hoursInput, Math.floor(minutes / 60));
            if (minutesInput) setValue(minutesInput, minutes % 60);
            await sleep(100);

            const submit = [...dialog.querySelectorAll('button[type=submit]')]
                .find(b => b.textContent.trim() === 'Add Time Entry');
            if (!submit || submit.disabled) return stop('Couldn\'t save. Finish in Lytho\'s window.');
            click(submit);

            if (!await waitFor(() => !document.getElementById(`${FORM}-hours`), 8000)) {
                return stop('The time wasn\'t saved yet. Check Lytho\'s window.');
            }
            toast(`Added ${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`);
        } catch (error) {
            toolkit.log('error', 'quickTime', 'Adding time failed', error);
            stop('Something went wrong. Check whether the time was added.');
        } finally {
            setTimeout(showAll, 300);
            busy = false;
        }
    }
})();
