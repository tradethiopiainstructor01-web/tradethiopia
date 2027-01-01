// AI assistant actions (phase 2): previews, confirmation bound to the exact
// preview, no double runs, stale records, edit, cancel, undo, bulk rows, limits,
// the manager's off switches and the portal's own workflow rules.
// Runs without a database: AiAction and AuditLog are kept in memory, and a small
// fake portal stands in for the IT routes.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

// ---------- in-memory AiAction / AuditLog ----------
const AiAction = require('../models/AiAction');
const AuditLog = require('../models/AuditLog');

let store = [];
let audits = [];
let seq = 0;
const newId = () => (++seq).toString(16).padStart(24, 'a');
const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
const matches = (doc, filter) => Object.entries(filter).every(([k, cond]) => {
  const v = get(doc, k);
  if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
    if ('$gt' in cond) return v && new Date(v) > new Date(cond.$gt);
    if ('$in' in cond) return cond.$in.map(String).includes(String(v));
  }
  return String(v) === String(cond);
});
const wrap = (row) => {
  if (!row) return null;
  const doc = JSON.parse(JSON.stringify(row), (k, v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? new Date(v) : v));
  doc.save = async () => {
    const i = store.findIndex((r) => r._id === doc._id);
    const { save, ...plain } = doc;
    store[i] = JSON.parse(JSON.stringify(plain));
    return doc;
  };
  return doc;
};
const query = (fn) => {
  const p = Promise.resolve().then(fn);
  p.lean = () => p;
  p.sort = () => p;
  return p;
};
AiAction.create = async (doc) => {
  const row = { _id: newId(), createdAt: new Date(), results: [], skippedRows: [], undo: {}, ...doc };
  store.push(JSON.parse(JSON.stringify(row)));
  return wrap(row);
};
AiAction.findOne = (filter) => query(() => wrap(store.find((r) => matches(r, filter))));
AiAction.findById = (id) => query(() => wrap(store.find((r) => r._id === String(id))));
AiAction.findOneAndUpdate = (filter, update) => query(() => {
  const row = store.find((r) => matches(r, filter));
  if (!row) return null;
  Object.assign(row, JSON.parse(JSON.stringify(update.$set)));
  return wrap(row);
});
AiAction.updateOne = async (filter, update) => {
  const row = store.find((r) => matches(r, filter));
  if (row) Object.assign(row, update.$set);
  return { matchedCount: row ? 1 : 0 };
};
AuditLog.create = async (doc) => { audits.push(doc); return doc; };

// ---------- fake portal ----------
const { attachApp } = require('../ai/tools/portalCall');

