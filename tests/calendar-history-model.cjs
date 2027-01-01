'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
let model;
const modelReady = import('../src/models/calendar-history-model.mjs').then(module => { model = module.CalendarHistoryModel; });
const test = (name, callback) => nodeTest(name, async () => {
  await modelReady;
  return callback();
});
const plain = value => JSON.parse(JSON.stringify(value));

test('month navigation normalizes both year boundaries without mutating inputs',()=>{
  assert.deepEqual(plain(model.normalizeMonth(2026,0,-1)),{year:2025,month:11});
  assert.deepEqual(plain(model.normalizeMonth(2026,11,1)),{year:2027,month:0});
  assert.deepEqual(plain(model.normalizeMonth(2026,2,-14)),{year:2025,month:0});
  assert.throws(()=>model.normalizeMonth('2026',0,1),/integer year/);
});

test('month grid handles leap years and Sunday-first/Monday-first layouts',()=>{
  const mondayFirst = model.buildMonthGrid(2024,1,1);
  const sundayFirst = model.buildMonthGrid(2024,1,0);
  assert.equal(mondayFirst.daysInMonth,29);
  assert.equal(mondayFirst.leadingEmptyCells,3);
  assert.equal(sundayFirst.leadingEmptyCells,4);
  assert.equal(mondayFirst.days[0].date.getDay(),4);
  assert.equal(mondayFirst.days[28].day,29);
  assert.equal(mondayFirst.days[28].date.getDate(),29);
});

const DST_BOUNDARIES_BY_TIMEZONE={
  'Asia/Kolkata':[
    {date:'2026-03-08',hours:24},
    {date:'2026-04-05',hours:24},
    {date:'2026-09-27',hours:24},
    {date:'2026-11-01',hours:24}
  ],
  'America/Los_Angeles':[
    {date:'2026-03-08',hours:23},
    {date:'2026-11-01',hours:25}
  ],
  'Pacific/Auckland':[
    {date:'2026-04-05',hours:25},
    {date:'2026-09-27',hours:23}
  ]
};
const TEST_TIMEZONE=process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;

test('local calendar days remain consecutive across the configured timezone DST boundaries',()=>{
  const cases=DST_BOUNDARIES_BY_TIMEZONE[TEST_TIMEZONE];
  const localKey=date=>date.getFullYear() + '-' +
    String(date.getMonth()+1).padStart(2,'0') + '-' +
    String(date.getDate()).padStart(2,'0');

  for(const entry of cases || []){
    const [year,month,day]=entry.date.split('-').map(Number);
    const start=new Date(year,month-1,day);
    const following=new Date(start);
    following.setDate(following.getDate()+1);
    assert.equal(localKey(start),entry.date);
    assert.equal((following.getTime()-start.getTime())/3600000,entry.hours,
      'local midnight-to-midnight duration must reflect the actual DST transition on ' + entry.date);
    assert.equal(localKey(following),year + '-' +
      String(month).padStart(2,'0') + '-' + String(day+1).padStart(2,'0'));

    const grid=model.buildMonthGrid(year,month-1,1);
    const gridDay=grid.days.find(item=>item.day===day);
    assert.ok(gridDay,'calendar grid should retain the selected boundary day');
    assert.equal(localKey(gridDay.date),entry.date,
      'calendar grid must preserve local year/month/day around timezone changes');
  }
},{skip:!DST_BOUNDARIES_BY_TIMEZONE[TEST_TIMEZONE] ? 'covered by the explicit timezone matrix' : false});

test('month grid covers months beginning on every weekday and validates week start',()=>{
  for(let month=0;month<12;month++){
    for(let weekStart=0;weekStart<7;weekStart++){
      const grid = model.buildMonthGrid(2026,month,weekStart);
      const expectedOffset = (new Date(2026,month,1).getDay()-weekStart+7)%7;
      assert.equal(grid.leadingEmptyCells,expectedOffset);
      assert.equal(grid.days.length,new Date(2026,month+1,0).getDate());
      assert.equal(grid.days[0].day,1);
      assert.equal(grid.days.at(-1).day,grid.daysInMonth);
    }
  }
  assert.throws(()=>model.buildMonthGrid(2026,0,7),/weekday between 0 and 6/);
});

