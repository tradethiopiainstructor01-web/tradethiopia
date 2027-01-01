const mongoose = require('mongoose');
const User = require('../models/user.model');
const Task = require('../models/Task');
const ITTask = require('../models/ITTask');
const CooDirective = require('../models/CooDirective');
const DepartmentReport = require('../models/DepartmentReport');
const EmployeeRequest = require('../models/EmployeeRequest');
const Notification = require('../models/Notification');
const { departmentOf, currentMonth } = require('../services/departmentReportService');
const { canonicalDepartment } = require('../constants/organization');
const svc = require('../services/cooCommandService');
const { DONE_FILTER, OPEN_FILTER } = require('../services/itStatus');

const OPEN_TASK = ['Pending', 'In Progress'];
const nameOf = (user) => user?.fullName || user?.username || 'Someone';
const idOf = (value) => String(value?._id || value || '');

const fail = (res, error) => {
  console.error('COO command:', error);
  res.status(500).json({ message: 'Could not load this right now' });
};

// Reads of the whole company are cheap enough to do at once; a missing collection never stops the page.
const safe = async (promise, fallback) => {
  try { return await promise; } catch (error) { console.error('COO command read:', error.message); return fallback; }
};

const loadSnapshot = async (now = new Date()) => {
  const since30 = new Date(now.getTime() - 30 * svc.DAY);
  const lastMonth = svc.previousMonth(currentMonth(now));
  const users = await User.find({ status: 'active', resignedAt: null })
    .select('fullName username role department jobTitle').lean();
  const ids = users.map((u) => u._id);

  const [openTasks, doneTasks, itOpen, itDone, directives, reports, requests] = await Promise.all([
    safe(Task.find({ assignedTo: { $in: ids }, status: { $in: OPEN_TASK } })
      .select('title assignedTo status priority dueDate').lean(), []),
    safe(Task.find({ assignedTo: { $in: ids }, status: 'Completed', completedAt: { $gte: since30 } })
      .select('assignedTo').lean(), []),
    safe(ITTask.find({ ...OPEN_FILTER, intakeStatus: { $nin: ['new', 'declined'] } })
      .select('taskName assignedTo status priority endDate workflowStatus').lean(), []),
    safe(ITTask.find({ $and: [DONE_FILTER, { $or: [{ finishedAt: { $gte: since30 } }, { resolvedAt: { $gte: since30 } }] }] })
      .select('assignedTo').lean(), []),
    safe(CooDirective.find({
      $or: [{ status: { $nin: ['done', 'cancelled'] } }, { updatedAt: { $gte: new Date(now.getTime() - 90 * svc.DAY) } }],
    }).sort({ createdAt: -1 }).lean(), []),
    safe(DepartmentReport.find({ month: { $in: [lastMonth, currentMonth(now)] } })
      .select('department month submittedAt').lean(), []),
    safe(EmployeeRequest.aggregate([
      { $match: { status: { $in: ['pending_manager', 'pending_hr'] } } },
      { $group: { _id: '$department', count: { $sum: 1 } } },
    ]), []),
  ]);

  const departments = new Map(svc.DEPARTMENTS.map((name) => [name, {
    name, members: [], leaders: [], tasks: [], doneLast30: 0, directives: [], pendingRequests: 0,
  }]));
  const people = new Map();
  users.forEach((user) => {
    const dept = svc.memberDepartment(user);
    const person = {
      _id: idOf(user), name: nameOf(user), role: user.role, jobTitle: user.jobTitle || '', department: dept,
      isLeader: Boolean(dept && departmentOf(user.role) === dept), open: 0, overdue: 0, doneLast30: 0,
    };
    people.set(person._id, person);
    if (!dept) return;
    departments.get(dept).members.push(person);
    if (person.isLeader) departments.get(dept).leaders.push(person);
  });

  const isOver = (due) => svc.isOverdue(due, now);
  openTasks.forEach((t) => {
    const person = people.get(idOf(t.assignedTo));
    if (!person?.department) return;
    person.open += 1;
    if (isOver(t.dueDate)) person.overdue += 1;
    departments.get(person.department).tasks.push({
      _id: idOf(t), source: 'Task', title: t.title, who: person.name, status: t.status,
      priority: String(t.priority || '').toLowerCase(), dueDate: t.dueDate || null, overdue: isOver(t.dueDate),
    });
  });
  doneTasks.forEach((t) => {
    const person = people.get(idOf(t.assignedTo));
    if (!person?.department) return;
    person.doneLast30 += 1;
    departments.get(person.department).doneLast30 += 1;
  });

  // IT work lives in its own tracker and always belongs to IT.
  const it = departments.get('IT');
  let unassignedIt = 0;
  itOpen.forEach((t) => {
    const assignees = (t.assignedTo || []).map((a) => people.get(String(a))).filter(Boolean);
    if (!assignees.length) unassignedIt += 1;
    assignees.forEach((p) => { p.open += 1; if (isOver(t.endDate)) p.overdue += 1; });
    it.tasks.push({
      _id: idOf(t), source: 'IT', title: t.taskName || 'IT task', who: assignees.map((p) => p.name).join(', ') || 'Unassigned',
      status: t.workflowStatus || t.status, priority: String(t.priority || '').toLowerCase(),
      dueDate: t.endDate || null, overdue: isOver(t.endDate),
    });
  });
  itDone.forEach((t) => {
    it.doneLast30 += 1;
    (t.assignedTo || []).forEach((a) => { const p = people.get(String(a)); if (p) p.doneLast30 += 1; });
  });

  directives.forEach((d) => {
    const dept = departments.get(d.department);
    if (dept) dept.directives.push(shapeDirective(d, now));
  });
  requests.forEach((row) => {
    const dept = departments.get(svc.departmentName(canonicalDepartment(String(row._id || ''))));
    if (dept) dept.pendingRequests += row.count;
  });
  const sent = new Set(reports.filter((r) => r.submittedAt).map((r) => `${r.month}:${r.department}`));

  const list = [...departments.values()].map((dept) => {
    const open = dept.directives.filter(svc.isOpenDirective);
    const stats = {
      headcount: dept.members.length,
      leaders: dept.leaders.length,
      openTasks: dept.tasks.length,
      overdueTasks: dept.tasks.filter((t) => t.overdue).length,
      doneLast30: dept.doneLast30,
      openDirectives: open.length,
      overdueDirectives: open.filter((d) => d.overdue).length,
      unacknowledged: open.filter((d) => svc.unacknowledgedLong(d, now)).length,
      blockedItems: open.reduce((sum, d) => sum + d.items.filter((i) => i.status === 'blocked').length, 0),
      unassignedIt: dept.name === 'IT' ? unassignedIt : 0,
      pendingRequests: dept.pendingRequests,
      lastMonth,
      lastReportMissing: !sent.has(`${lastMonth}:${dept.name}`),
      thisMonthReportSent: sent.has(`${currentMonth(now)}:${dept.name}`),
      orderProgress: open.length ? Math.round(open.reduce((s, d) => s + d.progress, 0) / open.length) : null,
    };
    return { ...dept, stats, health: svc.assessHealth(stats, now) };
  });
  return { departments: list, lastMonth, generatedAt: now.toISOString() };
};

