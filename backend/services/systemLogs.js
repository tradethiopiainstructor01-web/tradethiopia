// System logs: what the portal records about errors, problems and activity, and the page that
// reads, summarises and deletes them (IT dashboard → System logs).
//
// Recorded:  server errors (5xx, with the error text), crashes, requests slower than 5 s,
//            sign-ins (and failed ones), every change made (create / edit / delete: who, what,
//            when), and errors on people's screens in the website and the desktop app.
// Not recorded: page views, reading data, and request bodies (so no passwords or form contents).
// Writes are gathered and saved together every few seconds, so logging never slows a request.
const mongoose = require('mongoose');
const SystemLog = require('../models/SystemLog');

const FLUSH_MS = 5000;
const FLUSH_AT = 50;
const MAX_BUFFER = 2000; // if the database is down, keep at most this many waiting
const SLOW_MS = 5000;
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// Frequent background calls that say nothing useful.
const SKIP = [
  /^\/socket\.io/, /^\/api\/health/, /^\/api\/logs/, /^\/api\/it\/presence/,
  /^\/api\/notifications\/push\//, /^\/api\/notifications\/alert-check\/[^/]+\/(shown|opened)$/,
  /^\/api\/notifications\/(mark-all-read|[a-f0-9]{24})$/,
];

const clip = (v, n) => (v == null ? '' : String(v).slice(0, n));
const nameOf = (u) => clip(u?.fullName || u?.username || u?.email || '', 80);
const ID = /\b[a-f0-9]{24}\b/gi;
const routeOf = (path) => String(path || '').replace(ID, ':id');

// ---------- writing ----------

let buffer = [];
let timer = null;

const flush = async () => {
  timer = null;
  if (!buffer.length || mongoose.connection.readyState !== 1) {
    if (buffer.length) timer = setTimeout(flush, FLUSH_MS);
    return;
  }
  const batch = buffer;
  buffer = [];
  try {
    await SystemLog.insertMany(batch, { ordered: false });
  } catch (error) {
    console.error('system log write failed', error.message);
  }
};

/** Keep one log entry. Never throws. */
const record = (entry) => {
  try {
    buffer.push({
      at: entry.at || new Date(),
      level: ['error', 'warning', 'info'].includes(entry.level) ? entry.level : 'info',
      category: clip(entry.category || 'activity', 40),
      source: ['server', 'website', 'desktop'].includes(entry.source) ? entry.source : 'server',
      message: clip(entry.message, 500),
      method: clip(entry.method, 10),
      path: clip(entry.path, 200),
      status: Number.isFinite(entry.status) ? entry.status : null,
      durationMs: Number.isFinite(entry.durationMs) ? Math.round(entry.durationMs) : null,
      user: mongoose.isValidObjectId(entry.user) ? entry.user : null,
      userName: clip(entry.userName, 80),
      details: clip(entry.details, 4000),
    });
    if (buffer.length > MAX_BUFFER) buffer.splice(0, buffer.length - MAX_BUFFER);
    if (buffer.length >= FLUSH_AT) void flush();
    else if (!timer) timer = setTimeout(flush, FLUSH_MS);
  } catch { /* logging must never break the portal */ }
};

const VERBS = { POST: 'Created', PUT: 'Updated', PATCH: 'Updated', DELETE: 'Deleted' };
const activityText = (method, path) => {
  const parts = routeOf(path).replace(/^\/api\//, '').split('/').filter((p) => p && p !== ':id');
  return `${VERBS[method] || method} · ${parts.join(' / ') || 'portal'}`;
};

/** Express middleware: one log entry per request worth keeping, written after the answer is sent. */
const requestLogger = (req, res, next) => {
  const started = Date.now();
  // Keep the error message a route answers with, so the log says what went wrong.
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 400 && body && typeof body === 'object') res.locals.logMessage = body.message || body.error || '';
    return json(body);
  };
  res.on('finish', () => {
    try {
      const path = String(req.originalUrl || req.url || '').split('?')[0];
      if (SKIP.some((r) => r.test(path))) return;
      const { method } = req;
      const status = res.statusCode;
      const durationMs = Date.now() - started;
      const who = { user: req.user?._id, userName: nameOf(req.user) };
      const base = { method, path, status, durationMs, ...who };
      const said = clip(res.locals.logMessage, 300);

      if (path === '/api/users/login' && method === 'POST') {
        const login = clip(req.body?.email || req.body?.username || '', 80);
        if (status < 400) record({ ...base, level: 'info', category: 'login', message: `Signed in: ${login}`, userName: who.userName || login });
        else record({ ...base, level: 'warning', category: 'login_failed', message: `Failed sign-in: ${login}${said ? ` (${said})` : ''}`, userName: login });
        return;
      }
      if (status >= 500) {
        record({ ...base, level: 'error', category: 'server_error', message: said || `Server error ${status} on ${method} ${routeOf(path)}`, details: res.locals.logStack || '' });
        return;
      }
      if (durationMs >= SLOW_MS) {
        record({ ...base, level: 'warning', category: 'slow', message: `Slow: ${method} ${routeOf(path)} took ${(durationMs / 1000).toFixed(1)} s` });
      }
      if (WRITE_METHODS.has(method) && status < 400) {
        record({ ...base, level: 'info', category: 'activity', message: activityText(method, path) });
      }
    } catch { /* never break a request */ }
  });
  next();
};

