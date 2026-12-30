const test = require('node:test');
const assert = require('node:assert/strict');

// Real ITTask documents and hooks; only the database calls are replaced.
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const Project = require('../models/Project');
const itRoles = require('../services/itRoles');

const ids = { manager: '650000000000000000000001', abel: '650000000000000000000002', sara: '650000000000000000000003' };
const team = [
  { _id: ids.manager, fullName: 'Manager One', role: 'IT Manager', status: 'active' },
  { _id: ids.abel, fullName: 'Abel', role: 'IT Officer', status: 'active' },
  { _id: ids.sara, fullName: 'Sara', role: 'IT Officer', status: 'active' },
];
const query = (value) => {
  const q = { select: () => q, lean: () => q, sort: () => q, then: (ok, no) => Promise.resolve(value).then(ok, no) };
  return q;
};

let saved = [];
let notified = [];
let failOn = '';
let counter = 0;
User.find = () => query(team);
Notification.insertMany = async (list) => { notified.push(...list); return []; };
ITTask.prototype.save = async function save() {
  await this.validate();
  if (this.assignedTo.includes(failOn)) throw new Error('database down');
  saved.push(this);
  return this;
};
ITTask.deleteMany = async ({ _id }) => {
  const gone = _id.$in.map(String);
  saved = saved.filter((t) => !gone.includes(String(t._id)));
};
Project.findById = () => query({ _id: '650000000000000000000009', key: 'WEB' });
Project.findByIdAndUpdate = () => { counter += 1; return query({ issueCounter: counter }); };
itRoles.managerAssigneeError = async () => '';

const { createTask, _helpers } = require('../controllers/it.controller');

const post = async (body) => {
  saved = []; notified = []; counter = 0;
  const out = {};
  const res = { status(code) { out.code = code; return this; }, json(b) { out.body = b; return this; } };
  const user = { ...team[0], id: ids.manager };
  await createTask({ user, body: { taskName: 'Move projects', projectType: 'internal', actionType: 'Side task', taskKind: 'quick', endDate: '2027-01-01', ...body } }, res);
  await new Promise((r) => { setTimeout(r, 20); });
  return out;
};

test('one task per person: own copy, only their name, own notification', async () => {
  const { code, body } = await post({ assignedTo: ['Abel', 'Sara', 'Abel '], onePerAssignee: true });
  assert.equal(code, 201);
  assert.deepEqual(body.data.map((t) => t.assignedTo), [['Abel'], ['Sara']]);
  assert.equal(new Set(body.data.map((t) => String(t._id))).size, 2);
  assert.ok(body.data.every((t) => t.workflowStatus === 'assigned' && !('onePerAssignee' in t)));
  const [abelTask, saraTask] = saved;
  assert.deepEqual(notified.map((n) => [String(n.user), String(n.itTaskId)]).sort(), [[ids.abel, String(abelTask._id)], [ids.sara, String(saraTask._id)]]);

  assert.equal(_helpers.canAccessTask(abelTask, { user: team[1] }), true);
  assert.equal(_helpers.canAccessTask(saraTask, { user: team[1] }), false);

  abelTask.workflowStatus = 'completed';
  assert.equal(saraTask.workflowStatus, 'assigned');
});

test('without the option it stays one shared task', async () => {
  const { body } = await post({ assignedTo: ['Abel', 'Sara'] });
  assert.equal(saved.length, 1);
  assert.deepEqual([...body.data.assignedTo], ['Abel', 'Sara']);
});

test('one person with the option is a normal single task', async () => {
  const { body } = await post({ assignedTo: ['Abel'], onePerAssignee: true });
  assert.equal(saved.length, 1);
  assert.equal(Array.isArray(body.data), false);
});

test('project tasks each get their own issue key', async () => {
  const { body } = await post({ taskKind: 'project', project: '650000000000000000000009', assignedTo: ['Abel', 'Sara'], onePerAssignee: true });
  assert.deepEqual(body.data.map((t) => t.issueKey), ['WEB-1', 'WEB-2']);
});

test('if one copy fails, none stay and nobody is notified', async () => {
  failOn = 'Sara';
  const { code } = await post({ assignedTo: ['Abel', 'Sara'], onePerAssignee: true });
  failOn = '';
  assert.equal(code, 500);
  assert.equal(saved.length, 0);
  assert.equal(notified.length, 0);
});
