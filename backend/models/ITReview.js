const mongoose = require('mongoose');

// Monthly performance review of one IT team member: the numbers are computed live,
// this keeps what the IT Manager / Team Leader wrote and agreed with the person.
const ITReviewSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, default: '' },
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ }, // YYYY-MM
  rating: { type: Number, min: 0, max: 5, default: 0 }, // overall stars of reviews written before `evaluation`; 0 = not rated
  // Task score + three lead ratings, frozen when saved: { ratings, notes, tasks, parts, total }.
  evaluation: { type: mongoose.Schema.Types.Mixed },
  wentWell: { type: String, default: '', maxlength: 3000 },
  toImprove: { type: String, default: '', maxlength: 3000 },
  actions: [{
    text: { type: String, required: true, maxlength: 300 },
    done: { type: Boolean, default: false },
    _id: false,
  }],
  // Snapshot of the numbers when the review was saved (so later edits don't change history).
  snapshot: { type: mongoose.Schema.Types.Mixed },
  createdByName: { type: String, default: '' },
  updatedByName: { type: String, default: '' },
}, { timestamps: true });

ITReviewSchema.index({ user: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('ITReview', ITReviewSchema);
