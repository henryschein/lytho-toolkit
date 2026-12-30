// page.js
// What the features add to a page: messages, dialogs and the clipboard. The look
// is in page.css.
(() => {
    const toolkit = globalThis.LythoToolkit;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    // Runs find() until it returns something, or gives up and returns null
    async function waitFor(find, timeout = 4000, every = 50) {
        const end = Date.now() + timeout;
        for (;;) {
            const found = find();
            if (found) return found;
            if (Date.now() >= end) return null;
            await sleep(every);
        }
    }

    // el('button', { className: 'x', onclick }, 'Text', child…). null children are skipped.
    function el(tag, props = {}, ...children) {
        const element = document.createElement(tag);
        for (const [key, value] of Object.entries(props)) {
            if (key === 'data') Object.assign(element.dataset, value);
            else if (key in element) element[key] = value;
            else element.setAttribute(key, value);
        }
        element.append(...children.filter(child => child !== null && child !== undefined));
        return element;
    }

    const button = (text, onclick, primary = false) =>
        el('button', { type: 'button', className: `lyt-btn${primary ? ' lyt-btn-primary' : ''}`, onclick }, text);

    // A link only when it is a web address
    const link = (text, href) => (/^https?:\/\//i.test(href || '')
        ? el('a', { href, target: '_blank', rel: 'noopener' }, text) : text);

    let toastElement = null;
    let toastTimer = null;
    // hideAfter 0 keeps the message until the next one
    function toast(text, hideAfter = 3500) {
        toastElement ??= el('div', { className: 'lyt-toast', role: 'status' });
        toastElement.textContent = text;
        if (!toastElement.isConnected) document.body.append(toastElement);
        clearTimeout(toastTimer);
        if (hideAfter) toastTimer = setTimeout(() => toastElement.remove(), hideAfter);
    }

    // Smartsheet's grid listens for keys on the whole window and would swallow
    // Backspace and paste in our dialogs. On Smartsheet this file starts first, so
    // these run before its own. Typing still works: only the website doesn't hear it.
    const keyHandlers = new WeakMap(); // dialog overlay -> what to do on keydown
    for (const type of ['keydown', 'keypress', 'keyup', 'paste', 'cut']) {
        window.addEventListener(type, event => {
            const overlay = event.composedPath()[0]?.closest?.('.lyt-overlay');
            if (!overlay) return;
            event.stopImmediatePropagation();
            if (type === 'keydown') keyHandlers.get(overlay)?.(event);
        }, true);
    }

    // Opens a dialog. Returns { body, footer, close, setLocked, setMessage }.
    // While locked, Escape and clicks outside don't close it.
    function openDialog({ title, wide = false, onClose }) {
        const previousFocus = document.activeElement;
        let locked = false;
        const body = el('div', { className: 'lyt-dialog-body' });
        const message = el('p', { className: 'lyt-message', role: 'status' });
        const footer = el('div', { className: 'lyt-dialog-footer' });
        const heading = el('h2', {}, title);
        const box = el('div', { className: `lyt-dialog${wide ? ' lyt-wide' : ''}`, role: 'dialog', tabIndex: -1,
            'aria-modal': 'true', 'aria-label': title }, heading, body, message, footer);
        const overlay = el('div', { className: 'lyt-overlay' }, box);

        function close() {
            if (!overlay.isConnected) return;
            overlay.remove();
            previousFocus?.focus?.();
            onClose?.();
        }
        overlay.addEventListener('mousedown', event => {
            if (event.target === overlay && !locked) close();
        });
        keyHandlers.set(overlay, event => {
            if (event.key === 'Escape' && !locked) close();
            if (event.key !== 'Tab') return;
            const stops = [...box.querySelectorAll('button, input, select, textarea, a[href], [contenteditable=true]')]
                .filter(stop => !stop.disabled && !stop.closest('[inert]') && stop.offsetParent !== null);
            const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
            if (!stops.length || document.activeElement === edge || document.activeElement === box) {
                event.preventDefault();
                (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
            }
        });
        document.body.append(overlay);
        box.focus();
        return {
            box, body, footer, close,
            isOpen: () => overlay.isConnected,
            setLocked: value => { locked = value; },
            // kind: '', 'ok', 'warn' or 'error'
            setMessage: (text, kind = '') => {
                message.textContent = text;
                message.dataset.kind = kind;
            }
        };
    }

    /* ---------- Clipboard ---------- */

    // Set while the fallback below runs. The capture listener keeps the website's
    // own copy handler, such as Smartsheet's, from replacing the text.
    let copying = null;
    window.addEventListener('copy', event => {
        if (!copying) {
            if (event.composedPath()[0]?.closest?.('.lyt-overlay')) event.stopImmediatePropagation();
            return;
        }
        event.clipboardData.setData('text/plain', copying.text);
        if (copying.html) event.clipboardData.setData('text/html', copying.html);
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);

    // Pass html as well to keep formatting. Returns whether it worked.
    async function copy(text, html) {
        try {
            if (html) {
                await navigator.clipboard.write([new ClipboardItem({
                    'text/html': new Blob([html], { type: 'text/html' }),
                    'text/plain': new Blob([text], { type: 'text/plain' })
                })]);
            } else {
                await navigator.clipboard.writeText(text);
            }
            return true;
        } catch {
            copying = { text, html };
            try {
                return document.execCommand('copy');
            } finally {
                copying = null;
            }
        }
    }

    const openSettings = section => {
        if (toolkit.isConnected()) chrome.runtime.sendMessage({ type: 'openSettings', section });
        else toast('The toolkit was updated. Refresh this page.');
    };

    // Runs callback soon after the page changes, at most once per delay. Stops for
    // good when the toolkit has been updated, after calling onDisconnect.
    function watchPage(callback, { delay = 150, onDisconnect, ...options } = {}) {
        let timer = null;
        const run = () => {
            timer = null;
            if (!toolkit.isConnected()) {
                observer.disconnect();
                onDisconnect?.();
                return;
            }
            try {
                callback();
            } catch (error) {
                toolkit.log('error', 'page', 'Page update failed', error);
            }
        };
        const schedule = () => { timer ??= setTimeout(run, delay); };
        const observer = new MutationObserver(schedule);
        observer.observe(document.documentElement, { childList: true, subtree: true, ...options });
        schedule();
        return schedule;
    }

    // The old Tampermonkey scripts do the same things, so the popup warns about them
    function noteUserscripts() {
        if (!toolkit.isConnected()) return;
        const found = Boolean(document.querySelector('#hsmj-panel, .ssc-btn, #lyss-pills'));
        const key = `userscriptsOn.${location.host.endsWith('smartsheet.com') ? 'smartsheet' : 'lytho'}`;
        chrome.storage.local.get(key, result => {
            if (Boolean(result[key]) !== found) chrome.storage.local.set({ [key]: found });
        });
    }
    setTimeout(noteUserscripts, 6000);

    Object.assign(toolkit, { page: { sleep, waitFor, el, button, link, toast, openDialog, copy, openSettings, watchPage } });
})();
