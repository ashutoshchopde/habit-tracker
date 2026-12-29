'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let createStatsControllerState;
const moduleReady = import('../src/controllers/stats-controller-state.mjs').then(module => {
  ({ createStatsControllerState } = module);
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

test('StatsControllerState starts with normalized defaults', () => {
  const state = createStatsControllerState();
  assert.equal(state.statsTab, 'overview');
  assert.deepEqual(state.heatmapState, { y:0, m:0 });
  assert.deepEqual(state.categoryInsightsState, { y:0, m:0, direction:'build' });
  assert.equal(state.weekReviewOffset, 0);
  assert.equal(state.yearHeatmapOffset, 0);
  assert.deepEqual(state.sreFilters, {
    windowDays:7, direction:'all', category:'all', status:'all', habitId:'all'
  });
});

test('stats tab accepts only supported tabs and falls back to overview', () => {
  const state = createStatsControllerState();
  for (const tab of ['overview','habits','tasks','trends']) {
    state.statsTab = tab;
    assert.equal(state.statsTab, tab);
  }
  for (const invalid of ['unknown','',null,undefined,3,{},[]]) {
    state.statsTab = invalid;
    assert.equal(state.statsTab, 'overview');
  }
});

test('heatmap state normalizes year/month and returns a defensive copy', () => {
  const state = createStatsControllerState();
  state.heatmapState = { y:2026, m:5 };
  const snapshot = state.heatmapState;
  assert.deepEqual(snapshot, { y:2026, m:5 });
  snapshot.y = 0;
  snapshot.m = 0;
  assert.deepEqual(state.heatmapState, { y:2026, m:5 });

  state.heatmapState = { y:'2025', m:12 };
  assert.deepEqual(state.heatmapState, { y:0, m:0 });
  state.heatmapState = { y:-44, m:0 };
  assert.deepEqual(state.heatmapState, { y:-44, m:0 });
  state.heatmapState = null;
  assert.deepEqual(state.heatmapState, { y:0, m:0 });
  state.heatmapState = [];
  assert.deepEqual(state.heatmapState, { y:0, m:0 });
});

test('Category Insights state is independent, normalized and defensively copied',()=>{
  const state=createStatsControllerState();
  state.heatmapState={y:2026,m:5};
  state.categoryInsightsState={y:2025,m:10,direction:'reduce'};
  const snapshot=state.categoryInsightsState;snapshot.y=2024;snapshot.m=0;snapshot.direction='break';
  assert.deepEqual(state.categoryInsightsState,{y:2025,m:10,direction:'reduce'});
  assert.deepEqual(state.heatmapState,{y:2026,m:5});
  state.categoryInsightsState={y:'bad',m:14,direction:'unknown'};
  assert.deepEqual(state.categoryInsightsState,{y:0,m:0,direction:'build'});
});

test('week and year offsets preserve negative integers and clamp other values to zero', () => {
  const state = createStatsControllerState();
  state.weekReviewOffset = -8;
  state.yearHeatmapOffset = -3;
  assert.equal(state.weekReviewOffset, -8);
  assert.equal(state.yearHeatmapOffset, -3);

  for (const invalid of [1, 0.5, '2', null, undefined, NaN]) {
    state.weekReviewOffset = invalid;
    state.yearHeatmapOffset = invalid;
    assert.equal(state.weekReviewOffset, 0);
    assert.equal(state.yearHeatmapOffset, 0);
  }
});

test('StatsControllerState instances keep their state independent', () => {
  const first = createStatsControllerState();
  const second = createStatsControllerState();
  first.statsTab = 'trends';
  first.heatmapState = { y:2025, m:10 };
  first.categoryInsightsState = { y:2024, m:2, direction:'reduce' };
  first.weekReviewOffset = -2;
  first.sreFilters = { windowDays:30, direction:'build', category:'Health', status:'breached', habitId:'h1' };

  assert.equal(second.statsTab, 'overview');
  assert.deepEqual(second.heatmapState, { y:0, m:0 });
  assert.deepEqual(second.categoryInsightsState, { y:0, m:0, direction:'build' });
  assert.equal(second.weekReviewOffset, 0);
  assert.deepEqual(second.sreFilters, {
    windowDays:7, direction:'all', category:'all', status:'all', habitId:'all'
  });
});

test('sreFilters normalizes invalid inputs and returns a defensive copy', () => {
  const state = createStatsControllerState();
  state.sreFilters = { windowDays:14, direction:'reduce', category:' Wellness ', status:'at-risk', habitId:' h9 ' };
  const snapshot = state.sreFilters;
  assert.deepEqual(snapshot, {
    windowDays:14, direction:'reduce', category:'Wellness', status:'at-risk', habitId:'h9'
  });
  snapshot.windowDays = 90;
  assert.equal(state.sreFilters.windowDays, 14);

  state.sreFilters = { windowDays:45, direction:'other', category:'   ', status:'unknown', habitId:123 };
  assert.deepEqual(state.sreFilters, {
    windowDays:7, direction:'all', category:'all', status:'all', habitId:'all'
  });
  state.sreFilters = null;
  assert.deepEqual(state.sreFilters, {
    windowDays:7, direction:'all', category:'all', status:'all', habitId:'all'
  });
});

test('StatsController owns StatsControllerState without exposing a legacy global',()=>{
  const app=read('src/app.js');
  const controller=read('src/controllers/stats-controller.mjs');
  const moduleSource=read('src/controllers/stats-controller-state.mjs');
  assert.match(app,/^import \{ createStatsController \} from '\.\/controllers\/stats-controller\.mjs';/m);
  assert.match(app,/const statsController=createStatsController\(\{/);
  assert.doesNotMatch(app,/createStatsControllerState/);
  assert.match(controller,/import \{ createStatsControllerState \} from '\.\/stats-controller-state\.mjs';/);
  assert.match(controller,/const controllerState=createStatsControllerState\(\);/);
  assert.match(moduleSource,/^export function createStatsControllerState\(/m);
  assert.doesNotMatch(moduleSource,/window\.StatsControllerState|globalThis\.StatsControllerState/);
});
