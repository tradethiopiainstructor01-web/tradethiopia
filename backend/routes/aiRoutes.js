// The AI assistant API (/api/ai).
//
// Identity always comes from the login session (protect), never from the
// message. Chats are private: every query is filtered by the signed-in user.
// The manager endpoints never return the API key or anything that decrypts it.
const express = require('express');
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth');
const AiConversation = require('../models/AiConversation');
const AiMessage = require('../models/AiMessage');
const AiKnowledge = require('../models/AiKnowledge');
const AiUsage = require('../models/AiUsage');
const AuditLog = require('../models/AuditLog');
const User = require('../models/user.model');
const settingsStore = require('../ai/settings');
const {
  usageBlock, isAssistantManager, normalizeRole, normalizeDept, hasAccess, ACCESS_MODES, MANAGER_ROLES,
} = require('../ai/access');
const Department = require('../models/Department');
const { ACCESS_ROLES } = require('../constants/organization');
const { allowance, countRequest, addTotals } = require('../ai/usage');
const { sanitizeContext, contextAllowed } = require('../ai/agent/context');
const { runAgent } = require('../ai/agent/run');
const provider = require('../ai/providers/gemini');
const { addisLabel, addisDay, nextPacificMidnight } = require('../ai/time');
const crypto = require('crypto');
const AiAction = require('../models/AiAction');
const actions = require('../ai/actions');
const registry = require('../ai/tools');
const { allTools, isAction } = registry;
const retention = require('../ai/retention');
const portalGuide = require('../ai/portalGuide');

// Old chats are cleared in the background, within the manager's limits.
retention.startCleanup(settingsStore.getSettings);
portalGuide.startGuideSync();

// Express 4 does not catch errors thrown by async handlers: send them to next().
const safeRouter = () => {
  const r = express.Router();
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
    const orig = r[m].bind(r);
    r[m] = (path, ...handlers) => orig(path, ...handlers.map((h) => (typeof h === 'function' && h.length < 4
      ? (req, res, next) => Promise.resolve(h(req, res, next)).catch(next)
      : h)));
  }
  return r;
};

const router = safeRouter();
router.use(protect);

const isId = (v) => mongoose.isValidObjectId(v) && /^[a-f0-9]{24}$/i.test(String(v));
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nameOf = (u) => u?.fullName || u?.username || '';

const audit = (req, action, entityType, after, entityId) => AuditLog.create({
  actor: req.user._id,
  action,
  entityType,
  entityId: entityId && isId(entityId) ? entityId : undefined,
  after,
  reason: 'AI assistant settings',
  ip: req.ip || '',
  userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
}).catch((e) => console.error('[ai] audit failed:', e.message));

const BLOCK_TEXT = {
  account: 'Your account cannot use the assistant.',
  stopped: 'The assistant has been paused by the IT Manager. The rest of the portal works as usual.',
  off: 'The assistant is switched off right now. The rest of the portal works as usual.',
  role: 'The assistant is not available to you.',
};

// ---------- status ----------

router.get('/status', async (req, res) => {
  try {
    const settings = await settingsStore.getSettings();
    const block = usageBlock(req.user, settings);
    // People without access learn nothing about the assistant: the portal just hides it.
    if (block === 'role' || block === 'account') {
      return res.json({ success: true, data: { available: false, hidden: true } });
    }
    const key = await settingsStore.getApiKey();
    const manager = isAssistantManager(req.user);
    res.json({
      success: true,
      data: {
        available: !block && Boolean(key.key),
        reason: block ? BLOCK_TEXT[block] : !key.key
          ? (manager ? 'The assistant needs a Gemini key. Add one in Assistant settings.' : 'The assistant is not set up yet.')
          : null,
        blockKind: block || (!key.key ? 'setup' : null),
        isManager: manager,
        keyTier: settings.keyTier,
        allowance: block ? null : await allowance(req.user, settings),
      },
    });
  } catch (error) {
    console.error('[ai] status failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not check the assistant.' });
  }
});

// Everything below needs access. Without it the assistant does not exist for
// the person (404), even if they call the API directly.
router.use(async (req, res, next) => {
  try {
    const block = usageBlock(req.user, await settingsStore.getSettings());
    if (block === 'role' || block === 'account') return res.status(404).json({ success: false, message: 'Not found.' });
    next();
  } catch (error) {
    next(error);
  }
});

// ---------- conversations (private to their owner) ----------

const ownConversation = async (req, id) => (isId(id) ? AiConversation.findOne({ _id: id, user: req.user._id }) : null);

router.get('/conversations', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const filter = { user: req.user._id };
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: rx }, { searchText: rx }];
    }
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const list = await AiConversation.find(filter).sort({ pinned: -1, lastMessageAt: -1 }).limit(limit).lean();
    res.json({ success: true, data: list.map((c) => ({ _id: c._id, title: c.title, pinned: c.pinned, lastMessageAt: c.lastMessageAt, messageCount: c.messageCount })) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Could not load your chats.' });
  }
});

