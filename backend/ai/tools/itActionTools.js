// IT Workspace actions. Each tool only *prepares* a change: it reads the record
// with the person's permissions, builds a preview and the exact portal requests.
// Nothing changes until the person confirms (medium and high risk), and then the
// portal's own routes run as the person, so its permission checks and workflow
// rules apply (an IT Officer submits work for review and cannot mark it done).
const { register } = require('./registry');
const { portalCall } = require('./portalCall');
const { snapshot } = require('../actions');
const { stateOf, isDone, myAliases, IT_TEAM, IT_LEADS } = require('./itTools');
const { normalizeRole } = require('../access');

const clip = (v, n) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n));
const lower = (v) => String(v || '').trim().toLowerCase();
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const taskLink = (id) => `/it?tab=projects&task=${id}`;
const isLead = (user) => IT_LEADS.includes(normalizeRole(user?.role));

const fail = (kind, message) => Object.assign(new Error(message), { kind });

const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const DATE = { type: 'string', format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Date as YYYY-MM-DD.' };
const TASK_REF = { type: 'string', maxLength: 40, description: 'The task id, or its issue key such as ECP-12.' };

const loadAll = async (ctx) => {
  const res = await portalCall(ctx, { url: '/api/it' });
  return Array.isArray(res?.data) ? res.data : [];
};

// The task as the person sees it, by id or issue key.
const resolveTask = async (ctx, ref) => {
  let id = String(ref || '').trim();
  if (!/^[a-f0-9]{24}$/i.test(id)) {
    const hit = (await loadAll(ctx)).find((t) => lower(t.issueKey) === lower(id));
    if (!hit) throw fail('not_found', `No task "${clip(ref, 30)}" that you can see.`);
    id = String(hit._id);
  }
  const res = await portalCall(ctx, { url: `/api/it/${id}` });
  if (!res?.data) throw fail('not_found', 'That task was not found.');
  return res.data;
};

// Say why before preparing a card: the route would refuse it anyway.
const mustBeAllowed = async (ctx, t, signsOff) => {
  const { viewOnlyError, signOffError } = require('../../services/itLeaderRules');
  if (!isLead(ctx.user)) return;
  const refused = (await viewOnlyError(ctx.user, t)) || (signsOff ? await signOffError(ctx.user, t) : '');
  if (refused) throw fail('permission', refused);
};

const nameOfTask = (t) => (t.issueKey ? `${t.issueKey} ${clip(t.taskName, 60)}` : clip(t.taskName, 70));
const target = (t) => ({ type: 'ITTask', id: String(t._id), label: t.issueKey || clip(t.taskName, 40) });
const check = (t, fields) => ({ url: `/api/it/${t._id}`, rowId: String(t._id), expect: snapshot(t, fields) });

// Matches names to the people already on IT work, so a typo does not create a new name.
const knownPeople = async (ctx) => {
  const names = new Map();
  for (const t of await loadAll(ctx)) {
    for (const n of [t.taskLeader, ...(t.assignedTo || [])]) if (n && String(n).trim()) names.set(lower(n), String(n).trim());
  }
  return [...names.values()];
};

const matchPeople = async (ctx, wanted) => {
  const people = await knownPeople(ctx);
  const me = myAliases(ctx.user);
  const out = [];
  const warnings = [];
  for (const raw of wanted) {
    const w = lower(raw);
    if (!w) continue;
    if (w === 'me' || me.includes(w)) {
      out.push(ctx.user.fullName || ctx.user.username);
      continue;
    }
    const exact = people.find((p) => lower(p) === w);
    if (exact) { out.push(exact); continue; }
    const partial = people.filter((p) => lower(p).split(/\s+/).some((part) => part === w) || lower(p).includes(w));
    if (partial.length === 1) { out.push(partial[0]); continue; }
    if (partial.length > 1) throw fail('invalid', `"${clip(raw, 40)}" matches ${partial.length} people: ${partial.slice(0, 5).join(', ')}. Ask which one.`);
    out.push(String(raw).trim());
    warnings.push(`"${clip(raw, 40)}" is not on any IT task yet. Check the spelling.`);
  }
  return { names: [...new Set(out)], warnings };
};

const STATE_LABEL = {
  pending: 'To do', assigned: 'To do', in_progress: 'In progress', submitted: 'In review', approved: 'Done', completed: 'Done', rejected: 'Returned',
};
const stateLabel = (t) => STATE_LABEL[t.workflowStatus] || (stateOf(t) === 'done' ? 'Done' : 'To do');

// ---------- change status ----------

const MOVES = {
  start: { label: 'Start', to: () => 'in_progress' },
  submit: { label: 'Submit for review', to: () => 'submitted' },
  back_to_todo: { label: 'Move back to To do', to: (t) => ((t.assignedTo || []).length ? 'assigned' : 'pending') },
  done: { label: 'Mark done', to: () => 'completed' },
};

register({
  name: 'it_move_task',
  title: 'Start, submit or finish a task',
  module: 'it',
  risk: 'medium',
  roles: IT_TEAM,
  description: 'Change where an IT task stands: start it (In progress), submit it for review, move it back to To do, or mark it done. IT Officers cannot mark work done: they submit it for review and a Team Leader or the IT Manager approves it. The person confirms on a card first.',
  params: {
    type: 'object',
    properties: {
      task: TASK_REF,
      to: { type: 'string', enum: Object.keys(MOVES) },
      note: { type: 'string', maxLength: 1000, description: 'Optional progress note.' },
    },
    required: ['task', 'to'],
  },
  label: (a) => `Preparing: ${MOVES[a.to]?.label || 'status change'}`,
  prepare: async (a, ctx) => {
    if (a.to === 'done' && !isLead(ctx.user)) {
      throw fail('permission', 'IT Officers cannot mark work done. Submit it for review instead: the Team Leader or IT Manager approves it.');
    }
    const t = await resolveTask(ctx, a.task);
    await mustBeAllowed(ctx, t, a.to === 'done');
    if (isDone(t) && a.to !== 'back_to_todo') return { reason: `${nameOfTask(t)} is already done.` };
    const to = MOVES[a.to].to(t);
    if (t.workflowStatus === to) return { reason: `${nameOfTask(t)} is already ${STATE_LABEL[to].toLowerCase()}.` };
    const after = STATE_LABEL[to];
    return {
      args: { ...a, task: String(t._id) },
      target: target(t),
      preview: {
        title: `${MOVES[a.to].label}: ${t.issueKey || clip(t.taskName, 40)}`,
        summary: `Move ${nameOfTask(t)} from ${stateLabel(t)} to ${after}.`,
        fields: [
          { label: 'Status', before: stateLabel(t), after },
          ...(a.note ? [{ label: 'Note', before: '', after: clip(a.note, 1000) }] : []),
        ],
        editable: [{ name: 'note', label: 'Note', type: 'textarea', value: a.note || '' }],
        warnings: a.to === 'submit' ? ['The Team Leader or IT Manager is told it is ready for review.'] : [],
        link: taskLink(t._id),
      },
      steps: [{ method: 'POST', url: `/api/it/${t._id}/workflow`, body: { workflowStatus: to, note: a.note || '' }, label: MOVES[a.to].label }],
      checks: [check(t, ['workflowStatus', 'status'])],
    };
  },
  finish: async (action, responses) => {
    const t = responses[0]?.data?.data;
    const before = action.checks[0]?.expect?.workflowStatus;
    const undoable = t && ['pending', 'assigned', 'in_progress'].includes(before) && ['in_progress', 'pending', 'assigned'].includes(t.workflowStatus);
    return {
      link: taskLink(action.target.id),
      message: `${action.target.label} is now ${STATE_LABEL[t?.workflowStatus] || 'updated'}.`,
      undo: undoable ? {
        label: 'Undo',
        steps: [{ method: 'POST', url: `/api/it/${action.target.id}/workflow`, body: { workflowStatus: before, note: 'Undone' }, label: 'Put status back' }],
        checks: [{ url: `/api/it/${action.target.id}`, expect: snapshot(t, ['workflowStatus']) }],
      } : null,
    };
  },
});

// ---------- review decision (leads) ----------

register({
  name: 'it_review_decision',
  title: 'Approve or return submitted work',
  module: 'it',
  risk: 'medium',
  roles: IT_LEADS,
  description: 'Approve IT work that is waiting for review (it becomes done), or return it to the assignee with a note saying what must change. Only for tasks in review.',
  params: {
    type: 'object',
    properties: {
      task: TASK_REF,
      decision: { type: 'string', enum: ['approve', 'return'] },
      note: { type: 'string', maxLength: 1000, description: 'Required when returning: what must change.' },
    },
    required: ['task', 'decision'],
  },
  label: (a) => (a.decision === 'approve' ? 'Preparing an approval' : 'Preparing to return work'),
  prepare: async (a, ctx) => {
    if (a.decision === 'return' && !clip(a.note, 1000)) throw fail('invalid', 'Returning work needs a note saying what must change. Ask the person for it.');
    const t = await resolveTask(ctx, a.task);
    await mustBeAllowed(ctx, t, true);
    if (stateOf(t) !== 'in review') return { reason: `${nameOfTask(t)} is not waiting for review (it is ${stateLabel(t)}).` };
    const approve = a.decision === 'approve';
    return {
      args: { ...a, task: String(t._id) },
      target: target(t),
      preview: {
        title: `${approve ? 'Approve' : 'Return'}: ${t.issueKey || clip(t.taskName, 40)}`,
        summary: approve ? `Approve ${nameOfTask(t)} and mark it done.` : `Return ${nameOfTask(t)} to ${(t.assignedTo || []).join(', ') || 'the assignee'} with your note.`,
        fields: [
          { label: 'Status', before: 'In review', after: approve ? 'Done' : 'Returned' },
          ...(a.note ? [{ label: approve ? 'Note' : 'What must change', before: '', after: clip(a.note, 1000) }] : []),
        ],
        editable: [{ name: 'note', label: approve ? 'Note' : 'What must change', type: 'textarea', value: a.note || '' }],
        warnings: [`${(t.assignedTo || []).join(', ') || 'The assignee'} will be notified.`],
        link: taskLink(t._id),
      },
      steps: [{
        method: 'POST',
        url: `/api/it/${t._id}/workflow`,
        body: { workflowStatus: approve ? 'completed' : 'rejected', note: a.note || '' },
        label: approve ? 'Approve' : 'Return',
      }],
      checks: [check(t, ['workflowStatus', 'approvalStatus'])],
    };
  },
  finish: async (action) => ({
    link: taskLink(action.target.id),
    message: action.args.decision === 'approve' ? `${action.target.label} is approved and done.` : `${action.target.label} was returned with your note.`,
  }),
});

// ---------- comment ----------

register({
  name: 'it_add_comment',
  title: 'Add a comment to a task',
  module: 'it',
  risk: 'medium',
  roles: IT_TEAM,
  description: 'Post a comment on an IT task, for example to explain that the person is blocked and why. Write the comment in the person\'s voice, short and clear. The people on the task are notified, so the person checks the exact text first.',
  params: {
    type: 'object',
    properties: {
      task: TASK_REF,
      text: { type: 'string', minLength: 2, maxLength: 2000 },
    },
    required: ['task', 'text'],
  },
  label: () => 'Drafting a comment',
  prepare: async (a, ctx) => {
    const t = await resolveTask(ctx, a.task);
    const text = String(a.text).trim();
    return {
      args: { task: String(t._id), text },
      target: target(t),
      preview: {
        title: `Comment on ${t.issueKey || clip(t.taskName, 40)}`,
        summary: `Post this comment on ${nameOfTask(t)}.`,
        fields: [{ label: 'Comment', before: '', after: text }],
        editable: [{ name: 'text', label: 'Comment', type: 'textarea', value: text }],
        warnings: ['People on the task are notified. A posted comment cannot be removed here.'],
        link: taskLink(t._id),
      },
      steps: [{ method: 'POST', url: `/api/it/${t._id}/comments`, body: { body: text }, label: 'Post comment' }],
    };
  },
  finish: async (action) => ({ link: taskLink(action.target.id), message: `Comment posted on ${action.target.label}.` }),
});

// ---------- log work (low risk, undo) ----------

register({
  name: 'it_log_work',
  title: 'Log time on a task',
  module: 'it',
  risk: 'low',
  roles: IT_TEAM,
  description: 'Log hours the person worked on an IT task (a private time entry; it can be undone). Runs straight away.',
  params: {
    type: 'object',
    properties: {
      task: TASK_REF,
      hours: { type: 'number', minimum: 0.25, maximum: 24 },
      note: { type: 'string', maxLength: 500 },
      date: DATE,
    },
    required: ['task', 'hours'],
  },
  label: (a) => `Logging ${a.hours} h`,
  prepare: async (a, ctx) => {
    const t = await resolveTask(ctx, a.task);
    const body = { hours: a.hours, note: a.note || '', ...(a.date ? { loggedAt: `${a.date}T09:00:00.000Z` } : {}) };
    return {
      args: { ...a, task: String(t._id) },
      target: target(t),
      preview: {
        title: `Log ${a.hours} h on ${t.issueKey || clip(t.taskName, 40)}`,
        summary: `Log ${a.hours} hour${a.hours === 1 ? '' : 's'} on ${nameOfTask(t)}${a.date ? ` for ${a.date}` : ''}.`,
        fields: [{ label: 'Hours', before: '', after: String(a.hours) }, ...(a.note ? [{ label: 'Note', before: '', after: a.note }] : [])],
        link: taskLink(t._id),
      },
      steps: [{ method: 'POST', url: `/api/it/${t._id}/worklog`, body, label: 'Log work' }],
    };
  },
  finish: async (action, responses) => {
    const logs = responses[0]?.data?.data?.workLogs || [];
    const mine = logs.filter((l) => String(l.user?._id || l.user) === String(action.user) && Number(l.hours) === Math.round(action.args.hours * 100) / 100);
    const log = mine[mine.length - 1];
    return {
      link: taskLink(action.target.id),
      message: `${action.args.hours} h logged on ${action.target.label}.`,
      undo: log?._id ? {
        label: 'Undo',
        steps: [{ method: 'DELETE', url: `/api/it/${action.target.id}/worklog/${log._id}`, label: 'Remove the time entry' }],
      } : null,
    };
  },
});

// ---------- edit fields ----------

register({
  name: 'it_update_task',
  title: 'Change a task\'s due date, priority or title',
  module: 'it',
  risk: 'medium',
  roles: IT_TEAM,
  description: 'Change an IT task\'s due date, priority or title. Give only the fields to change. The person confirms on a card first; it can be undone for 30 minutes.',
  params: {
    type: 'object',
    properties: {
      task: TASK_REF,
      dueDate: DATE,
      priority: { type: 'string', enum: PRIORITIES },
      title: { type: 'string', minLength: 3, maxLength: 200 },
    },
    required: ['task'],
    anyOfRequired: ['dueDate', 'priority', 'title'],
  },
  label: () => 'Preparing a task change',
  prepare: async (a, ctx) => {
    const t = await resolveTask(ctx, a.task);
    const body = {};
    const fields = [];
    const undoBody = {};
    if (a.dueDate && a.dueDate !== day(t.endDate)) {
      body.endDate = a.dueDate;
      undoBody.endDate = t.endDate || null;
      fields.push({ label: 'Due date', before: day(t.endDate) || 'none', after: a.dueDate });
    }
    if (a.priority && a.priority !== lower(t.priority || 'normal')) {
      body.priority = a.priority;
      undoBody.priority = t.priority || 'normal';
      fields.push({ label: 'Priority', before: t.priority || 'normal', after: a.priority });
    }
    if (a.title && a.title.trim() !== String(t.taskName || '').trim()) {
      body.taskName = a.title.trim();
      undoBody.taskName = t.taskName;
      fields.push({ label: 'Title', before: clip(t.taskName, 200), after: a.title.trim() });
    }
    if (!fields.length) return { reason: `${nameOfTask(t)} already has those values.` };
    const watched = Object.keys(body);
    return {
      args: { ...a, task: String(t._id) },
      target: target(t),
      preview: {
        title: `Change ${t.issueKey || clip(t.taskName, 40)}`,
        summary: `Change ${fields.map((f) => f.label.toLowerCase()).join(', ')} on ${nameOfTask(t)}.`,
        fields,
        editable: [
          { name: 'dueDate', label: 'Due date', type: 'date', value: a.dueDate || day(t.endDate) || '' },
          { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, value: a.priority || lower(t.priority || 'normal') },
          { name: 'title', label: 'Title', type: 'text', value: a.title || t.taskName || '' },
        ],
        link: taskLink(t._id),
      },
      steps: [{ method: 'PUT', url: `/api/it/${t._id}`, body, label: 'Save changes' }],
      checks: [check(t, watched)],
    };
  },
  finish: async (action, responses) => {
    const t = responses[0]?.data?.data;
    const body = action.steps[0].body;
    const undoBody = {};
    for (const f of action.preview.fields || []) {
      if (f.label === 'Due date') undoBody.endDate = f.before === 'none' ? null : f.before;
      if (f.label === 'Priority') undoBody.priority = f.before;
      if (f.label === 'Title') undoBody.taskName = f.before;
    }
    return {
      link: taskLink(action.target.id),
      message: `${action.target.label} was updated.`,
      undo: t ? {
        label: 'Undo',
        steps: [{ method: 'PUT', url: `/api/it/${action.target.id}`, body: undoBody, label: 'Put the old values back' }],
        checks: [{ url: `/api/it/${action.target.id}`, expect: snapshot(t, Object.keys(body)) }],
      } : null,
    };
  },
});

// ---------- assign (leads) ----------

register({
  name: 'it_assign_task',
  title: 'Assign or reassign a task',
  module: 'it',
  risk: 'medium',
  roles: IT_LEADS,
  description: 'Set who works on an IT task (replaces the current assignees). Use names as they appear on IT tasks. The new people are notified. Use it_team_workload first if the person asks for a suggestion.',
  params: {
    type: 'object',
    properties: {
      task: TASK_REF,
      assignees: { type: 'array', items: { type: 'string', maxLength: 80 }, minItems: 1, maxItems: 8 },
      note: { type: 'string', maxLength: 500 },
    },
    required: ['task', 'assignees'],
  },
  label: () => 'Preparing an assignment',
  prepare: async (a, ctx) => {
    const t = await resolveTask(ctx, a.task);
    const { names, warnings } = await matchPeople(ctx, a.assignees);
    if (!names.length) throw fail('invalid', 'Say who should work on it.');
    const before = (t.assignedTo || []).filter(Boolean);
    if (before.map(lower).sort().join('|') === names.map(lower).sort().join('|')) return { reason: `${nameOfTask(t)} is already assigned to ${names.join(', ')}.` };
    return {
      args: { ...a, task: String(t._id), assignees: names },
      target: target(t),
      preview: {
        title: `Assign ${t.issueKey || clip(t.taskName, 40)}`,
        summary: `Assign ${nameOfTask(t)} to ${names.join(', ')}.`,
        fields: [{ label: 'Assigned to', before: before.join(', ') || 'nobody', after: names.join(', ') }],
        editable: [{ name: 'note', label: 'Note to them', type: 'textarea', value: a.note || '' }],
        warnings: [...warnings, `${names.join(', ')} will be notified.`],
        link: taskLink(t._id),
      },
      steps: [{ method: 'POST', url: `/api/it/${t._id}/reassign`, body: { assignedTo: names, note: a.note || '' }, label: 'Assign' }],
      checks: [check(t, ['assignedTo'])],
    };
  },
  finish: async (action, responses) => {
    const t = responses[0]?.data?.data;
    const before = action.preview.fields[0].before;
    return {
      link: taskLink(action.target.id),
      message: `${action.target.label} is now assigned to ${action.args.assignees.join(', ')}.`,
      undo: t ? {
        label: 'Undo',
        steps: [{ method: 'POST', url: `/api/it/${action.target.id}/reassign`, body: { assignedTo: before === 'nobody' ? [] : before.split(', '), note: 'Undone' }, label: 'Put the old assignees back' }],
        checks: [{ url: `/api/it/${action.target.id}`, expect: snapshot(t, ['assignedTo']) }],
      } : null,
    };
  },
});

// ---------- create ----------

register({
  name: 'it_create_task',
  title: 'Create a task',
  module: 'it',
  risk: 'medium',
  roles: IT_TEAM,
  description: 'Create one IT task: a side task (quick, no project) or a task in a project. Assignees are notified. Ask for a title if there is none; everything else is optional.',
  params: {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 3, maxLength: 200 },
      description: { type: 'string', maxLength: 3000 },
      kind: { type: 'string', enum: ['side task', 'project task'], description: 'Default: side task, unless a project is given.' },
      project: { type: 'string', maxLength: 80, description: 'Project key, name or id (for a project task).' },
      issueType: { type: 'string', enum: ['task', 'story', 'bug', 'improvement'] },
      assignees: { type: 'array', items: { type: 'string', maxLength: 80 }, maxItems: 8 },
      dueDate: DATE,
      priority: { type: 'string', enum: PRIORITIES },
    },
    required: ['title'],
  },
  label: (a) => `Preparing a new task "${clip(a.title, 30)}"`,
  prepare: async (a, ctx) => {
    const kind = a.kind || (a.project ? 'project task' : 'side task');
    let project = null;
    if (kind === 'project task') {
      if (!a.project) throw fail('invalid', 'Which project? Ask the person.');
      const res = await portalCall(ctx, { url: '/api/it-projects' });
      const projects = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      const r = lower(a.project);
      project = projects.find((p) => String(p._id) === a.project || lower(p.key) === r || lower(p.name) === r)
        || projects.find((p) => lower(p.name).includes(r));
      if (!project) throw fail('not_found', `No project "${clip(a.project, 40)}" that you can see.`);
    }
    const { names, warnings } = await matchPeople(ctx, a.assignees || []);
    const today = ctx.today || new Date().toISOString().slice(0, 10);
    const quick = kind === 'side task';
    const body = {
      taskName: a.title.trim(),
      projectType: 'internal',
      platform: 'General',
      actionType: quick ? 'Side task' : 'Function',
      taskKind: quick ? 'quick' : 'project',
      description: (a.description || '').trim(),
      priority: a.priority || 'normal',
      startDate: today,
      endDate: a.dueDate || (quick ? today : undefined),
      assignedTo: names,
      status: 'pending',
      workflowStatus: names.length ? 'assigned' : 'pending',
      project: project ? String(project._id) : null,
      ...(quick ? {} : { issueType: a.issueType || 'task' }),
    };
    return {
      args: { ...a, kind, assignees: names, ...(project ? { project: String(project._id) } : {}) },
      target: { type: 'ITTask', id: '', label: clip(a.title, 40) },
      preview: {
        title: `New ${quick ? 'side task' : 'task'}: ${clip(a.title, 50)}`,
        summary: `Create ${quick ? 'a side task' : `a ${a.issueType || 'task'} in ${project.key ? `${project.key} ` : ''}${project.name}`}.`,
        fields: [
          { label: 'Title', before: '', after: a.title.trim() },
          ...(a.description ? [{ label: 'Description', before: '', after: clip(a.description, 600) }] : []),
          ...(project ? [{ label: 'Project', before: '', after: `${project.key ? `${project.key} ` : ''}${project.name}` }] : []),
          { label: 'Assigned to', before: '', after: names.join(', ') || 'nobody yet' },
          { label: 'Due', before: '', after: body.endDate || 'no date' },
          { label: 'Priority', before: '', after: body.priority },
        ],
        editable: [
          { name: 'title', label: 'Title', type: 'text', value: a.title },
          { name: 'description', label: 'Description', type: 'textarea', value: a.description || '' },
          { name: 'dueDate', label: 'Due date', type: 'date', value: a.dueDate || '' },
          { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, value: a.priority || 'normal' },
        ],
        warnings: [...warnings, ...(names.length ? [`${names.join(', ')} will be notified.`] : [])],
      },
      steps: [{ method: 'POST', url: '/api/it', body, label: 'Create task' }],
    };
  },
  finish: async (action, responses) => {
    const created = responses[0]?.data?.data;
    const t = Array.isArray(created) ? created[0] : created;
    if (!t?._id) return { message: 'The task was created.' };
    action.target = { type: 'ITTask', id: String(t._id), label: t.issueKey || clip(t.taskName, 40) };
    return {
      link: taskLink(t._id),
      message: `Created ${t.issueKey || `"${clip(t.taskName, 60)}"`}.`,
      undo: {
        label: 'Undo (delete it)',
        steps: [{ method: 'DELETE', url: `/api/it/${t._id}`, label: 'Delete the new task' }],
        checks: [{ url: `/api/it/${t._id}`, expect: snapshot(t, ['workflowStatus']) }],
      },
    };
  },
});

