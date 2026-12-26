'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
let model;
const modelReady = import('../src/models/todo-model.mjs').then(module => { model = module.TodoModel; });
const test = (name, callback) => nodeTest(name, async () => {
  await modelReady;
  return callback();
});
const plain = value => JSON.parse(JSON.stringify(value));

function task(overrides = {}){
  return {
    id:'utility-bill',
    title:'Pay electricity bill',
    dueDate:'2026-12-14',
    recurrence:'none',
    status:'active',
    ...overrides
  };
}

test('To-Do model exposes an immutable, explicit recurrence contract',()=>{
  assert.equal(typeof model.validateTaskDraft,'function');
  assert.equal(typeof model.createTask,'function');
  assert.equal(typeof model.sanitizeTask,'function');
  assert.equal(typeof model.completeTask,'function');
  assert.equal(typeof model.stopTask,'function');
  assert.equal(typeof model.getNextDueDate,'function');
  assert.equal(Object.isFrozen(model),true);
  assert.deepEqual(Array.from(model.RECURRENCES),['none','daily','weekly','monthly','yearly']);
});

test('task dates accept only real zero-padded local calendar keys',()=>{
  for(const date of ['2026-01-01','2024-02-29','2026-12-31']) assert.equal(model.isValidDateKey(date),true);
  for(const date of ['2026-2-01','2026-02-29','2025-02-29','2026-04-31','2026-13-01','2026-00-01','2026-12-1','2026-12-01T00:00:00Z','',null]) {
    assert.equal(model.isValidDateKey(date),false,String(date));
  }
});

test('task draft validates required title, ID, due date and supported recurrence',()=>{
  assert.deepEqual(plain(model.validateTaskDraft(task())),{valid:true,errors:{}});
  assert.equal(model.validateTaskDraft({...task(),title:'   '}).valid,false);
  assert.equal(model.validateTaskDraft({...task(),title:'x'.repeat(161)}).errors.title,'Title must be 160 characters or fewer');
  assert.equal(model.validateTaskDraft({...task(),id:' '}).errors.id,'A task ID is required');
  assert.equal(model.validateTaskDraft({...task(),dueDate:'2026-02-30'}).errors.dueDate,'Choose a valid date');
  assert.equal(model.validateTaskDraft({...task(),recurrence:'hourly'}).errors.recurrence,'Choose a supported recurrence');
  assert.equal(model.validateTaskDraft(null).valid,false);
});

test('creating a task trims its title and creates one active anchored occurrence',()=>{
  const created = model.createTask(task({title:'  Pay electricity bill  ',recurrence:'monthly'}));
  assert.deepEqual(plain(created),{
    id:'utility-bill',
    title:'Pay electricity bill',
    dueDate:'2026-12-14',
    anchorDate:'2026-12-14',
    recurrence:'monthly',
    status:'active',
    completedCount:0,
    lastCompletedDate:null,
    lastCompletedDueDate:null,
    listId:null,
    items:[],
    templateItemIds:[],
    lastCompletedItems:[]
  });
});

test('task sanitization rejects malformed records and safely defaults additive fields',()=>{
  const legacy = model.sanitizeTask({
    id:'phone-bill',title:'Pay phone bill',dueDate:'2026-12-18',recurrence:'none'
  });
  assert.equal(legacy.status,'active');
  assert.equal(legacy.anchorDate,'2026-12-18');
  assert.equal(legacy.completedCount,0);
  assert.equal(model.sanitizeTask({...task(),status:'pending'}),null);
  assert.equal(model.sanitizeTask({...task(),anchorDate:'2027-01-01'}),null);
  assert.equal(model.sanitizeTask({...task(),completedCount:-1}),null);
  assert.equal(model.sanitizeTask({...task(),lastCompletedDate:'bad-date'}),null);
});

