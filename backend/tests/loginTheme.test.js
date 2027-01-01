// The login page design: anyone can read it, only the IT Manager can change it.
// Runs without a database (models stubbed in memory).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';

const PortalSetting = require('../models/PortalSetting');
const AuditLog = require('../models/AuditLog');
const User = require('../models/user.model');
const loginTheme = require('../services/loginTheme');
const celebration = require('../services/celebration');
const presence = require('../services/portalPresence');

let doc = null; let reads = 0; let audits = [];
let party = null;
PortalSetting.findOne = ({ key }) => ({ lean: async () => { reads += 1; return key === 'login' ? doc : party; } });
PortalSetting.findOneAndUpdate = (f, { $set }) => ({ lean: async () => { if (f.key === 'celebration') { party = { ...f, ...$set }; return party; } doc = { ...f, ...$set, updatedAt: new Date() }; return doc; } });
AuditLog.create = async (row) => { audits.push(row); return row; };

const PEOPLE = {
  a1a1a1a1a1a1a1a1a1a1a1a1: { role: 'ITmanager', username: 'Manager', status: 'active' },
  b2b2b2b2b2b2b2b2b2b2b2b2: { role: 'IT', username: 'Officer', status: 'active' },
  c3c3c3c3c3c3c3c3c3c3c3c3: { role: 'HR', username: 'Hr', status: 'active' },
};
User.findById = (id) => {
  const person = PEOPLE[id] ? { _id: id, ...PEOPLE[id] } : null;
  const q = Promise.resolve(person); q.select = () => q; q.lean = () => q; q.populate = () => q;
  return q;
};
const [MANAGER, OFFICER, HR] = Object.keys(PEOPLE);

const app = express();
app.use(express.json());
app.use('/api/portal-settings', require('../routes/portalSettingsRoutes'));
let base; let server;
test.before(async () => { server = http.createServer(app); await new Promise((r) => { server.listen(0, r); }); base = `http://127.0.0.1:${server.address().port}/api/portal-settings/login`; });
test.after(() => server.close());
test.beforeEach(() => { doc = null; reads = 0; audits = []; loginTheme.forget(); party = null; celebration.forget(); presence.forget(); });

const put = (theme, id) => fetch(base, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...(id ? { Authorization: `Bearer ${jwt.sign({ id }, 'test-secret')}` } : {}) },
  body: JSON.stringify({ theme }),
});

test('anyone can read it, and it starts as Highlands', async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  const { at, ...body } = await res.json();
  assert.ok(Date.now() - new Date(at) < 5000);
  assert.deepEqual(body, { theme: 'highlands', online: null, celebration: null }); // no names for the public
});

test('many openings of the login page ask the database once', async () => {
  for (let k = 0; k < 5; k += 1) await fetch(base);
  assert.equal(reads, 2); // one for the design, one for the celebration
});

test('the IT Manager changes it, everyone sees it at once, and it is written down', async () => {
  await fetch(base);
  const res = await put('tower', MANAGER);
  assert.equal(res.status, 200);
  assert.equal((await (await fetch(base)).json()).theme, 'tower');
  assert.deepEqual([audits[0].before.theme, audits[0].after.theme], ['highlands', 'tower']);
});

test('every design on the settings page is accepted by the server', async () => {
  const listed = [...require('node:fs').readFileSync(require('node:path').join(__dirname, '../../frontend/src/login/themes.js'), 'utf8').matchAll(/\{ id: '([a-z]+)', name:/g)].map((m) => m[1]);
  assert.deepEqual(listed, loginTheme.THEMES);
  for (const theme of listed) assert.equal((await put(theme, MANAGER)).status, 200);
});

test('nobody else can change it', async () => {
  assert.equal((await put('tower', OFFICER)).status, 403);
  assert.equal((await put('tower', HR)).status, 403);
  assert.equal((await put('tower')).status, 401);
  assert.equal(doc, null);
});

test('unknown designs are refused, and an unknown saved one falls back', async () => {
  assert.equal((await put('<script>', MANAGER)).status, 400);
  assert.equal((await put({ $ne: 1 }, MANAGER)).status, 400);
  doc = { theme: 'removed-later' };
  loginTheme.forget();
  assert.equal((await (await fetch(base)).json()).theme, 'highlands');
});

const celebrate = (body, id) => fetch(base.replace('/login', '/celebration'), {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...(id ? { Authorization: `Bearer ${jwt.sign({ id }, 'test-secret')}` } : {}) },
  body: JSON.stringify(body),
});

test('the IT Manager starts and stops a celebration; the public sees the message but not who', async () => {
  assert.equal((await celebrate({ on: true, text: '  100 new   clients! ' }, MANAGER)).status, 200);
  const shown = (await (await fetch(base)).json()).celebration;
  assert.deepEqual(Object.keys(shown).sort(), ['text', 'until']);
  assert.equal(shown.text, '100 new clients!');
  assert.equal(audits[0].action, 'celebration_started');
  await celebrate({ on: false }, MANAGER);
  assert.equal((await (await fetch(base)).json()).celebration, null);
  assert.equal(audits[1].action, 'celebration_stopped');
});

test('nobody else can celebrate, and wrong input is refused', async () => {
  assert.equal((await celebrate({ on: true }, OFFICER)).status, 403);
  assert.equal((await celebrate({ on: true })).status, 401);
  assert.equal((await celebrate({ on: { $ne: 1 } }, MANAGER)).status, 400);
  assert.equal((await celebrate({ on: true, text: 'x'.repeat(61) }, MANAGER)).status, 400);
  assert.equal(party, null);
});

test('a celebration ends at midnight in Addis Ababa', async () => {
  const evening = Date.parse('2027-01-01T20:30:00Z'); // 23:30 in Addis Ababa
  assert.equal(celebration.endOfDay(evening).toISOString(), '2027-01-01T21:00:00.000Z');
  assert.equal(celebration.endOfDay(Date.parse('2027-01-01T21:00:00Z')).toISOString(), '2027-01-02T21:00:00.000Z');
  await celebration.setCelebration({ on: true }, 'Manager', evening);
  assert.ok(await celebration.getCelebration(evening + 29 * 60000));
  assert.equal(await celebration.getCelebration(evening + 31 * 60000), null);
});

test('people are counted once, written down rarely, and counted again only after a minute', async () => {
  const PortalPresence = require('../models/PortalPresence');
  const was = [presence.connected, PortalPresence.updateOne, PortalPresence.countDocuments];
  let writes = []; let counts = 0; let since = null;
  presence.connected = () => true; PortalPresence.createIndexes = async () => {};
  PortalPresence.updateOne = async (f) => { writes.push(f._id); };
  PortalPresence.countDocuments = async (f) => { counts += 1; since = f.lastSeenAt.$gt; return 7; };
  try {
    const t = 1e12;
    presence.seen(HR, t); presence.seen(HR, t + 1000); presence.seen(OFFICER, t);
    assert.deepEqual(writes, [HR, OFFICER]);
    presence.seen(HR, t + presence.WRITE_MS); assert.equal(writes.length, 3);
    assert.equal(await presence.onlineCount(t), 7); await presence.onlineCount(t + 1000);
    assert.equal(counts, 1); assert.equal(since.getTime(), t - presence.ONLINE_MS);
    PortalPresence.countDocuments = async () => { throw new Error('database away'); };
    assert.equal(await presence.onlineCount(t + presence.KEEP_MS), null);
  } finally { [presence.connected, PortalPresence.updateOne, PortalPresence.countDocuments] = was; }
});