/** For the global error handler: keep the stack with the request's log entry. */
const noteError = (res, err) => {
  try {
    res.locals.logMessage = res.locals.logMessage || err?.message || '';
    res.locals.logStack = clip(err?.stack, 4000);
  } catch { /* ignore */ }
};

/** A crash that no route caught (unhandledRejection / uncaughtException). */
const recordCrash = (kind, err) => record({
  level: 'error', category: 'crash', message: `${kind}: ${clip(err?.message || err, 400)}`, details: clip(err?.stack, 4000),
});

/** An error on someone's screen, reported by the website or the desktop app. */
const recordClientError = (user, body = {}) => record({
  level: 'error',
  category: body.source === 'desktop' ? 'desktop_error' : 'website_error',
  source: body.source === 'desktop' ? 'desktop' : 'website',
  message: clip(body.message || 'Error on the page', 500),
  path: clip(body.page, 200),
  details: [clip(body.stack, 3000), body.userAgent ? `Browser: ${clip(body.userAgent, 300)}` : ''].filter(Boolean).join('\n\n'),
  user: user?._id,
  userName: nameOf(user),
});

// ---------- reading ----------

const LEVELS = ['error', 'warning', 'info'];
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const validDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * The filter shared by the list, the count and the delete. Dates: from/to (a range), or a
 * year, or a year and month (1–12). to is inclusive of that whole day when it has no time.
 */
const buildFilter = (q = {}) => {
  const filter = {};
  const levels = String(q.level || '').split(',').filter((l) => LEVELS.includes(l));
  if (levels.length) filter.level = { $in: levels };
  if (q.category) filter.category = { $in: String(q.category).split(',').map((c) => clip(c, 40)) };
  if (['server', 'website', 'desktop'].includes(q.source)) filter.source = q.source;
  if (mongoose.isValidObjectId(q.user)) filter.user = q.user;
  if (q.search) {
    const r = new RegExp(escape(clip(q.search, 100)), 'i');
    filter.$or = [{ message: r }, { path: r }, { userName: r }];
  }

  let from = validDate(q.from);
  let to = validDate(q.to);
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(q.to))) to = new Date(to.getTime() + 86400000 - 1);
  const year = Number(q.year);
  const month = Number(q.month);
  if (Number.isInteger(year) && year > 2000 && year < 3000) {
    if (Number.isInteger(month) && month >= 1 && month <= 12) {
      from = new Date(Date.UTC(year, month - 1, 1));
      to = new Date(Date.UTC(year, month, 1) - 1);
    } else {
      from = new Date(Date.UTC(year, 0, 1));
      to = new Date(Date.UTC(year + 1, 0, 1) - 1);
    }
  }
  if (Number(q.olderThanDays) > 0) to = new Date(Date.now() - Number(q.olderThanDays) * 86400000);
  if (from || to) filter.at = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  return filter;
};

