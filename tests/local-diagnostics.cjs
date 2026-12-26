'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'src/utils/local-diagnostics.mjs'), 'utf8');
const storageSource = fs.readFileSync(path.join(__dirname, '..', 'src/stores/storage.mjs'), 'utf8');

let CAPACITY;
let EVENT_CODES;
let createLocalDiagnostics;
const moduleReady = import('../src/utils/local-diagnostics.mjs').then(module => {
  ({ CAPACITY, EVENT_CODES, createLocalDiagnostics } = module);
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

test('diagnostics accept only allow-listed event codes and store timestamp plus code', () => {
  let now = 1800000000000;
  const diagnostics = createLocalDiagnostics(() => now++);

  assert.equal(diagnostics.record('storage-write-failed'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(diagnostics.snapshot())), [
    { code: 'storage-write-failed', timestamp: 1800000000000 }
  ]);
  assert.equal(diagnostics.record('user-entered-habit-title'), false);
  assert.equal(diagnostics.record('storage-write-failed', {
    key: 'ht:private-record',
    value: 'private content',
    message: 'contains user data',
    stack: 'sensitive stack'
  }), false);
  assert.deepEqual(Object.keys(diagnostics.snapshot()[0]).sort(), ['code', 'timestamp']);
});

test('diagnostic ring buffer is bounded and returns entries in chronological order', () => {
  let now = 1000;
  const diagnostics = createLocalDiagnostics(() => now++);

  for (let index = 0; index < CAPACITY + 7; index++) {
    assert.equal(diagnostics.record(EVENT_CODES[index % EVENT_CODES.length]), true);
  }

  const entries = diagnostics.snapshot();
  assert.equal(entries.length, CAPACITY);
  assert.equal(entries[0].timestamp, 1007);
  assert.equal(entries[entries.length - 1].timestamp, 1000 + CAPACITY + 6);
  assert.ok(entries.every(entry => EVENT_CODES.includes(entry.code)));
});

test('diagnostic snapshots are immutable copies and cannot mutate the live buffer', () => {
  const diagnostics = createLocalDiagnostics(() => 42);
  diagnostics.record('storage-read-failed');

  const snapshot = diagnostics.snapshot();
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot[0]));
  assert.throws(() => snapshot.push({ code: 'app-action-failed', timestamp: 43 }), error => error && error.name === 'TypeError');
  assert.throws(() => { snapshot[0].code = 'app-action-failed'; }, error => error && error.name === 'TypeError');
  assert.deepEqual(JSON.parse(JSON.stringify(diagnostics.snapshot())), [
    { code: 'storage-read-failed', timestamp: 42 }
  ]);
});

test('invalid timestamps cannot break diagnostics or store non-finite values', () => {
  const diagnostics = createLocalDiagnostics(() => Number.NaN);
  assert.equal(diagnostics.record('indexeddb-open-failed'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(diagnostics.snapshot())), [
    { code: 'indexeddb-open-failed', timestamp: 0 }
  ]);
});

test('diagnostics helper has no persistence, telemetry, or browser data transport dependency', () => {
  assert.doesNotMatch(source, /\b(?:localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|navigator|caches)\b/);
  assert.doesNotMatch(source, /\b(?:console\.|JSON\.stringify|Request\(|Response\()/);
});

test('local diagnostics exposes named exports without publishing a browser global', () => {
  assert.match(source, /^export const CAPACITY\s*=\s*50;/m);
  assert.match(source, /^export const EVENT_CODES\s*=\s*Object\.freeze\(/m);
  assert.match(source, /^export function createLocalDiagnostics\(/m);
  assert.match(source, /export const LocalDiagnostics = createLocalDiagnostics\(\);/);
  assert.doesNotMatch(source,/window\.HabitDiagnostics|globalThis\.HabitDiagnostics|__HT_TEST_STORAGE_BRIDGE__/);
});

test('every storage diagnostic category is registered in the privacy-safe allow-list', () => {
  const usedCodes = [...storageSource.matchAll(/recordLocalDiagnostic\\(\\s*'([^']+)'/g)]
    .map(match => match[1]);
  const unregistered = [...new Set(usedCodes.filter(code => !EVENT_CODES.includes(code)))];

  assert.deepEqual(unregistered, [],
    'storage must not attempt to record diagnostic categories rejected by LocalDiagnostics');

  const diagnostics = createLocalDiagnostics(() => 77);
  assert.equal(diagnostics.record('vault-kdf-upgrade-failed'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(diagnostics.snapshot())), [
    {code:'vault-kdf-upgrade-failed',timestamp:77}
  ]);
});
