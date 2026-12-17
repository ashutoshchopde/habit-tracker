'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

function physicalDirectionalDeclarations(source){
  const declarations = [];
  const patterns = [
    {name:'left/right positioning',regex:/(^|[;{])\s*(left|right)\s*:\s*([^;{}]+)\s*;/g},
    {name:'left/right margins',regex:/(^|[;{])\s*margin-(left|right)\s*:\s*([^;{}]+)\s*;/g},
    {name:'left/right padding',regex:/(^|[;{])\s*padding-(left|right)\s*:\s*([^;{}]+)\s*;/g},
    {name:'physical text alignment',regex:/(^|[;{])\s*text-align\s*:\s*(left|right)\s*;/g}
  ];
  for (const pattern of patterns){
    for (const match of source.matchAll(pattern.regex)){
      declarations.push({
        category:pattern.name,
        declaration:match[0].trim().replace(/^[;{]\s*/, '')
      });
    }
  }
  return declarations;
}

test('styles.css uses logical properties instead of physical directional declarations', () => {
  const physical = physicalDirectionalDeclarations(css);
  assert.deepEqual(physical,[],
    'replace physical left/right declarations with logical inline properties: ' +
    JSON.stringify(physical));
});

test('core navigation and controls have explicit logical inline positioning', () => {
  assert.match(css,/#tabs\s*\{[^}]*inset-inline-start\s*:/s);
  assert.match(css,/#tabs\s*\{[^}]*inset-inline-end\s*:/s);
  assert.match(css,/#topbar\s*\{[^}]*padding-inline\s*:/s);
  assert.match(css,/\.modal\s*\{[^}]*inset-inline-start\s*:/s);
  assert.match(css,/\.modal\s*\{[^}]*inset-inline-end\s*:/s);
  assert.match(css,/\.settings-section-header\s*\{[^}]*padding-inline\s*:/s);
  assert.match(css,/\.backup-banner\s*\{[^}]*text-align\s*:\s*start\s*;/s);
  assert.match(css,/:root\[dir=\"rtl\"\]\s*\{[^}]*--safe-area-inline-start\s*:\s*env\(safe-area-inset-right\)/s);
  assert.match(css,/:root\[dir=\"rtl\"\]\s*\.settings-switch:checked::before\s*\{[^}]*translateX\(-20px\)/s);
  assert.match(css,/:root\[dir=\"rtl\"\]\s*select\s*\{[^}]*background-position:left/s);
});

test('compact calendar spacing and row metadata use logical margins', () => {
  assert.match(css,/\.cal\s*\{[^}]*margin-inline\s*:/s);
  assert.match(css,/\.habit-streak-lbl\s*\{[^}]*margin-inline-start\s*:/s);
  assert.match(css,/\.slot-pill\s*\{[^}]*margin-inline-end\s*:/s);
});
