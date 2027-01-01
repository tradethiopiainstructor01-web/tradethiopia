// What the IT Team Leader may do: the IT Manager's switches, who approves the leader's own work,
// following the team's side tasks, and reminders. Real routes and documents, no database.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.APPWRITE_ENDPOINT = process.env.APPWRITE_ENDPOINT || 'http://localhost/v1';

const PortalSetting = require('../models/PortalSetting');
const AuditLog = require('../models/AuditLog');
const User = require('../models/user.model');
const ITTask = require('../models/ITTask');
const ITReport = require('../models/ITReport');
const Notification = require('../models/Notification');
const Project = require('../models/Project');
const ITIntegration = require('../models/ITIntegration');
const rules = require('../services/itLeaderRules');

const MANAGER = 'a1a1a1a1a1a1a1a1a1a1a1a1'; const LEADER = 'b2b2b2b2b2b2b2b2b2b2b2b2'; const OFFICER = 'c3c3c3c3c3c3c3c3c3c3c3c3';
const PEOPLE = [
  { _id: MANAGER, role: 'ITmanager', fullName: 'Mana Ger', username: 'manager', status: 'active' },
  { _id: LEADER, role: 'IT Team Leader', fullName: 'Lea Der', username: 'leader', status: 'active' },
  { _id: OFFICER, role: 'IT', fullName: 'Abel', username: 'abel', status: 'active' },
];
const q = (value) => { const o = Promise.resolve(value); ['select', 'lean', 'sort', 'populate', 'limit'].forEach((k) => { o[k] = () => o; }); return o; };
User.findById = (id) => q(PEOPLE.find((p) => p._id === String(id)) || null);
User.find = (f = {}) => q(PEOPLE.filter((p) => {
  if (f.role?.$regex && !f.role.$regex.test(p.role)) return false;
  return !f.$or || f.$or.some((o) => Object.entries(o).some(([k, v]) => v.$in.some((re) => re.test(p[k] || ''))));
}));
let setting; let told; let tasks; let audits; let project;
PortalSetting.findOne = () => q(setting);
PortalSetting.findOneAndUpdate = (f, { $set }) => {
  setting = setting || { key: f.key, privileges: {} };
  Object.entries($set).forEach(([k, v]) => { if (k.startsWith('privileges.')) setting.privileges[k.slice(11)] = v; else setting[k] = v; });
  return q(setting);
};
AuditLog.create = async (row) => { audits.push(row); };
Notification.insertMany = async (rows) => { told.push(...rows); return []; };
ITReport.findOne = () => q({});
ITReport.prototype.save = async function save() { return this; };
ITTask.findById = (id) => q(tasks.find((t) => String(t._id) === String(id)) || null);
ITTask.find = (f = {}) => q(f._id?.$in ? tasks.filter((t) => f._id.$in.includes(String(t._id))) : tasks.map((t) => t.toObject()));
ITTask.prototype.save = async function save() { await this.validate(); return this; };
Project.findById = () => q(project);
ITIntegration.findOne = () => q(null);
ITIntegration.findOneAndUpdate = async () => { throw Object.assign(new Error('already ran today'), { code: 11000 }); };

const app = express();
app.use(express.json());
app.use('/api/it', require('../routes/itRoutes'));
app.use('/api/it-projects', require('../routes/itProjectRoutes'));
app.use('/api/portal-settings', require('../routes/portalSettingsRoutes'));
let base; let server;
test.before(async () => { server = http.createServer(app); await new Promise((r) => { server.listen(0, r); }); base = `http://127.0.0.1:${server.address().port}/api`; });
test.after(() => server.close());
test.beforeEach(() => { setting = null; told = []; tasks = []; audits = []; project = null; rules.forget(); });

