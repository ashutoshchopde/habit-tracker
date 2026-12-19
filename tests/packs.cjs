'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');

let HABIT_PACKS;
const moduleReady = import('../src/data/packs.mjs').then(module => {
  HABIT_PACKS = module.HABIT_PACKS;
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

test('Habit Packs exports the existing catalogue through a named ESM export', () => {
  assert.deepEqual(HABIT_PACKS.map(pack => pack.id), [
    'fitness',
    'reading',
    'focus',
    'sobriety'
  ]);
  assert.equal(HABIT_PACKS.length, 4);
  assert.equal(HABIT_PACKS.find(pack => pack.id === 'fitness').habits.length, 4);
  assert.equal(HABIT_PACKS.find(pack => pack.id === 'reading').habits.length, 2);
  assert.equal(HABIT_PACKS.find(pack => pack.id === 'focus').habits.length, 3);
  assert.equal(HABIT_PACKS.find(pack => pack.id === 'sobriety').habits.length, 1);
});

test('Habit Pack identifiers and descriptors are complete and unique', () => {
  const ids = new Set();
  for (const pack of HABIT_PACKS) {
    assert.equal(typeof pack.id, 'string');
    assert.match(pack.id, /^[a-z0-9-]+$/);
    assert.equal(ids.has(pack.id), false, 'Pack identifiers must be unique');
    ids.add(pack.id);
    assert.equal(typeof pack.name, 'string');
    assert.ok(pack.name.trim().length > 0);
    assert.equal(typeof pack.description, 'string');
    assert.ok(pack.description.trim().length > 0);
    assert.ok(Array.isArray(pack.habits));
    assert.ok(pack.habits.length > 0);
  }
});

test('Habit Pack habit definitions satisfy the picker input contract', () => {
  const validTypes = new Set([
    'daily', 'weekdays', 'weekend', 'weekly', 'biweekly',
    'triweekly', 'fortnightly', 'custom_week', 'specific_days'
  ]);
  const validTimes = new Set(['morning', 'afternoon', 'evening', 'anytime']);

  for (const pack of HABIT_PACKS) {
    for (const habit of pack.habits) {
      assert.equal(typeof habit.name, 'string');
      assert.ok(habit.name.trim().length > 0);
      assert.equal(typeof habit.icon, 'string');
      assert.match(habit.color, /^#[0-9A-Fa-f]{6}$/);
      assert.ok(validTypes.has(habit.type));
      assert.ok(validTimes.has(habit.timeOfDay));
      if (habit.customTarget !== undefined) {
        assert.ok(Number.isInteger(habit.customTarget));
        assert.ok(habit.customTarget >= 1 && habit.customTarget <= 7);
      }
      if (habit.specificDays !== undefined) {
        assert.ok(Array.isArray(habit.specificDays));
        assert.ok(habit.specificDays.every(day =>
          Number.isInteger(day) && day >= 0 && day <= 6
        ));
      }
    }
  }
});

test('Habit Packs module does not publish the retired global namespace', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'src/data/packs.mjs'), 'utf8');
  assert.doesNotMatch(source, /\bwindow\b|\bglobalThis\b/);
  assert.match(source, /^export const HABIT_PACKS\s*=/m);
});
