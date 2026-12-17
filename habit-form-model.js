(function(global){
  'use strict';

  function createDraft(habit,defaults){
    if (habit){
      return {
        ...habit,
        specificDays:Array.isArray(habit.specificDays) ? [...habit.specificDays] : []
      };
    }

    const config = defaults || {};
    return {
      id:config.id,
      name:'',
      color:config.color,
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
    draft.category = typeof helpers.sanitizeCategory === 'function'
      ? helpers.sanitizeCategory(params.category)
      : (typeof params.category === 'string' && params.category.trim() ? params.category.trim() : 'Personal');
    draft.type = params.scheduleType;

    if (params.isEdit){
      const rawDate = params.startDate;
      if (typeof rawDate === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(rawDate)){
        draft.startDate = rawDate;
      }
    } else {
      draft.startDate = params.today;
    }

    if (draft.type === 'custom_week'){
      draft.customTarget = Math.max(1,Math.min(7,parseInt(params.customTarget,10) || 1));
    }

    const selectedGoalDirection = params.goalDirection;
    draft.goalDirection = selectedGoalDirection;
    const sloTarget = Number(params.sloTarget);
    if (selectedGoalDirection === 'build' &&
        (!Number.isFinite(sloTarget) || sloTarget < 50 || sloTarget > 100)){
      return invalid('invalid-slo','sloTarget');
    }
    draft.sloTarget = Number.isFinite(sloTarget) ? sloTarget : 80;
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
          !/^[\\p{L}\\p{N}µμ%./_-]{1,24}$/u.test(trackingUnit)){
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

  global.HabitFormModel = Object.freeze({ createDraft,prepareSave });
})(typeof window !== 'undefined' ? window : globalThis);