router.get('/conversations/:id/messages', async (req, res) => {
  const convo = await ownConversation(req, req.params.id);
  if (!convo) return res.status(404).json({ success: false, message: 'Chat not found.' });
  const messages = await AiMessage.find({ conversation: convo._id, user: req.user._id }).sort({ createdAt: 1 }).limit(500).lean();
  const acts = await AiAction.find({ user: req.user._id, message: { $in: messages.map((m) => m._id) } }).sort({ createdAt: 1 }).lean();
  const actsByMessage = new Map();
  for (const a of acts) {
    const k = String(a.message);
    if (!actsByMessage.has(k)) actsByMessage.set(k, []);
    actsByMessage.get(k).push(actions.card(a));
  }
  res.json({
    success: true,
    data: {
      conversation: { _id: convo._id, title: convo.title, pinned: convo.pinned },
      messages: messages.map((m) => ({
        _id: m._id, role: m.role, text: m.text, steps: m.steps, links: m.links, status: m.status,
        errorKind: m.errorKind, feedback: m.feedback, context: m.context ? { label: m.context.label } : null, createdAt: m.createdAt,
        actions: actsByMessage.get(String(m._id)) || [],
      })),
    },
  });
});

router.patch('/conversations/:id', async (req, res) => {
  const convo = await ownConversation(req, req.params.id);
  if (!convo) return res.status(404).json({ success: false, message: 'Chat not found.' });
  if (typeof req.body.title === 'string' && req.body.title.trim()) {
    convo.title = req.body.title.trim().slice(0, 120);
    convo.titleSetByUser = true;
  }
  if (typeof req.body.pinned === 'boolean') convo.pinned = req.body.pinned;
  await convo.save();
  res.json({ success: true, data: { _id: convo._id, title: convo.title, pinned: convo.pinned } });
});

router.delete('/conversations/:id', async (req, res) => {
  const convo = await ownConversation(req, req.params.id);
  if (!convo) return res.status(404).json({ success: false, message: 'Chat not found.' });
  await AiMessage.deleteMany({ conversation: convo._id, user: req.user._id });
  await convo.deleteOne();
  res.json({ success: true });
});

router.post('/messages/:id/feedback', async (req, res) => {
  const value = ['up', 'down', ''].includes(req.body.value) ? req.body.value : null;
  if (value === null || !isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid feedback.' });
  const r = await AiMessage.updateOne({ _id: req.params.id, user: req.user._id, role: 'assistant' }, { $set: { feedback: value } });
  if (!r.matchedCount) return res.status(404).json({ success: false, message: 'Message not found.' });
  res.json({ success: true });
});

// ---------- chat (Server-Sent Events) ----------

const running = new Set(); // one answer at a time per person
const recent = new Map(); // userId -> [timestamps], a short burst limit
const BURST = { max: 10, windowMs: 60 * 1000 };

const burstBlocked = (userId) => {
  const now = Date.now();
  const list = (recent.get(userId) || []).filter((t) => now - t < BURST.windowMs);
  if (list.length >= BURST.max) return true;
  list.push(now);
  recent.set(userId, list);
  if (recent.size > 5000) recent.clear();
  return false;
};

const autoTitle = (text) => {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= 60) return clean || 'New chat';
  const cut = clean.slice(0, 60);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60)}…`;
};

const friendlyError = (kind, req, extra = {}) => {
  const manager = isAssistantManager(req.user);
  switch (kind) {
    case 'daily': {
      const at = nextPacificMidnight();
      return { message: `The AI has used up today's quota with Google. It resets at ${addisLabel(at)} (Addis Ababa time). Your chat is saved, so you can continue then.`, resetAt: at };
    }
    case 'rate': return { message: 'The AI is busy right now. Please try again in a minute. Your chat is saved.' };
    case 'auth': return { message: manager ? 'Google refused the AI key. Check it in Assistant settings.' : 'The assistant is not set up correctly. Please let the IT Manager know.' };
    case 'model': return { message: manager ? 'The AI model name was not found. Check the models in Assistant settings.' : 'The assistant is not set up correctly. Please let the IT Manager know.' };
    case 'unavailable': return { message: 'The AI service is not answering right now. Please try again in a few minutes. Your chat is saved.' };
    case 'blocked': return { message: 'The AI service declined to answer this. Try asking in a different way.' };
    case 'allowance': return { message: `You have used today's ${extra.limit} questions. Your allowance resets at ${addisLabel(extra.resetsAt)} (Addis Ababa time).`, resetAt: extra.resetsAt };
    default: return { message: 'Something went wrong while answering. Your chat is saved. Please try again.' };
  }
};