const people = {
  'Bearer officer': { _id: 'b'.repeat(24), role: 'IT Officer', fullName: 'Officer One' },
  'Bearer lead': { _id: 'c'.repeat(24), role: 'IT Team Leader', fullName: 'Lead Two' },
};
let tasks = {};
let calls = [];
const resetPortal = () => {
  tasks = {
    ['1'.repeat(24)]: { _id: '1'.repeat(24), issueKey: 'ECP-12', taskName: 'Fix login', workflowStatus: 'assigned', status: 'pending', assignedTo: ['Officer One'], priority: 'normal', endDate: '2027-01-10T00:00:00.000Z', workLogs: [] },
    ['2'.repeat(24)]: { _id: '2'.repeat(24), issueKey: 'ECP-13', taskName: 'Printer', workflowStatus: 'in_progress', status: 'ongoing', assignedTo: ['Officer One'], priority: 'low', workLogs: [] },
    ['3'.repeat(24)]: { _id: '3'.repeat(24), issueKey: 'ECP-14', taskName: 'Backups', workflowStatus: 'submitted', status: 'ongoing', approvalStatus: 'pending_approval', assignedTo: ['Officer One'], priority: 'high', workLogs: [] },
  };
  calls = [];
  store = [];
  audits = [];
};
const isLeadRole = (u) => /leader|manager/i.test(u.role);

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = people[req.headers.authorization];
  if (!req.user) return res.status(401).json({ message: 'Please log in.' });
  if (req.method !== 'GET') calls.push({ method: req.method, url: req.url, key: req.headers['idempotency-key'], via: req.headers['x-assistant-run'] });
  next();
});
app.get('/api/it', (req, res) => res.json({ data: Object.values(tasks) }));
app.get('/api/it/:id', (req, res) => (tasks[req.params.id] ? res.json({ data: tasks[req.params.id] }) : res.status(404).json({ message: 'Task not found' })));
app.post('/api/it/:id/workflow', (req, res) => {
  const t = tasks[req.params.id];
  const to = req.body.workflowStatus;
  if (!isLeadRole(req.user) && !['pending', 'assigned', 'in_progress', 'submitted'].includes(to)) {
    return res.status(403).json({ message: 'Submit it for review: the Team Leader or IT Manager approves or returns it.' });
  }
  t.workflowStatus = to;
  t.status = to === 'completed' ? 'done' : to === 'in_progress' || to === 'submitted' ? 'ongoing' : 'pending';
  res.json({ data: t });
});
app.put('/api/it/:id', (req, res) => {
  const t = tasks[req.params.id];
  if (req.body.priority === 'urgent' && req.params.id === '2'.repeat(24)) return res.status(400).json({ message: 'Not allowed for this one' });
  Object.assign(t, req.body);
  res.json({ data: t });
});
app.post('/api/it/:id/comments', (req, res) => res.status(201).json({ data: tasks[req.params.id] }));
app.post('/api/it/:id/worklog', (req, res) => {
  const t = tasks[req.params.id];
  t.workLogs.push({ _id: 'd'.repeat(24), user: req.user._id, hours: req.body.hours });
  res.json({ data: t });
});
app.delete('/api/it/:id/worklog/:logId', (req, res) => {
  const t = tasks[req.params.id];
  t.workLogs = t.workLogs.filter((l) => l._id !== req.params.logId);
  res.json({ data: t });
});
attachApp(app);

// ---------- the code under test ----------
const registry = require('../ai/tools');
const actions = require('../ai/actions');
const { withDefaults } = require('../ai/settings');

const settings = withDefaults({});
const ctxFor = (auth, extra = {}) => {
  const events = [];
  return {
    ctx: {
      user: people[auth], authorization: auth, settings, runId: 'run1', cache: new Map(), today: '2027-01-05',
      conversationId: 'e'.repeat(24), emit: (type, data) => events.push([type, data]), req: { ip: '1.2.3.4', headers: {} }, ...extra,
    },
    events,
  };
};
const reqFor = (auth) => ({ user: people[auth], headers: { authorization: auth }, ip: '1.2.3.4' });

// The Team Leader's privileges: nothing saved yet, so the standard ones apply.
const noRows = (rows) => { const q = Promise.resolve(rows); q.select = () => q; q.lean = () => q; return q; };
require('../models/PortalSetting').findOne = () => noRows(null);
require('../models/user.model').find = () => noRows([]);

test('a medium action only shows a card: nothing changes until confirmed', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  const r = await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  assert.equal(r.ok, true);
  assert.equal(r.data.status, 'waiting_for_confirmation');
  assert.equal(calls.length, 0, 'no portal change before confirm');
  const card = events.find(([t]) => t === 'action')[1];
  assert.equal(card.status, 'pending');
  assert.deepEqual(card.fields[0], { label: 'Status', before: 'To do', after: 'In progress' });
  assert.equal(tasks['1'.repeat(24)].workflowStatus, 'assigned');
});

