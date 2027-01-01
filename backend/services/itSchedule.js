// Recurring duties + daily reminders. Dates are plain 'YYYY-MM-DD' strings in
// Addis Ababa time so schedules never drift with server time zones.
const ITTask = require('../models/ITTask');
const ITRecurringDuty = require('../models/ITRecurringDuty');
const ITIntegration = require('../models/ITIntegration');
const User = require('../models/user.model');
const Notification = require('../models/Notification');

const DAY = 86400000;
const TZ = 'Africa/Addis_Ababa';

const todayStr = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fmt = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (s, n) => fmt(parse(s) + n * DAY);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // m: 0-based
const monthDate = (y, m, day) => {
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return fmt(Date.UTC(yy, mm, Math.min(day, daysInMonth(yy, mm))));
};

/** First due date strictly after `after` (YYYY-MM-DD). */
const nextOccurrence = (duty, after) => {
  const start = duty.startDate;
  const interval = Math.max(1, duty.interval || 1);
  const floor = after < start ? addDays(start, -1) : after;
  if (duty.frequency === 'daily') {
    const diff = Math.round((parse(floor) - parse(start)) / DAY);
    const k = diff < 0 ? 0 : Math.floor(diff / interval) + 1;
    return addDays(start, k * interval);
  }
  if (duty.frequency === 'weekly') {
    const startDow = new Date(parse(start)).getUTCDay();
    const first = addDays(start, ((duty.weekday ?? 1) - startDow + 7) % 7);
    if (first > floor) return first;
    const step = 7 * interval;
    const k = Math.floor((parse(floor) - parse(first)) / (step * DAY)) + 1;
    return addDays(first, k * step);
  }
  const stepMonths = interval * (duty.frequency === 'quarterly' ? 3 : duty.frequency === 'yearly' ? 12 : 1);
  const s = new Date(parse(start));
  let y = s.getUTCFullYear();
  let m = duty.frequency === 'yearly' ? (duty.month || 1) - 1 : s.getUTCMonth();
  const day = duty.dayOfMonth || 1;
  let candidate = monthDate(y, m, day);
  if (candidate < start) { m += stepMonths; candidate = monthDate(y, m, day); }
  for (let i = 0; i < 1000 && candidate <= floor; i += 1) {
    m += stepMonths;
    candidate = monthDate(y, m, day);
  }
  return candidate;
};

const describeSchedule = (duty) => {
  const every = (unit) => (duty.interval > 1 ? `Every ${duty.interval} ${unit}s` : `Every ${unit}`);
  const dom = duty.dayOfMonth === 31 ? 'the last day' : `day ${duty.dayOfMonth}`;
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  switch (duty.frequency) {
    case 'daily': return every('day');
    case 'weekly': return `${every('week')} on ${WEEKDAYS[duty.weekday ?? 1]}`;
    case 'quarterly': return `${duty.interval > 1 ? `Every ${duty.interval} quarters` : 'Every quarter'} on ${dom}`;
    case 'yearly': return `${every('year')} on ${MONTHS[(duty.month || 1) - 1]} ${duty.dayOfMonth === 31 ? 'last day' : duty.dayOfMonth}`;
    default: return `${every('month')} on ${dom}`;
  }
};

const notifyNames = async (names, text, extra = {}) => {
  const { wanted, query } = require('./itRoles').usersNamedQuery(names);
  if (!wanted.length) return 0;
  const users = await User.find(query).select('_id').lean();
  if (!users.length) return 0;
  await Notification.insertMany(users.map((u) => ({ user: u._id, text, type: 'it_reminder', category: 'it', link: '/it?tab=mywork', ...extra })));
  return users.length;
};

/**
 * Create the task for a duty's due occurrence(s). Missed occurrences (server
 * was off) collapse into the most recent one so nobody gets a flood of tasks.
 */
