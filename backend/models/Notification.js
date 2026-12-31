const mongoose = require("mongoose");

const NotificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true },
  read: { type: Boolean, default: false },
  type: { type: String, default: 'general' },
  category: { type: String, default: 'general' },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },
  taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task' },
  itTaskId: { type: mongoose.Schema.Types.ObjectId, ref: 'ITTask' },
  commentId: { type: mongoose.Schema.Types.ObjectId },
  link: { type: String, default: '' },
  metadata: { type: mongoose.Schema.Types.Mixed },
  targetId: { type: mongoose.Schema.Types.ObjectId },
  createdAt: { type: Date, default: Date.now },
});

// Being given a task also reaches the person's devices when the website is closed.
// It also appears at once in the desktop app, for every kind of notification.
const push = (docs) => {
  void require('../services/webPush').pushNotifications(docs).catch((e) => console.error('web push failed', e.message));
  void require('../services/desktopEvents').emitDesktopNotifications(docs).catch((e) => console.error('desktop notification failed', e.message));
};
NotificationSchema.post('insertMany', (docs) => push([].concat(docs)));
NotificationSchema.post('save', (doc) => push([doc]));

const Notification = mongoose.model("Notification", NotificationSchema);

module.exports = Notification;
