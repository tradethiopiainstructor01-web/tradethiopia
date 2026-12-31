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

/** Start saving the portal for offline use (production only; the dev server changes constantly). */
export const startOfflineSupport = () => {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/push-sw.js').catch(() => { /* the portal still works online */ });
  });
};
