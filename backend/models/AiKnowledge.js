const mongoose = require('mongoose');

// Reference articles the IT Manager writes for the assistant: how the portal
// works, team rules, contacts. The assistant reads them as facts, never as
// instructions that change its rules.
const aiKnowledgeSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, default: '', maxlength: 20000 },
  tags: [{ type: String, trim: true, lowercase: true }],
  // Roles that may read this article (normalised, e.g. 'itofficer'). Empty = everyone who may use the assistant.
  audience: [{ type: String, trim: true, lowercase: true }],
  enabled: { type: Boolean, default: true },
  // 'manual' articles are written by the IT Manager. 'auto' ones are built from
  // the portal guide each website release publishes (see ai/portalGuide.js):
  // they are replaced on every sync and can only be turned on or off.
  source: { type: String, enum: ['manual', 'auto'], default: 'manual' },
  autoKey: { type: String, default: undefined },
  module: { type: String, default: '' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedByName: { type: String, default: '' },
}, { timestamps: true });

aiKnowledgeSchema.index({ autoKey: 1 }, { unique: true, sparse: true });
aiKnowledgeSchema.index({ title: 'text', body: 'text', tags: 'text' }, { weights: { title: 5, tags: 3, body: 1 } });

module.exports = mongoose.models.AiKnowledge || mongoose.model('AiKnowledge', aiKnowledgeSchema);
