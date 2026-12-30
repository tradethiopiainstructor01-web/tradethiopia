const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-only-secret';

const User = require('../models/user.model');
const SalesCustomer = require('../models/SalesCustomer');
const Notification = require('../models/Notification');
const oversight = require('../services/salesOversightService');

const now = new Date('2026-12-17T09:00:00Z');
const ago = (days) => new Date(now - days * 86400000);
const health = (record, staleDays = 3) => oversight.followupHealth(record, { now, staleDays });

test('follow-up health', () => {
  const open = { followupStatus: 'Pending', callStatus: 'Not Called', createdAt: ago(10) };
  assert.equal(health(open), 'never_contacted');
  assert.equal(health({ ...open, createdAt: ago(0.5) }), 'new');
  assert.equal(health({ ...open, lastFollowupAt: ago(2) }), 'on_track');
  assert.equal(health({ ...open, lastFollowupAt: ago(5) }), 'overdue');
  assert.equal(health({ ...open, lastFollowupAt: ago(5) }, 7), 'on_track');
  assert.equal(health({ ...open, followupStatus: 'Completed' }), 'closed');
  // records from before history existed
  assert.equal(health({ ...open, callStatus: 'Called', updatedAt: ago(1) }), 'on_track');
});

test('the period starts at midnight in Ethiopia', () => {
  assert.equal(oversight.periodStart(1, now).toISOString(), '2026-12-16T21:00:00.000Z');
  assert.equal(oversight.periodStart(0, now), null);
});

test('the summary counts per agent and puts neglect first', () => {
  const base = { followupStatus: 'Pending', callStatus: 'Not Called', createdAt: ago(10) };
  const { totals, agents } = oversight.summarize([
    { ...base, agentId: 'good', lastFollowupAt: ago(1) },
    { ...base, agentId: 'good', followupStatus: 'Completed', completedAt: ago(1), coursePrice: 500 },
    { ...base, agentId: 'bad' },
    { ...base, agentId: 'bad', lastFollowupAt: ago(9) },
    { ...base, agentId: null },
  ], [{ _id: 'good', name: 'Good' }, { _id: 'bad', name: 'Bad' }], { now, staleDays: 3, since: ago(30) });

  assert.deepEqual(agents.map((a) => a.name), ['Bad', 'Good']);
  assert.equal(agents[0].followupRate, 0);
  assert.equal(agents[1].followupRate, 100);
  assert.equal(totals.completedValue, 500);
  assert.equal(totals.unassigned, 1);
});

test('follow-ups and conversion are counted per agent', () => {
  const by = (type, days, field) => ({ type, at: ago(days), by: 'a', changes: field ? [{ field }] : [] });
  const base = { agentId: 'a', callStatus: 'Called', followupStatus: 'Pending', createdAt: ago(10), lastFollowupAt: ago(1) };
  const { agents } = oversight.summarize([
    { ...base, activities: [by('updated', 1, 'note'), by('email', 2), by('updated', 1, 'phone'), by('comment', 1), by('sms', 40)] },
    { ...base, followupStatus: 'Completed', completedAt: ago(1) },
  ], [{ _id: 'a', name: 'A' }], { now, staleDays: 3, since: ago(30) });

  assert.equal(agents[0].followups, 2);
  assert.equal(agents[0].conversionRate, 50);
});

test("the sales manager's targets are measured in completed sales", () => {
  const target = { agentId: 'a', periodType: 'monthly', monthlySalesTarget: 4, periodStart: '2026-12-01', periodEnd: '2026-12-17' };
  const sale = (days) => ({ agentId: 'a', followupStatus: 'Completed', completedAt: ago(days) });
  const records = [sale(0), sale(5), sale(40), { agentId: 'a', followupStatus: 'Pending' }];
  const progress = (extra) => oversight.targetProgress(records, [{ ...target, ...extra }], now).get('a');

  // the last day of the period still counts
  assert.deepEqual(progress().monthly, { goal: 4, achieved: 2, percent: 50, pace: 'behind', daysLeft: 1 });
  assert.equal(progress({ monthlySalesTarget: 2 }).monthly.pace, 'reached');
  assert.equal(progress({ periodEnd: '2026-12-16' }), undefined, 'an ended target is not shown');
  assert.equal(progress({ monthlySalesTarget: 0 }), undefined);
});

