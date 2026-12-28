// GitHub → task automation. The same rules run for webhook events and for
// "Sync now" (which reads recent activity), and each event is applied once.
//   commit mentions KEY-12      → To do  → In progress
//   pull request opened         → To do / In progress → In review
//   pull request merged into the main (default) branch → Done
//   (merged into another branch → stays In review)
// Every commit / PR that mentions the key is also listed on the task (devLinks).
const ITTask = require('../models/ITTask');
const Project = require('../models/Project');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const { gh, ghAll } = require('./githubClient');

const KEY_RE = /\b([A-Z][A-Z0-9]{1,7}-\d+)\b/g;
const keysIn = (text = '') => [...new Set(String(text).toUpperCase().match(KEY_RE) || [])];
const MAX_PROCESSED = 500;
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
  pr_opened: { stage: 'review', workflowStatus: 'submitted', status: 'ongoing', label: 'In review' },
  pr_merged: { stage: 'done', workflowStatus: 'completed', status: 'done', label: 'Done' },
};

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

const notifyAssignees = async (task, text) => {
  const names = (task.assignedTo || []).filter(Boolean);
  if (!names.length) return;
  const users = await User.find({ $or: [{ fullName: { $in: names } }, { username: { $in: names } }] }).select('_id').lean();
  if (!users.length) return;
  await Notification.insertMany(users.map((u) => ({ user: u._id, text, type: 'it_automation', category: 'it', itTaskId: task._id, link: `/it?tab=projects&projectId=${task.project}` })));
};

/**
 * Apply events to the project's tasks. Each event:
 * { id, kind: 'commit'|'pr_opened'|'pr_merged', keys, actor, title, url, at }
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
  const fresh = events.filter((e) => e.keys.length && !processed.has(e.id));
  // Oldest first so commit → PR → merge happen in order.
  fresh.sort((a, b) => new Date(a.at) - new Date(b.at));
  const keys = [...new Set(fresh.flatMap((e) => e.keys))];
  const tasks = keys.length ? await ITTask.find({ project: project._id, issueKey: { $in: keys } }) : [];
  const byKey = new Map(tasks.map((t) => [t.issueKey, t]));
  const changed = new Set();
  const linked = new Set();
  const log = [];
  const mainBranch = String(project.repo?.defaultBranch || 'main').toLowerCase();

  for (const e of fresh) {
    // A merge only finishes the task when it lands on the main branch.
    const mergedToMain = e.kind !== 'pr_merged' || !e.baseRef || String(e.baseRef).toLowerCase() === (e.defaultBranch || mainBranch).toLowerCase();
    const target = e.kind === 'pr_merged' && !mergedToMain ? null : TARGET[e.kind];
    for (const key of e.keys) {
      const task = byKey.get(key);
      if (!task) continue;
      if (linkOnTask(task, e, mergedToMain)) linked.add(task);
      if (!target) continue;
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
      const what = e.kind === 'commit' ? `commit by @${e.actor}` : `PR #${e.number} ${e.kind === 'pr_merged' ? `merged into ${e.baseRef || mainBranch}` : 'opened'} by @${e.actor}`;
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
    if (last) await notifyAssignees(task, `🤖 ${last.text}`).catch(() => {});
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

/** Turn a GitHub webhook payload into events. */
const eventsFromWebhook = (eventName, payload) => {
  if (eventName === 'push') {
    return (payload.commits || []).map((c) => ({
      id: `c:${c.id}`,
      kind: 'commit',
      keys: keysIn(`${c.message} ${payload.ref || ''}`),
      branch: String(payload.ref || '').replace(/^refs\/heads\//, ''),
      actor: c.author?.username || payload.sender?.login || c.author?.name || '',
      title: String(c.message || '').split('\n')[0],
      url: c.url,
      at: c.timestamp,
    }));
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
    if (payload.action === 'closed' && pr.merged) {
      return [{ ...base, id: `pr:${pr.number}:merged`, kind: 'pr_merged', at: pr.merged_at }];
    }
  }
  return [];
};

/** "Sync now": read the last 14 days of commits and recent PRs and apply them. */
const syncProject = async (project, token) => {
  const full = project.repo.fullName;
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [commits, pulls] = await Promise.all([
    ghAll(token, `/repos/${full}/commits?since=${since}`, 2).catch(() => []),
    gh(token, 'GET', `/repos/${full}/pulls?state=all&per_page=50&sort=updated&direction=desc`).catch(() => []),
  ]);
  const events = [
    ...commits.map((c) => ({
      id: `c:${c.sha}`,
      kind: 'commit',
      keys: keysIn(c.commit?.message),
      actor: c.author?.login || c.commit?.author?.name || '',
      title: String(c.commit?.message || '').split('\n')[0],
      url: c.html_url,
      at: c.commit?.author?.date,
    })),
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
  ];
  const result = await applyEvents(project, events);
  project.repo.automation.lastSyncAt = new Date();
  project.markModified('repo');
  await project.save();
  return result;
};

const findProjectByRepo = (fullName) => Project.findOne({ 'repo.fullName': new RegExp(`^${fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });

module.exports = { applyEvents, eventsFromWebhook, syncProject, findProjectByRepo, keysIn };
