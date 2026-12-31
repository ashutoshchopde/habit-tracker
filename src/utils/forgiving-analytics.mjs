'use strict';



function finiteNonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value : 0;
}

function capEarnedCredit(earned,target){
  return Math.min(finiteNonNegative(target),finiteNonNegative(earned));
}

function summarizeWindow(values) {
  const source = values && typeof values === 'object' ? values : {};
  const scheduled = finiteNonNegative(source.scheduled);
  const excused = Math.min(scheduled, finiteNonNegative(source.excused));
  const beforeTolerance = Math.max(0, scheduled - excused);
  const tolerated = Math.min(beforeTolerance, finiteNonNegative(source.tolerated));
  const eligible = Math.max(0, beforeTolerance - tolerated);
  const earned = Math.min(eligible, finiteNonNegative(source.earned));
  const missed = Math.max(0, eligible - earned);
  return Object.freeze({
    scheduled: scheduled,
    excused: excused,
    tolerated: tolerated,
    eligible: eligible,
    earned: earned,
    missed: missed,
    restDays: finiteNonNegative(source.restDays),
    completionRate: eligible > 0 ? Math.round((earned / eligible) * 100) : null
  });
}

/*
 * Stats 2.0 consistency deliberately does not remove tolerated opportunities
 * from its denominator. Grace is returned as a separate indicator only.
 * Keep summarizeWindow unchanged for the existing forgiving dashboard until
 * that UI is deliberately migrated in a later PR.
 */
function summarizeConsistencyWindow(values) {
  const source = values && typeof values === 'object' ? values : {};
  const scheduled = finiteNonNegative(source.scheduled);
  const excused = Math.min(scheduled,finiteNonNegative(source.excused));
  const eligible = Math.max(0,scheduled-excused);
  const earned = Math.min(eligible,finiteNonNegative(source.earned));
  const tolerated = Math.min(eligible,finiteNonNegative(source.tolerated));
  return Object.freeze({
    scheduled,
    excused,
    eligible,
    earned,
    missed:Math.max(0,eligible-earned),
    graceBufferUsed:tolerated,
    restDays:finiteNonNegative(source.restDays),
    consistencyRate:eligible>0?Math.round(earned/eligible*100):null
  });
}

function compareRollingWindows(currentValues,previousValues){
  const current=summarizeConsistencyWindow(currentValues);
  const previous=summarizeConsistencyWindow(previousValues);
  const changePoints=current.consistencyRate===null||previous.consistencyRate===null
    ?null:current.consistencyRate-previous.consistencyRate;
  return Object.freeze({
    current,
    previous,
    changePoints,
    trend:changePoints===null?'insufficient-data':
      changePoints>0?'improving':changePoints<0?'declining':'steady'
  });
}

function classifyHabitHealth(values,minimumEligible){
  const minimum=Number.isInteger(minimumEligible)&&minimumEligible>0?minimumEligible:5;
  const summary=summarizeConsistencyWindow(values);
  const tier=summary.eligible<minimum?'insufficient-data':
    summary.consistencyRate>=80?'thriving':
      summary.consistencyRate>=50?'building':'drifting';
  return Object.freeze({
    tier,
    consistencyRate:summary.consistencyRate,
    eligible:summary.eligible,
    earned:summary.earned,
    missed:summary.missed,
    minimumEligible:minimum
  });
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}

function daysBetween(start, end) {
  if (!validDate(start) || !validDate(end)) return null;
  const from = new Date(start + 'T00:00:00Z').getTime();
  const to = new Date(end + 'T00:00:00Z').getTime();
  return Math.max(0, Math.round((to - from) / 86400000));
}

function computeRecovery(opportunities) {
  const entries = Array.isArray(opportunities) ? opportunities
    .filter(item => item && validDate(item.date) &&
      ['completed', 'partial', 'missed', 'skipped'].includes(item.status))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date)) : [];
  let pendingMisses = 0;
  let firstMissDate = null;
  let latestRecovery = null;

  for (const entry of entries) {
    if (entry.status === 'skipped') continue;
    if (entry.status === 'missed') {
      if (pendingMisses === 0) firstMissDate = entry.date;
      pendingMisses++;
      continue;
    }
    if (pendingMisses > 0) {
      latestRecovery = Object.freeze({
        missedOpportunities: pendingMisses,
        daysBetween: daysBetween(firstMissDate, entry.date),
        recoveredOn: entry.date
      });
      pendingMisses = 0;
      firstMissDate = null;
    }
  }

  return Object.freeze({
    currentMissRun: pendingMisses,
    lastRecovery: latestRecovery
  });
}

/*
 * Input must contain one normalized item per scheduled opportunity for one
 * habit. Excused/skipped opportunities are ignored. A partial next opportunity
 * counts as a bounce-back because it represents resumed effort.
 */
function computeBounceBackRate(opportunities){
  const byDate=new Map();
  for(const item of Array.isArray(opportunities)?opportunities:[]){
    if(!item||!validDate(item.date)||
        !['completed','partial','missed','skipped'].includes(item.status)) continue;
    if(!byDate.has(item.date)) byDate.set(item.date,item.status);
    else if(byDate.get(item.date)!==item.status) byDate.set(item.date,null);
  }
  const entries=[...byDate.entries()]
    .filter(([,status])=>status!==null)
    .sort((a,b)=>a[0].localeCompare(b[0]))
    .filter(([,status])=>status!=='skipped');
  let opportunitiesWithFollowUp=0;
  let recovered=0;
  let pending=0;
  for(let index=0;index<entries.length;index++){
    if(entries[index][1]!=='missed') continue;
    const next=entries[index+1];
    if(!next){pending++;continue;}
    opportunitiesWithFollowUp++;
    if(next[1]==='completed'||next[1]==='partial') recovered++;
  }
  return Object.freeze({
    opportunitiesWithFollowUp,
    recovered,
    pending,
    rate:opportunitiesWithFollowUp
      ?Math.round(recovered/opportunitiesWithFollowUp*100):null
  });
}

