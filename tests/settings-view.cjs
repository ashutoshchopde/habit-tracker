'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let settingsViewModule;
let renderSettingsView;
const moduleReady = import('../src/views/settings-view.mjs').then(module => {
  settingsViewModule = module;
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
    style: {},
    appendChild(child) { this.children.push(child); return child; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    querySelector(selector) {
      return walk(this, child => selector === 'strong' && child.tag === 'strong')[0] || null;
    },
    get value() { return this._value ?? this.attributes.value ?? ''; },
    set value(next) { this._value = String(next); },
    get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent || '').join(''); },
    set textContent(value) { this.children = [String(value)]; },
    getAttribute(name) { return this.attributes[name] ?? null; }
  };
  for (const [name,value] of Object.entries(attributes)) {
    if (name.startsWith('on') && typeof value === 'function') node[name] = value;
  }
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
    setWeekStart: value => { state.weekStart = Number(value); calls.push(['setWeekStart', value]); },
    setHapticsEnabled: value => { state.hapticsEnabled = Boolean(value); calls.push(['setHapticsEnabled', value]); },
    setGraceEnabled: value => { state.graceEnabled = Boolean(value); calls.push(['setGraceEnabled', value]); },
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
    exportWidgetSnapshot: () => calls.push(['exportWidgetSnapshot']),
    openScriptableInstaller: () => calls.push(['openScriptableInstaller']),
    downloadScriptableSetup: () => calls.push(['downloadScriptableSetup']),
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
    openCustomListManager:options=>calls.push(options===undefined?['openCustomListManager']:['openCustomListManager',options]),
    addHabitCategory:value=>calls.push(['addHabitCategory',value])||true,
    removeHabitCategory:value=>calls.push(['removeHabitCategory',value])||true,
    getCustomListSummary:()=>({listCount:2,itemCount:7,presetCount:18,lists:[{id:'groceries',name:'Groceries',itemCount:4},{id:'household',name:'Household',itemCount:3}]}),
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
  for (const label of ['Personalize', 'Reusable Lists', 'Backup health', 'Data & Backup', 'iPhone Widget', 'Home Screen', 'Privacy']) {
    assert.ok(text.includes(label), 'Settings must render ' + label);
  }
  assert.ok(text.includes('1 of 2 restore points verified'));
  assert.ok(text.includes('3'), 'Backup summary should show active-habit data');
  assert.ok(text.includes('Version 7.0.0'));
  assert.ok(text.includes('Created with ❤️ by Ashu & AI'));
  assert.ok(!text.includes('Data stays on this device'));
  assert.ok(!text.includes('APP_VERSION'));
  assert.ok(text.includes('Browser records are not encrypted at rest by default.'),
    'the opt-in vault state must be visible without opening the details sheet');
  assert.ok(text.includes('Anyone with access to this browser profile may read them'));
  assert.ok(text.includes('extensions with suitable access'));
  assert.equal(walk(view, node => node.id === 'setting-device-data-protection').length, 1);

  const healthCard = walk(view, node => node.getAttribute('id') === 'settings-backup-health')[0];
  const dataBackupGroup = walk(view, node =>
    node.getAttribute('class') === 'grouped settings-grouped' &&
    node.children.includes(healthCard)
  )[0];
  assert.ok(dataBackupGroup, 'Backup health should be inside the Data & Backup settings group');
  assert.equal(dataBackupGroup.children[0], healthCard,
    'Backup health should lead the Data & Backup group');
  assert.equal(walk(view, node =>
    node.getAttribute('class') === 'section-header' && node.textContent === 'Backup health'
  ).length, 0, 'Backup health should no longer take a separate top-level section');
});

test('Settings exposes a separate read-only widget snapshot export action',()=>{
  const {view,calls}=createHarness();
  const row=walk(view,node=>node.id==='setting-export-widget-snapshot')[0];
  assert.ok(row,'the widget snapshot action should be discoverable in the iPhone Widget section');
  assert.match(row.textContent,/read-only snapshot with Scriptable/i);
  row.onclick();
  assert.ok(calls.some(call=>call[0]==='exportWidgetSnapshot'));
});

test('Settings provides the one-time Scriptable JavaScript installer action',()=>{
  const {view,calls}=createHarness();
  const row=walk(view,node=>node.id==='setting-download-scriptable-setup')[0];
  assert.ok(row,'first-time Scriptable setup should be available from Settings');
  assert.ok(row.textContent.includes('iCloud Drive/Scriptable'));
  row.onclick();
  assert.ok(calls.some(call=>call[0]==='downloadScriptableSetup'));
});

