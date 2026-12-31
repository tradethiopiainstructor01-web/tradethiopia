// System logs: errors, problems and activity in the portal, for the IT Manager's "System logs"
// page. Kept small on purpose (no request bodies, no page views) and deletable from that page.
// Not the finance AuditLog, which is append-only and is never deleted.
const mongoose = require('mongoose');

const SystemLogSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now, index: true },
  level: { type: String, enum: ['error', 'warning', 'info'], default: 'info' },
  // server_error | crash | slow | website_error | desktop_error | login | login_failed | activity
  category: { type: String, default: 'activity' },
  source: { type: String, enum: ['server', 'website', 'desktop'], default: 'server' },
  message: { type: String, default: '' },
  method: { type: String, default: '' },
  path: { type: String, default: '' },
  status: { type: Number, default: null },
  durationMs: { type: Number, default: null },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  userName: { type: String, default: '' },
  details: { type: String, default: '' },
}, { versionKey: false });

SystemLogSchema.index({ level: 1, at: -1 });
SystemLogSchema.index({ category: 1, at: -1 });

module.exports = mongoose.model('SystemLog', SystemLogSchema);
