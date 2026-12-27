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

function typedContentResponse(body, contentType, init = {}, type = 'basic') {
  const headers = new Headers(init.headers || {});
  headers.set('Content-Type', contentType);
  return typedResponse(body, {...init, headers}, type);
}

function javascriptResponse(body, init = {}, type = 'basic') {
  return typedContentResponse(body, 'text/javascript; charset=utf-8', init, type);
}

function jsonResponse(body, init = {}) {
  return typedContentResponse(body, 'application/json; charset=utf-8', init);
}

function appShellResponse(body = '<!doctype html><html><body><div id="app"><main id="view"></main></div></body></html>', init = {}) {
  return typedContentResponse(body, 'text/html; charset=utf-8', init);
}

function cacheKey(request) {
  return typeof request === 'string' ? request : request.url;
}

class MockMessageChannel {
  constructor() {
    const channel = this;
    this.port1 = {onmessage:null,onmessageerror:null,close(){}};
    this.port2 = {
      postMessage(data) {
        queueMicrotask(() => channel.port1.onmessage?.({data}));
      },
      close(){}
    };
  }
}

function createHarness({
  fetchImpl = async () => Response.error(),
  cacheOpenError = null,
  cacheMatchError = null,
  cachePutError = null,
  scope = ORIGIN + '/',
  assets = [],
  clients = [],
  cacheNames = []
} = {}) {
  const listeners = new Map();
  const entries = new Map();
  const fetchCalls = [];
  const putCalls = [];
  const timers = new Map();
  const clientMessages = [];
  const deletedCaches = [];
  let nextTimerId = 1;
  let skipWaitingCalls = 0;
  let claimCalls = 0;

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

  const configuredClients = clients.map(client => ({
    ...client,
    postMessage(message, ports) {
      clientMessages.push({url:client.url,message});
      if (typeof client.postMessage === 'function') client.postMessage(message,ports);
    }
  }));

  const caches = {
    async open() {
      if (cacheOpenError) throw cacheOpenError;
      return cache;
    },
    async keys() { return cacheNames.slice(); },
    async delete(name) { deletedCaches.push(name); return true; }
  };

  const self = {
    location: { origin: ORIGIN },
    registration: { scope },
    addEventListener(name, handler) { listeners.set(name, handler); },
    skipWaiting: async () => { skipWaitingCalls += 1; },
    clients: {
      matchAll: async () => configuredClients,
      claim: async () => { claimCalls += 1; }
    }
  };

  const fetch = request => {
    fetchCalls.push(request);
    return fetchImpl(request);
  };

  const setTimeout = (callback, delay) => {
    const id = nextTimerId++;
    timers.set(id, {callback,delay,cleared:false});
    return id;
  };
  const clearTimeout = id => {
    const timer = timers.get(id);
    if (timer) timer.cleared = true;
  };

  const source = serviceWorkerSource.replace('const ASSETS = [];',
    'const ASSETS = ' + JSON.stringify(assets) + ';');
  vm.runInNewContext(source, {
    self,caches,URL,Request,Promise,Response,MessageChannel:MockMessageChannel,
    fetch,setTimeout,clearTimeout
  });

  function dispatchLifecycle(name) {
    const waitUntilPromises = [];
    const handler = listeners.get(name);
    assert.equal(typeof handler,'function','service worker must register a '+name+' handler');
    handler({waitUntil(promise){waitUntilPromises.push(promise);}});
    return Promise.all(waitUntilPromises);
  }

  function dispatchMessage(data) {
    const waitUntilPromises = [];
    const handler = listeners.get('message');
    assert.equal(typeof handler,'function','service worker must register a message handler');
    handler({data,source:{url:scope},waitUntil(promise){waitUntilPromises.push(Promise.resolve(promise));}});
    return Promise.all(waitUntilPromises);
  }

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
    assert.equal(typeof fetchListener,'function','service worker must register a fetch handler');
    fetchListener(event);
    listenerReturned = true;
    return {
      responsePromise,waitUntilPromises,
      get lateWaitUntil(){return lateWaitUntil;},
      get respondWithCalls(){return respondWithCalls;}
    };
  }

  return {
    dispatch,dispatchLifecycle,dispatchMessage,entries,fetchCalls,putCalls,clientMessages,deletedCaches,cache,timers,
    get skipWaitingCalls(){return skipWaitingCalls;},
    get claimCalls(){return claimCalls;},
    seed(request,response){entries.set(cacheKey(request),response.clone());},
    fireTimers(){for(const timer of timers.values()) if(!timer.cleared) timer.callback();}
  };
}

