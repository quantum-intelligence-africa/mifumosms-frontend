// SENDA Service Worker — handles push notifications and offline shell.
// Bumped on each deploy via Vite's cache-busting on the registration URL.
const SW_VERSION = 'senda-sw-v2';
const APP_NAME = 'SENDA';
const DEFAULT_ICON = '/favicon/web-app-manifest-192x192.png';
const DEFAULT_BADGE = '/favicon/favicon-96x96.png';

self.addEventListener('install', (event) => {
  // Take control on next load instead of waiting for tabs to close.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Where the API lives (the page tells the worker once it is registered). Used only to say that a notification arrived.
const CONFIG_CACHE = 'senda-sw-config';
const API_KEY = '/__senda_api';

async function confirmReceived(deliveryId) {
  if (!deliveryId) return;
  try {
    const cache = await caches.open(CONFIG_CACHE);
    const saved = await cache.match(API_KEY);
    const api = saved ? await saved.text() : '';
    if (api) await fetch(`${api}/notifications/push/received/${encodeURIComponent(deliveryId)}/`, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true });
  } catch (err) {
    // The history keeps "submitted"; showing the notification matters more.
  }
}

/** Older server messages name pictures under /static/pwa/, which this site does not have: the standard ones are used instead. */
const ownPicture = (path) => (path && !path.startsWith('/static/pwa/') ? path : '');

// Push event — show a native OS notification.
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch (err) {
      payload = { title: APP_NAME, body: event.data.text() };
    }
  }

  const title = payload.title || APP_NAME;
  const options = {
    body: payload.body || '',
    icon: ownPicture(payload.icon) || DEFAULT_ICON,
    badge: ownPicture(payload.badge) || DEFAULT_BADGE,
    image: payload.image,
    tag: payload.tag || 'senda-push',
    data: {
      url: payload.url || payload.data?.url || '/dashboard',
      ...(payload.data || {}),
    },
    requireInteraction: !!payload.requireInteraction,
    silent: !!payload.silent,
    // Browsers refuse a notification that is both silent and vibrating.
    vibrate: payload.silent ? undefined : payload.vibrate || [120, 60, 120],
    actions: payload.actions || [],
    renotify: payload.renotify ?? true,
    timestamp: Date.now(),
  };

  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    confirmReceived(payload.data?.delivery_id),
  ]));
});

/** Ask an open SENDA page to go there itself. That keeps the page alive (a call in progress, a message being typed); false when it does not answer. */
function openInside(client, url) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 1200);
    channel.port1.onmessage = () => { clearTimeout(timer); resolve(true); };
    client.postMessage({ type: 'OPEN_URL', url }, [channel.port2]);
  });
}

// Notification click — show it in a page that is already open if possible, otherwise open one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/dashboard';
  const target = new URL(targetUrl, self.location.origin);
  const absoluteUrl = target.href;

  event.waitUntil((async () => {
    const pages = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      // the admin portal is a page of its own, with its own sign-in
      .filter((c) => !new URL(c.url).pathname.startsWith('/admin'));
    const page = pages.find((c) => c.url === absoluteUrl) || pages.find((c) => c.focused) || pages.find((c) => c.visibilityState === 'visible') || pages[0];
    if (page) {
      try { await page.focus(); } catch (_) { /* some systems refuse; the page still opens the right place */ }
      if (page.url === absoluteUrl) return;
      if (target.origin === self.location.origin && await openInside(page, target.pathname + target.search + target.hash)) return;
      try { await page.navigate(absoluteUrl); return; } catch (_) { /* not controlled by this worker: open a page instead */ }
    }
    if (self.clients.openWindow) await self.clients.openWindow(absoluteUrl);
  })());
});

// Browser rotated the push subscription — re-register transparently.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const oldSub = event.oldSubscription;
        const appServerKey = oldSub?.options?.applicationServerKey;
        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
        // Notify any active client so it POSTs the new subscription to the backend.
        const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
        for (const client of clients) {
          client.postMessage({
            type: 'PUSH_SUBSCRIPTION_CHANGED',
            subscription: newSub.toJSON(),
            oldEndpoint: oldSub?.endpoint || null,
          });
        }
      } catch (err) {
        // Swallow — there's nothing else we can do from the worker without a fetch base URL.
      }
    })()
  );
});

// Allow the page to ask the worker to skip waiting on a fresh deploy.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data?.type === 'API_BASE' && typeof event.data.url === 'string') {
    event.waitUntil(caches.open(CONFIG_CACHE).then((cache) => cache.put(API_KEY, new Response(event.data.url))));
  }
});
