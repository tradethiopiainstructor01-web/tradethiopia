// One way in for work asked of IT, and one meaning of "due".
//
// The IT request form and Customer Success support tickets both land in the IT
// Requests inbox, with the same response and resolution targets. Every task has a
// due date so "late" is judged the same way everywhere: requests use their
// resolution target, sprint issues the sprint's end, side tasks a default by priority.

const HOUR = 3600000;
const DAY = 24 * HOUR;

// Response / resolution targets in hours, by priority (calendar time).
const SLA_HOURS = {
  urgent: [2, 24],
  high: [4, 48],
  normal: [24, 72],
  low: [48, 168],
};
const PRIORITIES = Object.keys(SLA_HOURS);

// Older screens say "critical" or "medium".
const intakePriority = (value) => {
  const p = String(value || '').toLowerCase();
  if (p === 'critical' || p === 'highest' || p === 'blocker') return 'urgent';
  if (p === 'medium') return 'normal';
  return PRIORITIES.includes(p) ? p : 'normal';
};

const slaFor = (priority, now = new Date()) => {
  const [respH, resolveH] = SLA_HOURS[intakePriority(priority)];
  return { responseDueAt: new Date(now.getTime() + respH * HOUR), resolutionDueAt: new Date(now.getTime() + resolveH * HOUR) };
};

// Side tasks given without a date get one, so they can be late like everything else.
const SIDE_TASK_DAYS = { urgent: 1, high: 3, normal: 7, low: 14 };
const defaultSideTaskDue = (priority, from = new Date()) => new Date(from.getTime() + SIDE_TASK_DAYS[intakePriority(priority)] * DAY);

// Where a request stands in the inbox, for tickets saved before they had an intake status.
const intakeOf = (task = {}) => {
  if (task.intakeStatus) return task.intakeStatus;
  const assigned = (task.assignedTo || []).length || task.taskLeader;
  return !assigned && (!task.supportStatus || task.supportStatus === 'requested') ? 'new' : 'accepted';
};

// Puts right support tickets saved before they joined the inbox. Safe to run again.
const syncExistingTickets = async (ITTask) => {
  const tickets = await ITTask.find({ category: 'Support Ticket', intakeStatus: { $in: ['', null] } })
    .select('assignedTo taskLeader supportStatus project taskKind endDate sla').lean();
  let changed = 0;
  for (const t of tickets) {
    const set = { intakeStatus: intakeOf(t) };
    if (!t.project) set.taskKind = 'quick';
    if (!t.endDate && t.sla?.resolutionDueAt) set.endDate = t.sla.resolutionDueAt;
    // eslint-disable-next-line no-await-in-loop
    const r = await ITTask.updateOne({ _id: t._id }, { $set: set }, { timestamps: false });
    changed += r.modifiedCount || 0;
  }
  return changed;
};

module.exports = {
  HOUR, DAY, SLA_HOURS, PRIORITIES, SIDE_TASK_DAYS, intakePriority, slaFor, defaultSideTaskDue, intakeOf, syncExistingTickets,
};
