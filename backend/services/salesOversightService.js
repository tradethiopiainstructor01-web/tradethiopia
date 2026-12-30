// Rules behind the COO sales oversight page: what counts as a follow-up and
// when a record has been neglected.

const DAY = 24 * 60 * 60 * 1000;
const ETHIOPIA_OFFSET = 3 * 60 * 60 * 1000;
const CLOSED_STATUSES = ['Completed', 'Cancelled'];
const MAX_ACTIVITIES = 100;

// A change to any of these means the agent worked the customer.
const FOLLOWUP_FIELDS = ['callStatus', 'followupStatus', 'note'];
const TRACKED_FIELDS = [...FOLLOWUP_FIELDS, 'customerName', 'phone', 'email', 'courseName', 'coursePrice', 'saleDate'];

// Dates are kept as the day in Ethiopia, so the history reads plainly.
const snapshot = (record) => Object.fromEntries(TRACKED_FIELDS.map((f) => [f, record[f] instanceof Date ? localDay(record[f]) : record[f]]));

const diffFields = (before, after) => TRACKED_FIELDS
  .filter((f) => String(before[f] ?? '') !== String(after[f] ?? ''))
  .map((f) => ({ field: f, from: String(before[f] ?? ''), to: String(after[f] ?? '') }));

const recordActivity = (record, { type, user, changes = [], note = '', isFollowup = false, at = new Date() }) => {
  record.activities.push({
    at,
    by: user?._id,
    byName: user?.fullName || user?.username || '',
    type,
    changes,
    note,
  });
  if (record.activities.length > MAX_ACTIVITIES) {
    record.activities.splice(0, record.activities.length - MAX_ACTIVITIES);
  }
  if (isFollowup) record.lastFollowupAt = at;
};

// Records saved before history existed have no lastFollowupAt. If they show any
// sign of contact, their last save is the best available estimate.
const lastContact = (record) => {
  if (record.lastFollowupAt) return new Date(record.lastFollowupAt);
  const touched = (record.callStatus && record.callStatus !== 'Not Called') || String(record.note || '').trim();
  return touched ? new Date(record.updatedAt || record.createdAt) : null;
};

const daysBetween = (from, to) => Math.floor((to - from) / DAY);

// closed | never_contacted | overdue | new | on_track
const followupHealth = (record, { now = new Date(), staleDays = 3 } = {}) => {
  if (CLOSED_STATUSES.includes(record.followupStatus)) return 'closed';
  const contacted = lastContact(record);
  if (!contacted) {
    // A day's grace before an untouched record counts against anyone.
    return now - new Date(record.createdAt) < DAY ? 'new' : 'never_contacted';
  }
  return daysBetween(contacted, now) > staleDays ? 'overdue' : 'on_track';
};

// Start of the reporting period in Ethiopian local time; null means all time.
const periodStart = (days, now = new Date()) => {
  if (!days) return null;
  const local = new Date(now.getTime() + ETHIOPIA_OFFSET);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - ETHIOPIA_OFFSET - (days - 1) * DAY);
};

const monthStart = (now, offset = 0) => {
  const [year, month] = new Date(now.getTime() + ETHIOPIA_OFFSET).toISOString().split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1) - ETHIOPIA_OFFSET);
};

// Calendar days as YYYY-MM-DD, in Ethiopian time.
const addDays = (key, days) => new Date(Date.parse(key) + days * DAY).toISOString().slice(0, 10);
const addMonths = (key, months) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1 + months, 1)).toISOString().slice(0, 10);
const dayStart = (key) => new Date(Date.parse(key) - ETHIOPIA_OFFSET);
const isDay = (key) => /^20\d\d-\d\d-\d\d$/.test(key) && !Number.isNaN(Date.parse(key)) && addDays(key, 0) === key;

// For each period: the first day of the one holding `key`, and the first day of the one `step` later.
const CALENDAR = {
  day: { first: (key) => key, move: addDays },
  week: { first: (key) => addDays(key, -((new Date(key).getUTCDay() + 6) % 7)), move: (key, step) => addDays(key, step * 7) }, // from Monday
  month: { first: (key) => `${key.slice(0, 7)}-01`, move: addMonths },
  year: { first: (key) => `${key.slice(0, 4)}-01-01`, move: (key, step) => addMonths(key, step * 12) },
};

