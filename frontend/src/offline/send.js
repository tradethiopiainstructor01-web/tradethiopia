// "Save now, or keep it on this computer until the internet is back", for any page.
// Only changes the rules allow (rules.mjs) may wait; anything else fails as usual, with a
// clear message, so nothing is ever half-saved.
import axiosInstance from '../services/axiosInstance';
import { enqueue } from './outbox';
import { apiPath, isNetworkFailure, offlineRule } from './rules.mjs';

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export const NEEDS_INTERNET = 'You are offline. This needs the internet; try again when you are back online.';

/**
 * Sends a change with the shared client. Offline (or the network fails), a change the rules
 * allow is kept and sent later. Returns { data, queued }:
 * - queued false: `data` is the server's answer;
 * - queued true: `data` is `optimistic()` (what the page should show meanwhile).
 * `base` is the record's updatedAt as the person saw it; changes checked against colleagues'
 * changes cannot wait without it.
 */
export const sendOrQueue = async ({ method, url, body, base, title = '', optimistic }) => {
  const path = apiPath(url);
  let rule = offlineRule(method, path, body || {});
  if (rule.ok && rule.conflictChecked && !base) rule = { ok: false };
  const keep = async () => {
    await enqueue({ method, path, body: body ?? {}, base, rule, title });
    return { queued: true, data: typeof optimistic === 'function' ? optimistic() : optimistic };
  };
  if (offlineNow()) {
    if (rule.ok) return keep();
    throw Object.assign(new Error(NEEDS_INTERNET), { offline: true });
  }
  try {
    const res = await axiosInstance({ method, url, data: body });
    return { queued: false, data: res.data };
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    if (rule.ok) return keep();
    error.message = NEEDS_INTERNET;
    throw error;
  }
};

/** The words a page shows after a change was kept offline. */
export const QUEUED_TOAST = {
  title: 'Saved on this computer',
  description: 'It will be sent as soon as you are back online.',
  status: 'info',
  duration: 3000,
  isClosable: true,
};
