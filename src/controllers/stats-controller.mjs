'use strict';

import { HISTORY_LEVEL_THRESHOLDS } from '../models/history-level-thresholds.mjs';
import { HabitForgivingAnalytics } from '../utils/forgiving-analytics.mjs';
import { getActivityCredit } from '../utils/activity-semantics.mjs';

import { createStatsControllerState } from './stats-controller-state.mjs';

function validate(dependencies){
  if(!dependencies || typeof dependencies!=='object' || Array.isArray(dependencies)){
    throw new TypeError('Stats controller dependencies are required');
  }
  const functions=[
    'getAppState','getStorage','getGoalStore','todayDate','rerender',
    'recordDiagnostic','getWeekStart','getWeekdayLabels','isScheduledOn',
    'isCompletedOnDate','getActivityRecordForDate','isRestDay','expectedForWeek','countDoneInRange',
    'sanitizeCategory','computeBestDayOfWeek','computeForgivingSummary',
    'computeMostConsistent','completedInMonth','daysInMonth','expectedForMonth',
    'formatDate','formatForgivingUnits','formatLocalDate','getTrackingProgress',
    'isSameDay','makeAvatar','openCalendar','openHabitForm','pctFor','statusFor','filterTodayHabits','computeStreaks'
  ];
  for(const name of functions){
    if(typeof dependencies[name]!=='function'){
      throw new TypeError('Stats controller requires '+name);
    }
  }
  if(!dependencies.model ||
      typeof dependencies.model.computeWeekReview!=='function' ||
      typeof dependencies.model.computeHabitAdjustmentSuggestions!=='function' ||
      typeof dependencies.model.getReducePeriodStart!=='function' ||
      typeof dependencies.model.summarizeReduceUsage!=='function' ||
      typeof dependencies.model.computeReliabilityMetrics!=='function' ||
      typeof dependencies.model.computeHabitConsistencyTrend!=='function' ||
      typeof dependencies.model.rankHabits!=='function'){
    throw new TypeError('Stats controller requires the Stats model');
  }
  if(!dependencies.calendarHistoryModel ||
      typeof dependencies.calendarHistoryModel.summarizeHistoryRange!=='function' ||
      typeof dependencies.calendarHistoryModel.summarizeRhythmRange!=='function'){
    throw new TypeError('Stats controller requires the Calendar History model');
  }
  if(!dependencies.settingsModel ||
      typeof dependencies.settingsModel.defaultStatsPreferences!=='function' ||
      typeof dependencies.settingsModel.sanitizeStatsPreferences!=='function' ||
      !Array.isArray(dependencies.settingsModel.STATS_DISCLOSURE_KEYS)){
    throw new TypeError('Stats controller requires the Settings model');
  }
  if(!dependencies.view ||
      typeof dependencies.view.renderStatsView!=='function' ||
      typeof dependencies.view.renderSreReliabilityOverview!=='function'){
    throw new TypeError('Stats controller requires the Stats view renderers');
  }
  if(!dependencies.documentRef ||
      typeof dependencies.documentRef.getElementById!=='function' ||
      typeof dependencies.el!=='function' ||
      typeof dependencies.icon!=='function' ||
      typeof dependencies.HABIT_CATEGORIES!=='object' ||
      typeof dependencies.storageKey!=='string' ||
      !dependencies.storageKey){
    throw new TypeError('Stats controller requires valid rendering and storage services');
  }
}

