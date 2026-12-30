// Business areas the IT department reports on. Colors are the validated
// categorical palette, assigned in fixed order (never cycled).
import { getTaskTitle, isCompletedTask } from './itProject';
import { getLoggedHours, getResolvedTime, idOf } from './itIssue';

export const WORK_CATEGORIES = [
  { id: 'ecommerce', label: 'Ecommerce', hint: 'Online store, marketplace, payments', light: '#257de0', dark: '#338ced' },
  { id: 'tesbinn', label: 'Tesbinn', hint: 'Tesbinn platform and services', light: '#f47230', dark: '#e76624' },
  { id: 'enisra', label: 'Enisra', hint: 'Enisra platform and services', light: '#00b894', dark: '#00a888' },
  { id: 'tradex', label: 'Tradex', hint: 'Tradex platform and TV', light: '#f2a600', dark: '#d28e05' },
  { id: 'internal_systems', label: 'Internal Systems', hint: 'ERP, HR, finance and other in-house tools', light: '#ee7fac', dark: '#e24d8b' },
  { id: 'external_systems', label: 'External Systems', hint: 'Client and partner projects', light: '#008a17', dark: '#0aac23' },
  { id: 'it_support', label: 'IT Support', hint: 'Help desk, devices, network, accounts', light: '#6a4ce2', dark: '#9887ef' },
];
export const UNCATEGORIZED = { id: 'uncategorized', label: 'Not categorized', hint: 'Set a category so this work is counted', light: '#a3a3a3', dark: '#6b6b6b' };
export const CATEGORY_BY_ID = Object.fromEntries([...WORK_CATEGORIES, UNCATEGORIZED].map((c) => [c.id, c]));
export const categoryLabel = (id) => CATEGORY_BY_ID[id]?.label || UNCATEGORIZED.label;

// Keyword detection for work that was never categorized by hand.
const KEYWORDS = [
  ['it_support', /\b(support ticket|help ?desk|it support|printer|network|wifi|wi-fi|laptop|password reset|account lock)/i],
  ['tesbinn', /tesbinn/i],
  ['enisra', /enisra/i],
  ['tradex', /tradex/i],
  ['ecommerce', /e-?commerce|online (store|shop)|marketplace/i],
];

/**
 * Category of a task and where it came from:
 * 'task' (set on the task), 'project' (inherited), 'auto' (detected from text), 'none'.
 */
export const resolveCategory = (task = {}, projectsById = new Map()) => {
  if (task.workCategory && CATEGORY_BY_ID[task.workCategory]) return { id: task.workCategory, source: 'task' };
  const project = projectsById.get(idOf(task.project));
  if (project?.workCategory && CATEGORY_BY_ID[project.workCategory]) return { id: project.workCategory, source: 'project' };
  if (task.category === 'Support Ticket' || /support/i.test(task.platform || '')) return { id: 'it_support', source: 'auto' };
  const text = `${getTaskTitle(task)} ${project?.name || ''} ${task.platform || ''} ${task.client || ''} ${task.category || ''}`;
  const hit = KEYWORDS.find(([, re]) => re.test(text));
  if (hit) return { id: hit[0], source: 'auto' };
  return { id: UNCATEGORIZED.id, source: 'none' };
};

// ── Periods ───────────────────────────────────────────────

const DAY = 86400000;
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

export const PERIODS = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'quarter', label: 'This quarter' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'all', label: 'All time' },
];

/** {start, end, prevStart, prevEnd, label, prevLabel} — previous = same length right before. */
export const getPeriodRange = (periodId, now = new Date()) => {
  const end = now.getTime();
  let start;
  let prevLabel = 'the previous period';
  if (periodId === 'week') {
    const d = startOfDay(now);
    const dow = (d.getDay() + 6) % 7; // Monday start
    start = d.getTime() - dow * DAY;
    prevLabel = 'last week';
  } else if (periodId === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    prevLabel = 'last month';
  } else if (periodId === 'quarter') {
    start = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1).getTime();
    prevLabel = 'last quarter';
  } else if (periodId === '90d') {
    start = end - 90 * DAY;
    prevLabel = 'the 90 days before';
  } else {
    return { start: 0, end, prevStart: null, prevEnd: null, prevLabel: null };
  }
  // Compare against the same elapsed length, so "this month so far" is fair.
  const length = end - start;
  let prevStart = start - length;
  if (periodId === 'month') prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  if (periodId === 'quarter') prevStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 - 3, 1).getTime();
  const prevEnd = Math.min(start, prevStart + length);
  return { start, end, prevStart, prevEnd, prevLabel };
};

const createdTime = (t) => {
  const v = new Date(t.createdAt || t.startDate || 0).getTime();
  return Number.isNaN(v) ? 0 : v;
};

/** A task "was worked on" in [start, end] if it existed then and wasn't already finished before start. */
export const isInPeriod = (task, start, end) => {
  const created = createdTime(task);
  if (created > end) return false;
  const resolved = getResolvedTime(task);
  if (resolved !== null && resolved < start) return false;
  return true;
};

