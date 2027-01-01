const test = require('node:test');
const assert = require('node:assert/strict');
const intake = require('../services/itIntake');

test('requests and tickets share priorities and targets', () => {
  assert.equal(intake.intakePriority('critical'), 'urgent');
  assert.equal(intake.intakePriority('Medium'), 'normal');
  assert.equal(intake.intakePriority({ $gt: '' }), 'normal');
  const now = new Date('2027-01-01T00:00:00Z');
  const sla = intake.slaFor('high', now);
  assert.equal(sla.responseDueAt.toISOString(), '2027-01-01T04:00:00.000Z');
  assert.equal(sla.resolutionDueAt.toISOString(), '2027-01-03T00:00:00.000Z');
  assert.equal(intake.defaultSideTaskDue('urgent', now).toISOString(), '2027-01-02T00:00:00.000Z');
  assert.equal(intake.defaultSideTaskDue('', now).toISOString(), '2027-01-08T00:00:00.000Z');
});

test('old tickets get an inbox place', async () => {
  assert.equal(intake.intakeOf({ supportStatus: 'requested' }), 'new');
  assert.equal(intake.intakeOf({ assignedTo: ['Sara'], supportStatus: 'assigned' }), 'accepted');
  assert.equal(intake.intakeOf({ intakeStatus: 'declined' }), 'declined');
  const updates = [];
  const due = new Date('2027-01-05T00:00:00Z');
  const fake = {
    find: () => ({ select: () => ({ lean: async () => [{ _id: 1, supportStatus: 'requested', sla: { resolutionDueAt: due } }, { _id: 2, assignedTo: ['x'], project: 'p', endDate: due }] }) }),
    updateOne: async (filter, update) => { updates.push([filter, update]); return { modifiedCount: 1 }; },
  };
  assert.equal(await intake.syncExistingTickets(fake), 2);
  assert.deepEqual(updates[0][1].$set, { intakeStatus: 'new', taskKind: 'quick', endDate: due });
  assert.deepEqual(updates[1][1].$set, { intakeStatus: 'accepted' });
});

test('a new side task without a date gets one; a request gets its target', async () => {
  const ITTask = require('../models/ITTask');
  const run = (doc) => new Promise((resolve, reject) => ITTask.schema.s.hooks.execPre('save', doc, [], (e) => (e ? reject(e) : resolve())));
  const side = new ITTask({ projectType: 'internal', actionType: 'x', taskKind: 'quick', priority: 'high' });
  await run(side);
  assert.ok(side.endDate);
  assert.equal(side.dueDefaulted, true);
  const target = new Date('2027-02-01T00:00:00Z');
  const req = new ITTask({ projectType: 'internal', actionType: 'x', taskKind: 'quick', sla: { resolutionDueAt: target } });
  await run(req);
  assert.equal(req.endDate.toISOString(), target.toISOString());
  const chosen = new ITTask({ projectType: 'internal', actionType: 'x', taskKind: 'quick', endDate: target });
  await run(chosen);
  assert.equal(chosen.dueDefaulted, false);
});
