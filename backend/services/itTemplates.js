// IT checklist templates (employee onboarding is HR's job, not IT's): starter set, "use template" → task with subtasks,
// and automatic offboarding when HR records a resignation.
const ITTemplate = require('../models/ITTemplate');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const Notification = require('../models/Notification');

const DAY = 86400000;

const BUILT_INS = [
  {
    builtInKey: 'offboarding',
    kind: 'offboarding',
    emoji: '🚪',
    name: 'Employee offboarding',
    description: 'When someone leaves: close every account, recover devices and hand over their work. Starts automatically when HR records a resignation.',
    priority: 'high',
    dueInDays: 2,
    steps: [
      'Disable the company email account (set an auto-reply / forward to the manager)',
      'Deactivate the ERP account and other company systems they used',
      'Remove them from GitHub (org/repos) and revoke their tokens and SSH keys',
      'Revoke VPN, Wi-Fi, server and hosting/cloud access',
      'Change shared passwords they knew (social media, routers, admin panels)',
      'Transfer their files, documents and mailbox to their manager',
      'Collect laptop, phone, access card, keys and other equipment',
      'Back up, wipe and re-image returned devices',
      'Update the device inventory',
      'Remove them from Telegram / WhatsApp work groups',
      'Confirm with HR that IT offboarding is complete',
    ],
  },
  {
    builtInKey: 'device_setup',
    kind: 'general',
    emoji: '💻',
    name: 'New device setup',
    description: 'Get a new or returned laptop/PC ready for someone.',
    priority: 'normal',
    dueInDays: 2,
    steps: [
      'Install / update the operating system',
      'Install antivirus and turn on automatic updates',
      'Install standard software (browser, Office, PDF, Telegram)',
      'Create the user account and set a strong password',
      'Turn on disk encryption / screen lock',
      'Add the device to the inventory (serial number, owner)',
      'Hand over and get a signature',
    ],
  },
  {
    builtInKey: 'release',
    kind: 'general',
    emoji: '🚀',
    name: 'Release / deployment checklist',
    description: 'Ship a new version safely.',
    priority: 'high',
    dueInDays: 1,
    workCategory: 'internal_systems',
    steps: [
      'Code reviewed and merged to main',
      'Tests and build pass in CI',
      'Environment variables set on the server',
      'Database backup taken before deploying',
      'Deploy',
      'Smoke-test the main pages and logins',
      'Tell the team what changed',
      'Watch for errors for 24 hours',
    ],
  },
  {
    builtInKey: 'security_incident',
    kind: 'general',
    emoji: '🛡️',
    name: 'Security incident response',
    description: 'A hacked account, virus, phishing or data leak: act in order.',
    priority: 'urgent',
    dueInDays: 0,
    steps: [
      'Contain: disconnect the device / lock the affected account',
      'Reset passwords and sign out all sessions',
      'Find what happened and what was affected',
      'Check backups and restore data if needed',
      'Inform the IT Manager (and affected people)',
      'Write a short incident report',
      'Fix the cause so it cannot happen again',
    ],
  },
];

// Create any missing starter templates (never overwrites edits).
const ensureBuiltIns = async () => {
  const existing = new Set((await ITTemplate.find({ builtInKey: { $gt: '' } }).select('builtInKey').lean()).map((t) => t.builtInKey));
  const missing = BUILT_INS.filter((t) => !existing.has(t.builtInKey));
  for (const t of missing) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await ITTemplate.create({ workCategory: 'it_support', ...t, createdByName: 'Starter template' });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
};

const notify = async (userIds, text, extra = {}) => {
  if (!userIds.length) return;
  await Notification.insertMany(userIds.map((user) => ({ user, text, type: 'it_checklist', category: 'it', link: '/it?tab=templates', ...extra })));
};

const leadIds = async () => (await User.find({
  role: { $regex: /^(it ?manager|it ?admin|it ?team ?leader|it ?leader)$/i },
  status: 'active',
}).select('_id').lean()).map((u) => u._id);

const nameOf = (u = {}) => u.fullName || u.username || u.email || '';

