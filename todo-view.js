(function attachTodoView(global){
'use strict';
function validate(container,context){
  if(!container||typeof container.appendChild!=='function') throw new TypeError('A container element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do view context is required');
  for(const key of ['selectedMonth','monthLabel','overdueTasks','monthTasks','completedTasks','formatDate','onPreviousMonth','onNextMonth','onEdit','onComplete','onUndoComplete','onStop']){
    if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do view requires '+key);
  }
  if(typeof context.el!=='function') throw new TypeError('A To-Do element factory is required');
  for(const key of ['onPreviousMonth','onNextMonth','onEdit','onComplete','onUndoComplete','onStop','formatDate']){
    if(typeof context[key]!=='function') throw new TypeError('To-Do view requires '+key);
  }
  for(const key of ['overdueTasks','monthTasks','completedTasks']){
    if(!Array.isArray(context[key])) throw new TypeError('To-Do view requires an array for '+key);
  }
}
function render(container,context){
  validate(container,context);
  const {el,monthLabel,overdueTasks,monthTasks,completedTasks}=context;
  const root=el('section',{class:'todo-page','aria-label':'To-Do tasks'});
  const heading=el('div',{class:'todo-month-navigation','role':'group','aria-label':'Month navigation'},
    el('button',{class:'todo-month-button',type:'button','aria-label':'Previous month',onclick:context.onPreviousMonth},'‹'),
    el('h2',{class:'todo-month-title','aria-live':'polite'},monthLabel),
    el('button',{class:'todo-month-button',type:'button','aria-label':'Next month',onclick:context.onNextMonth},'›'));
  root.appendChild(heading);
  const previousButton=heading.children[0],monthHeading=heading.children[1],nextButton=heading.children[2];

  function renderSection(label,items,completed=false){
    if(!items.length) return null;
    const section=el('section',{
      class:'todo-section'+(completed?' todo-completed-section':''),
      'aria-label':completed?'Completed tasks':label==='Overdue'?'Overdue tasks':label+' tasks'
    });
    section.appendChild(el('h3',{class:'todo-section-title'},label));
    const list=el('ul',{class:'todo-list'});
    for(const task of items){
      const completedDueDate=completed?task.completedDueDate:null;
      const row=el('li',{
        class:'todo-row todo-task-row'+(completed?' todo-task-completed':''),
        'data-task-id':task.id,
        'data-due-date':completedDueDate||task.dueDate,
        ...(completed?{'data-completed-due-date':completedDueDate}: {})
      });
      const toggle=el('button',{
        type:'button',
        class:'check todo-task-toggle'+(completed?' on':''),
        'aria-label':completed?'Reopen task: '+task.title:'Mark complete: '+task.title,
        'aria-pressed':String(completed),
        'title':completed?'Undo completion':'Mark complete',
        ...(completed?{style:'background:var(--blue);border-color:var(--blue)'}:{}),
        disabled:completed&&!task.canUndo,
        ...(completed?{...(task.canUndo?{}:{'aria-description':'This older completion does not have enough saved history to restore safely.'})}:{})
      });
      if(completed){
        toggle.appendChild(el('span',{class:'todo-checkmark','aria-hidden':'true'},'✓'));
        if(task.canUndo) toggle.onclick=()=>context.onUndoComplete(
          task.id,task.activeDueDate,task.completedDueDate
        );
      }else{
        toggle.onclick=()=>context.onComplete(task.id,task.dueDate);
      }
      const dueLabel=completed
        ? 'Completed · '+context.formatDate(task.completedDate||task.completedDueDate)
        : context.formatDate(task.dueDate)+(task.recurrence!=='none'?' · '+task.recurrence:'');
      const details=el('div',{class:'todo-task-details'},
        el('span',{class:'todo-task-title'},task.title),
        el('span',{class:'todo-task-due'},dueLabel));
      row.appendChild(toggle);
      row.appendChild(details);
      if(!completed){
        const actions=el('div',{class:'todo-task-actions'});
        actions.appendChild(el('button',{type:'button',class:'todo-edit-button','aria-label':'Edit task: '+task.title,
          onclick:()=>context.onEdit(task.id)},'Edit'));
        if(task.recurrence!=='none'){
          actions.appendChild(el('button',{type:'button',class:'todo-stop-button','aria-label':'Stop recurring task: '+task.title,
            onclick:()=>context.onStop(task.id,task.dueDate)},'Stop'));
        }
        row.appendChild(actions);
      }
      list.appendChild(row);
    }
    section.appendChild(list);
    return section;
  }

  const overdueSection=renderSection('Overdue',overdueTasks);
  const monthSection=renderSection(monthLabel,monthTasks);
  const completedSection=renderSection('Completed',completedTasks,true);
  if(overdueSection)root.appendChild(overdueSection);
  if(monthSection)root.appendChild(monthSection);
  if(completedSection)root.appendChild(completedSection);
  let emptyState=null;
  if(!overdueSection&&!monthSection&&!completedSection){
    emptyState=el('p',{class:'todo-empty-state',role:'status'},
      'No tasks for '+monthLabel+'. Add task to get started.');
    root.appendChild(emptyState);
  }
  container.appendChild(root);
  return {root,monthLabel:monthHeading,previousButton,nextButton,overdueSection,monthSection,completedSection,emptyState};
}
function renderTodayReminderRow(task,context){
  if(!task||typeof task!=='object') throw new TypeError('A To-Do task is required');
  if(!context||typeof context!=='object') throw new TypeError('A Today reminder context is required');
  if(typeof context.el!=='function') throw new TypeError('A Today reminder element factory is required');
  for(const key of ['todayDate','formatDate','onComplete']){
    if(context[key]===undefined||context[key]===null) throw new TypeError('Today reminder requires '+key);
  }
  if(typeof context.formatDate!=='function'||typeof context.onComplete!=='function'){
    throw new TypeError('Today reminder requires formatDate and onComplete callbacks');
  }

  const overdue=task.dueDate<context.todayDate;
  const recurrenceLabels={daily:'Daily',weekly:'Weekly',monthly:'Monthly',yearly:'Yearly'};
  const recurrence=recurrenceLabels[task.recurrence];
  const dueLabel=overdue
    ? 'Overdue · '+context.formatDate(new Date(task.dueDate+'T12:00:00'),{month:'short',day:'numeric'})
    : 'Due today';
  const row=context.el('div',{
    class:'grouped-row today-anytime-task-row'+(overdue?' is-overdue':''),
    'data-task-id':task.id,
    'data-due-date':task.dueDate
  },
    context.el('div',{class:'habit-main'},
      context.el('div',{class:'habit-name'},task.title),
      context.el('div',{class:'habit-meta todo-reminder-meta'},
        dueLabel+(recurrence?' · '+recurrence:'')))
  );
  const complete=context.el('button',{
    class:'check todo-reminder-complete',
    type:'button',
    'aria-label':'Mark complete: '+task.title,
    'aria-pressed':'false',
    title:'Mark complete'
  });
  complete.onclick=event=>{
    if(event&&typeof event.stopPropagation==='function') event.stopPropagation();
    context.onComplete(task.id,task.dueDate);
  };
  row.appendChild(complete);
  return row;
}

global.TodoView=Object.freeze({render,renderTodayReminderRow});
})(typeof window!=='undefined'?window:globalThis);
