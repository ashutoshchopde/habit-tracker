'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {
  DEFAULT_RECORD_COUNTS,MAX_RECORDS,DEFAULT_PAYLOAD_BYTES,
  parseCounts,boundedInteger,median,readConfig,summarize
}=require('../scripts/benchmark-vault.cjs');

test('vault benchmark defaults to bounded synthetic datasets',()=>{
  assert.deepEqual(parseCounts(),[100,1000,5000,10000]);
  assert.equal(DEFAULT_RECORD_COUNTS,'100,1000,5000,10000');
  assert.equal(DEFAULT_PAYLOAD_BYTES,256);
});

test('vault benchmark rejects malformed, duplicate and excessive record counts',()=>{
  assert.deepEqual(parseCounts('0, 25, 250'),[0,25,250]);
  assert.throws(()=>parseCounts(''),/non-negative integers/);
  assert.throws(()=>parseCounts('1,nope'),/non-negative integers/);
  assert.throws(()=>parseCounts('1,1'),/duplicates/);
  assert.throws(()=>parseCounts(String(MAX_RECORDS+1)),/between 0 and/);
});

test('vault benchmark validates sample and payload bounds',()=>{
  assert.equal(boundedInteger(undefined,3,'SAMPLES',1,7),3);
  assert.equal(boundedInteger('5',3,'SAMPLES',1,7),5);
  assert.throws(()=>boundedInteger('0',3,'SAMPLES',1,7),/between 1 and 7/);
  assert.throws(()=>boundedInteger('1.2',3,'SAMPLES',1,7),/must be an integer/);
});

test('vault benchmark reads environment configuration',()=>{
  assert.deepEqual(readConfig({
    VAULT_BENCHMARK_RECORD_COUNTS:'10,20',
    VAULT_BENCHMARK_SAMPLES:'2',
    VAULT_BENCHMARK_PAYLOAD_BYTES:'128'
  }),{recordCounts:[10,20],samples:2,payloadBytes:128});
});

test('vault benchmark median validates and does not mutate input',()=>{
  const values=[9,1,5];
  assert.equal(median(values),5);
  assert.deepEqual(values,[9,1,5]);
  assert.equal(median([10,2,4,8]),6);
  assert.throws(()=>median([]),/non-empty array/);
});

test('vault benchmark summarizes crypto and storage instrumentation',()=>{
  assert.deepEqual(summarize([1,3,2]),{count:3,totalMs:6,medianMs:2,maxMs:3});
  assert.deepEqual(summarize([]),{count:0,totalMs:0,medianMs:null,maxMs:null});
});
