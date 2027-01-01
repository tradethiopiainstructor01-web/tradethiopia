// One team per project.
//
// The people picked with "Manage team" are the project's team. Anyone given an issue
// in the project, and the project lead, are added to it automatically, so the team,
// the issue assignees and the lead always name the same real, active people.

const Project = require('../models/Project');
const User = require('../models/user.model');
const { normalizeRole } = require('./itRoles');

const IT_ROLES = ['it', 'itstaff', 'itofficer', 'itteamleader', 'itleader', 'itmanager', 'itadmin'];
const isItPerson = (u) => IT_ROLES.includes(normalizeRole(u?.role));
const personName = (u = {}) => u.fullName || u.name || u.username || u.email || '';
const key = (v) => String(v || '').trim().toLowerCase();

const activeItPeople = async () => (await User.find({ status: 'active', resignedAt: null })
  .select('fullName name username email role').lean()).filter(isItPerson);

// Finds the person an assignee value means: an id, or any of their names.
const lookupFrom = (users) => {
  const map = new Map();
  users.forEach((u) => [u._id, u.fullName, u.name, u.username, u.email].filter(Boolean).forEach((a) => {
    if (!map.has(key(a))) map.set(key(a), u);
  }));
  return (value) => (value ? map.get(key(value)) || null : null);
};

// The active IT people named on an issue (assignees and task leader), once each.
const peopleOnTask = (task, find) => {
  const seen = new Map();
  [...(task.assignedTo || []), task.taskLeader].map(find).filter(Boolean).forEach((u) => seen.set(String(u._id), u));
  return [...seen.values()];
};

// Adds missing people to the team. Returns the members added (not saved).
const addMembers = (project, people, addedByName) => {
  const have = new Set((project.members || []).map((m) => String(m.user)));
  const added = people.filter((u) => !have.has(String(u._id)))
    .map((u) => ({ user: u._id, name: personName(u), addedByName, addedAt: new Date() }));
  added.forEach((m) => project.members.push(m));
  return added;
};

// The lead is a real person: linked by account, shown by their current name, and on the team.
const settleLead = (project, find) => {
  const person = find(project.leadUser) || find(project.lead);
  if (!person) {
    // A linked lead who left no longer leads; an old typed name stays until someone picks a lead.
    if (project.leadUser) project.lead = '';
    project.leadUser = null;
    return null;
  }
  project.leadUser = person._id;
  project.lead = personName(person);
  return person;
};

const grantRepo = (project, added) => {
  if (!added.length || !project.repo?.fullName) return;
  require('./itProjectTeam').syncRepoAccess(project, { add: added })
    .catch((e) => console.error('Repo access for new project members failed:', e.message));
};

// After an issue is saved: whoever it was given to joins the project team.
const joinTaskPeople = async (task, { people } = {}) => {
  if (!task?.project || task.taskKind === 'quick') return [];
  const project = await Project.findById(task.project);
  if (!project) return [];
  const find = lookupFrom(people || await activeItPeople());
  const added = addMembers(project, peopleOnTask(task, find), 'Given an issue');
  if (!added.length) return [];
  await project.save();
  grantRepo(project, added);
  return added;
};

// When a project is created or its lead changes.
const settleProjectPeople = async (project, { people } = {}) => {
  const find = lookupFrom(people || await activeItPeople());
  const lead = settleLead(project, find);
  return lead ? addMembers(project, [lead], 'Project lead') : [];
};

// Puts right projects saved before this rule: issue assignees and leads join their teams.
const syncAllProjects = async () => {
  const ITTask = require('../models/ITTask');
  const people = await activeItPeople();
  const find = lookupFrom(people);
  const projects = await Project.find({ status: { $ne: 'archived' } });
  let changed = 0;
  for (const project of projects) {
    // eslint-disable-next-line no-await-in-loop
    const tasks = await ITTask.find({ project: project._id, taskKind: { $ne: 'quick' } }).select('assignedTo taskLeader').lean();
    const leadBefore = `${project.lead}|${project.leadUser || ''}`;
    const lead = settleLead(project, find);
    const onIssues = new Map();
    tasks.forEach((t) => peopleOnTask(t, find).forEach((u) => onIssues.set(String(u._id), u)));
    const added = [
      ...(lead ? addMembers(project, [lead], 'Project lead') : []),
      ...addMembers(project, [...onIssues.values()], 'Given an issue'),
    ];
    if (added.length || leadBefore !== `${project.lead}|${project.leadUser || ''}`) {
      // eslint-disable-next-line no-await-in-loop
      await project.save();
      grantRepo(project, added);
      changed += 1;
    }
  }
  return changed;
};

module.exports = {
  isItPerson, lookupFrom, peopleOnTask, addMembers, settleLead, joinTaskPeople, settleProjectPeople, syncAllProjects,
};
