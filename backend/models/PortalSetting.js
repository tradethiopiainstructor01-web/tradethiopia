const mongoose = require('mongoose');

// Choices that apply to the whole portal, one document per topic (for example key 'login').
const portalSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  theme: { type: String, default: '' },
  privileges: { type: mongoose.Schema.Types.Mixed, default: undefined },
  celebrateUntil: { type: Date, default: undefined },
  celebrateText: { type: String, default: undefined },
  updatedByName: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.models.PortalSetting || mongoose.model('PortalSetting', portalSettingSchema);
