// AI assistant chat history: per-person cap, clean-up of old chats, pinned chats
// kept, and the manager's limits. Runs without a database (models stubbed in memory).
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';

const AiConversation = require('../models/AiConversation');
const AiMessage = require('../models/AiMessage');
const AiAction = require('../models/AiAction');
const { withDefaults } = require('../ai/settings');
const retention = require('../ai/retention');

const DAY = 86400000;
let convos = [];
let messages = [];
let actions = [];

const chain = (rows) => {
  let list = [...rows];
  const c = {
    sort: (spec) => { const [[k, dir]] = Object.entries(spec); list.sort((a, b) => (a[k] - b[k]) * dir); return c; },
    skip: (n) => { list = list.slice(n); return c; },
    limit: (n) => { list = list.slice(0, n); return c; },
    select: () => c,
    lean: async () => list,
  };
  return c;
};
const matchConvo = (f) => (c) => (f.user === undefined || String(c.user) === String(f.user))
  && (f.pinned === undefined || (f.pinned.$ne !== undefined ? c.pinned !== f.pinned.$ne : c.pinned === f.pinned))
  && (!f.lastMessageAt || c.lastMessageAt < f.lastMessageAt.$lt)
  && (!f._id || f._id.$in.map(String).includes(String(c._id)));
AiConversation.find = (f) => chain(convos.filter(matchConvo(f)));
AiConversation.deleteMany = async (f) => {
  const before = convos.length;
  convos = convos.filter((c) => !matchConvo(f)(c));
  return { deletedCount: before - convos.length };
};
AiMessage.deleteMany = async (f) => {
  const ids = f.conversation.$in.map(String);
  messages = messages.filter((m) => !ids.includes(String(m.conversation)));
  return {};
};
AiAction.deleteMany = async (f) => {
  const before = actions.length;
  actions = actions.filter((a) => !(a.createdAt < f.createdAt.$lt && a.status !== 'pending'));
  return { deletedCount: before - actions.length };
};

const seed = () => {
  const now = Date.now();
  convos = [];
  messages = [];
  for (let i = 0; i < 6; i += 1) {
    convos.push({ _id: `a${i}`, user: 'u1', pinned: i === 5, lastMessageAt: new Date(now - i * DAY) });
    messages.push({ conversation: `a${i}` });
  }
  convos.push({ _id: 'old', user: 'u2', pinned: false, lastMessageAt: new Date(now - 400 * DAY) });
  convos.push({ _id: 'oldpinned', user: 'u2', pinned: true, lastMessageAt: new Date(now - 400 * DAY) });
  messages.push({ conversation: 'old' }, { conversation: 'oldpinned' });
  actions = [
    { createdAt: new Date(now - 500 * DAY), status: 'done' },
    { createdAt: new Date(now - 10 * DAY), status: 'done' },
  ];
};

test('defaults: keep chats 180 days, 200 per person', () => {
  const s = withDefaults({});
  assert.equal(s.chatRetentionDays, 180);
  assert.equal(s.maxChatsPerUser, 200);
  assert.equal(withDefaults({ chatRetentionDays: 0 }).chatRetentionDays, 0, '0 means keep everything');
});

test('the per-person cap removes the oldest unpinned chats and their messages', async () => {
  seed();
  const removed = await retention.enforceUserCap('u1', { maxChatsPerUser: 3 });
  assert.equal(removed, 2);
  const left = convos.filter((c) => c.user === 'u1').map((c) => c._id).sort();
  assert.deepEqual(left, ['a0', 'a1', 'a2', 'a5'], 'newest three kept, pinned kept');
  assert.ok(!messages.some((m) => ['a3', 'a4'].includes(m.conversation)));
  assert.ok(convos.some((c) => c.user === 'u2'), 'other people untouched');
});

test('the clean-up removes chats past the retention period, never pinned ones', async () => {
  seed();
  const r = await retention.sweep(withDefaults({ chatRetentionDays: 180 }));
  assert.equal(r.chats, 1);
  assert.ok(!convos.some((c) => c._id === 'old'));
  assert.ok(convos.some((c) => c._id === 'oldpinned'));
  assert.equal(convos.filter((c) => c.user === 'u1').length, 6);
  assert.equal(r.actions, 1, 'action records older than a year go');
});

test('retention 0 keeps every chat', async () => {
  seed();
  const r = await retention.sweep(withDefaults({ chatRetentionDays: 0 }));
  assert.equal(r.chats, 0);
  assert.ok(convos.some((c) => c._id === 'old'));
});
