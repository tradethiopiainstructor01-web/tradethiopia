// Turns provider failures into a few kinds the assistant can explain calmly.
//   rate        - short per-minute limit: wait a little and retry
//   daily       - daily quota used up: wait until it resets
//   auth        - the key is wrong, disabled or not allowed
//   model       - the model name does not exist (settings need a fix)
//   unavailable - the provider is overloaded or down
//   blocked     - the provider refused the content (safety)
//   aborted     - the person pressed Stop
//   failed      - anything else
class ProviderError extends Error {
  constructor(kind, message, extra = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, extra);
  }
}

const parseRetrySeconds = (text) => {
  const m = String(text || '').match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) || String(text || '').match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.ceil(Number(m[1])) : null;
};

const classifyError = (error) => {
  if (error instanceof ProviderError) return error;
  const status = Number(error?.status || error?.code || 0);
  const text = String(error?.message || '');
  // Our own time limit (AbortSignal.timeout): Google was slow, the person did not press Stop.
  if (error?.name === 'TimeoutError' || /aborted due to timeout/i.test(text)) {
    return new ProviderError('unavailable', 'The AI service took too long to answer.', { timeout: true });
  }
  if (error?.name === 'AbortError' || /aborted|abort/i.test(error?.name || '') || /This operation was aborted/i.test(text)) {
    return new ProviderError('aborted', 'Stopped.');
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(text)) {
    const daily = /PerDay|per[_ ]day|daily/i.test(text);
    return new ProviderError(daily ? 'daily' : 'rate', daily ? 'Daily AI quota used up.' : 'AI rate limit reached.', { retryAfter: parseRetrySeconds(text) });
  }
  if (status === 401 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|unregistered callers/i.test(text) || status === 403) {
    return new ProviderError('auth', 'The AI key was refused.');
  }
  if (status === 404 || /not found for API version|is not found|NOT_FOUND/i.test(text)) {
    return new ProviderError('model', 'The AI model name was not found.');
  }
  if (status === 400 && /User location is not supported|FAILED_PRECONDITION/i.test(text)) {
    return new ProviderError('auth', 'The AI service is not available for this key or region.');
  }
  if (status >= 500 || /UNAVAILABLE|overloaded|ECONNRESET|ETIMEDOUT|fetch failed|socket hang up/i.test(text)) {
    return new ProviderError('unavailable', 'The AI service is busy or unreachable.');
  }
  return new ProviderError('failed', 'The AI service returned an error.');
};

module.exports = { ProviderError, classifyError, parseRetrySeconds };
