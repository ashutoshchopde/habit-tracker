'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { discoverStaticModuleGraph } = require('./module-graph.cjs');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT = path.join(DEFAULT_ROOT, '_site');

function normalizeLocalAsset(reference, fromFile = './index.html'){
  if(typeof reference !== 'string' || !reference.trim()) return null;
  const value = reference.trim();
  if(/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return null;
  const withoutQuery = value.split(/[?#]/,1)[0];
  if(!withoutQuery || withoutQuery.endsWith('/')) return null;
  const base = path.posix.dirname(fromFile.replace(/^\.\//,''));
  const resolved = path.posix.normalize(path.posix.join(base,withoutQuery.replace(/^\.\//,'')));
  if(resolved === '..' || resolved.startsWith('../') || path.posix.isAbsolute(resolved)){
    throw new Error('Local asset reference escapes the Pages site root: ' + reference);
  }
  return './' + resolved.replace(/^\.\//,'');
}

function discoverAssets(rootDir = DEFAULT_ROOT){
  const root = path.resolve(rootDir);
  const assets = new Set(['./','./index.html','./sw.js']);
  const pendingCss = [];

  function add(reference, fromFile){
    const asset = normalizeLocalAsset(reference,fromFile);
    if(!asset || assets.has(asset)) return;
    const file = path.resolve(root,asset.replace(/^\.\//,''));
    if(!file.startsWith(root + path.sep) && file !== root){
      throw new Error('Asset path escaped repository root: ' + asset);
    }
    if(!fs.existsSync(file) || !fs.statSync(file).isFile()){
      throw new Error('Referenced app-shell asset does not exist: ' + asset);
    }
    assets.add(asset);
    if(asset.endsWith('.css')) pendingCss.push(asset);
  }

  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  const moduleEntries = [];
  for(const match of html.matchAll(/<(?:script|link|img|source)\b[^>]*?\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi)){
    add(match[1],'./index.html');
  }
  for(const match of html.matchAll(/<script\b([^>]*)>/gi)){
    const attributes = match[1];
    if(!/\btype\s*=\s*["']module["']/i.test(attributes)) continue;
    const sourceMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attributes);
    if(!sourceMatch){
      throw new Error('Inline module scripts are not supported by the static PWA module graph');
    }
    moduleEntries.push(sourceMatch[1]);
  }
  if(moduleEntries.length){
    const moduleAssets = discoverStaticModuleGraph(root,moduleEntries);
    for(const asset of moduleAssets) add(asset,'./index.html');
  }
  for(const match of html.matchAll(/<meta\b[^>]*?\b(?:property|name)\s*=\s*["'](?:og:image|twitter:image)["'][^>]*?\bcontent\s*=\s*["']([^"']+)["']/gi)){
    add(match[1],'./index.html');
  }

  const manifestPath = assets.has('./manifest.json') ? './manifest.json' : null;
  if(manifestPath){
    const manifest = JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
    for(const icon of manifest.icons || []) add(icon.src,manifestPath);
    for(const screenshot of manifest.screenshots || []) add(screenshot.src,manifestPath);
    for(const shortcut of manifest.shortcuts || []){
      add(shortcut.url,manifestPath);
      for(const icon of shortcut.icons || []) add(icon.src,manifestPath);
    }
  }

  while(pendingCss.length){
    const cssPath = pendingCss.shift();
    const css = fs.readFileSync(path.join(root,cssPath.replace(/^\.\//,'')),'utf8');
    for(const match of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)){
      add(match[1],cssPath);
    }
    for(const match of css.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']\s*\)?/gi)){
      add(match[1],cssPath);
    }
  }

  return [...assets].sort((a,b)=>a.localeCompare(b));
}

function renderServiceWorker(template,metadata){
  if(!metadata || typeof metadata.cacheName !== 'string' || !Array.isArray(metadata.assets)){
    throw new TypeError('Service-worker generation requires a cacheName and asset array');
  }
  if(!/^habit-tracker-v\d+\.\d+\.\d+-[a-f0-9]{12}$/.test(metadata.cacheName) &&
      !/^habit-tracker-v\d+\.\d+\.\d+-testfingerprint$/.test(metadata.cacheName)){
    throw new Error('Cache name must include the semantic app version and a 12-character asset fingerprint');
  }
  const block = /const CACHE = ['"][^'"]+['"];\s*const NAVIGATION_TIMEOUT_MS = \d+;\s*const ASSETS = \[[\s\S]*?\];/;
  if(!block.test(template)) throw new Error('Service worker template does not contain the generated CACHE/timeout/ASSETS block');
  const timeout = template.match(/const NAVIGATION_TIMEOUT_MS = (\d+);/);
  if(!timeout) throw new Error('Service worker navigation timeout is missing');
  const generated = 'const CACHE = ' + JSON.stringify(metadata.cacheName) + ';\n' +
    'const NAVIGATION_TIMEOUT_MS = ' + timeout[1] + ';\n' +
    'const ASSETS = ' + JSON.stringify(metadata.assets,null,2) + ';';
  return template.replace(block,generated);
}

function assetFingerprint(rootDir,assets){
  const hash = crypto.createHash('sha256');
  for(const asset of assets){
    if(asset === './') continue;
    const filename = path.join(rootDir,asset.replace(/^\.\//,''));
    hash.update(asset);
    hash.update('\0');
    hash.update(fs.readFileSync(filename));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0,12);
}

function stripProductionTestHooks(relative,source){
  if(relative!=='src/app.js' && relative!=='src/stores/storage.mjs') return source;
  let output=source.replace(/\/\* HT_TEST_ONLY_START \*\/[\s\S]*?\/\* HT_TEST_ONLY_END \*\//g,'');
  if(relative==='src/app.js'){
    output=output.replace("import { HabitStorage, setStorageAdapterForTests, createIndexedDBStorage } from './stores/storage.mjs';",
      "import { HabitStorage } from './stores/storage.mjs';");
  }else{
    output=output.replace('return {createIndexedDBStorage,createLocalStorageTestAdapter};','return {createIndexedDBStorage};');
    output=output.replace('export const {createIndexedDBStorage,createLocalStorageTestAdapter} = storageFactories;',
      'export const {createIndexedDBStorage} = storageFactories;\nexport const HabitStorage = createIndexedDBStorage();');
    if(output.includes('__HT_TEST__') || output.includes('setQuotaForTests') || output.includes('createLocalStorageTestAdapter')){
      throw new Error('Production storage module still contains a test-only hook');
    }
  }
  if(output.includes('__HT_TEST__') || output.includes('__HT_TEST_API__') || output.includes('setStorageAdapterForTests')){
    throw new Error('Production module still contains a runtime test hook: '+relative);
  }
  return output;
}

function buildPwa(options = {}){
  const root = path.resolve(options.rootDir || DEFAULT_ROOT);
  const output = path.resolve(options.outputDir || DEFAULT_OUTPUT);
  if(output === root || output.startsWith(root + path.sep) && output.split(path.sep).includes('.git')){
    throw new Error('Build output must not overwrite the source tree or Git metadata');
  }
  const packageJson = JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  if(!/^\d+\.\d+\.\d+$/.test(packageJson.version)){
    throw new Error('package.json must contain a stable semantic product version');
  }
  const includeTestHooks=options.includeTestHooks===true;
  const assets = discoverAssets(root);
  const fingerprint = assetFingerprint(root,assets);
  const cacheName = 'habit-tracker-v' + packageJson.version + '-' + fingerprint;
  const workerTemplate = fs.readFileSync(path.join(root,'sw.js'),'utf8');
  const worker = renderServiceWorker(workerTemplate,{cacheName,assets});

  fs.rmSync(output,{recursive:true,force:true});
  fs.mkdirSync(output,{recursive:true});
  for(const asset of assets){
    if(asset === './') continue;
    const relative = asset.replace(/^\.\//,'');
    const source = path.join(root,relative);
    const target = path.join(output,relative);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    if(relative === 'sw.js') fs.writeFileSync(target,worker);
    else if(relative === 'release-version.mjs'){
      fs.writeFileSync(target,'export const HabitTrackerBuild = Object.freeze({version:' + JSON.stringify(packageJson.version) + '});\n');
    }
    else {
      const contents=fs.readFileSync(source,'utf8');
      fs.writeFileSync(target,includeTestHooks ? contents : stripProductionTestHooks(relative,contents));
    }
  }
  return {outputDir:output,cacheName,fingerprint,assets};
}

if(require.main === module){
  try{
    const result = buildPwa({
      rootDir:DEFAULT_ROOT,
      outputDir:process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_OUTPUT
    });
    process.stdout.write(
      'Built ' + result.assets.length + ' app-shell assets into ' + result.outputDir +
      '\nService-worker cache: ' + result.cacheName + '\n'
    );
  }catch(error){
    process.stderr.write(error.stack || String(error));
    process.exitCode = 1;
  }
}

module.exports={normalizeLocalAsset,discoverAssets,renderServiceWorker,assetFingerprint,stripProductionTestHooks,buildPwa};