const dueTime = (t) => (t.endDate ? new Date(t.endDate).getTime() : null);

/** Overdue as of `at`: due date passed and not finished by then. */
const overdueAt = (task, at) => {
  const due = dueTime(task);
  if (!due || due >= at) return false;
  const resolved = getResolvedTime(task);
  return resolved === null || resolved > due;
};

const share = (part, whole) => (whole > 0 ? (part / whole) * 100 : 0);
const workType = (t) => (t.taskKind === 'quick' ? 'side task' : (t.issueType || 'task'));

/** Weight of a task for "share of work": 1 per item, or logged hours. */
const weightOf = (task, measure) => (measure === 'hours' ? getLoggedHours(task) : 1);

const summarize = (tasks, { start, end }, measure, assigneesOf) => {
  const done = tasks.filter((t) => { const r = getResolvedTime(t); return r !== null && r >= start && r <= end; });
  const open = tasks.filter((t) => !isCompletedTask(t));
  const withDue = done.filter((t) => dueTime(t));
  const onTime = withDue.filter((t) => getResolvedTime(t) <= dueTime(t) + DAY - 1);
  const overdue = open.filter((t) => overdueAt(t, end));
  const cycle = done.map((t) => (getResolvedTime(t) - createdTime(t)) / DAY).filter((d) => d >= 0);
  const created = tasks.filter((t) => createdTime(t) >= start);
  const people = new Map();
  tasks.forEach((t) => assigneesOf(t).forEach((n) => people.set(n, (people.get(n) || 0) + 1)));
  return {
    count: tasks.length,
    weight: tasks.reduce((s, t) => s + weightOf(t, measure), 0),
    done: done.length,
    open: open.length,
    created: created.length,
    overdue,
    completionPct: share(done.length, tasks.length),
    onTimePct: withDue.length ? share(onTime.length, withDue.length) : null,
    avgCycleDays: cycle.length ? cycle.reduce((a, b) => a + b, 0) / cycle.length : null,
    bugs: tasks.filter((t) => t.issueType === 'bug').length,
    people: [...people.entries()].sort((a, b) => b[1] - a[1]),
  };
};

