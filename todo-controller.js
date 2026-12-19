(function attachTodoController(global){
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

function create(dependencies){
  validate(dependencies);
  const {
    getTasks,commitTasks,model,state,view,formView,el,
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
    const overdueTasks=model.selectOverdueTasks(currentTasks,todayKey);
    const overdueIds=new Set(overdueTasks.map(task=>task.id));
    const monthTasks=model.selectTasksForMonth(currentTasks,selectedMonth)
      .filter(task=>task.dueDate>=todayKey&&!overdueIds.has(task.id));
    const completedTasks=model.selectCompletedTasksForMonth(currentTasks,selectedMonth);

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
      onStop:(id,expectedDueDate)=>stop(id,expectedDueDate)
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
        nextTasks=currentTasks.map(item=>item.id===taskId?result.task:item);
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
    const result=model.completeTask(task,{
      completedDate:getTodayDate(),
      expectedDueDate
    });
    if(!result.ok){
      showToast('This task has changed. Refresh the list and try again.');
      rerender();
      return false;
    }
    const nextTasks=tasks().map(item=>item.id===id?result.task:item);
    if(!persist(nextTasks)) return false;
    rerender();
    restoreActionFocus();
    showToast(result.nextDueDate?'Task completed. Next occurrence scheduled.':'Task completed');
    return true;
  }

  function undoComplete(id,expectedDueDate,expectedCompletedDueDate){
    if(!isActive()) return false;
    const task=findTask(id);
    if(!task){
      rerender();
      return false;
    }
    const result=model.undoLastCompletion(task,{
      expectedDueDate,
      expectedCompletedDueDate
    });
    if(!result.ok){
      showToast(result.reason==='undo-unavailable'
        ?'This older completion cannot be safely reversed.'
        :'This completion has changed. Refresh the list and try again.');
      rerender();
      return false;
    }
    const nextTasks=tasks().map(item=>item.id===id?result.task:item);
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
    const result=model.stopTask(task,{expectedDueDate});
    if(!result.ok){
      showToast('This task has changed. Refresh the list and try again.');
      return false;
    }
    const nextTasks=tasks().map(item=>item.id===id?result.task:item);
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
    undoComplete,
    stop,
    getTodayDueTasks,
    renderTodayReminderRow,
    dispose,
    get isDisposed(){ return disposed; }
  });
}

global.TodoController=Object.freeze({create});
})(typeof window!=='undefined'?window:globalThis);
