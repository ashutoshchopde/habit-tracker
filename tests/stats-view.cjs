'use strict';

const { test,before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let StatsModel;
let SettingsModel;
let CalendarHistoryModel;
let createStatsControllerState;
let renderStatsView;
let renderSreReliabilityOverview;
before(async()=>{
  const [statsModule,settingsModule,calendarModule,stateModule,viewModule]=await Promise.all([
    import(pathToFileURL(path.join(root,'src','models','stats-model.mjs')).href),
    import(pathToFileURL(path.join(root,'src','models','settings-model.mjs')).href),
    import(pathToFileURL(path.join(root,'src','models','calendar-history-model.mjs')).href),
    import(pathToFileURL(path.join(root,'src','controllers','stats-controller-state.mjs')).href),
    import(pathToFileURL(path.join(root,'src/views/stats-view.mjs')).href)
  ]);
  StatsModel=statsModule.StatsModel;
  SettingsModel=settingsModule.SettingsModel;
  CalendarHistoryModel=calendarModule.CalendarHistoryModel;
  createStatsControllerState=stateModule.createStatsControllerState;
  renderStatsView=viewModule.renderStatsView;
  renderSreReliabilityOverview=viewModule.renderSreReliabilityOverview;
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
    CalendarHistoryModel,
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
    context, viewState, calls, view, nodes,
    render: () => renderStatsView(view, context)
  };
}

test('Stats view exposes a renderer and rejects missing application context', () => {
  const harness = createHarness();
  assert.equal(typeof renderStatsView, 'function');
  assert.throws(() => renderStatsView(harness.view, null),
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

test('Stats View is composed through StatsController and preserves Settings View ESM composition',()=>{
  const app=read('src/app.js');
  const entry=read('app-entry.js');
  const statsView=read('src/views/stats-view.mjs');
  const controller=read('src/controllers/stats-controller.mjs');
  assert.ok(app.includes('renderSettingsView,') && app.includes("from './views/settings-view.mjs';"));
  assert.match(app,/createSettingsController/);
  assert.match(app,/renderStatsView,[\s\S]*renderSreReliabilityOverview as renderStatsViewReliabilityOverview[\s\S]*from '\.\/views\/stats-view\.mjs';/);
  assert.match(app,/^import \{ createStatsController \} from '\.\/controllers\/stats-controller\.mjs';/m);
  assert.match(app,/const statsController=createStatsController\(\{/);
  assert.doesNotMatch(app,/window\.HabitSettingsView|window\.HabitStatsView/);
  assert.match(app,/function renderStats\(view\)\s*\{\s*return statsController\.render\(view\);\s*\}/);
  assert.doesNotMatch(entry,/stats-view\.js|stats-view\.mjs|stats-controller\.mjs/,
    'Stats modules must be reached through the app static import graph');
  assert.doesNotMatch(entry,/settings-view\.js|settings-view\.mjs/);
  assert.match(statsView,/^export function renderStatsView\(/m);
  assert.match(statsView,/^export function renderSreReliabilityOverview\(/m);
  assert.match(controller,/renderStatsView\(mount,\{/);
  assert.doesNotMatch(statsView,/window\.HabitStatsView|global\.HabitStatsView|globalThis\.HabitStatsView/);
  assert.ok(app.includes("import { SettingsModel } from './models/settings-model.mjs';"));
  assert.ok(app.includes("import { StatsModel } from './models/stats-model.mjs';"));
});

test('Stats view rejects missing model dependencies instead of using hidden globals', () => {
  const harness = createHarness();
  assert.throws(() => renderStatsView(harness.view, {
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
  const app = read('src/app.js');
  const entry = read('app-entry.js');
  assert.match(app,/renderStatsView,[\s\S]*renderSreReliabilityOverview as renderStatsViewReliabilityOverview[\s\S]*from '\.\/views\/stats-view\.mjs';/);
  assert.doesNotMatch(app, /window\.HabitStatsView/);
  assert.ok(app.includes('renderSettingsView,') && app.includes("from './views/settings-view.mjs';"));
  assert.match(app, /createSettingsController/);
  assert.doesNotMatch(app, /window\.HabitSettingsView/);
  assert.doesNotMatch(entry, /settings-view\.js|settings-view\.mjs/);
  const controller=read('src/controllers/stats-controller.mjs');
  assert.match(app,/const statsController=createStatsController\(\{/);
  assert.match(controller,/const controllerState=createStatsControllerState\(\);/);
  assert.match(controller,/let statsPreferences=settingsModel\.defaultStatsPreferences\(\)/);
  assert.doesNotMatch(app,/let statsPreferences\s*=/);
  assert.match(app,/const STATS_PREFERENCES_KEY = 'ht:stats_preferences:v1'/);
  for(const name of ['statsTab','heatmapState','weekReviewOffset','yearHeatmapOffset']){
    assert.doesNotMatch(app,new RegExp('^let\\s+'+name+'\\b','m'),
      name+' must be owned by StatsController');
  }
});


test('Stats SLO reliability overview is rendered by Stats View with injected metrics',()=>{
  const node=(tag,attributes={})=>({
    tag,
    attributes,
    children:[],
    appendChild(child){this.children.push(child);return child;}
  });
  const el=(tag,attributes={},...children)=>{
    const item=node(tag,attributes);
    for(const child of children){
      if(child!==undefined && child!==null) item.appendChild(child);
    }
    return item;
  };
  const textOf=item=>typeof item==='string'
    ? item
    : (item.children || []).map(textOf).join(' ');
  const mount=node('main');
  const habit={id:'h1',name:'Read',goalDirection:'build',sloTarget:80};
  const result=renderSreReliabilityOverview(mount,[habit],new Date(2026,5,15),{
    el,
    getSreReliabilityMetrics:()=>({
      direction:'build',attainment:90,sloTarget:80,eligible:7,
      errorBudgetRemaining:1,allowedFailures:2
    }),
    computeStreaks:()=>({current:3,best:5})
  });
  assert.equal(result,mount.children[0]);
  const rendered=textOf(mount);
  assert.match(rendered,/Personal reliability overview/);
  assert.match(rendered,/SLO attainment/);
  assert.match(rendered,/Error budget/);
  assert.match(rendered,/3 current · 5 best/);
});
