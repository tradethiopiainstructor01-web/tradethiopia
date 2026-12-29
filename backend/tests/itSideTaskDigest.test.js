const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSideTaskDigest } = require('../services/itSchedule');

const now = new Date('2026-12-28T06:00:00Z');
const past = new Date('2026-12-26T20:59:59Z');
const later = new Date('2026-12-30T20:59:59Z');

test('side task digest lists overdue work by person and work waiting for review', () => {
  const text = buildSideTaskDigest([
    { taskKind: 'quick', taskName: 'Fix printer', assignedTo: ['Afomiya'], endDate: past, workflowStatus: 'assigned', status: 'pending' },
    { taskKind: 'quick', taskName: 'Reset password', assignedTo: ['Afomiya'], endDate: past, workflowStatus: 'in_progress', status: 'ongoing' },
    { taskKind: 'quick', taskName: 'Install Office', assignedTo: ['Abysinya'], endDate: later, workflowStatus: 'submitted', status: 'ongoing' },
    { taskKind: 'quick', taskName: 'Done already', assignedTo: ['Abysinya'], endDate: past, workflowStatus: 'completed', status: 'done' },
    { taskKind: 'project', taskName: 'Project work', assignedTo: ['Abysinya'], endDate: past, workflowStatus: 'assigned', status: 'pending' },
  ], now);
  assert.equal(text, 'Side tasks today: 2 overdue (Afomiya: "Fix printer", "Reset password") and 1 waiting for your review.');
});

test('submitted work is not counted as overdue, and nothing to report gives an empty digest', () => {
  assert.equal(
    buildSideTaskDigest([{ taskKind: 'quick', taskName: 'Late but sent', assignedTo: ['A'], endDate: past, workflowStatus: 'submitted' }], now),
    'Side tasks today: 1 waiting for your review.',
  );
  assert.equal(buildSideTaskDigest([{ taskKind: 'quick', taskName: 'On time', assignedTo: ['A'], endDate: later, workflowStatus: 'assigned' }], now), '');
});
