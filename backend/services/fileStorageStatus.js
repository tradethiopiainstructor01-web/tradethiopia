// Whether the file store (Appwrite) is serving files. When its account is blocked,
// for example over an unpaid invoice, every file link returns an error page, so the
// screens say so plainly instead of showing that page.

const CACHE_MS = 60 * 1000;
let cached = null;

const viewUrl = () => {
  const endpoint = String(process.env.APPWRITE_ENDPOINT || 'https://cloud.appwrite.io/v1').replace(/\/+$/, '');
  const bucket = encodeURIComponent(process.env.APPWRITE_BUCKET_ID || 'none');
  const project = encodeURIComponent(process.env.APPWRITE_PROJECT_ID || '');
  // A file that does not exist: a working store answers 404, a blocked one answers 402 or 403.
  return `${endpoint}/storage/buckets/${bucket}/files/storage-status-check/view?project=${project}`;
};

// What an answer from the store means for people opening files.
const readAnswer = (status, body = {}) => {
  if (status === 402 || body.type === 'outstanding_invoice' || /readonly mode/i.test(body.message || '')) {
    return { available: false, reason: 'billing' };
  }
  if (status === 403 && /project.*(paused|blocked|disabled)/i.test(body.message || '')) {
    return { available: false, reason: 'blocked' };
  }
  return { available: true, reason: null };
};

const checkFileStorage = async ({ fetchImpl = fetch, now = Date.now() } = {}) => {
  if (cached && now - cached.at < CACHE_MS) return cached.result;
  let result;
  try {
    const res = await fetchImpl(viewUrl(), { signal: AbortSignal.timeout(5000) });
    const body = await res.json().catch(() => ({}));
    result = readAnswer(res.status, body);
  } catch {
    // Could not reach the store: do not hide files that may still open.
    result = { available: true, reason: null, unchecked: true };
  }
  result = { ...result, checkedAt: new Date(now).toISOString() };
  cached = { at: now, result };
  return result;
};

const resetCache = () => { cached = null; };

module.exports = { checkFileStorage, readAnswer, resetCache };
