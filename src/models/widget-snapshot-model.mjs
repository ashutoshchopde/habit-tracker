'use strict';

const MAX_WIDGET_HABITS = 50;
const DAILY_SCHEDULES = new Set(['daily', 'weekdays', 'weekend', 'specific_days']);
const WEEKLY_SCHEDULES = new Set(['weekly', 'biweekly', 'triweekly', 'fortnightly', 'custom_week']);
const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

function cloneDate(value, label) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new TypeError('Widget snapshot requires a valid ' + label);
  }
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex -- User-defined names are stripped before leaving the app.
  return value.replace(/[\x00-\x1F\x7F-\x9F]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 80);
}

function requireFunction(selectors, name) {
  if (!selectors || typeof selectors[name] !== 'function') {
    throw new TypeError('Widget snapshot requires ' + name);
  }
  return selectors[name];
}

function createWidgetSnapshot(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Widget snapshot options are required');
  }
  const selectors = options.selectors || {};
  const formatLocalDate = requireFunction(selectors, 'formatLocalDate');
  const isScheduledOn = requireFunction(selectors, 'isScheduledOn');
  const isRestDay = requireFunction(selectors, 'isRestDay');
  const isCompletedOnDate = requireFunction(selectors, 'isCompletedOnDate');
  const expectedForWeek = requireFunction(selectors, 'expectedForWeek');
  const countDoneInRange = requireFunction(selectors, 'countDoneInRange');
  const getWeekStart = requireFunction(selectors, 'getWeekStart');

  const today = cloneDate(options.today, 'today date');
  const weekStart = cloneDate(getWeekStart(today), 'week start');
  const dateKey = formatLocalDate(today);
  const weekStartKey = formatLocalDate(weekStart);
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      typeof weekStartKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartKey)) {
    throw new TypeError('Widget snapshot date keys are invalid');
  }

  const habits = Array.isArray(options.habits) ? options.habits : [];
  const activeBuildHabits = habits.filter(habit => habit && typeof habit === 'object' &&
    habit.goalDirection !== 'break' && habit.goalDirection !== 'reduce' &&
    !habit.archived && !habit.paused);
  if (activeBuildHabits.length > MAX_WIDGET_HABITS * 2) {
    throw new RangeError('Too many active habits for a widget snapshot');
  }

  const dailyHabits = [];
  const weeklyHabits = [];
  for (const habit of activeBuildHabits) {
    const name = cleanName(habit.name);
    if (!name) continue;
    const color = typeof habit.color === 'string' && HEX_COLOR.test(habit.color)
      ? habit.color.toUpperCase()
      : '#8A8A8A';

    if (DAILY_SCHEDULES.has(habit.type) && isScheduledOn(habit, today) &&
        !isRestDay(habit, today)) {
      dailyHabits.push({
        name,
        color,
        status: isCompletedOnDate(habit, today) ? 'completed' : 'pending'
      });
      continue;
    }

    if (WEEKLY_SCHEDULES.has(habit.type)) {
      const targetValue = expectedForWeek(habit, weekStart);
      const target = Number.isFinite(targetValue) ? Math.max(0, Math.min(7, Math.floor(targetValue))) : 0;
      if (target <= 0) continue;
      const doneValue = countDoneInRange(habit, weekStart, today);
      const completed = Number.isFinite(doneValue)
        ? Math.max(0, Math.min(target, Math.floor(doneValue)))
        : 0;
      weeklyHabits.push({ name, color, completed, target });
    }
  }

  if (dailyHabits.length > MAX_WIDGET_HABITS || weeklyHabits.length > MAX_WIDGET_HABITS) {
    throw new RangeError('Widget snapshot exceeds the supported habit count');
  }

  const generatedAt = options.generatedAt || new Date().toISOString();
  if (typeof generatedAt !== 'string' || !Number.isFinite(Date.parse(generatedAt))) {
    throw new TypeError('Widget snapshot generation time is invalid');
  }
  const timeZone = typeof options.timeZone === 'string' && options.timeZone.length <= 80
    ? options.timeZone : null;

  const dailyCompleted = dailyHabits.filter(habit => habit.status === 'completed').length;
  const weeklyCompleted = weeklyHabits.reduce((sum, habit) => sum + habit.completed, 0);
  const weeklyTarget = weeklyHabits.reduce((sum, habit) => sum + habit.target, 0);

  return {
    schemaVersion: 1,
    type: 'habit-tracker.widget-snapshot',
    generatedAt,
    timeZone,
    dateKey,
    weekStartKey,
    summary: { dailyCompleted, dailyTotal: dailyHabits.length, weeklyCompleted, weeklyTarget },
    dailyHabits,
    weeklyHabits
  };
}

export const WidgetSnapshotModel = Object.freeze({
  MAX_WIDGET_HABITS,
  createWidgetSnapshot,
  cleanName
});
