// Requests inbox helpers. A request is work asked for by someone outside the
// IT team: the new request form, or a customer-service support ticket.
export const REQUEST_TYPES = [
  { id: 'problem', label: 'Something is broken', emoji: '🛠️' },
  { id: 'access', label: 'Access or account', emoji: '🔑' },
  { id: 'device', label: 'Device or equipment', emoji: '💻' },
  { id: 'feature', label: 'New feature or change', emoji: '✨' },
  { id: 'other', label: 'Other', emoji: '💬' },
];
export const REQUEST_TYPE_BY_ID = Object.fromEntries(REQUEST_TYPES.map((t) => [t.id, t]));

// Same targets as the backend (hours): [first response, resolution].
export const SLA_HOURS = { urgent: [2, 24], high: [4, 48], normal: [24, 72], low: [48, 168] };
export const PRIORITY_OPTIONS = [
  { id: 'urgent', label: 'Urgent', hint: 'Work is stopped' },
  { id: 'high', label: 'High', hint: 'Slowing me down a lot' },
  { id: 'normal', label: 'Normal', hint: 'Needed this week' },
  { id: 'low', label: 'Low', hint: 'Whenever possible' },
];

export const isRequest = (t = {}) => Boolean(t.intakeStatus) || t.category === 'Support Ticket' || t.requestSource === 'it_request_form';

/** 'new' | 'accepted' | 'declined' | null (not a request). */
export const intakeState = (t = {}) => {
  if (!isRequest(t)) return null;
  if (t.intakeStatus) return t.intakeStatus;
  // Customer-service tickets: waiting until someone is assigned.
  const assigned = (t.assignedTo || []).length || t.taskLeader;
  return !assigned && (!t.supportStatus || t.supportStatus === 'requested') ? 'new' : 'accepted';
};

/** Hidden from boards and reports until accepted. */
export const isHiddenFromBoards = (t = {}) => ['new', 'declined'].includes(intakeState(t));

const toTime = (v) => { const x = v ? new Date(v).getTime() : NaN; return Number.isNaN(x) ? null : x; };
export const requestedTime = (t) => toTime(t.requestedAt) ?? toTime(t.createdAt);
export const responseDue = (t) => toTime(t.sla?.responseDueAt)
  ?? (requestedTime(t) !== null ? requestedTime(t) + (SLA_HOURS[t.priority]?.[0] || 24) * 3600000 : null);
export const firstResponseTime = (t) => toTime(t.triagedAt) ?? toTime(t.managerAcceptedAt);

/** Response target met? true / false / null (still waiting and not yet late). */
export const responseMet = (t, now = Date.now()) => {
  const due = responseDue(t);
  const resp = firstResponseTime(t);
  if (due === null) return null;
  if (resp !== null) return resp <= due;
  return now > due ? false : null;
};

export const formatWait = (ms) => {
  if (ms === null || ms === undefined) return '—';
  const h = ms / 3600000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  if (h < 48) return `${Math.round(h)}h`;
  return `${Math.round(h / 24)}d`;
};
