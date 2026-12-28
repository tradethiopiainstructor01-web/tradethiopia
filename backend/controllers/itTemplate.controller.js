const mongoose = require('mongoose');
const ITTemplate = require('../models/ITTemplate');
const ITTask = require('../models/ITTask');
const User = require('../models/user.model');
const { ensureBuiltIns, runTemplate: runTemplateService } = require('../services/itTemplates');
const { normalizeRole, isItLeadRole, managerAssigneeError } = require('../services/itRoles');

const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
// Employee onboarding belongs to HR, so IT templates are offboarding or general only.
const KINDS = ['offboarding', 'general'];
const isItMember = (role) => normalizeRole(role).startsWith('it') || normalizeRole(role) === 'admin';
const nameOf = (u = {}) => u.fullName || u.username || u.email || '';
const isDone = (t) => t.status === 'done' || ['completed', 'approved'].includes(t.workflowStatus);

const requireMember = (req, res) => {
  if (!req.user) { res.status(401).json({ success: false, message: 'Login required' }); return false; }
  if (!isItMember(req.user.role)) { res.status(403).json({ success: false, message: 'Only the IT team can use checklists.' }); return false; }
  return true;
};
const requireLead = (req, res) => {
  if (!requireMember(req, res)) return false;
  if (!isItLeadRole(req.user.role)) { res.status(403).json({ success: false, message: 'Only the IT Manager or Team Leader can change templates.' }); return false; }
  return true;
};

const clean = (body = {}) => {
  const steps = (Array.isArray(body.steps) ? body.steps : String(body.steps || '').split('\n'))
    .map((s) => String(s).trim()).filter(Boolean).slice(0, 60);
  const out = {
    name: String(body.name || '').trim().slice(0, 120),
    description: String(body.description || '').trim().slice(0, 1000),
    emoji: String(body.emoji || '📋').trim().slice(0, 8) || '📋',
    steps,
    defaultAssignee: String(body.defaultAssignee || '').trim(),
    dueInDays: Math.max(0, Math.min(90, Number(body.dueInDays) || 0)),
  };
  if (KINDS.includes(body.kind)) out.kind = body.kind;
  if (PRIORITIES.includes(body.priority)) out.priority = body.priority;
  const areas = ITTask.schema.path('workCategory').enumValues;
  if (body.workCategory !== undefined) out.workCategory = areas.includes(body.workCategory) ? body.workCategory : '';
  if (body.active !== undefined) out.active = Boolean(body.active);
  return out;
};

// Templates plus the checklists in progress (and recently finished).
const listTemplates = async (req, res) => {
  if (!requireMember(req, res)) return;
  try {
    await ensureBuiltIns();
    const templates = await ITTemplate.find({ kind: { $ne: 'onboarding' } }).sort({ kind: -1, name: 1 }).lean();
    const since = new Date(Date.now() - 45 * 86400000);
    const tasks = await ITTask.find({ template: { $ne: null }, $or: [{ updatedAt: { $gte: since } }, { status: { $ne: 'done' } }] })
      .select('taskName template templateKind checklistFor assignedTo subtasks endDate status workflowStatus createdAt resolvedAt issueKey')
      .sort({ createdAt: -1 }).limit(100).lean();
    const byId = new Map(templates.map((t) => [String(t._id), t]));
    const people = await User.find({ _id: { $in: tasks.map((t) => t.checklistFor).filter(Boolean) } }).select('fullName username email').lean();
    const personById = new Map(people.map((p) => [String(p._id), nameOf(p)]));
    const checklists = tasks.map((t) => {
      const steps = t.subtasks || [];
      const tpl = byId.get(String(t.template));
      return {
        _id: t._id,
        title: t.taskName,
        templateName: tpl?.name || '',
        emoji: tpl?.emoji || '📋',
        kind: t.templateKind || tpl?.kind || 'general',
        about: t.checklistFor ? personById.get(String(t.checklistFor)) || '' : '',
        assignedTo: t.assignedTo || [],
        done: steps.filter((s) => s.done).length,
        total: steps.length,
        dueDate: t.endDate,
        finished: isDone(t),
        overdue: !isDone(t) && t.endDate && new Date(t.endDate) < new Date(),
        createdAt: t.createdAt,
      };
    });
    res.json({ success: true, data: { templates, checklists }, canManage: isItLeadRole(req.user.role) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const createTemplate = async (req, res) => {
  if (!requireLead(req, res)) return;
  try {
    const data = clean(req.body);
    if (!data.name) return res.status(400).json({ success: false, message: 'Give the template a name.' });
    if (!data.steps.length) return res.status(400).json({ success: false, message: 'Add at least one step.' });
    const template = await ITTemplate.create({ ...data, createdByName: nameOf(req.user) });
    res.status(201).json({ success: true, data: template });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateTemplate = async (req, res) => {
  if (!requireLead(req, res)) return;
  try {
    if (!mongoose.isValidObjectId(req.params.templateId)) return res.status(404).json({ success: false, message: 'Template not found' });
    const template = await ITTemplate.findById(req.params.templateId);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found' });
    const data = clean({ ...template.toObject(), ...req.body });
    if (!data.name || !data.steps.length) return res.status(400).json({ success: false, message: 'A template needs a name and at least one step.' });
    if (template.builtInKey === 'offboarding') data.kind = 'offboarding'; // automatic offboarding relies on it
    Object.assign(template, data);
    await template.save();
    res.json({ success: true, data: template });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteTemplate = async (req, res) => {
  if (!requireLead(req, res)) return;
  try {
    const template = await ITTemplate.findById(req.params.templateId);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found' });
    if (template.builtInKey) {
      // Starter templates come back if deleted, so switch them off instead.
      template.active = false;
      await template.save();
      return res.json({ success: true, data: template, message: 'Starter template switched off.' });
    }
    await template.deleteOne();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Use a template → one task with the steps as subtasks.
const runTemplate = async (req, res) => {
  if (!requireMember(req, res)) return;
  try {
    const template = await ITTemplate.findById(req.params.templateId).lean();
    if (!template || !template.active || template.kind === 'onboarding') return res.status(404).json({ success: false, message: 'Template not found or switched off' });
    const peopleKind = template.kind === 'offboarding';
    if (peopleKind && !isItLeadRole(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Only the IT Manager or Team Leader can start offboarding.' });
    }
    const { subject, assignee, dueDate, projectId, employeeId } = req.body || {};
    let employee = null;
    if (peopleKind) {
      if (!mongoose.isValidObjectId(employeeId)) return res.status(400).json({ success: false, message: 'Choose the employee.' });
      employee = await User.findById(employeeId).select('fullName username email role resignedAt').lean();
      if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });
      if (template.kind === 'offboarding') {
        const existing = await ITTask.findOne({ offboardingFor: employee._id }).select('_id').lean();
        if (existing) return res.status(409).json({ success: false, message: `${nameOf(employee)} already has an offboarding checklist.`, taskId: existing._id });
      }
    }
    const owner = String(assignee || '').trim();
    const block = await managerAssigneeError(req, [owner || template.defaultAssignee]);
    if (block) return res.status(403).json({ success: false, message: block });
    const task = await runTemplateService({
      template,
      subject,
      assignee: owner,
      dueDate: dueDate || undefined,
      projectId: mongoose.isValidObjectId(projectId) ? projectId : null,
      employee,
      actorName: nameOf(req.user),
      actorId: req.user._id,
    });
    res.status(201).json({ success: true, data: { _id: task._id, title: task.taskName } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'This person already has an offboarding checklist.' });
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { listTemplates, createTemplate, updateTemplate, deleteTemplate, runTemplate };
