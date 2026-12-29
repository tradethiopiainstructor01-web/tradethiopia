// One-time "fresh start" for the IT workspace (IT Manager only).
// Clears IT's own projects, sprints, tasks, reviews, awards, standups and reports.
// Never touches other departments: requests sent to IT, customer-service tickets,
// external client jobs, offboarding/checklist tasks about a person, and anything
// created by someone outside IT all stay. Team members, profiles, GitHub usernames,
// the GitHub connection, recurring duties and templates are not touched either.
// Flow: preview (counts) → backup (download JSON) → run with confirm: 'RESET'.
const Project = require('../models/Project');
const Sprint = require('../models/Sprint');
const ITTask = require('../models/ITTask');
const ITReview = require('../models/ITReview');
const ITAward = require('../models/ITAward');
const ITStandup = require('../models/ITStandup');
const ITReport = require('../models/ITReport');
const Notification = require('../models/Notification');
const User = require('../models/user.model');
const AuditLog = require('../models/AuditLog');
const { normalizeRole, isItManagerRole } = require('../services/itRoles');

const IT_ROLES = new Set(['admin', 'itmanager', 'itadmin', 'it', 'itstaff', 'itteamleader', 'itleader', 'itofficer']);
const filled = { $nin: ['', null] };

// A task that belongs (also) to another department. Missing fields never match.
const keepConditions = (nonItUserIds) => [
  { intakeStatus: filled },
  { requestSource: filled },
  { requestedBy: filled },
  { requestedDepartment: filled },
  { category: /support\s*ticket/i },
  { actionType: /support\s*ticket/i },
  { projectType: 'external' },
  { offboardingFor: { $ne: null } },
  { checklistFor: { $ne: null } },
  { createdBy: { $in: nonItUserIds } },
];

const buildPlan = async () => {
  const users = await User.find({}).select('_id role').lean();
  const nonIt = users.filter((u) => !IT_ROLES.has(normalizeRole(u.role))).map((u) => u._id);
  const keep = keepConditions(nonIt);
  const deleteFilter = { $nor: keep };

  const [taskIds, projectIds, keptTotal, keptRequests, keptExternal, keptPeople] = await Promise.all([
    ITTask.find(deleteFilter).distinct('_id'),
    Project.find({}).distinct('_id'),
    ITTask.countDocuments({ $or: keep }),
    ITTask.countDocuments({ $or: keep.slice(0, 6) }),
    ITTask.countDocuments({ projectType: 'external' }),
    ITTask.countDocuments({ $or: [{ offboardingFor: { $ne: null } }, { checklistFor: { $ne: null } }] }),
  ]);
  const [sprints, notifications, reviews, awards, standups, reports, keptInProjects, sideTasks] = await Promise.all([
    Sprint.countDocuments({}),
    Notification.countDocuments({ itTaskId: { $in: taskIds } }),
    ITReview.countDocuments({}),
    ITAward.countDocuments({}),
    ITStandup.countDocuments({}),
    ITReport.countDocuments({}),
    ITTask.countDocuments({ $or: keep, project: { $in: projectIds } }),
    ITTask.countDocuments({ _id: { $in: taskIds }, taskKind: 'quick' }),
  ]);

  return {
    taskIds,
    projectIds,
    counts: {
      projects: projectIds.length,
      sprints,
      tasks: taskIds.length,
      sideTasks,
      notifications,
      reviews,
      awards,
      standups,
      reports,
    },
    kept: {
      total: keptTotal,
      requestsAndTickets: keptRequests,
      externalJobs: keptExternal,
      offboardingAndChecklists: keptPeople,
      unlinkedFromProjects: keptInProjects,
    },
  };
};

const managerOnly = (req, res) => {
  if (req.user && isItManagerRole(req.user.role)) return true;
  res.status(403).json({ success: false, message: 'Only the IT Manager can use Fresh start.' });
  return false;
};

