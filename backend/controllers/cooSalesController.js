const mongoose = require('mongoose');
const SalesCustomer = require('../models/SalesCustomer');
const User = require('../models/user.model');
const Notification = require('../models/Notification');
const oversight = require('../services/salesOversightService');
const { getSalesData } = require('../services/salesRecordStore');

const displayName = (u) => u.fullName || u.username || u.email || 'Unknown user';

const isOnTeam = (u) => u.role === 'sales' && u.status === 'active';
const CLOSED_ACCOUNTS = 'closed';

const readOptions = (query) => {
  const staleDays = Math.min(Math.max(parseInt(query.staleDays, 10) || 3, 1), 60);
  const days = Math.max(parseInt(query.days, 10) || 0, 0);
  const now = new Date();
  return { now, staleDays, days, since: oversight.periodStart(days, now) };
};

const loadRecords = () => SalesCustomer.find({}).select('-activities').lean();

const loadAgentNames = async (records) => {
  const ids = [...new Set(records.map((r) => String(r.agentId || '')).filter((id) => mongoose.isValidObjectId(id)))];
  const users = await User.find({ $or: [{ role: 'sales' }, { _id: { $in: ids } }] }).select('fullName username email').lean();
  return users.map((u) => ({ _id: u._id, name: displayName(u) }));
};

const toRow = (record, names, options) => {
  const contacted = oversight.lastContact(record);
  return {
    _id: record._id,
    customerName: record.customerName,
    phone: record.phone || '',
    email: record.email || '',
    courseName: record.courseName || record.productInterest || '',
    coursePrice: record.coursePrice || 0,
    callStatus: record.callStatus,
    followupStatus: record.followupStatus,
    note: record.note || '',
    supervisorComment: record.supervisorComment || '',
    agentId: record.agentId || '',
    agentName: names.get(String(record.agentId)) || (record.agentId ? 'Unknown user' : 'Unassigned'),
    createdAt: record.createdAt,
    lastContactAt: contacted,
    health: oversight.followupHealth(record, options),
  };
};

const handle = (label, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    console.error(`${label}:`, error);
    res.status(500).json({ success: false, message: label });
  }
};

const readPeriod = ({ period, days, date, from, to }, now) => oversight.periodOptions({
  period: String(period || days || 'all'), date: String(date || ''), from: String(from || ''), to: String(to || ''),
}, now);

exports.getOverview = handle('Failed to load sales oversight', async (req, res) => {
  const base = readOptions(req.query);
  const options = { ...base, ...readPeriod(req.query, base.now) };
  const { current } = options;
  const { records, users, targets, asOf, syncing } = await getSalesData({ wait: req.query.fresh === '1' });
  // Closed and other accounts only appear if they own records.
  const owners = new Set(records.map((r) => String(r.agentId || '')));
  const agents = users.filter((u) => isOnTeam(u) || owners.has(String(u._id)))
    .map((u) => ({ _id: u._id, name: displayName(u), onTeam: isOnTeam(u) }));
  const progress = oversight.targetProgress(records, targets, options.now, current ? options.now : new Date(options.until - 1));
  const recording = oversight.summarizeRecording(records, agents.filter((a) => a.onTeam), options);
  const summary = oversight.summarize(records, agents, options);
  const { byAgent, ...trend } = oversight.summarizeTrend(records, options);
  const entry = oversight.summarizeEntry(records, options);
  // Only active sales accounts are listed. Sales by closed or other accounts stay
  // in the company totals, shown as one line so the figures still add up.
  const team = new Set(agents.filter((a) => a.onTeam).map((a) => String(a._id)));
  const others = summary.agents.filter((a) => !team.has(a.agentId) && (a.completed || a.completedValue));
  const closedSales = {
    people: others.length,
    deals: others.reduce((sum, a) => sum + a.completed, 0),
    value: others.reduce((sum, a) => sum + a.completedValue, 0),
  };
  const trainings = oversight.summarizeTrainings(records, agents, options).map((training) => {
    const sellers = training.sellers.filter((s) => team.has(s.agentId));
    const rest = training.sellers.filter((s) => !team.has(s.agentId));
    if (rest.length) {
      sellers.push({
        agentId: CLOSED_ACCOUNTS, name: 'Closed accounts',
        deals: rest.reduce((sum, s) => sum + s.deals, 0), value: rest.reduce((sum, s) => sum + s.value, 0),
      });
    }
    return { ...training, sellers };
  });
  res.json({
    success: true,
    asOf,
    syncing,
    staleDays: options.staleDays,
    range: { period: options.period, from: options.from || null, to: options.to || null, current },
    totals: { ...summary.totals, closedSales },
    agents: summary.agents.filter((agent) => team.has(agent.agentId)).map((agent) => ({
      ...agent,
      targets: progress.get(agent.agentId) || {},
      trend: byAgent[agent.agentId] || null,
      recording: recording.agents.get(agent.agentId) || null,
      entry: entry.get(agent.agentId) || { late: 0, batched: 0, batches: [] },
    })),
    trainings,
    trend,
    pipeline: oversight.summarizePipeline(records, options),
    // A forecast only makes sense for the month that is still running.
    month: options.period === 'month' && current ? oversight.summarizeMonth(records, options.now) : null,
    recordingDays: recording.days,
    recordingReady: recording.ready,
  });
});

