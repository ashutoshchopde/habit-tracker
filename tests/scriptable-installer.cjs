'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let installer;
const ready = import('../src/utils/scriptable-installer.mjs').then(module => {
  installer = module;
});

function createDocument(options = {}) {
  const calls = [];
  const link = {
    click() {
      calls.push('click');
      if (options.clickError) throw options.clickError;
    },
    remove() {
      calls.push('remove');
    }
  };
  const documentRef = {
    createElement(tag) {
      calls.push(['createElement', tag]);
      return link;
    },
    body: {
      appendChild(node) {
        calls.push(['appendChild', node]);
      }
    }
  };
  return { documentRef, link, calls };
}

test('Scriptable setup uses a same-origin download with the .js filename', async () => {
  await ready;
  const { documentRef, link, calls } = createDocument();

  assert.equal(installer.downloadScriptableSetup(documentRef), true);
  assert.equal(link.href, './downloads/InstallWidgets.js');
  assert.equal(link.download, 'InstallWidgets.js');
  assert.equal(link.rel, 'noopener');
  assert.equal(link.hidden, true);
  assert.deepEqual(calls.map(call => Array.isArray(call) ? call[0] : call),
    ['createElement', 'appendChild', 'click', 'remove']);
});

test('Scriptable setup removes the temporary link when the download click throws', async () => {
  await ready;
  const failure = new Error('simulated download failure');
  const { documentRef, calls } = createDocument({ clickError: failure });

  assert.throws(() => installer.downloadScriptableSetup(documentRef), error => error === failure);
  assert.equal(calls.at(-1), 'remove');
});

test('Scriptable setup rejects an unavailable document without navigation fallback', async () => {
  await ready;
  assert.throws(() => installer.downloadScriptableSetup(null), /document body/);
  assert.throws(() => installer.downloadScriptableSetup({ createElement() {}, body: null }), /document body/);
});

test('bundled Scriptable helper is a valid InstallWidgets package', () => {
  const root = path.resolve(__dirname, '..');
  const packagePath = path.join(root, 'downloads', 'InstallWidgets.scriptable');
  const sourcePath = path.join(root, 'downloads', 'InstallWidgets.js');
  const parsed = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  const source = fs.readFileSync(sourcePath, 'utf8');

  assert.equal(parsed.name, 'InstallWidgets');
  assert.equal(parsed.always_run_in_app, true);
  assert.equal(typeof parsed.script, 'string');
  assert.equal(source, parsed.script,
    'the JavaScript import file must contain the exact script from the native package');
  assert.ok(source.startsWith('// Variables used by Scriptable.'));
  assert.ok(source.includes('selectTarget'));
  assert.ok(source.includes('habit-tracker'));
  assert.ok(source.includes('validateDownloadedSource'));
  assert.ok(source.includes('writeVerifiedFile'));
});

test('Scriptable installer defaults to Habit Tracker only and rejects other projects', () => {
  const root = path.resolve(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'downloads', 'InstallWidgets.js'), 'utf8');
  const selector = source.match(/const INSTALL_FILES = \[[\s\S]*?\];\s*function selectTarget\(target\) \{[\s\S]*?\n\}/);

  assert.ok(selector, 'the installer must keep its explicit approved-file allowlist');
  const selectTarget = vm.runInNewContext(selector[0] + '\nselectTarget');

  const defaultFiles = JSON.parse(JSON.stringify(selectTarget(undefined)));
  assert.deepEqual(defaultFiles.map(file => file.filename), [
    'HabitTrackerWidget.js',
    'ImportHabitSnapshot.js'
  ]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(selectTarget('habit-tracker'))).map(file => file.filename),
    ['HabitTrackerWidget.js', 'ImportHabitSnapshot.js']
  );
  assert.equal(selectTarget('HabitTrackerWidget.js').length, 1);
  assert.throws(() => selectTarget('all'), /Unsupported install target/);
  assert.throws(() => selectTarget('QuoteWidget.js'), /Unsupported install target/);
  assert.doesNotMatch(source, /Daily_Motivational_Quotes|ImportQuotes\.js|QuoteWidget\.js|quotes\.txt/);
});


test('post-install preview runs the Habit Tracker widget instead of only opening its editor', () => {
  const root = path.resolve(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'downloads', 'InstallWidgets.js'), 'utf8');

  assert.ok(source.includes('const scriptToRun = "HabitTrackerWidget";'));
  assert.ok(source.includes('finished.addAction("Preview Habit Tracker widget");'));
  assert.ok(source.includes('await Safari.open("scriptable:///run/" + encodeURIComponent(scriptToRun));'));
  assert.doesNotMatch(source, /scriptable:\/\/\/open\//);
});


test('installer writes beside its registered Scriptable script in both iCloud and app-group storage', () => {
  const root = path.resolve(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'downloads', 'InstallWidgets.js'), 'utf8');
  const helper = source.match(/function scriptDirectoryFromFilename\(filename\) \{[\s\S]*?\n\}/);
  assert.ok(helper, 'the installer must derive the destination from its own registered script path');
  const scriptDirectoryFromFilename = vm.runInNewContext('(' + helper[0].replace(/^function scriptDirectoryFromFilename/, 'function') + ')');

  assert.equal(
    scriptDirectoryFromFilename('/private/var/mobile/Library/Mobile Documents/iCloud~dk.simonbs.Scriptable/Documents/InstallWidgets.js'),
    '/private/var/mobile/Library/Mobile Documents/iCloud~dk.simonbs.Scriptable/Documents'
  );
  assert.equal(
    scriptDirectoryFromFilename('/private/var/mobile/Containers/Shared/AppGroup/4BEF/Documents/InstallWidgets.js'),
    '/private/var/mobile/Containers/Shared/AppGroup/4BEF/Documents'
  );
  assert.throws(() => scriptDirectoryFromFilename(undefined), /Cannot determine/);
  assert.throws(() => scriptDirectoryFromFilename('/tmp/other.js'), /Cannot determine/);
  assert.ok(source.includes('writeVerifiedFile(existingManager, item.file, item.code, scriptsDirectory)'));
  assert.ok(source.includes('existingManager.listContents(scriptsDirectory)'));
  assert.doesNotMatch(source, /existingManager\.documentsDirectory\(\), file\.filename/);
});
