const CACHE = 'habit-tracker-source';
const NAVIGATION_TIMEOUT_MS = 1800;
const ASSETS = [];

// Keep cache cleanup scoped to this app. Cache Storage is shared by all
// same-origin applications, so deleting every non-current cache can break
// other PWAs hosted on the same origin.
const CACHE_PREFIX = 'habit-tracker-';
const MAX_CACHE_ENTRIES = 120;

self.addEventListener('install', (e) => {
  if (ASSETS.length === 0 && typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn('[Habit Tracker SW] ASSETS precache list is empty. Run "npm run build" before deploying so offline app-shell caching is populated.');
  }
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS.map(asset => new Request(asset,{cache:'reload'}))))
      .then(() => self.skipWaiting())
  );
});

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

function normalizeCacheKey(request) {
  if (typeof request === 'string') return request;
  try {
    const url = new URL(request.url);
    return url.origin + url.pathname;
  } catch (_error) {
    return request;
  }
}

function trimCache(cache) {
  if (!cache || typeof cache.keys !== 'function' || typeof cache.delete !== 'function') {
    return Promise.resolve();
  }
  return cache.keys().then(keys => {
    const overflow = keys.length - MAX_CACHE_ENTRIES;
    if (overflow <= 0) return undefined;
    const protectedSet = new Set(ASSETS.map(asset => {
      try {
        return new URL(asset, self.location.origin).href;
      } catch (_error) {
        return asset;
      }
    }));
    const removable = keys.filter(key => {
      const href = typeof key === 'string' ? key : key.url;
      return !protectedSet.has(href);
    });
    const toDelete = removable.slice(0, overflow);
    return Promise.all(toDelete.map(key => cache.delete(key)));
  });
}

function fetchWithFallback(request) {
  try {
    return Promise.resolve(fetch(request)).catch(() => null);
  } catch (_error) {
    return Promise.resolve(null);
  }
}

function openCache() {
  return Promise.resolve().then(() => caches.open(CACHE));
}

function cachedResponse(request) {
  const key = normalizeCacheKey(request);
  return openCache()
    .then(cache => cache.match(key))
    .catch(() => null);
}

function storeSuccessfulResponse(request, response) {
  // Same-origin requests can redirect elsewhere; cache only same-origin basic responses.
  if (!response || !response.ok || response.type !== 'basic') return Promise.resolve();
  // Clone before the response is handed to the page and may be consumed.
  const cacheableResponse = response.clone();
  const key = normalizeCacheKey(request);
  return openCache()
    .then(cache => cache.put(key, cacheableResponse).then(() => trimCache(cache)));
}

function handleNavigation(event) {
  let timeoutId = null;
  const networkPromise = fetchWithFallback(event.request);
  const timeoutPromise = new Promise(resolve => {
    timeoutId = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS);
  });
  const racedNetworkPromise = Promise.race([networkPromise, timeoutPromise])
    .then(response => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      return response;
    });

  // This promise is registered with waitUntil() by the synchronous fetch
  // listener. A failed cache write must not prevent the navigation response.
  const lifetimePromise = racedNetworkPromise
    .then(response => storeSuccessfulResponse('./index.html', response))
    .catch(() => undefined);

  const responsePromise = racedNetworkPromise.then(async response => {
    if (response && response.ok) return response;

    const cached = await cachedResponse('./index.html');
    if (cached) return cached;
    if (response) return response;

    return new Response('Offline and no cached app shell is available.', {
      status:503,
      headers:{'Content-Type':'text/plain; charset=utf-8'}
    });
  });

  return { responsePromise, lifetimePromise };
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    const navigation = handleNavigation(e);
    e.waitUntil(navigation.lifetimePromise);
    e.respondWith(navigation.responsePromise);
    return;
  }

  const cachePromise = cachedResponse(e.request);
  const networkPromise = fetchWithFallback(e.request);
  const lifetimePromise = networkPromise
    .then(response => storeSuccessfulResponse(e.request, response))
    .catch(() => undefined);

  // Register the background cache refresh before the event listener returns.
  e.waitUntil(lifetimePromise);
  e.respondWith(
    cachePromise.then(cached => {
      if (cached) return cached;
      return networkPromise.then(response => response || Response.error());
    })
  );
});
