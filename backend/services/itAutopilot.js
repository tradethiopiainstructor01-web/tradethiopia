// Keeps task statuses in step with GitHub without anyone pressing a button:
//   1. every linked repository gets a webhook, so GitHub tells us at once;
//   2. repositories without a working webhook are read every minute instead, and the
//      others every ten minutes in case GitHub's message was lost.
// It runs while somebody has the IT workspace open (called from GET /api/it/changes).
const crypto = require('crypto');
const ITIntegration = require('../models/ITIntegration');
const Project = require('../models/Project');
const { encrypt, decrypt } = require('./itVault');
const { gh } = require('./githubClient');
const { syncProject } = require('./itAutomation');

const MINUTE = 60 * 1000;
const LOOK_EVERY = 15 * 1000;
const HOOK_RETRY = 12 * 60 * MINUTE;
const HOOK_PATH = '/api/it-projects/github/webhook';

const getWebhookSecret = async () => {
  const doc = await ITIntegration.findOne({ provider: 'github' });
  if (!doc) return null;
  if (!doc.webhookSecretEnc) {
    doc.webhookSecretEnc = encrypt(crypto.randomBytes(24).toString('hex'));
    await doc.save();
  }
  return decrypt(doc.webhookSecretEnc);
};
const webhookToken = (secret) => crypto.createHash('sha256').update(`url:${secret}`).digest('hex').slice(0, 32);

/** Creates the repository webhook, or takes over the one already there. Returns its id. */
const ensureWebhook = async (token, fullName, base) => {
  const secret = await getWebhookSecret();
  if (!secret) throw new Error('GitHub is not connected.');
  const wanted = {
    active: true,
    events: ['push', 'pull_request'],
    config: { url: `${base}${HOOK_PATH}?token=${webhookToken(secret)}`, content_type: 'json', secret, insecure_ssl: '0' },
  };
  const hooks = await gh(token, 'GET', `/repos/${fullName}/hooks?per_page=100`);
  const mine = (hooks || []).find((h) => String(h.config?.url || '').startsWith(`${base}${HOOK_PATH}`));
  const hook = mine
    ? await gh(token, 'PATCH', `/repos/${fullName}/hooks/${mine.id}`, wanted)
    : await gh(token, 'POST', `/repos/${fullName}/hooks`, { name: 'web', ...wanted });
  return hook.id;
};

// Only our own public address may receive GitHub's messages; never trust a forwarded host here.
const publicBase = (host = '') => {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL.replace(/\/+$/, '');
  return /^[a-z0-9.-]+\.awsapprunner\.com$/i.test(host) ? `https://${host}` : '';
};

// Written without the Project model's hooks: these notes are not a change people need to see.
const note = (project, fields) => Project.collection.updateOne(
  { _id: project._id },
  { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`repo.${k}`, v])) },
);

const lookAfter = async (project, token, base) => {
  const auto = project.repo.automation || {};
  const triedLately = auto.hookTriedAt && Date.now() - new Date(auto.hookTriedAt).getTime() < HOOK_RETRY;
  if (base && !(auto.enabled && project.repo.webhookId) && !triedLately) {
    try {
      const id = await ensureWebhook(token, project.repo.fullName, base);
      await note(project, { webhookId: id, 'automation.enabled': true, 'automation.hookTriedAt': new Date(), 'automation.hookError': '' });
    } catch (error) {
      await note(project, { 'automation.enabled': false, 'automation.hookTriedAt': new Date(), 'automation.hookError': String(error.message).slice(0, 200) });
    }
  }
  await syncProject(project, token);
};

let lastLook = 0;
let running = false;
const runAutopilot = async (host) => {
  if (running || Date.now() - lastLook < LOOK_EVERY) return;
  running = true;
  lastLook = Date.now();
  try {
    const conn = await ITIntegration.findOne({ provider: 'github' }).lean();
    if (!conn?.tokenEnc) return;
    const token = decrypt(conn.tokenEnc);
    const ago = (ms) => new Date(Date.now() - ms);
    const notSince = (date) => ({ $or: [{ 'repo.automation.checkedAt': { $exists: false } }, { 'repo.automation.checkedAt': null }, { 'repo.automation.checkedAt': { $lt: date } }] });
    // GitHub allows 5,000 reads an hour: with many such repositories, read each less often.
    const unhooked = await Project.countDocuments({ 'repo.fullName': { $nin: ['', null] }, 'repo.automation.enabled': { $ne: true } });
    const due = {
      'repo.fullName': { $nin: ['', null] },
      'repo.automation.off': { $ne: true },
      $or: [
        { 'repo.automation.enabled': true, ...notSince(ago(10 * MINUTE)) },
        { 'repo.automation.enabled': { $ne: true }, ...notSince(ago(MINUTE * Math.max(1, Math.ceil(unhooked / 10)))) },
      ],
    };
    const rows = await Project.find(due).select('_id').limit(20).lean();
    for (const { _id } of rows) {
      // Claim it, so two servers never read the same repository at once.
      const claim = await Project.collection.updateOne({ _id, ...due }, { $set: { 'repo.automation.checkedAt': new Date() } });
      if (!claim.modifiedCount) continue;
      const project = await Project.findById(_id);
      await lookAfter(project, token, publicBase(host)).catch((e) => console.error('IT autopilot', project.repo.fullName, e.message));
    }
  } catch (error) {
    console.error('IT autopilot failed:', error.message);
  } finally {
    running = false;
  }
};

module.exports = { runAutopilot, ensureWebhook, getWebhookSecret, webhookToken, publicBase };