// The reporting period and the one before it. While a period is still running, the
// earlier one stops at the same moment, so the two compare fairly.
// `query` is a period name, or { period, date } or { period: 'custom', from, to }.
const periodOptions = (query, now = new Date()) => {
  const { period, date, from, to } = typeof query === 'object' ? query : { period: query };
  const today = localDay(now);
  let first;
  let next;
  let before;

  if (CALENDAR[period]) {
    const { first: firstDay, move } = CALENDAR[period];
    first = firstDay(isDay(date) && date < today ? date : today);
    next = move(first, 1);
    before = move(first, -1);
  } else if (period === 'custom' && isDay(from) && isDay(to)) {
    const [start, end] = [from, to].sort().map((key) => (key < today ? key : today));
    first = start;
    next = addDays(end, 1);
    before = addDays(first, -Math.round((Date.parse(next) - Date.parse(first)) / DAY));
  } else {
    // A plain number of days, counted back from today.
    const days = Math.max(parseInt(period, 10) || 0, 0);
    if (!days) return { now, period: 'all', since: null, until: null, previous: null, current: true };
    first = addDays(today, 1 - days);
    next = addDays(today, 1);
    before = addDays(first, -days);
  }

  const since = dayStart(first);
  const until = dayStart(next);
  const current = now < until;
  const previousFrom = dayStart(before);
  return {
    now, period, since, until, current,
    from: first,
    to: addDays(next, -1),
    previous: { from: previousFrom, to: current ? new Date(Math.min(previousFrom.getTime() + (now - since), since)) : since },
  };
};

const isInPeriod = ({ since, until }, date) => {
  if (!date) return false;
  const time = new Date(date);
  return (!since || time >= since) && (!until || time < until);
};

const isIn = (range, date) => Boolean(range) && date >= range.from && date < range.to;

const emptyStats = () => ({
  added: 0, completed: 0, completedValue: 0, total: 0, open: 0,
  on_track: 0, overdue: 0, never_contacted: 0, new: 0, lastActivityAt: null,
  addedWon: 0, followups: 0, previousCompleted: 0, previousValue: 0,
});

// History entries that show a customer was actually worked.
const isFollowupActivity = (activity) => ['email', 'sms'].includes(activity.type)
  || (activity.type === 'updated' && (activity.changes || []).some((c) => FOLLOWUP_FIELDS.includes(c.field)));

// A sale counts on the day the agent says it was sold; completedAt is when it was
// entered. Sales closed before completedAt existed use the date on the record.
// Their last save is no guide: hundreds were edited in bulk long after they were sold.
const completedOn = (record) => new Date(record.saleDate || record.completedAt || record.date || record.updatedAt || record.createdAt);

const SALE_DATE_DAYS_BACK = 60;

// The sale date from the form, a day in Ethiopia. Today keeps the exact time.
const readSaleDate = (value, now = new Date()) => {
  if (value === undefined || value === null || value === '') return { date: now };
  const key = String(value).slice(0, 10);
  const today = localDay(now);
  if (!isDay(key)) return { error: 'Enter a valid sale date' };
  if (key > today) return { error: 'The sale date cannot be in the future' };
  if (key < addDays(today, -SALE_DATE_DAYS_BACK)) return { error: `The sale date can be at most ${SALE_DATE_DAYS_BACK} days ago` };
  return { date: key === today ? now : new Date(dayStart(key).getTime() + 12 * 60 * 60 * 1000) };
};

const addToStats = (stats, record, { now, staleDays, since, until, previous }) => {
  const inPeriod = (date) => isInPeriod({ since, until }, date);
  const health = followupHealth(record, { now, staleDays });

  stats.total += 1;
  if (inPeriod(record.createdAt)) {
    stats.added += 1;
    if (record.followupStatus === 'Completed') stats.addedWon += 1;
  }
  if (health !== 'closed') {
    stats.open += 1;
    stats[health] += 1;
  }
  if (record.followupStatus === 'Completed') {
    const done = completedOn(record);
    const value = Number(record.coursePrice) || 0;
    if (inPeriod(done)) {
      stats.completed += 1;
      stats.completedValue += value;
    } else if (isIn(previous, done)) {
      stats.previousCompleted += 1;
      stats.previousValue += value;
    }
  }
  const contacted = lastContact(record);
  if (contacted && (!stats.lastActivityAt || contacted > stats.lastActivityAt)) stats.lastActivityAt = contacted;
};

