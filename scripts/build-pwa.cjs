'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { discoverStaticModuleGraph } = require('./module-graph.cjs');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const STABLE_SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const VERSIONED_CACHE_NAME = /^habit-tracker-v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)-[a-f0-9]{12}$/;
const TEST_CACHE_NAME = /^habit-tracker-v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)-testfingerprint$/;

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

function isPathWithin(root, candidate){
  const relative = path.relative(root,candidate);
  return relative === '' ||
    (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function resolveAssetFile(root,asset){
  const file = path.resolve(root,asset.replace(/^\.\//,''));
  if(!isPathWithin(root,file)){
    throw new Error('Asset path escaped repository root: ' + asset);
  }
  let realFile;
  try {
    realFile = fs.realpathSync(file);
  } catch(error) {
    throw new Error('Unable to resolve app-shell asset: ' + asset, {cause:error});
  }
  if(!isPathWithin(root,realFile)){
    throw new Error('Asset symlink resolves outside the repository root: ' + asset);
  }
  if(!fs.statSync(realFile).isFile()){
    throw new Error('Referenced app-shell asset is not a file: ' + asset);
  }
  return realFile;
}

function discoverAssets(rootDir = DEFAULT_ROOT){
  const root = fs.realpathSync(path.resolve(rootDir));
  const assets = new Set(['./']);
  const pendingCss = [];

  function add(reference, fromFile){
    const asset = normalizeLocalAsset(reference,fromFile);
    if(!asset || assets.has(asset)) return;
    resolveAssetFile(root,asset);
    if(assets.has(asset)) return;
    assets.add(asset);
    if(asset.endsWith('.css')) pendingCss.push(asset);
  }

  add('./index.html','./index.html');
  add('./sw.js','./index.html');
  // Keep the Scriptable helper same-origin so Safari honors the .scriptable download name.
  add('./downloads/InstallWidgets.scriptable','./index.html');
  const html = fs.readFileSync(resolveAssetFile(root,'./index.html'),'utf8');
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
    const manifest = JSON.parse(fs.readFileSync(resolveAssetFile(root,'./manifest.json'),'utf8'));
    for(const icon of manifest.icons || []) add(icon.src,manifestPath);
    for(const screenshot of manifest.screenshots || []) add(screenshot.src,manifestPath);
    for(const shortcut of manifest.shortcuts || []){
      add(shortcut.url,manifestPath);
      for(const icon of shortcut.icons || []) add(icon.src,manifestPath);
    }
  }

  while(pendingCss.length){
    const cssPath = pendingCss.shift();
    const css = fs.readFileSync(resolveAssetFile(root,cssPath),'utf8');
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
  if(!VERSIONED_CACHE_NAME.test(metadata.cacheName) &&
      !TEST_CACHE_NAME.test(metadata.cacheName)){
    throw new Error('Cache name must include a strict stable semantic app version and a 12-character asset fingerprint');
  }
  const block = /const CACHE = ['"][^'"]+['"];\s*const NAVIGATION_TIMEOUT_MS = \d+;\s*const ASSETS = \[[\s\S]*?\];/;
  if(!block.test(template)) throw new Error('Service worker template does not contain the generated CACHE/timeout/ASSETS block');
  const timeout = template.match(/const NAVIGATION_TIMEOUT_MS = (\d+);/);
  if(!timeout) throw new Error('Service worker navigation timeout is missing');
  const generated = 'const CACHE = ' + JSON.stringify(metadata.cacheName) + ';\n' +
    'const NAVIGATION_TIMEOUT_MS = ' + timeout[1] + ';\n' +
    'const ASSETS = ' + JSON.stringify(metadata.assets,null,2) + ';';
  return template.replace(block,() => generated);
}

function assetFingerprint(rootDir,assets){
  const root = fs.realpathSync(path.resolve(rootDir));
  const hash = crypto.createHash('sha256');
  for(const asset of assets){
    if(asset === './') continue;
    const filename = resolveAssetFile(root,asset);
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
  const root = fs.realpathSync(path.resolve(options.rootDir || DEFAULT_ROOT));
  const output = path.resolve(options.outputDir || path.join(root,'_site'));
  const allowedOutput = path.join(root,'_site');
  if(output !== allowedOutput){
    throw new Error('Build output is restricted to the repository _site directory');
  }
  try {
    const outputStats = fs.lstatSync(output);
    if(outputStats.isSymbolicLink()){
      throw new Error('Build output directory must not be a symbolic link');
    }
    if(!outputStats.isDirectory()){
      throw new Error('Build output path must be a directory');
    }
  } catch(error) {
    if(error.code !== 'ENOENT') throw error;
  }
  const packageJson = JSON.parse(fs.readFileSync(resolveAssetFile(root,'./package.json'),'utf8'));
  if(!STABLE_SEMVER.test(packageJson.version)){
    throw new Error('package.json must contain a stable semantic product version');
  }
  const includeTestHooks=options.includeTestHooks===true;
  const assets = discoverAssets(root);
  const fingerprint = assetFingerprint(root,assets);
  const cacheName = 'habit-tracker-v' + packageJson.version + '-' + fingerprint;
  const workerTemplate = fs.readFileSync(resolveAssetFile(root,'./sw.js'),'utf8');
  const worker = renderServiceWorker(workerTemplate,{cacheName,assets});

  fs.rmSync(output,{recursive:true,force:true});
  fs.mkdirSync(output,{recursive:true});
  for(const asset of assets){
    if(asset === './') continue;
    const relative = asset.replace(/^\.\//,'');
    const source = resolveAssetFile(root,asset);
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
      outputDir:process.argv[2] ? path.resolve(process.argv[2]) : path.join(DEFAULT_ROOT,'_site')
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
