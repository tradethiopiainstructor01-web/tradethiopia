// Read-only IT Workspace tools. Data comes from the portal's own IT routes,
// called as the signed-in person, so each person sees only what the IT
// dashboard already shows them (officers: their own work; the Team Leader:
// not the IT Manager's own tasks; and so on).
const { register } = require('./registry');
const { portalCall } = require('./portalCall');

const IT_TEAM = ['admin', 'itmanager', 'itadmin', 'itteamleader', 'itleader', 'itofficer', 'it', 'itstaff'];
const IT_LEADS = ['admin', 'itmanager', 'itadmin', 'itteamleader', 'itleader'];

const DAY = 24 * 60 * 60 * 1000;
const clip = (v, n) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n));
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const lower = (v) => String(v || '').trim().toLowerCase();

const myAliases = (user) => [user.fullName, user.name, user.username, user.email].filter(Boolean).map(lower);

const isDone = (t) => t.status === 'done' || ['approved', 'completed'].includes(t.workflowStatus);
const inReview = (t) => t.workflowStatus === 'submitted' || t.approvalStatus === 'pending_approval';
const isOverdue = (t, now = Date.now()) => Boolean(t.endDate) && !isDone(t) && new Date(t.endDate).getTime() < now - DAY / 2;

const stateOf = (t) => {
  if (isDone(t)) return 'done';
  if (inReview(t)) return 'in review';
  if (t.workflowStatus === 'rejected') return 'returned';
  if (t.status === 'ongoing' || t.workflowStatus === 'in_progress') return 'in progress';
  return 'to do';
};

const taskLink = (t) => `/it?tab=projects&task=${t._id}`;

const loadTasks = async (ctx) => {
  const res = await portalCall(ctx, { url: '/api/it' });
  return Array.isArray(res?.data) ? res.data : [];
};

const loadProjects = async (ctx) => {
  const res = await portalCall(ctx, { url: '/api/it-projects' });
  const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
  return list;
};

const projectIndex = (projects) => new Map(projects.map((p) => [String(p._id), p]));

const compactTask = (t, projects) => {
  const p = t.project ? projects?.get(String(t.project)) : null;
  return {
    id: String(t._id),
    key: t.issueKey || null,
    title: clip(t.taskName, 140),
    state: stateOf(t),
    type: t.taskKind === 'quick' ? 'side task' : (t.issueType || 'task'),
    priority: t.priority || 'normal',
    assignees: (t.assignedTo || []).filter(Boolean),
    leader: t.taskLeader || null,
    project: p ? `${p.key ? `${p.key} ` : ''}${p.name}` : null,
    due: day(t.endDate),
    overdue: isOverdue(t),
    points: t.storyPoints ?? null,
    link: taskLink(t),
  };
};

const isMine = (t, aliases) => [t.taskLeader, ...(t.assignedTo || [])].some((n) => aliases.includes(lower(n)));

const findProject = (projects, ref) => {
  const r = lower(ref);
  if (!r) return null;
  return projects.find((p) => String(p._id) === ref || lower(p.key) === r || lower(p.name) === r)
    || projects.find((p) => lower(p.name).includes(r)) || null;
};