// Share of open records that have been followed up in time.
const followupRate = (stats) => {
  const due = stats.open - stats.new;
  return due > 0 ? Math.round((stats.on_track / due) * 100) : null;
};

// Share of the records added in the period that have become sales.
const conversionRate = (stats) => (stats.added ? Math.round((stats.addedWon / stats.added) * 100) : null);

// The sales manager's targets are a number of sales for a week or a month. Their
// dates are calendar days, and the last day counts in full.
// `at` is the last moment of an earlier period, to show the target that applied then.
const targetProgress = (records, targets, now = new Date(), at = now) => {
  const current = new Map();
  for (const target of targets) {
    const type = target.periodType === 'weekly' ? 'weekly' : 'monthly';
    const goal = Number(type === 'weekly' ? target.weeklySalesTarget : target.monthlySalesTarget) || 0;
    const start = new Date(new Date(target.periodStart).getTime() - ETHIOPIA_OFFSET);
    const end = new Date(new Date(target.periodEnd).getTime() + DAY - ETHIOPIA_OFFSET);
    if (goal <= 0 || at < start || at >= end) continue;

    const key = `${target.agentId}|${type}`;
    const saved = new Date(target.updatedAt || target.createdAt || 0);
    if (!current.has(key) || saved > current.get(key).saved) {
      current.set(key, { agentId: String(target.agentId), type, goal, start, end, saved });
    }
  }

  const byAgent = new Map();
  for (const { agentId, type, goal, start, end, saved } of current.values()) {
    const achieved = records.filter((r) => {
      if (String(r.agentId) !== agentId || r.followupStatus !== 'Completed') return false;
      const done = completedOn(r);
      return done >= start && done < end && (at === now || done <= at);
    }).length;
    const expected = goal * ((at - start) / (end - start));
    const pace = achieved >= goal ? 'reached' : achieved >= Math.floor(expected) ? 'on_pace' : 'behind';
    if (!byAgent.has(agentId)) byAgent.set(agentId, {});
    byAgent.get(agentId)[type] = {
      goal, achieved, percent: Math.round((achieved / goal) * 100), pace,
      daysLeft: Math.max(0, Math.ceil((end - now) / DAY)),
    };
  }
  return byAgent;
};

const summarize = (records, agents, options) => {
  const totals = emptyStats();
  const byAgent = new Map(agents.map((a) => [String(a._id), { agentId: String(a._id), name: a.name, ...emptyStats() }]));
  let unassigned = 0;

  for (const record of records) {
    addToStats(totals, record, options);
    // Credited to whoever did the follow-up, not to whoever owns the record now.
    for (const activity of record.activities || []) {
      if (!isFollowupActivity(activity) || !isInPeriod(options, activity.at)) continue;
      totals.followups += 1;
      const agent = byAgent.get(String(activity.by));
      if (agent) agent.followups += 1;
    }
    const id = record.agentId ? String(record.agentId) : '';
    if (!id) {
      unassigned += 1;
      continue;
    }
    if (!byAgent.has(id)) byAgent.set(id, { agentId: id, name: 'Unknown user', ...emptyStats() });
    addToStats(byAgent.get(id), record, options);
  }

  const withRate = (stats) => ({ ...stats, followupRate: followupRate(stats), conversionRate: conversionRate(stats) });
  // Agents needing attention come first.
  const rows = [...byAgent.values()].map(withRate).sort((a, b) =>
    (b.overdue + b.never_contacted) - (a.overdue + a.never_contacted) || a.name.localeCompare(b.name));

  return { totals: { ...withRate(totals), unassigned }, agents: rows };
};

// The same training is saved with different capitals and with its price attached,
// such as "Barista" and "barista (ETB 25,000)".
const trainingName = (record) => String(record.courseName || record.productInterest || '')
  .replace(/\s*\(ETB[^)]*\)\s*$/i, '').replace(/\s+/g, ' ').trim();