test('sales are compared with the same part of the previous period', () => {
  const sale = (days, coursePrice) => ({ agentId: 'a', followupStatus: 'Completed', completedAt: ago(days), createdAt: ago(60), coursePrice });
  const { totals } = oversight.summarize([sale(1, 100), sale(8, 30), sale(20, 7)], [{ _id: 'a', name: 'A' }],
    { staleDays: 3, ...oversight.periodOptions('7', now) });
  assert.equal(totals.completedValue, 100);
  assert.equal(totals.previousValue, 30);
  assert.equal(totals.previousCompleted, 1);
});

test('older sales keep the date on the record, not the date of a later edit', () => {
  const sale = (extra) => ({ agentId: 'a', followupStatus: 'Completed', coursePrice: 10, createdAt: ago(200), updatedAt: ago(1), ...extra });
  const records = [sale({ date: ago(100) }), sale({ date: ago(100), completedAt: ago(2) }), sale({ date: ago(3) })];
  const { totals } = oversight.summarize(records, [{ _id: 'a', name: 'A' }], { now, staleDays: 3, days: 30, since: ago(30) });
  assert.equal(totals.completed, 2);

  const week = oversight.summarizeTrend(records, oversight.periodOptions('1', now));
  assert.equal(week.points.length, 7);
  assert.equal(week.points.at(-1).key, '2026-12-17');
  assert.equal(week.points.reduce((sum, p) => sum + p.deals, 0), 2);
  const year = oversight.summarizeTrend(records, oversight.periodOptions('all', now));
  assert.deepEqual([year.points[0].key, year.points.at(-1).key], ['2026-01', '2026-12']);
  assert.equal(year.points.reduce((sum, p) => sum + p.value, 0), 30);
});

test('this month is compared with the same days of last month, in Ethiopian time', () => {
  const month = oversight.periodOptions('month', now);
  assert.equal(month.since.toISOString(), '2026-11-30T21:00:00.000Z');
  assert.equal(month.previous.from.toISOString(), '2026-10-31T21:00:00.000Z');
  assert.equal(month.previous.to.toISOString(), '2026-11-17T09:00:00.000Z');
  // 31 March has no matching day in February, so the comparison stops at the month's end.
  const march = oversight.periodOptions('month', new Date('2026-03-31T09:00:00Z'));
  assert.equal(march.previous.to.getTime(), march.since.getTime());
  assert.equal(oversight.summarizeTrend([], month).points[0].key, '2026-12-01');
});

test('calendar periods, earlier periods and a custom range', () => {
  const dates = (query) => { const o = oversight.periodOptions(query, now); return [o.from, o.to, o.current]; };
  assert.deepEqual(dates({ period: 'day' }), ['2026-12-17', '2026-12-17', true]);
  assert.deepEqual(dates({ period: 'week' }), ['2026-12-14', '2026-12-20', true]); // Monday to Sunday
  assert.deepEqual(dates({ period: 'week', date: '2026-12-13' }), ['2026-12-07', '2026-12-13', false]);
  assert.deepEqual(dates({ period: 'month', date: '2026-02-10' }), ['2026-02-01', '2026-02-28', false]);
  assert.deepEqual(dates({ period: 'year', date: '2025-06-01' }), ['2025-01-01', '2025-12-31', false]);
  assert.deepEqual(dates({ period: 'day', date: '2030-01-01' }), ['2026-12-17', '2026-12-17', true], 'the future is never opened');
  assert.deepEqual(dates({ period: 'day', date: '2026-02-30' }), ['2026-12-17', '2026-12-17', true], 'a date that does not exist is ignored');
  assert.deepEqual(dates({ period: 'custom', from: '2026-11-20', to: '2026-11-11' }), ['2026-11-11', '2026-11-20', false]);

  const month = oversight.periodOptions({ period: 'month', date: '2026-11-05' }, now);
  assert.equal(month.previous.from.toISOString(), '2026-09-30T21:00:00.000Z');
  assert.equal(month.previous.to.toISOString(), '2026-10-31T21:00:00.000Z', 'a finished month is compared with a whole month');
  const custom = oversight.periodOptions({ period: 'custom', from: '2026-11-11', to: '2026-11-20' }, now);
  assert.equal(custom.previous.from.toISOString(), '2026-10-31T21:00:00.000Z', 'ten days before ten days');
});

