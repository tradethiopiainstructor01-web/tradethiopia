// Daily allowance per person (portal-side limit, counted in Addis Ababa days).
const AiUsage = require('../models/AiUsage');
const { addisDay, nextAddisMidnight } = require('./time');

const WARN_AT = 0.8;

const todayUsage = async (userId) => AiUsage.findOne({ user: userId, day: addisDay() }).lean();

const allowance = async (user, settings) => {
  const used = (await todayUsage(user._id))?.requests || 0;
  const limit = settings.dailyRequestLimit;
  return { used, limit, left: Math.max(0, limit - used), warn: used >= Math.floor(limit * WARN_AT), resetsAt: nextAddisMidnight() };
};

const countRequest = async (user) => AiUsage.updateOne(
  { user: user._id, day: addisDay() },
  { $inc: { requests: 1 }, $set: { userName: user.fullName || user.username || '', role: user.role || '' } },
  { upsert: true },
);

const addTotals = async (user, { modelCalls = 0, tokensIn = 0, tokensOut = 0, toolCalls = 0, errorKind = '' }) => AiUsage.updateOne(
  { user: user._id, day: addisDay() },
  { $inc: { modelCalls, tokensIn, tokensOut, toolCalls, errorCount: errorKind ? 1 : 0 }, ...(errorKind ? { $set: { lastErrorKind: errorKind } } : {}) },
  { upsert: true },
);

module.exports = { allowance, countRequest, addTotals, WARN_AT };
