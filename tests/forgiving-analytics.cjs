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


test('Stats 2 consistency rate keeps tolerated misses in the denominator and reports grace separately',()=>{
  const result=analytics.summarizeConsistencyWindow({
    scheduled:7,excused:1,tolerated:1,earned:5,restDays:1
  });
  assert.deepEqual(result,{
    scheduled:7,excused:1,eligible:6,earned:5,missed:1,
    graceBufferUsed:1,restDays:1,consistencyRate:83
  });
  assert.equal(analytics.summarizeWindow({
    scheduled:7,excused:1,tolerated:1,earned:5,restDays:1
  }).completionRate,100,'Existing forgiving summary semantics remain backward compatible');
});

test('rolling comparison applies identical consistency rules and handles empty comparison windows',()=>{
  const result=analytics.compareRollingWindows(
    {scheduled:30,excused:2,tolerated:2,earned:21},
    {scheduled:30,excused:2,tolerated:1,earned:18}
  );
  assert.equal(result.current.consistencyRate,75);
  assert.equal(result.previous.consistencyRate,64);
  assert.equal(result.changePoints,11);
  assert.equal(result.trend,'improving');
  assert.equal(analytics.compareRollingWindows(
    {scheduled:0},{scheduled:10,earned:5}
  ).changePoints,null);
});

test('habit health tiers use exact boundaries and insufficient history is not drifting',()=>{
  assert.equal(analytics.classifyHabitHealth({scheduled:100,earned:80}).tier,'thriving');
  assert.equal(analytics.classifyHabitHealth({scheduled:100,earned:79}).tier,'building');
  assert.equal(analytics.classifyHabitHealth({scheduled:100,earned:50}).tier,'building');
  assert.equal(analytics.classifyHabitHealth({scheduled:100,earned:49}).tier,'drifting');
  assert.equal(analytics.classifyHabitHealth({scheduled:4,earned:0}).tier,'insufficient-data');
  assert.equal(analytics.classifyHabitHealth({scheduled:4,earned:4},4).tier,'thriving');
});

test('bounce-back rate uses the next eligible scheduled opportunity and treats partial as resumed effort',()=>{
  const result=analytics.computeBounceBackRate([
    {date:'2026-12-01',status:'missed'},
    {date:'2026-12-02',status:'skipped'},
    {date:'2026-12-03',status:'partial'},
    {date:'2026-12-04',status:'missed'},
    {date:'2026-12-05',status:'missed'},
    {date:'2026-12-06',status:'completed'},
    {date:'2026-12-07',status:'missed'}
  ]);
  assert.deepEqual(result,{
    opportunitiesWithFollowUp:3,recovered:2,pending:1,rate:67
  });
});

test('bounce-back excludes invalid and conflicting duplicate dates and does not count an unfinished tail in its denominator',()=>{
  assert.deepEqual(analytics.computeBounceBackRate([
    {date:'2026-12-01',status:'missed'},
    {date:'2026-12-02',status:'missed'},
    {date:'2026-12-02',status:'completed'},
    {date:'2026-99-99',status:'completed'}
  ]),{
    opportunitiesWithFollowUp:0,recovered:0,pending:1,rate:null
  });
  assert.deepEqual(analytics.computeBounceBackRate(null),{
    opportunitiesWithFollowUp:0,recovered:0,pending:0,rate:null
  });
});

test('pattern summary calculates weekday and time-window rates with a minimum sample threshold',()=>{
  const result=analytics.computePatternSummary([
    {date:'2026-12-28',status:'completed',timeWindow:'morning'},
    {date:'2026-12-29',status:'partial',timeWindow:'morning'},
    {date:'2026-12-30',status:'missed',timeWindow:'morning'},
    {date:'2026-12-31',status:'completed',timeWindow:'evening'},
    {date:'2026-12-27',status:'skipped',timeWindow:'evening'},
    {date:'2026-12-26',status:'missed',timeWindow:'evening'},
    {date:'2026-99-99',status:'completed',timeWindow:'evening'}
  ],{minimumSampleSize:2});
  assert.equal(result.weekdays[1].opportunities,1);
  assert.equal(result.weekdays[1].completionRate,100);
  assert.equal(result.peakWeekday,null,'No weekday has enough observations');
  assert.equal(result.peakWindow.timeWindow,'morning');
  assert.equal(result.peakWindow.completionRate,50);
  assert.equal(result.frictionWindow.timeWindow,'evening');
  assert.equal(result.timeWindows.find(item=>item.timeWindow==='evening').opportunities,3);
  assert.equal(result.timeWindows.find(item=>item.timeWindow==='evening').completionRate,33);
});

test('new analytics helpers are immutable and do not mutate caller-owned opportunity records',()=>{
  const opportunities=[
    {date:'2026-12-01',status:'missed'},
    {date:'2026-12-02',status:'completed'}
  ];
  const before=JSON.stringify(opportunities);
  const bounce=analytics.computeBounceBackRate(opportunities);
  const patterns=analytics.computePatternSummary(opportunities);
  assert.equal(Object.isFrozen(bounce),true);
  assert.equal(Object.isFrozen(patterns),true);
  assert.equal(JSON.stringify(opportunities),before);
});

test('habit co-occurrence requires overlapping eligible dates and discards duplicate habit-day records',()=>{
  const opportunities=[];
  for(let day=1;day<=10;day++){
    const date='2026-12-'+String(day).padStart(2,'0');
    const status=day<=8?'completed':'missed';
    opportunities.push({date,habitId:'a',habitName:'Read',status});
    opportunities.push({date,habitId:'b',habitName:'Journal',status:day<=8?'partial':'missed'});
    if(day<=7) opportunities.push({date,habitId:'c',habitName:'Walk',status:'completed'});
  }
  opportunities.push({date:'2026-12-01',habitId:'a',habitName:'Read',status:'missed'});
  const result=analytics.computePatternSummary(opportunities,{minimumSampleSize:8}).coOccurrence;
  assert.ok(result.topPair);
  assert.equal(result.topPair.habitAId,'a');
  assert.equal(result.topPair.habitBId,'b');
  assert.equal(result.topPair.habitAName,'Read');
  assert.equal(result.topPair.habitBName,'Journal');
  assert.equal(result.topPair.overlapDays,9);
  assert.equal(result.topPair.bothProgressDays,7);
  assert.equal(result.topPair.coOccurrenceRate,78);
  assert.ok(result.pairs.every(pair=>pair.overlapDays>=8));
  assert.equal(Object.isFrozen(result),true);
  assert.equal(Object.isFrozen(result.topPair),true);
  assert.equal(analytics.computePatternSummary(opportunities.filter(item=>item.date<='2026-12-07'),{minimumSampleSize:8}).coOccurrence.topPair,null);
});
