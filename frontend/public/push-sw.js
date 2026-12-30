// Shows task notifications while the website is closed. It does not cache or intercept anything.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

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
