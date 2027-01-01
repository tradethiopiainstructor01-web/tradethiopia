const { managerAssigneeError } = require('../services/itRoles');
const ITTask = require('../models/ITTask');
const ITStandup = require('../models/ITStandup');
const Project = require('../models/Project');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const { nextIssueKey } = require('../services/itIssueKeys');
const { itAlertIsUrgent } = require('../services/itAlerts');
const { _helpers } = require('./it.controller');

const {
  appendAudit, emitNotification, filterTaskCommentsForUser, getUserDisplayName, isItManagerRole, normalizeRole, notifyOnTaskAssignment, safeNotify,
} = _helpers;

const isLead = (role) => isItManagerRole(role) || ['itteamleader', 'itleader'].includes(normalizeRole(role));
const isItMember = (role) => {
  const r = normalizeRole(role);
  return isLead(role) || r === 'it' || r.startsWith('it');
};

const REQUEST_TYPES = {
  problem: { label: 'Something is broken', category: 'it_support' },
  access: { label: 'Access or account', category: 'it_support' },
  device: { label: 'Device or equipment', category: 'it_support' },
  feature: { label: 'New feature or change', category: '' },
  other: { label: 'Other', category: '' },
};
// Response / resolution targets are shared with Customer Success tickets.
const { SLA_HOURS, PRIORITIES, HOUR } = require('../services/itIntake');

const todayInAddis = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(d);

const requireUser = (req, res) => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Please log in.' });
    return false;
  }
  return true;
};

const publicRequest = (t) => ({
  _id: t._id,
  title: t.taskName,
  details: t.description,
  requestType: t.requestType,
  priority: t.priority,
  intakeStatus: t.intakeStatus,
  declineReason: t.declineReason,
  status: t.status,
  workflowStatus: t.workflowStatus,
  assignedTo: t.assignedTo,
  issueKey: t.issueKey,
  requestedAt: t.requestedAt || t.createdAt,
  triagedAt: t.triagedAt,
  resolvedAt: t.resolvedAt,
  sla: t.sla,
});

