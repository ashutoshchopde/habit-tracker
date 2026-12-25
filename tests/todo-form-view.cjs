'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
let renderTodoFormView;
const moduleReady=import('../src/views/todo-form-view.mjs').then(module=>{
  renderTodoFormView=module.renderTodoFormView;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await moduleReady;
  return callback();
});

function node(tag,attributes={},...children){
  const result={
    tag,attributes:{...attributes},children:[],listeners:Object.create(null),
    classNames:new Set(String(attributes.class||'').split(/\s+/).filter(Boolean)),
    classList:{
      add(name){result.classNames.add(name);},
      remove(name){result.classNames.delete(name);},
      contains(name){return result.classNames.has(name);}
    },
    appendChild(child){if(child&&typeof child==='object')child.parentNode=result;result.children.push(child);return child;},
    addEventListener(name,callback){this.listeners[name]=callback;},
    setAttribute(name,value){this.attributes[name]=String(value);},
    getAttribute(name){return this.attributes[name]??null;},
    removeAttribute(name){delete this.attributes[name];},
    get textContent(){return this.children.map(child=>typeof child==='string'?child:child?.textContent||'').join('');},
    set textContent(value){this.children=[String(value)];},
    focus(){this.focused=true;}
  };
  for(const [key,value] of Object.entries(attributes)){
    if(key==='class')result.className=value;
    else result[key]=value;
  }
  children.forEach(child=>result.appendChild(child));
  return result;
}
function walk(root,predicate,found=[]){
  if(predicate(root))found.push(root);
  for(const child of root.children||[])if(child&&typeof child==='object')walk(child,predicate,found);
  return found;
}
function createHarness(task=null,customListData={lists:[],quantityPresets:[]}){
  const container=node('div');
  const calls=[];
  const context={
    el:node,task,customListData,
    onCancel:()=>calls.push('cancel'),
    onSubmit:draft=>calls.push(draft)
  };
  return {view:Object.freeze({render:renderTodoFormView}),container,context,calls};
}

test('To-Do form validates its required dependencies',()=>{
  const h=createHarness();
  assert.equal(typeof h.view.render,'function');
  assert.throws(()=>h.view.render(null,h.context),/container/);
  assert.throws(()=>h.view.render(h.container,null),/context/);
  assert.throws(()=>h.view.render(h.container,{...h.context,el:null}),/element factory/);
  assert.throws(()=>h.view.render(h.container,{...h.context,onSubmit:null}),/onSubmit/);
  assert.equal(h.container.children.length,0);
});

test('new To-Do form provides labelled title, due date and recurrence controls with Never as default',()=>{
  const h=createHarness();
  const result=h.view.render(h.container,h.context);
  assert.equal(result.title.textContent,'Add task');
  assert.equal(result.titleInput.getAttribute('type'),'text');
  assert.equal(result.titleInput.getAttribute('maxlength'),'160');
  assert.equal(result.titleInput.getAttribute('required'),'');
  assert.equal(result.dateInput.getAttribute('type'),'date');
  assert.equal(result.dateInput.getAttribute('required'),'');
  assert.equal(result.recurrenceSelect.getAttribute('required'),'');
  assert.equal(result.recurrenceSelect.value,'none');
  assert.deepEqual(Array.from(result.recurrenceOptions,option=>option.value),['none','daily','weekly','monthly','yearly']);
  assert.deepEqual(Array.from(result.recurrenceOptions,option=>option.textContent),['Never','Daily','Weekly','Monthly','Yearly']);
  assert.equal(result.saveButton.getAttribute('type'),'submit');
  assert.equal(result.cancelButton.getAttribute('type'),'button');
  assert.equal(result.titleInput.getAttribute('aria-describedby'),'todo-task-title-error');
  assert.equal(result.dateInput.getAttribute('aria-describedby'),'todo-task-date-error');
  assert.equal(result.recurrenceSelect.getAttribute('aria-describedby'),'todo-task-recurrence-error');
});

test('editing an active To-Do restores saved fields and labels the sheet Edit task',()=>{
  const task={
    id:'phone',title:'Pay phone bill',dueDate:'2026-12-19',
    anchorDate:'2026-12-19',recurrence:'monthly',status:'active',
    completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null
  };
  const h=createHarness(task);
  const result=h.view.render(h.container,h.context);
  assert.equal(result.title.textContent,'Edit task');
  assert.equal(result.titleInput.value,'Pay phone bill');
  assert.equal(result.dateInput.value,'2026-12-19');
  assert.equal(result.recurrenceSelect.value,'monthly');
});