const summarizeTrainings = (records, agents, { since, until, previous }) => {
  const names = new Map(agents.map((a) => [String(a._id), a.name]));
  const trainings = new Map();
  for (const record of records) {
    const sold = record.followupStatus === 'Completed' && isInPeriod({ since, until }, completedOn(record));
    const interested = !['Imported', ...CLOSED_STATUSES].includes(record.followupStatus);
    const soldBefore = !sold && record.followupStatus === 'Completed' && isIn(previous, completedOn(record));
    if (!sold && !interested && !soldBefore) continue;

    const name = trainingName(record);
    const key = name.toLowerCase();
    if (!trainings.has(key)) {
      trainings.set(key, { key, spellings: new Map(), deals: 0, value: 0, previousValue: 0, interested: 0, sellers: new Map() });
    }
    const training = trainings.get(key);
    training.spellings.set(name, (training.spellings.get(name) || 0) + 1);
    if (interested) {
      training.interested += 1;
      continue;
    }
    const value = Number(record.coursePrice) || 0;
    if (soldBefore) {
      training.previousValue += value;
      continue;
    }
    const agentId = String(record.agentId || '');
    const seller = training.sellers.get(agentId) || { agentId, name: names.get(agentId) || 'Unknown user', deals: 0, value: 0 };
    seller.deals += 1;
    seller.value += value;
    training.sellers.set(agentId, seller);
    training.deals += 1;
    training.value += value;
  }
  const byValue = (a, b) => b.value - a.value || b.deals - a.deals;
  return [...trainings.values()].map(({ spellings, sellers, ...training }) => ({
    ...training,
    name: [...spellings].sort((a, b) => b[1] - a[1])[0][0] || 'No training entered',
    sellers: [...sellers.values()].sort(byValue),
  })).sort((a, b) => byValue(a, b) || b.interested - a.interested);
};

const LATE_WORKING_DAYS = 2;
const BATCH_SIZE = 5;
const BATCH_MINUTES = 30;

// Working days between the sale and its entry. Unknown for sales without a sale date.
const lateBy = (record) => {
  if (!record.saleDate || !record.completedAt) return 0;
  const next = (date) => new Date(dayStart(localDay(date)).getTime() + DAY);
  return countWorkingDays(next(record.saleDate), next(record.completedAt));
};

// Runs of many sales one person entered within a few minutes, by entry time.
const findBatches = (records) => {
  const byAgent = new Map();
  for (const r of records) {
    if (r.followupStatus !== 'Completed' || !r.completedAt) continue;
    const id = String(r.agentId || '');
    if (!byAgent.has(id)) byAgent.set(id, []);
    byAgent.get(id).push(r);
  }
  const inBatch = new Map();
  for (const sales of byAgent.values()) {
    sales.sort((a, b) => new Date(a.completedAt) - new Date(b.completedAt));
    for (let start = 0; start < sales.length;) {
      const first = new Date(sales[start].completedAt).getTime();
      let end = start;
      while (end + 1 < sales.length && new Date(sales[end + 1].completedAt) - first <= BATCH_MINUTES * 60 * 1000) end += 1;
      const run = sales.slice(start, end + 1);
      if (run.length >= BATCH_SIZE) {
        const minutes = Math.max(1, Math.round((new Date(run[run.length - 1].completedAt) - first) / 60000));
        const batch = { at: new Date(first), count: run.length, minutes };
        run.forEach((r) => inBatch.set(String(r._id), batch));
      }
      start = end + 1;
    }
  }
  return inBatch;
};

const entryOf = (record, batches) => {
  const late = lateBy(record);
  const batch = batches.get(String(record._id));
  return { enteredAt: record.completedAt || null, lateDays: late >= LATE_WORKING_DAYS ? late : 0, batch: batch || null };
};

