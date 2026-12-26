'use strict';

function validate(dependencies){
  if(!dependencies||typeof dependencies!=='object'||Array.isArray(dependencies)){
    throw new TypeError('To-Do controller dependencies are required');
  }
  const requiredFunctions=[
    'getTasks','commitTasks','getTodayDate','isTodaySelected','formatDate',
    'createId','getFormHost','captureModalFocusRestore','hideModal','showModal',
    'rerender','showToast','recordDiagnostic','focusViewHeading'
  ];
  for(const name of requiredFunctions){
    if(typeof dependencies[name]!=='function'){
      throw new TypeError('To-Do controller requires '+name);
    }
  }
  if(!dependencies.model||typeof dependencies.model!=='object') throw new TypeError('To-Do controller requires a task model');
  for(const name of [
    'selectOverdueTasks','selectTasksForMonth','selectCompletedTasksForMonth',
    'selectDueTasks','createTask','updateTask','completeTask','undoLastCompletion','stopTask'
  ]){
    if(typeof dependencies.model[name]!=='function') throw new TypeError('To-Do controller model requires '+name);
  }
  if(!dependencies.state||typeof dependencies.state.selectedMonth!=='string'||
    typeof dependencies.state.moveToPreviousMonth!=='function'||
    typeof dependencies.state.moveToNextMonth!=='function'){
    throw new TypeError('To-Do controller requires month navigation state');
  }
  if(!dependencies.view||typeof dependencies.view.render!=='function'||
    typeof dependencies.view.renderTodayReminderRow!=='function'){
    throw new TypeError('To-Do controller requires planner and Today views');
  }
  if(!dependencies.formView||typeof dependencies.formView.render!=='function'){
    throw new TypeError('To-Do controller requires a form view');
  }
  if(typeof dependencies.el!=='function') throw new TypeError('To-Do controller requires an element factory');
  if(!dependencies.document||typeof dependencies.document.querySelector!=='function'){
    throw new TypeError('To-Do controller requires the document for focus restoration');
  }
}

