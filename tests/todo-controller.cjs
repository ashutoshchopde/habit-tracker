'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');

let createTodoController;
const controllerReady=import('../src/controllers/todo-controller.mjs').then(module=>{
  createTodoController=module.createTodoController;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await controllerReady;
  return callback();
});

function createTask(id,title,dueDate,recurrence='none',status='active'){
  return {id,title,dueDate,recurrence,status,completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null};
}

function createHarness(overrides={}){
  const tasks=[
    createTask('overdue','Pay phone bill','2026-12-14','weekly'),
    createTask('upcoming','Pay electricity bill','2026-12-24','monthly'),
    createTask('completed','Pay rent','2026-12-08','none','completed')
  ];
  let selectedMonth='2026-12';
  const state={
    get selectedMonth(){return selectedMonth;},
    moveToPreviousMonth(){selectedMonth='2026-11';return selectedMonth;},
    moveToNextMonth(){selectedMonth='2027-01';return selectedMonth;}
  };
  const calls=[];
  const viewResults=[];
  const formResults=[];
  const notifications=[];
  const diagnostics=[];
  const counters={rerenders:0,commits:0,focusRestores:0,headingFocus:0,modalShown:0,modalHidden:0,captureFocus:0};
  const model={
    selectOverdueTasks(items,date){
      calls.push(['selectOverdueTasks',items,date]);
      return items.filter(item=>item.status==='active'&&item.dueDate<date);
    },
    selectTasksForMonth(items,month){
      calls.push(['selectTasksForMonth',items,month]);
      return items.filter(item=>item.status==='active'&&item.dueDate.slice(0,7)===month);
    },
    selectCompletedTasksForMonth(items,month){
      calls.push(['selectCompletedTasksForMonth',items,month]);
      return items.filter(item=>item.status==='completed'&&item.dueDate.slice(0,7)===month);
    },
    selectDueTasks(items,date){
      calls.push(['selectDueTasks',items,date]);
      return items.filter(item=>item.status==='active'&&item.dueDate<=date);
    },
    createTask(draft){
      calls.push(['createTask',draft]);
      return {...draft,status:'active'};
    },
    updateTask(task,draft){
      calls.push(['updateTask',task,draft]);
      return {ok:true,task:{...task,...draft}};
    },
    toggleChecklistItem(task,itemId,options){
      calls.push(['toggleChecklistItem',task,itemId,options]);
      if(overrides.toggleResult) return overrides.toggleResult;
      const items=(task.items||[]).map(item=>item.id===itemId?{...item,completed:options.completed}:item);
      return {ok:true,task:{...task,items},allCompleted:items.length>0&&items.every(item=>item.completed)};
    },
    completeTask(task,options){
      calls.push(['completeTask',task,options]);
      if(overrides.completeResult) return overrides.completeResult(task,options);
      return {ok:true,task:{...task,status:task.recurrence==='none'?'completed':'active',completedCount:task.completedCount+1,
        dueDate:task.recurrence==='none'?task.dueDate:'2027-01-14'},nextDueDate:task.recurrence==='none'?null:'2027-01-14'};
    },
    undoLastCompletion(task,options){
      calls.push(['undoLastCompletion',task,options]);
      if(overrides.undoResult) return overrides.undoResult(task,options);
      return {ok:true,task:{...task,dueDate:'2026-12-14',status:'active',completedCount:0}};
    },
    stopTask(task,options){
      calls.push(['stopTask',task,options]);
      if(overrides.stopResult) return overrides.stopResult(task,options);
      return {ok:true,task:{...task,status:'stopped'}};
    }
  };
  const view={
    render(container,context){
      calls.push(['view.render',container,context]);
      viewResults.push(context);
      return {rendered:true};
    },
    renderTodayReminderRow(task,context){
      calls.push(['view.renderTodayReminderRow',task,context]);
      return {task,context};
    }
  };
  const formView={
    render(host,context){
      calls.push(['formView.render',host,context]);
      formResults.push(context);
      return {form:true};
    }
  };
  const host={id:'modal-content'};
  let dateOffset=0;
  let tasksRef=tasks;
  let failCommit=false;
  const document={querySelector(selector){
    calls.push(['document.querySelector',selector]);
    return {focus(options){calls.push(['focus',options]);}};
  }};
  const controller=createTodoController({
    getTasks:()=>tasksRef,
    getCustomListData:()=>({lists:[],quantityPresets:[]}),
    commitTasks(next){
      counters.commits++;
      if(failCommit) throw new Error('simulated persistence error');
      tasksRef=next;
    },
    model,
    state,
    view,
    formView,
    el:(tag,attributes,...children)=>({tag,attributes,children}),
    getTodayDate:()=> '2026-12-19',
    isTodaySelected:()=>dateOffset===0,
    formatDate:date=>date.toISOString().slice(0,10),
    createId:()=> 'generated-task-id',
    getFormHost:()=>host,
    captureModalFocusRestore:()=>{counters.captureFocus++;},
    hideModal:()=>{counters.modalHidden++;},
    showModal:selector=>{counters.modalShown++;calls.push(['showModal',selector]);},
    rerender:()=>{counters.rerenders++;},
    showToast:message=>notifications.push(message),
    recordDiagnostic:code=>diagnostics.push(code),
    document,
    focusViewHeading:()=>{counters.headingFocus++;}
  });
  return {
    controller,model,view,viewResults,formResults,calls,notifications,diagnostics,
    counters,state,document,host,
    get tasks(){return tasksRef;},
    setDateOffset(value){dateOffset=value;},
    failCommit(){failCommit=true;}
  };
}

