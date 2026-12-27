'use strict';

import { HabitTaxonomyModel } from './habit-taxonomy-model.mjs';

const SCHEDULE_TYPES=new Set([
  'daily','weekdays','weekend','weekly','biweekly','triweekly','fortnightly','custom_week','specific_days'
]);
const GOAL_DIRECTIONS=new Set(['build','break','reduce']);
const THEME_HEX=/^#[0-9A-Fa-f]{6}$/;

function isValidDateKey(value){
  if(typeof value!=='string') return false;
  const match=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match) return false;
  const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
  if(year<1||year>9999||month<1||month>12||day<1||day>31) return false;
  const date=new Date(0);
  date.setUTCFullYear(year,month-1,day);
  return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
}

function createDraft(habit,defaults){
  if (habit){
    return {
      ...habit,
      color:typeof habit.color==='string'&&THEME_HEX.test(habit.color)?habit.color:'#E7B0B8',
      tags:HabitTaxonomyModel.sanitizeTags(habit.tags),
      specificDays:Array.isArray(habit.specificDays) ? [...habit.specificDays] : []
    };
  }

  const config = defaults || {};
  return {
    id:config.id,
    name:'',
    color:typeof config.color==='string'&&THEME_HEX.test(config.color)?config.color:'#E7B0B8',
    type:'daily',
    order:config.order,
    archived:false,
    icon:'',
    startDate:config.startDate,
    paused:false,
    customTarget:4,
    specificDays:[1,2,3,4,5],
    timeOfDay:'anytime',
    category:'Personal',
    tags:[],
    trackingType:'binary',
    targetValue:null,
    unit:'',
    goalDirection:'build',
    limitPeriod:'daily',
    limitValue:null
  };
}

function invalid(error,focus){
  return { valid:false,error,focus:focus || null };
}

function prepareSave(input,sanitizers){
  const params = input || {};
  const helpers = sanitizers || {};
  const draft = {
    ...(params.draft || {}),
    specificDays:Array.isArray(params.draft && params.draft.specificDays)
      ? [...params.draft.specificDays] : []
  };

  if (typeof params.name !== 'string' || !params.name.trim()){
    return invalid('name-required');
  }

  draft.name = typeof helpers.sanitizeName === 'function'
    ? helpers.sanitizeName(params.name)
    : params.name.trim().slice(0,40);
  const sanitizedCategory=typeof helpers.sanitizeCategory === 'function'
    ? helpers.sanitizeCategory(params.category)
    : (typeof params.category === 'string' && params.category.trim() ? params.category.trim() : 'Personal');
  draft.category=typeof sanitizedCategory==='string'&&sanitizedCategory.trim()
    ?sanitizedCategory.trim().slice(0,40):'Personal';
  draft.tags=HabitTaxonomyModel.parseTagText(params.tags===undefined ? draft.tags : params.tags);
  if(typeof params.scheduleType!=='string'||!SCHEDULE_TYPES.has(params.scheduleType)){
    return invalid('invalid-schedule-type','scheduleType');
  }
  draft.type = params.scheduleType;

  if (params.isEdit){
    const rawDate = params.startDate;
    if(typeof rawDate==='string'&&rawDate.trim()){
      if(!isValidDateKey(rawDate)) return invalid('invalid-start-date','startDate');
      draft.startDate = rawDate;
    }
  } else {
    if(!isValidDateKey(params.today)) return invalid('invalid-start-date','startDate');
    draft.startDate = params.today;
  }
  if(draft.color===undefined) draft.color='#E7B0B8';
  if(typeof draft.color!=='string'||!THEME_HEX.test(draft.color)){
    return invalid('invalid-color','color');
  }

  if (draft.type === 'custom_week'){
    draft.customTarget = Math.max(1,Math.min(7,parseInt(params.customTarget,10) || 1));
  }

  const selectedGoalDirection = params.goalDirection;
  if(typeof selectedGoalDirection!=='string'||!GOAL_DIRECTIONS.has(selectedGoalDirection)){
    return invalid('invalid-goal-direction','goalDirection');
  }
  draft.goalDirection = selectedGoalDirection;
  const sloTarget = Number(params.sloTarget);
  if (selectedGoalDirection === 'build' &&
      (!Number.isFinite(sloTarget) || sloTarget < 50 || sloTarget > 100)){
    return invalid('invalid-slo','sloTarget');
  }
  draft.sloTarget = selectedGoalDirection==='build'
    ?sloTarget
    :(Number.isFinite(sloTarget)?Math.max(50,Math.min(100,sloTarget)):80);
  draft.limitPeriod = params.limitPeriod === 'weekly' ? 'weekly' : 'daily';

  if (selectedGoalDirection === 'reduce'){
    const limitValue = Number(params.limitValue);
    if (!Number.isFinite(limitValue) || limitValue <= 0 || limitValue > 1000000000){
      return invalid('invalid-limit','limitValue');
    }
    draft.limitValue = limitValue;
  } else {
    draft.limitValue = null;
  }

  const selectedTrackingType = params.trackingType;
  if (selectedTrackingType === 'binary'){
    Object.assign(draft,{trackingType:'binary',targetValue:null,unit:''});
  } else {
    if (!['quantitative','timer'].includes(selectedTrackingType)){
      return invalid('invalid-tracking-type','trackingType');
    }
    const rawTarget = Number(params.trackingTarget);
    const trackingUnit = typeof params.trackingUnit === 'string' ? params.trackingUnit.trim() : '';
    const targetValue = selectedTrackingType === 'timer'
      ? Math.round(rawTarget * 60) : rawTarget;
    if (!Number.isFinite(rawTarget) || rawTarget <= 0 ||
        (selectedTrackingType === 'timer' && (!Number.isFinite(targetValue) || targetValue < 1 || targetValue > 86400)) ||
        (selectedTrackingType === 'quantitative' && (!Number.isFinite(targetValue) || targetValue > 1000000000))){
      return invalid('invalid-tracking-target','trackingTarget');
    }
    if (selectedTrackingType === 'quantitative' &&
        !/^[\p{L}\p{N}µμ%./_-]{1,24}$/u.test(trackingUnit)){
      return invalid('invalid-tracking-unit','trackingUnit');
    }
    Object.assign(draft,{
      trackingType:selectedTrackingType,
      targetValue:targetValue,
      unit:selectedTrackingType === 'timer' ? 'seconds' : trackingUnit
    });
  }

  if (draft.type === 'specific_days' && draft.specificDays.length === 0){
    return invalid('no-specific-days');
  }

  return { valid:true,draft };
}

export const HabitFormModel = Object.freeze({ createDraft,prepareSave });
