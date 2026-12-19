'use strict';

const { readModuleOrder, moduleOrderIndex } = require('./module-order.cjs');

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
let api;
let dateKeyModule;
before(async()=>{
  dateKeyModule=await import(pathToFileURL(path.join(root,'date-key.mjs')).href);
  api=dateKeyModule.HabitDateKey;
});

function expectedLocalKey(date){
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
    String(date.getDate()).padStart(2,'0');
}

test('date-key module exposes a named formatter and a temporary global compatibility API',()=>{
  assert.equal(typeof dateKeyModule.toLocalDateKey,'function');
  assert.equal(dateKeyModule.HabitDateKey.toLocalDateKey,dateKeyModule.toLocalDateKey);
  assert.equal(globalThis.HabitDateKey,dateKeyModule.HabitDateKey);
  assert.equal(Object.isFrozen(api),true);
});

test('date keys use local calendar fields rather than UTC date slicing',()=>{
  const instant=new Date('2025-01-01T00:30:00.000Z');
  assert.equal(api.toLocalDateKey(instant),expectedLocalKey(instant));

  const zone=process.env.TZ;
  const expectedByZone={
    'Asia/Kolkata':'2025-01-01',
    'America/Los_Angeles':'2024-12-31',
    'Pacific/Auckland':'2025-01-01'
  };
  if(expectedByZone[zone]){
    assert.equal(api.toLocalDateKey(instant),expectedByZone[zone]);
  }
});

test('date keys are zero-padded and preserve leap-day and year boundaries',()=>{
  assert.equal(api.toLocalDateKey(new Date(2024,1,29,23,59,59)),'2024-02-29');
  assert.equal(api.toLocalDateKey(new Date(2025,0,5,0,0,1)),'2025-01-05');
  assert.equal(api.toLocalDateKey(new Date(2025,11,31,23,59,59)),'2025-12-31');
});

test('formatting does not mutate its input Date',()=>{
  const date=new Date(2026,2,8,1,59,30,500);
  const before=date.getTime();
  assert.equal(api.toLocalDateKey(date),expectedLocalKey(date));
  assert.equal(date.getTime(),before);
});

test('invalid dates and ambiguous non-Date values are rejected',()=>{
  assert.throws(()=>api.toLocalDateKey(new Date(NaN)),/valid Date/);
  assert.throws(()=>api.toLocalDateKey('2025-01-05'),/valid Date/);
  assert.throws(()=>api.toLocalDateKey(null),/valid Date/);
});

test('cross-realm Date values use the same local calendar representation',()=>{
  const foreignDate=vm.runInNewContext('new Date(2026, 10, 3, 22, 15)');
  assert.equal(api.toLocalDateKey(foreignDate),'2026-11-03');
});

test('StatsModel delegates date-key formatting through the shared module',()=>{
  const statsSandbox={window:{HabitDateKey:api}};
  vm.runInNewContext(read('stats-model.js'),statsSandbox,{filename:'stats-model.js'});
  const model=statsSandbox.window.StatsModel;
  assert.equal(model.getReducePeriodStart(new Date(2026,0,1,22),'daily',1),'2026-01-01');
  assert.equal(model.getReducePeriodStart(new Date(2026,0,4,10),'weekly',1),'2025-12-29');
});

test('index loads the shared date-key module before StatsModel and app bootstrap',()=>{
  const imports=readModuleOrder(root);
  const dateKeyIndex=moduleOrderIndex(imports,'date-key.mjs');
  const statsModelIndex=moduleOrderIndex(imports,'stats-model.js');
  const appIndex=moduleOrderIndex(imports,'app.js');
  assert.ok(dateKeyIndex>=0 && statsModelIndex>dateKeyIndex && appIndex>statsModelIndex);
});
