'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { discoverAssets } = require('./build-pwa.cjs');

const ROOT = path.resolve(__dirname, '..');
const SITE_ROOT = path.join(ROOT, '_site');
const {validateDeployedUrl,resolveStaticFile}=require('./deployed-pwa-helpers.cjs');
const DEPLOYED_URL=validateDeployedUrl(process.env.HABIT_TRACKER_URL||'');

// Derive the complete transitive module graph from the same asset discovery
// routine used by the PWA builder. The explicit list guards critical entrypoints.
const EXPECTED_MODULES = [...new Set(
  discoverAssets(ROOT).filter(asset => asset === './app-entry.js' || asset === './src/app.js' || asset.endsWith('.mjs'))
)].sort();
const REQUIRED_MODULES = [
  './app-entry.js',
  './src/app.js',
  './src/models/calendar-history-model.mjs',
  './src/models/habit-form-model.mjs',
  './src/models/settings-model.mjs',
  './src/models/stats-model.mjs',
  './src/models/today-model.mjs',
  './src/models/todo-model.mjs',
  './src/stores/activity-store.mjs',
  './src/stores/backup-store.mjs',
  './src/stores/goal-store.mjs',
  './src/stores/storage.mjs',
  './src/stores/todo-store.mjs',
  './src/utils/backup-crypto.mjs',
  './src/utils/backup-inspector.mjs',
  './src/utils/local-diagnostics.mjs',
  './src/utils/date-key.mjs',
  './src/utils/forgiving-analytics.mjs',
  './src/utils/modal-lifecycle.mjs',
  './src/utils/view-scroll-lifecycle.mjs',
  './src/data/packs.mjs',
  './release-version.mjs',
  './src/controllers/todo-controller.mjs',
  './src/controllers/backup-controller.mjs',
  './src/controllers/habit-detail-controller.mjs'
];
for(const modulePath of REQUIRED_MODULES){
  assert.ok(EXPECTED_MODULES.includes(modulePath),
    'the PWA module graph must contain required runtime module '+modulePath);
}
const FORBIDDEN_GLOBALS = [
  'HabitStorage',
  'HabitStorageFactory',
  'HabitBackupCrypto',
  'HabitBackupStore',
  'HabitBackupInspector',
  'HabitDiagnostics',
  'HabitTrackerBuild',
  'TodoController',
  'HabitBackupController',
  'HabitDetailController'
];
const MIME_TYPES = {
  '.css':'text/css; charset=utf-8',
  '.gif':'image/gif',
  '.html':'text/html; charset=utf-8',
  '.ico':'image/x-icon',
  '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8',
  '.png':'image/png',
  '.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json',
  '.webp':'image/webp'
};


function createStaticServer(){
  const realSiteRoot=fs.realpathSync(SITE_ROOT);
  let serveUpdatedWorker = false;
  const server = http.createServer((request,response)=>{
    let pathname;
    try{
      pathname = decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    }catch(_error){
      response.writeHead(400).end('Bad request');
      return;
    }
    if(pathname === '/') pathname = '/index.html';
    let realFile;
    try{
      realFile=resolveStaticFile(realSiteRoot,pathname);
    }catch(error){
      const status=error.code==='ERR_STATIC_PATH'?400:
        error.code==='ERR_STATIC_ESCAPE'?403:404;
      response.writeHead(status).end(status===403?'Forbidden':status===400?'Bad request':'Not found');
      return;
    }
    let body = fs.readFileSync(realFile);
    if(path.basename(realFile)==='sw.js' && serveUpdatedWorker){
      body = Buffer.concat([body,Buffer.from('\n// deployed-pwa-acceptance-update-v2\n')]);
    }
    const headers = {
      'Content-Type':MIME_TYPES[path.extname(realFile).toLowerCase()] || 'application/octet-stream',
      'X-Content-Type-Options':'nosniff',
      'Cache-Control':path.basename(realFile)==='sw.js' ? 'no-cache' : 'public, max-age=0, must-revalidate'
    };
    response.writeHead(200,headers).end(body);
  });
  return {
    server,
    enableWorkerUpdate(){ serveUpdatedWorker = true; }
  };
}

