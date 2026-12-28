// Project team ↔ GitHub repository access.
// Adding a member to a project gives their linked GitHub account access to the
// project's repository; removing them takes it away. Free GitHub REST API only.
const ITIntegration = require('../models/ITIntegration');
const ITGithubIdentity = require('../models/ITGithubIdentity');
const Project = require('../models/Project');
const { decrypt } = require('./itVault');
const { gh } = require('./githubClient');

const SCOPE_RE = /not accessible by (personal access|integration)|must have admin rights|resource not accessible/i;

const getConnection = async () => {
  const doc = await ITIntegration.findOne({ provider: 'github' }).lean();
  if (!doc?.tokenEnc) return null;
  return { token: decrypt(doc.tokenEnc), login: doc.login || '', org: doc.org || '' };
};

const identityFor = async (member) => {
  if (member.user) {
    const byUser = await ITGithubIdentity.findOne({ user: member.user }).lean();
    if (byUser) return byUser;
  }
  return member.name ? ITGithubIdentity.findOne({ name: member.name }).lean() : null;
};

const explain = (err) => {
  if (err.status === 403 && SCOPE_RE.test(err.message || '')) {
    return 'The GitHub token needs "Administration: Read and write" on this repository.';
  }
  if (err.status === 404) return 'GitHub could not find the repository or user.';
  if (err.status === 422) return err.message || 'GitHub refused the change.';
  return err.message || 'GitHub request failed';
};

// add / remove: arrays of { user, name }. Returns one result per person.
const syncRepoAccess = async (project, { add = [], remove = [] } = {}, conn = null) => {
  const full = project?.repo?.fullName;
  if (!full || (!add.length && !remove.length)) return [];
  const connection = conn || await getConnection();
  if (!connection) return [...add, ...remove].map((m) => ({ name: m.name, status: 'not_connected', message: 'GitHub is not connected.' }));
  const ownerLogin = (connection.login || '').toLowerCase();
  const results = [];

  for (const member of add) {
    // eslint-disable-next-line no-await-in-loop
    const identity = await identityFor(member);
    if (!identity?.login) { results.push({ name: member.name, status: 'no_github', message: 'No GitHub username on their profile yet.' }); continue; }
    try {
      // 201 = invitation sent (they accept it by email / on GitHub); 204 = already has access.
      // eslint-disable-next-line no-await-in-loop
      const r = await gh(connection.token, 'PUT', `/repos/${full}/collaborators/${encodeURIComponent(identity.login)}`, { permission: 'push' });
      results.push({ name: member.name, login: identity.login, status: r ? 'invited' : 'has_access' });
    } catch (err) {
      results.push({ name: member.name, login: identity.login, status: 'failed', message: explain(err) });
    }
  }

  for (const member of remove) {
    // eslint-disable-next-line no-await-in-loop
    const identity = await identityFor(member);
    if (!identity?.login) continue;
    if (identity.login.toLowerCase() === ownerLogin) continue; // never remove the account that owns the token
    try {
      // eslint-disable-next-line no-await-in-loop
      await gh(connection.token, 'DELETE', `/repos/${full}/collaborators/${encodeURIComponent(identity.login)}`);
      // Also cancel a pending invitation, if any.
      // eslint-disable-next-line no-await-in-loop
      const invites = await gh(connection.token, 'GET', `/repos/${full}/invitations?per_page=100`).catch(() => []);
      const pending = (invites || []).filter((i) => (i.invitee?.login || '').toLowerCase() === identity.login.toLowerCase());
      // eslint-disable-next-line no-await-in-loop
      for (const inv of pending) await gh(connection.token, 'DELETE', `/repos/${full}/invitations/${inv.id}`).catch(() => {});
      results.push({ name: member.name, login: identity.login, status: 'removed' });
    } catch (err) {
      results.push({ name: member.name, login: identity.login, status: 'failed', message: explain(err) });
    }
  }
  return results;
};

// Give every current member access (used right after a repository is linked).
const grantAllMembers = async (project) => syncRepoAccess(project, { add: project.members || [] });

// A member just linked their GitHub username: add them to every project repo they belong to.
const grantForUser = async (userId, name) => {
  const projects = await Project.find({
    'repo.fullName': { $exists: true, $ne: '' },
    $or: [{ 'members.user': userId }, ...(name ? [{ 'members.name': name }] : [])],
  }).select('name repo members').lean();
  const conn = await getConnection();
  const all = [];
  for (const project of projects) {
    const member = (project.members || []).find((m) => String(m.user) === String(userId) || m.name === name);
    // eslint-disable-next-line no-await-in-loop
    const r = await syncRepoAccess(project, { add: [member] }, conn);
    r.forEach((x) => all.push({ ...x, project: project.name, repo: project.repo.fullName }));
  }
  return all;
};

module.exports = { syncRepoAccess, grantAllMembers, grantForUser };
