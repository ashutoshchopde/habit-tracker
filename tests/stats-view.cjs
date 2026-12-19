'use strict';

const { readModuleOrder, moduleOrderIndex } = require('./module-order.cjs');

const { test,before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let StatsModel;
let SettingsModel;
let CalendarHistoryModel;
let createStatsControllerState;
before(async()=>{
  const [statsModule,settingsModule,calendarModule,stateModule]=await Promise.all([
    import(pathToFileURL(path.join(root,'stats-model.mjs')).href),
    import(pathToFileURL(path.join(root,'settings-model.mjs')).href),
    import(pathToFileURL(path.join(root,'calendar-history-model.mjs')).href),
    import(pathToFileURL(path.join(root,'stats-controller-state.mjs')).href)
  ]);
  StatsModel=statsModule.StatsModel;
  SettingsModel=settingsModule.SettingsModel;
  CalendarHistoryModel=calendarModule.CalendarHistoryModel;
  createStatsControllerState=stateModule.createStatsControllerState;
});

function createHarness(initialTab = 'habits') {
  const nodes = new Map();
  const createNode = (tag, attributes = {}, ...children) => {
    const node = {
      tag,
      attributes: { ...attributes },
      children: [],
      listeners: Object.create(null),
      focused: false,
      appendChild(child) { this.children.push(child); return child; },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] ?? null; },
      addEventListener(name, callback) { this.listeners[name] = callback; },
      focus() { this.focused = true; },
      click() { this.onclick?.(); },
      get textContent() {
        return this.children.map(child =>
          typeof child === 'string' ? child : child?.textContent || ''
        ).join('');
      }
    };
    for (const child of children) node.appendChild(child);
    if (attributes.id) nodes.set(attributes.id, node);
    return node;
  };
  const document = { getElementById: id => nodes.get(id) || null };
  const view = createNode('main');
  const appWindow = {CalendarHistoryModel};
  vm.runInNewContext(read('stats-view.js'), { window: appWindow });
  const viewState = {
    statsTab: initialTab,
    statsPreferences: {
      monthlyCollapsed: true, yearlyCollapsed: true, weeklyCollapsed: true,
      categoriesCollapsed: true, sort: 'attention'
    },
    heatmapState: { y: 0, m: 0 },
    weekReviewOffset: 0,
    yearHeatmapOffset: 0
  };
  const calls = { rerenders: 0 };
  const fn = () => null;
  const context = {
    state: { habits: [], todos: [], weekStart: 1 },
    document,
    el: createNode,
    icon: name => createNode('span', { 'data-icon': name }),
    HABIT_CATEGORIES: [],
    todayDate: () => new Date(2026, 5, 15, 12),
    rerender: () => { calls.rerenders++; },
    viewState,
    CalendarHistoryModel: appWindow.CalendarHistoryModel,
    StatsModel,
    statsDisclosureKeys: SettingsModel.STATS_DISCLOSURE_KEYS,
    computeBestDayOfWeek: fn,
    computeForgivingSummary: fn,
    computeMostConsistent: fn,
    computeWeekReview: fn,
    computeYearActivity: fn,
    completedInMonth: fn,
    daysInMonth: () => 30,
    expectedForMonth: fn,
    filterTodayHabits: habits => habits,
    formatDate: date => date.toDateString(),
    formatForgivingUnits: String,
    formatLocalDate: date => date.toISOString().slice(0, 10),
    getTrackingProgress: fn,
    getWeekStart: fn,
    getWeekdayLabels: () => ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    isCompletedOnDate: fn,
    isRestDay: fn,
    isSameDay: fn,
    isScheduledOn: fn,
    makeAvatar: () => createNode('span'),
    openCalendar: fn,
    pctFor: fn,
    renderSreReliabilityOverview: fn,
    sanitizeCategory: value => value || 'Other',
    saveStatsPreferences: fn,
    statusFor: fn
  };
  return {
    appWindow, context, viewState, calls, view, nodes,
    render: () => appWindow.HabitStatsView.render(view, context)
  };
}

