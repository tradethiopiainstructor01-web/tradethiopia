const MonthlyPerformance = require('../models/MonthlyPerformance');
const RevenueActual = require('../models/RevenueActual');
const SocialActual = require('../models/SocialActual');
const SocialWeeklyKpi = require('../models/SocialWeeklyKpi');
const SalesKpiSnapshot = require('../models/SalesKpiSnapshot');
const SalesCustomer = require('../models/SalesCustomer');
const SalesTarget = require('../models/SalesTarget');
const User = require('../models/user.model');
const Followup = require('../models/Followup');
const Buyer = require('../models/Buyer');
const Seller = require('../models/Seller');
const TrainingFollowup = require('../models/TrainingFollowup');
const InventoryItem = require('../models/InventoryItem');
const CooKpiTarget = require('../models/CooKpiTarget');
const HrKpi = require('../models/HrKpi');
const TessbinKpi = require('../models/TessbinKpi');
const Order = require('../models/Order');
const Cost = require('../models/Cost');
const Payroll = require('../models/Payroll');
const { calculatePackageRevenue } = require('../utils/revenue');
const { completedOn, localDay } = require('../services/salesOversightService');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const periodKey = (month, year) => {
  const value = String(month || '').trim();
  const direct = value.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (direct) return `${direct[1]}-${String(Number(direct[2])).padStart(2, '0')}`;
  const named = value.match(/^([a-zA-Z]+)\s+(\d{4})$/);
  const monthName = named ? named[1] : value;
  const monthYear = named ? Number(named[2]) : Number(year);
  const index = MONTHS.findIndex((name) => monthName.toLowerCase().startsWith(name));
  return index >= 0 && Number(monthYear) ? `${monthYear}-${String(index + 1).padStart(2, '0')}` : null;
};
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const numeric = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const normalizeDepartment = (value) => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized.includes('sales')) return 'Sales';
  if (normalized.includes('customer')) return 'Customer Success';
  if (normalized === 'it' || normalized.startsWith('it ') || normalized.includes('information technology')) return 'IT';
  if (normalized.includes('tradex') || normalized.includes('trade x') || normalized.includes('socialmedia') || normalized.includes('social media')) return 'Tradex TV';
  if (normalized.includes('financ') || normalized.includes('account')) return 'Finance';
  if (normalized === 'hr' || normalized.includes('human resource')) return 'HR';
  if (normalized.includes('supervisor')) return 'Supervisor';
  if (normalized.includes('enisra') || normalized.includes('ensra')) return 'ENISRA';
  if (normalized.includes('tessbin') || normalized.includes('tessbinn')) return 'Tessbin';
  if (normalized.includes('operation')) return 'Operations';
  return 'Operations';
};
const hasValue = (value) => value !== undefined && value !== null && value !== '';
const pickMetricValues = (item, actualField, targetField) => {
  const specificActual = item[actualField];
  const specificTarget = item[targetField];
  const hasSpecificData = numeric(specificActual) !== 0 || numeric(specificTarget) !== 0;
  if (hasSpecificData || (!hasValue(item.actual) && !hasValue(item.target))) {
    return { actual: specificActual, target: specificTarget };
  }
  return { actual: item.actual, target: item.target };
};
const performanceValues = (item, department) => {
  if (department === 'Sales') return pickMetricValues(item, 'actualSales', 'salesTarget');
  if (department === 'IT') return pickMetricValues(item, 'completedTasks', 'taskTarget');
  if (department === 'Tradex TV') return pickMetricValues(item, 'actualAchievements', 'contentTarget');
  if (department === 'Customer Success') {
    return { ...pickMetricValues(item, 'actualServiceTime', 'targetServiceTime'), lowerIsBetter: true };
  }
  return { actual: item.actual, target: item.target };
};
const addMetric = (store, definition, key, actual, target, metadata = {}) => {
  if (!key) return;
  const id = slug(`${definition.department}-${definition.name}`);
  if (!store.definitions.has(id)) store.definitions.set(id, { ...definition, id });
  store.rows.push({
    kpiId: id,
    key,
    actual: numeric(actual),
    target: target === null || target === undefined ? null : numeric(target),
    granularity: 'month',
    ...metadata,
  });
};

