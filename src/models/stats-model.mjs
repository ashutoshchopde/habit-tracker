import { toLocalDateKey } from '../utils/date-key.mjs';

  const DAY_MS = 86400000;

  function cloneLocalDate(value,label){
    const date = value && typeof value.getTime === 'function'
      ? new Date(value.getTime()) : new Date(value);
    if (!Number.isFinite(date.getTime())){
      throw new TypeError((label || 'Date') + ' must be valid');
    }
    date.setHours(0,0,0,0);
    return date;
  }

  function formatLocalDate(date){
    return toLocalDateKey(cloneLocalDate(date));
  }

  function daysBetweenDateKeys(start,end){
    if (!isValidCalendarDateKey(start) || !isValidCalendarDateKey(end)) return 0;
    const from = Date.parse(start + 'T00:00:00Z');
    const to = Date.parse(end + 'T00:00:00Z');
    if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
    return Math.max(0,Math.floor((to-from)/DAY_MS));
  }

  function isValidCalendarDateKey(value){
    if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date=new Date(value+'T00:00:00');
    if(!Number.isFinite(date.getTime())) return false;
    return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+
      String(date.getDate()).padStart(2,'0')===value;
  }

  function requireSelectors(selectors,names,message){
    if (!selectors || names.some(name=>typeof selectors[name] !== 'function')){
      throw new TypeError(message);
    }
  }

  function getExcusedDaySelector(selectors){
    if(typeof selectors.isExcusedDay==='function') return selectors.isExcusedDay;
    if(typeof selectors.isRestDay==='function') return selectors.isRestDay;
    if(typeof selectors.isVacationDay==='function') return selectors.isVacationDay;
    return ()=>false;
  }


  function computeWeeklyStreaks(habit,today,selectors){
    requireSelectors(selectors,['getWeekStart','expectedForWeek','countDoneInRange'],
      'Weekly streaks require week, expected-count and completion-count selectors');
    if(!habit || typeof habit!=='object' || !isValidCalendarDateKey(habit.startDate) || habit.paused){
      return {current:0,best:0};
    }
    const currentDate=cloneLocalDate(today,'Today');
    const habitStart=new Date(habit.startDate+'T00:00:00');
    const weekStart=cloneLocalDate(selectors.getWeekStart(currentDate),'Current week start');
    const firstWeekStart=cloneLocalDate(selectors.getWeekStart(habitStart),'First habit week start');
    const expectedFor=(start)=>{
      const value=selectors.expectedForWeek(habit,start);
      return Number.isFinite(value)?Math.max(0,value):0;
    };
    const completedFor=(start,end)=>{
      // A weekly target in the habit's first calendar week must not be
      // satisfied by activity recorded before the habit actually began.
      const eligibleStart=start < habitStart ? new Date(habitStart) : new Date(start);
      if(end < eligibleStart) return 0;
      const value=selectors.countDoneInRange(habit,eligibleStart,end);
      return Number.isFinite(value)?Math.max(0,value):0;
    };
    let current=0;
    const currentTarget=expectedFor(weekStart);
    if(currentTarget>0 && completedFor(weekStart,currentDate)>=currentTarget) current++;

    const previous=new Date(weekStart);
    previous.setDate(previous.getDate()-7);
    while(previous>=firstWeekStart){
      const target=expectedFor(previous);
      if(target>0){
        const end=new Date(previous);
        end.setDate(end.getDate()+6);
        if(completedFor(previous,end)>=target) current++;
        else break;
      }
      previous.setDate(previous.getDate()-7);
    }

    let best=current;
    let run=0;
    const cursor=new Date(firstWeekStart);
    while(cursor<=weekStart){
      const target=expectedFor(cursor);
      if(target>0){
        const isCurrent=cursor.getTime()===weekStart.getTime();
        const end=isCurrent?currentDate:new Date(cursor);
        if(!isCurrent) end.setDate(end.getDate()+6);
        if(completedFor(cursor,end)>=target){
          run++;
          best=Math.max(best,run);
        }else if(!isCurrent){
          run=0;
        }
      }
      cursor.setDate(cursor.getDate()+7);
    }
    return {current,best};
  }

  function computeWeekReview(active,weekStart,today,selectors){
    requireSelectors(selectors,[
      'isScheduledOn','expectedForWeek','countDoneInRange',
      'isCompletedOnDate','sanitizeCategory','getWeekStart'
    ],'Weekly review requires schedule, completion, expected-count, and category selectors');
    const start = cloneLocalDate(weekStart,'Week start');
    const currentDate = cloneLocalDate(today,'Today');
    const end = new Date(start);
    end.setDate(end.getDate()+6);
    const cutoff = currentDate < end ? new Date(currentDate) : new Date(end);
    const dayEntries=[];
    const dayCursor=new Date(start);
    while(dayCursor<=cutoff){
      dayEntries.push({date:new Date(dayCursor),key:formatLocalDate(dayCursor)});
      dayCursor.setDate(dayCursor.getDate()+1);
    }
    let totalExpected = 0;
    let totalCompleted = 0;
    const dayKeys = new Set();
    const habits = [];
    const isExcusedDay = getExcusedDaySelector(selectors);

    for (const habit of (Array.isArray(active) ? active : [])){
      const perDaySchedule = ['daily','weekdays','weekend','specific_days'].includes(habit.type);
      let expected = 0;
      let completed = 0;
      if (perDaySchedule){
        // One bounded pass calculates scheduled opportunities, completed
        // opportunities and distinct active days together. Date objects and
        // local date keys are shared across habits rather than rebuilt.
        for(const entry of dayEntries){
          if(!selectors.isScheduledOn(habit,entry.date) || isExcusedDay(habit,entry.date)) continue;
          expected++;
          if(selectors.isCompletedOnDate(habit,entry.date)){
            completed++;
            dayKeys.add(entry.key);
          }
        }
      }else{
        const habitStart = isValidCalendarDateKey(habit.startDate)
          ? new Date(habit.startDate+'T00:00:00') : null;
        const rawExpected = !habit.paused && habitStart && habitStart<=cutoff
          ? selectors.expectedForWeek(habit,start) : 0;
        expected = Number.isFinite(rawExpected)
          ? Math.max(0,Math.min(7,Math.floor(rawExpected))) : 0;
        if(expected>0){
          for(const entry of dayEntries){
            if(selectors.isScheduledOn(habit,entry.date) &&
                !isExcusedDay(habit,entry.date) &&
                selectors.isCompletedOnDate(habit,entry.date)){
              dayKeys.add(entry.key);
            }
          }
        }
      }
      const rawCompleted = perDaySchedule
        ? completed
        : selectors.countDoneInRange(habit,start,cutoff);
      completed = expected > 0 && Number.isFinite(rawCompleted)
        ? Math.min(expected,Math.max(0,Math.floor(rawCompleted))) : 0;
      totalExpected += expected;
      totalCompleted += completed;
      habits.push({
        id:habit.id,
        name:habit.name,
        category:selectors.sanitizeCategory(habit.category),
        expected,
        completed,
        completionRate:expected ? Math.round(completed/expected*100) : null,
        paused:!!habit.paused
      });
    }

    const currentWeekStart = cloneLocalDate(selectors.getWeekStart(currentDate),'Current week start');
    return {
      start,
      end,
      cutoff,
      isCurrentWeek:start.getTime() === currentWeekStart.getTime(),
      totalExpected,
      totalCompleted,
      completionRate:totalExpected ? Math.round(totalCompleted/totalExpected*100) : 0,
      activeDays:dayKeys.size,
      habits
    };
  }


  function computeHabitAdjustmentSuggestions(active,reviewStart,selectors){
    requireSelectors(selectors,[
      'isScheduledOn','isRestDay','isCompletedOnDate','getWeekdayLabels'
    ],'Habit adjustment suggestions require schedule, rest-day, completion and weekday selectors');
    const reviewAnchor=cloneLocalDate(reviewStart,'Review week start');
    const windowStart=new Date(reviewAnchor);
    windowStart.setDate(windowStart.getDate()-28);
    const weekdayLabels=selectors.getWeekdayLabels();
    const suggestions=[];

    for(const habit of (Array.isArray(active)?active:[])){
      if(!habit || typeof habit.id!=='string' || !habit.id ||
          habit.archived || habit.paused ||
          (habit.goalDirection && habit.goalDirection!=='build')) continue;
      if(!['daily','weekdays','weekend','specific_days'].includes(habit.type)) continue;

      const weekdayStats=Array.from({length:7},()=>({scheduled:0,completed:0}));
      const weeks=[];
      for(let weekIndex=0;weekIndex<4;weekIndex++){
        const weekStart=new Date(windowStart);
        weekStart.setDate(weekStart.getDate()+weekIndex*7);
        const weekEnd=new Date(weekStart);
        weekEnd.setDate(weekEnd.getDate()+6);
        let expected=0;
        let completed=0;
        const cursor=new Date(weekStart);
        while(cursor<=weekEnd){
          if(selectors.isScheduledOn(habit,cursor) && !selectors.isRestDay(habit,cursor)){
            expected++;
            const day=weekdayStats[cursor.getDay()];
            day.scheduled++;
            if(selectors.isCompletedOnDate(habit,cursor)){
              completed++;
              day.completed++;
            }
          }
          cursor.setDate(cursor.getDate()+1);
        }
        if(expected>=3) weeks.push({expected,completed,rate:completed/expected});
      }

      const currentTarget=Number.isFinite(habit.sloTarget)
        ? Math.max(50,Math.min(100,habit.sloTarget)) : 80;
      const requiredWeeks=Math.max(3,Math.ceil(weeks.length*0.75));
      if(weeks.length>=3 && requiredWeeks<=weeks.length){
        const highWeeks=weeks.filter(week=>week.rate*100>=Math.min(100,currentTarget+10)).length;
        const lowWeeks=weeks.filter(week=>week.rate*100<=Math.max(0,currentTarget-10)).length;
        if(currentTarget<100 && highWeeks>=requiredWeeks){
          const nextTarget=Math.min(100,currentTarget+5);
          suggestions.push({
            habitId:habit.id,kind:'slo',title:'Raise the weekly SLO objective',
            summary:'The completion rate was at least '+Math.min(100,currentTarget+10)+'% in '+
              highWeeks+' of '+weeks.length+' previous full weeks. Consider raising the objective from '+
              currentTarget+'% to '+nextTarget+'%.',
            evidence:{windowWeeks:4,qualifyingWeeks:highWeeks,sampledWeeks:weeks.length,
              weeklyRates:weeks.map(week=>Math.round(week.rate*100))},
            patch:{sloTarget:nextTarget}
          });
        }else if(currentTarget>50 && lowWeeks>=requiredWeeks){
          const nextTarget=Math.max(50,currentTarget-5);
          suggestions.push({
            habitId:habit.id,kind:'slo',title:'Recalibrate the weekly SLO objective',
            summary:'The completion rate was at least 10 percentage points below the current objective in '+
              lowWeeks+' of '+weeks.length+' previous full weeks. Consider adjusting the objective from '+
              currentTarget+'% to '+nextTarget+'%.',
            evidence:{windowWeeks:4,qualifyingWeeks:lowWeeks,sampledWeeks:weeks.length,
              weeklyRates:weeks.map(week=>Math.round(week.rate*100))},
            patch:{sloTarget:nextTarget}
          });
        }
      }

      const strongDays=[];
      const weakDays=[];
      for(let weekday=0;weekday<7;weekday++){
        const sample=weekdayStats[weekday];
        if(sample.scheduled<3) continue;
        const item={
          weekday,
          label:Array.isArray(weekdayLabels)&&typeof weekdayLabels[weekday]==='string'
            ? weekdayLabels[weekday] : ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][weekday],
          scheduled:sample.scheduled,completed:sample.completed,rate:sample.completed/sample.scheduled
        };
        if(item.rate>=0.75) strongDays.push(item);
        else if(item.rate<=0.25) weakDays.push(item);
      }
      const currentScheduledDays=weekdayStats.filter(day=>day.scheduled>0).length;
      if(strongDays.length>=2 && weakDays.length>=1 &&
          strongDays.length<currentScheduledDays){
        const orderedDays=strongDays.map(day=>day.weekday)
          .sort((a,b)=>(a===0?7:a)-(b===0?7:b));
        const dayList=items=>items.map(item=>item.label+' '+item.completed+'/'+item.scheduled).join(', ');
        suggestions.push({
          habitId:habit.id,kind:'schedule',title:'Focus the schedule on stronger weekdays',
          summary:'In the previous four full weeks, stronger days were '+dayList(strongDays)+
            '; weaker days were '+dayList(weakDays)+'. Consider scheduling only the stronger days.',
          evidence:{windowWeeks:4,strongDays,weakDays},
          patch:{type:'specific_days',specificDays:orderedDays}
        });
      }
    }
    return suggestions;
  }

  function computeHistoryHighlights(active,today,selectors,options){
    requireSelectors(selectors,['isScheduledOn'],
      'History highlights require a schedule selector');
    const list=Array.isArray(active)?active:[];
    const settings=options&&typeof options==='object'?options:{};
    const lookbackDays=Number.isInteger(settings.lookbackDays)&&settings.lookbackDays>=0
      ?Math.min(settings.lookbackDays,3660):90;
    const minimumSamples=Number.isInteger(settings.minimumSamples)&&settings.minimumSamples>=1
      ?settings.minimumSamples:8;
    const currentDate=cloneLocalDate(today,'Today');
    const start=new Date(currentDate);
    start.setDate(start.getDate()-lookbackDays);
    const dateEntries=[];
    const cursor=new Date(start);
    while(cursor<=currentDate){
      dateEntries.push({date:new Date(cursor),weekday:cursor.getDay()});
      cursor.setDate(cursor.getDate()+1);
    }
    const isExcusedDay=getExcusedDaySelector(selectors);
    const weekdayStats=Array.from({length:7},()=>({scheduled:0,done:0}));
    const habitSamples=new Map(list.map(habit=>[habit.id,0]));
    const habitDone=new Map(list.map(habit=>[habit.id,0]));

    // Share one date × habit schedule scan between both insights. This avoids
    // two independent lookbackDays × active.length loops and reuses each
    // date object for every habit in that calendar day.
    for(const entry of dateEntries){
      for(const habit of list){
        if(!selectors.isScheduledOn(habit,entry.date) || isExcusedDay(habit,entry.date)) continue;
        habitSamples.set(habit.id,(habitSamples.get(habit.id)||0)+1);
        weekdayStats[entry.weekday].scheduled++;
        const done=typeof selectors.isCompletedOnDate==='function' &&
          selectors.isCompletedOnDate(habit,entry.date);
        if(done){
          weekdayStats[entry.weekday].done++;
          habitDone.set(habit.id,(habitDone.get(habit.id)||0)+1);
        }
      }
    }

    let bestDayOfWeek=null;
    if(typeof selectors.isCompletedOnDate==='function'){
      let bestDayIndex=-1;
      let bestRate=-1;
      for(let weekday=0;weekday<7;weekday++){
        if(weekdayStats[weekday].scheduled<minimumSamples) continue;
        const rate=weekdayStats[weekday].done/weekdayStats[weekday].scheduled;
        if(rate>bestRate){
          bestRate=rate;
          bestDayIndex=weekday;
        }
      }
      if(bestDayIndex>=0){
        bestDayOfWeek={dayIndex:bestDayIndex,rate:Math.round(bestRate*100)};
      }
    }

    let mostConsistent=null;
    if((typeof selectors.isCompletedOnDate==='function' ||
        typeof selectors.countDoneInRange==='function') && list.length>=2){
      let best=null;
      for(const habit of list){
        const scheduled=habitSamples.get(habit.id)||0;
        if(scheduled<minimumSamples) continue;
        // The primary Stats path already counted these completions in the
        // shared schedule scan. Keep the range selector as a compatibility
        // fallback for older callers that do not supply date-level completion.
        const rawCompleted=typeof selectors.isCompletedOnDate==='function'
          ?(habitDone.get(habit.id)||0)
          :selectors.countDoneInRange(habit,start,currentDate);
        const completed=Number.isFinite(rawCompleted)
          ?Math.min(scheduled,Math.max(0,rawCompleted)):0;
        const rate=completed/scheduled;
        if(!best||rate>best.rate) best={habit,rate,completed,scheduled};
      }
      if(best){
        mostConsistent={
          habitId:best.habit.id,
          name:best.habit.name,
          pct:Math.round(best.rate*100),
          c:best.completed,
          s:best.scheduled
        };
      }
    }
    return {bestDayOfWeek,mostConsistent};
  }

  function computeBestDayOfWeek(active,today,selectors,options){
    requireSelectors(selectors,['isScheduledOn','isCompletedOnDate'],
      'Best-day insight requires schedule and completion selectors');
    return computeHistoryHighlights(active,today,selectors,options).bestDayOfWeek;
  }

  function computeMostConsistent(active,today,selectors,options){
    requireSelectors(selectors,['isScheduledOn'],
      'Most-consistent insight requires schedule and completion selectors');
    if(typeof selectors.isCompletedOnDate!=='function' &&
        typeof selectors.countDoneInRange!=='function'){
      throw new TypeError('Most-consistent insight requires schedule and completion selectors');
    }
    return computeHistoryHighlights(active,today,selectors,options).mostConsistent;
  }

  function rankHabits(active,review,sort,selectors){
    const statsById = new Map((review && Array.isArray(review.habits) ? review.habits : [])
      .map(item=>[item.id,item]));
    const habits = (Array.isArray(active) ? active : []).slice();
    habits.sort((a,b)=>{
      const statsA=statsById.get(a.id);
      const statsB=statsById.get(b.id);
      const rawRateA=statsA ? statsA.completionRate : null;
      const rawRateB=statsB ? statsB.completionRate : null;
      const rateA=Number.isFinite(rawRateA) ? Math.max(0,Math.min(100,rawRateA)) : null;
      const rateB=Number.isFinite(rawRateB) ? Math.max(0,Math.min(100,rawRateB)) : null;
      if(sort==='name') return a.name.localeCompare(b.name);
      if(sort==='streak' && selectors && typeof selectors.computeStreaks==='function'){
        const streakA=selectors.computeStreaks(a,selectors.today);
        const streakB=selectors.computeStreaks(b,selectors.today);
        const currentA=streakA && Number.isFinite(streakA.current) ? streakA.current : 0;
        const currentB=streakB && Number.isFinite(streakB.current) ? streakB.current : 0;
        return currentB-currentA || a.name.localeCompare(b.name);
      }
      if(rateA==null && rateB!=null) return 1;
      if(rateB==null && rateA!=null) return -1;
      if(rateA==null && rateB==null){
        return a.name.localeCompare(b.name);
      }
      const difference=sort==='highest'
        ? rateB-rateA
        : rateA-rateB;
      return difference || a.name.localeCompare(b.name);
    });
    return {habits,statsById};
  }

  function getReducePeriodStart(date,period,weekStart){
    const local=cloneLocalDate(date,'Usage date');
    if(period==='daily') return formatLocalDate(local);
    const startDay=Number.isInteger(weekStart) && weekStart>=0 && weekStart<=6
      ? weekStart : 1;
    const day=local.getDay();
    local.setDate(local.getDate()-((day-startDay+7)%7));
    return formatLocalDate(local);
  }

  function summarizeReduceUsage(habit,date,events,weekStart){
    if(!habit) throw new TypeError('Reduce usage requires a habit and valid date');
    const usageDate=cloneLocalDate(date,'Usage date');
    const start=getReducePeriodStart(usageDate,habit.limitPeriod,weekStart);
    const end=formatLocalDate(usageDate);
    const matched=(Array.isArray(events) ? events : []).filter(event=>
      event && event.kind==='measurement' && event.date>=start && event.date<=end
    );
    const total=matched.reduce((sum,event)=>{
      const duration=Number.isFinite(event.durationSeconds)&&event.durationSeconds>=0
        ?event.durationSeconds:null;
      const quantity=Number.isFinite(event.value)&&event.value>=0?event.value:0;
      return sum+(duration===null?quantity:duration);
    },0);
    const limit=Number.isFinite(habit.limitValue) ? habit.limitValue : 0;
    const comparableTotal=habit.trackingType==='timer' ? total/60 : total;
    return {
      start,
      total:comparableTotal,
      limit,
      remaining:Math.max(0,limit-comparableTotal),
      withinLimit:limit>0 && comparableTotal<=limit,
      percent:limit>0 ? Math.min(100,Math.round(comparableTotal/limit*100)) : 0,
      events:matched.length
    };
  }

  function summarizeSloObjective(eligible,target){
    const opportunities=Number.isFinite(Number(eligible))
      ? Math.max(0,Math.floor(Number(eligible))) : 0;
    const numericTarget=Number(target);
    const sloTarget=Number.isFinite(numericTarget) && numericTarget>=50 && numericTarget<=100
      ? numericTarget : 80;
    const allowedFailures=Math.floor(opportunities*(100-sloTarget)/100);
    return {
      eligible:opportunities,
      sloTarget,
      allowedFailures,
      requiredCompletions:Math.max(0,opportunities-allowedFailures)
    };
  }

  function computeReliabilityMetrics(habit,today,context){
    if(!habit || typeof habit!=='object') throw new TypeError('Reliability metrics require a habit');
    const settings=context && typeof context==='object' ? context : {};
    const direction=habit.goalDirection || 'build';
    const currentDate=cloneLocalDate(today,'Today');
    const todayKey=formatLocalDate(currentDate);

    if(direction==='break'){
      const hasValidStart=isValidCalendarDateKey(habit.startDate);
      const events=(hasValidStart && Array.isArray(settings.events) ? settings.events : [])
        .filter(event=>event && event.kind==='occurrence' &&
          isValidCalendarDateKey(event.date) &&
          event.date>=habit.startDate && event.date<=todayKey)
        .slice()
        .sort((a,b)=>a.date.localeCompare(b.date) ||
          String(a.createdAt||'').localeCompare(String(b.createdAt||'')) ||
          String(a.id||'').localeCompare(String(b.id||'')));
      const last=events.length ? events[events.length-1] : null;
      const currentStreak=last
        ? daysBetweenDateKeys(last.date,todayKey)
        : hasValidStart ? daysBetweenDateKeys(habit.startDate,todayKey) : 0;
      let bestRecoveryStreak=currentStreak;
      if(events.length){
        bestRecoveryStreak=Math.max(bestRecoveryStreak,
          Math.max(0,daysBetweenDateKeys(habit.startDate,events[0].date)-1));
      }
      for(let index=1;index<events.length;index++){
        bestRecoveryStreak=Math.max(bestRecoveryStreak,
          daysBetweenDateKeys(events[index-1].date,events[index].date)-1);
      }
      const sevenDaysAgo=new Date(currentDate);
      sevenDaysAgo.setDate(sevenDaysAgo.getDate()-6);
      const thirtyDaysAgo=new Date(currentDate);
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate()-29);
      const sevenKey=formatLocalDate(sevenDaysAgo);
      const thirtyKey=formatLocalDate(thirtyDaysAgo);
      return {
        direction,
        currentStreak,
        bestRecoveryStreak,
        occurrences7d:events.filter(event=>event.date>=sevenKey && event.date<=todayKey).length,
        occurrences30d:events.filter(event=>event.date>=thirtyKey && event.date<=todayKey).length,
        lastOccurrence:last ? last.date : null
      };
    }

    if(direction==='reduce'){
      const usage=summarizeReduceUsage(habit,currentDate,settings.events,settings.weekStart);
      return {direction,usage,adherent:usage.withinLimit};
    }

    if(typeof settings.isScheduledOn!=='function' ||
        typeof settings.isRestDay!=='function' ||
        typeof settings.isCompletedOnDate!=='function'){
      throw new TypeError('Build reliability metrics require schedule, rest-day, and completion selectors');
    }
    const rawWindow=Number.parseInt(settings.windowDays,10);
    const windowDays=Number.isInteger(rawWindow) && rawWindow>=7 && rawWindow<=90 ? rawWindow : 7;
    const end=new Date(currentDate);
    end.setDate(end.getDate()-1);
    const start=new Date(end);
    start.setDate(start.getDate()-(windowDays-1));
    let eligible=0;
    let completed=0;
    const weeklyFrequency=['weekly','biweekly','triweekly','custom_week','fortnightly'].includes(habit.type);
    if(weeklyFrequency){
      // Frequency-based habits have a target count per seven-day window, scaled
      // across multi-week windows while keeping 7d semantics exact.
      let target=1;
      if(habit.type==='biweekly') target=2;
      else if(habit.type==='triweekly') target=3;
      else if(habit.type==='custom_week'){
        const configured=Number.parseInt(habit.customTarget,10);
        target=Number.isFinite(configured) ? Math.max(1,Math.min(7,configured)) : 1;
      } else if(habit.type==='fortnightly'){
        // Rolling windows can cross several calendar weeks. Sum the cadence
        // for every distinct week intersecting the window, not its midpoint.
        const getWeekStart=typeof settings.getWeekStart==='function'
          ? settings.getWeekStart
          : date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7));
        const seenWeeks=new Set();
        target=0;
        for(let offset=0;offset<windowDays;offset++){
          const date=new Date(start.getFullYear(),start.getMonth(),start.getDate()+offset);
          const weekStart=getWeekStart(date);
          if(!(weekStart instanceof Date) || !Number.isFinite(weekStart.getTime())) continue;
          const weekKey=formatLocalDate(weekStart);
          if(seenWeeks.has(weekKey)) continue;
          seenWeeks.add(weekKey);
          const rawExpected=typeof settings.expectedForWeek==='function'
            ? settings.expectedForWeek(habit,weekStart) : 0;
          if(Number.isFinite(rawExpected)){
            target+=Math.min(7,Math.max(0,Math.floor(rawExpected)));
          }
        }
      }
      if(habit.paused) target=0;
      const periodTarget=habit.type==='fortnightly'
        ? target
        : target * Math.max(1,Math.round(windowDays/7));
      let availableDays=0;
      let completedDays=0;
      const hasStartDate=typeof habit.startDate==='string';
      const habitStart=hasStartDate && isValidCalendarDateKey(habit.startDate)
        ? new Date(habit.startDate+'T00:00:00') : null;
      for(let offset=0;offset<windowDays;offset++){
        const date=new Date(start.getFullYear(),start.getMonth(),start.getDate()+offset);
        if((hasStartDate && !habitStart) || (habitStart && date<habitStart)) continue;
        if(settings.isRestDay(habit,date)) continue;
        availableDays++;
        if(settings.isCompletedOnDate(habit,date)) completedDays++;
      }
      // Rest days remove calendar days that could be used for a completion,
      // but do not each consume an entire weekly-frequency target.
      eligible=habit.paused ? 0 : Math.min(periodTarget,availableDays);
      completed=Math.min(eligible,completedDays);
    } else {
      for(let offset=0;offset<windowDays;offset++){
        const date=new Date(start.getFullYear(),start.getMonth(),start.getDate()+offset);
        if(!settings.isScheduledOn(habit,date) || settings.isRestDay(habit,date)) continue;
        eligible++;
        if(settings.isCompletedOnDate(habit,date)) completed++;
      }
    }
    const sloSummary=summarizeSloObjective(
      eligible,Number.isFinite(habit.sloTarget) ? habit.sloTarget : 80
    );
    const sloTarget=sloSummary.sloTarget;
    const missed=Math.max(0,eligible-completed);
    const allowedFailures=sloSummary.allowedFailures;
    return {
      direction:'build',
      eligible,
      completed,
      attainment:eligible ? Math.round(completed/eligible*100) : null,
      sloTarget,
      allowedFailures,
      missed,
      errorBudgetRemaining:Math.max(0,allowedFailures-missed),
      errorBudgetUsedPercent:allowedFailures
        ? Math.min(100,Math.round(missed/allowedFailures*100))
        : (missed ? 100 : 0)
    };
  }


  function computeHabitConsistencyTrend(habit,today,selectors,options){
    if(!habit || typeof habit!=='object'){
      throw new TypeError('Consistency trends require a habit');
    }
    requireSelectors(selectors,[
      'getWeekStart','isScheduledOn','isRestDay','isCompletedOnDate'
    ],'Consistency trends require week, schedule, rest-day and completion selectors');

    const direction=habit.goalDirection || 'build';
    const settings=options && typeof options==='object' ? options : {};
    const requestedWeeks=Number.isInteger(settings.windowWeeks) ? settings.windowWeeks : 12;
    const windowWeeks=Math.max(4,Math.min(52,requestedWeeks));
    const base={
      habitId:typeof habit.id==='string' ? habit.id : null,
      direction,
      windowWeeks,
      weeks:[],
      sampledWeeks:0,
      totalEligible:0,
      totalCompleted:0,
      overallAttainment:null,
      baselineAttainment:null,
      recentAttainment:null,
      changePoints:null,
      trend:'insufficient',
      scheduleBasis:'current',
      minimumSampleWeeks:3,
      scheduleNote:'Past weeks use the current saved schedule; earlier schedule versions are not stored.'
    };

    if(direction!=='build') return {...base,status:'not-applicable'};
    if(habit.paused) return {...base,status:'paused'};

    const currentDate=cloneLocalDate(today,'Today');
    const currentWeekStart=cloneLocalDate(
      selectors.getWeekStart(currentDate),'Current week start'
    );
    const firstWeekStart=new Date(currentWeekStart);
    firstWeekStart.setDate(firstWeekStart.getDate()-windowWeeks*7);

    const weeks=[];
    let totalEligible=0;
    let totalCompleted=0;
    for(let index=0;index<windowWeeks;index++){
      const start=new Date(firstWeekStart);
      start.setDate(start.getDate()+index*7);
      const end=new Date(start);
      end.setDate(end.getDate()+6);
      const reviewDate=new Date(end);
      reviewDate.setDate(reviewDate.getDate()+1);
      const metrics=computeReliabilityMetrics(habit,reviewDate,{
        ...selectors,
        windowDays:7
      });
      const eligible=Number.isFinite(metrics.eligible)?Math.max(0,metrics.eligible):0;
      const completed=eligible>0&&Number.isFinite(metrics.completed)
        ?Math.min(eligible,Math.max(0,metrics.completed)):0;
      const attainment=eligible>0?Math.round(completed/eligible*100):null;
      totalEligible+=eligible;
      totalCompleted+=completed;
      weeks.push({
        startKey:formatLocalDate(start),
        endKey:formatLocalDate(end),
        eligible,
        completed,
        missed:Math.max(0,eligible-completed),
        attainment,
        sloTarget:Number.isFinite(metrics.sloTarget)?metrics.sloTarget:80
      });
    }

    const sampled=weeks.filter(week=>week.attainment!==null);
    const result={
      ...base,
      weeks,
      sampledWeeks:sampled.length,
      totalEligible,
      totalCompleted,
      overallAttainment:totalEligible?Math.round(totalCompleted/totalEligible*100):null,
      status:sampled.length>=base.minimumSampleWeeks?'ready':'insufficient-history'
    };

    if(sampled.length>=6){
      const baseline=sampled.slice(0,3);
      const recent=sampled.slice(-3);
      const mean=items=>items.reduce((sum,week)=>sum+week.attainment,0)/items.length;
      const baselineAttainment=Math.round(mean(baseline));
      const recentAttainment=Math.round(mean(recent));
      const changePoints=recentAttainment-baselineAttainment;
      result.baselineAttainment=baselineAttainment;
      result.recentAttainment=recentAttainment;
      result.changePoints=changePoints;
      result.trend=changePoints>=5?'improving':changePoints<=-5?'declining':'steady';
    }else if(sampled.length>=base.minimumSampleWeeks){
      result.trend='building-baseline';
    }
    return result;
  }

export const StatsModel = Object.freeze({
  computeWeeklyStreaks,
  computeWeekReview,
  computeHabitAdjustmentSuggestions,
  computeBestDayOfWeek,
  computeMostConsistent,
  computeHistoryHighlights,
  rankHabits,
  getReducePeriodStart,
  summarizeReduceUsage,
  computeReliabilityMetrics,
  computeHabitConsistencyTrend,
  summarizeSloObjective
});
