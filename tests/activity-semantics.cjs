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


test('CSV skip labels distinguish planned rest from reason-aware missed skips',()=>{
  const {getSkippedActivityLabel}=require('../src/utils/activity-semantics.mjs');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:'Rest'}),'Rest day');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:'Rest day'}),'Rest day');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:null}),'Rest day',
    'Legacy untagged skipped records remain rest days');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:'Personal rest'}),'Rest day',
    'Unknown legacy reasons preserve their prior rest-day interpretation');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:'Busy'}),'Skipped: Busy');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:'Sick'}),'Skipped: Sick');
  assert.equal(getSkippedActivityLabel({status:'skipped',reason:'Forgot'}),'Skipped: Forgot');
  assert.equal(getSkippedActivityLabel({status:'completed',reason:'Busy'}),'');
  assert.equal(getSkippedActivityLabel(null),'');
});


test('activity credit keeps binary partials at half credit and measured progress proportional',()=>{
  const {getActivityCredit}=require('../src/utils/activity-semantics.mjs');
  assert.equal(getActivityCredit({status:'completed'},'binary',null),1);
  assert.equal(getActivityCredit({status:'partial'},'binary',null),0.5);
  assert.equal(getActivityCredit({status:'skipped'},'binary',null),0);
  assert.equal(getActivityCredit({status:'missed'},'binary',null),0);
  assert.equal(getActivityCredit({status:'partial',value:25},'quantitative',100),0.25);
  assert.equal(getActivityCredit({status:'completed',value:150},'quantitative',100),1);
  assert.equal(getActivityCredit({status:'partial',durationSeconds:30},'timer',60),0.5);
  assert.equal(getActivityCredit({status:'partial',value:10},'quantitative',0),0.5,
    'Legacy partial records without a usable measurement retain the binary fallback');
});
