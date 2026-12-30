const mongoose = require('mongoose');

// One row per kind of IT data ("tasks", "projects", ...): n goes up by one on every change.
const ITChangeSchema = new mongoose.Schema({
  _id: String,
  n: { type: Number, default: 0 },
  at: { type: Date, default: Date.now },
}, { versionKey: false });

module.exports = mongoose.models.ITChange || mongoose.model('ITChange', ITChangeSchema);
