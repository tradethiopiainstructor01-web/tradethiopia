// Google Gemini through the official @google/genai SDK (models.generateContentStream).
// The key is passed per call and never logged.
const { GoogleGenAI } = require('@google/genai');
const { classifyError } = require('./errors');

const clients = new Map(); // keyed by a hash of the key, so a changed key gets a new client
const crypto = require('crypto');
const clientFor = (apiKey) => {
  const id = crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 16);
  if (!clients.has(id)) {
    if (clients.size > 10) clients.clear();
    clients.set(id, new GoogleGenAI({ apiKey }));
  }
  return clients.get(id);
};

// One model turn, streamed. Yields:
//   { type: 'text', text }        visible answer text as it arrives
//   { type: 'end', parts, calls, usage, finishReason }
// `parts` is the model's full content (with thought signatures), to send back
// unchanged on the next turn, as Gemini requires for function calling.
async function* streamTurn({ apiKey, model, systemInstruction, contents, functionDeclarations, signal, maxOutputTokens = 4096 }) {
  const ai = clientFor(apiKey);
  let stream;
  try {
    stream = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction,
        maxOutputTokens,
        abortSignal: signal,
        ...(functionDeclarations?.length ? { tools: [{ functionDeclarations }] } : {}),
      },
    });
  } catch (error) {
    throw classifyError(error);
  }
  const parts = [];
  const calls = [];
  let usage = null;
  let finishReason = null;
  try {
    for await (const chunk of stream) {
      const cand = chunk.candidates?.[0];
      if (cand?.finishReason) finishReason = cand.finishReason;
      if (chunk.usageMetadata) usage = chunk.usageMetadata;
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
    const res = await clientFor(apiKey).models.generateContent({ model, contents: 'Reply with the word OK.', config: { maxOutputTokens: 20 } });
    return { ok: true, message: `Working (${model}).`, sample: String(res.text || '').slice(0, 20) };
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

module.exports = { name: 'gemini', streamTurn, testKey };
