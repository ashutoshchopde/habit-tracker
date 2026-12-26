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
    {id:'carrot',name:'Carrot',unit:'g',defaultQuantities:[{amount:250,unit:'g'}]}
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
    quantities:[{amount:250,unit:'g'},{amount:500,unit:'g'}],quantityOverride:true,completed:false}]);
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
  assert.equal(model.formatQuantity({amount:1,unit:'piece'}),'1 pc');
  assert.equal(model.formatQuantity({amount:6,unit:'piece'}),'6 pcs');
  assert.equal(model.formatQuantityTotal([{amount:500,unit:'g'},{amount:500,unit:'g'}]),'1 kg');
});


test('item and preset factories validate and preserve custom count units',()=>{
  assert.deepEqual(model.createItem({id:'eggs',name:'Eggs',defaultQuantities:[{amount:6,unit:'eggs'}]}),{
    id:'eggs',name:'Eggs',unit:'eggs',defaultQuantities:[{amount:6,unit:'eggs'}]
  });
  assert.deepEqual(model.createPreset({id:'6-eggs',amount:6,unit:'eggs'}),{
    id:'6-eggs',amount:6,unit:'eggs'
  });
  assert.equal(model.formatQuantityTotal([{amount:6,unit:'eggs'},{amount:2,unit:'loaves'}]),'6 eggs + 2 loaves');
});

test('task-level quantity overrides survive template updates while inherited quantities refresh',()=>{
  const list={id:'groceries',name:'Groceries',items:[
    {id:'rice',name:'Rice',defaultQuantities:[{amount:1,unit:'kg'}]},
    {id:'milk',name:'Milk',defaultQuantities:[{amount:1,unit:'l'}]}
  ]};
  const current=[
    {id:'rice',sourceItemId:'rice',name:'Rice',quantities:[{amount:2,unit:'kg'}],quantityOverride:true,completed:true},
    {id:'milk',sourceItemId:'milk',name:'Milk',quantities:[{amount:1,unit:'l'}],completed:false}
  ];
  const updated=model.synchronizeChecklist(current,{...list,items:[
    {id:'rice',name:'Rice',defaultQuantities:[{amount:500,unit:'g'}]},
    {id:'milk',name:'Milk',defaultQuantities:[{amount:2,unit:'l'}]}
  ]});
  assert.deepEqual(updated,[
    {id:'rice',sourceItemId:'rice',name:'Rice',quantities:[{amount:2,unit:'kg'}],quantityOverride:true,completed:true},
    {id:'milk',sourceItemId:'milk',name:'Milk',quantities:[{amount:2,unit:'l'}],completed:false}
  ]);
});


test('custom unit names are not confused with inherited object properties',()=>{
  assert.deepEqual(model.sanitizeQuantity({amount:1,unit:'constructor'}),{
    amount:1,unit:'constructor'
  });
  assert.deepEqual(model.quantityTotals([{amount:2,unit:'toString'}]),[
    {amount:2,unit:'tostring'}
  ]);
});


test('quantity formatter treats inherited object keys as plain custom units',()=>{
  assert.equal(model.formatQuantity({amount:1,unit:'constructor'}),'1 constructor');
  assert.equal(model.formatQuantity({amount:2,unit:'toString'}),'2 tostring');
});

test('repeated quantity selections remain separate so the form can restore preset multipliers',()=>{
  const list=model.createList({id:'veg',name:'Vegetables',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[{amount:500,unit:'g'}]}
  ]});
  const selected=model.buildChecklist(list,{
    itemIds:['carrot'],
    quantities:{carrot:[{amount:250,unit:'g'},{amount:250,unit:'g'}]}
  });
  assert.deepEqual(selected[0].quantities,[
    {amount:250,unit:'g'},{amount:250,unit:'g'}
  ]);
  assert.equal(model.formatQuantityTotal(selected[0].quantities),'500 g');
  assert.equal(selected[0].quantityOverride,true);
});


test('quantity selection limit is exposed to form consumers',()=>{
  assert.equal(model.MAX_QUANTITIES_PER_ITEM,200);
});


test('template sync distinguishes unselected existing items from newly added template items',()=>{
  const previous=[
    {id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[],completed:false}
  ];
  const list={id:'veg',name:'Vegetables',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[]},
    {id:'potato',name:'Potato',defaultQuantities:[]},
    {id:'tomato',name:'Tomato',defaultQuantities:[]}
  ]};
  const synced=model.synchronizeChecklist(previous,list,['carrot','potato']);
  assert.deepEqual(synced.map(item=>item.sourceItemId),['carrot','tomato']);
});

test('new items store a measurement unit without requiring a default quantity',()=>{
  assert.deepEqual(model.createItem({id:'milk',name:'Milk',unit:'ml'}),{
    id:'milk',name:'Milk',unit:'ml',defaultQuantities:[]
  });
  assert.deepEqual(model.createItem({id:'rice',name:'Rice',unit:'kg'}),{
    id:'rice',name:'Rice',unit:'kg',defaultQuantities:[]
  });
});

test('legacy list items retain their quantities and infer a measurement unit',()=>{
  const clean=model.sanitizeItem({
    id:'rice',name:'Rice',defaultQuantities:[{amount:1,unit:'kg'}]
  });
  assert.equal(clean.unit,'kg');
  assert.deepEqual(clean.defaultQuantities,[{amount:1,unit:'kg'}]);
  assert.equal(model.sanitizeItem({id:'rice',name:'Rice',unit:'<script>'}),null);
});


test('reusable-list validators reject markup, event-handler and executable-scheme payloads',()=>{
  const hostileNames=[
    '<script>alert(1)</script>',
    '"><img src=x onerror=alert(1)>',
    ['java','script:alert(1)'].join(''),
    '<svg onload=alert(1)>'
  ];
  for(const name of hostileNames){
    assert.equal(model.cleanName(name),null);
    assert.equal(model.sanitizeItem({id:'safe-item',name,unit:'g'}),null);
    assert.equal(model.sanitizeList({
      id:'safe-list',name:'Safe list',
      items:[{id:'safe-item',name,unit:'g'}]
    }),null);
  }

  const hostileUnits=[
    '<script>alert(1)</script>',
    'g" onfocus="alert(1)',
    'url('+['java','script:alert(1)'].join('')+')',
    'g;background-image:url(x)'
  ];
  for(const unit of hostileUnits){
    assert.equal(model.unitDefinition(unit),null);
    assert.equal(model.sanitizeItem({id:'safe-item',name:'Milk',unit}),null);
  }

  assert.equal(model.cleanName('Oat milk (unsweetened)'),'Oat milk (unsweetened)');
  assert.equal(model.unitDefinition('kg').dimension,'weight');
});

test('imported reusable lists discard hostile labels and units without mutating the source',()=>{
  const source={
    lists:[
      {id:'unsafe-name',name:'<img src=x onerror=alert(1)>',items:[]},
      {id:'unsafe-item',name:'Safe list',items:[
        {id:'unsafe-item-name',name:'<script>alert(1)</script>',unit:'g'}
      ]},
      {id:'unsafe-unit',name:'Safe list 2',items:[
        {id:'unsafe-unit-item',name:'Milk',unit:'g" onfocus="alert(1)'}
      ]}
    ],
    quantityPresets:[]
  };
  const before=JSON.stringify(source);
  const clean=model.sanitizeData(source);
  assert.deepEqual(clean.lists,[]);
  assert.equal(JSON.stringify(source),before);
});
