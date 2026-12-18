(function attachHabitTodoView(global){
'use strict';

function requireContext(host,context){
  if(!host||typeof host.appendChild!=='function') throw new TypeError('A host element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do view context is required');
  for(const key of ['el','model','controllerState','todos','todayDate','onPreviousMonth','onNextMonth','onAddTask','onCompleteTask','onStopTask']){
    if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do view requires '+key);
  }
}
function render(host,context){
  requireContext(host,context);
  const {el,model,controllerState,todos,todayDate}=context;
  const month=controllerState.selectedMonth;
  const overdue=model.selectOverdueTasks(todos,todayDate);
  const monthTasks=model.selectTasksForMonth(todos,month).filter(task=>task.dueDate>=todayDate);
  const root=el('section',{class:'todo-page','aria-label':'To-Do tasks'});
  const monthNav=el('div',{class:'todo-month-navigation','role':'group','aria-label':'Month navigation'},
    el('button',{class:'todo-month-button',type:'button','aria-label':'Previous month',onclick:context.onPreviousMonth},'‹'),
    el('h2',{class:'todo-month-title','aria-live':'polite'},context.formatMonth?context.formatMonth(month):month),
    el('button',{class:'todo-month-button',type:'button','aria-label':'Next month',onclick:context.onNextMonth},'›'));
  root.appendChild(monthNav);
  const add=el('button',{class:'todo-inline-add',type:'button','aria-label':'Add task',onclick:context.onAddTask},'Add task');
  root.appendChild(add);
  function renderTasks(title,items){
    const section=el('section',{class:'todo-section','aria-label':title});
    section.appendChild(el('h3',{class:'todo-section-title'},title));
    if(!items.length){
      section.appendChild(el('p',{class:'todo-empty-state'},title==='Overdue'?'No overdue tasks.':'Nothing scheduled for this month.'));
    }else{
      const list=el('ul',{class:'todo-list'});
      for(const task of items){
        const row=el('li',{class:'todo-row','data-todo-id':task.id});
        const details=el('div',{class:'todo-task-details'},
          el('span',{class:'todo-task-title'},task.title),
          el('span',{class:'todo-task-due'},(context.formatDate?context.formatDate(task.dueDate):task.dueDate)+
            (task.recurrence!=='none'?' · '+task.recurrence:'') ));
        const actions=el('div',{class:'todo-task-actions'});
        actions.appendChild(el('button',{class:'todo-complete-button',type:'button','aria-label':'Complete '+task.title,
          onclick:()=>context.onCompleteTask(task.id)},'Complete'));
        if(task.recurrence!=='none'){
          actions.appendChild(el('button',{class:'todo-stop-button',type:'button','aria-label':'Stop '+task.title,
            onclick:()=>context.onStopTask(task.id)},'Stop'));
        }
        row.appendChild(details);row.appendChild(actions);list.appendChild(row);
      }
      section.appendChild(list);
    }
    root.appendChild(section);
  }
  renderTasks('Overdue',overdue);
  renderTasks('This month',monthTasks.filter(task=>!overdue.some(item=>item.id===task.id)));
  host.replaceChildren(root);
  return root;
}
global.HabitTodoView=Object.freeze({render});
})(typeof window!=='undefined'?window:globalThis);
