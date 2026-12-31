const mongoose = require('mongoose');

// One message in an assistant chat. `steps` records what the assistant did
// (which tool ran and whether it worked) so the panel can show it again later.
const stepSchema = new mongoose.Schema({
  tool: { type: String, default: '' },
  label: { type: String, default: '' },
  status: { type: String, enum: ['running', 'done', 'failed', 'blocked'], default: 'done' },
  note: { type: String, default: '' },
}, { _id: false });

const aiMessageSchema = new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'AiConversation', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  text: { type: String, default: '' },
  // What the person was looking at when they asked (ids and labels only).
  context: { type: mongoose.Schema.Types.Mixed, default: null },
  steps: { type: [stepSchema], default: [] },
  // Links the assistant offers to records it used: [{ label, href }].
  links: { type: [{ label: String, href: String, _id: false }], default: [] },
  status: { type: String, enum: ['complete', 'stopped', 'error'], default: 'complete' },
  errorKind: { type: String, default: '' },
  model: { type: String, default: '' },
  tokensIn: { type: Number, default: 0 },
  tokensOut: { type: Number, default: 0 },
  feedback: { type: String, enum: ['', 'up', 'down'], default: '' },
}, { timestamps: true });

aiMessageSchema.index({ conversation: 1, createdAt: 1 });

module.exports = mongoose.models.AiMessage || mongoose.model('AiMessage', aiMessageSchema);
