const mongoose = require('mongoose');
const { workFinishedAt } = require('../services/itFinishTime');
const { settleStatus } = require('../services/itStatus');

const ITTaskSchema = new mongoose.Schema({
  taskName: { type: String, required: false },
  projectType: { type: String, enum: ['internal', 'external'], required: true },
  // For external tasks: category (should be a string, not array); for internal: platform (should also be a string)
  category: { type: String, default: '' },
  platform: { type: String, default: '' },
  client: { type: String, default: '' },
  actionType: {
    type: String,
    required: true
  },
  description: { type: String, default: '' },
  attachments: [{ type: String }], // Array of file URLs
  status: { type: String, enum: ['pending', 'ongoing', 'done'], default: 'pending' },
  taskKind: { type: String, enum: ['project', 'quick'], default: 'project' },
  // Business area for reporting; '' = inherit from the project.
  workCategory: { type: String, enum: ['', 'ecommerce', 'tesbinn', 'enisra', 'tradex', 'internal_systems', 'external_systems', 'it_support'], default: '' },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  sprint: { type: mongoose.Schema.Types.ObjectId, ref: 'Sprint', default: null },
  // Jira-style issue tracking fields (project tasks)
  issueType: { type: String, enum: ['task', 'story', 'bug', 'epic', 'improvement'], default: 'task' },
  issueKey: { type: String, default: '' },
  issueNumber: { type: Number },
  storyPoints: { type: Number, min: 0, default: null },
  labels: [{ type: String, trim: true }],
  epic: { type: mongoose.Schema.Types.ObjectId, ref: 'ITTask', default: null },
  rank: { type: Number, default: 0 },
  estimateHours: { type: Number, min: 0, default: null },
  subtasks: [{
    title: { type: String, required: true, trim: true },
    done: { type: Boolean, default: false },
    assignee: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now }
  }],
  workLogs: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
    userName: { type: String, default: '' },
    hours: { type: Number, required: true, min: 0 },
    note: { type: String, default: '' },
    loggedAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now }
  }],
  links: [{
    linkType: { type: String, enum: ['blocks', 'blocked_by', 'relates_to', 'duplicates', 'duplicated_by'], required: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: 'ITTask', required: true },
    createdAt: { type: Date, default: Date.now }
  }],
  watchers: [{ type: String }],
  // The first time each assignee opened (or started) the task.
  seenBy: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, default: '' },
    at: { type: Date, default: Date.now },
    _id: false,
  }],
  delegations: [{
    from: { type: String, default: '' },
    to: { type: String, required: true },
    note: { type: String, default: '' },
    byUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now }
  }],
  startedAt: { type: Date },
  reopenCount: { type: Number, default: 0 },
  returnCount: { type: Number, default: 0 },
  // Manager's review of finished work (quality 1-5, creative solution flag).
  qualityReview: {
    rating: { type: Number, min: 1, max: 5 },
    creative: { type: Boolean, default: false },
    note: { type: String, default: '' },
    byName: { type: String, default: '' },
    at: { type: Date },
  },
  // Recognition from teammates or the manager.
  kudos: [{
    fromName: { type: String, default: '' },
    kind: { type: String, enum: ['fast', 'creative', 'quality', 'helpful', 'teamwork'], default: 'quality' },
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  }],
  resolvedAt: { type: Date },
  // When the approved version was submitted (resolvedAt is when it was approved). Used for performance.
  finishedAt: { type: Date },
  workflowStatus: {
    type: String,
    enum: ['pending', 'assigned', 'in_progress', 'submitted', 'approved', 'rejected', 'completed'],
    default: 'pending'
  },
  progressNote: { type: String, default: '' },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
  submittedAt: { type: Date },
  rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
  rejectedAt: { type: Date },
  approvalStatus: { type: String, enum: ['not_submitted', 'pending_approval', 'approved', 'rejected'], default: 'not_submitted' },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
  approvedAt: { type: Date },
  approvalNote: { type: String, default: '' },
  startDate: { type: Date },
  endDate: { type: Date },
  // The due date was filled in by the system (request target, sprint end or side-task default), not chosen.
  dueDefaulted: { type: Boolean, default: false },
  remarks: { type: String, default: '' },
  date: { type: Date, default: Date.now },
  taskLeader: { type: String, default: '' },
  assignedTo: [{ type: String }], // Array of assigned user IDs
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
  requestedBy: { type: String, default: '' },
  requestedDepartment: { type: String, default: '' },
  requestSource: { type: String, default: '' },
  // Requests inbox: 'new' waits for triage, then 'accepted' or 'declined'.
  // Recurring duties: which duty created this task, and for which due date.
  recurringDuty: { type: mongoose.Schema.Types.ObjectId, ref: 'ITRecurringDuty', default: null },
  recurrenceDate: { type: String, default: '' },
  lastReminderAt: { type: Date },
  // Checklist templates: which template created this task and who it is about.
  template: { type: mongoose.Schema.Types.ObjectId, ref: 'ITTemplate', default: null },
  templateKind: { type: String, default: '' },
  checklistFor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  offboardingFor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // Code linked to this task through its issue key (commits and pull requests on GitHub).
  devLinks: [{
    kind: { type: String, enum: ['commit', 'pr'], required: true },
    ref: { type: String, required: true }, // commit sha or PR number
    title: { type: String, default: '' },
    url: { type: String, default: '' },
    actor: { type: String, default: '' },
    state: { type: String, enum: ['committed', 'open', 'merged', 'merged_other'], default: 'committed' },
    branch: { type: String, default: '' },
    at: { type: Date },
    _id: false,
  }],
  // Offboarding ends with the IT Manager's clearance; nobody else can close it.
  clearance: {
    status: { type: String, enum: ['', 'requested', 'granted', 'returned'], default: '' },
    requestedAt: { type: Date },
    requestedByName: { type: String, default: '' },
    decidedAt: { type: Date },
    decidedByName: { type: String, default: '' },
    note: { type: String, default: '', maxlength: 1000 },
  },
  intakeStatus: { type: String, enum: ['', 'new', 'accepted', 'declined'], default: '' },
  requestType: { type: String, default: '' },
  declineReason: { type: String, default: '' },
  triagedAt: { type: Date },
  triagedByName: { type: String, default: '' },
  ticketCategory: { type: String, default: '' },
  priority: { type: String, default: 'normal' },
  supportRequestNote: { type: String, default: '' },
  supportStatus: { type: String, default: 'requested' },
  requestedAt: { type: Date },
  managerAcceptedAt: { type: Date },
  managerAcceptedByName: { type: String, default: '' },
  managerAcceptedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  staffAcceptedAt: { type: Date },
  staffAcceptedByName: { type: String, default: '' },
  staffAcceptedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sla: {
    responseDueAt: { type: Date },
    resolutionDueAt: { type: Date },
    escalatedAt: { type: Date },
    escalationReason: { type: String, default: '' }
  },
  requesterFeedback: {
    rating: { type: Number, default: 0 },
    comment: { type: String, default: '' },
    submittedBy: { type: String, default: '' },
    submittedAt: { type: Date }
  },
  ticketRecords: [{ type: mongoose.Schema.Types.Mixed }],
  progressPercent: { type: Number, min: 0, max: 100, default: 0 },
  featureCount: { type: Number, default: 0 }, // Number of features added to the task
  comments: [{
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
    authorName: { type: String, default: '' },
    authorRole: { type: String, default: '' },
    body: { type: String, required: true },
    audience: { type: String, enum: ['general', 'cs_manager', 'staff_manager', 'internal_staff'], default: 'general' },
    createdAt: { type: Date, default: Date.now }
  }],
  reminders: [{
    title: { type: String, required: true },
    note: { type: String, default: '' },
    type: { type: String, enum: ['task', 'action', 'deadline', 'review'], default: 'task' },
    dueAt: { type: Date },
    isDone: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
    createdAt: { type: Date, default: Date.now }
  }],
  auditLog: [{
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
    actorName: { type: String, default: '' },
    actorRole: { type: String, default: '' },
    action: { type: String, required: true },
    from: { type: mongoose.Schema.Types.Mixed },
    to: { type: mongoose.Schema.Types.Mixed },
    note: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true, strict: false });

