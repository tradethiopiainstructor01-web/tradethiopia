// Assistant actions: propose, confirm, cancel, edit and undo.
//
// A write tool never changes anything itself. Its `prepare(args, ctx)` reads the
// record with the person's permissions and returns a preview plus the exact portal
// requests to run. Low-risk actions run at once (with Undo where possible);
// medium and high wait for the person to confirm that exact preview. Every run
// goes through portalCall, so the portal's own permission checks and workflows
// apply, and every change is written to the audit log as done through the assistant.
const crypto = require('crypto');
const mongoose = require('mongoose');
const AiAction = require('../models/AiAction');
const AuditLog = require('../models/AuditLog');
const { portalCall } = require('./tools/portalCall');

const PENDING_MS = 30 * 60 * 1000; // a preview is valid for 30 minutes
const UNDO_MS = 30 * 60 * 1000;
const LIMITS = { actionsPerRun: 5, rows: 25, steps: 30 };

const nameOf = (u) => u?.fullName || u?.username || '';
const isId = (v) => mongoose.isValidObjectId(v) && /^[a-f0-9]{24}$/i.test(String(v));

class ActionError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

// ---------- comparing records ----------

const DATE_FIELDS = new Set(['endDate', 'startDate', 'dueDate']);
const normValue = (field, v) => {
  if (v === undefined || v === null || v === '') return '';
  if (Array.isArray(v)) return v.map((x) => String(x).trim().toLowerCase()).filter(Boolean).sort().join('|');
  if (DATE_FIELDS.has(field) || v instanceof Date) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? String(v) : d.toISOString().slice(0, 10);
  }
  if (typeof v === 'object') return String(v._id || JSON.stringify(v));
  return String(v).trim();
};

/** The listed fields of a record, normalised so they can be compared later. */
const snapshot = (record, fields) => Object.fromEntries(fields.map((f) => [f, normValue(f, record?.[f])]));

const differences = (record, expect) => Object.entries(expect || {})
  .filter(([f, v]) => normValue(f, record?.[f]) !== v)
  .map(([f]) => f);

// ---------- hashing ----------

const stable = (v) => {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])]));
  }
  return v;
};
const hashOf = (tool, args, steps) => crypto.createHash('sha256')
  .update(JSON.stringify(stable({ tool, args, steps }))).digest('hex').slice(0, 32);

// ---------- what the browser sees ----------

const card = (a) => ({
  id: String(a._id),
  tool: a.tool,
  risk: a.risk,
  status: a.status,
  hash: a.hash,
  title: a.preview?.title || '',
  summary: a.preview?.summary || '',
  fields: a.preview?.fields || [],
  rows: a.preview?.rows || null,
  editable: a.status === 'pending' ? (a.preview?.editable || []) : [],
  warnings: a.preview?.warnings || [],
  link: a.resultLink || a.preview?.link || '',
  skippedRows: a.skippedRows || [],
  results: a.results || [],
  resultMessage: a.resultMessage || '',
  canUndo: a.status === 'done' && (a.undo?.steps || []).length > 0 && a.undo.until && new Date(a.undo.until) > new Date(),
  undoLabel: a.undo?.label || '',
  expiresAt: a.expiresAt,
  createdAt: a.createdAt,
});

// What the model is told about an action.
const modelView = (a) => {
  if (a.status === 'pending') {
    return {
      status: 'waiting_for_confirmation',
      actionId: String(a._id),
      preview: a.preview?.summary,
      note: 'A confirmation card is now shown to the person. Nothing has changed yet. Tell them briefly what will happen and to press Confirm on the card (or Edit or Cancel). Do not say it is done.',
    };
  }
  return {
    status: a.status,
    actionId: String(a._id),
    result: a.resultMessage,
    failed: (a.results || []).filter((r) => !r.ok).map((r) => `${r.label}: ${r.error}`),
    link: a.resultLink || undefined,
    note: a.status === 'done' ? 'This change is saved. The person can undo it from the card.' : 'Say exactly what did not work.',
  };
};

// One line for the chat history, so later answers know what happened.
const historyNote = (a) => {
  const label = a.preview?.title || a.tool;
  const state = {
    pending: 'waiting for confirmation', running: 'running', done: 'done', partial: 'partly done', failed: 'failed',
    cancelled: 'cancelled by the person', stale: 'not run: the record changed after the preview', expired: 'not run: the preview expired',
    undoing: 'being undone', undone: 'undone by the person',
  }[a.status] || a.status;
  return `[Action "${label}": ${state}${a.resultMessage ? ` — ${a.resultMessage}` : ''}]`;
};

