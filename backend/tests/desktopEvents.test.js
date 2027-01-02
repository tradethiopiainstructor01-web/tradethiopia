const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only';

// Real service; the database and the socket server are replaced.
const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const ITTask = require('../models/ITTask');
const Task = require('../models/Task');
const { setDesktopServer, registerDesktop, emitDesktopNotifications, isUrgentPriority, desktopStatus } = require('../services/desktopEvents');

const people = { abel: { _id: 'abel' }, gone: { _id: 'gone', resignedAt: new Date() } };
const itTasks = { t1: { priority: 'urgent' }, t2: { priority: 'normal' }, t3: { priority: 'High' } };
const salesTasks = { s1: { priority: 'High' }, s2: { priority: 'Low' } };
const lean = (value) => ({ select: () => ({ lean: async () => value }) });
User.findById = (id) => lean(people[id] || null);
ITTask.findById = (id) => lean(itTasks[id] || null);
Task.findById = (id) => lean(salesTasks[id] || null);
let seenWrites = [];
User.updateOne = async (filter, update) => { seenWrites.push([filter._id, update.$set.desktopAppSeenAt instanceof Date]); };

let sent = [];
setDesktopServer({ to: (r) => ({ emit: (event, payload) => sent.push([r, event, payload]) }) });

const fakeSocket = () => {
  const rooms = new Set(['own-id']);
  return { rooms, join: (r) => rooms.add(r), leave: (r) => rooms.delete(r) };
};
const register = (socket, token) => new Promise((resolve) => registerDesktop(socket, token, resolve));

test('only a valid login joins, and only its own room', async () => {
  const socket = fakeSocket();
  assert.deepEqual(await register(socket, 'not-a-token'), { ok: false });
  assert.deepEqual(await register(socket, jwt.sign({ id: 'gone' }, process.env.JWT_SECRET)), { ok: false });
  assert.deepEqual(await register(socket, jwt.sign({ id: 'abel' }, process.env.JWT_SECRET)), { ok: true });
  assert.ok(socket.rooms.has('desktop:abel'));
});

test('a new login on the same app leaves the old person\'s room', async () => {
  people.sara = { _id: 'sara' };
  const socket = fakeSocket();
  await register(socket, jwt.sign({ id: 'abel' }, process.env.JWT_SECRET));
  await register(socket, jwt.sign({ id: 'sara' }, process.env.JWT_SECRET));
  assert.deepEqual([...socket.rooms].filter((r) => r.startsWith('desktop:')), ['desktop:sara']);
});

test('only an urgent or high-priority task given to the person is urgent', async () => {
  sent = [];
  await emitDesktopNotifications([
    { _id: 1, user: 'abel', text: 'urgent IT task', itTaskId: 't1', metadata: { taskGiven: true } },
    { _id: 2, user: 'abel', text: 'normal IT task', itTaskId: 't2', metadata: { taskGiven: true } },
    { _id: 3, user: 'abel', text: 'comment on a high task', itTaskId: 't3', metadata: {} },
    { _id: 4, user: 'abel', text: 'high sales task', type: 'task', taskId: 's1' },
    { _id: 5, user: 'abel', text: 'low sales task', type: 'task', taskId: 's2' },
    { _id: 6, user: 'abel', text: 'document renewed', type: 'document' },
  ]);
  const urgent = Object.fromEntries(sent.map(([, , p]) => [p.text, p.urgent]));
  assert.deepEqual(urgent, {
    'urgent IT task': true,
    'normal IT task': false,
    'comment on a high task': false,
    'high sales task': true,
    'low sales task': false,
    'document renewed': false,
  });
  assert.ok(sent.every(([r, event]) => r === 'desktop:abel' && event === 'desktop:notification'));
});

test('priority names', () => {
  ['urgent', 'High', ' CRITICAL ', 'highest', 'blocker'].forEach((p) => assert.equal(isUrgentPriority(p), true, p));
  ['normal', 'Medium', 'low', '', null, undefined].forEach((p) => assert.equal(isUrgentPriority(p), false, String(p)));
});

test('signing in through the app is remembered, so the website stops inviting', async () => {
  seenWrites = [];
  people.newbie = { _id: 'newbie', desktopAppSeenAt: null };
  people.regular = { _id: 'regular', desktopAppSeenAt: new Date() };
  await register(fakeSocket(), jwt.sign({ id: 'newbie' }, process.env.JWT_SECRET));
  await register(fakeSocket(), jwt.sign({ id: 'regular' }, process.env.JWT_SECRET));
  assert.deepEqual(seenWrites, [['newbie', true]], 'written once, not on every connection');
});