test('due and overdue selectors carry the same pending occurrence without rewriting its due date',()=>{
  const overdue = task({recurrence:'weekly'});
  const dueToday = task({id:'internet',dueDate:'2026-12-18'});
  const future = task({id:'rent',dueDate:'2026-12-21'});
  const tasks = [overdue,dueToday,future,task({id:'done',status:'completed'})];
  assert.deepEqual(Array.from(model.selectDueTasks(tasks,'2026-12-18'),item=>item.id),['utility-bill','internet']);
  assert.deepEqual(Array.from(model.selectOverdueTasks(tasks,'2026-12-18'),item=>item.id),['utility-bill']);
  assert.equal(overdue.dueDate,'2026-12-14');
  assert.deepEqual(Array.from(model.selectDueTasks(tasks,'2026-12-13'),item=>item.id),[]);
});

test('month selection returns only active stored occurrences and never materializes a future recurrence',()=>{
  const recurring = task({recurrence:'daily'});
  const future = task({id:'later',dueDate:'2027-01-02'});
  const completed = task({id:'done',status:'completed'});
  const stopped = task({id:'stopped',status:'stopped'});
  assert.deepEqual(Array.from(model.selectTasksForMonth([recurring,future,completed,stopped],'2026-12'),item=>item.id),['utility-bill']);
  assert.deepEqual(Array.from(model.selectTasksForMonth([recurring],'2027-01'),item=>item.id),[]);
  assert.throws(()=>model.selectTasksForMonth([recurring],'2026-13'),/valid month/);
});

test('daily and weekly recurrence advance from the schedule after on-time completion',()=>{
  assert.equal(model.getNextDueDate('2026-12-14','daily','2026-12-14','2026-12-14'),'2026-12-15');
  assert.equal(model.getNextDueDate('2026-12-14','weekly','2026-12-14','2026-12-14'),'2026-12-21');
});

test('late completion skips missed occurrences and selects the first scheduled date after completion',()=>{
  assert.equal(model.getNextDueDate('2026-12-14','daily','2026-12-14','2026-12-17'),'2026-12-18');
  assert.equal(model.getNextDueDate('2026-12-14','weekly','2026-12-14','2026-12-30'),'2027-01-04');
  assert.equal(model.getNextDueDate('2026-12-14','monthly','2026-12-14','2027-03-20'),'2027-04-14');
});

test('early completion does not regenerate the current occurrence',()=>{
  assert.equal(model.getNextDueDate('2026-12-14','daily','2026-12-14','2026-12-10'),'2026-12-15');
  assert.equal(model.getNextDueDate('2026-12-14','monthly','2026-12-14','2026-12-10'),'2027-01-14');
});

test('monthly recurrence clamps day 31 in short months and restores the anchor day',()=>{
  assert.equal(model.getNextDueDate('2026-01-31','monthly','2026-01-31','2026-01-31'),'2026-02-28');
  assert.equal(model.getNextDueDate('2024-01-31','monthly','2024-01-31','2024-01-31'),'2024-02-29');
  assert.equal(model.getNextDueDate('2024-01-31','monthly','2024-02-29','2024-02-29'),'2024-03-31');
  assert.equal(model.getNextDueDate('2024-01-31','monthly','2024-02-29','2024-03-31'),'2024-04-30');
});

test('yearly recurrence clamps leap day without losing its original anchor',()=>{
  assert.equal(model.getNextDueDate('2024-02-29','yearly','2024-02-29','2024-02-29'),'2025-02-28');
  assert.equal(model.getNextDueDate('2024-02-29','yearly','2025-02-28','2025-02-28'),'2026-02-28');
  assert.equal(model.getNextDueDate('2024-02-29','yearly','2026-02-28','2027-01-01'),'2027-02-28');
  assert.equal(model.getNextDueDate('2024-02-29','yearly','2027-02-28','2027-02-28'),'2028-02-29');
});

