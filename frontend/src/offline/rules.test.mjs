import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineRule, outcome, rebase, sendable, newItem, isNetworkFailure } from './rules.mjs';

const ID = '64f1a2b3c4d5e6f708192a3b';

test('only a person\'s own task work may wait offline', () => {
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { description: 'x' }).kind, 'update');
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { subtasks: [], labels: ['a'] }).ok, true);
  assert.equal(offlineRule('POST', `/api/it/${ID}/workflow`, { workflowStatus: 'in_progress' }).kind, 'workflow');
  assert.equal(offlineRule('POST', `/api/it/${ID}/comments`, { body: 'hi' }).kind, 'comment');
  assert.equal(offlineRule('POST', `/api/it/${ID}/worklog`, { hours: 2 }).kind, 'worklog');

  // These change what other people get, so they need the internet.
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { assignedTo: ['Sara'] }).ok, false);
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, { description: 'x', priority: 'high' }).ok, false);
  assert.equal(offlineRule('PUT', `/api/it/${ID}`, {}).ok, false);
  assert.equal(offlineRule('POST', `/api/it/${ID}/delegate`, { to: 'Sara' }).ok, false);
  assert.equal(offlineRule('POST', `/api/it/${ID}/approve`, {}).ok, false);
  assert.equal(offlineRule('DELETE', `/api/it/${ID}`).ok, false);
  assert.equal(offlineRule('POST', '/api/payroll/run', {}).ok, false);
  assert.equal(offlineRule('PUT', '/api/it/not-an-id', { description: 'x' }).ok, false);
});

test('the server\'s answer decides what happens to a queued change', () => {
  assert.equal(outcome(200, {}), 'done');
  assert.equal(outcome(201, {}), 'done');
  assert.equal(outcome(409, { conflict: true }), 'conflict');
  assert.equal(outcome(409, { inProgress: true }), 'retry');
  assert.equal(outcome(503, {}), 'retry');
  assert.equal(outcome(401, {}), 'login');
  assert.equal(outcome(403, { message: 'not yours any more' }), 'rejected');
  assert.equal(outcome(404, {}), 'rejected');
  assert.equal(isNetworkFailure({ message: 'Network Error' }), true);
  assert.equal(isNetworkFailure({ response: { status: 500 } }), false);
});

test('changes go oldest first, only the signed-in person\'s, never ones waiting for a decision', () => {
  const rule = offlineRule('POST', `/api/it/${ID}/comments`, {});
  const a = newItem({ method: 'post', path: 'a', userId: 'abel', rule, now: 2 });
  const b = newItem({ method: 'post', path: 'b', userId: 'abel', rule, now: 1 });
  const c = newItem({ method: 'post', path: 'c', userId: 'sara', rule, now: 0 });
  const d = { ...newItem({ method: 'post', path: 'd', userId: 'abel', rule, now: 0 }), state: 'conflict' };
  assert.deepEqual(sendable([a, b, c, d], 'abel').map((i) => i.path), ['b', 'a']);
  assert.equal(a.method, 'POST');
  assert.notEqual(a.id, b.id);
});

test('after a save, later changes to the same task build on it (no false conflict)', () => {
  const update = offlineRule('PUT', `/api/it/${ID}`, { description: 'x' });
  const comment = offlineRule('POST', `/api/it/${ID}/comments`, {});
  const later = newItem({ method: 'put', path: 'p', userId: 'abel', rule: update, base: 'T0' });
  const other = newItem({ method: 'put', path: 'p', userId: 'abel', rule: { ...update, taskId: 'other' }, base: 'T0' });
  const note = newItem({ method: 'post', path: 'c', userId: 'abel', rule: comment });
  const next = rebase([later, other, note], ID, 'T1');
  assert.equal(next[0].base, 'T1');
  assert.equal(next[1].base, 'T0', 'another task keeps its own base');
  assert.equal(next[2].base, null, 'comments are not conflict-checked');
});
