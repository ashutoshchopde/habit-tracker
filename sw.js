const CACHE = 'habit-tracker-source';
const NAVIGATION_TIMEOUT_MS = 1800;
const ASSETS = [];

// Cache Storage is shared by every app on an origin. Only Habit Tracker caches
// are managed here, and each production build receives a unique cache name.
const CACHE_PREFIX = 'habit-tracker-';
const MAX_CACHE_ENTRIES = 120;

const EXPECTED_CONTENT_TYPES = Object.freeze({
  html:['text/html'],
  htm:['text/html'],
  js:['text/javascript','application/javascript','application/ecmascript','text/ecmascript'],
  mjs:['text/javascript','application/javascript','application/ecmascript','text/ecmascript'],
  css:['text/css'],
  json:['application/json'],
  webmanifest:['application/manifest+json','application/json'],
  svg:['image/svg+xml'],
  png:['image/png'],
  jpg:['image/jpeg'],
  jpeg:['image/jpeg'],
  webp:['image/webp'],
  gif:['image/gif'],
  avif:['image/avif'],
  bmp:['image/bmp'],
  ico:['image/x-icon','image/vnd.microsoft.icon'],
  woff:['font/woff','application/font-woff'],
  woff2:['font/woff2','font/woff'],
  ttf:['font/ttf','application/x-font-ttf'],
  otf:['font/otf','application/x-font-opentype'],
  txt:['text/plain'],
  xml:['application/xml','text/xml']
});

self.addEventListener('install', event => {
  if (ASSETS.length === 0 && typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn('[Habit Tracker SW] ASSETS precache list is empty. Run "npm run build" before deploying so offline app-shell caching is populated.');
  }

  // Populate this build's isolated cache before installation can complete.
  // Reject soft-404s, captive portals, unexpected MIME types, and no-store
  // responses rather than making them part of the offline app shell.
  event.waitUntil(
    caches.open(CACHE).then(async cache => {
      await Promise.all(ASSETS.map(async asset => {
        const request = new Request(new URL(asset, self.registration.scope).href, {cache:'reload'});
        const response = await fetch(request);
        const valid = asset === './' || asset === './index.html'
          ? await isValidAppShellResponse(response)
          : isBasicSuccessfulResponse(request, response);
        if (!valid) {
          throw new Error('[Habit Tracker SW] Refusing to precache an unexpected response for ' + asset);
        }
        await cache.put(request, response);
      }));
    })
  );
});

// A newly installed worker remains waiting until a user accepts the update.
// This is deliberately a message-driven skipWaiting: an update must not take
// control of existing pages merely because its installation finished.
self.addEventListener('message', event => {
  if (!event || !event.data || event.data.type !== 'SKIP_WAITING') return;
  const scope = new URL(self.registration.scope);
  const sourceUrl = event.source && event.source.url;
  if (!sourceUrl) return;
  let source;
  try { source = new URL(sourceUrl); }
  catch (_error) { return; }
  if (source.origin !== scope.origin || !source.pathname.startsWith(scope.pathname)) return;
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    // Claim pages first; controllerchange makes the app reload against this
    // worker's already-populated versioned cache. Old cache cleanup follows.
    self.clients.claim()
      .then(() => caches.keys())
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map(key => caches.delete(key))
      ))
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

function requestUrl(request) {
  return new URL(typeof request === 'string' ? request : request.url, self.registration.scope);
}

function expectedContentTypes(request) {
  let url;
  try { url = requestUrl(request); }
  catch (_error) { return null; }
  const extension = url.pathname.toLowerCase().match(/\.([a-z0-9]+)$/);
  return extension && Object.prototype.hasOwnProperty.call(EXPECTED_CONTENT_TYPES, extension[1])
    ? EXPECTED_CONTENT_TYPES[extension[1]] : null;
}

function isNoStoreResponse(response) {
  const cacheControl = response.headers && response.headers.get('cache-control');
  if (!cacheControl) return false;
  return cacheControl.split(',').some(directive =>
    directive.trim().split('=', 1)[0].trim().toLowerCase() === 'no-store'
  );
}