test('recurrence rejects invalid anchors, occurrences, completion dates and non-recurring schedules',()=>{
  assert.throws(()=>model.getNextDueDate('bad','daily','2026-12-14','2026-12-14'),/valid/);
  assert.throws(()=>model.getNextDueDate('2026-12-14','none','2026-12-14','2026-12-14'),/recurrence/);
  assert.throws(()=>model.getNextDueDate('2026-12-14','daily','2026-12-14','bad'),/valid/);
});

test('completing a recurring task atomically replaces the active occurrence once',()=>{
  const current = model.createTask(task({recurrence:'daily'}));
  const completed = model.completeTask(current,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  });
  assert.equal(completed.ok,true);
  assert.equal(completed.completedOccurrence.dueDate,'2026-12-14');
  assert.equal(completed.nextDueDate,'2026-12-18');
  assert.equal(completed.task.dueDate,'2026-12-18');
  assert.equal(completed.task.status,'active');
  assert.equal(completed.task.completedCount,1);
  const duplicate = model.completeTask(completed.task,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  });
  assert.equal(duplicate.ok,false);
  assert.equal(duplicate.reason,'stale-occurrence');
  assert.equal(duplicate.task.dueDate,'2026-12-18');
});

test('one-time completion closes the task and cannot create a next occurrence',()=>{
  const current = model.createTask(task());
  const result = model.completeTask(current,{completedDate:'2026-12-14',expectedDueDate:'2026-12-14'});
  assert.equal(result.ok,true);
  assert.equal(result.task.status,'completed');
  assert.equal(result.nextDueDate,null);
  assert.deepEqual(Array.from(model.selectDueTasks([result.task],'2026-12-18'),item=>item.id),[]);
  assert.equal(model.completeTask(result.task,{completedDate:'2026-12-18',expectedDueDate:'2026-12-14'}).reason,'not-active');
});

test('stopping a recurring task prevents any next occurrence',()=>{
  const current = model.createTask(task({recurrence:'weekly'}));
  const stopped = model.stopTask(current,{expectedDueDate:'2026-12-14'});
  assert.equal(stopped.ok,true);
  assert.equal(stopped.task.status,'stopped');
  assert.deepEqual(Array.from(model.selectDueTasks([stopped.task],'2027-01-01'),item=>item.id),[]);
  assert.equal(model.stopTask(stopped.task,{expectedDueDate:'2026-12-14'}).reason,'not-active');
});

test('completion rejects invalid dates and stale occurrence commands without mutation',()=>{
  const current = model.createTask(task({recurrence:'weekly'}));
  const badDate = model.completeTask(current,{completedDate:'2026-02-30',expectedDueDate:current.dueDate});
  assert.equal(badDate.ok,false);
  assert.equal(badDate.reason,'invalid-completion-date');
  const stale = model.completeTask(current,{completedDate:'2026-12-14',expectedDueDate:'2026-12-13'});
  assert.equal(stale.ok,false);
  assert.equal(stale.reason,'stale-occurrence');
  assert.equal(current.dueDate,'2026-12-14');
});

test('task sanitizer enforces completion-state consistency and bounded counters',()=>{
  assert.equal(model.sanitizeTask({...task(),status:'completed'}),null);
  assert.equal(model.sanitizeTask({...task(),completedCount:1,lastCompletedDate:'2026-12-14',lastCompletedDueDate:'2026-12-14'}),null);
  assert.equal(model.sanitizeTask({...task(),status:'completed',completedCount:1,lastCompletedDate:'2026-12-14',lastCompletedDueDate:'2026-12-14'}).status,'completed');
  const exhausted=model.sanitizeTask({
    ...task({recurrence:'daily',dueDate:'2026-12-18'}),
    completedCount:1000000,
    lastCompletedDate:'2026-12-17',
    lastCompletedDueDate:'2026-12-17'
  });
  assert.equal(exhausted.completedCount,1000000);
  const result=model.completeTask(exhausted,{completedDate:'2026-12-18',expectedDueDate:'2026-12-18'});
  assert.equal(result.ok,false);
  assert.equal(result.reason,'completion-limit');
});

