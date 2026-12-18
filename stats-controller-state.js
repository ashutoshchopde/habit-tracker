(function(global) {
  'use strict';

  const VALID_TABS = new Set(['overview','habits','tasks','trends']);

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

  function create() {
    let statsTab = 'overview';
    let heatmapState = { y:0, m:0 };
    let weekReviewOffset = 0;
    let yearHeatmapOffset = 0;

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
      weekReviewOffset: {
        enumerable:true,
        get() { return weekReviewOffset; },
        set(value) { weekReviewOffset = normalizeOffset(value); }
      },
      yearHeatmapOffset: {
        enumerable:true,
        get() { return yearHeatmapOffset; },
        set(value) { yearHeatmapOffset = normalizeOffset(value); }
      }
    });
    return controller;
  }

  global.StatsControllerState = Object.freeze({ create });
})(typeof window !== 'undefined' ? window : globalThis);
