'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

let model;
before(async()=>{
  const statsModelModule=await import(pathToFileURL(path.join(__dirname,'..','src','models','stats-model.mjs')).href);
  model=statsModelModule.StatsModel;
});

const plain=value=>JSON.parse(JSON.stringify(value));


test('weekly review calculates per-day and recurring targets with a bounded cutoff',()=>{
  const active=[
    {id:'daily',name:'Daily',category:'Health',type:'daily',startDate:'2025-01-06'},
    {id:'weekdays',name:'Weekdays',category:'Work',type:'weekdays',startDate:'2025-01-08'},
    {id:'weekly',name:'Weekly',category:'Learning',type:'weekly',startDate:'2025-01-01'},
    {id:'future',name:'Future weekly',category:'Other',type:'weekly',startDate:'2025-01-10'}
  ];
  const done={
    daily:['2025-01-06','2025-01-08'],
    weekdays:['2025-01-08'],
    weekly:['2025-01-07']
  };
  const countDoneInRangeCalls=[];
  const selectors={
    isScheduledOn:(habit,date)=>{
      if(date<new Date(habit.startDate+'T00:00:00') || habit.paused) return false;
      if(habit.type==='weekdays') return date.getDay()>=1 && date.getDay()<=5;
      return true;
    },
    expectedForWeek:(habit)=>habit.type==='weekly'?1:0,
    countDoneInRange:(habit,start,end)=>{
      countDoneInRangeCalls.push(habit.id);
      const dates=done[habit.id]||[];
      let count=0;
      const cursor=new Date(start);
      while(cursor<=end){
        const key=cursor.getFullYear()+'-'+String(cursor.getMonth()+1).padStart(2,'0')+'-'+String(cursor.getDate()).padStart(2,'0');
        if(dates.includes(key)) count++;
        cursor.setDate(cursor.getDate()+1);
      }
      return count;
    },
    isCompletedOnDate:(habit,date)=>{
      const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
      return (done[habit.id]||[]).includes(key);
    },
    sanitizeCategory:value=>value||'Personal',
    getWeekStart:date=>{
      const start=new Date(date);
      start.setDate(start.getDate()-((start.getDay()+6)%7));
      start.setHours(0,0,0,0);
      return start;
    }
  };
  const result=model.computeWeekReview(
    active,new Date(2025,0,6),new Date(2025,0,8),selectors
  );
  assert.equal(result.isCurrentWeek,true);
  assert.equal(result.totalExpected,5);
  assert.equal(result.totalCompleted,4);
  assert.equal(result.completionRate,80);
  assert.equal(result.activeDays,3);
  assert.deepEqual(plain(result.habits.map(h=>[h.name,h.expected,h.completed])),[
    ['Daily',3,2],['Weekdays',1,1],['Weekly',1,1],['Future weekly',0,0]
  ]);
  assert.deepEqual(countDoneInRangeCalls,['weekly','future'],
    'per-day schedules must reuse their scheduled completion scan instead of calling countDoneInRange');
  assert.equal(result.cutoff.getDate(),8);
});

test('weekly review handles completed weeks, paused habits and zero-sample weeks',()=>{
  const active=[
    {id:'daily',name:'Daily',type:'daily',startDate:'2025-01-06'},
    {id:'paused',name:'Paused',type:'daily',startDate:'2025-01-01',paused:true}
  ];
  const selectors={
    isScheduledOn:(habit,date)=>!habit.paused && date>=new Date(habit.startDate+'T00:00:00'),
    expectedForWeek:()=>7,
    countDoneInRange:(habit)=>habit.id==='daily'?5:0,
    isCompletedOnDate:(habit,date)=>habit.id==='daily' &&
      date.getDay()>=1 && date.getDay()<=5,
    sanitizeCategory:()=> 'Personal',
    getWeekStart:date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7))
  };
  const result=model.computeWeekReview(active,new Date(2025,0,6),new Date(2025,0,13),selectors);
  assert.equal(result.isCurrentWeek,false);
  assert.equal(result.totalExpected,7);
  assert.equal(result.totalCompleted,5);
  assert.equal(result.completionRate,71);
  assert.equal(result.habits.find(h=>h.name==='Paused').expected,0);

  const empty=model.computeWeekReview([],new Date(2025,0,6),new Date(2025,0,8),selectors);
  assert.equal(empty.totalExpected,0);
  assert.equal(empty.completionRate,0);
  assert.equal(empty.activeDays,0);
});