test('controller validates explicit feature dependencies and existing model/view contracts',()=>{
  assert.throws(()=>createTodoController(),/dependencies/);
  const h=createHarness();
  assert.equal(typeof h.controller.render,'function');
  assert.equal(typeof h.controller.openForm,'function');
  assert.equal(typeof h.controller.complete,'function');
  assert.equal(typeof h.controller.toggleChecklistItem,'function');
  assert.equal(typeof h.controller.undoComplete,'function');
  assert.equal(typeof h.controller.stop,'function');
  assert.equal(typeof h.controller.dispose,'function');
});

test('planner delegates filtering to TodoModel and markup to TodoView',()=>{
  const h=createHarness();
  const host={tag:'main'};
  const result=h.controller.render(host);
  assert.deepEqual(result,{rendered:true});
  const context=h.viewResults[0];
  assert.equal(context.selectedMonth,'2026-12');
  assert.equal(context.monthLabel,'December 2026');
  assert.deepEqual(context.overdueTasks.map(task=>task.id),['overdue']);
  assert.deepEqual(context.monthTasks.map(task=>task.id),['upcoming']);
  assert.deepEqual(context.completedTasks.map(task=>task.id),['completed']);
  assert.ok(h.calls.some(call=>call[0]==='selectOverdueTasks'));
  assert.ok(h.calls.some(call=>call[0]==='selectTasksForMonth'));
  assert.ok(h.calls.some(call=>call[0]==='selectCompletedTasksForMonth'));
  assert.equal(context.formatDate('2026-12-24'),'2026-12-24');
  context.onPreviousMonth();
  assert.equal(h.state.selectedMonth,'2026-11');
  context.onNextMonth();
  assert.equal(h.state.selectedMonth,'2027-01');
  assert.equal(h.counters.rerenders,2);
});

test('Today due tasks use the current shared task list and are empty when Today is not selected',()=>{
  const h=createHarness();
  h.setDateOffset(1);
  assert.equal(h.controller.getTodayDueTasks().length,0);
  assert.equal(h.calls.some(call=>call[0]==='selectDueTasks'),false);
  h.setDateOffset(0);
  assert.deepEqual(h.controller.getTodayDueTasks().map(task=>task.id),['overdue']);
  const dueCall=h.calls.find(call=>call[0]==='selectDueTasks');
  assert.equal(dueCall[1],h.tasks);
  assert.equal(dueCall[2],'2026-12-19');
});

test('Today reminder markup delegates completion to the controller and stops row bubbling',()=>{
  const h=createHarness();
  const task=h.tasks[0];
  const result=h.controller.renderTodayReminderRow(task);
  assert.equal(result.task,task);
  assert.equal(typeof result.context.onComplete,'function');
  result.context.onComplete('overdue','2026-12-14');
  const completeCall=h.calls.find(call=>call[0]==='completeTask');
  assert.equal(completeCall[1].id,'overdue');
  assert.equal(completeCall[2].expectedDueDate,'2026-12-14');
  assert.equal(typeof result.context.el,'function');
  assert.equal(h.calls.some(call=>call[0]==='view.renderTodayReminderRow'),true);
});

test('create form uses the model factory and commits through the injected shared-state boundary',()=>{
  const h=createHarness();
  assert.equal(h.controller.openForm(),true);
  assert.equal(h.counters.captureFocus,1);
  assert.equal(h.counters.modalShown,1);
  assert.equal(h.calls.at(-1)[0],'showModal');
  const context=h.formResults[0];
  assert.equal(context.task,null);
  assert.equal(context.todayDate,'2026-12-19');
  assert.equal(context.id,'generated-task-id');
  assert.equal(context.onSubmit({title:'Pay water bill',dueDate:'2026-12-20',recurrence:'monthly'}),true);
  const modelCall=h.calls.find(call=>call[0]==='createTask');
  assert.deepEqual(JSON.parse(JSON.stringify(modelCall[1])),{
    title:'Pay water bill',dueDate:'2026-12-20',recurrence:'monthly',id:'generated-task-id'
  });
  assert.equal(h.tasks.length,4);
  assert.equal(h.tasks[3].title,'Pay water bill');
  assert.equal(h.counters.commits,1);
  assert.equal(h.counters.modalHidden,1);
  assert.equal(h.counters.rerenders,1);
  assert.equal(h.notifications.at(-1),'Task added');
});

