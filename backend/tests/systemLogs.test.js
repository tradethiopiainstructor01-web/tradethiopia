const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const mongoose = require('mongoose');

// Real service; the database is replaced.
const SystemLog = require('../models/SystemLog');
const logs = require('../services/systemLogs');

let saved = [];
SystemLog.insertMany = async (docs) => { saved.push(...docs); return docs; };
Object.defineProperty(mongoose.connection, 'readyState', { get: () => 1, configurable: true });

test('filters: a month, a year, a date range, older than, levels and search', () => {
  const month = logs.buildFilter({ year: '2026', month: '2' });
  assert.equal(month.at.$gte.toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(month.at.$lte.toISOString(), '2026-02-28T23:59:59.999Z');

  const year = logs.buildFilter({ year: 2025 });
  assert.equal(year.at.$gte.toISOString(), '2025-01-01T00:00:00.000Z');
  assert.equal(year.at.$lte.toISOString(), '2025-12-31T23:59:59.999Z');

  const range = logs.buildFilter({ from: '2026-03-01', to: '2026-03-05' });
  assert.equal(range.at.$lte.toISOString(), '2026-03-05T23:59:59.999Z', 'the "to" day is included');

  const old = logs.buildFilter({ olderThanDays: 90 });
  assert.ok(Math.abs(old.at.$lte.getTime() - (Date.now() - 90 * 86400000)) < 5000);
  assert.equal(old.at.$gte, undefined);

  assert.deepEqual(logs.buildFilter({ level: 'error,warning,bogus' }).level, { $in: ['error', 'warning'] });
  const search = logs.buildFilter({ search: 'a.b(' });
  assert.equal(search.$or[0].message.source, 'a\\.b\\(', 'search text is not a pattern');
  assert.deepEqual(logs.buildFilter({}), {});
});

test('deleting needs a filter, or everything asked for on purpose', async () => {
  let deletedWith = null;
  SystemLog.deleteMany = async (filter) => { deletedWith = filter; return { deletedCount: 7 }; };
  await assert.rejects(logs.remove({}), (e) => e.status === 400);
  assert.equal(deletedWith, null);
  assert.deepEqual(await logs.remove({ all: true }), { deleted: 7 });
  assert.deepEqual(deletedWith, {});
  await logs.remove({ year: 2025, level: 'info' });
  assert.deepEqual(deletedWith.level, { $in: ['info'] });
  assert.ok(deletedWith.at.$gte);
});

// A request through the logger; returns the entries it kept.
const run = async ({ method = 'GET', url, status = 200, body, user, reply, ms = 0 }) => {
  saved = [];
  const req = { method, originalUrl: url, body, user };
  const res = new EventEmitter();
  res.statusCode = status;
  res.locals = {};
  res.json = () => res;
  const realNow = Date.now;
  logs.requestLogger(req, res, () => {});
  if (reply) res.json(reply);
  if (ms) { const start = realNow(); Date.now = () => start + ms; }
  res.emit('finish');
  Date.now = realNow;
  await logs.flush();
  return saved;
};

const abel = { _id: new mongoose.Types.ObjectId(), fullName: 'Abel Tesfaye' };

test('a change is logged with who did it, without the request body', async () => {
  const [entry] = await run({ method: 'POST', url: '/api/it-projects?x=1', body: { secret: 'p4ss' }, user: abel });
  assert.equal(entry.category, 'activity');
  assert.equal(entry.message, 'Created · it-projects');
  assert.equal(entry.path, '/api/it-projects', 'no query string');
  assert.equal(entry.userName, 'Abel Tesfaye');
  assert.doesNotMatch(JSON.stringify(entry), /p4ss/);
});

test('reading is not logged; server errors are, with the error text', async () => {
  assert.equal((await run({ url: '/api/it' })).length, 0);
  const [entry] = await run({ method: 'GET', url: '/api/payroll/abc', status: 500, reply: { message: 'Cannot read properties of undefined' } });
  assert.equal(entry.level, 'error');
  assert.equal(entry.category, 'server_error');
  assert.equal(entry.message, 'Cannot read properties of undefined');
});

test('sign-ins: the name is kept, never the password', async () => {
  const [ok] = await run({ method: 'POST', url: '/api/users/login', body: { email: 'abel@x.et', password: 'p4ss' } });
  assert.equal(ok.category, 'login');
  const [bad] = await run({ method: 'POST', url: '/api/users/login', status: 401, body: { email: 'abel@x.et', password: 'p4ss' }, reply: { message: 'Invalid credentials' } });
  assert.equal(bad.level, 'warning');
  assert.equal(bad.category, 'login_failed');
  assert.match(bad.message, /abel@x\.et.*Invalid credentials/);
  assert.doesNotMatch(JSON.stringify([ok, bad]), /p4ss/);
});

test('slow requests are a warning; background calls are skipped', async () => {
  const [slow] = await run({ url: '/api/reports/sales', ms: 6200 });
  assert.equal(slow.category, 'slow');
  assert.match(slow.message, /6\.2 s/);
  assert.equal((await run({ method: 'POST', url: '/api/it/presence' })).length, 0);
  assert.equal((await run({ method: 'POST', url: '/api/logs/delete' })).length, 0);
});

test('ids in paths are grouped as one place', () => {
  assert.equal(logs.routeOf('/api/it/64b7f0c2a1b2c3d4e5f60718/comments'), '/api/it/:id/comments');
  assert.equal(logs.activityText('DELETE', '/api/it/64b7f0c2a1b2c3d4e5f60718'), 'Deleted · it');
});