export function createTodoController(dependencies){
  validate(dependencies);
  const {
    getTasks,commitTasks,model,state,view,formView,el,getCustomListData,
    getTodayDate,isTodaySelected,formatDate,createId,getFormHost,
    captureModalFocusRestore,hideModal,showModal,rerender,showToast,
    recordDiagnostic,document,focusViewHeading
  }=dependencies;
  let disposed=false;

  function isActive(){
    return !disposed;
  }

  function tasks(){
    const current=getTasks();
    if(!Array.isArray(current)) throw new TypeError('To-Do task source must return an array');
    return current;
  }

  function findTask(id){
    return tasks().find(task=>task&&task.id===id)||null;
  }

  function restoreActionFocus(){
    if(!isActive()) return;
    const nextAction=document.querySelector(
      '.today-slide.active .today-anytime-task-row .todo-reminder-complete, .todo-task-row .todo-task-toggle'
    );
    if(nextAction&&typeof nextAction.focus==='function'){
      nextAction.focus({preventScroll:true});
      return;
    }
    focusViewHeading();
  }

  function persist(nextTasks){
    try{
      commitTasks(nextTasks);
      return true;
    }catch(_error){
      recordDiagnostic('storage-write-failed');
      showToast('Could not save task changes. Your existing task list was not changed.');
      return false;
    }
  }

  function render(container){
    if(!isActive()) return null;
    const todayKey=getTodayDate();
    const selectedMonth=state.selectedMonth;
    const [year,month]=selectedMonth.split('-').map(Number);
    const monthLabel=new Intl.DateTimeFormat(undefined,{
      month:'long',year:'numeric'
    }).format(new Date(year,month-1,1));
    const currentTasks=tasks();
    const overdueTasks=model.selectOverdueTasks(currentTasks,todayKey)
      .filter(task=>task && typeof task.id==='string');
    const overdueIds=new Set(overdueTasks.map(task=>task.id));
    const monthTasks=model.selectTasksForMonth(currentTasks,selectedMonth)
      .filter(task=>task && typeof task.id==='string' && task.dueDate>=todayKey&&!overdueIds.has(task.id));
    const completedTasks=model.selectCompletedTasksForMonth(currentTasks,selectedMonth)
      .filter(task=>task && typeof task.id==='string');

    return view.render(container,{
      el,
      selectedMonth,
      monthLabel,
      overdueTasks,
      monthTasks,
      completedTasks,
      formatDate:value=>formatDate(new Date(value+'T12:00:00'),{
        month:'short',day:'numeric',year:'numeric'
      }),
      onPreviousMonth:()=>{
        if(!isActive()) return;
        state.moveToPreviousMonth();
        rerender();
      },
      onNextMonth:()=>{
        if(!isActive()) return;
        state.moveToNextMonth();
        rerender();
      },
      onEdit:id=>openForm(id),
      onComplete:(id,expectedDueDate)=>complete(id,expectedDueDate),
      onUndoComplete:(id,expectedDueDate,expectedCompletedDueDate)=>
        undoComplete(id,expectedDueDate,expectedCompletedDueDate),
      onStop:(id,expectedDueDate)=>stop(id,expectedDueDate),
      onToggleChecklistItem:(id,itemId,completed,expectedDueDate)=>toggleChecklistItem(id,itemId,completed,expectedDueDate)
    });
  }

  function openForm(taskId){
    if(!isActive()) return false;
    const task=taskId===undefined||taskId===null?null:findTask(taskId);
    if(taskId!==undefined&&taskId!==null&&!task) return false;

    captureModalFocusRestore();
    formView.render(getFormHost(),{
      el,
      task,
      customListData:typeof getCustomListData==='function'?getCustomListData():{lists:[],quantityPresets:[]},
      todayDate:getTodayDate(),
      id:createId(),
      onCancel:()=>{if(isActive()) hideModal();},
      onSubmit:draft=>submitForm(task?task.id:null,draft)
    });
    showModal('#todo-task-title');
    return true;
  }

  function submitForm(taskId,draft){
    if(!isActive()) return false;
    const currentTasks=tasks();
    let nextTasks;
    let message;
    try {
      if(taskId!==null){
        const currentTask=currentTasks.find(item=>item&&item.id===taskId);
        if(!currentTask){
          showToast('This task has changed. Refresh the list and try again.');
          return false;
        }
        const result=model.updateTask(currentTask,draft);
        if(!result.ok){
          showToast('Could not save this task. Your existing task list was not changed.');
          return false;
        }
        nextTasks=currentTasks.map(item=>item && item.id===taskId?result.task:item);
        message='Task updated';
      }else{
        const created=model.createTask({...draft,id:createId()});
        nextTasks=[...currentTasks,created];
        message='Task added';
      }
    } catch (_error) {
      showToast('Could not save this task. Your existing task list was not changed.');
      return false;
    }
    if(!persist(nextTasks)) return false;
    hideModal();
    rerender();
    showToast(message);
    return true;
  }

  function complete(id,expectedDueDate){
    if(!isActive()) return false;
    const task=findTask(id);
    if(!task){
      rerender();
      return false;
    }
    let result;
    try{
      result=model.completeTask(task,{
        completedDate:getTodayDate(),
        expectedDueDate,
        completeChecklist:true
      });
    }catch(_error){
      showToast('This task could not be completed. Your existing task list was not changed.');
      rerender();
      return false;
    }
    if(!result || !result.ok){
      showToast(result && result.reason==='checklist-incomplete'
        ?'Complete every checklist item before finishing this task.'
        :'This task has changed. Refresh the list and try again.');
      rerender();
      return false;
    }
    const nextTasks=tasks().map(item=>item && item.id===id?result.task:item);
    if(!persist(nextTasks)) return false;
    rerender();
    restoreActionFocus();
    const hasChecklist=Array.isArray(task.items)&&task.items.length>0;
    const completionMessage=result.nextDueDate
      ?(hasChecklist?'Task and all checklist items completed. Next occurrence scheduled.':'Task completed. Next occurrence scheduled.')
      :(hasChecklist?'Task and all checklist items completed.':'Task completed');
    showToast(completionMessage);
    return true;
  }

  function toggleChecklistItem(id,itemId,completed,expectedDueDate){
    if(!isActive()) return false;
    const task=findTask(id);
    if(!task){rerender();return false;}
    let result;
    try{
      result=model.toggleChecklistItem(task,itemId,{
        completed,expectedDueDate
      });
    }catch(_error){
      showToast('This checklist item could not be updated. Your existing task list was not changed.');
      rerender();
      return false;
    }
    if(!result || !result.ok){
      showToast(result && result.reason==='stale-occurrence'
        ?'This task has changed. Refresh the list and try again.'
        :'This checklist item could not be updated.');
      rerender();
      return false;
    }
    let updated=result.task;
    let message='Checklist item updated';
    if(result.allCompleted){
      let completion;
      try{
        completion=model.completeTask(updated,{
          completedDate:getTodayDate(),
          expectedDueDate:task.dueDate,
          undoItems:task.items
        });
      }catch(_error){
        showToast('The task could not be completed. Your checklist was not changed.');
        rerender();
        return false;
      }
      if(!completion || !completion.ok){
        showToast('The task could not be completed. Your checklist was not changed.');
        rerender();
        return false;
      }
      updated=completion.task;
      message=completion.nextDueDate
        ?'All items completed. Next occurrence scheduled.'
        :'All items completed. Task finished.';
    }
    const nextTasks=tasks().map(item=>item && item.id===id?updated:item);
    if(!persist(nextTasks)) return false;
    rerender();
    restoreActionFocus();
    showToast(message);
    return true;
  }

  function undoComplete(id,expectedDueDate,expectedCompletedDueDate){
    if(!isActive()) return false;
    const task=findTask(id);
    if(!task){
      rerender();
      return false;
    }
    let result;
    try{
      result=model.undoLastCompletion(task,{
        expectedDueDate,
        expectedCompletedDueDate
      });
    }catch(_error){
      showToast('This completion could not be reversed. Your task list was not changed.');
      rerender();
      return false;
    }
    if(!result || !result.ok){
      showToast(result && result.reason==='undo-unavailable'
        ?'This older completion cannot be safely reversed.'
        :'This completion has changed. Refresh the list and try again.');
      rerender();
      return false;
    }
    const nextTasks=tasks().map(item=>item && item.id===id?result.task:item);
    if(!persist(nextTasks)) return false;
    rerender();
    restoreActionFocus();
    showToast('Task completion reversed');
    return true;
  }

  function stop(id,expectedDueDate){
    if(!isActive()) return false;
    const task=findTask(id);
    if(!task) return false;
    let result;
    try{
      result=model.stopTask(task,{expectedDueDate});
    }catch(_error){
      showToast('This recurring task could not be stopped. Your task list was not changed.');
      rerender();
      return false;
    }
    if(!result || !result.ok){
      showToast('This task has changed. Refresh the list and try again.');
      return false;
    }
    const nextTasks=tasks().map(item=>item && item.id===id?result.task:item);
    if(!persist(nextTasks)) return false;
    rerender();
    showToast('Recurring task stopped');
    return true;
  }

  function getTodayDueTasks(){
    if(!isActive()||!isTodaySelected()) return [];
    return model.selectDueTasks(tasks(),getTodayDate());
  }

  function renderTodayReminderRow(task){
    if(!isActive()) return null;
    return view.renderTodayReminderRow(task,{
      el,
      todayDate:getTodayDate(),
      formatDate,
      onComplete:(id,expectedDueDate)=>complete(id,expectedDueDate)
    });
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    return true;
  }

  return Object.freeze({
    render,
    openForm,
    complete,
    toggleChecklistItem,
    undoComplete,
    stop,
    getTodayDueTasks,
    renderTodayReminderRow,
    dispose,
    get isDisposed(){ return disposed; }
  });
}

