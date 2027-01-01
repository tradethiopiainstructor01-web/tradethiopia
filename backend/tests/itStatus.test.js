const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../services/itStatus');

const settle = (task, opts) => s.settleStatus({ approvalStatus: 'not_submitted', assignedTo: [], ...task }, opts);

test('the workflow step decides status and approval', () => {
  assert.deepEqual(
    (({ status, workflowStatus, approvalStatus }) => ({ status, workflowStatus, approvalStatus }))(settle({ workflowStatus: 'submitted', status: 'pending' })),
    { status: 'ongoing', workflowStatus: 'submitted', approvalStatus: 'pending_approval' },
  );
  assert.equal(settle({ workflowStatus: 'assigned', status: 'ongoing' }).status, 'pending');
  assert.equal(settle({ workflowStatus: 'approved', status: 'ongoing' }).status, 'done');
  assert.equal(settle({ workflowStatus: 'approved', status: 'ongoing' }).approvalStatus, 'approved');
  assert.equal(settle({ workflowStatus: 'rejected', status: 'ongoing' }).approvalStatus, 'rejected');
  assert.equal(settle({ workflowStatus: 'completed', approvalStatus: 'pending_approval' }).approvalStatus, 'approved');
  assert.equal(settle({ workflowStatus: 'completed', approvalStatus: 'not_submitted' }).approvalStatus, 'not_submitted');
  assert.equal(settle({ workflowStatus: 'in_progress', approvalStatus: 'pending_approval' }).approvalStatus, 'not_submitted');
  assert.equal(settle({ workflowStatus: 'nonsense', status: 'done' }).workflowStatus, 'pending');
});

test('a change to the old status field moves the workflow', () => {
  assert.equal(settle({ status: 'done', workflowStatus: 'in_progress' }, { statusLed: true }).workflowStatus, 'completed');
  assert.equal(settle({ status: 'done', workflowStatus: 'approved' }, { statusLed: true }).workflowStatus, 'approved');
  assert.equal(settle({ status: 'ongoing', workflowStatus: 'assigned' }, { statusLed: true }).workflowStatus, 'in_progress');
  assert.equal(settle({ status: 'ongoing', workflowStatus: 'submitted' }, { statusLed: true }).workflowStatus, 'submitted');
  assert.equal(settle({ status: 'pending', workflowStatus: 'completed', assignedTo: ['a'] }, { statusLed: true }).workflowStatus, 'assigned');
  assert.equal(settle({ status: 'pending', workflowStatus: 'completed' }, { statusLed: true }).workflowStatus, 'pending');
  assert.equal(settle({ status: 'pending', workflowStatus: 'rejected' }, { statusLed: true }).workflowStatus, 'rejected');
});

test('done is read the same way everywhere', () => {
  assert.equal(s.isDoneTask({ status: 'done', workflowStatus: 'pending' }), true);
  assert.equal(s.isDoneTask({ status: 'ongoing', workflowStatus: 'approved' }), true);
  assert.equal(s.isDoneTask({ status: 'ongoing', workflowStatus: 'submitted' }), false);
});

test('old records are put in line in one pass', async () => {
  const calls = [];
  const fake = { updateMany: async (filter, update, opts) => { calls.push({ filter, update, opts }); return { modifiedCount: 1 }; } };
  assert.equal(await s.syncExistingTasks(fake), calls.length);
  assert.deepEqual(calls[0].update, { $set: { workflowStatus: 'completed' } });
  assert.ok(calls.every((c) => c.opts.timestamps === false));
});

test('saving a task through the model keeps the fields in step', async () => {
  const ITTask = require('../models/ITTask');
  const task = new ITTask({ projectType: 'internal', actionType: 'x', taskName: 't', status: 'done' });
  // Run only the pre-save hooks, without a database.
  await new Promise((resolve, reject) => ITTask.schema.s.hooks.execPre('save', task, [], (err) => (err ? reject(err) : resolve())));
  assert.equal(task.workflowStatus, 'completed');
  assert.ok(task.resolvedAt);
});
