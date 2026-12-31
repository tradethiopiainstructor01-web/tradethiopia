// The queue of changes made while offline, kept on this computer (IndexedDB) until they are sent.
import axios from 'axios';
import { useUserStore } from '../store/user';
import { getAuthItem } from '../utils/authStorage';
import { isNetworkFailure, newItem, outcome, rebase, sendable } from './rules.mjs';

const DB = 'te-offline';
const STORE = 'outbox';
const CHANGED = 'te-outbox-changed';
export const SYNCED = 'te-offline-synced';
// Any saved change, with { resource, recordId, kind, record }: pages refresh what they show.
export const SYNCED_ANY = 'te-offline-synced-any';

const API = () => String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '').replace(/\/api$/, '');

let dbPromise = null;
const db = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  }
  return dbPromise;
};

const tx = async (mode, work) => {
  const store = (await db()).transaction(STORE, mode).objectStore(STORE);
  return new Promise((resolve, reject) => {
    const req = work(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};

const announce = () => window.dispatchEvent(new Event(CHANGED));
export const onOutboxChange = (fn) => {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
};

const currentUserId = () => useUserStore.getState().currentUser?._id || null;

export const allItems = async () => (await tx('readonly', (s) => s.getAll())) || [];
export const myItems = async () => {
  const me = currentUserId();
  return (await allItems()).filter((i) => i.userId === me);
};
const save = async (item) => { await tx('readwrite', (s) => s.put(item)); announce(); };
const drop = async (id) => { await tx('readwrite', (s) => s.delete(id)); announce(); };

/** Keep a change on this computer. Returns the queued item. */
export const enqueue = async ({ method, path, body, base, rule, title }) => {
  const item = newItem({ method, path, body, base, rule, title, userId: currentUserId() });
  await save(item);
  return item;
};

const send = (item) => axios({
  method: item.method,
  url: `${API()}${item.path}`,
  data: item.body,
  timeout: 20000,
  validateStatus: () => true,
  headers: {
    Authorization: `Bearer ${getAuthItem('userToken')}`,
    'Idempotency-Key': item.id,
    // When it was really done, so a note written at 9:00 and sent at 11:00 says 9:00.
    'X-Offline-At': new Date(item.createdAt).toISOString(),
    ...(item.base ? { 'X-Offline-Base': item.base } : {}),
    ...(item.force ? { 'X-Offline-Force': '1' } : {}),
  },
});

// The newest updatedAt of a task, when a reply did not include it.
const latestVersion = async (taskId) => {
  try {
    const { data } = await axios.get(`${API()}/api/it/${taskId}`, { headers: { Authorization: `Bearer ${getAuthItem('userToken')}` }, timeout: 15000 });
    return data?.data || null;
  } catch { return null; }
};

let running = null;
/** Send everything waiting, oldest first. Stops at the first sign the network is still down. */
export const flush = () => {
  if (running) return running;
  running = (async () => {
    const me = currentUserId();
    if (!me || !getAuthItem('userToken') || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
    let items = await allItems();
    let sent = 0;
    for (const queued of sendable(items, me)) {
      const item = items.find((i) => i.id === queued.id) || queued; // its base may have moved
      let res;
      try { res = await send(item); } catch (error) { if (isNetworkFailure(error)) break; throw error; }
      const next = outcome(res.status, res.data);
      if (next === 'retry' || next === 'login') break;
      if (next === 'conflict') {
        await save({ ...item, state: 'conflict', force: false, current: res.data?.data?.current || {}, theirsAt: res.data?.data?.updatedAt || null });
      } else if (next === 'rejected') {
        await save({ ...item, state: 'failed', error: res.data?.message || `The server refused it (${res.status}).` });
      } else {
        await drop(item.id);
        sent += 1;
        const recordId = item.recordId || item.taskId;
        const reply = res.data?.data ?? res.data;
        const saved = reply?.updatedAt
          ? reply
          : ((item.resource || 'it') === 'it' ? await latestVersion(recordId) : null);
        items = rebase(items.filter((i) => i.id !== item.id), recordId, saved?.updatedAt);
        await Promise.all(items.filter((i) => (i.recordId || i.taskId) === recordId && i.state === 'pending').map(save));
        // The IT task screen replaces what it shows with this, so only a whole saved task.
        if ((item.resource || 'it') === 'it' && saved?._id) window.dispatchEvent(new CustomEvent(SYNCED, { detail: saved }));
        window.dispatchEvent(new CustomEvent(SYNCED_ANY, { detail: { resource: item.resource || 'it', recordId, kind: item.kind, record: saved } }));
      }
    }
    return sent;
  })().finally(() => { running = null; });
  return running;
};

/** "Use mine": send it anyway, replacing the other person's version of those fields. */
export const keepMine = async (item) => { await save({ ...item, state: 'pending', force: true, error: undefined }); return flush(); };
/** "Keep theirs" or "Discard": forget this change. */
export const discard = (item) => drop(item.id);
/** Try a refused change again (for example after access was given back). */
export const retry = async (item) => { await save({ ...item, state: 'pending', error: undefined }); return flush(); };