test('history summary calculates daily activity, completion levels and aggregate totals',()=>{
  const start = new Date(2026,0,1,15);
  const end = new Date(2026,0,4,18);
  const today = new Date(2026,0,3,22);
  const habits = [{id:'daily'},{id:'weekend'}];
  const scheduledDays = {
    daily:[1,2,3,4],
    weekend:[3,4]
  };
  const completedDays = {
    daily:[1,3],
    weekend:[3]
  };
  const result = model.summarizeHistoryRange(
    habits,start,end,today,
    {
      isScheduledOn:(habit,date)=>scheduledDays[habit.id].includes(date.getDate()),
      isCompletedOnDate:(habit,date)=>completedDays[habit.id].includes(date.getDate())
    },
    {levelThresholds:[1,0.66,0.33]}
  );
  assert.deepEqual(plain(result.days.map(day=>({
    date:day.date.getDate(),
    scheduled:day.scheduled,
    done:day.done,
    level:day.level,
    future:day.future
  }))),[
    {date:1,scheduled:1,done:1,level:4,future:false},
    {date:2,scheduled:1,done:0,level:0,future:false},
    {date:3,scheduled:2,done:2,level:4,future:false},
    {date:4,scheduled:2,done:0,level:0,future:true}
  ]);
  assert.deepEqual(plain({
    totalScheduled:result.totalScheduled,
    totalDone:result.totalDone,
    activeDays:result.activeDays,
    completionRate:result.completionRate
  }),{totalScheduled:6,totalDone:3,activeDays:2,completionRate:50});
  assert.equal(start.getDate(),1,'input dates must remain unchanged');
  assert.equal(end.getDate(),4,'input dates must remain unchanged');
  assert.equal(today.getDate(),3,'today must remain unchanged');
});

test('history range limit also applies to early years without Date.UTC 0-99 rollover',()=>{
  const start=new Date(0);
  start.setFullYear(1,0,1);
  start.setHours(0,0,0,0);
  const end=new Date(0);
  end.setFullYear(100,0,1);
  end.setHours(0,0,0,0);
  assert.throws(()=>model.summarizeHistoryRange([],start,end,end,{
    isScheduledOn:()=>false,
    isCompletedOnDate:()=>false
  }),/3,660 days/);
});

test('year history excludes future activity from totals while retaining future day placeholders',()=>{
  const result = model.summarizeHistoryRange(
    [{id:'daily'}],
    new Date(2026,11,30),
    new Date(2027,0,2),
    new Date(2026,11,31),
    {
      isScheduledOn:()=>true,
      isCompletedOnDate:()=>true
    },
    {excludeFuture:true,levelThresholds:[1,0.75,0.5]}
  );
  assert.deepEqual(plain(result.days.map(day=>({
    date:day.date.getDate(),
    month:day.date.getMonth(),
    scheduled:day.scheduled,
    done:day.done,
    level:day.level,
    future:day.future
  }))),[
    {date:30,month:11,scheduled:1,done:1,level:4,future:false},
    {date:31,month:11,scheduled:1,done:1,level:4,future:false},
    {date:1,month:0,scheduled:0,done:0,level:0,future:true},
    {date:2,month:0,scheduled:0,done:0,level:0,future:true}
  ]);
  assert.equal(result.totalScheduled,2);
  assert.equal(result.totalDone,2);
  assert.equal(result.activeDays,2);
  assert.equal(result.completionRate,100);
});