// GET /api/it/fresh-start
const preview = async (req, res) => {
  if (!managerOnly(req, res)) return;
  try {
    const plan = await buildPlan();
    res.json({ success: true, data: { counts: plan.counts, kept: plan.kept } });
  } catch (error) {
    console.error('fresh-start preview', error);
    res.status(500).json({ success: false, message: 'Could not count the IT data.' });
  }
};

// GET /api/it/fresh-start/backup — everything that would be deleted, as one JSON file.
const backup = async (req, res) => {
  if (!managerOnly(req, res)) return;
  try {
    const plan = await buildPlan();
    const [projects, sprints, tasks, notifications, reviews, awards, standups, reports] = await Promise.all([
      Project.find({}).lean(),
      Sprint.find({}).lean(),
      ITTask.find({ _id: { $in: plan.taskIds } }).lean(),
      Notification.find({ itTaskId: { $in: plan.taskIds } }).lean(),
      ITReview.find({}).lean(),
      ITAward.find({}).lean(),
      ITStandup.find({}).lean(),
      ITReport.find({}).lean(),
    ]);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="it-workspace-backup-${stamp}.json"`);
    res.json({
      kind: 'it-workspace-backup',
      generatedAt: new Date().toISOString(),
      generatedBy: req.user.fullName || req.user.username || String(req.user._id),
      counts: plan.counts,
      note: 'Project secrets (Env & Deps) are stored encrypted inside each project and stay encrypted here.',
      data: { projects, sprints, tasks, notifications, reviews, awards, standups, reports },
    });
  } catch (error) {
    console.error('fresh-start backup', error);
    res.status(500).json({ success: false, message: 'Could not build the backup.' });
  }
};

// POST /api/it/fresh-start { confirm: 'RESET', expect: { tasks, projects } }
const run = async (req, res) => {
  if (!managerOnly(req, res)) return;
  if (req.body?.confirm !== 'RESET') {
    return res.status(400).json({ success: false, message: 'Type RESET to confirm.' });
  }
  try {
    const plan = await buildPlan();
    const expect = req.body?.expect || {};
    // The data changed since the preview: show the new numbers before deleting anything.
    if (expect.tasks !== plan.counts.tasks || expect.projects !== plan.counts.projects) {
      return res.status(409).json({ success: false, message: 'The IT data changed since you looked. Check the new numbers and download a new backup.', data: { counts: plan.counts, kept: plan.kept } });
    }
    const result = {};
    result.notifications = (await Notification.deleteMany({ itTaskId: { $in: plan.taskIds } })).deletedCount;
    result.tasks = (await ITTask.deleteMany({ _id: { $in: plan.taskIds } })).deletedCount;
    // Requests that had been planned into a project stay, without the project.
    result.unlinked = (await ITTask.updateMany({ project: { $in: plan.projectIds } }, { $set: { project: null, sprint: null } })).modifiedCount;
    result.sprints = (await Sprint.deleteMany({})).deletedCount;
    result.projects = (await Project.deleteMany({ _id: { $in: plan.projectIds } })).deletedCount;
    result.reviews = (await ITReview.deleteMany({})).deletedCount;
    result.awards = (await ITAward.deleteMany({})).deletedCount;
    result.standups = (await ITStandup.deleteMany({})).deletedCount;
    result.reports = (await ITReport.deleteMany({})).deletedCount;

    await AuditLog.create({
      actor: req.user._id,
      action: 'it_fresh_start',
      entityType: 'ITWorkspace',
      after: result,
      reason: 'IT workspace fresh start by the IT Manager',
      ip: req.ip || '',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    }).catch((e) => console.error('fresh-start audit', e.message));

    res.json({ success: true, data: { result, kept: plan.kept } });
  } catch (error) {
    console.error('fresh-start run', error);
    res.status(500).json({ success: false, message: 'Fresh start stopped part-way. Nothing else was deleted; your backup file has everything.' });
  }
};

module.exports = { preview, backup, run, keepConditions, IT_ROLES };
