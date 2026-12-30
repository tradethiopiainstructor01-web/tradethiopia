const mongoose = require('mongoose');

// The server's own key pair for web push (VAPID), created once and shared by every server.
const PushKeySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  publicKey: { type: String, required: true },
  privateKeyEnc: { type: String, required: true },
}, { timestamps: true });

module.exports = mongoose.model('PushKey', PushKeySchema);
