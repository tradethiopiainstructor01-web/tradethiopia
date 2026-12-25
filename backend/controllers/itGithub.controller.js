const ITIntegration = require('../models/ITIntegration');
const ITGithubIdentity = require('../models/ITGithubIdentity');
const Project = require('../models/Project');
const { encrypt, decrypt } = require('../services/itVault');
const { gh, ghAll } = require('../services/githubClient');

const normalizeRole = (role = '') => role.toString().trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const isItManagerRole = (role) => ['admin', 'itmanager', 'itadmin'].includes(normalizeRole(role));
const displayName = (user = {}) => user.fullName || user.name || user.username || user.email || '';
const ISSUE_KEY_RE = /\b([A-Z][A-Z0-9]{1,7}-\d+)\b/g;
const DAY = 24 * 60 * 60 * 1000;

// Short-lived caches keep the UI fast and stay well inside GitHub's free rate limit.
const cache = new Map();
const cached = async (key, ttlMs, loader, refresh = false) => {
  const hit = cache.get(key);
  if (!refresh && hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await loader();
  cache.set(key, { at: Date.now(), value });
  return value;
};
const dropCache = (prefix) => { [...cache.keys()].forEach((k) => { if (k.startsWith(prefix)) cache.delete(k); }); };

const sendError = (res, error, fallback = 'GitHub request failed') => {
  const status = error.status && error.status < 500 ? (error.status === 401 ? 400 : error.status) : 500;
  const message = error.status === 401
    ? 'GitHub rejected the token. Ask the IT Manager to reconnect GitHub.'
    : (error.message || fallback);
  res.status(status).json({ success: false, message });
};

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

const getConnection = async () => {
  const doc = await ITIntegration.findOne({ provider: 'github' }).lean();
  if (!doc?.tokenEnc || !doc.org) return null;
  return { org: doc.org, token: decrypt(doc.tokenEnc), login: doc.login, ownerType: doc.ownerType || 'org' };
};

const needConnection = async (res) => {
  const conn = await getConnection();
  if (!conn) res.status(400).json({ success: false, message: 'GitHub is not connected yet. The IT Manager can connect it under Project details → Code.' });
  return conn;
};

// ── Settings ────────────────────────────────────────────────

const getStatus = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const doc = await ITIntegration.findOne({ provider: 'github' }).lean();
    res.json({
      success: true,
      data: {
        connected: Boolean(doc?.tokenEnc && doc?.org),
        org: doc?.org || '',
        ownerType: doc?.ownerType || 'org',
        login: isItManagerRole(req.user.role) ? doc?.login || '' : undefined,
        connectedByName: doc?.connectedByName || '',
        connectedAt: doc?.connectedAt,
        canManage: isItManagerRole(req.user.role),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

const saveSettings = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const token = String(req.body?.token || '').trim();
    if (!token) return res.status(400).json({ success: false, message: 'A GitHub token is required.' });

    const me = await gh(token, 'GET', '/user');
    // Organization name, or empty / the token's own username for a personal account.
    const org = String(req.body?.org || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/.*$/, '') || me.login;
    let ownerType = 'org';
    let role = '';
    if (org.toLowerCase() === me.login.toLowerCase()) {
      ownerType = 'user';
    } else {
      try {
        await gh(token, 'GET', `/orgs/${encodeURIComponent(org)}`);
      } catch (err) {
        if (err.status === 404) {
          return res.status(400).json({ success: false, message: `Organization "${org}" was not found or this token can't see it. Leave the organization empty to use the account ${me.login}.` });
        }
        throw err;
      }
      try {
        const membership = await gh(token, 'GET', `/orgs/${encodeURIComponent(org)}/memberships/${encodeURIComponent(me.login)}`);
        role = membership?.role || '';
      } catch {
        role = '';
      }
    }

    await ITIntegration.findOneAndUpdate(
      { provider: 'github' },
      {
        provider: 'github',
        org,
        ownerType,
        tokenEnc: encrypt(token),
        login: me.login,
        connectedByName: displayName(req.user),
        connectedAt: new Date(),
      },
      { upsert: true, new: true },
    );
    dropCache('');
    res.json({
      success: true,
      data: { connected: true, org, ownerType, login: me.login, orgRole: role },
      warning: role && role !== 'admin' ? `The token's user (${me.login}) is "${role}" in ${org}, not admin: creating repos or adding collaborators may fail.` : undefined,
    });
  } catch (error) {
    sendError(res, error, 'Could not verify the token');
  }
};

const disconnect = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    await ITIntegration.deleteOne({ provider: 'github' });
    dropCache('');
    res.json({ success: true });
  } catch (error) {
    sendError(res, error);
  }
};

