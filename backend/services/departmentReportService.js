const { completedOn, localDay } = require('./salesOversightService');
const { getSalesData } = require('./salesRecordStore');

const FIELDS = ['summary', 'achievements', 'challenges', 'plans', 'support'];
const MAX_LENGTH = 4000;

// Who writes each department's report. Roles are compared without spaces, dashes or capitals.
const LEADERS = {
  Sales: ['salesmanager'],
  'Customer Success': ['customersuccessmanager'],
  Finance: ['finance', 'supervisor'],
  HR: ['hr'],
  IT: ['itmanager', 'itadmin', 'itteamleader', 'itleader'],
  'Social Media': ['socialmediamanager'],
  'Tradex TV': ['tradextv', 'tetv'],
  ENISRA: ['enisra'],
  Tessbin: ['tessbinadmin'],
};
const DEPARTMENTS = Object.keys(LEADERS);

const normalizeRole = (role) => String(role || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const departmentOf = (role) => DEPARTMENTS.find((name) => LEADERS[name].includes(normalizeRole(role))) || null;

const currentMonth = (now = new Date()) => localDay(now).slice(0, 7);
const isValidMonth = (month, now = new Date()) => /^20\d\d-(0[1-9]|1[0-2])$/.test(month) && month <= currentMonth(now);

// Midnight in Ethiopia on the 1st of this month and of the next.
const monthRange = (month) => {
  const [year, number] = month.split('-').map(Number);
  return { from: new Date(Date.UTC(year, number - 1, 1, -3)), to: new Date(Date.UTC(year, number, 1, -3)) };
};

const readContent = (body = {}) => {
  const content = Object.fromEntries(FIELDS.map((field) => [field, typeof body[field] === 'string' ? body[field].trim() : '']));
  if (!content.summary) return { error: 'Write a short summary of the month' };
  if (FIELDS.some((field) => content[field].length > MAX_LENGTH)) return { error: `Each part can have up to ${MAX_LENGTH} characters` };
  return { content };
};

const counted = (model, label, dateField = 'createdAt') => async (month, { from, to }) => ({
  label,
  value: await require(`../models/${model}`).countDocuments({ [dateField]: { $gte: from, $lt: to } }),
});

const salesFigures = async (month, { from, to }) => {
  const { records } = await getSalesData();
  const sold = records.filter((r) => r.followupStatus === 'Completed' && completedOn(r) >= from && completedOn(r) < to);
  return [
    { label: 'Completed sales', value: sold.reduce((sum, r) => sum + (Number(r.coursePrice) || 0), 0), format: 'currency' },
    { label: 'Deals', value: sold.length },
  ];
};

const hrFigures = async (month) => {
  const kpi = await require('../models/HrKpi').findOne({ periodType: 'monthly', periodKey: month }).lean();
  return kpi ? [
    { label: 'New hires', value: kpi.newHires?.actual || 0 },
    { label: 'Interviews', value: kpi.conductInterviews?.actual || 0 },
  ] : [];
};

// What each department recorded in the system that month, to read beside its report.
const FIGURES = {
  Sales: [salesFigures],
  'Customer Success': [counted('TrainingFollowup', 'Training follow-ups added'), counted('Followup', 'Customers added')],
  Finance: [counted('Cost', 'Costs entered')],
  HR: [hrFigures],
  IT: [counted('ITReport', 'Jobs completed', 'completionDate'), counted('ITTask', 'New tasks')],
  'Social Media': [counted('ContentTrackerEntry', 'Content entries')],
  'Tradex TV': [counted('TradexFollowup', 'Follow-ups added')],
  ENISRA: [counted('EnsraFollowup', 'Follow-ups added')],
  Tessbin: [counted('TessbinExamRecord', 'Exam records added')],
};

// A figure that cannot be read is left out; it must never stop the reports from loading.
const recordedFigures = async (department, month) => {
  const range = monthRange(month);
  const results = await Promise.allSettled(FIGURES[department].map((read) => read(month, range)));
  results.filter((r) => r.status === 'rejected').forEach((r) => console.error(`${department} figures:`, r.reason?.message));
  return results.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value);
};

module.exports = { FIELDS, DEPARTMENTS, departmentOf, currentMonth, isValidMonth, monthRange, readContent, recordedFigures };
