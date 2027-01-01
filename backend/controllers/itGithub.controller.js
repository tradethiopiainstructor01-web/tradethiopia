const { leaderCan } = require('../services/itLeaderRules');
const ITIntegration = require('../models/ITIntegration');
const ITGithubIdentity = require('../models/ITGithubIdentity');
const Project = require('../models/Project');
const { encrypt, decrypt } = require('../services/itVault');
const { gh, ghAll } = require('../services/githubClient');
const User = require('../models/user.model');
const { grantAllMembers, grantForUser } = require('../services/itProjectTeam');
const { isItLeaderRole, getManagerAliases } = require('../services/itRoles');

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

const TOKEN_SCOPE_RE = /not accessible by (personal access|integration)|must have admin rights|resource not accessible/i;

const sendError = (res, error, fallback = 'GitHub request failed', scopeHint = '') => {
  const status = error.status && error.status < 500 ? (error.status === 401 ? 400 : error.status) : 500;
  let message = error.message || fallback;
  if (error.status === 401) message = 'GitHub rejected the token. Ask the IT Manager to reconnect GitHub.';
  else if (error.status === 403 && TOKEN_SCOPE_RE.test(message)) {
    message = `The GitHub token is missing a permission${scopeHint ? ` (${scopeHint})` : ''}. `
      + 'On GitHub open Settings → Developer settings → Fine-grained tokens, edit the token, give it access to this repository '
      + 'and set the permission to "Read and write", then save. The token itself stays the same.';
  }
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

// The IT Manager, or the Team Leader for one of the privileges the IT Manager turned on.
const requirePrivilege = async (req, res, ...keys) => {
  if (!requireUser(req, res)) return false;
  const allowed = await Promise.all(keys.map((k) => leaderCan(req.user, k)));
  if (!allowed.some(Boolean)) {
    res.status(403).json({ success: false, message: 'Only the IT Manager can do this, or the Team Leader when the IT Manager allows it.' });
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
        can: { link: await leaderCan(req.user, 'linkRepo'), create: await leaderCan(req.user, 'createRepo'), change: await leaderCan(req.user, 'changeRepo'), access: await leaderCan(req.user, 'manageRepoAccess') },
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
  if (!(await requirePrivilege(req, res, 'linkRepo', 'changeRepo'))) return;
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
  // Everyone already on the project team gets access to the new repository.
  const github = await grantAllMembers(project).catch(() => []);
  return { ...(project.repo.toObject ? project.repo.toObject() : project.repo), access: github };
};

// A first link needs "link"; replacing a repository that is already linked needs "change".
const mayReplaceRepo = async (req, res, project) => {
  if (await leaderCan(req.user, project.repo?.fullName ? 'changeRepo' : 'linkRepo')) return true;
  if (!project.repo?.fullName && await leaderCan(req.user, 'createRepo') && req.method === 'POST') return true;
  res.status(403).json({ success: false, message: project.repo?.fullName
    ? 'This project already has a repository. Ask the IT Manager to change it.'
    : 'The IT Manager has not given you this privilege.' });
  return false;
};

const createRepo = async (req, res) => {
  if (!(await requirePrivilege(req, res, 'createRepo'))) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    if (!(await mayReplaceRepo(req, res, project))) return;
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
  if (!(await requirePrivilege(req, res, 'linkRepo', 'changeRepo'))) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    if (!(await mayReplaceRepo(req, res, project))) return;
    const fullName = String(req.body?.fullName || '').trim().replace(/^https?:\/\/github\.com\//i, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) return res.status(400).json({ success: false, message: 'Use the form owner/repository.' });
    // The Team Leader links the company's own repositories only.
    if (!isItManagerRole(req.user.role) && fullName.split('/')[0].toLowerCase() !== String(conn.org).toLowerCase()) {
      return res.status(403).json({ success: false, message: `Choose a repository that belongs to ${conn.org}.` });
    }
    const repo = await gh(conn.token, 'GET', `/repos/${fullName}`);
    const linked = await linkRepoToProject(project, repo, req);
    res.json({ success: true, data: linked });
  } catch (error) {
    sendError(res, error, 'Could not link the repository');
  }
};

const unlinkRepo = async (req, res) => {
  if (!(await requirePrivilege(req, res, 'changeRepo'))) return;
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

// Commits of the last 8 days on every branch (not just the default one), newest first,
// so "who worked today" also counts work that is not merged yet.
const recentOnAllBranches = async (token, full, branches = [], defaultCommits = [], days = 8) => {
  const since = new Date(Date.now() - days * DAY).toISOString();
  const bySha = new Map();
  const add = (c, branch) => {
    const date = c.commit?.author?.date || c.commit?.committer?.date;
    if (!date || new Date(date).getTime() < Date.parse(since)) return;
    const prev = bySha.get(c.sha);
    if (prev) { if (branch && !prev.branches.includes(branch)) prev.branches.push(branch); return; }
    bySha.set(c.sha, {
      sha: c.sha,
      url: c.html_url,
      message: c.commit?.message || '',
      date,
      login: c.author?.login || '',
      authorName: c.commit?.author?.name || '',
      avatarUrl: c.author?.avatar_url || '',
      keys: keysIn(c.commit?.message),
      branches: branch ? [branch] : [],
    });
  };
  const lists = await Promise.all(branches.slice(0, 25).map((b) => (
    gh(token, 'GET', `/repos/${full}/commits?sha=${encodeURIComponent(b.name)}&since=${since}&per_page=100`)
      .then((list) => ({ branch: b.name, list: Array.isArray(list) ? list : [] }))
      .catch(() => ({ branch: b.name, list: [] }))
  )));
  lists.forEach(({ branch, list }) => list.forEach((c) => add(c, branch)));
  defaultCommits.forEach((c) => add(c, ''));
  return [...bySha.values()].sort((a, b) => new Date(b.date) - new Date(a.date));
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
        recentCommits: await recentOnAllBranches(conn.token, full, branches, commits),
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
        recentCommits: (data.recentCommits || []).map((c) => ({ ...c, member: nameByLogin.get((c.login || '').toLowerCase()) || '' })),
        pulls: data.pulls.map((p) => ({ ...p, member: nameByLogin.get((p.login || '').toLowerCase()) || '' })),
        members: [...members.values()].sort((a, b) => b.commits30 - a.commits30 || b.commits90 - a.commits90),
        org: conn.org,
      },
    });
  } catch (error) {
    sendError(res, error, 'Could not load repository activity', 'Contents and Pull requests');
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
    sendError(res, error, 'Could not read dependencies', 'Contents');
  }
};

