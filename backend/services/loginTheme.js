// The design of the login page, chosen by the IT Manager. The names match
// LOGIN_THEMES in frontend/src/login/themes.js.
const PortalSetting = require('../models/PortalSetting');

const THEMES = ['tower', 'genna', 'coffee', 'highlands', 'classic'];
const DEFAULT_THEME = 'highlands';
const KEEP_MS = 60 * 1000;

// The login page is opened all day by everyone: ask the database at most once a minute.
let kept = null;
let keptAt = 0;

const publicView = (doc) => ({
  theme: THEMES.includes(doc?.theme) ? doc.theme : DEFAULT_THEME,
  updatedAt: doc?.updatedAt || null,
  updatedByName: doc?.updatedByName || '',
});

const getLoginTheme = async () => {
  if (kept && Date.now() - keptAt < KEEP_MS) return kept;
  kept = publicView(await PortalSetting.findOne({ key: 'login' }).lean());
  keptAt = Date.now();
  return kept;
};

const setLoginTheme = async (theme, byName) => {
  if (!THEMES.includes(theme)) throw Object.assign(new Error('Choose one of the login designs.'), { status: 400 });
  const doc = await PortalSetting.findOneAndUpdate(
    { key: 'login' },
    { $set: { theme, updatedByName: byName || '' } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  kept = publicView(doc);
  keptAt = Date.now();
  return kept;
};

const forget = () => { kept = null; };

module.exports = { THEMES, DEFAULT_THEME, getLoginTheme, setLoginTheme, forget };
