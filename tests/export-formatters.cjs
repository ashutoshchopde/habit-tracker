'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');

let mod;
const ready = import('../src/utils/export-formatters.mjs').then(m => { mod = m; });
const test = (name, fn) => nodeTest(name, async () => { await ready; return fn(); });

test('csvCell neutralizes formula prefixes and escapes double quotes', () => {
  assert.equal(mod.csvCell('=1+1'), '"\'=1+1"');
  assert.equal(mod.csvCell('\t＝SUM(1+1)'), '"\'\t＝SUM(1+1)"');
  assert.equal(mod.csvCell('a"b'), '"a""b"');
  assert.equal(mod.csvCell(null), '""');
});

test('icsEscape escapes special RFC 5545 characters', () => {
  assert.equal(mod.icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('icsFold wraps lines exceeding 75 characters with CRLF space continuation', () => {
  const folded = mod.icsFold('x'.repeat(160));
  assert.ok(folded.includes('\r\n '));
  assert.equal(folded.replace(/\r\n /g, ''), 'x'.repeat(160));
});

test('rruleFor formats standard and custom recurrence rules', () => {
  assert.equal(mod.rruleFor({ type: 'daily' }), 'FREQ=DAILY');
  assert.equal(mod.rruleFor({ type: 'weekdays' }), 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  assert.equal(mod.rruleFor({ type: 'specific_days', specificDays: [1, 5] }), 'FREQ=WEEKLY;BYDAY=MO,FR');
  assert.equal(mod.rruleFor({ type: 'custom_week', customTarget: 3 }), 'FREQ=WEEKLY;BYDAY=MO,WE,FR');
});

test('icsEscape normalizes CRLF, bare CR and LF to RFC 5545 escaped newlines', () => {
  assert.equal(mod.icsEscape('first\r\nsecond\rthird\nfourth'),
    'first\\nsecond\\nthird\\nfourth');
});

test('rruleFor ignores invalid specific-day values and removes duplicates', () => {
  assert.equal(
    mod.rruleFor({ type: 'specific_days', specificDays: [1, '5', 7, -1, 1.5, null, 2, 1] }),
    'FREQ=WEEKLY;BYDAY=MO,TU'
  );
  assert.equal(
    mod.rruleFor({ type: 'specific_days', specificDays: ['MO', 7, -1, 2.25] }),
    'FREQ=DAILY'
  );
  assert.equal(mod.rruleFor({ type: 'specific_days', specificDays: null }), 'FREQ=DAILY');
});