function isBasicSuccessfulResponse(request, response) {
  if (!response || response.redirected || response.status !== 200 || !response.ok || response.type !== 'basic' ||
      !response.headers || isNoStoreResponse(response)) return false;

  let requested;
  let scope;
  try {
    requested = requestUrl(request);
    scope = new URL(self.registration.scope);
  } catch (_error) {
    return false;
  }
  if (requested.origin !== scope.origin || !requested.pathname.startsWith(scope.pathname)) return false;

  const expected = expectedContentTypes(request);
  const actual = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!expected || !expected.includes(actual)) return false;

  if (response.url) {
    try {
      const finalUrl = new URL(response.url);
      if (finalUrl.origin !== scope.origin || !finalUrl.pathname.startsWith(scope.pathname)) return false;
    } catch (_error) {
      return false;
    }
  }
  return true;
}

async function isValidAppShellResponse(response) {
  if (!isBasicSuccessfulResponse('./index.html', response)) return false;
  try {
    const body = await response.clone().text();
    return /<div\s+id=["']app["']\s*>/i.test(body) &&
      /<main\s+id=["']view["']\s*>/i.test(body);
  } catch (_error) {
    return false;
  }
}

function storeSuccessfulResponse(request, response) {
  let documentRequest = false;
  try {
    const url = requestUrl(request);
    const scope = new URL(self.registration.scope);
    documentRequest = url.pathname.toLowerCase().endsWith('.html') || url.pathname === scope.pathname;
  } catch (_error) {
    return Promise.resolve();
  }

  const validResponse = documentRequest
    ? isValidAppShellResponse(response)
    : Promise.resolve(isBasicSuccessfulResponse(request, response));

  return Promise.resolve(validResponse).then(valid => {
    if (!valid) return undefined;
    const cacheableResponse = response.clone();
    const key = normalizeCacheKey(request);
    return caches.open(CACHE)
      .then(cache => cache.put(key, cacheableResponse).then(() => trimCache(cache)));
  });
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
        return new URL(asset, self.registration.scope).href;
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

function handleNavigation(event) {
  const responsePromise = cachedResponse('./index.html').then(async cached => {
    // Never let a running app session replace its versioned shell with HTML
    // from a newer deployment, proxy, captive portal, or soft-404 response.
    if (cached) return cached;

    let timeoutId = null;
    const timeoutPromise = new Promise(resolve => {
      timeoutId = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS);
    });
    const response = await Promise.race([fetchWithFallback(event.request), timeoutPromise]);
    if (timeoutId !== null) clearTimeout(timeoutId);

    if (await isValidAppShellResponse(response)) {
      try { await storeSuccessfulResponse('./index.html', response); }
      catch (_error) { /* A cache failure must not hide a valid network document. */ }
      return response;
    }

    return new Response('Offline and no trusted app shell is available.', {
      status:503,
      headers:{'Content-Type':'text/plain; charset=utf-8'}
    });
  });

  return {
    responsePromise,
    lifetimePromise:responsePromise.then(() => undefined).catch(() => undefined)
  };
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    const navigation = handleNavigation(event);
    event.waitUntil(navigation.lifetimePromise);
    event.respondWith(navigation.responsePromise);
    return;
  }

  // Cache-first is intentional. An active v1 worker must never refresh its
  // app cache with v2 JavaScript/CSS while v1 pages are still running.
  const responsePromise = cachedResponse(event.request).then(async cached => {
    if (cached) return cached;
    const response = await fetchWithFallback(event.request);
    if (!response) return Response.error();
    try { await storeSuccessfulResponse(event.request, response); }
    catch (_error) { /* Keep a valid network response usable if caching fails. */ }
    return response;
  });

  event.waitUntil(responsePromise.then(() => undefined).catch(() => undefined));
  event.respondWith(responsePromise);
});