// ── Collaborators ───────────────────────────────────────────

const addCollaborator = async (req, res) => {
  if (!(await requirePrivilege(req, res, 'manageRepoAccess'))) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    const login = String(req.body?.login || '').trim().replace(/^@/, '');
    // Full control of a repository is given by the IT Manager only.
    const levels = isItManagerRole(req.user.role) ? ['pull', 'triage', 'push', 'maintain', 'admin'] : ['pull', 'triage', 'push'];
    const permission = levels.includes(req.body?.permission) ? req.body.permission : 'push';
    if (!login) return res.status(400).json({ success: false, message: 'GitHub username is required.' });
    const result = await gh(conn.token, 'PUT', `/repos/${project.repo.fullName}/collaborators/${encodeURIComponent(login)}`, { permission });
    dropCache(`overview:${project._id}`);
    res.json({ success: true, data: { invited: Boolean(result), login, permission } });
  } catch (error) {
    sendError(res, error, 'Could not add collaborator', 'Administration');
  }
};

const removeCollaborator = async (req, res) => {
  if (!(await requirePrivilege(req, res, 'manageRepoAccess'))) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    await gh(conn.token, 'DELETE', `/repos/${project.repo.fullName}/collaborators/${encodeURIComponent(req.params.login)}`);
    dropCache(`overview:${project._id}`);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error, 'Could not remove collaborator', 'Administration');
  }
};

const cancelInvitation = async (req, res) => {
  if (!(await requirePrivilege(req, res, 'manageRepoAccess'))) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await loadLinkedProject(req, res);
    if (!project) return;
    await gh(conn.token, 'DELETE', `/repos/${project.repo.fullName}/invitations/${encodeURIComponent(req.params.invitationId)}`);
    dropCache(`overview:${project._id}`);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error, 'Could not cancel invitation', 'Administration');
  }
};