exports.getAgentSales = handle('Failed to load the sales of this person', async (req, res) => {
  const { records } = await getSalesData();
  res.json({ success: true, sales: oversight.listSales(records, String(req.params.agentId), readPeriod(req.query)) });
});

exports.getRecords = handle('Failed to load sales records', async (req, res) => {
  const options = readOptions(req.query);
  const records = await loadRecords();
  const names = new Map((await loadAgentNames(records)).map((a) => [String(a._id), a.name]));
  const { agentId, health, followupStatus } = req.query;
  const search = String(req.query.search || '').trim().toLowerCase();

  const rows = records
    .filter((r) => !agentId || String(r.agentId || '') === (agentId === 'unassigned' ? '' : agentId))
    .filter((r) => !followupStatus || r.followupStatus === followupStatus)
    .filter((r) => !options.since || req.query.addedOnly !== 'true' || r.createdAt >= options.since)
    .map((r) => toRow(r, names, options))
    .filter((r) => {
      if (!health) return true;
      if (health === 'attention') return r.health === 'overdue' || r.health === 'never_contacted';
      return r.health === health;
    })
    .filter((r) => !search || [r.customerName, r.phone, r.email, r.courseName].join(' ').toLowerCase().includes(search))
    // Longest without contact first, so neglected records are at the top.
    .sort((a, b) => new Date(a.lastContactAt || a.createdAt) - new Date(b.lastContactAt || b.createdAt));

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 5000);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  res.json({ success: true, total: rows.length, page, limit, records: rows.slice((page - 1) * limit, page * limit) });
});

const findRecord = async (req, res) => {
  const record = mongoose.isValidObjectId(req.params.id) && await SalesCustomer.findById(req.params.id);
  if (!record) res.status(404).json({ success: false, message: 'Record not found' });
  return record;
};

exports.getRecord = handle('Failed to load the record', async (req, res) => {
  const record = await findRecord(req, res);
  if (!record) return;
  const history = [...record.activities].sort((a, b) => b.at - a.at);
  res.json({ success: true, history });
});

// The COO's instruction is stored on the record, where the agent already sees it.
exports.addComment = handle('Failed to save the comment', async (req, res) => {
  const comment = String(req.body.comment || '').trim();
  if (!comment || comment.length > 1000) {
    return res.status(400).json({ success: false, message: 'Enter a comment of up to 1000 characters' });
  }
  const record = await findRecord(req, res);
  if (!record) return;

  record.supervisorComment = comment;
  oversight.recordActivity(record, { type: 'comment', user: req.user, note: comment });
  await record.save({ validateBeforeSave: false, timestamps: false });

  if (mongoose.isValidObjectId(record.agentId)) {
    await Notification.create({
      user: record.agentId,
      text: `${displayName(req.user)} commented on ${record.customerName}: ${comment}`,
      type: 'task',
    });
  }
  res.json({ success: true });
});
