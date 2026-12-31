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

// A tiny call to check that a key works.
const testKey = async (apiKey, model) => {
  try {
    await request({
      apiKey, model, method: 'generateContent',
      body: { contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }], generationConfig: { maxOutputTokens: 20 } },
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
    });
    return { ok: true, message: `Working (${model}).` };
  } catch (error) {
    const e = classifyError(error);
    const msg = {
      auth: 'Google refused this key. Check that it is correct and enabled.',
      model: `The model "${model}" was not found. Check the model names.`,
      rate: 'The key works, but it is at its per-minute limit right now.',
      daily: 'The key works, but today\'s quota is used up.',
      unavailable: 'Google\'s service did not answer. Try again in a minute.',
    }[e.kind] || 'The test failed.';
    return { ok: e.kind === 'rate' || e.kind === 'daily', message: msg, kind: e.kind };
  }
};

module.exports = { name: 'gemini', streamTurn, testKey, _sseJson: sseJson, _buildBody: buildBody };
