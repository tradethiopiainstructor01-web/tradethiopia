const mongoose = require('mongoose');

// A reusable IT checklist (offboarding, release…; onboarding is HR's). Using it creates one task
// whose subtasks are the steps.
const itTemplateSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  kind: { type: String, enum: ['offboarding', 'onboarding', 'general'], default: 'general' },
  emoji: { type: String, default: '📋', maxlength: 8 },
  description: { type: String, default: '', maxlength: 1000 },
  steps: [{ type: String, trim: true, maxlength: 300 }],
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
  workCategory: { type: String, default: 'it_support' },
  dueInDays: { type: Number, min: 0, max: 90, default: 3 },
  defaultAssignee: { type: String, default: '' },
  builtInKey: { type: String, default: '' }, // set for the starter templates
  active: { type: Boolean, default: true },
  timesUsed: { type: Number, default: 0 },
  createdByName: { type: String, default: '' },
  updatedByName: { type: String, default: '' },
}, { timestamps: true });

itTemplateSchema.index(
  { builtInKey: 1 },
  { unique: true, partialFilterExpression: { builtInKey: { $type: 'string', $gt: '' } } },
);

itTemplateSchema.plugin(require('../services/itLive').liveUpdates, 'templates');

module.exports = mongoose.models.ITTemplate || mongoose.model('ITTemplate', itTemplateSchema);