// POST /api/it/requests { title, details, requestType, priority } — any employee.
const createRequest = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const details = String(req.body?.details || '').trim().slice(0, 4000);
    if (!title) return res.status(400).json({ success: false, message: 'Please describe what you need in a short title.' });
    const requestType = REQUEST_TYPES[req.body?.requestType] ? req.body.requestType : 'other';
    const priority = PRIORITIES.includes(req.body?.priority) ? req.body.priority : 'normal';
    const [respH, resolveH] = SLA_HOURS[priority];
    const now = new Date();
    const requester = getUserDisplayName(req.user);

    const task = new ITTask({
      taskName: title,
      description: details,
      projectType: 'internal',
      platform: 'IT Request',
      actionType: 'IT Request',
      taskKind: 'quick',
      intakeStatus: 'new',
      requestType,
      requestSource: 'it_request_form',
      requestedBy: requester,
      requestedDepartment: req.user.department || '',
      requestedAt: now,
      priority,
      workCategory: REQUEST_TYPES[requestType].category,
      status: 'pending',
      workflowStatus: 'pending',
      sla: { responseDueAt: new Date(now.getTime() + respH * HOUR), resolutionDueAt: new Date(now.getTime() + resolveH * HOUR) },
      createdBy: req.user._id,
    });
    appendAudit(task, req, 'request_submitted', { to: { requestType, priority } });
    await task.save();

    // Tell the IT Manager(s) and team leads (fire-and-forget).
    void safeNotify(async () => {
      const leads = await User.find({ role: { $regex: /^(it ?manager|it ?admin|it ?team ?leader|it ?leader)$/i } }).select('_id').lean();
      if (!leads.length) return;
      const created = await Notification.insertMany(leads.map((u) => ({
        user: u._id,
        text: `New IT request from ${requester}: ${title}`,
        type: 'it_request',
        category: 'it',
        itTaskId: task._id,
        link: `/it?tab=requests&task=${task._id}`,
        metadata: { urgent: itAlertIsUrgent({ event: 'request', priority }), priority },
      })));
      created.forEach(emitNotification);
    });

    res.status(201).json({ success: true, data: publicRequest(task) });
  } catch (error) {
    console.error('createRequest error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/it/requests/mine — the requester's own requests and their progress.
const myRequests = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const list = await ITTask.find({ createdBy: req.user._id, $or: [{ requestSource: 'it_request_form' }, { category: 'Support Ticket' }] })
      .sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, data: list.map(publicRequest) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/it/:id/triage — lead only.
// { action: 'support' | 'project' | 'decline', assignee, projectId, sprintId, workCategory, priority, dueDate, reason }
const triageRequest = async (req, res) => {
  if (!requireUser(req, res)) return;
  if (!isLead(req.user.role)) return res.status(403).json({ success: false, message: 'Only the IT Manager or team lead can triage requests.' });
  try {
    const task = await ITTask.findById(req.params.id);
    if (!task) return res.status(404).json({ success: false, message: 'Request not found' });
    const { action } = req.body || {};
    const me = getUserDisplayName(req.user);
    const now = new Date();
    const before = { intakeStatus: task.intakeStatus, assignedTo: task.assignedTo, project: task.project };

    if (action === 'decline') {
      const reason = String(req.body?.reason || '').trim();
      if (!reason) return res.status(400).json({ success: false, message: 'Please give the requester a reason.' });
      task.intakeStatus = 'declined';
      task.declineReason = reason.slice(0, 500);
    } else if (action === 'support' || action === 'project') {
      const assignee = String(req.body?.assignee || '').trim();
      const triageBlock = await managerAssigneeError(req, [assignee]);
      if (triageBlock) return res.status(403).json({ success: false, message: triageBlock });
      if (PRIORITIES.includes(req.body?.priority)) task.priority = req.body.priority;
      if (req.body?.workCategory !== undefined) {
        const allowed = ITTask.schema.path('workCategory').enumValues;
        task.workCategory = allowed.includes(req.body.workCategory) ? req.body.workCategory : '';
      }
      if (assignee) task.assignedTo = [assignee];
      task.workflowStatus = assignee ? 'assigned' : 'pending';
      if (task.status === 'done') task.status = 'pending';
      task.intakeStatus = 'accepted';
      if (req.body?.dueDate) task.endDate = new Date(req.body.dueDate);
      else if (!task.endDate && task.sla?.resolutionDueAt) task.endDate = task.sla.resolutionDueAt;

      if (action === 'project') {
        const project = await Project.findById(req.body?.projectId);
        if (!project) return res.status(400).json({ success: false, message: 'Choose a project.' });
        task.taskKind = 'project';
        task.project = project._id;
        task.sprint = req.body?.sprintId || null;
        task.issueType = task.requestType === 'problem' ? 'bug' : 'story';
        const keyInfo = await nextIssueKey(project._id);
        if (keyInfo) Object.assign(task, keyInfo);
      } else {
        task.taskKind = 'quick';
      }
      // Keep the customer-service ticket flow in step.
      if (task.category === 'Support Ticket' && assignee) {
        task.supportStatus = 'assigned';
        task.managerAcceptedAt = now;
        task.managerAcceptedByName = me;
        task.managerAcceptedById = req.user._id;
      }
    } else {
      return res.status(400).json({ success: false, message: 'Unknown action' });
    }

    task.triagedAt = now;
    task.triagedByName = me;
    appendAudit(task, req, 'request_triaged', { from: before, to: { action, intakeStatus: task.intakeStatus, assignedTo: task.assignedTo, project: task.project }, note: task.declineReason || '' });
    await task.save();
    if (task.intakeStatus === 'accepted' && task.assignedTo?.length) void safeNotify(notifyOnTaskAssignment, task, req);

    const obj = task.toObject();
    obj.comments = filterTaskCommentsForUser(obj, req.user);
    res.json({ success: true, data: obj });
  } catch (error) {
    console.error('triageRequest error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ── Daily stand-up ──────────────────────────────────────────

// GET /api/it/standups?date=YYYY-MM-DD — leads see everyone, members see their own.
const listStandups = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : todayInAddis();
    const filter = { date };
    if (!isLead(req.user.role)) filter.userName = getUserDisplayName(req.user);
    const list = await ITStandup.find(filter).sort({ updatedAt: -1 }).lean();
    res.json({ success: true, data: { date, today: todayInAddis(), standups: list } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// PUT /api/it/standups { yesterday, today, blockers, doneTaskIds, todayTaskIds } — own check-in for today.
const saveStandup = async (req, res) => {
  if (!requireUser(req, res)) return;
  if (!isItMember(req.user.role)) return res.status(403).json({ success: false, message: 'Stand-ups are for the IT team.' });
  try {
    const userName = getUserDisplayName(req.user);
    const date = todayInAddis();
    const clean = (v) => String(v || '').trim().slice(0, 2000);
    const ids = (v) => (Array.isArray(v) ? v.filter((x) => /^[a-f0-9]{24}$/i.test(String(x))).slice(0, 30) : []);
    const doc = await ITStandup.findOneAndUpdate(
      { userName, date },
      {
        user: req.user._id,
        userName,
        date,
        yesterday: clean(req.body?.yesterday),
        today: clean(req.body?.today),
        blockers: clean(req.body?.blockers),
        doneTaskIds: ids(req.body?.doneTaskIds),
        todayTaskIds: ids(req.body?.todayTaskIds),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    res.json({ success: true, data: doc });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  createRequest,
  myRequests,
  triageRequest,
  listStandups,
  saveStandup,
  _todayInAddis: todayInAddis,
  SLA_HOURS,
};