test('recurrence schedule validation rejects a due date that drifted from its anchor',()=>{
  assert.equal(model.isScheduledOccurrence('2026-12-14','weekly','2026-12-21'),true);
  assert.equal(model.isScheduledOccurrence('2026-12-14','weekly','2026-12-22'),false);
  assert.equal(model.isScheduledOccurrence('2026-01-31','monthly','2026-02-28'),true);
  assert.equal(model.isScheduledOccurrence('2026-01-31','monthly','2026-02-27'),false);
  assert.equal(model.isScheduledOccurrence('2024-02-29','yearly','2025-02-28'),true);
  assert.equal(model.isScheduledOccurrence('2024-02-29','yearly','2025-03-01'),false);
  assert.equal(model.isScheduledOccurrence('2026-12-14','none','2026-12-14'),true);
  assert.equal(model.isScheduledOccurrence('2026-12-14','none','2026-12-15'),false);
});

test('calendar boundary overflow is rejected instead of emitting malformed dates',()=>{
  assert.throws(()=>model.getNextDueDate('9999-12-31','daily','9999-12-31','9999-12-31'),/supported calendar range/);
  assert.throws(()=>model.getNextDueDate('9999-12-31','monthly','9999-12-31','9999-12-31'),/supported calendar range/);
  assert.throws(()=>model.getNextDueDate('9999-12-31','yearly','9999-12-31','9999-12-31'),/supported calendar range/);
});


test('editing a task title preserves its recurrence anchor and completion history',()=>{
  const current=model.createTask(task({recurrence:'weekly'}));
  const completed=model.completeTask(current,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  }).task;
  const result=model.updateTask(completed,{
    title:'Pay rent and utilities',
    dueDate:completed.dueDate,
    recurrence:completed.recurrence
  });
  assert.equal(result.ok,true);
  assert.equal(result.task.title,'Pay rent and utilities');
  assert.equal(result.task.anchorDate,'2026-12-14');
  assert.equal(result.task.dueDate,'2026-12-21');
  assert.equal(result.task.completedCount,1);
  assert.equal(result.task.lastCompletedDueDate,'2026-12-14');
});

test('changing an active task schedule resets the anchor and retains valid completion history',()=>{
  const current=model.createTask(task({recurrence:'monthly'}));
  const completed=model.completeTask(current,{
    completedDate:'2026-12-18',
    expectedDueDate:'2026-12-14'
  }).task;
  const result=model.updateTask(completed,{
    title:completed.title,
    dueDate:'2027-01-18',
    recurrence:'weekly'
  });
  assert.equal(result.ok,true);
  assert.equal(result.task.anchorDate,'2027-01-18');
  assert.equal(result.task.dueDate,'2027-01-18');
  assert.equal(result.task.recurrence,'weekly');
  assert.equal(result.task.completedCount,1);
  assert.equal(model.getNextDueDate(
    result.task.anchorDate,result.task.recurrence,result.task.dueDate,'2027-01-18'
  ),'2027-01-25');
});

test('task editing rejects malformed drafts, completed records and dates before a completed occurrence',()=>{
  const current=model.createTask(task({recurrence:'daily'}));
  const completed=model.completeTask(current,{
    completedDate:'2026-12-16',
    expectedDueDate:'2026-12-14'
  }).task;
  assert.equal(model.updateTask(completed,{
    title:'Edited task',dueDate:'2026-12-15',recurrence:'daily'
  }).reason,'invalid-update');
  assert.equal(model.updateTask(completed,{
    title:'Edited task',dueDate:'bad-date',recurrence:'daily'
  }).reason,'invalid-draft');
  assert.equal(model.updateTask({...completed,status:'stopped'},{
    title:'Edited task',dueDate:completed.dueDate,recurrence:'daily'
  }).reason,'not-active');
  assert.equal(model.updateTask(completed,{
    title:'Edited task',dueDate:completed.dueDate,recurrence:'none'
  }).reason,'invalid-update');
});


