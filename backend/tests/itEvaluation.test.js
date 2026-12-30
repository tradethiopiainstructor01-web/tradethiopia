const test = require('node:test');
const assert = require('node:assert/strict');
const ITTask = require('../models/ITTask');
const { workFinishedAt, finishedOnTime } = require('../services/itFinishTime');
const { taskScore, evaluate, cleanRatings } = require('../services/itEvaluation');

const at = (s) => new Date(s);
const base = { taskName: 'T', projectType: 'internal', actionType: 'Side task', taskKind: 'quick', endDate: at('2027-01-01') };
// Runs the real pre-save hook without a database.
const runHooks = (doc) => new Promise((ok, no) => { ITTask.schema.s.hooks.execPre('save', doc, [], (e) => (e ? no(e) : ok(doc))); });
const move = async (doc, fields) => { Object.assign(doc, fields); await runHooks(doc); return doc; };

test('late approval does not make on-time work late', async () => {
  const doc = new ITTask({ ...base, workflowStatus: 'in_progress', status: 'ongoing' });
  await runHooks(doc);
  await move(doc, { workflowStatus: 'submitted', submittedAt: at('2027-01-01T15:00:00Z') });
  assert.equal(workFinishedAt(doc), null);
  await move(doc, { workflowStatus: 'completed', status: 'done', resolvedAt: at('2027-01-04T08:00:00Z') });
  assert.equal(doc.finishedAt.toISOString(), '2027-01-01T15:00:00.000Z');
  assert.equal(finishedOnTime(doc), true);
});

test('returned work counts from the later submission, reopened work starts again', async () => {
  const doc = new ITTask({ ...base, workflowStatus: 'in_progress', status: 'ongoing' });
  await runHooks(doc);
  await move(doc, { workflowStatus: 'submitted', submittedAt: at('2027-01-01T10:00:00Z') });
  await move(doc, { workflowStatus: 'rejected', status: 'pending' });
  await move(doc, { workflowStatus: 'submitted', status: 'ongoing', submittedAt: at('2027-01-03T10:00:00Z') });
  await move(doc, { workflowStatus: 'completed', status: 'done', resolvedAt: at('2027-01-05T10:00:00Z') });
  assert.equal(doc.finishedAt.toISOString(), '2027-01-03T10:00:00.000Z');
  assert.equal(finishedOnTime(doc), false);
  await move(doc, { workflowStatus: 'in_progress', status: 'ongoing' });
  assert.equal(doc.finishedAt, undefined);
  // Closed directly by a lead, without a new submission: the old submission must not count.
  await move(doc, { workflowStatus: 'completed', status: 'done' });
  assert.ok(Math.abs(doc.finishedAt - Date.now()) < 5000);
});

test('tasks approved before this change use a trustworthy submission only', () => {
  const old = { status: 'done', approvalStatus: 'approved', submittedAt: at('2026-12-10'), resolvedAt: at('2026-12-14') };
  assert.equal(workFinishedAt(old), at('2026-12-10').getTime());
  assert.equal(workFinishedAt({ ...old, reopenCount: 1 }), at('2026-12-14').getTime());
  assert.equal(workFinishedAt({ ...old, rejectedAt: at('2026-12-12') }), at('2026-12-14').getTime());
  assert.equal(workFinishedAt({ ...old, submittedAt: undefined }), at('2026-12-14').getTime());
});

test('the due day lasts until midnight in Addis Ababa', () => {
  const t = (s) => ({ status: 'done', endDate: at('2027-01-01'), finishedAt: at(s) });
  assert.equal(finishedOnTime(t('2027-01-01T20:59:00Z')), true);
  assert.equal(finishedOnTime(t('2027-01-01T21:01:00Z')), false);
});

const abel = { _id: '1', fullName: 'Abel ' };
const sara = { _id: '2', fullName: 'Sara' };
const from = at('2027-01-01');
const to = at('2027-02-01');
const done = (who, start, end, extra = {}) => ({ status: 'done', taskKind: 'quick', assignedTo: [who], startedAt: at(start), finishedAt: at(end), endDate: at('2027-01-05'), ...extra });

test('the task score is individual and compared with the team', () => {
  const tasks = [
    done('Abel', '2027-01-02', '2027-01-03', { qualityReview: { rating: 5 } }),
    done('Sara', '2027-01-02', '2027-01-05'),
    done('Sara', '2027-01-06', '2027-01-09', { returnCount: 1 }),
    done('Sara', '2026-12-01', '2026-12-02'), // another month
  ];
  const a = taskScore({ tasks, members: [abel, sara], target: abel, from, to });
  assert.deepEqual(a.parts.map((p) => [p.label, p.value]), [['On time', 100], ['Speed', 100], ['Quality', 100], ['Output', 50], ['No rework', 100]]);
  assert.equal(a.score, 93); // 30 + 20 + 25 + 7.5 + 10
  const s = taskScore({ tasks, members: [abel, sara], target: sara, from, to });
  assert.equal(s.finished, 2);
  assert.deepEqual(s.parts.map((p) => [p.label, p.value]), [['On time', 50], ['Speed', 50], ['Output', 100], ['No rework', 50]]);
  assert.equal(s.score, 60); // (15 + 10 + 15 + 5) / 75
});

test('total uses 50/20/15/15 and waits for every rating', () => {
  assert.equal(evaluate({ score: 80 }, { skill: 4, teamwork: 5, reliability: 3 }).total, 80); // 40 + 16 + 15 + 9
  assert.equal(evaluate({ score: 80 }, { skill: 4, teamwork: 5 }).total, null);
  assert.equal(evaluate({ score: null }, { skill: 4, teamwork: 4, reliability: 4 }).total, 80);
  assert.deepEqual(cleanRatings({ skill: 9, teamwork: '4', reliability: -1, tasks: 100 }), { skill: 0, teamwork: 4, reliability: 0 });
});

test('very quick work is not punished for speed', () => {
  const quick = done('Abel', '2027-01-02T08:00:00Z', '2027-01-02T08:10:00Z');
  const s = taskScore({ tasks: [quick], members: [abel], target: abel, from, to });
  assert.equal(s.parts.find((p) => p.label === 'Speed').value, 50); // same as the team
});
