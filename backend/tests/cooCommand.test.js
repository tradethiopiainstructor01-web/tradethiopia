const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');
const svc = require('../services/cooCommandService');

const id = (n) => String(n).padStart(24, '0');

test('people are placed in a department by what HR recorded, else by role', () => {
  assert.equal(svc.memberDepartment({ department: 'Reception', role: 'reception' }), 'Customer Success');
  assert.equal(svc.memberDepartment({ department: 'ensra', role: 'employee' }), 'ENISRA');
  assert.equal(svc.memberDepartment({ department: '', role: 'IT Officer' }), 'IT');
  assert.equal(svc.memberDepartment({ role: 'salesmanager' }), 'Sales');
  assert.equal(svc.memberDepartment({ role: 'COO' }), null);
  assert.equal(svc.memberDepartment({ department: 'Somewhere else', role: 'employee' }), null);
  assert.equal(svc.isLeaderOf({ role: 'IT Manager' }, 'IT'), true);
  assert.equal(svc.isLeaderOf({ role: 'IT Officer' }, 'IT'), false);
  assert.equal(svc.isExecutive({ role: 'COO' }), true);
  assert.equal(svc.isExecutive({ role: 'coo2' }), true);
  assert.equal(svc.isExecutive({ role: 'salesmanager' }), false);
});

test('an order moves along as its pieces are done', () => {
  assert.equal(svc.settledStatus({ status: 'issued', items: [] }), 'issued');
  assert.equal(svc.settledStatus({ status: 'issued', acknowledgedAt: new Date(), items: [] }), 'acknowledged');
  assert.equal(svc.settledStatus({ status: 'acknowledged', items: [{ status: 'todo' }] }), 'acknowledged');
  assert.equal(svc.settledStatus({ status: 'acknowledged', items: [{ status: 'doing' }, { status: 'todo' }] }), 'in_progress');
  assert.equal(svc.settledStatus({ status: 'in_progress', items: [{ status: 'done' }, { status: 'done' }] }), 'done');
  assert.equal(svc.settledStatus({ status: 'cancelled', items: [{ status: 'done' }] }), 'cancelled');
  assert.equal(svc.settledStatus({ status: 'done', items: [] }), 'done');
  assert.equal(svc.progressOf({ items: [{ status: 'done' }, { status: 'todo' }, { status: 'doing' }, { status: 'done' }] }), 50);
  assert.equal(svc.progressOf({ items: [] }), 0);
  assert.equal(svc.progressOf({ status: 'done', items: [] }), 100);
});

test('health goes down with each risk, worst first', () => {
  const calm = svc.assessHealth({ headcount: 5, leaders: 1, openTasks: 4, doneLast30: 6 });
  assert.equal(calm.score, 100);
  assert.equal(calm.level, 'good');
  assert.deepEqual(calm.risks, []);

  const troubled = svc.assessHealth({
    headcount: 4, leaders: 0, openTasks: 10, overdueTasks: 5, doneLast30: 0,
    overdueDirectives: 1, unacknowledged: 2, lastReportMissing: true, lastMonth: '2026-12',
  });
  assert.equal(troubled.level, 'at_risk');
  assert.ok(troubled.score < 55);
  assert.equal(troubled.risks[0].severity, 'high');
  assert.ok(troubled.risks.some((r) => /2026-12/.test(r.message)));
  assert.ok(troubled.risks.some((r) => /not been picked up/.test(r.message)));
  assert.equal(svc.assessHealth({ headcount: 3, leaders: 1, openTasks: 10, overdueTasks: 1, doneLast30: 3 }).risks[0].severity, 'medium');
  assert.equal(svc.assessHealth({ headcount: 0, leaders: 0 }).score, 60);
});

test('orders are read safely', () => {
  assert.ok(svc.readDirective({ title: '  ', department: 'Sales' }).error);
  assert.ok(svc.readDirective({ title: 'Go', department: 'Nowhere' }).error);
  assert.ok(svc.readDirective({ title: 'Go', department: 'Sales', dueDate: 'soon' }).error);
  const { fields } = svc.readDirective({ title: ' Close Q1 ', department: 'customer success', priority: 'urgent', kind: 'plan', dueDate: '2027-02-01', status: 'done' });
  assert.equal(fields.title, 'Close Q1');
  assert.equal(fields.department, 'Customer Success');
  assert.equal(fields.priority, 'urgent');
  assert.equal(fields.kind, 'plan');
  assert.equal(fields.status, undefined);
  assert.equal(svc.readDirective({ title: 'x', department: 'IT', priority: { $ne: 1 } }).fields.priority, 'normal');
  assert.deepEqual(svc.readDirective({ priority: 'high' }, { partial: true }).fields, { priority: 'high' });
  assert.equal(svc.previousMonth('2027-01'), '2026-12');
  assert.equal(svc.unacknowledgedLong({ status: 'issued', createdAt: new Date(Date.now() - 3 * svc.DAY) }), true);
  assert.equal(svc.unacknowledgedLong({ status: 'acknowledged', createdAt: new Date(Date.now() - 3 * svc.DAY) }), false);
});

