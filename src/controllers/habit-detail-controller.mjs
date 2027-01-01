'use strict';

const EPSILON=0.000001;

function validate(dependencies){
  if(!dependencies||typeof dependencies!=='object'||Array.isArray(dependencies)){
    throw new TypeError('Habit detail controller dependencies are required');
  }
  const functions=[
    'getHabits','getCalendarContext','getModalHost','getTrackingProgress',
    'formatTrackingAmount','formatLocalDate','captureModalFocusRestore',
    'showModal','hideModal','render','showToast','haptic','recordTrackedProgress',
    'isScheduledOn','isCompletedOnDate','isRestDay','loadMonth','saveMonth',
    'syncActivityCompletion','getBit','setBit','checkMilestone','fireConfetti',
    'recordDiagnostic'
  ];
  for(const name of functions){
    if(typeof dependencies[name]!=='function') throw new TypeError('Habit detail controller requires '+name);
  }
  if(!dependencies.todayModel||typeof dependencies.todayModel.planCompletionToggle!=='function'){
    throw new TypeError('Habit detail controller requires the Today model');
  }
  if(!dependencies.calendarView||typeof dependencies.calendarView.open!=='function'){
    throw new TypeError('Habit detail controller requires the calendar view');
  }
  if(!dependencies.view||typeof dependencies.view.renderTrackingEntry!=='function'||
    typeof dependencies.view.renderQuickBackfill!=='function'){
    throw new TypeError('Habit detail controller requires the tracking and backfill views');
  }
  if(!dependencies.storage||typeof dependencies.storage.getItem!=='function'||
    typeof dependencies.storage.setItem!=='function'||typeof dependencies.storage.flush!=='function'){
    throw new TypeError('Habit detail controller requires preference storage');
  }
  if(typeof dependencies.quickLogFavoritesKey!=='string'||!dependencies.quickLogFavoritesKey){
    throw new TypeError('Habit detail controller requires the quick-log preference key');
  }
  if(!Number.isInteger(dependencies.maxQuickLogFavorites)||dependencies.maxQuickLogFavorites<1){
    throw new TypeError('Habit detail controller requires a positive favorite limit');
  }
  if(typeof dependencies.el!=='function'||typeof dependencies.makeAvatar!=='function'||
    typeof dependencies.checkmarkSvg!=='function'||typeof dependencies.contrastTextColor!=='function'){
    throw new TypeError('Habit detail controller requires app view helpers');
  }
}

