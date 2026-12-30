// Monthly review: task delivery + code in the person's own projects + notes and agreed actions.
const ITReview = require('../models/ITReview');
const ITTask = require('../models/ITTask');
const Project = require('../models/Project');
const User = require('../models/user.model');
const ITIntegration = require('../models/ITIntegration');
const ITGithubIdentity = require('../models/ITGithubIdentity');
const { decrypt } = require('../services/itVault');
const { gh, ghAll } = require('../services/githubClient');
const ITStandup = require('../models/ITStandup');
const { ADDIS, isDone, workFinishedAt, endOfDueDay, finishedOnTime } = require('../services/itFinishTime');
const { CRITERIA, taskScore, evaluate, cleanRatings, cleanNotes } = require('../services/itEvaluation');
const { normalizeRole, isItManagerRole, isItLeaderRole, isItLeadRole } = require('../services/itRoles');

const nameOf = (u = {}) => u.fullName || u.name || u.username || u.email || '';
const IT_TEAM = new Set(['itteamleader', 'itleader', 'itofficer', 'itstaff', 'it']);
const lower = (v) => String(v || '').trim().toLowerCase();
const FINISH_FIELDS = 'status workflowStatus endDate resolvedAt finishedAt submittedAt approvedAt rejectedAt approvalStatus reopenCount returnCount createdAt';

const monthRange = (month) => {
  const [y, m] = month.split('-').map(Number);
  return { from: new Date(Date.UTC(y, m - 1, 1) - ADDIS), to: new Date(Date.UTC(y, m, 1) - ADDIS) };
};

// Who may open whose review: Manager → anyone; Team Leader → anyone but the Manager; others → themselves.
const loadAllowedTarget = async (req, res) => {
  if (!req.user) { res.status(401).json({ success: false, message: 'Login required' }); return null; }
  const month = String(req.params.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) { res.status(400).json({ success: false, message: 'Month must look like 2026-12.' }); return null; }
  const target = await User.findById(req.params.userId).select('fullName name username email role status').lean();
  if (!target) { res.status(404).json({ success: false, message: 'User not found' }); return null; }
  const self = String(target._id) === String(req.user._id);
  const canSee = self || isItManagerRole(req.user.role) || (isItLeaderRole(req.user.role) && !isItManagerRole(target.role));
  if (!canSee) { res.status(403).json({ success: false, message: 'You cannot open this review.' }); return null; }
  const canEdit = !self && isItLeadRole(req.user.role) && (isItManagerRole(req.user.role) || !isItManagerRole(target.role));
  return { target, month, canEdit, self };
};

