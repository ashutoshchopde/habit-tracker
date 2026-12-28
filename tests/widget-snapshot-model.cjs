'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

let model;
const ready = import('../src/models/widget-snapshot-model.mjs').then(module => {
  model = module.WidgetSnapshotModel;
});
const run = (name, callback) => test(name, async () => {
  await ready;
  return callback();
});

function dateKey(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' +
    String(date.getDate()).padStart(2, '0');
}

function createOptions(overrides = {}) {
  const today = new Date(2026, 11, 27);
  const weekStart = new Date(2026, 11, 21);
  const selectors = {
    formatLocalDate: dateKey,
    getWeekStart: () => new Date(weekStart),
    isScheduledOn: (habit, date) => dateKey(date) === dateKey(today) && (
      habit.type === 'daily' ||
      (habit.type === 'weekdays' && date.getDay() >= 1 && date.getDay() <= 5) ||
      (habit.type === 'weekend' && (date.getDay() === 0 || date.getDay() === 6)) ||
      (habit.type === 'specific_days' && (habit.specificDays || []).includes(date.getDay()))
    ),
    isRestDay: () => false,
    isCompletedOnDate: habit => habit.completed === true,
    expectedForWeek: habit => habit.target ?? 1,
    countDoneInRange: habit => habit.done ?? 0
  };
  return {
    habits: [], today, generatedAt: '2026-12-27T08:00:00.000Z',
    timeZone: 'Asia/Kolkata', selectors,
    tasks: [],
    todoModel: {
      isValidDateKey: value => /^\d{4}-\d{2}-\d{2}$/.test(value),
      selectDueTasks: (items, date) => items.filter(item => item.status === 'active' && item.dueDate <= date)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title)),
      selectCompletedTasksForMonth: (items, month) => items.filter(item => item.status !== 'stopped' &&
        item.completedCount > 0 && item.lastCompletedDueDate && item.lastCompletedDueDate.slice(0, 7) === month)
        .map(item => ({ ...item, completedDueDate: item.lastCompletedDueDate, completedDate: item.lastCompletedDate }))
    },
    ...overrides
  };
}

run('widget snapshot exports only active Build habits scheduled today or in the current week', () => {
  const options = createOptions({ habits: [
    { id: 'daily', name: 'Read', color: '#aabbcc', type: 'daily', completed: true },
    { id: 'weekly', name: 'Exercise', color: '#123456', type: 'weekly', target: 3, done: 2 },
    { id: 'break', name: 'No smoking', color: '#ff0000', type: 'daily', goalDirection: 'break' },
    { id: 'reduce', name: 'Reduce sugar', color: '#00ff00', type: 'weekly', goalDirection: 'reduce' },
    { id: 'paused', name: 'Paused', color: '#ffffff', type: 'daily', paused: true },
    { id: 'archived', name: 'Archived', color: '#ffffff', type: 'daily', archived: true },
    { id: 'not-due', name: 'Weekday-only', color: '#ffffff', type: 'weekdays' }
  ] });
  const snapshot = model.createWidgetSnapshot(options);
  assert.equal(snapshot.type, 'habit-tracker.widget-snapshot');
  assert.equal(snapshot.schemaVersion, 2);
  assert.equal(snapshot.dateKey, '2026-12-27');
  assert.equal(snapshot.weekStartKey, '2026-12-21');
  assert.deepEqual(snapshot.dailyHabits, [{ id: 'daily', name: 'Read', color: '#AABBCC', slot: 'anytime', status: 'completed' }]);
  assert.deepEqual(snapshot.weeklyHabits, [{ id: 'weekly', name: 'Exercise', color: '#123456', completed: 2, target: 3 }]);
  assert.deepEqual(snapshot.tasks, []);
  assert.deepEqual(snapshot.summary, {
    dailyCompleted: 1, dailyTotal: 1, weeklyCompleted: 2, weeklyTarget: 3,
    tasksCompleted: 0, tasksTotal: 0
  });
});

run('intentional rest days and unscheduled dates are excluded while non-rest skips remain scheduled misses', () => {
  const options = createOptions({
    habits: [
      { id: 'rest', name: 'Rest', color: '#112233', type: 'daily' },
      { id: 'busy', name: 'Busy day', color: '#223344', type: 'daily' },
      { id: 'unscheduled', name: 'Not due', color: '#334455', type: 'specific_days' }
    ],
    selectors: {
      ...createOptions().selectors,
      isRestDay: habit => habit.id === 'rest',
      isCompletedOnDate: () => false
    }
  });
  const snapshot = model.createWidgetSnapshot(options);
  assert.deepEqual(snapshot.dailyHabits.map(item => item.name), ['Busy day']);
  assert.equal(snapshot.dailyHabits[0].status, 'pending');
});

run('weekly targets are capped to the target and paused or vacation-suppressed weeks are not exported', () => {
  const options = createOptions({
    habits: [
      { id: 'over', name: 'Overdone', color: '#ABCDEF', type: 'weekly', target: 2, done: 9 },
      { id: 'vacation', name: 'Vacation', color: '#ABCDEF', type: 'weekly', target: 0, done: 0 }
    ]
  });
  const snapshot = model.createWidgetSnapshot(options);
  assert.deepEqual(snapshot.weeklyHabits, [{ id: 'over', name: 'Overdone', color: '#ABCDEF', completed: 2, target: 2 }]);
});

