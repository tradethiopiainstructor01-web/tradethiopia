// GitHub → task automation. The same rules run for webhook events and for
// "Sync now" (which reads recent activity), and each event is applied once.
//   branch KEY-12-… pushed, or a commit mentions KEY-12 → To do → In progress
//   pull request opened (or updated after a return)      → In review
//   pull request or branch merged into the main (default) branch → Done
//   (merged into another branch → stays In review)
// Every commit / PR that mentions the key is also listed on the task (devLinks).
const ITTask = require('../models/ITTask');
const Project = require('../models/Project');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const { waitsForManager } = require('./itLeaderRules');
const { gh, ghAll } = require('./githubClient');

const KEY_RE = /(?<![A-Z0-9])[A-Z][A-Z0-9]{1,7}-\d+(?![A-Z0-9])/g;
const keysIn = (text = '') => [...new Set(String(text).toUpperCase().match(KEY_RE) || [])];
const MAX_PROCESSED = 1500;
const MAX_LOG = 40;

const RANK = { todo: 0, in_progress: 1, review: 2, done: 3 };
const stageOf = (t) => {
  if (t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus)) return 'done';
  if (t.workflowStatus === 'submitted') return 'review';
  if (t.workflowStatus === 'in_progress') return 'in_progress';
  return 'todo';
};
const TARGET = {
  commit: { stage: 'in_progress', workflowStatus: 'in_progress', status: 'ongoing', label: 'In progress' },
  branch: { stage: 'in_progress', workflowStatus: 'in_progress', status: 'ongoing', label: 'In progress' },
  pr_opened: { stage: 'review', workflowStatus: 'submitted', status: 'ongoing', label: 'In review' },
  pr_merged: { stage: 'done', workflowStatus: 'completed', status: 'done', label: 'Done' },
  landed: { stage: 'done', workflowStatus: 'completed', status: 'done', label: 'Done' },
};

/** The branch named in a merge commit: "Merge branch 'KEY-12-x'", "Merge pull request #3 from org/KEY-12-x". */
const mergedBranch = (message = '') => {
  const m = String(message).split('\n')[0].match(/^Merge (?:remote-tracking )?(?:branch '([^']+)'|pull request #\d+ from (\S+))/i);
  return m ? (m[1] || m[2]) : '';
};
/** A commit that is now on the main branch may finish the task its branch belongs to. */
const landedEvent = (sha, message, actor, url, at) => ({
  id: `m:${sha}`, sha, kind: 'landed', keys: keysIn(mergedBranch(message)), actor, title: String(message || '').split('\n')[0], url, at,
});

const MAX_LINKS = 40;
// Add or update the commit / PR on the task. Returns true when something changed.
const linkOnTask = (task, e, mergedToMain) => {
  const kind = e.kind === 'commit' ? 'commit' : 'pr';
  const ref = kind === 'commit' ? String(e.id).replace(/^c:/, '') : String(e.number);
  let state = 'committed';
  if (e.kind === 'pr_opened') state = 'open';
  if (e.kind === 'pr_merged') state = mergedToMain ? 'merged' : 'merged_other';
  const links = task.devLinks || [];
  const existing = links.find((l) => l.kind === kind && l.ref === ref);
  if (existing) {
    const rank = { committed: 0, open: 1, merged_other: 2, merged: 3 };
    if (rank[state] <= rank[existing.state]) return false;
    existing.state = state;
    existing.at = e.at ? new Date(e.at) : existing.at;
    return true;
  }
  links.push({ kind, ref, title: String(e.title || '').slice(0, 200), url: e.url || '', actor: e.actor || '', state, branch: e.branch || '', at: e.at ? new Date(e.at) : new Date() });
  task.devLinks = links.slice(-MAX_LINKS);
  return true;
};

// The people on the task, and the IT Manager once there is something to review or it is done.
const notifyPeople = async (task, text) => {
  const { usersNamedQuery, isItManagerRole } = require('./itRoles');
  const { wanted, query } = usersNamedQuery([...(task.assignedTo || []), task.taskLeader].filter(Boolean));
  const users = wanted.length ? await User.find(query).select('_id').lean() : [];
  if (['review', 'done'].includes(stageOf(task))) {
    const active = await User.find({ status: 'active' }).select('_id role').lean();
    const known = new Set(users.map((u) => String(u._id)));
    users.push(...active.filter((u) => isItManagerRole(u.role) && !known.has(String(u._id))));
  }
  if (!users.length) return;
  await Notification.insertMany(users.map((u) => ({ user: u._id, text, type: 'it_automation', category: 'it', itTaskId: task._id, link: `/it?tab=projects&projectId=${task.project}` })));
};

/**
 * Apply events to the project's tasks. Each event:
 * { id, kind: 'commit'|'branch'|'pr_opened'|'pr_merged'|'landed', keys, actor, title, url, at }
 * Tasks only move forward; nothing is ever moved back.
 */
