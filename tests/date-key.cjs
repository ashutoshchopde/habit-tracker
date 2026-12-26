'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
let toLocalDateKey;
before(async()=>{
  ({toLocalDateKey}=await import(pathToFileURL(path.join(root,'src/utils/date-key.mjs')).href));
});

function expectedLocalKey(date){
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
    String(date.getDate()).padStart(2,'0');
}

test('date-key module exposes a named local-date formatter',()=>{
  assert.equal(typeof toLocalDateKey,'function');
});

test('date keys use local calendar fields rather than UTC date slicing',()=>{
  const instant=new Date('2025-01-01T00:30:00.000Z');
  assert.equal(toLocalDateKey(instant),expectedLocalKey(instant));

  const zone=process.env.TZ;
  const expectedByZone={
    'Asia/Kolkata':'2025-01-01',
    'America/Los_Angeles':'2024-12-31',
    'Pacific/Auckland':'2025-01-01'
  };
  if(expectedByZone[zone]){
    assert.equal(toLocalDateKey(instant),expectedByZone[zone]);
  }
});

test('date keys are zero-padded and preserve leap-day and year boundaries',()=>{
  assert.equal(toLocalDateKey(new Date(2024,1,29,23,59,59)),'2024-02-29');
  assert.equal(toLocalDateKey(new Date(2025,0,5,0,0,1)),'2025-01-05');
  assert.equal(toLocalDateKey(new Date(2025,11,31,23,59,59)),'2025-12-31');
});

test('formatting does not mutate its input Date',()=>{
  const date=new Date(2026,2,8,1,59,30,500);
  const before=date.getTime();
  assert.equal(toLocalDateKey(date),expectedLocalKey(date));
  assert.equal(date.getTime(),before);
});

test('invalid dates and ambiguous non-Date values are rejected',()=>{
  assert.throws(()=>toLocalDateKey(new Date(NaN)),/valid Date/);
  assert.throws(()=>toLocalDateKey('2025-01-05'),/valid Date/);
  assert.throws(()=>toLocalDateKey(null),/valid Date/);
});

test('cross-realm Date values use the same local calendar representation',()=>{
  const foreignDate=vm.runInNewContext('new Date(2026, 10, 3, 22, 15)');
  assert.equal(toLocalDateKey(foreignDate),'2026-11-03');
});

test('app imports the formatter directly from the ESM date-key module',()=>{
  const app=read('src/app.js');
  assert.match(app,/import \{ toLocalDateKey \} from '\.\/utils\/date-key\.mjs';/);
  assert.ok(app.includes('return toLocalDateKey(d);'));
  assert.doesNotMatch(app,/window\.HabitDateKey/);
});

test('date keys pad years below 1000 and reject calendar years outside the sortable range',()=>{
  const earlyYear=new Date(0);
  earlyYear.setFullYear(999,0,2);
  earlyYear.setHours(12,0,0,0);
  assert.equal(toLocalDateKey(earlyYear),'0999-01-02');

  const zeroYear=new Date(0);
  zeroYear.setFullYear(0,0,2);
  zeroYear.setHours(12,0,0,0);
  assert.throws(()=>toLocalDateKey(zeroYear),/year must be between 0001 and 9999/);

  const futureYear=new Date(0);
  futureYear.setFullYear(10000,0,2);
  futureYear.setHours(12,0,0,0);
  assert.throws(()=>toLocalDateKey(futureYear),/year must be between 0001 and 9999/);
});
