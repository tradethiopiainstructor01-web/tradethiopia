// Calls the real routers over HTTP. Only the login lookup is stubbed; no request
// in here is allowed to get as far as reading or writing records.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');
const { managersOnly, canBulkEmail } = require('../middleware/recordAccess');
const { buildBulkEmail } = require('../utils/bulkEmail');

const sales = { _id: '0'.repeat(23) + '1', role: 'sales' };
User.findById = async () => sales;

const files = ['buyerRoutes', 'sellerRoutes', 'b2bMatchingRoutes', 'savedMatchRoutes', 'customerFollowRoutes',
  'followupRoutes', 'trainingFollowupRoutes', 'ensraFollowupRoutes', 'tradexFollowupRoutes', 'productFollowupRoutes'];
const routers = files.map((name) => [name, require(`../routes/${name}`)]);

const app = express();
app.use(express.json());
for (const [name, router] of routers) app.use(`/${name}`, router);

const endpoints = routers.flatMap(([name, router]) => router.stack
  .filter((layer) => layer.route)
  .flatMap((layer) => Object.keys(layer.route.methods).map((method) => ({
    method: method.toUpperCase(),
    pattern: layer.route.path,
    path: `/${name}${layer.route.path.replace(/:\w+/g, '0'.repeat(24))}`,
  }))));

let server;
test.before(() => { server = app.listen(0); });
test.after(() => server.close());

const call = async (method, path, token) => {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers })).status;
};

test('every record route refuses a request without a login', async () => {
  assert.ok(endpoints.length > 50, `only found ${endpoints.length} endpoints`);
  for (const { method, path } of endpoints) {
    assert.equal(await call(method, path), 401, `${method} ${path}`);
  }
});

test('an agent cannot delete records or bulk import', async () => {
  const token = jwt.sign({ id: sales._id }, process.env.JWT_SECRET);
  const restricted = endpoints.filter(({ method, pattern }) =>
    (method === 'DELETE' && ['/:id', '/lead-international/:id'].includes(pattern))
    || ['/import-b2b', '/lead-international/import'].includes(pattern));
  assert.equal(restricted.length, 12);
  for (const { method, path } of restricted) {
    assert.equal(await call(method, path, token), 403, `${method} ${path}`);
  }
});

test('managers and administrators pass the manager check', () => {
  for (const role of ['admin', 'HR', 'COO', 'salesmanager', 'CustomerSuccessManager', 'supervisor']) {
    let passed = false;
    managersOnly({ user: { role } }, {}, () => { passed = true; });
    assert.ok(passed, role);
  }
});

test('agents and managers may send bulk email; other staff may not', () => {
  const allowed = (role) => {
    let passed = false;
    const res = { status: () => ({ json: () => {} }) };
    canBulkEmail({ user: { role } }, res, () => { passed = true; });
    return passed;
  };
  for (const role of ['sales', 'customerservice', 'salesmanager', 'CustomerSuccessManager', 'admin']) {
    assert.ok(allowed(role), role);
  }
  for (const role of ['reception', 'IT Staff', 'Instructor', 'TradeXTV']) {
    assert.ok(!allowed(role), role);
  }
});

test('bulk email hides recipients, fixes the sender and escapes HTML', () => {
  const mail = buildBulkEmail({
    recipients: ['a@example.com', 'b@example.com', 'a@example.com', ''],
    subject: 'Hello',
    body: '<a href="http://bad">pay</a>\nThanks',
    from: 'company@example.com',
    replyTo: 'agent@example.com',
  });
  assert.equal(mail.from, 'company@example.com');
  assert.equal(mail.to, 'company@example.com');
  assert.deepEqual(mail.bcc, ['a@example.com', 'b@example.com']);
  assert.equal(mail.replyTo, 'agent@example.com');
  assert.ok(!mail.html.includes('<a '));
  assert.ok(mail.html.includes('<br>'));
});
