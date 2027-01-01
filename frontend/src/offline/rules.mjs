// What may be done while offline, and how a queued change is judged when it is sent.
// Plain functions (no browser APIs), so they are tested with `node --test`.

// A person's own work on an IT task may be saved offline. Anything that changes what other
// people get (who does it, priority, planning, approvals) needs the internet.
export const OFFLINE_TASK_FIELDS = new Set([
  'taskName', 'description', 'subtasks', 'labels', 'estimateHours', 'storyPoints', 'workCategory', 'issueType',
]);

// Customer follow-ups (Customer Service): adding to the record's history is always safe,
// because nothing anyone else wrote is replaced. Sales follow-ups: a customer's details may be
// changed offline, checked against colleagues' changes, but completing a sale (payment slip,
// commission, Finance) and uploading documents need the internet.
const ATTEMPT_TYPES = new Set(['call', 'message', 'email']);
const DOCUMENT_FIELDS = ['passportPhoto', 'nationalIdFrontImage', 'nationalIdBackImage', 'paymentScreenshot'];
const STORED_DOCUMENT = '__stored_document__';
const isDocumentUpload = (value) => typeof value === 'string' && value !== '' && value !== STORED_DOCUMENT;

// A new record (a walk-in, a request, a candidate, a finance draft) cannot clash with anyone's
// work, and the server checks it as usual when it arrives (duplicates, budget, open period).
// Passwords are never kept on the computer: such a request needs the internet.
const hasPassword = (formData) => {
  try {
    const data = typeof formData === 'string' ? JSON.parse(formData) : formData;
    return Boolean(data && String(data.laptopPassword || '').trim());
  } catch { return true; }
};
const FINANCE_DRAFTS = 'invoices|bills|expenses|journalEntries|payments|customers|vendors';

const ID = '([a-f0-9]{24})';
const RULES = [
  { re: new RegExp(`^/api/it/${ID}$`, 'i'), method: 'PUT', kind: 'update', resource: 'it', conflictChecked: true,
    allow: (body) => { const f = Object.keys(body); return f.length > 0 && f.every((k) => OFFLINE_TASK_FIELDS.has(k)); } },
  { re: new RegExp(`^/api/it/${ID}/workflow$`, 'i'), method: 'POST', kind: 'workflow', resource: 'it', conflictChecked: true },
  { re: new RegExp(`^/api/it/${ID}/comments$`, 'i'), method: 'POST', kind: 'comment', resource: 'it' },
  { re: new RegExp(`^/api/it/${ID}/worklog$`, 'i'), method: 'POST', kind: 'worklog', resource: 'it' },
  { re: new RegExp(`^/api/followups/${ID}/notes$`, 'i'), method: 'POST', kind: 'followupNote', resource: 'followup',
    allow: (body) => String(body.text || '').trim() !== '' },
  { re: new RegExp(`^/api/followups/${ID}/communications$`, 'i'), method: 'POST', kind: 'followupLog', resource: 'followup',
    allow: (body) => String(body.channel || '').trim() !== '' },
  { re: new RegExp(`^/api/followups/${ID}/attempts$`, 'i'), method: 'PATCH', kind: 'followupAttempt', resource: 'followup',
    allow: (body) => ATTEMPT_TYPES.has(body.type) },
  { re: new RegExp(`^/api/followups/${ID}/lastCalled$`, 'i'), method: 'PATCH', kind: 'followupCalled', resource: 'followup' },
  { re: new RegExp(`^/api/sales-?customers/${ID}$`, 'i'), method: 'PUT', kind: 'salesUpdate', resource: 'sales', conflictChecked: true,
    allow: (body) => Object.keys(body).length > 0 && body.followupStatus !== 'Completed' && body.saleDate === undefined
      && !DOCUMENT_FIELDS.some((f) => isDocumentUpload(body[f])) },
  // Reception: register a walk-in.
  { re: /^\/api\/sales-?customers$/i, method: 'POST', kind: 'receptionLead', resource: 'reception', newRecord: true,
    allow: (body) => body.source === 'Reception' && !DOCUMENT_FIELDS.some((f) => isDocumentUpload(body[f])) },
  // HR: anyone's own request (no attachments: those are sent as files), and recruitment.
  { re: /^\/api\/employee-requests$/i, method: 'POST', kind: 'employeeRequest', resource: 'hr', newRecord: true,
    allow: (body) => Boolean(body.category) && !hasPassword(body.formData) },
  { re: /^\/api\/candidate-pool$/i, method: 'POST', kind: 'candidateAdd', resource: 'hr', newRecord: true },
  { re: new RegExp(`^/api/candidate-pool/${ID}$`, 'i'), method: 'PUT', kind: 'candidateUpdate', resource: 'hr', conflictChecked: true,
    allow: (body) => body.hiredStatus !== 'hired' }, // hiring creates an account: online only
  // Finance: new drafts only; approving, posting and paying need the internet.
  { re: new RegExp(`^/api/finance-erp/(?:${FINANCE_DRAFTS})$`), method: 'POST', kind: 'financeDraft', resource: 'finance', newRecord: true,
    allow: (body) => body.status === undefined || body.status === '' || body.status === 'draft' },
  // Social Media: the team's KPI report for a period (one per period, checked against a
  // colleague's report for the same period).
  { re: /^\/api\/social-kpi-reports$/i, method: 'POST', kind: 'socialKpi', resource: 'social', conflictChecked: true,
    recordOf: (body) => `${body.periodType}:${body.periodKey}`,
    allow: (body) => Boolean(body.periodType && body.periodKey) },
  // ENISRA: follow-ups with companies and job seekers.
  { re: /^\/api\/ensra-followups$/i, method: 'POST', kind: 'ensraAdd', resource: 'enisra', newRecord: true },
  { re: new RegExp(`^/api/ensra-followups/${ID}$`, 'i'), method: 'PUT', kind: 'ensraUpdate', resource: 'enisra', conflictChecked: true },
  // Training follow-ups (the add and edit forms; bulk edits and imports need the internet).
  { re: /^\/api\/training-followups$/i, method: 'POST', kind: 'trainingAdd', resource: 'training', newRecord: true },
  { re: new RegExp(`^/api/training-followups/${ID}$`, 'i'), method: 'PUT', kind: 'trainingUpdate', resource: 'training', conflictChecked: true },
  // B2B buyers and sellers.
  { re: /^\/api\/(?:buyers|sellers)$/i, method: 'POST', kind: 'b2bAdd', resource: 'b2b', newRecord: true },
  { re: new RegExp(`^/api/(?:buyers|sellers)/${ID}$`, 'i'), method: 'PUT', kind: 'b2bUpdate', resource: 'b2b', conflictChecked: true },
  // The shared notes board: new notes, and edits checked against a colleague's edit.
  { re: /^\/api\/notes$/i, method: 'POST', kind: 'noteAdd', resource: 'notes', newRecord: true,
    allow: (body) => String(body.title || '').trim() !== '' && String(body.content || '').trim() !== '' },
  { re: new RegExp(`^/api/notes/${ID}$`, 'i'), method: 'PUT', kind: 'noteUpdate', resource: 'notes', conflictChecked: true },
  // A department head's monthly report: its own version check refuses it if a colleague sent a newer one.
  { re: /^\/api\/department-reports\/mine$/i, method: 'PUT', kind: 'deptReport', resource: 'report',
    recordOf: (body) => `report:${body.month}`, allow: (body) => /^\d{4}-\d{2}$/.test(String(body.month || '')) },
];

