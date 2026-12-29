'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');

let analytics;
const analyticsReady = import('../src/utils/forgiving-analytics.mjs').then(module => {
  analytics = module.HabitForgivingAnalytics;
});
const test = (name, callback) => nodeTest(name, async () => {
  await analyticsReady;
  return callback();
});

test('window summary clamps excused and tolerated opportunities before calculating attainment',()=>{
  const result = analytics.summarizeWindow({
    scheduled:10,
    excused:2,
    tolerated:3,
    earned:9,
    restDays:2
  });
  assert.deepEqual(result,{
    scheduled:10,
    excused:2,
    tolerated:3,
    eligible:5,
    earned:5,
    missed:0,
    restDays:2,
    completionRate:100
  });
  assert.equal(Object.isFrozen(result),true);
});

test('window summary bounds invalid and excessive values and reports an empty eligible window as null',()=>{
  const result = analytics.summarizeWindow({
    scheduled:4,
    excused:8,
    tolerated:2,
    earned:3,
    restDays:-1
  });
  assert.deepEqual(result,{
    scheduled:4,
    excused:4,
    tolerated:0,
    eligible:0,
    earned:0,
    missed:0,
    restDays:0,
    completionRate:null
  });
  assert.deepEqual(analytics.summarizeWindow({
    scheduled:-1,excused:Infinity,tolerated:'2',earned:NaN,restDays:null
  }),{
    scheduled:0,excused:0,tolerated:0,eligible:0,earned:0,missed:0,restDays:0,completionRate:null
  });
});

test('recovery sorts opportunities, ignores skipped and invalid records, and reports the latest recovered run',()=>{
  const input=[
    {date:'2026-12-12',status:'partial'},
    {date:'2026-12-06',status:'completed'},
    {date:'2026-12-05',status:'missed'},
    {date:'2026-12-04',status:'skipped'},
    {date:'2026-12-03',status:'missed'},
    {date:'2026-12-10',status:'missed'},
    {date:'2026-99-99',status:'missed'},
    {date:'2026-12-11',status:'unknown'},
    null
  ];
  const snapshot=JSON.stringify(input);
  const result=analytics.computeRecovery(input);
  assert.deepEqual(result,{
    currentMissRun:0,
    lastRecovery:{
      missedOpportunities:1,
      daysBetween:2,
      recoveredOn:'2026-12-12'
    }
  });
  assert.equal(JSON.stringify(input),snapshot,'Recovery analysis must not mutate the supplied history');
});

test('recovery leaves an unfinished miss run open and never invents a recovery',()=>{
  const result=analytics.computeRecovery([
    {date:'2026-12-07',status:'missed'},
    {date:'2026-12-03',status:'missed'},
    {date:'2026-12-04',status:'skipped'}
  ]);
  assert.deepEqual(result,{currentMissRun:2,lastRecovery:null});
  assert.deepEqual(analytics.computeRecovery(null),{currentMissRun:0,lastRecovery:null});
});

test('recovery accepts leap-day keys and rejects impossible date strings',()=>{
  assert.deepEqual(analytics.computeRecovery([
    {date:'2024-02-29',status:'missed'},
    {date:'2024-03-01',status:'completed'}
  ]),{
    currentMissRun:0,
    lastRecovery:{
      missedOpportunities:1,
      daysBetween:1,
      recoveredOn:'2024-03-01'
    }
  });
});

test('recovery result and its nested latest recovery snapshot are immutable',()=>{
  const result=analytics.computeRecovery([
    {date:'2026-12-01',status:'missed'},
    {date:'2026-12-02',status:'completed'}
  ]);
  assert.equal(Object.isFrozen(result),true);
  assert.equal(Object.isFrozen(result.lastRecovery),true);
  assert.throws(()=>{
    result.lastRecovery.recoveredOn='2026-12-03';
  },TypeError);
  assert.equal(result.lastRecovery.recoveredOn,'2026-12-02');
});


test('partial-week earned credit is capped at the prorated eligible target after exclusions',()=>{
  assert.equal(analytics.capEarnedCredit(7,3.5),3.5);
  assert.equal(analytics.capEarnedCredit(7,2.5),2.5,
    'Excused scheduled opportunities reduce the amount of credit that can be earned');
  assert.equal(analytics.capEarnedCredit(2,3.5),2);
  assert.equal(analytics.capEarnedCredit(Infinity,3.5),0);
  assert.equal(analytics.capEarnedCredit(2,-1),0);
});