const list = async (q = {}) => {
  const filter = buildFilter(q);
  const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
  const page = Math.max(Number(q.page) || 1, 1);
  const [items, total] = await Promise.all([
    SystemLog.find(filter).sort({ at: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SystemLog.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.max(Math.ceil(total / limit), 1) };
};

const count = async (q = {}) => ({ count: await SystemLog.countDocuments(buildFilter(q)) });

/** Storage the logs use, and how much happened in the last day and week. */
const overview = async () => {
  const dayAgo = new Date(Date.now() - 86400000);
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const byLevel = async (since) => {
    const rows = await SystemLog.aggregate([{ $match: { at: { $gte: since } } }, { $group: { _id: '$level', n: { $sum: 1 } } }]);
    return Object.fromEntries(LEVELS.map((l) => [l, rows.find((r) => r._id === l)?.n || 0]));
  };
  let storage = { count: await SystemLog.estimatedDocumentCount(), bytes: null };
  try {
    const [stats] = await SystemLog.aggregate([{ $collStats: { storageStats: {} } }]);
    const s = stats?.storageStats || {};
    storage = { count: s.count ?? storage.count, bytes: (s.storageSize || 0) + (s.totalIndexSize || 0) };
  } catch { /* some database plans do not allow it; the count is enough */ }
  const oldest = await SystemLog.findOne().sort({ at: 1 }).select('at').lean();
  return { storage: { ...storage, oldest: oldest?.at || null }, lastDay: await byLevel(dayAgo), lastWeek: await byLevel(weekAgo) };
};

/** Delete what matches. Without any filter it refuses, unless everything was asked for. */
const remove = async (q = {}) => {
  const filter = buildFilter(q);
  if (!Object.keys(filter).length && q.all !== true) {
    const error = new Error('Choose what to delete (dates, level or type), or confirm deleting every log.');
    error.status = 400;
    throw error;
  }
  const r = await SystemLog.deleteMany(filter);
  return { deleted: r.deletedCount || 0 };
};

// ---------- for the AI assistant ----------

/**
 * A short health report of the last `hours`: totals compared with the period before, the most
 * frequent errors, slow pages and failed sign-ins. No names, so it is safe for the AI.
 */
const healthDigest = async (hours = 24) => {
  const h = Math.min(Math.max(Number(hours) || 24, 1), 24 * 31);
  const now = Date.now();
  const since = new Date(now - h * 3600000);
  const before = new Date(now - 2 * h * 3600000);
  const totals = async (from, to) => {
    const rows = await SystemLog.aggregate([{ $match: { at: { $gte: from, $lt: to } } }, { $group: { _id: { level: '$level', category: '$category' }, n: { $sum: 1 } } }]);
    const out = {};
    rows.forEach((r) => { out[`${r._id.level}:${r._id.category}`] = r.n; });
    return out;
  };
  const errorRows = await SystemLog.aggregate([
    { $match: { at: { $gte: since }, level: 'error' } },
    { $group: { _id: { category: '$category', message: '$message', method: '$method', path: '$path' }, n: { $sum: 1 }, last: { $max: '$at' }, status: { $last: '$status' }, details: { $last: '$details' } } },
    { $sort: { n: -1 } }, { $limit: 40 },
  ]);
  // Group the same error on different records (ids in the path) together.
  const grouped = new Map();
  errorRows.forEach((r) => {
    const key = `${r._id.category}|${r._id.message}|${r._id.method}|${routeOf(r._id.path)}`;
    const g = grouped.get(key) || { type: r._id.category, message: r._id.message, where: r._id.path ? `${r._id.method} ${routeOf(r._id.path)}`.trim() : '', status: r.status, times: 0, last: r.last, detail: clip(r.details, 600) };
    g.times += r.n;
    if (r.last > g.last) g.last = r.last;
    grouped.set(key, g);
  });
  const slowRows = await SystemLog.aggregate([
    { $match: { at: { $gte: since }, category: 'slow' } },
    { $group: { _id: { method: '$method', path: '$path' }, n: { $sum: 1 }, avgMs: { $avg: '$durationMs' }, maxMs: { $max: '$durationMs' } } },
    { $sort: { n: -1 } }, { $limit: 30 },
  ]);
  const slow = new Map();
  slowRows.forEach((r) => {
    const key = `${r._id.method} ${routeOf(r._id.path)}`;
    const g = slow.get(key) || { where: key, times: 0, avgSeconds: 0, maxSeconds: 0 };
    g.avgSeconds = Math.round(((g.avgSeconds * g.times + (r.avgMs / 1000) * r.n) / (g.times + r.n)) * 10) / 10;
    g.times += r.n;
    g.maxSeconds = Math.max(g.maxSeconds, Math.round(r.maxMs / 100) / 10);
    slow.set(key, g);
  });
  return {
    period: `last ${h} hours`,
    totals: await totals(since, new Date(now)),
    previousPeriodTotals: await totals(before, since),
    topErrors: [...grouped.values()].sort((a, b) => b.times - a.times).slice(0, 15),
    slowRequests: [...slow.values()].sort((a, b) => b.times - a.times).slice(0, 10),
    failedSignIns: await SystemLog.countDocuments({ at: { $gte: since }, category: 'login_failed' }),
  };
};

module.exports = {
  record, requestLogger, noteError, recordCrash, recordClientError,
  buildFilter, list, count, overview, remove, healthDigest, flush, routeOf, activityText,
};
