const mongoose = require('mongoose');

// What the department head writes.
const content = {
  summary: { type: String, default: '' },
  achievements: { type: String, default: '' },
  challenges: { type: String, default: '' },
  plans: { type: String, default: '' },
  support: { type: String, default: '' },
};
const author = {
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  submittedByName: { type: String, default: '' },
  submittedAt: { type: Date },
};

const DepartmentReportSchema = new mongoose.Schema({
  _id: { type: String }, // "2026-12:Sales", so a department can only have one report a month
  department: { type: String, required: true },
  month: { type: String, required: true, index: true }, // YYYY-MM
  ...content,
  ...author,
  version: { type: Number, default: 1 },
  // Earlier versions are kept, so correcting a report never loses what was first sent.
  history: [new mongoose.Schema({ ...content, ...author, version: Number }, { _id: false })],
  feedback: { type: String, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedByName: { type: String, default: '' },
  reviewedAt: { type: Date },
  reviewedVersion: { type: Number },
}, { timestamps: true });

module.exports = mongoose.model('DepartmentReport', DepartmentReportSchema);
