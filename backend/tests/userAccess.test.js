// Calls the real routers over HTTP. The database is stubbed, so nothing is read or written.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');
const Social = require('../models/SocialAccountCredential');
const { filterSelfUpdate } = require('../middleware/userAccess');

const id = (n) => String(n).padStart(24, '0');
const accounts = Object.fromEntries(
  ['admin', 'sales', 'CustomerSuccessManager', 'customerservice', 'IT Manager', 'IT Staff', 'socialmedia']
    .map((role, i) => [role, { _id: id(i + 1), role, status: 'active' }])
);

const query = (value) => ({ select: async () => value, then: (ok, fail) => Promise.resolve(value).then(ok, fail) });
User.findById = (userId) => query(Object.values(accounts).find((a) => a._id === String(userId)) || null);
let written = null;
User.findByIdAndUpdate = (userId, body) => {
  written = body;
  return { select: async () => ({ toObject: () => ({ _id: userId }) }) };
};
User.findByIdAndDelete = async () => ({});
Social.find = () => ({ sort: () => ({ lean: async () => [] }) });

const app = express();
app.use(express.json());
app.use('/users', require('../routes/user.route'));
app.use('/social', require('../routes/socialAccountCredentialRoutes'));

let server;
// Set after the models load: the handlers check for a live connection.
Object.defineProperty(mongoose.connection, 'readyState', { get: () => 1 });

test.before(() => { server = app.listen(0); });
test.after(() => server.close());

const call = async (method, path, as, body) => {
  written = null;
  const headers = { 'Content-Type': 'application/json' };
  if (as) headers.Authorization = `Bearer ${jwt.sign({ id: accounts[as]._id }, process.env.JWT_SECRET)}`;
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method, headers, body: body && JSON.stringify(body),
  });
  return res.status;
};
const userPath = (role) => `/users/${accounts[role]._id}`;

test('requests without a login are refused', async () => {
  const routes = [
    ['GET', '/users'], ['GET', '/users/count'], ['GET', '/users/hr-stats'], ['POST', '/users'],
    ['PUT', userPath('sales')], ['PUT', `/users/info/${id(2)}`], ['DELETE', userPath('sales')],
    ['GET', '/social'], ['POST', '/social'], ['PUT', `/social/${id(1)}`], ['DELETE', `/social/${id(1)}`],
  ];
  for (const [method, path] of routes) {
    assert.equal(await call(method, path), 401, `${method} ${path}`);
  }
});

test('an employee cannot manage others or promote themselves', async () => {
  assert.equal(await call('POST', '/users', 'sales', { role: 'admin' }), 403);
  assert.equal(await call('PUT', userPath('admin'), 'sales', { password: 'x' }), 403);
  assert.equal(await call('DELETE', userPath('admin'), 'sales'), 403);
  for (const change of [{ role: 'admin' }, { salary: 1 }, { examBypass: true }, { examStatus: 'on' }]) {
    assert.equal(await call('PUT', userPath('sales'), 'sales', change), 403, JSON.stringify(change));
    assert.equal(await call('PUT', `/users/info/${accounts.sales._id}`, 'sales', change), 403);
  }
});

test('an employee can edit their profile; unknown fields are dropped', async () => {
  assert.equal(await call('PUT', userPath('sales'), 'sales', { phone: '1', $set: { role: 'admin' } }), 200);
  assert.deepEqual(written, { phone: '1' });
});

test('onboarding: completion can be reported, activation needs HR approval', () => {
  const pending = { role: 'sales', status: 'inactive', examStatus: 'off' };
  assert.ok(filterSelfUpdate(pending, { trainingStatus: 'completed' }).body);
  assert.ok(filterSelfUpdate(pending, { examStatus: 'completed' }).body);
  assert.ok(filterSelfUpdate(pending, { status: 'active', examStatus: 'on' }).error);
  const approved = { ...pending, examStatus: 'approved' };
  assert.ok(filterSelfUpdate(approved, { status: 'active', examStatus: 'on' }).body);
});

test('team managers stay inside their team', async () => {
  for (const [manager, member] of [['CustomerSuccessManager', 'customerservice'], ['IT Manager', 'IT Staff']]) {
    assert.equal(await call('PUT', userPath(member), manager, { status: 'inactive' }), 200);
    assert.equal(await call('PUT', userPath(member), manager, { role: 'admin' }), 403);
    assert.equal(await call('PUT', userPath('admin'), manager, { password: 'x' }), 403);
    assert.equal(await call('DELETE', userPath('sales'), manager), 403);
    assert.equal(await call('POST', '/users', manager, { role: 'admin' }), 403);
  }
});

test('admin keeps full control', async () => {
  assert.equal(await call('PUT', userPath('sales'), 'admin', { role: 'finance' }), 200);
  assert.equal(await call('DELETE', userPath('sales'), 'admin'), 200);
});

test('social passwords are limited to social media roles and admin', async () => {
  assert.equal(await call('GET', '/social', 'sales'), 403);
  assert.equal(await call('GET', '/social', 'socialmedia'), 200);
  assert.equal(await call('GET', '/social', 'admin'), 200);
});