test('completed task occurrences remain selectable and expose a reversible completion snapshot',()=>{
  const modelTask=model.createTask(task({recurrence:'weekly'}));
  const completed=model.completeTask(modelTask,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  });
  assert.equal(completed.ok,true);
  assert.deepEqual(plain(completed.task.lastCompletionUndo),{
    dueDate:'2026-12-14',
    completedCount:0,
    lastCompletedDate:null,
    lastCompletedDueDate:null,
    items:[],
    templateItemIds:[]
  });
  const visible=model.selectCompletedTasksForMonth([completed.task],'2026-12');
  assert.equal(visible.length,1);
  assert.equal(visible[0].completedDueDate,'2026-12-14');
  assert.equal(visible[0].activeDueDate,'2026-12-21');
  assert.equal(model.canUndoLastCompletion(completed.task),true);
});

test('undoing a recurring task completion restores its exact previous occurrence and counters',()=>{
  const initial=model.createTask(task({recurrence:'weekly'}));
  const first=model.completeTask(initial,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  }).task;
  const second=model.completeTask(first,{
    completedDate:'2026-12-24',
    expectedDueDate:'2026-12-21'
  }).task;
  const undone=model.undoLastCompletion(second,{
    expectedDueDate:'2026-12-28',
    expectedCompletedDueDate:'2026-12-21'
  });
  assert.equal(undone.ok,true);
  assert.equal(undone.task.dueDate,'2026-12-21');
  assert.equal(undone.task.completedCount,1);
  assert.equal(undone.task.lastCompletedDate,'2026-12-17');
  assert.equal(undone.task.lastCompletedDueDate,'2026-12-14');
  assert.equal(undone.task.lastCompletionUndo,null);
});

test('undoing a completed one-time task returns it to the pending list',()=>{
  const initial=model.createTask(task());
  const completed=model.completeTask(initial,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  }).task;
  const undone=model.undoLastCompletion(completed,{
    expectedDueDate:'2026-12-14',
    expectedCompletedDueDate:'2026-12-14'
  });
  assert.equal(undone.ok,true);
  assert.equal(undone.task.status,'active');
  assert.equal(undone.task.completedCount,0);
  assert.equal(undone.task.lastCompletedDate,null);
  assert.equal(undone.task.lastCompletedDueDate,null);
});

test('undo completion rejects stale commands and never guesses older recurring history',()=>{
  const initial=model.createTask(task({recurrence:'daily'}));
  const first=model.completeTask(initial,{completedDate:'2026-12-14',expectedDueDate:'2026-12-14'}).task;
  const second=model.completeTask(first,{completedDate:'2026-12-15',expectedDueDate:'2026-12-15'}).task;
  assert.equal(model.undoLastCompletion(second,{
    expectedDueDate:'2026-12-16',
    expectedCompletedDueDate:'2026-12-14'
  }).reason,'stale-completion');
  const legacy={...second};
  delete legacy.lastCompletionUndo;
  assert.equal(model.canUndoLastCompletion(legacy),false);
  assert.equal(model.undoLastCompletion(legacy,{
    expectedDueDate:legacy.dueDate,
    expectedCompletedDueDate:legacy.lastCompletedDueDate
  }).reason,'undo-unavailable');
});


test('import sanitizer rejects malformed or schedule-inconsistent completion undo snapshots',()=>{
  const initial=model.createTask(task({recurrence:'weekly'}));
  const completed=model.completeTask(initial,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  }).task;
  assert.ok(model.sanitizeTask(completed));
  assert.equal(model.sanitizeTask({
    ...completed,
    lastCompletionUndo:{...completed.lastCompletionUndo,dueDate:'2026-12-21'}
  }),null,'A snapshot must identify the occurrence that was actually completed');
  assert.equal(model.sanitizeTask({
    ...completed,
    lastCompletionUndo:{...completed.lastCompletionUndo,completedCount:0.5}
  }),null,'Completion counters must remain integers');
  assert.equal(model.sanitizeTask({
    ...completed,
    lastCompletionUndo:{...completed.lastCompletionUndo,dueDate:'2026-12-15'}
  }),null,'The restored occurrence must follow the original recurrence anchor');
});

