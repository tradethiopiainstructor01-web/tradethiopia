const Project = require('../models/Project');
const { encrypt, decrypt } = require('../services/itVault');

const normalizeRole = (role = '') => role.toString().trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const isItManagerRole = (role) => ['admin', 'itmanager', 'itadmin'].includes(normalizeRole(role));
const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';
const ENVIRONMENTS = ['development', 'staging', 'production'];
const KEY_RE = /^[A-Z_][A-Z0-9_]*$/i;
const MAX_LOG = 300;
const MAX_HISTORY = 20;

const requireUser = (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Login required' });
    return false;
  }
  return true;
};
const requireManager = (req, res) => {
  if (!requireUser(req, res)) return false;
  if (!isItManagerRole(req.user.role)) {
    res.status(403).json({ success: false, message: 'Only the IT Manager can do this.' });
    return false;
  }
  return true;
};

const fail = (res, error) => res.status(500).json({ success: false, message: error.message || 'Request failed' });

const logAccess = (project, req, action, key = '', environment = '') => {
  project.envAccessLog.push({ userName: displayName(req.user), action, key, environment, at: new Date() });
  if (project.envAccessLog.length > MAX_LOG) project.envAccessLog.splice(0, project.envAccessLog.length - MAX_LOG);
};

// Never send values; non-managers also don't learn who edited what.
const publicVar = (v, manager) => ({
  _id: v._id,
  key: v.key,
  description: v.description,
  environment: v.environment,
  hasValue: Boolean(v.valueEnc),
  ...(manager ? { updatedByName: v.updatedByName, updatedAt: v.updatedAt } : {}),
});

// ── Guidelines (read: everyone, write: IT Manager) ──────────

const getGuidelines = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const project = await Project.findById(req.params.id).select('guidelines').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const g = project.guidelines || {};
    const manager = isItManagerRole(req.user.role);
    res.json({
      success: true,
      data: {
        content: g.content || '',
        version: g.version || 0,
        updatedByName: g.updatedByName || '',
        updatedAt: g.updatedAt,
        canEdit: manager,
        history: manager ? (g.history || []).slice().reverse().map((h) => ({ version: h.version, updatedByName: h.updatedByName, updatedAt: h.updatedAt, content: h.content })) : [],
      },
    });
  } catch (error) {
    fail(res, error);
  }
};

const saveGuidelines = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const content = String(req.body?.content ?? '');
    if (content.length > 200000) return res.status(400).json({ success: false, message: 'Guidelines are too long (200k characters max).' });
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const g = project.guidelines || {};
    if ((g.content || '') === content) return res.json({ success: true, data: { version: g.version || 0, unchanged: true } });
    if (g.version) {
      g.history = g.history || [];
      g.history.push({ content: g.content, version: g.version, updatedByName: g.updatedByName, updatedAt: g.updatedAt });
      if (g.history.length > MAX_HISTORY) g.history.splice(0, g.history.length - MAX_HISTORY);
    }
    g.content = content;
    g.version = (g.version || 0) + 1;
    g.updatedByName = displayName(req.user);
    g.updatedAt = new Date();
    project.guidelines = g;
    project.markModified('guidelines');
    await project.save();
    res.json({ success: true, data: { version: g.version, updatedByName: g.updatedByName, updatedAt: g.updatedAt } });
  } catch (error) {
    fail(res, error);
  }
};

// ── Environment variables ───────────────────────────────────

const listEnvVars = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const project = await Project.findById(req.params.id).select('envVars').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const manager = isItManagerRole(req.user.role);
    res.json({
      success: true,
      data: {
        canManage: manager,
        vars: (project.envVars || []).map((v) => publicVar(v, manager))
          .sort((a, b) => ENVIRONMENTS.indexOf(a.environment) - ENVIRONMENTS.indexOf(b.environment) || a.key.localeCompare(b.key)),
      },
    });
  } catch (error) {
    fail(res, error);
  }
};

const readVarInput = (body = {}) => {
  const key = String(body.key || '').trim();
  const environment = ENVIRONMENTS.includes(body.environment) ? body.environment : 'development';
  return { key, environment, value: body.value, description: String(body.description || '').trim().slice(0, 300) };
};

const addEnvVar = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const { key, environment, value, description } = readVarInput(req.body);
    if (!KEY_RE.test(key)) return res.status(400).json({ success: false, message: 'Use letters, digits and underscores only (e.g. DATABASE_URL).' });
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    if (project.envVars.some((v) => v.key === key && v.environment === environment)) {
      return res.status(409).json({ success: false, message: `${key} already exists in ${environment}.` });
    }
    project.envVars.push({ key, environment, description, valueEnc: value ? encrypt(String(value)) : '', updatedByName: displayName(req.user), updatedAt: new Date() });
    logAccess(project, req, 'added', key, environment);
    await project.save();
    res.status(201).json({ success: true, data: publicVar(project.envVars[project.envVars.length - 1], true) });
  } catch (error) {
    fail(res, error);
  }
};

