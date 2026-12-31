// The portal's service worker:
// 1. shows task notifications while the website is closed;
// 2. keeps copies of the portal and of data already seen, so it opens without internet.
//    Online, everything comes fresh from the network; copies are used only when it fails.
const SHELL = 'te-shell-v1';     // the page and its files (no personal data)
const API = 'te-api-v1';         // data this person has seen; removed at sign-out (src/offline/savedData.js)
const SHELL_KEY = '/__portal-shell';
const MAX_API_ENTRIES = 400;
// Never kept: signing in, device notifications, live connections.
const NEVER = [/\/api\/(auth|login|users\/login)/i, /\/api\/notifications\/push/i, /\/socket\.io\//i];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const keep = [SHELL, API];
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith('te-') && !keep.includes(n)).map((n) => caches.delete(n)));
  await self.clients.claim();
})()));

const trim = async (cache) => {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_API_ENTRIES)).map((k) => cache.delete(k)));
};

// Fresh from the network; the saved copy only when the network fails.
const networkFirst = async (request, cacheName, fallbackKey) => {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && response.type !== 'opaque') {
      const copy = response.clone();
      await cache.put(fallbackKey || request, copy);
      if (cacheName === API) trim(cache);
    }
    return response;
  } catch (error) {
    const saved = await cache.match(fallbackKey || request);
    if (saved) return saved;
    throw error;
  }
};

// Build files have unique names: once kept, they never change.
const cacheFirst = async (request) => {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (NEVER.some((re) => re.test(url.pathname))) return;
  const sameSite = url.origin === self.location.origin;

  if (request.mode === 'navigate' && sameSite) {
    event.respondWith(networkFirst(request, SHELL, SHELL_KEY));
  } else if (sameSite && url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request));
  } else if (url.pathname.startsWith('/api/') && !request.headers.has('range')) {
    event.respondWith(networkFirst(request, API));
  } else if (sameSite && /\.(png|jpe?g|svg|webp|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(networkFirst(request, SHELL));
  }
});

self.addEventListener('message', (event) => {
  if (event.data === 'te-forget-saved-data') event.waitUntil(caches.delete(API));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* show the default text */ }
  event.waitUntil(self.registration.showNotification(data.title || 'Trade-Ethiopia', {
    body: data.body || 'You have a new notification.',
    icon: '/logo.png',
    tag: data.tag,
    data: { url: data.url || '/it' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever open pages of this website.
  const target = new URL(event.notification.data?.url || '/it', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((t) => new URL(t.url).pathname.startsWith('/it'));
    if (tab) {
      try { await tab.navigate(url); return await tab.focus(); } catch { /* open a new tab instead */ }
    }
    return self.clients.openWindow(url);
  })());
});
