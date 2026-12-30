const mongoose = require('mongoose');

// A repeating IT responsibility (backups, renewals, updates). Each occurrence
// becomes a normal side task for the owner, created `leadDays` before it's due.
const ITRecurringDutySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  owner: { type: String, default: '' },
  frequency: { type: String, enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'], default: 'monthly' },
  interval: { type: Number, min: 1, max: 12, default: 1 },
  weekday: { type: Number, min: 0, max: 6, default: 1 }, // weekly: 0 = Sunday
  dayOfMonth: { type: Number, min: 1, max: 31, default: 1 }, // 31 = last day of the month
  month: { type: Number, min: 1, max: 12, default: 1 }, // yearly
  startDate: { type: String, required: true }, // YYYY-MM-DD
  leadDays: { type: Number, min: 0, max: 90, default: 0 },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
  workCategory: { type: String, default: 'it_support' },
  checklist: [{ type: String, trim: true }],
  active: { type: Boolean, default: true },
  lastGeneratedFor: { type: String, default: '' }, // YYYY-MM-DD of the latest created occurrence
  nextDueDate: { type: String, default: '' },
  createdByName: { type: String, default: '' },
}, { timestamps: true });

ITRecurringDutySchema.plugin(require('../services/itLive').liveUpdates, 'duties');

module.exports = mongoose.model('ITRecurringDuty', ITRecurringDutySchema);