const PRIORITY_RANK = { critical: 0, urgent: 0, highest: 0, high: 1, medium: 2, normal: 2, low: 3, lowest: 4 };
const byUrgency = (a, b) => (Number(b.overdue) - Number(a.overdue))
  || ((a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0)
  || ((PRIORITY_RANK[lower(a.priority)] ?? 2) - (PRIORITY_RANK[lower(b.priority)] ?? 2));

register({
  name: 'it_my_work',
  module: 'it',
  risk: 'read',
  roles: IT_TEAM,
  description: 'The signed-in person\'s own open IT work (tasks and side tasks they are assigned to or lead), most urgent first: overdue, then by due date and priority. Use for "what should I do first", "my tasks", "what is late for me".',
  params: { type: 'object', properties: { includeDone: { type: 'boolean', description: 'Also list finished work from the last 7 days.' } } },
  label: () => 'Reading your IT work',
  handler: async ({ includeDone }, ctx) => {
    const [tasks, projects] = await Promise.all([loadTasks(ctx), loadProjects(ctx)]);
    const idx = projectIndex(projects);
    const aliases = myAliases(ctx.user);
    const mine = tasks.filter((t) => isMine(t, aliases));
    const open = mine.filter((t) => !isDone(t)).map((t) => compactTask(t, idx)).sort(byUrgency);
    const result = {
      today: ctx.today,
      openCount: open.length,
      overdueCount: open.filter((t) => t.overdue).length,
      inReviewCount: open.filter((t) => t.state === 'in review').length,
      items: open.slice(0, 40),
    };
    if (includeDone) {
      const weekAgo = Date.now() - 7 * DAY;
      result.recentlyDone = mine.filter((t) => isDone(t) && new Date(t.resolvedAt || t.updatedAt || 0).getTime() > weekAgo)
        .slice(0, 15).map((t) => compactTask(t, idx));
    }
    return result;
  },
});

register({
  name: 'it_search_tasks',
  module: 'it',
  risk: 'read',
  roles: IT_TEAM,
  description: 'Search IT tasks and issues the person can see in the IT Workspace. All filters are optional and combine. Returns a count and up to `limit` tasks.',
  params: {
    type: 'object',
    properties: {
      text: { type: 'string', maxLength: 100, description: 'Words in the title or description, or an issue key such as ECP-12.' },
      state: { type: 'string', enum: ['open', 'to do', 'in progress', 'in review', 'returned', 'done', 'any'], description: 'Default: open (everything not done).' },
      assignee: { type: 'string', maxLength: 80, description: 'Person\'s name, or "me".' },
      project: { type: 'string', maxLength: 80, description: 'Project key, name or id.' },
      type: { type: 'string', enum: ['task', 'story', 'bug', 'epic', 'improvement', 'side task'] },
      overdueOnly: { type: 'boolean' },
      dueWithinDays: { type: 'integer', minimum: 0, maximum: 90 },
      limit: { type: 'integer', minimum: 1, maximum: 50 },
    },
  },
  label: (a) => (a.text ? `Searching IT tasks for "${clip(a.text, 30)}"` : 'Searching IT tasks'),
  handler: async (a, ctx) => {
    const [tasks, projects] = await Promise.all([loadTasks(ctx), loadProjects(ctx)]);
    const idx = projectIndex(projects);
    let list = tasks;
    const state = a.state || 'open';
    if (state === 'open') list = list.filter((t) => !isDone(t));
    else if (state !== 'any') list = list.filter((t) => stateOf(t) === state);
    if (a.text) {
      const q = lower(a.text);
      list = list.filter((t) => lower(t.issueKey) === q || lower(t.taskName).includes(q) || lower(t.description).includes(q) || (t.labels || []).some((l) => lower(l) === q));
    }
    if (a.assignee) {
      const names = lower(a.assignee) === 'me' ? myAliases(ctx.user) : null;
      const q = lower(a.assignee);
      list = list.filter((t) => [t.taskLeader, ...(t.assignedTo || [])].filter(Boolean).some((n) => (names ? names.includes(lower(n)) : lower(n).includes(q))));
    }
    if (a.project) {
      const p = findProject(projects, a.project);
      if (!p) return { count: 0, items: [], note: `No project matching "${a.project}" that you can see.` };
      list = list.filter((t) => String(t.project) === String(p._id));
    }
    if (a.type) list = list.filter((t) => (a.type === 'side task' ? t.taskKind === 'quick' : t.taskKind !== 'quick' && (t.issueType || 'task') === a.type));
    if (a.overdueOnly) list = list.filter((t) => isOverdue(t));
    if (a.dueWithinDays !== undefined) {
      const until = Date.now() + (a.dueWithinDays + 1) * DAY;
      list = list.filter((t) => t.endDate && !isDone(t) && new Date(t.endDate).getTime() <= until);
    }
    const items = list.map((t) => compactTask(t, idx)).sort(byUrgency);
    return { count: items.length, items: items.slice(0, a.limit || 20) };
  },
});

register({
  name: 'it_get_task',
  module: 'it',
  risk: 'read',
  roles: IT_TEAM,
  description: 'Full details of one IT task or issue: description, status, people, dates, subtasks, recent comments and work logs. Give its id or its issue key (e.g. ECP-12).',
  params: {
    type: 'object',
    properties: {
      id: { type: 'string', maxLength: 40 },
      key: { type: 'string', maxLength: 30 },
    },
    anyOfRequired: ['id', 'key'],
  },
  label: (a) => `Reading ${a.key || 'the task'}`,
  handler: async (a, ctx) => {
    let id = a.id;
    if (!id && a.key) {
      const tasks = await loadTasks(ctx);
      const hit = tasks.find((t) => lower(t.issueKey) === lower(a.key));
      if (!hit) return { found: false, note: `No task ${a.key} that you can see.` };
      id = String(hit._id);
    }
    if (!/^[a-f0-9]{24}$/i.test(String(id))) return { found: false, note: 'That is not a task id.' };
    const [res, projects] = await Promise.all([portalCall(ctx, { url: `/api/it/${id}` }), loadProjects(ctx)]);
    const t = res?.data;
    if (!t) return { found: false };
    const base = compactTask(t, projectIndex(projects));
    return {
      found: true,
      ...base,
      description: clip(t.description, 2500),
      workflow: t.workflowStatus,
      started: day(t.startedAt),
      resolved: day(t.resolvedAt),
      created: day(t.createdAt),
      labels: t.labels || [],
      requestedBy: t.requestedBy || null,
      progressNote: clip(t.progressNote, 400),
      returnNote: t.workflowStatus === 'rejected' ? clip(t.approvalNote, 400) : undefined,
      subtasks: (t.subtasks || []).slice(0, 20).map((s) => ({ title: clip(s.title, 120), done: Boolean(s.done), assignee: s.assignee || undefined })),
      recentComments: (t.comments || []).slice(-8).map((c) => ({
        by: c.authorName || 'someone',
        at: day(c.createdAt),
        text: clip(c.body, 500),
      })),
      hoursLogged: (t.workLogs || []).reduce((sum, w) => sum + (Number(w.hours) || 0), 0) || null,
    };
  },
});

const projectSummary = (p, tasks, idx) => {
  const own = tasks.filter((t) => String(t.project) === String(p._id));
  const done = own.filter(isDone).length;
  const overdue = own.filter((t) => isOverdue(t));
  const ended = p.endDate && new Date(p.endDate).getTime() < Date.now() && p.status !== 'completed';
  return {
    id: String(p._id),
    key: p.key || null,
    name: p.name,
    status: p.status,
    lead: p.lead || null,
    start: day(p.startDate),
    end: day(p.endDate),
    pastEndDate: Boolean(ended),
    tasks: own.length,
    done,
    progressPercent: own.length ? Math.round((done / own.length) * 100) : null,
    inReview: own.filter(inReview).length,
    overdue: overdue.length,
    overdueExamples: overdue.slice(0, 5).map((t) => compactTask(t, idx)),
    link: `/it?tab=projects&projectId=${p._id}`,
  };
};

register({
  name: 'it_projects_overview',
  module: 'it',
  risk: 'read',
  roles: IT_TEAM,
  description: 'IT projects the person can see, with progress, overdue work and whether a project is past its end date. Pass `project` for one project in detail (adds a split by person and by state). Use for "which projects are slipping and why".',
  params: {
    type: 'object',
    properties: {
      project: { type: 'string', maxLength: 80, description: 'Project key, name or id. Leave out for all projects.' },
      includeFinished: { type: 'boolean', description: 'Include completed and archived projects.' },
    },
  },
  label: (a) => (a.project ? `Reading project ${clip(a.project, 30)}` : 'Reading IT projects'),
  handler: async (a, ctx) => {
    const [tasks, projects] = await Promise.all([loadTasks(ctx), loadProjects(ctx)]);
    const idx = projectIndex(projects);
    if (a.project) {
      const p = findProject(projects, a.project);
      if (!p) return { found: false, note: `No project matching "${a.project}" that you can see.` };
      const own = tasks.filter((t) => String(t.project) === String(p._id));
      const byPerson = {};
      for (const t of own.filter((x) => !isDone(x))) {
        for (const n of (t.assignedTo || []).length ? t.assignedTo : ['(unassigned)']) {
          byPerson[n] = byPerson[n] || { open: 0, overdue: 0 };
          byPerson[n].open += 1;
          if (isOverdue(t)) byPerson[n].overdue += 1;
        }
      }
      const byState = {};
      for (const t of own) byState[stateOf(t)] = (byState[stateOf(t)] || 0) + 1;
      return { found: true, ...projectSummary(p, tasks, idx), description: clip(p.description, 600), byState, byPerson };
    }
    const list = projects.filter((p) => a.includeFinished || !['completed', 'archived'].includes(p.status));
    const items = list.map((p) => projectSummary(p, tasks, idx))
      .sort((x, y) => (y.overdue + (y.pastEndDate ? 5 : 0)) - (x.overdue + (x.pastEndDate ? 5 : 0)));
    return { count: items.length, items };
  },
});

register({
  name: 'it_team_workload',
  module: 'it',
  risk: 'read',
  roles: IT_LEADS,
  description: 'Open work per IT team member the person can see: open, overdue and in-review tasks and open story points. Use for "who has the least open work" or to suggest an owner.',
  params: { type: 'object', properties: {} },
  label: () => 'Comparing the team\'s workload',
  handler: async (_a, ctx) => {
    const tasks = await loadTasks(ctx);
    const people = {};
    for (const t of tasks.filter((x) => !isDone(x))) {
      for (const n of (t.assignedTo || []).filter(Boolean)) {
        const p = (people[n] = people[n] || { name: n, open: 0, overdue: 0, inReview: 0, openPoints: 0 });
        p.open += 1;
        if (isOverdue(t)) p.overdue += 1;
        if (inReview(t)) p.inReview += 1;
        p.openPoints += Number(t.storyPoints) || 0;
      }
    }
    const items = Object.values(people).sort((a, b) => a.open - b.open || a.overdue - b.overdue);
    return { note: 'Counts only cover tasks with a named assignee. People with no open tasks do not appear.', items };
  },
});

register({
  name: 'it_review_queue',
  module: 'it',
  risk: 'read',
  roles: IT_LEADS,
  description: 'IT work submitted for review and waiting for the Team Leader or IT Manager to approve or return it, oldest first.',
  params: { type: 'object', properties: {} },
  label: () => 'Reading the review queue',
  handler: async (_a, ctx) => {
    const [tasks, projects] = await Promise.all([loadTasks(ctx), loadProjects(ctx)]);
    const idx = projectIndex(projects);
    const items = tasks.filter(inReview)
      .sort((a, b) => new Date(a.submittedAt || a.updatedAt || 0) - new Date(b.submittedAt || b.updatedAt || 0))
      .map((t) => ({ ...compactTask(t, idx), submitted: day(t.submittedAt) }));
    return { count: items.length, items };
  },
});

register({
  name: 'it_new_requests',
  module: 'it',
  risk: 'read',
  roles: IT_LEADS,
  description: 'New requests sent to IT by staff that have not been accepted or declined yet (the Requests inbox).',
  params: { type: 'object', properties: {} },
  label: () => 'Reading new IT requests',
  handler: async (_a, ctx) => {
    const tasks = await loadTasks(ctx);
    const items = tasks.filter((t) => t.intakeStatus === 'new')
      .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
      .map((t) => ({
        id: String(t._id),
        title: clip(t.taskName, 140),
        details: clip(t.description, 400),
        type: t.requestType || t.ticketCategory || null,
        priority: t.priority || 'normal',
        from: t.requestedBy || null,
        department: t.requestedDepartment || null,
        sent: day(t.requestedAt || t.createdAt),
        link: '/it?tab=requests',
      }));
    return { count: items.length, items };
  },
});

register({
  name: 'it_my_requests',
  module: 'it',
  risk: 'read',
  description: 'Requests the signed-in person has sent to IT, and where each one stands.',
  params: { type: 'object', properties: {} },
  label: () => 'Reading your IT requests',
  handler: async (_a, ctx) => {
    const res = await portalCall(ctx, { url: '/api/it/requests/mine' });
    const list = Array.isArray(res?.data) ? res.data : [];
    return {
      count: list.length,
      items: list.slice(0, 30).map((r) => ({
        key: r.issueKey || undefined,
        title: clip(r.title, 140),
        intake: r.intakeStatus || null,
        state: r.resolvedAt ? 'done' : r.workflowStatus || r.status || null,
        assignedTo: r.assignedTo || [],
        sent: day(r.requestedAt || r.createdAt),
        declineReason: r.declineReason ? clip(r.declineReason, 200) : undefined,
      })),
    };
  },
});

module.exports = { isDone, isOverdue, stateOf, compactTask, myAliases, IT_TEAM, IT_LEADS };
