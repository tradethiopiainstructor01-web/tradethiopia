const mongoose = require('mongoose');

// Assistant use per person per day (day = Addis Ababa date, YYYY-MM-DD).
const aiUsageSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, default: '' },
  role: { type: String, default: '' },
  day: { type: String, required: true },
  requests: { type: Number, default: 0 },
  modelCalls: { type: Number, default: 0 },
  tokensIn: { type: Number, default: 0 },
  tokensOut: { type: Number, default: 0 },
  toolCalls: { type: Number, default: 0 },
  errorCount: { type: Number, default: 0 },
  lastErrorKind: { type: String, default: '' },
}, { timestamps: true });

aiUsageSchema.index({ user: 1, day: 1 }, { unique: true });
aiUsageSchema.index({ day: 1 });

module.exports = mongoose.models.AiUsage || mongoose.model('AiUsage', aiUsageSchema);
