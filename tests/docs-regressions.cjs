'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('README first screen presents the product promise, tour, live QR and accurate privacy wording',()=>{
  const readme=read('README.md');
  assert.match(readme,/^# Habit SLOs: miss a day, stay within budget/m);
  assert.match(readme,/docs\/demo\/habit-tracker-tour\.gif/);
  assert.match(readme,/docs\/assets\/habit-tracker-qr\.svg/);
  assert.match(readme,/Your habits stay in your browser/);
  assert.match(readme,/IndexedDB/);
  assert.doesNotMatch(readme,/sample data (?:is|are) stored in local storage/i,
    'Do not document IndexedDB-backed app data as localStorage');
});

test('README documents current To-Do UX and keeps real-device acceptance explicitly pending',()=>{
  const readme=read('README.md');
  assert.match(readme,/Due and overdue To-Do items appear alongside habit rows in the Today time-slot carousel/);
  assert.match(readme,/Completed tasks remain visible with a strikethrough title/);
  assert.match(readme,/reopened using the checked circular control/);
  assert.match(readme,/count-only Tasks summary tab/);
  assert.match(readme,/Physical-device acceptance is intentionally pending until the remaining planned development work is complete/);
  assert.match(readme,/issues\/170/);
  assert.match(readme,/issues\/58/);
  assert.match(readme,/Do not interpret successful automated CI or axe results as evidence/);
});

test('root application assets and engineering plan live in dedicated directories',()=>{
  const readme=read('README.md');
  for(const expected of [
    'src/app.js','src/bootstrap/theme.js','src/bootstrap/themes.js',
    'assets/css/','assets/icons/','docs/planning/plan.md'
  ]) assert.ok(readme.includes(expected),'README project structure must include '+expected);
  for(const filename of [
    'app.js','styles.css','a11y-contrast.css','theme.js','themes.js',
    'icon-180.png','icon-192.png','icon-512.png','icon-512-maskable.png','icon.svg','plan.md'
  ]) assert.equal(fs.existsSync(path.join(root,filename)),false,
    filename+' must not remain at the repository root');
  for(const filename of [
    'src/app.js','src/bootstrap/theme.js','src/bootstrap/themes.js',
    'assets/css/styles.css','assets/css/a11y-contrast.css','assets/icons/icon.svg',
    'docs/planning/plan.md'
  ]) assert.equal(fs.existsSync(path.join(root,filename)),true,
    filename+' must exist at its documented location');
});