test('confirm runs it once, as the person, with an idempotency key and an audit entry', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  const first = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings);
  assert.equal(first.action.status, 'done');
  assert.equal(tasks['1'.repeat(24)].workflowStatus, 'in_progress');
  // A double click: nothing runs again.
  const second = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings);
  assert.equal(second.repeated, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].key, /^ai[a-f0-9]{24}s0$/);
  assert.equal(calls[0].via, 'action');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].device, 'ai-assistant');
  assert.match(audits[0].reason, /confirmed by Officer One/);
});

test('confirm needs the exact preview: a different hash is refused', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  await assert.rejects(actions.confirm(reqFor('Bearer officer'), card.id, { hash: 'x'.repeat(32) }, registry, settings), (e) => e.kind === 'changed');
  assert.equal(calls.length, 0);
});

test('someone else cannot confirm my action', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  await assert.rejects(actions.confirm(reqFor('Bearer lead'), card.id, { hash: card.hash }, registry, settings), (e) => e.kind === 'not_found');
});

test('if the record changed after the preview, nothing runs (stale)', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  tasks['1'.repeat(24)].workflowStatus = 'submitted'; // someone else moved it
  const r = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings);
  assert.equal(r.action.status, 'stale');
  assert.equal(calls.length, 0);
});

test('workflow: an officer cannot mark work done, even through the assistant', async () => {
  resetPortal();
  const { ctx } = ctxFor('Bearer officer');
  const r = await registry.runTool('it_move_task', { task: 'ECP-13', to: 'done' }, ctx);
  assert.equal(r.ok, false);
  assert.match(r.error, /Submit it for review/);
  const review = await registry.runTool('it_review_decision', { task: 'ECP-14', decision: 'approve' }, ctx);
  assert.equal(review.ok, false);
  assert.equal(review.kind, 'permission');
});

test('roles are checked again when confirming', async () => {
  resetPortal();
  // A lead's action, confirmed by someone whose role does not allow it.
  const { ctx, events } = ctxFor('Bearer lead');
  await registry.runTool('it_review_decision', { task: 'ECP-14', decision: 'approve' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  const stored = store.find((s) => s._id === card.id);
  stored.user = people['Bearer officer']._id; // pretend the officer owns it
  await assert.rejects(actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings), (e) => e.kind === 'blocked');
});

test('edit makes a new preview and a new hash; the old hash no longer works', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_add_comment', { task: 'ECP-13', text: 'I am blocked by the vendor.' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  const edited = await actions.edit(reqFor('Bearer officer'), card.id, { text: 'Blocked: waiting for the vendor reply.', task: 'ECP-12' }, registry, settings);
  assert.notEqual(edited.hash, card.hash);
  assert.equal(edited.preview.fields[0].after, 'Blocked: waiting for the vendor reply.');
  assert.equal(edited.args.task, '2'.repeat(24), 'fields that are not editable are ignored');
  await assert.rejects(actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings), (e) => e.kind === 'changed');
  const ok = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: edited.hash }, registry, settings);
  assert.equal(ok.action.status, 'done');
});

test('cancel: nothing changes and it cannot be confirmed afterwards', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_update_task', { task: 'ECP-12', priority: 'high' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  const c = await actions.cancel(reqFor('Bearer officer'), card.id);
  assert.equal(c.status, 'cancelled');
  const again = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings);
  assert.equal(again.repeated, true);
  assert.equal(calls.length, 0);
});

test('low risk runs at once and can be undone', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  const r = await registry.runTool('it_log_work', { task: 'ECP-13', hours: 2 }, ctx);
  assert.equal(r.ok, true);
  assert.equal(r.data.status, 'done');
  assert.equal(tasks['2'.repeat(24)].workLogs.length, 1);
  const card = events.find(([t]) => t === 'action')[1];
  assert.equal(card.canUndo, true);
  const undone = await actions.undo(reqFor('Bearer officer'), card.id);
  assert.equal(undone.status, 'undone');
  assert.equal(tasks['2'.repeat(24)].workLogs.length, 0);
  assert.match(audits.at(-1).reason, /undone/);
});

