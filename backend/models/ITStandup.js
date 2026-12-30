const mongoose = require('mongoose');

// One daily check-in per person: what got done, what's next, what's blocking.
const ITStandupSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  userName: { type: String, required: true },
  date: { type: String, required: true }, // YYYY-MM-DD (Africa/Addis_Ababa)
  yesterday: { type: String, default: '' },
  today: { type: String, default: '' },
  blockers: { type: String, default: '' },
  doneTaskIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ITTask' }],
  todayTaskIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ITTask' }],
}, { timestamps: true });

ITStandupSchema.index({ userName: 1, date: 1 }, { unique: true });
ITStandupSchema.index({ date: 1 });

ITStandupSchema.plugin(require('../services/itLive').liveUpdates, 'standups');

module.exports = mongoose.model('ITStandup', ITStandupSchema);