const shapeDirective = (d, now = new Date()) => ({
  ...d,
  _id: idOf(d),
  progress: svc.progressOf(d),
  overdue: svc.isOpenDirective(d) && svc.isOverdue(d.dueDate, now),
  items: (d.items || []).map((i) => ({
    ...i, _id: idOf(i), assignee: i.assignee ? idOf(i.assignee) : null,
    overdue: i.status !== 'done' && svc.isOverdue(i.dueDate, now),
  })),
});

const summaryOf = (dept) => ({
  name: dept.name,
  headcount: dept.stats.headcount,
  leaders: dept.leaders.map((p) => p.name),
  stats: dept.stats,
  health: dept.health,
});

// GET /departments: every department at a glance, with the company totals.
const overview = async (req, res) => {
  try {
    const snapshot = await loadSnapshot();
    const departments = snapshot.departments.map(summaryOf);
    const sum = (key) => departments.reduce((s, d) => s + (d.stats[key] || 0), 0);
    res.json({
      generatedAt: snapshot.generatedAt,
      lastMonth: snapshot.lastMonth,
      totals: {
        headcount: sum('headcount'),
        openTasks: sum('openTasks'),
        overdueTasks: sum('overdueTasks'),
        doneLast30: sum('doneLast30'),
        openDirectives: sum('openDirectives'),
        overdueDirectives: sum('overdueDirectives'),
        atRisk: departments.filter((d) => d.health.level === 'at_risk').length,
        watch: departments.filter((d) => d.health.level === 'watch').length,
        averageHealth: departments.length ? Math.round(departments.reduce((s, d) => s + d.health.score, 0) / departments.length) : 0,
      },
      departments,
      topRisks: departments
        .flatMap((d) => d.health.risks.map((r) => ({ ...r, department: d.name })))
        .filter((r) => r.severity !== 'low')
        .slice(0, 12),
    });
  } catch (error) { fail(res, error); }
};

