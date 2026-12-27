'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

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

test('Scriptable setup uses a same-origin download with the .scriptable filename', async () => {
  await ready;
  const { documentRef, link, calls } = createDocument();

  assert.equal(installer.downloadScriptableSetup(documentRef), true);
  assert.equal(link.href, './downloads/InstallWidgets.scriptable');
  assert.equal(link.download, 'InstallWidgets.scriptable');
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
  const raw = fs.readFileSync(packagePath, 'utf8');
  const parsed = JSON.parse(raw);

  assert.equal(parsed.name, 'InstallWidgets');
  assert.equal(parsed.always_run_in_app, true);
  assert.equal(typeof parsed.script, 'string');
  assert.ok(parsed.script.includes('selectTarget'));
  assert.ok(parsed.script.includes('habit-tracker'));
  assert.ok(parsed.script.includes('validateDownloadedSource'));
  assert.ok(parsed.script.includes('writeVerifiedFile'));
});
