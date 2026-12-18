(function attachHabitTodoFormView(global){
'use strict';
function requireContext(host,context){
  if(!host||typeof host.appendChild!=='function') throw new TypeError('A host element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do form context is required');
  for(const key of ['el','todayDate','onCancel','onSave']) if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do form requires '+key);
}
function render(host,context){
  requireContext(host,context);
  const {el,task,todayDate,onCancel,onSave}=context;
  const form=el('form',{class:'todo-form','aria-label':task?'Edit task':'Add task'});
  const heading=el('h2',{class:'sheet-title'},task?'Edit task':'New task');
  const titleLabel=el('label',{for:'todo-task-title'},'Task title');
  const title=el('input',{id:'todo-task-title',name:'title',type:'text',maxlength:'160',required:'',autocomplete:'off',placeholder:'e.g. Pay phone bill',value:task?task.title:''});
  const dateLabel=el('label',{for:'todo-task-date'},'Due date');
  const date=el('input',{id:'todo-task-date',name:'dueDate',type:'date',required:'',value:task?task.dueDate:todayDate});
  const recurrenceLabel=el('label',{for:'todo-task-recurrence'},'Repeat');
  const recurrence=el('select',{id:'todo-task-recurrence',name:'recurrence'});
  for(const [value,label] of [['none','Never'],['daily','Daily'],['weekly','Weekly'],['monthly','Monthly'],['yearly','Yearly']]){
    recurrence.appendChild(el('option',{value},label));
  }
  recurrence.value=task?task.recurrence:'none';
  const error=el('p',{class:'todo-form-error',id:'todo-form-error',role:'alert','aria-live':'polite'});
  const actions=el('div',{class:'todo-form-actions'});
  actions.appendChild(el('button',{type:'button',class:'btn secondary','aria-label':'Cancel',onclick:onCancel},'Cancel'));
  actions.appendChild(el('button',{type:'submit',class:'btn primary'},task?'Save task':'Add task'));
  form.appendChild(heading);form.appendChild(titleLabel);form.appendChild(title);
  form.appendChild(dateLabel);form.appendChild(date);form.appendChild(recurrenceLabel);form.appendChild(recurrence);
  form.appendChild(error);form.appendChild(actions);
  form.addEventListener('submit',event=>{
    if(event&&typeof event.preventDefault==='function') event.preventDefault();
    const draft={id:task?task.id:(context.id||''),title:title.value,dueDate:date.value,recurrence:recurrence.value};
    if(!draft.title.trim()||draft.title.trim().length>160){
      error.textContent='Enter a task title of 1–160 characters.';title.focus();return;
    }
    if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(draft.dueDate)){
      error.textContent='Choose a valid due date.';date.focus();return;
    }
    error.textContent='';
    onSave(draft);
  });
  host.replaceChildren(form);
  title.focus();
  return form;
}
global.HabitTodoFormView=Object.freeze({render});
})(typeof window!=='undefined'?window:globalThis);
