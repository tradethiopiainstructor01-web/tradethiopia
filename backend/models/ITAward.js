const mongoose = require('mongoose');

// A star or a hand-given badge for an IT team member. Earned badges are not
// stored: they are counted from real work each time (services/itBadges.js).
const ITAwardSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, default: '' },
  kind: { type: String, enum: ['star', 'badge'], required: true },
  badgeId: { type: String, default: '' }, // for kind 'badge'
  reason: { type: String, required: true, maxlength: 300 },
  task: { type: mongoose.Schema.Types.ObjectId, ref: 'ITTask', default: null },
  taskTitle: { type: String, default: '' },
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ }, // Addis Ababa month it was given
  givenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  givenByName: { type: String, default: '' },
  givenByRole: { type: String, default: '' },
}, { timestamps: true });

ITAwardSchema.index({ user: 1, createdAt: -1 });
ITAwardSchema.index({ month: 1, kind: 1, badgeId: 1 });

ITAwardSchema.plugin(require('../services/itLive').liveUpdates, 'awards');

module.exports = mongoose.model('ITAward', ITAwardSchema);