// GET /departments/:name: one department in full.
const departmentDetail = async (req, res) => {
  try {
    const name = svc.departmentName(req.params.name);
    if (!name) return res.status(404).json({ message: 'Unknown department' });
    const snapshot = await loadSnapshot();
    const dept = snapshot.departments.find((d) => d.name === name);
    const rank = { urgent: 0, high: 1, medium: 2, normal: 2, low: 3 };
    const byDue = (a, b) => (new Date(a.dueDate || 8.64e15) - new Date(b.dueDate || 8.64e15));
    const statusCounts = dept.tasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] || 0) + 1; return acc; }, {});
    res.json({
      ...summaryOf(dept),
      members: dept.members.sort((a, b) => (b.isLeader - a.isLeader) || (b.overdue - a.overdue) || (b.open - a.open)),
      statusCounts,
      overdueWork: [
        ...dept.tasks.filter((t) => t.overdue),
        ...dept.directives.filter(svc.isOpenDirective).flatMap((d) => d.items.filter((i) => i.overdue).map((i) => ({
          _id: i._id, source: 'COO order', title: `${i.title} — ${d.title}`, who: i.assigneeName || 'Unassigned',
          status: i.status, priority: d.priority, dueDate: i.dueDate, overdue: true,
        }))),
      ].sort(byDue).slice(0, 30),
      urgentWork: dept.tasks.filter((t) => !t.overdue && (rank[t.priority] ?? 9) <= 1).sort(byDue).slice(0, 15),
      directives: dept.directives,
    });
  } catch (error) { fail(res, error); }
};

const notify = async (userIds, text, directive, extra = {}) => {
  const unique = [...new Set(userIds.map(String))].filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (!unique.length) return;
  await Notification.insertMany(unique.map((user) => ({
    user,
    text,
    type: 'coo_directive',
    category: 'coo',
    link: extra.link || `/coo-orders?id=${directive._id}`,
    targetId: directive._id,
    // High and urgent orders pop up on the desktop; only new work and blocks, not every comment.
    metadata: { priority: directive.priority, urgent: Boolean(extra.urgent) && ['high', 'urgent'].includes(directive.priority), department: directive.department, directiveId: String(directive._id) },
  }))).catch((error) => console.error('COO notification failed:', error.message));
};

const leadersOf = async (department) => {
  const users = await User.find({ status: 'active', resignedAt: null }).select('role').lean();
  return users.filter((u) => departmentOf(u.role) === department).map((u) => u._id);
};