test('active Markdown docs do not describe localStorage as primary habit-data persistence',()=>{
  function markdownFiles(directory){
    return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
      const filename=path.join(directory,entry.name);
      if(entry.isDirectory()){
        if(entry.name==='releases' && directory.endsWith('docs')) return [];
        return markdownFiles(filename);
      }
      return entry.isFile() && filename.endsWith('.md') ? [filename] : [];
    });
  }
  const files=[path.join(root,'README.md'),...markdownFiles(path.join(root,'docs'))];
  const staleClaims=[
    /Sample data is stored in (?:that )?browser['’]s local\s*storage/i,
    /Activity records remain in browser\s+localStorage/i,
    /Your habit data remains in the browser['’]s local\s*storage/i,
    /(?:habit data|habit records) (?:is|are) stored in (?:the )?browser['’]s local\s*storage/i
  ];
  for(const filename of files){
    const content=fs.readFileSync(filename,'utf8');
    for(const pattern of staleClaims){
      assert.doesNotMatch(content,pattern,
        path.relative(root,filename)+' contains an outdated primary-storage claim');
    }
  }
  const hindi=read('docs/translations/README.hi.md');
  assert.match(hindi,/IndexedDB/);
  assert.doesNotMatch(hindi,/localStorage.*में (?:रखा जाता|रखे जाते|सेव होता)/i,
    'Hindi documentation must not describe localStorage as the primary habit store');
});

test('privacy documentation describes GDPR and Canadian mappings as engineering controls, not certification',()=>{
  const matrix=read('docs/PRIVACY_SECURITY_COMPLIANCE.md');
  const security=read('SECURITY.md');
  assert.match(matrix,/not a legal opinion/i);
  assert.match(matrix,/does not certify legal compliance/i);
  assert.match(security,/engineering safeguards, \*\*not a legal-compliance certification\*\*/i);
});
test('contributor guide uses package-managed checks and generated PWA versions',()=>{
  const contributing=read('CONTRIBUTING.md');
  assert.match(contributing,/npm ci/);
  assert.match(contributing,/npm run lint/);
  assert.match(contributing,/npm test/);
  assert.match(contributing,/npm run build:pwa/);
  assert.match(contributing,/npm run test:smoke/);
  assert.match(contributing,/generated service-worker precache/i);
  assert.match(contributing,/generated release-version asset/i);
  assert.doesNotMatch(contributing,/increment `CACHE` in `sw\.js` and `APP_VERSION` in `app\.js`/i);
});


test('current architecture guide covers implemented layers, storage, PWA and local setup',()=>{
  const architecture=read('docs/ARCHITECTURE_AND_SETUP.md');
  for(const section of [
    '## 2. Technology stack',
    '## 3. Runtime architecture',
    '## 5. Application startup and request flow',
    '## 6. Persistence and data model',
    '## 8. PWA build, offline behavior, and updates',
    '## 9. Security and privacy boundaries',
    '## 10. CI/CD and release process',
    '## 11. Local development setup',
    '## 14. Current architectural status and known limitations'
  ]) assert.ok(architecture.includes(section),'Architecture guide must include '+section);
  for(const detail of [
    'src/stores/storage.mjs',
    'IndexedDB',
    'ht:todo:v1',
    'PBKDF2-HMAC-SHA-256',
    'npm ci',
    'npm run dev',
    'HOST=0.0.0.0',
    'frame-ancestors'
  ]) assert.ok(architecture.includes(detail),'Architecture guide must explain '+detail);
  assert.match(read('README.md'),/ARCHITECTURE_AND_SETUP\.md/);
});

test('storage architecture page describes IndexedDB as primary and localStorage as a compatibility fallback',()=>{
  const storage=read('docs/storage-architecture.md');
  assert.match(storage,/createIndexedDBStorage/);
  assert.match(storage,/IndexedDB is the normal production backend/);
  assert.match(storage,/localStorage compatibility backend/);
  assert.doesNotMatch(storage,/The localStorage adapter is selected only when the automated test harness/);
  assert.doesNotMatch(storage,/This app is not production-live/);
  assert.match(storage,/Browser storage and CacheStorage are scoped to an origin, not to a GitHub Pages repository path/);
  assert.match(storage,/Changing the database\/key namespace requires a tested migration/);
  assert.match(storage,/Do not host mutually untrusted applications under the same `github\.io` user\/organization origin/);
});

test('backup guidance explains why ambiguous habit identities are rejected on import',()=>{
  const guide=read('docs/backup-and-restore.md');
  assert.match(guide,/duplicate habit IDs/);
  assert.match(guide,/completion, note, activity, or goal history/);
  assert.match(guide,/silently dropping records whose habit identity cannot be preserved/);
});

test('README distinguishes the dependency-free browser app from its optional Express server',()=>{
  const readme=read('README.md');
  assert.match(readme,/browser application[^.]*no runtime package dependencies/i);
  assert.match(readme,/Express[^.]*optional local (?:Node(?:\.js)? )?server/i);
  assert.match(readme,/HOST=0\.0\.0\.0/);
});


test('architecture guide version-sensitive facts stay aligned with runtime configuration',()=>{
  const architecture=read('docs/ARCHITECTURE_AND_SETUP.md');
  const packageJson=JSON.parse(read('package.json'));
  const storage=read('src/stores/storage.mjs');
  const crypto=read('src/utils/backup-crypto.mjs');
  const server=read('server.js');
  const workflow=read('.github/workflows/ci.yaml');

  const capture=(source,pattern,label)=>{
    const match=source.match(pattern);
    assert.ok(match,label+' must be defined in its source of truth');
    return match[1];
  };

  const database=capture(storage,/const DATABASE_NAME = '([^']+)'/,'IndexedDB database name');
  const databaseVersion=capture(storage,/const DATABASE_VERSION = (\d+)/,'IndexedDB database version');
  const objectStore=capture(storage,/const RECORDS_STORE = '([^']+)'/,'IndexedDB object store');
  assert.ok(architecture.includes(database),'Guide must match the configured IndexedDB database');
  assert.ok(architecture.includes('Database version:') && architecture.includes(databaseVersion),
    'Guide must match the configured IndexedDB version');
  assert.ok(architecture.includes(objectStore),'Guide must match the configured IndexedDB object store');

  assert.ok(architecture.includes(packageJson.engines.node),
    'Guide must match the package.json Node engine range');

  const backupVersion=capture(crypto,/const ENCRYPTED_BACKUP_VERSION = (\d+)/,'Encrypted backup format version');
  const legacyBackupVersion=capture(crypto,/const LEGACY_VERSIONED_BACKUP_VERSION = (\d+)/,'Legacy encrypted backup version');
  const iterations=capture(crypto,/const CURRENT_PBKDF2_ITERATIONS = (\d+)/,'Encrypted backup PBKDF2 iteration count');
  assert.ok(architecture.includes('format version '+backupVersion),
    'Guide must identify the current encrypted-backup format');
  assert.ok(architecture.includes('Version '+legacyBackupVersion),
    'Guide must document the retained legacy encrypted-backup format');
  assert.ok(architecture.includes(Number(iterations).toLocaleString('en-US')+' iterations'),
    'Guide must match the current PBKDF2 work factor');
  assert.match(architecture,/additional authenticated data|\bAAD\b/i,
    'Guide must explain authenticated encrypted-backup metadata');

  const defaultHost=capture(server,/const DEFAULT_HOST = '([^']+)'/,'Local server default host');
  assert.ok(architecture.includes(defaultHost),
    'Guide must match the local server loopback default');

  const runner=capture(workflow,/runs-on: (ubuntu-[0-9.]+)/,'CI runner image').replace('ubuntu-','Ubuntu ');
  const nodeVersion=capture(workflow,/node-version: '([^']+)'/,'CI Node version');
  const browserSet=capture(workflow,/run: npx playwright install --with-deps ([^\n]+)/,'CI Playwright browser set')
    .split(/\s+/).map(value=>value.trim()).filter(Boolean);
  assert.deepEqual(browserSet,['chromium','firefox','webkit'],
    'CI must provision all supported browser engines through one shared install');
  assert.ok(architecture.includes(runner),'Guide must match the CI runner image');
  assert.ok(architecture.includes('Node.js '+nodeVersion),'Guide must match the CI Node version');
  for(const browser of browserSet){
    const documented=browser==='webkit' ? 'WebKit' : browser[0].toUpperCase()+browser.slice(1);
    assert.ok(architecture.includes(documented),'Guide must document the '+browser+' CI browser');
  }
});

test('architecture and storage guides describe the current lazy-module and startup benchmark contracts',()=>{
  const architecture=read('docs/ARCHITECTURE_AND_SETUP.md');
  const storageGuide=read('docs/storage-architecture.md');
  const moduleGraph=read('scripts/module-graph.cjs');
  const app=read('src/app.js');
  const packageJson=JSON.parse(read('package.json'));
  const workflow=read('.github/workflows/ci.yaml');

  assert.match(moduleGraph,/node\.type==='ImportExpression'/);
  assert.match(moduleGraph,/Literal dynamic imports stay deferred at runtime/);
  assert.match(app,/import\('\.\/views\/stats-view\.mjs'\)/);
  assert.match(architecture,/Literal dynamic imports with string-literal specifiers/);
  assert.match(architecture,/included in the offline precache graph/);
  assert.match(architecture,/their files remain part of the install-time offline precache/);
  assert.match(storageGuide,/getAll\(\)/);
  assert.match(storageGuide,/npm run benchmark:storage/);
  assert.match(storageGuide,/synthetic IndexedDB datasets/);
  assert.equal(packageJson.scripts['benchmark:storage'],'node scripts/benchmark-storage.cjs');
  assert.match(workflow,/run: npm run benchmark:storage/);
});