// ---------- requests ----------

register({
  name: 'it_send_request',
  title: 'Send a request to IT',
  module: 'it',
  risk: 'medium',
  description: 'Send a request to the IT team for the signed-in person (something broken, access, a device, a new feature). Anyone can use it. Write a short clear title and the details the person gave.',
  params: {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 3, maxLength: 140 },
      details: { type: 'string', maxLength: 4000 },
      type: { type: 'string', enum: ['problem', 'access', 'device', 'feature', 'other'] },
      priority: { type: 'string', enum: PRIORITIES },
    },
    required: ['title'],
  },
  label: () => 'Preparing a request to IT',
  prepare: async (a) => {
    const body = { title: a.title.trim(), details: (a.details || '').trim(), requestType: a.type || 'other', priority: a.priority || 'normal' };
    return {
      args: a,
      target: { type: 'ITTask', id: '', label: clip(a.title, 40) },
      preview: {
        title: `Request to IT: ${clip(a.title, 50)}`,
        summary: 'Send this request to the IT team.',
        fields: [
          { label: 'Title', before: '', after: body.title },
          ...(body.details ? [{ label: 'Details', before: '', after: clip(body.details, 800) }] : []),
          { label: 'Type', before: '', after: body.requestType },
          { label: 'Priority', before: '', after: body.priority },
        ],
        editable: [
          { name: 'title', label: 'Title', type: 'text', value: a.title },
          { name: 'details', label: 'Details', type: 'textarea', value: a.details || '' },
          { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, value: body.priority },
        ],
        warnings: ['The IT team is notified.'],
      },
      steps: [{ method: 'POST', url: '/api/it/requests', body, label: 'Send request' }],
    };
  },
  finish: async () => ({ message: 'Your request was sent to IT. You can follow it under My requests.' }),
});