function request(path, mode = 'cors') {
  return {method:'GET',url:new URL(path,ORIGIN).href,mode};
}

async function responseText(promise) {
  const response = await promise;
  assert.ok(response instanceof Response,'respondWith must resolve to a Response');
  return response.text();
}

test('non-navigation fetch caches a validated same-origin JavaScript response', async () => {
  const req=request('/assets/app.js');
  const harness=createHarness({fetchImpl:async()=>javascriptResponse('network asset',{status:200})});
  const event=harness.dispatch(req);
  assert.equal(event.waitUntilPromises.length,1);
  assert.equal(event.lateWaitUntil,false);
  assert.equal(event.respondWithCalls,1);
  assert.equal(await responseText(event.responsePromise),'network asset');
  await Promise.all(event.waitUntilPromises);
  assert.equal(await responseText(Promise.resolve(await harness.cache.match(req))),'network asset');
  assert.deepEqual(harness.putCalls,[req.url]);
});

test('cache hits never revalidate a newer app version into the active worker cache', async () => {
  const req=request('/assets/app.js');
  const harness=createHarness({fetchImpl:async()=>javascriptResponse('new version',{status:200})});
  harness.seed(req,javascriptResponse('active version',{status:200}));
  const event=harness.dispatch(req);
  assert.equal(await responseText(event.responsePromise),'active version');
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.fetchCalls.length,0);
  assert.equal(await responseText(Promise.resolve(await harness.cache.match(req))),'active version');
});

test('offline cache miss resolves to Response.error rather than null', async () => {
  const req=request('/assets/not-cached.js');
  const harness=createHarness({fetchImpl:async()=>{throw new TypeError('network unavailable');}});
  const event=harness.dispatch(req);
  const response=await event.responsePromise;
  assert.ok(response instanceof Response);
  assert.equal(response.type,'error');
  assert.equal(response.status,0);
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length,0);
});

test('cache write failure does not hide a successful network response', async () => {
  const req=request('/assets/app.js');
  const harness=createHarness({
    fetchImpl:async()=>javascriptResponse('still available',{status:200}),
    cachePutError:new Error('simulated cache write failure')
  });
  const event=harness.dispatch(req);
  assert.equal(event.lateWaitUntil,false);
  assert.equal(await responseText(event.responsePromise),'still available');
  await Promise.all(event.waitUntilPromises);
});

test('non-basic redirected responses are returned but never cached', async () => {
  const req=request('/assets/redirected.js');
  const harness=createHarness({fetchImpl:async()=>javascriptResponse('redirected response',{status:200},'cors')});
  const event=harness.dispatch(req);
  assert.equal(await responseText(event.responsePromise),'redirected response');
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length,0);
  assert.equal(await harness.cache.match(req),undefined);
});

test('non-success network responses are returned but never cached', async () => {
  const req=request('/assets/missing.js');
  const harness=createHarness({fetchImpl:async()=>javascriptResponse('not found',{status:404})});
  const event=harness.dispatch(req);
  assert.equal((await event.responsePromise).status,404);
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length,0);
  assert.equal(await harness.cache.match(req),undefined);
});

test('Cache-Control no-store and unexpected MIME types are never cached', async () => {
  const req=request('/assets/app.js');
  const noStore=createHarness({fetchImpl:async()=>javascriptResponse('private response',{
    status:200,headers:{'Cache-Control':'private, no-store'}
  })});
  const noStoreEvent=noStore.dispatch(req);
  await noStoreEvent.responsePromise;
  await Promise.all(noStoreEvent.waitUntilPromises);
  assert.equal(noStore.putCalls.length,0);

  const wrongType=createHarness({fetchImpl:async()=>typedContentResponse('<html>proxy error</html>','text/html; charset=utf-8',{status:200})});
  const wrongTypeEvent=wrongType.dispatch(req);
  await wrongTypeEvent.responsePromise;
  await Promise.all(wrongTypeEvent.waitUntilPromises);
  assert.equal(wrongType.putCalls.length,0);
});

test('cache lookup failure falls back to the network response', async () => {
  const req=request('/assets/app.js');
  const harness=createHarness({
    fetchImpl:async()=>javascriptResponse('network fallback',{status:200}),
    cacheOpenError:new Error('simulated cache open failure')
  });
  const event=harness.dispatch(req);
  assert.equal(event.lateWaitUntil,false);
  assert.equal(await responseText(event.responsePromise),'network fallback');
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.fetchCalls.length,1);
});

