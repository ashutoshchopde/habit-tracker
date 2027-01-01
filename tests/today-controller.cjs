'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');

let createTodayController;
let createTodayControllerState;
let TodayModel;

before(async()=>{
  const [controller,state,model]=await Promise.all([
    import('../src/controllers/today-controller.mjs'),
    import('../src/controllers/today-controller-state.mjs'),
    import('../src/models/today-model.mjs')
  ]);
  createTodayController=controller.createTodayController;
  createTodayControllerState=state.createTodayControllerState;
  TodayModel=model.TodayModel;
});

function createNode(tag='node'){
  return {
    tag,
    children:[],
    attributes:{},
    dataset:{},
    style:{},
    listeners:Object.create(null),
    appendChild(child){this.children.push(child);return child;},
    addEventListener(name,callback){this.listeners[name]=callback;},
    querySelector(){return null;}
  };
}

function createHarness(options={}){
  const calls={
    rerenders:0,
    focus:[],
    selections:[],
    headers:[],
    progress:[],
    filters:[],
    carousels:[],
    archived:[],
    backup:[],
    empty:[],
    row:[],
    addStarter:[],
    inlineActions:[],
    taskRows:[],
    quickBackfill:[]
  };
  const state=createTodayControllerState();
  const today=new Date(2026,11,20);
  const now=new Date(2026,11,20,9,30);
  const habits=options.habits||[
    {id:'walk',name:'Walk',order:1,type:'daily',timeOfDay:'morning',completed:false},
    {id:'read',name:'Read',order:2,type:'daily',timeOfDay:'anytime',completed:true},
    {id:'archived',name:'Archived',order:3,type:'daily',timeOfDay:'evening',archived:true}
  ];
  const tasks=options.tasks===undefined
    ?[{id:'bill',title:'Pay bill',dueDate:'2026-12-20'}]
    :options.tasks;
  const focusNodes=new Map();
  const focusNode=id=>{
    if(!focusNodes.has(id)){
      focusNodes.set(id,{
        focus(){calls.focus.push(id);},
        setSelectionRange(start,end){calls.selections.push([id,start,end]);}
      });
    }
    return focusNodes.get(id);
  };
  const backfillSlot={
    children:[],
    querySelector(){return null;},
    appendChild(child){this.children.push(child);}
  };
  let documentLookups=0;
  const document={
    get lookups(){return documentLookups;},
    getElementById(id){
      documentLookups++;
      if(id==='view') return options.todayRoot||null;
      if(id==='backfill-slot') return options.backfillSlot===false?null:backfillSlot;
      if(id==='today-habit-search'||id==='today-habit-category') return focusNode(id);
      return null;
    }
  };
  const view={
    renderHeader:(date,context)=>{
      calls.headers.push({date,context});
      return createNode('today-header');
    },
    renderProgress:(active,date,context)=>{
      calls.progress.push({active,date,context});
      return createNode('today-progress');
    },
    renderFilters:(container,context)=>{
      calls.filters.push(context);
      container.appendChild(createNode('today-filters'));
    },
    renderCarousel:(container,definitions,context)=>{
      calls.carousels.push({definitions,context});
      container.appendChild(createNode('today-carousel'));
      for(const definition of definitions){
        for(const item of definition.rows){
          if(item.habit) context.renderHabitRow(item.habit,definitions.length);
          if(item.task) context.renderTaskRow(item.task);
        }
      }
    },
    renderBackupBanner:(container,context)=>{
      calls.backup.push(context);
      if(context.show) container.appendChild(createNode('backup-banner'));
    },
    renderEmptyState:(container,templates,context)=>{
      calls.empty.push({templates,context});
      container.appendChild(createNode('empty-state'));
    },
    renderArchivedSection:(container,archived,context)=>{
      calls.archived.push({archived,context});
      for(const habit of archived){
        calls.row.push(context.renderHabitRow(habit,new Date(today),2026,11,{disableSwipe:true}));
      }
      container.appendChild(createNode('archived-section'));
    },
    renderHabitRow:(habit,date,year,month,settings,context)=>{
      calls.row.push({habit,date,year,month,settings,context});
      return createNode('habit-row');
    }
  };
  const dependencies={
    state,
    model:TodayModel,
    view,
    getHabits:()=>habits,
    getUserName:()=> 'Ash',
    getLastBackupAt:()=>options.lastBackupAt===undefined
      ?new Date(2026,11,1).getTime()
      :options.lastBackupAt,
    todayDate:()=>new Date(today),
    getNow:()=>new Date(now),
    formatLocalDate:date=>{
      const year=date.getFullYear();
      const month=String(date.getMonth()+1).padStart(2,'0');
      const day=String(date.getDate()).padStart(2,'0');
      return year+'-'+month+'-'+day;
    },
    formatDate:date=>date.getDate()+' December',
    currentTimeSlot:()=> 'morning',
    sanitizeCategory:value=>value||'Personal',
    isScheduledOn:()=>true,
    isRestDay:()=>false,
    isCompletedOnDate:habit=>habit.completed===true,
    getActivityRecordForDate:habit=>habit.completedInSlot
      ?{completedInSlot:habit.completedInSlot}:null,
    getTrackingProgress:()=>null,
    getHabitActivityMap:()=>new Map(),
    loadMonth:()=>0,
    getBit:()=>0,
    formatTrackingAmount:value=>String(value),
    isSameDay:(first,second)=>first.getFullYear()===second.getFullYear()&&
      first.getMonth()===second.getMonth()&&first.getDate()===second.getDate(),
    completedInMonth:()=>1,
    expectedForMonth:()=>2,
    pctFor:()=>50,
    statusFor:()=>'good',
    makeAvatar:()=>createNode('avatar'),
    checkmarkSvg:()=>createNode('checkmark'),
    contrastTextColor:()=> 'white',
    openHabitCalendar:id=>calls.row.push(['open-calendar',id]),
    toggleHabitDay:(...args)=>calls.row.push(['toggle-day',...args]),
    openTrackingEntry:(...args)=>calls.row.push(['open-tracking',...args]),
    logBreakOccurrence:habit=>calls.row.push(['log-break',habit.id]),
    logReduceMeasurement:habit=>calls.row.push(['log-reduce',habit.id]),
    addStarterTemplate:template=>calls.addStarter.push(template),
    createInlineAddAction:action=>{
      calls.inlineActions.push(action);
      return createNode('inline-add-'+action);
    },
    getTodayDueTasks:()=>tasks,
    renderTodayReminderRow:task=>{
      calls.taskRows.push(task.id);
      return createNode('task-reminder');
    },
    openExportSheet:()=>calls.backup.push('open-export'),
    rerender:()=>{calls.rerenders++;},
    openQuickBackfill:(active,yesterday)=>calls.quickBackfill.push({active,yesterday}),
    el:createNode,
    icon:name=>createNode('icon-'+name),
    document,
    slotOrder:['morning','afternoon','evening','anytime'],
    timeOfDayByValue:{
      morning:{label:'Morning'},
      afternoon:{label:'Afternoon'},
      evening:{label:'Evening'},
      anytime:{label:'Anytime'}
    },
    starterTemplates:[{name:'Read',icon:'📚'}],
    typeLabels:{daily:'Daily'},
    requestAnimationFrame:callback=>callback(),
    ResizeObserver:null,
    matchMedia:()=>({matches:true})
  };
  return {
    calls,state,habits,tasks,view,dependencies,document,focusNodes,backfillSlot,
    controller:createTodayController(dependencies)
  };
}

