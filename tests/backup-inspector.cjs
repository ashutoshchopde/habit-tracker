'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createBackupInspector}=require('../src/utils/backup-inspector.mjs');
const {MAX_BACKUP_FILE_BYTES}=require('../src/utils/bounded-json.mjs');

const keys={
  metaKey:'ht:meta:v1',latestKey:'ht:autobackup_1',previousKey:'ht:autobackup_2',
  timestampKey:'ht:backup_at',failedKey:'ht:backup_failed',
  dataPrefix:'ht:d:',notePrefix:'ht:n:',activityPrefix:'ht:a:',goalPrefix:'ht:g:'
};
function inspect(raw){
  const values=new Map([[keys.latestKey,raw]]);
  const storage={keys:()=>[keys.latestKey],getItem:key=>values.get(key)||null};
  const sanitize=parsed=>{
    if(!parsed||!parsed.meta||!Array.isArray(parsed.meta.habits)) return null;
    for(const section of ['data','notes','activities','goalEvents']){
      if(parsed[section]!==undefined&&(!parsed[section]||typeof parsed[section]!=='object'||Array.isArray(parsed[section]))) return null;
    }
    return {
      meta:{habits:parsed.meta.habits,todos:[]},
      data:parsed.data||{},notes:parsed.notes||{},activities:parsed.activities||{},goalEvents:parsed.goalEvents||{}
    };
  };
  return createBackupInspector(storage,sanitize,keys).inspectSlot(keys.latestKey,'Latest snapshot');
}

test('backup inspector accepts a structurally valid, bounded snapshot',()=>{
  const result=inspect(JSON.stringify({meta:{habits:[]},data:{},notes:{},activities:{},goalEvents:{}}));
  assert.equal(result.valid,true);
  assert.equal(result.habitCount,0);
});

test('backup inspector rejects snapshots over the UTF-8 byte limit',()=>{
  const raw=' '.repeat(MAX_BACKUP_FILE_BYTES+1);
  const result=inspect(raw);
  assert.equal(result.available,true);
  assert.equal(result.valid,false);
  assert.equal(result.clean,null);
});

test('backup inspector rejects pathological nesting before inspecting snapshot records',()=>{
  const nested='['.repeat(65)+'0'+']'.repeat(65);
  const result=inspect('{"meta":{"habits":[]},"unused":'+nested+'}');
  assert.equal(result.valid,false);
  assert.equal(result.clean,null);
});

test('backup inspector rejects array-shaped history sections rather than counting their indices',()=>{
  const result=inspect('{"meta":{"habits":[]},"data":[]}');
  assert.equal(result.valid,false);
  assert.equal(result.clean,null);
});
