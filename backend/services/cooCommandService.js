// The COO's view of every department: who works there, how their work is going,
// what is at risk, and the plans and orders the COO has given them.

const { DEPARTMENTS, departmentOf } = require('./departmentReportService');
const { keyOf, canonicalDepartment } = require('../constants/organization');

const DAY = 24 * 60 * 60 * 1000;

// Roles that work in each department, for people whose department was never filled in.
const STAFF_ROLES = {
  Sales: ['sales', 'salesmanager'],
  'Customer Success': ['customerservice', 'customersuccessmanager', 'reception'],
  Finance: ['finance'],
  HR: ['hr'],
  IT: ['it', 'itofficer', 'itstaff', 'itteamleader', 'itleader', 'itmanager', 'itadmin'],
  'Social Media': ['socialmediamanager', 'socialmedia'],
  'Tradex TV': ['tradextv', 'tetv'],
  ENISRA: ['enisra', 'ensra'],
  Tessbin: ['tessbinadmin', 'tessbin', 'instructor'],
};

const DEPARTMENT_BY_KEY = new Map(DEPARTMENTS.map((name) => [keyOf(name), name]));
const departmentName = (value) => DEPARTMENT_BY_KEY.get(keyOf(value)) || null;

// The department a person works in: what HR recorded, else what their role says.
const memberDepartment = (user = {}) => {
  const recorded = user.department ? departmentName(canonicalDepartment(user.department)) : null;
  if (recorded) return recorded;
  const role = keyOf(user.role);
  return DEPARTMENTS.find((name) => STAFF_ROLES[name].includes(role)) || null;
};

const isLeaderOf = (user, department) => Boolean(user && department && departmentOf(user.role) === department);

const EXECUTIVE_ROLES = ['coo', 'coo2', '2coo', 'ceo', 'admin'];
const isExecutive = (user) => EXECUTIVE_ROLES.includes(keyOf(user?.role));

const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const ITEM_STATUSES = ['todo', 'doing', 'done', 'blocked'];

const isOverdue = (dueDate, now = new Date()) => Boolean(dueDate) && new Date(dueDate).getTime() < now.getTime();

// Share of the breakdown that is done, 0-100. Nothing broken down yet counts as 0,
// unless the whole order was marked done.
const progressOf = (directive = {}) => {
  if (directive.status === 'done') return 100;
  const items = directive.items || [];
  if (!items.length) return 0;
  return Math.round((items.filter((i) => i.status === 'done').length / items.length) * 100);
};

// An order moves along by itself as the department works on it; cancelled stays cancelled.
const settledStatus = (directive = {}) => {
  if (directive.status === 'cancelled') return 'cancelled';
  const items = directive.items || [];
  if (items.length && items.every((i) => i.status === 'done')) return 'done';
  if (directive.status === 'done' && !items.length) return 'done';
  if (items.some((i) => i.status === 'doing' || i.status === 'done')) return 'in_progress';
  if (directive.acknowledgedAt || items.length) return 'acknowledged';
  return 'issued';
};

const isOpenDirective = (d) => d.status !== 'done' && d.status !== 'cancelled';

// What could go wrong in a department, worst first, and a 0-100 health score from it.
const assessHealth = (stats = {}, now = new Date()) => {
  const risks = [];
  const add = (severity, area, message) => risks.push({ severity, area, message });
  const {
    headcount = 0, leaders = 0, openTasks = 0, overdueTasks = 0, doneLast30 = 0,
    openDirectives = 0, overdueDirectives = 0, unacknowledged = 0, blockedItems = 0,
    unassignedIt = 0, pendingRequests = 0, lastReportMissing = false, lastMonth = '',
  } = stats;

  if (!headcount) add('high', 'people', 'No active staff recorded in this department');
  if (!leaders) add('high', 'people', 'No manager account — orders from the COO have no one to receive them');
  if (overdueDirectives) add('high', 'orders', `${overdueDirectives} COO order${overdueDirectives > 1 ? 's are' : ' is'} past the due date`);
  if (overdueTasks && openTasks && overdueTasks / openTasks >= 0.3) {
    add('high', 'tasks', `${overdueTasks} of ${openTasks} open tasks are overdue`);
  } else if (overdueTasks) {
    add('medium', 'tasks', `${overdueTasks} task${overdueTasks > 1 ? 's are' : ' is'} overdue`);
  }
  if (unacknowledged) add('medium', 'orders', `${unacknowledged} order${unacknowledged > 1 ? 's have' : ' has'} not been picked up for over 2 days`);
  if (blockedItems) add('medium', 'orders', `${blockedItems} piece${blockedItems > 1 ? 's' : ''} of work marked blocked`);
  if (unassignedIt) add('medium', 'tasks', `${unassignedIt} IT task${unassignedIt > 1 ? 's have' : ' has'} no one assigned`);
  if (lastReportMissing) add('medium', 'reporting', `Monthly report for ${lastMonth} was not sent`);
  if (openTasks && !doneLast30) add('low', 'tasks', 'Open tasks but nothing finished in the last 30 days');
  if (pendingRequests >= 5) add('low', 'people', `${pendingRequests} leave or handover requests waiting for a decision`);
  if (headcount && openTasks / headcount > 8) add('low', 'people', `Heavy load: about ${Math.round(openTasks / headcount)} open tasks per person`);

  const weight = { high: 20, medium: 10, low: 4 };
  const score = Math.max(0, Math.min(100, 100 - risks.reduce((sum, r) => sum + weight[r.severity], 0)));
  const level = score >= 80 ? 'good' : score >= 55 ? 'watch' : 'at_risk';
  const order = { high: 0, medium: 1, low: 2 };
  risks.sort((a, b) => order[a.severity] - order[b.severity]);
  return { score, level, risks, checkedAt: now.toISOString() };
};

const unacknowledgedLong = (d, now = new Date()) => d.status === 'issued' && now - new Date(d.createdAt) > 2 * DAY;

const previousMonth = (month) => {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, number - 2, 1));
  return date.toISOString().slice(0, 7);
};

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Reads the fields a COO may set on an order; anything else is ignored.
const readDirective = (body = {}, { partial = false } = {}) => {
  const out = {};
  if (!partial || body.title !== undefined) {
    out.title = cleanText(body.title, 200);
    if (!out.title) return { error: 'Give the order a title' };
  }
  if (!partial || body.description !== undefined) out.description = cleanText(body.description, 4000);
  if (!partial || body.kind !== undefined) {
    out.kind = body.kind === 'plan' ? 'plan' : 'order';
  }
  if (!partial || body.department !== undefined) {
    out.department = departmentName(body.department);
    if (!out.department) return { error: 'Choose a department' };
  }
  if (!partial || body.priority !== undefined) {
    out.priority = PRIORITIES.includes(body.priority) ? body.priority : 'normal';
  }
  if (!partial || body.dueDate !== undefined) {
    if (body.dueDate) {
      const due = new Date(body.dueDate);
      if (Number.isNaN(due.getTime())) return { error: 'The due date is not a date' };
      out.dueDate = due;
    } else {
      out.dueDate = null;
    }
  }
  return { fields: out };
};

module.exports = {
  DAY,
  DEPARTMENTS,
  STAFF_ROLES,
  PRIORITIES,
  ITEM_STATUSES,
  departmentName,
  memberDepartment,
  isLeaderOf,
  isExecutive,
  isOverdue,
  progressOf,
  settledStatus,
  isOpenDirective,
  assessHealth,
  unacknowledgedLong,
  previousMonth,
  cleanText,
  readDirective,
};
