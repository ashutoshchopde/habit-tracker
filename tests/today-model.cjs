'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
let model;
const modelReady = import('../src/models/today-model.mjs').then(module => { model = module.TodayModel; });
const test = (name, callback) => nodeTest(name, async () => {
  await modelReady;
  return callback();
});
const plain = value => JSON.parse(JSON.stringify(value));

function habit(id,name,category='Personal'){
  return {id,name,category};
}

test('Today filters match names and categories case-insensitively',()=>{
  const habits = [
    habit('read','Read 10 Pages','Learning'),
    habit('run','Morning Run','Fitness'),
    habit('meditate','Meditation','Mindfulness')
  ];
  assert.deepEqual(plain(model.filterHabits(habits,'READ','all')), [habits[0]]);
  assert.deepEqual(plain(model.filterHabits(habits,'mind','all')), [habits[2]]);
  assert.deepEqual(plain(model.filterHabits(habits,'','Fitness')), [habits[1]]);
  assert.deepEqual(plain(model.filterHabits(habits,'morning','Fitness')), [habits[1]]);
  assert.deepEqual(plain(model.filterHabits(habits,'not-found','all')), []);
  assert.equal(model.filterHabits(habits,'','all').length,3);
});

test('Today null categories retain the app Personal fallback',()=>{
  const habits = [
    habit('learning','Read','Learning'),
    habit('personal','Journal','Personal')
  ];
  const sanitize = value => ['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'].includes(value)
    ? value : 'Personal';
  assert.deepEqual(plain(model.filterHabits(habits,'',null,sanitize)),[habits[1]]);
});

test('Today filter delegates category normalization and treats missing collections safely',()=>{
  const habits = [
    habit('invalid','Walk','Unknown'),
    habit('personal','Journal','Personal')
  ];
  const calls = [];
  const sanitize = value => {
    calls.push(value);
    return value === 'Unknown' ? 'Personal' : value;
  };
  assert.deepEqual(plain(model.filterHabits(habits,'','all',sanitize)),habits);
  assert.ok(calls.includes('Unknown'));
  assert.deepEqual(plain(model.filterHabits(null,'','all')),[]);
});

test('Today date offset returns a cloned date and crosses calendar boundaries safely',()=>{
  const sourceDate = new Date(2026,0,1,12,30,0);
  const previous = model.getViewDate(sourceDate,-1);
  const future = model.getViewDate(sourceDate,2);
  assert.equal(previous.getFullYear(),2025);
  assert.equal(previous.getMonth(),11);
  assert.equal(previous.getDate(),31);
  assert.equal(future.getFullYear(),2026);
  assert.equal(future.getMonth(),0);
  assert.equal(future.getDate(),3);
  assert.equal(previous.getHours(),12);
  assert.equal(sourceDate.getDate(),1,'the supplied reference date must not be mutated');
  assert.notEqual(previous,sourceDate);
  assert.throws(()=>model.getViewDate('not-a-date',1),/valid reference date/);
});

test('carousel contains only populated fixed time slots and keeps Anytime-only schedules to one page',()=>{
  const morning = habit('morning','Morning routine');
  const evening = habit('evening','Evening routine');
  const water = habit('water','Drink water');
  const result = model.buildCarouselSlides({
    morning:[morning],
    afternoon:[],
    evening:[evening],
    anytime:[water]
  });
  assert.deepEqual(plain(result.map(slide=>slide.key)),['morning','evening']);
  assert.deepEqual(plain(model.buildCarouselSlides({
    morning:[],afternoon:[],evening:[],anytime:[water]
  }).map(slide=>slide.key)),['anytime']);
  assert.deepEqual(plain(model.buildCarouselSlides({
    morning:[],afternoon:[],evening:[],anytime:[]
  })),[]);
});

test('carousel keeps each scheduled habit in its own slot and sorts Anytime pending-first',()=>{
  const morning = habit('morning','Morning routine');
  const evening = habit('evening','Evening routine');
  const water = habit('water','Drink water');
  const read = habit('read','Read');
  const result = model.buildCarouselSlides({
    morning:[morning],
    afternoon:[],
    evening:[evening],
    anytime:[water,read]
  },item=>item.id!=='water',()=>null,{
    morning:{label:'AM'},
    afternoon:{label:'Midday'}
  });
  assert.deepEqual(plain(result[1]),{
    key:'evening',
    rows:[
      {habit:evening},
      {habit:read},
      {habit:water}
    ]
  });
  const occurrences = result.flatMap(slide=>slide.rows)
    .filter(row=>row.habit && row.habit.id==='morning').length;
  assert.equal(occurrences,1,
    'a pending Morning habit must not be rendered again in the Evening slide');
});

