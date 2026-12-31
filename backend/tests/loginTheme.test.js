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

let doc = null; let reads = 0; let audits = [];
PortalSetting.findOne = () => ({ lean: async () => { reads += 1; return doc; } });
PortalSetting.findOneAndUpdate = (f, { $set }) => ({ lean: async () => { doc = { ...f, ...$set, updatedAt: new Date() }; return doc; } });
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
test.beforeEach(() => { doc = null; reads = 0; audits = []; loginTheme.forget(); });

const put = (theme, id) => fetch(base, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...(id ? { Authorization: `Bearer ${jwt.sign({ id }, 'test-secret')}` } : {}) },
  body: JSON.stringify({ theme }),
});

test('anyone can read it, and it starts as Highlands', async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { theme: 'highlands' }); // no name or date for the public
});

test('many openings of the login page ask the database once', async () => {
  for (let k = 0; k < 5; k += 1) await fetch(base);
  assert.equal(reads, 1);
});

test('the IT Manager changes it, everyone sees it at once, and it is written down', async () => {
  await fetch(base);
  const res = await put('tower', MANAGER);
  assert.equal(res.status, 200);
  assert.equal((await (await fetch(base)).json()).theme, 'tower');
  assert.deepEqual([audits[0].before.theme, audits[0].after.theme], ['highlands', 'tower']);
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
