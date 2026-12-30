const mongoose = require('mongoose');
const { LEVELS, ACCESS_ROLES } = require('../constants/organization');

// A job HR defines inside a department. accessRole decides which dashboard its holders get.
const positionSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  key: { type: String, unique: true, sparse: true, trim: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
  level: { type: String, enum: LEVELS.map((l) => l.value), default: 'officer' },
  accessRole: { type: String, enum: ACCESS_ROLES.map((r) => r.value), required: true },
  // Only one active person may hold it (CEO, COO, CTO).
  unique: { type: Boolean, default: false },
  description: { type: String, default: '', trim: true },
  status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
  order: { type: Number, default: 0 },
  isSystem: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Position', positionSchema);
