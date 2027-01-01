'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const manifest = JSON.parse(read('manifest.json'));
const sw = read('sw.js');
const contrastCss = read('assets/css/a11y-contrast.css');

function createIsolatedBuildRoot(){
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(),'habit-tracker-build-fixture-'));
  const { discoverAssets } = require('../scripts/build-pwa.cjs');
  const assets = discoverAssets(root);
  for(const asset of assets){
    if(asset === './') continue;
    const relative = asset.slice(2);
    const source = path.join(root,relative);
    const target = path.join(temporary,relative);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(source,target);
  }
  fs.copyFileSync(path.join(root,'package.json'),path.join(temporary,'package.json'));
  return temporary;
}

function pngInfo(filename){
  const data = fs.readFileSync(path.join(root, filename));
  assert.deepEqual(data.subarray(0, 8), Buffer.from([137,80,78,71,13,10,26,10]), filename + ' must be a PNG');
  const info = {
    width:data.readUInt32BE(16),
    height:data.readUInt32BE(20),
    bitDepth:data[24],
    colorType:data[25],
    hasTransparencyChunk:false,
    palette:null,
    imageData:[]
  };
  let offset = 8;
  while (offset < data.length){
    const length = data.readUInt32BE(offset);
    const type = data.toString('ascii', offset + 4, offset + 8);
    const body = data.subarray(offset + 8, offset + 8 + length);
    if (type === 'tRNS') info.hasTransparencyChunk = true;
    if (type === 'PLTE') info.palette = body;
    if (type === 'IDAT') info.imageData.push(body);
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  if (info.colorType === 3 && info.bitDepth === 4 && info.palette && info.imageData.length){
    const raw = zlib.inflateSync(Buffer.concat(info.imageData));
    const rowBytes = Math.ceil(info.width / 2);
    const whitePixels = [];
    for (let y = 0; y < info.height; y++){
      const row = y * (rowBytes + 1);
      assert.equal(raw[row], 0, 'generated icons use unfiltered scanlines for deterministic auditing');
      for (let x = 0; x < info.width; x++){
        const packed = raw[row + 1 + Math.floor(x / 2)];
        const index = x % 2 === 0 ? packed >> 4 : packed & 15;
        if (index === 15) whitePixels.push([x,y]);
      }
    }
    info.whitePixels = whitePixels;
  }
  return info;
}

function referencedLocalAssets(){
  const assets = new Set(['./index.html']);
  const add = source => {
    if (!source || /^(?:[a-z]+:|#|\/\/)/i.test(source)) return;
    const clean = source.split(/[?#]/,1)[0];
    if (!clean || clean === './' || clean.endsWith('/')) return;
    assets.add(clean.startsWith('./') ? clean : './' + clean.replace(/^\//,''));
  };
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"]+)"/gi)) add(match[1]);
  for (const icon of manifest.icons || []) add(icon.src);
  for (const shortcut of manifest.shortcuts || []){
    add(shortcut.url);
    for (const icon of shortcut.icons || []) add(icon.src);
  }
  return assets;
}

test('theme-color starts with separate light and dark system defaults', () => {
  const tags = [...html.matchAll(/<meta\s+name="theme-color"[^>]*>/gi)].map(match => match[0]);
  assert.equal(tags.length, 2, 'provide one meta theme color for each system appearance');
  assert.ok(tags.some(tag => /content="#F2F2F7"/.test(tag) && /media="\(prefers-color-scheme:\s*light\)"/.test(tag)));
  assert.ok(tags.some(tag => /content="#000000"/.test(tag) && /media="\(prefers-color-scheme:\s*dark\)"/.test(tag)));
  assert.equal(manifest.theme_color, '#F2F2F7', 'installed Android chrome uses the default app surface');
});

test('Android install metadata declares stable identity, locale, categories and verified screenshots',()=>{
  assert.equal(manifest.id,'./');
  assert.equal(manifest.lang,'en');
  assert.ok(manifest.categories.includes('productivity'));
  assert.ok(manifest.categories.includes('lifestyle'));
  assert.equal(manifest.orientation,undefined,
    'Do not lock tablet or desktop installations into portrait orientation');
  assert.ok(Array.isArray(manifest.screenshots) && manifest.screenshots.length>=2);
  for(const shot of manifest.screenshots){
    assert.ok(['narrow','wide'].includes(shot.form_factor),
      'Manifest screenshots must declare narrow or wide form factor');
    assert.ok(shot.label,'Manifest screenshots must have a descriptive label');
    assert.ok(fs.existsSync(path.join(root,shot.src)), 'Screenshot file must exist: ' + shot.src);
  }
});

test('index metadata includes Android and Apple standalone web-app capabilities',()=>{
  assert.ok(html.includes('<meta name="apple-mobile-web-app-capable" content="yes">'));
  assert.ok(html.includes('<meta name="mobile-web-app-capable" content="yes">'));
});

test('index metadata includes a concise description and Open Graph preview fields',()=>{
  assert.ok(html.includes('<meta name="description"'));
  assert.ok(html.includes('property="og:title"'));
  assert.ok(html.includes('property="og:description"'));
  assert.ok(html.includes('property="og:url"'));
  assert.ok(html.includes('property="og:image"'));
  assert.ok(html.includes('name="twitter:card"'));
});

test('connectivity indicator reports offline immediately and offline-ready only after worker activation',()=>{
  const appSource=read('src/app.js');
  assert.match(html,/id="connectivity-status"[^>]*role="status"/);
  assert.match(appSource,/addEventListener\('online',updateConnectivityStatus\)/);
  assert.match(appSource,/addEventListener\('offline',updateConnectivityStatus\)/);
  assert.match(appSource,/navigator\.serviceWorker\.ready\.then/);
  assert.match(appSource,/offlineAssetsReady=Boolean\(registration && registration\.active\)/);
  assert.match(appSource,/Offline · changes stay on this device/);
  assert.match(appSource,/Offline ready/);
});

test('PWA manifest declares opaque 192/512 PNG icons and a maskable safe-area icon', () => {
  const icons = manifest.icons || [];
  const specs = [
    ['assets/icons/icon-192.png','192x192','any',192],
    ['assets/icons/icon-512.png','512x512','any',512],
    ['assets/icons/icon-512-maskable.png','512x512','maskable',512]
  ];
  for (const [src,size,purpose,dimension] of specs){
    const declared = icons.find(icon => icon.src === src);
    assert.ok(declared, 'manifest must declare ' + src);
    assert.equal(declared.sizes,size);
    assert.equal(declared.purpose,purpose);
    const info = pngInfo(src);
    assert.equal(info.width,dimension,src + ' width');
    assert.equal(info.height,dimension,src + ' height');
    assert.ok(![4,6].includes(info.colorType) && !info.hasTransparencyChunk,
      src + ' must be fully opaque');
  }
  const maskable = pngInfo('assets/icons/icon-512-maskable.png');
  assert.ok(maskable.whitePixels && maskable.whitePixels.length > 0,
    'maskable icon must contain visible white foreground artwork');
  const safeRadius = maskable.width * 0.4;
  for (const [x,y] of maskable.whitePixels){
    const radius = Math.hypot(x - maskable.width / 2, y - maskable.height / 2);
    assert.ok(radius <= safeRadius,
      'maskable foreground artwork must remain inside the central 80% safe circle');
  }
  const legacy = pngInfo('assets/icons/icon-180.png');
  assert.equal(legacy.colorType,2,'the iOS touch icon must use RGB rather than RGBA');
  assert.equal(legacy.hasTransparencyChunk,false,'the iOS touch icon must not contain transparency');
});

test('deployment build derives a complete versioned module precache and bypasses shared HTTP caches',()=>{
  const {discoverAssets,renderServiceWorker}=require('../scripts/build-pwa.cjs');
  const {discoverStaticModuleGraph}=require('../scripts/module-graph.cjs');
  const packageJson=JSON.parse(read('package.json'));
  const assets=discoverAssets(root);
  const required=[...referencedLocalAssets()];
  for(const asset of required){
    assert.ok(assets.includes(asset),'generated precache must include ' + asset);
  }
  assert.ok(assets.includes('./index.html'));
  assert.ok(assets.includes('./sw.js'));
  assert.ok(assets.includes('./app-entry.js'));
  const moduleGraph=discoverStaticModuleGraph(root,['./app-entry.js']);
  const entrySource=read('app-entry.js');
  const entryImports=[...entrySource.matchAll(/^\s*import\s+['"]([^'"]+)['"]\s*;/gm)]
    .map(match => match[1]);
  assert.ok(moduleGraph.includes('./app-entry.js'),
    'the application entrypoint must be part of its own discovered module graph');
  assert.ok(moduleGraph.length>=entryImports.length+1,
    'the discovered graph must include the entrypoint and all direct side-effect imports');
  assert.equal(moduleGraph.length,new Set(moduleGraph).size,
    'module graph discovery must deduplicate cycles and repeated imports');
  for(const moduleAsset of moduleGraph){
    assert.ok(assets.includes(moduleAsset),'generated precache must include transitive module ' + moduleAsset);
  }
  const generated=renderServiceWorker(sw,{
    cacheName:'habit-tracker-v' + packageJson.version + '-testfingerprint',
    assets
  });
  assert.match(generated,/new Request\(new URL\(asset, self\.registration\.scope\)\.href,\s*\{\s*cache:\s*['"]reload['"]\s*\}\)/,
    "installation must resolve precache assets against the service-worker scope and bypass intermediary caches");
  assert.ok(generated.includes('habit-tracker-v' + packageJson.version + '-testfingerprint'));
  assert.match(generated,/const ASSETS = \[/);
  assert.doesNotMatch(generated,/habit-tracker-v64/,
    'the deployed cache identity must no longer rely on a manually bumped integer');
});

test('production PWA build strips test-only storage and application hooks at build time',()=>{
  const {buildPwa}=require('../scripts/build-pwa.cjs');
  const temporary=createIsolatedBuildRoot();
  const output=path.join(temporary,'_site');
  try{
    const result=buildPwa({rootDir:temporary,outputDir:output});
    const javascript=result.assets.filter(asset=>/\.(?:js|mjs)$/.test(asset));
    const generated=javascript.map(asset=>fs.readFileSync(
      path.join(output,asset.replace(/^\.\//,'')),'utf8'
    )).join('\n');
    for(const hook of ['__HT_TEST__','__HT_TEST_API__','setStorageAdapterForTests',
      'setQuotaForTests','createLocalStorageTestAdapter']){
      assert.equal(generated.includes(hook),false,'production assets must not contain '+hook);
    }
    assert.match(fs.readFileSync(path.join(output,'src/stores/storage.mjs'),'utf8'),
      /export const HabitStorage = createIndexedDBStorage\(\)/,
      'production storage must instantiate only the IndexedDB-backed adapter');
  }finally{
    fs.rmSync(temporary,{recursive:true,force:true});
  }
});

test('service-worker navigation uses the active versioned app shell without revalidation', async () => {
  const listeners = {};
  const cachedIndex = { source:'cached-index' };
  let fetchCalls = 0;
  const self = {
    location:{origin:'https://habit.test'},
    registration:{scope:'https://habit.test/'},
    addEventListener:(name,handler) => { listeners[name] = handler; },
    skipWaiting:async () => {},
    clients:{matchAll:async()=>[],claim:async () => {}}
  };
  const cache = { match:async () => cachedIndex, put:async () => {} };
  const caches = {open:async () => cache,keys:async () => [],delete:async () => true};
  vm.runInNewContext(sw,{
    self,caches,URL,Promise,Response,Request,
    fetch:() => { fetchCalls += 1; return Promise.resolve(Response.error()); },
    setTimeout,clearTimeout
  });
  let responsePromise;
  listeners.fetch({
    request:{method:'GET',url:'https://habit.test/',mode:'navigate'},
    waitUntil:() => {},
    respondWith:promise => { responsePromise = promise; }
  });
  const response = await responsePromise;
  assert.equal(fetchCalls,0,'the active worker must not fetch a new app shell mid-session');
  assert.equal(response,cachedIndex,'the cached app shell for the active worker must win');
});

test('service-worker activation follows validated precaching and flushes writes before tab reload', () => {
  const worker = read('sw.js');
  const application = read('src/app.js');
  assert.match(worker, /\.then\(\(\)\s*=>\s*self\.skipWaiting\(\)\)/,
    'the worker must activate only after successful precaching');
  assert.match(application,/controllerchange[\s\S]{0,250}flushAndReloadForUpdate\(\)/,
    'each already-controlled tab must prepare its update when the controller changes');
  assert.match(application,/flushAndReloadForUpdate[\s\S]{0,600}HabitStorage\.flush\(\)/,
    'pending writes must be flushed before reload even when the vault is locked');
});

test('bottom sheet sizing follows visualViewport and scrolls focused controls into view', () => {
  const lifecycle = read('src/utils/modal-lifecycle.mjs');
  assert.match(lifecycle,/visualViewport/);
  assert.match(lifecycle,/scrollIntoView\(\{\s*block:\s*['"]nearest['"]/);
  assert.match(read('assets/css/styles.css'),/--vv-height/);
  assert.match(read('assets/css/styles.css'),/--vv-offset-top/);
  assert.match(read('assets/css/styles.css'),/max-height:\s*min\(90dvh,\s*calc\(var\(--vv-height/);
});

test('theme-color remains synchronized through the Settings Controller', () => {
  const app = read('src/app.js');
  const controller = read('src/controllers/settings-controller.mjs');
  assert.match(app,/function syncThemeColor\(\)\s*\{\s*return settingsController\.syncThemeColor\(\);\s*\}/);
  assert.match(controller,/function themeSurfaceColor\(mode\)[\s\S]{0,500}getComputedStyleFn\(root\)/);
  assert.match(controller,/function applyThemePreset\(presetId\)[\s\S]{0,1200}syncThemeColor\(\)/);
});

test('navigation and dialog controls keep a single accessible name', () => {
  const tabs = [...html.matchAll(/<button\s+data-view="[^"]+"[^>]*>/g)].map(match => match[0]);
  assert.equal(tabs.length,4,'Today, To-Do, Stats and Settings tabs must exist');
  for (const tab of tabs) assert.doesNotMatch(tab,/\baria-label=/,
    'visible tab text must provide the accessible name without a duplicate aria-label');
  assert.match(html,/<dialog\s+id="modal"\s+class="modal hidden"\s+aria-label="Dialog">/);
});

test('high contrast preference strengthens muted text and separators', () => {
  assert.match(contrastCss,/@media\s*\(prefers-contrast:\s*more\)/);
  assert.match(contrastCss,/--muted\s*:/);
  assert.match(contrastCss,/--sep\s*:/);
  assert.match(contrastCss,/border-color:\s*var\(--sep\)/);
});

test('confetti canvas presentation is controlled by a stylesheet class', () => {
  assert.match(html,/<canvas\s+id="confetti-canvas"\s+aria-hidden="true"><\/canvas>/);
  const css = read('assets/css/styles.css');
  assert.match(css,/#confetti-canvas\.is-active\s*\{[^}]*display:\s*block/);
  assert.match(read('src/app.js'),/canvas\.classList\.add\(['"]is-active['"]\)/);
  assert.match(read('src/app.js'),/canvas\.classList\.remove\(['"]is-active['"]\)/);
});
test('Pages release-version validation matches the generated JSON string literal',()=>{
  const fs=require('node:fs');
  const pagesWorkflow=read('.github/workflows/pages.yml');
  const packageJson=JSON.parse(read('package.json'));
  const {buildPwa}=require('../scripts/build-pwa.cjs');
  const temporary=createIsolatedBuildRoot();
  const output=path.join(temporary,'_site');
  try{
    buildPwa({rootDir:temporary,outputDir:output});
    const generatedVersion=fs.readFileSync(path.join(output,'release-version.mjs'),'utf8');
    assert.ok(generatedVersion.includes('version:' + JSON.stringify(packageJson.version)),
      'build-pwa.cjs must emit the package version as a JSON string literal');
    assert.ok(pagesWorkflow.includes('grep -Fq "version:\\\"${VERSION}\\\"" _site/release-version.mjs'),
      'Pages must validate the double-quoted version emitted by build-pwa.cjs');
    assert.doesNotMatch(pagesWorkflow,/grep -q "version:'\\$\\{VERSION\\}'"/,
      'Pages must not expect a single-quoted version literal');
  } finally {
    fs.rmSync(temporary,{recursive:true,force:true});
  }
});



test('Pages deployment watches nested runtime modules, assets and build tooling',()=>{
  const pagesWorkflow=read('.github/workflows/pages.yml');
  for(const pattern of ["      - 'src/**'","      - 'assets/**'","      - 'scripts/**'"]){
    assert.ok(pagesWorkflow.includes(pattern),
      'Pages workflow must trigger when nested deployment input changes: ' + pattern.trim());
  }
});

test('Pages publishing is test-gated and deployed security checks reject the raw source version',()=>{
  const pagesWorkflow=read('.github/workflows/pages.yml');
  const securityAudit=read('tests/deployed-security-headers.cjs');
  assert.match(pagesWorkflow,/Run the full test suite before publishing[\s\S]*?run: npm test/);
  assert.match(securityAudit,/release-version\.mjs/);
  assert.match(securityAudit,/parseReleaseVersion/);
  assert.match(securityAudit,/development/);
});
