// Team performance from real task timestamps only. A measure with no data is
// null (shown as "—") and left out of the score; nothing is estimated.
import { getTaskTitle, isCompletedTask, isOverdue } from './itProject';
import { getPoints, getFinishedTime } from './itIssue';
import { getPeriodRange } from './itCategories';

const DAY = 86400000;
export const MIN_SAMPLE = 3; // finished items needed before someone can win a highlight

export const KUDOS_KINDS = [
  { id: 'fast', label: 'Fast', emoji: '⚡' },
  { id: 'creative', label: 'Creative', emoji: '💡' },
  { id: 'quality', label: 'Quality', emoji: '✅' },
  { id: 'helpful', label: 'Helpful', emoji: '🤝' },
  { id: 'teamwork', label: 'Teamwork', emoji: '👥' },
];

const toTime = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

/** When work actually began: startedAt, else first move to "in progress" in the history. */
export const getStartTime = (task = {}) => {
  const direct = toTime(task.startedAt);
  if (direct !== null) return direct;
  const entry = (task.auditLog || []).find((e) => e.action === 'workflow_changed'
    && ['in_progress', 'submitted'].includes(e.to?.workflowStatus));
  return entry ? toTime(entry.createdAt) : null;
};

/** Days from start (or creation if never started) to done. */
export const getCycleDays = (task = {}) => {
  const end = getFinishedTime(task);
  if (end === null) return null;
  const start = getStartTime(task) ?? toTime(task.createdAt);
  if (start === null || end < start) return null;
  return (end - start) / DAY;
};

const endOfDay = (t) => { const d = new Date(t); d.setHours(23, 59, 59, 999); return d.getTime(); };

/** true = on time, false = late, null = no due date. */
export const finishedOnTime = (task = {}) => {
  const due = toTime(task.endDate);
  const end = getFinishedTime(task);
  if (due === null || end === null) return null;
  return end <= endOfDay(due);
};

export const daysLate = (task = {}) => {
  const due = toTime(task.endDate);
  const end = getFinishedTime(task) ?? Date.now();
  if (due === null) return 0;
  return Math.max(0, Math.ceil((end - endOfDay(due)) / DAY));
};

export const formatDuration = (days) => {
  if (days === null || days === undefined) return '—';
  if (days < 1 / 24) return '< 1h';
  if (days < 1) return `${Math.round(days * 24)}h`;
  if (days < 10) return `${Math.round(days * 10) / 10}d`;
  return `${Math.round(days)}d`;
};

const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const pctOf = (a, b) => (b ? (a / b) * 100 : null);

/**
 * Per-member performance for a period. `aliasesOf(user)` returns lowercase
 * names/ids that can appear in assignedTo / taskLeader.
 */