router.post('/chat', async (req, res) => {
  const userId = String(req.user._id);
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ success: false, message: 'Type a message first.' });
  if (text.length > 8000) return res.status(400).json({ success: false, message: 'That message is too long. Keep it under 8,000 characters.' });

  let settings;
  let key;
  try {
    settings = await settingsStore.getSettings();
    const block = usageBlock(req.user, settings);
    if (block) return res.status(403).json({ success: false, kind: block, message: BLOCK_TEXT[block] });
    key = await settingsStore.getApiKey();
    if (!key.key) return res.status(503).json({ success: false, kind: 'setup', message: isAssistantManager(req.user) ? 'Add a Gemini key in Assistant settings first.' : 'The assistant is not set up yet.' });
    const allow = await allowance(req.user, settings);
    if (allow.left <= 0) return res.status(429).json({ success: false, kind: 'allowance', ...friendlyError('allowance', req, allow) });
  } catch (error) {
    console.error('[ai] chat precheck failed:', error.message);
    return res.status(500).json({ success: false, message: 'The assistant could not start. Please try again.' });
  }
  if (running.has(userId)) return res.status(409).json({ success: false, kind: 'busy', message: 'The assistant is still answering your last message.' });
  if (burstBlocked(userId)) return res.status(429).json({ success: false, kind: 'burst', message: 'That is a lot of messages at once. Please wait a moment.' });

  // Conversation: existing (own) or new.
  let convo = null;
  if (req.body.conversationId) {
    convo = await ownConversation(req, req.body.conversationId);
    if (!convo) return res.status(404).json({ success: false, message: 'Chat not found.' });
  }
  // Edit and resend, or retry: drop the chosen message and everything after it.
  if (convo && req.body.replaceFromMessageId) {
    const from = isId(req.body.replaceFromMessageId)
      ? await AiMessage.findOne({ _id: req.body.replaceFromMessageId, conversation: convo._id, user: req.user._id, role: 'user' }).lean()
      : null;
    if (!from) return res.status(400).json({ success: false, message: 'That message can no longer be changed.' });
    await AiMessage.deleteMany({ conversation: convo._id, user: req.user._id, createdAt: { $gte: from.createdAt } });
  }
  if (!convo) {
    convo = await AiConversation.create({ user: req.user._id, title: autoTitle(text) });
    // Keep each person's history within the limit (oldest unpinned chats go first).
    retention.enforceUserCap(req.user._id, settings).catch((e) => console.error('[ai] chat cap failed:', e.message));
  }

  const rawContext = sanitizeContext(req.body.context);
  const contextShared = rawContext && contextAllowed(rawContext, settings);
  const contextLabel = rawContext ? (contextShared ? (rawContext.record?.label || rawContext.pageTitle || rawContext.route) : 'Private page (not shared)') : null;

  const history = await AiMessage.find({ conversation: convo._id, user: req.user._id }).sort({ createdAt: -1 }).limit(30).lean();
  const historyActions = await AiAction.find({ user: req.user._id, message: { $in: history.map((m) => m._id) } }).sort({ createdAt: 1 }).lean();
  for (const m of history) {
    m.actionNotes = historyActions.filter((a) => String(a.message) === String(m._id)).map(actions.historyNote);
  }
  const runId = crypto.randomUUID();
  const userMsg = await AiMessage.create({
    conversation: convo._id, user: req.user._id, role: 'user', text,
    context: rawContext ? { label: contextLabel, route: rawContext.route, record: contextShared ? rawContext.record : undefined } : null,
  });
  running.add(userId);
  await countRequest(req.user);

  // Stream.
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
  const ping = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, 15000);
  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });

  send('meta', { conversationId: convo._id, title: convo.title, userMessageId: userMsg._id, context: contextLabel });

  let partial = '';
  const steps = [];
  const emit = (type, data) => {
    if (type === 'text') partial += data.delta;
    if (type === 'step') steps[data.index] = { tool: data.tool, label: data.label, status: data.status, note: data.note || '' };
    send(type, data);
  };

  let saved;
  try {
    const result = await runAgent({
      user: req.user,
      authorization: req.headers.authorization,
      settings,
      apiKey: key.key,
      history: history.reverse(),
      text,
      pageContext: rawContext,
      signal: controller.signal,
      ip: req.ip,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
      conversationId: convo._id,
      runId,
      emit,
    });
    saved = await AiMessage.create({
      conversation: convo._id, user: req.user._id, role: 'assistant', text: result.text.trim() || 'I could not find an answer to that.',
      steps: steps.filter(Boolean), links: result.links, status: 'complete', model: result.model,
      tokensIn: result.tokensIn, tokensOut: result.tokensOut,
    });
    await addTotals(req.user, { modelCalls: result.modelCalls, tokensIn: result.tokensIn, tokensOut: result.tokensOut, toolCalls: result.toolCalls });
    const allow = await allowance(req.user, settings);
    send('done', { messageId: saved._id, links: result.links, allowance: allow, limitHit: result.limitHit || null });
  } catch (error) {
    const kind = error.kind || 'failed';
    if (kind !== 'aborted') console.error(`[ai] chat failed (${kind})`); // no content in logs
    const friendly = friendlyError(kind, req);
    saved = await AiMessage.create({
      conversation: convo._id, user: req.user._id, role: 'assistant',
      text: partial.trim() || (kind === 'aborted' ? '' : friendly.message),
      steps: steps.filter(Boolean), status: kind === 'aborted' ? 'stopped' : 'error', errorKind: kind,
    }).catch(() => null);
    await addTotals(req.user, { errorKind: kind === 'aborted' ? '' : kind }).catch(() => {});
    if (kind === 'aborted') send('done', { messageId: saved?._id, stopped: true });
    else send('error', { kind, messageId: saved?._id, ...friendly });
  } finally {
    clearInterval(ping);
    running.delete(userId);
    if (saved?._id) await AiAction.updateMany({ user: req.user._id, runId }, { $set: { message: saved._id } }).catch(() => {});
    const added = [text, saved?.text || ''].join('\n').slice(0, 4000);
    await AiConversation.updateOne({ _id: convo._id }, {
      $set: { lastMessageAt: new Date() },
      $inc: { messageCount: saved ? 2 : 1 },
    }).catch(() => {});
    await AiConversation.collection.updateOne({ _id: convo._id }, [
      { $set: { searchText: { $substrCP: [{ $concat: [{ $ifNull: ['$searchText', ''] }, '\n', added] }, 0, 20000] } } },
    ]).catch(() => {});
    res.end();
  }
});

