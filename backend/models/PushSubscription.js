const mongoose = require('mongoose');

// One browser on one device that asked for notifications while the site is closed.
const PushSubscriptionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true, maxlength: 2000 },
  keys: {
    p256dh: { type: String, required: true, maxlength: 200 },
    auth: { type: String, required: true, maxlength: 100 },
  },
}, { timestamps: true });

module.exports = mongoose.model('PushSubscription', PushSubscriptionSchema);
