'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
let createActivityHistorySnapshotStore;
const ready=import('../src/stores/activity-history-snapshot-store.mjs')
  .then(module=>{createActivityHistorySnapshotStore=module.createActivityHistorySnapshotStore;});

function createStorage(entries=[]){
  const values=new Map(entries);
  const revisions=new Map();
  const calls={prefixReads:[]};
  function touch(key){
    for(const prefix of ['ht:a:','ht:d:']){
      if(key.startsWith(prefix)) revisions.set(prefix,(revisions.get(prefix)||0)+1);
    }
  }
  return {
    values,calls,
    get length(){return values.size;},
    key(index){return [...values.keys()][index]??null;},
    getItem(key){return values.has(key)?values.get(key):null;},
    setItem(key,value){values.set(String(key),String(value));touch(String(key));},
    removeItem(key){values.delete(key);touch(String(key));},
    keys(){return [...values.keys()];},
    revisionForPrefixes(prefixes){
      return prefixes.map(prefix=>prefix+':'+(revisions.get(prefix)||0)).join('|');
    },
    async getItemsByPrefixAsync(prefix){
      calls.prefixReads.push(prefix);
      return new Map([...values].filter(([key])=>key.startsWith(prefix)));
    }
  };
}

function createActivity(habitId,date,status='completed'){
  return {habitId,date,schemaVersion:1,status,source:'app',value:null,durationSeconds:null,
    completedAt:null,createdAt:null,updatedAt:'2026-12-17T08:00:00.000Z',reason:null};
}

function createActivityAdapter(recordsByHabit,options={}){
  const calls=[];
  return {
    calls,
    async listForHabitAsync(habitId){
      calls.push(habitId);
      if(options.beforeRead) await options.beforeRead(habitId);
      return recordsByHabit.get(habitId)||[];
    },
    listForHabit(habitId){
      if(options.throwOnSync) throw new Error('synchronous history read must not be used');
      return recordsByHabit.get(habitId)||[];
    }
  };
}

test('snapshot loader validates dependencies and habit identifiers',async()=>{
  await ready;
  assert.throws(()=>createActivityHistorySnapshotStore(null,{}),/storage revisions/);
  assert.throws(()=>createActivityHistorySnapshotStore(createStorage(),{}),/ActivityStore/);
  const storage=createStorage();
  const activityStore=createActivityAdapter(new Map());
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  const loaded=await loader.loadForHabits([{id:'../invalid'},{id:'valid-habit'}]);
  assert.equal(loaded.loaded,true);
  assert.deepEqual(activityStore.calls,['valid-habit']);
});

test('snapshot loader disables caching when an adapter cannot report scoped revisions',async()=>{
  await ready;
  const storage=createStorage();
  delete storage.revisionForPrefixes;
  const activityStore=createActivityAdapter(new Map([
    ['legacy_adapter',[createActivity('legacy_adapter','2026-12-01')]]
  ]));
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  const result=await loader.loadForHabits([{id:'legacy_adapter'}]);
  assert.deepEqual(result,{loaded:false,unsupported:true,revision:null});
  assert.equal(loader.getActivityRecord('legacy_adapter','2026-12-01'),undefined);
  assert.equal(loader.revision,null);
});

test('snapshot loader batches scoped activity and legacy reads and exposes indexed lookups',async()=>{
  await ready;
  const records=new Map([
    ['habit_one',[createActivity('habit_one','2026-12-17'),createActivity('habit_one','2026-12-02','skipped')]],
    ['habit_two',[createActivity('habit_two','2026-11-03')]]
  ]);
  const storage=createStorage([
    ['ht:d:habit_one:2026-12','5'],
    ['ht:d:habit_one:2026-11','2'],
    ['ht:d:habit_two:2026-11','a'],
    ['ht:d:habit_two:2026-13','9'],
    ['ht:d:habit_one:2026-10','invalid-mask']
  ]);
  const activityStore=createActivityAdapter(records,{throwOnSync:true});
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  const result=await loader.loadForHabits([{id:'habit_one'},{id:'habit_two'},{id:'habit_one'}]);
  assert.equal(result.loaded,true);
  assert.equal(result.reused,false);
  assert.deepEqual(activityStore.calls,['habit_one','habit_two']);
  assert.deepEqual(storage.calls.prefixReads.sort(),['ht:d:habit_one:','ht:d:habit_two:']);
  assert.equal(loader.getActivityRecord('habit_one','2026-12-17').status,'completed');
  assert.equal(loader.getActivityRecord('habit_one','2026-12-02').status,'skipped');
  assert.equal(loader.getActivityRecord('habit_one','2026-12-03'),null,
    'a loaded history snapshot must distinguish a missing record from an unloaded habit');
  assert.equal(loader.getActivityRecord('unknown','2026-12-17'),undefined);
  assert.deepEqual([...loader.getActivityMap('habit_one').keys()].sort(),['2026-12-02','2026-12-17']);
  assert.equal(loader.getLegacyMask('habit_one','2026-12'),5);
  assert.equal(loader.getLegacyMask('habit_one','2026-11'),2);
  assert.equal(loader.getLegacyMask('habit_one','2026-09'),0);
  assert.equal(loader.getLegacyMask('habit_one','2026-13'),null);
  assert.equal(loader.revision!==null,true);
});

