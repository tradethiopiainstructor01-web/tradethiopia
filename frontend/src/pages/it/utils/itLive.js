import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const EVERY = 3000;
const EVERY_WHEN_FAILING = 10000;
const IT_CALL = /\/api\/it(-projects)?(\/|\?|$)/;

// ── What this person is doing right now ──
// A refresh must not undo a change that is still being saved, or move cards under a drag.
const activity = { saving: 0, mark: 0, pointerDown: false };
const isBusy = () => activity.saving > 0 || activity.pointerDown;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const whenIdle = async () => {
  const until = Date.now() + 15000; // a long upload must not stop updates for ever
  while (isBusy() && Date.now() < until) await sleep(100);
};

/** Loads a list again until the answer is not older than a change this person made meanwhile. */
export const loadSettled = async (load) => {
  let result;
  for (let i = 0; i < 4; i += 1) {
    await whenIdle();
    const mark = activity.mark;
    result = await load();
    if (mark === activity.mark && !activity.pointerDown) break;
  }
  return result;
};

/** Keeps the old object for every row that did not change, so only changed cards redraw. */
export const keepUnchanged = (previous = [], next = []) => {
  const old = new Map(previous.map((row) => [String(row._id), row]));
  const merged = next.map((row) => {
    const before = old.get(String(row._id));
    return before && JSON.stringify(before) === JSON.stringify(row) ? before : row;
  });
  return merged.length === previous.length && merged.every((row, i) => row === previous[i]) ? previous : merged;
};

/** Which kinds of data changed since the last answer. `last` is null on the first one. */
export const changedTopics = (last, { seq = {}, recent = [] } = {}) => (
  last ? Object.keys(seq).filter((topic) => seq[topic] !== last[topic]) : recent
);

/**
 * Watches for changes made by anyone. onChange(topics) loads what changed and may resolve to
 * the topics that failed, which are then tried again.
 * Returns { connected, rev } — rev.<topic> goes up on each change, for use in effect deps.
 */
export const useLiveUpdates = (token, onChange) => {
  const [connected, setConnected] = useState(true);
  const [rev, setRev] = useState({});
  const handler = useRef(onChange);
  handler.current = onChange;

  useEffect(() => {
    if (!token) return undefined;
    let stopped = false;
    let timer = null;
    let checking = false;
    let again = false;
    let failures = 0;
    let last = null;

    const check = async () => {
      if (stopped) return;
      if (checking) { again = true; return; }
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') return; // starts again when the tab is shown
      checking = true;
      try {
        const { data } = await axios.get(`${import.meta.env.VITE_API_URL}/api/it/changes`, {
          headers: { Authorization: `Bearer ${token}` }, timeout: 15000,
        });
        if (stopped) return;
        const topics = changedTopics(last, data.data);
        last = { ...data.data.seq };
        failures = 0;
        setConnected(true);
        if (topics.length) {
          setRev((r) => topics.reduce((next, t) => ({ ...next, [t]: (next[t] || 0) + 1 }), r));
          Promise.resolve(handler.current(topics)).then((failed) => (failed || []).forEach((t) => { delete last[t]; })).catch(() => {});
        }
      } catch {
        failures += 1;
        if (!stopped && failures >= 2) setConnected(false);
      } finally {
        checking = false;
        if (!stopped) {
          const wait = again ? 0 : (failures ? EVERY_WHEN_FAILING : EVERY);
          again = false;
          timer = setTimeout(check, wait);
        }
      }
    };

    // Saving something refreshes the rest of the page straight away.
    const isWrite = (config) => Boolean(config) && String(config.method || 'get').toLowerCase() !== 'get'
      && IT_CALL.test(config.url || '') && !/\/presence$/.test(config.url || '');
    const finished = (config) => {
      if (!config?.itWrite) return;
      activity.saving = Math.max(0, activity.saving - 1);
      activity.mark += 1;
      check();
    };
    const onRequest = axios.interceptors.request.use((config) => {
      if (isWrite(config)) { config.itWrite = true; activity.saving += 1; activity.mark += 1; }
      return config;
    });
    const onResponse = axios.interceptors.response.use(
      (response) => { finished(response.config); return response; },
      (error) => { finished(error.config); return Promise.reject(error); },
    );

    let release = null;
    const down = () => { clearTimeout(release); activity.pointerDown = true; };
    // A dropped card needs a moment to land before the board may change.
    const up = () => { clearTimeout(release); release = setTimeout(() => { activity.pointerDown = false; }, 400); };
    const releases = ['pointerup', 'pointercancel', 'dragend', 'blur'];
    window.addEventListener('pointerdown', down, true);
    releases.forEach((name) => window.addEventListener(name, up, true));
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', check);
    // The AI assistant changed something: show it now.
    window.addEventListener('te-data-changed', check);
    check();

    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(release);
      axios.interceptors.request.eject(onRequest);
      axios.interceptors.response.eject(onResponse);
      activity.saving = 0;
      activity.pointerDown = false;
      window.removeEventListener('pointerdown', down, true);
      releases.forEach((name) => window.removeEventListener(name, up, true));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', check);
      window.removeEventListener('te-data-changed', check);
    };
  }, [token]);

  return { connected, rev };
};
