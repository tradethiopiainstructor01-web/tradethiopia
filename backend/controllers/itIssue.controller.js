const { managerAssigneeError } = require('../services/itRoles');
const { peopleError, rightsFor } = require('../services/itLeaderRules');
const ITTask = require('../models/ITTask');
const { _helpers } = require('./it.controller');

const {
  appendAudit, canAccessTask, filterTaskCommentsForUser, getUserDisplayName, isItManagerRole,
  normalizeRole, notifyOnTaskAssignment, safeNotify,
} = _helpers;

const INVERSE_LINK = {
  blocks: 'blocked_by',
  blocked_by: 'blocks',
  relates_to: 'relates_to',
  duplicates: 'duplicated_by',
  duplicated_by: 'duplicates',
};

const respondWithTask = (res, task, req) => {
  const taskObj = task.toObject ? task.toObject() : task;
  taskObj.comments = filterTaskCommentsForUser(taskObj, req.user);
  res.json({ success: true, data: taskObj });
};

const loadTask = async (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Login required' });
    return null;
  }
  const task = await ITTask.findById(req.params.id);
  if (!task) {
    res.status(404).json({ success: false, message: 'Task not found' });
    return null;
  }
  if (!canAccessTask(task, req)) {
    res.status(403).json({ success: false, message: 'You do not have access to this IT task.' });
    return null;
  }
  return task;
};

