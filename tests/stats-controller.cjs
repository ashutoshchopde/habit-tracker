'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');

let createStatsController;
let SettingsModel;
const modulesReady=Promise.all([
  import('../src/controllers/stats-controller.mjs'),
  import('../src/models/settings-model.mjs')
]).then(([controllerModule,settingsModule])=>{
  createStatsController=controllerModule.createStatsController;
  SettingsModel=settingsModule.SettingsModel;
});

function fakeNode(){
  return {
    children:[],
    attributes:Object.create(null),
    appendChild(child){this.children.push(child);return child;},
    setAttribute(name,value){this.attributes[name]=String(value);},
    getAttribute(name){return this.attributes[name]??null;}
  };
}

function createHarness(options={}){
  const state={habits:[{id:'h1',name:'Read',goalDirection:'build'}],weekStart:1};
  const calls={writes:[],diagnostics:[],renders:[],reliability:[],openHabitForm:null};
  const values=new Map();
  const storage={
    getItem:key=>{
      if(options.storageError) throw new Error('storage unavailable');
      return values.get(key)??null;
    },
    setItem:(key,value)=>{
      calls.writes.push([key,value]);
      if(options.storageError) throw new Error('storage unavailable');
      values.set(key,value);
    }
  };
  const statsView={
    renderStatsView:(mount,context)=>{
      calls.renders.push({mount,context});
      return true;
    },
    renderSreReliabilityOverview:(mount,habits,today,context)=>{
      const result={mount,habits,today,context};
      calls.reliability.push(result);
      return result;
    }
  };
  const model={
    computeWeekReview:(active,weekStart,today,selectors)=>({active,weekStart,today,selectors,kind:'review'}),
    getReducePeriodStart:(date,period,weekStart)=>({date,period,weekStart}),
    summarizeReduceUsage:(habit,date,events,weekStart)=>({habit,date,events,weekStart,total:2}),
    computeReliabilityMetrics:(habit,today,context)=>({habit,today,context,direction:'build',attainment:90}),
    computeHabitConsistencyTrend:(habit,today,selectors,options)=>({habit,today,selectors,options}),
    rankHabits:()=>[],
    computeHabitAdjustmentSuggestions:(active,reviewStart,selectors)=>({active,reviewStart,selectors,kind:'suggestions'})
  };
  const calendarHistoryModel={
    summarizeRhythmRange:(active,start,end,today,selectors)=>({
      days:[],opportunities:[{date:'2026-12-19',status:'completed',timeWindow:'morning'}],
      totalScheduled:1,totalEligible:1,totalExcused:0,totalEarned:1,completionRate:100,
      received:{active,start,end,today,selectors}
    }),
    summarizeHistoryRange:(active,start,end,today,selectors,optionsArg)=>({
      active,start,end,today,selectors,options:optionsArg,completedDays:4
    })
  };
  const goalStore={
    listForHabit:id=>[{id:'event-1',habitId:id,kind:'occurrence'}]
  };
  const functions={
    todayDate:()=>new Date(2026,11,20),
    rerender:()=>{},
    recordDiagnostic:code=>calls.diagnostics.push(code),
    getWeekStart:date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()),
    getWeekdayLabels:()=>[],
    isScheduledOn:options.isScheduledOn||(()=>true),
    isCompletedOnDate:options.isCompletedOnDate||(()=>true),
    getActivityRecordForDate:options.getActivityRecordForDate||(()=>null),
    isRestDay:options.isRestDay||(()=>false),
    expectedForWeek:()=>7,
    countDoneInRange:()=>7,
    sanitizeCategory:value=>value||'Personal',
    computeBestDayOfWeek:()=>null,
    computeForgivingSummary:()=>null,
    computeMostConsistent:()=>null,
    completedInMonth:()=>0,
    daysInMonth:()=>31,
    expectedForMonth:()=>0,
    formatDate:()=> 'Dec 20',
    formatForgivingUnits:()=> '1 day',
    formatLocalDate:options.formatLocalDate||(()=> '2026-12-20'),
    getTrackingProgress:()=>0,
    isSameDay:()=>false,
    makeAvatar:()=>fakeNode(),
    openCalendar:()=>true,
    openHabitForm:habit=>{calls.openHabitForm=habit;return true;},
    pctFor:()=>0,
    statusFor:()=> 'done',
    filterTodayHabits:habits=>habits,
    computeStreaks:()=>({current:3,best:5})
  };
  const dependencies={
    model,
    calendarHistoryModel,
    settingsModel:SettingsModel,
    view:statsView,
    getAppState:()=>state,
    getStorage:()=>storage,
    getGoalStore:()=>goalStore,
    documentRef:{getElementById:()=>null},
    el:()=>fakeNode(),
    icon:()=>fakeNode(),
    HABIT_CATEGORIES:['Personal','Work'],
    storageKey:'ht:stats_preferences:v1',
    ...functions
  };
  const controller=createStatsController(dependencies);
  return {controller,state,calls,values,storage,statsView,model,calendarHistoryModel,goalStore,dependencies};
}

