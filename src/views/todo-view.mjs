'use strict';

import {CustomListModel} from '../models/custom-list-model.mjs';

function validate(container,context){
  if(!container||typeof container.appendChild!=='function') throw new TypeError('A container element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do view context is required');
  for(const key of ['selectedMonth','monthLabel','overdueTasks','monthTasks','completedTasks','formatDate','onPreviousMonth','onNextMonth','onEdit','onComplete','onUndoComplete','onStop','renderAddAction']){
    if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do view requires '+key);
  }
  if(typeof context.el!=='function') throw new TypeError('A To-Do element factory is required');
  for(const key of ['onPreviousMonth','onNextMonth','onEdit','onComplete','onUndoComplete','onStop','formatDate','renderAddAction']){
    if(typeof context[key]!=='function') throw new TypeError('To-Do view requires '+key);
  }
  for(const key of ['overdueTasks','monthTasks','completedTasks']){
    if(!Array.isArray(context[key])) throw new TypeError('To-Do view requires an array for '+key);
  }
}
function checklistItems(task,completed){
  if(completed){
    if(Array.isArray(task.completedItems)) return task.completedItems;
    if(Array.isArray(task.lastCompletedItems)) return task.lastCompletedItems;
  }
  return Array.isArray(task.items)?task.items:[];
}
export function renderTodoView(container,context){
  validate(container,context);
  const {el,monthLabel,overdueTasks,monthTasks,completedTasks}=context;
  const root=el('section',{class:'todo-page','aria-label':'To-Do tasks'});
  const heading=el('div',{class:'todo-month-navigation','role':'group','aria-label':'Month navigation'},
    el('button',{class:'todo-month-button',type:'button','aria-label':'Previous month',onclick:context.onPreviousMonth},'‹'),
    el('h2',{class:'todo-month-title','aria-live':'polite'},monthLabel),
    el('button',{class:'todo-month-button',type:'button','aria-label':'Next month',onclick:context.onNextMonth},'›'));
  root.appendChild(heading);
  const previousButton=heading.children[0],monthHeading=heading.children[1],nextButton=heading.children[2];

  function renderChecklist(task,items,completed){
    if(!items.length)return null;
    const panel=el('div',{class:'todo-checklist-panel','aria-label':task.title+' checklist',hidden:true});
    const list=el('ul',{class:'todo-checklist-list'});
    for(const item of items){
      const row=el('li',{class:'todo-checklist-row'+(item.completed?' is-complete':'')});
      const toggle=el('button',{
        type:'button',
        class:'check todo-checklist-item-toggle'+(item.completed?' on':''),
        'aria-label':(item.completed?'Reopen item: ':'Mark item complete: ')+item.name,
        'aria-pressed':String(item.completed),
        title:item.completed?'Completed':'Mark item complete',
        disabled:completed
      });
      if(item.completed) toggle.appendChild(el('span',{class:'todo-checkmark','aria-hidden':'true'},'✓'));
      if(!completed){
        toggle.onclick=()=>context.onToggleChecklistItem&&context.onToggleChecklistItem(
          task.id,item.id,!item.completed,task.dueDate
        );
      }
      const details=el('div',{class:'todo-checklist-item-details'},
        el('span',{class:'todo-checklist-item-name'},item.name));
      const quantity=CustomListModel.formatQuantityTotal(item.quantities||[]);
      if(quantity)details.appendChild(el('span',{class:'todo-checklist-item-quantity'},quantity));
      row.appendChild(toggle);row.appendChild(details);list.appendChild(row);
    }
    panel.appendChild(list);
    return panel;
  }

  function renderSection(label,items,completed=false){
    if(!items.length)return null;
    const section=el('section',{
      class:'todo-section'+(completed?' todo-completed-section':''),
      'aria-label':completed?'Completed tasks':label==='Overdue'?'Overdue tasks':label+' tasks'
    });
    section.appendChild(el('h3',{class:'todo-section-title'},label));
    const list=el('ul',{class:'todo-list'});
    for(const task of items){
      const completedDueDate=completed?task.completedDueDate:null;
      const itemRecords=checklistItems(task,completed);
      const hasChecklist=itemRecords.length>0;
      const doneCount=itemRecords.filter(item=>item.completed).length;
      const row=el('li',{
        class:'todo-row todo-task-row'+(completed?' todo-task-completed':'')+(hasChecklist?' has-checklist':''),
        'data-task-id':task.id,
        'data-due-date':completedDueDate||task.dueDate,
        ...(completed?{'data-completed-due-date':completedDueDate}: {})
      });
      const toggle=el('button',{
        type:'button',
        class:'check todo-task-toggle'+(completed?' on':'')+(hasChecklist?' has-checklist':''),
        'aria-label':completed?'Reopen task: '+task.title:hasChecklist?'Complete all items in '+task.title:'Mark complete: '+task.title,
        'aria-pressed':String(completed),
        'title':completed?'Undo completion':hasChecklist?'Complete all checklist items first':'Mark complete',
        ...(completed?{style:'background:var(--blue);border-color:var(--blue)'}:{}),
        disabled:completed? !task.canUndo : hasChecklist
      });
      if(completed){
        toggle.appendChild(el('span',{class:'todo-checkmark','aria-hidden':'true'},'✓'));
        if(task.canUndo)toggle.onclick=()=>context.onUndoComplete(task.id,task.activeDueDate,task.completedDueDate);
      }else if(!hasChecklist){
        toggle.onclick=()=>context.onComplete(task.id,task.dueDate);
      }else{
        toggle.setAttribute('aria-description','Open the checklist and complete every item to finish this task.');
      }
      const dueLabel=completed
        ? 'Completed · '+context.formatDate(task.completedDate||task.completedDueDate)
        : context.formatDate(task.dueDate)+(task.recurrence!=='none'?' · '+task.recurrence:'');
      const titleNode=el('span',{class:'todo-task-title'},task.title);
      const details=el('div',{class:'todo-task-details'},titleNode,
        el('span',{class:'todo-task-due'},dueLabel));
      if(hasChecklist){
        details.appendChild(el('span',{class:'todo-task-checklist-summary'},
          doneCount+' of '+itemRecords.length+' items completed'));
      }
      row.appendChild(toggle);
      row.appendChild(details);
      if(hasChecklist){
        const expansionId='todo-checklist-'+task.id;
        const expansion=el('button',{
          type:'button',class:'todo-checklist-expand',
          'aria-label':'Show checklist for '+task.title,
          'aria-expanded':'false','aria-controls':expansionId
        },'Checklist');
        const panel=renderChecklist(task,itemRecords,completed);
        panel.id=expansionId;
        expansion.onclick=()=>{
          const expanded=!panel.hidden;
          panel.hidden=expanded;
          expansion.setAttribute('aria-expanded',String(!expanded));
          expansion.setAttribute('aria-label',(expanded?'Show':'Hide')+' checklist for '+task.title);
          expansion.textContent=expanded?'Checklist':'Hide checklist';
        };
        row.appendChild(expansion);
        row.appendChild(panel);
      }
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
  const addAction=context.renderAddAction();
  root.appendChild(addAction);
  container.appendChild(root);
  return {root,monthLabel:monthHeading,previousButton,nextButton,overdueSection,monthSection,completedSection,emptyState,addAction};
}
export function renderTodayReminderRow(task,context){
  if(!task||typeof task!=='object')throw new TypeError('A To-Do task is required');
  if(!context||typeof context!=='object')throw new TypeError('A Today reminder context is required');
  if(typeof context.el!=='function')throw new TypeError('A Today reminder element factory is required');
  for(const key of ['todayDate','formatDate','onComplete']){
    if(context[key]===undefined||context[key]===null)throw new TypeError('Today reminder requires '+key);
  }
  if(typeof context.formatDate!=='function'||typeof context.onComplete!=='function'){
    throw new TypeError('Today reminder requires formatDate and onComplete callbacks');
  }
  const overdue=task.dueDate<context.todayDate;
  const hasChecklist=Array.isArray(task.items)&&task.items.length>0;
  const recurrenceLabels={daily:'Daily',weekly:'Weekly',monthly:'Monthly',yearly:'Yearly'};
  const recurrence=recurrenceLabels[task.recurrence];
  const dueLabel=overdue
    ? 'Overdue · '+context.formatDate(new Date(task.dueDate+'T12:00:00'),{month:'short',day:'numeric'})
    : 'Due today';
  const row=context.el('div',{
    class:'grouped-row today-anytime-task-row'+(overdue?' is-overdue':'')+(hasChecklist?' has-checklist':''),
    'data-task-id':task.id,'data-due-date':task.dueDate
  },
    context.el('div',{class:'habit-main'},
      context.el('div',{class:'habit-name'},task.title),
      context.el('div',{class:'habit-meta todo-reminder-meta'},
        dueLabel+(recurrence?' · '+recurrence:'')+(hasChecklist?' · Checklist in To-Do':'')))
  );
  const complete=context.el('button',{
    class:'check todo-reminder-complete'+(hasChecklist?' is-checklist-task':''),
    type:'button',
    'aria-label':hasChecklist?'Open To-Do to complete checklist: '+task.title:'Mark complete: '+task.title,
    'aria-pressed':'false',title:hasChecklist?'Complete checklist in To-Do':'Mark complete',
    disabled:hasChecklist
  });
  complete.onclick=event=>{
    if(hasChecklist)return;
    if(event&&typeof event.stopPropagation==='function')event.stopPropagation();
    context.onComplete(task.id,task.dueDate);
  };
  row.appendChild(complete);
  return row;
}