function computeHabitCoOccurrence(opportunities,minimumSampleSize){
  const byDate=new Map();
  const names=new Map();
  for(const item of Array.isArray(opportunities)?opportunities:[]){
    if(!item||!validDate(item.date)||typeof item.habitId!=='string'||
        !item.habitId.trim()||
        !['completed','partial','missed','skipped'].includes(item.status)) continue;
    if(typeof item.habitName==='string'&&item.habitName.trim()&&!names.has(item.habitId)){
      names.set(item.habitId,item.habitName.trim());
    }
    if(!byDate.has(item.date)) byDate.set(item.date,new Map());
    const day=byDate.get(item.date);
    if(day.has(item.habitId)) day.set(item.habitId,null);
    else day.set(item.habitId,item.status);
  }
  const pairs=new Map();
  for(const day of byDate.values()){
    const entries=[...day.entries()].filter(([,status])=>status!==null)
      .sort((a,b)=>a[0].localeCompare(b[0]));
    for(let i=0;i<entries.length;i++){
      for(let j=i+1;j<entries.length;j++){
        const [aId,aStatus]=entries[i];
        const [bId,bStatus]=entries[j];
        const key=aId+'\u0000'+bId;
        if(!pairs.has(key)) pairs.set(key,{
          habitAId:aId,habitAName:names.get(aId)||aId,
          habitBId:bId,habitBName:names.get(bId)||bId,
          overlapDays:0,bothProgressDays:0
        });
        const pair=pairs.get(key);
        pair.overlapDays++;
        if(['completed','partial'].includes(aStatus)&&
            ['completed','partial'].includes(bStatus)) pair.bothProgressDays++;
      }
    }
  }
  const minimum=Number.isInteger(minimumSampleSize)&&minimumSampleSize>0
    ?minimumSampleSize:8;
  const sampled=[...pairs.values()]
    .filter(pair=>pair.overlapDays>=minimum)
    .map(pair=>Object.freeze({
      ...pair,
      coOccurrenceRate:Math.round(pair.bothProgressDays/pair.overlapDays*100)
    }))
    .sort((a,b)=>b.coOccurrenceRate-a.coOccurrenceRate||
      b.overlapDays-a.overlapDays||
      a.habitAName.localeCompare(b.habitAName)||
      a.habitBName.localeCompare(b.habitBName));
  return Object.freeze({
    topPair:sampled[0]||null,
    pairs:Object.freeze(sampled),
    minimumSampleSize:minimum
  });
}

const TIME_WINDOWS=['morning','afternoon','evening','anytime'];
function computePatternSummary(opportunities,options){
  const config=options&&typeof options==='object'?options:{};
  const minimum=Number.isInteger(config.minimumSampleSize)&&config.minimumSampleSize>0
    ?config.minimumSampleSize:3;
  const weekdays=Array.from({length:7},(_,weekday)=>({
    weekday,opportunities:0,earned:0,completionRate:null
  }));
  const windows=TIME_WINDOWS.map(timeWindow=>({
    timeWindow,opportunities:0,earned:0,completionRate:null
  }));
  const windowByName=new Map(windows.map(item=>[item.timeWindow,item]));
  for(const item of Array.isArray(opportunities)?opportunities:[]){
    if(!item||!validDate(item.date)||
        !['completed','partial','missed','skipped'].includes(item.status)) continue;
    const weekday=new Date(item.date+'T00:00:00Z').getUTCDay();
    const credit=Number.isFinite(item.credit)
      ?Math.max(0,Math.min(1,item.credit))
      :item.status==='completed'?1:item.status==='partial'?0.5:0;
    const day=weekdays[weekday];
    day.opportunities++;day.earned+=credit;
    if(windowByName.has(item.timeWindow)){
      const window=windowByName.get(item.timeWindow);
      window.opportunities++;window.earned+=credit;
    }
  }
  const finalize=items=>items.map(item=>Object.freeze({
    ...item,
    earned:Number(item.earned.toFixed(4)),
    completionRate:item.opportunities
      ?Math.round(item.earned/item.opportunities*100):null
  }));
  const dayStats=finalize(weekdays);
  const timeStats=finalize(windows);
  const eligibleExtremes=items=>items.filter(item=>
    item.opportunities>=minimum&&item.completionRate!==null);
  const best=items=>eligibleExtremes(items)
    .sort((a,b)=>b.completionRate-a.completionRate||b.opportunities-a.opportunities)[0]||null;
  const friction=items=>{
    const sampled=eligibleExtremes(items);
    return sampled.length<2?null:
      sampled.sort((a,b)=>a.completionRate-b.completionRate||b.opportunities-a.opportunities)[0]||null;
  };
  return Object.freeze({
    weekdays:Object.freeze(dayStats),
    timeWindows:Object.freeze(timeStats),
    peakWeekday:best(dayStats),
    frictionWeekday:friction(dayStats),
    peakWindow:best(timeStats),
    frictionWindow:friction(timeStats),
    minimumSampleSize:minimum,
    coOccurrence:computeHabitCoOccurrence(opportunities,minimum)
  });
}

export const HabitForgivingAnalytics = Object.freeze({
  capEarnedCredit,
  summarizeWindow,
  summarizeConsistencyWindow,
  compareRollingWindows,
  classifyHabitHealth,
  computeRecovery,
  computeBounceBackRate,
  computePatternSummary
});