const groupBy = (items, keyFn) => {
  const m = new Map();
  items.forEach((i) => { const k = keyFn(i); if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
  return m;
};

/**
 * Everything the report page shows, computed from tasks only (no invented numbers).
 */
export const buildCategoryReport = ({ tasks = [], projects = [], periodId = 'month', measure = 'tasks', assigneesOf = () => [], now = new Date() }) => {
  const projectsById = new Map(projects.map((p) => [idOf(p._id), p]));
  const range = getPeriodRange(periodId, now);
  const tagged = tasks.map((t) => ({ task: t, cat: resolveCategory(t, projectsById) }));
  const inRange = tagged.filter(({ task }) => isInPeriod(task, range.start, range.end));
  const inPrev = range.prevStart !== null ? tagged.filter(({ task }) => isInPeriod(task, range.prevStart, range.prevEnd)) : [];

  const totalWeight = inRange.reduce((s, x) => s + weightOf(x.task, measure), 0);
  const prevWeight = inPrev.reduce((s, x) => s + weightOf(x.task, measure), 0);

  const categories = [...WORK_CATEGORIES, UNCATEGORIZED].map((meta) => {
    const items = inRange.filter((x) => x.cat.id === meta.id);
    const list = items.map((x) => x.task);
    const prevList = inPrev.filter((x) => x.cat.id === meta.id).map((x) => x.task);
    const s = summarize(list, range, measure, assigneesOf);
    const prevSummary = range.prevStart !== null ? summarize(prevList, { start: range.prevStart, end: range.prevEnd }, measure, assigneesOf) : null;
    const sharePct = share(s.weight, totalWeight);
    const prevSharePct = prevSummary ? share(prevSummary.weight, prevWeight) : null;
    const byProject = [...groupBy(list, (t) => projectsById.get(idOf(t.project))?.name || (t.taskKind === 'quick' ? 'Side tasks' : 'No project'))]
      .map(([name, arr]) => ({ name, count: arr.length })).sort((a, b) => b.count - a.count);
    const byType = [...groupBy(list, workType)].map(([name, arr]) => ({ name, count: arr.length })).sort((a, b) => b.count - a.count);
    return {
      ...meta,
      tasks: list,
      autoCount: items.filter((x) => x.cat.source === 'auto').length,
      ...s,
      sharePct,
      prevSharePct,
      shareDelta: prevSharePct === null || !prevWeight ? null : sharePct - prevSharePct,
      prev: prevSummary,
      byProject,
      byType,
    };
  });

  const all = summarize(inRange.map((x) => x.task), range, measure, assigneesOf);
  const report = { range, measure, totalWeight, totals: all, categories };
  report.takeaways = buildTakeaways(report);
  return report;
};

const pct = (v) => `${Math.round(v)}%`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const daysLate = (t, at = Date.now()) => Math.max(1, Math.round((at - dueTime(t)) / DAY));

/** Plain-language reasons behind one category's numbers. */
export const explainCategory = (c, report) => {
  const lines = [];
  const unit = report.measure === 'hours' ? 'logged hours' : 'work items';
  if (!c.count) {
    lines.push(`No ${c.label} work was active in this period.`);
    return lines;
  }
  lines.push(`${c.label} took ${pct(c.sharePct)} of the IT department's ${unit} (${plural(c.count, 'item')}${report.measure === 'hours' ? `, ${Math.round(c.weight * 10) / 10}h` : ''}).`);
  if (c.shareDelta !== null && Math.abs(c.shareDelta) >= 3) {
    const dir = c.shareDelta > 0 ? 'up' : 'down';
    lines.push(`That is ${dir} ${Math.round(Math.abs(c.shareDelta))} points from ${pct(c.prevSharePct)} ${report.range.prevLabel}${c.created ? `, with ${plural(c.created, 'new item')} created this period` : ''}.`);
  } else if (c.shareDelta !== null) {
    lines.push(`About the same share as ${report.range.prevLabel} (${pct(c.prevSharePct)}).`);
  }
  const topType = c.byType[0];
  const topProject = c.byProject[0];
  if (topType && topProject) {
    lines.push(`Most of it is ${topType.name === 'side task' ? 'side tasks' : `${topType.name}s`} (${topType.count}), and the biggest source is ${topProject.name} (${topProject.count}).`);
  }
  if (c.bugs >= 3 && c.bugs / c.count >= 0.3) {
    lines.push(`Bugs are ${pct(share(c.bugs, c.count))} of this area's work: quality or testing may need attention.`);
  }
  lines.push(`${plural(c.done, 'item')} finished (${pct(c.completionPct)}), ${c.open} still open.`);
  if (c.onTimePct !== null) lines.push(`${pct(c.onTimePct)} of finished items with a due date were on time.`);
  if (c.avgCycleDays !== null) lines.push(`On average an item took ${c.avgCycleDays < 1 ? 'less than a day' : `${Math.round(c.avgCycleDays * 10) / 10} days`} from creation to done.`);
  if (c.overdue.length) {
    const oldest = c.overdue.reduce((a, b) => (dueTime(a) < dueTime(b) ? a : b));
    lines.push(`${plural(c.overdue.length, 'item')} overdue; the oldest is "${getTaskTitle(oldest)}", ${plural(daysLate(oldest, report.range.end), 'day')} late.`);
  }
  if (c.people.length) {
    const top = c.people.slice(0, 3).map(([n, k]) => `${n} (${k})`).join(', ');
    lines.push(`Main people on it: ${top}.`);
  }
  if (c.autoCount) lines.push(`${plural(c.autoCount, 'item')} here were detected automatically from their names; set the category on them to be sure.`);
  return lines;
};

/** 3–5 headline sentences for the top of the page. */
export const buildTakeaways = (report) => {
  const out = [];
  const real = report.categories.filter((c) => c.id !== UNCATEGORIZED.id && c.count);
  const unc = report.categories.find((c) => c.id === UNCATEGORIZED.id);
  if (!report.totals.count) return [{ tone: 'info', text: 'No IT work was active in this period.' }];
  const sorted = [...real].sort((a, b) => b.sharePct - a.sharePct);
  if (sorted[0]) out.push({ tone: 'info', catId: sorted[0].id, text: `${sorted[0].label} takes the largest share of work: ${pct(sorted[0].sharePct)}.` });
  const mover = real.filter((c) => c.shareDelta !== null && Math.abs(c.shareDelta) >= 5).sort((a, b) => Math.abs(b.shareDelta) - Math.abs(a.shareDelta))[0];
  if (mover) out.push({ tone: mover.shareDelta > 0 ? 'warn' : 'info', catId: mover.id, text: `${mover.label} ${mover.shareDelta > 0 ? 'grew' : 'dropped'} by ${Math.round(Math.abs(mover.shareDelta))} points compared with ${report.range.prevLabel}.` });
  const late = [...real].sort((a, b) => b.overdue.length - a.overdue.length)[0];
  if (late?.overdue.length) out.push({ tone: 'bad', catId: late.id, text: `${late.label} has the most overdue work (${late.overdue.length}).` });
  const slow = real.filter((c) => c.count >= 3).sort((a, b) => a.completionPct - b.completionPct)[0];
  if (slow && slow.completionPct < 40) out.push({ tone: 'warn', catId: slow.id, text: `${slow.label} finished only ${pct(slow.completionPct)} of its work so far.` });
  if (unc?.count && unc.sharePct >= 10) out.push({ tone: 'warn', catId: unc.id, text: `${pct(unc.sharePct)} of work has no category yet, so the split above is incomplete.` });
  return out.slice(0, 5);
};

export const categoryColor = (cat, isDark) => (isDark ? cat.dark : cat.light);
