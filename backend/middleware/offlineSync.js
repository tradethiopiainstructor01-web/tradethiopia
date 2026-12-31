// Safe syncing of work done while offline (the desktop app and the website queue it).
//
// 1. idempotency: a change carries an Idempotency-Key. The first answer is remembered, so the
//    same change sent again (the reply was lost on a bad network) is not applied twice.
// 2. guardOfflineBase: a change made offline carries X-Offline-Base, the record's updatedAt
//    the person saw. If someone else changed the record since, the change is refused (409)
//    and the person decides, instead of silently overwriting the other person's work.
// 3. offlineTimeOf: a change made offline carries X-Offline-At, the time it was really done
//    (a note written at 9:00 and sent at 11:00 says 9:00). Only a time in the last 30 days is
//    believed; anything else counts as now.
// Permissions are checked as usual when the change arrives, with the person's current login.
const IdempotencyRecord = require('../models/IdempotencyRecord');

const KEY = /^[A-Za-z0-9_-]{8,80}$/;
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const idempotency = async (req, res, next) => {
  const key = req.get('Idempotency-Key');
  if (!key || !MUTATING.has(req.method) || !req.user?._id) return next();
  if (!KEY.test(key)) return res.status(400).json({ success: false, message: 'Invalid Idempotency-Key.' });

  const scope = { user: req.user._id, key };
  const fingerprint = `${req.method} ${req.baseUrl}${req.path}`.slice(0, 300);
  let record;
  try {
    record = await IdempotencyRecord.create({ ...scope, fingerprint });
  } catch (error) {
    if (error.code !== 11000) return next(error);
    const seen = await IdempotencyRecord.findOne(scope).lean();
    if (!seen || seen.fingerprint !== fingerprint) {
      return res.status(422).json({ success: false, message: 'This change key was already used for something else.' });
    }
    if (seen.status === null || seen.status === undefined) {
      return res.status(409).json({ success: false, inProgress: true, message: 'This change is still being saved.' });
    }
    res.set('Idempotent-Replay', 'true');
    return res.status(seen.status).json(seen.body);
  }

  let stored = false;
  const json = res.json.bind(res);
  res.json = (body) => {
    stored = true;
    // A server error is not remembered, so the change can be tried again.
    const save = res.statusCode >= 500
      ? IdempotencyRecord.deleteOne({ _id: record._id })
      : IdempotencyRecord.updateOne({ _id: record._id }, { $set: { status: res.statusCode, body } });
    save.catch((e) => console.error('idempotency record failed', e.message));
    return json(body);
  };
  // Answered some other way (or the connection dropped): forget the key so a retry works.
  res.on('close', () => {
    if (!stored) IdempotencyRecord.deleteOne({ _id: record._id }).catch(() => {});
  });
  return next();
};

const MAX_OFFLINE_MS = 30 * 24 * 60 * 60 * 1000;
/** When a change was really made: X-Offline-At if believable, otherwise now. */
const offlineTimeOf = (req, now = Date.now()) => {
  const at = Date.parse(req.get?.('X-Offline-At') || '');
  return !Number.isNaN(at) && at <= now && at >= now - MAX_OFFLINE_MS ? new Date(at) : new Date(now);
};

// Sent back with a whole record but never written by a person: not a clash.
const BOOKKEEPING = new Set(['id', 'createdAt', 'updatedAt', 'version', 'pendingSync']);

// Two values are the same if they serialize the same (dates, ids); empty counts as empty.
const comparable = (value) => (value === undefined || value === null || value === '' ? null : JSON.stringify(value));

/** `load(req)` returns the record as it is now (with updatedAt), or null. */
const guardOfflineBase = (load) => async (req, res, next) => {
  const base = req.get('X-Offline-Base');
  if (!base || req.get('X-Offline-Force') === '1') return next();
  const baseTime = Date.parse(base);
  if (Number.isNaN(baseTime)) return res.status(400).json({ success: false, message: 'Invalid X-Offline-Base.' });
  try {
    const current = await load(req);
    if (!current?.updatedAt) return next(); // the handler answers "not found" itself
    if (new Date(current.updatedAt).getTime() <= baseTime) return next();
    // Only fields this change writes with a value different from the one there now can clash.
    // When none do, saving it changes nothing anyone else did.
    const body = req.body || {};
    const fields = Object.keys(body)
      .filter((k) => !k.startsWith('$') && !k.startsWith('_') && !BOOKKEEPING.has(k))
      .filter((k) => comparable(body[k]) !== comparable(current[k]));
    if (!fields.length) return next();
    const now = Object.fromEntries(fields.map((k) => [k, current[k] === undefined ? null : current[k]]));
    return res.status(409).json({
      success: false,
      conflict: true,
      message: 'Someone else changed this while you were offline.',
      data: { _id: current._id, updatedAt: current.updatedAt, current: now },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { idempotency, guardOfflineBase, offlineTimeOf };
