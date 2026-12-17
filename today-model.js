(function(global){
  'use strict';

  const FIXED_SLOT_KEYS = Object.freeze(['morning','afternoon','evening']);
  const DEFAULT_SLOT_LABELS = Object.freeze({
    morning:'Morning',
    afternoon:'Afternoon',
    evening:'Evening',
    anytime:'Anytime'
  });

  function filterHabits(habits,query,category,sanitizeCategory){
    const list = Array.isArray(habits) ? habits : [];
    const term = String(query || '').trim().toLowerCase();
    const selectedCategory = category === 'all' || category == null
      ? 'all'
      : sanitize(typeof sanitizeCategory === 'function' ? sanitizeCategory : null,category);
    const sanitize = typeof sanitizeCategory === 'function'
      ? sanitizeCategory
      : value => typeof value === 'string' && value.trim() ? value.trim() : 'Personal';

    return list.filter(habit => {
      const habitCategory = sanitize(habit && habit.category);
      if (selectedCategory !== 'all' && habitCategory !== selectedCategory) return false;
      if (!term) return true;
      return String(habit && habit.name || '').toLowerCase().includes(term) ||
        habitCategory.toLowerCase().includes(term);
    });
  }

  function getViewDate(today,offset){
    const date = new Date(today);
    if (!Number.isFinite(date.getTime())) throw new TypeError('A valid reference date is required');
    date.setDate(date.getDate() + (Number.isInteger(offset) ? offset : 0));
    return date;
  }

  function buildCarouselSlides(bySlot,isPending,completedInSlotFor,slotOptions){
    const slots = bySlot && typeof bySlot === 'object' ? bySlot : {};
    const populatedSlots = FIXED_SLOT_KEYS.filter(key =>
      Array.isArray(slots[key]) && slots[key].length > 0
    );
    const pending = typeof isPending === 'function' ? isPending : () => true;
    const completionSlot = typeof completedInSlotFor === 'function'
      ? completedInSlotFor
      : () => null;
    const labels = slotOptions && typeof slotOptions === 'object' ? slotOptions : {};
    const labelFor = key => {
      const configured = labels[key];
      return configured && typeof configured.label === 'string' && configured.label
        ? configured.label
        : DEFAULT_SLOT_LABELS[key] || key;
    };
    const sortPendingFirst = rows => rows
      .map((row,index) => ({row,index,pending:!!pending(row.habit)}))
      .sort((a,b) => Number(b.pending)-Number(a.pending) || a.index-b.index)
      .map(entry => entry.row);
    const slideRows = (habits,carryovers = []) => sortPendingFirst([
      ...habits.map(habit => ({habit})),
      ...carryovers.map(item => ({habit:item.habit,carryoverLabel:item.label}))
    ]);

    if (!populatedSlots.length){
      return Array.isArray(slots.anytime) && slots.anytime.length
        ? [{key:'anytime',rows:slideRows(slots.anytime)}]
        : [];
    }

    return populatedSlots.map(key => {
      const slotIndex = FIXED_SLOT_KEYS.indexOf(key);
      const visibleAnytime = (Array.isArray(slots.anytime) ? slots.anytime : []).filter(habit => {
        if (pending(habit)) return true;
        const completedSlot = completionSlot(habit);
        const completedIndex = FIXED_SLOT_KEYS.indexOf(completedSlot);
        // Legacy completions have no slot metadata; preserve their existing visibility.
        return completedIndex < 0 || slotIndex <= completedIndex;
      });
      const carryovers = FIXED_SLOT_KEYS
        .slice(0,slotIndex)
        .flatMap(previousSlot => (Array.isArray(slots[previousSlot]) ? slots[previousSlot] : [])
          .filter(pending)
          .map(habit => ({habit,label:labelFor(previousSlot)})));
      return {
        key,
        rows:slideRows([...(Array.isArray(slots[key]) ? slots[key] : []),...visibleAnytime],carryovers)
      };
    });
  }

  function summarizeProgress(habits,date,isScheduledOn,isRestDay,isCompletedOnDate){
    if (typeof isScheduledOn !== 'function' ||
        typeof isRestDay !== 'function' ||
        typeof isCompletedOnDate !== 'function'){
      throw new TypeError('Progress summary requires scheduling, rest-day, and completion selectors');
    }
    const scheduled = (Array.isArray(habits) ? habits : []).filter(habit =>
      isScheduledOn(habit,date) && !isRestDay(habit,date)
    );
    const completed = scheduled.filter(habit => isCompletedOnDate(habit,date)).length;
    const total = scheduled.length;
    return {
      completed,
      total,
      remaining:Math.max(0,total-completed),
      percent:total ? Math.round(completed/total*100) : 0
    };
  }

  global.TodayModel = Object.freeze({
    filterHabits,
    getViewDate,
    buildCarouselSlides,
    summarizeProgress
  });
})(typeof window !== 'undefined' ? window : globalThis);
