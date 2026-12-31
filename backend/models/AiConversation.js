const mongoose = require('mongoose');

// One assistant chat. Private to its owner: every query filters by user.
const aiConversationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, default: 'New chat', trim: true, maxlength: 120 },
  titleSetByUser: { type: Boolean, default: false },
  pinned: { type: Boolean, default: false },
  lastMessageAt: { type: Date, default: Date.now },
  messageCount: { type: Number, default: 0 },
  // Plain text of the conversation's messages, kept short, for search.
  searchText: { type: String, default: '', select: false },
}, { timestamps: true });

aiConversationSchema.index({ user: 1, pinned: -1, lastMessageAt: -1 });

module.exports = mongoose.models.AiConversation || mongoose.model('AiConversation', aiConversationSchema);