// Per person, how many of the period's sales were entered late or in a batch.
const summarizeEntry = (records, range) => {
  const batches = findBatches(records);
  const result = new Map();
  for (const r of records) {
    if (r.followupStatus !== 'Completed' || !isInPeriod(range, completedOn(r))) continue;
    const id = String(r.agentId || '');
    if (!result.has(id)) result.set(id, { late: 0, batched: 0, batches: [] });
    const stats = result.get(id);
    const { lateDays, batch } = entryOf(r, batches);
    if (lateDays) stats.late += 1;
    if (batch) {
      stats.batched += 1;
      if (!stats.batches.includes(batch)) stats.batches.push(batch);
    }
  }
  for (const stats of result.values()) stats.batches.sort((a, b) => b.at - a.at);
  return result;
};

// Each sale one person completed in the period, newest first.
const listSales = (records, agentId, range) => {
  const batches = findBatches(records);
  return records
    .filter((r) => r.followupStatus === 'Completed' && String(r.agentId || '') === agentId && isInPeriod(range, completedOn(r)))
    .map((r) => ({ id: String(r._id), on: completedOn(r), training: trainingName(r) || 'No training entered', value: Number(r.coursePrice) || 0, ...entryOf(r, batches) }))
    .sort((a, b) => b.on - a.on);
};

const MAX_DAY_BARS = 62;

// Completed sales per day, or per month for longer periods.
const summarizeTrend = (records, range) => {
  const { now = new Date(), since } = range;
  // A week always shows its seven days; other running periods stop at today.
  const last = range.until && (!range.current || range.period === 'week') ? range.to : localDay(now);
  const sales = records.filter((r) => r.followupStatus === 'Completed');
  // A single day has no trend, so the week before it is shown too.
  let first = since ? (range.from === range.to ? addDays(last, -6) : range.from) : null;
  if (!first) {
    const oldest = Math.min(...sales.map((r) => completedOn(r).getTime()), now.getTime());
    first = [localDay(oldest), addMonths(last, -11)].sort()[0];
  }
  const monthly = !since || range.period === 'year' || (Date.parse(last) - Date.parse(first)) / DAY >= MAX_DAY_BARS;
  const keys = [];
  if (monthly) for (let key = addMonths(first, 0); key <= last; key = addMonths(key, 1)) keys.push(key.slice(0, 7));
  else for (let key = first; key <= last; key = addDays(key, 1)) keys.push(key);
  const points = new Map(keys.map((key) => [key, { key, value: 0, deals: 0 }]));
  const position = new Map(keys.map((key, index) => [key, index]));
  const byAgent = {};
  for (const record of sales) {
    // A part month at either end only counts the days inside the period.
    if (monthly && !isInPeriod(range, completedOn(record))) continue;
    const point = points.get(localDay(completedOn(record)).slice(0, monthly ? 7 : 10));
    if (!point) continue;
    const value = Number(record.coursePrice) || 0;
    point.value += value;
    point.deals += 1;
    const id = String(record.agentId || '');
    if (!byAgent[id]) byAgent[id] = keys.map(() => ({ value: 0, deals: 0 }));
    byAgent[id][position.get(point.key)].value += value;
    byAgent[id][position.get(point.key)].deals += 1;
  }
  return { unit: monthly ? 'month' : 'day', points: [...points.values()], byAgent };
};

// Where the customers added in the period stand today.
const summarizePipeline = (records, range) => {
  const stages = { Pending: 0, Prospect: 0, Scheduled: 0, Completed: 0, Cancelled: 0 };
  for (const record of records) {
    if (!(record.followupStatus in stages) || !isInPeriod(range, record.createdAt)) continue;
    stages[record.followupStatus] += 1;
  }
  const closed = stages.Completed + stages.Cancelled;
  return { stages, winRate: closed ? Math.round((stages.Completed / closed) * 100) : null };
};

const countWorkingDays = (from, to) => {
  let count = 0;
  for (let time = from.getTime(); time < to.getTime(); time += DAY) {
    if (new Date(localDay(time)).getUTCDay() !== 0) count += 1;
  }
  return count;
};

const MIN_FORECAST_DAYS = 3;