// ---------- actions (the person's own) ----------

const ACTION_STATUS = { not_found: 404, changed: 409, blocked: 403, invalid: 400, failed: 502 };

const actionGate = async (req, res) => {
  const block = usageBlock(req.user, await settingsStore.getSettings());
  if (block) {
    res.status(403).json({ success: false, kind: block, message: BLOCK_TEXT[block] });
    return false;
  }
  return true;
};

const actionError = (res, error) => {
  if (error instanceof actions.ActionError) {
    return res.status(ACTION_STATUS[error.kind] || 400).json({ success: false, kind: error.kind, message: error.message });
  }
  throw error;
};

router.get('/actions/:id', async (req, res) => {
  const a = isId(req.params.id) ? await AiAction.findOne({ _id: req.params.id, user: req.user._id }).lean() : null;
  if (!a) return res.status(404).json({ success: false, message: 'Action not found.' });
  res.json({ success: true, data: actions.card(a) });
});

router.post('/actions/:id/confirm', async (req, res) => {
  if (!(await actionGate(req, res))) return;
  try {
    const { action, repeated } = await actions.confirm(req, req.params.id, { hash: req.body?.hash, skipRows: req.body?.skipRows }, registry, await settingsStore.getSettings());
    res.json({ success: true, repeated: Boolean(repeated), data: actions.card(action) });
  } catch (error) {
    actionError(res, error);
  }
});

router.post('/actions/:id/cancel', async (req, res) => {
  try {
    res.json({ success: true, data: actions.card(await actions.cancel(req, req.params.id)) });
  } catch (error) {
    actionError(res, error);
  }
});

router.post('/actions/:id/edit', async (req, res) => {
  if (!(await actionGate(req, res))) return;
  try {
    const changes = req.body?.changes && typeof req.body.changes === 'object' ? req.body.changes : {};
    const updated = await actions.edit(req, req.params.id, changes, registry, await settingsStore.getSettings());
    res.json({ success: true, data: actions.card(updated) });
  } catch (error) {
    actionError(res, error);
  }
});

router.post('/actions/:id/undo', async (req, res) => {
  if (!(await actionGate(req, res))) return;
  try {
    res.json({ success: true, data: actions.card(await actions.undo(req, req.params.id)) });
  } catch (error) {
    actionError(res, error);
  }
});

// ---------- manager area ----------

const managerOnly = (req, res, next) => (isAssistantManager(req.user)
  ? next()
  : res.status(403).json({ success: false, message: 'Only the IT Manager can manage the assistant.' }));

const admin = safeRouter();
admin.use(managerOnly);

// Active staff (resigned and inactive people never count).
const activeStaff = () => User.find({ status: { $ne: 'inactive' }, resignedAt: null })
  .select('fullName username role department').lean();

// Departments and roles to choose from, each with how many active people it has.
const accessOptions = async () => {
  const [staff, departments] = await Promise.all([
    activeStaff(),
    Department.find({ status: 'active' }).select('name order').sort({ order: 1, name: 1 }).lean().catch(() => []),
  ]);
  const roleCount = new Map();
  const deptCount = new Map();
  for (const u of staff) {
    const r = normalizeRole(u.role);
    if (r) roleCount.set(r, (roleCount.get(r) || 0) + 1);
    const d = normalizeDept(u.department);
    if (d) deptCount.set(d, (deptCount.get(d) || 0) + 1);
  }
  // Roles: the portal's official list first, then any other role still in use.
  const roles = new Map(ACCESS_ROLES.map((r) => [normalizeRole(r.value), r.label]));
  for (const u of staff) if (u.role && !roles.has(normalizeRole(u.role))) roles.set(normalizeRole(u.role), u.role);
  const roleOptions = [...roles.entries()].filter(([v]) => !MANAGER_ROLES.includes(v))
    .map(([value, label]) => ({ value, label, people: roleCount.get(value) || 0 }));
  // Departments: HR's list, then any other department name on a staff record.
  const depts = new Map(departments.map((d) => [normalizeDept(d.name), d.name]));
  for (const u of staff) if (u.department && !depts.has(normalizeDept(u.department))) depts.set(normalizeDept(u.department), String(u.department).trim());
  const departmentOptions = [...depts.entries()].map(([value, label]) => ({ value, label, people: deptCount.get(value) || 0 }));
  return { roleOptions, departmentOptions, staff };
};

