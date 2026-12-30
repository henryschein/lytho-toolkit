// plan.js
// Compares a campaign sheet with a Lytho request and lists the changes to make.
// Nothing is changed here: importer.js shows the plan first, then applies it.
(() => {
    const { pad } = globalThis.LythoToolkitTracker;

    // Change this if the layout of the campaign sheet changes
    const CONFIG = {
        // Date column -> which date goes in it: 'created' (when the sheet was made), 'due', 'start', 'end' or null
        dateColumns: { '1st to SCS': 'created', '1st to Mktg': 'due', 'Live Date': 'start' },
        cols: { col1: 'Column1', item: 'Item', promo: 'Promo Code', client: 'Client', finalUrl: 'FINAL URL' },
        // Cells to fill in wherever they are, such as "Lytho: {Lytho Link}" and "Campaign runs 12/27/26 - 1/30/27"
        lythoCell: /^\s*Lytho\s*:/i,
        campaignRunsCell: /^\s*Campaign runs\b/i,
        // Section header rows, by their text in Column1
        sections: {
            channels: /^landing pages/i,
            dy: /^web ads|dynamic yield/i,
            figma: /^figma\b/i,
            email: /^e-?mails?$/i,
            social: /^social\b/i,
            display: /^display\b/i,
            assets: /^project assets/i
        },
        // Rows in "Landing Pages / Channels", by their Item text
        channelRows: {
            web: /^landing pages?\b/i,
            dy: /^(dy|dynamic yield)\b/i,
            email: /^e-?mails?\b/i,
            social: /^social\b/i,
            display: /^display\b/i
        },
        sheetNameMax: 50
    };

    const iso = d => d && `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const mmdd = d => d && `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
    const mdyy = d => d && `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(-2)}`;

    const PATH_RE = /\/[a-z]{2}-[a-z]{2}\/campaign\/[a-z0-9-]+\/\d{6}-[a-z0-9-]+/gi;

    function buildPlan(sheet, d) {
        const log = [];
        const byTitle = (t) => sheet.columns.find((c) => c.title.trim().toLowerCase() === t.toLowerCase());
        const C1 = byTitle(CONFIG.cols.col1) || sheet.columns[0];
        const ITEM = byTitle(CONFIG.cols.item) || sheet.columns.find((c) => c.primary);
        const PROMO = byTitle(CONFIG.cols.promo);
        const CLIENT = byTitle(CONFIG.cols.client);
        const FINAL = byTitle(CONFIG.cols.finalUrl);
        const rows = sheet.rows;
        const cellOf = (row, col) => col && row.cells.find((x) => x.columnId === col.id);
        const txt = (row, col) => { const c = cellOf(row, col); return c && c.value != null ? String(c.value) : ''; };
        const editable = (row, col) => { const c = cellOf(row, col); return !(c && (c.formula || c.linkInFromCell)) && !col.systemColumnType; };
        // Plain text, no hyperlink. "\n" = Ctrl+Enter line break inside the cell; the browser auto-links the URL.
        const plain = (value) => ({ value, hyperlink: null });

        const updates = new Map(); // rowId -> Map(colId -> cell)
        const set = (row, col, cell) => {
            if (!col || !editable(row, col)) return;
            if (!updates.has(row.id)) updates.set(row.id, new Map());
            updates.get(row.id).set(col.id, { columnId: col.id, ...cell });
        };
        const deletes = new Set();
        const del = (rs, why) => { if (!rs.length) return; rs.forEach((r) => deletes.add(r.id)); log.push(`🗑 Delete rows ${rs[0].rowNumber}–${rs[rs.length - 1].rowNumber} (${why})`); };

        // 1. Old campaign path → new path, everywhere (text + hyperlinks, incl. UTM params)
        const freq = new Map();
        for (const r of rows) for (const c of r.cells) {
            for (const s of [c.value, c.hyperlink && c.hyperlink.url]) {
                if (typeof s === 'string') (s.match(PATH_RE) || []).forEach((p) => freq.set(p, (freq.get(p) || 0) + 1));
            }
        }
        const oldPath = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0];
        const newPath = d.path;
        if (oldPath && oldPath !== newPath) {
            const oldTok = oldPath.split('/').pop(), newTok = newPath.split('/').pop();
            const swap = (s) => s.split(oldPath).join(newPath).split(oldTok).join(newTok);
            let n = 0;
            for (const r of rows) for (const c of r.cells) {
                const col = sheet.columns.find((k) => k.id === c.columnId);
                if (!col || col.type !== 'TEXT_NUMBER') continue;
                const v = typeof c.value === 'string' ? c.value : null;
                const u = c.hyperlink && c.hyperlink.url;
                if ((v && v.includes(oldTok)) || (u && u.includes(oldTok))) {
                    const cell = { value: v ? swap(v) : c.value };
                    if (u) cell.hyperlink = { url: swap(u) };
                    set(r, col, cell); n++;
                }
            }
            log.push(`🔗 URL ${oldPath} → ${newPath} (${n} cells)`);
        } else if (!oldPath) log.push('⚠ No existing campaign path found to replace');

        // 2. Job name in Column1, row 1
        if (rows[0] && txt(rows[0], C1) !== d.jobName) { set(rows[0], C1, { value: d.jobName }); log.push(`✏ Row 1 → ${d.jobName}`); }

        // 3. Sections (by Column1 header text)
        const headers = [];
        rows.forEach((r, i) => {
            const t = txt(r, C1).trim();
            for (const [k, re] of Object.entries(CONFIG.sections)) if (re.test(t)) { headers.push({ key: k, i }); break; }
        });
        const section = (key) => {
            const h = headers.findIndex((x) => x.key === key);
            if (h < 0) return null;
            const startI = headers[h].i, endI = h + 1 < headers.length ? headers[h + 1].i : rows.length;
            return { header: rows[startI], rows: rows.slice(startI, endI), body: rows.slice(startI + 1, endI) };
        };
        const want = d.channels;
        const dates = { due: d.due, start: d.start, end: d.end, created: sheet.createdAt ? new Date(sheet.createdAt) : new Date() };

        // 4. Landing Pages / Channels rows
        const ch = section('channels');
        if (ch) {
            for (const r of ch.body) {
                const item = txt(r, ITEM).trim();
                const key = Object.keys(CONFIG.channelRows).find((k) => CONFIG.channelRows[k].test(item));
                if (key && !want[key]) { del([r], `${item.split('\n')[0]} not requested`); continue; }
                if (key === 'web') set(r, ITEM, { value: `Landing Pages: ${d.webType}\n${newPath}` });
                if (key === 'email') set(r, ITEM, { value: `Emails (${d.emailCount})` });
                for (const [title, src] of Object.entries(CONFIG.dateColumns)) {
                    const col = byTitle(title);
                    if (src && col && txt(r, col) && dates[src]) set(r, col, { value: iso(dates[src]) });
                }
            }
        } else log.push('⚠ "Landing Pages / Channels" section not found');

        // 5. Dynamic Yield — plain text "label <line break> url" in one cell, no hyperlink
        const dy = section('dy');
        if (dy && !want.dy) del(dy.rows, 'no DY web ads');
        else if (dy && d.dySheetUrl) {
            const r = dy.body.find((x) => /web ad ss/i.test(txt(x, ITEM)));
            if (r) { set(r, ITEM, plain(`Dynamic Yield Web Ad SS:\n${d.dySheetUrl}`)); log.push('🔗 DY Web Ad Smartsheet URL updated (plain text)'); }
        }

        // 6. Email rows
        const em = section('email');
        let adds = null;
        if (em && !want.email) del(em.rows, 'no emails');
        else if (em) {
            const eRows = em.body.filter((x) => /^email\s*#\d+/i.test(txt(x, ITEM).trim()));
            const label = (i) => `Email #${i + 1}: ${d.emailDates[i] ? mmdd(d.emailDates[i]) : 'TBD'}\n${d.emailPlatform}: ???`;
            for (let i = 0; i < Math.min(eRows.length, d.emailCount); i++) set(eRows[i], ITEM, { value: label(i) });
            if (eRows.length > d.emailCount) del(eRows.slice(d.emailCount), `only ${d.emailCount} email(s)`);
            if (d.emailCount > eRows.length) {
                const anchorRow = eRows[eRows.length - 1] || em.header;
                const newRows = [];
                for (let i = eRows.length; i < d.emailCount; i++) newRows.push({ cells: [{ columnId: ITEM.id, value: label(i) }] });
                adds = { [eRows.length ? 'siblingId' : 'parentId']: anchorRow.id, rows: newRows };
                log.push(`➕ Add ${newRows.length} email row(s)`);
            }
            log.push(`✉ ${d.emailCount} email(s): ${d.emailDates.map(mmdd).join(', ')}`);
        }

        // 7. Social / Display — sizes in Item, FINAL URL blank
        const fillSizes = (sec, sizes, name) => {
            const target = sec.body.find((x) => txt(x, ITEM).trim()) || sec.body[0];
            if (target && sizes && txt(target, ITEM) !== sizes) { set(target, ITEM, { value: sizes }); log.push(`📐 ${name} sizes → ${sizes}`); }
            if (FINAL) {
                let n = 0;
                for (const r of sec.rows) {
                    const c = cellOf(r, FINAL);
                    if (c && (c.value != null && c.value !== '' || c.hyperlink)) { set(r, FINAL, { value: '', hyperlink: null }); n++; }
                }
                if (n) log.push(`🧹 ${name}: cleared ${CONFIG.cols.finalUrl} (${n} cells)`);
            }
        };
        const so = section('social');
        if (so && !want.social) del(so.rows, 'no social'); else if (so) fillSizes(so, d.socialSizes, 'Social');
        const di = section('display');
        if (di && !want.display) del(di.rows, 'no display'); else if (di) fillSizes(di, d.displaySizes, 'Display');
        if (!FINAL) log.push(`⚠ "${CONFIG.cols.finalUrl}" column not found — Social/Display final URLs not cleared`);

        // 8. Lytho link — "Lytho:" <line break> url, plain text, wherever the placeholder cell is
        if (d.lythoUrl) {
            let n = 0;
            for (const r of rows) {
                if (deletes.has(r.id)) continue;
                for (const c of r.cells) {
                    const col = sheet.columns.find((k) => k.id === c.columnId);
                    if (!col || col.type !== 'TEXT_NUMBER' || typeof c.value !== 'string') continue;
                    const m = c.value.match(CONFIG.lythoCell);
                    if (!m) continue;
                    set(r, col, plain(`${m[0].trim()}\n${d.lythoUrl}`)); n++;
                }
            }
            log.push(n ? `🔗 Lytho link set (${n} cell${n > 1 ? 's' : ''})` : '⚠ No "Lytho:" cell found for the Lytho link');
        }

        // 8b. Campaign date range — "Campaign runs M/D/YY - M/D/YY", wherever the placeholder cell is
        if (d.start) {
            const runs = `Campaign runs ${mdyy(d.start)}${d.end ? ` - ${mdyy(d.end)}` : ''}`;
            let n = 0;
            for (const r of rows) {
                if (deletes.has(r.id)) continue;
                for (const c of r.cells) {
                    const col = sheet.columns.find((k) => k.id === c.columnId);
                    if (!col || col.type !== 'TEXT_NUMBER' || typeof c.value !== 'string') continue;
                    if (!CONFIG.campaignRunsCell.test(c.value) || c.value === runs) continue;
                    set(r, col, plain(runs)); n++;
                }
            }
            log.push(n ? `📆 ${runs} (${n} cell${n > 1 ? 's' : ''})` : '⚠ No "Campaign runs" cell found (or already current)');
        }

        // 9. Promo code + Client on every row that already had one
        let promoN = 0, clientN = 0;
        for (const r of rows) {
            if (deletes.has(r.id)) continue;
            if (PROMO && d.promo && txt(r, PROMO) && txt(r, PROMO) !== d.promo) { set(r, PROMO, { value: d.promo }); promoN++; }
            if (CLIENT && d.requester && txt(r, CLIENT)) {
                const ov = cellOf(r, CLIENT).objectValue;
                if (ov && ov.email && d.requesterEmail && ov.email.toLowerCase() === d.requesterEmail.toLowerCase()) continue;
                if (!d.requesterEmail && (cellOf(r, CLIENT).displayValue || txt(r, CLIENT)) === d.requester) continue;
                set(r, CLIENT, d.requesterEmail
                    ? { objectValue: { objectType: 'CONTACT', email: d.requesterEmail, name: d.requester } }
                    : { value: d.requester, strict: false });
                clientN++;
            }
        }
        if (promoN) log.push(`🏷 Promo code → ${d.promo} (${promoN} rows)`);
        if (clientN) log.push(`👤 Client → ${d.requester}${d.requesterEmail ? ` <${d.requesterEmail}>` : ' (text only — no requester name to build an email from)'} (${clientN} rows)`);

        const dateNote = Object.entries(CONFIG.dateColumns).filter(([, s]) => s).map(([t, s]) => `${t} = ${dates[s] ? mmdd(dates[s]) : '—'}`).join(', ');
        log.push(`📅 ${dateNote}`);

        const rename = sheet.name !== d.fileName ? d.fileName.slice(0, CONFIG.sheetNameMax) : null;
        if (rename) log.unshift(`📄 Sheet name → ${rename}`);

        const rowUpdates = [...updates].filter(([id]) => !deletes.has(id)).map(([id, m]) => ({ id, cells: [...m.values()] }));
        return { rowUpdates, adds, deletes: [...deletes], rename, log };
    }

    globalThis.LythoToolkitPlan = { buildPlan, iso };
})();