const idsByRole = async (regex) => (await User.find({ role: { $regex: regex }, status: 'active' }).select('_id').lean()).map((u) => u._id);
const managerIds = () => idsByRole(/^(it ?manager|it ?admin)$/i);
const hrIds = () => idsByRole(/^hr$/i);
const idsByNames = async (names = []) => {
  const wanted = [...new Set(names.filter(Boolean))];
  if (!wanted.length) return [];
  return (await User.find({ $or: [{ fullName: { $in: wanted } }, { username: { $in: wanted } }] }).select('_id').lean()).map((u) => u._id);
};
const uniqIds = (ids) => [...new Map(ids.map((id) => [String(id), id])).values()];

/**
 * Use a template: one task with the steps as subtasks.
 * `employee` (a User) is who the checklist is about, for offboarding.
 */
const runTemplate = async ({ template, subject = '', assignee = '', dueDate, projectId = null, employee = null, actorName = '', actorId = null, auto = false }) => {
  const about = employee ? nameOf(employee) : String(subject || '').trim();
  const title = about ? `${template.name}: ${about}` : template.name;
  const due = dueDate ? new Date(dueDate) : new Date(Date.now() + (template.dueInDays || 0) * DAY);
  const owner = String(assignee || template.defaultAssignee || '').trim();
  const lines = [template.description];
  if (employee) {
    lines.push('', `Employee: ${nameOf(employee)}${employee.email ? ` (${employee.email})` : ''}${employee.role ? ` · ${employee.role}` : ''}`);
    if (employee.resignedAt) lines.push(`Last day: ${new Date(employee.resignedAt).toISOString().slice(0, 10)}`);
  }

  const task = await ITTask.create({
    taskName: title,
    description: lines.filter((l) => l !== undefined).join('\n').trim(),
    projectType: 'internal',
    platform: 'Checklist',
    actionType: 'Checklist',
    taskKind: projectId ? 'project' : 'quick',
    project: projectId || null,
    priority: template.priority,
    workCategory: template.workCategory || 'it_support',
    assignedTo: owner ? [owner] : [],
    status: 'pending',
    workflowStatus: owner ? 'assigned' : 'pending',
    startDate: new Date(),
    endDate: due,
    subtasks: (template.steps || []).filter(Boolean).map((t) => ({ title: t })),
    template: template._id,
    templateKind: template.kind,
    checklistFor: employee?._id || null,
    offboardingFor: template.kind === 'offboarding' && employee ? employee._id : null,
    createdBy: actorId || undefined,
    auditLog: [{
      actorName: actorName || (auto ? 'Automatic' : 'IT'),
      action: 'task_created',
      note: auto ? `Started automatically from "${template.name}" after HR recorded the resignation` : `Created from the "${template.name}" checklist`,
    }],
  });
  await ITTemplate.updateOne({ _id: template._id }, { $inc: { timesUsed: 1 } });

  const ownerUser = owner
    ? await User.findOne({ $or: [{ fullName: owner }, { username: owner }] }).select('_id').lean()
    : null;
  const recipients = ownerUser ? [ownerUser._id] : await leadIds();
  await notify(recipients, `${template.emoji} ${title}${owner ? '' : ' (needs an owner)'}`, { itTaskId: task._id }).catch(() => {});
  // Offboarding: the IT Manager always hears about it, since they give the final clearance.
  if (template.kind === 'offboarding') {
    const managers = (await managerIds()).filter((id) => !recipients.some((r) => String(r) === String(id)));
    await notify(managers, `🚪 ${about || 'An employee'} is leaving. IT offboarding started${owner ? ` (owner: ${owner})` : ''}. You give the final IT clearance.`, { itTaskId: task._id }).catch(() => {});
  }
  return task;
};

// Offboarding for one person who resigned; no-op if it already exists.
const startOffboarding = async (employee) => {
  if (!employee?._id || !employee.resignedAt) return null;
  if (await ITTask.exists({ offboardingFor: employee._id })) return null;
  await ensureBuiltIns();
  const template = await ITTemplate.findOne({ builtInKey: 'offboarding', active: true }).lean()
    || await ITTemplate.findOne({ kind: 'offboarding', active: true }).sort({ createdAt: 1 }).lean();
  if (!template) return null;
  const leader = await User.findOne({ role: { $regex: /^it ?team ?leader$/i }, status: 'active' }).select('fullName username').lean();
  const lastDay = new Date(employee.resignedAt);
  const due = new Date(Math.max(Date.now() + DAY, lastDay.getTime() + DAY));
  try {
    return await runTemplate({ template, employee, assignee: template.defaultAssignee || nameOf(leader), dueDate: due, auto: true });
  } catch (error) {
    if (error.code === 11000) return null; // created at the same moment elsewhere
    throw error;
  }
};