admin.get('/settings', async (req, res) => {
  const data = await settingsStore.publicSettings();
  const { roleOptions, departmentOptions } = await accessOptions();
  const actionTools = allTools().filter(isAction).map((t) => ({
    name: t.name, title: t.title || t.name, risk: t.risk, module: t.module, leadsOnly: Boolean(t.roles && !t.roles.includes('itofficer')),
  }));
  res.json({ success: true, data: { ...data, roleOptions, departmentOptions, actionTools, sensitiveModules: settingsStore.SENSITIVE_MODULES } });
});

// Who would have the assistant with these access settings (before saving them).
admin.post('/access-preview', async (req, res) => {
  const b = req.body || {};
  const draft = {
    accessMode: ACCESS_MODES.includes(b.accessMode) ? b.accessMode : 'manager',
    allowedRoles: (Array.isArray(b.allowedRoles) ? b.allowedRoles : []).map(normalizeRole),
    allowedDepartments: (Array.isArray(b.allowedDepartments) ? b.allowedDepartments : []).map(normalizeDept),
  };
  const staff = await activeStaff();
  const people = staff.filter((u) => hasAccess(u, draft))
    .map((u) => ({ name: u.fullName || u.username || '—', role: u.role || '', department: u.department || '', manager: isAssistantManager(u) }))
    .sort((a, b) => Number(b.manager) - Number(a.manager) || a.name.localeCompare(b.name));
  res.json({ success: true, data: { count: people.length, people: people.slice(0, 500) } });
});

const MODEL_NAME = /^[a-z0-9][a-z0-9.\-]{2,60}$/i;

admin.put('/settings', async (req, res) => {
  const b = req.body || {};
  const patch = {};
  if (typeof b.enabled === 'boolean') patch.enabled = b.enabled;
  if (typeof b.emergencyStop === 'boolean') patch.emergencyStop = b.emergencyStop;
  if (b.accessMode !== undefined) {
    if (!ACCESS_MODES.includes(b.accessMode)) return res.status(400).json({ success: false, message: 'Unknown access choice.' });
    patch.accessMode = b.accessMode;
  }
  if (Array.isArray(b.allowedRoles)) patch.allowedRoles = [...new Set(b.allowedRoles.map(normalizeRole).filter(Boolean))].slice(0, 100);
  if (Array.isArray(b.allowedDepartments)) patch.allowedDepartments = [...new Set(b.allowedDepartments.map(normalizeDept).filter(Boolean))].slice(0, 100);
  if (b.dailyRequestLimit !== undefined) {
    const n = Number(b.dailyRequestLimit);
    if (!Number.isInteger(n) || n < 1 || n > 5000) return res.status(400).json({ success: false, message: 'Daily limit must be a whole number from 1 to 5000.' });
    patch.dailyRequestLimit = n;
  }
  if (b.models && typeof b.models === 'object') {
    for (const slot of ['default', 'light', 'backup']) {
      if (b.models[slot] === undefined) continue;
      const v = String(b.models[slot] || '').trim();
      if (v && !MODEL_NAME.test(v)) return res.status(400).json({ success: false, message: `"${v}" does not look like a model name.` });
      patch[`models.${slot}`] = v;
    }
  }
  if (Array.isArray(b.blockedOnFree)) patch.blockedOnFree = b.blockedOnFree.filter((m) => settingsStore.SENSITIVE_MODULES.includes(m));
  if (typeof b.extraGuidance === 'string') patch.extraGuidance = b.extraGuidance.slice(0, 2000);
  if (typeof b.actionsEnabled === 'boolean') patch.actionsEnabled = b.actionsEnabled;
  if (b.chatRetentionDays !== undefined) {
    const n = Number(b.chatRetentionDays);
    if (!Number.isInteger(n) || (n !== 0 && (n < 7 || n > 3650))) return res.status(400).json({ success: false, message: 'Keep chats for 7 to 3650 days, or 0 to keep them all.' });
    patch.chatRetentionDays = n;
  }
  if (b.maxChatsPerUser !== undefined) {
    const n = Number(b.maxChatsPerUser);
    if (!Number.isInteger(n) || n < 10 || n > 2000) return res.status(400).json({ success: false, message: 'Chats per person must be a whole number from 10 to 2000.' });
    patch.maxChatsPerUser = n;
  }
  if (Array.isArray(b.disabledTools)) {
    const known = new Set(allTools().filter(isAction).map((t) => t.name));
    patch.disabledTools = [...new Set(b.disabledTools.map(String))].filter((n) => known.has(n));
  }
  await settingsStore.updateSettings(patch, nameOf(req.user));
  audit(req, 'ai_settings_update', 'AiSettings', patch);
  res.json({ success: true, data: await settingsStore.publicSettings() });
});