test('best-day insight applies its 90-day window, sample threshold and stable weekday tie handling',()=>{
  const today=new Date(2026,11,17);
  const habits=[{id:'a'}];
  const count={scheduled:0,completed:0};
  const selectors={
    isScheduledOn:(_habit,date)=>{if(date.getDay()===4) count.scheduled++;return date.getDay()===4;},
    isCompletedOnDate:()=>{count.completed++;return true;}
  };
  const best=model.computeBestDayOfWeek(habits,today,selectors);
  assert.deepEqual(plain(best),{dayIndex:4,rate:100});
  assert.equal(count.scheduled,13,'the current Thursday and the prior 12 Thursdays fall within 91 inclusive dates');
  assert.equal(model.computeBestDayOfWeek([],today,selectors),null);
});

test('best-day and consistency insights return null when minimum sample is unavailable',()=>{
  const today=new Date(2026,11,17);
  const selectors={
    isScheduledOn:()=>true,
    isCompletedOnDate:()=>true,
    countDoneInRange:()=>3
  };
  assert.equal(model.computeBestDayOfWeek([{id:'one'}],today,selectors,{lookbackDays:6}),null);
  assert.equal(model.computeMostConsistent([{id:'one'},{id:'two'}],today,{
    isScheduledOn:()=>true,
    countDoneInRange:()=>3
  },{lookbackDays:6}),null);
});

test('analytics lookback windows are capped and missing duration values never produce NaN',()=>{
  const calls={scheduled:0};
  const today=new Date(2026,11,17);
  const result=model.computeBestDayOfWeek([{id:'one'}],today,{
    isScheduledOn:()=>{calls.scheduled++;return false;},
    isCompletedOnDate:()=>false
  },{lookbackDays:10000000,minimumSamples:1});
  assert.equal(result,null);
  assert.equal(calls.scheduled,3661,'an extreme lookback request must be bounded to 3,660 days plus today');
  const usage=model.summarizeReduceUsage({
    id:'timer',goalDirection:'reduce',trackingType:'timer',limitPeriod:'daily',limitValue:60
  },today,[{kind:'measurement',date:'2026-12-17',value:null}],1);
  assert.equal(Number.isFinite(usage.total),true);
  assert.equal(usage.total,0);
});

test('most-consistent insight ranks habits by actual scheduled completion rate',()=>{
  const today=new Date(2026,11,17);
  const active=[
    {id:'low',name:'Low'},
    {id:'high',name:'High'},
    {id:'middle',name:'Middle'}
  ];
  const selectors={
    isScheduledOn:()=>true,
    countDoneInRange:habit=>({low:40,high:80,middle:60}[habit.id])
  };
  assert.deepEqual(plain(model.computeMostConsistent(active,today,selectors)),{
    habitId:'high',name:'High',pct:88,c:80,s:91
  });
});

test('combined history highlights share one scheduled-history traversal',()=>{
  const today=new Date(2026,11,17);
  const active=[{id:'high',name:'High'},{id:'low',name:'Low'}];
  let scheduleCalls=0;
  let rangeCountCalls=0;
  const result=model.computeHistoryHighlights(active,today,{
    isScheduledOn:(_habit,date)=>{scheduleCalls++;return date.getDay()===4;},
    isCompletedOnDate:()=>true,
    countDoneInRange:habit=>{rangeCountCalls++;return habit.id==='high'?13:8;},
    isExcusedDay:()=>false
  });
  assert.deepEqual(plain(result.bestDayOfWeek),{dayIndex:4,rate:100});
  assert.deepEqual(plain(result.mostConsistent),{
    habitId:'high',name:'High',pct:100,c:13,s:13
  });
  assert.equal(scheduleCalls,182,
    'two habits should share one 91-day date pass rather than performing two full scans');
  assert.equal(rangeCountCalls,0,
    'date-level completions from the shared scan must replace the redundant per-habit range-count pass');
});

test('stats ranking keeps original habits untouched and handles missing weekly metrics',()=>{
  const active=[
    {id:'b',name:'Bravo'},
    {id:'a',name:'Alpha'},
    {id:'c',name:'Charlie'}
  ];
  const review={habits:[
    {id:'a',completionRate:90},
    {id:'b',completionRate:40},
    {id:'c',completionRate:null}
  ]};
  const name=model.rankHabits(active,review,'name');
  const attention=model.rankHabits(active,review,'attention');
  const highest=model.rankHabits(active,review,'highest');
  const streak=model.rankHabits(active,review,'streak',{computeStreaks:habit=>({current:habit.id==='b'?5:1})});
  assert.deepEqual(plain(name.habits.map(h=>h.id)),['a','b','c']);
  assert.deepEqual(plain(attention.habits.map(h=>h.id)),['b','a','c']);
  assert.deepEqual(plain(highest.habits.map(h=>h.id)),['a','b','c']);
  assert.deepEqual(plain(streak.habits.map(h=>h.id)),['b','a','c']);
  assert.equal(attention.statsById.get('a').completionRate,90);
  assert.deepEqual(plain(active.map(h=>h.id)),['b','a','c']);
});

