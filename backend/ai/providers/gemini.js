// Google Gemini through its REST API (generativelanguage.googleapis.com),
// using Node's built-in fetch, so it runs on any Node version the portal
// uses (18+). The key goes in a header, never in the URL, and is never logged.
const { classifyError, ProviderError } = require('./errors');

const API = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_NAME = /^[a-z0-9][a-z0-9.\-]{2,60}$/i;

const request = async ({ apiKey, model, method, body, signal, stream }) => {
  if (!MODEL_NAME.test(String(model || ''))) throw new ProviderError('model', 'The AI model name is not valid.');
  let res;
  try {
    res = await fetch(`${API}/models/${encodeURIComponent(model)}:${method}${stream ? '?alt=sse' : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    throw classifyError(error);
  }
  if (!res.ok) {
    // The error body names the quota (per minute or per day) and the retry delay.
    const text = await res.text().catch(() => '');
    throw classifyError({ status: res.status, message: text.slice(0, 4000) });
  }
  return res;
};

const buildBody = ({ systemInstruction, contents, functionDeclarations, maxOutputTokens }) => ({
  contents,
  ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
  ...(functionDeclarations?.length ? { tools: [{ functionDeclarations }] } : {}),
  generationConfig: { maxOutputTokens },
});

// Reads a Server-Sent Events body and yields each JSON payload.
async function* sseJson(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    let match;
    while ((match = buffer.match(/\r?\n\r?\n/))) {
      const frame = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      const data = frame.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (!data || data === '[DONE]') continue;
      try { yield JSON.parse(data); } catch { /* skip a broken frame */ }
    }
  }
}

// One model turn, streamed. Yields:
//   { type: 'text', text }        visible answer text as it arrives
//   { type: 'end', parts, calls, usage, finishReason }
// `parts` is the model's full content (with thought signatures), to send back
// unchanged on the next turn, as Gemini requires for function calling.
async function* streamTurn({ apiKey, model, systemInstruction, contents, functionDeclarations, signal, maxOutputTokens = 4096 }) {
  const res = await request({
    apiKey, model, method: 'streamGenerateContent', stream: true, signal,
    body: buildBody({ systemInstruction, contents, functionDeclarations, maxOutputTokens }),
  });
  const parts = [];
  const calls = [];
  let usage = null;
  let finishReason = null;
  try {
    for await (const chunk of sseJson(res.body)) {
      if (chunk.error) throw classifyError({ status: chunk.error.code, message: JSON.stringify(chunk.error) });
      const cand = chunk.candidates?.[0];
      if (cand?.finishReason) finishReason = cand.finishReason;
      if (chunk.usageMetadata) usage = chunk.usageMetadata;
      if (chunk.promptFeedback?.blockReason) finishReason = `BLOCKED_${chunk.promptFeedback.blockReason}`;
      for (const part of cand?.content?.parts || []) {
        parts.push(part);
        if (part.functionCall) calls.push(part.functionCall);
        else if (typeof part.text === 'string' && part.text && !part.thought) yield { type: 'text', text: part.text };
      }
    }
  } catch (error) {
    throw classifyError(error);
  }
  yield {
    type: 'end',
    parts,
    calls,
    finishReason,
    usage: {
      tokensIn: usage?.promptTokenCount || 0,
      tokensOut: (usage?.candidatesTokenCount || 0) + (usage?.thoughtsTokenCount || 0),
    },
  };
}

// The models this key may use for chat (generateContent), without the "models/" prefix.
const listModels = async (apiKey, { timeoutMs = 20000 } = {}) => {
  let res;
  try {
    res = await fetch(`${API}/models?pageSize=200`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  } catch (error) {
    throw classifyError(error);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw classifyError({ status: res.status, message: text.slice(0, 4000) });
  }
  const data = await res.json().catch(() => ({}));
  return (data.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((n) => MODEL_NAME.test(n));
};

// Picks chat models from what the key offers: the newest stable "flash" as the
// main model, the next one as backup, and the newest "flash-lite" as the light model.
const versionOf = (name) => {
  const m = String(name).match(/^gemini-(\d+(?:\.\d+)?)-/);
  return m ? Number(m[1]) : 0;
};
const pickModels = (names) => {
  const list = [...new Set(names)];
  const newest = (rx) => list.filter((n) => rx.test(n)).sort((a, b) => versionOf(b) - versionOf(a));
  const flash = newest(/^gemini-\d+(?:\.\d+)?-flash$/);
  const flashPreview = newest(/^gemini-\d+(?:\.\d+)?-flash-preview$/);
  const lite = newest(/^gemini-\d+(?:\.\d+)?-flash-lite$/);
  const litePreview = newest(/^gemini-\d+(?:\.\d+)?-flash-lite-preview$/);
  const main = flash[0] || flashPreview[0] || (list.includes('gemini-flash-latest') ? 'gemini-flash-latest' : null);
  const backup = flash.find((n) => n !== main) || flashPreview.find((n) => n !== main) || lite[0] || main;
  const light = lite[0] || litePreview[0] || (list.includes('gemini-flash-lite-latest') ? 'gemini-flash-lite-latest' : main);
  return main ? { default: main, light, backup } : null;
};

const TEST_MESSAGES = {
  auth: 'Google refused this key. Check that it is correct, enabled, and allowed to use the Gemini API.',
  rate: 'The key works, but it is at its per-minute limit right now.',
  daily: 'The key works, but today\'s quota is used up.',
  unavailable: 'Google\'s service did not answer. Try again in a minute.',
};

/**
 * Checks a key in two steps: the list of models (proves the key and shows what it
 * may use), then a short answer from `model`. Returns { ok, message, kind, available }.
 * A slow answer does not fail a key that Google already accepted.
 */
const testKey = async (apiKey, model) => {
  let available;
  try {
    available = await listModels(apiKey);
  } catch (error) {
    const e = classifyError(error);
    return { ok: false, kind: e.kind, message: TEST_MESSAGES[e.kind] || 'The key could not be checked.' };
  }
  if (model && !available.includes(model)) {
    return { ok: false, kind: 'model', available, message: `The key works, but the model "${model}" is not available to it.` };
  }
  try {
    await request({
      apiKey, model, method: 'generateContent',
      // Room for the model's thinking before it answers; newer models think first.
      body: { contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }], generationConfig: { maxOutputTokens: 512 } },
      signal: AbortSignal.timeout ? AbortSignal.timeout(45000) : undefined,
    });
    return { ok: true, available, message: `Working (${model}).` };
  } catch (error) {
    const e = classifyError(error);
    if (e.kind === 'unavailable' || e.kind === 'rate' || e.kind === 'daily') {
      const why = e.timeout ? `${model} was slow to answer the test` : e.kind === 'unavailable' ? 'Google is busy right now' : TEST_MESSAGES[e.kind].replace(/^The key works, but /, '');
      return { ok: true, available, kind: e.kind, message: `The key works (${why}). Chats should work; if not, try again in a minute.` };
    }
    return { ok: false, available, kind: e.kind, message: TEST_MESSAGES[e.kind] || `The test failed (${e.kind}).` };
  }
};

module.exports = { name: 'gemini', streamTurn, testKey, listModels, pickModels, _sseJson: sseJson, _buildBody: buildBody };
