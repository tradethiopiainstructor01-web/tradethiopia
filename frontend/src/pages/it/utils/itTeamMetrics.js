import {
  getColumnForTask,
  getTaskTitle,
  isActiveTask,
  isCompletedTask,
  isOverdue,
  isSideTask,
} from './itProject';
import { getResolvedTime } from './itIssue';

export const TIMEFRAMES = [
  { key: 'day', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'year', label: 'This Year' },
  { key: 'all', label: 'All Time' },
];

export const displayName = (user = {}) => (
  user.fullName || user.name || user.username || user.email || ''
);

const normalize = (val) => String(val || '').trim().toLowerCase();

export const getUserAliases = (user = {}) => {
  const set = new Set(
    [user._id, user.id, user.email, user.username, user.fullName, user.name]
      .filter(Boolean)
      .map(normalize),
  );
  return Array.from(set);
};

export const isInTimeframe = (dateValue, timeframe = 'all') => {
  if (timeframe === 'all') return true;
  if (!dateValue) return false;
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return false;

  const now = new Date();
  const start = new Date(now);
  if (timeframe === 'day') {
    start.setHours(0, 0, 0, 0);
  } else if (timeframe === 'week') {
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    start.setDate(diff);
    start.setHours(0, 0, 0, 0);
  } else if (timeframe === 'month') {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
  } else if (timeframe === 'year') {
    start.setMonth(0, 1);
    start.setHours(0, 0, 0, 0);
  }
  return d.getTime() >= start.getTime();
};

export const taskMatchesUser = (task = {}, aliases = []) => {
  const assigned = (task.assignedTo || []).map(normalize);
  const leader = normalize(task.taskLeader);
  return aliases.some((a) => assigned.includes(a) || (leader && leader === a));
};

export const reportMatchesUser = (report = {}, aliases = []) => {
  const personnel = (report.personnelName || []).map(normalize);
  return aliases.some((a) => personnel.includes(a));
};

export const getPerformanceGrade = (score) => {
  if (score >= 85) return { grade: 'A+', label: 'Exceptional', color: 'green' };
  if (score >= 70) return { grade: 'A', label: 'Exceeds', color: 'teal' };
  if (score >= 50) return { grade: 'B', label: 'Meets', color: 'blue' };
  if (score >= 30) return { grade: 'C', label: 'Developing', color: 'orange' };
  return { grade: 'D', label: 'Needs Attention', color: 'red' };
};