export function createHabitDetailController(dependencies){
  validate(dependencies);
  const {
    getHabits,getCalendarContext,todayModel,calendarView,view,storage,
    quickLogFavoritesKey,maxQuickLogFavorites,el,makeAvatar,checkmarkSvg,
    contrastTextColor,getModalHost,getTrackingProgress,formatTrackingAmount,
    formatLocalDate,captureModalFocusRestore,showModal,hideModal,render,showToast,
    haptic,recordTrackedProgress,isScheduledOn,isCompletedOnDate,isRestDay,
    loadMonth,saveMonth,syncActivityCompletion,getBit,setBit,checkMilestone,
    fireConfetti,recordDiagnostic,updateTodayCompletion
  }=dependencies;
  let disposed=false;
  let favoriteMutationQueue=Promise.resolve();

  function active(){return !disposed;}

  function enqueueFavoriteMutation(operation){
    const pending=favoriteMutationQueue.then(operation,operation);
    favoriteMutationQueue=pending.then(()=>undefined,()=>undefined);
    return pending;
  }

  function habits(){
    const current=getHabits();
    if(!Array.isArray(current)) throw new TypeError('Habit source must return an array');
    return current;
  }

  function findHabit(id){
    return habits().find(item=>item&&item.id===id)||null;
  }

  function quickLogFavoriteScopeKey(habitId,trackingType,unit){
    const scope=trackingType==='timer'?'timer-seconds':'quantity-'+String(unit||'units');
    return String(habitId)+'::'+scope;
  }

  function sanitizeQuickLogFavorites(value,habitList){
    const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    const list=Array.isArray(habitList)?habitList:[];
    const clean=Object.create(null);
    for(const habit of list){
      if(!habit||!['quantitative','timer'].includes(habit.trackingType)||typeof habit.id!=='string') continue;
      const key=quickLogFavoriteScopeKey(habit.id,habit.trackingType,habit.unit);
      const values=Object.prototype.hasOwnProperty.call(source,key)?source[key]:null;
      if(!Array.isArray(values)) continue;
      const maximum=habit.trackingType==='timer'?86400:1000000000;
      const selected=[];
      for(const value of values){
        if(!Number.isFinite(value)||value<=0||value>maximum) continue;
        if(selected.some(existing=>Math.abs(existing-value)<EPSILON)) continue;
        selected.push(value);
        if(selected.length>=maxQuickLogFavorites) break;
      }
      if(selected.length) clean[key]=selected;
    }
    return clean;
  }

  function readQuickLogFavorites(){
    if(!active()) return {};
    try{
      const raw=storage.getItem(quickLogFavoritesKey);
      const parsed=raw?JSON.parse(raw):{};
      return sanitizeQuickLogFavorites(parsed,habits());
    }catch(_error){
      recordDiagnostic('app-preferences-read-failed');
      return {};
    }
  }

  function getQuickLogFavorites(habitId,trackingType,unit){
    if(!active()) return [];
    const key=quickLogFavoriteScopeKey(habitId,trackingType,unit);
    const values=readQuickLogFavorites()[key];
    if(!Array.isArray(values)) return [];
    const maximum=trackingType==='timer'?86400:1000000000;
    return values.filter(value=>Number.isFinite(value)&&value>0&&value<=maximum)
      .slice(0,maxQuickLogFavorites);
  }

  async function persistQuickLogFavorites(map){
    if(!active()) return false;
    storage.setItem(quickLogFavoritesKey,JSON.stringify(map));
    await storage.flush();
    return true;
  }

  function addQuickLogFavorite(habitId,amount,trackingType,unit){
    return enqueueFavoriteMutation(async()=>{
      if(!active()) return 'disposed';
      const maximum=trackingType==='timer'?86400:1000000000;
      if(!Number.isFinite(amount)||amount<=0||amount>maximum) return 'invalid';
      const key=quickLogFavoriteScopeKey(habitId,trackingType,unit);
      const map=readQuickLogFavorites();
      const values=Array.isArray(map[key])?map[key]:[];
      if(values.some(value=>Math.abs(value-amount)<EPSILON)) return 'duplicate';
      if(values.length>=maxQuickLogFavorites) return 'limit';
      map[key]=[...values,amount];
      try{
        await persistQuickLogFavorites(map);
        return active()?'saved':'disposed';
      }catch(_error){
        return 'storage-error';
      }
    });
  }

  function removeQuickLogFavorite(habitId,amount,trackingType,unit){
    return enqueueFavoriteMutation(async()=>{
      if(!active()) return false;
      const key=quickLogFavoriteScopeKey(habitId,trackingType,unit);
      const map=readQuickLogFavorites();
      const values=Array.isArray(map[key])?map[key]:[];
      map[key]=values.filter(value=>Math.abs(value-amount)>=EPSILON);
      try{
        await persistQuickLogFavorites(map);
        return active();
      }catch(_error){
        return false;
      }
    });
  }

  function openTrackingEntry(habitId,date){
    if(!active()) return false;
    const habit=findHabit(habitId);
    if(!habit||!['quantitative','timer'].includes(habit.trackingType)) return false;
    const selectedDate=date&&typeof date.getTime==='function'
      ?new Date(date.getTime())
      :new Date(String(date)+'T00:00:00');
    if(!Number.isFinite(selectedDate.getTime())) return false;
    const dateString=formatLocalDate(selectedDate);
    const isTimer=habit.trackingType==='timer';
    const progress=getTrackingProgress(habit,selectedDate);
    captureModalFocusRestore();
    view.renderTrackingEntry(getModalHost(),{
      el,habit,progress,isTimer,
      favorites:getQuickLogFavorites(habitId,habit.trackingType,habit.unit),
      formatTrackingAmount,
      onCancel:()=>{if(active()) hideModal();},
      getFavorites:()=>getQuickLogFavorites(habitId,habit.trackingType,habit.unit),
      onRemoveFavorite:async amount=>{
        const removed=await removeQuickLogFavorite(habitId,amount,habit.trackingType,habit.unit);
        if(!removed&&active()) showToast('Favourite could not be removed. Check available storage.');
        return removed;
      },
      onSaveFavorite:async increment=>{
        const result=await addQuickLogFavorite(habitId,increment,habit.trackingType,habit.unit);
        if(!active()) return result;
        if(result==='saved') showToast('Quick-log favourite saved');
        else if(result==='duplicate') showToast('That quick-log favourite is already saved');
        else if(result==='limit') showToast('You can save up to '+maxQuickLogFavorites+' favourites per habit');
        else if(result==='storage-error') showToast('Favourite could not be saved. Check available storage.');
        else showToast('Enter a valid amount before saving it as a favourite');
        return result;
      },
      onInvalidFavoriteInput:()=>{if(active()) showToast('Enter a valid amount before saving it as a favourite');},
      onInvalidAmount:()=>{if(active()) showToast('Enter a value greater than zero');},
      onSubmit:increment=>saveIncrement(habitId,dateString,isTimer,increment)
    });
    showModal('#habit-progress-amount');
    return true;
  }

  function saveIncrement(habitId,dateString,isTimer,increment){
    if(!active()) return false;
    const maximum=isTimer?86400:1000000000;
    if(!Number.isFinite(increment)||increment<=0||increment>maximum){
      showToast(isTimer
        ? 'Enter a duration within the daily 24-hour limit.'
        : 'Enter a valid amount within the supported limit.');
      return false;
    }
    const saved=recordTrackedProgress(habitId,dateString,increment);
    if(!saved){
      showToast(isTimer
        ? 'Progress could not be saved. Check the daily 24-hour limit and available storage.'
        : 'Progress could not be saved. Check the value and available storage.');
      return false;
    }
    haptic(8);
    hideModal();
    render();
    showToast(saved.status==='completed'?'Daily target reached':'Progress recorded');
    return true;
  }

  function toggleDay(habitId,date,completionSlot){
    if(!active()) return false;
    const habit=findHabit(habitId);
    if(!habit) return false;
    const previousMask=loadMonth(habit.id,date.getFullYear(),date.getMonth());
    const plan=todayModel.planCompletionToggle(habit,date,{
      isScheduledOn,
      isRestDay,
      isCompletedOnDate,
      readMonthMask:()=>previousMask,
      setBit
    });
    if(!plan) return false;
    let monthSaved=false;
    try{
      saveMonth(habit.id,plan.year,plan.month,plan.nextMask);
      monthSaved=true;
      syncActivityCompletion(habit,date,plan.completed,completionSlot);
    }catch(_error){
      if(monthSaved){
        try{syncActivityCompletion(habit,date,!plan.completed,completionSlot);}catch{}
        try{saveMonth(habit.id,plan.year,plan.month,previousMask);}catch{}
      }
      recordDiagnostic('habit-completion-save-failed');
      showToast('Could not update completion. Your previous completion state was restored where possible.');
      return false;
    }
    haptic(12);

    if(plan.completed){
      checkMilestone(habit,date);
      const scheduled=habits().filter(item=>
        !item.archived&&isScheduledOn(item,date)&&!isRestDay(item,date)
      );
      const allDone=scheduled.length>0&&scheduled.every(item=>isCompletedOnDate(item,date));
      if(allDone) fireConfetti();
    }
    let patchedToday=false;
    if(typeof updateTodayCompletion==='function'){
      try{patchedToday=updateTodayCompletion(habitId,date,completionSlot)===true;}
      catch{patchedToday=false;}
    }
    if(!patchedToday) render();
    return true;
  }

  function toggleBackfillDay(habitId,date,expectedDone){
    if(!active()) return null;
    const habit=findHabit(habitId);
    if(!habit) return null;
    const target=date instanceof Date?new Date(date):new Date(date);
    if(!Number.isFinite(target.getTime())) return null;
    const mask=loadMonth(habit.id,target.getFullYear(),target.getMonth());
    const wasDone=getBit(mask,target.getDate()-1)===1;
    if(typeof expectedDone==='boolean'&&wasDone!==expectedDone) return null;
    const nextDone=!wasDone;
    let monthSaved=false;
    try{
      saveMonth(habit.id,target.getFullYear(),target.getMonth(),
        setBit(mask,target.getDate()-1,nextDone?1:0));
      monthSaved=true;
      syncActivityCompletion(habit,target,nextDone);
    }catch(_error){
      if(monthSaved){
        try{syncActivityCompletion(habit,target,wasDone);}catch{}
        try{saveMonth(habit.id,target.getFullYear(),target.getMonth(),mask);}catch{}
      }
      recordDiagnostic('habit-completion-save-failed');
      showToast('Could not update completion. Your previous completion state was restored where possible.');
      return null;
    }
    haptic(8);
    return nextDone;
  }

  function openQuickBackfill(activeHabits,yesterday){
    if(!active()) return false;
    const target=yesterday instanceof Date?new Date(yesterday):new Date(yesterday);
    if(!Number.isFinite(target.getTime())) return false;
    const source=Array.isArray(activeHabits)?activeHabits:habits();
    const rows=source.filter(habit=>isScheduledOn(habit,target)&&!isRestDay(habit,target))
      .map(habit=>{
        const tracked=['quantitative','timer'].includes(habit.trackingType);
        const progress=tracked?getTrackingProgress(habit,target):null;
        const detail=!tracked?'':habit.trackingType==='timer'
          ? formatTrackingAmount(progress.current,'timer')+' / '+
            formatTrackingAmount(progress.target,'timer')+' min'
          : formatTrackingAmount(progress.current,'quantitative')+' / '+
            formatTrackingAmount(progress.target,'quantitative')+' '+habit.unit;
        return {habit,tracked,detail,done:!tracked&&isCompletedOnDate(habit,target)};
      });
    captureModalFocusRestore();
    view.renderQuickBackfill(getModalHost(),{
      el,rows,
      makeAvatar,
      checkmarkSvg,
      contrastTextColor,
      onCancel:()=>{if(active()){hideModal();render();}},
      onToggle:(id,done)=>toggleBackfillDay(id,target,done),
      onOpenTracking:id=>openTrackingEntry(id,target)
    });
    showModal();
    return true;
  }

  function openCalendar(habitId,initialDate){
    if(!active()) return false;
    return calendarView.open(habitId,getCalendarContext(),initialDate);
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    return true;
  }

  return Object.freeze({
    openCalendar,
    openTrackingEntry,
    openQuickBackfill,
    toggleDay,
    toggleBackfillDay,
    readQuickLogFavorites,
    quickLogFavoriteScopeKey,
    sanitizeQuickLogFavorites,
    getQuickLogFavorites,
    addQuickLogFavorite,
    removeQuickLogFavorite,
    dispose,
    get isDisposed(){return disposed;}
  });
}