// Daily safety net: anyone who resigned in the last 30 days without an offboarding checklist.
const startPendingOffboardings = async (now = new Date()) => {
  const recent = await User.find({ resignedAt: { $gte: new Date(now.getTime() - 30 * DAY) } })
    .select('fullName username email role resignedAt').lean();
  let started = 0;
  for (const person of recent) {
    // eslint-disable-next-line no-await-in-loop
    if (await startOffboarding(person)) started += 1;
  }
  return started;
};

// The owner (or a lead) asks the IT Manager for clearance once every step is ticked.
const requestClearance = async (task, actorName) => {
  const open = (task.subtasks || []).filter((s) => !s.done);
  if (open.length) {
    const err = new Error(`Finish all steps first (${open.length} left).`);
    err.status = 400;
    throw err;
  }
  task.set('clearance', { status: 'requested', requestedAt: new Date(), requestedByName: actorName });
  task.workflowStatus = 'submitted';
  task.approvalStatus = 'pending_approval';
  task.status = 'ongoing';
  task.auditLog.push({ actorName, action: 'clearance_requested', note: 'Asked the IT Manager for IT clearance' });
  await task.save();
  await notify(await managerIds(), `✅ IT clearance requested by ${actorName}: ${task.taskName}`, { itTaskId: task._id, link: '/it?tab=templates' }).catch(() => {});
  return task;
};

// IT Manager only: grant the clearance (closes the task, tells HR) or send it back.
const decideClearance = async (task, actorName, decision, note = '') => {
  const cleanNote = String(note || '').trim().slice(0, 1000);
  const now = new Date();
  if (decision === 'grant') {
    task.set('clearance', { ...task.clearance?.toObject?.() || task.clearance || {}, status: 'granted', decidedAt: now, decidedByName: actorName, note: cleanNote });
    task.workflowStatus = 'approved';
    task.approvalStatus = 'approved';
    task.approvedAt = now;
    task.status = 'done';
  } else {
    task.set('clearance', { ...task.clearance?.toObject?.() || task.clearance || {}, status: 'returned', decidedAt: now, decidedByName: actorName, note: cleanNote });
    task.workflowStatus = 'in_progress';
    task.approvalStatus = 'rejected';
    task.status = 'ongoing';
  }
  task.comments.push({
    authorName: actorName,
    authorRole: 'IT Manager',
    body: decision === 'grant' ? `IT clearance granted${cleanNote ? `: ${cleanNote}` : ''}` : `Sent back${cleanNote ? `: ${cleanNote}` : ''}`,
    audience: 'general',
  });
  task.auditLog.push({ actorName, action: decision === 'grant' ? 'clearance_granted' : 'clearance_returned', note: cleanNote });
  await task.save();

  const team = await idsByNames([...(task.assignedTo || []), task.taskLeader, task.clearance?.requestedByName]);
  if (decision === 'grant') {
    const person = task.checklistFor ? await User.findById(task.checklistFor).select('fullName username email').lean() : null;
    const who = person ? nameOf(person) : task.taskName;
    await notify(uniqIds([...(await hrIds()), ...team]), `✅ IT clearance granted for ${who} by ${actorName}. All IT accounts, access and devices are handled.`, { itTaskId: task._id, link: '' }).catch(() => {});
  } else {
    await notify(team, `↩️ IT clearance sent back by ${actorName}: ${task.taskName}${cleanNote ? ` (${cleanNote})` : ''}`, { itTaskId: task._id }).catch(() => {});
  }
  return task;
};

module.exports = { BUILT_INS, ensureBuiltIns, runTemplate, startOffboarding, startPendingOffboardings, requestClearance, decideClearance };