test('Today controller validates required dependencies and existing feature boundaries',()=>{
  assert.throws(()=>createTodayController(),/dependencies are required/);
  const harness=createHarness();
  assert.throws(()=>createTodayController({
    ...harness.dependencies,
    state:null
  }),/TodayControllerState/);
  assert.throws(()=>createTodayController({
    ...harness.dependencies,
    view:{}
  }),/Today view requires renderHeader/);
});

test('Today completion patches a fixed-slot habit row, keeps pending-first order and refreshes progress',()=>{
  const makeRow=(habitId,group)=>{
    const row={
      tag:'habit-row',
      dataset:{habitId},
      parentElement:group,
      matches:selector=>selector==='.grouped-row[data-habit-id]',
      querySelector:()=>null,
      replaceWith(replacement){
        const index=group.children.indexOf(this);
        group.children[index]=replacement;
        replacement.parentElement=group;
        this.replacement=replacement;
      }
    };
    return row;
  };
  const taskRow={tag:'task-row',matches:()=>false};
  const group={
    children:[],
    querySelectorAll:selector=>selector==='.grouped-row[data-habit-id]'
      ?group.children.filter(child=>child.matches?.(selector))
      :[],
    insertBefore(node,reference){
      const current=group.children.indexOf(node);
      if(current>=0) group.children.splice(current,1);
      const index=reference?group.children.indexOf(reference):-1;
      if(index<0) group.children.push(node);
      else group.children.splice(index,0,node);
      node.parentElement=group;
      return node;
    }
  };
  const habits=[
    {id:'walk',name:'Walk',order:1,type:'daily',timeOfDay:'morning',completed:true},
    {id:'stretch',name:'Stretch',order:2,type:'daily',timeOfDay:'morning',completed:false},
    {id:'read',name:'Read',order:3,type:'daily',timeOfDay:'anytime',completed:true}
  ];
  const walkRow=makeRow('walk',group);
  const stretchRow=makeRow('stretch',group);
  const readRow=makeRow('read',group);
  group.children.push(walkRow,stretchRow,readRow,taskRow);
  const progressCard={replaceWith(replacement){this.replacement=replacement;}};
  const root={
    isConnected:true,
    querySelectorAll:()=>[walkRow],
    querySelector:selector=>selector==='#today-progress-card'?progressCard:null
  };
  const harness=createHarness({todayRoot:root,habits});
  harness.view.renderHabitRow=habit=>{
    const row=makeRow(habit.id,group);
    row.tag='habit-row';
    return row;
  };
  const updated=harness.controller.updateCompletion(
    'walk',harness.dependencies.todayDate(),'morning'
  );
  assert.equal(updated,true);
  assert.equal(walkRow.replacement.tag,'habit-row');
  assert.deepEqual(group.children.map(row=>row.dataset?.habitId||row.tag),
    ['stretch','walk','read','task-row'],
    'the newly completed habit moves below pending habits while reminders stay last');
  assert.equal(progressCard.replacement.tag,'today-progress');
  assert.equal(harness.calls.progress.length,1,
    'the summary is refreshed without rebuilding the entire Today view');
  assert.equal(harness.calls.rerenders,0);
});