test('empty history ranges return zero-valued metrics and invalid selectors/ranges fail closed',()=>{
  const selectors = {isScheduledOn:()=>false,isCompletedOnDate:()=>false};
  const empty = model.summarizeHistoryRange(
    [],new Date(2026,0,1),new Date(2026,0,2),new Date(2026,0,2),selectors
  );
  assert.deepEqual(plain({
    totalScheduled:empty.totalScheduled,
    totalDone:empty.totalDone,
    activeDays:empty.activeDays,
    completionRate:empty.completionRate
  }),{totalScheduled:0,totalDone:0,activeDays:0,completionRate:0});
  assert.throws(()=>model.summarizeHistoryRange([],new Date(),new Date(),new Date(),{}),/requires scheduling/);
  assert.throws(()=>model.summarizeHistoryRange([],new Date(2026,0,2),new Date(2026,0,1),new Date(),selectors),/must not be after/);
  assert.throws(()=>model.summarizeHistoryRange([],new Date(),new Date(),new Date(),selectors,{
    levelThresholds:[0.5,0.8,0.2]
  }),/descending values/);
  assert.throws(()=>model.summarizeHistoryRange([],new Date(2010,0,1),new Date(2025,0,1),
    new Date(2025,0,1),selectors),/3,660 days/);
});

test('calendar day descriptors preserve completion, note, rest-day and accessibility state',()=>{
  const result = model.describeCalendarDay({
    goalDirection:'build',
    trackingType:'binary',
    done:true,
    restDay:false,
    hasNote:true,
    scheduled:true,
    future:false,
    today:true,
    selected:true
  });
  assert.deepEqual(plain(result),{
    className:'day done today has-note sel',
    stateLabels:['completed','has a note','selected'],
    disabled:false,
    ariaCurrent:'date',
    canToggleCompletion:true
  });
});

test('calendar day descriptors keep rest days and measured habits non-toggleable',()=>{
  const restDay = model.describeCalendarDay({
    goalDirection:'build',trackingType:'binary',restDay:true,scheduled:true
  });
  assert.equal(restDay.className,'day rest-day');
  assert.equal(restDay.canToggleCompletion,false);
  assert.deepEqual(plain(restDay.stateLabels),['rest day']);

  const measured = model.describeCalendarDay({
    goalDirection:'build',trackingType:'quantitative',
    trackedProgress:{current:250,target:500,complete:false},
    progressDescription:'250 of 500 ml',
    scheduled:true
  });
  assert.equal(measured.className,'day partial');
  assert.equal(measured.canToggleCompletion,false);
  assert.deepEqual(plain(measured.stateLabels),['partial progress, 250 of 500 ml']);
});

test('break and reduce history use goal-specific labels and markers without binary completion',()=>{
  const lapse = model.describeCalendarDay({
    goalDirection:'break',goalEventCount:2,scheduled:true
  });
  assert.equal(lapse.className,'day lapse');
  assert.deepEqual(plain(lapse.stateLabels),['2 occurrence(s)']);
  assert.equal(lapse.canToggleCompletion,false);

  const measured = model.describeCalendarDay({
    goalDirection:'reduce',goalEventCount:1,scheduled:true
  });
  assert.equal(measured.className,'day measured');
  assert.deepEqual(plain(measured.stateLabels),['1 usage record(s)']);
  assert.equal(measured.canToggleCompletion,false);
});

test('future and unscheduled calendar dates are disabled and cannot alter completion history',()=>{
  const future = model.describeCalendarDay({
    goalDirection:'build',scheduled:true,future:true
  });
  const offSchedule = model.describeCalendarDay({
    goalDirection:'build',scheduled:false
  });
  assert.equal(future.disabled,true);
  assert.equal(future.canToggleCompletion,false);
  assert.ok(future.className.includes('future'));
  assert.equal(offSchedule.disabled,true);
  assert.equal(offSchedule.canToggleCompletion,false);
  assert.deepEqual(plain(offSchedule.stateLabels),['not completed','not scheduled for this habit']);
});