test('StatsController validates model, view and dependency contracts',async()=>{
  await modulesReady;
  assert.throws(()=>createStatsController(),/dependencies are required/);
  const h=createHarness();
  assert.throws(()=>createStatsController({...h.dependencies,model:{}}),/Stats model/);
  assert.throws(()=>createStatsController({...h.dependencies,view:{}}),/Stats view renderers/);
  assert.throws(()=>createStatsController({...h.dependencies,calendarHistoryModel:{}}),/Calendar History model/);
});

test('Stats preferences load through the asynchronous storage API when available',async()=>{
  await modulesReady;
  const h=createHarness();
  const preferences=SettingsModel.defaultStatsPreferences();
  preferences.sort='name';
  h.values.set('ht:stats_preferences:v1',JSON.stringify(preferences));
  let asyncReads=0;
  h.storage.getItem=()=>{throw new Error('synchronous read must not be used');};
  h.storage.getItemAsync=async key=>{
    asyncReads++;
    return h.values.get(key)??null;
  };
  const loaded=await h.controller.loadPreferencesAsync();
  assert.equal(asyncReads,1);
  assert.equal(loaded.sort,'name');
});

test('Stats preference loading does not hide encrypted-vault integrity failures',async()=>{
  await modulesReady;
  const h=createHarness();
  const error=new Error('authenticated preference record is corrupt');
  error.code='VAULT_CORRUPT';
  h.storage.getItemAsync=async()=>{throw error;};
  await assert.rejects(
    h.controller.loadPreferencesAsync(),
    caught=>caught===error
  );
});

test('Stats preferences load, sanitize, save and reset without leaking mutable references',async()=>{
  await modulesReady;
  const h=createHarness();
  const preferences=SettingsModel.defaultStatsPreferences();
  preferences.sort='name';
  preferences.monthlyCollapsed=false;
  h.values.set('ht:stats_preferences:v1',JSON.stringify(preferences));
  const loaded=h.controller.loadPreferences();
  assert.equal(loaded.sort,'name');
  assert.equal(loaded.monthlyCollapsed,false);
  const exported=h.controller.getPreferences();
  exported.sort='invalid';
  assert.equal(h.controller.getPreferences().sort,'name');
  assert.equal(h.controller.savePreferences(),true);
  assert.deepEqual(JSON.parse(h.values.get('ht:stats_preferences:v1')),h.controller.getPreferences());
  h.controller.setPreferences({sort:'attention',yearlyCollapsed:false});
  assert.equal(h.controller.getPreferences().sort,'attention');
  h.controller.resetPreferences();
  assert.deepEqual(h.controller.getPreferences(),SettingsModel.defaultStatsPreferences());
});

test('failed Stats preference storage reads and writes report diagnostics and keep defaults',async()=>{
  await modulesReady;
  const h=createHarness({storageError:true});
  h.controller.loadPreferences();
  assert.deepEqual(h.calls.diagnostics,['app-preferences-read-failed']);
  assert.deepEqual(h.controller.getPreferences(),SettingsModel.defaultStatsPreferences());
  assert.equal(h.controller.savePreferences(),false);
  assert.deepEqual(h.calls.diagnostics,[
    'app-preferences-read-failed','app-preferences-write-failed'
  ]);
});