test('changing a recurring schedule invalidates the old completion undo snapshot',()=>{
  const initial=model.createTask(task({recurrence:'weekly'}));
  const completed=model.completeTask(initial,{
    completedDate:'2026-12-17',
    expectedDueDate:'2026-12-14'
  }).task;
  const titleOnly=model.updateTask(completed,{title:'Pay revised phone bill'});
  assert.equal(titleOnly.ok,true);
  assert.ok(titleOnly.task.lastCompletionUndo);
  const changed=model.updateTask(titleOnly.task,{
    dueDate:'2026-12-22',
    recurrence:'daily'
  });
  assert.equal(changed.ok,true);
  assert.equal(changed.task.lastCompletionUndo,null);
  assert.equal(model.canUndoLastCompletion(changed.task),false);
});


test('checklist item toggles are date-safe and identify automatic completion',()=>{
  const current=model.createTask(task({
    id:'shopping',title:'Vegetable shopping',recurrence:'weekly',listId:'vegetables',
    items:[
      {id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[{amount:250,unit:'g'}],completed:false},
      {id:'tomato',sourceItemId:'tomato',name:'Tomato',quantities:[{amount:500,unit:'g'}],completed:false}
    ]
  }));
  const first=model.toggleChecklistItem(current,'carrot',{expectedDueDate:'2026-12-14',completed:true});
  assert.equal(first.ok,true);
  assert.equal(first.allCompleted,false);
  const second=model.toggleChecklistItem(first.task,'tomato',{expectedDueDate:'2026-12-14',completed:true});
  assert.equal(second.ok,true);
  assert.equal(second.allCompleted,true);
  assert.equal(model.toggleChecklistItem(second.task,'tomato',{expectedDueDate:'2026-12-13'}).reason,'stale-occurrence');
  assert.equal(model.toggleChecklistItem(second.task,'missing').reason,'item-not-found');
});

test('recurring checklist completion saves the finished items, resets next occurrence and supports undo',()=>{
  const current=model.createTask(task({
    id:'shopping',title:'Vegetable shopping',recurrence:'weekly',listId:'vegetables',
    items:[
      {id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[{amount:250,unit:'g'}],completed:true},
      {id:'tomato',sourceItemId:'tomato',name:'Tomato',quantities:[{amount:500,unit:'g'}],completed:true}
    ]
  }));
  const beforeFinalToggle={...current,items:current.items.map((item,index)=>index===1?{...item,completed:false}:item)};
  const completed=model.completeTask(current,{
    completedDate:'2026-12-14',expectedDueDate:'2026-12-14',undoItems:beforeFinalToggle.items
  });
  assert.equal(completed.ok,true);
  assert.equal(completed.task.dueDate,'2026-12-21');
  assert.deepEqual(completed.task.items.map(item=>item.completed),[false,false]);
  assert.deepEqual(completed.task.lastCompletedItems.map(item=>item.completed),[true,true]);
  const restored=model.undoLastCompletion(completed.task,{
    expectedDueDate:'2026-12-21',expectedCompletedDueDate:'2026-12-14'
  });
  assert.equal(restored.ok,true);
  assert.deepEqual(restored.task.items.map(item=>item.completed),[true,false]);
  assert.equal(restored.task.dueDate,'2026-12-14');
});

