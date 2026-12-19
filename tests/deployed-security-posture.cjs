'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const packageJson = require('../package.json');
const { parseReleaseVersion } = require('./deployed-security-headers.cjs');

test('deployed release-version asset must match the generated repository release',()=>{
  const source='export const HabitTrackerBuild = Object.freeze({version:'+JSON.stringify(packageJson.version)+'});';
  assert.equal(parseReleaseVersion(source),packageJson.version);
});

test('deployed release-version asset rejects the raw-source development marker',()=>{
  const source="export const HabitTrackerBuild = Object.freeze({version:'development'});";
  assert.throws(()=>parseReleaseVersion(source),/reports "development"/);
});

test('deployed release-version asset rejects stale or unexpected versions',()=>{
  const source='export const HabitTrackerBuild = Object.freeze({version:"99.0.0"});';
  assert.throws(()=>parseReleaseVersion(source),/does not match repository package.json/);
});

test('deployed release-version asset rejects malformed exports',()=>{
  assert.throws(()=>parseReleaseVersion('export const build = {version:"6.0.0"};'),/valid HabitTrackerBuild version export/);
});