register({
  name: 'it_triage_request',
  title: 'Accept or decline a new IT request',
  module: 'it',
  risk: 'medium',
  roles: IT_LEADS,
  description: 'Accept a new request sent to IT (as support work, optionally with an assignee, priority and due date) or decline it with a reason for the requester. Get request ids from it_new_requests.',
  params: {
    type: 'object',
    properties: {
      request: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', description: 'The request id.' },
      decision: { type: 'string', enum: ['accept', 'decline'] },
      assignee: { type: 'string', maxLength: 80 },
      priority: { type: 'string', enum: PRIORITIES },
      dueDate: DATE,
      reason: { type: 'string', maxLength: 500, description: 'Required when declining; the requester sees it.' },
    },
    required: ['request', 'decision'],
  },
  label: (a) => (a.decision === 'accept' ? 'Preparing to accept a request' : 'Preparing to decline a request'),
  prepare: async (a, ctx) => {
    if (a.decision === 'decline' && !clip(a.reason, 500)) throw fail('invalid', 'Declining needs a reason for the requester. Ask the person for it.');
    const t = await resolveTask(ctx, a.request);
    if (t.intakeStatus !== 'new') return { reason: `"${clip(t.taskName, 60)}" is no longer a new request (it was ${t.intakeStatus || 'handled'}).` };
    const accept = a.decision === 'accept';
    let assignee = '';
    let warnings = [];
    if (accept && a.assignee) {
      const m = await matchPeople(ctx, [a.assignee]);
      [assignee] = m.names;
      warnings = m.warnings;
    }
    const body = accept
      ? { action: 'support', ...(assignee ? { assignee } : {}), ...(a.priority ? { priority: a.priority } : {}), ...(a.dueDate ? { dueDate: a.dueDate } : {}) }
      : { action: 'decline', reason: a.reason.trim() };
    return {
      args: { ...a, ...(assignee ? { assignee } : {}) },
      target: target(t),
      preview: {
        title: `${accept ? 'Accept' : 'Decline'} request: ${clip(t.taskName, 50)}`,
        summary: accept
          ? `Accept the request from ${t.requestedBy || 'staff'}${assignee ? ` and give it to ${assignee}` : ''}.`
          : `Decline the request from ${t.requestedBy || 'staff'}.`,
        fields: accept
          ? [
            { label: 'Request', before: 'New', after: 'Accepted' },
            ...(assignee ? [{ label: 'Assigned to', before: 'nobody', after: assignee }] : []),
            ...(a.priority ? [{ label: 'Priority', before: t.priority || 'normal', after: a.priority }] : []),
            ...(a.dueDate ? [{ label: 'Due', before: day(t.endDate) || 'none', after: a.dueDate }] : []),
          ]
          : [{ label: 'Request', before: 'New', after: 'Declined' }, { label: 'Reason (the requester sees it)', before: '', after: a.reason.trim() }],
        editable: accept
          ? [
            { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, value: a.priority || t.priority || 'normal' },
            { name: 'dueDate', label: 'Due date', type: 'date', value: a.dueDate || '' },
          ]
          : [{ name: 'reason', label: 'Reason', type: 'textarea', value: a.reason || '' }],
        warnings: [...warnings, `${t.requestedBy || 'The requester'} is told.`],
        link: '/it?tab=requests',
      },
      steps: [{ method: 'POST', url: `/api/it/${t._id}/triage`, body, label: accept ? 'Accept' : 'Decline' }],
      checks: [check(t, ['intakeStatus'])],
    };
  },
  finish: async (action) => ({
    link: action.args.decision === 'accept' ? taskLink(action.target.id) : '/it?tab=requests',
    message: action.args.decision === 'accept' ? 'The request was accepted.' : 'The request was declined and the requester told why.',
  }),
});

