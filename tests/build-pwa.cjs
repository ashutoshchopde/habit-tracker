'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  discoverAssets,
  renderServiceWorker,
  buildPwa
} = require('../scripts/build-pwa.cjs');

function createFixture(t, html = '<!doctype html><html><head></head><body><script type="module" src="./release-version.mjs"></script></body></html>') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'habit-tracker-build-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '1.0.0' }));
  fs.writeFileSync(path.join(root, 'index.html'), html);
  fs.writeFileSync(path.join(root, 'release-version.mjs'), 'export const fixtureVersion = "source";');
  fs.writeFileSync(
    path.join(root, 'sw.js'),
    "const CACHE = 'habit-tracker-v1.0.0-000000000000';\n" +
      'const NAVIGATION_TIMEOUT_MS = 2500;\n' +
      'const ASSETS = [];\n'
  );
  fs.mkdirSync(path.join(root, 'downloads'), { recursive: true });
  fs.writeFileSync(path.join(root, 'downloads', 'InstallWidgets.scriptable'),
    JSON.stringify({ name: 'InstallWidgets', script: 'await main();' }, null, 2));
  return root;
}

test('asset discovery rejects a symlink whose real path escapes the repository root', t => {
  const root = createFixture(t, '<script src="./assets/escaped.js"></script>');
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'habit-tracker-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const outsideFile = path.join(outside, 'secret.js');
  fs.writeFileSync(outsideFile, 'globalThis.secret = true;');
  fs.mkdirSync(path.join(root, 'assets'));
  fs.symlinkSync(outsideFile, path.join(root, 'assets', 'escaped.js'), 'file');

  assert.throws(
    () => discoverAssets(root),
    /symlink resolves outside the repository root/,
    'a symlink inside the checkout must not copy a file from outside it'
  );
});

test('service-worker rendering treats generated content literally', () => {
  const asset = './asset-$&-$' + String.fromCharCode(96) + "-$$-$'.js";
  const generatedBlock = 'const ASSETS = ' + JSON.stringify([asset], null, 2) + ';';
  const template = [
    "const CACHE = 'old-cache';",
    'const NAVIGATION_TIMEOUT_MS = 2500;',
    'const ASSETS = [];',
    ''
  ].join('\n');
  const rendered = renderServiceWorker(template, {
    cacheName: 'habit-tracker-v1.0.0-testfingerprint',
    assets: [asset]
  });

  assert.ok(rendered.includes(generatedBlock), 'replacement tokens in asset names must remain unchanged');
});

test('build output is restricted to the repository _site directory', t => {
  const root = createFixture(t);
  const protectedInside = path.join(root, 'docs');
  fs.mkdirSync(protectedInside);
  const insideMarker = path.join(protectedInside, 'keep.txt');
  fs.writeFileSync(insideMarker, 'keep');

  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'habit-tracker-protected-output-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const outsideMarker = path.join(outside, 'keep.txt');
  fs.writeFileSync(outsideMarker, 'keep');

  assert.throws(
    () => buildPwa({ rootDir: root, outputDir: protectedInside }),
    /restricted to the repository _site directory/
  );
  assert.throws(
    () => buildPwa({ rootDir: root, outputDir: outside }),
    /restricted to the repository _site directory/
  );
  assert.equal(fs.readFileSync(insideMarker, 'utf8'), 'keep');
  assert.equal(fs.readFileSync(outsideMarker, 'utf8'), 'keep');
});

test('build refuses a symlink as its _site output directory', t => {
  const root = createFixture(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'habit-tracker-output-link-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const marker = path.join(outside, 'keep.txt');
  fs.writeFileSync(marker, 'keep');
  fs.symlinkSync(outside, path.join(root, '_site'), 'dir');

  assert.throws(
    () => buildPwa({ rootDir: root }),
    /must not be a symbolic link/
  );
  assert.equal(fs.readFileSync(marker, 'utf8'), 'keep');
});

test('build writes the app shell to the allowed _site directory', t => {
  const root = createFixture(t);
  const output = path.join(root, '_site');
  const result = buildPwa({ rootDir: root });

  assert.equal(result.outputDir, output);
  assert.equal(fs.existsSync(path.join(output, 'index.html')), true);
  assert.equal(fs.existsSync(path.join(output, 'sw.js')), true);
  assert.equal(fs.existsSync(path.join(output, 'release-version.mjs')), true);
});


test('build accepts only strict stable semantic versions',t=>{
  const root=createFixture(t);
  const packagePath=path.join(root,'package.json');
  for(const version of ['01.2.3','1.02.3','1.2.03','1.2.3-rc.1','1.2.3+build.1']){
    fs.writeFileSync(packagePath,JSON.stringify({version}));
    assert.throws(()=>buildPwa({rootDir:root}),
      /stable semantic product version/,
      'non-stable or non-canonical version must be rejected: '+version);
  }
  fs.writeFileSync(packagePath,JSON.stringify({version:'0.1.0'}));
  assert.equal(buildPwa({rootDir:root}).cacheName.startsWith('habit-tracker-v0.1.0-'),true);
});

test('build copies and precaches the same-origin Scriptable installer package', t => {
  const root = createFixture(t);
  const asset = './downloads/InstallWidgets.scriptable';
  const source = fs.readFileSync(path.join(root, 'downloads', 'InstallWidgets.scriptable'), 'utf8');
  const result = buildPwa({ rootDir: root });
  const copiedPath = path.join(result.outputDir, 'downloads', 'InstallWidgets.scriptable');

  assert.ok(result.assets.includes(asset), 'the helper package must be part of the app shell');
  assert.equal(fs.readFileSync(copiedPath, 'utf8'), source,
    'the deployed package must retain its .scriptable contents and filename');
  const worker = fs.readFileSync(path.join(result.outputDir, 'sw.js'), 'utf8');
  assert.ok(worker.includes(JSON.stringify(asset)),
    'offline precache must include the same-origin helper package');
});
