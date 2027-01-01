'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');
let createCustomListStore,CUSTOM_LIST_STORAGE_KEY,CustomListModel;
const ready=Promise.all([
  import('../src/stores/custom-list-store.mjs'),
  import('../src/models/custom-list-model.mjs')
]).then(([store,model])=>{
  ({createCustomListStore,CUSTOM_LIST_STORAGE_KEY}=store);
  ({CustomListModel}=model);
});
const test=(name,callback)=>nodeTest(name,async()=>{await ready;return callback();});
function storage(initial){
  const values=new Map(initial||[]);
  return {values,getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,String(value))};
}
test('built-in presets remain an in-memory default until the user customizes reusable lists',()=>{
  const adapter=storage(),store=createCustomListStore(adapter,CustomListModel);
  const initial=store.read();
  assert.equal(initial.needsPersist,false);
  assert.equal(initial.data.quantityPresets.length,CustomListModel.DEFAULT_QUANTITY_PRESETS.length);
  assert.equal(adapter.getItem(CUSTOM_LIST_STORAGE_KEY),null);
  const saved=store.save({lists:[{id:'fruit',name:'Fruit',items:[
    {id:'apple',name:'Apple',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]}],quantityPresets:[{id:'1kg',amount:1,unit:'kg'}]});
  assert.equal(saved.lists.length,1);
  assert.ok(adapter.getItem(CUSTOM_LIST_STORAGE_KEY));
  assert.deepEqual(store.read().data,saved);
  assert.equal(store.read().needsPersist,false);
});
test('malformed storage remains untouched when read fails',()=>{
  const adapter=storage([[CUSTOM_LIST_STORAGE_KEY,'{broken']]);
  const store=createCustomListStore(adapter,CustomListModel);
  assert.throws(()=>store.read(),/malformed/);
  assert.equal(adapter.getItem(CUSTOM_LIST_STORAGE_KEY),'{broken');
});
test('custom-list persistence normalizes browser quota failures',()=>{
  const adapter=storage();
  adapter.setItem=()=>{const error=new Error('full');error.name='QuotaExceededError';throw error;};
  const store=createCustomListStore(adapter,CustomListModel);
  assert.throws(()=>store.save({lists:[],quantityPresets:[]}),
    error=>error.name==='StorageQuotaError'&&error.code==='STORAGE_QUOTA_EXCEEDED');
});
test('async startup read prefers the asynchronous storage API',async()=>{
  const expected={lists:[{id:'async-list',name:'Async list',items:[]}],quantityPresets:[]};
  const adapter=storage([[CUSTOM_LIST_STORAGE_KEY,JSON.stringify(expected)]]);
  let asyncReads=0;
  adapter.getItem=()=>{throw new Error('sync read must not be used');};
  adapter.getItemAsync=async key=>{
    asyncReads++;
    return adapter.values.has(key)?adapter.values.get(key):null;
  };
  const result=await createCustomListStore(adapter,CustomListModel).readAsync();
  assert.equal(asyncReads,1);
  assert.deepEqual(result.data,CustomListModel.sanitizeData(expected));
  assert.equal(result.needsPersist,false);
});

test('async custom-list read falls back for legacy synchronous adapters',async()=>{
  const expected={lists:[],quantityPresets:[]};
  const adapter=storage([[CUSTOM_LIST_STORAGE_KEY,JSON.stringify(expected)]]);
  const result=await createCustomListStore(adapter,CustomListModel).readAsync();
  assert.deepEqual(result.data,CustomListModel.sanitizeData(expected));
});

test('store validates its required dependencies',()=>{
  assert.throws(()=>createCustomListStore(null,CustomListModel),/storage adapter/);
  assert.throws(()=>createCustomListStore(storage(),null),/CustomListModel/);
});