// ---------- bulk (high risk) ----------

const BULK_MAX = 25;

register({
  name: 'it_bulk_update',
  title: 'Change many tasks at once',
  module: 'it',
  risk: 'high',
  roles: IT_TEAM,
  description: `Apply one change to several IT tasks at once (up to ${BULK_MAX}): move their status, set priority, set due date, or (leads only) assign them. The person sees every task in a table, can untick rows, and must confirm. Find the tasks first with it_search_tasks.`,
  params: {
    type: 'object',
    properties: {
      tasks: { type: 'array', items: { type: 'string', maxLength: 40 }, minItems: 2, maxItems: BULK_MAX, description: 'Task ids or issue keys.' },
      change: { type: 'string', enum: ['status', 'priority', 'dueDate', 'assignee'] },
      status: { type: 'string', enum: Object.keys(MOVES), description: 'With change=status.' },
      priority: { type: 'string', enum: PRIORITIES, description: 'With change=priority.' },
      dueDate: { ...DATE, description: 'With change=dueDate. YYYY-MM-DD.' },
      assignee: { type: 'string', maxLength: 80, description: 'With change=assignee.' },
    },
    required: ['tasks', 'change'],
  },
  label: (a) => `Preparing a change to ${a.tasks?.length || 'several'} tasks`,
  prepare: async (a, ctx) => {
    const value = a[a.change === 'status' ? 'status' : a.change];
    if (!value) throw fail('invalid', `Say the new ${a.change === 'dueDate' ? 'due date' : a.change}.`);
    if (a.change === 'assignee' && !isLead(ctx.user)) throw fail('permission', 'Only the Team Leader or IT Manager can assign work.');
    if (a.change === 'status' && value === 'done' && !isLead(ctx.user)) throw fail('permission', 'IT Officers cannot mark work done. Submit it for review instead.');
    let assignee = '';
    let warnings = [];
    if (a.change === 'assignee') {
      const m = await matchPeople(ctx, [value]);
      [assignee] = m.names;
      warnings = m.warnings;
    }
    const all = await loadAll(ctx);
    const byId = new Map(all.map((t) => [String(t._id), t]));
    const byKey = new Map(all.filter((t) => t.issueKey).map((t) => [lower(t.issueKey), t]));
    const rows = [];
    const steps = [];
    const checks = [];
    const missing = [];
    const skipped = [];
    for (const ref of [...new Set(a.tasks.map(String))]) {
      const t = byId.get(ref) || byKey.get(lower(ref));
      if (!t) { missing.push(ref); continue; }
      const id = String(t._id);
      const label = t.issueKey || clip(t.taskName, 50);
      let before;
      let after;
      let step;
      let fields;
      if (a.change === 'status') {
        const to = MOVES[value].to(t);
        if (t.workflowStatus === to || (isDone(t) && value !== 'back_to_todo')) { skipped.push(label); continue; }
        before = stateLabel(t);
        after = STATE_LABEL[to];
        step = { method: 'POST', url: `/api/it/${id}/workflow`, body: { workflowStatus: to, note: '' } };
        fields = ['workflowStatus', 'status'];
      } else if (a.change === 'priority') {
        if (lower(t.priority || 'normal') === value) { skipped.push(label); continue; }
        before = t.priority || 'normal';
        after = value;
        step = { method: 'PUT', url: `/api/it/${id}`, body: { priority: value } };
        fields = ['priority'];
      } else if (a.change === 'dueDate') {
        if (day(t.endDate) === value) { skipped.push(label); continue; }
        before = day(t.endDate) || 'none';
        after = value;
        step = { method: 'PUT', url: `/api/it/${id}`, body: { endDate: value } };
        fields = ['endDate'];
      } else {
        if ((t.assignedTo || []).length === 1 && lower(t.assignedTo[0]) === lower(assignee)) { skipped.push(label); continue; }
        before = (t.assignedTo || []).join(', ') || 'nobody';
        after = assignee;
        step = { method: 'POST', url: `/api/it/${id}/reassign`, body: { assignedTo: [assignee], note: '' } };
        fields = ['assignedTo'];
      }
      rows.push({ id, label, title: clip(t.taskName, 80), before, after, link: taskLink(id) });
      steps.push({ ...step, label, rowId: id });
      checks.push(check(t, fields));
    }
    if (!rows.length) {
      return { reason: missing.length ? `None of those tasks could be found (${missing.slice(0, 5).join(', ')}).` : 'All of those tasks already have that value.' };
    }
    const what = { status: 'Status', priority: 'Priority', dueDate: 'Due date', assignee: 'Assigned to' }[a.change];
    const afterText = a.change === 'status' ? MOVES[value].label : a.change === 'assignee' ? assignee : value;
    return {
      args: { ...a, tasks: rows.map((r) => r.id), ...(assignee ? { assignee } : {}) },
      target: { type: 'ITTask', id: '', label: `${rows.length} tasks` },
      preview: {
        title: `${what} → ${afterText} on ${rows.length} task${rows.length === 1 ? '' : 's'}`,
        summary: `Change ${what.toLowerCase()} on ${rows.length} task${rows.length === 1 ? '' : 's'}. Untick any you want to leave as they are.`,
        fields: [{ label: what, before: 'see table', after: afterText }],
        rows,
        warnings: [
          ...warnings,
          ...(missing.length ? [`Not found or not visible to you: ${missing.slice(0, 8).join(', ')}.`] : []),
          ...(skipped.length ? [`Already set, left out: ${skipped.slice(0, 8).join(', ')}${skipped.length > 8 ? '…' : ''}.`] : []),
          ...(a.change === 'assignee' || a.change === 'status' ? ['The people on these tasks are notified.'] : []),
        ],
      },
      steps,
      checks,
    };
  },
  finish: async (action) => {
    const ok = action.results.filter((r) => r.ok).length;
    const failed = action.results.filter((r) => !r.ok);
    return {
      message: failed.length
        ? `${ok} of ${action.results.length} tasks were changed. Not changed: ${failed.map((r) => `${r.label} (${r.error})`).join('; ')}.`
        : `All ${ok} tasks were changed.`,
    };
  },
});

module.exports = { resolveTask, matchPeople, MOVES, STATE_LABEL };