test('Stats view exposes a renderer and rejects missing application context', () => {
  const harness = createHarness();
  assert.equal(typeof harness.appWindow.HabitStatsView.render, 'function');
  assert.throws(() => harness.appWindow.HabitStatsView.render(harness.view, null),
    /application context/);
});

test('Stats view renders accessible section tabs and the empty Habits state', () => {
  const harness = createHarness('habits');
  assert.equal(harness.render(), true);
  assert.match(harness.view.textContent, /OverviewHabitsTasksTrends/);
  assert.match(harness.view.textContent, /Add a habit to see its individual progress and history/);
  assert.equal(harness.nodes.get('stats-tab-habits').getAttribute('aria-selected'), 'true');
  assert.equal(harness.nodes.get('stats-tab-overview').getAttribute('aria-selected'), 'false');
});

test('Stats Tasks tab presents simple task counts without habit analytics',()=>{
  const harness=createHarness('tasks');
  harness.context.state.todos=[
    {id:'weekly',status:'active',completedCount:2},
    {id:'rent',status:'active',completedCount:0},
    {id:'electricity',status:'completed',completedCount:1},
    {id:'stopped',status:'stopped',completedCount:0}
  ];
  assert.equal(harness.render(),true);
  assert.equal(harness.nodes.get('stats-tab-tasks').getAttribute('aria-selected'),'true');
  assert.match(harness.view.textContent,/Total tasks/);
  assert.match(harness.view.textContent,/Pending/);
  assert.match(harness.view.textContent,/Completed occurrences/);
  assert.match(harness.view.textContent,/Stopped/);
  assert.match(harness.view.textContent,/4/);
  assert.match(harness.view.textContent,/2/);
  assert.match(harness.view.textContent,/3/);
  const taskPanel=harness.view.children[harness.view.children.length-1];
  assert.equal(taskPanel.getAttribute('role'),'tabpanel');
  assert.doesNotMatch(taskPanel.textContent,/streak|trend/i);
});

test('Stats tab activation updates selected state, rerenders and restores focus', () => {
  const harness = createHarness('habits');
  harness.render();
  harness.nodes.get('stats-tab-trends').click();
  assert.equal(harness.viewState.statsTab, 'trends');
  assert.equal(harness.calls.rerenders, 1);
  assert.equal(harness.nodes.get('stats-tab-trends').focused, true);
});

