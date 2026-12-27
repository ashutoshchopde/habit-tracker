'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
let model;
const modelReady = import('../src/models/habit-form-model.mjs').then(module => { model = module.HabitFormModel; });
const test = (name, callback) => nodeTest(name, async () => {
  await modelReady;
  return callback();
});

const defaults = {
  id: 'new-habit',
  color: '#E7B0B8',
  order: 3,
  startDate: '2026-12-17'
};

function validInput(overrides = {}) {
  return {
    draft: {
      id: 'habit-1',
      name: '',
      specificDays: [1, 2, 3, 4, 5],
      customTarget: 4,
      trackingType: 'binary',
      targetValue: null,
      unit: '',
      goalDirection: 'build',
      limitPeriod: 'daily',
      limitValue: null
    },
    name: 'Read',
    category: 'Learning',
    scheduleType: 'daily',
    isEdit: false,
    startDate: '',
    today: '2026-12-17',
    customTarget: '4',
    goalDirection: 'build',
    sloTarget: '80',
    limitPeriod: 'daily',
    limitValue: '',
    trackingType: 'binary',
    trackingTarget: '',
    trackingUnit: '',
    ...overrides
  };
}

const sanitizers = {
  sanitizeName: value => String(value).trim().replace(/\s+/g, ' ').slice(0, 40),
  sanitizeCategory: value => ['Health', 'Fitness', 'Learning', 'Work', 'Mindfulness', 'Personal', 'Other'].includes(value)
    ? value : 'Personal'
};

test('new habit draft includes the current product defaults', () => {
  const draft = model.createDraft(null, defaults);
  assert.equal(draft.id, 'new-habit');
  assert.equal(draft.name, '');
  assert.equal(draft.color, '#E7B0B8');
  assert.equal(draft.type, 'daily');
  assert.equal(draft.order, 3);
  assert.equal(draft.archived, false);
  assert.equal(draft.paused, false);
  assert.equal(draft.startDate, '2026-12-17');
  assert.deepEqual(Array.from(draft.specificDays), [1, 2, 3, 4, 5]);
  assert.equal(draft.timeOfDay, 'anytime');
  assert.equal(draft.category, 'Personal');
  assert.deepEqual(draft.tags,[]);
  assert.equal(draft.trackingType, 'binary');
  assert.equal(draft.goalDirection, 'build');
  assert.equal(draft.limitPeriod, 'daily');
});

test('editing clones the habit and its specific-day array', () => {
  const original = {
    id: 'existing',
    name: 'Walk',
    type: 'specific_days',
    specificDays: [1, 3, 5],
    archived: true,
    goalDirection: 'reduce'
  };
  const draft = model.createDraft(original, defaults);
  assert.notEqual(draft, original);
  assert.notEqual(draft.specificDays, original.specificDays);
  assert.deepEqual(Array.from(draft.specificDays), [1, 3, 5]);
  draft.specificDays.push(6);
  assert.deepEqual(original.specificDays, [1, 3, 5]);
  assert.equal(draft.archived, true);
  assert.equal(draft.goalDirection, 'reduce');
});

test('save preparation sanitizes the name and builds a binary daily habit', () => {
  const result = model.prepareSave(validInput({ name: '  Read   daily  ',tags:' morning, outdoors; morning, bad<tag> ' }), sanitizers);
  assert.equal(result.valid, true);
  assert.equal(result.draft.name, 'Read daily');
  assert.equal(result.draft.category, 'Learning');
  assert.deepEqual(result.draft.tags,['morning','outdoors']);
  assert.equal(result.draft.type, 'daily');
  assert.equal(result.draft.startDate, '2026-12-17');
  assert.equal(result.draft.trackingType, 'binary');
  assert.equal(result.draft.targetValue, null);
  assert.equal(result.draft.unit, '');
  assert.equal(result.draft.sloTarget, 80);
});

test('blank names are rejected without changing the original draft', () => {
  const input = validInput({ name: '   ' });
  const original = { ...input.draft };
  const result = model.prepareSave(input, sanitizers);
  assert.equal(result.valid, false);
  assert.equal(result.error, 'name-required');
  assert.deepEqual(result.draft, undefined);
  assert.deepEqual(input.draft, original);
});

test('build goals require an SLO objective between 50 and 100', () => {
  for (const value of ['49', '101', 'not-a-number', '']) {
    const result = model.prepareSave(validInput({ sloTarget: value }), sanitizers);
    assert.equal(result.valid, false, 'invalid SLO value should be rejected: ' + value);
    assert.equal(result.error, 'invalid-slo');
    assert.equal(result.focus, 'sloTarget');
  }
});

