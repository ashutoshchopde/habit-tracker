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
  assert.equal(mod.colorContrastRatio('#000000', '#FFFFFF'), 21);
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


test('relative luminance uses the WCAG sRGB transfer function and channel coefficients',()=>{
  const epsilon=1e-12;
  assert.ok(Math.abs(mod.relativeLuminance('#FF0000')-0.2126)<epsilon);
  assert.ok(Math.abs(mod.relativeLuminance('#00FF00')-0.7152)<epsilon);
  assert.ok(Math.abs(mod.relativeLuminance('#0000FF')-0.0722)<epsilon);
  assert.ok(Math.abs(mod.relativeLuminance('#777777')-0.184474994500441)<epsilon);
  assert.equal(mod.relativeLuminance('#FFF'),null);
  assert.equal(mod.relativeLuminance('#12345G'),null);
  assert.equal(mod.relativeLuminance(' #abcdef '),mod.relativeLuminance('#ABCDEF'));
});

test('contrast ratio is symmetric and preserves fractional precision near WCAG boundaries',()=>{
  const nearBoundary=mod.colorContrastRatio('#777777','#FFFFFF');
  assert.ok(Math.abs(nearBoundary-4.478089453577214)<1e-12);
  assert.ok(nearBoundary<4.5);
  assert.ok(nearBoundary>4.47);
  assert.equal(mod.colorContrastRatio('#FFFFFF','#777777'),nearBoundary);
  assert.equal(mod.colorContrastRatio('#000000','#FFFFFF'),21);
  assert.equal(mod.colorContrastRatio('#FFFFFF','#FFFFFF'),1);
  assert.equal(mod.colorContrastRatio('#000000','#000000'),1);
});

test('contrastTextColor selects the higher-contrast neutral around the crossover',()=>{
  assert.equal(mod.contrastTextColor('#757575'),'#FFFFFF');
  assert.equal(mod.contrastTextColor('#777777'),'#000000');
  assert.equal(mod.contrastTextColor('not-a-color'),'#FFFFFF');
});

test('contrastSafeColor validates surfaces, clamps requested ratios and uses the nearest passing grayscale',()=>{
  assert.equal(mod.contrastSafeColor('#CCCCCC',['#FFFFFF'],4.5),'#767676');
  const adjusted=mod.contrastSafeColor('#CCCCCC',['#FFFFFF'],4.5);
  assert.ok(mod.colorContrastRatio(adjusted,'#FFFFFF')>=4.5);
  assert.equal(mod.contrastSafeColor('#123456',[],4.5),'#123456');
  assert.equal(mod.contrastSafeColor('invalid',['#FFFFFF']),'#000000');
  assert.equal(mod.contrastSafeColor('#123456',['not-a-color']),'#123456');
  const clampedLow=mod.contrastSafeColor('#777777',['#FFFFFF'],0.1);
  assert.equal(clampedLow,'#777777');
  const clampedHigh=mod.contrastSafeColor('#777777',['#FFFFFF'],Infinity);
  assert.ok(mod.colorContrastRatio(clampedHigh,'#FFFFFF')>=4.5);
});

test('contrastSafeColor selects a neutral fallback when multiple surfaces make the requested ratio impossible',()=>{
  const safe=mod.contrastSafeColor('#777777',['#000000','#FFFFFF'],7);
  assert.ok(['#000000','#FFFFFF'].includes(safe));
  assert.ok(mod.colorContrastRatio(safe,'#000000')>=1);
  assert.ok(mod.colorContrastRatio(safe,'#FFFFFF')>=1);
});