test('Stats rendering is orchestrated by the controller with canonical app state and callbacks',async()=>{
  await modulesReady;
  const h=createHarness();
  const mount=fakeNode();
  assert.equal(h.controller.render(mount),true);
  assert.equal(h.calls.renders.length,1);
  const context=h.calls.renders[0].context;
  assert.equal(context.state,h.state);
  assert.equal(context.viewState.statsTab,'overview');
  assert.deepEqual(context.viewState.heatmapState,{y:0,m:0});
  assert.deepEqual(context.viewState.statsPreferences,h.controller.getPreferences());
  assert.equal(typeof context.computeWeekReview,'function');
  assert.equal(typeof context.computeYearActivity,'function');
  assert.equal(typeof context.saveStatsPreferences,'function');
  assert.equal(context.computeWeekReview(h.state.habits,new Date(2026,11,14),new Date(2026,11,20)).kind,'review');
  assert.equal(context.computeYearActivity(h.state.habits,2026,new Date(2026,11,20)).completedDays,4);
  assert.equal(context.saveStatsPreferences(),true);
});

test('Consistency Pulse applies canonical full and partial activity credit',async()=>{
  await modulesReady;
  const records=new Map([
    ['2026-12-19',{status:'partial'}],
    ['2026-12-18',{status:'completed'}]
  ]);
  const h=createHarness({isCompletedOnDate:()=>false,getActivityRecordForDate:(_habit,date)=>{
    const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
    return records.get(key)||null;
  }});
  const habit={id:'h1',goalDirection:'build',trackingType:'binary',paused:false};
  const mount=fakeNode();
  h.controller.render(mount);
  const context=h.calls.renders[0].context;
  const pulse=context.computeConsistencyPulse([habit],new Date(2026,11,20));
  assert.equal(pulse.current.earned,1.5);
  assert.equal(pulse.current.eligible,30);
  assert.equal(pulse.current.consistencyRate,5);
});

test('Stats aggregation and reduce/reliability helpers use injected models and stores',async()=>{
  await modulesReady;
  const h=createHarness();
  const week=h.controller.computeWeekReview(h.state.habits,'week-start','today');
  assert.equal(week.weekStart,'week-start');
  assert.equal(week.selectors.isScheduledOn instanceof Function,true);
  const year=h.controller.computeYearActivity(h.state.habits,2026,new Date(2026,11,20));
  assert.equal(year.year,2026);
  assert.equal(year.completedDays,4);
  assert.deepEqual(year.options,{excludeFuture:true,levelThresholds:[1,0.66,0.33]});
  const period=h.controller.getReducePeriodStart(new Date(2026,11,20),'weekly');
  assert.equal(period.weekStart,1);
  const usage=h.controller.getReduceUsage({id:'h1'},new Date(2026,11,20));
  assert.equal(usage.events.length,1);
  assert.equal(usage.total,2);
  const reliability=h.controller.getSreReliabilityMetrics({id:'h1'},new Date(2026,11,20));
  assert.equal(reliability.direction,'build');
  assert.equal(reliability.context.weekStart,1);
});


test('Stats analytics cache ignores unrelated writes and follows scoped history revisions',async()=>{
  await modulesReady;
  const h=createHarness();
  const prefixes=['ht:meta:v1','ht:a:','ht:g:','ht:d:'];
  const revisions=new Map(prefixes.map(prefix=>[prefix,0]));
  h.storage.revision=0;
  h.storage.revisionForPrefixes=received=>{
    assert.deepEqual(received,prefixes);
    return received.map(prefix=>prefix+':'+revisions.get(prefix)).join('|');
  };
  let reviewCalls=0;
  const original=h.model.computeWeekReview;
  h.model.computeWeekReview=(...args)=>{
    reviewCalls++;
    return original(...args);
  };
  const active=h.state.habits;
  const weekStart=new Date(2026,11,14);
  const today=new Date(2026,11,20);
  const compute=()=>h.controller.computeWeekReview(active,weekStart,today);

  compute();
  compute();
  assert.equal(reviewCalls,1,'identical inputs and history revisions should reuse the cached result');

  h.storage.revision++;
  compute();
  assert.equal(reviewCalls,1,'an unrelated global storage mutation must not evict Stats analytics');

  revisions.set('ht:a:',1);
  compute();
  assert.equal(reviewCalls,2,'a structured activity mutation must invalidate Stats analytics');

  revisions.set('ht:g:',1);
  compute();
  assert.equal(reviewCalls,3,'a goal-event mutation must invalidate Stats analytics');

  revisions.set('ht:meta:v1',1);
  compute();
  assert.equal(reviewCalls,4,'a habit metadata mutation must invalidate Stats analytics');
});