test('Today controller composes active habits, archived habits, filters, progress and task reminders',()=>{
  const harness=createHarness();
  const container=createNode('main');
  const originalOrder=harness.habits.map(habit=>habit.id);
  harness.controller.render(container);

  assert.equal(harness.calls.headers.length,1);
  assert.equal(harness.calls.headers[0].date.getDate(),20);
  assert.equal(harness.calls.headers[0].context.userName,'Ash');
  assert.equal(harness.calls.headers[0].context.hasHabits,true);
  assert.equal(harness.calls.progress.length,1);
  assert.deepEqual(harness.calls.filters[0].filteredActive.map(habit=>habit.id),['walk','read']);
  assert.deepEqual(harness.calls.archived[0].archived.map(habit=>habit.id),['archived']);
  assert.equal(harness.calls.backup[0].show,true);
  assert.ok(harness.calls.carousels.length>0);
  assert.equal(harness.state.carouselSlotKey,null,
    'automatic initial carousel selection must not become a remembered user choice');
  harness.calls.carousels[0].context.onCarouselStateChange(1,'evening');
  assert.equal(harness.state.carouselSlotKey,'evening',
    'explicit carousel navigation must remain selected across rerenders');
  assert.ok(harness.calls.row.length>0);
  assert.deepEqual(harness.calls.inlineActions,['habit']);
  assert.deepEqual(harness.habits.map(habit=>habit.id),originalOrder,
    'sorting the Today view must not mutate canonical application habit order');
  assert.ok(container.children.some(child=>child.tag==='today-header'));
  assert.ok(container.children.some(child=>child.tag==='today-progress'));
  assert.ok(container.children.some(child=>child.tag==='today-carousel'));
});

test('Today does not show an overdue-backup prompt before a user has a backup history',()=>{
  const harness=createHarness({lastBackupAt:0});
  harness.controller.render(createNode('main'));
  assert.equal(harness.calls.backup[0].show,false,
    'a missing backup timestamp is not evidence that a new or sample-data user is overdue');
});

