'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let renderSettingsView;
const moduleReady = import('../src/views/settings-view.mjs').then(module => {
  ({ renderSettingsView } = module);
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

function createNode(tag, attributes = {}, ...children) {
  const node = {
    tag,
    attributes: { ...attributes },
    children: [],
    listeners: Object.create(null),
    appendChild(child) { this.children.push(child); return child; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    get textContent() {
      return this.children.map(child =>
        typeof child === 'string' ? child : child.textContent || ''
      ).join('');
    },
    getAttribute(name) { return this.attributes[name] ?? null; }
  };
  for (const child of children) node.appendChild(child);
  return node;
}

function walk(node, predicate, matches = []) {
  if (predicate(node)) matches.push(node);
  for (const child of node.children || []) {
    if (child && typeof child === 'object') walk(child, predicate, matches);
  }
  return matches;
}

function createHarness(overrides = {}) {
  const calls = [];
  const state = {
    userName: '',
    theme: 'system',
    themePreset: 'default',
    customTheme: null,
    weekStart: 1,
    textSize: 'standard',
    textSizeMode: 'manual',
    hapticsEnabled: true,
    accentColor: '#5B8DEF',
    graceEnabled: true,
    ...overrides.state
  };
  const view = createNode('main');
  const context = {
    state,
    el: createNode,
    icon: name => createNode('svg', { 'data-icon': name }),
    openNameForm: () => calls.push(['openNameForm']),
    applyTheme: value => calls.push(['applyTheme', value]),
    rerender: () => calls.push(['render']),
    openThemePresetPicker: () => calls.push(['openThemePresetPicker']),
    openTextSizePicker: () => calls.push(['openTextSizePicker']),
    textSizeOption: value => ({ label: 'Text ' + value }),
    supportsHaptics: () => true,
    saveMeta: () => calls.push(['saveMeta']),
    openAccentPicker: () => calls.push(['openAccentPicker']),
    getBackupHealth: () => ({
      latestBackupAt: 0,
      validSnapshots: 1,
      activeHabits: 3,
      completionMonths: 4,
      noteCount: 2,
      appStorageBytes: 2048
    }),
    formatDateTime: () => 'Not recorded',
    formatBackupSize: bytes => bytes + ' bytes',
    openExportSheet: () => calls.push(['openExportSheet']),
    importData: () => calls.push(['importData']),
    exportCSV: () => calls.push(['exportCSV']),
    restoreAutoBackup: () => calls.push(['restoreAutoBackup']),
    openDeviceDataProtection: () => calls.push(['openDeviceDataProtection']),
    eraseAllDataOnThisDevice: () => calls.push(['eraseAllDataOnThisDevice']),
    loadSampleData: () => calls.push(['loadSampleData']),
    openPackPicker: () => calls.push(['openPackPicker']),
    installState: () => 'ios-guide',
    triggerInstall: () => calls.push(['triggerInstall']),
    openPrivacy: () => calls.push(['openPrivacy']),
    habitThemes: { default: { name: 'Default' }, ocean: { name: 'Ocean' } },
    vaultEnabled: false,
    appVersion: '7.0.0',
    ...overrides.context
  };
  renderSettingsView(view, context);
  return { view, context, calls, state };
}

test('Settings view renders the documented sections, backup health and single release version', () => {
  const { view } = createHarness();
  const text = view.textContent;
  for (const label of ['Personalize', 'Backup health', 'Data & Backup', 'Home Screen', 'Privacy']) {
    assert.ok(text.includes(label), 'Settings must render ' + label);
  }
  assert.ok(text.includes('1 of 2 restore points verified'));
  assert.ok(text.includes('3'), 'Backup summary should show active-habit data');
  assert.ok(text.includes('Version 7.0.0'));
  assert.ok(text.includes('Created with ❤️ by Ashu & AI'));
  assert.ok(!text.includes('Data stays on this device'));
  assert.ok(!text.includes('APP_VERSION'));
  assert.equal(walk(view, node => node.id === 'setting-device-data-protection').length, 1);
});

test('Settings controls call injected commands and persist preference changes', () => {
  const { view, context, calls, state } = createHarness();
  const appearance = walk(view, node =>
    node.tag === 'select' && node.getAttribute('aria-label') === 'Appearance'
  )[0];
  assert.ok(appearance, 'Appearance select should be rendered');
  appearance.value = 'dark';
  appearance.listeners.change();
  assert.deepEqual(calls.slice(0, 2), [['applyTheme', 'dark'], ['render']]);

  const graceRow = walk(view, node =>
    node.tag === 'input' && node.getAttribute('aria-label') === 'Streak Grace'
  )[0];
  assert.ok(graceRow, 'Streak Grace switch should be rendered');
  graceRow.checked = false;
  graceRow.listeners.change();
  assert.equal(state.graceEnabled, false);
  assert.deepEqual(calls.slice(-2), [['saveMeta'], ['render']]);

  const nameRow = walk(view, node =>
    node.tag === 'button' && node.textContent.includes('Your Name')
  )[0];
  assert.ok(nameRow);
  nameRow.onclick();
  assert.deepEqual(calls.at(-1), ['openNameForm']);
  assert.equal(context.state, state);
});

test('Settings view reflects protected-vault and install capability state', () => {
  const { view } = createHarness({
    context: { vaultEnabled: true, installState: () => 'unsupported' }
  });
  assert.ok(view.textContent.includes('Device data protection · On'));
  assert.ok(view.textContent.includes('Encrypted local records'));
  assert.ok(!view.textContent.includes('Home Screen'));
});
test('app imports Settings View directly and supplies explicit application commands', () => {
  const app = read('app.js');
  const entry = read('app-entry.js');
  const moduleSource = read('src/views/settings-view.mjs');
  assert.match(app, /^import \{ renderSettingsView \} from '\.\/src\/views\/settings-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitSettingsView/);
  assert.match(app, /renderSettingsView\(view,\s*\{/);
  assert.doesNotMatch(entry, /settings-view\.js|settings-view\.mjs/);
  assert.match(moduleSource, /^export function renderSettingsView\(/m);
  assert.doesNotMatch(moduleSource, /window\.HabitSettingsView|globalThis\.HabitSettingsView/);
  assert.match(app, /habitThemes:window\.HABIT_THEMES/);
  assert.match(app, /vaultEnabled:HabitStorage\.isVaultEnabled/);
  assert.match(app, /^import \{ HabitStorage, setStorageAdapterForTests, createIndexedDBStorage \} from '\.\/src\/stores\/storage\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitStorage/);
  assert.match(app, /appVersion:HabitTrackerBuild\.version/);
  assert.match(app, /^import \{ HabitTrackerBuild \} from '\.\/release-version\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitTrackerBuild/);
});

test('Text size Settings action is delegated to the application controller',()=>{
  const { view, calls } = createHarness();
  const textSizeRow = walk(view, node =>
    node.tag === 'button' && node.id === 'setting-text-size'
  )[0];
  assert.ok(textSizeRow, 'Text size disclosure row should be rendered');
  textSizeRow.onclick();
  assert.deepEqual(calls.at(-1), ['openTextSizePicker']);
});
test('Backup and export Settings rows delegate to application commands',()=>{
  const { view, calls } = createHarness();
  const actions = [
    ['Export JSON', 'openExportSheet'],
    ['Import', 'importData'],
    ['Export CSV', 'exportCSV'],
    ['Restore Auto-Backup', 'restoreAutoBackup']
  ];
  for (const [label] of actions) {
    const row = walk(view, node =>
      node.tag === 'button' && node.textContent.includes(label)
    )[0];
    assert.ok(row, label + ' row should be rendered');
    row.onclick();
  }
  assert.deepEqual(calls, actions.map(([, command]) => [command]));
});
test('Device protection, install guidance, and privacy disclosures delegate to the controller',()=>{
  const { view, calls } = createHarness();
  const actions = [
    ['Device data protection', 'openDeviceDataProtection'],
    ['Install app', 'triggerInstall'],
    ['Privacy', 'openPrivacy']
  ];
  for (const [label] of actions) {
    const row = walk(view, node =>
      node.tag === 'button' && node.textContent.includes(label)
    )[0];
    assert.ok(row, label + ' row should be rendered');
    row.onclick();
  }
  assert.deepEqual(calls, actions.map(([, command]) => [command]));
});
test('Settings view fails fast when the application context is incomplete', () => {
  assert.throws(
    () => renderSettingsView(createNode('main'), { state: {} }),
    /Settings view requires the el command/
  );
});
