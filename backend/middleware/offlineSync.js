// Safe syncing of work done while offline (the desktop app and the website queue it).
//
// 1. idempotency: a change carries an Idempotency-Key. The first answer is remembered, so the
//    same change sent again (the reply was lost on a bad network) is not applied twice.
// 2. guardOfflineBase: a change made offline carries X-Offline-Base, the record's updatedAt
//    the person saw. If someone else changed the record since, the change is refused (409)
//    and the person decides, instead of silently overwriting the other person's work.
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
    // Show only what this change touches, as it is now.
    const fields = Object.keys(req.body || {}).filter((k) => !k.startsWith('$'));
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

module.exports = { idempotency, guardOfflineBase };
