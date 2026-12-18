'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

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
function createHarness(task=null){
  const window={};
  vm.runInNewContext(read('todo-form-view.js'),{window},{filename:'todo-form-view.js'});
  const container=node('div');
  const calls=[];
  const context={
    el:node,task,
    onCancel:()=>calls.push('cancel'),
    onSubmit:draft=>calls.push(draft)
  };
  return {view:window.TodoFormView,container,context,calls};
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
  assert.deepEqual(result.recurrenceOptions.map(option=>option.value),['none','daily','weekly','monthly','yearly']);
  assert.deepEqual(result.recurrenceOptions.map(option=>option.textContent),['Never','Daily','Weekly','Monthly','Yearly']);
  assert.equal(result.saveButton.getAttribute('type'),'submit');
  assert.equal(result.cancelButton.getAttribute('type'),'button');
  assert.equal(result.titleInput.getAttribute('aria-describedby'),'todo-title-error');
  assert.equal(result.dateInput.getAttribute('aria-describedby'),'todo-date-error');
  assert.equal(result.recurrenceSelect.getAttribute('aria-describedby'),'todo-recurrence-error');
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
  assert.deepEqual(h.calls,[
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