test('history summaries exclude manually excused dates from scheduled and completion totals',()=>{
  const start=new Date(2026,0,5);
  const end=new Date(2026,0,7);
  const today=new Date(2026,0,7);
  const result=model.summarizeHistoryRange([{id:'daily'}],start,end,today,{
    isScheduledOn:()=>true,
    isExcusedDay:(_habit,date)=>date.getDate()===6,
    isCompletedOnDate:()=>true
  });
  assert.deepEqual(plain(result.days.map(day=>[day.date.getDate(),day.scheduled,day.done])),[
    [5,1,1],[6,0,0],[7,1,1]
  ]);
  assert.equal(result.totalScheduled,2);
  assert.equal(result.totalDone,2);
  assert.equal(result.completionRate,100);
});

test('history summaries accept the shared rest-day selector alias',()=>{
  const result=model.summarizeHistoryRange([{id:'daily'}],
    new Date(2026,0,5),new Date(2026,0,7),new Date(2026,0,7),{
      isScheduledOn:()=>true,
      isRestDay:(_habit,date)=>date.getDate()===6,
      isCompletedOnDate:()=>true
    });
  assert.equal(result.totalScheduled,2);
  assert.equal(result.totalDone,2);
  assert.equal(result.completionRate,100);
});

test('12-week rhythm summary distinguishes full, partial, skipped, excused, future and unscheduled days',()=>{
  const habits=[{id:'daily',trackingType:'binary',timeOfDay:'anytime'}];
  const records={
    '2026-01-01':{status:'completed',completedInSlot:'morning'},
    '2026-01-02':{status:'partial'},
    '2026-01-03':{status:'skipped',reason:'Busy'}
  };
  const start=new Date(2026,0,1);
  const end=new Date(2026,0,7);
  const today=new Date(2026,0,5);
  const result=model.summarizeRhythmRange(habits,start,end,today,{
    isScheduledOn:(_habit,date)=>date.getDate()!==5,
    isExcusedDay:(_habit,date)=>date.getDate()===4,
    getActivityRecordForDate:(_habit,date)=>{
      const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
        String(date.getDate()).padStart(2,'0');
      return records[key]||null;
    },
    getActivityCredit:record=>record&&record.status==='completed'?1:
      record&&record.status==='partial'?0.5:0
  });
  assert.deepEqual(result.days.map(day=>day.status),[
    'full','partial','skipped','excused','no-schedule','future','future'
  ]);
  assert.equal(result.days[2].skipped,1);
  assert.equal(result.days[3].eligible,0);
  assert.equal(result.days[5].scheduled,0);
  assert.equal(result.totalEligible,3);
  assert.equal(result.totalEarned,1.5);
  assert.equal(result.completionRate,50);
  assert.equal(result.opportunities[0].timeWindow,'anytime');
  assert.equal(result.opportunities[0].habitName,'Habit');
  assert.equal(result.opportunities[1].timeWindow,'anytime');
  assert.equal(Object.isFrozen(result),true);
  assert.equal(Object.isFrozen(result.days[0]),true);
  assert.equal(start.getDate(),1);
  assert.equal(end.getDate(),7);
  assert.equal(today.getDate(),5);
});

test('rhythm summary validates selectors, dates and the 84-day maximum',()=>{
  const selectors={
    isScheduledOn:()=>false,
    getActivityRecordForDate:()=>null,
    getActivityCredit:()=>0
  };
  assert.throws(()=>model.summarizeRhythmRange([],new Date(),new Date(),new Date(),{}),/requires scheduling/);
  assert.throws(()=>model.summarizeRhythmRange([],new Date(2026,0,2),new Date(2026,0,1),new Date(),selectors),/must not be after/);
  assert.throws(()=>model.summarizeRhythmRange([],new Date(2026,0,1),new Date(2026,3,1),new Date(),selectors),/84 days/);
});