test('completed Anytime habits remain through their completion slot and disappear afterwards',()=>{
  const morning = habit('morning','Morning routine');
  const afternoon = habit('afternoon','Afternoon routine');
  const evening = habit('evening','Evening routine');
  const water = habit('water','Drink water');
  const slots = {
    morning:[morning],
    afternoon:[afternoon],
    evening:[evening],
    anytime:[water]
  };
  const build = completedSlot => model.buildCarouselSlides(
    slots,
    item=>item.id!=='water',
    item=>item.id==='water' ? completedSlot : null
  );
  const morningResult = build('morning');
  assert.ok(morningResult[0].rows.some(row=>row.habit.id==='water'));
  assert.ok(!morningResult[1].rows.some(row=>row.habit.id==='water'));

  const afternoonResult = build('afternoon');
  assert.ok(afternoonResult[0].rows.some(row=>row.habit.id==='water'));
  assert.ok(afternoonResult[1].rows.some(row=>row.habit.id==='water'));
  assert.ok(!afternoonResult[2].rows.some(row=>row.habit.id==='water'));

  const legacyResult = model.buildCarouselSlides(
    slots,item=>item.id!=='water',()=>null
  );
  assert.ok(legacyResult.every(slide=>slide.rows.some(row=>row.habit.id==='water')),
    'completions without slot metadata retain their previous visibility');
});

test('progress summary excludes unscheduled and rest-day habits',()=>{
  const habits = [
    {id:'done',scheduled:true,rest:false,done:true},
    {id:'pending',scheduled:true,rest:false,done:false},
    {id:'rest',scheduled:true,rest:true,done:false},
    {id:'unscheduled',scheduled:false,rest:false,done:false}
  ];
  const result = model.summarizeProgress(
    habits,
    new Date(2026,11,17),
    item=>item.scheduled,
    item=>item.rest,
    item=>item.done
  );
  assert.deepEqual(plain(result),{
    completed:1,total:2,remaining:1,percent:50
  });
});

test('progress summary safely represents a day with no scheduled habits',()=>{
  const result = model.summarizeProgress(
    [],new Date(2026,11,17),()=>true,()=>false,()=>false
  );
  assert.deepEqual(plain(result),{
    completed:0,total:0,remaining:0,percent:0
  });
});

test('progress summary rejects missing selectors instead of silently miscounting',()=>{
  assert.throws(
    ()=>model.summarizeProgress([],new Date(),null,()=>false,()=>false),
    /requires scheduling/
  );
});


test('completion toggle plan sets and clears only the selected day bit',()=>{
  const date = new Date(2026,11,17);
  const habitValue = habit('toggle','Read');
  const calls = [];
  const selectors = {
    isRestDay:()=>false,
    isScheduledOn:()=>{ calls.push('schedule'); return true; },
    isCompletedOnDate:()=>{ calls.push('completion'); return false; },
    readMonthMask:()=>{ calls.push('read'); return 5; },
    setBit:(mask,index,value)=>{
      calls.push('bit');
      const bit = 1 << index;
      return value ? (mask | bit) >>> 0 : (mask & ~bit) >>> 0;
    }
  };
  const plan = model.planCompletionToggle(habitValue,date,selectors);
  assert.deepEqual(plain(plan),{
    year:2026,month:11,dayIndex:16,wasDone:false,completed:true,
    nextMask:(5 | (1 << 16)) >>> 0
  });
  assert.deepEqual(calls,['schedule','read','completion','bit'],
    'The planner must preserve the original validation, storage-read, completion-check, then bit-update order');

  const completedSelectors = {
    ...selectors,
    isCompletedOnDate:()=>true
  };
  const undo = model.planCompletionToggle(habitValue,date,completedSelectors);
  assert.equal(undo.wasDone,true);
  assert.equal(undo.completed,false);
  assert.equal(undo.nextMask,(5 & ~(1 << 16)) >>> 0);
});

test('completion toggle plan blocks missing, archived, paused, unscheduled, and tracked habits before reading storage',()=>{
  const date = new Date(2026,11,17);
  let reads = 0;
  const selectors = {
    isRestDay:()=>false,
    isScheduledOn:habitValue=>habitValue.scheduled !== false,
    isCompletedOnDate:()=>false,
    readMonthMask:()=>{ reads++; return 0; },
    setBit:(mask,index,value)=>value ? mask | (1 << index) : mask & ~(1 << index)
  };
  assert.equal(model.planCompletionToggle(null,date,selectors),null);
  assert.equal(model.planCompletionToggle({...habit('archived','Archived'),archived:true},date,selectors),null);
  assert.equal(model.planCompletionToggle({...habit('paused','Paused'),paused:true},date,selectors),null);
  assert.equal(model.planCompletionToggle({...habit('unscheduled','Unscheduled'),scheduled:false},date,selectors),null);
  assert.equal(model.planCompletionToggle({...habit('quantity','Quantity'),trackingType:'quantitative'},date,selectors),null);
  assert.equal(model.planCompletionToggle({...habit('timer','Timer'),trackingType:'timer'},date,selectors),null);
  assert.equal(reads,0,'blocked habits must not read or calculate a completion bit');
});

