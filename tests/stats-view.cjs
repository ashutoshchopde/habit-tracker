'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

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
  const appWindow = {};
  for (const moduleName of ['calendar-history-model.js','stats-model.js','settings-model.js']) {
    vm.runInNewContext(read(moduleName), { window: appWindow });
  }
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
    state: { habits: [], weekStart: 1 },
    document,
    el: createNode,
    icon: name => createNode('span', { 'data-icon': name }),
    HABIT_CATEGORIES: [],
    todayDate: () => new Date(2026, 5, 15, 12),
    rerender: () => { calls.rerenders++; },
    viewState,
    CalendarHistoryModel: appWindow.CalendarHistoryModel,
    StatsModel: appWindow.StatsModel,
    statsDisclosureKeys: appWindow.SettingsModel.STATS_DISCLOSURE_KEYS,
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
  assert.match(harness.view.textContent, /OverviewHabitsTrends/);
  assert.match(harness.view.textContent, /Add a habit to see its individual progress and history/);
  assert.equal(harness.nodes.get('stats-tab-habits').getAttribute('aria-selected'), 'true');
  assert.equal(harness.nodes.get('stats-tab-overview').getAttribute('aria-selected'), 'false');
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

test('index loads Stats view after its model and Settings module, and app delegates rendering', () => {
  const html = read('index.html');
  const app = read('app.js');
  const statsModel = html.indexOf('<script src="./stats-model.js"></script>');
  const settingsModel = html.indexOf('<script src="./settings-model.js"></script>');
  const settingsView = html.indexOf('<script src="./settings-view.js"></script>');
  const statsView = html.indexOf('<script src="./stats-view.js"></script>');
  const appScript = html.indexOf('<script src="./app.js"></script>');
  assert.ok(statsModel >= 0 && settingsModel > statsModel && settingsView > settingsModel &&
    statsView > settingsView && appScript > statsView);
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
