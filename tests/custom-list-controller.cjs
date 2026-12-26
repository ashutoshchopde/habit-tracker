'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');
let createCustomListController,CustomListModel,TodoModel;
const ready=Promise.all([
  import('../src/controllers/custom-list-controller.mjs'),
  import('../src/models/custom-list-model.mjs'),
  import('../src/models/todo-model.mjs')
]).then(([controller,lists,todos])=>{
  ({createCustomListController}=controller);
  ({CustomListModel}=lists);
  ({TodoModel}=todos);
});
const test=(name,callback)=>nodeTest(name,async()=>{await ready;return callback();});

function harness(overrides={}){
  let data=CustomListModel.sanitizeData({lists:[{id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]},
    {id:'tomato',name:'Tomato',defaultQuantities:[{amount:500,unit:'g'}]}
  ]}]});
  let tasks=[TodoModel.createTask({
    id:'weekly-shop',title:'Vegetable shopping',dueDate:'2026-12-21',recurrence:'weekly',listId:'vegetables',
    items:[{id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[{amount:250,unit:'g'}],completed:true}]
  })];
  const calls=[],toasts=[],host={appendChild(){}};
  const controller=createCustomListController({
    model:CustomListModel,todoModel:TodoModel,
    view:{renderManager:(_mount,context)=>{calls.push(['renderManager',context]);return {rendered:true};}},
    getData:()=>data,getTasks:()=>tasks,
    commitChanges:(nextData,nextTasks)=>{data=nextData;tasks=nextTasks;calls.push(['commit']);},
    getModalHost:()=>host,captureModalFocusRestore:()=>calls.push(['capture']),
    showModal:()=>calls.push(['show']),hideModal:()=>calls.push(['hide']),
    el:()=>({}),createId:()=> 'generated-id',
    rerender:()=>calls.push(['render']),showToast:message=>toasts.push(message),
    recordDiagnostic:code=>calls.push(['diagnostic',code]),
    ...overrides
  });
  return {controller,calls,toasts,get data(){return data;},get tasks(){return tasks;},host};
}

test('manager opens with current reusable lists and delegates save and close',()=>{
  const h=harness();
  assert.equal(h.controller.openManager().rendered,true);
  assert.ok(h.calls.some(call=>call[0]==='capture'));
  assert.ok(h.calls.some(call=>call[0]==='show'));
  const context=h.calls.find(call=>call[0]==='renderManager')[1];
  assert.equal(context.data.lists[0].name,'Vegetables');
  context.onCancel();
  assert.ok(h.calls.some(call=>call[0]==='hide'));
});

test('template save synchronizes pending recurring tasks while preserving matching item completion',async()=>{
  const h=harness();
  const updated=CustomListModel.sanitizeData({lists:[{id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrots',defaultQuantities:[{amount:500,unit:'g'}]},
    {id:'potato',name:'Potato',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]}],quantityPresets:[]});
  assert.equal(await h.controller.save(updated),true);
  assert.deepEqual(h.tasks[0].items,[
    {id:'carrot',sourceItemId:'carrot',name:'Carrots',quantities:[{amount:500,unit:'g'}],completed:true},
    {id:'potato',sourceItemId:'potato',name:'Potato',quantities:[{amount:1,unit:'kg'}],completed:false}
  ]);
  assert.equal(h.toasts.at(-1),'Reusable lists saved');
});

test('deleting a reusable list disconnects pending recurring tasks but retains their checklist snapshot',async()=>{
  const h=harness();
  assert.equal(await h.controller.save({lists:[],quantityPresets:[]}),true);
  assert.equal(h.tasks[0].listId,null);
  assert.equal(h.tasks[0].items.length,1);
});

test('template save leaves completed and one-time tasks unchanged',async()=>{
  const h=harness();
  const current=h.tasks[0];
  const completedBase=TodoModel.createTask({
    id:'completed',title:'One-time shopping',dueDate:'2026-12-21',recurrence:'none',
    listId:'vegetables',items:current.items
  });
  const completed=TodoModel.completeTask(completedBase,{
    completedDate:'2026-12-21',expectedDueDate:'2026-12-21'
  }).task;
  const once=TodoModel.createTask({id:'once',title:'One-time',dueDate:'2026-12-21',recurrence:'none',listId:'vegetables',items:current.items});
  const combined=harness({getTasks:()=>[current,completed,once]});
  const updated=CustomListModel.sanitizeData({lists:[{id:'vegetables',name:'Veg',items:[
    {id:'new',name:'New item',defaultQuantities:[]}
  ]}],quantityPresets:[]});
  await combined.controller.save(updated);
  assert.equal(combined.tasks[0].items[0].name,'New item');
  assert.deepEqual(combined.tasks[1],completed);
  assert.deepEqual(combined.tasks[2],once);
});

test('controller rejects missing dependencies and reports an atomic commit failure',async()=>{
  assert.throws(()=>createCustomListController({}),/requires getData/);
  const h=harness({commitChanges:()=>{throw new Error('quota');}});
  assert.equal(await h.controller.save({lists:[],quantityPresets:[]}),false);
  assert.ok(h.toasts.at(-1).includes('Could not save'));
});


test('a save completing after dispose does not invoke stale modal or UI callbacks',async()=>{
  let resolveCommit;
  const h=harness({
    commitChanges:()=>new Promise(resolve=>{resolveCommit=resolve;})
  });
  const saving=h.controller.save({lists:[],quantityPresets:[]});
  assert.equal(typeof resolveCommit,'function');
  h.controller.dispose();
  resolveCommit();
  assert.equal(await saving,true);
  assert.equal(h.calls.some(call=>call[0]==='hide'),false);
  assert.equal(h.calls.some(call=>call[0]==='render'),false);
  assert.equal(h.toasts.length,0);
});