// ── Automation (webhook + sync) ─────────────────────────────

const crypto = require('crypto');
const { eventsFromWebhook, syncProject, applyToProject, findProjectsByRepo } = require('../services/itAutomation');
const { ensureWebhook, getWebhookSecret, webhookToken } = require('../services/itAutopilot');
const { runDailyJobs } = require('../services/itSchedule');

const publicBaseUrl = (req) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
  return `${proto}://${host}`;
};

// POST /:id/repo/automation { enabled } — create or remove the repo webhook.
const setAutomation = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project?.repo?.fullName) return res.status(400).json({ success: false, message: 'Link a repository first.' });
    const full = project.repo.fullName;
    const auto = project.repo.automation || {};
    if (req.body?.enabled) {
      const base = publicBaseUrl(req);
      if (/localhost|127\.0\.0\.1|192\.168\.|10\.\d/.test(base)) {
        return res.status(400).json({ success: false, message: 'GitHub can only reach a public server. Turn this on from the live site; locally, use "Sync now".' });
      }
      project.repo.webhookId = await ensureWebhook(conn.token, full, base);
      auto.off = false;
      auto.hookError = '';
      auto.enabled = true;
    } else {
      if (project.repo.webhookId) {
        await gh(conn.token, 'DELETE', `/repos/${full}/hooks/${project.repo.webhookId}`).catch(() => {});
      }
      project.repo.webhookId = undefined;
      auto.enabled = false;
      auto.off = true; // the autopilot leaves it off
    }
    project.repo.automation = auto;
    project.markModified('repo');
    await project.save();
    res.json({ success: true, data: { enabled: auto.enabled } });
  } catch (error) {
    sendError(res, error, 'Could not change automation', 'Webhooks');
  }
};

// GET /:id/repo/automation — status + recent automatic moves.
const getAutomation = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const project = await Project.findById(req.params.id).select('repo').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const auto = project.repo?.automation || {};
    res.json({
      success: true,
      data: {
        enabled: Boolean(auto.enabled && project.repo?.webhookId),
        off: Boolean(auto.off),
        hookError: isItManagerRole(req.user.role) ? (auto.hookError || '') : '',
        lastEventAt: auto.lastEventAt,
        lastSyncAt: auto.lastSyncAt,
        log: (auto.log || []).slice().reverse(),
        canManage: isItManagerRole(req.user.role),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /:id/repo/sync — apply recent commits / PRs now (works without a webhook).
const syncNow = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project?.repo?.fullName) return res.status(400).json({ success: false, message: 'Link a repository first.' });
    if (!project.repo.automation) project.repo.automation = {};
    const result = await syncProject(project, conn.token);
    res.json({ success: true, data: result });
  } catch (error) {
    sendError(res, error, 'Sync failed', 'Contents and Pull requests');
  }
};

// POST /github/webhook?token=… — called by GitHub. No login; verified by the
// URL token and (when the raw body is available) GitHub's HMAC signature.
const receiveWebhook = async (req, res) => {
  try {
    const secret = await getWebhookSecret();
    if (!secret) return res.status(404).json({ success: false });
    const expected = webhookToken(secret);
    const given = String(req.query.token || '');
    const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
    if (!safeEqual(given, expected)) return res.status(401).json({ success: false, message: 'Bad token' });
    const signature = String(req.headers['x-hub-signature-256'] || '');
    if (req.rawBody && signature) {
      const digest = `sha256=${crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex')}`;
      if (!safeEqual(signature, digest)) return res.status(401).json({ success: false, message: 'Bad signature' });
    }
    const eventName = String(req.headers['x-github-event'] || '');
    if (eventName === 'ping') return res.json({ success: true, pong: true });
    const fullName = req.body?.repository?.full_name;
    if (!fullName) return res.json({ success: true, ignored: true });
    const projects = await findProjectsByRepo(fullName);
    if (!projects.length) return res.json({ success: true, ignored: 'repo not linked' });
    const result = { events: 0, moved: 0 };
    for (const { _id } of projects) {
      const one = await applyToProject(_id, eventsFromWebhook(eventName, req.body));
      result.events += one.events;
      result.moved += one.moved;
      dropCache(`overview:${_id}`);
    }
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('webhook error', error);
    res.status(500).json({ success: false });
  }
};