test('form submit emits a plain draft and cancel delegates without closing the view itself',()=>{
  const h=createHarness();
  const result=h.view.render(h.container,h.context);
  result.titleInput.value='Pay electricity bill';
  result.dateInput.value='2026-12-20';
  result.recurrenceSelect.value='yearly';
  result.form.listeners.submit({preventDefault(){}});
  result.cancelButton.onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)),[
    {title:'Pay electricity bill',dueDate:'2026-12-20',recurrence:'yearly'},
    'cancel'
  ]);
});

test('form error summary can be populated and cleared accessibly',()=>{
  const h=createHarness();
  const result=h.view.render(h.container,h.context);
  result.showErrors({title:'A task title is required',dueDate:'Choose a valid date'});
  assert.equal(result.errorRegion.hidden,false);
  assert.match(result.errorRegion.textContent,/A task title is required/);
  assert.match(result.errorRegion.textContent,/Choose a valid date/);
  assert.equal(result.titleInput.getAttribute('aria-invalid'),'true');
  assert.equal(result.dateInput.getAttribute('aria-invalid'),'true');
  result.showErrors({});
  assert.equal(result.errorRegion.hidden,true);
  assert.equal(result.titleInput.getAttribute('aria-invalid'),null);
});


test('app imports the To-Do Form View renderer directly and passes it to TodoController',()=>{
  const app=read('src/app.js');
  const entry=read('app-entry.js');
  const moduleSource=read('src/views/todo-form-view.mjs');
  assert.match(app,/^import \{ renderTodoFormView \} from '\.\/views\/todo-form-view\.mjs';/m);
  assert.doesNotMatch(app,/window\.TodoFormView/);
  assert.match(app,/formView:Object\.freeze\(\{render:renderTodoFormView\}\)/);
  assert.doesNotMatch(entry,/todo-form-view\.js|todo-form-view\.mjs/);
  assert.match(app,/createCustomListStore/);
  assert.match(app,/createCustomListController/);
  assert.match(app,/CUSTOM_LIST_STORAGE_KEY/);
  assert.match(app,/if\(hasCustomListConfiguration\(customListData\)\)\s*\{\s*data\.customLists=CustomListModel\.sanitizeData\(customListData\);\s*\}/);
  assert.match(moduleSource,/^export function renderTodoFormView\(/m);
  assert.doesNotMatch(moduleSource,/window\.TodoFormView|globalThis\.TodoFormView/);
});


test('Add Task can select a reusable list, include selected items and combine multiple quantity presets',()=>{
  const customListData={
    lists:[{id:'vegetables',name:'Vegetables',items:[
      {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]},
      {id:'tomato',name:'Tomato',defaultQuantities:[{amount:1,unit:'kg'}]}
    ]}],
    quantityPresets:[
      {id:'250g',amount:250,unit:'g'},
      {id:'500g',amount:500,unit:'g'},
      {id:'1kg',amount:1,unit:'kg'}
    ]
  };
  const h=createHarness(null,customListData);
  const result=h.view.render(h.container,h.context);
  result.titleInput.value='Vegetable Shopping';
  result.dateInput.value='2026-12-21';
  result.listSelect.value='vegetables';
  result.listSelect.listeners.change();
  assert.deepEqual(result.selections.get('carrot').counts,{'250g':1,'500g':0,'1kg':0});
  assert.equal(result.selections.get('carrot').selected,false);
  assert.equal(result.selectedItemsSummary.textContent,'0 of 2 selected');
  result.selectAllButton.onclick();
  assert.equal(result.selectedItemsSummary.textContent,'2 of 2 selected');

  const tomatoToggle=walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Include Tomato')[0];
  assert.ok(tomatoToggle);
  tomatoToggle.checked=false;
  tomatoToggle.listeners.change();

  const carrot500=walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Carrot 500 g')[0];
  assert.ok(carrot500);
  carrot500.checked=true;
  carrot500.listeners.change();
  assert.deepEqual(result.selections.get('carrot').counts,{'250g':1,'500g':1,'1kg':0});

  result.form.listeners.submit({preventDefault(){}});
  const draft=h.calls[0];
  assert.equal(draft.title,'Vegetable Shopping');
  assert.equal(draft.listId,'vegetables');
  assert.deepEqual(draft.items,[
    {id:'carrot',sourceItemId:'carrot',name:'Carrot',
      quantities:[{amount:250,unit:'g'},{amount:500,unit:'g'}],
      quantityOverride:true,completed:false}
  ]);
});

