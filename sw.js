/* CreatorPulse v2 Offline-First App Shell Service Worker */
const CACHE_VERSION = 'creatorpulse-v2-shell-v2';
const THUMB_CACHE = 'creatorpulse-v2-thumbs-v1';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_VERSION && k !== THUMB_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trimThumbCache(maxEntries = 120) {
  try {
    const cache = await caches.open(THUMB_CACHE);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const toDelete = keys.slice(0, keys.length - maxEntries);
      await Promise.all(toDelete.map((req) => cache.delete(req)));
    }
  } catch {}
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept connectivity probes, API calls, or video playback requests
  if (
    url.searchParams.has('_ping') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('api.github.com') ||
    url.hostname.includes('sponsor.ajay.app') ||
    url.hostname.includes('youtube.com') ||
    url.hostname.includes('youtube-nocookie.com') ||
    url.hostname.includes('dearrow')
  ) {
    return;
  }

  // Cache YouTube thumbnails & creator avatars with stale-while-revalidate
  if (url.hostname.includes('ytimg.com') || url.hostname.includes('ggpht.com')) {
    event.respondWith(
      caches.open(THUMB_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const fetchPromise = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone());
              trimThumbCache(120);
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // Same-origin navigation / HTML: Network-first so fresh GitHub Pages deploys show immediately, fallback to cache offline
  if (url.origin === self.location.origin) {
    const isHtmlOrManifest =
      req.mode === 'navigate' ||
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.webmanifest');

    if (isHtmlOrManifest) {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(async () => {
            const cached = await caches.match(req);
            return cached || caches.match('./index.html');
          })
      );
      return;
    }

    // Same-origin static icons/assets: Cache-first with background refresh
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});