test('reduce goals require a valid positive daily or weekly limit', () => {
  for (const value of ['0', '-1', '1000000001', 'not-a-number']) {
    const result = model.prepareSave(validInput({
      goalDirection: 'reduce',
      limitValue: value,
      limitPeriod: 'weekly'
    }), sanitizers);
    assert.equal(result.valid, false, 'invalid limit should be rejected: ' + value);
    assert.equal(result.error, 'invalid-limit');
    assert.equal(result.focus, 'limitValue');
  }
  const result = model.prepareSave(validInput({
    goalDirection: 'reduce',
    limitValue: '12',
    limitPeriod: 'weekly'
  }), sanitizers);
  assert.equal(result.valid, true);
  assert.equal(result.draft.limitPeriod, 'weekly');
  assert.equal(result.draft.limitValue, 12);
  assert.equal(result.draft.sloTarget, 80);
});

test('quantitative tracking validates the target and unit', () => {
  const invalidTarget = model.prepareSave(validInput({
    trackingType: 'quantitative',
    trackingTarget: '0',
    trackingUnit: 'pages'
  }), sanitizers);
  assert.equal(invalidTarget.valid, false);
  assert.equal(invalidTarget.error, 'invalid-tracking-target');
  assert.equal(invalidTarget.focus, 'trackingTarget');

  const invalidUnit = model.prepareSave(validInput({
    trackingType: 'quantitative',
    trackingTarget: '10',
    trackingUnit: 'pages per day!'
  }), sanitizers);
  assert.equal(invalidUnit.valid, false);
  assert.equal(invalidUnit.error, 'invalid-tracking-unit');
  assert.equal(invalidUnit.focus, 'trackingUnit');

  const valid = model.prepareSave(validInput({
    trackingType: 'quantitative',
    trackingTarget: '500',
    trackingUnit: 'ml'
  }), sanitizers);
  assert.equal(valid.valid, true);
  assert.equal(valid.draft.targetValue, 500);
  assert.equal(valid.draft.unit, 'ml');
});

test('timer tracking converts minutes to seconds and enforces the 24-hour ceiling', () => {
  const valid = model.prepareSave(validInput({
    trackingType: 'timer',
    trackingTarget: '15.5'
  }), sanitizers);
  assert.equal(valid.valid, true);
  assert.equal(valid.draft.targetValue, 930);
  assert.equal(valid.draft.unit, 'seconds');

  const invalid = model.prepareSave(validInput({
    trackingType: 'timer',
    trackingTarget: '1440.1'
  }), sanitizers);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.error, 'invalid-tracking-target');
  assert.equal(invalid.focus, 'trackingTarget');
});

test('specific-day schedules must contain at least one selected day', () => {
  const invalid = model.prepareSave(validInput({
    scheduleType: 'specific_days',
    draft: { ...validInput().draft, specificDays: [] }
  }), sanitizers);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.error, 'no-specific-days');

  const valid = model.prepareSave(validInput({
    scheduleType: 'specific_days',
    draft: { ...validInput().draft, specificDays: [2, 4] }
  }), sanitizers);
  assert.equal(valid.valid, true);
  assert.deepEqual(Array.from(valid.draft.specificDays), [2, 4]);
});

test('edit saves retain the existing start date and reject impossible calendar dates', () => {
  const initial = { ...validInput().draft, startDate: '2025-10-01' };
  const malformed = model.prepareSave(validInput({
    draft: initial,
    isEdit: true,
    startDate: 'not-a-date'
  }), sanitizers);
  assert.equal(malformed.valid, false);
  assert.equal(malformed.error, 'invalid-start-date');
  assert.equal(malformed.focus, 'startDate');

  const updated = model.prepareSave(validInput({
    draft: initial,
    isEdit: true,
    startDate: '2026-01-05'
  }), sanitizers);
  assert.equal(updated.valid, true);
  assert.equal(updated.draft.startDate, '2026-01-05');
});

test('habit form validates schedule, direction, color and clamps non-build SLO values',()=>{
  for(const scheduleType of ['unknown','constructor','toString']){
    const invalid=model.prepareSave(validInput({scheduleType}),sanitizers);
    assert.equal(invalid.valid,false);
    assert.equal(invalid.error,'invalid-schedule-type');
  }
  const invalidDirection=model.prepareSave(validInput({goalDirection:'toString'}),sanitizers);
  assert.equal(invalidDirection.valid,false);
  assert.equal(invalidDirection.error,'invalid-goal-direction');
  const invalidColor=model.prepareSave(validInput({
    draft:{...validInput().draft,color:'red'}
  }),sanitizers);
  assert.equal(invalidColor.valid,false);
  assert.equal(invalidColor.error,'invalid-color');

  for(const [sloTarget,expected] of [['10',50],['150',100],['invalid',80]]){
    const result=model.prepareSave(validInput({
      goalDirection:'reduce',limitValue:'10',sloTarget
    }),sanitizers);
    assert.equal(result.valid,true);
    assert.equal(result.draft.sloTarget,expected);
  }
  const fallback=model.prepareSave(validInput({
    category:'C'.repeat(100)
  }),{sanitizeName:value=>value.trim()});
  assert.equal(fallback.draft.category.length,40);
});

test('habit form rejects impossible create dates',()=>{
  const invalid=model.prepareSave(validInput({today:'2026-02-30'}),sanitizers);
  assert.equal(invalid.valid,false);
  assert.equal(invalid.error,'invalid-start-date');
});
