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
  assert.equal(Buffer.byteLength(source,'utf8'),14);
  assert.throws(()=>parseBoundedJson(source,{maxBytes:13}),/maximum byte limit/);
  assert.deepEqual(parseBoundedJson(source,{maxBytes:14}),{value:'é'});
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


test('bounded JSON parser checks object nesting at the configured boundary',()=>{
  const source='{"a":'.repeat(65)+'0'+'}'.repeat(65);
  assert.throws(()=>parseBoundedJson(source,{maxDepth:64}),/nesting depth/);
  assert.deepEqual(parseBoundedJson(source,{maxDepth:65}),JSON.parse(source));
});

test('bounded JSON parser detects duplicate object keys, including escaped-equivalent names',()=>{
  assert.throws(()=>parseBoundedJson('{"habit":1,"habit":2}'),/duplicate object key: habit/);
  assert.throws(()=>parseBoundedJson('{"a":1,"\\u0061":2}'),/duplicate object key: a/);
  assert.deepEqual(parseBoundedJson('{"outer":{"name":"first"},"inner":{"name":"second"}}'),{
    outer:{name:'first'},inner:{name:'second'}
  });
});

test('bounded JSON parser safely preserves prototype-named keys as own data properties',()=>{
  const parsed=parseBoundedJson('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}');
  assert.equal(Object.getPrototypeOf(parsed),Object.prototype);
  assert.equal(Object.hasOwn(parsed,'__proto__'),true);
  assert.equal(Object.getOwnPropertyDescriptor(parsed,'__proto__').value.polluted,true);
  assert.equal(Object.hasOwn(parsed,'constructor'),true);
  assert.equal({}.polluted,undefined);
});

test('bounded JSON parser rejects zero depth and token limits',()=>{
  assert.throws(()=>parseBoundedJson('[]',{maxDepth:0}),/Invalid JSON maxDepth limit/);
  assert.throws(()=>parseBoundedJson('[]',{maxTokens:0}),/Invalid JSON maxTokens limit/);
});

test('byte, depth and token guards fail before invoking the final JSON.parse',()=>{
  const originalParse=JSON.parse;
  let parseCalled=false;
  JSON.parse=function(){
    parseCalled=true;
    throw new Error('JSON.parse must not run after a preflight limit failure');
  };
  try{
    assert.throws(()=>parseBoundedJson('['.repeat(5)+'0'+']'.repeat(5),{maxBytes:4}),/maximum byte limit/);
    assert.equal(parseCalled,false,'byte guard must reject before JSON.parse');
    assert.throws(()=>parseBoundedJson('['.repeat(5)+'0'+']'.repeat(5),{maxDepth:4}),/nesting depth/);
    assert.equal(parseCalled,false,'depth guard must reject before JSON.parse');
    assert.throws(()=>parseBoundedJson('[0,0,0,0]',{maxTokens:4}),/token count/);
    assert.equal(parseCalled,false,'array token guard must reject before JSON.parse');
    const nestedObjectSource='{"a":'.repeat(5)+'0'+'}'.repeat(5);
    assert.throws(()=>parseBoundedJson(nestedObjectSource,{maxDepth:4}),/nesting depth/);
    assert.equal(parseCalled,false,'object depth guard must reject without parsing earlier object keys');
    assert.throws(()=>parseBoundedJson('{"a":0,"b":0}',{maxTokens:4}),/token count/);
    assert.equal(parseCalled,false,'object token guard must reject without parsing earlier object keys');
  }finally{
    JSON.parse=originalParse;
  }
});