// GET /cron/daily — Vercel Cron (or a manual run by the IT Manager).
const dailyCron = async (req, res) => {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const viaCron = cronSecret && req.headers.authorization === `Bearer ${cronSecret}`;
    const viaManager = req.user && isItManagerRole(req.user.role);
    if (cronSecret && !viaCron && !viaManager) return res.status(401).json({ success: false });
    const result = await runDailyJobs({ force: Boolean(viaManager && req.query.force === '1') });
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('daily cron error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const cleanLogin = (value = '') => String(value).trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/[/?#].*$/, '');

// PUT /github/identities/user/:userId { login } — link a team member's profile to their GitHub username.
// IT Manager: anyone. Team Leader: anyone except the IT Manager. Others: only themselves.
const saveUserIdentity = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const target = await User.findById(req.params.userId).select('fullName name username email role').lean();
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    const self = String(target._id) === String(req.user._id);
    const managerTarget = isItManagerRole(target.role);
    const allowed = self || isItManagerRole(req.user.role) || (isItLeaderRole(req.user.role) && !managerTarget);
    if (!allowed) return res.status(403).json({ success: false, message: 'You can only link your own GitHub account.' });

    const name = displayName(target);
    const login = cleanLogin(req.body?.login);
    if (!login) {
      await ITGithubIdentity.deleteMany({ $or: [{ user: target._id }, { name }] });
      dropCache('overview:'); dropCache('team-stats');
      return res.json({ success: true, data: null });
    }
    if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(login)) {
      return res.status(400).json({ success: false, message: 'That is not a valid GitHub username.' });
    }
    const taken = await ITGithubIdentity.findOne({
      login: new RegExp(`^${login}$`, 'i'),
      $nor: [{ user: target._id }, { name }],
    }).lean();
    if (taken) return res.status(409).json({ success: false, message: `@${login} is already linked to ${taken.name}.` });

    let avatarUrl = '';
    let realLogin = login;
    const conn = await getConnection();
    if (conn) {
      try {
        const ghUser = await gh(conn.token, 'GET', `/users/${encodeURIComponent(login)}`);
        avatarUrl = ghUser?.avatar_url || '';
        realLogin = ghUser?.login || login;
      } catch (err) {
        if (err.status === 404) return res.status(400).json({ success: false, message: `GitHub user "${login}" was not found.` });
      }
    }
    // One identity per person: drop an old record kept under a former display name.
    await ITGithubIdentity.deleteMany({ user: target._id, name: { $ne: name } });
    const doc = await ITGithubIdentity.findOneAndUpdate(
      { name },
      { name, login: realLogin, avatarUrl, user: target._id, updatedByName: displayName(req.user) },
      { upsert: true, new: true },
    );
    dropCache('overview:'); dropCache('team-stats');
    // From now on they are linked: give them access to the repos of every project they are on.
    const access = await grantForUser(target._id, name).catch(() => []);
    res.json({ success: true, data: { ...doc.toObject(), access } });
  } catch (error) {
    sendError(res, error, 'Could not save the GitHub username');
  }
};

const dayKey = (date) => new Date(date).toISOString().slice(0, 10);

