'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

let isRestActivityRecord;
before(async()=>{
  ({isRestActivityRecord}=await import(pathToFileURL(
    path.join(__dirname,'..','src','utils','activity-semantics.mjs')
  ).href));
});

test('planned rest remains excused while Busy, Sick and Forgot skip tags remain eligible misses',()=>{
  assert.equal(isRestActivityRecord({status:'skipped',reason:'Rest'}),true);
  assert.equal(isRestActivityRecord({status:'skipped',reason:'Rest day'}),true);
  assert.equal(isRestActivityRecord({status:'skipped',reason:null}),true,
    'Legacy untagged skipped records retain their historical rest-day meaning');
  for(const reason of ['Busy','Sick','Forgot']){
    assert.equal(isRestActivityRecord({status:'skipped',reason}),false,reason+' must count as a missed opportunity');
  }
});

test('non-skipped records are never interpreted as rest days',()=>{
  assert.equal(isRestActivityRecord(null),false);
  assert.equal(isRestActivityRecord({status:'completed',reason:'Rest day'}),false);
  assert.equal(isRestActivityRecord({status:'partial',reason:'Busy'}),false);
});

test('unknown legacy skip reasons preserve the previous rest-day interpretation',()=>{
  assert.equal(isRestActivityRecord({status:'skipped',reason:'Personal rest'}),true);
});
