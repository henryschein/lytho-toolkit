import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, plain } from './load.js';

const { LythoToolkitTracker: tracker, LythoToolkitJobs: jobs, LythoToolkitSettings: settings } =
    load('shared/tracker.js', 'shared/settings.js', 'features/lytho/job-rules.js');

test('dates are read in the formats Lytho uses', () => {
    assert.deepEqual(plain(tracker.parseDateParts('Jan 25, 2027')), { m: 0, d: 25, y: 2027 });
    assert.deepEqual(plain(tracker.parseDateParts('Jan 25')), { m: 0, d: 25, y: null });
    assert.deepEqual(plain(tracker.parseDateParts('1/25/27')), { m: 0, d: 25, y: 2027 });
    assert.deepEqual(plain(tracker.parseDateParts('2027-01-25')), { m: 0, d: 25, y: 2027 });
    for (const text of ['', null, 'soon', '13/1/2027', 'Feb 31, 2027', '1/2/20271']) assert.equal(tracker.parseDateParts(text), null);
});

test('email addresses are worked out from names', () => {
    assert.equal(tracker.emailFromName('Jane Doe'), 'jane.doe@henryschein.com');
    assert.equal(tracker.emailFromName('Doe, Jane'), 'jane.doe@henryschein.com');
    assert.equal(tracker.emailFromName('Zoë Q. O\'Neil'), 'zoe.oneil@henryschein.com');
    assert.equal(tracker.emailFromName(''), '');
    assert.equal(tracker.contactText({ name: '', email: '' }), '');
    assert.equal(tracker.contactText({ name: 'Jane Doe', email: 'jd@example.com' }), 'Jane Doe <jd@example.com>');
});

test('a tracker row has every column, and nothing that breaks the paste', () => {
    const cells = tracker.rowText({ assigned: 'A', desc: 'one\ttwo\nthree', loe: 'L' }).split('\t');
    assert.equal(cells.length, tracker.TRACKER.columns.length);
    assert.deepEqual([cells[0], cells[3], cells.at(-1)], ['A', 'one two three', 'L']);
});

test('settings survive a bad import', () => {
    assert.deepEqual(plain(settings.normalize(null)), plain(settings.DEFAULTS));
    const result = settings.normalize({ name: 5, myTasks: 'x', pinnedJobs: [{ code: 'ab12' }, { code: '.*' }, null], confirmArchive: false });
    assert.equal(result.name, '');
    assert.deepEqual(plain(result.pinnedJobs), [{ code: 'AB12', note: '' }]);
    assert.equal(result.confirmArchive, false);
});

test('jobs are mine by owner', () => {
    const fields = value => JSON.stringify([{ ColumnName: 'Project Owner', ColumnValue: value }]);
    assert.equal(jobs.ownsProject(fields('jane doe, John Roe'), 'Jane Doe'), true);
    assert.equal(jobs.ownsProject(fields('John Roe'), 'Jane Doe'), false);
    assert.equal(jobs.ownsProject(fields(null), 'Jane Doe'), false);
    assert.equal(jobs.ownsProject('not json', 'Jane Doe'), false);
    assert.equal(jobs.ownsProject(fields('John Roe'), ''), false);
});

test('jobs are mine by task', () => {
    const rules = jobs.getTaskRules({ name: 'Jane Doe', myTasks: [], sharedTasks: ['Production'], userNumber: '42' });
    const reason = (name, users = []) => jobs.getTaskReason({ name, users }, rules);
    assert.equal(reason('Production – Jane'), 'Production – Jane');
    assert.equal(reason('production-jane (round 2)'), 'production-jane (round 2)');
    assert.equal(reason('Production - Janet'), '');
    assert.equal(reason('Production', [42]), 'Production');
    assert.equal(reason('Production', [7]), '');
    const noNumber = jobs.getTaskRules({ name: '', myTasks: [], sharedTasks: ['Production'], userNumber: '' });
    assert.equal(jobs.getTaskReason({ name: 'Production', users: [0] }, noNumber), '');
});

test('pinned jobs match whole codes', () => {
    const pinned = [{ code: 'AB12' }];
    assert.equal(jobs.isPinned('AB12_Meetings', pinned), true);
    assert.equal(jobs.isPinned('ab12 Meetings', pinned), true);
    assert.equal(jobs.isPinned('AB123_Other', pinned), false);
    assert.equal(jobs.isPinned('26AB12_Other', pinned), false);
});
