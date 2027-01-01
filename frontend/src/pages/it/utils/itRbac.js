import { normalizeRole } from '../../../store/user';

const includesAny = (value = '', words = []) => {
  const text = String(value || '').toLowerCase();
  return words.some((word) => text.includes(word));
};

export const IT_ROLE_KEYS = {
  MANAGER: 'it-manager',
  TEAM_LEADER: 'it-team-leader',
  STAFF: 'it-staff',
};

export const getItPersona = (user = {}) => {
  const normalizedRole = normalizeRole(user.role || user.displayRole || '');
  const displayRole = String(user.displayRole || user.role || '');
  const jobTitle = String(user.jobTitle || '');
  const username = String(user.username || '');

  if (
    normalizedRole === 'admin'
    || normalizedRole === 'itmanager'
    || includesAny(displayRole, ['it manager'])
    || includesAny(jobTitle, ['it manager'])
    || includesAny(username, ['it4', 'admin'])
  ) {
    return {
      key: IT_ROLE_KEYS.MANAGER,
      label: 'IT Manager',
      description: 'Full platform visibility, project controls, and user administration.',
      canViewAllTasks: true,
      isManager: true,
      canAssignManagers: true,
      canManageProjects: true,
      canCreateProjects: true,
      canManageProjectTeam: true,
      canRunSprints: true,
      canManageUsers: true,
      canDeleteTasks: true,
      canCreateTasks: true,
      canApproveTasks: true,
      canComment: true,
      canViewTaskActions: true,
      hasExecutiveDashboard: true,
      hasPersonalNotes: true,
    };
  }

  if (
    normalizedRole === 'itteamleader'
    || includesAny(displayRole, ['team leader', 'lead'])
    || includesAny(jobTitle, ['team leader', 'lead'])
  ) {
    return {
      key: IT_ROLE_KEYS.TEAM_LEADER,
      label: 'IT Team Leader',
      description: 'Runs project delivery: sprints, boards, requests, and assigning work to the team.',
      canViewAllTasks: true,
      isManager: false,
      canAssignManagers: false,
      canManageProjects: false,
      // Creates projects and manages their teams; delete still goes through the Manager.
      canCreateProjects: true,
      canManageProjectTeam: true,
      canRunSprints: true,
      canRequestProjectDelete: true,
      canManageUsers: false,
      canDeleteTasks: false,
      canCreateTasks: true,
      canApproveTasks: true,
      canComment: true,
      canViewTaskActions: true,
      hasExecutiveDashboard: false,
      hasPersonalNotes: true,
    };
  }

  return {
    key: IT_ROLE_KEYS.STAFF,
    label: 'IT Officer',
    description: 'Views assigned work, receives task reminders, keeps notes, and tracks personal KPIs.',
    canViewAllTasks: false,
    canManageUsers: false,
    canDeleteTasks: false,
    canCreateTasks: false,
    canApproveTasks: false,
    canComment: true,
    canViewTaskActions: false,
    hasExecutiveDashboard: false,
    hasPersonalNotes: true,
  };
};

// The Team Leader's persona with what the IT Manager turned on or off.
export const withPrivileges = (persona, privileges) => (persona.key !== IT_ROLE_KEYS.TEAM_LEADER ? persona : {
  ...persona,
  canCreateProjects: privileges.createProjects,
  canManageProjectTeam: privileges.manageProjectTeam,
  canRunSprints: privileges.runSprints,
  privileges,
});

export const getUserTaskAliases = (user = {}) => (
  [
    user._id,
    user.id,
    user.email,
    user.username,
    user.fullName,
    user.name,
  ]
    .filter(Boolean)
    .map((item) => String(item).trim().toLowerCase())
);

export const isTaskAssignedToUser = (task = {}, user = {}) => {
  const aliases = getUserTaskAliases(user);
  const leader = String(task.taskLeader || '').trim().toLowerCase();
  return (
    (leader && aliases.includes(leader))
    || (task.assignedTo || []).some((assignee) => aliases.includes(String(assignee).trim().toLowerCase()))
  );
};

/** Is this person one of the task's assignees? Matches name, username, email or id, ignoring case and spaces. */
export const isAssigneeOf = (task = {}, user = {}) => {
  const aliases = getUserTaskAliases(user);
  return (task.assignedTo || []).some((a) => aliases.includes(String(a).trim().toLowerCase()));
};

/** My work: tasks assigned to me, or led by me when nobody is assigned. */
export const isMyTask = (task = {}, user = {}) => {
  if ((task.assignedTo || []).length) return isAssigneeOf(task, user);
  const leader = String(task.taskLeader || '').trim().toLowerCase();
  return Boolean(leader) && getUserTaskAliases(user).includes(leader);
};

export const filterTasksForPersona = (tasks = [], persona, user) => {
  if (persona?.canViewAllTasks) return tasks;
  return tasks.filter((task) => isTaskAssignedToUser(task, user));
};
