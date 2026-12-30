const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');
const DepartmentReport = require('../models/DepartmentReport');
const Notification = require('../models/Notification');
const service = require('../services/departmentReportService');

const id = (n) => String(n).padStart(24, '0');
const people = [
  { _id: id(1), role: 'COO', fullName: 'Chief' },
  { _id: id(2), role: 'salesmanager', fullName: 'Sales Head' },
  { _id: id(3), role: 'sales', fullName: 'Agent' },
  { _id: id(4), role: 'IT Manager', fullName: 'IT Head' },
];
const chain = (value) => ({ select: () => chain(value), lean: async () => structuredClone(value) });

test('departments, months and content', () => {
  assert.equal(service.departmentOf('IT Team Leader'), 'IT');
  assert.equal(service.departmentOf('SocialmediaManager'), 'Social Media');
  assert.equal(service.departmentOf('IT Staff'), null);
  assert.equal(service.departmentOf('sales'), null);
  const now = new Date('2026-12-31T22:00:00Z'); // already January in Ethiopia
  assert.equal(service.currentMonth(now), '2027-01');
  assert.equal(service.isValidMonth('2027-01', now), true);
  assert.equal(service.isValidMonth('2027-02', now), false);
  assert.equal(service.isValidMonth('2026-13', now), false);
  assert.equal(service.monthRange('2026-12').from.toISOString(), '2026-11-30T21:00:00.000Z');
  assert.equal(service.monthRange('2026-12').to.toISOString(), '2026-12-31T21:00:00.000Z');
  assert.ok(service.readContent({ summary: '  ' }).error);
  assert.ok(service.readContent({ summary: 'a'.repeat(4001) }).error);
  assert.equal(service.readContent({ summary: ' ok ', plans: { $gt: '' } }).content.plans, '');
});

test('a head sends, corrects and gets a review; others are refused', async (t) => {
  const store = new Map();
  const sent = [];
  t.mock.method(User, 'findById', async (key) => people.find((p) => p._id === key));
  t.mock.method(User, 'find', () => chain(people));
  t.mock.method(Notification, 'insertMany', async (docs) => { sent.push(...docs.map((d) => ({ ...d, createdAt: new Date() }))); });
  t.mock.method(Notification, 'find', () => chain(sent.filter((n) => n.metadata.reminder)));
  t.mock.method(DepartmentReport, 'findById', (key) => chain(store.get(key) || null));
  t.mock.method(DepartmentReport, 'find', () => chain([...store.values()]));
  t.mock.method(DepartmentReport, 'findOne', ({ _id, version }) => chain(store.get(_id)?.version === version ? store.get(_id) : null));
  t.mock.method(DepartmentReport, 'create', async (doc) => {
    if (store.has(doc._id)) throw Object.assign(new Error('duplicate'), { code: 11000 });
    store.set(doc._id, { version: 1, history: [], ...doc });
    return store.get(doc._id);
  });
  t.mock.method(DepartmentReport, 'findOneAndUpdate', async ({ _id, version }, { $set, $push }) => {
    const doc = store.get(_id);
    if (doc?.version !== version) return null;
    Object.assign(doc, $set);
    if ($push) doc.history.push($push.history);
    return doc;
  });
  // No database here: figures are read separately and may fail without breaking the reports.
  t.mock.method(console, 'error', () => {});
  for (const model of ['TrainingFollowup', 'Followup', 'Cost', 'ITReport', 'ITTask', 'ContentTrackerEntry', 'TradexFollowup', 'EnsraFollowup', 'TessbinExamRecord']) {
    t.mock.method(require(`../models/${model}`), 'countDocuments', async () => 5);
  }
  t.mock.method(require('../models/HrKpi'), 'findOne', () => ({ lean: async () => { throw new Error('offline'); } }));
  t.mock.method(require('../models/SalesCustomer'), 'aggregate', async () => { throw new Error('offline'); });
  t.mock.method(require('../models/SalesCustomer'), 'countDocuments', async () => { throw new Error('offline'); });

  const app = express();
  app.use(express.json());
  app.use('/r', require('../routes/departmentReportRoutes'));
  const server = app.listen(0);
  t.after(() => server.close());
  const call = async (user, method, path, body) => {
    const token = jwt.sign({ id: id(user) }, process.env.JWT_SECRET);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/r${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const month = service.currentMonth();
  const key = `${month}:Sales`;

  assert.equal((await call(3, 'GET', '/mine')).status, 403);
  assert.equal((await call(2, 'GET', '/')).status, 403);
  assert.equal((await call(2, 'POST', '/remind', { month })).status, 403);
  assert.equal((await call(2, 'PUT', `/${key}/review`, { version: 1 })).status, 403);
  assert.equal((await call(1, 'PUT', '/mine', { month, summary: 'x' })).status, 403);
  assert.equal((await call(2, 'PUT', '/mine', { month: '2999-01', summary: 'x' })).status, 400);
  assert.equal((await call(2, 'PUT', '/mine', { month, summary: '' })).status, 400);

  // The department comes from the role, never from the request.
  assert.equal((await call(2, 'PUT', '/mine', { month, department: 'IT', summary: 'First' })).status, 200);
  assert.deepEqual([...store.keys()], [key]);
  assert.equal(sent.at(-1).user, id(1));

  assert.equal((await call(2, 'PUT', '/mine', { month, summary: 'Clash' })).status, 409);
  assert.equal(store.get(key).summary, 'First');
  assert.equal((await call(2, 'PUT', '/mine', { month, version: 1, summary: 'Second' })).status, 200);
  assert.equal(store.get(key).version, 2);
  assert.equal(store.get(key).history[0].summary, 'First');

  assert.equal((await call(1, 'PUT', `/${key}/review`, { version: 1, feedback: 'Old' })).status, 409);
  assert.equal((await call(1, 'PUT', `/${key}/review`, { version: 2, feedback: 'Good work' })).status, 200);
  assert.equal(String(sent.at(-1).user), id(2));
  assert.equal(store.get(key).feedback, 'Good work');

  const reminded = (await call(1, 'POST', '/remind', { month })).body;
  assert.deepEqual(reminded.reminded, ['IT']); // Sales has sent; the others have no head
  assert.equal((await call(1, 'POST', '/remind', { month })).body.people, 0);

  const { status, body } = await call(1, 'GET', `/?month=${month}`);
  assert.equal(status, 200);
  const find = (name) => body.departments.find((d) => d.department === name);
  assert.equal(body.departments.length, service.DEPARTMENTS.length);
  assert.equal(find('Sales').report.summary, 'Second');
  assert.deepEqual(find('IT').leaders, ['IT Head']);
  assert.equal(find('IT').report, null);
  assert.ok(find('IT').remindedAt);
  assert.equal(find('IT').recorded[0].value, 5);
  assert.deepEqual(find('HR').recorded, []);
});