const taskMetrics = async (target, { from, to }) => {
  const aliases = [target.fullName, target.name, target.username, target.email].filter(Boolean).map(lower);
  const patterns = aliases.map((a) => new RegExp(`^\\s*${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'));
  const tasks = await ITTask.find({
    $or: [{ assignedTo: { $in: patterns } }, { taskLeader: { $in: patterns } }],
    issueType: { $ne: 'epic' },
  }).select(`${FINISH_FIELDS} taskName issueKey recurringDuty storyPoints auditLog.action auditLog.to auditLog.createdAt supportRequestNote requestSource devLinks project`).lean();
  const inMonth = (d) => d && new Date(d) >= from && new Date(d) < to;
  const completed = tasks.filter((t) => isDone(t) && inMonth(workFinishedAt(t)));
  const withDue = completed.filter((t) => t.endDate);
  const onTime = withDue.filter(finishedOnTime);
  const returned = tasks.filter((t) => (t.auditLog || []).some((a) => inMonth(a.createdAt) && ['rejected', 'returned'].includes(a.to?.workflowStatus)));
  const overdueOpen = tasks.filter((t) => !isDone(t) && t.workflowStatus !== 'submitted'
    && t.endDate && endOfDueDay(t.endDate) < Math.min(to.getTime(), Date.now()));
  const duties = tasks.filter((t) => t.recurringDuty && inMonth(t.endDate) && (isDone(t) || endOfDueDay(t.endDate) < Date.now()));
  const support = completed.filter((t) => t.supportRequestNote || t.requestSource === 'employee_call');
  const linkedToCode = completed.filter((t) => (t.devLinks || []).length);
  return {
    assigned: tasks.filter((t) => inMonth(t.createdAt)).length,
    completed: completed.length,
    onTimeRate: withDue.length ? Math.round((onTime.length / withDue.length) * 100) : null,
    returned: returned.length,
    overdueOpen: overdueOpen.length,
    storyPoints: completed.reduce((s, t) => s + (Number(t.storyPoints) || 0), 0),
    supportHandled: support.length,
    linkedToCode: linkedToCode.length,
    dutiesDue: duties.length,
    dutiesOnTime: duties.filter((t) => finishedOnTime(t) || (t.workflowStatus === 'submitted' && new Date(t.submittedAt) <= endOfDueDay(t.endDate))).length,
    completedList: completed.slice(0, 40).map((t) => ({ _id: t._id, key: t.issueKey || '', title: t.taskName || '', resolvedAt: new Date(workFinishedAt(t)), late: finishedOnTime(t) === false })),
  };
};

// The person's automatic task score, compared with the rest of the reviewed team (not the IT Manager).
const loadTaskScore = async (target, { from, to }) => {
  const staff = await User.find({ role: { $regex: /^it/i }, status: 'active', resignedAt: null }).select('fullName name username email role').lean();
  const members = staff.filter((u) => IT_TEAM.has(normalizeRole(u.role)));
  const tasks = await ITTask.find({
    $and: [
      { $or: [{ status: 'done' }, { workflowStatus: { $in: ['completed', 'approved'] } }] },
      { $or: [{ resolvedAt: { $gte: from } }, { approvedAt: { $gte: from } }] },
    ],
  }).select(`${FINISH_FIELDS} startedAt taskKind issueType assignedTo taskLeader qualityReview.rating auditLog.action auditLog.to auditLog.createdAt`).lean();
  return taskScore({ tasks, members, target, from, to });
};

// Commits and PRs of the month, only in the repos of the person's projects on the portal's GitHub account.
const codeMetrics = async (target, { from, to }) => {
  const identity = await ITGithubIdentity.findOne({ $or: [{ user: target._id }, { name: nameOf(target) }] }).lean();
  if (!identity?.login) return { linked: false };
  const conn = await ITIntegration.findOne({ provider: 'github' }).lean();
  if (!conn?.tokenEnc) return { linked: true, login: identity.login, connected: false };
  const token = decrypt(conn.tokenEnc);
  const owner = lower(conn.org || conn.login);
  const projects = await Project.find({
    'repo.fullName': { $exists: true, $ne: '' },
    $or: [{ 'members.user': target._id }, { 'members.name': nameOf(target) }],
  }).select('name repo.fullName').lean();
  const mine = projects.filter((p) => lower(p.repo.fullName.split('/')[0]) === owner);
  const since = from.toISOString();
  const until = to.toISOString();
  const login = lower(identity.login);
  const days = new Set();
  let failed = 0;
  const perProject = await Promise.all(mine.map(async (p) => {
    const full = p.repo.fullName;
    const branches = await ghAll(token, `/repos/${full}/branches`, 1).catch(() => null);
    if (branches === null) { failed += 1; return { project: p.name, repo: full, commits: 0, prsOpened: 0, prsMerged: 0 }; }
    const seen = new Set();
    await Promise.all(branches.slice(0, 25).map((b) => gh(token, 'GET', `/repos/${full}/commits?sha=${encodeURIComponent(b.name)}&author=${encodeURIComponent(identity.login)}&since=${since}&until=${until}&per_page=100`)
      .then((list) => (list || []).forEach((c) => {
        if (seen.has(c.sha)) return;
        seen.add(c.sha);
        const d = c.commit?.author?.date;
        if (d) days.add(d.slice(0, 10));
      }))
      .catch(() => {})));
    const pulls = await gh(token, 'GET', `/repos/${full}/pulls?state=all&per_page=100&sort=updated&direction=desc`).catch(() => []);
    const theirs = (pulls || []).filter((pr) => lower(pr.user?.login) === login);
    const inRange = (d) => d && new Date(d) >= from && new Date(d) < to;
    return {
      project: p.name,
      repo: full,
      commits: seen.size,
      prsOpened: theirs.filter((pr) => inRange(pr.created_at)).length,
      prsMerged: theirs.filter((pr) => inRange(pr.merged_at)).length,
    };
  }));
  return {
    linked: true,
    connected: true,
    login: identity.login,
    commits: perProject.reduce((s, p) => s + p.commits, 0),
    activeDays: days.size,
    prsOpened: perProject.reduce((s, p) => s + p.prsOpened, 0),
    prsMerged: perProject.reduce((s, p) => s + p.prsMerged, 0),
    projects: perProject,
    partial: failed > 0,
  };
};

// GET /reviews/:userId/:month
const getReview = async (req, res) => {
  try {
    const ctx = await loadAllowedTarget(req, res);
    if (!ctx) return;
    const range = monthRange(ctx.month);
    const [review, tasks, code, awards, score, standups] = await Promise.all([
      ITReview.findOne({ user: ctx.target._id, month: ctx.month }).lean(),
      taskMetrics(ctx.target, range),
      codeMetrics(ctx.target, range).catch((e) => ({ linked: true, error: e.message })),
      require('./itAward.controller').awardsInMonth(ctx.target._id, ctx.month).catch(() => null),
      loadTaskScore(ctx.target, range),
      ITStandup.countDocuments({ date: { $regex: `^${ctx.month}-` }, $or: [{ user: ctx.target._id }, { userName: nameOf(ctx.target) }] }),
    ]);
    res.json({ success: true, data: { user: { _id: ctx.target._id, name: nameOf(ctx.target), role: ctx.target.role }, month: ctx.month, canEdit: ctx.canEdit, review: review || null, tasks, code, awards, evaluation: { criteria: CRITERIA, tasks: score, standups } } });
  } catch (error) {
    console.error('getReview error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// PUT /reviews/:userId/:month { rating, wentWell, toImprove, actions, snapshot }
const saveReview = async (req, res) => {
  try {
    const ctx = await loadAllowedTarget(req, res);
    if (!ctx) return;
    if (!ctx.canEdit) return res.status(403).json({ success: false, message: 'Only the IT Manager or Team Leader can write this review.' });
    const b = req.body || {};
    // The task score always comes from the server, never from the browser.
    let evaluation;
    if (b.ratings) {
      const tasks = await loadTaskScore(ctx.target, monthRange(ctx.month));
      const ratings = cleanRatings(b.ratings);
      evaluation = { ratings, notes: cleanNotes(b.ratingNotes), tasks, ...evaluate(tasks, ratings) };
    }
    const actions = (Array.isArray(b.actions) ? b.actions : [])
      .map((a) => ({ text: String(a?.text || '').trim().slice(0, 300), done: Boolean(a?.done) }))
      .filter((a) => a.text)
      .slice(0, 20);
    const update = {
      userName: nameOf(ctx.target),
      ...(b.rating === undefined ? {} : { rating: Math.max(0, Math.min(5, Number(b.rating) || 0)) }),
      ...(evaluation ? { evaluation } : {}),
      wentWell: String(b.wentWell || '').slice(0, 3000),
      toImprove: String(b.toImprove || '').slice(0, 3000),
      actions,
      snapshot: b.snapshot && typeof b.snapshot === 'object' ? b.snapshot : undefined,
      updatedByName: nameOf(req.user),
    };
    const review = await ITReview.findOneAndUpdate(
      { user: ctx.target._id, month: ctx.month },
      { $set: update, $setOnInsert: { createdByName: nameOf(req.user) } },
      { upsert: true, new: true },
    );
    res.json({ success: true, data: review });
  } catch (error) {
    console.error('saveReview error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /reviews/:userId — list of saved months (for the history strip).
const listReviews = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Login required' });
    req.params.month = '2000-01';
    const ctx = await loadAllowedTarget(req, res);
    if (!ctx) return;
    const list = await ITReview.find({ user: ctx.target._id }).select('month rating evaluation.total updatedByName updatedAt actions').sort({ month: -1 }).limit(24).lean();
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getReview, saveReview, listReviews, _monthRange: monthRange };
