// One status for every IT task.
//
// workflowStatus is the real status; `status` (pending / ongoing / done) and
// `approvalStatus` follow it, so every screen and report agrees on where a task is.
// Older code that still sets only `status` is translated into the matching workflow step.

const DONE_STEPS = ['approved', 'completed'];
const ACTIVE_STEPS = ['in_progress', 'submitted'];

const STATUS_OF = {
  pending: 'pending',
  assigned: 'pending',
  rejected: 'pending',
  in_progress: 'ongoing',
  submitted: 'ongoing',
  approved: 'done',
  completed: 'done',
};

const isDoneStep = (step) => DONE_STEPS.includes(step);

// Finished, by either field (for records saved before the two were kept in step).
const isDoneTask = (task = {}) => task.status === 'done' || isDoneStep(task.workflowStatus);
const DONE_FILTER = { $or: [{ status: 'done' }, { workflowStatus: { $in: DONE_STEPS } }] };
const OPEN_FILTER = { status: { $ne: 'done' }, workflowStatus: { $nin: DONE_STEPS } };

// The workflow step meant by an old-style `status` change.
const workflowFromStatus = (status, current = 'pending', hasAssignee = false) => {
  if (status === 'done') return isDoneStep(current) ? current : 'completed';
  if (status === 'ongoing') return ACTIVE_STEPS.includes(current) ? current : 'in_progress';
  if (status === 'pending') {
    if (isDoneStep(current) || ACTIVE_STEPS.includes(current)) return hasAssignee ? 'assigned' : 'pending';
    return current || 'pending';
  }
  return current;
};

// The approval state that goes with a workflow step.
const approvalFor = (step, current = 'not_submitted') => {
  if (step === 'submitted') return 'pending_approval';
  if (step === 'approved') return 'approved';
  if (step === 'rejected') return 'rejected';
  if (step === 'completed') return current === 'pending_approval' ? 'approved' : current;
  // Pulled back before a decision: it is no longer waiting for one.
  return current === 'pending_approval' ? 'not_submitted' : current;
};

// Brings a task document's three fields into line. `statusLed` says the caller changed
// only `status`, so the workflow follows it instead of the other way round.
const settleStatus = (task, { statusLed = false, previousStep } = {}) => {
  if (statusLed) {
    task.workflowStatus = workflowFromStatus(task.status, previousStep || task.workflowStatus, (task.assignedTo || []).length > 0);
  }
  const step = STATUS_OF[task.workflowStatus] ? task.workflowStatus : 'pending';
  if (task.workflowStatus !== step) task.workflowStatus = step;
  if (task.status !== STATUS_OF[step]) task.status = STATUS_OF[step];
  const approval = approvalFor(step, task.approvalStatus || 'not_submitted');
  if (task.approvalStatus !== approval) task.approvalStatus = approval;
  return task;
};

// Puts right tasks saved before this rule existed. Safe to run more than once.
const syncExistingTasks = async (ITTask) => {
  const fixes = [
    // Marked done through the old field only: the workflow catches up.
    [{ status: 'done', workflowStatus: { $nin: DONE_STEPS } }, { $set: { workflowStatus: 'completed' } }],
    [{ workflowStatus: { $in: DONE_STEPS }, status: { $ne: 'done' } }, { $set: { status: 'done' } }],
    [{ workflowStatus: { $in: ACTIVE_STEPS }, status: { $ne: 'ongoing' } }, { $set: { status: 'ongoing' } }],
    [{ workflowStatus: { $in: ['pending', 'assigned', 'rejected'] }, status: { $ne: 'pending' } }, { $set: { status: 'pending' } }],
    [{ workflowStatus: 'submitted', approvalStatus: { $ne: 'pending_approval' } }, { $set: { approvalStatus: 'pending_approval' } }],
    [{ workflowStatus: 'approved', approvalStatus: { $ne: 'approved' } }, { $set: { approvalStatus: 'approved' } }],
    [{ workflowStatus: { $nin: ['submitted'] }, approvalStatus: 'pending_approval' },
      { $set: { approvalStatus: 'not_submitted' } }],
  ];
  let changed = 0;
  for (const [filter, update] of fixes) {
    // eslint-disable-next-line no-await-in-loop
    const result = await ITTask.updateMany(filter, update, { timestamps: false });
    changed += result.modifiedCount || 0;
  }
  return changed;
};

module.exports = {
  DONE_STEPS,
  STATUS_OF,
  DONE_FILTER,
  OPEN_FILTER,
  isDoneStep,
  isDoneTask,
  workflowFromStatus,
  approvalFor,
  settleStatus,
  syncExistingTasks,
};