// ── Team GitHub accounts ────────────────────────────────────

const listIdentities = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const list = await ITGithubIdentity.find({}).sort({ name: 1 }).lean();
    res.json({ success: true, data: list });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT { name, login } — members set their own; the IT Manager can set anyone's.
const saveIdentity = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const name = String(req.body?.name || '').trim();
    const login = String(req.body?.login || '').trim().replace(/^@/, '').replace(/^https?:\/\/github\.com\//i, '').replace(/\/.*$/, '');
    if (!name) return res.status(400).json({ success: false, message: 'Name is required.' });
    if (name !== displayName(req.user) && !isItManagerRole(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You can only link your own GitHub account.' });
    }
    if (!login) {
      await ITGithubIdentity.deleteOne({ name });
      dropCache('overview:');
      return res.json({ success: true, data: null });
    }
    let avatarUrl = '';
    const conn = await getConnection();
    if (conn) {
      try {
        const ghUser = await gh(conn.token, 'GET', `/users/${encodeURIComponent(login)}`);
        avatarUrl = ghUser?.avatar_url || '';
      } catch (err) {
        if (err.status === 404) return res.status(400).json({ success: false, message: `GitHub user "${login}" was not found.` });
      }
    }
    const doc = await ITGithubIdentity.findOneAndUpdate(
      { name },
      { name, login, avatarUrl, updatedByName: displayName(req.user), ...(name === displayName(req.user) ? { user: req.user._id } : {}) },
      { upsert: true, new: true },
    );
    dropCache('overview:');
    res.json({ success: true, data: doc });
  } catch (error) {
    sendError(res, error);
  }
};

// ── Repositories ────────────────────────────────────────────

const listOrgRepos = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const path = conn.ownerType === 'user'
      ? '/user/repos?affiliation=owner&sort=updated'
      : `/orgs/${encodeURIComponent(conn.org)}/repos?sort=updated&type=all`;
    const repos = await cached(`repos:${conn.org}`, 60 * 1000, () => ghAll(conn.token, path, 3), req.query.refresh === '1');
    res.json({
      success: true,
      data: repos.map((r) => ({ fullName: r.full_name, name: r.name, private: r.private, description: r.description, pushedAt: r.pushed_at })),
    });
  } catch (error) {
    sendError(res, error);
  }
};

const linkRepoToProject = async (project, repo, req) => {
  project.repo = {
    owner: repo.owner?.login || '',
    name: repo.name,
    fullName: repo.full_name,
    url: repo.html_url,
    defaultBranch: repo.default_branch || 'main',
    private: repo.private,
    linkedAt: new Date(),
    linkedByName: displayName(req.user),
  };
  await project.save();
  dropCache(`overview:${project._id}`);
  return project.repo;
};

const createRepo = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const name = String(req.body?.name || '').trim().replace(/[^A-Za-z0-9._-]/g, '-');
    if (!name) return res.status(400).json({ success: false, message: 'Repository name is required.' });
    const repo = await gh(conn.token, 'POST', conn.ownerType === 'user' ? '/user/repos' : `/orgs/${encodeURIComponent(conn.org)}/repos`, {
      name,
      description: String(req.body?.description || project.description || '').slice(0, 300),
      private: req.body?.private !== false,
      auto_init: true,
    });
    dropCache(`repos:${conn.org}`);
    const linked = await linkRepoToProject(project, repo, req);
    res.status(201).json({ success: true, data: linked });
  } catch (error) {
    sendError(res, error, 'Could not create the repository');
  }
};

const linkRepo = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const fullName = String(req.body?.fullName || '').trim().replace(/^https?:\/\/github\.com\//i, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) return res.status(400).json({ success: false, message: 'Use the form owner/repository.' });
    const repo = await gh(conn.token, 'GET', `/repos/${fullName}`);
    const linked = await linkRepoToProject(project, repo, req);
    res.json({ success: true, data: linked });
  } catch (error) {
    sendError(res, error, 'Could not link the repository');
  }
};

const unlinkRepo = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    project.repo = {};
    await project.save();
    dropCache(`overview:${project._id}`);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error);
  }
};

const loadLinkedProject = async (req, res) => {
  const project = await Project.findById(req.params.id).select('repo key name').lean();
  if (!project) {
    res.status(404).json({ success: false, message: 'Project not found' });
    return null;
  }
  if (!project.repo?.fullName) {
    res.status(400).json({ success: false, message: 'No repository is linked to this project yet.' });
    return null;
  }
  return project;
};

