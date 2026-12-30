const mongoose = require('mongoose');

// When each IT team member last had the workspace open. Kept in the database, so it
// is right with several tabs, devices or servers.
const ITPresenceSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  lastSeenAt: { type: Date, required: true },
  loggedOut: { type: Boolean, default: false },
});

module.exports = mongoose.model('ITPresence', ITPresenceSchema);