// value: undefined keeps the stored secret; '' clears it.
const updateEnvVar = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const v = project.envVars.id(req.params.varId);
    if (!v) return res.status(404).json({ success: false, message: 'Variable not found' });
    const { key, environment, value, description } = readVarInput({ ...v.toObject(), ...req.body, value: req.body?.value });
    if (!KEY_RE.test(key)) return res.status(400).json({ success: false, message: 'Use letters, digits and underscores only.' });
    if (project.envVars.some((o) => String(o._id) !== String(v._id) && o.key === key && o.environment === environment)) {
      return res.status(409).json({ success: false, message: `${key} already exists in ${environment}.` });
    }
    v.key = key;
    v.environment = environment;
    v.description = description;
    if (value !== undefined) v.valueEnc = value ? encrypt(String(value)) : '';
    v.updatedByName = displayName(req.user);
    v.updatedAt = new Date();
    logAccess(project, req, value !== undefined ? 'changed value' : 'edited', key, environment);
    await project.save();
    res.json({ success: true, data: publicVar(v, true) });
  } catch (error) {
    fail(res, error);
  }
};

const deleteEnvVar = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const v = project.envVars.id(req.params.varId);
    if (!v) return res.status(404).json({ success: false, message: 'Variable not found' });
    logAccess(project, req, 'deleted', v.key, v.environment);
    v.deleteOne();
    await project.save();
    res.json({ success: true });
  } catch (error) {
    fail(res, error);
  }
};

// Parse a pasted .env file: KEY=value lines, comments and quotes handled.
const parseDotEnv = (text = '') => {
  const out = [];
  String(text).split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const m = line.replace(/^export\s+/, '').match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) return;
    let value = m[2];
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    out.push({ key: m[1], value });
  });
  return out;
};

const importEnv = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const environment = ENVIRONMENTS.includes(req.body?.environment) ? req.body.environment : 'development';
    const overwrite = req.body?.overwrite !== false;
    const parsed = parseDotEnv(req.body?.content);
    if (!parsed.length) return res.status(400).json({ success: false, message: 'No KEY=value lines found.' });
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    let added = 0; let updated = 0; let skipped = 0;
    parsed.forEach(({ key, value }) => {
      const existing = project.envVars.find((v) => v.key === key && v.environment === environment);
      if (existing) {
        if (!overwrite) { skipped += 1; return; }
        existing.valueEnc = value ? encrypt(value) : '';
        existing.updatedByName = displayName(req.user);
        existing.updatedAt = new Date();
        updated += 1;
      } else {
        project.envVars.push({ key, environment, valueEnc: value ? encrypt(value) : '', updatedByName: displayName(req.user), updatedAt: new Date() });
        added += 1;
      }
    });
    logAccess(project, req, `imported ${parsed.length} variables`, '', environment);
    await project.save();
    res.json({ success: true, data: { added, updated, skipped } });
  } catch (error) {
    fail(res, error);
  }
};

const revealEnvVar = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const v = project.envVars.id(req.params.varId);
    if (!v) return res.status(404).json({ success: false, message: 'Variable not found' });
    let value = '';
    try {
      value = v.valueEnc ? decrypt(v.valueEnc) : '';
    } catch {
      return res.status(500).json({ success: false, message: 'Could not decrypt this value. Was IT_VAULT_KEY changed?' });
    }
    logAccess(project, req, req.body?.action === 'copied' ? 'copied' : 'revealed', v.key, v.environment);
    await project.save();
    res.json({ success: true, data: { value } });
  } catch (error) {
    fail(res, error);
  }
};

const quoteEnv = (value) => (/[\s#"'=]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);

const exportEnv = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const environment = ENVIRONMENTS.includes(req.query.environment) ? req.query.environment : 'development';
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const lines = [`# ${project.name} — ${environment}`, `# Exported ${new Date().toISOString()} by ${displayName(req.user)}`];
    project.envVars.filter((v) => v.environment === environment).sort((a, b) => a.key.localeCompare(b.key)).forEach((v) => {
      let value = '';
      try { value = v.valueEnc ? decrypt(v.valueEnc) : ''; } catch { value = ''; }
      if (v.description) lines.push(`# ${v.description}`);
      lines.push(`${v.key}=${quoteEnv(value)}`);
    });
    logAccess(project, req, 'exported .env', '', environment);
    await project.save();
    res.json({ success: true, data: { content: `${lines.join('\n')}\n`, filename: `.env.${environment}` } });
  } catch (error) {
    fail(res, error);
  }
};

const getAccessLog = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id).select('envAccessLog').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    res.json({ success: true, data: (project.envAccessLog || []).slice().reverse().slice(0, 100) });
  } catch (error) {
    fail(res, error);
  }
};

module.exports = {
  getGuidelines,
  saveGuidelines,
  listEnvVars,
  addEnvVar,
  updateEnvVar,
  deleteEnvVar,
  importEnv,
  revealEnvVar,
  exportEnv,
  getAccessLog,
  _parseDotEnv: parseDotEnv,
};
