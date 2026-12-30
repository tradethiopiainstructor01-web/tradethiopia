const test = require('node:test');
const assert = require('node:assert/strict');
process.env.IT_VAULT_KEY = process.env.IT_VAULT_KEY || 'test-only';

// Real models, hooks and service; the database and the push services are replaced.
const webpush = require('web-push');
const PushKey = require('../models/PushKey');
const PushSubscription = require('../models/PushSubscription');
const { isPushEndpoint, subscribe, pushNotifications, getKeys } = require('../services/webPush');

let devices = [];
let sent = [];
let answer = async () => {};
let stored = null;
PushKey.init = async () => {};
PushKey.findOne = () => ({ lean: async () => stored });
PushKey.create = async (row) => { stored = row; return { toObject: () => row }; };
PushSubscription.find = ({ user }) => ({ lean: async () => devices.filter((d) => d.user === String(user)) });
PushSubscription.deleteOne = async ({ _id }) => { devices = devices.filter((d) => d._id !== _id); };
webpush.sendNotification = async (sub, payload) => { sent.push([sub.endpoint, JSON.parse(payload)]); return answer(sub); };

const reset = () => { sent = []; answer = async () => {}; devices = [{ _id: 1, user: 'abel', endpoint: 'phone' }, { _id: 2, user: 'abel', endpoint: 'laptop' }, { _id: 3, user: 'sara', endpoint: 'sara-pc' }]; };

test('only real push services are accepted', async () => {
  ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x', 'https://web.push.apple.com/x'].forEach((u) => assert.equal(isPushEndpoint(u), true, u));
  ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evilpush.apple.com/x', 'https://fcm.googleapis.com:8443/x', '', null].forEach((u) => assert.equal(isPushEndpoint(u), false, String(u)));
  await assert.rejects(subscribe('abel', { endpoint: 'https://10.0.0.1/x', keys: { p256dh: 'a', auth: 'b' } }), { status: 400 });
});

test('a new task reaches every device of that person and nobody else', async () => {
  reset();
  await pushNotifications([
    { user: 'abel', text: 'You have been assigned to IT task: Move.', link: '/it?tab=projects&task=1', itTaskId: '1', metadata: { taskGiven: true } },
    { user: 'sara', text: 'Task workflow changed', metadata: {} },
  ]);
  assert.deepEqual(sent.map((s) => s[0]).sort(), ['laptop', 'phone']);
  assert.deepEqual(sent[0][1], { title: 'New task for you', body: 'You have been assigned to IT task: Move.', url: '/it?tab=projects&task=1', tag: 'task-1' });
});

test('a removed browser is forgotten; a temporary failure is not', async () => {
  reset();
  answer = async (s) => { throw Object.assign(new Error('no'), { statusCode: s.endpoint === 'phone' ? 410 : 503 }); };
  await pushNotifications([{ user: 'abel', text: 'x', metadata: { taskGiven: true } }]);
  assert.deepEqual(devices.map((d) => d.endpoint), ['laptop', 'sara-pc']);
});

test('the private key is stored encrypted', async () => {
  const keys = await getKeys();
  assert.ok(keys.privateKey && !JSON.stringify(stored).includes(keys.privateKey));
});
