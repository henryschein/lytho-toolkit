import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, plain } from './load.js';

const { LythoToolkitRequest: { parseLytho, campaignYYYYMM, slugify }, LythoToolkitPlan: { buildPlan } } =
    load('shared/tracker.js', 'features/smartsheet/request.js', 'features/smartsheet/plan.js');

// Made up. In a pasted request each value is on the line before its label.
const REQUEST = `26DSMultichannel1234_Spring Sale 2027 - ABC
Requester Name
Jane Doe
2027
Billing Year
Dec 15
Due Date
Dec 27
Promo Start Date
Jan 30
End Date
SPRING
Promo Code:
New Web Page, Email, Social Media
Which assets will be requested?
2
Number of Emails
Dec 28
Expected Email Deployment Date
Jan 5
Expected Email Deployment Date
Canada
Website for this project?`;

test('a request is read', () => {
    const request = parseLytho(REQUEST);
    assert.equal(request.jobName, '26DSMultichannel1234_Spring Sale 2027 - ABC');
    assert.equal(request.requester, 'Jane Doe');
    assert.deepEqual(plain(request.channels), { web: true, dy: false, email: true, social: true, display: false });
    assert.equal(request.webType, 'NEW');
    assert.equal(request.promo, 'SPRING');
    assert.equal(request.path, '/en-ca/campaign/dental/202801-spring-sale');
    assert.equal(request.end.getFullYear(), 2028, 'January is in the year after a December due date');
    assert.equal(request.emailDates.length, 2);
});

test('an empty paste does not crash', () => {
    assert.equal(parseLytho('').jobName, '');
});

test('the month in the address is the one with most campaign days', () => {
    assert.equal(campaignYYYYMM(new Date(2027, 0, 25), new Date(2027, 1, 28)), '202702');
    assert.equal(campaignYYYYMM(new Date(2027, 0, 25), null), '202701');
    assert.equal(slugify('Bits & Bobs 2027 - ABC'), 'bits-and-bobs');
});

const COLUMNS = ['Column1', 'Item', '1st to Mktg', 'Live Date', 'Promo Code', 'Client', 'FINAL URL'];
function makeSheet(...rows) {
    return {
        name: 'Template', createdAt: '2027-11-01T12:00:00Z',
        columns: COLUMNS.map((title, i) => ({ id: i + 1, title, type: title === 'Client' ? 'CONTACT_LIST' : 'TEXT_NUMBER', primary: i === 1 })),
        rows: rows.map((cells, r) => ({
            id: 100 + r, rowNumber: r + 1,
            cells: COLUMNS.map((title, i) => ({ columnId: i + 1, value: cells[title] }))
        }))
    };
}

test('the plan updates, adds and deletes the right rows', () => {
    const plan = buildPlan(makeSheet(
        { Column1: 'Old job' },
        { Column1: 'Landing Pages / Channels' },
        { Item: 'Landing Pages: NEW\n/en-us/campaign/dental/202601-old', 'Live Date': '2026-01-01', 'Promo Code': 'OLD' },
        { Item: 'Display' },
        { Column1: 'Emails' },
        { Item: 'Email #1: TBD' },
        { Column1: 'Display' },
        { Item: '160x600' }
    ), parseLytho(REQUEST));
    assert.deepEqual(plain(plan.deletes), [103, 106, 107]);
    assert.equal(plan.adds.rows.length, 1);
    assert.equal(plan.adds.siblingId, 105);
    assert.equal(plan.rename, 'Spring Sale 2027 - ABC');
    const update = id => plan.rowUpdates.find(row => row.id === id).cells;
    assert.equal(update(100)[0].value, '26DSMultichannel1234_Spring Sale 2027 - ABC');
    assert.equal(update(102).find(c => c.columnId === 4).value, '2027-12-27');
    assert.equal(update(102).find(c => c.columnId === 5).value, 'SPRING');
    assert.ok(plan.rowUpdates.every(row => !plan.deletes.includes(row.id)));
});
