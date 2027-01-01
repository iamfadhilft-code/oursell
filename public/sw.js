// Oursell Service Worker v5: Full Offline App Shell, Immutable Asset Cache & Order Alarm Push
const SHELL_CACHE = 'oursell-shell-v5';
const STATIC_CACHE = 'oursell-static-v5';
const VALID_CACHES = [SHELL_CACHE, STATIC_CACHE];

const SHELL_URLS = [
  '/',
  '/stores',
  '/manifest.json',
  '/logo.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/sounds/order-alarm.mp3',
];

const DEFAULT_POS_FALLBACK = '/pos/register';

function isWorkspaceRoute(pathname) {
  return (
    pathname.startsWith('/pos') ||
    pathname.startsWith('/backoffice') ||
    pathname.startsWith('/communication') ||
    pathname.startsWith('/shop/')
  );
}

async function precacheUrl(cache, url) {
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (res.ok && res.type === 'basic') {
      await cache.put(url, res.clone());
    }
  } catch {
    // Ignore individual URL precache errors so install/warm never aborts
  }
}

async function warmRoutes(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const cache = await caches.open(SHELL_CACHE);
  const staticCache = await caches.open(STATIC_CACHE);
  const seenAssets = new Set();

  for (const rawUrl of urls) {
    try {
      const target = new URL(rawUrl, self.location.origin);
      if (target.origin !== self.location.origin) continue;
      const res = await fetch(target.pathname + target.search, { credentials: 'same-origin' });
      if (!res.ok || res.type !== 'basic') continue;
      await cache.put(target.pathname, res.clone());

      // Also cache referenced /_next/static/* chunks discovered in the HTML
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        const html = await res.text();
        const assetRegex = /\/_next\/static\/[^"'\\)\s>]+/g;
        const matches = html.match(assetRegex) || [];
        const newAssets = matches.filter((a) => !seenAssets.has(a));
        newAssets.forEach((a) => seenAssets.add(a));
        await Promise.allSettled(
          newAssets.map(async (assetPath) => {
            const existing = await staticCache.match(assetPath);
            if (existing) return;
            const assetRes = await fetch(assetPath, { credentials: 'same-origin' });
            if (assetRes.ok) {
              await staticCache.put(assetPath, assetRes);
            }
          })
        );
      }
    } catch {
      // Ignore individual route errors during background warm
    }
  }
}

async function fetchWithTimeout(req, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(req, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => Promise.allSettled(SHELL_URLS.map((u) => precacheUrl(cache, u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !VALID_CACHES.includes(k)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'WARM_ROUTES') {
    event.waitUntil(warmRoutes(event.data.urls));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept cross-origin, API calls, or Next HMR sockets
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_next/webpack-hmr')
  ) {
    return;
  }

  // 1. Immutable Next.js JS/CSS/font bundles: cache-first for instant loads & offline reloads
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res.ok) {
            cache.put(req, res.clone()).catch(() => undefined);
          }
          return res;
        } catch {
          return new Response('', { status: 503, statusText: 'Offline' });
        }
      })
    );
    return;
  }

  // 2. Next.js RSC data requests (App Router client-side navigations)
  if (req.headers.get('rsc') === '1' || url.searchParams.has('_rsc')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const res = await fetchWithTimeout(req, 4000);
          if (res.ok) {
            cache.put(req, res.clone()).catch(() => undefined);
          }
          return res;
        } catch {
          const cached = await cache.match(req);
          if (cached) return cached;
          return new Response('', { status: 503, statusText: 'Offline' });
        }
      })
    );
    return;
  }

  // 3. Full page navigations: network-first (4.5s timeout) with smart offline shell fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const res = await fetchWithTimeout(req, 4500);
          if (res.ok) {
            // Store under both full URL and clean pathname for reliable offline matching
            cache.put(req, res.clone()).catch(() => undefined);
            if (url.search) {
              cache.put(url.pathname, res.clone()).catch(() => undefined);
            }
          }
          return res;
        } catch {
          const exact = await cache.match(req);
          if (exact) return exact;
          const byPath = await cache.match(url.pathname);
          if (byPath) return byPath;
          if (isWorkspaceRoute(url.pathname)) {
            const posFallback = await cache.match(DEFAULT_POS_FALLBACK);
            if (posFallback) return posFallback;
          }
          return (await cache.match('/')) || new Response('Offline — please reconnect to load this page.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })
    );
    return;
  }

  // 4. Static assets (icons, sounds, images, manifest, fonts): cache-first with background refresh
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/sounds/') ||
    url.pathname.startsWith('/fonts/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/logo.png' ||
    url.pathname === '/favicon-32x32.png'
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkFetch = fetch(req)
          .then((res) => {
            if (res.ok) {
              cache.put(req, res.clone()).catch(() => undefined);
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});

// Enterprise Order Alarm Push Notifications
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Oursell Order Alert',
    body: 'Your order is ready!',
    tag: 'oursell-order-alarm',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        requireInteraction: true,
        renotify: true,
        silent: false,
        vibrate: [300, 150, 300, 150, 300],
      }),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'ORDER_ALARM_PUSH', payload });
        });
      }),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (clientList.length > 0) {
        return clientList[0].focus();
      }
      return self.clients.openWindow('/');
    })
  );
});
