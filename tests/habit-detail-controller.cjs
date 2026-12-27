'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');

let createHabitDetailController;
const controllerReady=import('../src/controllers/habit-detail-controller.mjs').then(module=>{
  createHabitDetailController=module.createHabitDetailController;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await controllerReady;
  return callback();
});

function createHarness(overrides={}){
  const habits=[
    {id:'quantity',name:'Read pages',trackingType:'quantitative',unit:'pages',color:'#A8C9B8'},
    {id:'timer',name:'Meditate',trackingType:'timer',unit:'minutes',color:'#A8C9B8'},
    {id:'binary',name:'Walk',trackingType:'binary',unit:'',color:'#B7CDE3'},
    {id:'rest',name:'Rest day',trackingType:'binary',unit:'',color:'#B7CDE3'}
  ];
  const storageValues=new Map();
  const calls=[];
  const notices=[];
  const diagnostics=[];
  const modalHost={appendChild(){}};
  const viewResults={tracking:[],backfill:[]};
  const monthMasks=new Map();
  let flushCount=0;
  const storage={
    getItem:key=>storageValues.get(key)??null,
    setItem:(key,value)=>storageValues.set(key,String(value)),
    async flush(){
      flushCount++;
      if(overrides.flushError) throw new Error('storage flush failed');
    }
  };
  const view={
    renderTrackingEntry(host,context){viewResults.tracking.push({host,context});return {rendered:true};},
    renderQuickBackfill(host,context){viewResults.backfill.push({host,context});return {rendered:true};}
  };
  const todayModel={
    planCompletionToggle(habit,date,selectors){
      calls.push(['planCompletionToggle',habit,date,selectors]);
      if(overrides.plan===null) return null;
      return overrides.plan||{
        year:2026,month:11,nextMask:16,completed:true
      };
    }
  };
  const calendarView={
    open(id,context,initialDate){calls.push(['calendarOpen',id,context,initialDate]);return overrides.calendarResult??true;}
  };
  const dependencies={
    getHabits:()=>habits,
    getCalendarContext:()=>({calendarContext:true}),
    todayModel,calendarView,view,storage,
    quickLogFavoritesKey:'quick-log-favorites',
    maxQuickLogFavorites:3,
    el(){},makeAvatar(){return {avatar:true};},checkmarkSvg(){return {checkmark:true};},
    contrastTextColor:()=> '#000',
    getModalHost:()=>modalHost,
    getTrackingProgress:(habit,date)=>({current:10,target:100,complete:false,habitId:habit.id,date}),
    formatTrackingAmount:(amount,type)=>type==='timer'?'T'+amount:String(amount),
    formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),
    captureModalFocusRestore:()=>calls.push(['captureFocus']),
    showModal:selector=>calls.push(['showModal',selector]),
    hideModal:()=>calls.push(['hideModal']),
    render:()=>calls.push(['render']),
    showToast:(...args)=>notices.push(args),
    haptic:value=>calls.push(['haptic',value]),
    recordTrackedProgress:(id,date,increment)=>{
      calls.push(['recordTrackedProgress',id,date,increment]);
      return overrides.progressResult===undefined?{status:'completed'}:overrides.progressResult;
    },
    isScheduledOn:()=>true,
    isCompletedOnDate:(habit,_date)=>overrides.completed?.has(habit.id)||false,
    isRestDay:habit=>habit.id==='rest',
    loadMonth:(id,year,month)=>monthMasks.get(id+'-'+year+'-'+month)||0,
    saveMonth:(id,year,month,mask)=>{monthMasks.set(id+'-'+year+'-'+month,mask);calls.push(['saveMonth',id,year,month,mask]);},
    syncActivityCompletion:(habit,_date,done,slot)=>{
      if(overrides.syncError) throw overrides.syncError;
      calls.push(['syncActivityCompletion',habit.id,done,slot]);
    },
    getBit:(mask,index)=>(mask>>>index)&1,
    setBit:(mask,index,value)=>value?(mask|(1<<index))>>>0:(mask&~(1<<index))>>>0,
    checkMilestone:(habit,_date)=>calls.push(['checkMilestone',habit.id]),
    fireConfetti:()=>calls.push(['fireConfetti']),
    getTodayDate:()=>new Date(2026,11,19),
    recordDiagnostic:code=>diagnostics.push(code)
  };
  const controller=createHabitDetailController(dependencies);
  return {controller,habits,storageValues,calls,notices,diagnostics,viewResults,dependencies,monthMasks,
    get flushCount(){return flushCount;}};
}