const generateForDuty = async (duty, today = todayStr()) => {
  if (!duty.active) return null;
  const horizon = addDays(today, duty.leadDays || 0);
  let due = nextOccurrence(duty, duty.lastGeneratedFor || addDays(duty.startDate, -1));
  let latest = null;
  for (let i = 0; i < 400 && due <= horizon; i += 1) {
    latest = due;
    due = nextOccurrence(duty, due);
  }
  let created = null;
  if (latest) {
    try {
      created = await ITTask.create({
        taskName: duty.title,
        description: duty.description,
        projectType: 'internal',
        platform: 'Recurring duty',
        actionType: 'Recurring duty',
        taskKind: 'quick',
        priority: duty.priority === 'urgent' ? 'urgent' : duty.priority,
        workCategory: duty.workCategory || '',
        assignedTo: duty.owner ? [duty.owner] : [],
        status: 'pending',
        workflowStatus: duty.owner ? 'assigned' : 'pending',
        startDate: new Date(),
        endDate: new Date(`${latest}T20:59:59.000Z`), // end of the day in Addis Ababa
        subtasks: (duty.checklist || []).filter(Boolean).map((title) => ({ title })),
        recurringDuty: duty._id,
        recurrenceDate: latest,
        auditLog: [{ actorName: 'Recurring duty', action: 'task_created', note: `Created from "${duty.title}" (${describeSchedule(duty)})` }],
      });
      if (duty.owner) {
        await notifyNames([duty.owner], `Recurring duty due ${latest}: ${duty.title}`, { itTaskId: created._id, metadata: { taskGiven: true } });
      }
    } catch (error) {
      if (error.code !== 11000) throw error; // already created by another run
    }
    duty.lastGeneratedFor = latest;
  }
  duty.nextDueDate = nextOccurrence(duty, duty.lastGeneratedFor || addDays(duty.startDate, -1));
  await duty.save();
  return created;
};

const generateAllDuties = async (today = todayStr()) => {
  const duties = await ITRecurringDuty.find({ active: true });
  let created = 0;
  for (const duty of duties) {
    // eslint-disable-next-line no-await-in-loop
    if (await generateForDuty(duty, today)) created += 1;
  }
  return created;
};

const isOpen = (t) => !(t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus))
  && !['new', 'declined'].includes(t.intakeStatus);

/** One summary notification per person: overdue work and work with no movement for 3+ days. */
const sendReminders = async (now = new Date()) => {
  const stalledBefore = new Date(now.getTime() - 3 * DAY);
  const open = await ITTask.find({
    status: { $ne: 'done' },
    workflowStatus: { $nin: ['completed', 'approved'] },
    intakeStatus: { $nin: ['new', 'declined'] },
    $or: [{ endDate: { $lt: now } }, { workflowStatus: 'in_progress', updatedAt: { $lt: stalledBefore } }],
  }).select('taskName issueKey assignedTo taskLeader endDate workflowStatus updatedAt status intakeStatus').lean();

  const perPerson = new Map();
  open.filter(isOpen).forEach((t) => {
    const people = (t.assignedTo || []).length ? t.assignedTo : [t.taskLeader].filter(Boolean);
    const overdue = t.endDate && new Date(t.endDate) < now;
    people.forEach((p) => {
      if (!perPerson.has(p)) perPerson.set(p, { overdue: [], stalled: [] });
      perPerson.get(p)[overdue ? 'overdue' : 'stalled'].push(t.issueKey || t.taskName);
    });
  });

  let sent = 0;
  for (const [name, { overdue, stalled }] of perPerson) {
    const parts = [];
    if (overdue.length) parts.push(`${overdue.length} overdue (${overdue.slice(0, 3).join(', ')}${overdue.length > 3 ? '…' : ''})`);
    if (stalled.length) parts.push(`${stalled.length} with no movement for 3+ days (${stalled.slice(0, 3).join(', ')}${stalled.length > 3 ? '…' : ''})`);
    // eslint-disable-next-line no-await-in-loop
    sent += await notifyNames([name], `IT reminder: ${parts.join(' and ')}.`);
  }

  // Team summary for the IT Manager and team leads.
  const totalOverdue = [...perPerson.values()].reduce((s, p) => s + p.overdue.length, 0);
  const totalStalled = [...perPerson.values()].reduce((s, p) => s + p.stalled.length, 0);
  if (totalOverdue || totalStalled) {
    const leads = await User.find({ role: { $regex: /^(it ?manager|it ?admin|it ?team ?leader|it ?leader)$/i } }).select('_id').lean();
    if (leads.length) {
      await Notification.insertMany(leads.map((u) => ({
        user: u._id,
        text: `IT team today: ${totalOverdue} overdue, ${totalStalled} stalled across ${perPerson.size} people.`,
        type: 'it_reminder',
        category: 'it',
        link: '/it?tab=performance',
      })));
      sent += leads.length;
    }
  }
  return sent;
};

const peopleOf = (t) => ((t.assignedTo || []).length ? t.assignedTo : [t.taskLeader].filter(Boolean));
const ref = (t) => t.issueKey || `"${String(t.taskName || 'Untitled').slice(0, 40)}"`;

/**
 * Morning digest of side tasks for a lead: what is late (by person) and what
 * is waiting for their review. Returns '' when there is nothing to say.
 */