// ---------- audit ----------

const writeAudit = (a, req, kind, extra = {}) => AuditLog.create({
  actor: a.user,
  action: `ai_assistant_${kind}`,
  entityType: a.target?.type || 'AiAction',
  entityId: isId(a.target?.id) ? a.target.id : a._id,
  before: { fields: a.preview?.fields, rows: a.preview?.rows?.length ? a.preview.rows.filter((r) => !a.skippedRows.includes(r.id)) : undefined },
  after: { tool: a.tool, status: a.status, results: a.results, message: a.resultMessage, actionId: String(a._id), ...extra },
  reason: `Done through the AI assistant (${a.tool}, ${a.risk} risk) — ${kind === 'undo' ? 'undone' : a.risk === 'low' ? 'run directly' : 'confirmed'} by ${a.userName || 'the user'}`,
  ip: req?.ip || '',
  device: 'ai-assistant',
  userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
}).catch((e) => console.error('[ai] action audit failed:', e.message));

// ---------- running steps ----------

const ctxFor = (req) => ({ user: req.user, authorization: req.headers.authorization, ip: req.ip, runId: `action` });

// Reads each record fresh and checks it still matches the preview.
const verifyChecks = async (checks, ctx, skip = []) => {
  const changed = [];
  for (const c of checks) {
    if (c.rowId && skip.includes(c.rowId)) continue;
    let rec;
    try {
      const res = await portalCall(ctx, { url: c.url });
      rec = res?.data ?? res;
    } catch (error) {
      changed.push({ rowId: c.rowId, fields: [], error: error.message });
      continue;
    }
    const diff = differences(rec, c.expect);
    if (diff.length) changed.push({ rowId: c.rowId, fields: diff });
  }
  return changed;
};

const runSteps = async (action, steps, ctx, keyPrefix, skip = []) => {
  const results = [];
  const responses = [];
  for (let i = 0; i < steps.length; i += 1) {
    const s = steps[i];
    if (s.rowId && skip.includes(s.rowId)) continue;
    try {
      const data = await portalCall(ctx, {
        method: s.method, url: s.url, body: s.body, idempotencyKey: `ai${action._id}${keyPrefix}${i}`,
      });
      results.push({ label: s.label, rowId: s.rowId, ok: true, error: '' });
      responses.push({ step: s, data });
    } catch (error) {
      results.push({ label: s.label, rowId: s.rowId, ok: false, error: String(error.message || 'Failed').slice(0, 200) });
      responses.push({ step: s, error });
    }
  }
  return { results, responses };
};

const outcome = (results) => {
  const ok = results.filter((r) => r.ok).length;
  if (!results.length) return 'failed';
  if (ok === results.length) return 'done';
  return ok ? 'partial' : 'failed';
};

// Runs an action that is already 'running'. Never throws.
const execute = async (action, ctx, req, registry) => {
  const tool = registry.getTool(action.tool);
  const { results, responses } = await runSteps(action, action.steps, ctx, 's', action.skippedRows);
  action.results = results;
  action.status = outcome(results);
  action.doneAt = new Date();
  const okCount = results.filter((r) => r.ok).length;
  let finished = {};
  try {
    finished = (tool?.finish && okCount) ? (await tool.finish(action, responses, ctx)) || {} : {};
  } catch (error) {
    console.error('[ai] action finish failed:', error.message);
  }
  action.resultMessage = finished.message || (action.status === 'done'
    ? (results.length > 1 ? `All ${results.length} changes were saved.` : 'Saved.')
    : action.status === 'partial'
      ? `${okCount} of ${results.length} changes were saved. ${results.length - okCount} failed.`
      : `Nothing was changed: ${results[0]?.error || 'the portal refused it.'}`);
  if (finished.link) action.resultLink = finished.link;
  if (action.status === 'done' && finished.undo?.steps?.length) {
    action.undo = { steps: finished.undo.steps, checks: finished.undo.checks || [], label: finished.undo.label || 'Undo', until: new Date(Date.now() + UNDO_MS) };
  }
  await action.save();
  if (okCount) await writeAudit(action, req, 'action');
  return action;
};

// ---------- propose (called by the agent) ----------