test('controller requires explicit collaborators and view contracts',()=>{
  assert.throws(()=>createHabitDetailController({}),/requires getHabits/);
});

test('quick-log favourite sanitization scopes values to tracking type and unit',()=>{
  const h=createHarness();
  h.storageValues.set('quick-log-favorites',JSON.stringify({
    'quantity::quantity-pages':[25,25,0,-5,1000000001,50],
    'timer::timer-seconds':[60,120,120,86401],
    'quantity::quantity-kilometres':[10],
    'binary::quantity-units':[5]
  }));
  const result=h.controller.readQuickLogFavorites();
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{
    'quantity::quantity-pages':[25,50],
    'timer::timer-seconds':[60,120]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(
    h.controller.getQuickLogFavorites('quantity','quantitative','pages')
  )),[25,50]);
  assert.deepEqual(JSON.parse(JSON.stringify(
    h.controller.getQuickLogFavorites('quantity','quantitative','kilometres')
  )),[]);
});

test('quick-log favourite add, duplicate, limit and removal persist through storage',async()=>{
  const h=createHarness();
  assert.equal(await h.controller.addQuickLogFavorite('quantity',25,'quantitative','pages'),'saved');
  assert.equal(await h.controller.addQuickLogFavorite('quantity',25,'quantitative','pages'),'duplicate');
  assert.equal(await h.controller.addQuickLogFavorite('quantity',50,'quantitative','pages'),'saved');
  assert.equal(await h.controller.addQuickLogFavorite('quantity',75,'quantitative','pages'),'saved');
  assert.equal(await h.controller.addQuickLogFavorite('quantity',100,'quantitative','pages'),'limit');
  assert.equal(h.flushCount,3);
  assert.equal(await h.controller.removeQuickLogFavorite('quantity',50,'quantitative','pages'),true);
  assert.deepEqual(JSON.parse(JSON.stringify(
    h.controller.getQuickLogFavorites('quantity','quantitative','pages')
  )),[25,75]);
});

test('concurrent quick-log favourite additions serialize the full read-modify-write transaction',async()=>{
  const h=createHarness();
  const outcomes=await Promise.all([
    h.controller.addQuickLogFavorite('quantity',25,'quantitative','pages'),
    h.controller.addQuickLogFavorite('quantity',50,'quantitative','pages')
  ]);
  assert.deepEqual(outcomes,['saved','saved']);
  assert.deepEqual(h.controller.getQuickLogFavorites('quantity','quantitative','pages'),[25,50]);
  assert.equal(h.flushCount,2);
});

test('quick-log favourite write failure is returned as a safe storage result',async()=>{
  const h=createHarness({flushError:true});
  assert.equal(await h.controller.addQuickLogFavorite('quantity',25,'quantitative','pages'),'storage-error');
  assert.equal(h.controller.getQuickLogFavorites('quantity','quantitative','pages').length,1,
    'The cached value remains readable while the storage layer owns rollback semantics');
});

test('read failure records only the safe preference diagnostic category',()=>{
  const h=createHarness();
  h.dependencies.storage.getItem=()=>{throw new Error('private raw storage detail');};
  assert.deepEqual(JSON.parse(JSON.stringify(h.controller.readQuickLogFavorites())),{});
  assert.deepEqual(h.diagnostics,['app-preferences-read-failed']);
});

test('tracking entry validates habit and date before opening the modal',()=>{
  const h=createHarness();
  assert.equal(h.controller.openTrackingEntry('binary',new Date(2026,11,19)),false);
  assert.equal(h.controller.openTrackingEntry('quantity','not-a-date'),false);
  assert.equal(h.viewResults.tracking.length,0);
  assert.equal(h.calls.length,0);
});

