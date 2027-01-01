'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {
  DEFAULT_RECORD_COUNTS,
  MAX_RECORDS,
  MAX_PAYLOAD_BYTES,
  parseRecordCounts,
  parseBoundedInteger,
  readConfig,
  median,
  summarizeSamples
}=require('../scripts/benchmark-storage.cjs');

test('storage benchmark defaults to a bounded synthetic dataset',()=>{
  assert.deepEqual(parseRecordCounts(),[0,1000,5000,10000]);
  assert.equal(DEFAULT_RECORD_COUNTS,'0,1000,5000,10000');
});

test('storage benchmark validates record-count lists',()=>{
  assert.deepEqual(parseRecordCounts('0, 25, 250'),[0,25,250]);
  assert.throws(()=>parseRecordCounts(''),/non-negative integers/);
  assert.throws(()=>parseRecordCounts('0,one'),/non-negative integers/);
  assert.throws(()=>parseRecordCounts('0,0'),/duplicates/);
  assert.throws(()=>parseRecordCounts(String(MAX_RECORDS+1)),/between 0 and/);
});

test('storage benchmark validates sample and payload limits',()=>{
  assert.equal(parseBoundedInteger(undefined,3,'BENCHMARK_SAMPLES',1,7),3);
  assert.equal(parseBoundedInteger('5',3,'BENCHMARK_SAMPLES',1,7),5);
  assert.throws(()=>parseBoundedInteger('0',3,'BENCHMARK_SAMPLES',1,7),/between 1 and 7/);
  assert.throws(()=>parseBoundedInteger('1.5',3,'BENCHMARK_SAMPLES',1,7),/must be an integer/);
  assert.throws(()=>parseBoundedInteger(String(MAX_PAYLOAD_BYTES+1),256,'BENCHMARK_PAYLOAD_BYTES',0,MAX_PAYLOAD_BYTES),/between 0 and/);
});

test('storage benchmark reads explicit environment configuration',()=>{
  assert.deepEqual(readConfig({
    BENCHMARK_RECORD_COUNTS:'0,50',
    BENCHMARK_SAMPLES:'2',
    BENCHMARK_PAYLOAD_BYTES:'128'
  }),{
    recordCounts:[0,50],
    samples:2,
    payloadBytes:128
  });
});

test('median handles odd and even sample counts without mutating input',()=>{
  const odd=[9,1,5];
  assert.equal(median(odd),5);
  assert.deepEqual(odd,[9,1,5]);
  assert.equal(median([10,2,4,8]),6);
  assert.throws(()=>median([]),/non-empty array/);
  assert.throws(()=>median([1,Number.NaN]),/finite non-negative/);
});

test('storage benchmark reports medians and ignores unavailable paint timings',()=>{
  const summary=summarizeSamples([
    {firstContentfulPaintMs:10,domContentLoadedMs:20,loadEventEndMs:30,appReadyMs:40},
    {firstContentfulPaintMs:null,domContentLoadedMs:22,loadEventEndMs:32,appReadyMs:42},
    {firstContentfulPaintMs:14,domContentLoadedMs:24,loadEventEndMs:34,appReadyMs:44}
  ]);
  assert.deepEqual(summary,{
    firstContentfulPaintMs:12,
    domContentLoadedMs:22,
    loadEventEndMs:32,
    appReadyMs:42
  });
});
