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

test('csvCell strips non-whitelisted ASCII controls before formula detection', () => {
  for (const code of [0,1,8,14,31,127]) {
    const prefix=String.fromCharCode(code);
    assert.equal(mod.csvCell(prefix+'=1+1'), '"'+"'"+"=1+1"+'"',
      'control prefixes must not bypass spreadsheet formula neutralization');
  }
  const embedded='left'+String.fromCharCode(0)+'middle'+String.fromCharCode(31)+'right';
  assert.equal(mod.csvCell(embedded), '"leftmiddleright"',
    'control characters inside a cell must be removed');
  assert.equal(mod.csvCell('first\nsecond\rthird\tfourth'),
    '"first\nsecond\rthird\tfourth"',
    'tabs and embedded line breaks must remain intact');
});

test('icsFold limits UTF-8 physical lines to 75 octets without splitting Unicode code points', () => {
  for (const value of ['é'.repeat(80),'漢'.repeat(50),'😀'.repeat(40)]) {
    const folded=mod.icsFold(value);
    const physicalLines=folded.split('\r\n');
    for (const line of physicalLines) {
      assert.ok(Buffer.byteLength(line,'utf8')<=75,
        'each folded physical line, including its continuation space, must fit within 75 octets');
    }
    assert.equal(folded.replace(/\r\n /g,''),value,
      'unfolding must preserve every original Unicode code point');
  }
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