test('every figure stays inside the chosen dates', () => {
  const sale = (completedAt, coursePrice) => ({ agentId: 'a', createdBy: 'a', followupStatus: 'Completed', courseName: 'Coffee', phone: '1',
    completedAt, createdAt: completedAt, coursePrice, activities: [{ at: completedAt, by: 'a', type: 'email' }] });
  const records = [
    sale('2026-10-31T20:59:59Z', 1), // the last second of October in Ethiopia
    sale('2026-10-31T21:00:00Z', 10), sale('2026-11-30T20:59:59Z', 100), // the first and last of November
    sale('2026-11-30T21:00:00Z', 1000), sale('2026-12-17T08:00:00Z', 5000),
  ];
  const agents = [{ _id: 'a', name: 'A' }];
  const options = { staleDays: 3, ...oversight.periodOptions({ period: 'month', date: '2026-11-15' }, now) };
  const { totals } = oversight.summarize(records, agents, options);
  assert.deepEqual([totals.completedValue, totals.completed, totals.added, totals.followups, totals.previousValue], [110, 2, 2, 2, 1]);
  const [training] = oversight.summarizeTrainings(records, agents, options);
  assert.deepEqual([training.value, training.deals, training.previousValue], [110, 2, 1]);
  assert.equal(oversight.summarizePipeline(records, options).stages.Completed, 2);
  assert.deepEqual(oversight.listSales(records, 'a', options).map((s) => [s.value, s.training]), [[100, 'Coffee'], [10, 'Coffee']]);
  assert.deepEqual(oversight.listSales(records, 'someone else', options), []);
  assert.equal(oversight.summarizeRecording(records, agents, options).agents.get('a').recorded, 2);

  // The chart always adds up to the total above it.
  records.push(sale('2026-12-12T09:00:00Z', 7)); // last week, less than seven days ago
  for (const query of [{ period: 'week' }, { period: 'month', date: '2026-11-15' }, { period: 'year' }, { period: 'all' },
    { period: 'custom', from: '2026-09-10', to: '2026-12-01' }]) {
    const range = { staleDays: 3, ...oversight.periodOptions(query, now) };
    const chart = oversight.summarizeTrend(records, range).points.reduce((sum, p) => sum + p.value, 0);
    assert.equal(chart, oversight.summarize(records, agents, range).totals.completedValue, query.period);
  }

  const target = { agentId: 'a', periodType: 'monthly', monthlySalesTarget: 4, periodStart: '2026-11-01', periodEnd: '2026-11-30' };
  const { monthly } = oversight.targetProgress(records, [target], now, new Date(options.until - 1)).get('a');
  assert.deepEqual([monthly.achieved, monthly.pace, monthly.daysLeft], [2, 'behind', 0]);
});

test('the month is forecast from its pace per working day', () => {
  const sale = (completedAt, coursePrice) => ({ agentId: 'a', followupStatus: 'Completed', completedAt, coursePrice });
  const records = [sale('2026-12-02', 1000), sale('2026-12-10', 500), sale('2026-11-20', 900), sale('2026-10-20', 7)];
  // 15 working days have started by 17 December, out of 27.
  assert.deepEqual(oversight.summarizeMonth(records, now), { value: 1500, deals: 2, lastMonthValue: 900, workingDaysLeft: 12, forecast: 2700 });
  assert.equal(oversight.summarizeMonth(records, new Date('2026-12-02T09:00:00Z')).forecast, null);

  const trend = oversight.summarizeTrend(records, oversight.periodOptions('month', now));
  assert.equal(trend.byAgent.a.reduce((sum, p) => sum + p.value, 0), 1500);
});

test('the pipeline shows where new customers stand', () => {
  const at = (followupStatus, days = 1) => ({ followupStatus, createdAt: ago(days) });
  const { stages, winRate } = oversight.summarizePipeline(
    [at('Completed'), at('Cancelled'), at('Completed'), at('Pending'), at('Imported'), at('Pending', 90)], { since: ago(30) });
  assert.deepEqual(stages, { Pending: 1, Prospect: 0, Scheduled: 0, Completed: 2, Cancelled: 1 });
  assert.equal(winRate, 67);
});

