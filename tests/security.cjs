'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function yamlMappingBlock(source,key,indent=2){
  const lines=String(source).split(/\r?\n/);
  const prefix=' '.repeat(indent)+key+':';
  const start=lines.findIndex(line=>line===prefix||line.startsWith(prefix+' #'));
  if(start<0) return '';
  let end=start+1;
  for(;end<lines.length;end++){
    const line=lines[end];
    if(!line.trim()) continue;
    if(line.startsWith(' '.repeat(indent))&&!line.startsWith(' '.repeat(indent+1))) break;
    if(!line.startsWith(' ')&&!line.startsWith('\t')) break;
  }
  return lines.slice(start,end).join('\n');
}


function runtimeSourceFiles(directory){
  return fs.readdirSync(path.join(root,directory),{withFileTypes:true}).flatMap(entry=>{
    const relative=path.posix.join(directory,entry.name);
    if(entry.isDirectory()) return runtimeSourceFiles(relative);
    return /\.(?:html|js|mjs)$/.test(entry.name) ? [relative] : [];
  });
}

const runtimeSourcePaths=['index.html','app-entry.js',...runtimeSourceFiles('src')];
const securityRuntimePaths=[...new Set([...runtimeSourcePaths,'sw.js','release-version.mjs'])];
const html = read('index.html');
const appEntry = read('app-entry.js');
const packs = read('src/data/packs.mjs');
const localDiagnostics = read('src/utils/local-diagnostics.mjs');
const modalLifecycle = read('src/utils/modal-lifecycle.mjs');
const viewScrollLifecycle = read('src/utils/view-scroll-lifecycle.mjs');
const pwaInstallController = read('src/controllers/pwa-install-controller.mjs');
const onboardingView = read('src/views/onboarding-view.mjs');
const floatingActionView = read('src/views/floating-action-view.mjs');
const statsControllerState = read('src/controllers/stats-controller-state.mjs');
const statsController = read('src/controllers/stats-controller.mjs');
const todayControllerStateModule = read('src/controllers/today-controller-state.mjs');
const todayController = read('src/controllers/today-controller.mjs');
const habitFormController = read('src/controllers/habit-form-controller.mjs');
const settingsController = read('src/controllers/settings-controller.mjs');
const applicationStartupController = read('src/controllers/application-startup-controller.mjs');
const protectedStorageController = read('src/controllers/protected-storage-controller.mjs');
const vaultUnlockView = read('src/views/vault-unlock-view.mjs');
const todoControllerStateModule = read('src/controllers/todo-controller-state.mjs');
const todoController = read('src/controllers/todo-controller.mjs');
const appEntryImports = [...appEntry.matchAll(/^\s*import\s+['"]([^'"]+)['"]\s*;/gm)].map(match => match[1]);
const moduleOrderIndex = source => appEntryImports.indexOf(source.startsWith('./') ? source : './' + source);
const styles = read('assets/css/styles.css');
const app = read('src/app.js');
const dateKey = read('src/utils/date-key.mjs');
const todayModel = read('src/models/today-model.mjs');
const todayViewModule = read('src/views/today-view.mjs');
const habitFormViewModule = read('src/views/habit-form-view.mjs');
const habitFormModel = read('src/models/habit-form-model.mjs');
const habitTaxonomyModel = read('src/models/habit-taxonomy-model.mjs');
const todoModel = read('src/models/todo-model.mjs');
const calendarHistoryModel = read('src/models/calendar-history-model.mjs');
const statsModel = read('src/models/stats-model.mjs');
const settingsModel = read('src/models/settings-model.mjs');
const customListModelSource = read('src/models/custom-list-model.mjs');
const customListStoreSource = read('src/stores/custom-list-store.mjs');
const customListControllerSource = read('src/controllers/custom-list-controller.mjs');
const customListViewSource = read('src/views/custom-list-view.mjs');

for (const modelFile of [
  'calendar-history-model.mjs','habit-form-model.mjs','settings-model.mjs',
  'stats-model.mjs','today-model.mjs','todo-model.mjs'
]){
  assert.equal(fs.existsSync(path.join(root,modelFile)),false,
    modelFile + ' must not remain at the repository root after the src/models migration');
  assert.equal(fs.existsSync(path.join(root,'src','models',modelFile)),true,
    modelFile + ' must exist in src/models');
}

for (const storeFile of [
  'activity-store.mjs','backup-store.mjs','goal-store.mjs','storage.mjs','todo-store.mjs'
]){
  assert.equal(fs.existsSync(path.join(root,storeFile)),false,
    storeFile + ' must not remain at the repository root after the src/stores migration');
  assert.equal(fs.existsSync(path.join(root,'src','stores',storeFile)),true,
    storeFile + ' must exist in src/stores');
}

for (const viewFile of [
  'backup-view.mjs','calendar-view.mjs','floating-action-view.mjs',
  'habit-detail-view.mjs','habit-form-view.mjs','onboarding-view.mjs',
  'settings-view.mjs','stats-view.mjs','today-view.mjs','vault-unlock-view.mjs',
  'todo-form-view.mjs','todo-view.mjs'
]){
  assert.equal(fs.existsSync(path.join(root,viewFile)),false,
    viewFile + ' must not remain at the repository root after the src/views migration');
  assert.equal(fs.existsSync(path.join(root,'src','views',viewFile)),true,
    viewFile + ' must exist in src/views');
}

for (const controllerFile of [
  'backup-controller.mjs','habit-detail-controller.mjs','pwa-install-controller.mjs',
  'stats-controller-state.mjs','stats-controller.mjs','today-controller-state.mjs','today-controller.mjs',
  'habit-form-controller.mjs','settings-controller.mjs','application-startup-controller.mjs','protected-storage-controller.mjs','todo-controller-state.mjs','todo-controller.mjs'
]){
  assert.equal(fs.existsSync(path.join(root,controllerFile)),false,
    controllerFile + ' must not remain at the repository root after the src/controllers migration');
  assert.equal(fs.existsSync(path.join(root,'src','controllers',controllerFile)),true,
    controllerFile + ' must exist in src/controllers');
}

assert.equal(fs.existsSync(path.join(root,'app.js')),false,
  'the application composition module must live under src/');
assert.equal(fs.existsSync(path.join(root,'src','app.js')),true,
  'the application composition module must exist at src/app.js');
assert.equal(fs.existsSync(path.join(root,'styles.css')),false,
  'the application stylesheet must not remain at the repository root');
assert.equal(fs.existsSync(path.join(root,'a11y-contrast.css')),false,
  'the accessibility override stylesheet must not remain at the repository root');
assert.equal(fs.existsSync(path.join(root,'theme.js')),false,
  'the theme bootstrap must live under src/bootstrap/');
assert.equal(fs.existsSync(path.join(root,'themes.js')),false,
  'the theme catalogue must live under src/bootstrap/');
for (const [rootFile, nestedFile] of [
  ['icon-180.png','assets/icons/icon-180.png'],
  ['icon-192.png','assets/icons/icon-192.png'],
  ['icon-512.png','assets/icons/icon-512.png'],
  ['icon-512-maskable.png','assets/icons/icon-512-maskable.png'],
  ['icon.svg','assets/icons/icon.svg']
]){
  assert.equal(fs.existsSync(path.join(root,rootFile)),false,
    rootFile + ' must not remain at the repository root');
  assert.equal(fs.existsSync(path.join(root,nestedFile)),true,
    nestedFile + ' must exist in assets/icons');
}
for (const utilityFile of [
  'backup-crypto.mjs','backup-inspector.mjs','date-key.mjs',
  'forgiving-analytics.mjs','local-diagnostics.mjs',
  'modal-lifecycle.mjs','view-scroll-lifecycle.mjs'
]){
  assert.equal(fs.existsSync(path.join(root,utilityFile)),false,
    utilityFile + ' must not remain at the repository root after the src/utils migration');
  assert.equal(fs.existsSync(path.join(root,'src','utils',utilityFile)),true,
    utilityFile + ' must exist in src/utils');
}
assert.equal(fs.existsSync(path.join(root,'packs.mjs')),false,
  'packs.mjs must not remain at the repository root after the src/data migration');
assert.equal(fs.existsSync(path.join(root,'src','data','packs.mjs')),true,
  'Habit packs must exist in src/data');

const calendarView = read('src/views/calendar-view.mjs');
const statsView = read('src/views/stats-view.mjs');
const settingsView = read('src/views/settings-view.mjs');
const todoViewModule = read('src/views/todo-view.mjs');
const todoFormViewModule = read('src/views/todo-form-view.mjs');
const storage = read('src/stores/storage.mjs');
const activityStore = read('src/stores/activity-store.mjs');
const goalStore = read('src/stores/goal-store.mjs');
const backupStore = read('src/stores/backup-store.mjs');
const todoStore = read('src/stores/todo-store.mjs');
const backupInspector = read('src/utils/backup-inspector.mjs');
const backupCrypto = read('src/utils/backup-crypto.mjs');
const backupView = read('src/views/backup-view.mjs');
const backupController = read('src/controllers/backup-controller.mjs');
const habitDetailView = read('src/views/habit-detail-view.mjs');
const habitDetailController = read('src/controllers/habit-detail-controller.mjs');
const releaseVersion = read('release-version.mjs');
const forgivingAnalytics = read('src/utils/forgiving-analytics.mjs');
const theme = read('src/bootstrap/theme.js');
const themes = read('src/bootstrap/themes.js');
const sw = read('sw.js');
const workflow = read('.github/workflows/ci.yaml');
const pagesWorkflow = read('.github/workflows/pages.yml');
const securityAlertWorkflow = read('.github/workflows/security-alerts.yml');
const securityAlertInventory = read('scripts/security-alert-inventory.cjs');
const demoGifBuilder = read('tests/build-demo-gif.py');
const smoke = read('tests/smoke.cjs');
const securityPolicy = read('SECURITY.md');
const deployedPwaAcceptance = read('scripts/test-deployed-pwa.cjs');
const eslintConfig = read('eslint.config.cjs');
const gitignore = read('.gitignore');
const lockfile = JSON.parse(read('package-lock.json'));
const packageJson = JSON.parse(read('package.json'));
const { verifyLockfile } = require('../scripts/verify-lockfile.cjs');
const { discoverAssets, renderServiceWorker } = require('../scripts/build-pwa.cjs');
const eslintFlatConfig = require('../eslint.config.cjs');
const eslintGlobals = require('globals');
const generatedSw = renderServiceWorker(sw, {
  cacheName:'habit-tracker-v' + packageJson.version + '-testfingerprint',
  assets:discoverAssets(root)
});
const postureWorkflow = read('.github/workflows/security-posture.yml');
const deployedHeadersTest = read('tests/deployed-security-headers.cjs');
const dependabot = read('.github/dependabot.yml');
const codeowners = read('.github/CODEOWNERS');

function parseHtmlStartTags(source){
  const tags = [];
  let i = 0;
  const len = source.length;
  while (i < len){
    const open = source.indexOf('<', i);
    if (open === -1) break;
    if (source.startsWith('<!--', open)){
      const closeComment = source.indexOf('-->', open + 4);
      i = closeComment === -1 ? len : closeComment + 3;
      continue;
    }
    const nextChar = source[open + 1];
    if (!nextChar || nextChar === '/' || nextChar === '!' || nextChar === '?'){
      i = open + 1;
      continue;
    }
    let pos = open + 1;
    let nameEnd = pos;
    while (nameEnd < len && /[a-zA-Z0-9:-]/.test(source[nameEnd])) nameEnd++;
    const tag = source.slice(pos, nameEnd).toLowerCase();
    pos = nameEnd;
    const attrs = Object.create(null);
    let closed = false;
    while (pos < len){
      while (pos < len && /\s/.test(source[pos])) pos++;
      if (pos >= len) break;
      if (source[pos] === '>'){
        pos++;
        closed = true;
        break;
      }
      if (source[pos] === '/' && source[pos + 1] === '>'){
        pos += 2;
        closed = true;
        break;
      }
      const attrStart = pos;
      while (pos < len && !/[\s=/>]/.test(source[pos])) pos++;
      const attrName = source.slice(attrStart, pos).toLowerCase();
      while (pos < len && /\s/.test(source[pos])) pos++;
      let attrValue = '';
      if (source[pos] === '='){
        pos++;
        while (pos < len && /\s/.test(source[pos])) pos++;
        const quote = source[pos];
        if (quote === '"' || quote === "'"){
          pos++;
          const valStart = pos;
          const valEnd = source.indexOf(quote, valStart);
          if (valEnd === -1){
            attrValue = source.slice(valStart);
            pos = len;
          } else {
            attrValue = source.slice(valStart, valEnd);
            pos = valEnd + 1;
          }
        } else {
          const valStart = pos;
          while (pos < len && !/[\s>]/.test(source[pos])) pos++;
          attrValue = source.slice(valStart, pos);
        }
      }
      if (attrName) attrs[attrName] = attrValue;
    }
    if (tag && closed) tags.push({ tag, attrs, index: open, end: pos });
    i = pos > open ? pos : open + 1;
  }
  return tags;
}

function cspDirectives(){
  const tags = parseHtmlStartTags(html);
  const cspMeta = tags.find(entry =>
    entry.tag === 'meta' &&
    String(entry.attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy'
  );
  assert.ok(cspMeta && typeof cspMeta.attrs.content === 'string',
    'index.html must declare a Content Security Policy');
  return Object.fromEntries(cspMeta.attrs.content.split(';').map(part => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }).filter(([name]) => name));
}

test('Content Security Policy keeps executable content and network access same-origin', () => {
  const csp = cspDirectives();
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'"]);
  assert.deepEqual(csp['connect-src'], ["'self'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'none'"]);
  assert.deepEqual(csp['form-action'], ["'none'"]);
  assert.deepEqual(csp['frame-src'], ["'none'"]);
  assert.deepEqual(csp['worker-src'], ["'self'"]);
  assert.deepEqual(csp['manifest-src'], ["'self'"]);
  assert.deepEqual(csp['script-src-attr'], ["'none'"]);
  assert.equal(csp['upgrade-insecure-requests'],undefined,
    'GitHub Pages serves the app over HTTPS and all app resources are same-origin; do not upgrade localhost smoke-test requests');
  assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
  assert.ok(!csp['script-src'].includes("'unsafe-inline'"));
  assert.ok(!csp['script-src'].includes("'unsafe-eval'"));
  assert.deepEqual(csp['style-src'],["'self'"]);
  assert.deepEqual(csp['style-src-elem'],["'self'"]);
  assert.deepEqual(csp['style-src-attr'],["'none'"]);
});