const keysIn = (text = '') => [...new Set(String(text).toUpperCase().match(ISSUE_KEY_RE) || [])];

// GET overview: repo info, commits (90 days) mapped to team members and issue keys,
// PRs, branches, collaborators and pending invitations.
const getOverview = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    const full = project.repo.fullName;

    const data = await cached(`overview:${project._id}`, 60 * 1000, async () => {
      const since = new Date(Date.now() - 90 * DAY).toISOString();
      const [repo, commits, pulls, branches, collaborators, invitations] = await Promise.all([
        gh(conn.token, 'GET', `/repos/${full}`),
        ghAll(conn.token, `/repos/${full}/commits?since=${since}`, 3).catch(() => []),
        gh(conn.token, 'GET', `/repos/${full}/pulls?state=all&per_page=40&sort=updated&direction=desc`).catch(() => []),
        ghAll(conn.token, `/repos/${full}/branches`, 2).catch(() => []),
        ghAll(conn.token, `/repos/${full}/collaborators?affiliation=all`, 2).catch(() => null),
        gh(conn.token, 'GET', `/repos/${full}/invitations?per_page=50`).catch(() => []),
      ]);
      return {
        repo: {
          fullName: repo.full_name,
          url: repo.html_url,
          description: repo.description,
          private: repo.private,
          defaultBranch: repo.default_branch,
          pushedAt: repo.pushed_at,
          openIssues: repo.open_issues_count,
          language: repo.language,
          size: repo.size,
        },
        commits: commits.map((c) => ({
          sha: c.sha,
          url: c.html_url,
          message: c.commit?.message || '',
          date: c.commit?.author?.date || c.commit?.committer?.date,
          login: c.author?.login || '',
          authorName: c.commit?.author?.name || '',
          avatarUrl: c.author?.avatar_url || '',
          keys: keysIn(c.commit?.message),
        })),
        pulls: (pulls || []).map((p) => ({
          number: p.number,
          title: p.title,
          url: p.html_url,
          state: p.merged_at ? 'merged' : p.state,
          draft: p.draft,
          login: p.user?.login || '',
          avatarUrl: p.user?.avatar_url || '',
          branch: p.head?.ref || '',
          createdAt: p.created_at,
          updatedAt: p.updated_at,
          mergedAt: p.merged_at,
          keys: keysIn(`${p.title} ${p.head?.ref || ''}`),
        })),
        branches: branches.map((b) => ({ name: b.name, protected: b.protected, keys: keysIn(b.name) })),
        collaborators: collaborators === null ? null : collaborators.map((u) => ({
          login: u.login,
          avatarUrl: u.avatar_url,
          permission: u.role_name || (u.permissions?.admin ? 'admin' : u.permissions?.push ? 'write' : 'read'),
        })),
        invitations: (invitations || []).map((i) => ({ id: i.id, login: i.invitee?.login || '', permission: i.permissions, createdAt: i.created_at })),
        fetchedAt: new Date().toISOString(),
      };
    }, req.query.refresh === '1');

    // Map logins to team members (fresh each time; identities change rarely).
    const identities = await ITGithubIdentity.find({}).lean();
    const nameByLogin = new Map(identities.map((i) => [i.login.toLowerCase(), i.name]));
    const now = Date.now();
    const members = new Map();
    const touch = (login) => {
      const key = (login || 'unknown').toLowerCase();
      if (!members.has(key)) {
        members.set(key, {
          login: login || '',
          name: nameByLogin.get(key) || '',
          commits30: 0,
          commits90: 0,
          lastCommitAt: null,
          prsOpen: 0,
          prsMerged: 0,
          avatarUrl: '',
        });
      }
      return members.get(key);
    };
    data.commits.forEach((c) => {
      const m = touch(c.login || c.authorName);
      m.avatarUrl = m.avatarUrl || c.avatarUrl;
      m.commits90 += 1;
      if (now - new Date(c.date).getTime() <= 30 * DAY) m.commits30 += 1;
      if (!m.lastCommitAt || new Date(c.date) > new Date(m.lastCommitAt)) m.lastCommitAt = c.date;
    });
    data.pulls.forEach((p) => {
      const m = touch(p.login);
      m.avatarUrl = m.avatarUrl || p.avatarUrl;
      if (p.state === 'open') m.prsOpen += 1;
      if (p.state === 'merged') m.prsMerged += 1;
    });
    identities.forEach((i) => touch(i.login));

    res.json({
      success: true,
      data: {
        ...data,
        commits: data.commits.map((c) => ({ ...c, member: nameByLogin.get((c.login || '').toLowerCase()) || '' })),
        pulls: data.pulls.map((p) => ({ ...p, member: nameByLogin.get((p.login || '').toLowerCase()) || '' })),
        members: [...members.values()].sort((a, b) => b.commits30 - a.commits30 || b.commits90 - a.commits90),
        org: conn.org,
      },
    });
  } catch (error) {
    sendError(res, error, 'Could not load repository activity');
  }
};