test('snapshot loader reuses unaffected history and invalidates the whole snapshot when history changes',async()=>{
  await ready;
  const storage=createStorage([['ht:d:habit_one:2026-12','5']]);
  const activityStore=createActivityAdapter(new Map([
    ['habit_one',[createActivity('habit_one','2026-12-17')]],
    ['habit_two',[createActivity('habit_two','2026-12-18')]]
  ]));
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  await loader.loadForHabits([{id:'habit_one'}]);
  await loader.loadForHabits([{id:'habit_one'},{id:'habit_two'}]);
  assert.deepEqual(activityStore.calls,['habit_one','habit_two'],
    'loading another habit should retain previously loaded snapshots at the same revision');
  assert.equal(loader.getActivityRecord('habit_one','2026-12-17').status,'completed');
  storage.setItem('ht:d:habit_one:2026-12','7');
  assert.equal(loader.getActivityRecord('habit_one','2026-12-17'),undefined,
    'a matching storage revision change must invalidate the old activity snapshot');
  assert.equal(loader.getLegacyMask('habit_one','2026-12'),null);
  assert.equal(loader.revision,null);
});

test('snapshot loader retries when scoped history changes during an asynchronous read',async()=>{
  await ready;
  const storage=createStorage([['ht:d:habit_one:2026-12','1']]);
  let changed=false;
  const base=storage.getItemsByPrefixAsync.bind(storage);
  storage.getItemsByPrefixAsync=async prefix=>{
    const entries=await base(prefix);
    if(!changed){
      changed=true;
      storage.setItem('ht:d:habit_one:2026-12','3');
    }
    return entries;
  };
  const activityStore=createActivityAdapter(new Map([
    ['habit_one',[createActivity('habit_one','2026-12-01')]]
  ]));
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  const result=await loader.loadForHabits([{id:'habit_one'}]);
  assert.equal(result.loaded,true);
  assert.equal(loader.getLegacyMask('habit_one','2026-12'),3,
    'the loader must retry instead of publishing a snapshot assembled across revisions');
  assert.equal(storage.calls.prefixReads.length,2);
});

test('a superseded snapshot load cannot replace a newer request',async()=>{
  await ready;
  const storage=createStorage();
  let releaseFirst;
  const gate=new Promise(resolve=>{releaseFirst=resolve;});
  let firstStarted=false;
  const activityStore=createActivityAdapter(new Map([
    ['habit_one',[createActivity('habit_one','2026-12-01')]],
    ['habit_two',[createActivity('habit_two','2026-12-02')]]
  ]),{
    beforeRead:async habitId=>{
      if(habitId==='habit_one'){
        firstStarted=true;
        await gate;
      }
    }
  });
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  const older=loader.loadForHabits([{id:'habit_one'}]);
  while(!firstStarted) await new Promise(resolve=>setImmediate(resolve));
  const newer=await loader.loadForHabits([{id:'habit_two'}]);
  assert.equal(newer.loaded,true);
  releaseFirst();
  const stale=await older;
  assert.equal(stale.stale,true);
  assert.equal(loader.getActivityRecord('habit_two','2026-12-02').status,'completed');
  assert.equal(loader.getActivityRecord('habit_one','2026-12-01'),undefined);
});

test('snapshot loader falls back to synchronous prefix enumeration for legacy storage adapters',async()=>{
  await ready;
  const storage=createStorage([
    ['ht:d:legacy_one:2026-12','9']
  ]);
  delete storage.getItemsByPrefixAsync;
  const activityStore=createActivityAdapter(new Map([
    ['legacy_one',[createActivity('legacy_one','2026-12-09')]]
  ]));
  const loader=createActivityHistorySnapshotStore(storage,activityStore);
  await loader.loadForHabits([{id:'legacy_one'}]);
  assert.equal(loader.getLegacyMask('legacy_one','2026-12'),9);
  assert.equal(loader.getActivityRecord('legacy_one','2026-12-09').status,'completed');
});
