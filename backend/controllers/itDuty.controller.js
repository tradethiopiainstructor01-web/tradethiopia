const ITRecurringDuty = require('../models/ITRecurringDuty');
const { endOfDueDay, finishedOnTime } = require('../services/itFinishTime');
const ITTask = require('../models/ITTask');
const { describeSchedule, generateForDuty, nextOccurrence, addDays, todayStr } = require('../services/itSchedule');

const normalizeRole = (role = '') => role.toString().trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const isLead = (role) => ['admin', 'itmanager', 'itadmin', 'itteamleader', 'itleader'].includes(normalizeRole(role));
const displayName = (u = {}) => u.fullName || u.name || u.username || u.email || '';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FREQS = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
const PRIOS = ['low', 'normal', 'high', 'urgent'];

const clampInt = (v, min, max, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

const readBody = (body = {}, existing = {}) => {
  const merged = { ...existing, ...body };
  return {
    title: String(merged.title || '').trim().slice(0, 140),
    description: String(merged.description || '').slice(0, 2000),
    owner: String(merged.owner || '').trim(),
    frequency: FREQS.includes(merged.frequency) ? merged.frequency : 'monthly',
    interval: clampInt(merged.interval, 1, 12, 1),
    weekday: clampInt(merged.weekday, 0, 6, 1),
    dayOfMonth: clampInt(merged.dayOfMonth, 1, 31, 1),
    month: clampInt(merged.month, 1, 12, 1),
    startDate: DATE_RE.test(merged.startDate || '') ? merged.startDate : todayStr(),
    leadDays: clampInt(merged.leadDays, 0, 90, 0),
    priority: PRIOS.includes(merged.priority) ? merged.priority : 'normal',
    workCategory: String(merged.workCategory || ''),
    checklist: (Array.isArray(merged.checklist) ? merged.checklist : String(merged.checklist || '').split('\n'))
      .map((x) => String(x).trim()).filter(Boolean).slice(0, 20),
    active: merged.active !== false,
  };
};

const requireUser = (req, res) => {
  if (!req.user) { res.status(401).json({ success: false, message: 'Login required' }); return false; }
  return true;
};
const requireLead = (req, res) => {
  if (!requireUser(req, res)) return false;
  if (!isLead(req.user.role)) { res.status(403).json({ success: false, message: 'Only the IT Manager or team lead can change recurring duties.' }); return false; }
  return true;
};

// GET /duties — every duty with its schedule text and recent track record.
const listDuties = async (req, res) => {
  if (!requireUser(req, res)) return;
  try {
    const duties = await ITRecurringDuty.find({}).sort({ active: -1, nextDueDate: 1 }).lean();
    const tasks = await ITTask.find({ recurringDuty: { $in: duties.map((d) => d._id) } })
      .select('recurringDuty recurrenceDate status workflowStatus resolvedAt finishedAt submittedAt approvedAt rejectedAt approvalStatus reopenCount endDate assignedTo taskName')
      .sort({ recurrenceDate: -1 }).lean();
    const byDuty = new Map();
    tasks.forEach((t) => {
      const k = String(t.recurringDuty);
      if (!byDuty.has(k)) byDuty.set(k, []);
      byDuty.get(k).push(t);
    });
    const data = duties.map((d) => {
      const history = (byDuty.get(String(d._id)) || []).slice(0, 12).map((t) => {
        const done = t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus);
        const due = endOfDueDay(t.endDate);
        let result = 'open';
        if (done) result = finishedOnTime(t) === false ? 'late' : 'on_time';
        else if (due && due < Date.now() && t.workflowStatus !== 'submitted') result = 'overdue';
        return { taskId: t._id, date: t.recurrenceDate, result, assignedTo: t.assignedTo };
      });
      let streak = 0;
      for (const h of history) { if (h.result === 'on_time') streak += 1; else if (h.result !== 'open') break; }
      return {
        ...d,
        schedule: describeSchedule(d),
        nextDueDate: d.active ? (d.nextDueDate || nextOccurrence(d, d.lastGeneratedFor || addDays(d.startDate, -1))) : '',
        history,
        streak,
      };
    });
    res.json({ success: true, data, canManage: isLead(req.user.role) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const createDuty = async (req, res) => {
  if (!requireLead(req, res)) return;
  try {
    const data = readBody(req.body);
    if (!data.title) return res.status(400).json({ success: false, message: 'Give the duty a title.' });
    const duty = await ITRecurringDuty.create({ ...data, createdByName: displayName(req.user) });
    await generateForDuty(duty); // creates the first task right away if it's already in the window
    res.status(201).json({ success: true, data: duty });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateDuty = async (req, res) => {
  if (!requireLead(req, res)) return;
  try {
    const duty = await ITRecurringDuty.findById(req.params.dutyId);
    if (!duty) return res.status(404).json({ success: false, message: 'Duty not found' });
    const data = readBody(req.body, duty.toObject());
    if (!data.title) return res.status(400).json({ success: false, message: 'Give the duty a title.' });
    const scheduleChanged = ['frequency', 'interval', 'weekday', 'dayOfMonth', 'month', 'startDate'].some((k) => String(data[k]) !== String(duty[k]));
    Object.assign(duty, data);
    // A new schedule starts counting from today, so past dates aren't created again.
    if (scheduleChanged && duty.lastGeneratedFor) duty.lastGeneratedFor = todayStr();
    await generateForDuty(duty);
    res.json({ success: true, data: duty });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /duties/:dutyId — stops the duty; tasks already created stay.
const deleteDuty = async (req, res) => {
  if (!requireLead(req, res)) return;
  try {
    await ITRecurringDuty.deleteOne({ _id: req.params.dutyId });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { listDuties, createDuty, updateDuty, deleteDuty };