test('undo is refused when the record was changed again since', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_update_task', { task: 'ECP-12', priority: 'high' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings);
  tasks['1'.repeat(24)].priority = 'urgent';
  await assert.rejects(actions.undo(reqFor('Bearer officer'), card.id), (e) => e.kind === 'changed');
  assert.equal(tasks['1'.repeat(24)].priority, 'urgent');
});

test('bulk: a table of rows, unticked rows are skipped, failures are reported per row', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  const r = await registry.runTool('it_bulk_update', { tasks: ['ECP-12', 'ECP-13', 'ECP-14', 'ECP-99'], change: 'priority', priority: 'urgent' }, ctx);
  assert.equal(r.ok, true);
  const card = events.find(([t]) => t === 'action')[1];
  assert.equal(card.risk, 'high');
  assert.equal(card.rows.length, 3);
  assert.ok(card.warnings.some((w) => /ECP-99/.test(w)));
  const res = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash, skipRows: ['3'.repeat(24)] }, registry, settings);
  assert.equal(res.action.status, 'partial');
  assert.equal(tasks['1'.repeat(24)].priority, 'urgent');
  assert.equal(tasks['3'.repeat(24)].priority, 'high', 'unticked row left alone');
  assert.match(res.action.resultMessage, /ECP-13 \(Not allowed for this one\)/);
});

test('bulk: unticking every row is refused', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_bulk_update', { tasks: ['ECP-12', 'ECP-13'], change: 'priority', priority: 'high' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  await assert.rejects(actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash, skipRows: card.rows.map((x) => x.id) }, registry, settings), /Tick at least one/);
});

test('the same proposal twice in one chat shows the same card, not a duplicate', async () => {
  resetPortal();
  const { ctx } = ctxFor('Bearer officer');
  const a = await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  const b = await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  assert.equal(a.data.actionId, b.data.actionId);
  assert.equal(store.length, 1);
});

test('at most a few actions per request', async () => {
  resetPortal();
  const { ctx } = ctxFor('Bearer officer', { actionCount: actions.LIMITS.actionsPerRun });
  const r = await registry.runTool('it_add_comment', { task: 'ECP-12', text: 'hello there' }, ctx);
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'limit');
});

test('the manager can switch actions off, or one action tool', async () => {
  const lead = people['Bearer lead'];
  const off = withDefaults({ actionsEnabled: false });
  assert.ok(!registry.toolsForUser(lead, off).some((t) => registry.isAction(t)));
  assert.ok(registry.toolsForUser(lead, off).some((t) => t.name === 'it_my_work'), 'reading still works');
  const one = withDefaults({ disabledTools: ['it_bulk_update'] });
  const names = registry.toolsForUser(lead, one).map((t) => t.name);
  assert.ok(!names.includes('it_bulk_update'));
  assert.ok(names.includes('it_move_task'));
  const r = await registry.runTool('it_bulk_update', { tasks: ['a1', 'b2'], change: 'priority', priority: 'low' }, { user: lead, settings: one });
  assert.equal(r.ok, false);
});

test('expired previews cannot be confirmed', async () => {
  resetPortal();
  const { ctx, events } = ctxFor('Bearer officer');
  await registry.runTool('it_move_task', { task: 'ECP-12', to: 'start' }, ctx);
  const card = events.find(([t]) => t === 'action')[1];
  store[0].expiresAt = new Date(Date.now() - 1000).toISOString();
  const r = await actions.confirm(reqFor('Bearer officer'), card.id, { hash: card.hash }, registry, settings);
  assert.equal(r.action.status, 'expired');
  assert.equal(calls.length, 0);
});

test('the chat history line says how an action ended', () => {
  assert.match(actions.historyNote({ tool: 'x', preview: { title: 'Start: ECP-12' }, status: 'cancelled' }), /Start: ECP-12.*cancelled/);
});