// Who may see an order: executives, the department's managers, and the people given part of it.
const accessTo = (user, directive) => {
  if (svc.isExecutive(user)) return 'executive';
  if (svc.isLeaderOf(user, directive.department)) return 'leader';
  if ((directive.items || []).some((i) => idOf(i.assignee) === idOf(user))) return 'assignee';
  return null;
};

const findDirective = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) { res.status(404).json({ message: 'Order not found' }); return null; }
  const directive = await CooDirective.findById(req.params.id);
  if (!directive) { res.status(404).json({ message: 'Order not found' }); return null; }
  const access = accessTo(req.user, directive);
  if (!access) { res.status(403).json({ message: 'This order is not for you' }); return null; }
  return { directive, access };
};

const settleAndSave = async (directive) => {
  const before = directive.status;
  directive.status = svc.settledStatus(directive);
  if (directive.status === 'done' && before !== 'done') directive.completedAt = new Date();
  if (directive.status !== 'done') directive.completedAt = null;
  await directive.save();
  return before;
};

// GET /directives: what this person may see. Executives see everything; managers their department; staff their own pieces.
const listDirectives = async (req, res) => {
  try {
    const filter = {};
    const mine = departmentOf(req.user.role);
    if (!svc.isExecutive(req.user)) {
      filter.$or = [{ 'items.assignee': req.user._id }];
      if (mine) filter.$or.push({ department: mine });
    }
    if (req.query.department) {
      const name = svc.departmentName(req.query.department);
      if (name) filter.department = name;
    }
    if (req.query.status === 'open') filter.status = { $nin: ['done', 'cancelled'] };
    else if (['issued', 'acknowledged', 'in_progress', 'done', 'cancelled'].includes(req.query.status)) filter.status = req.query.status;
    const rows = await CooDirective.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({
      role: svc.isExecutive(req.user) ? 'executive' : mine ? 'leader' : 'member',
      department: mine,
      directives: rows.map((d) => ({ ...shapeDirective(d), access: accessTo(req.user, d) })),
    });
  } catch (error) { fail(res, error); }
};

// POST /directives: the COO gives a department a plan or an order.
const createDirective = async (req, res) => {
  try {
    const { fields, error } = svc.readDirective(req.body);
    if (error) return res.status(400).json({ message: error });
    const directive = await CooDirective.create({
      ...fields, issuedBy: req.user._id, issuedByName: nameOf(req.user), status: 'issued',
    });
    const leaders = await leadersOf(directive.department);
    await notify(leaders, `New ${directive.kind} from the COO: ${directive.title}`, directive, { urgent: true });
    res.status(201).json({ directive: shapeDirective(directive.toObject()), notified: leaders.length });
  } catch (error) { fail(res, error); }
};

// PATCH /directives/:id: the COO edits, cancels, reopens or closes an order.
const updateDirective = async (req, res) => {
  try {
    const found = await findDirective(req, res);
    if (!found) return;
    const { directive, access } = found;
    if (access !== 'executive') return res.status(403).json({ message: 'Only the COO can change the order itself' });
    const { fields, error } = svc.readDirective(req.body, { partial: true });
    if (error) return res.status(400).json({ message: error });
    Object.assign(directive, fields);
    if (req.body.status === 'cancelled' || req.body.status === 'done') {
      directive.status = req.body.status;
    } else if (req.body.status === 'reopen' || svc.isOpenDirective(directive)) {
      // Reopening works out again how far the department has got.
      directive.status = svc.settledStatus({ acknowledgedAt: directive.acknowledgedAt, items: directive.items, status: 'issued' });
    }
    directive.completedAt = directive.status === 'done' ? (directive.completedAt || new Date()) : null;
    await directive.save();
    if (req.body.status === 'cancelled') {
      await notify(await leadersOf(directive.department), `COO cancelled: ${directive.title}`, directive);
    }
    res.json({ directive: shapeDirective(directive.toObject()) });
  } catch (error) { fail(res, error); }
};