test('completion toggle plan requires explicit side-effect selectors',()=>{
  const habitValue=habit('toggle','Read');
  assert.throws(
    ()=>model.planCompletionToggle(habitValue,new Date(),{}),
    /requires scheduling/
  );
  assert.throws(
    ()=>model.planCompletionToggle(habitValue,new Date(),{
      isScheduledOn:()=>true,
      isCompletedOnDate:()=>false,
      readMonthMask:()=>0,
      setBit:mask=>mask
    }),
    /rest-day/
  );
});


test('To-Do occurrences are appended to each Today time-slot list and create a list when no habits exist',()=>{
  const morning=habit('morning','Morning walk');
  const evening=habit('evening','Read');
  const tasks=[
    {id:'bill',title:'Pay phone bill',dueDate:'2026-12-18'},
    {id:'rent',title:'Pay rent',dueDate:'2026-12-18'}
  ];
  const slots={morning:[morning],afternoon:[],evening:[evening],anytime:[]};
  const result=model.buildCarouselSlides(
    slots,habit=>habit.id!=='morning',()=>null,{
      morning:{label:'Morning'},evening:{label:'Evening'}
    },tasks
  );
  assert.deepEqual(plain(result.map(slide=>slide.key)),['morning','evening']);
  assert.deepEqual(plain(result[0].rows),[
    {habit:morning},
    {task:tasks[0]},
    {task:tasks[1]}
  ]);
  assert.deepEqual(plain(result[1].rows),[
    {habit:evening},
    {task:tasks[0]},
    {task:tasks[1]}
  ]);
  const taskOnly=model.buildCarouselSlides(
    {morning:[],afternoon:[],evening:[],anytime:[]},
    ()=>true,()=>null,{},tasks
  );
  assert.deepEqual(plain(taskOnly),[
    {key:'anytime',rows:[{task:tasks[0]},{task:tasks[1]}]}
  ]);
  assert.deepEqual(plain(model.buildCarouselSlides(
    {morning:[],afternoon:[],evening:[],anytime:[]},()=>true,()=>null,{},[]
  )),[]);
});


test('Today view date offsets are bounded and invalid offsets never create invalid Date values',()=>{
  const reference=new Date(2026,0,1,12);
  assert.throws(()=>model.getViewDate(reference,3661),/offset.*range|bounded/i);
  assert.throws(()=>model.getViewDate(reference,-3661),/offset.*range|bounded/i);
  assert.throws(()=>model.getViewDate(reference,Number.MAX_SAFE_INTEGER),/offset.*range|bounded/i);
  assert.equal(model.getViewDate(reference,NaN).getTime(),reference.getTime());
});

test('carousel excludes impossible calendar dates even when they match the ISO date shape',()=>{
  const valid={id:'valid',title:'Valid',dueDate:'2024-02-29'};
  const invalid=[
    {id:'feb',title:'Impossible February',dueDate:'2026-02-30'},
    {id:'month',title:'Invalid month',dueDate:'2026-13-01'},
    {id:'day',title:'Invalid day',dueDate:'2026-04-31'}
  ];
  const slides=model.buildCarouselSlides(
    {morning:[],afternoon:[],evening:[],anytime:[]},()=>true,()=>null,{},[valid,...invalid]
  );
  assert.deepEqual(plain(slides),[{key:'anytime',rows:[{task:valid}]}]);
});

test('completion toggle rejects invalid dates and rest days before reading or writing a month mask',()=>{
  const habitValue=habit('toggle','Read');
  let reads=0,bitWrites=0;
  const selectors={
    isScheduledOn:()=>true,
    isRestDay:()=>true,
    isCompletedOnDate:()=>false,
    readMonthMask:()=>{reads++;return 0;},
    setBit:(mask,_index,_value)=>{bitWrites++;return mask;}
  };
  assert.equal(model.planCompletionToggle(habitValue,new Date('invalid'),selectors),null);
  assert.equal(model.planCompletionToggle(habitValue,'2026-12-17',selectors),null);
  assert.equal(model.planCompletionToggle(habitValue,new Date(2026,11,17),selectors),null);
  assert.equal(reads,0);
  assert.equal(bitWrites,0);

  selectors.isRestDay=()=>false;
  const plan=model.planCompletionToggle(habitValue,new Date(2026,11,17),selectors);
  assert.equal(plan.completed,true);
  assert.equal(reads,1);
  assert.equal(bitWrites,1);
});

test('Today search matches multi-tags without changing category filtering',()=>{
  const habits=[
    {...habit('read','Read 10 Pages','Learning'),tags:['morning','deep work']},
    {...habit('run','Morning Run','Fitness'),tags:['outdoors','cardio']}
  ];
  assert.deepEqual(plain(model.filterHabits(habits,'deep work','all')),[habits[0]]);
  assert.deepEqual(plain(model.filterHabits(habits,'outdoors','Fitness')),[habits[1]]);
  assert.deepEqual(plain(model.filterHabits(habits,'morning','Learning')),[habits[0]]);
});