// GET /github/team-stats — real code activity per team member over the last 30 days,
// across every repository linked to a project (all branches), plus pull requests.
const getTeamStats = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const conn = await getConnection();
    if (!conn) return res.json({ success: true, data: { connected: false, people: [], repos: [] } });
    const DAYS = 30;
    // Only repositories of the portal's own GitHub account that are linked to a project.
    const owner = String(conn.org || conn.login || '').toLowerCase();
    const projects = await Project.find({ 'repo.fullName': { $exists: true, $ne: '' } }).select('name repo.fullName members').lean();
    const ownProjects = projects.filter((p) => p.repo.fullName.split('/')[0].toLowerCase() === owner);
    const repos = [...new Set(ownProjects.map((p) => p.repo.fullName))].slice(0, 20);

    const data = await cached(`team-stats:${repos.join(',')}`, 10 * 60 * 1000, async () => {
      const cutoff = Date.now() - DAYS * DAY;
      const perRepo = await Promise.all(repos.map(async (full) => {
        const [branches, pulls] = await Promise.all([
          ghAll(conn.token, `/repos/${full}/branches`, 1).catch(() => null),
          gh(conn.token, 'GET', `/repos/${full}/pulls?state=all&per_page=100&sort=updated&direction=desc`).catch(() => []),
        ]);
        if (branches === null) return { full, failed: true, commits: [], pulls: [] };
        const commits = await recentOnAllBranches(conn.token, full, branches, [], DAYS).catch(() => []);
        return { full, commits, pulls: Array.isArray(pulls) ? pulls : [] };
      }));
      // GitHub did not answer at all: fail instead of caching an empty month.
      if (repos.length && perRepo.every((r) => r.failed)) {
        const err = new Error('GitHub did not respond. Try again in a minute.');
        err.status = 503;
        throw err;
      }
      // byRepo[full][login] = activity of that login in that repository.
      const byRepo = {};
      perRepo.forEach(({ full, commits, pulls }) => {
        const logins = {};
        const of = (login, avatarUrl) => {
          const key = login.toLowerCase();
          if (!logins[key]) logins[key] = { commits: 0, days: {}, prsOpened: 0, prsMerged: 0, lastCommitAt: null, avatarUrl: '' };
          logins[key].avatarUrl = logins[key].avatarUrl || avatarUrl || '';
          return logins[key];
        };
        commits.forEach((c) => {
          if (!c.login) return;
          const a = of(c.login, c.avatarUrl);
          a.commits += 1;
          const k = dayKey(c.date);
          a.days[k] = (a.days[k] || 0) + 1;
          if (!a.lastCommitAt || new Date(c.date) > new Date(a.lastCommitAt)) a.lastCommitAt = c.date;
        });
        pulls.forEach((pr) => {
          const login = pr.user?.login;
          if (!login) return;
          if (Date.parse(pr.created_at) >= cutoff) of(login, pr.user?.avatar_url).prsOpened += 1;
          if (pr.merged_at && Date.parse(pr.merged_at) >= cutoff) of(login, pr.user?.avatar_url).prsMerged += 1;
        });
        byRepo[full] = logins;
      });
      return { byRepo, partial: perRepo.some((r) => r.failed), fetchedAt: new Date().toISOString() };
    }, req.query.refresh === '1');
    // Some repositories did not answer: show what we have, but try again on the next visit.
    if (data.partial) dropCache(`team-stats:${repos.join(',')}`);

    const identities = await ITGithubIdentity.find({}).lean();
    let hiddenNames = new Set();
    if (isItLeaderRole(req.user.role)) {
      const aliases = await getManagerAliases();
      hiddenNames = new Set(identities.map((i) => i.name).filter((n) => aliases.includes(String(n).trim().toLowerCase())));
    }
    const people = identities
      .filter((i) => !hiddenNames.has(i.name))
      .map((i) => {
        // Count work only in the projects this person is on.
        const mine = ownProjects.filter((p) => (p.members || []).some((m) => (
          (i.user && m.user && String(m.user) === String(i.user)) || (m.name && m.name === i.name)
        )));
        const total = { commits: 0, days: {}, prsOpened: 0, prsMerged: 0, lastCommitAt: null, avatarUrl: '' };
        const perProject = [];
        const seenRepos = new Set();
        mine.forEach((p) => {
          const a = data.byRepo[p.repo.fullName]?.[i.login.toLowerCase()];
          perProject.push({ project: p.name, repo: p.repo.fullName, commits: a?.commits || 0, prsMerged: a?.prsMerged || 0, lastCommitAt: a?.lastCommitAt || null });
          if (!a || seenRepos.has(p.repo.fullName)) return;
          seenRepos.add(p.repo.fullName);
          total.commits += a.commits;
          total.prsOpened += a.prsOpened;
          total.prsMerged += a.prsMerged;
          Object.entries(a.days).forEach(([k, n]) => { total.days[k] = (total.days[k] || 0) + n; });
          if (a.lastCommitAt && (!total.lastCommitAt || new Date(a.lastCommitAt) > new Date(total.lastCommitAt))) total.lastCommitAt = a.lastCommitAt;
          total.avatarUrl = total.avatarUrl || a.avatarUrl;
        });
        return {
          name: i.name,
          userId: i.user || null,
          login: i.login,
          avatarUrl: i.avatarUrl || total.avatarUrl,
          commits: total.commits,
          activeDays: Object.keys(total.days).length,
          days: total.days,
          repos: [...seenRepos],
          projects: perProject,
          prsOpened: total.prsOpened,
          prsMerged: total.prsMerged,
          lastCommitAt: total.lastCommitAt,
        };
      });
    res.json({ success: true, data: { connected: true, days: DAYS, owner: conn.org || conn.login, repos, people, fetchedAt: data.fetchedAt } });
  } catch (error) {
    sendError(res, error, 'Could not load team code activity', 'Contents and Pull requests');
  }
};

