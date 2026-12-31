// Saved copies of pages and data that let the portal open without internet (see public/push-sw.js).
export const API_CACHE = 'te-api-v1';
const OWNER = 'te-saved-data-owner';

/** Saved data belongs to one person: remove it when they sign out or someone else signs in. */
export const forgetSavedData = async () => {
  try {
    localStorage.removeItem(OWNER);
    if (typeof caches !== 'undefined') await caches.delete(API_CACHE);
  } catch { /* nothing saved */ }
};

export const claimSavedData = async (userId) => {
  if (!userId) return;
  try {
    const owner = localStorage.getItem(OWNER);
    if (owner && owner !== String(userId)) await forgetSavedData();
    localStorage.setItem(OWNER, String(userId));
  } catch { /* storage unavailable */ }
};

// The very first visit opens before the saver is running. Keep those files too, so the
// portal opens without internet right away. They come from the browser's own cache.
const SHELL_CACHE = 'te-shell-v1'; // the same name as in public/push-sw.js
const keepFirstVisit = async () => {
  await navigator.serviceWorker.ready;
  const cache = await caches.open(SHELL_CACHE);
  if (!(await cache.match('/__portal-shell'))) {
    const page = await fetch('/', { headers: { Accept: 'text/html' } });
    if (page.ok) await cache.put('/__portal-shell', page);
  }
  const opened = performance.getEntriesByType('resource').map((e) => e.name)
    .filter((url) => url.startsWith(`${window.location.origin}/assets/`) || url === `${window.location.origin}/logo.png`);
  for (const url of new Set(opened)) if (!(await cache.match(url))) await cache.add(url).catch(() => {});
};

/** Start saving the portal for offline use (production only; the dev server changes constantly). */
export const startOfflineSupport = () => {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/push-sw.js')
      .then(() => { setTimeout(() => { keepFirstVisit().catch(() => {}); }, 12000); }) // after the page has settled
      .catch(() => { /* the portal still works online */ });
  });
};