test('edit form looks up the current task at submit time and delegates schedule rules to the model',()=>{
  const h=createHarness();
  assert.equal(h.controller.openForm('upcoming'),true);
  const context=h.formResults[0];
  assert.equal(context.task.id,'upcoming');
  const originalTask=context.task;
  assert.equal(context.onSubmit({title:'Pay electricity bill early',dueDate:'2026-12-24',recurrence:'monthly'}),true);
  const updateCall=h.calls.find(call=>call[0]==='updateTask');
  assert.equal(updateCall[1],originalTask);
  assert.equal(updateCall[2].title,'Pay electricity bill early');
  assert.equal(h.tasks.find(task=>task.id==='upcoming').title,'Pay electricity bill early');
  assert.equal(h.notifications.at(-1),'Task updated');
});

test('open form refuses a task that no longer exists',()=>{
  const h=createHarness();
  assert.equal(h.controller.openForm('deleted-task'),false);
  assert.equal(h.counters.captureFocus,0);
  assert.equal(h.formResults.length,0);
});

test('complete delegates the occurrence and completion date to the model, commits and restores focus',()=>{
  const h=createHarness();
  assert.equal(h.controller.complete('overdue','2026-12-14'),true);
  const call=h.calls.find(item=>item[0]==='completeTask');
  assert.equal(call[1].id,'overdue');
  assert.deepEqual(JSON.parse(JSON.stringify(call[2])),{
    completedDate:'2026-12-19',expectedDueDate:'2026-12-14',completeChecklist:true
  });
  assert.equal(h.tasks[0].dueDate,'2027-01-14');
  assert.equal(h.counters.commits,1);
  assert.equal(h.counters.rerenders,1);
  assert.equal(h.counters.focusRestores,0);
  assert.equal(h.counters.headingFocus,0);
  assert.equal(h.notifications.at(-1),'Task completed. Next occurrence scheduled.');
});

test('direct completion completes the entire checklist with one task-level action',()=>{
  const h=createHarness();
  h.tasks[0]={...h.tasks[0],items:[
    {id:'rice',sourceItemId:'rice',name:'Rice',quantities:[],completed:false},
    {id:'milk',sourceItemId:'milk',name:'Milk',quantities:[],completed:false}
  ]};
  assert.equal(h.controller.complete('overdue','2026-12-14'),true);
  const call=h.calls.find(item=>item[0]==='completeTask');
  assert.equal(call[2].completeChecklist,true);
  assert.equal(h.counters.commits,1);
  assert.equal(h.notifications.at(-1),'Task and all checklist items completed. Next occurrence scheduled.');
});

test('stale completion is rejected without changing the task list',()=>{
  const h=createHarness({completeResult:()=>({ok:false,reason:'stale-occurrence'})});
  const previous=h.tasks;
  assert.equal(h.controller.complete('overdue','2026-12-13'),false);
  assert.equal(h.tasks,previous);
  assert.equal(h.counters.commits,0);
  assert.equal(h.counters.rerenders,1);
  assert.equal(h.notifications.at(-1),'This task has changed. Refresh the list and try again.');
});

test('undo delegates expected occurrence values to the model before committing',()=>{
  const h=createHarness();
  assert.equal(h.controller.undoComplete('completed','2026-12-08','2026-12-08'),true);
  const call=h.calls.find(item=>item[0]==='undoLastCompletion');
  assert.deepEqual(JSON.parse(JSON.stringify(call[2])),{expectedDueDate:'2026-12-08',expectedCompletedDueDate:'2026-12-08'});
  assert.equal(h.counters.commits,1);
  assert.equal(h.notifications.at(-1),'Task completion reversed');
});

test('undo reports unavailable historical reversals without fabricating a task transition',()=>{
  const h=createHarness({undoResult:()=>({ok:false,reason:'undo-unavailable'})});
  const previous=h.tasks;
  assert.equal(h.controller.undoComplete('completed','2026-12-08','2026-12-08'),false);
  assert.equal(h.tasks,previous);
  assert.equal(h.counters.commits,0);
  assert.equal(h.notifications.at(-1),'This older completion cannot be safely reversed.');
});