test('tracking entry injects quick-log actions and records progress through the app persistence callback',async()=>{
  const h=createHarness();
  assert.equal(h.controller.openTrackingEntry('quantity',new Date(2026,11,18)),true);
  const {context}=h.viewResults.tracking[0];
  assert.equal(context.habit.id,'quantity');
  assert.equal(context.isTimer,false);
  assert.equal(context.favorites.length,0);
  assert.ok(h.calls.some(call=>call[0]==='captureFocus'));
  assert.ok(h.calls.some(call=>call[0]==='showModal'&&call[1]==='#habit-progress-amount'));

  assert.equal(context.onSubmit(50),true);
  assert.ok(h.calls.some(call=>call[0]==='recordTrackedProgress'&&call[1]==='quantity'&&call[2]==='2026-12-18'&&call[3]===50));
  assert.ok(h.calls.some(call=>call[0]==='haptic'&&call[1]===8));
  assert.ok(h.calls.some(call=>call[0]==='hideModal'));
  assert.ok(h.calls.some(call=>call[0]==='render'));
  assert.ok(h.notices.some(item=>item[0]==='Daily target reached'));
  assert.equal(await context.onSaveFavorite(25),'saved');
  assert.deepEqual(JSON.parse(JSON.stringify(context.getFavorites())),[25]);
  assert.equal(await context.onRemoveFavorite(25),true);
  assert.deepEqual(JSON.parse(JSON.stringify(context.getFavorites())),[]);
});

test('timer entry converts manual minutes to seconds and preserves timer-scoped favourites',async()=>{
  const h=createHarness();
  assert.equal(h.controller.openTrackingEntry('timer',new Date(2026,11,18)),true);
  const context=h.viewResults.tracking[0].context;
  assert.equal(context.isTimer,true);
  assert.equal(await context.onSaveFavorite(900),'saved');
  assert.deepEqual(JSON.parse(JSON.stringify(context.getFavorites())),[900]);
  assert.equal(context.onSubmit(300),true);
  assert.ok(h.calls.some(call=>call[0]==='recordTrackedProgress'&&call[1]==='timer'&&call[3]===300));
});

test('manual progress rejects values above the shared quantity and timer bounds',()=>{
  const h=createHarness();
  h.controller.openTrackingEntry('quantity',new Date(2026,11,18));
  const quantity=h.viewResults.tracking[0].context;
  assert.equal(quantity.onSubmit(1000000001),false);
  assert.equal(h.calls.some(call=>call[0]==='recordTrackedProgress'),false);
  assert.ok(h.notices.some(item=>/supported limit/.test(item[0])));

  h.controller.openTrackingEntry('timer',new Date(2026,11,18));
  const timer=h.viewResults.tracking[1].context;
  assert.equal(timer.onSubmit(86401),false);
  assert.equal(h.calls.some(call=>call[0]==='recordTrackedProgress'),false);
});

test('failed tracked-progress persistence leaves the entry open and reports a safe message',()=>{
  const h=createHarness({progressResult:false});
  h.controller.openTrackingEntry('quantity',new Date(2026,11,18));
  const context=h.viewResults.tracking[0].context;
  assert.equal(context.onSubmit(10),false);
  assert.equal(h.calls.some(call=>call[0]==='hideModal'),false);
  assert.ok(h.notices.some(item=>/Progress could not be saved/.test(item[0])));
});


test('completion transition safely ignores a stale or missing habit id',()=>{
  const h=createHarness();
  assert.equal(
    h.controller.toggleDay('missing-habit',new Date(2026,11,19),'morning'),
    false
  );
  assert.equal(h.calls.length,0,'a missing habit must not reach month or activity writes');
});

test('completion transition delegates planning to TodayModel then commits month and activity state',()=>{
  const h=createHarness({completed:new Set(['quantity','timer','binary'])});
  const date=new Date(2026,11,19);
  assert.equal(h.controller.toggleDay('binary',date,'morning'),true);
  const plan=h.calls.find(call=>call[0]==='planCompletionToggle');
  assert.equal(plan[1].id,'binary');
  assert.equal(plan[2],date);
  const selectors=plan[3];
  assert.equal(selectors.isScheduledOn(h.habits[0],date),true);
  assert.equal(selectors.isRestDay(h.habits[0],date),false);
  assert.equal(selectors.isRestDay({id:'rest'},date),true);
  assert.equal(selectors.isCompletedOnDate(h.habits[0],date),true);
  assert.equal(selectors.readMonthMask(h.habits[0],date),0);
  assert.equal(selectors.setBit(0,0,1),1);
  assert.ok(h.calls.some(call=>call[0]==='saveMonth'&&call[1]==='binary'));
  assert.ok(h.calls.some(call=>call[0]==='syncActivityCompletion'&&call[1]==='binary'));
  assert.ok(h.calls.some(call=>call[0]==='checkMilestone'&&call[1]==='binary'));
  assert.ok(h.calls.some(call=>call[0]==='fireConfetti'));
  assert.ok(h.calls.some(call=>call[0]==='render'));
});

