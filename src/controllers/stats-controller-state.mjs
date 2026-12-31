const VALID_TABS = new Set(['overview','habits','tasks','trends']);
const VALID_WINDOWS = new Set([7,14,30,90]);
const VALID_DIRECTIONS = new Set(['all','build','break','reduce']);
const VALID_STATUSES = new Set(['all','at-risk','healthy','warning','breached','unrated']);
const DEFAULT_SRE_FILTERS = Object.freeze({
  windowDays:7,
  direction:'all',
  category:'all',
  status:'all',
  habitId:'all'
});

function normalizeOffset(value) {
  return Number.isInteger(value) ? Math.min(value, 0) : 0;
}

function normalizeHeatmapState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { y:0, m:0 };
  }
  return {
    y:Number.isInteger(value.y) ? value.y : 0,
    m:Number.isInteger(value.m) && value.m >= 0 && value.m <= 11 ? value.m : 0
  };
}

function normalizeSreFilters(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_SRE_FILTERS };
  }
  const windowDays = VALID_WINDOWS.has(Number(value.windowDays)) ? Number(value.windowDays) : 7;
  const direction = VALID_DIRECTIONS.has(value.direction) ? value.direction : 'all';
  const category = typeof value.category === 'string' && value.category.trim()
    ? value.category.trim()
    : 'all';
  const status = VALID_STATUSES.has(value.status) ? value.status : 'all';
  const habitId = typeof value.habitId === 'string' && value.habitId.trim()
    ? value.habitId.trim()
    : 'all';
  return { windowDays, direction, category, status, habitId };
}

export function createStatsControllerState() {
  let statsTab = 'overview';
  let heatmapState = { y:0, m:0 };
  let categoryInsightsState = { y:0, m:0, direction:'build' };
  let weekReviewOffset = 0;
  let yearHeatmapOffset = 0;
  let sreFilters = { ...DEFAULT_SRE_FILTERS };
  let statsHabitFilter = { direction:'all', category:'all', weekday:null };
  let consistencyFilter = 'all';

  const controller = {};
  Object.defineProperties(controller, {
    statsTab: {
      enumerable:true,
      get() { return statsTab; },
      set(value) { statsTab = VALID_TABS.has(value) ? value : 'overview'; }
    },
    heatmapState: {
      enumerable:true,
      get() { return { ...heatmapState }; },
      set(value) { heatmapState = normalizeHeatmapState(value); }
    },
    categoryInsightsState: {
      enumerable:true,
      get() { return { ...categoryInsightsState }; },
      set(value) {
        const source=value && typeof value==='object' && !Array.isArray(value) ? value : {};
        categoryInsightsState={...normalizeHeatmapState(source),direction:VALID_DIRECTIONS.has(source.direction)?source.direction:'build'};
      }
    },
    weekReviewOffset: {
      enumerable:true,
      get() { return weekReviewOffset; },
      set(value) { weekReviewOffset = normalizeOffset(value); }
    },
    yearHeatmapOffset: {
      enumerable:true,
      get() { return yearHeatmapOffset; },
      set(value) { yearHeatmapOffset = normalizeOffset(value); }
    },
    sreFilters: {
      enumerable:true,
      get() { return { ...sreFilters }; },
      set(value) { sreFilters = normalizeSreFilters(value); }
    },
    consistencyFilter: {
      enumerable:true,
      get() { return consistencyFilter; },
      set(value) { consistencyFilter = typeof value==='string' && value.trim() ? value.trim().slice(0,80) : 'all'; }
    },
    statsHabitFilter: {
      enumerable:true,
      get() { return { ...statsHabitFilter }; },
      set(value) {
        const source=value && typeof value==='object' && !Array.isArray(value) ? value : {};
        const direction=VALID_DIRECTIONS.has(source.direction) ? source.direction : 'all';
        const category=typeof source.category==='string' && source.category.trim()
          ? source.category.trim().slice(0,80) : 'all';
        const weekday=Number.isInteger(source.weekday) && source.weekday>=0 && source.weekday<=6
          ? source.weekday : null;
        statsHabitFilter={direction,category,weekday};
      }
    }
  });
  return controller;
}