export const buildPerformance = ({ tasks = [], members = [], periodId = 'month', aliasesOf, nameOf, now = new Date() }) => {
  const { start, end } = getPeriodRange(periodId, now);
  const finishedInPeriod = tasks.filter((t) => {
    if (!isCompletedTask(t)) return false;
    const r = getFinishedTime(t);
    return r !== null && r >= start && r <= end;
  });
  const owns = (t, aliases) => {
    const assigned = (t.assignedTo || []).map((a) => String(a).trim().toLowerCase());
    if (assigned.length) return aliases.some((a) => assigned.includes(a));
    return aliases.includes(String(t.taskLeader || '').trim().toLowerCase());
  };

  // Team median per issue type, so speed compares like with like (a bug vs bugs).
  const kindOf = (t) => (t.taskKind === 'quick' ? 'side' : (t.issueType || 'task'));
  const teamCycleByKind = {};
  finishedInPeriod.forEach((t) => {
    const c = getCycleDays(t);
    if (c === null) return;
    (teamCycleByKind[kindOf(t)] = teamCycleByKind[kindOf(t)] || []).push(c);
  });
  const teamMedianByKind = Object.fromEntries(Object.entries(teamCycleByKind).map(([k, v]) => [k, median(v)]));
  const teamMedianCycle = median(finishedInPeriod.map(getCycleDays).filter((c) => c !== null));

  const rows = members.map((user) => {
    const aliases = aliasesOf(user);
    const name = nameOf(user);
    const mine = tasks.filter((t) => owns(t, aliases));
    const done = finishedInPeriod.filter((t) => owns(t, aliases));
    const cycles = done.map(getCycleDays).filter((c) => c !== null);
    // Speed ratio per item: team median for that kind ÷ my time (>1 = faster than usual).
    const ratios = done.map((t) => {
      const c = getCycleDays(t);
      const team = teamMedianByKind[kindOf(t)];
      if (c === null || team === null || team === undefined) return null;
      return Math.max(team, 1 / 24) / Math.max(c, 1 / 24); // under an hour counts as an hour
    }).filter((r) => r !== null);
    const withDue = done.filter((t) => finishedOnTime(t) !== null);
    const onTime = withDue.filter((t) => finishedOnTime(t));
    const late = withDue.filter((t) => !finishedOnTime(t));
    const reviewed = done.filter((t) => t.qualityReview?.rating);
    const kudos = mine.flatMap((t) => (t.kudos || []).filter((k) => {
      const at = toTime(k.at);
      return at !== null && at >= start && at <= end;
    }));
    const kudosBy = Object.fromEntries(KUDOS_KINDS.map((k) => [k.id, kudos.filter((x) => x.kind === k.id).length]));
    const creative = done.filter((t) => t.qualityReview?.creative).length + kudosBy.creative;
    const reopened = done.filter((t) => (t.reopenCount || 0) > 0).length;
    const returned = done.filter((t) => (t.returnCount || 0) > 0).length;
    const open = mine.filter((t) => !isCompletedTask(t));

    return {
      user,
      name,
      finished: done.length,
      points: done.reduce((s, t) => s + getPoints(t), 0),
      medianCycle: median(cycles),
      speedIndex: ratios.length ? median(ratios) : null,
      onTimePct: pctOf(onTime.length, withDue.length),
      onTimeCount: onTime.length,
      dueCount: withDue.length,
      lateCount: late.length,
      avgDaysLate: avg(late.map(daysLate)),
      quality: avg(reviewed.map((t) => t.qualityReview.rating)),
      reviewedCount: reviewed.length,
      creative,
      kudos: kudos.length,
      kudosBy,
      reworkPct: done.length ? pctOf(new Set([...done.filter((t) => t.reopenCount > 0), ...done.filter((t) => t.returnCount > 0)]).size, done.length) : null,
      reopened,
      returned,
      openNow: open.length,
      overdueNow: open.filter((t) => t.workflowStatus !== 'submitted' && isOverdue(t)).length,
      doneTasks: done,
    };
  });

  // Score 0-100 from the measures that have data; weights are re-balanced over what exists.
  const maxFinished = Math.max(1, ...rows.map((r) => r.finished));
  rows.forEach((r) => {
    const parts = [];
    if (r.onTimePct !== null) parts.push({ w: 30, v: r.onTimePct, label: 'On time' });
    if (r.speedIndex !== null) parts.push({ w: 20, v: Math.max(0, Math.min(100, 50 * r.speedIndex)), label: 'Speed' });
    if (r.quality !== null) parts.push({ w: 25, v: ((r.quality - 1) / 4) * 100, label: 'Quality' });
    if (r.finished) parts.push({ w: 15, v: (r.finished / maxFinished) * 100, label: 'Output' });
    if (r.reworkPct !== null) parts.push({ w: 10, v: 100 - r.reworkPct, label: 'No rework' });
    const totalW = parts.reduce((s, p) => s + p.w, 0);
    r.score = totalW ? Math.round(parts.reduce((s, p) => s + p.v * p.w, 0) / totalW) : null;
    r.scoreParts = parts;
  });

  const eligible = rows.filter((r) => r.finished >= MIN_SAMPLE);
  const best = (list, key, dir = 'desc') => {
    const withVal = list.filter((r) => r[key] !== null && r[key] !== undefined && (dir === 'asc' || r[key] > 0));
    if (!withVal.length) return null;
    const sorted = withVal.sort((a, b) => (dir === 'asc' ? a[key] - b[key] : b[key] - a[key]));
    const top = sorted[0];
    // Everyone level with the leader shares the highlight.
    return { ...top, tiedWith: sorted.slice(1).filter((r) => Math.abs(r[key] - top[key]) < 1e-9).map((r) => r.name) };
  };
  const highlights = [
    { id: 'fast', title: 'Fastest finisher', winner: best(eligible, 'speedIndex'), value: (r) => `${Math.round(r.speedIndex * 10) / 10}× team speed`, why: (r) => `Median ${formatDuration(r.medianCycle)} per item vs ${formatDuration(teamMedianCycle)} for the team, over ${r.finished} finished items.` },
    { id: 'ontime', title: 'Most on time', winner: best(eligible.filter((r) => r.dueCount >= MIN_SAMPLE), 'onTimePct'), value: (r) => `${Math.round(r.onTimePct)}% on time`, why: (r) => `${r.onTimeCount} of ${r.dueCount} items with a due date finished by the deadline.` },
    { id: 'quality', title: 'Top quality', winner: best(rows.filter((r) => r.reviewedCount >= 2), 'quality'), value: (r) => `${Math.round(r.quality * 10) / 10} / 5`, why: (r) => `Average review of ${r.reviewedCount} reviewed items${r.reworkPct ? `, ${Math.round(r.reworkPct)}% needed rework` : ', none needed rework'}.` },
    { id: 'creative', title: 'Most creative', winner: best(rows, 'creative'), value: (r) => `${r.creative} creative mark${r.creative === 1 ? '' : 's'}`, why: () => `Creative solutions flagged in reviews plus 💡 kudos from teammates.` },
  ];

  return {
    rows,
    highlights,
    teamMedianCycle,
    totals: {
      finished: finishedInPeriod.length,
      onTimePct: pctOf(finishedInPeriod.filter((t) => finishedOnTime(t)).length, finishedInPeriod.filter((t) => finishedOnTime(t) !== null).length),
      reviewed: finishedInPeriod.filter((t) => t.qualityReview?.rating).length,
    },
  };
};

/** One line per finished task for the member drill-down. */
export const describeFinished = (task) => ({
  title: getTaskTitle(task),
  cycle: getCycleDays(task),
  onTime: finishedOnTime(task),
  late: daysLate(task),
  rating: task.qualityReview?.rating || null,
  creative: Boolean(task.qualityReview?.creative),
  rework: (task.reopenCount || 0) + (task.returnCount || 0),
});