export function evaluateTeamMember(user = {}, tasks = [], reports = [], timeframe = 'all') {
  const name = displayName(user);
  const aliases = getUserAliases(user);

  const allOwnedTasks = tasks.filter((t) => taskMatchesUser(t, aliases));
  const scopedTasks = allOwnedTasks.filter((t) => (
    isInTimeframe(isCompletedTask(t) ? (getResolvedTime(t) || t.createdAt) : (t.updatedAt || t.createdAt), timeframe)
  ));

  const completed = scopedTasks.filter(isCompletedTask);
  const active = scopedTasks.filter(isActiveTask);
  const overdue = scopedTasks.filter(isOverdue);

  const completedWithDue = completed.filter((t) => t.endDate);
  const onTimeCompleted = completedWithDue.filter((t) => {
    const doneAt = getResolvedTime(t);
    const due = new Date(t.endDate);
    due.setHours(23, 59, 59, 999);
    return doneAt !== null && !Number.isNaN(due.getTime()) && doneAt <= due.getTime();
  });

  const onTimeRate = completedWithDue.length > 0
    ? Math.round((onTimeCompleted.length / completedWithDue.length) * 100)
    : null;

  const completionRate = scopedTasks.length > 0
    ? Math.round((completed.length / scopedTasks.length) * 100)
    : 0;

  const highPriorityTasks = scopedTasks.filter((t) => ['high', 'urgent'].includes(t.priority));
  const highPriorityDone = highPriorityTasks.filter(isCompletedTask);
  const priorityRate = highPriorityTasks.length > 0
    ? Math.round((highPriorityDone.length / highPriorityTasks.length) * 100)
    : completionRate;

  const scopedReports = reports.filter((r) => (
    reportMatchesUser(r, aliases) && isInTimeframe(r.createdAt || r.date, timeframe)
  ));
  const reportPoints = scopedReports.reduce((sum, r) => sum + (Number(r.points) || 0), 0);

  const ticketRecords = allOwnedTasks.flatMap((t) => (
    (t.ticketRecords || [])
      .filter((rec) => (
        (aliases.includes(normalize(rec.staff)) || aliases.includes(normalize(rec.staffName)))
        && isInTimeframe(rec.completedAt || rec.createdAt || t.updatedAt, timeframe)
      ))
      .map((rec) => ({ ...rec, taskTitle: getTaskTitle(t) }))
  ));
  const approvedTickets = ticketRecords.filter((r) => r.approvalStatus === 'approved');
  const ticketPoints = approvedTickets.reduce((sum, r) => sum + (Number(r.points) || 0), 0);
  const taskPoints = completed.reduce((sum, t) => sum + (Number(t.featureCount) || 1), 0);
  const totalPoints = taskPoints + reportPoints + ticketPoints;

  // Weighted 0–100 Performance Index:
  // 35% Completion Rate, 30% On-Time SLA (defaults to 75 if no due-dated tasks yet & 0 overdue),
  // 20% Output Points (capped at 100 around 15 pts), 15% Priority Execution
  // No due-dated work finished yet → on-time is left out of the score, not guessed.
  const effectiveSla = onTimeRate;
  const outputScore = Math.min(100, Math.round((totalPoints / 15) * 100));
  const scoreParts = [[completionRate, 0.35], [effectiveSla, 0.30], [outputScore, 0.20], [priorityRate, 0.15]]
    .filter(([v]) => v !== null && v !== undefined);
  const weightSum = scoreParts.reduce((s, [, w]) => s + w, 0);
  const rawScore = (scopedTasks.length === 0 && totalPoints === 0) || !weightSum
    ? 0
    : Math.round(scoreParts.reduce((s, [v, w]) => s + v * w, 0) / weightSum);
  const score = Math.max(0, Math.min(100, rawScore));
  const gradeInfo = getPerformanceGrade(score);

  const sideTasksCount = scopedTasks.filter(isSideTask).length;
  const projectTasksCount = scopedTasks.length - sideTasksCount;

  const stageCounts = { todo: 0, in_progress: 0, review: 0, done: 0 };
  scopedTasks.forEach((t) => {
    const col = getColumnForTask(t);
    if (stageCounts[col] !== undefined) stageCounts[col] += 1;
  });

  return {
    user,
    name,
    role: user.jobTitle || user.role || 'IT Member',
    department: user.department || 'IT',
    email: user.email || '',
    status: user.status || 'active',
    joinedAt: user.createdAt,
    scopedTasks,
    allOwnedTasks,
    completed,
    active,
    overdue,
    onTimeRate,
    completionRate,
    priorityRate,
    effectiveSla,
    outputScore,
    totalPoints,
    taskPoints,
    reportPoints,
    ticketPoints,
    scopedReports,
    ticketRecords,
    sideTasksCount,
    projectTasksCount,
    stageCounts,
    total: scopedTasks.length,
    score,
    gradeInfo,
  };
}

export function buildMemberTrendSeries(tasks = [], timeframe = 'month') {
  const now = new Date();
  if (timeframe === 'day' || timeframe === 'week') {
    const buckets = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      buckets.push({
        ts: d.getTime(),
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        assigned: 0,
        completed: 0,
      });
    }
    tasks.forEach((t) => {
      const created = new Date(t.createdAt);
      if (!Number.isNaN(created.getTime())) {
        created.setHours(0, 0, 0, 0);
        const b = buckets.find((x) => x.ts === created.getTime());
        if (b) b.assigned += 1;
      }
      if (isCompletedTask(t)) {
        const done = new Date(getResolvedTime(t) || t.createdAt);
        if (!Number.isNaN(done.getTime())) {
          done.setHours(0, 0, 0, 0);
          const b = buckets.find((x) => x.ts === done.getTime());
          if (b) b.completed += 1;
        }
      }
    });
    return buckets;
  }

  // Monthly buckets for month / year / all (last 6 months)
  const buckets = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      year: d.getFullYear(),
      month: d.getMonth(),
      label: d.toLocaleDateString(undefined, { month: 'short' }),
      assigned: 0,
      completed: 0,
    });
  }
  tasks.forEach((t) => {
    const created = new Date(t.createdAt);
    if (!Number.isNaN(created.getTime())) {
      const b = buckets.find((x) => x.year === created.getFullYear() && x.month === created.getMonth());
      if (b) b.assigned += 1;
    }
    if (isCompletedTask(t)) {
      const done = new Date(getResolvedTime(t) || t.createdAt);
      if (!Number.isNaN(done.getTime())) {
        const b = buckets.find((x) => x.year === done.getFullYear() && x.month === done.getMonth());
        if (b) b.completed += 1;
      }
    }
  });
  return buckets;
}