// GET /:id/repo/unlinked — branches and pull requests (last 30 days) that name no task key.
const getUnlinkedWork = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id).select('repo key name').lean();
    if (!project?.repo?.fullName) return res.status(400).json({ success: false, message: 'Link a repository first.' });
    const full = project.repo.fullName;
    const main = (project.repo.defaultBranch || 'main').toLowerCase();
    const manual = new Set((project.repo.automation?.manualLinks || []).map((m) => m.ref));
    const since = Date.now() - 30 * DAY;
    const [branches, pulls] = await Promise.all([
      ghAll(conn.token, `/repos/${full}/branches`, 2).catch(() => []),
      gh(conn.token, 'GET', `/repos/${full}/pulls?state=all&per_page=60&sort=updated&direction=desc`).catch(() => []),
    ]);
    const prBranches = new Set((pulls || []).map((p) => p.head?.ref).filter(Boolean));
    const identities = await ITGithubIdentity.find({}).lean();
    const nameByLogin = new Map(identities.map((i) => [i.login.toLowerCase(), i.name]));
    const items = [];
    (pulls || []).forEach((p) => {
      if (Date.parse(p.updated_at) < since) return;
      if (keysIn(`${p.title} ${p.head?.ref || ''}`).length || manual.has(`pr:${p.number}`)) return;
      const login = p.user?.login || '';
      items.push({
        kind: 'pr', ref: String(p.number), title: p.title, url: p.html_url, branch: p.head?.ref || '',
        state: p.merged_at ? 'merged' : p.state, login, member: nameByLogin.get(login.toLowerCase()) || '', at: p.updated_at,
      });
    });
    (branches || []).forEach((b) => {
      if (b.name.toLowerCase() === main || prBranches.has(b.name)) return; // PR rows already cover it
      if (keysIn(b.name).length || manual.has(`branch:${b.name}`)) return;
      items.push({ kind: 'branch', ref: b.name, title: b.name, url: `https://github.com/${full}/tree/${encodeURIComponent(b.name)}`, branch: b.name, state: 'branch', login: '', member: '', at: null });
    });
    res.json({ success: true, data: { items: items.slice(0, 50), key: project.key } });
  } catch (error) {
    sendError(res, error, 'Could not read branches and pull requests', 'Contents and Pull requests');
  }
};

