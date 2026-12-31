const mongoose = require('mongoose');

// The assistant's settings: a single document (key 'global') the IT Manager edits.
const aiSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'global', unique: true },
  enabled: { type: Boolean, default: true },
  // Emergency switch: stops every assistant answer and action at once.
  emergencyStop: { type: Boolean, default: false },
  // Who may use it: 'manager' (IT Manager only, for testing), 'selected' or 'everyone'.
  accessMode: { type: String, enum: ['manager', 'selected', 'everyone'], default: 'manager' },
  // With 'selected': normalised roles and department names that may use it.
  allowedRoles: { type: [String], default: undefined },
  allowedDepartments: { type: [String], default: undefined },
  dailyRequestLimit: { type: Number, default: undefined },
  // Actions (Phase 2): the master switch for changes, and single action tools turned off.
  actionsEnabled: { type: Boolean, default: undefined },
  disabledTools: { type: [String], default: undefined },
  // Chat history: chats not used for this many days are removed (0 = keep), and
  // each person keeps at most this many (oldest unpinned go first). Pinned chats stay.
  chatRetentionDays: { type: Number, default: undefined },
  maxChatsPerUser: { type: Number, default: undefined },
  models: {
    default: { type: String, default: '' },
    light: { type: String, default: '' },
    backup: { type: String, default: '' },
  },
  // The Gemini key. `cipher` never leaves the server.
  apiKey: {
    cipher: { type: String, default: '' },
    vaultFingerprint: { type: String, default: '' },
    last4: { type: String, default: '' },
    label: { type: String, default: '' },
    googleProject: { type: String, default: '' },
    tier: { type: String, enum: ['free', 'paid'], default: 'free' },
    addedAt: { type: Date },
    addedByName: { type: String, default: '' },
    lastTestAt: { type: Date },
    lastTestOk: { type: Boolean },
    lastTestMessage: { type: String, default: '' },
  },
  // Modules that a Free key may not process (Google may use free-tier content).
  blockedOnFree: { type: [String], default: undefined },
  // Short extra guidance from the manager added to the assistant's instructions.
  extraGuidance: { type: String, default: '', maxlength: 2000 },
  updatedByName: { type: String, default: '' },
  // Last sync of the portal guide into the knowledge base.
  guideSync: {
    at: { type: Date },
    ok: { type: Boolean },
    buildId: { type: String, default: '' },
    builtAt: { type: Date },
    count: { type: Number, default: 0 },
    message: { type: String, default: '' },
  },
}, { timestamps: true });

module.exports = mongoose.models.AiSettings || mongoose.model('AiSettings', aiSettingsSchema);
