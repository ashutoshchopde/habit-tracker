const CACHE = 'habit-tracker-v58';
const NAVIGATION_TIMEOUT_MS = 1800;
const ASSETS = [
  './',
  './index.html',
  './theme.js',
  './themes.js',
  './packs.js',
  './storage.js',
  './styles.css',
  './a11y-contrast.css',
  './activity-store.js',
  './forgiving-analytics.js',
  './goal-store.js',
  './backup-store.js',
  './backup-inspector.js',
  './backup-crypto.js',
  './today-model.js',
  './calendar-history-model.js',
  './stats-model.js',
  './settings-model.js',
  './habit-form-model.js',
  './app.js',
  './manifest.json',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png'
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

async function handleNavigation(event){
  let timeoutId = null;
  const networkPromise = fetch(event.request).catch(() => null);
  const timeoutPromise = new Promise(resolve => {
    timeoutId = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS);
  });
  const response = await Promise.race([networkPromise, timeoutPromise]);
  if (timeoutId !== null) clearTimeout(timeoutId);

  if (response && response.ok){
    // Only cache a response that won the race while the event is still alive.
    event.waitUntil(caches.open(CACHE).then(cache => cache.put('./index.html', response.clone())));
    return response;
  }

  const cached = await caches.open(CACHE).then(cache => cache.match('./index.html'));
  if (cached) return cached;
  if (response) return response;
  return new Response('Offline and no cached app shell is available.', {
    status:503,
    headers:{'Content-Type':'text/plain; charset=utf-8'}
  });
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate'){
    e.respondWith(handleNavigation(e));
    return;
  }

  e.respondWith(
    caches.open(CACHE).then(cache => cache.match(e.request)).then(cached => {
      const networkPromise = fetch(e.request).then(resp => {
        if (resp && resp.ok){
          e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, resp.clone())));
        }
        return resp;
      }).catch(() => null);
      return cached || networkPromise;
    })
  );
});
