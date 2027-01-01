const test = require('node:test');
const assert = require('node:assert/strict');
const { itAlertIsUrgent } = require('../services/itAlerts');

test('one pop-up rule for IT', () => {
  assert.equal(itAlertIsUrgent({ event: 'assigned', priority: 'High' }), true);
  assert.equal(itAlertIsUrgent({ event: 'assigned', priority: 'normal' }), false);
  assert.equal(itAlertIsUrgent({ event: 'request', priority: 'urgent' }), true);
  assert.equal(itAlertIsUrgent({ event: 'request', priority: 'low' }), false);
  assert.equal(itAlertIsUrgent({ event: 'status', workflowStatus: 'rejected', recipient: 'assignee' }), true);
  assert.equal(itAlertIsUrgent({ event: 'status', workflowStatus: 'rejected', recipient: 'approver' }), false);
  assert.equal(itAlertIsUrgent({ event: 'status', workflowStatus: 'submitted', recipient: 'approver' }), true);
  assert.equal(itAlertIsUrgent({ event: 'status', workflowStatus: 'completed', recipient: 'approver' }), false);
  assert.equal(itAlertIsUrgent({ event: 'comment' }), false);
});