ITTaskSchema.index({ project: 1, sprint: 1 });

// Keep resolvedAt in step with completion so burndown / created-vs-resolved
// reports have a real resolution timestamp regardless of which endpoint
// changed the status.
// Lifecycle timestamps used for performance metrics:
// startedAt (first time work began), resolvedAt (finished), reopenCount
// (finished work that had to be reopened), returnCount (sent back from review).
ITTaskSchema.post('init', function rememberWorkflow() {
  this.$locals.prevWorkflow = this.workflowStatus;
});

// Every task has a due date, so "late" means the same everywhere.
ITTaskSchema.pre('save', async function fillDueDate() {
  const { defaultSideTaskDue } = require('../services/itIntake');
  if (this.isModified('endDate') && this.endDate && !this.isNew) this.dueDefaulted = false;
  if (this.endDate) return;
  if (this.sla?.resolutionDueAt) {
    this.endDate = this.sla.resolutionDueAt;
  } else if (this.sprint && (this.isNew || this.isModified('sprint'))) {
    const sprint = await mongoose.model('Sprint').findById(this.sprint).select('endDate').lean().catch(() => null);
    if (sprint?.endDate) this.endDate = sprint.endDate;
  } else if (this.isNew && this.taskKind === 'quick') {
    this.endDate = defaultSideTaskDue(this.priority, this.createdAt || new Date());
  }
  if (this.endDate) this.dueDefaulted = true;
});

