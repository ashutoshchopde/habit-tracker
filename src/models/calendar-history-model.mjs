'use strict';



function normalizeMonth(year,month,offset){
  if (!Number.isInteger(year) || !Number.isInteger(month) ||
      (offset !== undefined && !Number.isInteger(offset))){
    throw new TypeError('Month navigation requires integer year, month, and offset values');
  }
  const normalized = new Date(year,month + (Number.isInteger(offset) ? offset : 0),1);
  if (!Number.isFinite(normalized.getTime())) throw new RangeError('Month is outside the supported date range');
  return {year:normalized.getFullYear(),month:normalized.getMonth()};
}

function buildMonthGrid(year,month,weekStart){
  const normalized = normalizeMonth(year,month,0);
  const firstDayOfWeek = Number.isInteger(weekStart) ? weekStart : 1;
  if (firstDayOfWeek < 0 || firstDayOfWeek > 6){
    throw new RangeError('Week start must be a weekday between 0 and 6');
  }
  const firstDate = new Date(normalized.year,normalized.month,1);
  const leadingEmptyCells = (firstDate.getDay() - firstDayOfWeek + 7) % 7;
  const daysInMonth = new Date(normalized.year,normalized.month + 1,0).getDate();
  const days = Array.from({length:daysInMonth},(_,index) => {
    const day = index + 1;
    return {day,date:new Date(normalized.year,normalized.month,day)};
  });
  return {
    year:normalized.year,
    month:normalized.month,
    leadingEmptyCells,
    daysInMonth,
    days
  };
}

function localDate(value,label){
  const date = value && typeof value.getTime === 'function'
    ? new Date(value.getTime())
    : new Date(value);
  if (!Number.isFinite(date.getTime())){
    throw new TypeError((label || 'Date') + ' must be a valid date');
  }
  date.setHours(0,0,0,0);
  return date;
}

function summarizeHistoryRange(habits,startDate,endDate,today,selectors,options){
  if (!selectors || typeof selectors.isScheduledOn !== 'function' ||
      typeof selectors.isCompletedOnDate !== 'function'){
    throw new TypeError('History summary requires scheduling and completion selectors');
  }
  const start = localDate(startDate,'Start date');
  const end = localDate(endDate,'End date');
  const cutoff = localDate(today,'Today');
  if (start > end) throw new RangeError('History range start must not be after its end');
  const utcDayNumber=date=>{
    const utcDate=new Date(0);
    utcDate.setUTCHours(0,0,0,0);
    utcDate.setUTCFullYear(date.getFullYear(),date.getMonth(),date.getDate());
    return Math.floor(utcDate.getTime()/86400000);
  };
  const rangeDays=utcDayNumber(end)-utcDayNumber(start)+1;
  if(rangeDays>3660) throw new RangeError('History range cannot exceed 3,660 days');

  const settings = options && typeof options === 'object' ? options : {};
  const thresholds = Array.isArray(settings.levelThresholds)
    ? settings.levelThresholds.slice()
    : [1,0.75,0.5];
  if (thresholds.length !== 3 || thresholds.some(value =>
    !Number.isFinite(value) || value < 0 || value > 1) ||
    thresholds[0] < thresholds[1] || thresholds[1] < thresholds[2]){
    throw new RangeError('History level thresholds must be three descending values between zero and one');
  }

  const isExcusedDay = typeof selectors.isExcusedDay==='function'
    ? selectors.isExcusedDay
    : typeof selectors.isRestDay==='function'
      ? selectors.isRestDay
      : typeof selectors.isVacationDay==='function'
        ? selectors.isVacationDay
        : () => false;
  const list = Array.isArray(habits) ? habits : [];
  const days = [];
  let totalScheduled = 0;
  let totalDone = 0;
  let activeDays = 0;
  const cursor = new Date(start);

  while (cursor <= end){
    const date = new Date(cursor);
    const future = date > cutoff;
    let scheduled = 0;
    let done = 0;
    if (!(future && settings.excludeFuture)){
      for (const habit of list){
        if (!selectors.isScheduledOn(habit,date)) continue;
        if (isExcusedDay(habit,date)) continue;
        scheduled++;
        if (selectors.isCompletedOnDate(habit,date)) done++;
      }
    }
    const rate = scheduled ? done / scheduled : 0;
    let level = 0;
    if (scheduled > 0 && done > 0){
      level = rate >= thresholds[0] ? 4
        : rate >= thresholds[1] ? 3
          : rate >= thresholds[2] ? 2 : 1;
    }
    totalScheduled += scheduled;
    totalDone += done;
    if (done > 0) activeDays++;
    days.push({date,scheduled,done,rate,level,future});
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    days,
    totalScheduled,
    totalDone,
    activeDays,
    completionRate:totalScheduled ? Math.round(totalDone / totalScheduled * 100) : 0
  };
}


