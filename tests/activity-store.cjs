'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');

let HabitActivityStore;
const moduleReady = import('../src/stores/activity-store.mjs').then(module => {
  HabitActivityStore = module.HabitActivityStore;
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

function createMemoryStorage(entries = []) {
  const values = new Map(entries);
  return {
    get length(){ return values.size; },
    key(index){ return [...values.keys()][index] ?? null; },
    getItem(key){ return values.has(key) ? values.get(key) : null; },
    setItem(key,value){ values.set(String(key),String(value)); },
    removeItem(key){ values.delete(key); },
    values
  };
}

function activity(overrides = {}) {
  return {
    schemaVersion:1,
    status:'completed',
    source:'app',
    value:null,
    durationSeconds:null,
    completedAt:'2026-12-17T08:00:00.000Z',
    createdAt:'2026-12-17T08:00:00.000Z',
    updatedAt:'2026-12-17T08:00:00.000Z',
    reason:null,
    ...overrides
  };
}

test('ActivityStore exposes immutable versioned identifiers and sanitizes valid activity records',()=>{
  assert.equal(HabitActivityStore.SCHEMA_VERSION,1);
  assert.equal(HabitActivityStore.ACTIVITY_PREFIX,'ht:a:');
  const clean=HabitActivityStore.sanitizeEntry(activity({
    completedInSlot:'morning'
  }));
  assert.deepEqual(clean,activity({completedInSlot:'morning'}));
  assert.equal(Object.isFrozen(HabitActivityStore),true);
});

test('ActivityStore rejects invalid statuses, sources, quantities, durations, timestamps and completion slots',()=>{
  assert.equal(HabitActivityStore.sanitizeEntry(activity({status:'pending'})),null);
  assert.equal(HabitActivityStore.sanitizeEntry(activity({source:'remote'})),null);
  assert.equal(HabitActivityStore.sanitizeEntry(activity({value:-1})),null);
  assert.equal(HabitActivityStore.sanitizeEntry(activity({durationSeconds:86401})),null);
  assert.equal(HabitActivityStore.sanitizeEntry(activity({updatedAt:'not-a-date'})),null);
  assert.equal(HabitActivityStore.sanitizeEntry(activity({completedInSlot:'overnight'})),null);
  assert.equal(HabitActivityStore.sanitizeEntry(activity({
    status:'partial',completedInSlot:'morning'
  })),null);
});

test('activity buckets require a supported schema and valid day numbers for the requested calendar month',()=>{
  const valid={
    schemaVersion:1,
    days:{
      1:activity(),
      17:activity({status:'skipped',source:'widget',completedAt:null})
    }
  };
  assert.equal(Object.keys(HabitActivityStore.sanitizeBucket(valid,'2026-12').days).length,2);
  assert.equal(
    Object.keys(HabitActivityStore.sanitizeBucket(valid,'2026-11').days).length,2,
    'A bucket has no month metadata; the month argument validates the maximum day only'
  );
  assert.equal(HabitActivityStore.sanitizeBucket({
    schemaVersion:1,days:{31:activity()}
  },'2026-11'),null);
  assert.equal(HabitActivityStore.sanitizeBucket({
    schemaVersion:1,days:{29:activity()}
  },'2025-02'),null);
  assert.equal(HabitActivityStore.sanitizeBucket({
    schemaVersion:1,days:{1:activity()}
  },'2026-13'),null);
  assert.equal(HabitActivityStore.sanitizeBucket({
    schemaVersion:2,days:{}
  },'2026-12'),null);
});

test('ActivityStore persists, retrieves, lists, sanitizes and removes records in the injected storage adapter',()=>{
  const storage=createMemoryStorage();
  const store=HabitActivityStore.createActivityStore(storage);
  const first=store.set({
    habitId:'habit_one',date:'2026-12-17',...activity()
  });
  store.set({
    habitId:'habit_one',date:'2026-12-18',
    ...activity({status:'partial',value:250,durationSeconds:null})
  });
  store.set({
    habitId:'habit_two',date:'2026-12-17',...activity()
  });
  assert.equal(first.habitId,'habit_one');
  assert.equal(first.date,'2026-12-17');
  assert.equal(store.get('habit_one','2026-12-17').status,'completed');
  assert.deepEqual(store.listForHabit('habit_one').map(item=>item.date),[
    '2026-12-17','2026-12-18'
  ]);
  const key='ht:a:habit_one:2026-12';
  const clean=store.sanitizeBucketString(storage.getItem(key),'2026-12');
  assert.equal(Object.keys(JSON.parse(clean).days).length,2);
  store.remove('habit_one','2026-12-17');
  assert.equal(store.get('habit_one','2026-12-17'),null);
  assert.equal(store.get('habit_one','2026-12-18').status,'partial');
});

test('legacy bitmask migration creates activity entries while preserving source masks and existing records',()=>{
  const storage=createMemoryStorage([
    ['ht:d:legacy-one:2025-01','5'],
    ['ht:d:legacy-one:2025-02','2']
  ]);
  const store=HabitActivityStore.createActivityStore(storage,{
    now:()=>new Date('2025-03-01T12:00:00.000Z')
  });
  store.set({
    habitId:'legacy-one',date:'2025-01-03',
    ...activity({status:'skipped',source:'widget',completedAt:null,createdAt:null})
  });
  const first=store.migrateLegacyCompletions([{id:'legacy-one'}],false);
  assert.deepEqual(first,{migrated:2,preserved:1,buckets:2,alreadyMigrated:false});
  assert.equal(store.get('legacy-one','2025-01-01').source,'legacy');
  assert.equal(store.get('legacy-one','2025-01-03').status,'skipped');
  assert.equal(store.get('legacy-one','2025-02-02').status,'completed');
  assert.equal(storage.getItem('ht:d:legacy-one:2025-01'),'5');
  assert.equal(storage.getItem('ht:d:legacy-one:2025-02'),'2');
  const retry=store.migrateLegacyCompletions([{id:'legacy-one'}],false);
  assert.deepEqual(retry,{migrated:0,preserved:3,buckets:2,alreadyMigrated:false});
  assert.equal(store.migrateLegacyCompletions([],true).alreadyMigrated,true);
});

test('legacy migration can retry after a partial storage write without duplicating existing activity',()=>{
  const values=new Map([
    ['ht:d:retry-one:2025-01','1'],
    ['ht:d:retry-two:2025-02','1']
  ]);
  let activityWrites=0;
  let shouldFail=true;
  const storage={
    get length(){ return values.size; },
    key(index){ return [...values.keys()][index] ?? null; },
    getItem(key){ return values.has(key) ? values.get(key) : null; },
    setItem(key,value){
      if(key.startsWith('ht:a:')&&shouldFail&&++activityWrites===2){
        throw new Error('simulated quota error');
      }
      values.set(String(key),String(value));
    },
    removeItem(key){ values.delete(key); }
  };
  const store=HabitActivityStore.createActivityStore(storage,{
    now:()=>new Date('2025-03-01T12:00:00.000Z')
  });
  assert.throws(()=>store.migrateLegacyCompletions([
    {id:'retry-one'},{id:'retry-two'}
  ]),/simulated quota error/);
  shouldFail=false;
  const retry=store.migrateLegacyCompletions([{id:'retry-one'},{id:'retry-two'}]);
  assert.deepEqual(retry,{migrated:2,preserved:0,buckets:2,alreadyMigrated:false});
  assert.equal(store.listForHabit('retry-one').length,1);
  assert.equal(store.listForHabit('retry-two').length,1);
});

test('legacy migration honors its injected prefix and rejects quota writes with a stable error',()=>{
  const storage=createMemoryStorage([['custom:custom-one:2025-01','1']]);
  const store=HabitActivityStore.createActivityStore(storage,{
    legacyPrefix:'custom:',now:()=>new Date('2025-03-01T12:00:00.000Z')
  });
  const result=store.migrateLegacyCompletions([{id:'custom-one'}],false);
  assert.equal(result.migrated,1);
  assert.equal(store.get('custom-one','2025-01-01').source,'legacy');

  const full=createMemoryStorage();
  full.setItem=()=>{const error=new Error('full');error.name='QuotaExceededError';throw error;};
  const fullStore=HabitActivityStore.createActivityStore(full);
  assert.throws(()=>fullStore.set({
    habitId:'quota',date:'2026-12-17',schemaVersion:1,status:'completed',source:'app',
    value:null,durationSeconds:null,completedAt:null,createdAt:null,
    updatedAt:'2026-12-17T08:00:00.000Z',reason:null
  }),error=>error.name==='StorageQuotaError'&&error.code==='STORAGE_QUOTA_EXCEEDED');
});

test('ActivityStore validates adapters and corrupted buckets fail closed',()=>{
  assert.throws(()=>HabitActivityStore.createActivityStore({}),/Storage-compatible/);
  const storage=createMemoryStorage([['ht:a:habit1:2026-12','not-json']]);
  const store=HabitActivityStore.createActivityStore(storage);
  assert.throws(()=>store.get('habit1','2026-12-17'),/invalid JSON/);
  assert.equal(store.sanitizeBucketString('not-json','2026-12'),null);
  assert.throws(()=>store.get('../outside','2026-12-17'),/Invalid habit ID or activity date/);
});

test('ActivityStore async history queries use scoped storage reads and preserve validation and ordering',async()=>{
  const storage=createMemoryStorage();
  const store=HabitActivityStore.createActivityStore(storage);
  store.set({habitId:'async_habit',date:'2026-12-18',...activity()});
  store.set({habitId:'async_habit',date:'2026-12-03',...activity()});
  store.set({habitId:'other_habit',date:'2026-12-01',...activity()});
  const requested=[];
  storage.getItemsByPrefixAsync=async prefix=>{
    requested.push(prefix);
    return new Map([...storage.values].filter(([key])=>key.startsWith(prefix)));
  };
  const records=await store.listForHabitAsync('async_habit');
  assert.deepEqual(requested,['ht:a:async_habit:']);
  assert.deepEqual(records.map(item=>item.date),['2026-12-03','2026-12-18']);
  assert.deepEqual(await store.listForHabitAsync('../invalid'),[]);
});

test('ActivityStore reads a single month through the async exact-key storage API',async()=>{
  const storage=createMemoryStorage();
  const store=HabitActivityStore.createActivityStore(storage);
  store.set({habitId:'month_scope',date:'2026-12-18',...activity()});
  store.set({habitId:'month_scope',date:'2026-11-03',...activity()});
  const requested=[];
  storage.getItemAsync=async key=>{
    requested.push(key);
    return storage.values.has(key)?storage.values.get(key):null;
  };
  storage.getItem=()=>{throw new Error('synchronous history read must not be used');};
  const records=await store.listForMonthAsync('month_scope','2026-12');
  assert.deepEqual(requested,['ht:a:month_scope:2026-12']);
  assert.deepEqual(records.map(item=>item.date),['2026-12-18']);
  assert.equal(records[0].status,'completed');
});

test('ActivityStore month-scoped async reads reject malformed months and corrupted buckets',async()=>{
  const storage=createMemoryStorage();
  const store=HabitActivityStore.createActivityStore(storage);
  await assert.rejects(store.listForMonthAsync('month_scope','2026-13'),/Invalid activity month/);
  storage.values.set('ht:a:month_scope:2026-12','not-json');
  await assert.rejects(store.listForMonthAsync('month_scope','2026-12'),/invalid JSON/);
  storage.values.set('ht:a:month_scope:2026-12',JSON.stringify({
    schemaVersion:1,days:{31:activity()}
  }));
  await assert.rejects(store.listForMonthAsync('month_scope','2026-11'),/schema validation/);
});

test('ActivityStore month-scoped async reads fall back for legacy adapters',async()=>{
  const storage=createMemoryStorage();
  const store=HabitActivityStore.createActivityStore(storage);
  store.set({habitId:'legacy_month',date:'2026-12-04',...activity()});
  const records=await store.listForMonthAsync('legacy_month','2026-12');
  assert.deepEqual(records.map(item=>item.date),['2026-12-04']);
});

test('ActivityStore async history query falls back for legacy Storage-compatible adapters',async()=>{
  const storage=createMemoryStorage();
  const store=HabitActivityStore.createActivityStore(storage);
  store.set({habitId:'legacy_adapter',date:'2026-12-04',...activity()});
  assert.deepEqual((await store.listForHabitAsync('legacy_adapter')).map(item=>item.date),['2026-12-04']);
});