test('stop delegates expected due date to TodoModel and commits the stopped task',()=>{
  const h=createHarness();
  assert.equal(h.controller.stop('overdue','2026-12-14'),true);
  const call=h.calls.find(item=>item[0]==='stopTask');
  assert.deepEqual(JSON.parse(JSON.stringify(call[2])),{expectedDueDate:'2026-12-14'});
  assert.equal(h.tasks[0].status,'stopped');
  assert.equal(h.notifications.at(-1),'Recurring task stopped');
});

test('persistence failure records only a safe category and does not run success callbacks',()=>{
  const h=createHarness();
  h.failCommit();
  assert.equal(h.controller.complete('overdue','2026-12-14'),false);
  assert.deepEqual(h.diagnostics,['storage-write-failed']);
  assert.match(h.notifications.at(-1),/existing task list was not changed/);
  assert.equal(h.counters.rerenders,0);
});

test('controller instances keep their selected month state and task collection independent',()=>{
  const first=createHarness();
  const second=createHarness();
  const firstView=first.controller.render({});
  const secondView=second.controller.render({});
  first.viewResults[0].onPreviousMonth();
  assert.equal(first.state.selectedMonth,'2026-11');
  assert.equal(second.state.selectedMonth,'2026-12');
  assert.notEqual(firstView,secondView);
});

test('dispose is idempotent and rendered callbacks stop invoking app services afterwards',()=>{
  const h=createHarness();
  h.controller.render({});
  const context=h.viewResults[0];
  assert.equal(h.controller.dispose(),true);
  assert.equal(h.controller.dispose(),false);
  assert.equal(h.controller.isDisposed,true);
  assert.equal(h.controller.render({}),null);
  assert.equal(h.controller.openForm(),false);
  const previousRenders=h.counters.rerenders;
  context.onPreviousMonth();
  context.onNextMonth();
  context.onComplete('overdue','2026-12-14');
  context.onUndoComplete('completed','2026-12-08','2026-12-08');
  context.onStop('overdue','2026-12-14');
  assert.equal(h.counters.rerenders,previousRenders);
  assert.equal(h.counters.commits,0);
});


test('individual checklist completion persists progress and automatically completes the final item',()=>{
  const h=createHarness();
  const task={...h.tasks[0],items:[
    {id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[{amount:250,unit:'g'}],completed:false},
    {id:'tomato',sourceItemId:'tomato',name:'Tomato',quantities:[{amount:500,unit:'g'}],completed:false}
  ]};
  h.tasks[0]=task;
  assert.equal(h.controller.toggleChecklistItem(task.id,'carrot',true,task.dueDate),true);
  assert.equal(h.tasks[0].items[0].completed,true);
  assert.equal(h.tasks[0].items[1].completed,false);
  const beforeFinalToggle=h.tasks[0].items;
  assert.equal(h.controller.toggleChecklistItem(task.id,'tomato',true,task.dueDate),true);
  const completeCall=h.calls.filter(item=>item[0]==='completeTask').at(-1);
  assert.deepEqual(completeCall[2].undoItems,beforeFinalToggle);
  assert.equal(h.tasks[0].dueDate,'2027-01-14');
  assert.ok(h.notifications.at(-1).includes('All items completed'));
  assert.equal(h.counters.commits,2);
});

test('task item completion rejects a stale or missing task without committing',()=>{
  const h=createHarness({toggleResult:{ok:false,reason:'stale-occurrence'}});
  assert.equal(h.controller.toggleChecklistItem('overdue','carrot',true,'2026-12-13'),false);
  assert.equal(h.counters.commits,0);
  assert.ok(h.notifications.at(-1).includes('changed'));
});


test('render tolerates stale null rows in model results and model errors never escape task actions',()=>{
  const renderHarness=createHarness();
  renderHarness.model.selectOverdueTasks=()=>[null,renderHarness.tasks[0]];
  renderHarness.model.selectTasksForMonth=()=>[];
  renderHarness.model.selectCompletedTasksForMonth=()=>[];
  assert.doesNotThrow(()=>renderHarness.controller.render({}));

  const cases=[
    ['complete','completeTask',['overdue','2026-12-14']],
    ['toggleChecklistItem','toggleChecklistItem',['overdue','item',true,'2026-12-14']],
    ['undoComplete','undoLastCompletion',['completed','2026-12-08','2026-12-08']],
    ['stop','stopTask',['overdue','2026-12-14']]
  ];
  for(const [action,modelMethod,args] of cases){
    const h=createHarness();
    h.model[modelMethod]=()=>{throw new RangeError('simulated recurrence date overflow');};
    assert.equal(h.controller[action](...args),false,action+' should be contained');
    assert.equal(h.counters.commits,0,action+' must not persist a partial transition');
    assert.ok(h.notifications.at(-1),action+' should report a recoverable failure');
  }
});
