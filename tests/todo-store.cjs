'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

let createTodoStore;
let TODO_STORAGE_KEY;
const moduleReady=import('../src/stores/todo-store.mjs').then(module=>{
  createTodoStore=module.createTodoStore;
  TODO_STORAGE_KEY=module.TODO_STORAGE_KEY;
});

function createMemoryStorage(initial={}){
  const records=new Map(Object.entries(initial));
  return {
    records,
    getItem(key){ return records.has(String(key)) ? records.get(String(key)) : null; },
    setItem(key,value){ records.set(String(key),String(value)); }
  };
}

function sanitizeTasks(value){
  if(!Array.isArray(value)) return [];
  const seen=new Set();
  return value.filter(task=>{
    if(!task || typeof task.id!=='string' || !task.id || seen.has(task.id)) return false;
    seen.add(task.id);
    return true;
  }).slice(0,1000).map(task=>({id:task.id,title:String(task.title || '')}));
}

test('legacy metadata To-Dos are read as a one-time migration source',async()=>{
  await moduleReady;
  const legacy=[{id:'bill',title:'Pay electricity bill'}];
  const storage=createMemoryStorage({'ht:meta:v1':JSON.stringify({habits:[],todos:legacy})});
  const store=createTodoStore(storage,sanitizeTasks);
  const result=store.read(legacy);

  assert.equal(result.migrated,true);
  assert.equal(result.needsPersist,true);
  assert.deepEqual(result.tasks,legacy);
  assert.equal(storage.getItem(TODO_STORAGE_KEY),null);

  store.save(result.tasks);
  assert.equal(storage.getItem(TODO_STORAGE_KEY),JSON.stringify(legacy));
  assert.equal(storage.getItem('ht:meta:v1'),JSON.stringify({habits:[],todos:legacy}),
    'the persistence adapter does not rewrite unrelated metadata while saving tasks');
});

test('empty or absent legacy To-Do data does not request a pointless migration write',async()=>{
  await moduleReady;
  const store=createTodoStore(createMemoryStorage(),sanitizeTasks);
  for(const legacy of [undefined,null,[]]){
    const result=store.read(legacy);
    assert.equal(result.migrated,false);
    assert.equal(result.needsPersist,false);
    assert.deepEqual(result.tasks,[]);
  }
});

test('To-Do persistence normalizes browser quota failures',async()=>{
  await moduleReady;
  const adapter=createMemoryStorage();
  adapter.setItem=()=>{const error=new Error('full');error.name='QuotaExceededError';throw error;};
  assert.throws(()=>createTodoStore(adapter,sanitizeTasks).save([]),
    error=>error.name==='StorageQuotaError'&&error.code==='STORAGE_QUOTA_EXCEEDED');
});

test('the dedicated To-Do record is authoritative over a stale legacy metadata copy',async()=>{
  await moduleReady;
  const dedicated=[{id:'rent',title:'Pay rent'}];
  const legacy=[{id:'bill',title:'Old task list'}];
  const storage=createMemoryStorage({
    'ht:meta:v1':JSON.stringify({habits:[],todos:legacy}),
    [TODO_STORAGE_KEY]:JSON.stringify(dedicated)
  });
  const result=createTodoStore(storage,sanitizeTasks).read(legacy);
  assert.equal(result.migrated,false);
  assert.equal(result.needsPersist,false);
  assert.deepEqual(result.tasks,dedicated);
});

test('malformed dedicated data fails closed instead of falling back to a stale legacy copy',async()=>{
  await moduleReady;
  const storage=createMemoryStorage({
    'ht:meta:v1':JSON.stringify({habits:[],todos:[{id:'bill',title:'Pay bill'}]}),
    [TODO_STORAGE_KEY]:'{not-json'
  });
  const store=createTodoStore(storage,sanitizeTasks);
  assert.throws(()=>store.read([{id:'bill',title:'Pay bill'}]),/malformed/);
  assert.equal(storage.getItem(TODO_STORAGE_KEY),'{not-json');
});

test('saving a To-Do list changes only ht:todo:v1',async()=>{
  await moduleReady;
  const meta=JSON.stringify({habits:[{id:'h1'}],userName:'Ash'});
  const storage=createMemoryStorage({'ht:meta:v1':meta});
  const store=createTodoStore(storage,sanitizeTasks);
  const saved=store.save([{id:'bill',title:'Pay phone bill'}]);

  assert.deepEqual(saved,[{id:'bill',title:'Pay phone bill'}]);
  assert.equal(storage.getItem(TODO_STORAGE_KEY),JSON.stringify(saved));
  assert.equal(storage.getItem('ht:meta:v1'),meta);
});
test('async startup read prefers the asynchronous storage API',async()=>{
  await moduleReady;
  const expected=[{id:'async-task',title:'Read encrypted To-Dos'}];
  const adapter=createMemoryStorage({[TODO_STORAGE_KEY]:JSON.stringify(expected)});
  let asyncReads=0;
  adapter.getItem=()=>{throw new Error('sync read must not be used');};
  adapter.getItemAsync=async key=>{
    asyncReads++;
    return adapter.records.has(String(key))?adapter.records.get(String(key)):null;
  };
  const result=await createTodoStore(adapter,sanitizeTasks).readAsync();
  assert.equal(asyncReads,1);
  assert.deepEqual(result.tasks,expected);
  assert.equal(result.needsPersist,false);
});

test('async To-Do read falls back for legacy synchronous adapters',async()=>{
  await moduleReady;
  const expected=[{id:'legacy-async-fallback',title:'Fallback task'}];
  const adapter=createMemoryStorage({[TODO_STORAGE_KEY]:JSON.stringify(expected)});
  const result=await createTodoStore(adapter,sanitizeTasks).readAsync();
  assert.deepEqual(result.tasks,expected);
});

test('store rejects incompatible dependencies',async()=>{
  await moduleReady;
  assert.throws(()=>createTodoStore(null,sanitizeTasks),/storage adapter/);
  assert.throws(()=>createTodoStore(createMemoryStorage(),null),/sanitizer/);
});
