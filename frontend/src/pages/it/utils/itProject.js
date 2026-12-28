import { getWorkflowMeta, getTaskTitle } from './itWorkflow';

export { getTaskTitle };

export const KANBAN_COLUMNS = [
  { key: 'todo', label: 'To Do', workflow: 'assigned', match: ['pending', 'assigned', 'rejected'], color: 'gray' },
  { key: 'in_progress', label: 'In Progress', workflow: 'in_progress', match: ['in_progress'], color: 'blue' },
  { key: 'review', label: 'In Review', workflow: 'submitted', match: ['submitted'], color: 'purple' },
  { key: 'done', label: 'Done', workflow: 'completed', match: ['approved', 'completed'], color: 'green' },
];

export const getColumnForTask = (task = {}) => {
  const workflow = getWorkflowMeta(task.workflowStatus, task.status).value;
  const column = KANBAN_COLUMNS.find((col) => col.match.includes(workflow));
  return column ? column.key : 'todo';
};

export const isCompletedTask = (task = {}) => task.status === 'done' || ['completed', 'approved'].includes(task.workflowStatus);
export const isActiveTask = (task = {}) => task.status === 'ongoing' || ['assigned', 'in_progress', 'submitted'].includes(task.workflowStatus);

export const isSideTask = (task = {}) => task.taskKind === 'quick';
export const isProjectTask = (task = {}) => !isSideTask(task);

const normalizeKey = (value) => String(value || '').trim().toLowerCase();

export const displayNameForUser = (user = {}) => (
  user.fullName || user.name || user.username || user.email || ''
);

export const buildUserLookup = (users = []) => {
  const lookup = new Map();
  users.forEach((user) => {
    const display = displayNameForUser(user);
    [user._id, user.id, user.email, user.username, user.fullName, user.name]
      .filter(Boolean)
      .forEach((alias) => lookup.set(normalizeKey(alias), { display, user }));
  });
  return lookup;
};

export const isItTeamMember = (user = {}) => {
  const role = normalizeKey(user.role || user.displayRole);
  const department = normalizeKey(user.department);
  const jobTitle = normalizeKey(user.jobTitle);
  // IT roles all start with "it" (IT Manager, IT Team Leader, IT Officer…);
  // otherwise only an exact IT department counts, not any word containing "it".
  return role.startsWith('it') || department === 'it' || department.startsWith('it ') || department.includes('information tech')
    || jobTitle === 'it' || jobTitle.startsWith('it ');
};

// Only active (non-resigned) people are managed and offered as assignees.
// User.status defaults to 'inactive' in the schema, so require 'active'.
export const isActiveTeamMember = (user = {}) => (
  isItTeamMember(user) && user.status === 'active' && !user.resignedAt
);

// True when the person is assigned to (or leads) any real project issue —
// used to keep inactive people visible only where their history matters.
export const hasProjectParticipation = (user = {}, tasks = []) => {
  const aliases = [user.fullName, user.name, user.username, user.email, user._id]
    .filter(Boolean).map((v) => String(v).trim().toLowerCase());
  return tasks.some((t) => {
    if (t.taskKind === 'quick' || !t.project) return false;
    const people = [...(t.assignedTo || []), t.taskLeader].filter(Boolean).map((v) => String(v).trim().toLowerCase());
    return people.some((p) => aliases.includes(p));
  });
};

export const getAssigneeNames = (task = {}, lookup) => {
  const raw = Array.isArray(task.assignedTo) ? task.assignedTo : [];
  const names = raw.map((value) => lookup.get(normalizeKey(value))?.display || String(value || '').trim()).filter(Boolean);
  if (names.length === 0 && task.taskLeader) {
    return [task.taskLeader];
  }
  return names;
};

export const initialsFor = (name = '') => (
  String(name || '').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?'
);

export const isDueSoon = (task = {}, days = 3) => {
  if (!task?.endDate || isCompletedTask(task)) return false;
  const due = new Date(task.endDate).getTime();
  const now = Date.now();
  return due >= now && due - now <= days * 24 * 60 * 60 * 1000;
};

export const isOverdue = (task = {}) => {
  if (!task?.endDate || isCompletedTask(task)) return false;
  return new Date(task.endDate).getTime() < Date.now();
};

// Real last-7-day counts (no fabricated numbers) for sparklines.
export const buildDailySeries = (dates = []) => {
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - i);
    days.push(day.getTime());
  }
  const counts = days.map(() => 0);
  dates.filter(Boolean).forEach((value) => {
    const time = new Date(value).getTime();
    if (Number.isNaN(time)) return;
    const dayStart = new Date(time);
    dayStart.setHours(0, 0, 0, 0);
    const idx = days.indexOf(dayStart.getTime());
    if (idx >= 0) counts[idx] += 1;
  });
  return counts.map((value) => ({ value }));
};

export const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export const PRIORITY_META = {
  urgent: { label: 'Urgent', color: 'red', rank: 4 },
  high: { label: 'High', color: 'orange', rank: 3 },
  normal: { label: 'Normal', color: 'blue', rank: 2 },
  low: { label: 'Low', color: 'gray', rank: 1 },
};

export const getDaysRemaining = (endDate) => {
  if (!endDate) return null;
  const end = new Date(endDate);
  if (Number.isNaN(end.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  return Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

export const getProjectTaskStats = (project = {}, tasks = []) => {
  const projectTasks = tasks.filter((t) => {
    if (isSideTask(t)) return false;
    const pid = t.project?._id || t.project;
    return String(pid || '') === String(project._id);
  });
  const total = projectTasks.length || project.taskCount || 0;
  const completed = projectTasks.length
    ? projectTasks.filter(isCompletedTask).length
    : (project.completedCount || 0);
  const inProgress = projectTasks.filter((t) => getColumnForTask(t) === 'in_progress').length;
  const overdue = projectTasks.filter(isOverdue).length;
  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return { total, completed, inProgress, overdue, completionPct };
};

export const getProjectHealth = (project = {}, stats = {}) => {
  if (project.status === 'completed') {
    return { label: 'Completed', color: 'green' };
  }
  if (project.status === 'archived') {
    return { label: 'Archived', color: 'purple' };
  }
  const daysLeft = getDaysRemaining(project.endDate);
  if ((stats.overdue || 0) > 0 || (daysLeft !== null && daysLeft < 0 && project.status === 'active')) {
    return { label: 'At Risk', color: 'red' };
  }
  if (daysLeft !== null && daysLeft <= 5 && (stats.completionPct || 0) < 80) {
    return { label: 'Due Soon', color: 'orange' };
  }
  if (project.status === 'planning') {
    return { label: 'Planning', color: 'gray' };
  }
  return { label: 'On Track', color: 'teal' };
};