ITTaskSchema.pre('save', function trackLifecycle(next) {
  // An offboarding checklist cannot be closed (board drag, bulk, approve…) without the
  // IT Manager's clearance: trying to finish it asks for clearance instead.
  if (this.templateKind === 'offboarding' && this.clearance?.status !== 'granted'
    && (this.status === 'done' || ['completed', 'approved'].includes(this.workflowStatus))) {
    this.status = 'ongoing';
    this.workflowStatus = 'submitted';
    this.approvalStatus = 'pending_approval';
    if (this.clearance?.status !== 'requested') {
      this.set('clearance', { status: 'requested', requestedAt: new Date(), requestedByName: this.$locals.actorName || '' });
    }
  }
  // One status: the workflow step decides `status` and `approvalStatus`. A change made
  // only to the old `status` field is turned into the matching workflow step first.
  const statusLed = this.isModified('status') && (!this.isModified('workflowStatus')
    || (this.isNew && this.workflowStatus === 'pending' && this.status !== 'pending'));
  settleStatus(this, { statusLed, previousStep: this.$locals.prevWorkflow });
  // Whoever an issue is given to joins the project team (see post-save below).
  this.$locals.peopleChanged = this.isNew || this.isModified('assignedTo') || this.isModified('taskLeader') || this.isModified('project');
  const isDone = this.status === 'done';
  // The clock starts when work really begins, not when it is merely assigned.
  const isActive = !isDone && (['in_progress', 'submitted'].includes(this.workflowStatus)
    || (this.status === 'ongoing' && !['pending', 'assigned'].includes(this.workflowStatus)));
  if (isActive && !this.startedAt) this.startedAt = new Date();
  if (isDone && !this.resolvedAt) this.resolvedAt = new Date();
  if (!isDone && this.resolvedAt) {
    this.resolvedAt = undefined;
    this.reopenCount = (this.reopenCount || 0) + 1;
  }
  const prev = this.$locals.prevWorkflow;
  if (this.isModified('workflowStatus') && this.workflowStatus === 'submitted' && prev !== 'submitted' && !this.isModified('submittedAt')) {
    this.submittedAt = new Date();
  }
  // A lead's delay in approving never counts against the person who submitted.
  if (!isDone) this.finishedAt = undefined;
  else if (!this.finishedAt) {
    this.finishedAt = prev === 'submitted' && this.submittedAt
      ? new Date(Math.min(this.submittedAt.getTime(), this.resolvedAt.getTime()))
      : new Date(workFinishedAt(this));
  }
  if (this.isModified('workflowStatus') && prev === 'submitted'
    && ['rejected', 'in_progress', 'assigned', 'pending'].includes(this.workflowStatus)) {
    this.returnCount = (this.returnCount || 0) + 1;
  }
  this.$locals.prevWorkflow = this.workflowStatus;
  next();
});

// One task per duty occurrence, even if two servers run the scheduler at once.
ITTaskSchema.index(
  { recurringDuty: 1, recurrenceDate: 1 },
  { unique: true, partialFilterExpression: { recurringDuty: { $type: 'objectId' } } },
);

// One offboarding checklist per person who leaves.
ITTaskSchema.index(
  { offboardingFor: 1 },
  { unique: true, partialFilterExpression: { offboardingFor: { $type: 'objectId' } } },
);

ITTaskSchema.post('save', function joinProjectTeam(doc) {
  if (!doc.$locals.peopleChanged || !doc.project || doc.taskKind === 'quick') return;
  require('../services/itProjectPeople').joinTaskPeople(doc)
    .catch((e) => console.error('Adding issue people to the project team failed:', e.message));
});

ITTaskSchema.plugin(require('../services/itLive').liveUpdates, 'tasks');

module.exports = mongoose.model('ITTask', ITTaskSchema);