run('snapshot strips controls and unknown fields and applies a safe fallback color', () => {
  const options = createOptions({ habits: [{
    id: 'x', name: '  Read\u0000  every   day  ', color: 'url(javascript:alert(1))',
    type: 'daily', completed: false, secretNote: 'must never escape'
  }] });
  const snapshot = model.createWidgetSnapshot(options);
  assert.deepEqual(snapshot.dailyHabits, [{ id: 'x', name: 'Read every day', color: '#8A8A8A', slot: 'anytime', status: 'pending' }]);
  assert.equal(JSON.stringify(snapshot).includes('secretNote'), false);
});

run('snapshot rejects invalid dates, missing selectors and excessive habit counts', () => {
  assert.throws(() => model.createWidgetSnapshot(createOptions({ today: '2026-12-27' })), /valid today date/);
  assert.throws(() => model.createWidgetSnapshot(createOptions({ selectors: {} })), /requires formatLocalDate/);
  const tooMany = Array.from({ length: 101 }, (_, index) => ({
    id: 'habit-' + index, name: 'Habit ' + index, color: '#123456', type: 'daily'
  }));
  assert.throws(() => model.createWidgetSnapshot(createOptions({ habits: tooMany })), /Too many active habits/);
});

run('widget snapshot includes due tasks and only tasks completed today, pending first', () => {
  const options = createOptions({
    tasks: [
      { id: 'due', title: 'Pay bill', dueDate: '2026-12-26', status: 'active', recurrence: 'none',
        notes: 'private note', items: [{ id: 'secret', name: 'Private checklist', completed: false }] },
      { id: 'done', title: 'Read book', dueDate: '2026-12-27', status: 'completed', completedCount: 1, lastCompletedDate: '2026-12-27', lastCompletedDueDate: '2026-12-27', recurrence: 'none' },
      { id: 'late-done', title: 'Finish overdue task', dueDate: '2026-11-30', status: 'completed', completedCount: 1, lastCompletedDate: '2026-12-27', lastCompletedDueDate: '2026-11-30', recurrence: 'none' },
      { id: 'older', title: 'Old task', dueDate: '2026-12-20', status: 'completed', completedCount: 1, lastCompletedDate: '2026-12-20', lastCompletedDueDate: '2026-12-20', recurrence: 'none' }
    ]
  });
  const snapshot = model.createWidgetSnapshot(options);
  assert.deepEqual(snapshot.tasks.map(task => [task.id, task.status]), [
    ['due', 'pending'], ['late-done', 'completed'], ['done', 'completed']
  ]);
  assert.deepEqual(snapshot.tasks[0], {
    id: 'due', name: 'Pay bill', dueDate: '2026-12-26', status: 'pending', recurrence: 'none'
  });
  assert.doesNotMatch(JSON.stringify(snapshot), /private note|Private checklist|secret/,
    'task notes and checklist contents must not leave the PWA');
  assert.deepEqual(snapshot.summary, {
    dailyCompleted: 0, dailyTotal: 0, weeklyCompleted: 0, weeklyTarget: 0,
    tasksCompleted: 2, tasksTotal: 3
  });
});

run('widget snapshot orders daily habits by slot, then pending before completed', () => {
  const options = createOptions({
    habits: [
      { id: 'done-evening', name: 'Evening done', color: '#123456', type: 'daily', timeOfDay: 'evening', completed: true, order: 0 },
      { id: 'done-morning', name: 'Morning done', color: '#123456', type: 'daily', timeOfDay: 'morning', completed: true, order: 1 },
      { id: 'pending-morning', name: 'Morning pending', color: '#123456', type: 'daily', timeOfDay: 'morning', completed: false, order: 2 }
    ]
  });
  const snapshot = model.createWidgetSnapshot(options);
  assert.deepEqual(snapshot.dailyHabits.map(item => item.id), [
    'pending-morning', 'done-morning', 'done-evening'
  ]);
});

run('widget item deep links accept only known item types, bounded IDs and real dates', () => {
  assert.deepEqual(model.parseWidgetDeepLink(
    '?widgetItem=habit&widgetId=habit-123&widgetDate=2026-12-28'
  ), { type: 'habit', id: 'habit-123', date: '2026-12-28' });
  assert.deepEqual(model.parseWidgetDeepLink(
    '?widgetItem=task&widgetId=task_1&widgetDate=2024-02-29'
  ), { type: 'task', id: 'task_1', date: '2024-02-29' });
  assert.equal(model.parseWidgetDeepLink('?widgetItem=task&widgetId=x&widgetDate=2025-02-29'), null);
  assert.equal(model.parseWidgetDeepLink('?widgetItem=other&widgetId=x&widgetDate=2026-12-28'), null);
  assert.equal(model.parseWidgetDeepLink('?widgetItem=habit&widgetId=%00x&widgetDate=2026-12-28'), null);
  assert.equal(model.parseWidgetDeepLink('?widgetItem=habit&widgetId=x'), null);
});
