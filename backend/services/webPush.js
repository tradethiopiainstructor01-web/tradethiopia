// Notifications that arrive while the website is closed (standard web push, free).
const webpush = require('web-push');
const PushKey = require('../models/PushKey');
const PushSubscription = require('../models/PushSubscription');
const { encrypt, decrypt, keyFingerprint } = require('./itVault');

const SUBJECT = 'https://www.tradeethiopian.com';
const MAX_DEVICES = 10;
const KEEP_SECONDS = 3 * 24 * 3600; // delivered when the device is back online within 3 days

// The browser tells us where to send, so only accept the real push services.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/];
const isPushEndpoint = (value) => {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.some((h) => h.test(url.hostname));
  } catch { return false; }
};

const tryDecrypt = (value) => { try { return decrypt(value); } catch { return null; } };

// Servers that share the database (live, the Vercel backend, local dev) may hold
// different vault keys. Each vault key gets its own key pair, so one server can never
// lock another out by saving a key pair that the other cannot decrypt.
let cached = null;
const getKeys = async () => {
  if (cached) return cached;
  const name = `vapid:${keyFingerprint()}`;
  let row = await PushKey.findOne({ name }).lean();
  if (!row) {
    // Keep the first key pair (named 'vapid') when this server can read it, so devices stay connected.
    const legacy = await PushKey.findOne({ name: 'vapid' }).lean();
    const legacyPrivate = legacy && tryDecrypt(legacy.privateKeyEnc);
    const pair = legacyPrivate ? { publicKey: legacy.publicKey, privateKey: legacyPrivate } : webpush.generateVAPIDKeys();
    try {
      await PushKey.init(); // the unique index must exist, so two servers cannot both create a key
      row = (await PushKey.create({ name, publicKey: pair.publicKey, privateKeyEnc: encrypt(pair.privateKey) })).toObject();
    } catch (error) {
      if (error.code !== 11000) throw error;
      row = await PushKey.findOne({ name }).lean(); // another server was first
    }
  }
  cached = { publicKey: row.publicKey, privateKey: decrypt(row.privateKeyEnc) };
  return cached;
};

const subscribe = async (userId, { endpoint, keys } = {}) => {
  if (!isPushEndpoint(endpoint) || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
    throw Object.assign(new Error('This browser sent an invalid subscription.'), { status: 400 });
  }
  // A browser belongs to whoever is signed in on it now.
  await PushSubscription.findOneAndUpdate(
    { endpoint },
    { $set: { user: userId, keys: { p256dh: keys.p256dh, auth: keys.auth } } },
    { upsert: true, new: true, runValidators: true },
  );
  const old = await PushSubscription.find({ user: userId }).sort({ updatedAt: -1 }).skip(MAX_DEVICES).select('_id').lean();
  if (old.length) await PushSubscription.deleteMany({ _id: { $in: old.map((s) => s._id) } });
};

const unsubscribe = (userId, endpoint) => PushSubscription.deleteOne({ user: userId, endpoint: String(endpoint || '') });

/** Send to every device of one user. Returns how many devices accepted it. */
const sendToUser = async (userId, { title, body, url = '/it', tag }) => {
  const devices = await PushSubscription.find({ user: userId }).lean();
  if (!devices.length) return 0;
  const { publicKey, privateKey } = await getKeys();
  const payload = JSON.stringify({ title, body: String(body || '').slice(0, 300), url, tag });
  const results = await Promise.all(devices.map(async (d) => {
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: d.keys }, payload, {
        TTL: KEEP_SECONDS, urgency: 'high', timeout: 10000, vapidDetails: { subject: SUBJECT, publicKey, privateKey },
      });
      return true;
    } catch (error) {
      // Gone: the person blocked notifications or removed the browser.
      if ([404, 410].includes(error.statusCode)) await PushSubscription.deleteOne({ _id: d._id });
      else console.error('web push failed', error.statusCode || error.message);
      return false;
    }
  }));
  return results.filter(Boolean).length;
};

/** Called for every new Notification; only "you were given a task" goes to the device. */
const pushNotifications = async (docs = []) => {
  const given = docs.filter((n) => n?.metadata?.taskGiven);
  await Promise.all(given.map((n) => sendToUser(n.user, {
    title: 'New task for you',
    body: n.text,
    url: n.link || '/it?tab=mywork',
    tag: n.itTaskId ? `task-${n.itTaskId}` : undefined,
  }).catch((error) => console.error('web push failed', error.message))));
};

module.exports = { getKeys, subscribe, unsubscribe, sendToUser, pushNotifications, isPushEndpoint };
