import { FiBookmark, FiCheckSquare, FiZap, FiTrendingUp } from 'react-icons/fi';
import { BsBugFill } from 'react-icons/bs';
import { isCompletedTask, getColumnForTask, isItTeamMember } from './itProject';

export const ISSUE_TYPES = {
  story: { value: 'story', label: 'Story', icon: FiBookmark, color: '#16a34a', scheme: 'green' },
  task: { value: 'task', label: 'Task', icon: FiCheckSquare, color: '#2563eb', scheme: 'blue' },
  bug: { value: 'bug', label: 'Bug', icon: BsBugFill, color: '#dc2626', scheme: 'red' },
  improvement: { value: 'improvement', label: 'Improvement', icon: FiTrendingUp, color: '#0891b2', scheme: 'cyan' },
  epic: { value: 'epic', label: 'Epic', icon: FiZap, color: '#7c3aed', scheme: 'purple' },
};

export const ISSUE_TYPE_LIST = ['story', 'task', 'bug', 'improvement', 'epic'].map((key) => ISSUE_TYPES[key]);

export const getIssueType = (task = {}) => ISSUE_TYPES[task.issueType] || ISSUE_TYPES.task;

export const isEpic = (task = {}) => task.issueType === 'epic';

export const STORY_POINT_OPTIONS = [0, 1, 2, 3, 5, 8, 13, 21];

export const LINK_TYPES = [
  { value: 'blocks', label: 'blocks' },
  { value: 'blocked_by', label: 'is blocked by' },
  { value: 'relates_to', label: 'relates to' },
  { value: 'duplicates', label: 'duplicates' },
  { value: 'duplicated_by', label: 'is duplicated by' },
];

export const LINK_LABEL = Object.fromEntries(LINK_TYPES.map((l) => [l.value, l.label]));

export const getIssueKey = (task = {}) => task.issueKey || '';

export const idOf = (value) => String(value?._id || value || '');

export const getPoints = (task = {}) => Number(task.storyPoints) || 0;

export const sumPoints = (tasks = []) => tasks.reduce((sum, t) => sum + getPoints(t), 0);

export const getLoggedHours = (task = {}) => (
  (task.workLogs || []).reduce((sum, log) => sum + (Number(log.hours) || 0), 0)
);

export const formatHours = (hours) => {
  const value = Number(hours) || 0;
  if (value === 0) return '0h';
  const days = Math.floor(value / 8);
  const rest = Math.round((value - days * 8) * 100) / 100;
  if (days > 0) return rest ? `${days}d ${rest}h` : `${days}d`;
  return `${rest}h`;
};

export const getSubtaskProgress = (task = {}) => {
  const list = Array.isArray(task.subtasks) ? task.subtasks : [];
  const done = list.filter((s) => s.done).length;
  return { done, total: list.length, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
};

export const isBlocked = (task = {}, tasksById) => (
  (task.links || []).some((link) => {
    if (link.linkType !== 'blocked_by') return false;
    const blocker = tasksById?.get(idOf(link.task));
    return !blocker || !isCompletedTask(blocker);
  })
);

export const sortByRank = (a, b) => {
  const ra = Number(a.rank) || 0;
  const rb = Number(b.rank) || 0;
  if (ra !== rb) return ra - rb;
  return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
};

export const getResolvedTime = (task = {}) => {
  if (!isCompletedTask(task)) return null;
  const raw = task.resolvedAt || task.approvedAt || task.updatedAt;
  const time = raw ? new Date(raw).getTime() : NaN;
  return Number.isNaN(time) ? null : time;
};

/**
 * When the work was finished: the moment the approved version was submitted, not the
 * moment it was approved. Same rule as backend/services/itFinishTime.js.
 */
export const getFinishedTime = (task = {}) => {
  const closed = getResolvedTime(task);
  if (closed === null) return null;
  const ms = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isNaN(t) ? null : t; };
  const saved = ms(task.finishedAt);
  if (saved !== null) return saved;
  const submitted = ms(task.submittedAt);
  if (submitted !== null && submitted <= closed && task.approvalStatus === 'approved'
    && !task.reopenCount && !((ms(task.rejectedAt) ?? 0) > submitted)) return submitted;
  return closed;
};

