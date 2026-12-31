const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

// Real middleware; the database is an in-memory list.
const IdempotencyRecord = require('../models/IdempotencyRecord');
const { idempotency, guardOfflineBase } = require('../middleware/offlineSync');

let rows = [];
let nextId = 1;
const same = (a, b) => String(a) === String(b);
IdempotencyRecord.create = async (doc) => {
  if (rows.some((r) => same(r.user, doc.user) && r.key === doc.key)) throw Object.assign(new Error('dup'), { code: 11000 });
  const row = { _id: nextId++, status: null, ...doc };
  rows.push(row);
  return row;
};
IdempotencyRecord.findOne = ({ user, key }) => ({ lean: async () => rows.find((r) => same(r.user, user) && r.key === key) || null });
IdempotencyRecord.updateOne = async ({ _id }, { $set }) => { Object.assign(rows.find((r) => r._id === _id), $set); };
IdempotencyRecord.deleteOne = async ({ _id }) => { rows = rows.filter((r) => r._id !== _id); };

const fakeReq = ({ method = 'POST', path = '/t1/comments', headers = {}, body = {}, user = 'abel', params = {} } = {}) => ({
  method, path, baseUrl: '/api/it', body, params, user: user && { _id: user },
  get: (name) => headers[name.toLowerCase()],
});
const fakeRes = () => {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.set = (k, v) => { res.headers[k] = v; return res; };
  res.json = (body) => { res.body = body; res.emit('close'); return res; };
  return res;
};

// Runs the middleware, then (when it calls next) a handler that answers.
const run = async (mw, req, handler) => {
  const res = fakeRes();
  let nexted = false;
  await mw(req, res, () => { nexted = true; });
  if (nexted && handler) handler(req, res);
  await new Promise((r) => setImmediate(r));
  return { res, nexted };
};

test('a change sent twice is applied once, and the first answer is given again', async () => {
  rows = [];
  let applied = 0;
  const handler = (req, res) => { applied += 1; res.status(201).json({ success: true, data: { n: applied } }); };
  const headers = { 'idempotency-key': 'offline-abc12345' };
  const first = await run(idempotency, fakeReq({ headers }), handler);
  const again = await run(idempotency, fakeReq({ headers }), handler);
  assert.equal(applied, 1);
  assert.equal(again.res.statusCode, 201);
  assert.deepEqual(again.res.body, first.res.body);
  assert.equal(again.res.headers['Idempotent-Replay'], 'true');
});

test('keys are per person, a server error can be retried, and odd keys are refused', async () => {
  rows = [];
  const headers = { 'idempotency-key': 'offline-shared01' };
  let applied = 0;
  const ok = (req, res) => { applied += 1; res.json({ success: true }); };
  await run(idempotency, fakeReq({ headers, user: 'abel' }), ok);
  await run(idempotency, fakeReq({ headers, user: 'sara' }), ok);
  assert.equal(applied, 2, 'another person with the same key is a different change');

  const failing = await run(idempotency, fakeReq({ headers: { 'idempotency-key': 'offline-fail0001' } }), (req, res) => res.status(500).json({ success: false }));
  assert.equal(failing.res.statusCode, 500);
  const retry = await run(idempotency, fakeReq({ headers: { 'idempotency-key': 'offline-fail0001' } }), ok);
  assert.equal(retry.nexted, true, 'retried after a server error');

  const bad = await run(idempotency, fakeReq({ headers: { 'idempotency-key': 'x y' } }));
  assert.equal(bad.res.statusCode, 400);
  const reused = await run(idempotency, fakeReq({ headers, path: '/t9/worklog' }));
  assert.equal(reused.res.statusCode, 422, 'one key cannot be reused for another change');
});

test('requests without a key are untouched', async () => {
  rows = [];
  const { nexted } = await run(idempotency, fakeReq({}));
  assert.equal(nexted, true);
  assert.equal(rows.length, 0);
});

test('an offline change is refused when someone else changed the task since', async () => {
  const task = { _id: 't1', updatedAt: new Date('2026-12-31T10:00:00Z'), status: 'in_progress', title: 'Fix login', secret: 'x' };
  const guard = guardOfflineBase(async () => task);
  const body = { status: 'review' };

  const fresh = await run(guard, fakeReq({ method: 'PUT', body, headers: { 'x-offline-base': '2026-12-31T10:00:00.000Z' } }));
  assert.equal(fresh.nexted, true, 'nobody changed it: goes through');

  const stale = await run(guard, fakeReq({ method: 'PUT', body, headers: { 'x-offline-base': '2026-12-31T09:00:00.000Z' } }));
  assert.equal(stale.nexted, false);
  assert.equal(stale.res.statusCode, 409);
  assert.equal(stale.res.body.conflict, true);
  assert.deepEqual(stale.res.body.data.current, { status: 'in_progress' }, 'only the fields this change touches');

  const forced = await run(guard, fakeReq({ method: 'PUT', body, headers: { 'x-offline-base': '2026-12-31T09:00:00.000Z', 'x-offline-force': '1' } }));
  assert.equal(forced.nexted, true, 'the person chose to apply theirs');

  const online = await run(guard, fakeReq({ method: 'PUT', body }));
  assert.equal(online.nexted, true, 'normal online saves are unchanged');
});
