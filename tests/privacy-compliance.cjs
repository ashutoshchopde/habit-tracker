'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');

const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const app = read('app.js');
const html = read('index.html');
const storage = read('storage.js');
const serviceWorker = read('sw.js');
const securityPolicy = read('SECURITY.md');
const readme = read('README.md');
const cryptoSource = read('backup-crypto.js');
const workflow = read('.github/workflows/ci.yaml');
const eslintConfig = read('eslint.config.cjs');
const packageJson = JSON.parse(read('package.json'));
const projectContext = read('docs/PROJECT_CONTEXT.md');
const complianceGuide = read('docs/PRIVACY_SECURITY_COMPLIANCE.md');
const encryptedBackupFormat = read('docs/encrypted-backup-format.md');

test('GDPR data protection by design and Canadian safeguards keep habit content on-device', () => {
  const csp = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(csp,'the app shell must declare a restrictive Content Security Policy');
  assert.match(csp[1],/connect-src\s+'self'/);
  assert.match(csp[1],/script-src\s+'self'/);
  assert.match(csp[1],/object-src\s+'none'/);
  assert.match(html,/<meta\s+name="referrer"\s+content="no-referrer"/i,
    'page navigation must not leak referrer paths or query strings');
  assert.doesNotMatch(app,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|document\.cookie/,
    'application logic must not transmit or identify users through a remote data endpoint');
  assert.match(storage,/const DATABASE_NAME = 'habit-tracker-data'/,
    'production personal records must use the app-owned IndexedDB database');
  assert.match(storage,/indexedDBApi\.open\(/);
  assert.match(storage,/backend=fallback \? 'localstorage' : 'memory'/,
    'the compatibility fallback must be explicit and documented');
  assert.match(serviceWorker,/if\s*\(e\.request\.method\s*!==\s*'GET'\)\s*return;/);
  assert.match(serviceWorker,/if\s*\(url\.origin\s*!==\s*self\.location\.origin\)\s*return;/);
  assert.match(securityPolicy,/no third-party tracking/i);
});

test('GDPR access and portability backup includes every personal dataset and saved preference', () => {
  assert.match(app,/function collectExportSnapshot\(/);
  assert.match(app,/preferences\s*:/,
    'the portable JSON snapshot must contain the app preference data');
  assert.match(app,/stats\s*:/,
    'the portable JSON snapshot must include Trends disclosure preferences');
  assert.match(app,/quickLogFavorites\s*:/,
    'the portable JSON snapshot must include user-created quick-log favourites');
  const exportBlock=app.slice(app.indexOf('function collectExportSnapshot'),app.indexOf('function listLegacyLocalAppKeys'));
  for(const prefix of ['DATA_PREFIX','NOTE_PREFIX','ACTIVITY_PREFIX','GOAL_PREFIX']){
    assert.ok(exportBlock.includes('startsWith('+prefix+')'),
      'the portable snapshot must include '+prefix+' records');
  }
  assert.match(app,/clean\.preferences\.stats/);
  assert.match(app,/clean\.preferences\.quickLogFavorites/);
});

test('GDPR erasure and Canadian destruction safeguards remove all app-owned local records', () => {
  assert.match(app,/async function eraseAllAppData\(/,
    'Settings must expose an explicit in-app erasure operation');
  assert.match(app,/Erase all data on this device/,
    'the user must be able to find the destructive erasure action');
  assert.match(app,/key\.startsWith\('ht:'\)/,
    'erasure must be limited to this app namespace, not unrelated same-origin localStorage');
  assert.match(app,/await window\.HabitStorage\.flush\(/,
    'erasure must wait for persistence before confirming success');
  assert.match(app,/window\.localStorage\.removeItem\(THEME_CACHE_KEY\)/,
    'the legacy theme bootstrap copy must also be erased');
  assert.match(app,/async function deleteHabitAndHistory\(/,
    'a user must be able to erase one habit without leaving its records behind');
  const deleteBlock=app.slice(app.indexOf('async function deleteHabitAndHistory'),app.indexOf('async function eraseAllAppData'));
  for(const prefix of ['DATA_PREFIX','NOTE_PREFIX','ACTIVITY_PREFIX','GOAL_PREFIX']){
    assert.ok(deleteBlock.includes(prefix+' + habitId'),
      'single-habit erasure must remove '+prefix+' records');
  }
  assert.match(app,/QUICK_LOG_FAVORITES_KEY/,
    'single-habit erasure must remove saved quick-log favourites');
  assert.match(app,/AUTOBACKUP_1/);
  assert.match(app,/AUTOBACKUP_2/,
    'automatic snapshots must not preserve an erased habit');
});

test('GDPR and Canadian privacy disclosures accurately explain storage, hosting and exported copies', () => {
  const privacyStart=app.indexOf('function openPrivacy(){');
  const privacyEnd=app.indexOf('/* ---------- backup restore & sample ---------- */',privacyStart);
  assert.ok(privacyStart>=0 && privacyEnd>privacyStart,'the in-app Privacy disclosure must exist');
  const privacy=app.slice(privacyStart,privacyEnd);
  assert.match(privacy,/IndexedDB/i);
  assert.match(privacy,/GitHub Pages/i);
  assert.match(privacy,/request metadata and related security\/operational metadata/i);
  assert.match(privacy,/Erase all data/i);
  assert.match(privacy,/downloaded|exported copies/i);
  assert.match(privacy,/no analytics|no third-party tracking/i);
  assert.match(privacy,/not encrypted at rest/i,
    'the in-app notice must not imply browser records are encrypted at rest');
  assert.match(privacy,/optional passphrase-protected device vault/i);
  assert.match(privacy,/five minutes/i);
  assert.match(privacy,/forgotten vault passphrase cannot be reset/i);
  assert.doesNotMatch(privacy,/100k iterations/i,
    'the privacy disclosure must describe the current backup cryptography');
  assert.match(securityPolicy,/IndexedDB/);
  assert.match(securityPolicy,/localStorage fallback/);
  assert.match(readme,/IndexedDB/);
  assert.match(projectContext,/IndexedDB/);
});

test('new encrypted backups use versioned PBKDF2-HMAC-SHA-256 at 600,000 iterations', async () => {
  const context = {
    window:{crypto:webcrypto,btoa,atob,TextEncoder,TextDecoder},
    Uint8Array,TextEncoder,TextDecoder,ArrayBuffer,DataView,
    btoa,atob,console
  };
  vm.runInNewContext(cryptoSource,context,{filename:'backup-crypto.js'});
  const api=context.window.HabitBackupCrypto;
  const password='correct horse battery staple';
  const plaintext='{"app":"habit-tracker","version":29}';
  const encrypted=await api.encryptData(plaintext,password);
  assert.equal(encrypted.encrypted,true);
  assert.equal(encrypted.version,3);
  assert.equal(encrypted.kdf,'PBKDF2-HMAC-SHA-256');
  assert.equal(encrypted.iterations,600000);
  assert.match(securityPolicy,/additional authenticated data/i);
  assert.match(complianceGuide,/AAD-bound/i);
  assert.match(encryptedBackupFormat,/habit-tracker:encrypted-backup-export\\|version=3\\|kdf=PBKDF2-HMAC-SHA-256\\|iterations=600000/);
  assert.match(encryptedBackupFormat,/Version 2/);
  assert.match(encryptedBackupFormat,/Pre-versioned legacy/);
  assert.equal(new Uint8Array(Buffer.from(encrypted.salt,'base64')).length,16);
  assert.equal(new Uint8Array(Buffer.from(encrypted.iv,'base64')).length,12);
  assert.equal(await api.decryptData(encrypted,password),plaintext);
  await assert.rejects(()=>api.decryptData(encrypted,'incorrect password'));
  await assert.rejects(()=>api.encryptData(plaintext,'short'),/at least 12 characters/);
});

test('legacy 100,000-iteration encrypted backups remain importable without allowing attacker-selected work factors', async () => {
  const context = {
    window:{crypto:webcrypto,btoa,atob,TextEncoder,TextDecoder},
    Uint8Array,TextEncoder,TextDecoder,ArrayBuffer,DataView,
    btoa,atob,console
  };
  vm.runInNewContext(cryptoSource,context,{filename:'backup-crypto.js'});
  const api=context.window.HabitBackupCrypto;
  const password='legacy backup password';
  const plaintext='legacy-backup-payload';
  const salt=webcrypto.getRandomValues(new Uint8Array(16));
  const iv=webcrypto.getRandomValues(new Uint8Array(12));
  const key=await api.deriveKey(password,salt,100000);
  const ciphertext=await webcrypto.subtle.encrypt(
    {name:'AES-GCM',iv},key,new TextEncoder().encode(plaintext)
  );
  const legacy={
    encrypted:true,
    salt:btoa(String.fromCharCode(...salt)),
    iv:btoa(String.fromCharCode(...iv)),
    data:btoa(String.fromCharCode(...new Uint8Array(ciphertext)))
  };
  assert.equal(await api.decryptData(legacy,password),plaintext,
    'older encrypted backups must continue to restore');
  await assert.rejects(()=>api.decryptData({...legacy,version:2,kdf:'PBKDF2-HMAC-SHA-256',iterations:999999999},password),
    'untrusted backup metadata must not request unbounded PBKDF2 work');
});

test('GDPR data protection by design, transparency and technical safeguards are explicitly mapped', () => {
  assert.match(complianceGuide,/Article 5/);
  assert.match(complianceGuide,/Article 25/);
  assert.match(complianceGuide,/Article 32/);
  assert.match(complianceGuide,/Articles 15–20/);
  assert.match(complianceGuide,/Articles 33–34/);
  assert.match(complianceGuide,/not a legal opinion/i);
  assert.match(complianceGuide,/operator actions required/i);
});

test('Canadian PIPEDA and provincial privacy safeguards, incident duties and erasure limits are mapped', () => {
  assert.match(complianceGuide,/PIPEDA/);
  assert.match(complianceGuide,/As of December 17, 2026/);
  assert.match(complianceGuide,/Bill C-36/);
  assert.match(complianceGuide,/has not passed/i);
  assert.match(complianceGuide,/Principle 4\.7/);
  assert.match(complianceGuide,/real risk of significant harm/i);
  assert.match(complianceGuide,/records of all breaches must be kept for two years/i);
  assert.match(complianceGuide,/Alberta PIPA/);
  assert.match(complianceGuide,/British Columbia PIPA/);
  assert.match(complianceGuide,/Quebec.*Law 25/i);
  assert.match(complianceGuide,/incident[- ]register/i);
  assert.match(complianceGuide,/retention\/destruction/i);
  assert.match(complianceGuide,/off-device backup copies/i);
  assert.match(complianceGuide,/does not certify legal compliance/i);
});

test('privacy-control regression suite is part of the required merge gate', () => {
  assert.match(workflow,/run: npm test/);
  assert.match(packageJson.scripts.test,/test:security/);
  assert.match(packageJson.scripts['test:security'],/tests\/privacy-compliance\.cjs/);
  assert.match(workflow,/run: npm run lint/);
  assert.match(eslintConfig,/files: \['\*\*\/\*\.cjs'\]/,
    'the privacy regression suite must be included in the strict Node test-harness lint scope');
  assert.match(eslintConfig,/'no-unused-vars': \[\s*'error'/);
});
