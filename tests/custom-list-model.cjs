'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');
let model;
const ready=import('../src/models/custom-list-model.mjs').then(module=>{({CustomListModel:model}=module);});
const test=(name,callback)=>nodeTest(name,async()=>{await ready;return callback();});

test('default presets include weight, volume, count, packaging and bundle units',()=>{
  const presets=model.sanitizePresets();
  for(const expected of [[250,'g'],[1,'kg'],[500,'ml'],[1,'l'],[6,'piece'],[1,'packet'],[1,'bunch']]){
    assert.ok(presets.some(item=>item.amount===expected[0]&&item.unit===expected[1]));
  }
});

test('quantity validation rejects invalid values and unsafe units',()=>{
  for(const value of [
    {amount:0,unit:'kg'},{amount:-1,unit:'g'},{amount:1000001,unit:'ml'},
    {amount:0.1234,unit:'kg'},{amount:1,unit:'<script>'}
  ]) assert.equal(model.sanitizeQuantity(value),null);
  assert.deepEqual(model.sanitizeQuantity({amount:0.25,unit:'kg'}),{amount:0.25,unit:'kg'});
});

test('data sanitization removes malformed and duplicate lists and presets without mutating input',()=>{
  const source={lists:[
    {id:'vegetables',name:'Vegetables',items:[{id:'carrot',name:'Carrot'},{id:'carrot',name:'Duplicate'}]},
    {id:'bad id',name:'Invalid',items:[]}
  ],quantityPresets:[
    {id:'small',amount:250,unit:'g'},{id:'small',amount:500,unit:'g'},
    {id:'unsafe',amount:1,unit:'url(javascript:alert(1))'}
  ]};
  const before=JSON.stringify(source);
  const clean=model.sanitizeData(source);
  assert.deepEqual(clean.lists,[]);
  assert.deepEqual(clean.quantityPresets,[{id:'small',amount:250,unit:'g'}]);
  assert.equal(JSON.stringify(source),before);
});

test('list creation validates names and unique item IDs',()=>{
  assert.deepEqual(model.createList({id:'vegetables',name:' Vegetables ',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]}
  ]}),{id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]}
  ]});
  assert.throws(()=>model.createList({id:'bad id',name:'Bad',items:[]}),/valid list/);
  assert.throws(()=>model.createList({id:'bad',name:'Bad',items:[{id:'x',name:''}]}),/invalid items/);
});

test('checklist creation retains selected items and their multiple quantities',()=>{
  const list=model.createList({id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]},
    {id:'brinjal',name:'Brinjal',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]});
  const items=model.buildChecklist(list,{itemIds:['carrot'],quantities:{carrot:[
    {amount:250,unit:'g'},{amount:500,unit:'g'}
  ]}});
  assert.deepEqual(items,[{id:'carrot',sourceItemId:'carrot',name:'Carrot',
    quantities:[{amount:250,unit:'g'},{amount:500,unit:'g'}],completed:false}]);
  assert.equal(model.formatQuantityTotal(items[0].quantities),'750 g');
});

test('compatible units sum and unrelated units stay in separate totals',()=>{
  assert.deepEqual(model.quantityTotals([
    {amount:250,unit:'g'},{amount:1,unit:'kg'},
    {amount:500,unit:'ml'},{amount:1,unit:'l'},
    {amount:6,unit:'piece'},{amount:2,unit:'loaf'},
    {amount:2,unit:'packet'},{amount:1,unit:'bunch'}
  ]),[
    {amount:1.25,unit:'kg'},{amount:1.5,unit:'l'},
    {amount:6,unit:'piece'},{amount:2,unit:'loaf'},
    {amount:2,unit:'packet'},{amount:1,unit:'bunch'}
  ]);
});

test('template synchronization preserves completion for stable item IDs and applies new defaults',()=>{
  const current=[{id:'carrot',sourceItemId:'carrot',name:'Old Carrot',
    quantities:[{amount:1,unit:'kg'}],completed:true}];
  const list=model.createList({id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrots',defaultQuantities:[{amount:500,unit:'g'}]},
    {id:'tomato',name:'Tomato',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]});
  assert.deepEqual(model.synchronizeChecklist(current,list),[
    {id:'carrot',sourceItemId:'carrot',name:'Carrots',quantities:[{amount:500,unit:'g'}],completed:true},
    {id:'tomato',sourceItemId:'tomato',name:'Tomato',quantities:[{amount:1,unit:'kg'}],completed:false}
  ]);
});

test('quantity formatter emits readable compact labels',()=>{
  assert.equal(model.formatQuantity({amount:1,unit:'l'}),'1 L');
  assert.equal(model.formatQuantity({amount:2,unit:'bunch'}),'2 bunches');
  assert.equal(model.formatQuantity({amount:6,unit:'piece'}),'6 pcs');
  assert.equal(model.formatQuantityTotal([{amount:500,unit:'g'},{amount:500,unit:'g'}]),'1 kg');
});
