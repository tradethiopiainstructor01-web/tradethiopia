const mongoose = require('mongoose');

// Workspace-level integration settings (one document per provider).
const ITIntegrationSchema = new mongoose.Schema({
  provider: { type: String, required: true, unique: true },
  org: { type: String, default: '' },
  // 'org' = GitHub organization, 'user' = personal account that owns the repos.
  ownerType: { type: String, enum: ['org', 'user'], default: 'org' },
  tokenEnc: { type: String, default: '' },
  // Secret shared with GitHub webhooks (encrypted), and small job state.
  webhookSecretEnc: { type: String, default: '' },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  login: { type: String, default: '' },
  connectedByName: { type: String, default: '' },
  connectedAt: { type: Date },
}, { timestamps: true });

module.exports = mongoose.model('ITIntegration', ITIntegrationSchema);