test('habit rankings clamp invalid completion rates to the bounded 0-100 range',()=>{
  const habits=[
    {id:'over',name:'Over'},
    {id:'mid',name:'Mid'},
    {id:'under',name:'Under'},
    {id:'infinite',name:'Infinite'},
    {id:'nan',name:'NaN'}
  ];
  const review={habits:[
    {id:'over',completionRate:150},
    {id:'mid',completionRate:50},
    {id:'under',completionRate:-20},
    {id:'infinite',completionRate:Infinity},
    {id:'nan',completionRate:NaN}
  ]};
  const ranked=model.rankHabits(habits,review,'highest');
  assert.deepEqual(plain(ranked.habits.map(h=>h.id)),
    ['over','mid','under','infinite','nan']);
  assert.deepEqual(plain(habits.map(h=>h.id)),
    ['over','mid','under','infinite','nan']);
});

test('Reduce period starts respect daily, configured week start and month/year boundaries',()=>{
  assert.equal(model.getReducePeriodStart(new Date(2026,0,1),'daily',1),'2026-01-01');
  assert.equal(model.getReducePeriodStart(new Date(2026,0,4),'weekly',1),'2025-12-29');
  assert.equal(model.getReducePeriodStart(new Date(2026,0,4),'weekly',0),'2026-01-04');
  assert.equal(model.getReducePeriodStart(new Date(2026,11,31),'weekly',1),'2026-12-28');
});

test('Reduce usage totals only measurements inside the selected period and converts timer seconds to minutes',()=>{
  const habitValue={id:'reduce',goalDirection:'reduce',trackingType:'quantitative',limitPeriod:'daily',limitValue:30};
  const events=[
    {kind:'measurement',date:'2026-12-16',value:100,durationSeconds:null},
    {kind:'occurrence',date:'2026-12-17',value:null,durationSeconds:null},
    {kind:'measurement',date:'2026-12-17',value:12,durationSeconds:null},
    {kind:'measurement',date:'2026-12-17',value:8,durationSeconds:null},
    {kind:'measurement',date:'2026-12-18',value:500,durationSeconds:null}
  ];
  const usage=model.summarizeReduceUsage(habitValue,new Date(2026,11,17),events,1);
  assert.deepEqual(plain(usage),{
    start:'2026-12-17',total:20,limit:30,remaining:10,withinLimit:true,percent:67,events:2
  });

  const timer=model.summarizeReduceUsage({
    ...habitValue,trackingType:'timer',limitValue:30
  },new Date(2026,11,17),[
    {kind:'measurement',date:'2026-12-17',value:null,durationSeconds:900},
    {kind:'measurement',date:'2026-12-17',value:null,durationSeconds:600}
  ],1);
  assert.equal(timer.total,25);
  assert.equal(timer.remaining,5);
  assert.equal(timer.percent,83);
});

test('Build SLO attainment and error budget use completed scheduled opportunities',()=>{
  const dates=['2026-12-10','2026-12-11','2026-12-14','2026-12-15'];
  const completed=new Set(dates);
  const selectors={
    isScheduledOn:(_habit,date)=>date.getDay()>=1 && date.getDay()<=5,
    isRestDay:(_habit,_date)=>false,
    isCompletedOnDate:(_habit,date)=>{
      const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
      return completed.has(key);
    }
  };
  const metrics=model.computeReliabilityMetrics({
    goalDirection:'build',sloTarget:80,type:'weekdays',startDate:'2026-01-01'
  },new Date(2026,11,17),selectors);
  assert.deepEqual(plain(metrics),{
    direction:'build',eligible:5,completed:4,attainment:80,sloTarget:80,
    allowedFailures:1,missed:1,errorBudgetRemaining:0,errorBudgetUsedPercent:100
  });

  const window14=model.computeReliabilityMetrics({
    goalDirection:'build',sloTarget:80,type:'weekdays',startDate:'2026-01-01'
  },new Date(2026,11,17),{...selectors,windowDays:14});
  assert.deepEqual(plain(window14),{
    direction:'build',eligible:10,completed:4,attainment:40,sloTarget:80,
    allowedFailures:2,missed:6,errorBudgetRemaining:0,errorBudgetUsedPercent:100
  });
});

