// Runs a portal API request inside this server, as the signed-in person.
//
// The request goes through the same Express app, middleware and controllers as a
// click in the portal, carrying the person's own login token. So the assistant
// gets exactly the person's permissions: if the portal answers 403, so does the tool.
// Nothing leaves the server and no other credentials are used.
const inject = require('light-my-request');

let portalApp = null;
const attachApp = (app) => { portalApp = app; };

class PortalError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.kind = status === 401 || status === 403 ? 'permission' : status === 404 ? 'not_found' : status === 409 ? 'conflict' : 'failed';
  }
}

const ALLOWED_PREFIX = '/api/';
const FORBIDDEN_PREFIXES = ['/api/ai', '/api/it-projects/cron', '/api/users/login'];

const portalCall = async (ctx, { method = 'GET', url, query, body, idempotencyKey }) => {
  if (!portalApp) throw new PortalError(500, 'The portal is not ready.');
  if (!ctx?.authorization) throw new PortalError(401, 'Not signed in.');
  const path = String(url || '');
  if (!path.startsWith(ALLOWED_PREFIX) || path.includes('..') || FORBIDDEN_PREFIXES.some((p) => path.toLowerCase().startsWith(p))) {
    throw new PortalError(400, 'That part of the portal is not available to the assistant.');
  }
  const cacheKey = method === 'GET' ? `${path}?${new URLSearchParams(query || {}).toString()}` : null;
  if (cacheKey && ctx.cache?.has(cacheKey)) return ctx.cache.get(cacheKey);

  const headers = {
    authorization: ctx.authorization,
    accept: 'application/json',
    'x-assistant-run': String(ctx.runId || ''),
  };
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;

  const res = await inject(portalApp, { method, url: path, query, payload: body, headers, remoteAddress: ctx.ip || '127.0.0.1' });
  let data = null;
  try { data = res.json(); } catch { data = null; }
  if (res.statusCode >= 400) {
    const message = (data && (data.message || data.error)) || `The portal answered ${res.statusCode}.`;
    throw new PortalError(res.statusCode, String(message).slice(0, 300));
  }
  if (cacheKey && ctx.cache) ctx.cache.set(cacheKey, data);
  return data;
};

module.exports = { attachApp, portalCall, PortalError };