// POST /api/it/:id/worklog { hours, note, loggedAt }
const addWorkLog = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const hours = Number(req.body?.hours);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      return res.status(400).json({ success: false, message: 'Enter between 0.25 and 24 hours.' });
    }
    const loggedAt = req.body?.loggedAt ? new Date(req.body.loggedAt) : new Date();
    task.workLogs.push({
      user: req.user._id,
      userName: getUserDisplayName(req.user),
      hours: Math.round(hours * 100) / 100,
      note: String(req.body?.note || '').slice(0, 500),
      loggedAt: Number.isNaN(loggedAt.getTime()) ? new Date() : loggedAt,
    });
    appendAudit(task, req, 'work_logged', { to: { hours }, note: req.body?.note || '' });
    await task.save();
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('addWorkLog error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/it/:id/worklog/:logId (author or IT manager)
const deleteWorkLog = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const log = task.workLogs.id(req.params.logId);
    if (!log) return res.status(404).json({ success: false, message: 'Work log not found' });
    const isAuthor = log.user && String(log.user) === String(req.user._id);
    if (!isAuthor && !isItManagerRole(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Only the author or an IT Manager can remove this entry.' });
    }
    log.deleteOne();
    appendAudit(task, req, 'work_log_removed', { from: { hours: log.hours } });
    await task.save();
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('deleteWorkLog error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/it/:id/links { linkType, targetId } — writes both directions.
const addLink = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const { linkType, targetId } = req.body || {};
    if (!INVERSE_LINK[linkType]) {
      return res.status(400).json({ success: false, message: 'Invalid link type' });
    }
    if (!targetId || String(targetId) === String(task._id)) {
      return res.status(400).json({ success: false, message: 'Choose another issue to link.' });
    }
    const target = await ITTask.findById(targetId);
    if (!target) return res.status(404).json({ success: false, message: 'Linked issue not found' });

    const exists = task.links.some((l) => String(l.task) === String(target._id) && l.linkType === linkType);
    if (!exists) {
      task.links.push({ linkType, task: target._id });
      target.links.push({ linkType: INVERSE_LINK[linkType], task: task._id });
      appendAudit(task, req, 'link_added', { to: { linkType, issue: target.issueKey || target.taskName } });
      await Promise.all([task.save(), target.save()]);
    }
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('addLink error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/it/:id/links/:linkId — removes both directions.
const removeLink = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const link = task.links.id(req.params.linkId);
    if (!link) return res.status(404).json({ success: false, message: 'Link not found' });
    const inverse = INVERSE_LINK[link.linkType];
    const targetId = link.task;
    link.deleteOne();
    appendAudit(task, req, 'link_removed', { from: { linkType: link.linkType } });
    await task.save();
    await ITTask.updateOne(
      { _id: targetId },
      { $pull: { links: { task: task._id, linkType: inverse } } },
    );
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('removeLink error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/it/:id/watch — toggles the current user as a watcher.
const toggleWatch = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const name = getUserDisplayName(req.user);
    const watchers = task.watchers || [];
    task.watchers = watchers.includes(name) ? watchers.filter((w) => w !== name) : [...watchers, name];
    await task.save();
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('toggleWatch error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/it/:id/delegate { to, note }
// The assignee (or a lead / IT manager) hands the issue to someone else:
// they are replaced by `to`, and the hand-off is kept in history + comments.
const delegateTask = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const to = String(req.body?.to || '').trim();
    const note = String(req.body?.note || '').trim().slice(0, 500);
    if (!to) return res.status(400).json({ success: false, message: 'Choose who to delegate to.' });

    const me = getUserDisplayName(req.user);
    const role = normalizeRole(req.user.role);
    const isLead = isItManagerRole(role) || ['itteamleader', 'itleader'].includes(role);
    const assigned = (task.assignedTo || []).includes(me) || task.taskLeader === me;
    if (!assigned && !isLead) {
      return res.status(403).json({ success: false, message: 'Only the assignee, a team leader or the IT Manager can delegate this issue.' });
    }
    if (to === me) return res.status(400).json({ success: false, message: 'Choose someone other than yourself.' });
    const locked = await peopleError(req.user, task);
    if (locked) return res.status(403).json({ success: false, message: locked });
    const delegateBlock = await managerAssigneeError(req, [to]);
    if (delegateBlock) return res.status(403).json({ success: false, message: delegateBlock });

    const previous = { assignedTo: [...(task.assignedTo || [])], taskLeader: task.taskLeader };
    const others = (task.assignedTo || []).filter((n) => n !== me && n !== to);
    task.assignedTo = (task.assignedTo || []).includes(me) || !isLead ? [to, ...others] : [...new Set([...(task.assignedTo || []), to])];
    if (task.workflowStatus === 'pending') task.workflowStatus = 'assigned';

    task.delegations.push({ from: me, to, note, byUser: req.user._id });
    task.comments.push({
      author: req.user._id,
      authorName: me,
      authorRole: req.user.role || '',
      body: `↪ Delegated to ${to}${note ? `: ${note}` : '.'}`,
      audience: 'general',
    });
    appendAudit(task, req, 'task_delegated', { from: previous, to: { assignedTo: task.assignedTo }, note });
    await task.save();
    void safeNotify(notifyOnTaskAssignment, task, req, previous);

    const taskObj = task.toObject();
    taskObj.comments = filterTaskCommentsForUser(taskObj, req.user);
    res.json({ success: true, data: taskObj });
  } catch (error) {
    console.error('delegateTask error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const isLeadRole = (role) => isItManagerRole(role) || ['itteamleader', 'itleader'].includes(normalizeRole(role));
const isDoneTask = (t) => t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus);

// POST /api/it/:id/review { rating 1-5, creative, note } — IT Manager / team lead
// rates finished work. Sending rating null clears the review.
const reviewTask = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    if (!isLeadRole(req.user.role)) return res.status(403).json({ success: false, message: 'Only the IT Manager or team lead can review work.' });
    const people = [task.taskLeader, ...(task.assignedTo || [])].filter(Boolean).map((n) => String(n).trim().toLowerCase());
    const me = [req.user.fullName, req.user.username, req.user.email].filter(Boolean).map((n) => String(n).trim().toLowerCase());
    if (!isItManagerRole(req.user.role) && (me.some((n) => people.includes(n)) || !(await rightsFor(req.user, task)).signOff)) {
      return res.status(403).json({ success: false, message: 'The IT Manager reviews this work.' });
    }
    if (!isDoneTask(task)) return res.status(400).json({ success: false, message: 'Only finished work can be reviewed.' });
    const rating = req.body?.rating === null ? null : Math.round(Number(req.body?.rating));
    if (rating === null) {
      task.qualityReview = undefined;
    } else {
      if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ success: false, message: 'Rating must be 1 to 5.' });
      task.qualityReview = {
        rating,
        creative: Boolean(req.body?.creative),
        note: String(req.body?.note || '').trim().slice(0, 500),
        byName: getUserDisplayName(req.user),
        at: new Date(),
      };
    }
    appendAudit(task, req, 'quality_reviewed', { to: { rating, creative: Boolean(req.body?.creative) } });
    await task.save();
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('reviewTask error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const KUDOS_KINDS = ['fast', 'creative', 'quality', 'helpful', 'teamwork'];

// POST /api/it/:id/kudos { kind, note } — anyone except the people who did the work.
const addKudos = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const me = getUserDisplayName(req.user);
    if ((task.assignedTo || []).includes(me)) return res.status(400).json({ success: false, message: 'You can\'t give kudos for your own work.' });
    const kind = KUDOS_KINDS.includes(req.body?.kind) ? req.body.kind : 'quality';
    if ((task.kudos || []).some((k) => k.fromName === me && k.kind === kind)) {
      return res.status(409).json({ success: false, message: 'You already gave this kudos.' });
    }
    task.kudos.push({ fromName: me, kind, note: String(req.body?.note || '').trim().slice(0, 300), at: new Date() });
    await task.save();
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('addKudos error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/it/:id/kudos/:kudosId — the giver or a lead.
const removeKudos = async (req, res) => {
  try {
    const task = await loadTask(req, res);
    if (!task) return;
    const k = task.kudos.id(req.params.kudosId);
    if (!k) return res.status(404).json({ success: false, message: 'Kudos not found' });
    if (k.fromName !== getUserDisplayName(req.user) && !isLeadRole(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Not allowed' });
    }
    k.deleteOne();
    await task.save();
    respondWithTask(res, task, req);
  } catch (error) {
    console.error('removeKudos error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  reviewTask,
  addKudos,
  removeKudos,
  delegateTask,
  addWorkLog,
  deleteWorkLog,
  addLink,
  removeLink,
  toggleWatch,
};