test('per-habit consistency trends delegate through the canonical schedule and rest-day selectors',async()=>{
  await modulesReady;
  const h=createHarness();
  const habit=h.state.habits[0];
  const today=new Date(2026,11,20);
  const result=h.controller.getHabitConsistencyTrend(habit,today,{windowWeeks:8});
  assert.equal(result.habit,habit);
  assert.equal(result.today,today);
  assert.equal(result.options.windowWeeks,8);
  assert.equal(result.selectors.isScheduledOn,h.dependencies.isScheduledOn);
  assert.equal(result.selectors.isRestDay,h.dependencies.isRestDay);
  assert.equal(result.selectors.isCompletedOnDate,h.dependencies.isCompletedOnDate);
  assert.equal(result.selectors.expectedForWeek,h.dependencies.expectedForWeek);
  assert.equal(result.selectors.getWeekStart,h.dependencies.getWeekStart);
  assert.throws(()=>h.controller.getHabitConsistencyTrend(null,today),/valid habit/);
});

test('async reduce usage and reliability helpers prefer scoped asynchronous goal history',async()=>{
  await modulesReady;
  const h=createHarness();
  const requested=[];
  h.goalStore.listForHabitAsync=async id=>{
    requested.push(id);
    return [{id:'async-event',habitId:id,kind:'occurrence'}];
  };
  const habit={id:'h-async',goalDirection:'reduce'};
  const usage=await h.controller.getReduceUsageAsync(habit,new Date(2026,11,20));
  assert.equal(usage.events[0].id,'async-event');
  const reliability=await h.controller.getSreReliabilityMetricsAsync(
    {...habit,goalDirection:'break'},new Date(2026,11,20)
  );
  assert.equal(reliability.context.events[0].id,'async-event');
  assert.deepEqual(requested,['h-async','h-async']);
});

test('async stats history helpers fall back to compatible synchronous goal stores',async()=>{
  await modulesReady;
  const h=createHarness();
  const usage=await h.controller.getReduceUsageAsync(
    {id:'h1'},new Date(2026,11,20)
  );
  assert.equal(usage.events[0].id,'event-1');
  const reliability=await h.controller.getSreReliabilityMetricsAsync(
    {id:'h1',goalDirection:'break'},new Date(2026,11,20)
  );
  assert.equal(reliability.context.events[0].id,'event-1');
});

test('SLO reliability markup is delegated to Stats View with injected metrics and streak helpers',async()=>{
  await modulesReady;
  const h=createHarness();
  const mount=fakeNode();
  const result=h.controller.renderSreReliabilityOverview(
    mount,h.state.habits,new Date(2026,11,20)
  );
  assert.equal(result.mount,mount);
  assert.equal(result.habits,h.state.habits);
  assert.equal(typeof result.context.getSreReliabilityMetrics,'function');
  assert.equal(typeof result.context.getSreReliabilityMetricsAsync,'function');
  assert.equal(typeof result.context.getGoalEventsForHabitAsync,'function');
  assert.equal(typeof result.context.getHabitConsistencyTrend,'function');
  assert.equal(typeof result.context.computeStreaks,'function');
  assert.equal(typeof result.context.computeForgivingSummary,'function');
});

test('Stats view state is isolated, resettable and invalidated after disposal',async()=>{
  await modulesReady;
  const first=createHarness();
  const second=createHarness();
  const viewState=first.controller.viewState;
  viewState.statsTab='trends';
  viewState.heatmapState={y:2025,m:8};
  viewState.weekReviewOffset=-2;
  viewState.statsHabitFilter={direction:'break',category:'Health',weekday:2};
  assert.equal(second.controller.viewState.statsTab,'overview');
  assert.deepEqual(second.controller.viewState.heatmapState,{y:0,m:0});
  assert.equal(first.controller.resetViewState(),true);
  assert.equal(viewState.statsTab,'overview');
  assert.deepEqual(viewState.heatmapState,{y:0,m:0});
  assert.deepEqual(viewState.statsHabitFilter,{direction:'all',category:'all',weekday:null});
  assert.equal(first.controller.dispose(),true);
  assert.equal(first.controller.render(fakeNode()),false);
  assert.equal(first.controller.savePreferences(),false);
  assert.equal(first.controller.isDisposed,true);
});