const call = async (who, method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: who }, 'test-secret')}` }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const add = (by, assignedTo, extra = {}) => {
  const person = PEOPLE.find((p) => p._id === by);
  const t = new ITTask({
    taskName: 'Fix the printer', projectType: 'internal', actionType: 'Side task', taskKind: 'quick', status: 'ongoing', workflowStatus: 'in_progress', endDate: new Date('2027-01-05'),
    assignedTo, createdBy: by, auditLog: [{ actor: by, actorRole: person.role, actorName: person.fullName, action: 'task_created', to: { assignedTo } }], ...extra,
  });
  tasks.push(t);
  return t;
};
const allow = async (privileges) => assert.equal((await call(MANAGER, 'PUT', '/portal-settings/it-leader', { privileges })).status, 200);
const move = (who, t, workflowStatus, note = 'x') => call(who, 'POST', `/it/${t._id}/workflow`, { workflowStatus, note });

test('only the IT Manager changes the privileges; repository linking starts on', async () => {
  const first = await call(LEADER, 'GET', '/portal-settings/it-leader');
  assert.equal(first.body.data.privileges.linkRepo, true);
  assert.equal(first.body.data.privileges.createRepo, false);
  assert.equal((await call(OFFICER, 'GET', '/portal-settings/it-leader')).status, 403);
  assert.equal((await call(LEADER, 'PUT', '/portal-settings/it-leader', { privileges: { createRepo: true } })).status, 403);
  for (const bad of [{}, null, { secrets: true }, { linkRepo: 'yes' }, { constructor: true }]) {
    assert.equal((await call(MANAGER, 'PUT', '/portal-settings/it-leader', { privileges: bad })).status, 400, JSON.stringify(bad));
  }
  await allow({ createRepo: true });
  assert.equal(audits[0].after.createRepo, true);
  assert.equal((await call(LEADER, 'GET', '/portal-settings/it-leader')).body.data.privileges.createRepo, true);
});

test('work the IT Manager gave only to the leader: no route lets the leader approve it', async () => {
  const t = add(MANAGER, ['Lea Der']);
  const tries = [
    ['POST', `/it/${t._id}/workflow`, { workflowStatus: 'completed' }],
    ['POST', `/it/${t._id}/workflow`, { workflowStatus: 'approved' }],
    ['POST', `/it/${t._id}/approve`, { approvalStatus: 'approved' }],
    ['PUT', `/it/${t._id}`, { status: 'done' }],
    ['PUT', `/it/${t._id}`, { workflowStatus: 'completed' }],
    ['PUT', `/it/${t._id}`, { progressPercent: 100 }],
    ['PUT', `/it/${t._id}`, { approvalStatus: 'approved' }],
    ['PUT', `/it/${t._id}`, { assignedTo: ['Abel'], status: 'done' }],
  ];
  for (const [m, u, b] of tries) assert.equal((await call(LEADER, m, u, b)).status, 403, `${m} ${u} ${JSON.stringify(b)}`);
  const bulk = await call(LEADER, 'POST', '/it/bulk', { ids: [String(t._id)], action: 'workflowStatus', payload: { workflowStatus: 'completed' } });
  assert.equal(bulk.body.data.failed.length, 1);
  assert.equal(t.status, 'ongoing');

  // Sending itself as the creator does not help.
  await call(LEADER, 'PUT', `/it/${t._id}`, { createdBy: LEADER });
  assert.equal(String(t.createdBy), MANAGER);

  assert.equal((await move(LEADER, t, 'submitted')).status, 200);
  const note = told.find((n) => String(n.user) === MANAGER);
  assert.match(note.text, /waiting for the IT Manager's approval/);
  assert.match(note.link, /^\/it\?/);

  // While it waits, handing it to someone else is refused too.
  assert.equal((await call(LEADER, 'POST', `/it/${t._id}/reassign`, { assignedTo: ['Abel'] })).status, 403);
  assert.equal((await call(LEADER, 'POST', `/it/${t._id}/delegate`, { to: 'Abel' })).status, 403);
  assert.equal((await call(LEADER, 'PUT', `/it/${t._id}`, { assignedTo: ['Lea Der', 'Abel'] })).status, 403);
  assert.equal((await move(MANAGER, t, 'completed')).status, 200);
  assert.equal(t.approvalStatus, 'approved');
  assert.equal((await call(LEADER, 'POST', `/it/${t._id}/review`, { rating: 5 })).status, 403, 'nor rate it');
});

test('adding a helper does not turn it into shared work the leader can approve', async () => {
  const t = add(MANAGER, ['Lea Der']);
  assert.equal((await call(LEADER, 'PUT', `/it/${t._id}`, { assignedTo: ['Lea Der', 'Abel'] })).status, 200);
  assert.equal((await move(LEADER, t, 'completed')).status, 403);
  const given = add(LEADER, ['Lea Der']);
  await call(MANAGER, 'POST', `/it/${given._id}/reassign`, { assignedTo: ['Abel'] });
  await call(MANAGER, 'POST', `/it/${given._id}/reassign`, { assignedTo: ['Lea Der'] });
  assert.equal((await move(LEADER, given, 'completed')).status, 403, 'the manager gave it back to the leader alone');
});

test('the leader still finishes their own notes, and approves shared and team work, until switched off', async () => {
  const fresh = () => [add(LEADER, ['Lea Der']), add(MANAGER, ['Lea Der', 'Abel']), add(LEADER, ['Abel'], { workflowStatus: 'submitted' })];
  for (const t of fresh()) assert.equal((await move(LEADER, t, 'completed')).status, 200);
  await allow({ finishOwnTasks: false, approveSharedWork: false, approveTeamWork: false });
  for (const t of fresh()) assert.equal((await move(LEADER, t, 'completed')).status, 403);
  for (const t of fresh()) assert.equal((await move(MANAGER, t, 'completed')).status, 200);
});

test('side tasks the IT Manager gave to others are view only for the leader', async () => {
  const t = add(MANAGER, ['Abel'], { workflowStatus: 'submitted' });
  assert.equal((await call(LEADER, 'GET', `/it/${t._id}`)).status, 200);
  assert.equal((await move(LEADER, t, 'completed')).status, 403);
  assert.equal((await move(LEADER, t, 'in_progress')).status, 403);
  assert.equal((await call(LEADER, 'PUT', `/it/${t._id}`, { taskName: 'Other' })).status, 403);
  assert.equal((await call(LEADER, 'POST', `/it/${t._id}/reassign`, { assignedTo: ['Lea Der'] })).status, 403);
  assert.equal((await call(LEADER, 'POST', `/it/${t._id}/comments`, { body: 'How is it going?' })).status, 201);
  const card = add(MANAGER, ['Abel'], { taskKind: 'project', workflowStatus: 'submitted' });
  assert.equal((await move(LEADER, card, 'completed')).status, 200, 'project cards stay with the leader');
  await allow({ manageManagerTasks: true });
  assert.equal((await move(LEADER, t, 'completed')).status, 200);
});

test('hiding the team\'s side tasks leaves only the leader\'s own', async () => {
  const other = add(MANAGER, ['Abel']); const own = add(MANAGER, ['Lea Der']);
  assert.equal((await call(LEADER, 'GET', '/it')).body.data.length, 2);
  await allow({ seeTeamSideTasks: false });
  assert.deepEqual((await call(LEADER, 'GET', '/it')).body.data.map((t) => t._id), [String(own._id)]);
  assert.equal((await call(LEADER, 'GET', `/it/${other._id}`)).status, 403);
  assert.equal((await call(LEADER, 'POST', `/it/${other._id}/nudge`, {})).status, 404);
});

test('reminders reach the person, not twice in two hours, and can be switched off', async () => {
  const t = add(MANAGER, ['Abel']);
  assert.equal((await call(OFFICER, 'POST', `/it/${t._id}/nudge`, {})).status, 403);
  const sent = await call(LEADER, 'POST', `/it/${t._id}/nudge`, { note: 'Please finish today.' });
  assert.equal(sent.status, 200);
  assert.deepEqual(told.map((n) => String(n.user)), [OFFICER]);
  assert.match(told[0].text, /Lea Der reminds you about "Fix the printer", due 5 Jan\. Please finish today\./);
  assert.equal((await call(LEADER, 'POST', `/it/${t._id}/nudge`, {})).status, 429);
  const mine = add(MANAGER, ['Lea Der']);
  assert.equal((await call(LEADER, 'POST', `/it/${mine._id}/nudge`, {})).status, 400);
  await allow({ remindTeam: false });
  assert.equal((await call(LEADER, 'POST', `/it/${add(MANAGER, ['Abel'])._id}/nudge`, {})).status, 403);
});

test('officers cannot approve, reassign, or finish work in any way', async () => {
  const t = add(MANAGER, ['Abel']);
  assert.equal((await call(OFFICER, 'POST', `/it/${t._id}/approve`, {})).status, 403);
  assert.equal((await call(OFFICER, 'POST', `/it/${t._id}/reassign`, { assignedTo: [] })).status, 403);
  assert.equal((await call(OFFICER, 'PUT', `/it/${t._id}`, { progressPercent: 100 })).status, 403);
  const bulk = await call(OFFICER, 'POST', '/it/bulk', { ids: [String(t._id)], action: 'workflowStatus', payload: { workflowStatus: 'completed' } });
  assert.equal(bulk.body.data.failed.length, 1);
  assert.equal((await move(OFFICER, t, 'submitted')).status, 200);
});

test('repositories: the leader links a first one; changing, creating and secrets stay closed', async () => {
  const id = 'd4d4d4d4d4d4d4d4d4d4d4d4';
  // 400 "GitHub is not connected" means the person passed the permission check.
  assert.equal((await call(LEADER, 'PUT', `/it-projects/${id}/repo`, { fullName: 'a/b' })).status, 400);
  assert.equal((await call(LEADER, 'GET', '/it-projects/github/repos')).status, 400);
  assert.equal((await call(LEADER, 'POST', `/it-projects/${id}/repo/create`, { name: 'x' })).status, 403);
  assert.equal((await call(LEADER, 'DELETE', `/it-projects/${id}/repo`)).status, 403);
  assert.equal((await call(LEADER, 'POST', `/it-projects/${id}/repo/collaborators`, { login: 'x' })).status, 403);
  assert.equal((await call(LEADER, 'PUT', '/it-projects/github/settings', { token: 'x' })).status, 403);
  assert.equal((await call(LEADER, 'GET', `/it-projects/${id}/env/export`)).status, 403);
  const status = (await call(LEADER, 'GET', '/it-projects/github/status')).body.data;
  assert.deepEqual([status.canManage, status.can], [false, { link: true, create: false, change: false, access: false }]);
  await allow({ linkRepo: false, createProjects: false });
  assert.equal((await call(LEADER, 'PUT', `/it-projects/${id}/repo`, { fullName: 'a/b' })).status, 403);
  assert.equal((await call(LEADER, 'POST', '/it-projects', { name: 'New' })).status, 403);
});

test('merging the leader\'s own pull request sends the task to the IT Manager instead of finishing it', async () => {
  const { applyEvents, eventsFromWebhook } = require('../services/itAutomation');
  const find = ITTask.find;
  const merge = async (t) => {
    t.issueKey = 'ESC-5';
    ITTask.find = () => q([t]);
    const p = { _id: 'p', repo: { fullName: 'o/r', defaultBranch: 'main', automation: {} }, markModified() {}, save: async () => {} };
    await applyEvents(p, eventsFromWebhook('pull_request', { action: 'closed', repository: { default_branch: 'main' }, pull_request: { number: 7, title: 'ESC-5 done', merged: true, merged_at: '2026-12-31T09:30:00Z', head: { ref: 'ESC-5-x', sha: 'a2' }, base: { ref: 'main' }, user: { login: 'x' }, created_at: '2026-12-31T09:00:00Z', updated_at: '2026-12-31T09:30:00Z' } }));
    return t.workflowStatus;
  };
  try {
    assert.equal(await merge(add(MANAGER, ['Lea Der'], { taskKind: 'project' })), 'submitted');
    assert.equal(await merge(add(MANAGER, ['Abel'], { taskKind: 'project' })), 'completed');
  } finally { ITTask.find = find; }
});

test('the screens use the same rules as the server', async () => {
  const web = await import(pathToFileURL(path.join(__dirname, '../../frontend/src/pages/it/utils/leaderRules.js')));
  assert.deepEqual(web.LEADER_DEFAULTS, rules.DEFAULTS);
  const leader = PEOPLE[1];
  const off = Object.fromEntries(Object.keys(rules.DEFAULTS).map((k) => [k, false]));
  let n = 0;
  for (const by of [MANAGER, LEADER, OFFICER]) for (const who of [[], ['Lea Der'], ['leader '], ['Abel'], ['Lea Der', 'Abel']]) for (const taskKind of ['quick', 'project']) for (const taskLeader of ['', 'Lea Der', 'Abel']) for (const p of [rules.DEFAULTS, off]) {
    const t = add(by, who, { taskKind, taskLeader }).toObject();
    assert.deepEqual(web.leaderTaskRights(t, leader, p, [MANAGER]), rules.leaderTaskRights(t, leader, p, [MANAGER]));
    n += 1;
  }
  assert.equal(n, 180);
});
