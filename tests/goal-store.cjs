'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');

let HabitGoalStore;
const moduleReady = import('../src/stores/goal-store.mjs').then(module => {
  HabitGoalStore = module.HabitGoalStore;
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

function createMemoryStorage(initialEntries = []) {
  const values = new Map(initialEntries);
  return {
    get length(){ return values.size; },
    key(index){ return [...values.keys()][index] ?? null; },
    getItem(key){ return values.has(key) ? values.get(key) : null; },
    setItem(key,value){ values.set(String(key),String(value)); },
    removeItem(key){ values.delete(key); },
    values
  };
}

test('goal configuration validates direction separately from tracking type and bounds limits',()=>{
  assert.deepEqual(HabitGoalStore.sanitizeGoalConfig({
    trackingType:'quantitative',targetValue:5,unit:'pages'
  }),{
    goalDirection:'build',trackingType:'quantitative',targetValue:5,unit:'pages',
    limitPeriod:'daily',limitValue:null,sloTarget:80
  });
  assert.deepEqual(HabitGoalStore.sanitizeGoalConfig({
    goalDirection:'reduce',trackingType:'timer',targetValue:1800,
    limitPeriod:'weekly',limitValue:3,sloTarget:95
  }),{
    goalDirection:'reduce',trackingType:'timer',targetValue:1800,unit:'seconds',
    limitPeriod:'weekly',limitValue:3,sloTarget:95
  });
  assert.equal(HabitGoalStore.sanitizeGoalConfig({
    goalDirection:'unknown',trackingType:'binary',targetValue:12,limitValue:4
  }).goalDirection,'build');
  assert.equal(HabitGoalStore.sanitizeGoalConfig({
    trackingType:'binary',targetValue:12,limitValue:4
  }).targetValue,null);
  assert.equal(HabitGoalStore.sanitizeGoalConfig({
    trackingType:'timer',targetValue:86401
  }).targetValue,null);
});

test('goal events sanitize optional fields and reject invalid IDs, dates, quantities and source values',()=>{
  const clean=HabitGoalStore.sanitizeEvent({
    id:'event-1',date:'2026-12-17',kind:'occurrence'
  },'habit_1');
  assert.deepEqual(clean,{
    id:'event-1',habitId:'habit_1',date:'2026-12-17',kind:'occurrence',
    value:null,durationSeconds:null,trigger:'',reason:'',source:'app',createdAt:null
  });
  assert.equal(HabitGoalStore.sanitizeEvent({
    id:'bad-date',date:'2026-02-30',kind:'occurrence'
  },'habit_1'),null);
  assert.equal(HabitGoalStore.sanitizeEvent({
    id:'bad-measurement',date:'2026-12-17',kind:'measurement',value:-1
  },'habit_1'),null);
  assert.equal(HabitGoalStore.sanitizeEvent({
    id:'bad-source',date:'2026-12-17',kind:'occurrence',source:'remote'
  },'habit_1'),null);
});

test('goal buckets require the supported schema, matching month, and unique event IDs',()=>{
  const valid={
    schemaVersion:1,
    events:[
      {id:'event-1',date:'2026-12-17',kind:'occurrence'},
      {id:'event-2',date:'2026-12-18',kind:'occurrence'}
    ]
  };
  assert.equal(HabitGoalStore.sanitizeBucket(valid,'habit1','2026-12').events.length,2);
  assert.equal(HabitGoalStore.sanitizeBucket(valid,'habit1','2026-11'),null);
  assert.equal(HabitGoalStore.sanitizeBucket({schemaVersion:2,events:[]},'habit1','2026-12'),null);
  assert.equal(HabitGoalStore.sanitizeBucket({
    schemaVersion:1,events:[valid.events[0],valid.events[0]]
  },'habit1','2026-12'),null);
});

test('goal store persists, orders, removes, and serializes validated events within the injected adapter',()=>{
  const storage=createMemoryStorage();
  const store=HabitGoalStore.createGoalStore(storage);
  store.add({
    id:'event-later',habitId:'habit1',date:'2026-12-17',kind:'occurrence',
    createdAt:'2026-12-17T09:00:00.000Z'
  });
  store.add({
    id:'event-earlier',habitId:'habit1',date:'2026-12-17',kind:'occurrence',
    createdAt:'2026-12-17T08:00:00.000Z'
  });
  store.add({
    id:'event-next-month',habitId:'habit1',date:'2027-01-02',kind:'occurrence'
  });
  assert.deepEqual(store.listForHabit('habit1').map(event=>event.id),[
    'event-earlier','event-later','event-next-month'
  ]);
  const decemberKey='ht:g:habit1:2026-12';
  const clean=store.sanitizeBucketString(storage.getItem(decemberKey),'habit1','2026-12');
  assert.equal(JSON.parse(clean).events.length,2);
  assert.equal(store.remove('habit1','event-earlier','2026-12-17'),true);
  assert.equal(store.remove('habit1','event-earlier','2026-12-17'),false);
  assert.deepEqual(store.listForHabit('habit1').map(event=>event.id),[
    'event-later','event-next-month'
  ]);
});

test('adding the 10,001st event is rejected before a month bucket can become unreadable',()=>{
  const storage=createMemoryStorage();
  const events=Array.from({length:10000},(_,index)=>({
    id:'event-'+index,habitId:'habit1',date:'2026-12-17',kind:'occurrence',
    value:null,durationSeconds:null,trigger:'',reason:'',source:'app',createdAt:null
  }));
  const key='ht:g:habit1:2026-12';
  const serialized=JSON.stringify({schemaVersion:1,events});
  storage.setItem(key,serialized);
  const store=HabitGoalStore.createGoalStore(storage);
  assert.throws(()=>store.add({
    id:'event-overflow',habitId:'habit1',date:'2026-12-17',kind:'occurrence'
  }),/10,000-event limit/);
  assert.equal(storage.getItem(key),serialized);
  assert.equal(store.listForHabit('habit1').length,10000);
});

test('goal store normalizes browser quota write failures',()=>{
  const storage=createMemoryStorage();
  storage.setItem=()=>{const error=new Error('browser quota');error.name='QuotaExceededError';throw error;};
  const store=HabitGoalStore.createGoalStore(storage);
  assert.throws(()=>store.add({
    id:'event-quota',habitId:'habit1',date:'2026-12-17',kind:'occurrence'
  }),error=>error.name==='StorageQuotaError'&&error.code==='STORAGE_QUOTA_EXCEEDED'&&
    /browser storage is full/.test(error.message));
});

test('goal store rejects invalid storage adapters and fails closed on corrupted buckets',()=>{
  assert.throws(()=>HabitGoalStore.createGoalStore({}),/Storage-compatible/);
  const storage=createMemoryStorage([['ht:g:habit1:2026-12','not-json']]);
  const store=HabitGoalStore.createGoalStore(storage);
  assert.throws(()=>store.listForHabit('habit1'),/invalid JSON/);
  assert.equal(store.sanitizeBucketString('not-json','habit1','2026-12'),null);
});

test('goal store async history queries use scoped storage reads and preserve event ordering',async()=>{
  const storage=createMemoryStorage();
  const store=HabitGoalStore.createGoalStore(storage);
  store.add({
    id:'async-later',habitId:'async_habit',date:'2026-12-17',kind:'occurrence',
    createdAt:'2026-12-17T09:00:00.000Z'
  });
  store.add({
    id:'async-earlier',habitId:'async_habit',date:'2026-12-17',kind:'occurrence',
    createdAt:'2026-12-17T08:00:00.000Z'
  });
  store.add({id:'other-event',habitId:'other_habit',date:'2026-12-17',kind:'occurrence'});
  const requested=[];
  storage.getItemsByPrefixAsync=async prefix=>{
    requested.push(prefix);
    return new Map([...storage.values].filter(([key])=>key.startsWith(prefix)));
  };
  const events=await store.listForHabitAsync('async_habit');
  assert.deepEqual(requested,['ht:g:async_habit:']);
  assert.deepEqual(events.map(event=>event.id),['async-earlier','async-later']);
  assert.deepEqual(await store.listForHabitAsync('../invalid'),[]);
});

test('goal store async history query falls back for legacy Storage-compatible adapters',async()=>{
  const storage=createMemoryStorage();
  const store=HabitGoalStore.createGoalStore(storage);
  store.add({id:'legacy-event',habitId:'legacy_adapter',date:'2026-12-04',kind:'occurrence'});
  assert.deepEqual((await store.listForHabitAsync('legacy_adapter')).map(event=>event.id),['legacy-event']);
});
