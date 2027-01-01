const { leaderCan } = require('../services/itLeaderRules');
const { DONE_FILTER, isDoneTask } = require('../services/itStatus');
const Project = require('../models/Project');
const Sprint = require('../models/Sprint');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const { emitNotification } = require('./it.controller')._helpers;
const { generateUniqueKey, ensureProjectKey, backfillIssueKeys } = require('../services/itIssueKeys');
const { syncRepoAccess } = require('../services/itProjectTeam');
const { settleProjectPeople } = require('../services/itProjectPeople');
const { visibleProjectIds } = require('../services/itProjectAccess');

const personName = (u = {}) => u.fullName || u.name || u.username || u.email || '';

// Turn requested user ids into { user, name } members. A Team Leader cannot add the
// IT Manager, and keeps any Manager already on the team (he cannot see them).
const resolveMembers = async (req, userIds = [], previous = []) => {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(String).filter((id) => /^[a-f\d]{24}$/i.test(id)))];
  const users = ids.length ? await User.find({ _id: { $in: ids } }).select('fullName name username email role status').lean() : [];
  const leader = !isItManagerRole(req.user?.role);
  const prevByUser = new Map(previous.filter((m) => m.user).map((m) => [String(m.user), m]));
  const members = users
    .filter((u) => !(leader && isItManagerRole(u.role)))
    .map((u) => prevByUser.get(String(u._id)) || { user: u._id, name: personName(u), addedByName: personName(req.user), addedAt: new Date() });
  if (leader && previous.length) {
    const managerIds = previous.filter((m) => m.user).map((m) => m.user);
    const managers = managerIds.length ? await User.find({ _id: { $in: managerIds } }).select('role').lean() : [];
    const keep = new Set(managers.filter((u) => isItManagerRole(u.role)).map((u) => String(u._id)));
    previous.filter((m) => keep.has(String(m.user)) && !members.some((x) => String(x.user) === String(m.user))).forEach((m) => members.push(m));
  }
  return members;
};

// Finished, by the one IT status rule.
const pointsOf = (task = {}) => Number(task.storyPoints) || 0;
const clampWip = (value) => Math.max(0, Math.min(99, Number(value) || 0));

const normalizeRole = (role = '') => role.toString().trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const isItManagerRole = (role) => ['admin', 'itmanager', 'itadmin'].includes(normalizeRole(role));

const isItLeadRole = (role) => isItManagerRole(role) || ['itteamleader', 'itleader'].includes(normalizeRole(role));
// The IT Manager, or the Team Leader. With a privilege name, the Team Leader only when the IT Manager allows it.
const requireLead = async (req, res, privilege) => {
  if (!isItLeadRole(req.user?.role)) {
    res.status(403).json({ success: false, message: 'Only the IT Manager or Team Leader can do this.' });
    return false;
  }
  if (privilege && !(await leaderCan(req.user, privilege))) {
    res.status(403).json({ success: false, message: 'The IT Manager has not given you this privilege.' });
    return false;
  }
  return true;
};

const requireManager = (req, res) => {
  if (!isItManagerRole(req.user?.role)) {
    res.status(403).json({ success: false, message: 'Only an IT Manager can do this.' });
    return false;
  }
  return true;
};

