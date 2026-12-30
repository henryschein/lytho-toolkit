// request.js
// Reads a Lytho multi-channel request that was pasted as text: the Overview and
// Request Details, where each value is on the line before its label.
(() => {
    const { pad, parseDateParts: parseLooseDate, emailFromName } = globalThis.LythoToolkitTracker;

    const CONFIG = {
        locales: { 'united states': 'en-us', usa: 'en-us', us: 'en-us', canada: 'en-ca' },
        // Division code in the job number (26DS…) -> part of the web address
        divisions: { DS: 'dental', MS: 'medical', ZS: 'zahn' },
        // Default sizes, which can be changed in the importer before applying
        sizes: {
            social: 'Meta (FB & IG) 1080 x 1920 (3 versions)',
            display: '160x600, 300x250, 300x600, 320x50, 600x315, 600x500, 600x600, 728x90, 970x250'
        },
        // "Which assets…" entries -> channels
        assetMatchers: {
            dy: /dynamic yield|web ads?\b/i,
            web: /web ?page|landing page/i,
            email: /e-?mail/i,
            social: /social/i,
            display: /display|programmatic|banner/i
        }
    };

    const ym = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}`;

    // Lytho omits years. Anchor on the due date (billing year) and roll dates
    // that land >6 months before it into the next year (Dec → Jan campaigns).
    function resolveDate(p, anchor) {
        if (!p) return null;
        if (p.y) return new Date(p.y, p.m, p.d);
        let d = new Date(anchor.getFullYear(), p.m, p.d);
        if (d - anchor < -183 * 864e5) d = new Date(anchor.getFullYear() + 1, p.m, p.d);
        return d;
    }

    // YYYYMM of the month holding most campaign days; ties go to the start month.
    function campaignYYYYMM(start, end) {
        if (!start) return '';
        if (!end || end < start) return ym(start);
        const counts = new Map();
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) counts.set(ym(d), (counts.get(ym(d)) || 0) + 1);
        let best = ym(start), bestCount = counts.get(best);
        for (const [k, c] of counts) if (c > bestCount) { best = k; bestCount = c; }
        return best;
    }

    function slugify(name) {
        return name
            .replace(/\s+-\s+[A-Z]{2,5}\s*$/, '')       // trailing " - AAC" initials
            .replace(/\b(19|20)\d{2}\b/g, '')            // years
            .toLowerCase()
            .replace(/&/g, ' and ')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }

    // Lytho parser (values appear on the line BEFORE their label)
    function parseLytho(raw) {
        const lines = raw.split(/\r?\n/).map((l) => l.replace(/\u00a0/g, ' ').replace(/^[*•\-\s]+/, '').trim()).filter(Boolean);
        const idxOf = (re, from = 0) => { for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return i; return -1; };
        const before = (re) => { const i = idxOf(re); return i > 0 ? lines[i - 1] : ''; };
        const allBefore = (re) => lines.map((l, i) => (re.test(l) && i > 0 ? lines[i - 1] : null)).filter((v) => v != null);

        const jobName = lines.find((l) => /^\d{2}[A-Za-z]+\d+_/.test(l)) || lines[0] || '';
        const fileName = jobName.includes('_') ? jobName.slice(jobName.indexOf('_') + 1).trim() : jobName;

        let requester = '';
        const rIdx = idxOf(/^Requester Name$/i);
        if (rIdx >= 0 && lines[rIdx + 1]) requester = lines[rIdx + 1];
        if (!requester) requester = before(/^Your Name Here:?$/i);

        const billingYear = +before(/^Billing Year$/i) || new Date().getFullYear();
        const dueP = parseLooseDate(before(/^Due Date$/i));
        const anchor = dueP ? new Date(dueP.y || billingYear, dueP.m, dueP.d) : new Date(billingYear, new Date().getMonth(), 1);
        const due = dueP ? anchor : null;
        const start = resolveDate(parseLooseDate(before(/^Promo Start Date$/i)), anchor);
        const end = resolveDate(parseLooseDate(before(/^End Date$/i)), anchor);

        const assetsLine = before(/^Which assets will be requested/i);
        const assetList = assetsLine.split(',').map((s) => s.trim()).filter(Boolean);
        const channels = { web: false, dy: false, email: false, social: false, display: false };
        let webType = 'NEW';
        for (const a of assetList) {
            for (const [k, re] of Object.entries(CONFIG.assetMatchers)) {
                if (!re.test(a)) continue;
                if (k === 'display' && CONFIG.assetMatchers.dy.test(a)) continue;
                channels[k] = true;
                if (k === 'web') webType = /new/i.test(a) ? 'NEW' : 'UPDATE';
            }
        }

        const emailDates = allBefore(/^Expected Email Deployment Date$/i).map((s) => resolveDate(parseLooseDate(s), anchor));
        const emailCount = +before(/^Number of E-?Mails$/i) || emailDates.length;
        const emailPlatform = (before(/^E-?mail Platform/i).split(',')[0] || 'Marketo').trim();

        const ssLine = before(/^Add Smartsheet URL here/i);
        const dySheetUrl = /^https?:\/\/app\.smartsheet\.com\/\S+$/.test(ssLine) ? ssLine : '';

        // If a Lytho job URL happens to be in the pasted text, pre-fill it
        const lythoUrl = (raw.match(/https?:\/\/[^\s"'<>]*lytho[^\s"'<>]*/i) || [''])[0];

        const country = before(/^Website for this project\??$/i).toLowerCase();
        const locale = CONFIG.locales[country] || 'en-us';
        // Division comes from the job number code (DS/MS/ZS); falls back to Lytho's "Division" field, then dental
        const divCode = (jobName.match(/^\d{2}([A-Za-z]{2})/) || [])[1];
        const division = (CONFIG.divisions[(divCode || '').toUpperCase()] || before(/^Division$/i) || 'dental')
            .toLowerCase().replace(/[^a-z0-9]+/g, '-');

        const yyyymm = campaignYYYYMM(start || due, end);
        const slug = slugify(fileName);

        return {
            jobName, fileName, requester, requesterEmail: emailFromName(requester),
            due, start, end, billingYear,
            promo: before(/^Promo Code:?$/i),
            channels, webType,
            emailCount, emailDates, emailPlatform,
            numAds: +before(/^Number of Ads$/i) || null,
            dySheetUrl, lythoUrl,
            socialSizes: CONFIG.sizes.social, displaySizes: CONFIG.sizes.display,
            locale, division, yyyymm, slug,
            get path() { return `/${this.locale}/campaign/${this.division}/${this.yyyymm}-${this.slug}`; },
        };
    }

    globalThis.LythoToolkitRequest = { parseLytho, campaignYYYYMM, slugify };
})();