test('Fortnightly SLO counts each cadence week intersecting the complete rolling window',()=>{
  const expectedWeeks=[];
  const selectors={
    windowDays:14,
    isScheduledOn:()=>true,
    isRestDay:()=>false,
    isCompletedOnDate:(_habit,date)=>date.getDate()===10,
    getWeekStart:date=>new Date(
      date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7)
    ),
    expectedForWeek:(_habit,weekStart)=>{
      const key=weekStart.getFullYear()+'-'+String(weekStart.getMonth()+1).padStart(2,'0')+'-'+String(weekStart.getDate()).padStart(2,'0');
      expectedWeeks.push(key);
      return key==='2026-12-07'?1:0;
    }
  };
  const metrics=model.computeReliabilityMetrics({
    goalDirection:'build',type:'fortnightly',startDate:'2026-01-01',sloTarget:80
  },new Date(2026,11,17),selectors);
  assert.deepEqual(expectedWeeks,['2026-11-30','2026-12-07','2026-12-14']);
  assert.equal(metrics.eligible,1);
  assert.equal(metrics.completed,1);
  assert.equal(metrics.attainment,100);
});

test('Break reliability metrics compute current streak, best recovery and rolling occurrence counts',()=>{
  const events=[
    {id:'later',date:'2026-12-09',kind:'occurrence'},
    {id:'earlier',date:'2026-12-05',kind:'occurrence'},
    {id:'other',date:'2026-12-12',kind:'measurement'}
  ];
  const originalOrder=events.map(event=>event.id);
  const metrics=model.computeReliabilityMetrics({
    goalDirection:'break',startDate:'2026-12-01'
  },new Date(2026,11,17),{events});
  assert.deepEqual(plain(metrics),{
    direction:'break',currentStreak:8,bestRecoveryStreak:8,
    occurrences7d:0,occurrences30d:2,lastOccurrence:'2026-12-09'
  });
  assert.deepEqual(events.map(event=>event.id),originalOrder,
    'reliability calculation must not reorder the caller-owned event array');
});

test('Break recovery starts at the habit start, ignores pre-start, future and impossible occurrences',()=>{
  const habit={goalDirection:'break',startDate:'2026-12-01'};
  const noOccurrences=model.computeReliabilityMetrics(habit,new Date(2026,11,17),{events:[]});
  assert.equal(noOccurrences.currentStreak,16);
  assert.equal(noOccurrences.bestRecoveryStreak,16);
  assert.equal(noOccurrences.lastOccurrence,null);

  const metrics=model.computeReliabilityMetrics(habit,new Date(2026,11,17),{
    events:[
      {date:'2026-11-30',kind:'occurrence'},
      {date:'2026-12-04',kind:'occurrence'},
      {date:'2026-12-20',kind:'occurrence'},
      {date:'2026-02-30',kind:'occurrence'}
    ]
  });
  assert.equal(metrics.currentStreak,13);
  assert.equal(metrics.bestRecoveryStreak,13);
  assert.equal(metrics.occurrences30d,1);
  assert.equal(metrics.lastOccurrence,'2026-12-04');
});

test('Break recovery date arithmetic remains calendar-day based across year and DST boundaries',()=>{
  const year=model.computeReliabilityMetrics({
    goalDirection:'break',startDate:'2025-12-31'
  },new Date(2026,0,2),{events:[]});
  assert.equal(year.currentStreak,2);
  const dst=model.computeReliabilityMetrics({
    goalDirection:'break',startDate:'2026-03-07'
  },new Date(2026,2,10),{events:[]});
  assert.equal(dst.currentStreak,3);
});

test('Break reliability ignores future events in rolling counts and clamps current lapse-free days',()=>{
  const metrics=model.computeReliabilityMetrics({
    goalDirection:'break',startDate:'2026-12-01'
  },new Date(2026,11,17),{
    events:[{date:'2026-12-20',kind:'occurrence'}]
  });
  assert.equal(metrics.currentStreak,16,
    'A future occurrence must not erase the pre-first-occurrence recovery streak');
  assert.equal(metrics.occurrences7d,0);
  assert.equal(metrics.occurrences30d,0);
});

test('missing selectors and invalid reliability inputs fail with descriptive errors',()=>{
  assert.throws(()=>model.computeWeekReview([],new Date(),new Date(),{}),/Weekly review requires/);
  assert.throws(()=>model.computeBestDayOfWeek([],new Date(),{}),/Best-day insight requires/);
  assert.throws(()=>model.computeMostConsistent([],new Date(),{}),/Most-consistent insight requires/);
  assert.throws(()=>model.computeReliabilityMetrics(null,new Date(),{}),/require a habit/);
  assert.throws(()=>model.computeReliabilityMetrics({
    goalDirection:'build'
  },new Date(),{}),/Build reliability metrics require/);
});


test('SLO objective summary converts percentages into whole scheduled opportunities',()=>{
  assert.deepEqual(plain(model.summarizeSloObjective(5,80)),{
    eligible:5,sloTarget:80,allowedFailures:1,requiredCompletions:4
  });
  assert.deepEqual(plain(model.summarizeSloObjective(7,80)),{
    eligible:7,sloTarget:80,allowedFailures:1,requiredCompletions:6
  });
  assert.deepEqual(plain(model.summarizeSloObjective(10,80)),{
    eligible:10,sloTarget:80,allowedFailures:2,requiredCompletions:8
  });
  assert.deepEqual(plain(model.summarizeSloObjective(7,100)),{
    eligible:7,sloTarget:100,allowedFailures:0,requiredCompletions:7
  });
});

