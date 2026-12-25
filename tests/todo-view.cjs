'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

let renderTodoView;
let renderTodayReminderRow;
const moduleReady=import('../src/views/todo-view.mjs').then(module=>{
  ({renderTodoView,renderTodayReminderRow}=module);
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await moduleReady;
  return callback();
});

function node(tag,attributes={},...children){
  const result={
    tag,attributes:{...attributes},children:[],listeners:Object.create(null),
    dataset:{},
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
    get textContent(){return this.children.map(child=>typeof child==='string'?child:child?.textContent||'').join('');},
    set textContent(value){this.children=[String(value)];}
  };
  for(const [key,value] of Object.entries(attributes)){
    if(key==='class')result.className=value;
    else result[key]=value;
    if(key.startsWith('data-'))result.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(value);
  }
  children.forEach(child=>result.appendChild(child));
  return result;
}
function walk(root,predicate,found=[]){
  if(predicate(root))found.push(root);
  for(const child of root.children||[])if(child&&typeof child==='object')walk(child,predicate,found);
  return found;
}
function createHarness(){
  const container=node('main');
  const calls=[];
  const task=(id,title,dueDate,recurrence='none')=>({
    id,title,dueDate,anchorDate:dueDate,recurrence,status:'active',
    completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null
  });
  const context={
    el:node,
    selectedMonth:'2026-12',
    monthLabel:'December 2026',
    overdueTasks:[task('overdue-phone','Pay phone bill','2026-12-14','weekly')],
    monthTasks:[task('rent','Pay rent','2026-12-20','monthly')],
    completedTasks:[{
      ...task('done-electricity','Pay electricity bill','2026-12-12'),
      completedDate:'2026-12-13',completedDueDate:'2026-12-12',
      activeDueDate:'2026-12-12',canUndo:true
    }],
    formatDate:key=>'Date '+key,
    onPreviousMonth:()=>calls.push('previous'),
    onNextMonth:()=>calls.push('next'),
    onEdit:id=>calls.push('edit:'+id),
    onComplete:(id,dueDate)=>calls.push('complete:'+id+':'+dueDate),
    onUndoComplete:(id,activeDueDate,completedDueDate)=>calls.push('undo:'+id+':'+activeDueDate+':'+completedDueDate),
    onStop:(id,dueDate)=>calls.push('stop:'+id+':'+dueDate),
    onToggleChecklistItem:(id,itemId,completed,dueDate)=>calls.push('item:'+id+':'+itemId+':'+completed+':'+dueDate),
    renderAddAction:()=>node('div',{class:'inline-add-action-slot'})
  };
  return {view:Object.freeze({render:renderTodoView,renderTodayReminderRow}),container,context,calls};
}

test('To-Do view validates its host and application dependencies',()=>{
  const h=createHarness();
  assert.equal(typeof h.view.render,'function');
  assert.throws(()=>h.view.render(null,h.context),/container/);
  assert.throws(()=>h.view.render(h.container,null),/context/);
  assert.throws(()=>h.view.render(h.container,{...h.context,el:null}),/element factory/);
  assert.throws(()=>h.view.render(h.container,{...h.context,onComplete:null}),/onComplete/);
  assert.equal(h.container.children.length,0);
});

test('To-Do view renders month navigation, pending tasks and a completed section below',()=>{
  const h=createHarness();
  const result=h.view.render(h.container,h.context);
  assert.equal(result.monthLabel.textContent,'December 2026');
  assert.equal(result.previousButton.getAttribute('aria-label'),'Previous month');
  assert.equal(result.nextButton.getAttribute('aria-label'),'Next month');
  assert.equal(result.overdueSection.getAttribute('aria-label'),'Overdue tasks');
  assert.equal(result.monthSection.getAttribute('aria-label'),'December 2026 tasks');
  assert.equal(result.completedSection.getAttribute('aria-label'),'Completed tasks');
  assert.equal(result.completedSection.children[0].textContent,'Completed');
  assert.equal(walk(h.container,n=>n.getAttribute?.('data-task-id')==='overdue-phone').length,1);
  assert.equal(walk(h.container,n=>n.getAttribute?.('data-task-id')==='rent').length,1);
  const completedRow=walk(h.container,n=>n.getAttribute?.('data-task-id')==='done-electricity')[0];
  assert.ok(completedRow);
  assert.ok(completedRow.classList.contains('todo-task-completed'));
  assert.ok(walk(completedRow,n=>n.classList?.contains('todo-task-toggle')).length===1);
  assert.match(h.container.textContent,/Overdue/);
  assert.match(h.container.textContent,/December 2026/);
  assert.match(h.container.textContent,/Completed/);
  assert.equal(result.addAction,result.root.children[result.root.children.length-1]);
  assert.equal(result.addAction.getAttribute('class'),'inline-add-action-slot');
});