test('Settings exposes a direct Scriptable install and update action',()=>{
  const {view,calls}=createHarness();
  const row=walk(view,node=>node.id==='setting-install-scriptable-widget')[0];
  assert.ok(row,'the Scriptable installer should be discoverable in the iPhone Widget section');
  assert.match(row.textContent,/run the installer in Scriptable after the one-time setup/i);
  row.onclick();
  assert.ok(calls.some(call=>call[0]==='openScriptableInstaller'));
});

test('Settings communicates when device encryption is enabled',()=>{
  const {view}=createHarness({context:{vaultEnabled:true}});
  const text=view.textContent;
  assert.ok(text.includes('Device encryption is on: app records are encrypted before storage'));
  assert.ok(text.includes('While unlocked, the running app can read your records'));
  assert.ok(text.includes('malicious same-origin code, extensions with suitable access'));
  assert.ok(!text.includes('Browser records are not encrypted at rest by default.'));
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
  assert.deepEqual(calls.slice(-1), [['setGraceEnabled', false]]);

  const weekStart = walk(view, node => node.tag === 'select' && node.getAttribute('aria-label') === 'Week starts on')[0];
  weekStart.value = '0';
  weekStart.listeners.change();
  assert.equal(state.weekStart, 0);
  assert.deepEqual(calls.slice(-1), [['setWeekStart', '0']]);

  const haptics = walk(view, node => node.tag === 'input' && node.getAttribute('aria-label') === 'Haptic feedback')[0];
  haptics.checked = false;
  haptics.listeners.change();
  assert.equal(state.hapticsEnabled, false);
  assert.deepEqual(calls.slice(-1), [['setHapticsEnabled', false]]);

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
test('Settings View is composed through the Settings Controller with explicit services', () => {
  const app = read('src/app.js');
  const entry = read('app-entry.js');
  const moduleSource = read('src/views/settings-view.mjs');
  const controller = read('src/controllers/settings-controller.mjs');
  assert.match(app, /renderSettingsView,\s*renderTextSizePicker as renderSettingsTextSizePicker/);
  assert.match(app, /^import \{ createSettingsController \} from '\.\/controllers\/settings-controller\.mjs';/m);
  assert.match(app, /const settingsController=createSettingsController\(\{/);
  assert.match(app, /const SCRIPTABLE_WIDGET_INSTALL_URL = 'https:\/\/open\.scriptable\.app\/run\/InstallWidgets\?target=habit-tracker';/);
  assert.match(app, /openScriptableInstaller:\(\)=>\{ window\.location\.href = SCRIPTABLE_WIDGET_INSTALL_URL; \}/);
  assert.match(app, /^import \{ downloadScriptableSetup \} from '\.\/utils\/scriptable-installer\.mjs';/m);
  assert.match(app, /downloadScriptableSetup:\(\)=>downloadScriptableSetup\(document\),/);
  assert.doesNotMatch(app, /SCRIPTABLE_INSTALLER_PACKAGE_URL|raw\.githubusercontent\.com\/ashutoshchopde\/Iphone_Widgets\/main\/Daily_Motivational_Quotes\/install\/InstallWidgets\.scriptable/);
  assert.match(app, /function renderSettings\(view\)\s*\{\s*return settingsController\.renderSettings\(view\);\s*\}/);
  assert.doesNotMatch(app, /window\.HabitSettingsView/);
  assert.doesNotMatch(entry, /settings-view\.js|settings-view\.mjs|settings-controller\.mjs/);
  assert.match(moduleSource, /^export function renderSettingsView\(/m);
  assert.match(moduleSource, /^export function renderTextSizePicker\(/m);
  assert.match(moduleSource, /^export function renderThemePresetPicker\(/m);
  assert.doesNotMatch(moduleSource, /window\.HabitSettingsView|globalThis\.HabitSettingsView/);
  assert.match(controller, /^export function createSettingsController\(/m);
  assert.match(controller, /renderSettingsView\(mount,\{/);
  assert.match(app, /habitThemes:window\.HABIT_THEMES/);
  assert.match(app, /vaultEnabled:HabitStorage\.isVaultEnabled/);
  assert.match(app, /^import \{ HabitStorage, setStorageAdapterForTests, createIndexedDBStorage \} from '\.\/stores\/storage\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitStorage/);
  assert.match(app, /appVersion:HabitTrackerBuild\.version/);
  assert.match(app, /^import \{ HabitTrackerBuild \} from '\.\.\/release-version\.mjs';/m);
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

test('Settings view delegates all preference mutations to the Settings Controller',()=>{
  const moduleSource=read('src/views/settings-view.mjs');
  assert.match(moduleSource,/setWeekStart\(value\)/);
  assert.match(moduleSource,/setHapticsEnabled\(value\)/);
  assert.match(moduleSource,/setGraceEnabled\(value\)/);
  assert.doesNotMatch(moduleSource,/state\.(?:weekStart|hapticsEnabled|graceEnabled)\s*=(?!=)/);
  assert.doesNotMatch(moduleSource,/saveMeta\s*\(/);
});

test('Settings picker views preserve selection semantics and route actions to injected commands',()=>{
  const host=createNode('div');
  const selected=[];
  settingsViewModule.renderThemePresetPicker(host,{
    el:createNode,
    icon:name=>createNode('svg',{'data-icon':name}),
    themes:{ocean:{name:'Ocean',light:{bg:'#FFFFFF',blue:'#0066CC',green:'#00AA66'}}},
    themePreset:'default',
    customTheme:null,
    onClose:()=>selected.push('close'),
    onSelect:value=>selected.push(value),
    onImport:()=>selected.push('import'),
    onRemove:()=>selected.push('remove')
  });
  const choices=walk(host,node=>node.tag==='button' && node.getAttribute('aria-pressed')!==null);
  assert.equal(choices.length,2);
  assert.equal(choices[0].getAttribute('aria-pressed'),'true');
  choices[1].listeners.click();
  assert.deepEqual(selected,['ocean']);

  const nameHost=createNode('div');
  const nameInput=settingsViewModule.renderNameForm(nameHost,{
    el:createNode,value:'Ashu',
    onCancel:()=>selected.push('cancel'),
    onSave:value=>selected.push(value)
  });
  assert.equal(nameInput.value,'Ashu');
  nameInput.value='Updated';
  const saveButton=walk(nameHost,node=>node.tag==='button' && node.textContent==='Save')[0];
  saveButton.onclick();
  assert.equal(selected.at(-1),'Updated');

  const appearanceHost=createNode('div');
  settingsViewModule.renderAppearancePicker(appearanceHost,{
    el:createNode,icon:name=>createNode('svg',{'data-icon':name}),
    value:'system',onClose:()=>selected.push('close'),
    onSelect:value=>selected.push('appearance:'+value)
  });
  walk(appearanceHost,node=>node.tag==='button' && node.textContent.includes('Dark'))[0].onclick();
  assert.equal(selected.at(-1),'appearance:dark');

  const weekHost=createNode('div');
  settingsViewModule.renderWeekStartPicker(weekHost,{
    el:createNode,icon:name=>createNode('svg',{'data-icon':name}),
    value:1,onClose:()=>selected.push('close'),
    onSelect:value=>selected.push('week:'+value)
  });
  walk(weekHost,node=>node.tag==='button' && node.textContent==='Sunday')[0].onclick();
  assert.equal(selected.at(-1),'week:0');
});

test('Accent, text-size and iOS install guide renderers expose functional controls',()=>{
  const selected=[];
  const accentHost=createNode('div');
  const accent=settingsViewModule.renderAccentPicker(accentHost,{
    el:createNode,colors:['#007AFF','#34C759'],currentColor:'#007AFF',
    onClose:()=>selected.push('close'),
    onApply:value=>selected.push('accent:'+value),
    onReset:()=>selected.push('reset')
  });
  const swatches=walk(accentHost,node=>node.tag==='button' && node.getAttribute('aria-label')?.startsWith('Accent'));
  assert.equal(swatches.length,2);
  swatches[1].onclick();
  assert.equal(selected.at(-1),'accent:#34C759');
  accent.input.value='#ABCDEF';
  walk(accentHost,node=>node.tag==='button' && node.textContent==='Apply')[0].onclick();
  assert.equal(selected.at(-1),'accent:#ABCDEF');

  const textHost=createNode('div');
  const textSize=settingsViewModule.renderTextSizePicker(textHost,{
    el:createNode,
    options:[{value:'standard',label:'Standard'},{value:'large',label:'Large'}],
    systemSupported:true,
    textSizeOption:value=>({label:value==='large'?'Large':'Standard'}),
    getSelection:()=>({textSize:'standard',textSizeMode:'manual'}),
    onSelectSystem:()=>selected.push('system'),
    onSelectSize:value=>selected.push('size:'+value),
    onDone:()=>selected.push('done')
  });
  assert.ok(textSize);
  walk(textHost,node=>node.tag==='button' && node.getAttribute('data-text-size-option')==='large')[0].onclick();
  assert.equal(selected.at(-1),'size:large');
  walk(textHost,node=>node.tag==='button' && node.textContent==='Done')[0].onclick();
  assert.equal(selected.at(-1),'done');

  const iosHost=createNode('div');
  settingsViewModule.renderIOSInstallGuide(iosHost,{
    el:createNode,installShareSvg:()=>createNode('svg'),
    onClose:()=>selected.push('ios-close')
  });
  assert.ok(iosHost.textContent.includes('Tap the Share button in Safari'));
  assert.ok(iosHost.textContent.includes('Tap "Add" in the top right'));
});

test('Settings view shows Vacation disclosure row and renders habit selection sheet without tasks',()=>{
  const {view,calls}=createHarness({
    state:{
      vacation:{active:true,startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['h1'],history:[]}
    },
    context:{
      openVacationSheet:()=>calls.push(['openVacationSheet'])
    }
  });
  const row=walk(view,node=>node.id==='setting-vacation')[0];
  assert.ok(row,'Settings must expose a Vacation mode row');
  assert.match(row.textContent,/On · 1 habit/);
  row.onclick();
  assert.deepEqual(calls.at(-1),['openVacationSheet']);

  const saved=[];
  let ended=0;
  const sheetHost=createNode('div');
  const refs=settingsViewModule.renderVacationSheet(sheetHost,{
    el:createNode,
    todayKey:'2026-12-19',
    typeLabels:{daily:'Daily'},
    habits:[
      {id:'h1',name:'Meditate',type:'daily',archived:false,color:'#34C759'},
      {id:'h2',name:'Journal',type:'daily',archived:false,color:'#007AFF'},
      {id:'h3',name:'Archived',type:'daily',archived:true,color:'#999999'}
    ],
    vacation:{active:true,startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['h1'],history:[]},
    getStreak:habit=>habit.id==='h1'?9:0,
    onSave:payload=>saved.push(payload),
    onEnd:()=>{ended++;},
    onCancel:()=>{}
  });
  assert.equal(refs.checkboxes.length,2,'only active habits appear in vacation picker');
  assert.equal(refs.checkboxes[0].input.checked,true);
  assert.equal(refs.checkboxes[1].input.checked,false);
  assert.ok(sheetHost.textContent.includes('9d streak'));
  assert.ok(sheetHost.textContent.includes('To-Do tasks are not affected'));

  const selectNone=walk(sheetHost,node=>node.getAttribute('id')==='vacation-select-none')[0];
  const saveBtn=walk(sheetHost,node=>node.tag==='button'&&node.textContent==='Save')[0];
  selectNone.onclick();
  saveBtn.onclick();
  assert.equal(saved.length,0);
  assert.match(refs.errorBox.textContent,/Select at least one habit/);

  refs.checkboxes[1].input.checked=true;
  refs.checkboxes[1].input.listeners.change();
  saveBtn.onclick();
  assert.deepEqual(saved,[{startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['h2']}]);

  walk(sheetHost,node=>node.getAttribute('id')==='vacation-end-btn')[0].onclick();
  assert.equal(ended,1);
});



test('Settings exposes saved reusable lists, summary and a direct Add List action',()=>{
  const {view,calls}=createHarness();
  const row=walk(view,node=>node.tag==='button'&&node.id==='setting-custom-lists')[0];
  assert.ok(row);
  assert.ok(row.textContent.includes('2 lists'));
  assert.ok(row.textContent.includes('7 items'));
  assert.ok(row.textContent.includes('18 quantity presets'));
  row.onclick();
  assert.deepEqual(calls.at(-1),['openCustomListManager']);
  const saved=walk(view,node=>node.tag==='button'&&node.id==='setting-custom-list-groceries')[0];
  assert.ok(saved);
  assert.ok(saved.textContent.includes('Groceries'));
  saved.onclick();
  assert.deepEqual(calls.at(-1),['openCustomListManager',{listId:'groceries'}]);
  const add=walk(view,node=>node.tag==='button'&&node.id==='setting-add-custom-list')[0];
  assert.ok(add);
  add.onclick();
  assert.deepEqual(calls.at(-1),['openCustomListManager',{createNew:true}]);
});

test('Settings exposes custom-category management and prevents removing categories in use',()=>{
  const {view,calls}=createHarness({
    state:{
      customCategories:['Outdoors','Creative'],
      habits:[{id:'h1',name:'Walk',category:'Outdoors'}]
    }
  });
  const input=walk(view,node=>node.tag==='input'&&node.getAttribute('id')==='setting-new-category')[0];
  const add=walk(view,node=>node.tag==='button'&&node.getAttribute('id')==='setting-add-category')[0];
  assert.ok(input);
  assert.ok(add);
  input.value='Reading';
  add.onclick();
  assert.deepEqual(calls.at(-1),['addHabitCategory','Reading']);
  const inUse=walk(view,node=>node.tag==='button'&&node.getAttribute('id')==='setting-remove-category-1')[0];
  const unused=walk(view,node=>node.tag==='button'&&node.getAttribute('id')==='setting-remove-category-2')[0];
  assert.ok(inUse);
  assert.equal(inUse.getAttribute('disabled'),true);
  assert.ok(unused);
  unused.onclick();
  assert.deepEqual(calls.at(-1),['removeHabitCategory','Creative']);
});

