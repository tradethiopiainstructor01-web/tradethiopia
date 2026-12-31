// Reads and writes the assistant's settings. The Gemini key is kept encrypted
// (AES-256-GCM, services/itVault) and is only decrypted here, on the server,
// just before a model call. It is never returned to the browser.
const AiSettings = require('../models/AiSettings');
const vault = require('../services/itVault');
const { normalizeRole, normalizeDept, ACCESS_MODES } = require('./access');

const DEFAULT_MODELS = { default: 'gemini-3.8-flash', light: 'gemini-3.5-flash-lite', backup: 'gemini-3.7-flash' };
const DEFAULT_DAILY_LIMIT = 80;
const SENSITIVE_MODULES = ['hr', 'finance', 'customers', 'contracts'];
const DEFAULT_RETENTION_DAYS = 180;
const DEFAULT_MAX_CHATS = 200;

let cache = { at: 0, doc: null };
const CACHE_MS = 10 * 1000;

const withDefaults = (doc) => {
  const d = doc || {};
  return {
    enabled: d.enabled !== false,
    emergencyStop: Boolean(d.emergencyStop),
    // Default while testing: only the IT Manager.
    accessMode: ACCESS_MODES.includes(d.accessMode) ? d.accessMode : 'manager',
    allowedRoles: Array.isArray(d.allowedRoles) ? d.allowedRoles.map(normalizeRole).filter(Boolean) : [],
    allowedDepartments: Array.isArray(d.allowedDepartments) ? d.allowedDepartments.map(normalizeDept).filter(Boolean) : [],
    dailyRequestLimit: Number(d.dailyRequestLimit) > 0 ? Number(d.dailyRequestLimit) : DEFAULT_DAILY_LIMIT,
    actionsEnabled: d.actionsEnabled !== false,
    disabledTools: Array.isArray(d.disabledTools) ? d.disabledTools : [],
    chatRetentionDays: Number.isInteger(d.chatRetentionDays) && d.chatRetentionDays >= 0 ? d.chatRetentionDays : DEFAULT_RETENTION_DAYS,
    maxChatsPerUser: Number(d.maxChatsPerUser) > 0 ? Number(d.maxChatsPerUser) : DEFAULT_MAX_CHATS,
    models: {
      default: d.models?.default || DEFAULT_MODELS.default,
      light: d.models?.light || DEFAULT_MODELS.light,
      backup: d.models?.backup || DEFAULT_MODELS.backup,
    },
    keyTier: d.apiKey?.cipher ? (d.apiKey.tier || 'free') : (process.env.GEMINI_API_KEY ? (process.env.GEMINI_KEY_TIER === 'paid' ? 'paid' : 'free') : 'free'),
    blockedOnFree: Array.isArray(d.blockedOnFree) ? d.blockedOnFree : SENSITIVE_MODULES,
    extraGuidance: d.extraGuidance || '',
    apiKey: d.apiKey || {},
  };
};

const loadRaw = async () => {
  if (cache.doc && Date.now() - cache.at < CACHE_MS) return cache.doc;
  const doc = await AiSettings.findOne({ key: 'global' }).lean();
  cache = { at: Date.now(), doc: doc || {} };
  return cache.doc;
};

const clearCache = () => { cache = { at: 0, doc: null }; };

const getSettings = async () => withDefaults(await loadRaw());

// The key to call Gemini with, or null. Stored key first, then the GEMINI_API_KEY env var.
const getApiKey = async () => {
  const raw = await loadRaw();
  const stored = raw.apiKey || {};
  if (stored.cipher) {
    if (stored.vaultFingerprint && stored.vaultFingerprint !== vault.keyFingerprint()) {
      return { key: null, problem: 'vault' };
    }
    try {
      return { key: vault.decrypt(stored.cipher), source: 'settings', tier: stored.tier || 'free' };
    } catch {
      return { key: null, problem: 'vault' };
    }
  }
  if (process.env.GEMINI_API_KEY) {
    return { key: process.env.GEMINI_API_KEY, source: 'env', tier: process.env.GEMINI_KEY_TIER === 'paid' ? 'paid' : 'free' };
  }
  return { key: null, problem: 'missing' };
};

// What the settings page may see. No cipher, no key.
const publicSettings = async () => {
  const s = withDefaults(await loadRaw());
  const k = s.apiKey;
  const vaultOk = !k.cipher || !k.vaultFingerprint || k.vaultFingerprint === vault.keyFingerprint();
  return {
    enabled: s.enabled,
    emergencyStop: s.emergencyStop,
    accessMode: s.accessMode,
    allowedRoles: s.allowedRoles,
    allowedDepartments: s.allowedDepartments,
    dailyRequestLimit: s.dailyRequestLimit,
    actionsEnabled: s.actionsEnabled,
    disabledTools: s.disabledTools,
    chatRetentionDays: s.chatRetentionDays,
    maxChatsPerUser: s.maxChatsPerUser,
    models: s.models,
    blockedOnFree: s.blockedOnFree,
    extraGuidance: s.extraGuidance,
    key: k.cipher
      ? {
          source: 'settings', last4: k.last4, label: k.label, googleProject: k.googleProject, tier: k.tier || 'free',
          addedAt: k.addedAt, addedByName: k.addedByName, lastTestAt: k.lastTestAt, lastTestOk: k.lastTestOk,
          lastTestMessage: k.lastTestMessage, readable: vaultOk,
        }
      : process.env.GEMINI_API_KEY
        ? { source: 'server', last4: String(process.env.GEMINI_API_KEY).slice(-4), tier: s.keyTier, readable: true }
        : null,
  };
};

const updateSettings = async (patch, byName) => {
  await AiSettings.updateOne({ key: 'global' }, { $set: { ...patch, updatedByName: byName || '' } }, { upsert: true });
  clearCache();
};

const saveApiKey = async ({ key, label, googleProject, tier }, byName) => {
  const clean = String(key || '').trim();
  await updateSettings({
    apiKey: {
      cipher: vault.encrypt(clean),
      vaultFingerprint: vault.keyFingerprint(),
      last4: clean.slice(-4),
      label: String(label || '').slice(0, 60),
      googleProject: String(googleProject || '').slice(0, 80),
      tier: tier === 'paid' ? 'paid' : 'free',
      addedAt: new Date(),
      addedByName: byName || '',
    },
  }, byName);
};

const removeApiKey = async (byName) => {
  await AiSettings.updateOne({ key: 'global' }, { $unset: { apiKey: 1 }, $set: { updatedByName: byName || '' } }, { upsert: true });
  clearCache();
};

const recordKeyTest = async (ok, message) => {
  await AiSettings.updateOne({ key: 'global' }, {
    $set: { 'apiKey.lastTestAt': new Date(), 'apiKey.lastTestOk': ok, 'apiKey.lastTestMessage': String(message || '').slice(0, 200) },
  });
  clearCache();
};

module.exports = {
  DEFAULT_MODELS, DEFAULT_DAILY_LIMIT, SENSITIVE_MODULES, DEFAULT_RETENTION_DAYS, DEFAULT_MAX_CHATS,
  withDefaults, getSettings, getApiKey, publicSettings, updateSettings, saveApiKey, removeApiKey, recordKeyTest, clearCache,
};