// POST /:id/repo/unlinked/task { kind: 'pr'|'branch', ref } — create a task for that work and link it.
const createTaskFromWork = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const conn = await needConnection(res);
    if (!conn) return;
    const project = await Project.findById(req.params.id);
    if (!project?.repo?.fullName) return res.status(400).json({ success: false, message: 'Link a repository first.' });
    const kind = req.body?.kind === 'branch' ? 'branch' : 'pr';
    const ref = String(req.body?.ref || '').trim();
    if (!ref) return res.status(400).json({ success: false, message: 'Missing pull request or branch.' });
    const linkRef = `${kind}:${ref}`;
    const auto = project.repo.automation || {};
    if ((auto.manualLinks || []).some((m) => m.ref === linkRef)) {
      return res.status(409).json({ success: false, message: 'A task was already created for this work.' });
    }
    const full = project.repo.fullName;
    let title = ref;
    let url = `https://github.com/${full}/tree/${encodeURIComponent(ref)}`;
    let login = '';
    let state = 'committed';
    let mergedToMain = false;
    let at = new Date();
    let branch = kind === 'branch' ? ref : '';
    if (kind === 'pr') {
      const pr = await gh(conn.token, 'GET', `/repos/${full}/pulls/${encodeURIComponent(ref)}`);
      title = pr.title;
      url = pr.html_url;
      login = pr.user?.login || '';
      branch = pr.head?.ref || '';
      mergedToMain = Boolean(pr.merged_at) && (pr.base?.ref || '').toLowerCase() === (project.repo.defaultBranch || 'main').toLowerCase();
      state = pr.merged_at ? (mergedToMain ? 'merged' : 'merged_other') : 'open';
      at = new Date(pr.merged_at || pr.updated_at || Date.now());
    } else {
      const b = await gh(conn.token, 'GET', `/repos/${full}/branches/${encodeURIComponent(ref)}`).catch(() => null);
      login = b?.commit?.author?.login || '';
      title = ref.replace(/[-_/]+/g, ' ').trim();
    }
    // Assign it to whoever wrote the code, when their GitHub account is linked.
    const identity = login ? await ITGithubIdentity.findOne({ login: new RegExp(`^${login.replace(/[^\w-]/g, '')}$`, 'i') }).lean() : null;
    const owner = identity?.name || displayName(req.user);
    const { nextIssueKey } = require('../services/itIssueKeys');
    const ITTask = require('../models/ITTask');
    const keyInfo = await nextIssueKey(project._id);
    const done = state === 'merged';
    const inReview = state === 'open' || state === 'merged_other';
    const task = await ITTask.create({
      taskName: String(title).slice(0, 200),
      description: `Created from GitHub ${kind === 'pr' ? `pull request #${ref}` : `branch ${ref}`}: ${url}`,
      projectType: 'internal',
      platform: 'GitHub',
      actionType: 'Development',
      taskKind: 'project',
      project: project._id,
      workCategory: project.workCategory || '',
      assignedTo: owner ? [owner] : [],
      status: done ? 'done' : 'ongoing',
      workflowStatus: done ? 'completed' : (inReview ? 'submitted' : 'in_progress'),
      ...(inReview ? { approvalStatus: 'pending_approval', submittedAt: at } : {}),
      startDate: at,
      startedAt: at,
      ...(done ? { resolvedAt: at } : {}),
      rank: Date.now(),
      createdBy: req.user?._id,
      ...(keyInfo || {}),
      devLinks: [{ kind: kind === 'pr' ? 'pr' : 'commit', ref: kind === 'pr' ? ref : (branch || ref), title: String(title).slice(0, 200), url, actor: login, state: kind === 'pr' ? state : 'committed', branch, at }],
      auditLog: [{ actorName: displayName(req.user), action: 'task_created', note: `From GitHub ${kind === 'pr' ? `PR #${ref}` : `branch ${ref}`}` }],
    });
    auto.manualLinks = [...(auto.manualLinks || []), { ref: linkRef, issueKey: task.issueKey }].slice(-300);
    if (kind === 'pr' && branch) auto.manualLinks.push({ ref: `branch:${branch}`, issueKey: task.issueKey });
    project.repo.automation = auto;
    project.markModified('repo');
    await project.save();
    dropCache(`overview:${project._id}`);
    res.status(201).json({ success: true, data: { _id: task._id, issueKey: task.issueKey, title: task.taskName, assignedTo: task.assignedTo } });
  } catch (error) {
    sendError(res, error, 'Could not create the task', 'Contents and Pull requests');
  }
};

module.exports = {
  getUnlinkedWork,
  createTaskFromWork,
  saveUserIdentity,
  getTeamStats,
  setAutomation,
  getAutomation,
  syncNow,
  receiveWebhook,
  dailyCron,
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
