const mongoose = require('mongoose');

// One assistant chat. Its owner's own; the IT Manager can review it (read-only, logged).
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
aiConversationSchema.index({ lastMessageAt: 1, pinned: 1 }); // the clean-up of old chats

module.exports = mongoose.models.AiConversation || mongoose.model('AiConversation', aiConversationSchema);
