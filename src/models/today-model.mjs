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
  const sanitize = typeof sanitizeCategory === 'function'
    ? sanitizeCategory
    : value => typeof value === 'string' && value.trim() ? value.trim() : 'Personal';
  const selectedCategory = category === 'all'
    ? 'all'
    : sanitize(category);

  return list.filter(habit => {
    const habitCategory = sanitize(habit && habit.category);
    if (selectedCategory !== 'all' && habitCategory !== selectedCategory) return false;
    if (!term) return true;
    const tags=Array.isArray(habit && habit.tags) ? habit.tags.join(' ') : '';
    return String(habit && habit.name || '').toLowerCase().includes(term) ||
      habitCategory.toLowerCase().includes(term) ||
      tags.toLowerCase().includes(term);
  });
}

const MAX_VIEW_DATE_OFFSET_DAYS=3660;

function isValidCalendarDateKey(value){
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}

function getViewDate(today,offset){
  const date = new Date(today);
  if (!Number.isFinite(date.getTime())) throw new TypeError('A valid reference date is required');
  const days=Number.isInteger(offset)?offset:0;
  if(Math.abs(days)>MAX_VIEW_DATE_OFFSET_DAYS){
    throw new RangeError('Date offset is outside the supported range of +/-3660 days');
  }
  date.setDate(date.getDate()+days);
  if(!Number.isFinite(date.getTime())) throw new RangeError('Date offset produced an invalid view date');
  return date;
}

function buildCarouselSlides(bySlot,isPending,completedInSlotFor,slotOptions,dueTasks = []){
  const slots = bySlot && typeof bySlot === 'object' ? bySlot : {};
  const tasks = Array.isArray(dueTasks) ? dueTasks.filter(task =>
    task && typeof task.id === 'string' && task.id &&
    typeof task.title === 'string' && task.title &&
    isValidCalendarDateKey(task.dueDate)
  ) : [];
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
    .map((row,index) => ({
      row,index,
      pending:row.habit?!!pending(row.habit):true
    }))
    .sort((a,b) => Number(b.pending)-Number(a.pending) || a.index-b.index)
    .map(entry => entry.row);
  const slideRows = (habits,carryovers = []) => [
    ...sortPendingFirst([
      ...habits.map(habit => ({habit})),
      ...carryovers.map(item => ({habit:item.habit,carryoverLabel:item.label}))
    ]),
    ...tasks.map(task => ({task}))
  ];

  if (!populatedSlots.length){
    return Array.isArray(slots.anytime) && slots.anytime.length || tasks.length
      ? [{key:'anytime',rows:slideRows(Array.isArray(slots.anytime)?slots.anytime:[])}]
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


function planCompletionToggle(habit,date,selectors){
  if (!habit || habit.archived || habit.paused) return null;
  if(!date || typeof date.getTime!=='function' || !Number.isFinite(date.getTime())) return null;
  if (!selectors || typeof selectors.isRestDay !== 'function' ||
      typeof selectors.isScheduledOn !== 'function' ||
      typeof selectors.isCompletedOnDate !== 'function' ||
      typeof selectors.readMonthMask !== 'function' ||
      typeof selectors.setBit !== 'function'){
    throw new TypeError('Completion toggle requires scheduling, rest-day, completion, storage, and bit selectors');
  }
  if (selectors.isRestDay(habit,date) ||
      !selectors.isScheduledOn(habit,date) ||
      ['quantitative','timer'].includes(habit.trackingType)) return null;

  const year = date.getFullYear();
  const month = date.getMonth();
  const dayIndex = date.getDate() - 1;
  const currentMask = selectors.readMonthMask(habit,date,year,month);
  const wasDone = !!selectors.isCompletedOnDate(habit,date);
  const completed = !wasDone;
  const nextMask = selectors.setBit(currentMask,dayIndex,completed ? 1 : 0);
  return {
    year,
    month,
    dayIndex,
    wasDone,
    completed,
    nextMask
  };
}

export const TodayModel = Object.freeze({
  filterHabits,
  getViewDate,
  buildCarouselSlides,
  summarizeProgress,
  planCompletionToggle
});