/**
 * Turns a write tool call into an action. Low risk runs now; others wait.
 * Returns { ok, data } for the model; emits an 'action' event with the card.
 */
const propose = async (tool, args, ctx) => {
  ctx.actionCount = (ctx.actionCount || 0) + 1;
  if (ctx.actionCount > LIMITS.actionsPerRun) {
    return { ok: false, kind: 'limit', error: `At most ${LIMITS.actionsPerRun} actions per request. Do the rest in a follow-up message.` };
  }
  let prepared;
  try {
    prepared = await tool.prepare(args, ctx);
  } catch (error) {
    return { ok: false, kind: error.kind || 'failed', error: String(error.message || 'Could not prepare this change.').slice(0, 300) };
  }
  if (!prepared?.steps?.length) return { ok: false, kind: 'invalid', error: prepared?.reason || 'There is nothing to change.' };
  if (prepared.steps.length > LIMITS.steps) return { ok: false, kind: 'limit', error: `That is more than ${LIMITS.steps} changes at once.` };
  const hash = hashOf(tool.name, prepared.args || args, prepared.steps);

  // The same proposal twice in one chat reuses the waiting card.
  if (ctx.conversationId) {
    const same = await AiAction.findOne({ user: ctx.user._id, conversation: ctx.conversationId, hash, status: 'pending', expiresAt: { $gt: new Date() } });
    if (same) {
      ctx.emit?.('action', card(same));
      return { ok: true, data: modelView(same) };
    }
  }

  const action = await AiAction.create({
    user: ctx.user._id,
    userName: nameOf(ctx.user),
    conversation: ctx.conversationId || undefined,
    runId: ctx.runId,
    tool: tool.name,
    module: tool.module,
    risk: tool.risk,
    args: prepared.args || args,
    hash,
    preview: prepared.preview,
    target: prepared.target || {},
    steps: prepared.steps,
    checks: prepared.checks || [],
    status: tool.risk === 'low' ? 'running' : 'pending',
    expiresAt: new Date(Date.now() + PENDING_MS),
  });
  if (tool.risk === 'low') {
    await execute(action, ctx, ctx.req || { ip: ctx.ip, headers: {} }, require('./tools/registry'));
  }
  ctx.emit?.('action', card(action));
  return { ok: true, data: modelView(action) };
};

// ---------- person's buttons ----------

const loadOwn = async (req, id) => {
  if (!isId(id)) throw new ActionError('not_found', 'Action not found.');
  const a = await AiAction.findOne({ _id: id, user: req.user._id });
  if (!a) throw new ActionError('not_found', 'Action not found.');
  return a;
};

const expireIfOld = async (a) => {
  if (a.status === 'pending' && new Date(a.expiresAt) < new Date()) {
    await AiAction.updateOne({ _id: a._id, status: 'pending' }, { $set: { status: 'expired' } });
    a.status = 'expired';
  }
  return a;
};

const confirm = async (req, id, { hash, skipRows } = {}, registry, settings) => {
  const a = await expireIfOld(await loadOwn(req, id));
  if (a.status !== 'pending') {
    // A double click or a retry: show where it stands, run nothing.
    return { action: a, repeated: true };
  }
  if (!hash || hash !== a.hash) throw new ActionError('changed', 'The details changed. Check the card again before confirming.');
  const tool = registry.getTool(a.tool);
  if (!tool) throw new ActionError('invalid', 'This kind of action is no longer available.');
  const block = registry.toolBlock(tool, req.user, settings);
  if (block) throw new ActionError('blocked', registry.BLOCK_MESSAGES[block]);

  const rowIds = new Set((a.preview?.rows || []).map((r) => r.id));
  const skipped = [...new Set((Array.isArray(skipRows) ? skipRows : []).map(String))].filter((r) => rowIds.has(r));
  if (rowIds.size && skipped.length >= rowIds.size) throw new ActionError('invalid', 'Tick at least one row, or press Cancel.');

  // Only one confirm can win: pending -> running happens once.
  const claimed = await AiAction.findOneAndUpdate(
    { _id: a._id, user: req.user._id, status: 'pending', hash: a.hash },
    { $set: { status: 'running', confirmedAt: new Date(), skippedRows: skipped } },
    { new: true },
  );
  if (!claimed) return { action: await AiAction.findById(a._id), repeated: true };

  const ctx = ctxFor(req);
  const changed = await verifyChecks(claimed.checks, ctx, skipped);
  if (changed.length) {
    claimed.status = 'stale';
    claimed.resultMessage = changed.some((c) => c.error)
      ? `Could not re-check the record: ${changed.find((c) => c.error).error}`
      : `Not changed: the record was updated by someone after this preview (${[...new Set(changed.flatMap((c) => c.fields))].join(', ')}). Ask again to see the new details.`;
    await claimed.save();
    return { action: claimed };
  }
  return { action: await execute(claimed, ctx, req, registry) };
};