test('navigation caches only a validated app shell on a cache miss', async () => {
  const req=request('/','navigate');
  const shell='<!doctype html><html><body><div id="app"><main id="view">online app shell</main></div></body></html>';
  const harness=createHarness({fetchImpl:async()=>appShellResponse(shell)});
  const event=harness.dispatch(req);
  assert.equal(event.waitUntilPromises.length,1);
  assert.equal(event.lateWaitUntil,false);
  assert.equal(event.respondWithCalls,1);
  assert.equal(await responseText(event.responsePromise),shell);
  await Promise.all(event.waitUntilPromises);
  assert.equal(await responseText(Promise.resolve(await harness.cache.match('./index.html'))),shell);
  assert.deepEqual(harness.putCalls,['./index.html']);
});

test('cached navigation returns its worker version without network revalidation', async () => {
  const req=request('/','navigate');
  const harness=createHarness({fetchImpl:()=>{throw new Error('must not revalidate');}});
  harness.seed('./index.html',appShellResponse());
  const event=harness.dispatch(req);
  assert.equal(event.waitUntilPromises.length,1);
  assert.match(await responseText(event.responsePromise),/id="app"/);
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.fetchCalls.length,0);
  assert.equal(harness.timers.size,0);
});

test('200 HTML soft-404 navigation responses are rejected instead of poisoning the app shell', async () => {
  const req=request('/','navigate');
  const harness=createHarness({fetchImpl:async()=>appShellResponse('<!doctype html><html><body><h1>Page not found</h1></body></html>')});
  const event=harness.dispatch(req);
  const response=await event.responsePromise;
  assert.equal(response.status,503);
  assert.match(await response.text(),/no trusted app shell/);
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.putCalls.length,0);
  assert.equal(await harness.cache.match('./index.html'),undefined);
});

test('navigation timeout without a trusted cached shell returns an explicit 503 Response', async () => {
  const req=request('/','navigate');
  const harness=createHarness({fetchImpl:()=>new Promise(()=>{})});
  const event=harness.dispatch(req);
  assert.equal(event.lateWaitUntil,false);
  while(harness.timers.size===0) await new Promise(resolve=>setImmediate(resolve));
  harness.fireTimers();
  const response=await event.responsePromise;
  assert.ok(response instanceof Response);
  assert.equal(response.status,503);
  assert.match(await response.text(),/Offline and no trusted app shell/);
  await Promise.all(event.waitUntilPromises);
});

test('non-GET and cross-origin requests are not intercepted', () => {
  const harness=createHarness();
  const post={method:'POST',url:new URL('/api',ORIGIN).href,mode:'cors'};
  const crossOrigin={method:'GET',url:'https://cdn.example.test/app.js',mode:'cors'};
  const postEvent=harness.dispatch(post);
  const crossOriginEvent=harness.dispatch(crossOrigin);
  assert.equal(postEvent.respondWithCalls,0);
  assert.equal(postEvent.waitUntilPromises.length,0);
  assert.equal(crossOriginEvent.respondWithCalls,0);
  assert.equal(crossOriginEvent.waitUntilPromises.length,0);
  assert.equal(harness.fetchCalls.length,0);
});

test('service worker leaves same-origin requests outside its registration scope untouched', () => {
  const harness=createHarness({scope:ORIGIN+'/habit-tracker/'});
  const outside=request('/other-app/index.html','navigate');
  const event=harness.dispatch(outside);
  assert.equal(event.respondWithCalls,0);
  assert.equal(event.waitUntilPromises.length,0);
  assert.equal(harness.fetchCalls.length,0);
});

test('cache trimming protects precache assets relative to the GitHub Pages scope', async () => {
  const scope='https://habit.test/habit-tracker/';
  const req=request('/habit-tracker/runtime/state.json?v=123');
  const expectedKey=new URL('/habit-tracker/runtime/state.json',ORIGIN).href;
  const protectedKeys=['./','./index.html','./assets/app.js'].map(asset=>new URL(asset,scope).href);
  const deleted=[];
  const harness=createHarness({
    scope,assets:['./','./index.html','./assets/app.js'],
    fetchImpl:async()=>jsonResponse('{"ok":true}',{status:200})
  });
  harness.cache.keys=async()=>Array.from(harness.entries.keys());
  harness.cache.delete=async key=>{deleted.push(key);return harness.entries.delete(key);};
  for(const key of protectedKeys) harness.seed(key,new Response('precache'));
  for(let i=0;i<117;i++) harness.seed(new URL('runtime/dynamic-'+i+'.json',scope).href,new Response('old'));
  const event=harness.dispatch(req);
  assert.equal(await responseText(event.responsePromise),'{"ok":true}');
  await Promise.all(event.waitUntilPromises);
  assert.deepEqual(harness.putCalls,[expectedKey]);
  assert.equal(harness.entries.size,120);
  assert.deepEqual(deleted,[new URL('runtime/dynamic-0.json',scope).href]);
  for(const key of protectedKeys) assert.ok(harness.entries.has(key),'precache asset must remain protected: '+key);
});

