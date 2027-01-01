const mongoose = require('mongoose');

// One piece of a COO order, given by the department manager to someone in their team.
const itemSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assigneeName: { type: String, default: '' },
  dueDate: { type: Date, default: null },
  status: { type: String, enum: ['todo', 'doing', 'done', 'blocked'], default: 'todo' },
  note: { type: String, default: '' },
  doneAt: { type: Date, default: null },
  updatedAt: { type: Date, default: Date.now },
});

const updateSchema = new mongoose.Schema({
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  byName: { type: String, default: '' },
  text: { type: String, required: true },
  at: { type: Date, default: Date.now },
}, { _id: true });

// A plan or an order from the COO to a department.
const cooDirectiveSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  kind: { type: String, enum: ['plan', 'order'], default: 'order' },
  department: { type: String, required: true, index: true },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
  dueDate: { type: Date, default: null },
  status: {
    type: String,
    enum: ['issued', 'acknowledged', 'in_progress', 'done', 'cancelled'],
    default: 'issued',
    index: true,
  },
  issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  issuedByName: { type: String, default: '' },
  acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  acknowledgedByName: { type: String, default: '' },
  acknowledgedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  items: { type: [itemSchema], default: [] },
  updates: { type: [updateSchema], default: [] },
}, { timestamps: true });

cooDirectiveSchema.index({ 'items.assignee': 1 });

module.exports = mongoose.model('CooDirective', cooDirectiveSchema);