const applyEvents = async (project, events) => {
  const processed = new Set(project.repo?.automation?.processed || []);
  // Branches / PRs turned into tasks by hand count as if they carried the key.
  const manual = new Map((project.repo?.automation?.manualLinks || []).map((m) => [m.ref, m.issueKey]));
  if (manual.size) {
    events.forEach((e) => {
      const extra = [e.number && manual.get(`pr:${e.number}`), e.branch && manual.get(`branch:${e.branch}`)].filter(Boolean);
      if (extra.length) e.keys = [...new Set([...(e.keys || []), ...extra])];
    });
  }
  // A branch merged without a pull request: its commits, known from the branch, are now on main.
  const mainBranch = String(project.repo?.defaultBranch || 'main').toLowerCase();
  const onOwnBranch = (l) => l.kind === 'commit' && l.branch && l.branch.toLowerCase() !== mainBranch;
  const landedShas = events.filter((e) => e.kind === 'landed' && !processed.has(e.id)).map((e) => e.sha);
  if (landedShas.length) {
    const owners = await ITTask.find({ project: project._id, 'devLinks.ref': { $in: landedShas } }).select('issueKey devLinks').lean();
    events.filter((e) => e.kind === 'landed').forEach((e) => {
      const extra = owners.filter((t) => t.devLinks.some((l) => l.ref === e.sha && onOwnBranch(l))).map((t) => t.issueKey);
      e.byMessage = [...e.keys];
      e.keys = [...new Set([...e.keys, ...extra])];
    });
  }
  const fresh = events.filter((e) => e.keys.length && !processed.has(e.id));
  // Oldest first so commit → PR → merge happen in order.
  fresh.sort((a, b) => new Date(a.at) - new Date(b.at));
  const keys = [...new Set(fresh.flatMap((e) => e.keys))];
  const tasks = keys.length ? await ITTask.find({ project: project._id, issueKey: { $in: keys } }) : [];
  const byKey = new Map(tasks.map((t) => [t.issueKey, t]));
  const changed = new Set();
  const linked = new Set();
  const announce = new Set(); // not for old activity found on a first read
  const log = [];

  for (const e of fresh) {
    // A merge only finishes the task when it lands on the main branch.
    const mergedToMain = e.kind !== 'pr_merged' || !e.baseRef || String(e.baseRef).toLowerCase() === (e.defaultBranch || mainBranch).toLowerCase();
    const merged = e.kind === 'pr_merged' && !mergedToMain ? null : TARGET[e.kind];
    for (const key of e.keys) {
      const task = byKey.get(key);
      if (!task) continue;
      if (e.kind === 'landed') {
        const link = (task.devLinks || []).find((l) => l.kind === 'commit' && l.ref === e.sha);
        if (link && link.state !== 'merged') { link.state = 'merged'; linked.add(task); }
        // Without a merge commit naming the branch, wait until all its commits are on main.
        if (!(e.byMessage || e.keys).includes(key) && task.devLinks.some((l) => onOwnBranch(l) && l.state !== 'merged')) continue;
      } else if (e.kind !== 'branch' && linkOnTask(task, e, mergedToMain)) linked.add(task);
      if (!merged) continue;
      // The Team Leader's own work still needs the IT Manager after the merge.
      // eslint-disable-next-line no-await-in-loop
      const target = merged.stage === 'done' && await waitsForManager(task) ? TARGET.pr_opened : merged;
      // Reading old activity must not undo a later "returned" by a lead.
      if (e.fromSync && task.rejectedAt && (e.undated || new Date(e.at || 0) < new Date(task.rejectedAt))) continue;
      const from = stageOf(task);
      if (RANK[target.stage] <= RANK[from]) continue;
      const before = { workflowStatus: task.workflowStatus, status: task.status };
      task.workflowStatus = target.workflowStatus;
      task.status = target.status;
      // Use when it really happened on GitHub (matters for "Sync now" on older activity).
      const happened = e.at ? new Date(e.at) : new Date();
      if (!task.startedAt) task.startedAt = happened;
      if (target.stage === 'done' && !task.resolvedAt) task.resolvedAt = happened;
      if (target.workflowStatus === 'submitted') {
        task.submittedAt = new Date(e.at || Date.now());
        task.approvalStatus = 'pending_approval';
      }
      // Merging is the approval, so it no longer waits for one.
      if (target.stage === 'done' && ['pending_approval', 'rejected'].includes(task.approvalStatus)) {
        task.approvalStatus = 'approved';
        task.approvedAt = happened;
      }
      const by = e.actor ? ` by @${e.actor}` : '';
      const simple = { commit: `commit${by}`, branch: `branch pushed${by}`, landed: `branch merged into ${mainBranch}${by}` }[e.kind];
      const what = simple || `PR #${e.number} ${e.kind === 'pr_merged' ? `merged into ${e.baseRef || mainBranch}` : 'opened'}${by}`;
      task.auditLog.push({
        actorName: 'GitHub automation',
        action: 'workflow_changed',
        from: before,
        to: { workflowStatus: task.workflowStatus, status: task.status },
        note: `${what}: ${e.title}`.slice(0, 300),
        createdAt: new Date(e.at || Date.now()),
      });
      task.comments.push({
        authorName: 'GitHub',
        authorRole: 'automation',
        body: `🤖 Moved to ${target.label}: ${what} — ${e.title}${e.url ? `\n${e.url}` : ''}`.slice(0, 1000),
        audience: 'general',
      });
      changed.add(task);
      if (!e.fromSync || Date.now() - happened.getTime() < 86400000) announce.add(task);
      log.push({ at: new Date(), text: `${key} → ${target.label} (${what})`, issueKey: key, url: e.url || '' });
    }
    processed.add(e.id);
  }

  for (const task of linked) {
    // eslint-disable-next-line no-await-in-loop
    if (!changed.has(task)) await task.save();
  }
  for (const task of changed) {
    // eslint-disable-next-line no-await-in-loop
    await task.save();
    const last = log.filter((l) => l.issueKey === task.issueKey).pop();
    // eslint-disable-next-line no-await-in-loop
    if (last && announce.has(task)) await notifyPeople(task, `🤖 ${last.text}: ${task.taskName || task.title || ''}`).catch(() => {});
  }

  if (fresh.length || log.length) {
    const auto = project.repo.automation || {};
    auto.processed = [...processed].slice(-MAX_PROCESSED);
    auto.log = [...(auto.log || []), ...log].slice(-MAX_LOG);
    auto.lastEventAt = new Date();
    project.repo.automation = auto;
    project.markModified('repo');
    await project.save();
  }
  return { events: fresh.length, moved: log.length, log };
};