// Tests a key; if a configured model is not available to it, picks good ones
// automatically and tests again. Returns { test, modelsChanged }.
const testAndFixModels = async (key, settings, byName) => {
  let test = await provider.testKey(key, settings.models.default);
  if (!test.available) return { test, modelsChanged: null };
  const configured = [settings.models.default, settings.models.light, settings.models.backup];
  if (configured.every((m) => test.available.includes(m))) return { test, modelsChanged: null };
  const picked = provider.pickModels(test.available);
  if (!picked) return { test: { ...test, ok: false, message: 'The key works, but it has no Gemini chat models available.' }, modelsChanged: null };
  const models = {
    default: test.available.includes(settings.models.default) ? settings.models.default : picked.default,
    light: test.available.includes(settings.models.light) ? settings.models.light : picked.light,
    backup: test.available.includes(settings.models.backup) ? settings.models.backup : picked.backup,
  };
  await settingsStore.updateSettings({ 'models.default': models.default, 'models.light': models.light, 'models.backup': models.backup }, byName);
  if (models.default !== settings.models.default) test = await provider.testKey(key, models.default);
  return { test: { ...test, message: `${test.message} Models were set to what this key offers: ${models.default}, ${models.light}, ${models.backup}.` }, modelsChanged: models };
};

admin.put('/key', async (req, res) => {
  const key = String(req.body?.key || '').trim();
  if (key.length < 20 || key.length > 200 || /\s/.test(key)) return res.status(400).json({ success: false, message: 'That does not look like a Gemini API key.' });
  const settings = await settingsStore.getSettings();
  const { test } = await testAndFixModels(key, settings, nameOf(req.user));
  if (!test.ok && test.kind === 'auth') return res.status(400).json({ success: false, message: test.message });
  try {
    await settingsStore.saveApiKey({ key, label: req.body.label, googleProject: req.body.googleProject, tier: req.body.tier }, nameOf(req.user));
  } catch (error) {
    console.error('[ai] key could not be stored:', error.message);
    return res.status(500).json({ success: false, message: 'The key could not be encrypted on the server. Check that IT_VAULT_KEY or JWT_SECRET is set on the backend.' });
  }
  await settingsStore.recordKeyTest(test.ok, test.message);
  audit(req, 'ai_key_set', 'AiSettings', { last4: key.slice(-4), tier: req.body.tier === 'paid' ? 'paid' : 'free', googleProject: String(req.body.googleProject || '').slice(0, 80) });
  res.json({ success: true, data: await settingsStore.publicSettings(), test: { ok: test.ok, message: test.message } });
});

admin.patch('/key', async (req, res) => {
  const raw = (await settingsStore.publicSettings()).key;
  if (!raw || raw.source !== 'settings') return res.status(404).json({ success: false, message: 'No saved key to change.' });
  const patch = {};
  if (typeof req.body.label === 'string') patch['apiKey.label'] = req.body.label.slice(0, 60);
  if (typeof req.body.googleProject === 'string') patch['apiKey.googleProject'] = req.body.googleProject.slice(0, 80);
  if (['free', 'paid'].includes(req.body.tier)) patch['apiKey.tier'] = req.body.tier;
  await settingsStore.updateSettings(patch, nameOf(req.user));
  audit(req, 'ai_key_update', 'AiSettings', patch);
  res.json({ success: true, data: await settingsStore.publicSettings() });
});

admin.post('/key/test', async (req, res) => {
  const key = await settingsStore.getApiKey();
  if (!key.key) return res.status(400).json({ success: false, message: key.problem === 'vault' ? 'The saved key cannot be read on this server. Please enter it again.' : 'No key is set.' });
  const settings = await settingsStore.getSettings();
  const { test, modelsChanged } = await testAndFixModels(key.key, settings, nameOf(req.user));
  if (key.source === 'settings') await settingsStore.recordKeyTest(test.ok, test.message);
  const { available, ...rest } = test;
  res.json({ success: true, data: { ...rest, modelsChanged } });
});

// The chat models the current key may use, for the model pickers.
admin.get('/models', async (req, res) => {
  const key = await settingsStore.getApiKey();
  if (!key.key) return res.json({ success: true, data: { models: [], recommended: null } });
  try {
    const models = await provider.listModels(key.key);
    const chat = models.filter((m) => /^gemini-/.test(m) && !/(tts|image|transcribe|embedding|computer-use|robotics|live|audio)/i.test(m));
    res.json({ success: true, data: { models: chat, recommended: provider.pickModels(models) } });
  } catch (error) {
    res.status(502).json({ success: false, message: 'Could not get the list of models from Google.' });
  }
});

admin.delete('/key', async (req, res) => {
  await settingsStore.removeApiKey(nameOf(req.user));
  audit(req, 'ai_key_remove', 'AiSettings', {});
  res.json({ success: true, data: await settingsStore.publicSettings() });
});

// Knowledge base.
const cleanArticle = (b = {}) => ({
  title: String(b.title || '').trim().slice(0, 160),
  body: String(b.body || '').slice(0, 20000),
  tags: (Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(',')).map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 15),
  audience: (Array.isArray(b.audience) ? b.audience : []).map(normalizeRole).filter(Boolean).slice(0, 50),
  enabled: b.enabled !== false,
});