export function createStatsController(dependencies){
  validate(dependencies);
  const {
    model,calendarHistoryModel,settingsModel,view,getAppState,getStorage,getGoalStore,
    documentRef,el,icon,HABIT_CATEGORIES,todayDate,rerender,recordDiagnostic,
    getWeekStart,getWeekdayLabels,isScheduledOn,isCompletedOnDate,getActivityRecordForDate,isRestDay,
    expectedForWeek,countDoneInRange,sanitizeCategory,computeBestDayOfWeek,
    computeForgivingSummary,computeMostConsistent,completedInMonth,daysInMonth,
    expectedForMonth,formatDate,formatForgivingUnits,formatLocalDate,getTrackingProgress,
    isSameDay,makeAvatar,openCalendar,openHabitForm,pctFor,statusFor,filterTodayHabits,
    storageKey
  }=dependencies;

  const analyticsCache=new Map();
  const analyticsRevisionPrefixes=Object.freeze([
    'ht:meta:v1','ht:a:','ht:g:','ht:d:'
  ]);
  function cacheAnalytics(name,active,dates,compute,extra=''){
    const storage=getStorage();
    const revision=storage&&typeof storage.revisionForPrefixes==='function'
      ?storage.revisionForPrefixes(analyticsRevisionPrefixes)
      :(storage&&Number.isSafeInteger(storage.revision)?storage.revision:null);
    if(revision===null) return compute();
    const ids=(Array.isArray(active)?active:[])
      .map(habit=>habit&&habit.id?String(habit.id):'')
      .sort().join(',');
    const dateTokens=(Array.isArray(dates)?dates:[])
      .map(date=>date instanceof Date?formatLocalDate(date):String(date));
    const key=[revision,name,ids,...dateTokens,extra].join('|');
    if(analyticsCache.has(key)){
      const cached=analyticsCache.get(key);
      analyticsCache.delete(key);
      analyticsCache.set(key,cached);
      return cached;
    }
    const value=compute();
    analyticsCache.set(key,value);
    while(analyticsCache.size>48) analyticsCache.delete(analyticsCache.keys().next().value);
    return value;
  }

  function computeCachedForgivingSummary(active,today){
    return cacheAnalytics('forgiving-summary',active,[today],()=>
      computeForgivingSummary(active,today)
    );
  }

  function computeHistoryHighlights(active,today){
    const result=cacheAnalytics('history-highlights',active,[today],()=>
      model.computeHistoryHighlights(active,today,{
        isScheduledOn,isCompletedOnDate,countDoneInRange,isExcusedDay:isRestDay
      })
    );
    const bestDay=result.bestDayOfWeek
      ?{...result.bestDayOfWeek,day:getWeekdayLabels(0,'long')[result.bestDayOfWeek.dayIndex]}
      :null;
    return {bestDayOfWeek:bestDay,mostConsistent:result.mostConsistent};
  }

  const controllerState=createStatsControllerState();
  const viewState={
    get statsTab(){return controllerState.statsTab;},
    set statsTab(value){controllerState.statsTab=value;},
    get statsPreferences(){return statsPreferences;},
    get heatmapState(){return controllerState.heatmapState;},
    set heatmapState(value){controllerState.heatmapState=value;},
    get categoryInsightsState(){return controllerState.categoryInsightsState;},
    set categoryInsightsState(value){controllerState.categoryInsightsState=value;},
    get weekReviewOffset(){return controllerState.weekReviewOffset;},
    set weekReviewOffset(value){controllerState.weekReviewOffset=value;},
    get yearHeatmapOffset(){return controllerState.yearHeatmapOffset;},
    set yearHeatmapOffset(value){controllerState.yearHeatmapOffset=value;},
    get consistencyFilter(){return controllerState.consistencyFilter;},
    set consistencyFilter(value){controllerState.consistencyFilter=value;},
    get sreFilters(){return controllerState.sreFilters;},
    set sreFilters(value){controllerState.sreFilters=value;},
    get statsHabitFilter(){return controllerState.statsHabitFilter;},
    set statsHabitFilter(value){controllerState.statsHabitFilter=value;}
  };

  let disposed=false;
  let statsPreferences=settingsModel.defaultStatsPreferences();

  function ensureActive(){
    return !disposed;
  }

  function getPreferences(){
    return settingsModel.sanitizeStatsPreferences(statsPreferences);
  }

  function setPreferences(value){
    if(!ensureActive()) return false;
    statsPreferences=settingsModel.sanitizeStatsPreferences(value);
    return getPreferences();
  }

  function resetPreferences(){
    if(!ensureActive()) return false;
    statsPreferences=settingsModel.defaultStatsPreferences();
    return getPreferences();
  }

  function loadPreferences(){
    if(!ensureActive()) return false;
    try{
      const storage=getStorage();
      if(!storage || typeof storage.getItem!=='function'){
        throw new TypeError('Stats preference storage is unavailable');
      }
      const parsed=JSON.parse(storage.getItem(storageKey) || '{}');
      statsPreferences=settingsModel.sanitizeStatsPreferences(parsed);
    }catch{
      recordDiagnostic('app-preferences-read-failed');
      statsPreferences=settingsModel.defaultStatsPreferences();
    }
    return getPreferences();
  }

  async function loadPreferencesAsync(){
    if(!ensureActive()) return false;
    try{
      const storage=getStorage();
      if(!storage) throw new TypeError('Stats preference storage is unavailable');
      const raw=typeof storage.getItemAsync==='function'
        ?await storage.getItemAsync(storageKey):storage.getItem(storageKey);
      if(!ensureActive()) return false;
      statsPreferences=settingsModel.sanitizeStatsPreferences(JSON.parse(raw || '{}'));
    }catch(error){
      if(!ensureActive()) return false;
      if(error && error.code==='VAULT_CORRUPT') throw error;
      recordDiagnostic('app-preferences-read-failed');
      statsPreferences=settingsModel.defaultStatsPreferences();
    }
    return getPreferences();
  }

  function savePreferences(){
    if(!ensureActive()) return false;
    try{
      const storage=getStorage();
      if(!storage || typeof storage.setItem!=='function'){
        throw new TypeError('Stats preference storage is unavailable');
      }
      storage.setItem(storageKey,JSON.stringify(getPreferences()));
      return true;
    }catch{
      recordDiagnostic('app-preferences-write-failed');
      return false;
    }
  }

  function resetViewState(){
    if(!ensureActive()) return false;
    controllerState.statsTab='overview';
    controllerState.heatmapState={y:0,m:0};
    controllerState.categoryInsightsState={y:0,m:0,direction:'build'};
    controllerState.weekReviewOffset=0;
    controllerState.yearHeatmapOffset=0;
    controllerState.sreFilters=null;
    controllerState.statsHabitFilter={direction:'all',category:'all',weekday:null};
    return true;
  }

  function requireGoalStore(){
    const store=getGoalStore();
    if(!store || typeof store.listForHabit!=='function'){
      throw new TypeError('Stats controller goal history store is unavailable');
    }
    return store;
  }

  function computeConsistencyPulse(active,today){
    return cacheAnalytics('consistency-pulse',active,[today],()=>{

    const buildHabits=active.filter(h=>(h.goalDirection||'build')==='build'&&!h.paused);
    const end=new Date(today.getFullYear(),today.getMonth(),today.getDate());
    end.setDate(end.getDate()-1);
    const start=new Date(end);start.setDate(start.getDate()-29);
    const previousEnd=new Date(start);previousEnd.setDate(previousEnd.getDate()-1);
    const previousStart=new Date(previousEnd);previousStart.setDate(previousStart.getDate()-29);
    const summarize=(from,to)=>{
      const values={scheduled:0,excused:0,earned:0,tolerated:0,restDays:0};
      for(const habit of buildHabits){
        for(let date=new Date(from);date<=to;date.setDate(date.getDate()+1)){
          if(!isScheduledOn(habit,date)) continue;
          values.scheduled++;
          if(isRestDay(habit,date)){values.excused++;values.restDays++;continue;}
          const record=getActivityRecordForDate(habit,date);
          let credit=getActivityCredit(record,habit.trackingType,habit.targetValue);
          if(!record && ['quantitative','timer'].includes(habit.trackingType)){
            const progress=getTrackingProgress(habit,date);
            credit=progress&&Number.isFinite(progress.ratio)?Math.max(0,Math.min(1,progress.ratio)):0;
          }else if(!record && isCompletedOnDate(habit,date)) credit=1;
          values.earned+=credit;
        }
      }
      return HabitForgivingAnalytics.summarizeConsistencyWindow(values);
    };
    const current=summarize(start,end),previous=summarize(previousStart,previousEnd);
    const comparison=HabitForgivingAnalytics.compareRollingWindows(
      {scheduled:current.scheduled,excused:current.excused,earned:current.earned},
      {scheduled:previous.scheduled,excused:previous.excused,earned:previous.earned}
    );
    let graceBufferUsed=0;
    try{
      const forgiveness=computeCachedForgivingSummary(buildHabits,today);
      graceBufferUsed=forgiveness&&forgiveness.last30Days
        ?Math.max(0,Number(forgiveness.last30Days.tolerated)||0):0;
    }catch{}
    return Object.freeze({...comparison,graceBufferUsed,windowStart:formatLocalDate(start),
      windowEnd:formatLocalDate(end),previousStart:formatLocalDate(previousStart),
      previousEnd:formatLocalDate(previousEnd),habitCount:buildHabits.length});
  
    });
  }

  function computeYearActivity(active,year,today){
    return cacheAnalytics('year-activity',active,[today],()=>{
      const summary=calendarHistoryModel.summarizeHistoryRange(
        active,new Date(year,0,1),new Date(year,11,31),today,
        {isScheduledOn,isCompletedOnDate,isExcusedDay:isRestDay},
        {excludeFuture:true,levelThresholds:HISTORY_LEVEL_THRESHOLDS}
      );
      return {year,...summary};
    },String(year));
  }

  function computeRhythmPatterns(active,today){
    return cacheAnalytics('rhythm-patterns',active,[today],()=>{

    const buildHabits=active.filter(h=>(h.goalDirection||'build')==='build'&&!h.paused);
    const start=getWeekStart(today);
    start.setDate(start.getDate()-77);
    const end=new Date(start);
    end.setDate(end.getDate()+83);
    const cutoff=new Date(today.getFullYear(),today.getMonth(),today.getDate());
    cutoff.setDate(cutoff.getDate()-1);
    const summary=calendarHistoryModel.summarizeRhythmRange(
      buildHabits,start,end,cutoff,{
        isScheduledOn,
        isExcusedDay:isRestDay,
        getActivityRecordForDate,
        getActivityCredit:(record,trackingType,targetValue)=>
          getActivityCredit(record,trackingType,targetValue)
      }
    );
    const patterns=HabitForgivingAnalytics.computePatternSummary(
      summary.opportunities,{minimumSampleSize:8}
    );
    return Object.freeze({
      ...summary,
      patterns,
      windowStart:formatLocalDate(start),
      windowEnd:formatLocalDate(end),
      habitCount:buildHabits.length,
      minimumSampleSize:patterns.minimumSampleSize
    });
  
    });
  }

  function computeHabitHealth(active,today){
    return cacheAnalytics('habit-health',active,[today],()=>{

    const buildHabits=active.filter(h=>(h.goalDirection||'build')==='build'&&!h.paused);
    const end=new Date(today.getFullYear(),today.getMonth(),today.getDate());
    end.setDate(end.getDate()-1);
    const start=new Date(end);
    start.setDate(start.getDate()-29);
    const habits=buildHabits.map(habit=>{
      const values={scheduled:0,excused:0,earned:0};
      const opportunities=[];
      for(let date=new Date(start);date<=end;date.setDate(date.getDate()+1)){
        if(!isScheduledOn(habit,date)) continue;
        values.scheduled++;
        if(isRestDay(habit,date)){
          values.excused++;
          continue;
        }
        const record=getActivityRecordForDate(habit,date);
        const credit=getActivityCredit(record,habit.trackingType,habit.targetValue);
        values.earned+=credit;
        const status=record&&record.status==='skipped'?'missed':
          credit>=1?'completed':credit>0?'partial':'missed';
        opportunities.push({date:formatLocalDate(date),status});
      }
      const health=HabitForgivingAnalytics.classifyHabitHealth(values,5);
      const bounceBack=HabitForgivingAnalytics.computeBounceBackRate(opportunities);
      const action=health.tier==='thriving'?'Keep the current rhythm':
        health.tier==='building'?'Protect the next scheduled opportunity':
          health.tier==='drifting'?'Consider a smaller goal or a different cue or time':
            'Keep recording to build a useful baseline';
      return Object.freeze({
        habitId:habit.id,
        name:habit.name||'Habit',
        category:sanitizeCategory(habit.category),
        health,
        bounceBack,
        action
      });
    });
    const tierOrder={thriving:0,building:1,drifting:2,'insufficient-data':3};
    habits.sort((a,b)=>(tierOrder[a.health.tier]??4)-(tierOrder[b.health.tier]??4)||
      a.name.localeCompare(b.name));
    const tiers={thriving:0,building:0,drifting:0,'insufficient-data':0};
    let recovered=0,opportunitiesWithFollowUp=0,pending=0;
    for(const item of habits){
      tiers[item.health.tier]=(tiers[item.health.tier]||0)+1;
      recovered+=item.bounceBack.recovered;
      opportunitiesWithFollowUp+=item.bounceBack.opportunitiesWithFollowUp;
      pending+=item.bounceBack.pending;
    }
    return Object.freeze({
      habits:Object.freeze(habits),
      tiers:Object.freeze(tiers),
      bounceBack:Object.freeze({
        recovered,opportunitiesWithFollowUp,pending,
        rate:opportunitiesWithFollowUp
          ?Math.round(recovered/opportunitiesWithFollowUp*100):null
      }),
      windowStart:formatLocalDate(start),
      windowEnd:formatLocalDate(end),
      habitCount:habits.length,
      minimumEligible:5
    });
  
    });
  }

  function computeHabitAdjustmentSuggestions(active,reviewStart){
    return cacheAnalytics('habit-adjustments',active,[reviewStart],()=>model.computeHabitAdjustmentSuggestions(
      active,reviewStart,{
        isScheduledOn,isRestDay,isCompletedOnDate,getWeekdayLabels:()=>getWeekdayLabels(0,'short')
      }
    ));
  }

  function computeWeekReview(active,weekStart,today){
    return cacheAnalytics('week-review',active,[weekStart,today],()=>model.computeWeekReview(
      active,weekStart,today,{
        isScheduledOn,expectedForWeek,countDoneInRange,isCompletedOnDate,
        sanitizeCategory,getWeekStart,isExcusedDay:isRestDay
      }
    ));
  }

  function getReducePeriodStart(date,period){
    const state=getAppState();
    return model.getReducePeriodStart(date,period,state.weekStart);
  }

  function getReduceUsage(habit,date){
    if(!habit || typeof habit!=='object' || typeof habit.id!=='string' || !habit.id){
      throw new TypeError('Reduce usage requires a valid habit');
    }
    const state=getAppState();
    const store=requireGoalStore();
    return model.summarizeReduceUsage(
      habit,date,store.listForHabit(habit.id),state.weekStart
    );
  }

  async function getReduceUsageAsync(habit,date){
    if(!habit || typeof habit!=='object' || typeof habit.id!=='string' || !habit.id){
      throw new TypeError('Reduce usage requires a valid habit');
    }
    const state=getAppState();
    const store=requireGoalStore();
    const events=typeof store.listForHabitAsync==='function'
      ?await store.listForHabitAsync(habit.id)
      :store.listForHabit(habit.id);
    return model.summarizeReduceUsage(habit,date,events,state.weekStart);
  }

  function getHabitConsistencyTrend(habit,today,options){
    if(!ensureActive()) return false;
    if(!habit || typeof habit!=='object' || typeof habit.id!=='string' || !habit.id){
      throw new TypeError('Consistency trends require a valid habit');
    }
    return cacheAnalytics('habit-consistency-trend',[habit],[today],()=>model.computeHabitConsistencyTrend(
      habit,today,{getWeekStart,expectedForWeek,isScheduledOn,isRestDay,isCompletedOnDate},options
    ),JSON.stringify(options||{}));
  }

  function getSreReliabilityMetrics(habit,today,options){
    if(!habit || typeof habit!=='object' || typeof habit.id!=='string' || !habit.id){
      throw new TypeError('Reliability metrics require a valid habit');
    }
    const state=getAppState();
    const direction=habit && habit.goalDirection ? habit.goalDirection : 'build';
    const context={
      weekStart:state.weekStart,
      isScheduledOn,
      isRestDay,
      isCompletedOnDate,
      expectedForWeek,
      getWeekStart
    };
    if(options && Number.isInteger(options.windowDays)){
      context.windowDays=options.windowDays;
    }
    if(direction==='break' || direction==='reduce'){
      context.events=requireGoalStore().listForHabit(habit.id);
    }
    return cacheAnalytics('habit-reliability',[habit],[today],()=>
      model.computeReliabilityMetrics(habit,today,context),
      JSON.stringify({direction,weekStart:state.weekStart,options:options||{}})
    );
  }

  async function getSreReliabilityMetricsAsync(habit,today,options){
    if(!habit || typeof habit!=='object' || typeof habit.id!=='string' || !habit.id){
      throw new TypeError('Reliability metrics require a valid habit');
    }
    const state=getAppState();
    const direction=habit.goalDirection || 'build';
    const context={
      weekStart:state.weekStart,
      isScheduledOn,
      isRestDay,
      isCompletedOnDate,
      expectedForWeek,
      getWeekStart
    };
    if(options && Number.isInteger(options.windowDays)) context.windowDays=options.windowDays;
    if(direction==='break' || direction==='reduce'){
      if(options && Array.isArray(options.events)){
        context.events=options.events;
      }else{
        const store=requireGoalStore();
        context.events=typeof store.listForHabitAsync==='function'
          ?await store.listForHabitAsync(habit.id)
          :store.listForHabit(habit.id);
      }
    }
    if(!ensureActive()) throw new Error('Stats controller is no longer active');
    return model.computeReliabilityMetrics(habit,today,context);
  }

  function renderSreReliabilityOverview(mount,habits,today){
    if(!ensureActive()) return false;
    const getGoalEventsForHabit=habitId=>{
      try{
        return requireGoalStore().listForHabit(habitId);
      }catch{
        return [];
      }
    };
    const getGoalEventsForHabitAsync=async habitId=>{
      try{
        const store=requireGoalStore();
        const events=typeof store.listForHabitAsync==='function'
          ?await store.listForHabitAsync(habitId)
          :store.listForHabit(habitId);
        if(!ensureActive()) throw new Error('Stats controller is no longer active');
        return events;
      }catch{
        throw new Error('Could not load goal history');
      }
    };
    return view.renderSreReliabilityOverview(mount,habits,today,{
      el,
      document:documentRef,
      getSreReliabilityMetrics,
      getSreReliabilityMetricsAsync,
      getHabitConsistencyTrend,
      computeStreaks:dependencies.computeStreaks,
      sanitizeCategory,
      viewState,
      isScheduledOn,
      isRestDay,
      isCompletedOnDate,
      getGoalEventsForHabit,
      getGoalEventsForHabitAsync,
      formatLocalDate,
      formatDate,
      computeForgivingSummary:computeCachedForgivingSummary,
      openCalendar
    });
  }

  function render(mount){
    if(!ensureActive()) return false;
    if(!mount || typeof mount.appendChild!=='function'){
      throw new TypeError('Stats controller requires a view mount');
    }
    const state=getAppState();
    if(!state || !Array.isArray(state.habits)){
      throw new TypeError('Stats controller application state is unavailable');
    }
    return view.renderStatsView(mount,{
      CalendarHistoryModel:calendarHistoryModel,
      StatsModel:model,
      computeStreaks:dependencies.computeStreaks,
      statsDisclosureKeys:settingsModel.STATS_DISCLOSURE_KEYS,
      state,
      document:documentRef,
      el,
      icon,
      HABIT_CATEGORIES,
      todayDate,
      rerender,
      viewState,
      computeBestDayOfWeek,
      computeForgivingSummary:computeCachedForgivingSummary,
      computeHistoryHighlights,
      computeConsistencyPulse,
      computeRhythmPatterns,
      computeHabitHealth,
      computeMostConsistent,
      computeWeekReview,
      computeHabitAdjustmentSuggestions,
      computeYearActivity,
      completedInMonth,
      daysInMonth,
      expectedForMonth,
      filterTodayHabits,
      formatDate,
      formatForgivingUnits,
      formatLocalDate,
      getTrackingProgress,
      getWeekStart,
      getWeekdayLabels,
      isCompletedOnDate,
      isRestDay,
      isSameDay,
      isScheduledOn,
      makeAvatar,
      openCalendar,
      openHabitForm,
      toggleHabitDay:typeof dependencies.toggleHabitDay === 'function'
        ? dependencies.toggleHabitDay : () => false,
      openTrackingEntry:typeof dependencies.openTrackingEntry === 'function'
        ? dependencies.openTrackingEntry : () => false,
      pctFor,
      renderSreReliabilityOverview,
      sanitizeCategory,
      saveStatsPreferences:savePreferences,
      statusFor
    });
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    return true;
  }

  return Object.freeze({
    render,
    loadPreferences,
    loadPreferencesAsync,
    savePreferences,
    getPreferences,
    setPreferences,
    resetPreferences,
    resetViewState,
    computeYearActivity,
    computeRhythmPatterns,
    computeHabitHealth,
    computeWeekReview,
    computeHabitAdjustmentSuggestions,
    getReducePeriodStart,
    getReduceUsage,
    getReduceUsageAsync,
    getSreReliabilityMetrics,
    getSreReliabilityMetricsAsync,
    getHabitConsistencyTrend,
    renderSreReliabilityOverview,
    dispose,
    get isDisposed(){return disposed;},
    get viewState(){return viewState;}
  });
}