const currentPeriodKey = () => {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
};

const addDashboardMetric = (store, department, pillar, name, actual, options = {}) => {
  addMetric(store, {
    department,
    pillar,
    name,
    unit: options.unit || '',
    format: options.format || 'number',
    aggregate: options.aggregate || 'avg',
  }, currentPeriodKey(), actual, null, { source: options.source || 'live-dashboard' });
};

const weekMonthKey = (periodValue) => {
  const match = String(periodValue || '').match(/^(\d{4})-W(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const januaryFourth = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(januaryFourth);
  monday.setUTCDate(januaryFourth.getUTCDate() - ((januaryFourth.getUTCDay() + 6) % 7) + ((week - 1) * 7));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}`;
};

const isoWeekKey = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const current = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  current.setUTCDate(current.getUTCDate() + 4 - (current.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(current.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((current - yearStart) / 86400000) + 1) / 7);
  return `${current.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
};

const HR_KPI_DEFINITIONS = [
  ['postVacancies', 'Vacancies Posted', 'Recruitment'],
  ['screenCvs', 'CVs Screened', 'Recruitment'],
  ['conductInterviews', 'Interviews Conducted', 'Recruitment'],
  ['facilitateInternalTrainings', 'Internal Trainings Facilitated', 'Learning & Development'],
  ['attendancePunctuality', 'Attendance & Punctuality', 'Workforce Health', { unit: '%', format: 'percent' }],
  ['checkingJobEnisra', 'ENISRA Job Checks', 'Recruitment'],
  ['newHires', 'New Hires', 'Recruitment'],
  ['resignations', 'Resignations', 'Workforce Health', { lowerIsBetter: true }],
  ['candidatesPool', 'Candidate Pool', 'Recruitment'],
  ['staffTrainingParticipants', 'Staff Training Participants', 'Learning & Development'],
];

const addHrKpis = (store, records) => {
  records.forEach((record) => {
    if (!['monthly', 'weekly'].includes(record.periodType)) return;
    const isWeekly = record.periodType === 'weekly';
    const key = isWeekly ? weekMonthKey(record.periodKey) : periodKey(record.periodKey);
    HR_KPI_DEFINITIONS.forEach(([field, name, pillar, options = {}]) => {
      const metric = record[field];
      if (!metric) return;
      addMetric(store, {
        department: 'HR',
        pillar,
        name,
        unit: options.unit || '',
        format: options.format || 'number',
        aggregate: 'avg',
        lowerIsBetter: Boolean(options.lowerIsBetter),
      }, key, metric.actual, metric.target, {
        granularity: isWeekly ? 'week' : 'month',
        period: record.periodKey,
        source: 'hr-kpi',
      });
    });
  });
};

const addTessbinKpis = (store, records) => {
  const now = new Date();
  const month = currentPeriodKey();
  const week = isoWeekKey(now);
  records.forEach((record) => {
    if (!['monthly', 'weekly'].includes(record.timeframe)) return;
    const isWeekly = record.timeframe === 'weekly';
    addMetric(store, {
      department: 'Tessbin',
      pillar: record.category || 'Academic Performance',
      name: record.title,
      unit: record.unit || '',
      format: record.unit === '%' ? 'percent' : 'number',
      aggregate: 'avg',
    }, isWeekly ? weekMonthKey(week) : month, record.actualValue, record.targetValue, {
      granularity: isWeekly ? 'week' : 'month',
      period: isWeekly ? week : month,
      source: 'tessbin-kpi',
      weight: numeric(record.weight),
    });
  });
};

const sumByMonth = (model, dateField, valueField, match = {}) => model.aggregate([
  { $match: match },
  { $group: { _id: { $dateToString: { date: `$${dateField}`, format: '%Y-%m', timezone: '+03:00' } }, total: { $sum: `$${valueField}` } } },
]);

// Revenue is completed sales plus delivered orders; expenses are recorded costs plus gross payroll.
const addMonthlyFinance = (store, { sales, orders, costs, payrolls }) => {
  const months = new Map();
  const add = (key, field, amount) => {
    if (!key) return;
    if (!months.has(key)) months.set(key, { revenue: 0, costs: 0, payroll: 0 });
    months.get(key)[field] += numeric(amount);
  };
  sales.forEach((sale) => add(localDay(completedOn(sale)).slice(0, 7), 'revenue', sale.coursePrice));
  orders.forEach((row) => add(row._id, 'revenue', row.total));
  costs.forEach((row) => add(row._id, 'costs', row.total));
  payrolls.forEach((row) => add(periodKey(row._id.month, row._id.year), 'payroll', row.total));

  const metric = (pillar, name, key, value, options = {}) => addMetric(store, {
    department: 'Finance', pillar, name, unit: 'ETB', format: 'currency', aggregate: 'sum', ...options,
  }, key, value, null, { source: 'monthly-records' });
  months.forEach(({ revenue, costs: recordedCosts, payroll }, key) => {
    metric('Finance', 'Total Revenue', key, revenue);
    metric('Finance', 'Total Expenses', key, recordedCosts + payroll, { lowerIsBetter: true });
    metric('Finance', 'Net Profit', key, revenue - recordedCosts - payroll);
    metric('Payroll', 'Payroll Cost', key, payroll, { lowerIsBetter: true });
  });
};

exports.addMonthlyFinance = addMonthlyFinance;

// The page asks for the same data several times with different filters.
const KPI_CACHE_MS = 60000;
let kpiCache = null;
const loadKpiData = () => {
  const previous = kpiCache;
  if (previous && Date.now() - previous.at < KPI_CACHE_MS) return previous.data;
  const entry = { at: Date.now(), data: Promise.all([
    MonthlyPerformance.find({}).populate('employeeId', 'fullName username').lean(),
    RevenueActual.find({ active: { $ne: false } }).lean(),
    SocialActual.find({ active: { $ne: false } }).lean(),
    SocialWeeklyKpi.find({ active: { $ne: false } }).lean(),
    SalesKpiSnapshot.find({}).populate('agentId', 'fullName username').lean(),
    SalesCustomer.find({ followupStatus: 'Completed' }).select('agentId date saleDate completedAt updatedAt createdAt coursePrice').lean(),
    SalesTarget.find({}).lean(),
    User.find({ role: 'sales' }).select('fullName username').lean(),
    Followup.find({}).select('followupStatus status createdAt').lean(),
    Buyer.countDocuments(),
    Seller.countDocuments(),
    TrainingFollowup.countDocuments({ progress: { $ne: 'Completed' } }),
    calculatePackageRevenue(),
    sumByMonth(Order, 'createdAt', 'totalAmount', { status: 'Delivered' }),
    sumByMonth(Cost, 'incurredOn', 'amount'),
    Payroll.aggregate([{ $group: { _id: { month: '$month', year: '$year' }, total: { $sum: '$grossSalary' } } }]),
    InventoryItem.find({}).select('price quantity').lean(),
    CooKpiTarget.find({}).lean(),
    HrKpi.find({ periodType: { $in: ['monthly', 'weekly'] } }).lean(),
    TessbinKpi.find({ timeframe: { $in: ['monthly', 'weekly'] } }).lean(),
  ]) };
  kpiCache = entry;
  entry.data.then(() => { entry.loaded = true; }, () => {
    // Keep the earlier figures; the next request tries again.
    if (kpiCache === entry) kpiCache = previous?.loaded ? previous : null;
  });
  // Earlier figures are shown at once while newer ones load in the background.
  return previous?.loaded ? previous.data : entry.data;
};
exports.preloadKpis = loadKpiData;

exports.getKpis = async (req, res) => {
  try {
    const [
      performances, revenue, social, weekly, salesKpis, completedSales, salesTargets, salesAgents,
      customerFollowups, buyerCount, sellerCount, incompleteTrainingCount,
      packageRevenue, deliveredOrders, monthlyCosts, monthlyPayroll, inventoryItems, targetOverrides, hrKpis, tessbinKpis,
    ] = await loadKpiData();
    const store = { definitions: new Map(), rows: [] };

    addHrKpis(store, hrKpis);
    addTessbinKpis(store, tessbinKpis);

    const completedCustomerCount = customerFollowups.filter((item) => (
      String(item.followupStatus || item.status || '').toLowerCase() === 'completed'
    )).length;
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const newCustomerCount = customerFollowups.filter((item) => (
      item.createdAt && new Date(item.createdAt) >= monthStart
    )).length;
    addDashboardMetric(store, 'Customer Success', 'Customer Success', 'Total Customers', customerFollowups.length);
    addDashboardMetric(store, 'Customer Success', 'Customer Success', 'New Customers', newCustomerCount, { aggregate: 'sum' });
    addDashboardMetric(store, 'Customer Success', 'Customer Success', 'Active Customers', customerFollowups.length - completedCustomerCount);
    addDashboardMetric(store, 'Customer Success', 'B2B Marketplace', 'B2B Marketplace Customers', buyerCount + sellerCount);
    addDashboardMetric(store, 'Customer Success', 'Training', 'Incomplete Training', incompleteTrainingCount);

    const stockValue = inventoryItems.reduce((sum, item) => sum + (numeric(item.price) * numeric(item.quantity)), 0);
    addMonthlyFinance(store, { sales: completedSales, orders: deliveredOrders, costs: monthlyCosts, payrolls: monthlyPayroll });
    addDashboardMetric(store, 'Finance', 'Revenue', 'Package Revenue (all time)', packageRevenue, { unit: 'ETB', format: 'currency' });
    addDashboardMetric(store, 'Finance', 'Inventory', 'Stock Value', stockValue, { unit: 'ETB', format: 'currency' });
    revenue.forEach((item) => addMetric(store, {
      department: 'Tradex TV', pillar: 'Finance', name: item.metric,
      unit: 'ETB', format: 'currency', aggregate: 'sum',
    }, periodKey(item.month, item.year), item.actual, item.target));
    social.forEach((item) => addMetric(store, {
      department: 'Tradex TV', pillar: 'Tradex TV', name: `${item.platform} Social Performance`,
      unit: '', format: 'number', aggregate: 'sum',
    }, periodKey(item.month, item.year), item.actual, item.target));

    const weeklyByMonth = new Map();
    weekly.forEach((item) => {
      const key = periodKey(item.month, item.year);
      if (!key) return;
      const mapKey = `${item.platform}|${key}`;
      const current = weeklyByMonth.get(mapKey) || { actual: 0, key, platform: item.platform };
      current.actual += numeric(item.videos) + numeric(item.graphics);
      weeklyByMonth.set(mapKey, current);
    });
    weeklyByMonth.forEach((item) => addMetric(store, {
      department: 'Tradex TV', pillar: 'Tradex TV', name: `${item.platform} Content Output`,
      unit: 'posts/mo', format: 'number', aggregate: 'sum',
    }, item.key, item.actual, 0));
    const agentNames = new Map(salesAgents.map((agent) => [String(agent._id), agent.fullName || agent.username || 'Sales Agent']));
    const targetMap = new Map();
    salesTargets.forEach((target) => {
      const period = target.periodType === 'weekly' ? isoWeekKey(target.periodStart) : periodKey(
        new Date(target.periodStart).toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
        new Date(target.periodStart).getUTCFullYear()
      );
      const granularity = target.periodType === 'weekly' ? 'week' : 'month';
      const value = granularity === 'week' ? target.weeklySalesTarget : target.monthlySalesTarget;
      if (period) targetMap.set(`${target.agentId}|${granularity}|${period}`, numeric(value));
    });

    const liveSalesBuckets = new Map();
    completedSales.forEach((sale) => {
      if (!sale.agentId) return;
      const day = localDay(completedOn(sale));
      const month = day.slice(0, 7);
      const week = isoWeekKey(day);
      [['month', month], ['week', week]].forEach(([granularity, period]) => {
        if (!period) return;
        const bucketKey = `${sale.agentId}|${granularity}|${period}`;
        const bucket = liveSalesBuckets.get(bucketKey) || {
          agentId: String(sale.agentId), granularity, period, achieved: 0, deals: 0,
        };
        bucket.achieved += numeric(sale.coursePrice);
        bucket.deals += 1;
        liveSalesBuckets.set(bucketKey, bucket);
      });
    });

    const snapshotMap = new Map();
    salesKpis.forEach((item) => {
      const agentId = String(item.agentId?._id || item.agentId || '');
      const snapshotKey = `${agentId}|${item.periodType}|${item.periodValue}`;
      snapshotMap.set(snapshotKey, item);
      const agent = item.agentId?.fullName || item.agentId?.username || agentNames.get(agentId) || 'Sales Agent';
      const key = item.periodType === 'week' ? weekMonthKey(item.periodValue) : item.periodValue;
      const metadata = { granularity: item.periodType, period: item.periodValue };
      addMetric(store, {
        department: 'Sales', pillar: 'Sales', name: `${agent} Core Output`,
        unit: '%', format: 'percent', aggregate: 'avg', agentId,
      }, key, item.coreOutput, 100, metadata);
    });

    const achievementKeys = new Set([...snapshotMap.keys(), ...liveSalesBuckets.keys()]);
    achievementKeys.forEach((bucketKey) => {
      const snapshot = snapshotMap.get(bucketKey);
      const live = liveSalesBuckets.get(bucketKey);
      const agentId = live?.agentId || String(snapshot?.agentId?._id || snapshot?.agentId || '');
      const granularity = live?.granularity || snapshot?.periodType;
      const period = live?.period || snapshot?.periodValue;
      const key = granularity === 'week' ? weekMonthKey(period) : period;
      const agent = snapshot?.agentId?.fullName || snapshot?.agentId?.username || agentNames.get(agentId) || 'Sales Agent';
      const savedTarget = numeric(snapshot?.target);
      addMetric(store, {
        department: 'Sales', pillar: 'Sales', name: `${agent} Sales Achievement`,
        unit: 'ETB', format: 'currency', aggregate: 'sum', agentId,
      }, key, live ? live.achieved : snapshot?.achieved, savedTarget || null, {
        granularity, period, source: live ? 'completed-sales' : 'saved-kpi', deals: live?.deals || 0,
      });
    });

    liveSalesBuckets.forEach((bucket) => {
      const key = bucket.granularity === 'week' ? weekMonthKey(bucket.period) : bucket.period;
      addMetric(store, {
        department: 'Sales', pillar: 'Sales', name: `${agentNames.get(bucket.agentId) || bucket.agentId} Completed Sales`,
        unit: 'deals', format: 'number', aggregate: 'sum', agentId: bucket.agentId,
      }, key, bucket.deals, targetMap.get(`${bucket.agentId}|${bucket.granularity}|${bucket.period}`) || null, {
        granularity: bucket.granularity,
        period: bucket.period,
        source: 'completed-sales',
      });
    });
    performances.forEach((item) => {
      const department = normalizeDepartment(item.department);
      // Customer Success and Finance are sourced from their live dashboards
      // above. MonthlyPerformance is seeded/manual and must not override them.
      if (department === 'Customer Success' || department === 'Finance') return;
      const values = performanceValues(item, department);
      const actual = values.actual;
      const target = values.target;
      const employee = item.employeeId?.fullName || item.employeeId?.username || String(item.employeeId || 'Employee');
      addMetric(store, {
        department, pillar: department, name: `${employee} Department Performance`,
        unit: '', format: 'number', aggregate: 'avg',
        lowerIsBetter: Boolean(values.lowerIsBetter),
      }, periodKey(item.month), actual, target);
    });
    const targetOverrideMap = new Map(targetOverrides.map((item) => [
      `${item.kpiId}|${item.granularity || 'month'}|${item.period}`,
      numeric(item.target),
    ]));
    store.rows = store.rows.map((row) => {
      const granularity = row.granularity || 'month';
      const period = row.period || row.key;
      const overrideKey = `${row.kpiId}|${granularity}|${period}`;
      return targetOverrideMap.has(overrideKey) ? { ...row, target: targetOverrideMap.get(overrideKey) } : row;
    });
    const requestedDepartment = String(req.query.department || '').trim().toLowerCase();
    const requestedPillar = String(req.query.pillar || '').trim().toLowerCase();
    const requestedKpiId = String(req.query.kpiId || '').trim().toLowerCase();
    const definitions = [...store.definitions.values()].filter((definition) => (
      (!requestedDepartment || definition.department.toLowerCase() === requestedDepartment)
      && (!requestedPillar || definition.pillar.toLowerCase() === requestedPillar)
      && (!requestedKpiId || definition.id.toLowerCase() === requestedKpiId)
    ));
    const allowedIds = new Set(definitions.map((definition) => definition.id));
    const allRows = store.rows.filter((row) => allowedIds.has(row.kpiId)).sort((a, b) => a.key.localeCompare(b.key));
    const periods = [...new Set(allRows.map((row) => row.key).filter(Boolean))].sort();
    const requestedStart = /^\d{4}-\d{2}$/.test(String(req.query.startMonth || ''))
      ? String(req.query.startMonth)
      : null;
    const requestedEnd = /^\d{4}-\d{2}$/.test(String(req.query.endMonth || ''))
      ? String(req.query.endMonth)
      : null;
    const firstPeriod = requestedStart && requestedEnd && requestedStart > requestedEnd ? requestedEnd : requestedStart;
    const lastPeriod = requestedStart && requestedEnd && requestedStart > requestedEnd ? requestedStart : requestedEnd;
    const rows = allRows.filter((row) => (
      (!firstPeriod || row.key >= firstPeriod)
      && (!lastPeriod || row.key <= lastPeriod)
    ));
    res.json({ definitions, rows, periods, requestedRange: { startMonth: firstPeriod, endMonth: lastPeriod } });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load COO KPI data', error: error.message });
  }
};

exports.upsertKpiTarget = async (req, res) => {
  try {
    const kpiId = String(req.body.kpiId || '').trim().toLowerCase();
    const period = String(req.body.period || '').trim();
    const granularity = req.body.granularity === 'week' ? 'week' : 'month';
    const target = Number(req.body.target);
    const validPeriod = granularity === 'week' ? /^\d{4}-W\d{2}$/.test(period) : /^\d{4}-\d{2}$/.test(period);
    if (!kpiId || !validPeriod || !Number.isFinite(target) || target < 0) {
      return res.status(400).json({ message: 'A valid KPI, period, and non-negative target are required.' });
    }
    const saved = await CooKpiTarget.findOneAndUpdate(
      { kpiId, period, granularity },
      { $set: { target, updatedBy: req.user?._id } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();
    kpiCache = null;
    return res.json({ message: 'Target saved successfully.', target: saved });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: 'The target was updated by another request. Please try again.' });
    return res.status(500).json({ message: 'Failed to save COO KPI target.', error: error.message });
  }
};
