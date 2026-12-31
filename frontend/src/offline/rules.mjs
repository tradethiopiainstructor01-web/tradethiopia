// What may be done while offline, and how a queued change is judged when it is sent.
// Plain functions (no browser APIs), so they are tested with `node --test`.

// A person's own work on an IT task may be saved offline. Anything that changes what other
// people get (who does it, priority, planning, approvals) needs the internet.
export const OFFLINE_TASK_FIELDS = new Set([
  'taskName', 'description', 'subtasks', 'labels', 'estimateHours', 'storyPoints', 'workCategory', 'issueType',
]);

const TASK = /^\/api\/it\/([a-f0-9]{24})(?:\/(comments|worklog|workflow))?$/i;
const LABELS = { update: 'Task change', workflow: 'Moved task', comment: 'Comment', worklog: 'Work logged' };

/**
 * Whether a change may wait in the queue. `path` is relative to the API host, e.g. /api/it/<id>/comments.
 * Returns { ok: true, kind, taskId, conflictChecked } or { ok: false }.
 */
export const offlineRule = (method, path, body = {}) => {
  const match = TASK.exec(String(path || '').split('?')[0]);
  if (!match) return { ok: false };
  const [, taskId, action] = match;
  const verb = String(method || '').toUpperCase();
  if (verb === 'PUT' && !action) {
    const fields = Object.keys(body || {});
    if (!fields.length || !fields.every((f) => OFFLINE_TASK_FIELDS.has(f))) return { ok: false };
    return { ok: true, kind: 'update', taskId, conflictChecked: true };
  }
  if (verb === 'POST' && action === 'workflow') return { ok: true, kind: 'workflow', taskId, conflictChecked: true };
  if (verb === 'POST' && action === 'comments') return { ok: true, kind: 'comment', taskId, conflictChecked: false };
  if (verb === 'POST' && action === 'worklog') return { ok: true, kind: 'worklog', taskId, conflictChecked: false };
  return { ok: false };
};

export const labelFor = (kind) => LABELS[kind] || 'Change';

/** No reply at all means the network is down (or the server unreachable): keep it queued. */
export const isNetworkFailure = (error) => Boolean(error) && !error.response;

/** What to do with a queued change after the server answered. */
export const outcome = (status, body) => {
  if (status >= 200 && status < 300) return 'done';
  if (status === 409 && body?.conflict) return 'conflict';
  if (status === 409 && body?.inProgress) return 'retry';
  if (status === 401) return 'login'; // signed out meanwhile: wait for the next login
  if (status >= 500 || status === 408 || status === 429 || !status) return 'retry';
  return 'rejected'; // not allowed any more, task gone, invalid: the person is told
};

/** After a change to a task is saved, later queued changes to it build on the saved version. */
export const rebase = (items, taskId, updatedAt) => items.map((item) => (
  item.taskId === taskId && item.state === 'pending' && item.conflictChecked && updatedAt
    ? { ...item, base: updatedAt }
    : item
));

/** Changes are sent oldest first, only the signed-in person's, never one that waits for a decision. */
export const sendable = (items, userId) => items
  .filter((item) => item.userId === userId && item.state === 'pending')
  .sort((a, b) => a.createdAt - b.createdAt || a.seq - b.seq);

let seq = 0;
export const newItem = ({ method, path, body, userId, base, rule, title = '', now = Date.now(), random = Math.random }) => ({
  id: `off-${now.toString(36)}-${random().toString(36).slice(2, 10)}`,
  seq: seq++,
  userId,
  method: String(method).toUpperCase(),
  path,
  body,
  taskId: rule.taskId,
  kind: rule.kind,
  conflictChecked: rule.conflictChecked,
  base: rule.conflictChecked ? base || null : null,
  title,
  state: 'pending',
  createdAt: now,
});