test('completion transition rolls back the month mask when activity synchronization fails',()=>{
  const h=createHarness({syncError:new Error('storage quota exceeded')});
  assert.equal(h.controller.toggleDay('binary',new Date(2026,11,19),'morning'),false);
  assert.equal(h.monthMasks.get('binary-2026-11'),0);
  assert.deepEqual(h.diagnostics,['habit-completion-save-failed']);
  assert.ok(h.notices.some(item=>/previous completion state/.test(item[0])));
});

test('completion transition stops when TodayModel rejects the current habit/date',()=>{
  const h=createHarness({plan:null});
  assert.equal(h.controller.toggleDay('binary',new Date(2026,11,19)),false);
  assert.equal(h.calls.some(call=>call[0]==='saveMonth'),false);
  assert.equal(h.calls.some(call=>call[0]==='render'),false);
});

test('quick backfill derives active rows and delegates inline toggle and tracking actions',()=>{
  const h=createHarness();
  const yesterday=new Date(2026,11,18);
  assert.equal(h.controller.openQuickBackfill(h.habits,yesterday),true);
  const context=h.viewResults.backfill[0].context;
  assert.deepEqual(JSON.parse(JSON.stringify(context.rows.map(item=>item.habit.id))),['quantity','timer','binary']);
  assert.equal(context.rows[0].tracked,true);
  assert.match(context.rows[0].detail,/10 \/ 100 pages/);
  assert.equal(context.rows[2].done,false);
  assert.equal(context.onToggle('binary',false),true);
  assert.equal(context.onToggle('binary',true),false);
  context.onOpenTracking('timer');
  assert.equal(h.viewResults.tracking.length,1);
  assert.equal(h.viewResults.tracking[0].context.habit.id,'timer');
});

test('calendar opening delegates to CalendarView with the injected context',()=>{
  const h=createHarness({calendarResult:true});
  assert.equal(h.controller.openCalendar('quantity'),true);
  const call=h.calls.find(item=>item[0]==='calendarOpen');
  assert.equal(call[1],'quantity');
  assert.equal(call[2].calendarContext,true);
  const cutoff=new Date(2026,5,14);
  assert.equal(h.controller.openCalendar('quantity',cutoff),true);
  const datedCall=h.calls.filter(item=>item[0]==='calendarOpen').at(-1);
  assert.equal(datedCall[3],cutoff);
});

test('controller disposal blocks subsequent user actions',async()=>{
  const h=createHarness();
  assert.equal(h.controller.dispose(),true);
  assert.equal(h.controller.dispose(),false);
  assert.equal(h.controller.isDisposed,true);
  assert.equal(h.controller.openTrackingEntry('quantity',new Date(2026,11,19)),false);
  assert.equal(h.controller.openQuickBackfill(h.habits,new Date(2026,11,18)),false);
  assert.equal(h.controller.toggleDay('binary',new Date(2026,11,19)),false);
  assert.equal(h.controller.openCalendar('quantity'),false);
  assert.equal(await h.controller.addQuickLogFavorite('quantity',15,'quantitative','pages'),'disposed');
  assert.equal(h.calls.length,0);
});

test('retained tracking-view callbacks become inert after controller disposal',async()=>{
  const h=createHarness();
  assert.equal(h.controller.openTrackingEntry('quantity',new Date(2026,11,18)),true);
  const context=h.viewResults.tracking[0].context;
  h.controller.dispose();
  const noticeCount=h.notices.length;
  assert.equal(context.onSubmit(10),false);
  assert.equal(await context.onSaveFavorite(15),'disposed');
  assert.equal(await context.onRemoveFavorite(15),false);
  context.onInvalidFavoriteInput();
  context.onInvalidAmount();
  context.onCancel();
  assert.equal(h.notices.length,noticeCount);
  assert.equal(h.calls.some(call=>call[0]==='hideModal'),false);
  assert.equal(h.calls.some(call=>call[0]==='render'),false);
});
