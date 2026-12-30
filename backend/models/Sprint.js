const mongoose = require('mongoose');

const SprintSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  name: { type: String, required: true, trim: true },
  goal: { type: String, default: '' },
  startDate: { type: Date },
  endDate: { type: Date },
  status: { type: String, enum: ['planned', 'active', 'completed'], default: 'planned' },
  // Team-wide bookmark for the sprints the team is focused on.
  starred: { type: Boolean, default: false },
  // Snapshots taken when the sprint starts / completes, used by the
  // velocity chart and the sprint report.
  startedAt: { type: Date },
  completedAt: { type: Date },
  committedPoints: { type: Number, default: 0 },
  committedCount: { type: Number, default: 0 },
  completedPoints: { type: Number, default: 0 },
  completedCount: { type: Number, default: 0 },
  carriedOverCount: { type: Number, default: 0 },
  completedIssueIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ITTask' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
}, { timestamps: true });

SprintSchema.index({ project: 1 });

SprintSchema.plugin(require('../services/itLive').liveUpdates, 'sprints');

module.exports = mongoose.model('Sprint', SprintSchema);