const dayStart = (time) => {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const DAY = 24 * 60 * 60 * 1000;

const shortDay = (time) => new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/**
 * Burndown for one sprint. Uses story points when the sprint has any,
 * otherwise falls back to issue count, so it still works for teams that
 * don't estimate.
 */
export const buildBurndown = (sprint, sprintTasks = []) => {
  if (!sprint?.startDate || !sprint?.endDate) return { data: [], unit: 'issues' };
  const usePoints = sumPoints(sprintTasks) > 0;
  const weight = (t) => (usePoints ? getPoints(t) : 1);
  const total = sprintTasks.reduce((sum, t) => sum + weight(t), 0);

  const start = dayStart(new Date(sprint.startDate).getTime());
  const end = dayStart(new Date(sprint.endDate).getTime());
  const days = Math.max(1, Math.round((end - start) / DAY));
  const today = dayStart(Date.now());

  const data = [];
  for (let i = 0; i <= days; i += 1) {
    const day = start + i * DAY;
    const endOfDay = day + DAY - 1;
    const point = {
      day: shortDay(day),
      ideal: Math.round((total - (total * i) / days) * 10) / 10,
    };
    if (day <= today) {
      const burned = sprintTasks
        .filter((t) => {
          const resolved = getResolvedTime(t);
          return resolved !== null && resolved <= endOfDay;
        })
        .reduce((sum, t) => sum + weight(t), 0);
      point.remaining = total - burned;
    }
    data.push(point);
  }
  return { data, unit: usePoints ? 'points' : 'issues', total };
};

/** Velocity: committed vs completed for completed sprints (oldest first). */
export const buildVelocity = (sprints = [], projectTasks = []) => (
  sprints
    .filter((s) => s.status === 'completed')
    .sort((a, b) => new Date(a.completedAt || a.endDate || 0) - new Date(b.completedAt || b.endDate || 0))
    .slice(-8)
    .map((s) => {
      const fallbackDone = projectTasks.filter((t) => idOf(t.sprint) === idOf(s._id) && isCompletedTask(t));
      return {
        name: s.name,
        committed: s.committedPoints || s.committedCount || 0,
        completed: s.completedPoints || s.completedCount || sumPoints(fallbackDone) || fallbackDone.length,
      };
    })
);

/** Created vs resolved per day over the last `days` days. */
export const buildCreatedVsResolved = (tasks = [], days = 30) => {
  const today = dayStart(Date.now());
  const start = today - (days - 1) * DAY;
  const buckets = [];
  for (let i = 0; i < days; i += 1) {
    buckets.push({ time: start + i * DAY, day: shortDay(start + i * DAY), created: 0, resolved: 0 });
  }
  tasks.forEach((t) => {
    const created = t.createdAt ? dayStart(new Date(t.createdAt).getTime()) : null;
    if (created !== null && created >= start) {
      const idx = Math.round((created - start) / DAY);
      if (buckets[idx]) buckets[idx].created += 1;
    }
    const resolved = getResolvedTime(t);
    if (resolved !== null) {
      const r = dayStart(resolved);
      if (r >= start) {
        const idx = Math.round((r - start) / DAY);
        if (buckets[idx]) buckets[idx].resolved += 1;
      }
    }
  });
  return buckets;
};

/** Per-assignee workload: open issues, open points, done, logged hours. */
export const buildWorkload = (tasks = []) => {
  const map = new Map();
  const ensure = (name) => {
    if (!map.has(name)) map.set(name, { name, open: 0, openPoints: 0, done: 0, hours: 0, inProgress: 0 });
    return map.get(name);
  };
  tasks.forEach((t) => {
    const names = (t.assignedTo || []).length ? t.assignedTo : ['Unassigned'];
    names.forEach((name) => {
      const row = ensure(name);
      if (isCompletedTask(t)) {
        row.done += 1;
      } else {
        row.open += 1;
        row.openPoints += getPoints(t);
        if (getColumnForTask(t) === 'in_progress') row.inProgress += 1;
      }
    });
    (t.workLogs || []).forEach((log) => {
      if (log.userName) ensure(log.userName).hours += Number(log.hours) || 0;
    });
  });
  return [...map.values()].sort((a, b) => b.open - a.open);
};

// Workload for a project report, matched to real people:
// - names are matched to user accounts (case and spaces ignored) and shown as the account's name;
// - people who are inactive / resigned (or no longer have an account) are flagged so their open
//   work can be reassigned; project team members with nothing assigned are listed too;
// - "Done" counts every completed issue, not only those with logged time.
export const buildProjectWorkload = (tasks = [], users = [], members = []) => {
  const norm = (v) => String(v || '').trim().toLowerCase();
  const byAlias = new Map();
  users.forEach((u) => {
    [u.fullName, u.name, u.username, u.email].filter(Boolean).forEach((a) => {
      if (!byAlias.has(norm(a))) byAlias.set(norm(a), u);
    });
  });
  const memberIds = new Set((members || []).map((m) => String(m.user)).filter(Boolean));
  const memberNames = new Set((members || []).map((m) => norm(m.name)).filter(Boolean));
  const isActive = (u) => u && u.status === 'active' && !u.resignedAt;
  const rows = new Map();
  const rowFor = (rawName) => {
    if (!rawName) return null;
    const user = byAlias.get(norm(rawName));
    const key = user ? `u:${user._id}` : `n:${norm(rawName)}`;
    if (!rows.has(key)) {
      const name = user ? String(user.fullName || user.username || rawName).trim() : String(rawName).trim();
      rows.set(key, {
        key,
        name,
        userId: user?._id || null,
        role: user?.role || '',
        // outside = an active account that is not in the IT department (e.g. COO, Sales).
        status: !user ? 'unknown' : (!isActive(user) ? 'inactive' : (isItTeamMember(user) ? 'active' : 'outside')),
        onTeam: user ? (memberIds.has(String(user._id)) || memberNames.has(norm(name))) : false,
        open: 0, openPoints: 0, inProgress: 0, done: 0, overdue: 0, hours: 0,
      });
    }
    return rows.get(key);
  };
  const unassigned = { key: 'unassigned', name: 'Unassigned', status: 'unassigned', onTeam: false, open: 0, openPoints: 0, inProgress: 0, done: 0, overdue: 0, hours: 0 };
  tasks.forEach((t) => {
    const names = [...new Set((t.assignedTo || []).map((n) => String(n || '').trim()).filter(Boolean))];
    const targets = names.length ? names.map(rowFor).filter(Boolean) : [unassigned];
    // Same person written twice in different case counts once.
    [...new Set(targets)].forEach((row) => {
      if (isCompletedTask(t)) row.done += 1;
      else {
        row.open += 1;
        row.openPoints += getPoints(t);
        if (getColumnForTask(t) === 'in_progress') row.inProgress += 1;
        if (t.endDate && new Date(t.endDate) < new Date()) row.overdue += 1;
      }
    });
    (t.workLogs || []).forEach((log) => {
      const row = rowFor(log.userName);
      if (row) row.hours += Number(log.hours) || 0;
    });
  });
  // Team members with nothing assigned still show (idle people are real data too).
  users.filter((u) => isActive(u) && (memberIds.has(String(u._id)) || memberNames.has(norm(u.fullName || u.username))))
    .forEach((u) => rowFor(u.fullName || u.username));
  const all = [...rows.values()];
  const active = all.filter((r) => r.status === 'active').sort((a, b) => b.open - a.open || b.done - a.done || a.name.localeCompare(b.name));
  const outside = all.filter((r) => r.status === 'outside' && (r.open || r.done || r.hours)).sort((a, b) => b.open - a.open);
  const gone = all.filter((r) => ['inactive', 'unknown'].includes(r.status) && (r.open || r.done || r.hours)).sort((a, b) => b.open - a.open);
  return {
    active,
    outside,
    gone,
    outsideCount: outside.reduce((s, r) => s + r.open, 0),
    unassigned: unassigned.open || unassigned.done ? unassigned : null,
    reassignCount: gone.reduce((s, r) => s + r.open, 0),
    hasTeam: memberIds.size > 0 || memberNames.size > 0,
  };
};

export const timeAgo = (value) => {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return '';
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const daysAgo = Math.round(hours / 24);
  if (daysAgo < 30) return `${daysAgo}d ago`;
  return new Date(value).toLocaleDateString();
};

export const describeAuditEntry = (entry = {}) => {
  const from = entry.from || {};
  const to = entry.to || {};
  const changes = [];
  const label = {
    workflowStatus: 'status', priority: 'priority', storyPoints: 'story points',
    issueType: 'type', assignedTo: 'assignees', endDate: 'due date', sprint: 'sprint',
  };
  Object.keys(label).forEach((field) => {
    const a = JSON.stringify(from[field] ?? null);
    const b = JSON.stringify(to[field] ?? null);
    if (from[field] !== undefined && to[field] !== undefined && a !== b) {
      let pretty = to[field];
      if (Array.isArray(pretty)) pretty = pretty.join(', ') || 'nobody';
      if (field === 'endDate' && pretty) pretty = new Date(pretty).toLocaleDateString();
      if (field === 'sprint') pretty = pretty ? 'a sprint' : 'the backlog';
      if (field === 'workflowStatus') pretty = String(pretty).replace('_', ' ');
      changes.push(`changed ${label[field]} to ${pretty ?? 'none'}`);
    }
  });
  const actions = {
    task_created: 'created the issue',
    work_logged: `logged ${to.hours || ''}h of work`,
    work_log_removed: 'removed a work log',
    link_added: `linked ${to.issue || 'an issue'} (${(to.linkType || '').replace('_', ' ')})`,
    link_removed: 'removed a link',
    task_moved: 'moved the issue',
    task_reassigned: 'reassigned the issue',
    reminder_sent: `sent a reminder to ${(to.names || []).join(', ') || 'the assignee'}${entry.note ? ` — "${entry.note}"` : ''}`,
    request_submitted: 'submitted this request',
    request_triaged: to.action === 'decline' ? `declined the request${entry.note ? ` — "${entry.note}"` : ''}` : `accepted the request${(to.assignedTo || [])[0] ? ` and assigned it to ${to.assignedTo[0]}` : ''}`,
    quality_reviewed: to.rating ? `reviewed the work: ${to.rating}/5${to.creative ? ', creative solution' : ''}` : 'cleared the review',
    category_changed: `set the business area to ${String(entry.to || 'not set').replace(/_/g, ' ')}`,
    task_delegated: `delegated the issue to ${(to.assignedTo || [])[0] || 'someone'}${entry.note ? ` — "${entry.note}"` : ''}`,
  };
  if (entry.action === 'workflow_changed') {
    return `moved to ${String(to.workflowStatus || '').replace('_', ' ')}`;
  }
  if (actions[entry.action]) return actions[entry.action];
  if (changes.length) return changes.join(', ');
  return entry.note || String(entry.action || 'updated').replace(/_/g, ' ');
};

const SPRINT_STATUS_RANK = { active: 0, planned: 1, completed: 2 };

/** Starred first, then active → planned (soonest first) → completed (latest first). */
export const sortSprints = (sprints = []) => [...sprints].sort((a, b) => {
  if (Boolean(b.starred) !== Boolean(a.starred)) return b.starred ? 1 : -1;
  const ra = SPRINT_STATUS_RANK[a.status] ?? 1;
  const rb = SPRINT_STATUS_RANK[b.status] ?? 1;
  if (ra !== rb) return ra - rb;
  const ta = new Date(a.startDate || a.createdAt || 0).getTime();
  const tb = new Date(b.startDate || b.createdAt || 0).getTime();
  return a.status === 'completed' ? tb - ta : ta - tb;
});

/** Where a sprint stands in time: days left / until start, elapsed %. */
export const getSprintTiming = (sprint = {}) => {
  const now = Date.now();
  const start = sprint.startDate ? new Date(sprint.startDate).getTime() : null;
  const end = sprint.endDate ? new Date(sprint.endDate).getTime() : null;
  const dayMs = 24 * 60 * 60 * 1000;
  if (sprint.status === 'completed') {
    return { label: `Completed ${sprint.completedAt ? new Date(sprint.completedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}`.trim(), elapsedPct: 100, tone: 'green' };
  }
  if (!start || !end) return { label: 'No dates set', elapsedPct: null, tone: 'gray' };
  if (now < start) {
    const d = Math.ceil((start - now) / dayMs);
    return { label: `Starts in ${d} day${d === 1 ? '' : 's'}`, elapsedPct: 0, tone: 'gray' };
  }
  const elapsedPct = Math.min(100, Math.round(((now - start) / Math.max(1, end - start)) * 100));
  if (now > end) {
    const d = Math.ceil((now - end) / dayMs);
    return { label: `${d} day${d === 1 ? '' : 's'} over`, elapsedPct: 100, tone: 'red' };
  }
  const d = Math.ceil((end - now) / dayMs);
  return { label: `${d} day${d === 1 ? '' : 's'} left`, elapsedPct, tone: d <= 2 ? 'orange' : 'blue' };
};