/** A colleague's report for the same period counts as newer than "none" when this was written. */
export const SAW_NONE = '1970-01-01T00:00:00.000Z';

const LABELS = {
  update: 'Task change', workflow: 'Moved task', comment: 'Comment', worklog: 'Work logged',
  followupNote: 'Customer note', followupLog: 'Call or message logged', followupAttempt: 'Attempt counted',
  followupCalled: 'Marked as called', salesUpdate: 'Customer change',
  receptionLead: 'Walk-in customer', employeeRequest: 'Employee request', candidateAdd: 'New candidate',
  candidateUpdate: 'Candidate change', financeDraft: 'Finance record',
  socialKpi: 'KPI report', ensraAdd: 'New ENISRA follow-up', ensraUpdate: 'ENISRA follow-up change',
  trainingAdd: 'New training follow-up', trainingUpdate: 'Training follow-up change', b2bAdd: 'New buyer or seller',
  b2bUpdate: 'Buyer or seller change', noteAdd: 'New note', noteUpdate: 'Note change', deptReport: 'Department report',
};

/**
 * Whether a change may wait in the queue. `path` is relative to the API host, e.g. /api/it/<id>/comments.
 * Returns { ok: true, kind, resource, recordId, taskId, conflictChecked } or { ok: false }.
 */
export const offlineRule = (method, path, body = {}) => {
  const clean = String(path || '').split('?')[0];
  const verb = String(method || '').toUpperCase();
  const data = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  for (const rule of RULES) {
    const match = rule.re.exec(clean);
    if (!match || rule.method !== verb) continue;
    if (rule.allow && !rule.allow(data)) return { ok: false };
    const recordId = rule.recordOf ? rule.recordOf(data) : (rule.newRecord ? null : match[1]);
    // taskId: the IT screens (and changes queued by older versions) look for it.
    return { ok: true, kind: rule.kind, resource: rule.resource, recordId, taskId: recordId, conflictChecked: Boolean(rule.conflictChecked) };
  }
  return { ok: false };
};

/** The API path for a request made with the shared client (whose base already ends in /api). */
export const apiPath = (url) => {
  const path = String(url || '').replace(/^https?:\/\/[^/]+/i, '');
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  return /^\/api(\/|$)/.test(withSlash) ? withSlash : `/api${withSlash}`;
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

const recordOf = (item) => item.recordId || item.taskId;

/** After a change to a record is saved, later queued changes to it build on the saved version. */
export const rebase = (items, recordId, updatedAt) => items.map((item) => (
  recordOf(item) === recordId && item.state === 'pending' && item.conflictChecked && updatedAt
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
  recordId: rule.recordId || rule.taskId,
  resource: rule.resource || 'it',
  kind: rule.kind,
  conflictChecked: rule.conflictChecked,
  base: rule.conflictChecked ? base || null : null,
  title,
  state: 'pending',
  createdAt: now,
});