test('Today controller keeps date navigation clamped and re-renders through the application callback',()=>{
  const harness=createHarness();
  harness.controller.render(createNode('main'));
  const header=harness.calls.headers[0].context;

  header.onPreviousDay();
  assert.equal(harness.state.dateOffset,-1);
  assert.equal(harness.calls.rerenders,1);

  header.onNextDay();
  assert.equal(harness.state.dateOffset,0);
  assert.equal(harness.calls.rerenders,2);

  header.onNextDay();
  assert.equal(harness.state.dateOffset,0);
  assert.equal(harness.calls.rerenders,2,
    'the current day cannot be advanced into the future');
});

test('Today controller toggles filters, preserves search caret and clears filter state',()=>{
  const harness=createHarness();
  harness.controller.render(createNode('main'));
  const header=harness.calls.headers[0].context;
  header.onToggleFilters();
  assert.equal(harness.state.filtersOpen,true);
  assert.equal(harness.calls.rerenders,1);
  assert.deepEqual(harness.calls.focus,['today-habit-search']);

  const filters=harness.calls.filters[0];
  filters.onSearchInput('walk',4);
  assert.equal(harness.state.searchQuery,'walk');
  assert.equal(harness.calls.rerenders,2);
  assert.deepEqual(harness.calls.selections,[['today-habit-search',4,4]]);

  filters.onCategoryChange('Fitness');
  assert.equal(harness.state.categoryFilter,'Fitness');
  assert.equal(harness.calls.rerenders,3);

  filters.onClearFilters();
  assert.equal(harness.state.searchQuery,'');
  assert.equal(harness.state.categoryFilter,'all');
  assert.equal(harness.state.filtersOpen,true);
  assert.equal(harness.calls.rerenders,4);
});

test('Today controller passes archived-section transitions through TodayControllerState',()=>{
  const harness=createHarness();
  harness.controller.render(createNode('main'));
  const archivedContext=harness.calls.archived[0].context;
  assert.equal(archivedContext.showArchived,false);
  archivedContext.onShowArchived();
  assert.equal(harness.state.archivedSectionVisible,true);
  archivedContext.onHideArchived();
  assert.equal(harness.state.archivedSectionVisible,false);
  assert.equal(harness.calls.rerenders,2);
});

test('Today controller renders the empty state and routes starter templates through the app commit callback',()=>{
  const harness=createHarness({habits:[],tasks:[]});
  harness.controller.render(createNode('main'));
  assert.equal(harness.calls.empty.length,1);
  assert.equal(harness.calls.progress.length,0);
  assert.equal(harness.calls.filters.length,0);
  assert.deepEqual(harness.calls.inlineActions,['habit']);
  harness.calls.empty[0].context.onSelectTemplate(harness.calls.empty[0].templates[0]);
  assert.equal(harness.calls.addStarter.length,1);
  assert.equal(harness.calls.addStarter[0].name,'Read');
});

test('Today controller shows due tasks in the Anytime-only carousel when no habits exist',()=>{
  const harness=createHarness({habits:[],tasks:[{
    id:'electricity',title:'Pay electricity bill',dueDate:'2026-12-20'
  }]});
  harness.controller.render(createNode('main'));
  assert.equal(harness.calls.carousels.length,1);
  assert.equal(harness.calls.carousels[0].definitions[0].key,'anytime');
  assert.deepEqual(harness.calls.taskRows,['electricity']);
});

test('Today controller does not create a backfill action when the selected date is historical',()=>{
  const harness=createHarness();
  harness.state.moveToPreviousDay();
  harness.controller.render(createNode('main'));
  assert.equal(harness.backfillSlot.children.length,0);
});