test('weekly review excludes vacation days when isVacationDay selector is provided',()=>{
  const active=[{id:'daily',name:'Daily',category:'Health',type:'daily',startDate:'2025-01-01'}];
  const vacationDates=new Set(['2025-01-07','2025-01-08']);
  const completedDates=new Set(['2025-01-06']);
  const formatKey=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
  const review=model.computeWeekReview(active,new Date(2025,0,6),new Date(2025,0,8),{
    isScheduledOn:()=>true,
    isVacationDay:(_habit,date)=>vacationDates.has(formatKey(date)),
    expectedForWeek:()=>1,
    countDoneInRange:()=>1,
    isCompletedOnDate:(_habit,date)=>completedDates.has(formatKey(date)),
    sanitizeCategory:()=>'Health',
    getWeekStart:()=>new Date(2025,0,6)
  });
  assert.equal(review.totalExpected,1);
  assert.equal(review.totalCompleted,1);
  assert.equal(review.completionRate,100);
});




test('weekly review treats non-finite expected counts and malformed habit dates as zero opportunities',()=>{
  const active=[
    {id:'infinite',name:'Infinite target',type:'weekly',startDate:'2025-01-01'},
    {id:'nan',name:'NaN target',type:'weekly',startDate:'2025-01-01'},
    {id:'invalid-date',name:'Invalid start',type:'weekly',startDate:'2024-02-30'}
  ];
  const selectors={
    isScheduledOn:()=>true,
    expectedForWeek:habit=>habit.id==='infinite'?Infinity:NaN,
    countDoneInRange:()=>Infinity,
    isCompletedOnDate:()=>true,
    sanitizeCategory:()=> 'Personal',
    getWeekStart:date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7))
  };
  const result=model.computeWeekReview(active,new Date(2025,0,6),new Date(2025,0,8),selectors);
  assert.deepEqual(plain(result.habits.map(habit=>habit.expected)),[0,0,0]);
  assert.equal(result.totalExpected,0);
  assert.equal(result.totalCompleted,0);
  assert.equal(result.completionRate,0);
});

test('reliability metrics reject malformed start dates and non-finite fortnightly targets',()=>{
  const today=new Date(2026,11,26);
  const selectors={
    windowDays:14,
    isScheduledOn:()=>true,
    isRestDay:()=>false,
    isCompletedOnDate:()=>true,
    getWeekStart:date=>new Date(
      date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7)
    )
  };
  const malformedDate=model.computeReliabilityMetrics({
    goalDirection:'build',type:'biweekly',startDate:'2026-02-30',sloTarget:100
  },today,selectors);
  assert.equal(malformedDate.eligible,0);
  assert.equal(malformedDate.completed,0);

  for(const expected of [NaN,Infinity,-Infinity]){
    const metrics=model.computeReliabilityMetrics({
      goalDirection:'build',type:'fortnightly',startDate:'2026-01-01',sloTarget:100
    },today,{...selectors,expectedForWeek:()=>expected});
    assert.equal(Number.isFinite(metrics.eligible),true);
    assert.equal(metrics.eligible,0);
    assert.equal(metrics.completed,0);
  }
});


test('weekly adjustment suggestions use four completed weeks and require repeated weekday evidence',()=>{
  const reviewStart=new Date(2025,1,3);
  const habit={
    id:'h1',name:'Read',type:'weekdays',goalDirection:'build',
    startDate:'2025-01-01',specificDays:[1,2,3,4,5],sloTarget:70
  };
  const selectors={
    isScheduledOn:(_habit,date)=>date.getDay()>=1&&date.getDay()<=5,
    isRestDay:()=>false,
    isCompletedOnDate:(_habit,date)=>date.getDay()!==2,
    getWeekdayLabels:()=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  };
  const suggestions=model.computeHabitAdjustmentSuggestions([habit],reviewStart,selectors);
  const schedule=suggestions.find(item=>item.kind==='schedule');
  const slo=suggestions.find(item=>item.kind==='slo');
  assert.ok(schedule);
  assert.deepEqual(schedule.patch,{type:'specific_days',specificDays:[1,3,4,5]});
  assert.equal(schedule.evidence.windowWeeks,4);
  assert.deepEqual(schedule.evidence.strongDays.map(day=>day.label),['Mon','Wed','Thu','Fri']);
  assert.deepEqual(schedule.evidence.weakDays.map(day=>day.label),['Tue']);
  assert.ok(slo);
  assert.equal(slo.patch.sloTarget,75);
  assert.equal(slo.evidence.qualifyingWeeks,4);
});