// POST /directives/:id/acknowledge: the department manager takes the order on.
const acknowledge = async (req, res) => {
  try {
    const found = await findDirective(req, res);
    if (!found) return;
    const { directive, access } = found;
    if (access !== 'leader') return res.status(403).json({ message: 'Only the department manager can take this on' });
    if (directive.status === 'cancelled') return res.status(400).json({ message: 'This order was cancelled' });
    if (!directive.acknowledgedAt) {
      directive.acknowledgedAt = new Date();
      directive.acknowledgedBy = req.user._id;
      directive.acknowledgedByName = nameOf(req.user);
      await settleAndSave(directive);
      await notify([directive.issuedBy], `${nameOf(req.user)} (${directive.department}) took on: ${directive.title}`, directive, { link: '/coo-dashboard?view=orders' });
    }
    res.json({ directive: shapeDirective(directive.toObject()) });
  } catch (error) { fail(res, error); }
};

const readItem = async (body, { partial = false } = {}) => {
  const out = {};
  if (!partial || body.title !== undefined) {
    out.title = svc.cleanText(body.title, 300);
    if (!out.title) return { error: 'Describe the piece of work' };
  }
  if (!partial || body.assignee !== undefined) {
    if (body.assignee) {
      if (!mongoose.Types.ObjectId.isValid(body.assignee)) return { error: 'Choose someone from the team' };
      const person = await User.findById(body.assignee).select('fullName username status resignedAt').lean();
      if (!person || person.status !== 'active' || person.resignedAt) return { error: 'That person is not an active member of staff' };
      out.assignee = person._id;
      out.assigneeName = nameOf(person);
    } else {
      out.assignee = null;
      out.assigneeName = '';
    }
  }
  if (!partial || body.dueDate !== undefined) {
    const due = body.dueDate ? new Date(body.dueDate) : null;
    if (due && Number.isNaN(due.getTime())) return { error: 'The due date is not a date' };
    out.dueDate = due;
  }
  if (body.status !== undefined) {
    if (!svc.ITEM_STATUSES.includes(body.status)) return { error: 'Unknown status' };
    out.status = body.status;
  }
  if (body.note !== undefined) out.note = svc.cleanText(body.note, 1000);
  return { fields: out };
};

// POST /directives/:id/items: the manager breaks the order down and gives a piece to someone.
const addItem = async (req, res) => {
  try {
    const found = await findDirective(req, res);
    if (!found) return;
    const { directive, access } = found;
    if (access !== 'leader' && access !== 'executive') return res.status(403).json({ message: 'Only the department manager can break this down' });
    if (directive.status === 'cancelled') return res.status(400).json({ message: 'This order was cancelled' });
    const { fields, error } = await readItem(req.body);
    if (error) return res.status(400).json({ message: error });
    if (directive.items.length >= 100) return res.status(400).json({ message: 'An order can have up to 100 pieces of work' });
    directive.items.push({ ...fields, status: fields.status || 'todo', updatedAt: new Date() });
    if (access === 'leader' && !directive.acknowledgedAt) {
      directive.acknowledgedAt = new Date();
      directive.acknowledgedBy = req.user._id;
      directive.acknowledgedByName = nameOf(req.user);
    }
    await settleAndSave(directive);
    if (fields.assignee && idOf(fields.assignee) !== idOf(req.user)) {
      await notify([fields.assignee], `${nameOf(req.user)} gave you work on "${directive.title}": ${fields.title}`, directive, { urgent: true });
    }
    res.status(201).json({ directive: shapeDirective(directive.toObject()) });
  } catch (error) { fail(res, error); }
};

