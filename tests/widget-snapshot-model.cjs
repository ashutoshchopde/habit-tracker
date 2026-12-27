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
    timeZone: 'Asia/Kolkata', selectors, ...overrides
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
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.dateKey, '2026-12-27');
  assert.equal(snapshot.weekStartKey, '2026-12-21');
  assert.deepEqual(snapshot.dailyHabits, [{ name: 'Read', color: '#AABBCC', status: 'completed' }]);
  assert.deepEqual(snapshot.weeklyHabits, [{ name: 'Exercise', color: '#123456', completed: 2, target: 3 }]);
  assert.deepEqual(snapshot.summary, {
    dailyCompleted: 1, dailyTotal: 1, weeklyCompleted: 2, weeklyTarget: 3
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
  assert.deepEqual(snapshot.weeklyHabits, [{ name: 'Overdone', color: '#ABCDEF', completed: 2, target: 2 }]);
});

run('snapshot strips controls and unknown fields and applies a safe fallback color', () => {
  const options = createOptions({ habits: [{
    id: 'x', name: '  Read\u0000  every   day  ', color: 'url(javascript:alert(1))',
    type: 'daily', completed: false, secretNote: 'must never escape'
  }] });
  const snapshot = model.createWidgetSnapshot(options);
  assert.deepEqual(snapshot.dailyHabits, [{ name: 'Read every day', color: '#8A8A8A', status: 'pending' }]);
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