const cancel = async (req, id) => {
  const a = await loadOwn(req, id);
  await AiAction.updateOne({ _id: a._id, status: 'pending' }, { $set: { status: 'cancelled', resultMessage: 'Cancelled. Nothing was changed.' } });
  return AiAction.findById(a._id);
};

// The person changed some fields on the card: prepare again, new preview, new hash.
const edit = async (req, id, changes, registry, settings) => {
  const a = await expireIfOld(await loadOwn(req, id));
  if (a.status !== 'pending') throw new ActionError('invalid', 'This action can no longer be changed.');
  const tool = registry.getTool(a.tool);
  if (!tool) throw new ActionError('invalid', 'This kind of action is no longer available.');
  const allowed = new Set((a.preview?.editable || []).map((f) => f.name));
  const patch = Object.fromEntries(Object.entries(changes || {}).filter(([k]) => allowed.has(k)));
  const merged = { ...a.args, ...patch };
  for (const [k, v] of Object.entries(merged)) if (v === '' || v === null) delete merged[k];
  const { validate } = require('./tools/schema');
  const checked = validate(tool.params, merged);
  if (!checked.ok) throw new ActionError('invalid', checked.error);
  const ctx = { ...ctxFor(req), settings, cache: new Map() };
  let prepared;
  try {
    prepared = await tool.prepare(checked.value, ctx);
  } catch (error) {
    throw new ActionError(error.kind || 'invalid', error.message);
  }
  if (!prepared?.steps?.length) throw new ActionError('invalid', prepared?.reason || 'There is nothing to change.');
  const hash = hashOf(tool.name, prepared.args || checked.value, prepared.steps);
  const updated = await AiAction.findOneAndUpdate(
    { _id: a._id, status: 'pending' },
    {
      $set: {
        args: prepared.args || checked.value, hash, preview: prepared.preview, target: prepared.target || {},
        steps: prepared.steps, checks: prepared.checks || [], expiresAt: new Date(Date.now() + PENDING_MS),
      },
    },
    { new: true },
  );
  if (!updated) throw new ActionError('invalid', 'This action can no longer be changed.');
  return updated;
};

const undo = async (req, id) => {
  const a = await loadOwn(req, id);
  if (a.status !== 'done' || !(a.undo?.steps || []).length) throw new ActionError('invalid', 'This action cannot be undone.');
  if (!a.undo.until || new Date(a.undo.until) < new Date()) throw new ActionError('invalid', 'Undo is no longer available for this action. Change it in the portal.');
  const claimed = await AiAction.findOneAndUpdate({ _id: a._id, status: 'done' }, { $set: { status: 'undoing' } }, { new: true });
  if (!claimed) return AiAction.findById(a._id);
  const ctx = ctxFor(req);
  const changed = await verifyChecks(claimed.undo.checks || [], ctx);
  if (changed.length) {
    claimed.status = 'done';
    claimed.undo.until = new Date();
    await claimed.save();
    throw new ActionError('changed', 'It was changed again since, so it was not undone. Change it in the portal.');
  }
  const { results } = await runSteps(claimed, claimed.undo.steps, ctx, 'u');
  const ok = results.every((r) => r.ok);
  claimed.status = ok ? 'undone' : 'done';
  claimed.undoneAt = ok ? new Date() : undefined;
  if (ok) claimed.resultMessage = 'Undone. It is back as it was.';
  else claimed.undo.until = new Date();
  await claimed.save();
  await writeAudit(claimed, req, 'undo', { undoResults: results });
  if (!ok) throw new ActionError('failed', `Undo failed: ${results.find((r) => !r.ok)?.error || 'the portal refused it.'}`);
  return claimed;
};

module.exports = {
  propose, confirm, cancel, edit, undo, card, modelView, historyNote, snapshot, differences, normValue, hashOf,
  ActionError, LIMITS, PENDING_MS, UNDO_MS,
};
