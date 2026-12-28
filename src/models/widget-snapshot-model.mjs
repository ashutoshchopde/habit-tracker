'use strict';

const MAX_WIDGET_HABITS = 50;
const MAX_WIDGET_TASKS = 50;
const DAILY_SCHEDULES = new Set(['daily', 'weekdays', 'weekend', 'specific_days']);
const WEEKLY_SCHEDULES = new Set(['weekly', 'biweekly', 'triweekly', 'fortnightly', 'custom_week']);
const TIME_SLOTS = new Set(['morning', 'afternoon', 'evening', 'anytime']);
const SLOT_ORDER = Object.freeze({ morning: 0, afternoon: 1, evening: 2, anytime: 3 });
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

function cleanId(value) {
  if (typeof value !== 'string' || value.length > 128 || value.trim() !== value) return '';
  // eslint-disable-next-line no-control-regex -- IDs are opaque URL tokens.
  return /[\x00-\x1F\x7F-\x9F]/.test(value) ? '' : value;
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
  const todoModel = options.todoModel || {};
  const selectDueTasks = requireFunction(todoModel, 'selectDueTasks');
  const selectCompletedTasksForMonth = requireFunction(todoModel, 'selectCompletedTasksForMonth');
  const isValidDateKey = requireFunction(todoModel, 'isValidDateKey');

  const today = cloneDate(options.today, 'today date');
  const weekStart = cloneDate(getWeekStart(today), 'week start');
  const dateKey = formatLocalDate(today);
  const weekStartKey = formatLocalDate(weekStart);
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      typeof weekStartKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartKey) ||
      !isValidDateKey(dateKey) || !isValidDateKey(weekStartKey)) {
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
    const id = cleanId(habit.id);
    const name = cleanName(habit.name);
    if (!id || !name) continue;
    const color = typeof habit.color === 'string' && HEX_COLOR.test(habit.color)
      ? habit.color.toUpperCase()
      : '#8A8A8A';

    if (DAILY_SCHEDULES.has(habit.type) && isScheduledOn(habit, today) &&
        !isRestDay(habit, today)) {
      const slot = TIME_SLOTS.has(habit.timeOfDay) ? habit.timeOfDay : 'anytime';
      dailyHabits.push({
        id,
        name,
        color,
        slot,
        status: isCompletedOnDate(habit, today) ? 'completed' : 'pending',
        order: Number.isFinite(habit.order) ? habit.order : 0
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
      weeklyHabits.push({ id, name, color, completed, target });
    }
  }

  dailyHabits.sort((left, right) =>
    Number(left.status === 'completed') - Number(right.status === 'completed') ||
    SLOT_ORDER[left.slot] - SLOT_ORDER[right.slot] ||
    left.order - right.order || left.name.localeCompare(right.name) || left.id.localeCompare(right.id)
  );
  weeklyHabits.sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  for (const habit of dailyHabits) delete habit.order;

  if (dailyHabits.length > MAX_WIDGET_HABITS || weeklyHabits.length > MAX_WIDGET_HABITS) {
    throw new RangeError('Widget snapshot exceeds the supported habit count');
  }

  const sourceTasks = Array.isArray(options.tasks) ? options.tasks : [];
  const pendingTasks = selectDueTasks(sourceTasks, dateKey).map(task => ({
    id: cleanId(task && task.id),
    name: cleanName(task && task.title),
    dueDate: task && task.dueDate,
    status: 'pending',
    recurrence: task && typeof task.recurrence === 'string' ? task.recurrence : 'none'
  })).filter(task => task.id && task.name && isValidDateKey(task.dueDate));
  // A task completed today may have been overdue from an earlier month.
  // Discover those occurrence months, then use TodoModel's selector for each
  // month so completion-state semantics remain centralized in the task model.
  const completionMonths = [...new Set(sourceTasks
    .filter(task => task && task.lastCompletedDate === dateKey &&
      isValidDateKey(task.lastCompletedDueDate))
    .map(task => task.lastCompletedDueDate.slice(0, 7)))].sort();
  const completedTasks = completionMonths
    .flatMap(month => selectCompletedTasksForMonth(sourceTasks, month))
    .filter(task => task && task.completedDate === dateKey)
    .map(task => ({
      id: cleanId(task.id),
      name: cleanName(task.title),
      dueDate: task.completedDueDate,
      status: 'completed',
      completedDate: task.completedDate,
      recurrence: typeof task.recurrence === 'string' ? task.recurrence : 'none'
    }))
    .filter(task => task.id && task.name && isValidDateKey(task.dueDate))
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate) ||
      left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  if (pendingTasks.length > MAX_WIDGET_TASKS || completedTasks.length > MAX_WIDGET_TASKS) {
    throw new RangeError('Widget snapshot exceeds the supported task count');
  }
  const tasks = [...pendingTasks, ...completedTasks];

  const generatedAt = options.generatedAt || new Date().toISOString();
  if (typeof generatedAt !== 'string' || !Number.isFinite(Date.parse(generatedAt))) {
    throw new TypeError('Widget snapshot generation time is invalid');
  }
  const timeZone = typeof options.timeZone === 'string' && options.timeZone.length <= 80
    ? options.timeZone : null;

  const dailyCompleted = dailyHabits.filter(habit => habit.status === 'completed').length;
  const weeklyCompleted = weeklyHabits.reduce((sum, habit) => sum + habit.completed, 0);
  const weeklyTarget = weeklyHabits.reduce((sum, habit) => sum + habit.target, 0);
  const tasksCompleted = tasks.filter(task => task.status === 'completed').length;

  return {
    schemaVersion: 2,
    type: 'habit-tracker.widget-snapshot',
    generatedAt,
    timeZone,
    dateKey,
    weekStartKey,
    summary: {
      dailyCompleted, dailyTotal: dailyHabits.length, weeklyCompleted, weeklyTarget,
      tasksCompleted, tasksTotal: tasks.length
    },
    dailyHabits,
    weeklyHabits,
    tasks
  };
}


function isValidCalendarDateKey(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day >= 1 && day <= days;
}

export function parseWidgetDeepLink(search) {
  if (typeof search !== 'string' || search.length > 2048) return null;
  let params;
  try {
    params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  } catch (_) {
    return null;
  }
  const type = params.get('widgetItem');
  const id = params.get('widgetId');
  const date = params.get('widgetDate');
  const clean = cleanId(id);
  if (!['habit', 'task'].includes(type) || !clean || clean !== id ||
      !isValidCalendarDateKey(date)) return null;
  return Object.freeze({ type, id: clean, date });
}

export const WidgetSnapshotModel = Object.freeze({
  MAX_WIDGET_HABITS,
  MAX_WIDGET_TASKS,
  createWidgetSnapshot,
  cleanName,
  cleanId,
  parseWidgetDeepLink
});
