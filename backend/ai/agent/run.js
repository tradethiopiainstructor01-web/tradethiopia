// The agent loop: model -> tool calls -> model, until an answer or a limit.
// Emits events through `emit(type, data)`; the route turns them into SSE.
const crypto = require('crypto');
const provider = require('../providers/gemini');
const { ProviderError } = require('../providers/errors');
const { runTool, getTool, toolsForUser, declarationsFor } = require('../tools');
const { buildSystemInstruction } = require('./prompt');
const { contextAllowed } = require('./context');
const AiKnowledge = require('../../models/AiKnowledge');
const { audienceFilter } = require('../tools/generalTools');
const { addisDay } = require('../time');

const LIMITS = {
  modelTurns: 6,
  toolCalls: 12,
  totalMs: 95 * 1000, // App Runner ends requests at about 120 s
  historyMessages: 16,
  historyChars: 24000,
};

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new ProviderError('aborted', 'Stopped.')); }, { once: true });
});

// Earlier messages as model contents (text only, newest last, within a budget).
const historyContents = (history) => {
  const picked = [];
  let chars = 0;
  for (const m of [...history].reverse()) {
    // Outcomes of actions shown with this message, so later answers know what happened.
    const text = [String(m.text || '').trim(), ...(m.actionNotes || [])].filter(Boolean).join('\n');
    if (!text) continue;
    if (picked.length >= LIMITS.historyMessages || chars + text.length > LIMITS.historyChars) break;
    picked.unshift({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text }] });
    chars += text.length;
  }
  while (picked.length && picked[0].role !== 'user') picked.shift();
  return picked;
};

// Loads the record the person has open, with their permissions.
const loadPageRecord = async (pageContext, ctx) => {
  const rec = pageContext?.record;
  if (!rec) return {};
  const call = rec.type === 'it_task' ? ['it_get_task', { id: rec.id }] : rec.type === 'it_project' ? ['it_projects_overview', { project: rec.id }] : null;
  if (!call || !getTool(call[0])) return {};
  const res = await runTool(call[0], call[1], ctx);
  if (!res.ok) return { pageNote: res.kind === 'permission' ? 'The open record is not available to the assistant for this person.' : 'The open record could not be loaded.' };
  if (res.data?.found === false) return { pageNote: 'The open record was not found or is not visible to this person.' };
  return { pageRecord: res.data };
};

/**
 * @param {object} p
 * @param {object} p.user        signed-in user (from the session)
 * @param {string} p.authorization the session's own Authorization header
 * @param {object} p.settings
 * @param {string} p.apiKey
 * @param {Array}  p.history     earlier messages [{ role, text }]
 * @param {string} p.text        the new message
 * @param {object} p.pageContext sanitised page context or null
 * @param {AbortSignal} p.signal
 * @param {Function} p.emit
 */
