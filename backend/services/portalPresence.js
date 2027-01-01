// How many people are using the portal now: shown on the public login page as one number,
// never as names. Kept in the database, so it is right with several servers.
const mongoose = require('mongoose');
const PortalPresence = require('../models/PortalPresence');

const WRITE_MS = 2 * 60 * 1000;   // write a person down at most this often
const ONLINE_MS = 6 * 60 * 1000;  // used the portal within this time
const KEEP_MS = 60 * 1000;        // the login page is opened all day: count at most once a minute

const written = new Map(); // user id -> when last written
let kept = null; let keptAt = 0;
let indexed = false; // indexes are not made by themselves here (config/db.js)
const connected = () => mongoose.connection.readyState === 1;

/** Notes that this person is using the portal. Never delays or fails their request. */
const seen = (userId, now = Date.now()) => {
  const id = String(userId || '');
  if (!id || !module.exports.connected() || now - (written.get(id) || 0) < WRITE_MS) return;
  written.set(id, now);
  if (written.size > 5000) written.delete(written.keys().next().value);
  if (!indexed) { indexed = true; PortalPresence.createIndexes().catch((error) => { indexed = false; console.error('Online count index:', error.message); }); }
  PortalPresence.updateOne({ _id: id }, { $set: { lastSeenAt: new Date(now) } }, { upsert: true })
    .catch((error) => { if (error.code !== 11000) console.error('Online count note:', error.message); });
};

/** The number of people online, or null when it cannot be counted. */
const onlineCount = async (now = Date.now()) => {
  if (keptAt && now - keptAt < KEEP_MS) return kept;
  keptAt = now;
  try {
    kept = module.exports.connected() ? await PortalPresence.countDocuments({ lastSeenAt: { $gt: new Date(now - ONLINE_MS) } }) : null;
  } catch (error) { console.error('Online count:', error.message); kept = null; }
  return kept;
};

const forget = () => { written.clear(); kept = null; keptAt = 0; };

module.exports = { seen, onlineCount, forget, connected, WRITE_MS, ONLINE_MS, KEEP_MS };
