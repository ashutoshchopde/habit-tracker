'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const serviceWorkerSource = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const ORIGIN = 'https://habit.test';

function typedResponse(body, init, type) {
  const response = new Response(body, init);
  Object.defineProperty(response, 'type', { value: type });
  return response;
}

function basicResponse(body, init) {
  return typedResponse(body, init, 'basic');
}

function cacheKey(request) {
  return typeof request === 'string' ? request : request.url;
}

function createHarness({
  fetchImpl = async () => Response.error(),
  cacheOpenError = null,
  cacheMatchError = null,
  cachePutError = null
} = {}) {
  const listeners = new Map();
  const entries = new Map();
  const fetchCalls = [];
  const putCalls = [];
  const timers = new Map();
  let nextTimerId = 1;

  const cache = {
    async match(request) {
      if (cacheMatchError) throw cacheMatchError;
      const response = entries.get(cacheKey(request));
      return response ? response.clone() : undefined;
    },
    async put(request, response) {
      putCalls.push(cacheKey(request));
      if (cachePutError) throw cachePutError;
      entries.set(cacheKey(request), response.clone());
    },
    async addAll() {}
  };

  const caches = {
    async open() {
      if (cacheOpenError) throw cacheOpenError;
      return cache;
    },
    async keys() {
      return [];
    },
    async delete() {
      return true;
    }
  };

  const self = {
    location: { origin: ORIGIN },
    addEventListener(name, handler) {
      listeners.set(name, handler);
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };

  const fetch = request => {
    fetchCalls.push(request);
    return fetchImpl(request);
  };

  const setTimeout = (callback, delay) => {
    const id = nextTimerId++;
    timers.set(id, { callback, delay, cleared: false });
    return id;
  };

  const clearTimeout = id => {
    const timer = timers.get(id);
    if (timer) timer.cleared = true;
  };

  vm.runInNewContext(serviceWorkerSource, {
    self,
    caches,
    URL,
    Promise,
    Response,
    fetch,
    setTimeout,
    clearTimeout
  });

  function dispatch(request) {
    const waitUntilPromises = [];
    let listenerReturned = false;
    let lateWaitUntil = false;
    let responsePromise;
    let respondWithCalls = 0;
    const event = {
      request,
      waitUntil(promise) {
        if (listenerReturned) lateWaitUntil = true;
        waitUntilPromises.push(promise);
      },
      respondWith(promise) {
        respondWithCalls += 1;
        responsePromise = promise;
      }
    };

    const fetchListener = listeners.get('fetch');
    assert.equal(typeof fetchListener, 'function', 'service worker must register a fetch handler');
    fetchListener(event);
    listenerReturned = true;

    return {
      responsePromise,
      waitUntilPromises,
      get lateWaitUntil() {
        return lateWaitUntil;
      },
      get respondWithCalls() {
        return respondWithCalls;
      }
    };
  }

  return {
    dispatch,
    entries,
    fetchCalls,
    putCalls,
    cache,
    timers,
    seed(request, response) {
      entries.set(cacheKey(request), response.clone());
    },
    fireTimers() {
      for (const timer of timers.values()) {
        if (!timer.cleared) timer.callback();
      }
    }
  };
}

function request(path, mode = 'cors') {
  return {
    method: 'GET',
    url: new URL(path, ORIGIN).href,
    mode
  };
}

async function responseText(promise) {
  const response = await promise;
  assert.ok(response instanceof Response, 'respondWith must resolve to a Response');
  return response.text();
}

test('non-navigation fetch registers its lifetime synchronously and refreshes cache', async () => {
  const req = request('/assets/app.js');
  const harness = createHarness({
    fetchImpl: async () => basicResponse('network asset', { status: 200 })
  });

  const event = harness.dispatch(req);

  assert.equal(event.waitUntilPromises.length, 1, 'register one background cache update');
  assert.equal(event.lateWaitUntil, false, 'waitUntil must be called before the fetch listener returns');
  assert.equal(event.respondWithCalls, 1);
  assert.equal(await responseText(event.responsePromise), 'network asset');
  await Promise.all(event.waitUntilPromises);

  assert.equal(await responseText(Promise.resolve(await harness.cache.match(req))), 'network asset');
  assert.deepEqual(harness.putCalls, [req.url]);
});

test('cache hit is returned immediately while a successful network response refreshes it', async () => {
  const req = request('/assets/app.js');
  const harness = createHarness({
    fetchImpl: async () => basicResponse('fresh asset', { status: 200 })
  });
  harness.seed(req, new Response('cached asset', { status: 200 }));

  const event = harness.dispatch(req);

  assert.equal(event.waitUntilPromises.length, 1);
  assert.equal(event.lateWaitUntil, false);
  assert.equal(await responseText(event.responsePromise), 'cached asset');
  await Promise.all(event.waitUntilPromises);

  assert.equal(await responseText(Promise.resolve(await harness.cache.match(req))), 'fresh asset');
});

test('offline cache miss resolves to a Response.error rather than null', async () => {
  const req = request('/assets/not-cached.js');
  const harness = createHarness({
    fetchImpl: async () => {
      throw new TypeError('network unavailable');
    }
  });

  const event = harness.dispatch(req);

  assert.equal(event.waitUntilPromises.length, 1);
  assert.equal(event.lateWaitUntil, false);
  const response = await event.responsePromise;
  assert.ok(response instanceof Response);
  assert.equal(response.type, 'error');
  assert.equal(response.status, 0);
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length, 0);
});