const runAgent = async (p) => {
  const started = Date.now();
  const runId = p.runId || crypto.randomUUID();
  const ctx = {
    user: p.user, authorization: p.authorization, settings: p.settings, runId, ip: p.ip,
    cache: new Map(), today: addisDay(),
    // For actions: the chat they belong to, the card event and the request for the audit log.
    conversationId: p.conversationId, emit: p.emit, req: { ip: p.ip, headers: { 'user-agent': p.userAgent || '' } },
  };
  const result = { text: '', steps: [], links: [], model: '', tokensIn: 0, tokensOut: 0, modelCalls: 0, toolCalls: 0, runId };

  // Page context: only for modules this key may see.
  let pageContext = p.pageContext;
  let pageNote = null;
  if (pageContext && !contextAllowed(pageContext, p.settings)) {
    pageNote = 'The person is on a private page (HR, finance or customer data). Its content is not shared with the assistant under the current AI key. Do not guess what is on it.';
    pageContext = null;
  }
  let pageRecord = null;
  if (pageContext?.record) {
    const step = { tool: 'page', label: `Reading ${pageContext.record.label || 'this page'}`, status: 'running' };
    p.emit('step', { index: result.steps.length, ...step });
    result.steps.push(step);
    const loaded = await loadPageRecord(pageContext, ctx);
    pageRecord = loaded.pageRecord || null;
    pageNote = loaded.pageNote || pageNote;
    step.status = pageRecord ? 'done' : 'failed';
    p.emit('step', { index: result.steps.length - 1, ...step });
    if (pageRecord?.link) result.links.push({ label: pageRecord.key || pageRecord.name || 'Open record', href: pageRecord.link });
  }

  const knowledgeTitles = (await AiKnowledge.find(audienceFilter(p.user)).select('title').sort({ source: -1, updatedAt: -1 }).limit(40).lean())
    .map((k) => k.title);
  const systemInstruction = buildSystemInstruction({ user: p.user, settings: p.settings, pageContext, pageRecord, pageNote, knowledgeTitles });

  const available = toolsForUser(p.user, p.settings);
  const declarations = declarationsFor(available);
  const contents = [...historyContents(p.history), { role: 'user', parts: [{ text: p.text }] }];

  const models = [...new Set([p.settings.models.default, p.settings.models.backup].filter(Boolean))];
  let modelIndex = 0;

  // One model turn, with retry and fallback to the backup model.
  const turn = async () => {
    let retried = false;
    for (;;) {
      const model = models[modelIndex];
      result.model = model;
      let streamed = '';
      try {
        result.modelCalls += 1;
        for await (const ev of provider.streamTurn({
          apiKey: p.apiKey, model, systemInstruction, contents, functionDeclarations: declarations, signal: p.signal,
        })) {
          if (ev.type === 'text') { streamed += ev.text; p.emit('text', { delta: ev.text }); }
          if (ev.type === 'end') return { ...ev, streamed };
        }
        throw new ProviderError('failed', 'The AI answer ended unexpectedly.');
      } catch (error) {
        const e = error instanceof ProviderError ? error : new ProviderError('failed', error.message);
        if (e.kind === 'aborted' || p.signal?.aborted) throw new ProviderError('aborted', 'Stopped.');
        if (streamed) {
          // Part of the answer already reached the person: keep it, do not repeat it.
          result.text += streamed;
          throw e;
        }
        if (e.kind === 'rate' && !retried && Date.now() - started < LIMITS.totalMs - 15000) {
          retried = true;
          p.emit('status', { message: 'The AI is busy. Trying again in a moment…' });
          await sleep(Math.min((e.retryAfter || 3) * 1000, 8000), p.signal);
          continue;
        }
        if (e.kind === 'unavailable' && !retried) {
          retried = true;
          await sleep(1500, p.signal);
          continue;
        }
        if (['rate', 'daily', 'unavailable', 'model'].includes(e.kind) && modelIndex < models.length - 1) {
          modelIndex += 1;
          retried = false;
          continue;
        }
        throw e;
      }
    }
  };

  for (let turnNo = 0; turnNo < LIMITS.modelTurns; turnNo += 1) {
    if (Date.now() - started > LIMITS.totalMs) {
      result.limitHit = 'time';
      break;
    }
    const out = await turn();
    result.tokensIn += out.usage.tokensIn;
    result.tokensOut += out.usage.tokensOut;
    result.text += out.streamed;

    if (!out.calls.length) {
      if (!out.streamed.trim() && out.finishReason && /SAFETY|BLOCK|PROHIBITED/i.test(out.finishReason)) {
        throw new ProviderError('blocked', 'The AI service declined to answer this.');
      }
      return result;
    }

    contents.push({ role: 'model', parts: out.parts });
    const responses = [];
    for (const call of out.calls) {
      const tool = getTool(call.name);
      const label = tool ? String(tool.label(call.args || {})) : `Using ${call.name}`;
      const index = result.steps.length;
      const step = { tool: call.name, label, status: 'running' };
      result.steps.push(step);
      p.emit('step', { index, ...step });
      let res;
      if (result.toolCalls >= LIMITS.toolCalls) {
        res = { ok: false, kind: 'limit', error: 'Step limit reached for this request. Answer with what you have and say what is missing.' };
      } else {
        result.toolCalls += 1;
        res = await runTool(call.name, call.args || {}, ctx);
      }
      step.status = res.ok ? 'done' : res.kind === 'permission' ? 'blocked' : 'failed';
      if (!res.ok) step.note = String(res.error || '').slice(0, 160);
      p.emit('step', { index, ...step });
      if (p.signal?.aborted) throw new ProviderError('aborted', 'Stopped.');
      responses.push({
        functionResponse: {
          ...(call.id ? { id: call.id } : {}),
          name: call.name,
          response: res.ok ? { result: res.data, ...(res.truncated ? { truncated: true } : {}) } : { error: res.error, kind: res.kind },
        },
      });
    }
    contents.push({ role: 'user', parts: responses });
  }
  // Out of turns or time: ask for a final answer without tools.
  if (!result.text.trim()) {
    result.limitHit = result.limitHit || 'steps';
    contents.push({ role: 'user', parts: [{ text: 'Stop using tools now. Answer with what you have found so far and say clearly what you could not finish.' }] });
    for await (const ev of provider.streamTurn({ apiKey: p.apiKey, model: models[modelIndex], systemInstruction, contents, signal: p.signal })) {
      if (ev.type === 'text') { result.text += ev.text; p.emit('text', { delta: ev.text }); }
      if (ev.type === 'end') { result.tokensIn += ev.usage.tokensIn; result.tokensOut += ev.usage.tokensOut; result.modelCalls += 1; }
    }
  }
  return result;
};

module.exports = { runAgent, LIMITS, historyContents };
