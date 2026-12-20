'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');

let mod;
const ready = import('../src/utils/color-contrast.mjs').then(m => { mod = m; });
const test = (name, fn) => nodeTest(name, async () => { await ready; return fn(); });

test('relativeLuminance handles black, white, and invalid colors', () => {
  assert.equal(mod.relativeLuminance('#000000'), 0);
  assert.equal(mod.relativeLuminance('#ffffff'), 1);
  assert.equal(mod.relativeLuminance('invalid'), null);
});

test('colorContrastRatio computes WCAG 21:1 for black on white', () => {
  assert.equal(Math.round(mod.colorContrastRatio('#000000', '#FFFFFF')), 21);
  assert.equal(mod.colorContrastRatio('bad', '#FFFFFF'), 0);
});

test('contrastTextColor picks accessible foreground text', () => {
  assert.equal(mod.contrastTextColor('#FFFFFF'), '#000000');
  assert.equal(mod.contrastTextColor('#000000'), '#FFFFFF');
});

test('contrastSafeColor adjusts low-contrast foregrounds to meet minimum ratio', () => {
  const safe = mod.contrastSafeColor('#CCCCCC', ['#FFFFFF'], 4.5);
  assert.ok(mod.colorContrastRatio(safe, '#FFFFFF') >= 4.5);
});