test('undo restores the previous template manifest after the next occurrence is synchronized',()=>{
  const original=model.createTask(task({
    id:'shopping',title:'Vegetable shopping',recurrence:'weekly',listId:'vegetables',
    items:[{
      id:'carrot',sourceItemId:'carrot',name:'Carrot',
      quantities:[{amount:250,unit:'g'}],completed:true
    }],
    templateItemIds:['carrot','potato']
  }));
  const completed=model.completeTask(original,{
    completedDate:'2026-12-14',expectedDueDate:'2026-12-14'
  });
  assert.equal(completed.ok,true);
  const synchronized=model.synchronizeTaskList(completed.task,{
    id:'vegetables',name:'Vegetables',items:[
      {id:'carrot',name:'Carrot',defaultQuantities:[{amount:250,unit:'g'}]},
      {id:'potato',name:'Potato',defaultQuantities:[{amount:1,unit:'kg'}]},
      {id:'tomato',name:'Tomato',defaultQuantities:[{amount:500,unit:'g'}]}
    ]
  });
  assert.equal(synchronized.ok,true);
  assert.deepEqual(synchronized.task.templateItemIds,['carrot','potato','tomato']);
  assert.deepEqual(synchronized.task.items.map(item=>item.sourceItemId),['carrot','tomato']);

  const restored=model.undoLastCompletion(synchronized.task,{
    expectedDueDate:'2026-12-21',expectedCompletedDueDate:'2026-12-14'
  });
  assert.equal(restored.ok,true);
  assert.deepEqual(restored.task.templateItemIds,['carrot','potato']);
  assert.deepEqual(restored.task.items.map(item=>item.sourceItemId),['carrot']);
  assert.equal(restored.task.items[0].completed,true);
});

test('whole-task completion checks every item and Undo restores the prior checklist state',()=>{
  const current=model.createTask(task({
    id:'weekly-shop',title:'Weekly shopping',recurrence:'weekly',
    items:[
      {id:'rice',sourceItemId:'rice',name:'Rice',quantities:[{amount:1,unit:'kg'}],completed:false},
      {id:'milk',sourceItemId:'milk',name:'Milk',quantities:[{amount:1,unit:'l'}],completed:true}
    ],
    templateItemIds:['rice','milk']
  }));
  const previousItems=plain(current.items);
  const completed=model.completeTask(current,{
    completedDate:'2026-12-17',expectedDueDate:'2026-12-14',completeChecklist:true
  });
  assert.equal(completed.ok,true);
  assert.deepEqual(completed.completedOccurrence.items.map(item=>item.completed),[true,true]);
  assert.deepEqual(completed.task.lastCompletedItems.map(item=>item.completed),[true,true]);
  assert.deepEqual(completed.task.items.map(item=>item.completed),[false,false]);
  assert.deepEqual(completed.task.lastCompletionUndo.items,previousItems);
  const restored=model.undoLastCompletion(completed.task,{
    expectedDueDate:'2026-12-21',expectedCompletedDueDate:'2026-12-14'
  });
  assert.equal(restored.ok,true);
  assert.deepEqual(restored.task.items,previousItems);
});

test('one-time checklist task is not complete until every item is checked',()=>{
  const current=model.createTask(task({
    id:'packing',title:'Packing',items:[
      {id:'shirt',name:'Shirt',completed:false,quantities:[]},
      {id:'charger',name:'Charger',completed:false,quantities:[]}
    ]
  }));
  const blocked=model.completeTask(current,{completedDate:'2026-12-14'});
  assert.equal(blocked.ok,false);
  assert.equal(blocked.reason,'checklist-incomplete');
  const one=model.toggleChecklistItem(current,'shirt');
  const two=model.toggleChecklistItem(one.task,'charger');
  const completed=model.completeTask(two.task,{completedDate:'2026-12-14',undoItems:one.task.items});
  assert.equal(completed.ok,true);
  assert.equal(completed.task.status,'completed');
  assert.deepEqual(completed.task.items.map(item=>item.completed),[true,true]);
});