test('weekly adjustment suggestions lower an over-ambitious SLO only after repeated under-target weeks',()=>{
  const reviewStart=new Date(2025,1,3);
  const habit={
    id:'h1',name:'Read',type:'weekdays',goalDirection:'build',
    startDate:'2025-01-01',specificDays:[1,2,3,4,5],sloTarget:85
  };
  const suggestions=model.computeHabitAdjustmentSuggestions([habit],reviewStart,{
    isScheduledOn:(_habit,date)=>date.getDay()>=1&&date.getDay()<=5,
    isRestDay:()=>false,
    isCompletedOnDate:(_habit,date)=>date.getDay()<=3,
    getWeekdayLabels:()=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  });
  const slo=suggestions.find(item=>item.kind==='slo');
  assert.ok(slo);
  assert.equal(slo.patch.sloTarget,80);
  assert.equal(slo.evidence.qualifyingWeeks,4);
});

test('weekly adjustment suggestions exclude planned rest days and never infer from sparse or non-build histories',()=>{
  const reviewStart=new Date(2025,1,3);
  const habit={
    id:'h1',name:'Read',type:'daily',goalDirection:'build',
    startDate:'2025-01-27',specificDays:[0,1,2,3,4,5,6],sloTarget:80
  };
  const sparse=model.computeHabitAdjustmentSuggestions([habit],reviewStart,{
    isScheduledOn:(_habit,date)=>date>=new Date(2025,0,27),
    isRestDay:()=>false,isCompletedOnDate:()=>true,
    getWeekdayLabels:()=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  });
  assert.deepEqual(sparse,[]);
  const nonBuild=model.computeHabitAdjustmentSuggestions([{
    ...habit,startDate:'2025-01-01',goalDirection:'break'
  }],reviewStart,{
    isScheduledOn:()=>true,isRestDay:()=>false,isCompletedOnDate:()=>true,
    getWeekdayLabels:()=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  });
  assert.deepEqual(nonBuild,[]);
  const rests=model.computeHabitAdjustmentSuggestions([{
    ...habit,startDate:'2025-01-01'
  }],reviewStart,{
    isScheduledOn:()=>true,
    isRestDay:(_habit,date)=>date.getDay()===1 || date.getDay()===2,
    isCompletedOnDate:()=>true,
    getWeekdayLabels:()=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  });
  assert.ok(!rests.some(item=>item.kind==='schedule'),
    'rest days must not be treated as weak weekdays');
});


test('per-habit consistency trends use completed weeks and distinguish rest days from missed skip reasons',()=>{
  const today=new Date(2026,11,27);
  const habit={id:'read',name:'Read',goalDirection:'build',type:'daily',
    startDate:'2026-10-01',sloTarget:80};
  const key=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
    String(date.getDate()).padStart(2,'0');
  const restDays=new Set(['2026-12-08']);
  const missedDays=new Set(['2026-12-09']);
  const selectors={
    getWeekStart:date=>{
      const start=new Date(date);
      start.setDate(start.getDate()-((start.getDay()+6)%7));
      return start;
    },
    isScheduledOn:(_habit,date)=>date>=new Date(habit.startDate+'T00:00:00'),
    isRestDay:(_habit,date)=>restDays.has(key(date)),
    isCompletedOnDate:(_habit,date)=>!restDays.has(key(date))&&!missedDays.has(key(date))
  };
  const trend=model.computeHabitConsistencyTrend(habit,today,selectors,{windowWeeks:4});
  assert.equal(trend.status,'ready');
  assert.equal(trend.scheduleBasis,'current');
  assert.equal(trend.weeks.length,4);
  assert.deepEqual(trend.weeks.map(week=>week.startKey),[
    '2026-11-23','2026-11-30','2026-12-07','2026-12-14'
  ]);
  assert.deepEqual(trend.weeks.map(week=>[week.eligible,week.completed,week.attainment]),[
    [7,7,100],[7,7,100],[6,5,83],[7,7,100]
  ]);
  assert.equal(trend.totalEligible,27);
  assert.equal(trend.totalCompleted,26);
  assert.equal(trend.overallAttainment,96);
  assert.equal(trend.weeks.some(week=>week.startKey==='2026-12-21'),false,
    'the unfinished current week must not appear as a zero-rate week');
});

test('per-habit consistency trends reuse weekly-frequency targets and cap excess completions',()=>{
  const today=new Date(2026,11,27);
  const habit={id:'weekly',name:'Weekly',goalDirection:'build',type:'weekly',
    startDate:'2026-10-01',sloTarget:80};
  const trend=model.computeHabitConsistencyTrend(habit,today,{
    getWeekStart:date=>{
      const start=new Date(date);
      start.setDate(start.getDate()-((start.getDay()+6)%7));
      return start;
    },
    isScheduledOn:()=>false,
    isRestDay:()=>false,
    isCompletedOnDate:()=>true,
    expectedForWeek:()=>1
  },{windowWeeks:4});
  assert.equal(trend.status,'ready');
  assert.deepEqual(trend.weeks.map(week=>[week.eligible,week.completed,week.attainment]),
    [[1,1,100],[1,1,100],[1,1,100],[1,1,100]]);
});