function localDateKey(date){
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
    String(date.getDate()).padStart(2,'0');
}

function summarizeRhythmRange(habits,startDate,endDate,today,selectors){
  if(!selectors || typeof selectors.isScheduledOn!=='function' ||
      typeof selectors.getActivityRecordForDate!=='function' ||
      typeof selectors.getActivityCredit!=='function'){
    throw new TypeError('Rhythm summary requires scheduling and activity selectors');
  }
  const start=localDate(startDate,'Start date');
  const end=localDate(endDate,'End date');
  const cutoff=localDate(today,'Today');
  if(start>end) throw new RangeError('Rhythm range start must not be after its end');
  const utcDayNumber=date=>{
    const value=new Date(0);
    value.setUTCHours(0,0,0,0);
    value.setUTCFullYear(date.getFullYear(),date.getMonth(),date.getDate());
    return Math.floor(value.getTime()/86400000);
  };
  const count=utcDayNumber(end)-utcDayNumber(start)+1;
  if(count>84) throw new RangeError('Rhythm range cannot exceed 84 days');
  const isExcusedDay=typeof selectors.isExcusedDay==='function'
    ?selectors.isExcusedDay
    :typeof selectors.isRestDay==='function'?selectors.isRestDay:()=>false;
  const list=Array.isArray(habits)?habits:[];
  const days=[];
  const opportunities=[];
  const cursor=new Date(start);
  let totalScheduled=0,totalEligible=0,totalExcused=0,totalEarned=0;
  while(cursor<=end){
    const date=new Date(cursor);
    const dateKey=localDateKey(date);
    const future=date>cutoff;
    let scheduled=0,eligible=0,excused=0,earned=0,skipped=0,missed=0,full=0,partial=0;\n    const entries=[];
    if(!future){
      for(const habit of list){
        if(!selectors.isScheduledOn(habit,date)) continue;
        scheduled++;
        if(isExcusedDay(habit,date)){\n          excused++;\n          entries.push(Object.freeze({habitId:habit.id,habitName:habit.name||'Habit',status:'excused',credit:0,timeWindow:habit.timeOfDay||'anytime'}));\n          continue;\n        }
        eligible++;
        const record=selectors.getActivityRecordForDate(habit,date);
        const rawCredit=selectors.getActivityCredit(record,habit.trackingType,habit.targetValue);
        const credit=Number.isFinite(rawCredit)?Math.max(0,Math.min(1,rawCredit)):0;
        const status=record&&record.status==='skipped'?'skipped':
          credit>=1?'completed':credit>0?'partial':'missed';
        if(status==='skipped') skipped++;
        else if(status==='completed') full++;
        else if(status==='partial') partial++;
        else missed++;
        earned+=credit;
        const validWindow=new Set(['morning','afternoon','evening','anytime']);
        const preferred=validWindow.has(habit.timeOfDay)?habit.timeOfDay:'anytime';
        const actual=record&&validWindow.has(record.completedInSlot)?record.completedInSlot:null;
        const timeWindow=preferred==='anytime'?(actual||'anytime'):preferred;
        opportunities.push(Object.freeze({date:dateKey,status,credit,timeWindow,habitId:habit.id}));\n        entries.push(Object.freeze({habitId:habit.id,habitName:habit.name||'Habit',status,credit,timeWindow}));
      }
    }
    let status='future';
    if(!future){
      status=scheduled===0?'no-schedule':eligible===0?'excused':
        earned>=eligible?'full':earned>0?'partial':
          skipped===eligible?'skipped':'missed';
    }
    days.push(Object.freeze({
      date:new Date(date),dateKey,scheduled,eligible,excused,earned,
      skipped,missed,full,partial,future,status,entries:Object.freeze(entries)
    }));
    totalScheduled+=scheduled;totalEligible+=eligible;totalExcused+=excused;totalEarned+=earned;
    cursor.setDate(cursor.getDate()+1);
  }
  return Object.freeze({
    days:Object.freeze(days),
    opportunities:Object.freeze(opportunities),
    totalScheduled,totalEligible,totalExcused,
    totalEarned:Number(totalEarned.toFixed(4)),
    completionRate:totalEligible?Math.round(totalEarned/totalEligible*100):null
  });
}

