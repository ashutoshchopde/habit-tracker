'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');

let createBackupStore;
const ready=import('../src/stores/backup-store.mjs').then(module=>{
  ({createBackupStore}=module);
});

function makeStorage(initial={},overrides={}){
  const values=new Map(Object.entries(initial));
  return {
    values,
    async flush(){if(overrides.flush) await overrides.flush();},
    getItem(key){return values.has(key)?values.get(key):null;},
    async applyBatch(batch){
      if(overrides.applyBatch) await overrides.applyBatch(batch,values);
      for(const key of batch.removeKeys||[]) values.delete(key);
      for(const [key,value] of batch.setEntries||[]) values.set(key,String(value));
    }
  };
}
const keys={latestKey:'latest',previousKey:'previous',timestampKey:'timestamp',failedKey:'failed'};
const quietLogger={warn(){}};

test('backup snapshot writes serialize suppliers and preserve latest/previous ordering',async()=>{
  await ready;
  const storage=makeStorage({latest:'{"version":0}'});
  const store=createBackupStore(storage,keys,{logger:quietLogger,now:()=>123});
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const order=[];
  const first=store.writeSnapshot(async()=>{
    order.push('first-start');
    await gate;
    order.push('first-finish');
    return {version:1};
  });
  const second=store.writeSnapshot(()=>{
    order.push('second-start');
    return {version:2};
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(order,['first-start']);
  release();
  assert.deepEqual(await Promise.all([first,second]),[true,true]);
  assert.deepEqual(order,['first-start','first-finish','second-start']);
  assert.deepEqual(JSON.parse(storage.getItem('latest')),{version:2});
  assert.deepEqual(JSON.parse(storage.getItem('previous')),{version:1});
});

test('metadata and previous-slot rotation failures mark the backup state degraded',async()=>{
  await ready;
  let failTimestamp=true;
  const metadataStorage=makeStorage({},{
    applyBatch(batch){
      if(failTimestamp&&(batch.setEntries||[]).some(([key])=>key==='timestamp')){
        failTimestamp=false;
        throw new Error('timestamp write failed');
      }
    }
  });
  const metadataStore=createBackupStore(metadataStorage,keys,{logger:quietLogger,now:()=>456});
  assert.equal(await metadataStore.writeSnapshot({version:1}),true);
  assert.equal(metadataStorage.getItem('latest'),'{"version":1}');
  assert.equal(metadataStorage.getItem('failed'),'1');

  const rotationStorage=makeStorage({latest:'{"version":0}'},{
    applyBatch(batch){
      if((batch.setEntries||[]).some(([key])=>key==='previous')){
        throw new Error('previous slot unavailable');
      }
    }
  });
  const rotationStore=createBackupStore(rotationStorage,keys,{logger:quietLogger});
  assert.equal(await rotationStore.writeSnapshot({version:1}),true);
  assert.equal(rotationStorage.getItem('latest'),'{"version":1}');
  assert.equal(rotationStorage.getItem('failed'),'1');
});

test('lastSavedAt accepts only a complete safe nonnegative integer timestamp',async()=>{
  await ready;
  const storage=makeStorage({timestamp:'123'});
  const store=createBackupStore(storage,keys,{logger:quietLogger});
  assert.equal(store.lastSavedAt(),123);
  for(const value of ['123abc','-1','1.5','9007199254740992','']){
    storage.values.set('timestamp',value);
    assert.equal(store.lastSavedAt(),0,value+' must not be partially parsed');
  }
  storage.values.delete('timestamp');
  assert.equal(store.lastSavedAt(),0);
});
