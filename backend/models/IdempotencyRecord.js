const mongoose = require('mongoose');

// One change sent from a computer that was offline. Remembering its answer means a
// change sent twice (the network dropped before the reply arrived) is applied once.
const IdempotencyRecordSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  key: { type: String, required: true, maxlength: 80 },
  fingerprint: { type: String, required: true, maxlength: 300 },
  status: { type: Number, default: null }, // null while the first attempt is still running
  body: { type: mongoose.Schema.Types.Mixed },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 14 * 24 * 3600 * 1000) },
}, { timestamps: true });

IdempotencyRecordSchema.index({ user: 1, key: 1 }, { unique: true });
IdempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('IdempotencyRecord', IdempotencyRecordSchema);
