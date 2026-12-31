// Which portal version is running here, and whether a newer one is on the website.
// Used by UpdateWatcher (automatic updates) and the About & updates page (manual check).
import { create } from 'zustand';

export const MAIN_SCRIPT = /\/assets\/index-[\w-]+\.js/;
export const TRIED_KEY = 'te-update-reloaded-for';

// Set when a newer version is found, so menus can show "New".
export const useUpdateStore = create(() => ({ ready: false, live: null }));

export const runningScript = () => {
  const el = [...document.querySelectorAll('script[type="module"][src]')].find((s) => MAIN_SCRIPT.test(s.getAttribute('src') || ''));
  return el ? el.getAttribute('src').match(MAIN_SCRIPT)[0] : null;
};

export const liveScript = async () => {
  const res = await fetch(`/index.html?v=${Date.now()}`, { cache: 'no-store', credentials: 'omit' });
  if (!res.ok) return null;
  const m = (await res.text()).match(MAIN_SCRIPT);
  return m ? m[0] : null;
};

// A short code for a version, e.g. "X7bUC7_z", from its main script name.
export const versionCode = (script) => (script ? script.replace(/^.*index-|\.js$/g, '') : '');

// When this copy of the portal was built (set by vite.config.js).
export const builtAt = () => import.meta.env.VITE_PORTAL_BUILT_AT || null;

/** { status: 'latest' | 'new' | 'dev' | 'error', current, live } */
export const checkNow = async () => {
  const current = runningScript();
  if (!current) return { status: 'dev', current: null, live: null };
  try {
    const live = await liveScript();
    if (!live) return { status: 'error', current, live: null };
    if (live === current) return { status: 'latest', current, live };
    useUpdateStore.setState({ ready: true, live });
    return { status: 'new', current, live };
  } catch {
    return { status: 'error', current, live: null };
  }
};

export const applyUpdate = (live) => {
  // Lets UpdateWatcher know this reload was for that version.
  if (live) sessionStorage.setItem(TRIED_KEY, live);
  window.location.reload();
};
