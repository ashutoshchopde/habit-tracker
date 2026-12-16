(function (global) {
  'use strict';

  function finiteNonNegative(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? value : 0;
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
        latestRecovery = {
          missedOpportunities: pendingMisses,
          daysBetween: daysBetween(firstMissDate, entry.date),
          recoveredOn: entry.date
        };
        pendingMisses = 0;
        firstMissDate = null;
      }
    }

    return Object.freeze({
      currentMissRun: pendingMisses,
      lastRecovery: latestRecovery
    });
  }

  global.HabitForgivingAnalytics = Object.freeze({
    summarizeWindow: summarizeWindow,
    computeRecovery: computeRecovery
  });
})(window);