test('per-habit consistency trends retain no-opportunity gaps and report sparse or paused history honestly',()=>{
  const today=new Date(2026,11,27);
  const getWeekStart=date=>{
    const start=new Date(date);
    start.setDate(start.getDate()-((start.getDay()+6)%7));
    return start;
  };
  const selectors={
    getWeekStart,
    isScheduledOn:(habit,date)=>!habit.paused&&date>=new Date(habit.startDate+'T00:00:00'),
    isRestDay:()=>false,
    isCompletedOnDate:()=>true,
    expectedForWeek:()=>1
  };
  const recent=model.computeHabitConsistencyTrend({
    id:'new',goalDirection:'build',type:'daily',startDate:'2026-12-10'
  },today,selectors,{windowWeeks:8});
  assert.equal(recent.status,'insufficient-history');
  assert.equal(recent.sampledWeeks,2);
  assert.equal(recent.weeks.length,8);
  assert.equal(recent.weeks.filter(week=>week.attainment===null).length,6);

  const paused=model.computeHabitConsistencyTrend({
    id:'paused',goalDirection:'build',type:'daily',startDate:'2026-10-01',paused:true
  },today,selectors,{windowWeeks:8});
  assert.equal(paused.status,'paused');
  assert.equal(paused.sampledWeeks,0);
  assert.deepEqual(paused.weeks,[]);

  const breakTrend=model.computeHabitConsistencyTrend({
    id:'break',goalDirection:'break',type:'daily',startDate:'2026-10-01'
  },today,selectors,{windowWeeks:8});
  assert.equal(breakTrend.status,'not-applicable');
  assert.deepEqual(breakTrend.weeks,[]);
});

test('per-habit consistency trends clamp long windows and reject missing selectors',()=>{
  const today=new Date(2026,11,27);
  const habit={id:'bounded',goalDirection:'build',type:'daily',startDate:'2020-01-01'};
  const selectors={
    getWeekStart:date=>{
      const start=new Date(date);
      start.setDate(start.getDate()-((start.getDay()+6)%7));
      return start;
    },
    isScheduledOn:()=>false,
    isRestDay:()=>false,
    isCompletedOnDate:()=>false
  };
  const bounded=model.computeHabitConsistencyTrend(habit,today,selectors,{windowWeeks:10000});
  assert.equal(bounded.windowWeeks,52);
  assert.equal(bounded.weeks.length,52);
  assert.throws(()=>model.computeHabitConsistencyTrend(habit,today,{}),/Consistency trends require/);
});


test('weekly review and insights consistently accept rest-day and vacation exclusion selectors',()=>{
  const start=new Date(2026,0,5);
  const today=new Date(2026,0,11);
  const habit={id:'daily',name:'Daily',type:'daily',startDate:'2026-01-01'};
  const restMonday=(_habit,date)=>date.getDay()===1;
  const review=model.computeWeekReview([habit],start,today,{
    isScheduledOn:()=>true,
    isRestDay:restMonday,
    expectedForWeek:()=>7,
    countDoneInRange:()=>7,
    isCompletedOnDate:()=>true,
    sanitizeCategory:value=>value||'Personal',
    getWeekStart:date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7))
  });
  assert.equal(review.totalExpected,6);
  assert.equal(review.totalCompleted,6);
  assert.equal(review.activeDays,6);

  const best=model.computeBestDayOfWeek([habit],today,{
    isScheduledOn:(_habit,date)=>date.getDay()===1,
    isRestDay:restMonday,
    isCompletedOnDate:()=>true
  },{lookbackDays:6,minimumSamples:1});
  assert.equal(best,null,'A weekday made entirely of excused opportunities is not ranked');

  const consistent=model.computeMostConsistent([habit,{id:'second',name:'Second'}],today,{
    isScheduledOn:()=>true,
    isVacationDay:restMonday,
    countDoneInRange:()=>7
  },{lookbackDays:6,minimumSamples:1});
  assert.equal(consistent.s,6);
  assert.equal(consistent.c,6);
  assert.equal(consistent.pct,100);
});

