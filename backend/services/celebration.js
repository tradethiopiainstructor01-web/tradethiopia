// "Celebrate today": fireworks on everyone's login page until midnight in Addis Ababa.
const PortalSetting = require('../models/PortalSetting');

const KEEP_MS = 60 * 1000;
const MAX_TEXT = 60;
const ADDIS_MS = 3 * 60 * 60 * 1000; // UTC+3 all year
const DAY_MS = 24 * 60 * 60 * 1000;

let kept; let keptAt = 0;

/** The next midnight in Addis Ababa. */
const endOfDay = (now = Date.now()) => new Date((Math.floor((now + ADDIS_MS) / DAY_MS) + 1) * DAY_MS - ADDIS_MS);

const view = (doc) => (doc?.celebrateUntil ? { text: doc.celebrateText || '', until: new Date(doc.celebrateUntil), byName: doc.updatedByName || '' } : null);
const running = (c, now) => (c && c.until.getTime() > now ? c : null);

/** Today's celebration, or null. */
const getCelebration = async (now = Date.now()) => {
  if (!keptAt || now - keptAt >= KEEP_MS) {
    kept = view(await PortalSetting.findOne({ key: 'celebration' }).lean());
    keptAt = now;
  }
  return running(kept, now);
};

const setCelebration = async ({ on, text } = {}, byName = '', now = Date.now()) => {
  if (typeof on !== 'boolean') throw Object.assign(new Error('Say if the celebration should start or stop.'), { status: 400 });
  if (text !== undefined && typeof text !== 'string') throw Object.assign(new Error('The message must be text.'), { status: 400 });
  const message = (text || '').replace(/\s+/g, ' ').trim();
  if (message.length > MAX_TEXT) throw Object.assign(new Error(`Keep the message under ${MAX_TEXT} characters.`), { status: 400 });
  const doc = await PortalSetting.findOneAndUpdate(
    { key: 'celebration' },
    { $set: { celebrateUntil: on ? endOfDay(now) : null, celebrateText: on ? message : '', updatedByName: byName } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  kept = view(doc); keptAt = now;
  return running(kept, now);
};

const forget = () => { kept = undefined; keptAt = 0; };

module.exports = { getCelebration, setCelebration, endOfDay, forget, MAX_TEXT };