// PATCH /directives/:id/items/:itemId: the manager changes a piece; the person doing it updates its status and note.
const updateItem = async (req, res) => {
  try {
    const found = await findDirective(req, res);
    if (!found) return;
    const { directive, access } = found;
    const item = directive.items.id(req.params.itemId);
    if (!item) return res.status(404).json({ message: 'That piece of work is not in this order' });
    const ownsItem = idOf(item.assignee) === idOf(req.user);
    if (access === 'assignee' && !ownsItem) return res.status(403).json({ message: 'This piece of work is someone else\'s' });
    const body = access === 'assignee' || (ownsItem && access !== 'leader' && access !== 'executive')
      ? { status: req.body.status, note: req.body.note }
      : req.body;
    const { fields, error } = await readItem(body, { partial: true });
    if (error) return res.status(400).json({ message: error });
    Object.entries(fields).forEach(([k, v]) => { if (v !== undefined) item[k] = v; });
    item.doneAt = item.status === 'done' ? (item.doneAt || new Date()) : null;
    item.updatedAt = new Date();
    const before = await settleAndSave(directive);
    if (directive.status === 'done' && before !== 'done') {
      await notify([directive.issuedBy], `${directive.department} finished: ${directive.title}`, directive, { link: '/coo-dashboard?view=orders' });
    } else if (item.status === 'blocked') {
      const leaders = await leadersOf(directive.department);
      await notify([...leaders, directive.issuedBy].filter((id) => idOf(id) !== idOf(req.user)),
        `Blocked on "${directive.title}": ${item.title}${item.note ? ` — ${item.note}` : ''}`, directive);
    }
    res.json({ directive: shapeDirective(directive.toObject()) });
  } catch (error) { fail(res, error); }
};

const removeItem = async (req, res) => {
  try {
    const found = await findDirective(req, res);
    if (!found) return;
    const { directive, access } = found;
    if (access !== 'leader' && access !== 'executive') return res.status(403).json({ message: 'Only the department manager can remove work' });
    const item = directive.items.id(req.params.itemId);
    if (!item) return res.status(404).json({ message: 'That piece of work is not in this order' });
    item.deleteOne();
    await settleAndSave(directive);
    res.json({ directive: shapeDirective(directive.toObject()) });
  } catch (error) { fail(res, error); }
};

// POST /directives/:id/updates: a note on the order's timeline, for everyone on it.
const addUpdate = async (req, res) => {
  try {
    const found = await findDirective(req, res);
    if (!found) return;
    const { directive } = found;
    const text = svc.cleanText(req.body?.text, 2000);
    if (!text) return res.status(400).json({ message: 'Write something first' });
    directive.updates.push({ by: req.user._id, byName: nameOf(req.user), text, at: new Date() });
    await directive.save();
    const leaders = await leadersOf(directive.department);
    const everyone = [directive.issuedBy, ...leaders, ...directive.items.map((i) => i.assignee).filter(Boolean)];
    await notify(everyone.filter((id) => idOf(id) !== idOf(req.user)), `${nameOf(req.user)} on "${directive.title}": ${text.slice(0, 140)}`, directive);
    res.status(201).json({ directive: shapeDirective(directive.toObject()) });
  } catch (error) { fail(res, error); }
};

// GET /team: the people a manager can give work to (executives may pass ?department=).
const team = async (req, res) => {
  try {
    const department = svc.isExecutive(req.user)
      ? svc.departmentName(req.query.department)
      : departmentOf(req.user.role);
    if (!department) return res.status(403).json({ message: 'Only department managers have a team here' });
    const users = await User.find({ status: 'active', resignedAt: null }).select('fullName username role department jobTitle').lean();
    res.json({
      department,
      members: users.filter((u) => svc.memberDepartment(u) === department)
        .map((u) => ({ _id: idOf(u), name: nameOf(u), role: u.role, jobTitle: u.jobTitle || '' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  } catch (error) { fail(res, error); }
};

const requireExecutive = (req, res, next) => (svc.isExecutive(req.user) ? next() : res.status(403).json({ message: 'Only the COO, CEO or an administrator can see this' }));

module.exports = {
  loadSnapshot,
  overview,
  departmentDetail,
  listDirectives,
  createDirective,
  updateDirective,
  acknowledge,
  addItem,
  updateItem,
  removeItem,
  addUpdate,
  team,
  requireExecutive,
};
