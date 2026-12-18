(function attachTodoFormView(global){
'use strict';
const RECURRENCES=Object.freeze([
  {value:'none',label:'Never'},{value:'daily',label:'Daily'},
  {value:'weekly',label:'Weekly'},{value:'monthly',label:'Monthly'},
  {value:'yearly',label:'Yearly'}
]);
function validate(container,context){
  if(!container||typeof container.appendChild!=='function') throw new TypeError('A container element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do form context is required');
  for(const key of ['el','onCancel','onSubmit']) if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do form requires '+key);
  if(typeof context.el!=='function') throw new TypeError('A To-Do element factory is required');
  if(typeof context.onSubmit!=='function') throw new TypeError('To-Do form requires onSubmit');
  if(typeof context.onCancel!=='function') throw new TypeError('To-Do form requires onCancel');
}
function validDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [year,month,day]=value.split('-').map(Number);
  if(year<1||month<1||month>12)return false;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return day>=1&&day<=days[month-1];
}
function render(container,context){
  validate(container,context);
  const {el,task,onCancel,onSubmit}=context;
  const form=el('form',{class:'todo-form','aria-label':task?'Edit task':'Add task'});
  const title=el('h2',{class:'sheet-title'},task?'Edit task':'Add task');
  const titleInput=el('input',{id:'todo-task-title',name:'title',type:'text',maxlength:'160',required:'',autocomplete:'off',value:task?task.title:'' ,'aria-describedby':'todo-task-title-error'});
  const dateInput=el('input',{id:'todo-task-date',name:'dueDate',type:'date',required:'',value:task?task.dueDate:(context.todayDate||''),'aria-describedby':'todo-task-date-error'});
  const recurrenceSelect=el('select',{id:'todo-task-recurrence',name:'recurrence',required:'','aria-describedby':'todo-task-recurrence-error'});
  const recurrenceOptions=RECURRENCES.map(item=>el('option',{value:item.value},item.label));
  recurrenceOptions.forEach(option=>recurrenceSelect.appendChild(option));
  recurrenceSelect.value=task?task.recurrence:'none';
  const titleError=el('p',{id:'todo-task-title-error',class:'todo-field-error'});
  const dateError=el('p',{id:'todo-task-date-error',class:'todo-field-error'});
  const recurrenceError=el('p',{id:'todo-task-recurrence-error',class:'todo-field-error'});
  const errorRegion=el('div',{class:'todo-form-errors',role:'alert','aria-live':'polite',hidden:true});
  const actions=el('div',{class:'todo-form-actions'});
  const cancelButton=el('button',{type:'button',class:'btn secondary','aria-label':'Cancel',onclick:onCancel},'Cancel');
  const saveButton=el('button',{type:'submit',class:'btn primary'},task?'Save task':'Add task');
  actions.appendChild(cancelButton);actions.appendChild(saveButton);
  form.appendChild(title);
  form.appendChild(el('label',{for:'todo-task-title'},'Task title'));form.appendChild(titleInput);form.appendChild(titleError);
  form.appendChild(el('label',{for:'todo-task-date'},'Due date'));form.appendChild(dateInput);form.appendChild(dateError);
  form.appendChild(el('label',{for:'todo-task-recurrence'},'Repeat'));form.appendChild(recurrenceSelect);form.appendChild(recurrenceError);
  form.appendChild(errorRegion);form.appendChild(actions);
  function setText(node,text){
    if(typeof node.replaceChildren==='function') node.replaceChildren(text?el('span',{},text):null);
    else {node.children.length=0;if(text)node.appendChild(el('span',{},text));}
  }
  function showErrors(errors){
    const entries=Object.entries(errors||{});
    setText(titleError,errors&&errors.title||'');
    setText(dateError,errors&&errors.dueDate||'');
    setText(recurrenceError,errors&&errors.recurrence||'');
    for(const [control,message] of [[titleInput,titleError.textContent],[dateInput,dateError.textContent],[recurrenceSelect,recurrenceError.textContent]]){
      if(message) control.setAttribute('aria-invalid','true');
      else if(typeof control.removeAttribute==='function') control.removeAttribute('aria-invalid');
    }
    const message=entries.map(([,value])=>value).join(' ');
    setText(errorRegion,message);
    errorRegion.hidden=!message;
  }
  form.addEventListener('submit',event=>{
    if(event&&typeof event.preventDefault==='function')event.preventDefault();
    const draft={title:titleInput.value,dueDate:dateInput.value,recurrence:recurrenceSelect.value};
    const errors={};
    if(typeof draft.title!=='string'||!draft.title.trim())errors.title='A task title is required';
    else if(draft.title.trim().length>160)errors.title='Title must be 160 characters or fewer';
    if(!validDate(draft.dueDate))errors.dueDate='Choose a valid date';
    if(!RECURRENCES.some(item=>item.value===draft.recurrence))errors.recurrence='Choose a supported recurrence';
    showErrors(errors);
    if(Object.keys(errors).length){(errors.title?titleInput:errors.dueDate?dateInput:recurrenceSelect).focus();return;}
    onSubmit({title:draft.title.trim(),dueDate:draft.dueDate,recurrence:draft.recurrence});
  });
  if(typeof container.replaceChildren==='function') container.replaceChildren(form);
  else {container.children.length=0;container.appendChild(form);}
  titleInput.focus();
  return {form,title,titleInput,dateInput,recurrenceSelect,recurrenceOptions,saveButton,cancelButton,errorRegion,showErrors};
}
global.TodoFormView=Object.freeze({render});
})(typeof window!=='undefined'?window:globalThis);
