const mongoose = require('mongoose');

const ProjectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  // Short uppercase prefix for issue keys, e.g. "TRD" -> TRD-12
  key: { type: String, trim: true, uppercase: true, default: '' },
  issueCounter: { type: Number, default: 0 },
  description: { type: String, default: '' },
  lead: { type: String, default: '' }, // the lead's current name, kept in step with leadUser
  leadUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // The project team. Members with a linked GitHub username get access to the linked repo.
  members: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, default: '' },
    addedByName: { type: String, default: '' },
    addedAt: { type: Date, default: Date.now },
    _id: false,
  }],
  // Business area for reporting (tasks inherit it unless they set their own).
  // A Team Leader asks; only the IT Manager deletes or declines.
  deleteRequest: {
    byId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: { type: String, default: '' },
    reason: { type: String, default: '', maxlength: 500 },
    at: { type: Date },
  },
  workCategory: { type: String, enum: ['', 'ecommerce', 'tesbinn', 'enisra', 'tradex', 'internal_systems', 'external_systems', 'it_support'], default: '' },
  color: { type: String, default: '#2d6a4f' },
  startDate: { type: Date },
  endDate: { type: Date },
  status: { type: String, enum: ['planning', 'active', 'completed', 'archived'], default: 'planning' },
  // Max issues per board column before the column is flagged (0 = no limit)
  wipLimits: {
    in_progress: { type: Number, default: 0 },
    review: { type: Number, default: 0 },
  },
  // Plan documents (specs, designs, contracts) stored in Appwrite.
  documents: [{
    fileId: { type: String, required: true },
    name: { type: String, required: true },
    mimeType: { type: String, default: '' },
    size: { type: Number, default: 0 },
    category: { type: String, default: 'other' },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedByName: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  }],
  // Quick links: repository, staging site, designs, etc.
  links: [{
    title: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    addedByName: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  }],
  // Linked GitHub repository (company organization).
  repo: {
    owner: { type: String, default: '' },
    name: { type: String, default: '' },
    fullName: { type: String, default: '' },
    url: { type: String, default: '' },
    defaultBranch: { type: String, default: '' },
    private: { type: Boolean, default: true },
    linkedAt: { type: Date },
    linkedByName: { type: String, default: '' },
    webhookId: { type: Number },
    automation: {
      enabled: { type: Boolean, default: false }, // GitHub sends updates (webhook works)
      off: { type: Boolean, default: false }, // the IT Manager switched it off
      checkedAt: { type: Date },
      hookTriedAt: { type: Date },
      hookError: { type: String, default: '' },
      lastEventAt: { type: Date },
      lastSyncAt: { type: Date },
      processed: [{ type: String }], // event ids already applied (commit sha / PR action)
      // Work started without a task key, later turned into a task: "pr:12" / "branch:name" -> issue key.
      manualLinks: [{ ref: { type: String, required: true }, issueKey: { type: String, required: true }, _id: false }],
      log: [{
        at: { type: Date, default: Date.now },
        text: { type: String, default: '' },
        issueKey: { type: String, default: '' },
        url: { type: String, default: '' },
      }],
    },
  },
  // Official project guideline document — only the IT Manager can edit.
  guidelines: {
    content: { type: String, default: '' },
    version: { type: Number, default: 0 },
    updatedByName: { type: String, default: '' },
    updatedAt: { type: Date },
    history: [{
      content: String,
      version: Number,
      updatedByName: String,
      updatedAt: Date,
    }],
  },
  // Environment variables; values are AES-256-GCM encrypted (services/itVault).
  envVars: [{
    key: { type: String, required: true, trim: true },
    valueEnc: { type: String, default: '' },
    description: { type: String, default: '' },
    environment: { type: String, enum: ['development', 'staging', 'production'], default: 'development' },
    updatedByName: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  }],
  envAccessLog: [{
    userName: { type: String, default: '' },
    action: { type: String, default: '' },
    key: { type: String, default: '' },
    environment: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
}, { timestamps: true });

ProjectSchema.plugin(require('../services/itLive').liveUpdates, 'projects');

module.exports = mongoose.model('Project', ProjectSchema);
