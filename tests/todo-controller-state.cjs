'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');

function createState(initialDate = '2026-12-18'){
  const sandbox = { window:{} };
  vm.runInNewContext(read('todo-controller-state.js'),sandbox,{filename:'todo-controller-state.js'});
  return sandbox.window.TodoControllerState.create(initialDate);
}

test('To-Do controller requires an explicit valid initial local date and starts in that month',()=>{
  const state=createState('2026-12-18');
  assert.equal(state.selectedMonth,'2026-12');
  assert.throws(()=>createState(),/valid initial date/);
  assert.throws(()=>createState('2026-02-30'),/valid initial date/);
});

test('month navigation crosses December and January without changing the selected day concept',()=>{
  const state=createState('2026-12-18');
  assert.equal(state.moveToNextMonth(),'2027-01');
  assert.equal(state.moveToPreviousMonth(),'2026-12');
  assert.equal(state.moveToPreviousMonth(),'2026-11');
  assert.equal(state.moveToNextMonth(),'2026-12');
});

test('month navigation is isolated per controller instance',()=>{
  const first=createState('2026-01-04');
  const second=createState('2026-01-29');
  first.moveToPreviousMonth();
  assert.equal(first.selectedMonth,'2025-12');
  assert.equal(second.selectedMonth,'2026-01');
});

test('month can be selected explicitly and invalid months are rejected without state mutation',()=>{
  const state=createState('2026-12-18');
  assert.equal(state.setMonth('2024-02'),'2024-02');
  assert.throws(()=>state.setMonth('2026-13'),/valid month/);
  assert.throws(()=>state.setMonth('2026-2'),/valid month/);
  assert.equal(state.selectedMonth,'2024-02');
});

test('reset month follows the explicitly supplied reference date rather than an implicit clock',()=>{
  const state=createState('2025-12-31');
  assert.equal(state.resetMonth('2026-02-01'),'2026-02');
  assert.equal(state.selectedMonth,'2026-02');
  assert.throws(()=>state.resetMonth('invalid'),/valid reference date/);
});