// The automatic portal guide: last sync, and "Sync now".
admin.get('/knowledge/sync', async (req, res) => {
  res.json({ success: true, data: await portalGuide.getStatus() });
});

admin.post('/knowledge/sync', async (req, res) => {
  const r = await portalGuide.syncPortalGuide({ force: true });
  audit(req, 'ai_knowledge_sync', 'AiKnowledge', { ok: r.ok, count: r.count || 0 });
  res.status(r.ok ? 200 : 502).json({ success: r.ok, message: r.message, data: await portalGuide.getStatus() });
});

admin.get('/knowledge', async (req, res) => {
  const list = await AiKnowledge.find({}).sort({ updatedAt: -1 }).limit(500).lean();
  res.json({ success: true, data: list });
});

admin.post('/knowledge', async (req, res) => {
  const a = cleanArticle(req.body);
  if (!a.title || !a.body.trim()) return res.status(400).json({ success: false, message: 'Give the article a title and some text.' });
  const doc = await AiKnowledge.create({ ...a, updatedBy: req.user._id, updatedByName: nameOf(req.user) });
  audit(req, 'ai_knowledge_create', 'AiKnowledge', { title: a.title }, doc._id);
  res.status(201).json({ success: true, data: doc });
});

admin.put('/knowledge/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Article not found.' });
  const existing = await AiKnowledge.findById(req.params.id).select('source title').lean();
  if (!existing) return res.status(404).json({ success: false, message: 'Article not found.' });
  // Automatic articles come from the website build: only on/off can change.
  if (existing.source === 'auto') {
    const doc = await AiKnowledge.findByIdAndUpdate(req.params.id, { enabled: req.body?.enabled !== false }, { new: true });
    audit(req, 'ai_knowledge_toggle', 'AiKnowledge', { title: existing.title, enabled: doc.enabled }, doc._id);
    return res.json({ success: true, data: doc });
  }
  const a = cleanArticle(req.body);
  if (!a.title || !a.body.trim()) return res.status(400).json({ success: false, message: 'Give the article a title and some text.' });
  const doc = await AiKnowledge.findByIdAndUpdate(req.params.id, { ...a, updatedBy: req.user._id, updatedByName: nameOf(req.user) }, { new: true });
  if (!doc) return res.status(404).json({ success: false, message: 'Article not found.' });
  audit(req, 'ai_knowledge_update', 'AiKnowledge', { title: a.title }, doc._id);
  res.json({ success: true, data: doc });
});

admin.delete('/knowledge/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Article not found.' });
  const existing = await AiKnowledge.findById(req.params.id).select('source').lean();
  if (!existing) return res.status(404).json({ success: false, message: 'Article not found.' });
  if (existing.source === 'auto') return res.status(400).json({ success: false, message: 'This article comes from the portal itself and is rebuilt on every update. Turn it off instead.' });
  const doc = await AiKnowledge.findByIdAndDelete(req.params.id);
  if (!doc) return res.status(404).json({ success: false, message: 'Article not found.' });
  audit(req, 'ai_knowledge_delete', 'AiKnowledge', { title: doc.title }, doc._id);
  res.json({ success: true });
});

// Usage: counts only. Managers do not see anyone's conversations.
admin.get('/usage', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 90);
  const since = addisDay(new Date(Date.now() - (days - 1) * 86400000));
  const rows = await AiUsage.find({ day: { $gte: since } }).lean();
  const byDay = {};
  const byUser = {};
  const totals = { requests: 0, tokensIn: 0, tokensOut: 0, toolCalls: 0, errors: 0 };
  for (const r of rows) {
    const d = (byDay[r.day] = byDay[r.day] || { day: r.day, requests: 0, users: 0, errors: 0, tokens: 0 });
    d.requests += r.requests; d.users += 1; d.errors += r.errorCount || 0; d.tokens += r.tokensIn + r.tokensOut;
    const u = (byUser[r.user] = byUser[r.user] || { name: r.userName, role: r.role, requests: 0, tokens: 0, errors: 0, lastDay: r.day });
    u.requests += r.requests; u.tokens += r.tokensIn + r.tokensOut; u.errors += r.errorCount || 0;
    if (r.day > u.lastDay) u.lastDay = r.day;
    for (const k of Object.keys(totals)) totals[k] += (k === 'errors' ? r.errorCount : r[k]) || 0;
  }
  const feedback = await AiMessage.aggregate([
    { $match: { role: 'assistant', feedback: { $in: ['up', 'down'] }, createdAt: { $gte: new Date(Date.now() - days * 86400000) } } },
    { $group: { _id: '$feedback', n: { $sum: 1 } } },
  ]);
  const recentErrors = rows.filter((r) => r.lastErrorKind).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 10)
    .map((r) => ({ name: r.userName, kind: r.lastErrorKind, at: r.updatedAt }));
  const settings = await settingsStore.getSettings();
  res.json({
    success: true,
    data: {
      days,
      totals: { ...totals, activeUsers: Object.keys(byUser).length },
      dailyLimit: settings.dailyRequestLimit,
      byDay: Object.values(byDay).sort((a, b) => (a.day < b.day ? -1 : 1)),
      byUser: Object.values(byUser).sort((a, b) => b.requests - a.requests),
      feedback: Object.fromEntries(feedback.map((f) => [f._id, f.n])),
      recentErrors,
    },
  });
});