const buildSideTaskDigest = (tasks, now = new Date(), mayReview = () => true) => {
  const open = tasks.filter((t) => t.taskKind === 'quick' && isOpen(t));
  const waiting = open.filter((t) => t.workflowStatus === 'submitted' && mayReview(t));
  const late = open.filter((t) => t.workflowStatus !== 'submitted' && t.endDate && new Date(t.endDate) < now);
  if (!waiting.length && !late.length) return '';
  const byPerson = new Map();
  late.forEach((t) => {
    const who = peopleOf(t).join(', ') || 'Unassigned';
    if (!byPerson.has(who)) byPerson.set(who, []);
    byPerson.get(who).push(ref(t));
  });
  const parts = [];
  if (late.length) {
    const people = [...byPerson].slice(0, 4).map(([who, refs]) => `${who}: ${refs.slice(0, 2).join(', ')}${refs.length > 2 ? ` +${refs.length - 2}` : ''}`);
    parts.push(`${late.length} overdue (${people.join('; ')}${byPerson.size > 4 ? '; …' : ''})`);
  }
  if (waiting.length) parts.push(`${waiting.length} waiting for your review`);
  return `Side tasks today: ${parts.join(' and ')}.`;
};

/** Send each IT lead the side-task digest. The Team Leader never sees the Manager's own tasks. */
const sendSideTaskDigests = async (now = new Date()) => {
  const { isItLeaderRole, getManagerAliases, isHiddenFromLeader } = require('./itRoles');
  const tasks = await ITTask.find({
    taskKind: 'quick',
    status: { $ne: 'done' },
    workflowStatus: { $nin: ['completed', 'approved'] },
    intakeStatus: { $nin: ['new', 'declined'] },
  }).select('taskName issueKey taskKind assignedTo taskLeader endDate workflowStatus status intakeStatus createdBy recurringDuty auditLog.action auditLog.actorRole auditLog.from auditLog.to').lean();
  if (!tasks.length) return 0;
  const leads = await User.find({ role: { $regex: /^(it ?manager|it ?admin|it ?team ?leader|it ?leader)$/i } })
    .select('_id role fullName username email').lean();
  const managerAliases = await getManagerAliases();
  const docs = [];
  const rules = require('./itLeaderRules');
  for (const u of leads) {
    const leader = isItLeaderRole(u.role);
    // eslint-disable-next-line no-await-in-loop
    const [seen, rights] = leader ? await Promise.all([rules.sideTaskFilter(u), Promise.all(tasks.map((t) => rules.rightsFor(u, t)))]) : [() => true, []];
    const mayReview = (t) => !leader || rights[tasks.indexOf(t)].signOff;
    const mine = [u._id, u.fullName, u.username, u.email].filter(Boolean).map((v) => String(v).trim().toLowerCase());
    const visible = isItLeaderRole(u.role) ? tasks.filter((t) => !isHiddenFromLeader(t, managerAliases, mine) && seen(t)) : tasks;
    const text = buildSideTaskDigest(visible, now, mayReview);
    if (text) docs.push({ user: u._id, text, type: 'it_reminder', category: 'it', link: '/it?tab=sidetasks' });
  }
  if (docs.length) await Notification.insertMany(docs);
  return docs.length;
};

/**
 * Daily job: runs once per day across all servers (claimed atomically in the
 * database). Triggered by Vercel Cron and, as a fallback, by the first IT
 * dashboard load of the day.
 */
let lastCheckedDay = '';
const runDailyJobs = async ({ force = false } = {}) => {
  const today = todayStr();
  if (!force && lastCheckedDay === today) return { skipped: true };
  lastCheckedDay = today;
  if (!force) {
    try {
      await ITIntegration.findOneAndUpdate(
        { provider: 'daily-jobs', 'meta.lastRun': { $ne: today } },
        { $set: { 'meta.lastRun': today, connectedAt: new Date() } },
        { upsert: true },
      );
    } catch (error) {
      if (error.code === 11000) return { skipped: true }; // already ran today
      throw error;
    }
  }
  const created = await generateAllDuties(today);
  const reminders = await sendReminders();
  const sideTaskDigests = await sendSideTaskDigests().catch((error) => {
    console.error('Side task digest failed:', error.message);
    return 0;
  });
  const offboardings = await require('./itTemplates').startPendingOffboardings();
  return { today, created, reminders, sideTaskDigests, offboardings };
};

module.exports = {
  todayStr,
  addDays,
  nextOccurrence,
  describeSchedule,
  generateForDuty,
  generateAllDuties,
  sendReminders,
  buildSideTaskDigest,
  sendSideTaskDigests,
  runDailyJobs,
};
