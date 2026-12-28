const mongoose = require('mongoose');
const { WORK_TYPES } = require('../constants/organization');

// A department or a team inside one. parent makes the tree: Enisra > Enisra Sales.
const departmentSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  key: { type: String, unique: true, sparse: true, trim: true },
  parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
  // What kind of work the team does, so all sales teams can be found across departments.
  workType: { type: String, enum: WORK_TYPES.map((t) => t.value), default: 'other' },
  description: { type: String, default: '', trim: true },
  status: { type: String, enum: ['active', 'merged', 'archived'], default: 'active', index: true },
  mergedInto: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
  order: { type: Number, default: 0 },
  isSystem: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Department', departmentSchema);
