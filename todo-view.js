(function attachTodoView(global){
'use strict';
function validate(container,context){
  if(!container||typeof container.appendChild!=='function') throw new TypeError('A container element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do view context is required');
  for(const key of ['el','selectedMonth','monthLabel','overdueTasks','monthTasks','formatDate','onPreviousMonth','onNextMonth','onEdit','onComplete','onStop']){
    if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do view requires '+key);
  }
  if(typeof context.el!=='function') throw new TypeError('A To-Do element factory is required');
  for(const key of ['onPreviousMonth','onNextMonth','onEdit','onComplete','onStop']){
    if(typeof context[key]!=='function') throw new TypeError('To-Do view requires '+key);
  }
}
function render(container,context){
  validate(container,context);
  const {el,monthLabel,overdueTasks,monthTasks}=context;
  const root=el('section',{class:'todo-page','aria-label':'To-Do tasks'});
  const heading=el('div',{class:'todo-month-navigation','role':'group','aria-label':'Month navigation'},
    el('button',{class:'todo-month-button',type:'button','aria-label':'Previous month',onclick:context.onPreviousMonth},'‹'),
    el('h2',{class:'todo-month-title','aria-live':'polite'},monthLabel),
    el('button',{class:'todo-month-button',type:'button','aria-label':'Next month',onclick:context.onNextMonth},'›'));
  root.appendChild(heading);
  const previousButton=heading.children[0],monthHeading=heading.children[1],nextButton=heading.children[2];
  function renderSection(label,items){
    if(!items.length) return null;
    const section=el('section',{class:'todo-section','aria-label':label==='Overdue'?'Overdue tasks':label+' tasks'});
    section.appendChild(el('h3',{class:'todo-section-title'},label));
    const list=el('ul',{class:'todo-list'});
    for(const task of items){
      const row=el('li',{class:'todo-row','data-task-id':task.id});
      const details=el('div',{class:'todo-task-details'},
        el('span',{class:'todo-task-title'},task.title),
        el('span',{class:'todo-task-due'},context.formatDate(task.dueDate)+
          (task.recurrence!=='none'?' · '+task.recurrence:'')));
      const actions=el('div',{class:'todo-task-actions'});
      actions.appendChild(el('button',{type:'button',class:'todo-edit-button','aria-label':'Edit task: '+task.title,
        onclick:()=>context.onEdit(task.id)},'Edit'));
      actions.appendChild(el('button',{type:'button',class:'todo-complete-button','aria-label':'Mark complete: '+task.title,
        onclick:()=>context.onComplete(task.id,task.dueDate)},'Complete'));
      if(task.recurrence!=='none'){
        actions.appendChild(el('button',{type:'button',class:'todo-stop-button','aria-label':'Stop recurring task: '+task.title,
          onclick:()=>context.onStop(task.id,task.dueDate)},'Stop'));
      }
      row.appendChild(details);row.appendChild(actions);list.appendChild(row);
    }
    section.appendChild(list);
    return section;
  }
  const overdueSection=renderSection('Overdue',overdueTasks);
  const monthSection=renderSection(monthLabel,monthTasks);
  if(overdueSection)root.appendChild(overdueSection);
  if(monthSection)root.appendChild(monthSection);
  let emptyState=null;
  if(!overdueSection&&!monthSection){
    emptyState=el('p',{class:'todo-empty-state',role:'status'},
      'No tasks for '+monthLabel+'. Add task to get started.');
    root.appendChild(emptyState);
  }
  if(typeof container.replaceChildren==='function') container.replaceChildren(root);
  else {container.children.length=0;container.appendChild(root);}
  return {root,monthLabel:monthHeading,previousButton,nextButton,overdueSection,monthSection,emptyState};
}
global.TodoView=Object.freeze({render});
})(typeof window!=='undefined'?window:globalThis);
