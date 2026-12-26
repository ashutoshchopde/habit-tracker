'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseBoundedJson}=require('../src/utils/bounded-json.mjs');

test('bounded JSON parser accepts normal backup JSON and braces inside escaped strings',()=>{
  const parsed=parseBoundedJson('{"meta":{"habits":[]},"note":"quoted \\"brace } and bracket ]\\""}');
  assert.equal(parsed.meta.habits.length,0);
  assert.equal(parsed.note,'quoted "brace } and bracket ]"');
});

test('bounded JSON parser measures UTF-8 bytes before parsing',()=>{
  const source='{"value":"é"}';
  assert.equal(Buffer.byteLength(source,'utf8'),13);
  assert.throws(()=>parseBoundedJson(source,{maxBytes:12}),/maximum byte limit/);
  assert.deepEqual(parseBoundedJson(source,{maxBytes:13}),{value:'é'});
});

test('bounded JSON parser rejects excessive nesting before JSON.parse',()=>{
  const source='['.repeat(65)+'0'+']'.repeat(65);
  assert.throws(()=>parseBoundedJson(source,{maxDepth:64}),/nesting depth/);
  assert.deepEqual(parseBoundedJson(source,{maxDepth:65}),JSON.parse(source));
});

test('bounded JSON parser rejects excessive structural tokens and mismatched containers',()=>{
  assert.throws(()=>parseBoundedJson('[0,0,0]',{maxTokens:4}),/token count/);
  assert.throws(()=>parseBoundedJson('[}',{}),/mismatched container/);
});

test('bounded JSON parser validates configured limits',()=>{
  assert.throws(()=>parseBoundedJson('{}',{maxBytes:0}),/Invalid JSON maxBytes limit/);
  assert.throws(()=>parseBoundedJson({}),/must be text/);
});