test('quantity choices are filtered to each item’s configured measurement type',()=>{
  const data={
    lists:[{id:'pantry',name:'Pantry',items:[
      {id:'flour',name:'Flour',unit:'kg'},
      {id:'milk',name:'Milk',unit:'ml'},
      {id:'eggs',name:'Eggs',unit:'piece'}
    ]}],
    quantityPresets:[
      {id:'250g',amount:250,unit:'g'},
      {id:'1kg',amount:1,unit:'kg'},
      {id:'100ml',amount:100,unit:'ml'},
      {id:'1piece',amount:1,unit:'piece'}
    ]
  };
  const h=createHarness(null,data);
  const result=h.view.render(h.container,h.context);
  result.listSelect.value='pantry';
  result.listSelect.listeners.change();
  for(const name of ['Flour','Milk','Eggs']){
    const include=walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Include '+name)[0];
    include.checked=true;
    include.listeners.change();
  }
  const labels=walk(result.checklistHost,n=>n.getAttribute?.('aria-label')).map(item=>item.getAttribute('aria-label'));
  assert.ok(labels.includes('Flour 250 g'));
  assert.ok(labels.includes('Flour 1 kg'));
  assert.ok(!labels.includes('Flour 100 ml'));
  assert.ok(!labels.includes('Flour 1 piece'));
  assert.ok(labels.includes('Milk 100 ml'));
  assert.ok(!labels.includes('Milk 250 g'));
  assert.ok(!labels.includes('Milk 1 kg'));
  assert.ok(labels.includes('Eggs 1 piece'));
  assert.ok(!labels.includes('Eggs 250 g'));
  assert.ok(!labels.includes('Eggs 100 ml'));
});

test('editing a task restores selected checklist items and task-specific quantities',()=>{
  const customListData={
    lists:[{id:'vegetables',name:'Vegetables',items:[
      {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]},
      {id:'tomato',name:'Tomato',defaultQuantities:[{amount:1,unit:'kg'}]}
    ]}],
    quantityPresets:[{id:'250g',amount:250,unit:'g'},{id:'500g',amount:500,unit:'g'},{id:'1kg',amount:1,unit:'kg'}]
  };
  const task={
    id:'shop',title:'Vegetable Shopping',dueDate:'2026-12-21',recurrence:'weekly',listId:'vegetables',
    items:[{id:'carrot',sourceItemId:'carrot',name:'Carrot',
      quantities:[{amount:500,unit:'g'}],quantityOverride:true,completed:true}]
  };
  const h=createHarness(task,customListData);
  const result=h.view.render(h.container,h.context);
  assert.equal(result.listSelect.value,'vegetables');
  assert.equal(walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Include Carrot')[0].checked,true);
  assert.equal(walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Include Tomato')[0].checked,false);
  assert.deepEqual(result.selections.get('carrot').counts,{'250g':0,'500g':1,'1kg':0});
  result.form.listeners.submit({preventDefault(){}});
  assert.deepEqual(h.calls[0].items[0].quantities,[{amount:500,unit:'g'}]);
  assert.equal(h.calls[0].items[0].completed,true,'editing a task preserves its checked items');
});


test('Add Task requires at least one selected item from a reusable list',()=>{
  const data={lists:[{id:'veg',name:'Vegetables',items:[{id:'carrot',name:'Carrot',defaultQuantities:[]}]}],quantityPresets:[]};
  const h=createHarness(null,data);
  const result=h.view.render(h.container,h.context);
  result.titleInput.value='Shopping';
  result.dateInput.value='2026-12-21';
  result.listSelect.value='veg';
  result.listSelect.listeners.change();
  result.selectAllButton.onclick();
  result.clearSelectionButton.onclick();
  assert.equal(result.selectedItemsSummary.textContent,'0 of 1 selected');
  result.form.listeners.submit({preventDefault(){}});
  assert.equal(h.calls.length,0);
  assert.match(result.errorRegion.textContent,/Select at least one item/);
});

test('Add Task rejects malformed additional quantities instead of silently dropping them',()=>{
  const data={lists:[{id:'veg',name:'Vegetables',items:[{id:'carrot',name:'Carrot',defaultQuantities:[]}]}],
    quantityPresets:[{id:'250g',amount:250,unit:'g'}]};
  const h=createHarness(null,data);
  const result=h.view.render(h.container,h.context);
  result.titleInput.value='Shopping';
  result.dateInput.value='2026-12-21';
  result.listSelect.value='veg';
  result.listSelect.listeners.change();
  const include=walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Include Carrot')[0];
  include.checked=true;
  include.listeners.change();
  const custom=walk(result.checklistHost,n=>n.getAttribute?.('aria-label')==='Carrot additional quantities')[0];
  custom.value='250g';
  custom.listeners.input();
  result.form.listeners.submit({preventDefault(){}});
  assert.equal(h.calls.length,0);
  assert.match(result.errorRegion.textContent,/positive amount followed by a unit/);
});
