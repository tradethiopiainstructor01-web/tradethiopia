// What the IT Team Leader may do, chosen by the IT Manager, and who signs off which task.
// The task rules are repeated in frontend/src/pages/it/utils/leaderRules.js for the screens;
// tests/itLeaderRules.test.js checks that both give the same answers.
const PortalSetting = require('../models/PortalSetting');
const User = require('../models/user.model');
const { isItManagerRole, isItLeaderRole } = require('./itRoles');

const SETTING_KEY = 'it-leader-privileges';
const KEEP_MS = 30 * 1000;

// true = on until the IT Manager turns it off. What the leader could already do stays on.
const DEFAULTS = Object.freeze({
  createProjects: true,
  manageProjectTeam: true,
  runSprints: true,
  linkRepo: true,
  changeRepo: false,
  createRepo: false,
  manageRepoAccess: false,
  approveTeamWork: true,
  approveSharedWork: true,
  finishOwnTasks: true,
  seeTeamSideTasks: true,
  remindTeam: true,
  manageManagerTasks: false,
});

let kept = null;
let keptAt = 0;
const view = (doc) => ({
  privileges: Object.fromEntries(Object.entries(DEFAULTS).map(([k, on]) => [k, typeof doc?.privileges?.[k] === 'boolean' ? doc.privileges[k] : on])),
  updatedAt: doc?.updatedAt || null,
  updatedByName: doc?.updatedByName || '',
});

const getLeaderPrivileges = async () => {
  if (kept && Date.now() - keptAt < KEEP_MS) return kept;
  kept = view(await PortalSetting.findOne({ key: SETTING_KEY }).lean());
  keptAt = Date.now();
  return kept;
};