// ---------- chat history: everyone's chats (read-only) and storage ----------

const PERSON_FIELDS = 'fullName username role department';

admin.get('/chats', async (req, res) => {
  const filter = {};
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (isId(req.query.user)) filter.user = req.query.user;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const people = await User.find({ $or: [{ fullName: rx }, { username: rx }] }).select('_id').limit(50).lean();
    filter.$or = [{ title: rx }, { searchText: rx }, { user: { $in: people.map((p) => p._id) } }];
  }
  const page = Math.max(Number(req.query.page) || 1, 1);
  const size = 30;
  const [list, total] = await Promise.all([
    AiConversation.find(filter).sort({ lastMessageAt: -1 }).skip((page - 1) * size).limit(size).populate('user', PERSON_FIELDS).lean(),
    AiConversation.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: {
      total,
      page,
      pages: Math.max(Math.ceil(total / size), 1),
      items: list.map((c) => ({
        _id: c._id, title: c.title, pinned: c.pinned, lastMessageAt: c.lastMessageAt, messageCount: c.messageCount,
        person: c.user ? { _id: c.user._id, name: nameOf(c.user), role: c.user.role || '', department: c.user.department || '' } : null,
      })),
    },
  });
});

// One person's chat, read-only. Every look is written to the audit log.
admin.get('/chats/:id', async (req, res) => {
  const convo = isId(req.params.id) ? await AiConversation.findById(req.params.id).populate('user', PERSON_FIELDS).lean() : null;
  if (!convo) return res.status(404).json({ success: false, message: 'Chat not found.' });
  const messages = await AiMessage.find({ conversation: convo._id }).sort({ createdAt: 1 }).limit(500).lean();
  const acts = await AiAction.find({ conversation: convo._id }).sort({ createdAt: 1 }).lean();
  audit(req, 'ai_chat_viewed', 'AiConversation', { owner: convo.user?._id, title: convo.title }, convo._id);
  res.json({
    success: true,
    data: {
      conversation: { _id: convo._id, title: convo.title, lastMessageAt: convo.lastMessageAt, person: convo.user ? { name: nameOf(convo.user), role: convo.user.role || '' } : null },
      messages: messages.map((m) => ({
        _id: m._id, role: m.role, text: m.text, steps: m.steps, status: m.status, feedback: m.feedback,
        context: m.context ? { label: m.context.label } : null, createdAt: m.createdAt,
        actions: acts.filter((a) => String(a.message) === String(m._id)).map(actions.card),
      })),
    },
  });
});

admin.get('/storage', async (req, res) => {
  const summary = await retention.storageSummary();
  const people = await User.find({ _id: { $in: summary.topUsers.map((t) => t._id) } }).select(PERSON_FIELDS).lean();
  const byId = new Map(people.map((p) => [String(p._id), p]));
  res.json({
    success: true,
    data: { ...summary, topUsers: summary.topUsers.map((t) => ({ name: nameOf(byId.get(String(t._id))) || '—', chats: t.chats, messages: t.messages })) },
  });
});

// Run the clean-up now (it also runs by itself every few hours).
admin.post('/storage/cleanup', async (req, res) => {
  const result = await retention.sweep(await settingsStore.getSettings());
  audit(req, 'ai_history_cleanup', 'AiConversation', result);
  res.json({ success: true, data: { ...result, ...(await retention.storageSummary()), topUsers: undefined } });
});

// Everything the assistant changed or proposed, newest first (the manager's audit view).
admin.get('/actions', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
  const filter = { createdAt: { $gte: new Date(Date.now() - days * 86400000) } };
  const status = String(req.query.status || '');
  if (status === 'changed') filter.status = { $in: ['done', 'partial', 'undone'] };
  else if (['pending', 'done', 'partial', 'failed', 'cancelled', 'stale', 'expired', 'undone'].includes(status)) filter.status = status;
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ userName: rx }, { 'preview.title': rx }, { tool: rx }];
  }
  const list = await AiAction.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  res.json({
    success: true,
    data: list.map((a) => ({
      ...actions.card(a),
      userName: a.userName,
      confirmedAt: a.confirmedAt,
      doneAt: a.doneAt,
      undoneAt: a.undoneAt,
    })),
  });
});

router.use('/admin', admin);

// Unexpected errors: a calm message, never a stack or raw provider error.
router.use((err, req, res, _next) => {
  console.error('[ai] route error:', err.message);
  if (res.headersSent) return res.end();
  res.status(500).json({ success: false, message: 'Something went wrong in the assistant. The rest of the portal is not affected.' });
});

module.exports = router;