test('finance figures belong to their own month', () => {
  const { addMonthlyFinance } = require('../controllers/cooDashboardController');
  const store = { definitions: new Map(), rows: [] };
  addMonthlyFinance(store, {
    sales: [{ date: '2026-11-05', coursePrice: 100 }, { completedAt: '2026-12-05', coursePrice: 40 }],
    orders: [{ _id: '2026-12', total: 10 }],
    costs: [{ _id: '2026-12', total: 5 }],
    payrolls: [{ _id: { month: '2026-12', year: 2026 }, total: 20 }],
  });
  const value = (id, key) => store.rows.find((row) => row.kpiId === id && row.key === key).actual;
  assert.equal(value('finance-total-revenue', '2026-11'), 100);
  assert.equal(value('finance-total-revenue', '2026-12'), 50);
  assert.equal(value('finance-total-expenses', '2026-12'), 25);
  assert.equal(value('finance-net-profit', '2026-12'), 25);
});

test('trainings are grouped across spellings and credited to the seller', () => {
  const sale = (courseName, agentId, coursePrice) => ({ courseName, agentId, coursePrice, followupStatus: 'Completed', completedAt: ago(1) });
  const trainings = oversight.summarizeTrainings([
    sale('Barista', 'a', 100), sale('Barista', 'a', 100), sale('barista  (ETB 25,000)', 'b', 300),
    { courseName: 'BARISTA', followupStatus: 'Prospect' },
    { courseName: 'Logistic', followupStatus: 'Imported' },
    { ...sale('Logistic', 'a', 50), completedAt: ago(90) },
    sale('', 'a', 10),
  ], [{ _id: 'a', name: 'A' }, { _id: 'b', name: 'B' }], { since: ago(30) });

  assert.deepEqual(trainings.map((t) => [t.name, t.deals, t.value, t.interested]),
    [['Barista', 3, 500, 1], ['No training entered', 1, 10, 0]]);
  assert.deepEqual(trainings[0].sellers.map((s) => [s.name, s.deals, s.value]), [['B', 1, 300], ['A', 2, 200]]);
});

