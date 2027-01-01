// Which IT notifications interrupt someone with the desktop pop-up, and which wait
// quietly in the notification list. One rule for the whole IT workspace:
//   pop up — high or urgent work given to you, work sent back to you, work waiting
//            for your approval, and a new high or urgent request for the people who triage;
//   quiet  — everything else (comments, progress, finished work, reminders…).

const URGENT = ['urgent', 'high', 'highest', 'critical', 'blocker'];
const isHighPriority = (p) => URGENT.includes(String(p || '').trim().toLowerCase());

const itAlertIsUrgent = ({ event, priority, workflowStatus, recipient } = {}) => {
  if (event === 'assigned') return isHighPriority(priority);
  if (event === 'request') return isHighPriority(priority);
  if (event === 'status') {
    if (workflowStatus === 'rejected') return recipient === 'assignee';
    if (workflowStatus === 'submitted') return recipient === 'approver';
  }
  return false;
};

module.exports = { isHighPriority, itAlertIsUrgent };