test('pending recurring task synchronization updates template and preserves matching completion states',()=>{
  const current=model.createTask(task({
    id:'shopping',title:'Vegetable shopping',recurrence:'weekly',listId:'vegetables',
    items:[
      {id:'carrot',sourceItemId:'carrot',name:'Old carrot',quantities:[{amount:1,unit:'kg'}],completed:true},
      {id:'brinjal',sourceItemId:'brinjal',name:'Brinjal',quantities:[],completed:false}
    ],
    templateItemIds:['carrot','brinjal','potato']
  }));
  const list={id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrots',defaultQuantities:[{amount:500,unit:'g'}]},
    {id:'potato',name:'Potato',defaultQuantities:[{amount:2,unit:'kg'}]},
    {id:'tomato',name:'Tomato',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]};
  const result=model.synchronizeTaskList(current,list);
  assert.equal(result.ok,true);
  assert.deepEqual(result.task.items,[
    {id:'carrot',sourceItemId:'carrot',name:'Carrots',quantities:[{amount:500,unit:'g'}],completed:true},
    {id:'tomato',sourceItemId:'tomato',name:'Tomato',quantities:[{amount:1,unit:'kg'}],completed:false}
  ]);
  assert.deepEqual(result.task.templateItemIds,['carrot','potato','tomato']);
  const oneTime=model.createTask(task({id:'one',listId:'vegetables',items:current.items}));
  assert.equal(model.synchronizeTaskList(oneTime,list).reason,'not-linked-pending-recurring');
});


test('template sync does not reintroduce previously unselected items but adds new template items',()=>{
  const current=model.createTask(task({
    id:'selective-shop',title:'Selective shopping',recurrence:'weekly',listId:'vegetables',
    items:[{id:'carrot',sourceItemId:'carrot',name:'Carrot',quantities:[],completed:false}],
    templateItemIds:['carrot','potato']
  }));
  const list={id:'vegetables',name:'Vegetables',items:[
    {id:'carrot',name:'Carrot',defaultQuantities:[]},
    {id:'potato',name:'Potato',defaultQuantities:[]},
    {id:'tomato',name:'Tomato',defaultQuantities:[]}
  ]};
  const result=model.synchronizeTaskList(current,list);
  assert.deepEqual(result.task.items.map(item=>item.sourceItemId),['carrot','tomato']);
  assert.deepEqual(result.task.templateItemIds,['carrot','potato','tomato']);
});


test('one-time checklist task derives template membership from sanitized task items',()=>{
  const created=model.createTask(task({
    id:'packing',title:'Packing',items:[
      {id:'shirt',name:'Shirt',completed:false,quantities:[]},
      {id:'charger',name:'Charger',completed:false,quantities:[]}
    ]
  }));
  assert.deepEqual(created.templateItemIds,['shirt','charger']);
  assert.ok(model.sanitizeTask(created));
});


test('linked-list synchronization rejects malformed list values without dereferencing them',()=>{
  const recurring=model.createTask(task({id:'weekly',recurrence:'weekly',listId:'groceries'}));
  for(const list of [null,undefined,[],{}, {id:'groceries'}, {id:'groceries',items:null} ]){
    const result=model.synchronizeTaskList(recurring,list);
    assert.equal(result.ok,false);
    assert.equal(result.reason,'invalid-list');
    assert.equal(result.task.id,'weekly');
  }
});

test('task completion rejects malformed undo item snapshots instead of silently dropping them',()=>{
  const recurring=model.createTask(task({id:'weekly',recurrence:'weekly'}));
  for(const undoItems of ['not-an-array',[null],[{id:'',name:'Invalid',quantities:[]}]]){
    const result=model.completeTask(recurring,{
      completedDate:'2026-12-14',
      expectedDueDate:'2026-12-14',
      undoItems
    });
    assert.equal(result.ok,false);
    assert.equal(result.reason,'invalid-undo-items');
    assert.equal(result.task.id,'weekly');
  }
});