test('month and task actions delegate identifiers and expected due dates without mutating supplied tasks',()=>{
  const h=createHarness();
  const result=h.view.render(h.container,h.context);
  result.previousButton.onclick();
  result.nextButton.onclick();
  const overdueRow=walk(h.container,n=>n.getAttribute?.('data-task-id')==='overdue-phone')[0];
  const edit=walk(overdueRow,n=>n.getAttribute?.('aria-label')==='Edit task: Pay phone bill')[0];
  const complete=walk(overdueRow,n=>n.getAttribute?.('aria-label')==='Mark complete: Pay phone bill')[0];
  assert.ok(complete.classList.contains('check'),
    'Active To-Do completion must use the same circular check affordance as a habit');
  assert.equal(complete.textContent,'','The active completion control must not show a Complete text label');
  const stop=walk(overdueRow,n=>n.getAttribute?.('aria-label')==='Stop recurring task: Pay phone bill')[0];
  edit.onclick();
  complete.onclick();
  stop.onclick();
  const completedRow=walk(h.container,n=>n.getAttribute?.('data-task-id')==='done-electricity')[0];
  const undo=walk(completedRow,n=>n.getAttribute?.('aria-label')==='Reopen task: Pay electricity bill')[0];
  undo.onclick();
  assert.deepEqual(h.calls,[
    'previous','next','edit:overdue-phone',
    'complete:overdue-phone:2026-12-14',
    'stop:overdue-phone:2026-12-14',
    'undo:done-electricity:2026-12-12:2026-12-12'
  ]);
  assert.equal(h.context.overdueTasks[0].dueDate,'2026-12-14');
});

test('one-time task rows do not render a recurrence stop action',()=>{
  const h=createHarness();
  h.context.overdueTasks=[];
  h.context.monthTasks[0].recurrence='none';
  h.context.completedTasks=[];
  const result=h.view.render(h.container,h.context);
  const row=walk(h.container,n=>n.getAttribute?.('data-task-id')==='rent')[0];
  assert.ok(row);
  assert.equal(walk(row,n=>String(n.getAttribute?.('aria-label')||'').startsWith('Stop recurring task:')).length,0);
  assert.equal(result.overdueSection,null);
});

test('Today reminder row renders due state and delegates completion without owning recurrence rules',()=>{
  const h=createHarness();
  const task={id:'reminder-water',title:'Drink water',dueDate:'2026-12-18',recurrence:'daily'};
  const calls=[];
  const row=h.view.renderTodayReminderRow(task,{
    el:node,
    todayDate:'2026-12-19',
    formatDate:(date,options)=>{
      calls.push(['formatDate',date,options]);
      return 'Dec 18';
    },
    onComplete:(id,dueDate)=>calls.push(['complete',id,dueDate])
  });
  assert.equal(row.getAttribute('data-task-id'),'reminder-water');
  assert.ok(row.classList.contains('is-overdue'));
  assert.match(row.textContent,/Drink water/);
  assert.match(row.textContent,/Overdue · Dec 18 · Daily/);
  const complete=walk(row,n=>n.classList?.contains('todo-reminder-complete'))[0];
  assert.equal(complete.getAttribute('aria-label'),'Mark complete: Drink water');
  let propagationStopped=false;
  complete.onclick({stopPropagation(){propagationStopped=true;}});
  assert.equal(propagationStopped,true);
  assert.equal(calls[0][0],'formatDate');
  assert.equal(calls[0][1].toISOString().slice(0,10),'2026-12-18');
  assert.deepEqual(calls[1],['complete','reminder-water','2026-12-18']);
});

test('Today reminder row rejects incomplete view dependencies',()=>{
  const h=createHarness();
  assert.throws(()=>h.view.renderTodayReminderRow(null,{}),/task/);
  assert.throws(()=>h.view.renderTodayReminderRow({id:'x'},{el:node}),/todayDate/);
});