test('reduce usage and reliability controller methods reject null habits clearly',async()=>{
  await modulesReady;
  const h=createHarness();
  assert.throws(()=>h.controller.getReduceUsage(null,new Date(2026,11,20)),/habit/i);
  assert.throws(()=>h.controller.getSreReliabilityMetrics(null,new Date(2026,11,20)),/habit/i);
});


test('Stats controller derives suggestions from the model and passes edit workflow to the view',async()=>{
  await modulesReady;
  const h=createHarness();
  const reviewStart=new Date(2026,11,14);
  const result=h.controller.computeHabitAdjustmentSuggestions(h.state.habits,reviewStart);
  assert.equal(result.kind,'suggestions');
  assert.equal(result.active,h.state.habits);
  assert.equal(result.reviewStart,reviewStart);
  assert.equal(typeof result.selectors.isScheduledOn,'function');
  assert.equal(typeof result.selectors.isRestDay,'function');
  assert.equal(typeof result.selectors.isCompletedOnDate,'function');
  assert.equal(typeof result.selectors.getWeekdayLabels,'function');
  const mount=fakeNode();
  h.controller.render(mount);
  const context=h.calls.renders.at(-1).context;
  assert.equal(typeof context.computeHabitAdjustmentSuggestions,'function');
  assert.equal(context.openHabitForm(h.state.habits[0]),true);
  assert.equal(h.calls.openHabitForm,h.state.habits[0]);
});



test('weekly review passes the canonical rest-day selector as its excused-day selector',async()=>{
  await modulesReady;
  const h=createHarness();
  const result=h.controller.computeWeekReview(h.state.habits,new Date(2026,11,14),new Date(2026,11,20));
  assert.equal(result.selectors.isExcusedDay,h.dependencies.isRestDay);
});

test('Rhythm Patterns uses the canonical activity semantics and a 12-week local-calendar window',async()=>{
  await modulesReady;
  const h=createHarness({formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')});
  const habit={id:'h1',name:'Read',goalDirection:'build',trackingType:'binary',timeOfDay:'morning',paused:false};
  h.state.habits=[habit];
  const mount=fakeNode();h.controller.render(mount);
  const context=h.calls.renders[0].context;
  const today=new Date(2026,11,20);
  const result=context.computeRhythmPatterns([habit],today);
  assert.equal(result.days.length,0);
  assert.equal(result.totalEarned,1);
  assert.equal(result.completionRate,100);
  assert.equal(result.habitCount,1);
  assert.equal(result.minimumSampleSize,8);
  assert.equal(result.windowStart,'2026-10-04');
  assert.equal(result.windowEnd,'2026-12-26');
  assert.equal(result.received.selectors.getActivityCredit({status:'partial'},'binary',1),0.5);
});

test('Habit Health excludes excused dates and calculates bounce-back at the next eligible opportunity',async()=>{
  await modulesReady;
  const records=new Map([
    ['2026-11-21',{status:'skipped',reason:'Busy'}],
    ['2026-11-22',{status:'completed'}],
    ['2026-11-23',{status:'partial'}]
  ]);
  const key=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
    String(date.getDate()).padStart(2,'0');
  const h=createHarness({
    isScheduledOn:()=>true,
    isRestDay:(_habit,date)=>date.getFullYear()===2026&&date.getMonth()===10&&date.getDate()===24,
    getActivityRecordForDate:(_habit,date)=>records.get(key(date))||null,
    formatLocalDate:date=>key(date)
  });
  const habit={id:'h1',name:'Read',goalDirection:'build',trackingType:'binary',paused:false};
  h.state.habits=[habit];
  h.controller.render(fakeNode());
  const context=h.calls.renders[0].context;
  const result=context.computeHabitHealth([habit],new Date(2026,11,20));
  const item=result.habits[0];
  assert.equal(result.windowStart,'2026-11-20');
  assert.equal(result.windowEnd,'2026-12-19');
  assert.equal(item.health.eligible,29);
  assert.equal(item.health.earned,1.5);
  assert.equal(item.health.tier,'drifting');
  assert.equal(item.bounceBack.recovered,1);
  assert.equal(item.bounceBack.opportunitiesWithFollowUp,26);
  assert.equal(item.bounceBack.pending,1);
  assert.equal(item.bounceBack.rate,4);
  assert.equal(result.bounceBack.rate,4);
  assert.equal(result.tiers.drifting,1);
  assert.match(item.action,/smaller goal|different cue/i);
});