test('weekly review excludes manually excused days from daily opportunities and active-day counts',()=>{
  const start=new Date(2026,0,5);
  const today=new Date(2026,0,11);
  const habit={id:'daily',name:'Daily',type:'daily',startDate:'2026-01-01'};
  const restKey='2026-01-07';
  const selectors={
    isScheduledOn:()=>true,
    isExcusedDay:(_habit,date)=>date.getFullYear()===2026&&date.getMonth()===0&&date.getDate()===7,
    expectedForWeek:()=>7,
    countDoneInRange:()=>7,
    isCompletedOnDate:()=>true,
    sanitizeCategory:value=>value||'Personal',
    getWeekStart:date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7))
  };
  const review=model.computeWeekReview([habit],start,today,selectors);
  assert.equal(review.totalExpected,6);
  assert.equal(review.totalCompleted,6);
  assert.equal(review.activeDays,6);
  assert.equal(review.habits[0].completionRate,100);
  assert.notEqual(restKey,'');
});

test('best-day and most-consistent insights omit excused scheduled days from their denominators',()=>{
  const today=new Date(2026,11,17);
  const habit={id:'one',name:'One'};
  const selectors={
    isScheduledOn:()=>true,
    isExcusedDay:(_habit,date)=>date.getDay()===1,
    isCompletedOnDate:()=>true,
    countDoneInRange:()=>7
  };
  const best=model.computeBestDayOfWeek([habit],today,selectors,{lookbackDays:6,minimumSamples:1});
  assert.ok(best);
  const consistent=model.computeMostConsistent([habit,{id:'two',name:'Two'}],today,{
    ...selectors,
    countDoneInRange:()=>7
  },{lookbackDays:6,minimumSamples:1});
  assert.ok(consistent);
  assert.equal(consistent.s,6);
});


test('break recovery includes the clean span before the first occurrence',()=>{
  const metrics=model.computeReliabilityMetrics({
    goalDirection:'break',startDate:'2026-12-01'
  },new Date(2026,11,17),{
    events:[{id:'first',date:'2026-12-10',kind:'occurrence'}]
  });
  assert.equal(metrics.bestRecoveryStreak,8);
});

test('most-consistent ranking clamps completion counts to scheduled opportunities',()=>{
  const today=new Date(2026,11,17);
  const result=model.computeMostConsistent([{id:'a',name:'A'},{id:'b',name:'B'}],today,{
    isScheduledOn:()=>true,
    countDoneInRange:habit=>habit.id==='a'?200:80
  },{lookbackDays:6,minimumSamples:1});
  assert.deepEqual(plain(result),{habitId:'a',name:'A',pct:100,c:7,s:7});
});

test('best weekday can report a sampled zero-completion weekday',()=>{
  const today=new Date(2026,11,17);
  const result=model.computeBestDayOfWeek([{id:'a'}],today,{
    isScheduledOn:()=>true,
    isCompletedOnDate:()=>false
  },{lookbackDays:6,minimumSamples:1});
  assert.deepEqual(plain(result),{dayIndex:0,rate:0});
});


test('weekly streaks include the first week when a habit starts mid-week',()=>{
  const habit={id:'weekly',startDate:'2026-01-07',type:'weekly'};
  const today=new Date(2026,0,18);
  const getWeekStart=date=>{
    const start=new Date(date.getFullYear(),date.getMonth(),date.getDate());
    start.setDate(start.getDate()-((start.getDay()+6)%7));
    return start;
  };
  const result=model.computeWeeklyStreaks(habit,today,{
    getWeekStart,
    expectedForWeek:()=>1,
    countDoneInRange:()=>1
  });
  assert.deepEqual(plain(result),{current:2,best:2});
});

test('weekly streak first partial week ignores completions before the habit start date',()=>{
  const habit={id:'weekly',startDate:'2026-01-07',type:'weekly'};
  const today=new Date(2026,0,18);
  const getWeekStart=date=>{
    const start=new Date(date.getFullYear(),date.getMonth(),date.getDate());
    start.setDate(start.getDate()-((start.getDay()+6)%7));
    return start;
  };
  const queried=[];
  const result=model.computeWeeklyStreaks(habit,today,{
    getWeekStart,
    expectedForWeek:()=>1,
    countDoneInRange:(_habit,start,end)=>{
      queried.push({start:new Date(start),end:new Date(end)});
      return start<new Date(habit.startDate+'T00:00:00') ? 0 : 1;
    }
  });
  assert.deepEqual(plain(result),{current:2,best:2});
  assert.ok(queried.every(range=>range.start>=new Date(habit.startDate+'T00:00:00')),
    'No first-week completion query may begin before the habit start');
});

test('weekly streaks safely return zero for an invalid habit start date',()=>{
  assert.deepEqual(plain(model.computeWeeklyStreaks({
    id:'invalid',startDate:'2026-02-30',type:'weekly'
  },new Date(2026,0,18),{
    getWeekStart:date=>date,
    expectedForWeek:()=>1,
    countDoneInRange:()=>1
  })),{current:0,best:0});
});
