const test = require('node:test');
const assert = require('node:assert/strict');
const ITChange = require('../models/ITChange');
const { currentChanges, changedSomething } = require('../services/itLive');

test('a write that changed nothing does not count as a change', () => {
  assert.equal(changedSomething({ matchedCount: 1, modifiedCount: 0, upsertedCount: 0 }), false);
  assert.equal(changedSomething({ modifiedCount: 0, upsertedCount: 1 }), true);
  assert.equal(changedSomething({ deletedCount: 0 }), false);
  assert.equal(changedSomething({ deletedCount: 3 }), true);
  assert.equal(changedSomething(null), false);
});

test('pages get the counters, and what changed in the last seconds', async () => {
  const now = Date.now();
  ITChange.find = () => ({ lean: async () => [{ _id: 'tasks', n: 7, at: new Date(now - 5000) }, { _id: 'projects', n: 2, at: new Date(now - 60000) }] });
  assert.deepEqual(await currentChanges(now), { seq: { tasks: 7, projects: 2 }, recent: ['tasks'] });
});
