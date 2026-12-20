'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

let createTodayControllerState;
before(async()=>{
  const module=await import('../src/controllers/today-controller-state.mjs');
  createTodayControllerState=module.createTodayControllerState;
});

function createState(){
  return createTodayControllerState();
}

test('Today controller state starts with archived section collapsed',()=>{
  const state=createState();
  assert.equal(state.archivedSectionVisible,false);
  assert.equal(typeof state.showArchivedSection,'function');
  assert.equal(typeof state.hideArchivedSection,'function');
});

test('archived section visibility opens and closes idempotently',()=>{
  const state=createState();
  assert.equal(state.showArchivedSection(),true);
  assert.equal(state.archivedSectionVisible,true);
  assert.equal(state.showArchivedSection(),true);
  assert.equal(state.hideArchivedSection(),false);
  assert.equal(state.archivedSectionVisible,false);
  assert.equal(state.hideArchivedSection(),false);
});

test('archived section state is isolated per Today controller instance',()=>{
  const first=createState();
  const second=createState();
  first.showArchivedSection();
  assert.equal(first.archivedSectionVisible,true);
  assert.equal(second.archivedSectionVisible,false);
  second.showArchivedSection();
  first.hideArchivedSection();
  assert.equal(first.archivedSectionVisible,false);
  assert.equal(second.archivedSectionVisible,true);
});

test('archived visibility survives unrelated Today filters, date navigation and carousel transitions',()=>{
  const state=createState();
  state.showArchivedSection();
  state.searchQuery='running';
  state.categoryFilter='health';
  state.moveToPreviousDay();
  state.toggleFilters();
  state.setCarouselSlotKey('evening');
  state.clearFilters();
  state.moveToNextDay();
  state.resetCarouselSlot();
  assert.equal(state.archivedSectionVisible,true);
  state.hideArchivedSection();
  assert.equal(state.archivedSectionVisible,false);
});

test('Today controller binds archived visibility and callbacks to TodayControllerState',()=>{
  const app=read('src/app.js');
  const controller=read('src/controllers/today-controller.mjs');
  assert.match(app,/const todayController = createTodayController\(\{/);
  assert.match(controller,/showArchived:\s*state\.archivedSectionVisible/);
  assert.match(controller,/state\.showArchivedSection\(\)/);
  assert.match(controller,/state\.hideArchivedSection\(\)/);
  assert.doesNotMatch(app,/\blet\s+showArchived\s*=/);
  assert.doesNotMatch(app,/_moreExpanded|_doneExpanded/);
});


test('Today controller state is a named ESM dependency rather than a window global', () => {
  const app=read('src/app.js');
  const entry=read('app-entry.js');
  const moduleSource=read('src/controllers/today-controller-state.mjs');
  assert.match(app,/^import \{ createTodayControllerState \} from '\.\/controllers\/today-controller-state\.mjs';/m);
  assert.match(app,/const todayControllerState = createTodayControllerState\(\);/);
  assert.doesNotMatch(app,/window\.TodayControllerState/);
  assert.doesNotMatch(entry,/today-controller-state\.js|today-controller-state\.mjs/);
  assert.match(moduleSource,/^export function createTodayControllerState\(/m);
  assert.doesNotMatch(moduleSource,/global\.TodayControllerState|window\.TodayControllerState/);
});
