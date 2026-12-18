'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

function createState(){
  const sandbox={window:{}};
  vm.runInNewContext(read('today-controller-state.js'),sandbox,{filename:'today-controller-state.js'});
  return sandbox.window.TodayControllerState.create();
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

test('app binds archived visibility and callbacks to TodayControllerState and removes write-only flags',()=>{
  const app=read('app.js');
  assert.match(app,/showArchived:\s*todayControllerState\.archivedSectionVisible/);
  assert.match(app,/todayControllerState\.showArchivedSection\(\)/);
  assert.match(app,/todayControllerState\.hideArchivedSection\(\)/);
  assert.doesNotMatch(app,/\blet\s+showArchived\s*=/);
  assert.doesNotMatch(app,/_moreExpanded|_doneExpanded/);
});