// Dependencies + env variable names discovered from common manifest files.
const MANIFESTS = ['', 'backend/', 'frontend/', 'server/', 'client/', 'api/', 'web/'];
const getDependencies = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    const full = project.repo.fullName;

    const data = await cached(`deps:${project._id}`, 5 * 60 * 1000, async () => {
      const readFile = async (path) => {
        try {
          const file = await gh(conn.token, 'GET', `/repos/${full}/contents/${path}`);
          return file?.content ? Buffer.from(file.content, 'base64').toString('utf8') : null;
        } catch {
          return null;
        }
      };
      const manifests = [];
      const envExamples = [];
      await Promise.all(MANIFESTS.map(async (dir) => {
        const [pkg, req2, composer, envEx] = await Promise.all([
          readFile(`${dir}package.json`),
          readFile(`${dir}requirements.txt`),
          readFile(`${dir}composer.json`),
          readFile(`${dir}.env.example`),
        ]);
        if (pkg) {
          try {
            const json = JSON.parse(pkg);
            manifests.push({
              path: `${dir}package.json`,
              type: 'npm',
              name: json.name || '',
              engines: json.engines || null,
              scripts: json.scripts || {},
              dependencies: json.dependencies || {},
              devDependencies: json.devDependencies || {},
            });
          } catch { /* invalid JSON */ }
        }
        if (req2) {
          const deps = {};
          req2.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).forEach((l) => {
            const [n, v] = l.split(/==|>=|<=|~=/);
            deps[n.trim()] = (v || '*').trim();
          });
          manifests.push({ path: `${dir}requirements.txt`, type: 'pip', dependencies: deps, devDependencies: {} });
        }
        if (composer) {
          try {
            const json = JSON.parse(composer);
            manifests.push({ path: `${dir}composer.json`, type: 'composer', dependencies: json.require || {}, devDependencies: json['require-dev'] || {} });
          } catch { /* invalid JSON */ }
        }
        if (envEx) {
          const keys = envEx.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.includes('='))
            .map((l) => l.split('=')[0].replace(/^export\s+/, '').trim());
          envExamples.push({ path: `${dir}.env.example`, keys });
        }
      }));
      return { manifests: manifests.sort((a, b) => a.path.localeCompare(b.path)), envExamples, fetchedAt: new Date().toISOString() };
    }, req.query.refresh === '1');

    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, 'Could not read dependencies');
  }
};

// ── Collaborators ───────────────────────────────────────────

const addCollaborator = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    const login = String(req.body?.login || '').trim().replace(/^@/, '');
    const permission = ['pull', 'triage', 'push', 'maintain', 'admin'].includes(req.body?.permission) ? req.body.permission : 'push';
    if (!login) return res.status(400).json({ success: false, message: 'GitHub username is required.' });
    const result = await gh(conn.token, 'PUT', `/repos/${project.repo.fullName}/collaborators/${encodeURIComponent(login)}`, { permission });
    dropCache(`overview:${project._id}`);
    res.json({ success: true, data: { invited: Boolean(result), login, permission } });
  } catch (error) {
    sendError(res, error, 'Could not add collaborator');
  }
};

const removeCollaborator = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    await gh(conn.token, 'DELETE', `/repos/${project.repo.fullName}/collaborators/${encodeURIComponent(req.params.login)}`);
    dropCache(`overview:${project._id}`);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error, 'Could not remove collaborator');
  }
};

const cancelInvitation = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    await gh(conn.token, 'DELETE', `/repos/${project.repo.fullName}/invitations/${encodeURIComponent(req.params.invitationId)}`);
    dropCache(`overview:${project._id}`);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error, 'Could not cancel invitation');
  }
};

module.exports = {
  getStatus,
  saveSettings,
  disconnect,
  listIdentities,
  saveIdentity,
  listOrgRepos,
  createRepo,
  linkRepo,
  unlinkRepo,
  getOverview,
  getDependencies,
  addCollaborator,
  removeCollaborator,
  cancelInvitation,
};
