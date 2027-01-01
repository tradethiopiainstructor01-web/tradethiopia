const mongoose = require('mongoose');

// When each signed-in person last used the portal. Only the newest moment is kept, and it
// disappears by itself after half an hour, so this is never a history of anyone's day.
const portalPresenceSchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // the person, so there is one row each
  lastSeenAt: { type: Date, required: true, expires: 1800 },
});

module.exports = mongoose.models.PortalPresence || mongoose.model('PortalPresence', portalPresenceSchema);