test('Stats tablist supports ArrowRight wraparound and Enter-equivalent activation', () => {
  const harness = createHarness('trends');
  harness.render();
  let prevented = false;
  harness.nodes.get('stats-tab-trends').listeners.keydown({
    key: 'ArrowRight',
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.equal(harness.viewState.statsTab, 'overview');
  assert.equal(harness.calls.rerenders, 1);
  assert.equal(harness.nodes.get('stats-tab-overview').focused, true);
});

test('index loads Stats view before app and imports Settings View directly', () => {
  const app = read('app.js');
  const entry = read('app-entry.js');
  const imports = readModuleOrder(root);
  const statsView = moduleOrderIndex(imports, 'stats-view.js');
  const appScript = moduleOrderIndex(imports, 'app.js');
  assert.ok(statsView >= 0 && appScript > statsView,
    'Stats View must load before app orchestration');
  assert.match(app, /^import \{ renderSettingsView \} from '\.\/settings-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitSettingsView/);
  assert.doesNotMatch(entry, /settings-view\.js|settings-view\.mjs/,
    'Settings View must be reached through app.js rather than entrypoint side effects');
  assert.ok(app.includes("import { SettingsModel } from './settings-model.mjs';"));
  assert.ok(app.includes("import { StatsModel } from './stats-model.mjs';"));
  assert.match(app,/function renderStats\(view\)\s*\{\s*return window\.HabitStatsView\.render\(view,/);
  assert.match(read('stats-view.js'),/global\.HabitStatsView\s*=\s*Object\.freeze/);
});

test('Stats view rejects missing model dependencies instead of using hidden globals', () => {
  const harness = createHarness();
  assert.throws(() => harness.appWindow.HabitStatsView.render(harness.view, {
    ...harness.context,
    StatsModel:null
  }), /application context/);
});


test('Overview renders first-habit guidance when there is no activity yet', () => {
  const harness = createHarness('overview');
  assert.equal(harness.render(), true);
  assert.match(harness.view.textContent, /Your progress starts with your first habit/);
  assert.match(harness.view.textContent, /Your overview will appear here after you add a habit/);
});

test('Stats controller state owns isolated transient defaults',()=>{
  const first = createStatsControllerState();
  const second = createStatsControllerState();
  assert.equal(first.statsTab,'overview');
  assert.equal(first.heatmapState.y,0);
  assert.equal(first.heatmapState.m,0);
  assert.equal(first.weekReviewOffset,0);
  assert.equal(first.yearHeatmapOffset,0);
  first.statsTab='tasks';
  assert.equal(first.statsTab,'tasks');
  first.statsTab='trends';
  first.heatmapState={y:2026,m:5};
  first.weekReviewOffset=-2;
  first.yearHeatmapOffset=-1;
  assert.equal(second.statsTab,'overview');
  assert.equal(second.heatmapState.y,0);
  assert.equal(second.weekReviewOffset,0);
  assert.equal(second.yearHeatmapOffset,0);
});

test('Stats controller state normalizes invalid tabs, month values and future review offsets',()=>{
  const state = createStatsControllerState();
  state.statsTab='unknown';
  assert.equal(state.statsTab,'overview');
  state.statsTab='habits';
  assert.equal(state.statsTab,'habits');
  state.heatmapState={y:2026,m:12};
  assert.equal(state.heatmapState.y,2026);
  assert.equal(state.heatmapState.m,0);
  state.heatmapState={y:'2026',m:6};
  assert.equal(state.heatmapState.y,0);
  assert.equal(state.heatmapState.m,6);
  const snapshot=state.heatmapState;
  snapshot.y=2040;
  assert.equal(state.heatmapState.y,0,'Reading the month state must not leak a mutable internal reference');
  state.weekReviewOffset=-3;
  state.yearHeatmapOffset=-2;
  assert.equal(state.weekReviewOffset,-3);
  assert.equal(state.yearHeatmapOffset,-2);
  state.weekReviewOffset=1;
  state.yearHeatmapOffset=1;
  assert.equal(state.weekReviewOffset,0,'Weekly review must not navigate into a future week');
  assert.equal(state.yearHeatmapOffset,0,'Year heatmap must not navigate into a future year');
  state.weekReviewOffset=1.5;
  state.yearHeatmapOffset=NaN;
  assert.equal(state.weekReviewOffset,0);
  assert.equal(state.yearHeatmapOffset,0);
});

test('Stats controller state is imported by app.js without absorbing persisted preferences', () => {
  const app = read('app.js');
  const entry = read('app-entry.js');
  const imports = readModuleOrder(root);
  const statsView = moduleOrderIndex(imports, 'stats-view.js');
  const appScript = moduleOrderIndex(imports, 'app.js');
  assert.ok(statsView >= 0 && appScript > statsView,
    'Stats View must load before app orchestration');
  assert.match(app, /^import \{ createStatsControllerState \} from '\.\/stats-controller-state\.mjs';/m);
  assert.doesNotMatch(app, /window\.StatsControllerState/);
  assert.match(app, /const statsControllerState = createStatsControllerState\(\);/);
  assert.match(app, /^import \{ renderSettingsView \} from '\.\/settings-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitSettingsView/);
  assert.doesNotMatch(entry, /settings-view\.js|settings-view\.mjs/);
  assert.match(app, /import \{ StatsModel \} from '\.\/stats-model\.mjs';/);
  for (const name of ['statsTab','heatmapState','weekReviewOffset','yearHeatmapOffset']) {
    assert.doesNotMatch(app, new RegExp('^let\\s+' + name + '\\b', 'm'),
      name + ' must be owned by StatsControllerState');
  }
  assert.match(app, /let statsPreferences =/);
  assert.match(app, /const STATS_PREFERENCES_KEY = 'ht:stats_preferences:v1'/);
  assert.match(app, /get statsPreferences\(\) \{ return statsPreferences; \}/);
});