test('Today controller backfill action keeps the existing scheduled/completed gate',()=>{
  const incomplete=createHarness({habits:[
    {id:'done',name:'Done',order:1,type:'daily',timeOfDay:'morning',completed:true},
    {id:'pending',name:'Pending',order:2,type:'daily',timeOfDay:'evening',completed:false}
  ]});
  incomplete.controller.render(createNode('main'));
  assert.equal(incomplete.backfillSlot.children.length,0,
    'backfill is hidden until all scheduled habits are complete');

  const complete=createHarness({habits:[
    {id:'one',name:'One',order:1,type:'daily',timeOfDay:'morning',completed:true},
    {id:'two',name:'Two',order:2,type:'daily',timeOfDay:'evening',completed:true}
  ]});
  complete.controller.render(createNode('main'));
  assert.equal(complete.backfillSlot.children.length,1,
    'backfill becomes available after all scheduled habits are complete');
  complete.backfillSlot.children[0].onclick();
  assert.equal(complete.calls.quickBackfill.length,1);
  assert.deepEqual(complete.calls.quickBackfill[0].active.map(habit=>habit.id),['one','two']);
  assert.equal(complete.calls.quickBackfill[0].yesterday.getDate(),19);
});
test('Today controller disposal makes retained view callbacks inert',()=>{
  const harness=createHarness();
  harness.controller.render(createNode('main'));
  const header=harness.calls.headers[0].context;
  assert.equal(harness.controller.dispose(),true);
  assert.equal(harness.controller.dispose(),false);
  header.onPreviousDay();
  assert.equal(harness.state.dateOffset,0);
  assert.equal(harness.calls.rerenders,0);
  assert.equal(harness.controller.isDisposed,true);
});

test('Today controller hides vacation-paused habits, keeps To-Do tasks visible, and wires active banner actions',()=>{
  const bannerCalls=[];
  const vacation={active:true,startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['walk'],history:[]};
  let managed=0;
  let ended=0;
  const harness=createHarness({
    habits:[
      {id:'walk',name:'Walk',order:1,type:'daily',timeOfDay:'morning',completed:false},
      {id:'read',name:'Read',order:2,type:'daily',timeOfDay:'evening',completed:false}
    ],
    tasks:[{id:'task-1',title:'Buy tickets',dueDate:'2026-12-20'}]
  });
  harness.view.renderVacationBanner=(container,context)=>{
    bannerCalls.push(context);
    container.appendChild(createNode('vacation-banner'));
    return true;
  };
  const vacationController=createTodayController({
    ...harness.dependencies,
    isRestDay:habit=>habit.id==='walk',
    getVacationState:()=>vacation,
    isVacationActiveOnDate:()=>true,
    isHabitOnVacation:habit=>habit.id==='walk',
    openVacationSheet:()=>{managed++;},
    endVacation:()=>{ended++;}
  });
  const container=createNode('main');
  vacationController.render(container);

  assert.equal(bannerCalls.length,1);
  assert.equal(bannerCalls[0].habitCount,1);
  assert.equal(harness.calls.carousels.length,1);
  const renderedHabitIds=harness.calls.row.map(entry=>entry.habit.id);
  assert.deepEqual(renderedHabitIds,['read'],'paused Walk habit is hidden while unpaused Read remains');
  assert.deepEqual(harness.calls.taskRows,['task-1'],'To-Do tasks still appear on Today during vacation');
  bannerCalls[0].onManage();
  bannerCalls[0].onEnd();
  assert.equal(managed,1);
  assert.equal(ended,1);
});



test('Today controller rejects malformed vacation dates and keeps habit ordering deterministic',()=>{
  const ordered=createHarness({
    habits:[
      {id:'invalid-first',name:'Invalid first',order:NaN,type:'daily',timeOfDay:'morning'},
      {id:'later',name:'Later',order:2,type:'daily',timeOfDay:'morning'},
      {id:'first',name:'First',order:1,type:'daily',timeOfDay:'morning'},
      {id:'invalid-last',name:'Invalid last',order:undefined,type:'daily',timeOfDay:'morning'}
    ]
  });
  ordered.controller.render(createNode('main'));
  assert.deepEqual(ordered.calls.progress[0].active.map(habit=>habit.id),
    ['first','later','invalid-first','invalid-last']);

  const vacation=createHarness();
  let renderedBanner=null;
  vacation.dependencies.view.renderVacationBanner=(_container,context)=>{renderedBanner=context;};
  const controller=createTodayController({
    ...vacation.dependencies,
    getVacationState:()=>({active:true,startDate:'2026-02-30',endDate:'2026-13-01'}),
    isVacationActiveOnDate:()=>true,
    isHabitOnVacation:()=>true
  });
  controller.render(createNode('main'));
  assert.equal(renderedBanner.rangeLabel,' – ');
});

test('syncBackfillButton performs no DOM work after the Today controller is disposed',()=>{
  const h=createHarness();
  const before=h.document.lookups;
  h.controller.dispose();
  h.controller.syncBackfillButton(h.habits,new Date(2026,11,20));
  assert.equal(h.document.lookups,before);
});