async function waitForDeployedSite(url){
  let lastError = null;
  for(let attempt=0;attempt<24;attempt++){
    try{
      const response = await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
      if(response.ok && /text\/html/i.test(response.headers.get('content-type') || '')) return;
      lastError = new Error('GitHub Pages returned HTTP '+response.status);
    }catch(error){
      lastError = error;
    }
    await new Promise(resolve=>setTimeout(resolve,5000));
  }
  throw new Error('The deployed Pages site did not become ready: '+(lastError && lastError.message));
}

async function waitForReady(page){
  await page.waitForFunction(
    ()=>window.HabitAppReady && typeof window.HabitAppReady.then==='function',
    null,{timeout:20000}
  );
  await page.evaluate(()=>window.HabitAppReady);
  await page.getByRole('heading',{name:'Today'}).waitFor({timeout:20000});
}
async function ensureServiceWorkerControlsPage(page,pageErrors){
  const supported=await page.evaluate(()=>'serviceWorker' in navigator);
  assert.equal(supported,true,
    'The deployed browser must support Service Workers');

  // Keep registration polling and snapshot creation inside one browser
  // evaluation. This avoids passing a transient ServiceWorkerRegistration
  // snapshot through a Playwright JSHandle, where remote object serialization
  // can lose nested state between the wait and the Node-side assertion.
  let registration;
  try{
    registration=await page.evaluate(async()=>{
      const deadline=Date.now()+60000;
      let current=null;
      while(Date.now()<deadline){
        current=await navigator.serviceWorker.getRegistration();
        if(current && current.active && current.active.state==='activated'){
          return {
            supported:true,
            scope:current.scope,
            activeState:current.active.state,
            waiting:Boolean(current.waiting),
            installing:Boolean(current.installing),
            controlled:Boolean(navigator.serviceWorker.controller)
          };
        }
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      current=await navigator.serviceWorker.getRegistration();
      return {
        supported:true,
        scope:current && current.scope,
        activeState:current && current.active && current.active.state,
        waiting:Boolean(current && current.waiting),
        installing:Boolean(current && current.installing),
        controlled:Boolean(navigator.serviceWorker.controller),
        timedOut:true
      };
    });
  }catch(error){
    const finalState=await page.evaluate(async()=>{
      const current=await navigator.serviceWorker.getRegistration();
      return {
        scope:current && current.scope,
        activeState:current && current.active && current.active.state,
        waiting:Boolean(current && current.waiting),
        installing:Boolean(current && current.installing),
        controlled:Boolean(navigator.serviceWorker.controller)
      };
    });
    throw new Error('The deployed Service Worker state could not be inspected: '+
      JSON.stringify({finalState,pageErrors})+'; '+error.message);
  }
  assert.equal(registration.activeState,'activated',
    'The deployed Service Worker must be activated before the app is tested; state='+
    JSON.stringify({registration,pageErrors}));

  let reloadedForControl=false;
  // The navigation that starts a first-time registration is not guaranteed
  // to be controlled. Once an active worker is ready, reload and require the
  // resulting page to be controlled before offline checks proceed.
  if(!registration.controlled){
    await page.reload({waitUntil:'networkidle',timeout:30000});
    await waitForReady(page);
    reloadedForControl=true;
  }

  try{
    await page.waitForFunction(
      ()=>navigator.serviceWorker.controller !== null,
      null,{timeout:30000}
    );
  }catch(error){
    const finalState=await page.evaluate(async()=>{
      const current=await navigator.serviceWorker.getRegistration();
      return {
        supported:'serviceWorker' in navigator,
        scope:current && current.scope,
        activeState:current && current.active && current.active.state,
        waiting:Boolean(current && current.waiting),
        installing:Boolean(current && current.installing),
        controlled:Boolean(navigator.serviceWorker.controller)
      };
    });
    throw new Error('The active Service Worker did not claim the deployed app page: '+
      JSON.stringify({registration,finalState,pageErrors,reloadedForControl})+'; '+error.message);
  }

  return {registration,reloadedForControl};
}

async function inspectProductionRuntime(page){
  return page.evaluate(async forbiddenGlobals=>{
    const registration = await navigator.serviceWorker.ready;
    const cacheNames = await caches.keys();
    const cacheEntries = [];
    for(const cacheName of cacheNames){
      if(!cacheName.startsWith('habit-tracker-')) continue;
      const cache = await caches.open(cacheName);
      const requests = await cache.keys();
      for(const request of requests) cacheEntries.push(new URL(request.url).pathname);
    }
    const scripts = [...document.scripts].map(script=>({
      src:new URL(script.src,location.href).pathname,
      type:script.type || 'classic'
    }));
    const appTestApi = Object.prototype.hasOwnProperty.call(window,'__HT_TEST_API__');
    return {
      controlled:Boolean(navigator.serviceWorker.controller),
      scope:registration.scope,
      activeState:registration.active && registration.active.state,
      waiting:Boolean(registration.waiting),
      cacheNames,
      cacheEntries,
      scripts,
      appTestApi,
      forbiddenGlobals:forbiddenGlobals.filter(name=>Object.prototype.hasOwnProperty.call(window,name))
    };
  },FORBIDDEN_GLOBALS);
}

async function verifyPrecache(runtime,pageUrl){
  const page = new URL(pageUrl);
  const scope = new URL(runtime.scope);
  assert.equal(scope.origin,page.origin,
    'the Service Worker scope must share the deployed app origin');
  assert.ok(page.pathname.startsWith(scope.pathname),
    'the active Service Worker scope must cover the deployed app URL');

  // GitHub Pages serves this app below /habit-tracker/. Resolve expected cache
  // keys against the actual registration scope, not the origin root or the
  // workflow's deployment-output URL representation.
  const expectedPaths = EXPECTED_MODULES.map(asset =>
    new URL(asset,runtime.scope).pathname.replace(/\/+$/,'')
  );
  const cachedPaths = new Set(runtime.cacheEntries.map(value =>
    new URL(value,pageUrl).pathname.replace(/\/+$/,'')
  ));
  const missing = expectedPaths.filter(pathname=>!cachedPaths.has(pathname));
  assert.deepEqual(missing,[],
    'the active Service Worker cache must contain the complete ESM runtime graph; diagnostics='+
    JSON.stringify({
      pageUrl:page.href,
      scope:scope.href,
      cacheNames:runtime.cacheNames,
      cachedPathSample:[...cachedPaths].slice(0,60),
      expectedPathSample:expectedPaths.slice(0,60)
    }));
  assert.ok(runtime.cacheNames.some(name=>/^habit-tracker-v\d+\.\d+\.\d+-[a-f0-9]{12}$/.test(name)),
    'the active app-shell cache must have the semantic version and asset fingerprint');
}

async function findHabitInStats(page,title){
  // Today renders only the active carousel slot. Verify the saved record in
  // Stats > Habits instead, where the searchable list is independent of the
  // current time slot and the habit's schedule.
  await page.locator('#tabs [data-view="stats"]').click();
  await page.getByRole('tab',{name:'Habits'}).click();
  const search = page.getByRole('searchbox',{name:'Search habits by name, category or tag'});
  await search.fill(title);
  await page.locator('[data-stats-habit]').filter({hasText:title}).waitFor({
    state:'visible',
    timeout:10000
  });
}

async function createHabitAndVerifyPersistence(page){
  const title = 'Deployed PWA acceptance habit';
  await page.getByRole('button',{name:'Add habit'}).click();
  await page.getByPlaceholder('e.g. Read').fill(title);
  await page.locator('#modal-content').getByRole('button',{name:'Save'}).click();
  await findHabitInStats(page,title);
  await page.reload({waitUntil:'networkidle'});
  await waitForReady(page);
  await findHabitInStats(page,title);
  return title;
}

async function verifyUpdateActivation(context,page,updateServer,origin,pageErrors){
  const registrationBefore = await page.evaluate(async()=>{
    const registration = await navigator.serviceWorker.ready;
    return {
      active:registration.active && registration.active.state,
      waiting:Boolean(registration.waiting),
      controlled:Boolean(navigator.serviceWorker.controller)
    };
  });
  assert.equal(registrationBefore.active,'activated','the current worker must be active');
  assert.equal(registrationBefore.waiting,false,'there must not be an unexplained waiting worker');
  assert.equal(registrationBefore.controlled,true,'the page must be controlled by the PWA worker');

  if(!updateServer){
    const update = await page.evaluate(async()=>{
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
      return {
        active:registration.active && registration.active.state,
        waiting:Boolean(registration.waiting)
      };
    });
    assert.equal(update.active,'activated','the deployed active worker must remain healthy after update check');
    assert.equal(update.waiting,false,'the deployed update check must not leave an unhandled waiting worker');
    return 'deployed-update-check';
  }

  // Open a second same-origin tab before the worker changes. Both tabs must be
  // controlled so the controllerchange handler can flush and reload each one.
  const secondTab=await context.newPage();
  secondTab.on('pageerror',error=>pageErrors.push(error.message));
  try{
    await secondTab.goto(origin,{waitUntil:'networkidle',timeout:30000});
    await waitForReady(secondTab);
    await secondTab.waitForFunction(
      ()=>navigator.serviceWorker.controller!==null,
      null,{timeout:30000}
    );
    const secondTabBefore=await secondTab.evaluate(async()=>{
      const registration=await navigator.serviceWorker.ready;
      return {
        active:registration.active && registration.active.state,
        waiting:Boolean(registration.waiting),
        controlled:Boolean(navigator.serviceWorker.controller)
      };
    });
    assert.deepEqual(secondTabBefore,{
      active:'activated',
      waiting:false,
      controlled:true
    },'the second open tab must be controlled before the update starts');

    // Subscribe to both top-level navigations before the worker update so
    // neither controllerchange-triggered reload can race the test harness.
    const tabs=[page,secondTab];
    const navigations=tabs.map(tab=>
      tab.waitForNavigation({waitUntil:'domcontentloaded',timeout:30000})
    );
    updateServer.enableWorkerUpdate();
    await page.evaluate(async()=>{
      const registration=await navigator.serviceWorker.ready;
      await registration.update();
    });
    await Promise.all(navigations);
    await Promise.all(tabs.map(tab=>waitForReady(tab)));

    const afterReload=await Promise.all(tabs.map(tab=>tab.evaluate(async()=>{
      const registration=await navigator.serviceWorker.ready;
      return {
        controlled:Boolean(navigator.serviceWorker.controller),
        active:registration.active && registration.active.state,
        waiting:Boolean(registration.waiting)
      };
    })));
    for(let index=0;index<afterReload.length;index++){
      assert.deepEqual(afterReload[index],{
        controlled:true,
        active:'activated',
        waiting:false
      },'open tab '+(index+1)+' must reload under the updated active worker');
    }
    return 'simulated-update-activation-and-two-tab-reload';
  }finally{
    await secondTab.close();
  }
}

async function verifyOfflineReload(context,page,title){
  await context.setOffline(true);
  try{
    await page.reload({waitUntil:'domcontentloaded',timeout:20000});
    await waitForReady(page);
    const state = await page.evaluate(()=>({
      controlled:Boolean(navigator.serviceWorker.controller),
      ready:Boolean(window.HabitAppReady),
      todayText:document.getElementById('view')?.innerText || ''
    }));
    assert.equal(state.controlled,true,'the offline page must remain under Service Worker control');
    assert.equal(state.ready,true,'the app must initialize from its cached module graph');
    assert.match(state.todayText,/Today/,'the app shell and initial view must render offline');
    await findHabitInStats(page,title);
  }finally{
    await context.setOffline(false);
  }
}

async function main(){
  if(!fs.existsSync(SITE_ROOT) && !DEPLOYED_URL){
    throw new Error('Build _site first with npm run build:pwa, or set HABIT_TRACKER_URL for deployed acceptance.');
  }
  const localUpdateServer = !DEPLOYED_URL;
  let serverHandle = null;
  let origin = DEPLOYED_URL;
  if(origin && !origin.endsWith('/')) origin += '/';
  if(localUpdateServer){
    serverHandle = createStaticServer();
    await new Promise((resolve,reject)=>{
      serverHandle.server.once('error',reject);
      serverHandle.server.listen(0,'127.0.0.1',resolve);
    });
    const address=serverHandle.server.address();
    if(!address||typeof address==='string') throw new Error('Unable to determine the local acceptance server port');
    origin = 'http://127.0.0.1:'+address.port+'/';
  }else{
    await waitForDeployedSite(origin);
  }
  let browser = null;
  let context = null;
  const pageErrors = [];
  try{
    browser = await chromium.launch({headless:true});
    context = await browser.newContext({serviceWorkers:'allow'});
    const page = await context.newPage();
    page.on('pageerror',error=>pageErrors.push(error.message));
    await page.goto(origin,{waitUntil:'networkidle',timeout:30000});
    await page.getByRole('button',{name:'Start with an empty tracker'}).waitFor({timeout:20000});
    await page.getByRole('button',{name:'Start with an empty tracker'}).click();
    await waitForReady(page);

    const serviceWorkerControl=await ensureServiceWorkerControlsPage(page,pageErrors);
    console.log('[PWA Service Worker control]',JSON.stringify(serviceWorkerControl));
    const runtime = await inspectProductionRuntime(page);
    assert.equal(runtime.appTestApi,false,'test-only application API must not be exposed in production');
    assert.deepEqual(runtime.forbiddenGlobals,[],
      'production must not publish legacy support or feature namespaces');
    assert.equal(runtime.scripts.filter(script=>script.type==='module' && script.src.endsWith('/app-entry.js')).length,1,
      'one native ESM entrypoint must compose application dependencies');
    assert.equal(runtime.scripts.filter(script=>script.type==='classic' &&
      (script.src.endsWith('/themes.js') || script.src.endsWith('/theme.js'))).length,2,
      'only the pre-paint theme bootstrap scripts remain classic');
    await verifyPrecache(runtime,origin);

    const persistedTitle = await createHabitAndVerifyPersistence(page);
    const updateMethod = await verifyUpdateActivation(context,page,serverHandle,origin,pageErrors);
    await verifyOfflineReload(context,page,persistedTitle);
    assert.deepEqual(pageErrors,[],'the deployed PWA acceptance run must not raise uncaught page errors');

    console.log(JSON.stringify({
      mode:localUpdateServer ? 'generated-local-pages-artifact' : 'deployed-github-pages',
      site:origin,
      moduleCount:EXPECTED_MODULES.length,
      cacheNames:runtime.cacheNames,
      persistedHabitAcrossReload:true,
      updateMethod,
      offlineReload:true,
      pageErrors
    },null,2));
  }finally{
    try{
      if(context) await context.close();
    }finally{
      try{
        if(browser) await browser.close();
      }finally{
        if(serverHandle && serverHandle.server.listening){
          await new Promise(resolve=>serverHandle.server.close(resolve));
        }
      }
    }
  }
}

main().catch(error=>{
  console.error('Deployed PWA acceptance failed:',error.stack || error.message || String(error));
  process.exitCode=1;
});
