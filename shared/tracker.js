// tracker.js
// The layout of a row in the Smartsheet project tracker, plus the names and dates
// that go in it. Used by Copy for Smartsheet and the campaign importer.
(() => {
    const EMAIL_DOMAIN = 'henryschein.com';

    const TRACKER = {
        // Left to right, starting at "Assigned". Pasting fills hidden columns too, so
        // every column must be listed. Unknown keys paste blank.
        columns: ['assigned', 'rush', 'aniStatic', 'desc', 'recd', 'mktg', 'live', 'lytho', 'status', 'client', 'sched', 'type', 'loe'],
        status: 'Red',
        sched: 'Scheduled',
        defaultLoe: '3 - Moderate',
        loeOptions: ['1 - Very Light', '2 - Light', '3 - Moderate', '4 - Heavy', '5 - Very Heavy']
    };

    const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const pad = n => String(n).padStart(2, '0');
    const mmddyy = d => (d ? `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${String(d.getFullYear()).slice(-2)}` : '');

    // "Jan 25, 2027", "1/25/27" or "2027-01-25" -> { y, m, d }. y is null when the
    // text has no year. Returns null when it isn't a date.
    function parseDateParts(value) {
        const s = String(value ?? '').replace(/\s+/g, ' ').trim();
        let m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?(?!\d)/);
        let parts = null;
        if (m && MONTHS.includes(m[1].toLowerCase())) {
            parts = { m: MONTHS.indexOf(m[1].toLowerCase()), d: +m[2], y: m[3] ? +m[3] : null };
        } else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/))) {
            parts = { m: +m[1] - 1, d: +m[2], y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null };
        } else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?!\d)/))) {
            parts = { m: +m[2] - 1, d: +m[3], y: +m[1] };
        }
        if (!parts) return null;
        // Reject 2/31 and 13/1, which JavaScript would roll into another month
        const check = new Date(parts.y ?? 2024, parts.m, parts.d);
        return check.getMonth() === parts.m && check.getDate() === parts.d ? parts : null;
    }

    // "Jane Doe" or "Doe, Jane" -> jane.doe@ the company domain. Handles accents,
    // apostrophes and middle names (first and last word only).
    function emailFromName(name) {
        let n = String(name ?? '').trim();
        if (n.includes(',')) {
            const [last, first] = n.split(',').map(s => s.trim());
            n = `${first || ''} ${last || ''}`;
        }
        const parts = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
            .replace(/[^a-z\s-]/g, '').split(/\s+/).filter(Boolean);
        if (!parts.length) return '';
        const user = parts.length === 1 ? parts[0] : `${parts[0]}.${parts[parts.length - 1]}`;
        return `${user}@${EMAIL_DOMAIN}`;
    }

    // "Name <address>", which Smartsheet turns into a contact
    function contactText({ name, email } = {}) {
        if (!name) return email || '';
        return `${name} <${email || emailFromName(name)}>`;
    }

    const rowText = row => TRACKER.columns
        .map(key => (typeof row[key] === 'string' ? row[key] : '').replace(/[\t\r\n]+/g, ' ')).join('\t');

    globalThis.LythoToolkitTracker = { TRACKER, pad, mmddyy, parseDateParts, emailFromName, contactText, rowText };
})();