const setLeaderPrivileges = async (changes, byName) => {
  const entries = Object.entries(changes && typeof changes === 'object' && !Array.isArray(changes) ? changes : {});
  if (!entries.length || entries.some(([k, v]) => !Object.hasOwn(DEFAULTS, k) || typeof v !== 'boolean')) {
    throw Object.assign(new Error('Choose one of the listed privileges and turn it on or off.'), { status: 400 });
  }
  const doc = await PortalSetting.findOneAndUpdate(
    { key: SETTING_KEY },
    { $set: { ...Object.fromEntries(entries.map(([k, v]) => [`privileges.${k}`, v])), updatedByName: byName || '' } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  kept = view(doc);
  keptAt = Date.now();
  return kept;
};

const forget = () => { kept = null; };

// IT Manager: always. Team Leader: when the IT Manager allows it. Nobody else.
const leaderCan = async (user, key) => {
  if (isItManagerRole(user?.role)) return true;
  if (!isItLeaderRole(user?.role)) return false;
  return (await getLeaderPrivileges()).privileges[key] === true;
};

// ── Task rules ──────────────────────────────────────────────
const lower = (v) => String(v || '').trim().toLowerCase();
const idOf = (v) => String(v?._id || v || '');
const aliasesOf = (user = {}) => [user._id, user.id, user.email, user.username, user.fullName, user.name].filter(Boolean).map(lower);
const sameNames = (a = [], b = []) => [...a].map(lower).sort().join('|') === [...b].map(lower).sort().join('|');

// The people doing the work: the assignees, or the task leader when nobody is assigned.
const workersOf = (task) => ((task.assignedTo || []).length ? [...task.assignedTo] : [task.taskLeader].filter(Boolean)).map(lower);

// Names the IT Manager last put on the task, or null when the manager never chose them.
const namesFromManager = (task) => {
  const entry = [...(task.auditLog || [])].reverse().find((a) => isItManagerRole(a.actorRole)
    && Array.isArray(a.to?.assignedTo) && a.to.assignedTo.length
    && (a.action === 'task_created' || !sameNames(a.from?.assignedTo, a.to.assignedTo)));
  return entry ? [...entry.to.assignedTo].map(lower) : null;
};

/**
 * What a Team Leader may do with one task.
 * signOff: approve, return or finish it. viewOnly: look, comment and remind only.
 * why: 'own' = the IT Manager approves it, 'manager' = the IT Manager gave it to others, 'off' = privilege is off.
 */
const leaderTaskRights = (task, leader, privileges, managerIds = []) => {
  const me = aliasesOf(leader);
  const workers = workersOf(task);
  const involved = workers.some((w) => me.includes(w)) || me.includes(lower(task.taskLeader));
  if (workers.some((w) => me.includes(w))) {
    const given = namesFromManager(task);
    const givenToMeOnly = Boolean(given) && given.every((n) => me.includes(n));
    const alone = workers.every((w) => me.includes(w));
    if (alone || givenToMeOnly) {
      const mine = Boolean(task.recurringDuty) || idOf(task.createdBy) === idOf(leader._id || leader.id);
      const ok = !givenToMeOnly && mine && privileges.finishOwnTasks;
      return { signOff: ok, viewOnly: false, why: ok ? '' : 'own' };
    }
    return { signOff: privileges.approveSharedWork, viewOnly: false, why: privileges.approveSharedWork ? '' : 'own' };
  }
  const fromManager = task.taskKind === 'quick' && workers.length > 0 && managerIds.map(String).includes(idOf(task.createdBy));
  if (fromManager && !involved && !privileges.manageManagerTasks) return { signOff: false, viewOnly: true, why: 'manager' };
  return { signOff: privileges.approveTeamWork, viewOnly: false, why: privileges.approveTeamWork ? '' : 'off' };
};

const WHY = {
  own: 'This is your own task, so the IT Manager approves it. Submit it for review when it is ready.',
  manager: 'The IT Manager gave this task, so you can follow it and send a reminder, but not change it.',
  off: 'The IT Manager signs off the team\'s work at the moment.',
};

let managers = { at: 0, ids: [] };
const getManagerIds = async () => {
  if (Date.now() - managers.at < 60000) return managers.ids;
  const list = await User.find({ role: { $regex: /^(it ?manager|it ?admin|admin)$/i } }).select('_id').lean();
  managers = { at: Date.now(), ids: list.map((u) => String(u._id)) };
  return managers.ids;
};

const rightsFor = async (user, task) => {
  if (!isItLeaderRole(user?.role)) return { signOff: isItManagerRole(user?.role), viewOnly: false, why: '' };
  const [{ privileges }, ids] = await Promise.all([getLeaderPrivileges(), getManagerIds()]);
  return leaderTaskRights(task, user, privileges, ids);
};

// Each returns a message when it is not allowed, or ''.
const signOffError = async (user, task) => {
  const r = await rightsFor(user, task);
  if (r.signOff) return '';
  return WHY[r.why] || 'Submit it for review: the Team Leader or IT Manager approves or returns it.';
};
const viewOnlyError = async (user, task) => ((await rightsFor(user, task)).viewOnly ? WHY.manager : '');
// While the leader's own work waits for the IT Manager, the people on it stay as they are.
const peopleError = async (user, task) => {
  const r = await rightsFor(user, task);
  if (r.viewOnly) return WHY.manager;
  return r.why === 'own' && task.workflowStatus === 'submitted' ? 'This task is waiting for the IT Manager, so the people on it cannot be changed now.' : '';
};

// Side tasks the leader may see: all, or only what involves the leader when "see" is off.
const sideTaskFilter = async (user) => {
  if (await leaderCan(user, 'seeTeamSideTasks')) return () => true;
  const me = aliasesOf(user);
  return (t) => t.taskKind !== 'quick' || !workersOf(t).length || idOf(t.createdBy) === idOf(user._id)
    || [t.taskLeader, ...(t.assignedTo || [])].some((n) => me.includes(lower(n)));
};

// For work finished by GitHub: does this task belong to a Team Leader and need the IT Manager?
let leaders = { at: 0, list: [] };
const waitsForManager = async (task) => {
  if (!workersOf(task).length) return false;
  if (Date.now() - leaders.at > 60000) {
    const list = await User.find({ role: { $regex: /^it ?(team ?)?leader$/i } }).select('fullName username email role').lean();
    leaders = { at: Date.now(), list };
  }
  const workers = workersOf(task);
  const mine = leaders.list.filter((u) => aliasesOf(u).some((a) => workers.includes(a)));
  if (!mine.length) return false;
  const { privileges } = await getLeaderPrivileges();
  return mine.some((u) => leaderTaskRights(task, u, privileges).why === 'own');
};

module.exports = {
  DEFAULTS, getLeaderPrivileges, setLeaderPrivileges, leaderCan, leaderTaskRights, rightsFor,
  signOffError, viewOnlyError, peopleError, sideTaskFilter, waitsForManager, forget,
};