test('recording status follows the working days an agent was active', () => {
  // 17 December 2026 is a Thursday, so the window skips Sunday the 13th.
  assert.deepEqual(oversight.workingDays(now), ['2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);

  const agents = ['busy', 'gaps', 'gone'].map((id) => ({ _id: id, name: id }));
  const did = (by, days, type = 'updated') => ({ by, type, at: ago(days) });
  const record = (activities, extra) => ({ createdAt: ago(40), followupStatus: 'Pending', activities, ...extra });
  const records = [
    record([did('busy', 0), did('busy', 1), did('busy', 2)]),
    record([did('gaps', 1), did('gaps', 1, 'email'), did('gone', 0, 'comment')]),
    record([], { createdBy: 'busy', agentId: 'busy', createdAt: ago(3), phone: '1', courseName: 'X' }),
    record([], { agentId: 'gone', createdAt: ago(9), followupStatus: 'Completed', phone: '', courseName: 'X', coursePrice: 0 }),
  ];
  const run = (list) => oversight.summarizeRecording(list, agents, { now, since: ago(30) });

  const early = run(records);
  assert.equal(early.ready, false);
  assert.equal(early.agents.get('busy').status, 'active');
  assert.equal(early.agents.get('gone').status, 'building', 'not judged before there is enough history');

  const { agents: result } = run([...records, record([did('someone', 20)])]);
  assert.deepEqual([...result.values()].map((r) => r.status), ['active', 'irregular', 'inactive']);
  assert.equal(result.get('busy').updated, 1);
  assert.equal(result.get('busy').recorded, 1);
  assert.equal(result.get('gaps').activeDays, 1);
  assert.deepEqual(result.get('gone').missing, { phone: 1, training: 0, price: 1 });
  assert.equal(result.get('gone').incomplete, 1);
});

test('sales data refreshes only what changed and survives a database failure', async (t) => {
  const SalesTarget = require('../models/SalesTarget');
  const { getSalesData } = require('../services/salesRecordStore');
  let clock = Date.now();
  t.mock.method(Date, 'now', () => clock);
  const later = () => { clock += 60000; };
  const rows = new Map([['1', { _id: '1', v: 'a' }], ['2', { _id: '2', v: 'a' }]]);
  let changed = [];
  const loads = [];
  t.mock.method(User, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(SalesTarget, 'find', () => ({ lean: async () => [] }));
  t.mock.method(SalesCustomer, 'countDocuments', async () => rows.size);
  const original = async ([{ $match }]) => {
    const partial = Boolean($match.$and[1].updatedAt);
    loads.push(partial ? 'changes' : 'all');
    return partial ? changed : [...rows.values()];
  };
  const aggregate = t.mock.method(SalesCustomer, 'aggregate', original);
  const values = async () => (await getSalesData({ wait: true })).records.map((r) => r.v).join('');

  let page = 0;
  const cutOff = [];
  aggregate.mock.mockImplementation(async ([{ $match }]) => {
    cutOff.push($match.$and[1]._id?.$gt);
    page += 1;
    if (page === 1) return Array.from({ length: 400 }, (_, i) => ({ _id: `p${i}`, v: '' }));
    if (page === 2) throw new Error('connection closed');
    return [...rows.values()];
  });
  assert.equal((await getSalesData()).records.length, 402);
  assert.deepEqual(cutOff, [undefined, 'p399', 'p399'], 'a dropped first load carries on from the last page');

  later();
  aggregate.mock.mockImplementation(original);
  assert.equal(await values(), 'aa');
  assert.equal(await values(), 'aa');
  loads.splice(0, loads.length, 'all');
  assert.deepEqual(loads, ['all'], 'a second request reuses the copy');

  later();
  changed = [{ _id: '2', v: 'b' }];
  assert.equal(await values(), 'ab');
  later();
  rows.delete('1');
  assert.equal((await getSalesData({ wait: true })).records.length, 1);
  assert.deepEqual(loads, ['all', 'changes', 'changes', 'all'], 'a deletion reloads everything');

  later();
  t.mock.method(console, 'error', () => {});
  aggregate.mock.mockImplementation(() => new Promise(() => {}));
  const stale = await getSalesData();
  assert.equal(stale.records.length, 1, 'a stuck database never holds up the page');
  assert.equal(stale.syncing, true);
});

test('only real changes are recorded', () => {
  const before = oversight.snapshot({ callStatus: 'Not Called', note: '' });
  assert.deepEqual(oversight.diffFields(before, before), []);
  assert.deepEqual(oversight.diffFields(before, { ...before, callStatus: 'Called' }),
    [{ field: 'callStatus', from: 'Not Called', to: 'Called' }]);

  const record = new SalesCustomer({ customerName: 'X', createdBy: '0'.repeat(24) });
  oversight.recordActivity(record, { type: 'updated', user: { username: 'a' }, isFollowup: true, at: now });
  oversight.recordActivity(record, { type: 'comment', user: { username: 'coo' } });
  assert.equal(record.activities.length, 2);
  assert.equal(record.lastFollowupAt.getTime(), now.getTime(), 'a comment is not a follow-up');
  assert.equal(record.validateSync(), undefined);
});

test('the sales pages are for COO, CEO and admin, and a comment reaches the agent', async () => {
  const users = { coo: { _id: '1'.repeat(24), role: 'COO', username: 'coo' }, sales: { _id: '2'.repeat(24), role: 'sales' } };
  User.findById = async (id) => Object.values(users).find((u) => u._id === String(id));
  const record = new SalesCustomer({ customerName: 'Abebe', createdBy: users.sales._id, agentId: users.sales._id });
  let saved = false;
  record.save = async () => { saved = true; };
  SalesCustomer.findById = async () => record;
  let notice;
  Notification.create = async (data) => { notice = data; };

  const app = express();
  app.use(express.json());
  app.use('/sales', require('../routes/cooSalesRoutes'));
  const server = app.listen(0);
  const call = async (path, as, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (as) headers.Authorization = `Bearer ${jwt.sign({ id: users[as]._id }, process.env.JWT_SECRET)}`;
    const res = await fetch(`http://127.0.0.1:${server.address().port}/sales${path}`, {
      method: body ? 'PUT' : 'GET', headers, body: body && JSON.stringify(body),
    });
    return res.status;
  };

  try {
    for (const path of ['', '/records', `/records/${'3'.repeat(24)}`]) {
      assert.equal(await call(path), 401);
      assert.equal(await call(path, 'sales'), 403);
    }
    const comment = `/records/${'3'.repeat(24)}/comment`;
    assert.equal(await call(comment, 'coo', { comment: '  ' }), 400);
    assert.equal(await call(comment, 'coo', { comment: 'Call today' }), 200);
    assert.ok(saved);
    assert.equal(record.supervisorComment, 'Call today');
    assert.equal(notice.user, users.sales._id);
  } finally {
    server.close();
  }
});
