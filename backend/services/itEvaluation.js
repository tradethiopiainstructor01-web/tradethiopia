// Monthly evaluation: the automatic task score plus three ratings by the lead.
// The task score uses the same measures and weights as the Performance page
// (frontend/src/pages/it/utils/itPerformance.js): keep the two in step.
const { DAY, toTime, isDone, workFinishedAt, finishedOnTime } = require('./itFinishTime');

const CRITERIA = [
  { id: 'tasks', label: 'Task results', weight: 50 },
  { id: 'skill', label: 'Skill and ownership', weight: 20 },
  { id: 'teamwork', label: 'Teamwork and communication', weight: 15 },
  { id: 'reliability', label: 'Reliability', weight: 15 },
];
const RATED = CRITERIA.filter((c) => c.id !== 'tasks').map((c) => c.id);

const lower = (v) => String(v || '').trim().toLowerCase();
const aliasesOf = (u = {}) => [u.fullName, u.name, u.username, u.email].map(lower).filter(Boolean);
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const owns = (task, aliases) => {
  const assigned = (task.assignedTo || []).map(lower).filter(Boolean);
  return assigned.length ? assigned.some((a) => aliases.includes(a)) : aliases.includes(lower(task.taskLeader));
};
const cycleDays = (task) => {
  const end = workFinishedAt(task);
  const moved = (task.auditLog || []).find((e) => e.action === 'workflow_changed' && ['in_progress', 'submitted'].includes(e.to?.workflowStatus));
  const start = toTime(task.startedAt) ?? toTime(moved?.createdAt) ?? toTime(task.createdAt);
  return end === null || start === null || end < start ? null : (end - start) / DAY;
};
const kindOf = (t) => (t.taskKind === 'quick' ? 'side' : (t.issueType || 'task'));

/** Task score 0-100 of `target` for work finished in [from, to), compared with `members`. */
const taskScore = ({ tasks = [], members = [], target, from, to }) => {
  const people = members.some((m) => String(m._id) === String(target._id)) ? members : [...members, target];
  const finished = tasks.filter((t) => {
    const end = isDone(t) ? workFinishedAt(t) : null;
    return end !== null && end >= from.getTime() && end < to.getTime();
  });
  const byPerson = people.map((p) => { const a = aliasesOf(p); return finished.filter((t) => owns(t, a)); });
  const mine = byPerson[people.findIndex((p) => String(p._id) === String(target._id))];
  if (!mine.length) return { score: null, finished: 0, parts: [] };

  const cycles = {};
  new Set(byPerson.flat()).forEach((t) => {
    const c = cycleDays(t);
    if (c !== null) (cycles[kindOf(t)] = cycles[kindOf(t)] || []).push(c);
  });
  const speed = median(mine.map((t) => {
    const c = cycleDays(t);
    const team = median(cycles[kindOf(t)] || []);
    return c === null || team === null ? null : Math.max(team, 1 / 24) / Math.max(c, 1 / 24); // under an hour counts as an hour
  }).filter((r) => r !== null));
  const judged = mine.map(finishedOnTime).filter((v) => v !== null);
  const ratings = mine.map((t) => t.qualityReview?.rating).filter(Boolean);
  const rework = mine.filter((t) => t.reopenCount > 0 || t.returnCount > 0).length;
  const most = Math.max(...byPerson.map((l) => l.length));

  const parts = [];
  if (judged.length) parts.push({ label: 'On time', weight: 30, value: (judged.filter(Boolean).length / judged.length) * 100 });
  if (speed !== null) parts.push({ label: 'Speed', weight: 20, value: Math.min(100, 50 * speed) });
  if (ratings.length) parts.push({ label: 'Quality', weight: 25, value: ((ratings.reduce((a, b) => a + b, 0) / ratings.length - 1) / 4) * 100 });
  parts.push({ label: 'Output', weight: 15, value: (mine.length / most) * 100 });
  parts.push({ label: 'No rework', weight: 10, value: 100 - (rework / mine.length) * 100 });
  const weight = parts.reduce((s, p) => s + p.weight, 0);
  return {
    score: Math.round(parts.reduce((s, p) => s + p.value * p.weight, 0) / weight),
    finished: mine.length,
    parts: parts.map((p) => ({ ...p, value: Math.round(p.value) })),
  };
};

const cleanRatings = (raw = {}) => Object.fromEntries(RATED.map((id) => {
  const n = Math.round(Number(raw?.[id]));
  return [id, n >= 1 && n <= 5 ? n : 0];
}));
const cleanNotes = (raw = {}) => Object.fromEntries(RATED.map((id) => [id, String(raw?.[id] || '').trim().slice(0, 300)]));

/**
 * Total 0-100. A rating of 1-5 counts as 20-100. The total waits for all three ratings;
 * a month without finished tasks is judged on the ratings alone.
 */
const evaluate = (tasks, rawRatings) => {
  const ratings = cleanRatings(rawRatings);
  const parts = CRITERIA.map((c) => ({ ...c, score: c.id === 'tasks' ? (tasks?.score ?? null) : (ratings[c.id] ? ratings[c.id] * 20 : null) }));
  const complete = RATED.every((id) => ratings[id]);
  const counted = parts.filter((p) => p.score !== null);
  const weight = counted.reduce((s, p) => s + p.weight, 0);
  return { parts, total: complete ? Math.round(counted.reduce((s, p) => s + p.score * p.weight, 0) / weight) : null };
};

module.exports = { CRITERIA, RATED, taskScore, evaluate, cleanRatings, cleanNotes };