test('empty To-Do view exposes a clear month-specific empty state',()=>{
  const h=createHarness();
  h.context.overdueTasks=[];
  h.context.monthTasks=[];
  h.context.completedTasks=[];
  const result=h.view.render(h.container,h.context);
  assert.equal(result.overdueSection,null);
  assert.equal(result.monthSection,null);
  assert.equal(result.completedSection,null);
  assert.equal(result.emptyState.getAttribute('role'),'status');
  assert.match(result.emptyState.textContent,/December 2026/);
  assert.match(result.emptyState.textContent,/Add task/);
  assert.equal(result.addAction,result.root.children[result.root.children.length-1]);
});

test('app imports the To-Do renderer functions directly and passes them to TodoController', () => {
  const app = read('src/app.js');
  const entry = read('app-entry.js');
  const moduleSource = read('src/views/todo-view.mjs');
  assert.match(app, /^import \{ renderTodoView, renderTodayReminderRow \} from '\.\/views\/todo-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.TodoView/);
  assert.match(app,/renderAddAction:\(\)=>createInlineAddAction\('todo'\)/);
  assert.doesNotMatch(entry, /todo-view\.js|todo-view\.mjs/);
  assert.match(moduleSource, /^export function renderTodoView\(/m);
  assert.match(moduleSource, /^export function renderTodayReminderRow\(/m);
  assert.doesNotMatch(moduleSource, /window\.TodoView|globalThis\.TodoView/);
});


test('To-Do task expands its checklist and delegates item completion independently',()=>{
  const h=createHarness();
  h.context.overdueTasks=[{
    id:'weekly-shop',title:'Vegetable Shopping',dueDate:'2026-12-14',recurrence:'weekly',status:'active',
    items:[
      {id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[{amount:750,unit:'g'}],completed:false},
      {id:'tomato',sourceItemId:'tomato',name:'Tomato',quantities:[{amount:1,unit:'kg'}],completed:true}
    ]
  }];
  h.view.render(h.container,h.context);
  const row=walk(h.container,n=>n.getAttribute?.('data-task-id')==='weekly-shop')[0];
  assert.ok(row);
  const expand=walk(row,n=>n.getAttribute?.('aria-label')==='Show checklist for Vegetable Shopping')[0];
  assert.ok(expand);
  const panel=walk(row,n=>n.classList?.contains('todo-checklist-panel'))[0];
  assert.equal(panel.hidden,true);
  expand.onclick();
  assert.equal(panel.hidden,false);
  assert.equal(expand.getAttribute('aria-expanded'),'true');
  assert.match(panel.textContent,/Carrot/);
  assert.match(panel.textContent,/750 g/);
  const carrot=walk(panel,n=>n.getAttribute?.('aria-label')==='Mark item complete: Carrot')[0];
  assert.ok(carrot);
  carrot.onclick();
  assert.equal(h.calls.at(-1),'item:weekly-shop:carrot:true:2026-12-14');
  const completeTask=walk(row,n=>n.getAttribute?.('aria-label')==='Complete task and all checklist items: Vegetable Shopping')[0];
  assert.ok(completeTask);
  assert.equal(completeTask.disabled,false);
  completeTask.onclick();
  assert.equal(h.calls.at(-1),'complete:weekly-shop:2026-12-14');
});

test('Today task reminder keeps checklist details out of Today and allows direct task completion',()=>{
  const h=createHarness();
  const reminder=h.view.renderTodayReminderRow({
    id:'weekly-shop',title:'Vegetable Shopping',dueDate:'2026-12-21',recurrence:'weekly',
    items:[{id:'carrot',name:'Carrot',quantities:[{amount:250,unit:'g'}],completed:false}]
  },{
    el:node,todayDate:'2026-12-21',formatDate:()=> 'Dec 21',
    onComplete:(id,date)=>h.calls.push('today-complete:'+id+':'+date)
  });
  const complete=walk(reminder,n=>n.classList?.contains('todo-reminder-complete'))[0];
  assert.equal(complete.disabled,false);
  assert.equal(complete.getAttribute('aria-label'),'Complete task and all checklist items: Vegetable Shopping');
  assert.match(reminder.textContent,/Checklist in To-Do/);
  assert.doesNotMatch(reminder.textContent,/Carrot|250 g/);
  complete.onclick({stopPropagation(){}});
  assert.deepEqual(h.calls,['today-complete:weekly-shop:2026-12-21']);
});
