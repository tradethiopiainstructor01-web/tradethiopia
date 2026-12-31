const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

// Real service; the database and the socket server are replaced.
const Notification = require('../models/Notification');
const User = require('../models/user.model');
const { setAlertCheckServer, sendChecks, recordReceipt, TEXT } = require('../services/alertCheck');

const id = () => new mongoose.Types.ObjectId();
const abel = id();
const sara = id();
const gone = id();
const users = [
  { _id: abel, status: 'active' },
  { _id: sara, status: 'active' },
  { _id: gone, status: 'active', resignedAt: new Date() },
];
User.find = (filter) => ({ select: () => ({ lean: async () => users.filter((u) => filter._id.$in.map(String).includes(String(u._id))) }) });

let inserted = [];
Notification.insertMany = async (docs) => { inserted = docs; return docs; };

// Abel's app is connected, Sara's is not.
setAlertCheckServer({ in: (room) => ({ fetchSockets: async () => (room === `desktop:${abel}` ? [{}] : []) }) });

const boss = { _id: id(), fullName: 'Hana Bekele' };

test('the alert reads like a real notification and links to its own page', async () => {
  const { sent } = await sendChecks(boss, [String(abel)]);
  assert.equal(sent, 1);
  const [doc] = inserted;
  assert.equal(doc.text, TEXT);
  assert.doesNotMatch(doc.text, /test/i);
  assert.equal(doc.link, `/alert-received/${doc._id}`);
  assert.equal(doc.metadata.alertCheck, true);
  assert.equal(doc.metadata.sentByName, 'Hana Bekele');
  assert.equal(doc.metadata.urgent, false);
});

test('records whether each person\'s app was running when it was sent', async () => {
  await sendChecks(boss, [String(abel), String(sara)]);
  const byUser = Object.fromEntries(inserted.map((d) => [String(d.user), d.metadata.appOnline]));
  assert.deepEqual(byUser, { [abel]: true, [sara]: false });
});

test('urgent is passed on, so the app shows the centred notice', async () => {
  await sendChecks(boss, [String(sara)], { urgent: true });
  assert.equal(inserted[0].metadata.urgent, true);
});

test('skips resigned people, duplicates and invalid ids', async () => {
  const { sent } = await sendChecks(boss, [String(abel), String(abel), String(gone), 'nonsense']);
  assert.equal(sent, 1);
});

test('an empty choice is refused', async () => {
  await assert.rejects(sendChecks(boss, []), (e) => e.status === 400);
});

test('only the person it was sent to can report it, and only known stages', async () => {
  const updates = [];
  Notification.updateOne = async (filter, update) => { updates.push([filter, update]); };
  Notification.findOne = () => ({ select: () => ({ lean: async () => ({ metadata: { sentByName: 'Hana Bekele' }, createdAt: new Date() }) }) });
  const check = id();

  assert.equal(await recordReceipt(abel, String(check), 'deleted'), null);
  assert.equal(updates.length, 0);

  const answer = await recordReceipt(abel, String(check), 'opened');
  assert.equal(answer.sentBy, 'Hana Bekele');
  // Opened: marks opened (and read), and on screen if the app had not said so.
  assert.equal(updates.length, 2);
  for (const [filter] of updates) {
    assert.equal(String(filter.user), String(abel));
    assert.equal(filter['metadata.alertCheck'], true);
  }
  assert.equal(updates[0][1].$set.read, true);
  assert.ok(updates[0][1].$set['metadata.openedAt'] instanceof Date);
  assert.ok(updates[1][1].$set['metadata.shownAt'] instanceof Date);
});