test('cache write failure does not hide a successful network response', async () => {
  const req = request('/assets/app.js');
  const harness = createHarness({
    fetchImpl: async () => basicResponse('still available', { status: 200 }),
    cachePutError: new Error('simulated cache write failure')
  });

  const event = harness.dispatch(req);

  assert.equal(event.lateWaitUntil, false);
  assert.equal(await responseText(event.responsePromise), 'still available');
  await Promise.all(event.waitUntilPromises);
});

test('same-origin fetch does not cache a non-basic redirected response', async () => {
  const req = request('/assets/redirected.js');
  const harness = createHarness({
    fetchImpl: async () => typedResponse('redirected response', { status: 200 }, 'cors')
  });

  const event = harness.dispatch(req);

  assert.equal(await responseText(event.responsePromise), 'redirected response');
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length, 0);
  assert.equal(await harness.cache.match(req), undefined);
});

test('non-success network responses are returned but never cached', async () => {
  const req = request('/assets/missing.js');
  const harness = createHarness({
    fetchImpl: async () => basicResponse('not found', { status: 404 })
  });

  const event = harness.dispatch(req);

  assert.equal((await event.responsePromise).status, 404);
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length, 0);
  assert.equal(await harness.cache.match(req), undefined);
});

test('cache lookup failure falls back to the network response', async () => {
  const req = request('/assets/app.js');
  const harness = createHarness({
    fetchImpl: async () => basicResponse('network fallback', { status: 200 }),
    cacheOpenError: new Error('simulated cache open failure')
  });

  const event = harness.dispatch(req);

  assert.equal(event.lateWaitUntil, false);
  assert.equal(await responseText(event.responsePromise), 'network fallback');
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.fetchCalls.length, 1);
});

test('navigation registers its cache lifetime synchronously and caches a winning response', async () => {
  const req = request('/', 'navigate');
  const harness = createHarness({
    fetchImpl: async () => basicResponse('online app shell', { status: 200 })
  });

  const event = harness.dispatch(req);

  assert.equal(event.waitUntilPromises.length, 1);
  assert.equal(event.lateWaitUntil, false, 'navigation must not register waitUntil after awaiting the race');
  assert.equal(event.respondWithCalls, 1);
  assert.equal(await responseText(event.responsePromise), 'online app shell');
  await Promise.all(event.waitUntilPromises);

  assert.equal(await responseText(Promise.resolve(await harness.cache.match('./index.html'))), 'online app shell');
  assert.deepEqual(harness.putCalls, ['./index.html']);
});

test('navigation timeout falls back to the cached app shell', async () => {
  const req = request('/', 'navigate');
  const harness = createHarness({
    fetchImpl: () => new Promise(() => {})
  });
  harness.seed('./index.html', new Response('cached app shell', { status: 200 }));

  const event = harness.dispatch(req);
  assert.equal(event.waitUntilPromises.length, 1);
  assert.equal(event.lateWaitUntil, false);
  assert.equal([...harness.timers.values()][0].delay, 1800);

  harness.fireTimers();
  assert.equal(await responseText(event.responsePromise), 'cached app shell');
  await Promise.all(event.waitUntilPromises);
});

test('navigation timeout without a cached shell returns an explicit 503 Response', async () => {
  const req = request('/', 'navigate');
  const harness = createHarness({
    fetchImpl: () => new Promise(() => {})
  });

  const event = harness.dispatch(req);
  assert.equal(event.lateWaitUntil, false);
  harness.fireTimers();

  const response = await event.responsePromise;
  assert.ok(response instanceof Response);
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Offline and no cached app shell/);
  await Promise.all(event.waitUntilPromises);
});

test('non-GET and cross-origin requests are not intercepted', () => {
  const harness = createHarness();
  const post = { method: 'POST', url: new URL('/api', ORIGIN).href, mode: 'cors' };
  const crossOrigin = { method: 'GET', url: 'https://cdn.example.test/app.js', mode: 'cors' };

  const postEvent = harness.dispatch(post);
  const crossOriginEvent = harness.dispatch(crossOrigin);

  assert.equal(postEvent.respondWithCalls, 0);
  assert.equal(postEvent.waitUntilPromises.length, 0);
  assert.equal(crossOriginEvent.respondWithCalls, 0);
  assert.equal(crossOriginEvent.waitUntilPromises.length, 0);
  assert.equal(harness.fetchCalls.length, 0);
});

test('non-navigation cache keys normalize away query strings and evict oldest non-precache entries past the cap', async () => {
  const reqWithQuery = request('/assets/app.js?v=123');
  const expectedKey = new URL('/assets/app.js', ORIGIN).href;
  const deleted = [];
  const harness = createHarness({
    fetchImpl: async () => basicResponse('normalized asset', { status: 200 })
  });
  harness.cache.keys = async () => Array.from(harness.entries.keys());
  harness.cache.delete = async key => {
    deleted.push(key);
    return harness.entries.delete(key);
  };
  for (let i = 0; i < 120; i++){
    harness.seed(`https://habit.test/dynamic-${i}.js`, new Response('old', { status: 200 }));
  }

  const event = harness.dispatch(reqWithQuery);
  assert.equal(await responseText(event.responsePromise), 'normalized asset');
  await Promise.all(event.waitUntilPromises);

  assert.deepEqual(harness.putCalls, [expectedKey]);
  assert.equal(harness.entries.size, 120);
  assert.deepEqual(deleted, ['https://habit.test/dynamic-0.js']);
});
