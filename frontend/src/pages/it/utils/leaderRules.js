// What the Team Leader may do with a task, for the buttons on the screens. The server decides
// (backend/services/itLeaderRules.js); backend/tests/itLeaderRules.test.js keeps the two the same.
export const LEADER_DEFAULTS = {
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
};

const lower = (v) => String(v || '').trim().toLowerCase();
const idOf = (v) => String(v?._id || v || '');
const isManagerRole = (role) => ['admin', 'itmanager', 'itadmin'].includes(lower(role).replace(/[^a-z0-9]/g, ''));
const aliasesOf = (user = {}) => [user._id, user.id, user.email, user.username, user.fullName, user.name].filter(Boolean).map(lower);
const sameNames = (a = [], b = []) => [...a].map(lower).sort().join('|') === [...b].map(lower).sort().join('|');

export const workersOf = (task) => ((task.assignedTo || []).length ? [...task.assignedTo] : [task.taskLeader].filter(Boolean)).map(lower);

const namesFromManager = (task) => {
  const entry = [...(task.auditLog || [])].reverse().find((a) => isManagerRole(a.actorRole)
    && Array.isArray(a.to?.assignedTo) && a.to.assignedTo.length
    && (a.action === 'task_created' || !sameNames(a.from?.assignedTo, a.to.assignedTo)));
  return entry ? [...entry.to.assignedTo].map(lower) : null;
};

export const leaderTaskRights = (task, leader, privileges, managerIds = []) => {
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
