const SW = `// The page is a server-rendered HTML document, so the only place a notification
// can be caught is here. Keep it small and cache nothing.
self.addEventListener('install', (e) => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  // Tell the dashboard this message actually landed. has_data is false when the
  // browser could not decrypt the payload, which looks identical from the server
  // side — both are a 201 from the push service.
  event.waitUntil((async () => {
    try {
      const sub = await self.registration.pushManager.getSubscription();
      if (sub) {
        await fetch('/api/push/ack', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint, has_data: Boolean(event.data) }),
        });
      }
    } catch {}
  })());
  const title = data.title || 'إشعار';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    dir: 'rtl',
    lang: 'ar',
    data: { url: data.url || '/' },
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.includes(url) && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
`;
export const onRequest = async () =>
  new Response(SW, {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache', 'service-worker-allowed': '/' },
  });
