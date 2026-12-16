const CACHE = 'habit-tracker-v38';
const ASSETS = [
  './',
  './index.html',
  './theme.js',
  './themes.js',
  './packs.js',
  './styles.css',
  './a11y-contrast.css',
  './activity-store.js',
  './forgiving-analytics.js',
  './app.js',
  './manifest.json',
  './icon.svg',
  './icon-180.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

// Keep cache cleanup scoped to this app. Cache Storage is shared by all
// same-origin applications, so deleting every non-current cache can break
// other PWAs hosted on the same origin.
const CACHE_PREFIX = 'habit-tracker-';

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(resp => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
        }
        return resp;
      }).catch(() => caches.open(CACHE).then(cache => cache.match('./index.html')))
    );
    return;
  }

  e.respondWith(
    caches.open(CACHE).then(cache => cache.match(e.request)).then(cached => {
      const networkPromise = fetch(e.request).then(resp => {
        if (resp && resp.ok) {
          e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, resp.clone())));
        }
        return resp;
      }).catch(() => null);
      return cached || networkPromise;
    })
  );
});