test('the website invites only once an installer for that system is published', async () => {
  const axios = require('axios');
  const realGet = axios.get;
  let calls = 0;
  let answer = () => Promise.reject(Object.assign(new Error('none'), { response: { status: 404 } }));
  axios.get = () => { calls += 1; return answer(); };
  try {
    delete require.cache[require.resolve('../services/desktopEvents')];
    let { desktopStatus: status } = require('../services/desktopEvents');
    assert.deepEqual(await status({ desktopAppSeenAt: null }), { installed: false, downloads: { windows: '', deb: '', appimage: '' }, downloadUrl: '' }, 'no release yet');

    delete require.cache[require.resolve('../services/desktopEvents')];
    ({ desktopStatus: status } = require('../services/desktopEvents'));
    const url = (name) => `https://github.com/r/releases/download/v1/${name}`;
    answer = async () => ({ data: { assets: ['other.zip', 'TradeEthiopia-Setup.exe', 'TradeEthiopia-amd64.deb', 'TradeEthiopia-x86_64.AppImage'].map((name) => ({ name, browser_download_url: url(name) })) } });
    const first = await status({ desktopAppSeenAt: new Date() });
    assert.deepEqual(first, {
      installed: true,
      downloads: { windows: url('TradeEthiopia-Setup.exe'), deb: url('TradeEthiopia-amd64.deb'), appimage: url('TradeEthiopia-x86_64.AppImage') },
      downloadUrl: url('TradeEthiopia-Setup.exe'),
    }, 'one file per operating system');
    assert.equal((await status({ desktopAppSeenAt: new Date(Date.now() - 29 * 86400000) })).installed, true, 'used this month');
    assert.equal((await status({ desktopAppSeenAt: new Date(Date.now() - 31 * 86400000) })).installed, false, 'not used for a month: offer it again');
    const before = calls;
    await status({});
    assert.equal(calls, before, 'GitHub is asked at most once an hour');
  } finally {
    axios.get = realGet;
  }
});

test('the safety net returns only this person\'s unread notifications since the last one shown', async () => {
  const Notification = require('../models/Notification');
  const { recentForDesktop } = require('../services/desktopEvents');
  let seenFilter;
  Notification.find = (filter) => {
    seenFilter = filter;
    return { sort: () => ({ limit: () => ({ lean: async () => [
      { _id: 'n1', user: 'abel', text: 'Fix login', itTaskId: 't1', metadata: { taskGiven: true }, createdAt: new Date('2026-12-31T10:00:00Z') },
    ] }) }) };
  };
  const list = await recentForDesktop('abel', '2026-12-31T09:00:00.000Z');
  assert.equal(seenFilter.user, 'abel');
  assert.equal(seenFilter.read, false);
  assert.equal(seenFilter.createdAt.$gt.toISOString(), '2026-12-31T09:00:00.000Z');
  assert.deepEqual(list.map((n) => [n.id, n.urgent, n.taskGiven]), [['n1', true, true]]);

  await recentForDesktop('abel', 'not-a-date');
  assert.equal(seenFilter.createdAt, undefined);
});

// ---------- the app's background check ----------
const { feedToken, feedUser, desktopFeed, groupFor } = require('../services/desktopEvents');
const Notification = require('../models/Notification');

test('a feed token works only for the feed, not as a login', async () => {
  const token = feedToken('abel');
  assert.equal((await feedUser(token)).user._id, 'abel');
  assert.throws(() => jwt.verify(token, process.env.JWT_SECRET)); // the rest of the API refuses it
  assert.equal(await feedUser(jwt.sign({ id: 'abel' }, process.env.JWT_SECRET)), null); // a login token is not a feed token
  assert.equal(await feedUser(feedToken('gone')), null); // closed account
  assert.equal(await feedUser('nonsense'), null);
});

test('the feed starts from now on a new sign-in, then hands over new ones oldest first', async () => {
  const at = (s) => new Date(Date.UTC(2027, 0, 2, 10, 0, s));
  let asked = null;
  Notification.find = (filter) => { asked = filter; return { sort: () => ({ limit: () => ({ lean: async () => [
    { _id: 'n1', user: 'abel', text: 'Fix printer', category: 'tasks', itTaskId: 't2', createdAt: at(1) },
    { _id: 'n2', user: 'abel', text: 'Fix printer: moved to review', itTaskId: 't2', createdAt: at(2) },
  ] }) }) }; };
  const who = await feedUser(feedToken('abel'));

  const first = await desktopFeed(who, undefined);
  assert.deepEqual(first.notifications, []);
  assert.ok(!Number.isNaN(new Date(first.cursor).getTime()));
  assert.equal(first.token, undefined); // a fresh token is not renewed

  const next = await desktopFeed(who, at(0).toISOString());
  assert.deepEqual(asked.createdAt, { $gt: at(0) });
  assert.equal(asked.read, false);
  assert.deepEqual(next.notifications.map((n) => n.id), ['n1', 'n2']);
  assert.equal(next.cursor, at(2).toISOString());
  assert.equal(next.notifications[0].title, 'Task update');
  // Both are about the same task: the app shows them as one card.
  assert.equal(next.notifications[0].group, next.notifications[1].group);

  const renewed = await desktopFeed({ ...who, issuedAt: Date.now() - 8 * 86400000 }, at(2).toISOString());
  assert.equal((await feedUser(renewed.token)).user._id, 'abel');
});

test('the same message again is grouped, different ones are not', () => {
  assert.equal(groupFor({ text: 'Daily report is due' }), groupFor({ text: '  daily report  is due ' }));
  assert.notEqual(groupFor({ text: 'Daily report is due' }), groupFor({ text: 'Weekly report is due' }));
  assert.equal(groupFor({ text: 'x', taskId: 's1' }), 'tasks1');
});
