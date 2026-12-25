// Calls the real user routes over HTTP. The database is stubbed, so nothing is read or written.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');

const id = (n) => String(n).padStart(24, '0');
const accounts = {
  hr: { _id: id(1), role: 'HR', status: 'active', fullName: 'Helen HR' },
  sales: { _id: id(2), role: 'sales', status: 'active', fullName: 'Sara Sales', hireDate: new Date('2026-03-01T09:00:00Z') },
  manager: { _id: id(3), role: 'salesmanager', status: 'active' },
};

const query = (value) => ({ select: async () => value, then: (ok, fail) => Promise.resolve(value).then(ok, fail) });
User.findById = (userId) => query(Object.values(accounts).find((a) => a._id === String(userId)) || null);
let written = [];
User.findByIdAndUpdate = (userId, update) => {
  written.push(update);
  return { select: async () => ({ _id: userId }) };
};

const app = express();
app.use(express.json());
app.use('/users', require('../routes/user.route'));
Object.defineProperty(mongoose.connection, 'readyState', { get: () => 1 });

let server;
test.before(() => { server = app.listen(0); });
test.after(() => server.close());

const call = async (method, path, as, body) => {
  written = [];
  const headers = { 'Content-Type': 'application/json' };
  if (as) headers.Authorization = `Bearer ${jwt.sign({ id: accounts[as]._id }, process.env.JWT_SECRET)}`;
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const today = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() + 3 * 3600000 - n * 86400000).toISOString().slice(0, 10);
const resign = `/users/${id(2)}/resignation`;

test('only HR and admin record a resignation', async () => {
  assert.equal((await call('PUT', resign, null, { date: today() })).status, 401);
  assert.equal((await call('PUT', resign, 'sales', { date: today() })).status, 403);
  assert.equal((await call('PUT', resign, 'manager', { date: today() })).status, 403);
  assert.equal((await call('DELETE', resign, 'manager')).status, 403);
  assert.equal(written.length, 0);
});

test('a resignation needs a real date, not in the future and not before the hire date', async () => {
  for (const date of ['', 'soon', '2026-02-30', daysAgo(-1), '2026-02-27']) {
    const { status } = await call('PUT', resign, 'hr', { date });
    assert.equal(status, 400, `date ${date}`);
  }
  assert.equal((await call('PUT', resign, 'hr', { date: today(), note: 'x'.repeat(501) })).status, 400);
  assert.equal((await call('PUT', `/users/${id(1)}/resignation`, 'hr', { date: today() })).status, 403, 'not your own account');
  assert.equal(written.length, 0, 'nothing is saved when refused');
});

test('recording a resignation makes the account inactive and keeps a history', async () => {
  const { status } = await call('PUT', resign, 'hr', { date: daysAgo(2), note: '  Moved abroad  ' });
  assert.equal(status, 200);
  const [{ $set, $push }] = written;
  assert.equal($set.status, 'inactive');
  assert.equal(new Date($set.resignedAt.getTime() + 3 * 3600000).toISOString().slice(0, 10), daysAgo(2));
  assert.equal($set.resignationNote, 'Moved abroad');
  assert.equal(String($set.resignationRecordedBy), id(1));
  assert.equal($push.resignationHistory.action, 'resigned');
  assert.equal($push.resignationHistory.byName, 'Helen HR');
});

test('undo clears the resignation but keeps the account inactive and the history', async () => {
  assert.equal((await call('DELETE', resign, 'hr')).status, 400, 'not resigned yet');
  accounts.sales.resignedAt = new Date();
  accounts.sales.resignationNote = 'Moved abroad';
  try {
    assert.equal((await call('DELETE', resign, 'hr')).status, 200);
    const [{ $set, $push }] = written;
    assert.equal($set.resignedAt, null);
    assert.equal($set.status, undefined, 'still inactive');
    assert.deepEqual([$push.resignationHistory.action, $push.resignationHistory.note], ['undone', 'Moved abroad']);
  } finally {
    delete accounts.sales.resignedAt;
    delete accounts.sales.resignationNote;
  }
});

test('the general update cannot set a resignation, and activating ends one', async () => {
  await call('PUT', `/users/${id(2)}`, 'hr', { fullName: 'Sara', resignedAt: new Date(), resignationHistory: [] });
  assert.equal(written[0].resignedAt, undefined);
  assert.equal(written[0].resignationHistory, undefined);

  accounts.sales.resignedAt = new Date();
  try {
    await call('PUT', `/users/${id(2)}`, 'hr', { status: 'active' });
    assert.equal(written[0].resignedAt, null);
    assert.equal(written[0].$push.resignationHistory.action, 'reactivated');
    await call('PUT', `/users/info/${id(2)}`, 'hr', { status: 'inactive', resignedAt: null });
    assert.equal('resignedAt' in written[0], false, 'deactivating leaves the resignation alone');
  } finally {
    delete accounts.sales.resignedAt;
  }
});

test('a resigned person cannot log in, and an earlier login stops working', async () => {
  const person = { _id: id(2), email: 'sara@example.com', role: 'sales', status: 'inactive', matchPassword: async (p) => p === 'right' };
  const originalFindOne = User.findOne;
  User.findOne = async () => person;
  try {
    const login = (password) => call('POST', '/users/login', null, { email: 'sara@example.com', password });
    assert.equal((await login('right')).status, 200, 'not resigned: login works as before');

    person.resignedAt = new Date();
    assert.equal((await login('wrong')).status, 401, 'a wrong password says nothing about the account');
    const refused = await login('right');
    assert.equal(refused.status, 403);
    assert.match(refused.body.message, /resigned/);
    assert.equal(refused.body.token, undefined);

    accounts.sales.resignedAt = new Date();
    const old = await call('GET', '/users/me', 'sales');
    assert.equal(old.status, 401);
    assert.match(old.body.message, /resigned/);
  } finally {
    User.findOne = originalFindOne;
    delete accounts.sales.resignedAt;
  }
});
