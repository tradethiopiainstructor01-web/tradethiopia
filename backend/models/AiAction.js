const mongoose = require('mongoose');

// A change the assistant proposed or made. Medium and high risk actions wait
// here as 'pending' until the person confirms the exact preview they saw
// (bound by `hash`). The steps are portal requests run as that person.
const stepSchema = new mongoose.Schema({
  method: { type: String, required: true },
  url: { type: String, required: true },
  body: { type: mongoose.Schema.Types.Mixed },
  label: { type: String, default: '' },
  rowId: { type: String, default: '' },
}, { _id: false });

const checkSchema = new mongoose.Schema({
  url: { type: String, required: true },
  rowId: { type: String, default: '' },
  // Field values the record must still have, as shown in the preview.
  expect: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { _id: false });

const aiActionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userName: { type: String, default: '' },
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'AiConversation', index: true },
  message: { type: mongoose.Schema.Types.ObjectId, ref: 'AiMessage', index: true },
  runId: { type: String, default: '', index: true },
  tool: { type: String, required: true },
  module: { type: String, default: '' },
  risk: { type: String, enum: ['low', 'medium', 'high'], required: true },
  args: { type: mongoose.Schema.Types.Mixed, default: {} },
  hash: { type: String, required: true },
  // What the card shows: title, summary, fields [{label, before, after}], rows, editable, warnings, link.
  preview: { type: mongoose.Schema.Types.Mixed, default: {} },
  target: {
    type: { type: String, default: '' },
    id: { type: String, default: '' },
    label: { type: String, default: '' },
  },
  steps: { type: [stepSchema], default: [] },
  checks: { type: [checkSchema], default: [] },
  status: {
    type: String,
    enum: ['pending', 'running', 'done', 'partial', 'failed', 'cancelled', 'stale', 'expired', 'undoing', 'undone'],
    default: 'pending',
    index: true,
  },
  // Row ids the person unticked before confirming a bulk change.
  skippedRows: { type: [String], default: [] },
  results: { type: [{ label: String, rowId: String, ok: Boolean, error: String, _id: false }], default: [] },
  resultMessage: { type: String, default: '' },
  resultLink: { type: String, default: '' },
  undo: {
    steps: { type: [stepSchema], default: [] },
    checks: { type: [checkSchema], default: [] },
    until: { type: Date },
    label: { type: String, default: '' },
  },
  confirmedAt: { type: Date },
  doneAt: { type: Date },
  undoneAt: { type: Date },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });

aiActionSchema.index({ createdAt: -1 });

module.exports = mongoose.models.AiAction || mongoose.model('AiAction', aiActionSchema);