function describeCalendarDay(options){
  const value = options && typeof options === 'object' ? options : {};
  const direction = value.goalDirection || '';
  const progress = value.trackedProgress && typeof value.trackedProgress === 'object'
    ? value.trackedProgress : null;
  const current = progress && Number.isFinite(progress.current) ? progress.current : 0;
  const goalEventCount = Number.isInteger(value.goalEventCount)
    ? Math.max(0,value.goalEventCount) : 0;
  const done = !!value.done;
  const restDay = !!value.restDay;
  const hasNote = !!value.hasNote;
  const scheduled = value.scheduled !== false;
  const future = !!value.future;
  const isToday = !!value.today;
  const selected = !!value.selected;
  const measured = value.trackingType === 'quantitative' || value.trackingType === 'timer';
  const classes = ['day'];
  const stateLabels = [];

  if (done) classes.push('done');
  if (direction === 'break' && goalEventCount) classes.push('lapse');
  if (direction === 'reduce' && goalEventCount) classes.push('measured');
  if (progress && current > 0 && !done) classes.push('partial');
  if (restDay) classes.push('rest-day');
  if (future) classes.push('future');
  if (!scheduled) classes.push('off');
  if (isToday) classes.push('today');
  if (hasNote) classes.push('has-note');
  if (selected) classes.push('sel');

  if (direction === 'break'){
    stateLabels.push(goalEventCount ? goalEventCount + ' occurrence(s)' : 'lapse-free day');
  } else if (direction === 'reduce'){
    stateLabels.push(goalEventCount ? goalEventCount + ' usage record(s)' : 'no usage logged');
  } else {
    stateLabels.push(restDay ? 'rest day' : progress && current > 0
      ? (progress.complete ? 'completed' : 'partial progress') +
        (value.progressDescription ? ', ' + value.progressDescription : '')
      : done ? 'completed' : 'not completed');
  }
  if (hasNote) stateLabels.push('has a note');
  if (!scheduled) stateLabels.push('not scheduled for this habit');
  if (future) stateLabels.push('future date');
  if (selected) stateLabels.push('selected');

  return {
    className:classes.join(' '),
    stateLabels,
    disabled:future || !scheduled,
    ariaCurrent:isToday ? 'date' : null,
    canToggleCompletion:!future && scheduled &&
      (!direction || direction === 'build') && !restDay && !measured
  };
}

export const CalendarHistoryModel = Object.freeze({
  normalizeMonth,
  buildMonthGrid,
  summarizeHistoryRange,
  summarizeRhythmRange,
  describeCalendarDay
});