// One update at a time per project; when someone saved the same task or project meanwhile,
// read it again and retry (moves are forward-only, so repeating is safe).
const queues = new Map();
const applyToProject = (projectId, events) => {
  const id = String(projectId);
  const run = async () => {
    for (let attempt = 1; ; attempt += 1) {
      const project = await Project.findById(id);
      if (!project?.repo?.fullName) return { events: 0, moved: 0, log: [] };
      if (!project.repo.automation) project.repo.automation = {};
      try {
        return await applyEvents(project, events);
      } catch (error) {
        if (error.name !== 'VersionError' || attempt >= 4) throw error;
      }
    }
  };
  const next = (queues.get(id) || Promise.resolve()).catch(() => {}).then(run);
  queues.set(id, next);
  next.catch(() => {}).finally(() => { if (queues.get(id) === next) queues.delete(id); });
  return next;
};

/** Turn a GitHub webhook payload into events. */
const eventsFromWebhook = (eventName, payload) => {
  if (eventName === 'push') {
    const pushed = String(payload.ref || '').replace(/^refs\/heads\//, '');
    if (payload.deleted || String(payload.ref || '').startsWith('refs/tags/')) return [];
    const onMain = pushed.toLowerCase() === String(payload.repository?.default_branch || 'main').toLowerCase();
    // The branch itself counts as started work, even before its first commit.
    const branch = onMain ? [] : [{ id: `b:${pushed}`, kind: 'branch', keys: keysIn(pushed), branch: pushed, actor: payload.sender?.login || '', title: pushed, url: '', at: new Date() }];
    const landed = onMain
      ? (payload.commits || []).map((c) => landedEvent(c.id, c.message, c.author?.username || payload.sender?.login || '', c.url, c.timestamp))
      : [];
    const commits = (payload.commits || []).map((c) => ({
      id: `c:${c.id}`,
      kind: 'commit',
      keys: keysIn(`${c.message} ${payload.ref || ''}`),
      branch: String(payload.ref || '').replace(/^refs\/heads\//, ''),
      actor: c.author?.username || payload.sender?.login || c.author?.name || '',
      title: String(c.message || '').split('\n')[0],
      url: c.url,
      at: c.timestamp,
    }));
    return [...commits, ...branch, ...landed];
  }
  if (eventName === 'pull_request') {
    const pr = payload.pull_request || {};
    const keys = keysIn(`${pr.title} ${pr.head?.ref || ''}`);
    const base = {
      keys,
      actor: pr.user?.login || payload.sender?.login || '',
      title: pr.title,
      url: pr.html_url,
      number: pr.number,
      branch: pr.head?.ref || '',
      baseRef: pr.base?.ref || '',
      defaultBranch: payload.repository?.default_branch || '',
    };
    if (['opened', 'reopened', 'ready_for_review'].includes(payload.action) && !pr.draft) {
      return [{ ...base, id: `pr:${pr.number}:open`, kind: 'pr_opened', at: pr.updated_at || pr.created_at }];
    }
    // New commits on an open pull request: ready to be looked at again.
    if (payload.action === 'synchronize' && !pr.draft) {
      return [{ ...base, id: `pr:${pr.number}:head:${pr.head?.sha}`, kind: 'pr_opened', at: pr.updated_at }];
    }
    if (payload.action === 'closed' && pr.merged) {
      return [{ ...base, id: `pr:${pr.number}:merged`, kind: 'pr_merged', at: pr.merged_at }];
    }
  }
  return [];
};

// Which state of each branch was already compared, so quiet branches cost nothing.
const compared = new Map();

/** Reads recent commits, every task branch and recent pull requests, and applies them. */
const syncProject = async (project, token) => {
  const full = project.repo.fullName;
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [commits, pulls, branches] = await Promise.all([
    ghAll(token, `/repos/${full}/commits?since=${since}`, 2).catch(() => []),
    gh(token, 'GET', `/repos/${full}/pulls?state=all&per_page=50&sort=updated&direction=desc`),
    ghAll(token, `/repos/${full}/branches`, 2).catch(() => []),
  ]);
  const mainName = project.repo.defaultBranch || 'main';
  const mainSha = branches.find((b) => b.name === mainName)?.commit?.sha || '';
  const commitEvent = (c, branch) => ({
    id: `c:${c.sha}`,
    kind: 'commit',
    keys: keysIn(`${c.commit?.message || ''} ${branch}`),
    branch,
    actor: c.author?.login || c.commit?.author?.name || '',
    title: String(c.commit?.message || '').split('\n')[0],
    url: c.html_url,
    at: c.commit?.author?.date,
  });

  // Work on task branches that is not on main yet.
  const manualBranches = new Set((project.repo.automation?.manualLinks || []).map((m) => m.ref).filter((r) => r.startsWith('branch:')).map((r) => r.slice(7)));
  const branchEvents = [];
  const seen = [];
  const taskBranches = branches.filter((b) => b.name !== mainName && (keysIn(b.name).length || manualBranches.has(b.name)));
  await Promise.all(taskBranches.slice(0, 40).map(async (b) => {
    const mark = `${b.commit?.sha}:${mainSha}`;
    const cacheKey = `${project._id}:${b.name}`;
    if (compared.get(cacheKey) === mark) return;
    const diff = await gh(token, 'GET', `/repos/${full}/compare/${encodeURIComponent(mainName)}...${encodeURIComponent(b.name)}`).catch(() => null);
    if (!diff) return;
    const own = diff.commits || [];
    branchEvents.push(...own.map((c) => commitEvent(c, b.name)));
    const last = own[own.length - 1];
    branchEvents.push({ id: `b:${b.name}`, kind: 'branch', keys: keysIn(b.name), branch: b.name, actor: last?.author?.login || '', title: b.name, url: '', at: last?.commit?.author?.date || new Date(), undated: !last });
    seen.push([cacheKey, mark]);
  }));

  const events = [
    ...branchEvents,
    ...commits.map((c) => commitEvent(c, '')),
    ...commits.map((c) => landedEvent(c.sha, c.commit?.message, c.author?.login || '', c.html_url, c.commit?.committer?.date || c.commit?.author?.date)),
    ...(pulls || []).flatMap((pr) => {
      const base = {
        keys: keysIn(`${pr.title} ${pr.head?.ref || ''}`),
        actor: pr.user?.login || '',
        title: pr.title,
        url: pr.html_url,
        number: pr.number,
        branch: pr.head?.ref || '',
        baseRef: pr.base?.ref || '',
        defaultBranch: pr.base?.repo?.default_branch || '',
      };
      const out = [];
      if (!pr.draft) out.push({ ...base, id: `pr:${pr.number}:open`, kind: 'pr_opened', at: pr.created_at });
      if (pr.merged_at) out.push({ ...base, id: `pr:${pr.number}:merged`, kind: 'pr_merged', at: pr.merged_at });
      return out;
    }),
  ].map((e) => ({ ...e, fromSync: true }));
  const result = await applyToProject(project._id, events);
  seen.forEach(([k, v]) => compared.set(k, v));
  // Straight to the database: "last read" is not a change that open pages must reload for.
  await Project.collection.updateOne({ _id: project._id }, { $set: { 'repo.automation.lastSyncAt': new Date() } });
  return result;
};

const findProjectsByRepo = (fullName) => Project.find({ 'repo.fullName': new RegExp(`^${fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }).select('_id').lean();

module.exports = { applyEvents, applyToProject, eventsFromWebhook, syncProject, findProjectsByRepo, keysIn, mergedBranch };
