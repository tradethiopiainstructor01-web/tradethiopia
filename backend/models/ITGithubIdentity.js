const mongoose = require('mongoose');

// Links a team member (by display name, as used in task assignees) to a GitHub login.
const ITGithubIdentitySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  login: { type: String, required: true, trim: true },
  avatarUrl: { type: String, default: '' },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedByName: { type: String, default: '' },
}, { timestamps: true });

ITGithubIdentitySchema.index({ login: 1 });

module.exports = mongoose.model('ITGithubIdentity', ITGithubIdentitySchema);