// This month against last month, and where it ends if sales keep the same pace
// per working day. Too early in the month there is nothing to go on.
const summarizeMonth = (records, now = new Date()) => {
  const start = monthStart(now);
  const lastStart = monthStart(now, -1);
  const total = { value: 0, deals: 0, lastMonthValue: 0 };
  for (const record of records) {
    if (record.followupStatus !== 'Completed') continue;
    const done = completedOn(record);
    const value = Number(record.coursePrice) || 0;
    if (done >= start && done <= now) {
      total.value += value;
      total.deals += 1;
    } else if (done >= lastStart && done < start) total.lastMonthValue += value;
  }
  const elapsed = countWorkingDays(start, now);
  const all = countWorkingDays(start, monthStart(now, 1));
  return { ...total, workingDaysLeft: all - elapsed, forecast: elapsed >= MIN_FORECAST_DAYS ? Math.round((total.value / elapsed) * all) : null };
};

const RECORDING_DAYS = 6;
const ACTIVE_DAYS = 4;
const localDay = (date) => new Date(new Date(date).getTime() + ETHIOPIA_OFFSET).toISOString().slice(0, 10);

// The latest working days, Monday to Saturday, oldest first and including today.
const workingDays = (now = new Date()) => {
  const days = [];
  for (let time = now.getTime(); days.length < RECORDING_DAYS; time -= DAY) {
    const day = localDay(time);
    if (new Date(day).getUTCDay() !== 0) days.unshift(day);
  }
  return days;
};

// How regularly each agent records their work, and how complete the records are.
const summarizeRecording = (records, agents, { now = new Date(), since, until }) => {
  const days = workingDays(now);
  const byAgent = new Map(agents.map((a) => [String(a._id), {
    days: new Set(), updated: 0, recorded: 0, checked: 0, incomplete: 0,
    missing: { phone: 0, training: 0, price: 0 }, lastRecordedAt: null,
  }]));
  let historyStart = null;

  const worked = (stats, at) => {
    stats.days.add(localDay(at));
    if (!stats.lastRecordedAt || new Date(at) > stats.lastRecordedAt) stats.lastRecordedAt = new Date(at);
  };

  for (const record of records) {
    const inPeriod = isInPeriod({ since, until }, record.createdAt);
    const creator = byAgent.get(String(record.createdBy));
    if (creator && record.createdAt) {
      worked(creator, record.createdAt);
      if (inPeriod) creator.recorded += 1;
    }

    const updaters = new Set();
    for (const { at, by, type } of record.activities || []) {
      if (!historyStart || new Date(at) < historyStart) historyStart = new Date(at);
      const agent = byAgent.get(String(by));
      if (!agent || !['updated', 'email', 'sms'].includes(type)) continue;
      worked(agent, at);
      if (isInPeriod({ since, until }, at)) updaters.add(agent);
    }
    updaters.forEach((agent) => { agent.updated += 1; });

    const owner = byAgent.get(String(record.agentId));
    if (owner && inPeriod && record.followupStatus !== 'Imported') {
      const missing = {
        phone: !String(record.phone || '').trim(),
        training: !trainingName(record),
        price: record.followupStatus === 'Completed' && !(Number(record.coursePrice) > 0),
      };
      owner.checked += 1;
      if (Object.values(missing).some(Boolean)) owner.incomplete += 1;
      for (const key of Object.keys(missing)) if (missing[key]) owner.missing[key] += 1;
    }
  }

  // Updates made before history existed are unknown, so nobody is called
  // irregular or inactive until the history covers the whole window.
  const ready = Boolean(historyStart) && localDay(historyStart) <= days[0];
  const results = new Map([...byAgent].map(([id, { days: dates, ...stats }]) => {
    const dayFlags = days.map((day) => dates.has(day));
    const activeDays = dayFlags.filter(Boolean).length;
    let status = 'building';
    if (activeDays >= ACTIVE_DAYS) status = 'active';
    else if (ready) status = activeDays || [...dates].some((day) => day >= days[0]) ? 'irregular' : 'inactive';
    return [id, { ...stats, status, activeDays, dayFlags }];
  }));
  return { days, ready, agents: results };
};

module.exports = {
  FOLLOWUP_FIELDS, snapshot, diffFields, recordActivity, lastContact, followupHealth, periodStart, summarize, targetProgress,
  listSales, summarizeEntry, readSaleDate, summarizeTrainings, summarizeRecording, summarizeTrend, summarizePipeline, summarizeMonth, periodOptions, workingDays, completedOn, localDay,
};