test('Habit avatars use CSP-compatible property-level style updates',()=>{
  const start=app.indexOf('function makeAvatar(');
  const end=app.indexOf('/* Download helper:',start);
  assert.ok(start>=0 && end>start,'Habit avatar renderer must remain a named, directly testable boundary');
  const source=app.slice(start,end);
  assert.match(source,/avatar\.style\.background\s*=/);
  assert.match(source,/avatar\.style\.color\s*=/);
  assert.doesNotMatch(source,/el\(['"]div['"],\s*\{[^}]*\bstyle\s*[,}]/s,
    'Do not pass a style attribute through the generic element helper under style-src-attr none');
});
test('CSP blocks inline style attributes and inline style elements while allowing safe property updates',()=>{
  const csp=cspDirectives();
  assert.deepEqual(csp['style-src'],["'self'"],
    'Inline style blocks must not be allowed by the base style policy');
  assert.deepEqual(csp['style-src-elem'],["'self'"],
    'Only same-origin stylesheets and elements are allowed');
  assert.deepEqual(csp['style-src-attr'],["'none'"],
    'Inline style attributes and CSSStyleDeclaration cssText/setAttribute paths must be blocked');
  for(const directive of Object.values(csp)){
    assert.equal(directive.includes("'unsafe-inline'"),false,
      'No CSP directive may re-enable unsafe inline style or script content');
  }
  for(const sourcePath of runtimeSourcePaths){
    const source=read(sourcePath);
    assert.doesNotMatch(source,/\bstyle\s*=\s*["']/i,
      sourcePath+' must not introduce inline style attributes');
    assert.doesNotMatch(source,/\.style\.cssText\b|\.setAttribute\(\s*['"]style['"]/i,
      sourcePath+' must not bypass style-src-attr through cssText or a style attribute setter');
  }
  assert.match(theme,/root\.style\.setProperty\(name,variables\[name\]\)/,
    'the pre-paint theme bootstrap must use individual CSS custom-property updates');
  assert.doesNotMatch(theme,/document\.createElement\(['"]style['"]\)|document\.head\.appendChild\(style\)|style\.textContent/,
    'the pre-paint theme bootstrap must not generate or inject a style element');
  assert.match(settingsController,/root\.style\.setProperty\(name,value\)/,
    'the Settings controller must apply validated CSS tokens through CSSOM property updates');
  assert.doesNotMatch(settingsController,/documentRef\.createElement\(['"]style['"]\)|style\.textContent/,
    'runtime theme selection must not generate a style block');
  assert.match(settingsModel,/function buildThemeVariables\(/,
    'theme tokens must be returned as validated properties, not serialized CSS');
  assert.doesNotMatch(html,/theme-override/);
  assert.doesNotMatch(app,/theme-override|buildThemeStyle/);
  const elementHelper=app.slice(app.indexOf('function el(tag'),app.indexOf('function getModalFocusable'));
  assert.match(app,/function applyInlineStyleProperties\(element,declarations\)/,
    'legacy style declaration strings must be converted into individual CSSOM property updates');
  assert.match(elementHelper,/else if \(k === 'style'\) applyInlineStyleProperties\(e,v\);/,
    'the generic DOM helper must intercept style attributes before the generic setAttribute path');
  assert.ok(elementHelper.indexOf("k === 'style'")<elementHelper.indexOf('e.setAttribute(k, v)'),
    'style must be handled before generic attribute assignment');
  assert.match(app,/element\.style\.setProperty\(property,value\)/,
    'style values must be applied through property-level CSSOM updates');
});

test('HTML has no inline JavaScript, inline event handlers, or third-party script sources', () => {
  const tags = parseHtmlStartTags(html);
  const scriptTags = tags.filter(entry => entry.tag === 'script');
  assert.ok(scriptTags.length > 0, 'App scripts should be explicitly listed');
  for (const script of scriptTags){
    const src = script.attrs.src;
    assert.ok(src, 'Inline script blocks are prohibited');
    assert.ok(src.startsWith('./'), `Script must be served from this origin: ${src}`);
  }
  const blockedScheme = new RegExp(['java','script'].join('') + '\\s*:', 'i');
  for (const entry of tags){
    for (const [name, value] of Object.entries(entry.attrs)){
      assert.doesNotMatch(name, /^on[a-z]+$/i, `Inline event-handler attribute is prohibited: ${name}`);
      assert.doesNotMatch(value, blockedScheme, `unsafe script URL is prohibited in ${entry.tag}[${name}]`);
    }
  }
});

test('only theme bootstrap remains synchronous; one native module entry preserves app dependency order', () => {
  const scriptTags = parseHtmlStartTags(html).filter(entry => entry.tag === 'script' && entry.attrs.src);
  const sources = scriptTags.map(entry => entry.attrs.src);
  const headEnd = html.indexOf('</head>');
  assert.ok(headEnd > 0,'The document must have a closed head section');
  assert.deepEqual(sources,['./src/bootstrap/themes.js','./src/bootstrap/theme.js','./app-entry.js'],
    'Only the two pre-paint theme scripts and one application module entry may be external script tags');

  for(const [index,tag] of scriptTags.entries()){
    if(index < 2){
      assert.ok(tag.index < headEnd,'Theme bootstrap must execute in the document head');
      assert.equal('defer' in tag.attrs, false, 'Theme bootstrap scripts remain synchronous classic scripts');
      assert.equal('async' in tag.attrs, false, 'Theme bootstrap scripts remain synchronous classic scripts');
      assert.notEqual(String(tag.attrs.type || '').toLowerCase(), 'module',
        'Theme bootstrap scripts remain synchronous classic scripts');
    }else{
      assert.ok(tag.index > headEnd,'Application module entry remains in the body');
      assert.equal(String(tag.attrs.type || '').toLowerCase(), 'module',
        'Application code must load through a native module entry point');
      assert.equal('async' in tag.attrs, false,
        'Native modules defer by default; do not add async or defer attributes');
      assert.equal('defer' in tag.attrs, false,
        'Native modules defer by default; do not add async or defer attributes');
    }
  }

  assert.match(app,/^import \{ HABIT_PACKS \} from '\.\/data\/packs\.mjs';/m,
    'App orchestration must import the habit-pack catalogue as a named ESM dependency');
  assert.doesNotMatch(app,/window\.HABIT_PACKS/,
    'The app must not read the retired habit-pack global');
  assert.match(packs,/export const HABIT_PACKS\s*=/,
    'The catalogue must be a named module export');
  assert.doesNotMatch(packs,/\bwindow\b|\bglobalThis\b/,
    'The catalogue module must not publish a browser global');
  assert.doesNotMatch(appEntry,/packs\.js|packs\.mjs/,
    'Habit packs must be reached through app.js rather than entrypoint side effects');

  assert.deepEqual(appEntryImports,['./src/app.js'],
    'The single module entry point must delegate the complete dependency graph to app.js');
  for(const dependency of [
    "import { LocalDiagnostics } from './utils/local-diagnostics.mjs';",
    "import { HabitStorage, setStorageAdapterForTests, createIndexedDBStorage } from './stores/storage.mjs';",
    "import { createBackupStore } from './stores/backup-store.mjs';",
    "import { createBackupInspector } from './utils/backup-inspector.mjs';",
    "import { HabitTrackerBuild } from '../release-version.mjs';"
  ]) assert.ok(app.includes(dependency),'app.js must import '+dependency);
  assert.equal(moduleOrderIndex('./src/app.js'),0);
  assert.match(releaseVersion,/^export const HabitTrackerBuild = Object\.freeze\(/m);


  const assets=discoverAssets(root);
  assert.ok(assets.includes('./app-entry.js'),'PWA discovery must include the application module entry');
  assert.ok(assets.includes('./src/views/backup-view.mjs'),'PWA discovery must include the transitive Backup View module');
  assert.ok(!assets.includes('./backup-view.js'),'The retired classic Backup View script must not enter the app shell');
  assert.ok(assets.includes('./src/controllers/stats-controller-state.mjs'),'PWA discovery must include the transitive StatsControllerState module');
  assert.ok(assets.includes('./src/controllers/today-controller-state.mjs'),'PWA discovery must include the transitive TodayControllerState module');
  assert.ok(!assets.includes('./today-controller-state.js'),'The retired classic TodayControllerState script must not enter the app shell');
  assert.ok(assets.includes('./src/controllers/todo-controller-state.mjs'),'PWA discovery must include the transitive TodoControllerState module');
  assert.ok(!assets.includes('./todo-controller-state.js'),'The retired classic TodoControllerState script must not enter the app shell');
  assert.equal(fs.existsSync(path.join(root,'todo-controller-state.js')),false,
    'the obsolete classic TodoControllerState file must be removed after the ESM migration');
  assert.ok(!assets.includes('./stats-controller-state.js'),'The retired classic StatsControllerState script must not enter the app shell');
  assert.ok(assets.includes('./src/views/todo-view.mjs'),'PWA discovery must include the transitive To-Do View module');
  assert.ok(!assets.includes('./todo-view.js'),'The retired classic To-Do View script must not enter the app shell');
  assert.ok(assets.includes('./src/views/todo-form-view.mjs'),'PWA discovery must include the transitive To-Do Form View module');
  assert.ok(!assets.includes('./todo-form-view.js'),'The retired classic To-Do Form View script must not enter the app shell');
  assert.ok(assets.includes('./src/views/today-view.mjs'),'PWA discovery must include the transitive Today View module');
  assert.ok(!assets.includes('./today-view.js'),'The retired classic Today View script must not enter the app shell');
  assert.ok(assets.includes('./src/views/habit-form-view.mjs'),'PWA discovery must include the transitive Habit Form View module');
  assert.ok(!assets.includes('./habit-form-view.js'),'The retired classic Habit Form View script must not enter the app shell');
  assert.ok(assets.includes('./src/views/settings-view.mjs'),'PWA discovery must include the transitive Settings View module');
  assert.ok(!assets.includes('./settings-view.js'),'The retired classic Settings View script must not enter the app shell');
  assert.ok(assets.includes('./src/views/floating-action-view.mjs'),'PWA discovery must include the transitive Floating Action View module');
  assert.ok(!assets.includes('./floating-action-view.js'),'The retired classic Floating Action View script must not enter the app shell');
  assert.ok(assets.includes('./src/views/onboarding-view.mjs'),'PWA discovery must include the transitive Onboarding View module');
  assert.ok(!assets.includes('./onboarding-view.js'),'The retired classic Onboarding View script must not enter the app shell');
  assert.ok(assets.includes('./src/controllers/pwa-install-controller.mjs'),'PWA discovery must include the transitive PWA Install Controller module');
  assert.ok(!assets.includes('./pwa-install-controller.js'),'The retired classic PWA Install Controller script must not enter the app shell');
  assert.ok(assets.includes('./src/utils/view-scroll-lifecycle.mjs'),'PWA discovery must include the transitive ViewScrollLifecycle module');
  assert.ok(!assets.includes('./view-scroll-lifecycle.js'),'The retired classic ViewScrollLifecycle script must not enter the app shell');
  assert.ok(assets.includes('./src/utils/modal-lifecycle.mjs'),'PWA discovery must include the transitive ModalLifecycle module');
  assert.ok(!assets.includes('./modal-lifecycle.js'),'The retired classic ModalLifecycle script must not enter the app shell');
  assert.ok(assets.includes('./src/utils/local-diagnostics.mjs'),'PWA discovery must include the transitive Local Diagnostics module');
  assert.ok(!assets.includes('./local-diagnostics.js'),'The retired classic Local Diagnostics script must not enter the app shell');
  assert.ok(assets.includes('./src/data/packs.mjs'),'PWA discovery must include the transitive Habit Packs module');
  assert.ok(!assets.includes('./packs.js'),'The removed classic Habit Packs script must not enter the app shell');
  for(const source of appEntryImports){
    assert.ok(assets.includes(source),'PWA discovery must precache module dependency ' + source);
  }

  assert.match(themes,/const THEMES\s*=/,
    'First synchronous bootstrap defines the immutable theme preset catalog');
  assert.match(themes,/Object\.defineProperty\(window,'HABIT_THEMES'/,
    'The theme catalog global must be exposed as a non-writable property');
  assert.match(themes,/deepFreezeTheme\(THEMES\)/,
    'The built-in theme catalog must be recursively frozen before exposure');
  assert.match(theme,/window\.HABIT_THEMES/,
    'Second synchronous bootstrap consumes the theme preset catalog');
  assert.match(theme,/document\.documentElement\.setAttribute\('data-theme', resolved\)/,
    'Saved/system theme must apply synchronously before the module entry');
  assert.match(theme,/applyThemeVariables\(theme,resolved\)/,
    'Validated theme properties must be applied during synchronous bootstrap');
  assert.doesNotMatch(theme,/document\.createElement\(['"]style['"]\)|document\.head\.appendChild\(style\)/,
    'The synchronous theme bootstrap must not generate an inline style element');
});
test('Custom habit taxonomy is bounded, persisted in metadata and included in the offline module graph',()=>{
  assert.match(app,/^import \{ HabitTaxonomyModel \} from '\.\/models\/habit-taxonomy-model\.mjs';/m);
  assert.match(habitTaxonomyModel,/MAX_CUSTOM_CATEGORIES=20/);
  assert.match(habitTaxonomyModel,/MAX_HABIT_TAGS=8/);
  assert.match(app,/function getHabitCategories\(\)/);
  assert.match(app,/tags:\s*HabitTaxonomyModel\.sanitizeTags\(h\.tags\)/);
  assert.match(app,/h\.tags = HabitTaxonomyModel\.sanitizeTags\(h\.tags\)/);
  assert.match(app,/customCategories,\n      userName:/);
  assert.match(app,/const customCategories=HabitTaxonomyModel\.sanitizeCustomCategories\(parsed\.meta\.customCategories\)/);
  assert.match(app,/state\.customCategories=HabitTaxonomyModel\.sanitizeCustomCategories\(state\.customCategories\)/);
  assert.match(app,/function collectExportSnapshot\(/);
  assert.match(app,/meta:\s*\{\s*\.\.\.snapshotState/);
  assert.match(habitFormModel,/HabitTaxonomyModel\.parseTagText/);
  assert.match(todayModel,/habit\.tags/);
  assert.match(todayViewModule,/class:'habit-tag'/);
  assert.match(statsView,/Search by habit, category or tag/);
  assert.match(settingsView,/setting-remove-category-/);
  assert.match(settingsController,/function addHabitCategory\(/);
  assert.match(settingsController,/function removeHabitCategory\(/);
  assert.match(generatedSw,/\.\/src\/models\/habit-taxonomy-model\.mjs/,
    'The taxonomy sanitizer must be available offline');
});

test('Weekly review proposals require an explicit Habit Form save and never write application state directly',()=>{
  assert.match(statsController,/function computeHabitAdjustmentSuggestions\(/);
  assert.match(statsView,/openHabitForm\(proposed\)/);
  assert.match(statsView,/Save approves the change; Cancel leaves the current habit unchanged/);
  assert.doesNotMatch(statsView,/commitHabitDraft|saveMeta\(|activityStore\.set\(/,
    'Stats View must only open the existing editor; the editor owns persistence');
  assert.match(habitFormController,/function saveHabit\(/);
  assert.match(statsModel,/previous full weeks/);
});

test('Per-habit consistency analytics remain read-only, bounded and explicit about historical schedule limits',()=>{
  assert.match(statsModel,/function computeHabitConsistencyTrend\(/);
  assert.match(statsModel,/Math\.max\(4,Math\.min\(52,requestedWeeks\)\)/,
    'Consistency trend windows must remain bounded');
  assert.match(statsModel,/scheduleBasis:'current'/);
  assert.match(statsModel,/Past weeks use the current saved schedule/);
  assert.match(statsController,/function getHabitConsistencyTrend\(/);
  assert.match(statsView,/getHabitConsistencyTrend\(habit,today,\{windowWeeks:12\}\)/);
  assert.doesNotMatch(statsView,/activityStore\.set\(|saveMeta\(|commitHabitDraft/,
    'Stats View may render history but must not persist activity or habit changes');
  assert.match(activityStore,/function listForHabit\(/);
  assert.match(activityStore,/function get\(/);
});

test('Widget snapshot export is isolated from full backups and only receives the safe public projection',()=>{
  const widgetModel=read('src/models/widget-snapshot-model.mjs');
  const backupController=read('src/controllers/backup-controller.mjs');
  const settingsView=read('src/views/settings-view.mjs');
  assert.ok(widgetModel.includes("type: 'habit-tracker.widget-snapshot'"));
  assert.ok(widgetModel.includes('dailyHabits'));
  assert.ok(widgetModel.includes('weeklyHabits'));
  assert.ok(widgetModel.includes('tasks'));
  assert.ok(widgetModel.includes('selectDueTasks'));
  assert.ok(widgetModel.includes('selectCompletedTasksForMonth'));
  assert.doesNotMatch(widgetModel,/noteKey|notePrefix|goalStore|backupStore|vault/i,
    'the widget projection must not include notes, goal event stores, backups or vault data');
  assert.ok(backupController.includes('function exportWidgetSnapshot(){'));
  assert.ok(backupController.includes("navigator.share({files:[file],title:'Habit Tracker Widget Snapshot'})"));
  assert.ok(settingsView.includes('setting-export-widget-snapshot'));
  const exportStart=backupController.indexOf('function exportWidgetSnapshot(){');
  const exportEnd=backupController.indexOf('async function openExportSheet()',exportStart);
  assert.ok(exportStart>=0 && exportEnd>exportStart,'widget export method should be isolated from full backup export');
  assert.equal(backupController.slice(exportStart,exportEnd).includes('writeSnapshot('),false,
    'a widget export must not write or rotate automatic restore points');
});

test('All runtime modules avoid dynamic code execution, unsafe HTML parsing and outbound loaders',()=>{
  for(const sourcePath of securityRuntimePaths){
    const source=read(sourcePath);
    assert.doesNotMatch(source,/\beval\s*\(/,sourcePath+' must not use eval()');
    assert.doesNotMatch(source,/\b(?:new\s+)?Function\s*\(/,sourcePath+' must not construct executable functions');
    assert.doesNotMatch(source,/\bdocument\.write(?:ln)?\s*\(/,sourcePath+' must not use document.write()');
    assert.doesNotMatch(source,/\.insertAdjacentHTML\s*\(/,sourcePath+' must not inject HTML strings');
    assert.doesNotMatch(source,/\.createContextualFragment\s*\(/,sourcePath+' must not parse HTML fragments');
    assert.doesNotMatch(source,/\bnew\s+DOMParser\s*\(/,sourcePath+' must not parse untrusted HTML documents');
    assert.doesNotMatch(source,/\b(?:window\s*\.\s*)?(?:setTimeout|setInterval)\s*\(\s*(['"]|\x60)/,
      sourcePath+' must not pass source strings to timer APIs');
    assert.doesNotMatch(source,/\bnew\s+Image\s*\(/,sourcePath+' must not create implicit outbound image requests');
    assert.doesNotMatch(source,/\bimport\s*\(\s*(['"])\s*(?:https?:)?\/\//i,
      sourcePath+' must not dynamically import remote modules');
    assert.doesNotMatch(source,/data:(?:text\/html|application\/xhtml\+xml|(?:text|application)\/(?:x-)?javascript|image\/svg\+xml)/i,
      sourcePath+' must not embed executable data URLs');
    assert.doesNotMatch(source,/javascript\s*:/i,sourcePath+' must not contain javascript: URLs');
    assert.doesNotMatch(source,/\b(?:srcdoc)\s*=/i,sourcePath+' must not assign iframe srcdoc');
    assert.doesNotMatch(source,/document(?:Ref)?\.createElement\s*\(\s*['"]style['"]\s*\)|\.textContent\s*=\s*[^;\n]*style/i,
      sourcePath+' must not create or populate executable inline style elements');

    const htmlAssignments=[...source.matchAll(/(?:\.innerHTML|\[\s*['"]innerHTML['"]\s*\])\s*(?:=|\+=)\s*([^;\n]+);/g)];
    for(const [,value] of htmlAssignments){
      assert.equal(value.trim(),"''",
        sourcePath+' may only clear an existing mount with innerHTML, never inject content');
    }
  }

  const tags=parseHtmlStartTags(html);
  assert.equal(tags.some(entry=>Object.hasOwn(entry.attrs,'srcdoc')),false,
    'the app shell must not include iframe srcdoc markup');
  for(const entry of tags){
    for(const [name,value] of Object.entries(entry.attrs)){
      assert.doesNotMatch(value,/data:(?:text\/html|application\/xhtml\+xml|(?:text|application)\/(?:x-)?javascript|image\/svg\+xml)/i,
        'HTML attributes must not contain executable data URLs: '+entry.tag+'['+name+']');
    }
  }
});

test('StatsController and StatsControllerState are named ESM dependencies in PWA precache',()=>{
  assert.match(app,/^import \{ createStatsController \} from '\.\/controllers\/stats-controller\.mjs';/m);
  assert.match(app,/const statsController=createStatsController\(\{/);
  assert.match(statsController,/^export function createStatsController\(/m);
  assert.match(statsController,/import \{ createStatsControllerState \} from '\.\/stats-controller-state\.mjs';/);
  assert.match(statsController,/const controllerState=createStatsControllerState\(\);/);
  assert.match(statsControllerState,/^export function createStatsControllerState\(/m);
  assert.ok(generatedSw.includes('./src/controllers/stats-controller.mjs'));
  assert.ok(generatedSw.includes('./src/controllers/stats-controller-state.mjs'));
  assert.doesNotMatch(appEntry,/stats-controller-state\.js|stats-controller-state\.mjs|stats-controller\.mjs/);
  assert.ok(app.includes("import('./views/stats-view.mjs')"));
  assert.ok(app.includes('const statsViewAdapter=Object.freeze('));
  assert.doesNotMatch(app,/^import .*views\/stats-view\.mjs/m);
  assert.ok(generatedSw.includes('./src/views/stats-view.mjs'),
    'the lazily loaded Stats View must remain available offline');
  assert.ok(app.includes('async function renderStats(view,generation){'));
  assert.ok(app.includes('await loadStatsViewModule();'));
  assert.ok(app.includes('return statsController.render(view);'));
  assert.doesNotMatch(app,/let statsPreferences\s*=/);
  assert.match(statsController,/let statsPreferences=settingsModel\.defaultStatsPreferences\(\)/);
  assert.match(statsController,/get statsPreferences\(\)\{return statsPreferences;\}/);
});

test('Floating Action View is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ renderFloatingActionView \} from '\.\/views\/floating-action-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitFloatingActionView/);
  assert.match(app, /renderFloatingActionView\(host,\{/);
  assert.match(floatingActionView, /^export function renderFloatingActionView\(/m);
  assert.doesNotMatch(floatingActionView, /window\.HabitFloatingActionView|globalThis\.HabitFloatingActionView/);
  assert.ok(generatedSw.includes('./src/views/floating-action-view.mjs'));
  assert.doesNotMatch(appEntry, /floating-action-view\.js|floating-action-view\.mjs/);
});

test('Onboarding View is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ renderOnboardingView \} from '\.\/views\/onboarding-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitOnboardingView/);
  assert.match(app, /renderOnboardingView\(view,/);
  assert.match(onboardingView, /^export function renderOnboardingView\(/m);
  assert.doesNotMatch(onboardingView, /window\.HabitOnboardingView|globalThis\.HabitOnboardingView/);
  assert.ok(generatedSw.includes('./src/views/onboarding-view.mjs'));
  assert.doesNotMatch(appEntry, /onboarding-view\.js|onboarding-view\.mjs/);
});

test('PWA Install Controller is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ createPwaInstallController \} from '\.\/controllers\/pwa-install-controller\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitPWAInstall/);
  assert.match(app, /const pwaInstallController = createPwaInstallController\(/);
  assert.match(pwaInstallController, /^export function createPwaInstallController\(/m);
  assert.doesNotMatch(pwaInstallController, /window\.HabitPWAInstall|globalThis\.HabitPWAInstall/);
  assert.ok(generatedSw.includes('./src/controllers/pwa-install-controller.mjs'));
  assert.doesNotMatch(appEntry, /pwa-install-controller\.js|pwa-install-controller\.mjs/);
});

test('ViewScrollLifecycle is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ createViewScrollLifecycle \} from '\.\/utils\/view-scroll-lifecycle\.mjs';/m);
  assert.doesNotMatch(app, /window\.ViewScrollLifecycle/);
  assert.match(app, /const viewScrollLifecycle = createViewScrollLifecycle\(\{ window \}\);/);
  assert.match(viewScrollLifecycle, /^export function createViewScrollLifecycle\(/m);
  assert.doesNotMatch(viewScrollLifecycle, /window\.ViewScrollLifecycle|globalThis\.ViewScrollLifecycle/);
  assert.ok(generatedSw.includes('./src/utils/view-scroll-lifecycle.mjs'));
  assert.doesNotMatch(appEntry, /view-scroll-lifecycle\.js|view-scroll-lifecycle\.mjs/);
});

test('ModalLifecycle is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ createModalLifecycle \} from '\.\/utils\/modal-lifecycle\.mjs';/m);
  assert.doesNotMatch(app, /window\.ModalLifecycle/);
  assert.match(app, /const modalLifecycle = createModalLifecycle\(\{ document, window \}\);/);
  assert.match(modalLifecycle, /^export function createModalLifecycle\(/m);
  assert.doesNotMatch(modalLifecycle, /window\.ModalLifecycle|globalThis\.ModalLifecycle/);
  assert.ok(generatedSw.includes('./src/utils/modal-lifecycle.mjs'));
  assert.doesNotMatch(appEntry, /modal-lifecycle\.js|modal-lifecycle\.mjs/);
});

test('Local Diagnostics is a named ESM dependency with no browser global facade', () => {
  assert.match(localDiagnostics, /^export const CAPACITY\s*=\s*50;/m);
  assert.match(localDiagnostics, /^export const EVENT_CODES\s*=\s*Object\.freeze\(/m);
  assert.match(localDiagnostics, /^export function createLocalDiagnostics\(/m);
  assert.match(localDiagnostics, /^export const LocalDiagnostics = createLocalDiagnostics\(\);/m);
  assert.doesNotMatch(localDiagnostics,/window\.HabitDiagnostics|globalThis\.HabitDiagnostics|__HT_TEST_STORAGE_BRIDGE__/);
  assert.match(app,/^import \{ LocalDiagnostics \} from '\.\/utils\/local-diagnostics\.mjs';/m);
  assert.doesNotMatch(app,/window\.HabitDiagnostics/);
  assert.ok(generatedSw.includes('./src/utils/local-diagnostics.mjs'));
  assert.doesNotMatch(appEntry,/local-diagnostics\.js|local-diagnostics\.mjs/);
});

test('Backup Controller and View are named ESM dependencies and are transitively precached',()=>{
  assert.ok(app.includes("import('./utils/backup-crypto.mjs')"));
  assert.ok(storage.includes("import('../utils/backup-crypto.mjs')"));
  assert.doesNotMatch(app,/^import .*backup-crypto\.mjs/m);
  assert.doesNotMatch(storage,/^import .*backup-crypto\.mjs/m);
  assert.match(app,/^import \{ createBackupController \} from '\.\/controllers\/backup-controller\.mjs';/m);
  assert.match(app,/const backupController = createBackupController\(\{/);
  assert.ok(app.includes("import('./views/backup-view.mjs')"));
  assert.ok(app.includes('renderExportSheet:async(...args)'));
  assert.match(backupController,/await view\.renderExportSheet\(/);
  assert.match(backupController,/await view\.renderRestoreCenter\(/);
  assert.match(backupController,/^export function createBackupController\(/m);
  assert.doesNotMatch(backupController,/window\.HabitBackupController|globalThis\.HabitBackupController/);
  assert.doesNotMatch(app,/window\.HabitBackupController|window\.HabitBackupCrypto/);
  assert.doesNotMatch(appEntry,/backup-controller\.js|backup-controller\.mjs|backup-crypto\.js|backup-crypto\.mjs/);
  assert.ok(generatedSw.includes('./src/controllers/backup-controller.mjs'));
  assert.ok(generatedSw.includes('./src/utils/backup-crypto.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/backup-controller\.js|\.\/backup-crypto\.js/);
  assert.ok(app.includes("import('./views/backup-view.mjs')"));
  assert.match(backupView,/^export function renderExportSheet\(/m);
  assert.match(backupView,/^export function renderRestoreCenter\(/m);
  assert.doesNotMatch(backupView,/window\.HabitBackupView|globalThis\.HabitBackupView/);
  assert.doesNotMatch(app,/window\.HabitBackupView/);
  assert.ok(generatedSw.includes('./src/views/backup-view.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/backup-view\.js/);
});

test('Habit Form View is a named ESM dependency and is included in PWA precache', () => {
  const exports = [
    'renderSheetChrome','renderSummary','renderSchedulePanel','renderTimePanel',
    'renderCategoryPanel','renderTrackingPanel','renderIconPanel',
    'renderColorPanel','renderStartDatePanel'
  ];
  for (const name of exports) {
    assert.ok(habitFormViewModule.includes('function ' + name + '('),
      name + ' must remain a function in the ESM module');
    assert.ok(app.includes(name.replace(/^render/,'renderHabitForm')),
      name + ' must be wired into app.js with an explicit import');
  }
  assert.match(app,/from '\.\/views\/habit-form-view\.mjs';/);
  assert.doesNotMatch(app,/window\.HabitFormView/);
  assert.doesNotMatch(habitFormViewModule,/window\.HabitFormView|globalThis\.HabitFormView/);
  assert.ok(generatedSw.includes('./src/views/habit-form-view.mjs'));
  assert.ok(!generatedSw.includes('./habit-form-view.js'));
  assert.doesNotMatch(appEntry,/habit-form-view\.js|habit-form-view\.mjs/);
});

test('Habit Form Controller owns the form workflow and is included in PWA precache',()=>{
  assert.match(app,/^import \{ createHabitFormController \} from '\.\/controllers\/habit-form-controller\.mjs';/m);
  assert.match(app,/const habitFormController = createHabitFormController\(\{/);
  assert.match(app,/async function openHabitForm\(habit\)/,
    'opening an existing habit must await history locks before handing off to the form controller');
  assert.match(app,/await getHabitFormHistoryLocksAsync\(habit\.id\)/);
  assert.match(app,/habitFormController\.open\(habit,historyLocks\)/);
  assert.match(habitFormController,/^export function createHabitFormController\(/m);
  assert.doesNotMatch(habitFormController,/window\.HabitFormController|globalThis\.HabitFormController/);
  assert.ok(generatedSw.includes('./src/controllers/habit-form-controller.mjs'));
  for(const legacy of [
    'function updateSloExplanation(',
    'function updateTrackingUI(',
    'function updateGoalDirectionUI(',
    'function saveHabit('
  ]) assert.equal(app.includes(legacy),false,legacy+' must be owned by HabitFormController');
  assert.doesNotMatch(app,/renderHabitForm(?:SheetChrome|Summary|SchedulePanel|TrackingPanel|TimePanel|CategoryPanel|IconPanel|ColorPanel|StartDatePanel)\(c,/);
  assert.match(app,/function getHabitFormHistoryLocks\(habitId\)/);
  assert.match(app,/function commitHabitDraft\(draft,isEdit\)/);
  assert.match(app,/function updateHabitStatus\(habitId,field,value\)/);
});

test('Today View is a named ESM dependency and is included in PWA precache', () => {
  for (const name of [
    'renderHeader','renderProgress','renderFilters','renderCarousel',
    'renderBackupBanner','renderEmptyState','renderArchivedSection'
  ]) {
    assert.ok(todayViewModule.includes(name),name + ' must be exported from Today View');
  }
  for (const alias of [
    'renderTodayViewHeader','renderTodayViewProgress','renderTodayViewFilters',
    'renderTodayViewCarousel','renderTodayViewBackupBanner',
    'renderTodayViewEmptyState','renderTodayViewArchivedSection'
  ]) assert.ok(app.includes(alias),alias + ' must be imported by app.js');
  assert.doesNotMatch(app,/window\.HabitTodayView/);
  assert.doesNotMatch(todayViewModule,/window\.HabitTodayView|globalThis\.HabitTodayView/);
  assert.ok(generatedSw.includes('./src/views/today-view.mjs'));
  assert.ok(!generatedSw.includes('./today-view.js'));
  assert.doesNotMatch(appEntry,/today-view\.js|today-view\.mjs/);
});

test('Today Controller owns Today page orchestration and is included in PWA precache',()=>{
  assert.match(app,/^import \{ createTodayController \} from '\.\/controllers\/today-controller\.mjs';/m);
  assert.match(app,/const todayController = createTodayController\(\{/);
  assert.match(app,/todayController\.render\(view\)/);
  assert.match(todayController,/^export function createTodayController\(/m);
  assert.doesNotMatch(todayController,/window\.HabitTodayController|globalThis\.HabitTodayController/);
  assert.ok(generatedSw.includes('./src/controllers/today-controller.mjs'));
  for(const legacy of [
    'function filterTodayHabits(',
    'function getTodayViewDate(',
    'function buildTodayCarouselSlides(',
    'function renderToday(view)',
    'function renderHabitRow('
  ]) assert.equal(app.includes(legacy),false,legacy+' must be owned outside app.js');
  assert.match(todayViewModule,/function renderHabitRow\(/);
  assert.match(todayViewModule,/renderHabitRow\s*\n\};/);
});

test('TodayControllerState is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ createTodayControllerState \} from '\.\/controllers\/today-controller-state\.mjs';/m);
  assert.match(app, /const todayControllerState = createTodayControllerState\(\);/);
  assert.doesNotMatch(app, /window\.TodayControllerState/);
  assert.match(todayControllerStateModule, /^export function createTodayControllerState\(/m);
  assert.doesNotMatch(todayControllerStateModule, /window\.TodayControllerState|globalThis\.TodayControllerState/);
  assert.ok(generatedSw.includes('./src/controllers/today-controller-state.mjs'));
  assert.ok(!generatedSw.includes('./today-controller-state.js'));
  assert.doesNotMatch(appEntry, /today-controller-state\.js|today-controller-state\.mjs/);
});

test('To-Do View is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ renderTodoView, renderTodayReminderRow \} from '\.\/views\/todo-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.TodoView/);
  assert.match(app,/renderAddAction:\(\)=>createInlineAddAction\('todo'\)/);
  assert.match(todoViewModule, /^export function renderTodoView\(/m);
  assert.match(todoViewModule, /^export function renderTodayReminderRow\(/m);
  assert.doesNotMatch(todoViewModule, /window\.TodoView|globalThis\.TodoView/);
  assert.ok(generatedSw.includes('./src/views/todo-view.mjs'));
  assert.ok(!generatedSw.includes('./todo-view.js'));
  assert.doesNotMatch(appEntry, /todo-view\.js|todo-view\.mjs/);
});

test('To-Do Form View is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app, /^import \{ renderTodoFormView \} from '\.\/views\/todo-form-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.TodoFormView/);
  assert.match(app, /formView:Object\.freeze\(\{render:renderTodoFormView\}\)/);
  assert.match(todoFormViewModule, /^export function renderTodoFormView\(/m);
  assert.doesNotMatch(todoFormViewModule, /window\.TodoFormView|globalThis\.TodoFormView/);
  assert.ok(generatedSw.includes('./src/views/todo-form-view.mjs'));
  assert.ok(!generatedSw.includes('./todo-form-view.js'));
  assert.doesNotMatch(appEntry, /todo-form-view\.js|todo-form-view\.mjs/);
});

test('SettingsModel, SettingsView and SettingsController are named ESM dependencies in PWA precache',()=>{
  assert.match(app,/import \{ SettingsModel \} from '\.\/models\/settings-model\.mjs';/);
  assert.doesNotMatch(app,/window\.SettingsModel/);
  assert.match(settingsModel,/export const SettingsModel = Object\.freeze/);
  assert.doesNotMatch(settingsModel,/global\.SettingsModel/);
  assert.ok(generatedSw.includes('./src/models/settings-model.mjs'));
  assert.doesNotMatch(appEntry,/settings-model\.js|settings-model\.mjs/,
    'SettingsModel is a direct application dependency, not a legacy entrypoint side effect');
  assert.match(app,/renderSettingsView,[\s\S]*renderIOSInstallGuide as renderSettingsIOSInstallGuide[\s\S]*from '\.\/views\/settings-view\.mjs';/);
  assert.match(app,/^import \{ createSettingsController \} from '\.\/controllers\/settings-controller\.mjs';/m);
  assert.match(app,/const settingsController=createSettingsController\(\{/);
  assert.doesNotMatch(app,/window\.HabitSettingsView/);
  assert.match(settingsView,/^export function renderSettingsView\(/m);
  assert.match(settingsView,/^export function renderTextSizePicker\(/m);
  assert.doesNotMatch(settingsView,/window\.HabitSettingsView|globalThis\.HabitSettingsView/);
  assert.match(settingsController,/^export function createSettingsController\(/m);
  assert.doesNotMatch(settingsController,/window\.HabitSettingsController|globalThis\.HabitSettingsController/);
  assert.ok(generatedSw.includes('./src/views/settings-view.mjs'));
  assert.ok(generatedSw.includes('./src/controllers/settings-controller.mjs'));
  assert.ok(!generatedSw.includes('./settings-view.js'));
  assert.doesNotMatch(appEntry,/settings-view\.js|settings-view\.mjs|settings-controller\.mjs/);
  assert.match(app,/function renderSettings\(view\)\s*\{\s*return settingsController\.renderSettings\(view\);\s*\}/);
  assert.doesNotMatch(app,/function openTextSizePicker\(\)\s*\{\s*modalLifecycle\.captureFocusRestore/);
  assert.doesNotMatch(app,/function openThemePresetPicker\(\)\s*\{\s*modalLifecycle\.captureFocusRestore/);
  assert.doesNotMatch(app,/function openAccentPicker\(\)\s*\{\s*modalLifecycle\.captureFocusRestore/);
  assert.match(settingsController,/setWeekStart/);
  assert.match(settingsController,/setHapticsEnabled/);
  assert.match(settingsController,/setGraceEnabled/);
});

test('TodayModel is a named ESM dependency and is included in PWA precache',()=>{
  assert.match(app,/import \{ TodayModel \} from '\.\/models\/today-model\.mjs';/);
  assert.doesNotMatch(app,/window\.TodayModel/);
  assert.match(todayModel,/export const TodayModel = Object\.freeze/);
  assert.doesNotMatch(todayModel,/global\.TodayModel/);
  assert.ok(generatedSw.includes('./src/models/today-model.mjs'));
  assert.doesNotMatch(appEntry,/today-model\.js|today-model\.mjs/,
    'TodayModel must be loaded through the app static import graph');
});
 
test('HabitFormModel is a named ESM dependency and is included in PWA precache',()=>{
  assert.ok(app.includes("import { HabitFormModel } from './models/habit-form-model.mjs';"));
  assert.doesNotMatch(app,/window\.HabitFormModel/);
  assert.match(habitFormModel,/export const HabitFormModel = Object\.freeze/);
  assert.doesNotMatch(habitFormModel,/global\.HabitFormModel/);
  assert.ok(generatedSw.includes('./src/models/habit-form-model.mjs'));
  assert.doesNotMatch(appEntry,/habit-form-model\.js|habit-form-model\.mjs/,
    'HabitFormModel must be loaded through the app static import graph');
});

test('TodoModel is a named ESM dependency and is included in PWA precache',()=>{
  assert.ok(app.includes("import { TodoModel } from './models/todo-model.mjs';"));
  assert.doesNotMatch(app,/window\.TodoModel/);
  assert.match(todoModel,/export const TodoModel\s*=\s*Object\.freeze/);
  assert.doesNotMatch(todoModel,/global\.TodoModel/);
  assert.ok(generatedSw.includes('./src/models/todo-model.mjs'));
  assert.doesNotMatch(appEntry,/todo-model\.js|todo-model\.mjs/,
    'TodoModel must be loaded through the app static import graph');
});

test('CalendarHistoryModel is a named ESM dependency and is included in PWA precache', () => {
  assert.ok(app.includes("import { CalendarHistoryModel } from './models/calendar-history-model.mjs';"));
  assert.doesNotMatch(app,/window\.CalendarHistoryModel/);
  assert.match(calendarHistoryModel,/export const CalendarHistoryModel = Object\.freeze/);
  assert.doesNotMatch(calendarHistoryModel,/global\.CalendarHistoryModel/);
  assert.ok(generatedSw.includes('./src/models/calendar-history-model.mjs'));
  assert.doesNotMatch(appEntry,/calendar-history-model\.js|calendar-history-model\.mjs/,
    'CalendarHistoryModel must be loaded through the app static import graph');
  assert.doesNotMatch(app,/function openCalendar\(habitId\)/);
  assert.match(app,/openCalendar:habitDetailController\.openCalendar/);
});

test('Calendar View is a named ESM dependency and is included in PWA precache', () => {
  assert.match(app,/^import \{ openCalendarView \} from '\.\/views\/calendar-view\.mjs';/m);
  assert.match(app,/calendarView:Object\.freeze\(\{\s*open:openCalendarView\s*\}\)/);
  assert.doesNotMatch(app,/window\.HabitCalendarView/);
  assert.match(calendarView,/^export function openCalendarView\(/m);
  assert.doesNotMatch(calendarView,/window\.HabitCalendarView|globalThis\.HabitCalendarView/);
  assert.doesNotMatch(appEntry,/calendar-view\.js|calendar-view\.mjs/);
  assert.ok(generatedSw.includes('./src/views/calendar-view.mjs'));
  assert.ok(!generatedSw.includes('./calendar-view.js'));
  assert.match(habitDetailController,/return calendarView\.open\(habitId,getCalendarContext\(\),initialDate\)/);
});

test('Todo Controller is a named ESM dependency and is transitively precached',()=>{
  assert.match(app,/^import \{ createTodoController \} from '\.\/controllers\/todo-controller\.mjs';/m);
  assert.match(app,/const todoController = createTodoController\(\{/);
  assert.match(todoController,/^export function createTodoController\(/m);
  assert.doesNotMatch(todoController,/window\.TodoController|globalThis\.TodoController/);
  assert.doesNotMatch(app,/window\.TodoController/);
  assert.doesNotMatch(appEntry,/todo-controller\.js|todo-controller\.mjs/);
  assert.ok(generatedSw.includes('./src/controllers/todo-controller.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/todo-controller\.js/);
});

test('TodoControllerState is a named ESM dependency and is included in PWA precache',()=>{
  assert.match(app,/^import \{ createTodoControllerState \} from '\.\/controllers\/todo-controller-state\.mjs';/m);
  assert.match(app,/const todoControllerState = createTodoControllerState\(formatLocalDate\(todayDate\(\)\)\);/);
  assert.doesNotMatch(app,/window\.TodoControllerState/);
  assert.match(todoControllerStateModule,/^export function createTodoControllerState\(/m);
  assert.doesNotMatch(todoControllerStateModule,/window\.TodoControllerState|globalThis\.TodoControllerState/);
  assert.doesNotMatch(appEntry,/todo-controller-state\.js|todo-controller-state\.mjs/);
  assert.ok(generatedSw.includes('./src/controllers/todo-controller-state.mjs'));
  assert.ok(!generatedSw.includes('./todo-controller-state.js'));
});

test('Habit Detail View is a named ESM dependency and is included in PWA precache',()=>{
  assert.match(app,/^import \{\s*renderTrackingEntry as renderHabitTrackingEntry,\s*renderQuickBackfill as renderHabitQuickBackfill\s*\} from '\.\/views\/habit-detail-view\.mjs';/m);
  assert.match(app,/view:Object\.freeze\(\{\s*renderTrackingEntry:renderHabitTrackingEntry,\s*renderQuickBackfill:renderHabitQuickBackfill\s*\}\)/);
  assert.doesNotMatch(app,/window\.HabitDetailView/);
  assert.match(habitDetailView,/^export function renderTrackingEntry\(/m);
  assert.match(habitDetailView,/^export function renderQuickBackfill\(/m);
  assert.doesNotMatch(habitDetailView,/window\.HabitDetailView|globalThis\.HabitDetailView/);
  assert.doesNotMatch(appEntry,/habit-detail-view\.js|habit-detail-view\.mjs/);
  assert.ok(generatedSw.includes('./src/views/habit-detail-view.mjs'));
  assert.ok(!generatedSw.includes('./habit-detail-view.js'));
});

test('Habit Detail Controller is a named ESM dependency and is transitively precached',()=>{
  assert.match(app,/^import \{ createHabitDetailController \} from '\.\/controllers\/habit-detail-controller\.mjs';/m);
  assert.match(app,/const habitDetailController = createHabitDetailController\(\{/);
  assert.doesNotMatch(app,/window\.HabitDetailController/);
  assert.match(habitDetailController,/^export function createHabitDetailController\(/m);
  assert.doesNotMatch(habitDetailController,/window\.HabitDetailController|global\.HabitDetailController|globalThis\.HabitDetailController/);
  assert.match(habitDetailController,/return calendarView\.open\(habitId,getCalendarContext\(\),initialDate\)/);
  assert.doesNotMatch(appEntry,/habit-detail-controller\.js|habit-detail-controller\.mjs/);
  assert.ok(generatedSw.includes('./src/controllers/habit-detail-controller.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/habit-detail-controller\.js/);
});

test('Stats Controller is eager but the large Stats View is lazy-loaded and precached',()=>{
  assert.ok(app.includes("import { createStatsController } from './controllers/stats-controller.mjs';"));
  assert.ok(app.includes("import('./views/stats-view.mjs')"));
  assert.ok(app.includes('const statsViewAdapter=Object.freeze({'));
  assert.ok(app.includes('statsViewModule.renderStatsView(...args)'));
  assert.doesNotMatch(app,/^import .*views\/stats-view\.mjs/m);
  assert.ok(app.includes('const statsController=createStatsController({'));
  assert.doesNotMatch(app,/window\.HabitStatsView/);
  assert.ok(statsController.includes('export function createStatsController('));
  assert.ok(statsController.includes('renderStatsView(mount,{'));
  assert.ok(statsView.includes('export function renderStatsView('));
  assert.ok(statsView.includes('export function renderSreReliabilityOverview('));
  assert.doesNotMatch(statsView,/window\.HabitStatsView|global\.HabitStatsView|globalThis\.HabitStatsView/);
  assert.ok(generatedSw.includes('./src/views/stats-view.mjs'));
  assert.ok(generatedSw.includes('./src/controllers/stats-controller.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/stats-view\.js/);
  assert.doesNotMatch(appEntry,/stats-view\.js|stats-view\.mjs|stats-controller\.mjs/,
    'Stats modules must be reached through app.js and precached transitively');
  assert.ok(app.includes("import { SettingsModel } from './models/settings-model.mjs';"));
  assert.ok(app.includes("import { StatsModel } from './models/stats-model.mjs';"));
  assert.ok(statsModel.includes("import { toLocalDateKey } from '../utils/date-key.mjs';"));
  assert.ok(statsModel.includes('export const StatsModel = Object.freeze({'));
  assert.ok(generatedSw.includes('./src/models/stats-model.mjs'));
});

test('App test API exposes injected storage and support factories only in test mode',()=>{
  assert.match(app,/if \(window\.__HT_TEST__ === true\)\s*\{\s*window\.__HT_TEST_API__/);
  assert.match(app,/get storage\(\)\{ return HabitStorage; \}/);
  assert.match(app,/set storage\(adapter\)\{ setStorageAdapterForTests\(adapter\); \}/);
  assert.match(app,/storageFactory:Object\.freeze\(\{createIndexedDBStorage\}\)/);
  assert.match(app,/createBackupStore,/);
  assert.match(app,/createBackupInspector,/);
  assert.doesNotMatch(app,/window\.HabitStorage|window\.HabitDiagnostics|window\.HabitBackupStore|window\.HabitBackupInspector/);
});

test('Application imports IndexedDB storage directly; localStorage is limited to theme bootstrap', () => {
  assert.match(app,/^import \{ HabitStorage, setStorageAdapterForTests, createIndexedDBStorage \} from '\.\/stores\/storage\.mjs';/m);
  assert.match(app,/HabitStorage\.getItem\(META_KEY\)/);
  assert.match(app,/setStorageAdapterForTests,/);
  assert.match(app,/HabitStorage\.setItem\(META_KEY/);
  assert.doesNotMatch(app,/window\.HabitStorage/);
  assert.match(app,/window\.localStorage\.setItem\(THEME_CACHE_KEY/);
  assert.match(app,/window\.localStorage\.getItem\(THEME_CACHE_KEY\)/);
  const localStorageReadKeys = [...app.matchAll(/(?:window\.)?localStorage\.getItem\(([^)]*)\)/g)]
    .map(match => match[1].trim());
  assert.deepEqual(localStorageReadKeys,['THEME_CACHE_KEY']);
  assert.match(protectedStorageController,/addListener\(windowRef,'habitstorageerror',onStorageError\)/);
});

test('IndexedDB storage and ActivityStore are named ESM dependencies and precached offline', () => {
  assert.match(app,/^import \{ HabitStorage, setStorageAdapterForTests, createIndexedDBStorage \} from '\.\/stores\/storage\.mjs';/m);
  assert.ok(storage.includes("import('../utils/backup-crypto.mjs')"));
  assert.match(storage,/^import \{ LocalDiagnostics \} from '\.\.\/utils\/local-diagnostics\.mjs';/m);
  assert.match(storage,/^export const \{createIndexedDBStorage,createLocalStorageTestAdapter\} = storageFactories;/m);
  assert.match(storage,/^export let HabitStorage = storageGlobal\.__HT_TEST__ === true/m);
  assert.match(storage,/^export function setStorageAdapterForTests\(adapter\)/m);
  assert.match(storage,/storageGlobal\.__HT_TEST__ !== true/);
  assert.match(storage,/Storage adapter overrides are disabled outside automated test mode/);
  assert.ok(app.includes("import { HabitActivityStore } from './stores/activity-store.mjs';"));
  assert.doesNotMatch(app,/window\.HabitActivityStore/);
  assert.match(activityStore,/export const HabitActivityStore = Object\.freeze/);
  assert.doesNotMatch(activityStore,/global\.HabitActivityStore/);
  assert.ok(generatedSw.includes('./src/stores/storage.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/storage\.js/);
  assert.ok(generatedSw.includes('./src/stores/activity-store.mjs'));
  assert.doesNotMatch(appEntry,/activity-store\.js|activity-store\.mjs/);
  assert.match(storage,/indexedDBApi\.open\(/);
  assert.match(storage,/database\.transaction\(RECORDS_STORE,'readwrite'\)/);
  assert.match(storage,/async function applyBatch\(/);
  assert.match(storage,/const testMode = config\.testMode === true/);
  assert.match(storage,/if \(!testMode\) throw new Error\('Test storage controls are disabled'\)/);
});

test('Backup Store and Inspector are named ESM dependencies and precached offline',()=>{
  assert.match(app,/^import \{ createBackupStore \} from '\.\/stores\/backup-store\.mjs';/m);
  assert.match(app,/^import \{ createBackupInspector \} from '\.\/utils\/backup-inspector\.mjs';/m);
  assert.match(app,/const backupStore = createBackupStore\(HabitStorage,/);
  assert.match(app,/const backupInspector = createBackupInspector\(/);
  assert.match(backupStore,/^export function createBackupStore\(/m);
  assert.match(backupInspector,/^export function createBackupInspector\(/m);
  assert.doesNotMatch(app,/window\.HabitBackupStore|window\.HabitBackupInspector/);
  assert.ok(generatedSw.includes('./src/stores/backup-store.mjs'));
  assert.ok(generatedSw.includes('./src/utils/backup-inspector.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/backup-store\.js|\.\/backup-inspector\.js/);
  assert.match(backupStore,/function writeSnapshot\(/,
    'the public entry point must enqueue snapshot writes');
  assert.match(backupStore,/async function writeSnapshotExclusive\(/,
    'the queue worker retains the asynchronous storage transaction');
  assert.match(backupStore,/let writeQueue=Promise\.resolve\(\)/);
  assert.match(backupStore,/storage\.applyBatch\(/);
  assert.match(backupInspector,/function inspectSlot\(/);
  assert.match(backupInspector,/function getHealth\(/);
  assert.match(backupInspector,/sanitizeImport\(parsed\)/);
});



test('Backup crypto is lazily imported and precached offline', () => {
  assert.ok(app.includes("import('./utils/backup-crypto.mjs')"));
  assert.ok(storage.includes("import('../utils/backup-crypto.mjs')"));
  assert.doesNotMatch(storage,/^import .*backup-crypto\.mjs/m);
  assert.match(backupCrypto,/^export const BackupCrypto = Object\.freeze\(/m);
  assert.doesNotMatch(app,/window\.HabitBackupCrypto/);
  assert.ok(generatedSw.includes('./src/utils/backup-crypto.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/backup-crypto\.js/);
  assert.match(backupCrypto,/CURRENT_PBKDF2_ITERATIONS = 600000/);
  assert.match(backupCrypto,/LEGACY_PBKDF2_ITERATIONS = 100000/);
  assert.match(backupCrypto,/version:ENCRYPTED_BACKUP_VERSION/);
  assert.match(backupCrypto,/kdf:KDF_NAME/);
  assert.match(backupCrypto,/name:'AES-GCM'/);
  assert.match(backupCrypto,/globalThis\.crypto\.subtle\.decrypt/);
});

test('HabitGoalStore is a named ESM dependency and is included in PWA precache',()=>{
  assert.ok(app.includes("import { HabitGoalStore } from './stores/goal-store.mjs';"));
  assert.doesNotMatch(app,/window\.HabitGoalStore/);
  assert.match(goalStore,/export const HabitGoalStore = Object\.freeze/);
  assert.doesNotMatch(goalStore,/global\.HabitGoalStore/);
  assert.ok(generatedSw.includes('./src/stores/goal-store.mjs'));
  assert.doesNotMatch(appEntry,/goal-store\.js|goal-store\.mjs/,
    'HabitGoalStore must be loaded through the app static import graph');
});

test('HabitForgivingAnalytics is a named ESM dependency and is included in PWA precache', () => {
  assert.ok(app.includes("import { HabitForgivingAnalytics } from './utils/forgiving-analytics.mjs';"));
  assert.doesNotMatch(app,/window\.HabitForgivingAnalytics/);
  assert.match(forgivingAnalytics,/export const HabitForgivingAnalytics = Object\.freeze/);
  assert.doesNotMatch(forgivingAnalytics,/global\.HabitForgivingAnalytics/);
  assert.ok(generatedSw.includes('./src/utils/forgiving-analytics.mjs'));
  assert.doesNotMatch(appEntry,/forgiving-analytics\.js|forgiving-analytics\.mjs/,
    'HabitForgivingAnalytics must be loaded through the app static import graph');
});
 
test('Startup and protected-storage lifecycle are composed through named ESM modules and precached',()=>{
  assert.ok(app.includes("import { createApplicationStartupController } from './controllers/application-startup-controller.mjs';"));
  assert.ok(app.includes("import { createProtectedStorageController } from './controllers/protected-storage-controller.mjs';"));
  assert.ok(app.includes("import('./views/vault-unlock-view.mjs')"));
  assert.doesNotMatch(app,/^import .*vault-unlock-view\.mjs/m);
  assert.ok(app.includes('const applicationStartupController=createApplicationStartupController({'));
  assert.ok(app.includes('const protectedStorageController=createProtectedStorageController({'));
  assert.match(app,/function bootApplication\(\)\s*\{\s*window\.HabitAppReady=applicationStartupController\.start\(\);\s*\}/);
  assert.doesNotMatch(app,/function (?:initializeProtectedStorage|setupVaultAutoLock|requestVaultPassphrase|checkDayRollover)\(/);
  assert.doesNotMatch(app,/let _lastDayKey\s*=/);
  assert.match(applicationStartupController,/^export function createApplicationStartupController\(/m);
  assert.match(protectedStorageController,/^export function createProtectedStorageController\(/m);
  assert.match(vaultUnlockView,/^export function createVaultUnlockView\(/m);
  for(const modulePath of [
    './src/controllers/application-startup-controller.mjs',
    './src/controllers/protected-storage-controller.mjs',
    './src/views/vault-unlock-view.mjs'
  ]) assert.ok(generatedSw.includes(modulePath),'PWA precache must include '+modulePath);
  assert.doesNotMatch(appEntry,/application-startup-controller|protected-storage-controller|vault-unlock-view/,
    'startup modules must be reached through app.js static imports');
});

test('Application startup and protected-storage lifecycle controllers are statically imported and precached',()=>{
  assert.ok(app.includes("import { createApplicationStartupController } from './controllers/application-startup-controller.mjs';"));
  assert.ok(app.includes("import { createProtectedStorageController } from './controllers/protected-storage-controller.mjs';"));
  assert.ok(app.includes("import('./views/vault-unlock-view.mjs')"));
  assert.doesNotMatch(app,/^import .*vault-unlock-view\.mjs/m);
  assert.ok(generatedSw.includes('./src/controllers/application-startup-controller.mjs'));
  assert.ok(generatedSw.includes('./src/controllers/protected-storage-controller.mjs'));
  assert.ok(generatedSw.includes('./src/views/vault-unlock-view.mjs'));
  assert.doesNotMatch(appEntry,/application-startup-controller|protected-storage-controller|vault-unlock-view/,
    'startup and vault modules must be reached through app.js static imports');
  assert.doesNotMatch(app,/window\.Habit(?:ApplicationStartup|ProtectedStorage|VaultUnlock)/);
});

test('Locked-vault recovery requires an explicit second action and erases only app-owned records',()=>{
  assert.match(html,/id="vault-reset-trigger"/);
  assert.match(html,/id="vault-reset-confirm"/);
  assert.match(html,/id="vault-reset-confirm-button"/);
  assert.ok(app.includes("import('./views/vault-unlock-view.mjs')"));
  assert.doesNotMatch(app,/^import .*vault-unlock-view\.mjs/m);
  assert.ok(app.includes("import { createProtectedStorageController } from './controllers/protected-storage-controller.mjs';"));
  assert.ok(app.includes('vaultUnlockView.setEraseHandler(()=>protectedStorageController.eraseLockedData());'));
  assert.ok(vaultUnlockView.includes("trigger.addEventListener('click',openRecovery)"));
  assert.ok(vaultUnlockView.includes('Unlocking protected data…'));
  assert.ok(vaultUnlockView.includes("form.setAttribute('aria-busy','true')"));
  assert.ok(vaultUnlockView.includes("confirm.addEventListener('click',erase)"));
  assert.ok(protectedStorageController.includes('discardLockedVaultData()'));
  assert.match(storage,/async function discardLockedVaultData\(/);
  assert.ok(protectedStorageController.includes("VAULT_METADATA_KEY='ht:__vault_meta:v1'"));
  assert.ok(protectedStorageController.includes("addListener(windowRef,'storage',onStorage)"));
  assert.doesNotMatch(app,/window\.confirm\(/,
    'locked-vault recovery must use the accessible in-app confirmation rather than a blocking browser dialog');
});

test('Encrypted device-vault storage authenticates each record and never persists the passphrase or key',()=>{
  assert.match(storage,/VAULT_ITERATIONS = 600000/);
  assert.match(storage,/VAULT_CURRENT_KDF_VERSION\s*=\s*1/);
  assert.match(storage,/VAULT_KDF_POLICIES/);
  assert.match(storage,/kdfVersion/);
  assert.doesNotMatch(storage,/metadata\.iterations!==VAULT_ITERATIONS/,
    'vault metadata must be validated against an explicit versioned policy, not one fixed literal');
  assert.match(storage,/new TextDecoder\('utf-8',\s*\{\s*fatal:true\s*\}\)/);
  assert.match(storage,/PBKDF2-HMAC-SHA-256/);
  assert.match(storage,/name:'AES-GCM'/);
  assert.match(storage,/getRandomValues\(new Uint8Array\(12\)\)/);
  assert.match(storage,/getRandomValues\(new Uint8Array\(16\)\)/);
  assert.match(storage,/additionalData:vaultAdditionalData\(recordKey\)/);
  assert.match(storage,/VAULT_CHECK_TEXT\+':'\+storageBackend/);
  assert.match(storage,/salt.length!==16/);
  assert.match(storage,/checkIv.length!==12/);
  assert.match(storage,/iv.length!==12/);
  assert.match(storage,/decryptVaultValue\(record\.value,key,record\.key\)/);
  assert.match(storage,/VAULT_UNLOCK_FAILED/);
  assert.match(storage,/VAULT_CORRUPT/);
  assert.match(storage,/VAULT_LEGACY_COPIES/);
  assert.match(storage,/The app will not open an unprotected fallback copy/);
  assert.doesNotMatch(storage,/localStorage\.setItem\([^\n]*passphrase/i);
  assert.doesNotMatch(storage,/localStorage\.setItem\([^\n]*vaultKey/i);
  assert.match(protectedStorageController,/async function initialize\(/);
  assert.match(protectedStorageController,/VAULT_UNLOCK_FAILED/);
  assert.match(protectedStorageController,/const IDLE_TIMEOUT_MS=5\*60\*1000/);
  assert.match(protectedStorageController,/LOCK_FLUSH_TIMEOUT_MS=250/);
  assert.match(protectedStorageController,/storage\.lock\(\{timeoutMs:LOCK_FLUSH_TIMEOUT_MS\}\)/);
  assert.doesNotMatch(protectedStorageController,/await requireStorage\(\)\.flush\(\)/,
    'vault auto-lock must not wait on an unbounded storage flush');
  assert.match(protectedStorageController,/reloadWindow\(\)/);
  assert.match(applicationStartupController,/await protectedStorageController\.initialize\(\)/);
  assert.match(applicationStartupController,/protectedStorageController\.startAutoLock\(\)/);
  assert.match(app,/HabitStorage\.enableEncryption\(value\)/);
  assert.match(app,/HabitStorage\.changeVaultPassphrase\(value\)/);
  assert.match(app,/HabitStorage\.disableEncryption\(\)/);
  assert.match(app,/HabitStorage\.lock\(\{timeoutMs:250\}\)/,
    'manual Lock now must use the in-memory lock rather than an unbounded flush');
  assert.match(app,/vaultUnlockView\.showError\('Your protected data is locked\. Unlock to continue\.'\)/,
    'manual lock must cover protected content immediately');
  assert.doesNotMatch(app,/window\.Habit(?:Storage|BackupCrypto|BackupStore|BackupInspector|Diagnostics|TrackerBuild)/);
  assert.match(html,/id="vault-unlock"/);
  assert.match(html,/autocomplete="current-password"/);
  assert.match(html,/id="vault-unlock-passphrase"[^>]*maxlength="1024"/);
  assert.match(vaultUnlockView,/new TextEncoder\(\)\.encode\(passphrase\)\.length>1024/);
  assert.match(app,/new TextEncoder\(\)\.encode\(value\)\.length>1024/);
  assert.match(app,/maxLength:1024/);
  assert.match(packageJson.scripts['test:storage'],/node tests\/storage\.cjs/);
  assert.match(workflow,/run: npm run test:storage/);
});


test('Deployed PWA acceptance verifies production install, module precache, update, persistence and offline behavior',()=>{
  assert.ok(packageJson.scripts['test:deployed-pwa'].includes('scripts/test-deployed-pwa.cjs'));
  assert.ok(deployedPwaAcceptance.includes('HABIT_TRACKER_URL'));
  assert.ok(deployedPwaAcceptance.includes('discoverAssets(ROOT)'));
  assert.ok(deployedPwaAcceptance.includes('new URL(asset,runtime.scope)'));
  assert.ok(deployedPwaAcceptance.includes('runtime.cacheEntries'));
  assert.ok(deployedPwaAcceptance.includes('cachedPathSample'));
  assert.ok(deployedPwaAcceptance.includes('Start with an empty tracker'));
  assert.ok(deployedPwaAcceptance.includes('navigator.serviceWorker.controller'));
  assert.ok(deployedPwaAcceptance.includes("active.state==='activated'"),
    'deployed PWA acceptance must wait for the service worker to finish activating before asserting its state');
  assert.ok(deployedPwaAcceptance.includes('registration.update()'));
  assert.ok(deployedPwaAcceptance.includes('setOffline(true)'));
  assert.ok(deployedPwaAcceptance.includes('persistedHabitAcrossReload'));
  assert.ok(deployedPwaAcceptance.includes('FORBIDDEN_GLOBALS'));
  assert.ok(workflow.includes('npm run test:deployed-pwa'));
  assert.ok(workflow.includes('Verify fresh install, module precache, update and offline reload'));
  assert.ok(pagesWorkflow.includes('HABIT_TRACKER_URL:'));
  assert.ok(pagesWorkflow.includes('steps.deployment.outputs.page_url'));
  assert.ok(pagesWorkflow.includes("      - 'scripts/**'"),
    'the Pages path filter must include the deployed-PWA acceptance script through scripts/**');
});

test('Deployed security posture check is scheduled and reports HTTP response-header limitations', () => {
  assert.match(postureWorkflow,/workflow_dispatch/);
  assert.match(postureWorkflow,/schedule:/);
  assert.match(postureWorkflow,/contents: read/);
  assert.match(postureWorkflow,/node tests\/deployed-security-headers\.cjs/);
  assert.match(deployedHeadersTest,/https:\/\/ashutoshchopde\.github\.io\/habit-tracker/);
  assert.match(deployedHeadersTest,/strict-transport-security/);
  assert.match(deployedHeadersTest,/x-content-type-options/);
  assert.match(deployedHeadersTest,/x-frame-options/);
  assert.match(deployedHeadersTest,/permissions-policy/);
  assert.match(deployedHeadersTest,/style-src-attr/i);
  assert.match(deployedHeadersTest,/payment=/i);
  assert.match(deployedHeadersTest,/usb=/i);
  assert.match(deployedHeadersTest,/cross-origin-resource-policy/);
  assert.match(deployedHeadersTest,/Potential clickjacking/);
  assert.match(deployedHeadersTest,/Content-Security-Policy/);
  assert.match(deployedHeadersTest,/DEPLOYED_HOST_SECURITY\.md/);
});

test('Fallback rollback and clear operations cannot erase unrelated same-origin storage', () => {
  const fallbackStart=storage.indexOf('    function clear(){');
  const fallbackEnd=storage.indexOf('    function keys(){',fallbackStart);
  assert.ok(fallbackStart>=0 && fallbackEnd>fallbackStart);
  const fallbackPersistence=storage.slice(fallbackStart,fallbackEnd);
  assert.doesNotMatch(fallbackPersistence,/fallback\.clear\(\)/,
    'localStorage rollback and clear must never clear the entire origin store');
  assert.match(fallbackPersistence,/key\.startsWith\('ht:'\)/);
  assert.match(storage,/key\.startsWith\('ht:'\) && key!==VAULT_META_KEY/,
    'localStorage hydration must not ingest data belonging to other same-origin applications');
  assert.match(fallbackPersistence,/for\s*\(const \[key,value\] of previous\)/,
    'failed writes must roll back only touched keys');
  assert.match(storage,/localStorage is shared across every application on this origin/);
});

test('Browser unlock screen isolates background controls and keeps passphrases bounded',()=>{
  assert.match(html,/id="vault-unlock-form"/);
  assert.match(html,/maxlength="1024"/);
  assert.match(vaultUnlockView,/new TextEncoder\(\)\.encode\(passphrase\)\.length>1024/);
  assert.match(vaultUnlockView,/function setBackgroundInert\(inert\)/);
  assert.match(vaultUnlockView,/setAttribute\('inert',''\)/);
  assert.match(vaultUnlockView,/removeAttribute\('inert'\)/);
  assert.match(vaultUnlockView,/input\.value=''/);
  assert.match(storage,/1,024 UTF-8 bytes or fewer/);
});

test('To-Do completion rollback is optional, bounded and validated by the domain model',()=>{
  assert.match(todoModel,/lastCompletionUndo/);
  assert.match(todoModel,/function undoLastCompletion\(value,options\)/);
  assert.match(todoModel,/selectCompletedTasksForMonth/);
  assert.match(todoModel,/getNextDueDate\(anchorDate,draft\.recurrence,snapshotDueDate,lastCompletedDate\)/);
  assert.match(todoModel,/scheduleChanged\?\{lastCompletionUndo:null\}/);
});

test('The empty compact toolbar is removed without losing the large in-page heading',()=>{
  assert.doesNotMatch(html,/<header id="topbar"/);
  assert.doesNotMatch(read('assets/css/styles.css'),/#topbar/);
  assert.doesNotMatch(app,/getElementById\('topbar'\)|viewTitle/);
  assert.match(app,/const heading = el\('h1',\{class:'large-title',tabindex:'-1'\},title\)/);
  const styles=read('assets/css/styles.css');
  assert.match(styles,/padding-block:calc\(env\(safe-area-inset-top\) \+ 4px\)/,
    'The iPhone safe-area inset must remain even though the old top toolbar is gone');
  assert.doesNotMatch(styles,/#view::before|has-scroll-before|#view::after|has-scroll-after/,
    'Sticky scroll-edge pseudo-elements must not leave lines at the edges of scrolled views');
  assert.doesNotMatch(app,/has-scroll-before|has-scroll-after/);
});

test('App composition passes controller methods directly instead of retaining pass-through wrappers',()=>{
  for (const name of ['autoBackup','checkAutoBackup','toggleDay','openQuickBackfill','openCalendar',
    'readQuickLogFavorites','sanitizeQuickLogFavorites','openTrackingEntry','inspectAutoBackupSlot',
    'getBackupHealth','restoreAutoBackupSlot','restoreAutoBackup']){
    assert.doesNotMatch(app,new RegExp('function\\s+'+name+'\\s*\\('),name+' should delegate to its feature controller');
  }
  assert.match(app,/autoBackup:backupController\.createSnapshot/);
  assert.match(app,/restoreAutoBackupSlot:backupController\.restoreSnapshot/);
  assert.match(app,/openTrackingEntry:habitDetailController\.openTrackingEntry/);
});

test('Service worker only handles same-origin GET requests and reads its own cache', () => {
  assert.match(sw, /if\s*\(e\.request\.method\s*!==\s*'GET'\)\s*return;/);
  assert.match(sw, /if\s*\(url\.origin\s*!==\s*scope\.origin\s*\|\|\s*!url\.pathname\.startsWith\(scope\.pathname\)\)\s*return;/);
  assert.match(sw, /function openCache\(\)\s*\{\s*return Promise\.resolve\(\)\.then\(\(\) => caches\.open\(CACHE\)\);/);
  assert.match(sw, /function normalizeCacheKey\(request\)\s*\{\s*if \(typeof request === 'string'\) return request;\s*try \{\s*const url = new URL\(request\.url\);\s*return url\.origin \+ url\.pathname;/);
  assert.match(sw, /function cachedResponse\(request\)\s*\{\s*const key = normalizeCacheKey\(request\);\s*return openCache\(\)\s*\.then\(cache => cache\.match\(key\)\)\s*\.catch\(\(\) => null\);/);
  assert.match(sw, /cachedResponse\(e\.request\)/);
  assert.match(sw, /cachedResponse\('\.\/index\.html'\)/);
  assert.doesNotMatch(sw, /\bcaches\.match\s*\(/,
    'Global CacheStorage.match can return entries belonging to other same-origin apps');
});

test('ESLint scopes Service Worker globals and enables the requested correctness rules', () => {
  const browserConfig = eslintFlatConfig.find(config =>
    config.files && config.files.includes('**/*.js')
  );
  const workerConfig = eslintFlatConfig.find(config =>
    config.files && config.files.includes('sw.js')
  );
  const commonJsConfig = eslintFlatConfig.find(config =>
    config.files && config.files.includes('**/*.cjs')
  );
  assert.ok(browserConfig, 'ordinary browser JavaScript needs its own configuration');
  assert.ok(browserConfig.files.includes('**/*.js'),
    'the pre-paint classic theme.js bootstrap must remain in the browser JavaScript lint scope');
  assert.doesNotMatch(theme,/^\s*var\s/m,'theme.js must remain free of var declarations');
  assert.doesNotMatch(theme,/(^|[^=!])==(?!=)|!=(?!=)/m,
    'theme.js must use strict comparisons under the shared eqeqeq rule');
  assert.ok(workerConfig, 'sw.js needs a dedicated Service Worker override');
  assert.ok(commonJsConfig, 'CommonJS files retain their scoped Node globals');

  const workerOnlyGlobal = Object.keys(eslintGlobals.serviceworker)
    .find(name => !Object.prototype.hasOwnProperty.call(eslintGlobals.browser, name));
  assert.ok(workerOnlyGlobal, 'the globals package must expose a Service Worker-only global');
  assert.equal(browserConfig.languageOptions.globals[workerOnlyGlobal], undefined,
    'ordinary browser files must not inherit Service Worker globals');
  assert.equal(workerConfig.languageOptions.globals[workerOnlyGlobal],
    eslintGlobals.serviceworker[workerOnlyGlobal],
    'sw.js must receive the Service Worker global');
  assert.equal(commonJsConfig.languageOptions.globals[workerOnlyGlobal], undefined,
    'CommonJS files must not inherit Service Worker globals');

  const rules = browserConfig.rules;
  const unusedVars = rules['no-unused-vars'];
  assert.equal(unusedVars[1].caughtErrors, 'all',
    'unused catch bindings must be checked');
  assert.equal(unusedVars[1].caughtErrorsIgnorePattern, '^_',
    'only explicitly underscore-prefixed ignored catch bindings are exempt');
  assert.deepEqual(rules.eqeqeq, ['error', 'smart']);
  assert.equal(rules['no-var'], 'error');
  assert.equal(rules['prefer-const'], 'error');
});

test('Required CI gate is reproducible, parallel, least-privilege and immutable', () => {
  assert.match(workflow, /^permissions:\n  contents: read$/m);
  const qualityJob=yamlMappingBlock(workflow,'quality');
  assert.match(qualityJob,/^    permissions:\n      contents: read\n      pull-requests: read$/m);
  assert.doesNotMatch(yamlMappingBlock(workflow,'permissions',0),/pull-requests: read/);
  assert.match(workflow, /^  pull_request:$/m);
  assert.doesNotMatch(workflow, /pull_request_target|write-all|contents:\s*write|pull-requests:\s*write/);
  assert.match(workflow, /persist-credentials:\s*false/);
  assert.match(workflow, /fetch-depth:\s*0/);
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /run: npm run lint/);
  assert.match(workflow, /run: npm ci --no-audit --no-fund --no-progress/);
  assert.doesNotMatch(workflow,/run: npm install|npm install --no-save/);
  assert.match(workflow,/name: browser-compatibility/);
  assert.match(workflow,/Install Chromium, Firefox, WebKit and shared OS dependencies once/);
  assert.match(workflow,/run: npx playwright install --with-deps chromium firefox webkit/);
  const demoJob=yamlMappingBlock(workflow,'demo-assets');
  assert.match(demoJob,/run: npx playwright install chromium/);
  assert.doesNotMatch(demoJob,/playwright install --with-deps/);
  assert.equal((workflow.match(/playwright install --with-deps/g)||[]).length,1,
    'Ubuntu browser dependencies must be provisioned once by the shared browser job');
  assert.doesNotMatch(workflow,/matrix\.browser/);
  for (const browser of ['chromium', 'firefox', 'webkit']) {
    assert.match(workflow,new RegExp('PLAYWRIGHT_BROWSER: ' + browser));
    assert.match(workflow,new RegExp('Run full UI and PWA smoke suite \\(main branch, ' + browser + '\\)', 'i'));
    assert.match(workflow,new RegExp('Verify Scriptable setup download \\(pull request, ' + browser + '\\)', 'i'));
  }
  assert.match(workflow,/run: npm run test:smoke/);
  assert.match(workflow,/run: npm run test:unit-browser/);
  assert.match(workflow,/run: npm run test:storage/);
  assert.match(workflow,/run: npm run test:a11y/);
  assert.doesNotMatch(workflow,/Verify critical functions exist|for fn in "function /);
  assert.match(workflow,/needs: \[quality, browser-compatibility\]/);
  assert.match(workflow,/name: lint/);
  assert.match(workflow,/demo-assets:[\s\S]*?github\.event_name == 'pull_request'/,
    'Demo screenshots must be validated before pull requests can merge');
  assert.match(workflow,/demo-assets:[\s\S]*?continue-on-error: \$\{\{ github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' \}\}/,
    'Demo artifact failures remain non-blocking only for pushes to main');
  assert.match(workflow,/demo-assets:[\s\S]*?github\.event_name == 'push'[\s\S]*?refs\/heads\/main/);
  assert.match(packageJson.scripts.test,/test:security/);
  assert.match(packageJson.scripts['test:security'],/tests\/security\.cjs/);
  assert.match(workflow, /gitleaks\/gitleaks-action@[a-f0-9]{40}/);
  assert.match(workflow, /GITLEAKS_ENABLE_COMMENTS:\s*"false"/);
  assert.match(workflow, /GITLEAKS_ENABLE_UPLOAD_ARTIFACT:\s*"false"/);
  assert.ok(packageJson.devDependencies.eslint.startsWith('^10.'));
  assert.equal(packageJson.engines.node, '^20.19.0 || ^22.13.0 || >=24');
  assert.match(packageJson.scripts.lint, /eslint \. --max-warnings=0/);
  assert.match(eslintConfig,/files: \['\*\*\/\*\.js'\]/);
  assert.match(eslintConfig,/files: \['\*\*\/\*\.cjs'\]/);
  assert.match(eslintConfig,/'no-unused-vars': \[\s*'error'/);
  assert.match(pagesWorkflow,/npm ci --no-audit --no-fund --no-progress/);
  assert.doesNotMatch(pagesWorkflow,/run:\s*npm install|npm update/);
  assert.doesNotMatch(workflow,/run:\s*npm update/);
  assert.equal(lockfile.lockfileVersion,3);
  assert.deepEqual(lockfile.packages[''].dependencies,packageJson.dependencies,
    'the committed lockfile root production dependencies must match package.json');
  assert.deepEqual(lockfile.packages[''].devDependencies,packageJson.devDependencies,
    'the committed lockfile root dependency graph must match package.json');
  assert.doesNotMatch(packageJson.scripts.test,/test:storage|test:a11y|test:smoke|test:unit-browser/,
    'browser integration and smoke suites must not be duplicated in the fast Node test job');
  assert.match(workflow,/run: npm run test:storage/);
  assert.match(workflow,/run: npm run test:a11y/);
  assert.match(packageJson.scripts['test:unit-browser'],/tests\/unit\.cjs/);
  const actionWorkflows=[
    ['ci.yaml',workflow],
    ['pages.yml',pagesWorkflow],
    ['security-posture.yml',postureWorkflow],
    ['security-alerts.yml',securityAlertWorkflow]
  ];
  for(const [workflowName,workflowSource] of actionWorkflows){
    const refs=[...workflowSource.matchAll(/^\s*-\s*uses:\s*([^\s#]+)(?:\s+#.*)?$/gm)].map(match=>match[1]);
    assert.ok(refs.length>0,workflowName+' must declare pinned GitHub Actions');
    for(const ref of refs){
      assert.match(ref,/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[a-f0-9]{40}$/,
        workflowName+' action references must be pinned to a full commit SHA: '+ref);
    }
  }
});

test('Dependency lockfile stays committed in sync, checked first, and keeps express in production dependencies', () => {
  assert.doesNotMatch(gitignore, /^\s*\/?(?:package-lock\.json|package\.json)\s*(?:#.*)?$/m,
    'package.json and package-lock.json must never be ignored');
  assert.match(packageJson.scripts['test:lockfile'], /scripts\/verify-lockfile\.cjs/);
  assert.ok(packageJson.scripts.test.startsWith('npm run test:lockfile && '),
    'lockfile consistency check must run before the remaining test suite');
  assert.ok(typeof packageJson.dependencies.express === 'string' && packageJson.dependencies.express.length > 0,
    'express must remain a production dependency');
  assert.equal(packageJson.devDependencies.express, undefined,
    'express must not be a development dependency');
  assert.ok(lockfile.packages['node_modules/express'],
    'express must be resolved in package-lock.json');
  assert.notEqual(lockfile.packages['node_modules/express'].dev, true,
    'express must not be marked dev-only in package-lock.json');
  assert.match(pagesWorkflow, /'package-lock\.json'/,
    'Pages workflow trigger paths must track package-lock.json alongside package.json');

  const ciLockStep = workflow.indexOf('run: npm run test:lockfile');
  const ciLintStep = workflow.indexOf('run: npm run lint');
  const ciTestStep = workflow.indexOf('run: npm test');
  assert.ok(ciLockStep !== -1 && ciLintStep !== -1 && ciTestStep !== -1);
  assert.ok(ciLockStep < ciLintStep && ciLockStep < ciTestStep,
    'CI must run the lockfile consistency check before lint and remaining test suites');

  const pagesLockStep = pagesWorkflow.indexOf('run: npm run test:lockfile');
  const pagesTestStep = pagesWorkflow.indexOf('run: npm test');
  assert.ok(pagesLockStep !== -1 && pagesTestStep !== -1 && pagesLockStep < pagesTestStep,
    'Pages workflow must run the lockfile consistency check before npm test');

  const summary = verifyLockfile(root);
  assert.ok(summary.dependencies.includes('express'));
});


test('Dependabot tracks GitHub Actions and grouped npm production/development dependencies', () => {
  assert.match(dependabot, /package-ecosystem:\s*["']?github-actions/);
  assert.match(dependabot, /interval:\s*weekly/);
  const npmConfig = dependabot.split(/(?=^  - package-ecosystem:)/m)
    .find(section => /package-ecosystem:\s*npm\b/.test(section));
  assert.ok(npmConfig, 'npm dependencies must receive automated updates');
  assert.match(npmConfig, /directory:\s*\//);
  assert.match(npmConfig, /schedule:\s*\n\s+interval:\s*weekly/);
  assert.match(npmConfig, /npm-production:[\s\S]*?dependency-type:\s*production/);
  assert.match(npmConfig, /npm-development:[\s\S]*?dependency-type:\s*development/);
  assert.match(npmConfig, /open-pull-requests-limit:\s*5/);
  assert.match(codeowners, /^\*\s+@ashutoshchopde\s*$/m);
});


test('Axe accessibility audit is test-only and runs in the required CI gate', () => {
  assert.equal(packageJson.devDependencies['axe-core'],'4.14.1');
  assert.match(workflow,/run: npm run test:a11y/);
  assert.match(packageJson.scripts['test:a11y'],/tests\/accessibility\.cjs/);
  assert.match(workflow, /run: npm test/);
  assert.doesNotMatch(html, /axe-core/i, 'axe-core must not be loaded by the production HTML');
  assert.doesNotMatch(app, /axe-core/i, 'axe-core must not become an application runtime dependency');
  assert.doesNotMatch(sw, /axe-core/i, 'axe-core must not be added to the production service-worker cache');
});


test('daily notes remain bounded across the extracted Calendar view and backup import', () => {
  assert.ok(app.includes('const MAX_NOTE_LENGTH = 2000'),
    'the application owns the canonical daily-note limit');
  assert.match(app, /maxNoteLength:MAX_NOTE_LENGTH/,
    'the controller must pass the canonical limit into the Calendar view');
  assert.match(calendarView, /maxlength:\s*String\(maxNoteLength\)/,
    'the extracted note editor must expose the limit to the browser');
  assert.match(calendarView, /textarea\.value\.length\s*>\s*maxNoteLength/,
    'the extracted save action must reject over-limit content');
  assert.ok(app.includes('v.length > MAX_NOTE_LENGTH'),
    'backup import must reject over-limit notes before applying imported data');
});

test('date-key and StatsModel are consumed through named ESM exports',()=>{
  assert.ok(app.includes("import { toLocalDateKey,toUtcDayNumber } from './utils/date-key.mjs';"));
  assert.ok(app.includes("import { StatsModel } from './models/stats-model.mjs';"));
  assert.ok(app.includes('return toLocalDateKey(d);'));
  assert.doesNotMatch(app,/window\.StatsModel|window\.HabitDateKey/);
  assert.match(dateKey,/export function toLocalDateKey\(value\)/);
  assert.doesNotMatch(dateKey,/HabitDateKey|compatibilityGlobal/);
  assert.ok(statsModel.includes("import { toLocalDateKey } from '../utils/date-key.mjs';"));
  assert.ok(statsModel.includes('return toLocalDateKey(cloneLocalDate(date));'));
  assert.ok(statsModel.includes('export const StatsModel = Object.freeze({'));
  assert.doesNotMatch(statsModel,/global\.StatsModel|global\.HabitDateKey/);
  assert.ok(dateKey.includes("String(date.getMonth()+1).padStart(2,'0')"));
  assert.ok(dateKey.includes("String(date.getDate()).padStart(2,'0')"));
  assert.doesNotMatch(app,/String\(d\.getMonth\(\)\+1\)\.padStart/);
  assert.doesNotMatch(statsModel,/String\(value\.getMonth\(\)\+1\)\.padStart/);
  assert.ok(!appEntry.includes('./src/utils/date-key.mjs'));
  assert.ok(!appEntry.includes('./stats-model.js'));
  assert.ok(!appEntry.includes('./src/models/stats-model.mjs'));
});
test('Locked-vault recovery remains scrollable on short viewports', () => {
  assert.match(styles,/\.vault-unlock\s*\{[^}]*display:flex;[^}]*overflow-y:auto/s,
    'the locked-vault recovery panel must remain scrollable when its confirmation content exceeds the viewport');
  assert.match(styles,/\.vault-unlock-card\s*\{[^}]*margin-block:auto/s,
    'the recovery card remains vertically centered when its content fits');
});


test('To-Do Store is a named ESM dependency and is included in PWA precache',()=>{
  assert.ok(app.includes("import { createTodoStore, TODO_STORAGE_KEY } from './stores/todo-store.mjs';"));
  assert.match(todoStore,/^export function createTodoStore\(/m);
  assert.ok(generatedSw.includes('./src/stores/todo-store.mjs'));
  assert.doesNotMatch(generatedSw,/\.\/todo-store\.mjs/);
});

test('To-Do data uses an isolated encrypted record and validated backup compatibility',()=>{
  assert.ok(app.includes("import { TodoModel } from './models/todo-model.mjs';"),
    'The task model must be a direct app ESM dependency');
  assert.ok(app.includes("import { createTodoStore, TODO_STORAGE_KEY } from './stores/todo-store.mjs';"),
    'To-Do persistence must be isolated behind its own ESM store');
  assert.match(generatedSw,/\.\/src\/models\/todo-model\.mjs/,
    'The task model must be part of the generated offline precache');
  assert.match(generatedSw,/\.\/src\/stores\/todo-store\.mjs/,
    'The dedicated persistence store must be part of the generated offline precache');
  assert.match(app,/APP_DATA_SCHEMA_VERSION = 34/);
  assert.match(app,/MAX_TODO_ENTRIES = 1000/);
  assert.match(app,/sanitizeStoredTodos\(value\)/);
  assert.match(app,/sanitizeImportedTodos\(parsed\.meta\.todos\)/,
    'The JSON backup format must continue to accept the legacy meta.todos field');
  assert.match(app,/function serializeMetaRecord\(/);
  assert.match(app,/delete metadata\.todos/);
  assert.match(app,/todoStore\.save\(nextTodos\)/,
    'Task edits must write through the dedicated To-Do record');
  assert.match(app,/\[TODO_STORAGE_KEY,JSON\.stringify\(sanitizeStoredTodos\(clean\.meta\.todos\)\)\]/,
    'Restore must atomically split the backup To-Do array into its own storage record');
  assert.match(app,/TODO_STORAGE_KEY/);
  assert.match(backupInspector,/cleanTodoCount !== sourceTodoCount/,
    'Backup restore must reject snapshots that cannot preserve all task records');
});


test('Reusable-list modules stay within safe input, storage and DOM boundaries',()=>{
  for(const [name,source] of [
    ['src/models/custom-list-model.mjs',customListModelSource],
    ['src/stores/custom-list-store.mjs',customListStoreSource],
    ['src/controllers/custom-list-controller.mjs',customListControllerSource],
    ['src/views/custom-list-view.mjs',customListViewSource]
  ]){
    assert.doesNotMatch(source,/\b(?:eval|Function)\s*\(/,
      name+' must not dynamically execute user-controlled content');
    assert.doesNotMatch(source,/\.outerHTML\s*=|\.insertAdjacentHTML\s*\(/,
      name+' must not construct UI from HTML strings');
    const htmlAssignments=[...source.matchAll(/\.innerHTML\s*=\s*([^;\n]+);/g)];
    for(const [,value] of htmlAssignments){
      assert.equal(value.trim(),"''",
        name+' may only clear an existing mount with innerHTML, never inject content');
    }
    assert.doesNotMatch(source,/\bdocument\.write(?:ln)?\s*\(/,
      name+' must not write HTML directly into the document');
    assert.doesNotMatch(source,/javascript\s*:/i,
      name+' must not introduce executable URL schemes');
  }
  assert.match(customListModelSource,/const NAME_RE=/,
    'Reusable list and item names must pass the bounded name validator');
  assert.match(customListModelSource,/const UNIT_RE=/,
    'Measurement units must pass the bounded unit validator');
  assert.match(customListStoreSource,/const data=normalize\(value\)/,
    'Saved reusable-list records must be normalized before persistence');
  assert.match(customListControllerSource,/const clean=model\.sanitizeData\(nextData\)/,
    'Controller writes must re-sanitize view-provided data');
  assert.match(customListViewSource,/el\('strong',\{\},list\.name\)/,
    'Saved list names must be rendered as text nodes, not HTML');
  assert.match(customListViewSource,/el\('span',\{class:'habit-meta'\},list\.items\.length\+' items'\)/,
    'Saved item counts must be rendered as text nodes');
});


test('Pages deployment permissions are isolated from build and post-deployment acceptance',()=>{
  const buildJob=yamlMappingBlock(pagesWorkflow,'build');
  const deployJob=yamlMappingBlock(pagesWorkflow,'deploy');
  const acceptanceJob=yamlMappingBlock(pagesWorkflow,'post-deploy-acceptance');
  assert.match(pagesWorkflow,/^permissions:\s*\n\s+contents: read/m);
  assert.match(buildJob,/permissions:\s*\n\s+contents: read\s*\n\s+pages: read/);
  assert.doesNotMatch(buildJob,/pages: write|id-token: write/,
    'the build/test job must not receive deployment credentials');
  assert.match(deployJob,/permissions:\s*\n\s+pages: write\s*\n\s+id-token: write/);
  assert.doesNotMatch(deployJob,/npm ci|setup-node|playwright|actions\/checkout/,
    'the privileged deploy job must contain only the pinned deployment action');
  assert.match(acceptanceJob,/contents: read/);
  assert.doesNotMatch(acceptanceJob,/pages: write|id-token: write/,
    'post-deployment browser tooling must not retain deployment credentials');
  assert.match(acceptanceJob,/npm ci/);
  assert.match(acceptanceJob,/test:deployed-pwa/);
});

test('GIF build accepts only PNG screenshots and does not call vulnerable ImageMath operators',()=>{
  assert.match(demoGifBuilder,/PNG_SIGNATURE/);
  assert.match(demoGifBuilder,/source\.format != "PNG"/);
  assert.doesNotMatch(demoGifBuilder,/ImageMath/);
});

test('Read-only security inventory covers Dependabot and code scanning, and discloses secret-scan limits',()=>{
  assert.match(securityAlertWorkflow,/workflow_run:[\s\S]*?workflows:\s*\["CI"\][\s\S]*?branches:\s*\[main\]/);
  assert.match(securityAlertWorkflow,/^permissions:\s*\n\s+contents: read\s*\n\s+vulnerability-alerts: read\s*\n\s+security-events: read/m);
  const inventoryJob=yamlMappingBlock(securityAlertWorkflow,'inventory');
  assert.match(inventoryJob,/permissions:\s*\n\s+contents: read\s*\n\s+vulnerability-alerts: read\s*\n\s+security-events: read/);
  assert.match(inventoryJob,/actions\/checkout@[a-f0-9]{40}/);
  assert.match(inventoryJob,/persist-credentials: false/);
  assert.match(inventoryJob,/node scripts\/security-alert-inventory\.cjs/);
  assert.match(inventoryJob,/tee -a "\$\{GITHUB_STEP_SUMMARY\}"/,
    "alert-level output must be available in both the Actions summary and job logs");
  assert.match(securityAlertWorkflow,/dependabot\/alerts\?state=open/);
  assert.match(securityAlertWorkflow,/code-scanning\/alerts\?state=open/);
  assert.match(securityAlertWorkflow,/GITHUB_STEP_SUMMARY/);
  assert.match(securityAlertWorkflow,/secret-scanning alert records require/i);
  assert.doesNotMatch(securityAlertWorkflow,/secret-scanning-alerts:\s*read/);
  assert.doesNotMatch(securityAlertWorkflow,/contents:\s*write|security-events:\s*write|vulnerability-alerts:\s*write/);
  assert.match(securityAlertInventory,/does not dismiss, resolve, close or modify alerts/);
  const summaryEchoLines=securityAlertWorkflow.split('\n')
    .filter(line=>/^\s+echo "/.test(line));
  assert.ok(summaryEchoLines.length>0,'the alert inventory must write its summary explicitly');
  assert.doesNotMatch(summaryEchoLines.join('\n'),/`|\$\(/,
    'shell summary strings must not accidentally execute backtick or $(...) command substitutions');
  assert.match(securityPolicy,/security-alerts\.yml/);
});

test('Browser smoke waits for HabitAppReady before inspecting post-reload state',()=>{
  const helper=smoke.match(/async function waitForHabitAppReady\(page\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(helper,'the shared readiness helper must exist');
  assert.match(helper,/await page\.waitForFunction\([\s\S]*?window\.HabitAppReady/);
  assert.match(helper,/await page\.evaluate\(\(\) => window\.HabitAppReady\);/);
  assert.doesNotMatch(helper,/await waitForHabitAppReady\(page\)/,
    'the readiness helper must not recursively call itself');
  const directWaits=[...smoke.matchAll(/await page\.evaluate\(\(\) => window\.HabitAppReady\);/g)];
  assert.equal(directWaits.length,1,
    'the raw promise await belongs only inside the readiness helper; reload assertions must use the helper');
  assert.ok((smoke.match(/await waitForHabitAppReady\(/g)||[]).length>=8,
    'the browser smoke suite must use the readiness helper across browser startup/reload paths');
});


test('timezone matrix discovers model tests from the repository and aggregates all zone failures',()=>{
  const matrix=require('../scripts/test-timezone-matrix.cjs');
  const discovered=matrix.discoverModelTests(root);
  const expected=fs.readdirSync(path.join(root,'tests'))
    .filter(name=>/-model\.cjs$/.test(name)||name==='date-key.cjs')
    .sort()
    .map(name=>'tests/'+name);
  assert.deepEqual(discovered,expected);
  assert.deepEqual(matrix.zones,[
    'UTC','Asia/Kolkata','America/Los_Angeles','America/Phoenix','Pacific/Auckland'
  ]);
  assert.equal(matrix.ROOT,root,'the runner root must be derived from __dirname, not process.cwd()');

  const calls=[];
  const output={text:'' ,write(value){this.text+=value;}};
  const result=matrix.runMatrix({
    rootDir:root,
    spawnSyncImpl:(executable,args,options)=>{
      calls.push({executable,args,options});
      return options.env.TZ==='America/Los_Angeles'
        ?{status:null,signal:'SIGTERM'}
        :{status:0,signal:null};
    },
    stdout:{write(){}},
    stderr:output
  });
  assert.equal(calls.length,matrix.zones.length,'all configured timezones must run after a failure');
  assert.ok(calls.every(call=>call.options.cwd===root));
  assert.ok(calls.every(call=>!Object.prototype.hasOwnProperty.call(call.options,'shell')),
    'the runner must keep spawnSync shell execution disabled');
  assert.deepEqual(result.failures,[{timezone:'America/Los_Angeles',reason:'terminated by signal SIGTERM'}]);
  assert.match(output.text,/SIGTERM/);
});

test('ESLint separates Node-only CommonJS files and blocks unsafe DOM HTML sinks',async()=>{
  const {ESLint}=require('eslint');
  const eslint=new ESLint({cwd:root});
  const config=await eslint.calculateConfigForFile(path.join(root,'scripts','node-only-fixture.cjs'));
  assert.equal(config.languageOptions.globals.window,undefined,
    'Node-only .cjs scripts must not inherit the browser window global');
  assert.equal(config.languageOptions.globals.document,undefined,
    'Node-only .cjs scripts must not inherit the browser document global');
  const severity=value=>Array.isArray(value)?value[0]:value;
  for(const rule of [
    'no-unreachable','no-fallthrough','no-redeclare','no-unsafe-finally',
    'valid-typeof','no-global-assign'
  ]){
    assert.ok(config.rules[rule],'recommended core rule '+rule+' must be enabled');
    assert.ok([2,'error'].includes(severity(config.rules[rule])),rule+' must be an error');
  }
  assert.ok([2,'error'].includes(severity(config.rules['prefer-const'])));
  assert.ok([2,'error'].includes(severity(config.rules['security/no-unsafe-dom-sinks'])));
  assert.ok([2,'error'].includes(severity(config.rules['security/no-dynamic-code'])));

  const lint=(code,file)=>eslint.lintText(code,{filePath:path.join(root,file)});
  const nodeOnly=await lint('window.location.reload();','scripts/node-only-fixture.cjs');
  assert.ok(nodeOnly[0].messages.some(message=>message.ruleId==='no-undef'),
    'browser globals must be undefined in Node-only CommonJS scripts');
  const browserTest=await lint('window.location.reload();','tests/browser-fixture.cjs');
  assert.equal(browserTest[0].messages.some(message=>message.ruleId==='no-undef'),false,
    'browser-backed tests keep browser globals for page.evaluate callbacks');
  const testHarnessConfig=await eslint.calculateConfigForFile(path.join(root,'tests','date-key.cjs'));
  assert.ok([0,'off'].includes(severity(testHarnessConfig.rules['security/no-dynamic-code'])),
    'Node test harnesses may import local ESM fixtures through pathToFileURL while runtime modules remain statically constrained');

  const unsafeDomSamples=[
    'target.innerHTML = input;',
    'target.innerHTML += input;',
    "target['innerHTML'] = input",
    'target.innerHTML =\n  input',
    'target.outerHTML = input',
    'document.write(input);',
    "target.insertAdjacentHTML('beforeend', input);",
    'range.createContextualFragment(input);',
    'const parser = new DOMParser();',
    'frame.srcdoc = input;',
    "frame.setAttribute('srcdoc', input);"
  ];
  for(const code of unsafeDomSamples){
    const result=await lint(code,'src/views/dom-sink-fixture.mjs');
    assert.ok(result[0].messages.some(message=>message.ruleId==='security/no-unsafe-dom-sinks'),
      'unsafe DOM sink must be reported: '+code);
  }
  const unsafeDynamicCode=[
    "Function('return 1')();",
    "setTimeout('alert(1)',0);",
    'setInterval('+String.fromCharCode(96)+'alert(1)'+String.fromCharCode(96)+',0);',
    "window.setTimeout('alert(1)',0);",
    'new Image();',
    "import('https://example.test/module.mjs');",
    'import(`https://${remoteHost}/module.mjs`);',
    'import(moduleUrl);',
    'import(`./${moduleName}.mjs`);'
  ];
  for(const code of unsafeDynamicCode){
    const result=await lint(code,'src/views/dynamic-code-fixture.mjs');
    assert.ok(result[0].messages.some(message=>message.ruleId==='security/no-dynamic-code'),
      'dynamic code or remote loader must be reported: '+code);
  }
  const safeSource=await lint(
    "target.innerHTML = ''; setTimeout(()=>runTask(),0); import('./local-module.mjs');",
    'src/views/dom-clear-fixture.mjs'
  );
  assert.equal(safeSource[0].messages.some(message=>
    message.ruleId==='security/no-unsafe-dom-sinks'||
    message.ruleId==='security/no-dynamic-code'
  ),false,'safe DOM clearing, callbacks and same-origin module imports remain allowed');
  const safeClear=await lint("target.innerHTML = '';",'src/views/dom-clear-fixture.mjs');
  assert.equal(safeClear[0].messages.some(message=>message.ruleId==='security/no-unsafe-dom-sinks'),false,
    'empty-string clears remain allowed');
});


test('theme bootstrap cache is bounded, canonical and limited to non-secret appearance settings',()=>{
  const settingsModel=read('src/models/settings-model.mjs');
  const themeBootstrap=read('src/bootstrap/theme.js');
  assert.match(settingsModel,/const MAX_THEME_BOOTSTRAP_CHARS\s*=\s*8192/);
  assert.match(themeBootstrap,/const MAX_THEME_BOOTSTRAP_CHARS\s*=\s*8192/);
  assert.match(themeBootstrap,/rawSettings\.length\s*>\s*MAX_THEME_BOOTSTRAP_CHARS/,
    'the synchronous bootstrap must bound persisted input before JSON.parse');
  assert.match(themeBootstrap,/typeof stored\.themePreset\s*===\s*'string'/,
    'untrusted preset identifiers must not be coerced to property keys');
  assert.match(themeBootstrap,/JSON\.stringify\(canonicalSettings\)/,
    'the bootstrap must rewrite only its canonical appearance preference schema');
  assert.match(app,/raw\.length\s*>\s*SettingsModel\.MAX_THEME_BOOTSTRAP_CHARS/,
    'the asynchronous app loader must apply the same size bound before parsing');
  assert.match(settingsModel,/function sanitizeThemeBootstrap\(/);
  assert.match(app,/const THEME_CACHE_KEY = 'ht:theme:v1'/);
  assert.deepEqual(
    [...app.matchAll(/(?:window\.)?localStorage\.getItem\(([^)]*)\)/g)].map(match=>match[1].trim()),
    ['THEME_CACHE_KEY'],
    'the application may read only the dedicated appearance cache through localStorage'
  );
});

test('security policy distinguishes same-origin scripts, extensions and the optional vault boundary',()=>{
  const policy=read('SECURITY.md');
  const storageGuide=read('docs/storage-architecture.md');
  assert.match(policy,/same-origin script execution/i);
  assert.match(policy,/browser extensions/i);
  assert.match(policy,/while unlocked/i);
  assert.match(policy,/theme bootstrap preference remains outside the vault/i);
  assert.match(storageGuide,/collision avoidance, not a security boundary against another script executing on the same origin/i);
  assert.match(storageGuide,/separate registrable domains or otherwise isolated origins/i);
  assert.match(policy,/extensions permitted to run on the site/i);
  assert.match(policy,/theme bootstrap cache contains appearance preferences only/i);
});
