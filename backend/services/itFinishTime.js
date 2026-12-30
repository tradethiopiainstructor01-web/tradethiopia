// When the work was really finished: the moment the person submitted the version that
// was approved, not the moment a lead got round to approving it.
const DAY = 86400000;
const ADDIS = 3 * 3600000; // Africa/Addis_Ababa, no daylight saving

const toTime = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};
const isDone = (t = {}) => t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus);

/** Milliseconds, or null when not finished. */
const workFinishedAt = (task = {}) => {
  if (!isDone(task)) return null;
  const saved = toTime(task.finishedAt);
  if (saved !== null) return saved;
  const closed = toTime(task.resolvedAt) ?? toTime(task.approvedAt);
  // Tasks approved before finishedAt existed: trust submittedAt only when nothing happened after it.
  const submitted = toTime(task.submittedAt);
  if (submitted !== null && closed !== null && submitted <= closed && task.approvalStatus === 'approved'
    && !task.reopenCount && !((toTime(task.rejectedAt) ?? 0) > submitted)) return submitted;
  return closed;
};

/** Last moment of the due date in Addis Ababa. */
const endOfDueDay = (value) => {
  const due = toTime(value);
  return due === null ? null : (Math.floor((due + ADDIS) / DAY) + 1) * DAY - ADDIS - 1;
};

/** true / false, or null when there is no due date or it is not finished. */
const finishedOnTime = (task) => {
  const due = endOfDueDay(task.endDate);
  const end = workFinishedAt(task);
  return due === null || end === null ? null : end <= due;
};

module.exports = { DAY, ADDIS, toTime, isDone, workFinishedAt, endOfDueDay, finishedOnTime };
