const test = require('node:test');
const assert = require('node:assert/strict');
const ITPresence = require('../models/ITPresence');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const { ping, markSeen, isOnline } = require('../controllers/itPresence.controller');

const now = Date.now();
const people = [{ _id: 'boss', role: 'IT Manager' }, { _id: 'lead', role: 'IT Team Leader' }, { _id: 'abel', role: 'IT Officer', fullName: 'Abel' }];
const chain = (value) => { const q = { select: () => q, lean: async () => value }; return q; };
let updates = [];
ITPresence.updateOne = async (...args) => { updates.push(args); };
ITPresence.find = () => chain([
  { user: 'boss', lastSeenAt: new Date(now) },
  { user: 'abel', lastSeenAt: new Date(now - 10 * 60000) },
  { user: 'left-company', lastSeenAt: new Date(now) },
]);
User.find = () => chain(people);
const call = async (fn, user, extra = {}) => { const out = { code: 200 }; await fn({ user, body: {}, params: { id: 't1' }, ...extra }, { status(c) { out.code = c; return this; }, json(b) { Object.assign(out, b); return this; } }); return out; };

test('online means seen in the last minutes and not logged out', () => {
  assert.equal(isOnline({ lastSeenAt: new Date(now - 60000) }, now), true);
  assert.equal(isOnline({ lastSeenAt: new Date(now - 200000) }, now), false);
  assert.equal(isOnline({ lastSeenAt: new Date(now), loggedOut: true }, now), false);
  assert.equal(isOnline(undefined, now), false);
});

test('only leads see who is online, and the leader never sees the manager', async () => {
  assert.deepEqual((await call(ping, people[2])).data, []);
  assert.deepEqual((await call(ping, people[1])).data.map((p) => [p.user, p.online]), [['abel', false]]);
  assert.deepEqual((await call(ping, people[0])).data.map((p) => [p.user, p.online]), [['boss', true], ['abel', false]]);
  assert.equal((await call(ping, { _id: 'x', role: 'HR' })).code, 403);
});

test('only an assignee is recorded, once, without touching updatedAt', async () => {
  const calls = [];
  ITTask.findById = () => chain({ _id: 't1', assignedTo: ['Abel '], seenBy: [] });
  ITTask.updateOne = async (...args) => { calls.push(args); };
  assert.equal((await call(markSeen, people[0])).code, 403);
  assert.equal(calls.length, 0);
  assert.equal((await call(markSeen, people[2])).code, 200);
  assert.deepEqual(calls[0][0], { _id: 't1', 'seenBy.user': { $ne: 'abel' } });
  assert.equal(calls[0][1].$push.seenBy.name, 'Abel');
  assert.deepEqual(calls[0][2], { timestamps: false });
});