const getProjects = async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Login required' });
    // IT Officers only see the projects they were delegated to.
    const allowed = await visibleProjectIds(req.user);
    const filter = allowed ? { _id: { $in: [...allowed] } } : {};
    // Never send vault values, access logs or guideline history with the list.
    const projects = await Project.find(filter).select('-envVars -envAccessLog -guidelines.history').sort({ createdAt: -1 }).lean();
    const withCounts = await Promise.all(projects.map(async (project) => {
      const key = await ensureProjectKey(project);
      await backfillIssueKeys(project);
      const [sprintCount, taskCount, completedCount, activeSprint] = await Promise.all([
        Sprint.countDocuments({ project: project._id }),
        ITTask.countDocuments({ project: project._id }),
        ITTask.countDocuments({ project: project._id, ...DONE_FILTER }),
        Sprint.findOne({ project: project._id, status: 'active' }).select('name endDate').lean(),
      ]);
      return { ...project, key, sprintCount, taskCount, completedCount, activeSprint };
    }));
    res.json({ success: true, data: withCounts });
  } catch (error) {
    console.error('getProjects error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const WORK_CATEGORIES = Project.schema.path('workCategory').enumValues;
const cleanCategory = (value) => (WORK_CATEGORIES.includes(value) ? value : '');

const createProject = async (req, res) => {
  if (!(await requireLead(req, res, 'createProjects'))) return;
  try {
    const { name, description, startDate, endDate, status, key, lead, color, wipLimits, workCategory, memberIds } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Project name is required' });
    }
    const uniqueKey = key && String(key).trim()
      ? await generateUniqueKey(key, null, { explicit: true })
      : await generateUniqueKey(name);
    const project = await Project.create({
      name: name.trim(),
      key: uniqueKey,
      lead: lead || '',
      workCategory: cleanCategory(workCategory),
      color: color || '#2d6a4f',
      wipLimits: {
        in_progress: clampWip(wipLimits?.in_progress),
        review: clampWip(wipLimits?.review),
      },
      description: description || '',
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      status: status || 'planning',
      members: await resolveMembers(req, memberIds),
      createdBy: req.user?._id,
    });
    // The lead is linked to their account and put on the team.
    const leadAdded = await settleProjectPeople(project);
    await project.save();
    if (leadAdded.length && project.repo?.fullName) syncRepoAccess(project, { add: leadAdded }).catch(() => {});
    res.status(201).json({ success: true, data: project });
  } catch (error) {
    console.error('createProject error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateProject = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const { name, description, startDate, endDate, status, lead, color, wipLimits, workCategory } = req.body;
    if (name !== undefined) project.name = String(name).trim();
    if (workCategory !== undefined) project.workCategory = cleanCategory(workCategory);
    if (lead !== undefined) {
      project.lead = lead || '';
      project.leadUser = null;
      const leadAdded = await settleProjectPeople(project);
      if (leadAdded.length && project.repo?.fullName) syncRepoAccess(project, { add: leadAdded }).catch(() => {});
    }
    if (color !== undefined) project.color = color || '#2d6a4f';
    if (wipLimits !== undefined) {
      project.wipLimits = {
        in_progress: clampWip(wipLimits?.in_progress),
        review: clampWip(wipLimits?.review),
      };
    }
    if (description !== undefined) project.description = description;
    if (startDate !== undefined) project.startDate = startDate || undefined;
    if (endDate !== undefined) project.endDate = endDate || undefined;
    if (status !== undefined) project.status = status;
    await project.save();
    const safe = project.toObject();
    delete safe.envVars;
    delete safe.envAccessLog;
    if (safe.guidelines) delete safe.guidelines.history;
    res.json({ success: true, data: safe });
  } catch (error) {
    console.error('updateProject error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteProject = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    await Sprint.deleteMany({ project: project._id });
    await ITTask.updateMany({ project: project._id }, { $set: { project: null, sprint: null } });
    await Project.findByIdAndDelete(project._id);

    res.json({ success: true, message: 'Project deleted' });
  } catch (error) {
    console.error('deleteProject error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getSprints = async (req, res) => {
  try {
    const sprints = await Sprint.find({ project: req.params.id }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: sprints });
  } catch (error) {
    console.error('getSprints error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const createSprint = async (req, res) => {
  if (!(await requireLead(req, res, 'runSprints'))) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    const { name, goal, startDate, endDate, status } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Sprint name is required' });
    }
    const sprint = await Sprint.create({
      project: project._id,
      name: name.trim(),
      goal: goal || '',
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      status: status || 'planned',
      createdBy: req.user?._id,
    });
    res.status(201).json({ success: true, data: sprint });
  } catch (error) {
    console.error('createSprint error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateSprint = async (req, res) => {
  if (!(await requireLead(req, res, 'runSprints'))) return;
  try {
    const sprint = await Sprint.findById(req.params.sprintId);
    if (!sprint) return res.status(404).json({ success: false, message: 'Sprint not found' });
    const { name, goal, startDate, endDate, status, starred } = req.body;
    if (starred !== undefined) sprint.starred = Boolean(starred);
    if (name !== undefined) sprint.name = String(name).trim();
    if (goal !== undefined) sprint.goal = goal;
    if (startDate !== undefined) sprint.startDate = startDate || undefined;
    if (endDate !== undefined) sprint.endDate = endDate || undefined;
    if (status !== undefined) sprint.status = status;
    await sprint.save();
    res.json({ success: true, data: sprint });
  } catch (error) {
    console.error('updateSprint error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteSprint = async (req, res) => {
  if (!requireManager(req, res)) return;
  try {
    const sprint = await Sprint.findById(req.params.sprintId);
    if (!sprint) return res.status(404).json({ success: false, message: 'Sprint not found' });

    await ITTask.updateMany({ sprint: sprint._id }, { $set: { sprint: null } });
    await Sprint.findByIdAndDelete(sprint._id);

    res.json({ success: true, message: 'Sprint deleted' });
  } catch (error) {
    console.error('deleteSprint error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Start a sprint: only one active sprint per project (as in Jira). Takes a
// snapshot of the committed scope for the velocity chart.
const startSprint = async (req, res) => {
  if (!(await requireLead(req, res, 'runSprints'))) return;
  try {
    const sprint = await Sprint.findById(req.params.sprintId);
    if (!sprint) return res.status(404).json({ success: false, message: 'Sprint not found' });
    if (sprint.status !== 'planned') {
      return res.status(400).json({ success: false, message: 'Only a planned sprint can be started.' });
    }
    const alreadyActive = await Sprint.findOne({ project: sprint.project, status: 'active', _id: { $ne: sprint._id } }).lean();
    if (alreadyActive) {
      return res.status(400).json({ success: false, message: `"${alreadyActive.name}" is still active. Complete it before starting another sprint.` });
    }

    const sprintTasks = await ITTask.find({ sprint: sprint._id }).select('storyPoints status workflowStatus').lean();
    if (sprintTasks.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one issue to the sprint before starting it.' });
    }

    const { startDate, endDate, goal } = req.body || {};
    const start = startDate ? new Date(startDate) : (sprint.startDate || new Date());
    const end = endDate ? new Date(endDate) : (sprint.endDate || new Date(start.getTime() + 14 * 24 * 60 * 60 * 1000));
    if (end < start) {
      return res.status(400).json({ success: false, message: 'Sprint end date must be after its start date.' });
    }

    sprint.status = 'active';
    sprint.startDate = start;
    sprint.endDate = end;
    if (goal !== undefined) sprint.goal = goal;
    sprint.startedAt = new Date();
    sprint.committedCount = sprintTasks.length;
    sprint.committedPoints = sprintTasks.reduce((sum, t) => sum + pointsOf(t), 0);
    await sprint.save();

    await Project.updateOne({ _id: sprint.project, status: 'planning' }, { $set: { status: 'active' } });

    res.json({ success: true, data: sprint });
  } catch (error) {
    console.error('startSprint error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Complete a sprint: record what was finished, move unfinished issues to the
// backlog or to another (planned/active) sprint of the same project.
const completeSprint = async (req, res) => {
  if (!(await requireLead(req, res, 'runSprints'))) return;
  try {
    const sprint = await Sprint.findById(req.params.sprintId);
    if (!sprint) return res.status(404).json({ success: false, message: 'Sprint not found' });
    if (sprint.status === 'completed') {
      return res.status(400).json({ success: false, message: 'This sprint is already completed.' });
    }

    const moveTo = req.body?.moveTo || 'backlog';
    let targetSprintId = null;
    let targetEnd = null;
    if (moveTo !== 'backlog') {
      const target = await Sprint.findOne({ _id: moveTo, project: sprint.project, status: { $ne: 'completed' } }).lean();
      if (!target || String(target._id) === String(sprint._id)) {
        return res.status(400).json({ success: false, message: 'Choose a planned sprint of this project, or the backlog.' });
      }
      targetSprintId = target._id;
      targetEnd = target.endDate || null;
    }

    const sprintTasks = await ITTask.find({ sprint: sprint._id }).select('storyPoints status workflowStatus').lean();
    const done = sprintTasks.filter(isDoneTask);
    const notDone = sprintTasks.filter((t) => !isDoneTask(t));

    if (notDone.length) {
      await ITTask.updateMany(
        { _id: { $in: notDone.map((t) => t._id) } },
        { $set: { sprint: targetSprintId } },
      );
      // Due dates that only came from the old sprint's end follow the work to its new place.
      await ITTask.updateMany(
        { _id: { $in: notDone.map((t) => t._id) }, dueDefaulted: true },
        targetEnd ? { $set: { endDate: targetEnd } } : { $unset: { endDate: 1 }, $set: { dueDefaulted: false } },
      );
    }

    sprint.status = 'completed';
    sprint.completedAt = new Date();
    sprint.completedCount = done.length;
    sprint.completedPoints = done.reduce((sum, t) => sum + pointsOf(t), 0);
    sprint.carriedOverCount = notDone.length;
    sprint.completedIssueIds = done.map((t) => t._id);
    if (!sprint.startedAt) {
      sprint.startedAt = sprint.startDate || sprint.createdAt;
      sprint.committedCount = sprintTasks.length;
      sprint.committedPoints = sprintTasks.reduce((sum, t) => sum + pointsOf(t), 0);
    }
    await sprint.save();

    res.json({ success: true, data: sprint, moved: notDone.length });
  } catch (error) {
    console.error('completeSprint error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Persist a manual order (backlog / sprint ranking). Body: { orderedIds: [] }
const rankTasks = async (req, res) => {
  if (!req.user) return res.status(401).json({ success: false, message: 'Login required' });
  try {
    const { orderedIds } = req.body || {};
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ success: false, message: 'orderedIds is required' });
    }
    const ops = orderedIds.slice(0, 1000).map((id, index) => ({
      updateOne: {
        filter: { _id: id, project: req.params.id },
        update: { $set: { rank: (index + 1) * 1000 } },
      },
    }));
    await ITTask.bulkWrite(ops);
    res.json({ success: true });
  } catch (error) {
    console.error('rankTasks error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Team Leader asks the IT Manager to delete a project.
const requestProjectDelete = async (req, res) => {
  if (!(await requireLead(req, res))) return;
  try {
    if (isItManagerRole(req.user.role)) return res.status(400).json({ success: false, message: 'As IT Manager you can delete the project directly.' });
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const byName = req.user.fullName || req.user.username || req.user.email || 'Team Leader';
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (!reason) return res.status(400).json({ success: false, message: 'Say why the project should be deleted.' });
    project.deleteRequest = { byId: req.user._id, byName, reason, at: new Date() };
    await project.save();
    void (async () => {
      try {
        const managers = await User.find({ role: { $regex: /^(it ?manager|it ?admin)$/i }, status: 'active' }).select('_id').lean();
        if (!managers.length) return;
        const created = await Notification.insertMany(managers.map((u) => ({
          user: u._id,
          text: `${byName} asked to delete the project "${project.name}": ${reason}`,
          type: 'it_project_delete_request',
          category: 'it',
          link: `/it?tab=projects&projectId=${project._id}`,
        })));
        created.forEach(emitNotification);
      } catch (e) { console.error('delete-request notify failed', e.message); }
    })();
    res.json({ success: true, data: { deleteRequest: project.deleteRequest } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// The IT Manager declines the request, or the person who asked withdraws it.
const cancelProjectDelete = async (req, res) => {
  if (!(await requireLead(req, res))) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const request = project.deleteRequest || {};
    const isManager = isItManagerRole(req.user.role);
    if (!request.at) return res.json({ success: true });
    if (!isManager && String(request.byId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the IT Manager or the person who asked can cancel this.' });
    }
    project.deleteRequest = undefined;
    await project.save();
    if (isManager && request.byId) {
      void Notification.create({
        user: request.byId,
        text: `The IT Manager kept the project "${project.name}"${req.body?.note ? `: ${String(req.body.note).slice(0, 300)}` : ' (delete request declined).'}`,
        type: 'it_project_delete_declined',
        category: 'it',
        link: `/it?tab=projects&projectId=${project._id}`,
      }).then(emitNotification).catch(() => {});
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// PUT /:id/members { userIds } — set the project team (IT Manager or Team Leader).
// New members get access to the linked GitHub repository; removed members lose it.
const setProjectMembers = async (req, res) => {
  if (!(await requireLead(req, res, 'manageProjectTeam'))) return;
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const previous = (project.members || []).map((m) => (m.toObject ? m.toObject() : m));
    const members = await resolveMembers(req, req.body?.userIds, previous);
    const key = (m) => String(m.user || m.name);
    const before = new Set(previous.map(key));
    const after = new Set(members.map(key));
    const added = members.filter((m) => !before.has(key(m)));
    const removed = previous.filter((m) => !after.has(key(m)));
    project.members = members;
    await project.save();
    const github = project.repo?.fullName
      ? await syncRepoAccess(project, { add: added, remove: removed }).catch((e) => [{ status: 'failed', message: e.message }])
      : [];
    res.json({ success: true, data: { members: project.members, added: added.length, removed: removed.length, repo: project.repo?.fullName || '', github } });
  } catch (error) {
    console.error('setProjectMembers error', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  setProjectMembers,
  requestProjectDelete,
  cancelProjectDelete,
  getProjects,
  createProject,
  updateProject,
  deleteProject,
  getSprints,
  createSprint,
  updateSprint,
  deleteSprint,
  startSprint,
  completeSprint,
  rankTasks,
};