test('activation removes only cache names generated by Habit Tracker and preserves other origin caches', async () => {
  const previousBuild='habit-tracker-v6.9.0-0123456789ab';
  const knownLegacyBuild='habit-tracker-legacy-v1';
  const similarlyPrefixed='habit-tracker-widget-cache';
  const unrelated='another-app-cache';
  const harness=createHarness({cacheNames:[previousBuild,knownLegacyBuild,similarlyPrefixed,unrelated]});
  await harness.dispatchLifecycle('activate');
  assert.deepEqual(harness.deletedCaches,[previousBuild,knownLegacyBuild],
    'only generated versioned caches and the one explicitly retained legacy name may be removed');
});

test('install activates only after the versioned app shell has been cached', async () => {
  const shell=appShellResponse();
  const harness=createHarness({
    assets:['./index.html'],
    fetchImpl:async()=>shell
  });
  await harness.dispatchLifecycle('install');
  assert.equal(harness.skipWaitingCalls,1,'a completely precached worker should activate to coordinate all tabs');
  assert.deepEqual(harness.putCalls,[new URL('./index.html',ORIGIN).href]);
  assert.ok(harness.entries.has(new URL('./index.html',ORIGIN).href),
    'the validated shell must be stored before the worker activates');
});

test('install precaches the same-origin Scriptable package before activation', async () => {
  const asset='./downloads/InstallWidgets.scriptable';
  const scope=ORIGIN+'/habit-tracker/';
  const packageBody='{"name":"InstallWidgets","script":"await main();"}';
  const packageUrl=new URL(asset,scope).href;

  for(const contentType of ['application/octet-stream','text/plain']){
    const harness=createHarness({
      scope,
      assets:[asset],
      fetchImpl:async request=>{
        assert.equal(request.url,packageUrl);
        return typedContentResponse(packageBody,contentType+'; charset=utf-8',{status:200});
      }
    });

    await harness.dispatchLifecycle('install');

    assert.equal(harness.skipWaitingCalls,1,
      'the worker must not activate until the Scriptable package has been validated and cached');
    assert.deepEqual(harness.putCalls,[packageUrl]);
    assert.equal(await responseText(Promise.resolve(await harness.cache.match(packageUrl))),packageBody);
  }
});

test('navigation to a precached Scriptable download returns the package instead of the app shell', async () => {
  const scope=ORIGIN+'/habit-tracker/';
  const asset='./downloads/InstallWidgets.scriptable';
  const packageUrl=new URL(asset,scope).href;
  const packageBody='{"name":"InstallWidgets","script":"await main();"}';
  const harness=createHarness({
    scope,
    assets:[asset],
    fetchImpl:async()=>{throw new Error('a precached download must not need the network');}
  });
  harness.seed(packageUrl,
    typedContentResponse(packageBody,'application/octet-stream; charset=utf-8',{status:200}));

  const event=harness.dispatch(request('/habit-tracker/downloads/InstallWidgets.scriptable','navigate'));

  assert.equal(event.respondWithCalls,1);
  assert.equal(await responseText(event.responsePromise),packageBody,
    'a download navigation must receive the cached package, not index.html');
  await Promise.all(event.waitUntilPromises);
  assert.equal(harness.fetchCalls.length,0);
});

test('HTML document navigations retain the offline app-shell timeout', async () => {
  const req=request('/habit-tracker/index.html','navigate');
  const harness=createHarness({
    scope:ORIGIN+'/habit-tracker/',
    fetchImpl:()=>new Promise(()=>{})
  });
  const event=harness.dispatch(req);

  assert.equal(event.waitUntilPromises.length,1);
  while(harness.timers.size===0) await new Promise(resolve=>setImmediate(resolve));
  harness.fireTimers();
  const response=await event.responsePromise;
  assert.equal(response.status,503,
    'HTML navigations must use the app-shell fallback instead of unbounded asset fetching');
  await Promise.all(event.waitUntilPromises);
});