test('only the COO, CEO and admins see departments and give orders', async (t) => {
  const people = { [id(1)]: { _id: id(1), role: 'COO' }, [id(2)]: { _id: id(2), role: 'sales' }, [id(3)]: { _id: id(3), role: 'salesmanager' } };
  t.mock.method(User, 'findById', async (userId) => people[String(userId)] || null);

  const app = express();
  app.use(express.json());
  app.use('/api/coo-command', require('../routes/cooCommandRoutes'));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/coo-command`;
  const call = (method, path, who, body) => fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(who ? { Authorization: `Bearer ${jwt.sign({ id: who }, process.env.JWT_SECRET)}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  try {
    assert.equal((await call('GET', '/departments')).status, 401);
    assert.equal((await call('GET', '/directives')).status, 401);
    assert.equal((await call('GET', '/departments', id(2))).status, 403);
    assert.equal((await call('GET', '/departments/Sales', id(3))).status, 403);
    assert.equal((await call('POST', '/directives', id(3), { title: 'x', department: 'Sales' })).status, 403);
    assert.equal((await call('POST', '/directives', id(1), { title: '', department: 'Sales' })).status, 400);
    assert.equal((await call('GET', '/team', id(2))).status, 403);
    assert.equal((await call('PATCH', '/directives/not-an-id', id(1), {})).status, 404);
  } finally {
    server.close();
  }
});

test('the snapshot counts work, overdue items and risks per department', async (t) => {
  const Task = require('../models/Task');
  const ITTask = require('../models/ITTask');
  const CooDirective = require('../models/CooDirective');
  const DepartmentReport = require('../models/DepartmentReport');
  const EmployeeRequest = require('../models/EmployeeRequest');
  const chain = (value) => {
    const q = { select: () => q, sort: () => q, limit: () => q, lean: async () => structuredClone(value) };
    return q;
  };
  const now = new Date('2027-01-20T09:00:00Z');
  const past = new Date('2027-01-05T00:00:00Z');
  const future = new Date('2027-02-05T00:00:00Z');
  t.mock.method(User, 'find', () => chain([
    { _id: id(10), fullName: 'Sales Head', role: 'salesmanager' },
    { _id: id(11), fullName: 'Agent A', role: 'sales' },
    { _id: id(12), fullName: 'Agent B', role: 'employee', department: 'sales' },
    { _id: id(20), fullName: 'Dev', role: 'IT Officer' },
    { _id: id(30), fullName: 'Chief', role: 'COO' },
  ]));
  t.mock.method(Task, 'find', (filter) => chain(filter.status === 'Completed'
    ? [{ assignedTo: id(11) }]
    : [
      { _id: id(100), title: 'Call list', assignedTo: id(11), status: 'Pending', priority: 'High', dueDate: past },
      { _id: id(101), title: 'Quotes', assignedTo: id(12), status: 'In Progress', priority: 'Low', dueDate: future },
      { _id: id(102), title: 'Not ours', assignedTo: id(30), status: 'Pending', dueDate: past },
    ]));
  t.mock.method(ITTask, 'find', (filter) => chain(filter.status === 'done' ? [] : [
    { _id: id(200), taskName: 'Fix login', assignedTo: [id(20)], status: 'ongoing', endDate: past },
    { _id: id(201), taskName: 'New page', assignedTo: [], status: 'pending' },
  ]));
  t.mock.method(CooDirective, 'find', () => chain([
    { _id: id(300), title: 'Push Q1 sales', department: 'Sales', status: 'in_progress', priority: 'high', dueDate: past,
      createdAt: past, items: [{ _id: id(301), title: 'Calls', status: 'done' }, { _id: id(302), title: 'Visits', status: 'blocked', dueDate: past }] },
  ]));
  t.mock.method(DepartmentReport, 'find', () => chain([{ department: 'Sales', month: '2026-12', submittedAt: past }]));
  t.mock.method(EmployeeRequest, 'aggregate', async () => [{ _id: 'Sales', count: 2 }]);

  const { loadSnapshot } = require('../controllers/cooCommandController');
  const snapshot = await loadSnapshot(now);
  const sales = snapshot.departments.find((d) => d.name === 'Sales');
  assert.equal(sales.stats.headcount, 3);
  assert.equal(sales.stats.leaders, 1);
  assert.equal(sales.stats.openTasks, 2);
  assert.equal(sales.stats.overdueTasks, 1);
  assert.equal(sales.stats.doneLast30, 1);
  assert.equal(sales.stats.overdueDirectives, 1);
  assert.equal(sales.stats.blockedItems, 1);
  assert.equal(sales.stats.orderProgress, 50);
  assert.equal(sales.stats.pendingRequests, 2);
  assert.equal(sales.stats.lastReportMissing, false);
  assert.equal(sales.directives[0].items[1].overdue, true);

  const it = snapshot.departments.find((d) => d.name === 'IT');
  assert.equal(it.stats.openTasks, 2);
  assert.equal(it.stats.unassignedIt, 1);
  assert.equal(it.stats.leaders, 0);
  assert.equal(it.stats.lastReportMissing, true);
  assert.equal(it.health.risks[0].severity, 'high');
  assert.equal(it.members[0].overdue, 1);
});
