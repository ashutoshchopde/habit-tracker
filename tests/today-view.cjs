'use strict';

const { test:nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
let todayViewModule;
let createTodayControllerState;
const viewModuleReady=Promise.all([
  import('../src/views/today-view.mjs'),
  import('../src/controllers/today-controller-state.mjs')
]).then(([viewModule,stateModule])=>{
  todayViewModule=viewModule;
  createTodayControllerState=stateModule.createTodayControllerState;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await viewModuleReady;
  return callback();
});

function createNode(tag,attributes = {},...children){
  const node = {
    tag,
    attributes:{...attributes},
    children:[],
    listeners:Object.create(null),
    dataset:{},
    style:{},
    clientWidth:100,
    scrollLeft:0,
    scrollCalls:[],
    isConnected:true,
    addEventListener(name,callback){ this.listeners[name] = callback; },
    appendChild(child){ if (child && typeof child === 'object') child.parentNode = this; this.children.push(child); return child; },
    getAttribute(name){ return this.attributes[name] ?? null; },
    setAttribute(name,value){ this.attributes[name] = String(value); },
    removeAttribute(name){ delete this.attributes[name]; },
    getBoundingClientRect(){
      return {left:Number(this.attributes['data-slide-index'] || 0) * 100 - (this.parentNode?.scrollLeft || 0)};
    },
    scrollTo(options){
      this.scrollCalls.push(options);
      this.scrollLeft = options.left;
    },
    get textContent(){
      return this.children.map(child =>
        typeof child === 'string' ? child : child?.textContent || ''
      ).join('');
    }
  };
  const classes = new Set(String(attributes.class || '').split(/\s+/).filter(Boolean));
  node.classList = {
    toggle(name,force){
      const enabled = force === undefined ? !classes.has(name) : !!force;
      if (enabled) classes.add(name);
      else classes.delete(name);
      node.attributes.class = Array.from(classes).join(' ');
      node.className = node.attributes.class;
      return enabled;
    },
    contains(name){ return classes.has(name); }
  };
  for (const [name,value] of Object.entries(attributes)){
    if (name === 'class') node.className = value;
    else node[name] = value;
  }
  for (const child of children) node.appendChild(child);
  return node;
}

function walk(node,predicate,matches = []){
  if (predicate(node)) matches.push(node);
  for (const child of node.children || []){
    if (child && typeof child === 'object') walk(child,predicate,matches);
  }
  return matches;
}

function createHarness(){
  const calls = [];
  const context = {
    el:createNode,
    icon:name => createNode('svg',{'data-icon':name}),
    formatDate:date => date.getDate() + ' December',
    hour:9,
    userName:'Ash',
    dateOffset:0,
    filtersOpen:false,
    hasHabits:true,
    onPreviousDay:() => calls.push('previous'),
    onNextDay:() => calls.push('next'),
    onToggleFilters:() => calls.push('toggle-filters'),
    summarizeProgress:() => ({completed:2,total:3,remaining:1,percent:67})
  };
  return {view:todayViewModule,context,calls};
}

function createCarouselHarness(overrides = {}){
  const base = createHarness();
  const frames = [];
  const observers = [];
  const calls = [];
  const state = {index:null,key:null};
  const context = {
    el:createNode,
    timeOfDayByValue:{
      morning:{label:'Morning'},
      afternoon:{label:'Afternoon'},
      evening:{label:'Evening'},
      anytime:{label:'Anytime'}
    },
    currentTimeSlot:() => 'morning',
    carouselSlotKey:null,
    viewDate:new Date(2026,11,18),
    year:2026,
    month:11,
    renderHabitRow:(habit,date,year,month,options) => {
      calls.push({habit,date,year,month,options});
      return createNode('div',{'data-habit-id':habit.id},habit.name);
    },
    renderTaskRow:task=>{
      calls.push({task});
      return createNode('div',{'data-task-id':task.id},task.title);
    },
    onCarouselStateChange:(index,key) => {
      state.index = index;
      state.key = key;
      calls.push(['state',index,key]);
    },
    onCarouselEmpty:() => {
      state.index = null;
      state.key = null;
      calls.push(['empty']);
    },
    requestAnimationFrame:callback => {
      frames.push(callback);
      return frames.length;
    },
    ResizeObserver:class {
      constructor(callback){ this.callback = callback; observers.push(this); this.disconnected=false; }
      observe(element){ this.element = element; }
      disconnect(){ this.disconnected=true; }
    },
    matchMedia:() => ({matches:true}),
    ...overrides
  };
  return {
    ...base,
    context,
    frames,
    observers,
    calls,
    state,
    flushFrames(){
      while (frames.length){
        const callback = frames.shift();
        callback();
      }
    }
  };
}

test('Today view exposes a narrow presentation API and validates injected dependencies',()=>{
  const {view,context} = createHarness();
  assert.equal(typeof view.renderHeader,'function');
  assert.equal(typeof view.renderProgress,'function');
  assert.equal(typeof view.renderFilters,'function');
  assert.equal(typeof view.renderCarousel,'function');
  assert.equal(typeof createCarouselHarness().context.renderTaskRow,'function');
  assert.equal(typeof view.renderBackupBanner,'function');
  assert.equal(typeof view.renderEmptyState,'function');
  assert.equal(typeof view.renderArchivedSection,'function');
  assert.throws(() => view.renderHeader(new Date(),null),/application context/);
  assert.throws(() => view.renderHeader(new Date(),{...context,el:null}),/requires el/);
  assert.throws(() => view.renderProgress([],new Date(),{el:createNode}),/requires summarizeProgress/);
  assert.throws(() => view.renderFilters(createNode('main'),{el:createNode}),/requires sanitizeCategory/);
  assert.throws(() => view.renderCarousel(createNode('main'),[],{el:createNode}),/requires timeOfDayByValue/);
});

test('Today header renders the greeting, date navigation and collapsed filter control',()=>{
  const {view,context,calls} = createHarness();
  const header = view.renderHeader(new Date(2026,11,18),context);
  assert.match(header.textContent,/Good morning, Ash/);
  assert.match(header.textContent,/Today · 18 December/);
  const previous = walk(header,node => node.tag === 'button' &&
    node.getAttribute('aria-label') === 'Previous day')[0];
  const next = walk(header,node => node.tag === 'button' &&
    node.getAttribute('aria-label') === 'Next day')[0];
  const filters = walk(header,node => node.tag === 'button' &&
    node.getAttribute('aria-label') === 'Search and filter habits')[0];
  assert.ok(previous);
  assert.ok(next);
  assert.equal(Boolean(previous.disabled),false);
  assert.equal(next.disabled,true,'Future navigation must be disabled on Today');
  assert.equal(filters.getAttribute('aria-expanded'),'false');
  assert.equal(filters.getAttribute('aria-controls'),'today-filter-panel');
  previous.onclick();
  next.onclick();
  filters.onclick();
  assert.deepEqual(calls,['previous','next','toggle-filters']);
});

test('Today header delegates date and filter actions to the app controller',()=>{
  const {view,context,calls} = createHarness();
  context.dateOffset = -1;
  context.filtersOpen = true;
  context.hour = 18;
  const header = view.renderHeader(new Date(2026,11,17),context);
  assert.match(header.textContent,/Good evening, Ash/);
  assert.match(header.textContent,/Yesterday · 17 December/);
  const previous = walk(header,node => node.getAttribute('aria-label') === 'Previous day')[0];
  const next = walk(header,node => node.getAttribute('aria-label') === 'Next day')[0];
  const filters = walk(header,node => node.getAttribute('aria-label') === 'Search and filter habits')[0];
  assert.equal(next.disabled,false);
  assert.equal(filters.getAttribute('aria-expanded'),'true');
  previous.onclick();
  next.onclick();
  filters.onclick();
  assert.deepEqual(calls,['previous','next','toggle-filters']);
});

test('Today header hides search/filter actions when there are no habits',()=>{
  const {view,context} = createHarness();
  context.hasHabits = false;
  const header = view.renderHeader(new Date(),context);
  assert.equal(walk(header,node => node.getAttribute('aria-label') ===
    'Search and filter habits').length,0);
  const actions = walk(header,node => node.attributes.class === 'today-actions')[0];
  assert.equal(actions.getAttribute('aria-hidden'),'true');
});

test('Today progress communicates completed, remaining and accessible percentage',()=>{
  const {view,context} = createHarness();
  const progress = view.renderProgress([],new Date(),context);
  const ring = walk(progress,node => node.attributes.class === 'today-progress-ring')[0];
  assert.ok(ring);
  assert.equal(ring.getAttribute('role'),'progressbar');
  assert.equal(ring.getAttribute('aria-valuenow'),'67');
  assert.equal(ring.getAttribute('aria-valuetext'),'2 of 3 completed');
  assert.match(progress.textContent,/Today's progress/);
  assert.match(progress.textContent,/2 \/ 3/);
  assert.match(progress.textContent,/1 habit remaining/);
});

test('Today progress uses a neutral empty state and clamps untrusted percentage values',()=>{
  const {view,context} = createHarness();
  context.summarizeProgress = () => ({
    completed:0,total:0,remaining:0,percent:150
  });
  const progress = view.renderProgress([],new Date(),context);
  const ring = walk(progress,node => node.attributes.class === 'today-progress-ring')[0];
  assert.equal(ring.getAttribute('aria-valuenow'),'100');
  assert.equal(ring.getAttribute('aria-valuetext'),'0 of 0 completed');
  assert.match(progress.textContent,/No habits scheduled for this day/);

  context.summarizeProgress = () => ({
    completed:1,total:2,remaining:1,percent:NaN
  });
  const previousDay = view.renderProgress([],new Date(),{...context,dateOffset:-1});
  const previousRing = walk(previousDay,node =>
    node.attributes.class === 'today-progress-ring')[0];
  assert.equal(previousRing.getAttribute('aria-valuenow'),'0');
  assert.match(previousDay.textContent,/Daily progress/);
  assert.match(previousDay.textContent,/1 habit remaining/);
});

test('Today View is imported as named ESM exports and app delegates overview rendering',()=>{
  const app = read('src/app.js');
  const entry = read('app-entry.js');
  const source = read('src/views/today-view.mjs');
  assert.ok(app.includes("import { TodayModel } from './models/today-model.mjs';"),
    'TodayModel remains a direct native ESM dependency of app.js');
  assert.ok(app.includes("renderHeader as renderTodayViewHeader"));
  assert.ok(app.includes("renderProgress as renderTodayViewProgress"));
  assert.ok(app.includes("renderFilters as renderTodayViewFilters"));
  assert.ok(app.includes("renderCarousel as renderTodayViewCarousel"));
  assert.ok(app.includes("renderBackupBanner as renderTodayViewBackupBanner"));
  assert.ok(app.includes("renderEmptyState as renderTodayViewEmptyState"));
  assert.ok(app.includes("renderArchivedSection as renderTodayViewArchivedSection"));
  for(const name of ['renderHeader','renderProgress','renderFilters','renderCarousel','renderBackupBanner','renderEmptyState','renderArchivedSection']){
    assert.ok(typeof todayViewModule[name] === 'function',name + ' must be a named module export');
  }
  assert.doesNotMatch(app,/window\.HabitTodayView/);
  assert.doesNotMatch(source,/window\.HabitTodayView|globalThis\.HabitTodayView/);
  assert.doesNotMatch(entry,/today-view\.js|today-view\.mjs/,
    'Today View must be reached through the app static import graph');
});



test('Today filters render categories, preserve control state and delegate search/category/clear actions',()=>{
  const {view,calls} = createHarness();
  const rootNode = createNode('main');
  const context = {
    el:createNode,
    habits:[
      {name:'Read',category:'Learning',tags:['morning','deep work']},
      {name:'Run',category:'Fitness',tags:['outdoors']},
      {name:'Plan',category:null}
    ],
    filteredActive:[{name:'Read'}],
    filteredArchived:[{name:'Archived plan'}],
    activeCount:3,
    query:'read',
    categoryFilter:'Learning',
    filtersOpen:true,
    viewDate:new Date(2026,11,18),
    sanitizeCategory:value => value || 'Personal',
    isScheduledOn:() => true,
    isRestDay:() => false,
    onSearchInput:(value,cursor) => calls.push(['search',value,cursor]),
    onCategoryChange:value => calls.push(['category',value]),
    onClearFilters:() => calls.push(['clear'])
  };
  assert.equal(view.renderFilters(rootNode,context),true);
  const panel = walk(rootNode,node => node.id === 'today-filter-panel')[0];
  const search = walk(panel,node => node.id === 'today-habit-search')[0];
  const category = walk(panel,node => node.id === 'today-habit-category')[0];
  const clear = walk(panel,node => node.tag === 'button' && node.textContent === 'Clear filters')[0];
  assert.ok(panel);
  assert.equal(panel.hidden,false);
  assert.equal(search.value,'read');
  assert.equal(search.getAttribute('aria-label'),'Search habits by name, category or tag');
  assert.equal(search.getAttribute('placeholder'),'Search habits, categories or tags');
  assert.equal(category.value,'Learning');
  assert.deepEqual(category.children.map(option => option.value),['all','Fitness','Learning','Personal']);
  assert.ok(clear);
  const summary = walk(rootNode,node => node.attributes.class === 'habit-filter-summary')[0];
  assert.match(summary.textContent,/1 of 3 active habits match · 1 archived match/);
  search.value = 'read later';
  search.selectionStart = 5;
  search.listeners.input();
  category.value = 'Fitness';
  category.listeners.change();
  clear.onclick();
  assert.deepEqual(calls,[
    ['search','read later',5],
    ['category','Fitness'],
    ['clear']
  ]);
});

test('Today filter panel remains collapsed when closed and no empty-state copy leaks without active filters',()=>{
  const {view} = createHarness();
  const rootNode = createNode('main');
  const isScheduledOn = () => true;
  const base = {
    el:createNode,
    habits:[],
    filteredActive:[],
    filteredArchived:[],
    activeCount:0,
    query:'',
    categoryFilter:'all',
    filtersOpen:false,
    viewDate:new Date(2026,11,18),
    sanitizeCategory:value => value || 'Personal',
    isScheduledOn,
    isRestDay:() => false,
    onSearchInput:() => {},
    onCategoryChange:() => {},
    onClearFilters:() => {}
  };
  assert.equal(view.renderFilters(rootNode,base),false);
  const panel = walk(rootNode,node => node.id === 'today-filter-panel')[0];
  assert.equal(panel.hidden,true);
  assert.equal(walk(rootNode,node => node.attributes.class === 'habit-filter-summary').length,0);
  assert.equal(walk(rootNode,node => node.attributes.class === 'habit-filter-empty').length,0);
});

test('Today filters show distinct no-results and no-scheduled-day messages',()=>{
  const {view} = createHarness();
  const noMatches = createNode('main');
  const base = {
    el:createNode,
    habits:[{name:'Walk',category:'Fitness'}],
    filteredActive:[],
    filteredArchived:[],
    activeCount:1,
    query:'missing',
    categoryFilter:'all',
    filtersOpen:true,
    viewDate:new Date(2026,11,18),
    sanitizeCategory:value => value || 'Personal',
    isScheduledOn:() => true,
    isRestDay:() => false,
    onSearchInput:() => {},
    onCategoryChange:() => {},
    onClearFilters:() => {}
  };
  view.renderFilters(noMatches,base);
  assert.match(noMatches.textContent,/No habits match your search and category filter/);

  const noScheduled = createNode('main');
  view.renderFilters(noScheduled,{
    ...base,
    filteredActive:[{name:'Walk'}],
    isScheduledOn:() => false
  });
  assert.match(noScheduled.textContent,/No matching active habits are scheduled for this day/);
});


test('Today carousel preserves the selected time slot and keeps inactive slides inert',()=>{
  const {view,context,state,calls,observers,flushFrames} = createCarouselHarness({
    carouselSlotKey:'morning',
    currentTimeSlot:() => 'evening'
  });
  const rootNode = createNode('main');
  const definitions = [
    {
      key:'morning',
      rows:[{
        habit:{id:'morning-1',name:'Morning habit'}
      }]
    },
    {key:'evening',rows:[]}
  ];
  const carousel = view.renderCarousel(rootNode,definitions,context);
  const slides = walk(rootNode,node => node.classList?.contains('today-slide'));
  const dots = walk(rootNode,node => node.classList?.contains('carousel-dot'));

  assert.equal(state.index,0);
  assert.equal(state.key,'morning','The selected slot is reflected in the view callback');
  assert.equal(slides.length,2);
  assert.equal(Boolean(slides[0].inert),false);
  assert.equal(slides[0].getAttribute('aria-hidden'),null);
  assert.equal(slides[1].inert,true);
  assert.equal(slides[1].getAttribute('aria-hidden'),'true');
  assert.equal(dots.length,2);
  assert.equal(dots[0].getAttribute('aria-current'),'true');
  assert.equal(dots[1].getAttribute('aria-current'),null);
  assert.match(slides[1].textContent,/No Evening habits scheduled/);
  const renderedHabit = calls.find(call => !Array.isArray(call));
  assert.equal(renderedHabit.options.disableSwipe,true);
  assert.equal(renderedHabit.options.showWeekDots,true);
  assert.equal(renderedHabit.options.completionSlot,'morning');
  assert.equal(renderedHabit.options.carryoverLabel,undefined,
    'scheduled habits must not carry into another time-of-day slide');

  flushFrames();
  assert.equal(carousel.scrollLeft,0);
  assert.equal(observers.length,1);
  dots[1].onclick();
  assert.equal(state.index,1);
  assert.equal(state.key,'evening');
  assert.equal(slides[0].inert,true);
  assert.equal(slides[0].getAttribute('aria-hidden'),'true');
  assert.equal(slides[1].inert,false);
  assert.equal(slides[1].getAttribute('aria-hidden'),null);
  assert.equal(dots[1].getAttribute('aria-current'),'true');
  assert.equal(carousel.scrollCalls[0].left,100);
  assert.equal(carousel.scrollCalls[0].behavior,'auto',
    'Reduced-motion preference must disable smooth scrolling');

  observers[0].callback();
  flushFrames();
  assert.equal(carousel.scrollLeft,100,'Resize alignment must retain the active page');

  carousel.scrollLeft = 0;
  carousel.listeners.scroll();
  flushFrames();
  assert.equal(state.index,0);
  assert.equal(state.key,'morning');
  assert.equal(slides[0].inert,false);
  assert.equal(slides[1].inert,true);
});

test('Today carousel disconnects observers created by earlier pending animation frames',()=>{
  const {view,context,observers,flushFrames}=createCarouselHarness();
  const rootNode=createNode('main');
  const definitions=[{key:'morning',rows:[]}];
  view.renderCarousel(rootNode,definitions,context);
  view.renderCarousel(rootNode,definitions,context);
  assert.equal(observers.length,0,
    'observers are installed only when the queued animation frames execute');
  flushFrames();
  assert.equal(observers.length,2);
  assert.equal(observers[0].disconnected,true,
    'a later render frame must disconnect the observer created by an earlier pending frame');
  assert.equal(observers[1].disconnected,false);
  assert.equal(todayViewModule.cleanupCarousel(rootNode),true);
  assert.equal(observers[1].disconnected,true);
});

test('Today carousel disconnects its previous observer on rerender and explicit cleanup',()=>{
  const {view,context,observers,flushFrames}=createCarouselHarness();
  const rootNode=createNode('main');
  const definitions=[{key:'morning',rows:[]}];
  view.renderCarousel(rootNode,definitions,context);
  flushFrames();
  assert.equal(observers.length,1);
  assert.equal(observers[0].disconnected,false);

  view.renderCarousel(rootNode,definitions,context);
  assert.equal(observers[0].disconnected,true,
    'rerendering the same Today mount must disconnect its previous observer');
  flushFrames();
  assert.equal(observers.length,2);
  assert.equal(todayViewModule.cleanupCarousel(rootNode),true);
  assert.equal(observers[1].disconnected,true,
    'route teardown must disconnect the active observer explicitly');
  assert.equal(todayViewModule.cleanupCarousel(rootNode),false,
    'cleanup must be idempotent');
});

test('Today carousel falls back to the next populated time slot and supports smooth scrolling',()=>{
  const {view,context,state,flushFrames} = createCarouselHarness({
    carouselSlotKey:null,
    currentTimeSlot:() => 'afternoon',
    matchMedia:() => ({matches:false})
  });
  const rootNode = createNode('main');
  const carousel = view.renderCarousel(rootNode,[
    {key:'morning',rows:[]},
    {key:'evening',rows:[]}
  ],context);
  const slides = walk(rootNode,node => node.classList?.contains('today-slide'));
  const dots = walk(rootNode,node => node.classList?.contains('carousel-dot'));
  assert.equal(state.index,1,
    'When the current slot is empty, the next populated slot should be preferred');
  assert.equal(state.key,'evening');
  assert.equal(slides[1].classList.contains('active'),true);
  flushFrames();
  dots[0].onclick();
  assert.equal(carousel.scrollCalls[0].left,0);
  assert.equal(carousel.scrollCalls[0].behavior,'smooth');
  assert.equal(state.key,'morning');
  assert.equal(slides[0].classList.contains('active'),true);
});

test('Today carousel handles a single Anytime slide without redundant pagination',()=>{
  const {view,context,state,flushFrames} = createCarouselHarness({
    carouselSlotKey:null,
    currentTimeSlot:() => 'evening'
  });
  const rootNode = createNode('main');
  const carousel = view.renderCarousel(rootNode,[
    {key:'anytime',rows:[]}
  ],context);
  assert.ok(carousel);
  assert.equal(state.index,0);
  assert.equal(state.key,'anytime');
  assert.equal(walk(rootNode,node => node.classList?.contains('carousel-dot')).length,0);
  assert.equal(walk(rootNode,node => node.classList?.contains('today-slide')).length,1);
  flushFrames();
  assert.equal(carousel.scrollLeft,0);
});

test('Today carousel renders an empty schedule and clears remembered slide state',()=>{
  const {view,context,state,calls} = createCarouselHarness({
    carouselSlotKey:'evening'
  });
  const rootNode = createNode('main');
  const result = view.renderCarousel(rootNode,[],context);
  assert.equal(result,null);
  assert.equal(state.index,null);
  assert.equal(state.key,null);
  assert.deepEqual(calls,[['empty']]);
  assert.match(rootNode.textContent,/No matching habits or tasks are scheduled for this day/);
});


test('Today carousel mixes due and overdue To-Do rows with habits without a separate Anytime section',()=>{
  const {view,context}=createCarouselHarness();
  const host=createNode('main');
  const calls=[];
  const todayDate='2026-12-18';
  const tasks=[
    {id:'phone',title:'Pay phone bill',dueDate:'2026-12-14',recurrence:'weekly'},
    {id:'electricity',title:'Pay electricity bill',dueDate:'2026-12-18',recurrence:'none'},
    {id:'future',title:'Future task',dueDate:'2026-12-19',recurrence:'none'}
  ];
  context.renderTaskRow=task=>{
    calls.push([task.id,task.dueDate]);
    const overdue=task.dueDate<todayDate;
    return createNode('div',{
      class:'grouped-row today-anytime-task-row',
      'data-task-id':task.id,
      'data-due-date':task.dueDate
    },
    createNode('span',{class:'habit-name'},task.title),
    createNode('span',{class:'todo-reminder-meta'},overdue?'Overdue · Date '+task.dueDate:'Due today'));
  };
  const visibleTasks=tasks.filter(task=>task.dueDate<=todayDate);
  const slide=view.renderCarousel(host,[{
    key:'morning',
    rows:[
      {habit:{id:'walk',name:'Morning walk'}},
      ...visibleTasks.map(task=>({task}))
    ]
  }],context);
  assert.ok(slide);
  const rows=walk(host,node=>node.getAttribute?.('data-task-id'));
  assert.deepEqual(rows.map(row=>row.getAttribute('data-task-id')),['phone','electricity']);
  assert.equal(rows[0].getAttribute('data-due-date'),'2026-12-14');
  assert.equal(rows[1].getAttribute('data-due-date'),'2026-12-18');
  assert.deepEqual(calls,[['phone','2026-12-14'],['electricity','2026-12-18']]);
  assert.match(host.textContent,/Overdue/);
  assert.match(host.textContent,/Due today/);
  assert.equal(host.textContent.includes('Future task'),false,
    'Future occurrences must not be included in Today reminders');
  assert.equal(walk(host,node=>node.getAttribute?.('aria-label')==='Anytime tasks').length,0,
    'To-Do reminders must not create a separate bottom section');
});

test('Today carousel delegates To-Do row rendering and keeps an empty schedule empty',()=>{
  const {view,context}=createCarouselHarness();
  const host=createNode('main');
  let rendered=0;
  context.renderTaskRow=task=>{
    rendered++;
    return createNode('div',{'data-task-id':task.id},task.title);
  };
  const empty=view.renderCarousel(host,[],context);
  assert.equal(empty,null);
  assert.equal(rendered,0);
  assert.equal(host.children.length,1);
});

test('Today backup banner is omitted unless overdue and delegates export action',()=>{
  const {view} = createHarness();
  const hidden = createNode('main');
  let exports = 0;
  assert.equal(view.renderBackupBanner(hidden,{
    el:createNode,
    icon:name => createNode('svg',{'data-icon':name}),
    show:false,
    onExport:() => exports++
  }),false);
  assert.equal(hidden.children.length,0);

  const visible = createNode('main');
  assert.equal(view.renderBackupBanner(visible,{
    el:createNode,
    icon:name => createNode('svg',{'data-icon':name}),
    show:true,
    onExport:() => exports++
  }),true);
  assert.equal(visible.children.length,1);
  const banner = visible.children[0];
  assert.equal(banner.attributes.class,'backup-banner');
  assert.match(banner.textContent,/Backup overdue/);
  assert.match(banner.textContent,/Tap to export/);
  banner.listeners.click();
  assert.equal(exports,1);
});

test('Today starter empty state renders choices and delegates habit creation without owning state',()=>{
  const {view} = createHarness();
  const rootNode = createNode('main');
  const templates = [
    {id:'starter-read',name:'Read',icon:'📚'},
    {id:'starter-walk',name:'Walk',icon:'🚶'}
  ];
  const selected = [];
  assert.equal(view.renderEmptyState(rootNode,templates,{
    el:createNode,
    onSelectTemplate:template => selected.push(template)
  }),true);

  const empty = walk(rootNode,node => node.attributes.class === 'empty')[0];
  const grid = walk(rootNode,node => node.attributes.class === 'template-grid')[0];
  const buttons = walk(rootNode,node => node.attributes.class === 'template-btn');
  assert.match(empty.textContent,/Start your first habit/);
  assert.ok(grid);
  assert.equal(buttons.length,2);
  assert.match(buttons[0].textContent,/Read/);
  assert.match(buttons[1].textContent,/Walk/);
  buttons[0].onclick();
  assert.deepEqual(selected,[templates[0]]);
});

test('Today archived section handles no results, collapsed CTA and expanded rows',()=>{
  const {view} = createHarness();
  const noResults = createNode('main');
  const base = {
    el:createNode,
    viewDate:new Date(2026,11,18),
    year:2026,
    month:11,
    renderHabitRow:(habit,_date,_year,_month,_options) =>
      createNode('div',{'data-habit-id':habit.id},habit.name),
    onShowArchived:() => {},
    onHideArchived:() => {}
  };
  assert.equal(view.renderArchivedSection(noResults,[],base),false);
  assert.equal(noResults.children.length,0);

  const archived = [
    {id:'archived-read',name:'Read'},
    {id:'archived-walk',name:'Walk'}
  ];
  const collapsed = createNode('main');
  let showCalls = 0;
  assert.equal(view.renderArchivedSection(collapsed,archived,{
    ...base,
    showArchived:false,
    onShowArchived:() => showCalls++
  }),true);
  const showButton = walk(collapsed,node => node.tag === 'button')[0];
  assert.match(showButton.textContent,/Show archived \(2\)/);
  showButton.onclick();
  assert.equal(showCalls,1);

  const expanded = createNode('main');
  let hideCalls = 0;
  assert.equal(view.renderArchivedSection(expanded,archived,{
    ...base,
    showArchived:true,
    onHideArchived:() => hideCalls++
  }),true);
  const rows = walk(expanded,node => node.attributes['data-habit-id']);
  const sectionHeader = walk(expanded,node => node.attributes.class === 'section-header')[0];
  const hideButton = walk(expanded,node => node.tag === 'button')[0];
  assert.match(sectionHeader.textContent,/Archived/);
  assert.deepEqual(rows.map(row => row.getAttribute('data-habit-id')),[
    'archived-read','archived-walk'
  ]);
  assert.equal(rows.length,2);
  assert.equal(hideButton.textContent,'Hide archived');
  hideButton.onclick();
  assert.equal(hideCalls,1);
});



test('Today habit row keeps completion, tracking and calendar actions accessible and delegated',()=>{
  const {view} = createHarness();
  const calls=[];
  const today=new Date(2026,11,20);
  const context={
    el:createNode,
    typeLabels:{daily:'Daily'},
    sanitizeCategory:value=>value||'Personal',
    isCompletedOnDate:()=>true,
    isScheduledOn:()=>true,
    completedInMonth:()=>4,
    expectedForMonth:()=>7,
    pctFor:()=>57,
    statusFor:()=>'good',
    getTrackingProgress:()=>null,
    formatTrackingAmount:value=>String(value),
    makeAvatar:()=>createNode('avatar'),
    checkmarkSvg:()=>createNode('checkmark'),
    contrastTextColor:()=> 'white',
    openHabitCalendar:id=>calls.push(['calendar',id]),
    toggleHabitDay:(...args)=>calls.push(['toggle',...args]),
    openTrackingEntry:(...args)=>calls.push(['tracking',...args]),
    logBreakOccurrence:habit=>calls.push(['break',habit.id]),
    logReduceMeasurement:habit=>calls.push(['reduce',habit.id]),
    getHabitActivityMap:()=>new Map(),
    formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),
    getActivityRecordForDate:()=>null,
    todayDate:()=>new Date(today),
    formatDate:date=>date.getDate()+' Dec',
    getBit:()=>0,
    loadMonth:()=>0,
    isSameDay:(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate()
  };
  const habit={id:'read',name:'Read',type:'daily',timeOfDay:'morning',color:'#AABBCC',tags:['morning','deep work','bad<tag>']};
  const row=view.renderHabitRow(habit,today,2026,11,{},context);
  const opener=walk(row,node=>node.attributes.class==='habit-open')[0];
  const toggle=walk(row,node=>node.attributes.class==='check on')[0];
  assert.ok(opener);
  assert.ok(toggle);
  const tagPills=walk(row,node=>node.attributes.class==='habit-tag');
  assert.deepEqual(tagPills.map(node=>node.textContent),['morning','deep work']);
  assert.equal(toggle.getAttribute('aria-pressed'),'true');
  opener.onclick({preventDefault(){},stopPropagation(){}});
  toggle.onclick({stopPropagation(){}});
  assert.deepEqual(calls,[['calendar','read'],['toggle','read',today,undefined]]);
});

test('Today habit row delegates measured progress and log actions without using the binary toggle',()=>{
  const {view}=createHarness();
  const calls=[];
  const today=new Date(2026,11,20);
  const context={
    el:createNode,
    typeLabels:{daily:'Daily'},
    sanitizeCategory:value=>value||'Personal',
    isCompletedOnDate:()=>false,
    isScheduledOn:()=>true,
    completedInMonth:()=>0,
    expectedForMonth:()=>7,
    pctFor:()=>0,
    statusFor:()=>'neutral',
    getTrackingProgress:()=>({current:2,target:5,ratio:0.4,complete:false}),
    formatTrackingAmount:value=>String(value),
    makeAvatar:()=>createNode('avatar'),
    checkmarkSvg:()=>createNode('checkmark'),
    contrastTextColor:()=> 'white',
    openHabitCalendar:id=>calls.push(['calendar',id]),
    toggleHabitDay:(...args)=>calls.push(['toggle',...args]),
    openTrackingEntry:(...args)=>calls.push(['tracking',...args]),
    logBreakOccurrence:habit=>calls.push(['break',habit.id]),
    logReduceMeasurement:habit=>calls.push(['reduce',habit.id]),
    getHabitActivityMap:()=>new Map(),
    formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),
    getActivityRecordForDate:()=>null,
    todayDate:()=>new Date(today),
    formatDate:date=>date.getDate()+' Dec',
    getBit:()=>0,
    loadMonth:()=>0,
    isSameDay:(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate()
  };
  const habit={id:'water',name:'Water',type:'daily',trackingType:'quantitative',unit:'glasses',color:'#AABBCC'};
  const row=view.renderHabitRow(habit,today,2026,11,{},context);
  const log=walk(row,node=>node.attributes.class==='check tracking-check')[0];
  assert.ok(log);
  assert.equal(walk(row,node=>node.attributes.class==='check').length,0,
    'quantitative progress must use its dedicated tracking action, not the binary completion toggle');
  log.onclick({stopPropagation(){}});
  assert.deepEqual(calls,[['tracking','water',today]]);
});

test('Today Break habit row reflects clean days, today occurrences, and goalStore mini-week dots',()=>{
  const {view}=createHarness();
  const calls=[];
  const today=new Date(2026,11,20);
  const baseContext={
    el:createNode,
    typeLabels:{daily:'Daily'},
    sanitizeCategory:value=>value||'Personal',
    isCompletedOnDate:()=>false,
    isScheduledOn:()=>true,
    completedInMonth:()=>0,
    expectedForMonth:()=>7,
    pctFor:()=>0,
    statusFor:()=>'neutral',
    getTrackingProgress:()=>null,
    formatTrackingAmount:value=>String(value),
    makeAvatar:()=>createNode('avatar'),
    checkmarkSvg:()=>createNode('checkmark'),
    contrastTextColor:()=>'white',
    openHabitCalendar:id=>calls.push(['calendar',id]),
    toggleHabitDay:(...args)=>calls.push(['toggle',...args]),
    openTrackingEntry:(...args)=>calls.push(['tracking',...args]),
    logBreakOccurrence:habit=>calls.push(['break',habit.id]),
    logReduceMeasurement:habit=>calls.push(['reduce',habit.id]),
    getHabitActivityMap:()=>new Map(),
    formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),
    getActivityRecordForDate:()=>null,
    todayDate:()=>new Date(today),
    formatDate:date=>date.getDate()+' Dec',
    getBit:()=>0,
    loadMonth:()=>0,
    isSameDay:(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate()
  };
  const habit={id:'no-smoke',name:'No smoking',type:'daily',goalDirection:'break',color:'#AABBCC'};

  const cleanRow=view.renderHabitRow(habit,today,2026,11,{showWeekDots:true},{
    ...baseContext,
    getGoalEventsForHabit:()=>[]
  });
  const cleanDetail=walk(cleanRow,node=>node.attributes.class==='habit-tracking-detail')[0];
  const cleanPill=walk(cleanRow,node=>node.attributes.class==='pill green')[0];
  const cleanDots=walk(cleanRow,node=>String(node.attributes.class||'').startsWith('habit-dot '));
  const cleanStreak=walk(cleanRow,node=>node.attributes.class==='habit-streak-lbl')[0];
  assert.equal(cleanDetail.textContent,'No occurrences today');
  assert.equal(cleanPill.textContent,'Clean');
  assert.equal(cleanDots.every(dot=>dot.attributes['data-state']==='on'),true);
  assert.equal(cleanStreak.textContent,'7d clean');

  const lapsedRow=view.renderHabitRow(habit,today,2026,11,{showWeekDots:true},{
    ...baseContext,
    getGoalEventsForHabit:()=>[
      {kind:'occurrence',date:'2026-12-20'},
      {kind:'occurrence',date:'2026-12-20'},
      {kind:'occurrence',date:'2026-12-18'}
    ]
  });
  const lapsedDetail=walk(lapsedRow,node=>node.attributes.class==='habit-tracking-detail')[0];
  const lapsedPill=walk(lapsedRow,node=>node.attributes.class==='pill red')[0];
  const lapsedDots=walk(lapsedRow,node=>String(node.attributes.class||'').startsWith('habit-dot '));
  assert.equal(lapsedDetail.textContent,'2 occurrences today');
  assert.equal(lapsedPill.textContent,'2 today');
  assert.equal(lapsedDots[6].attributes['data-state'],'lapse');
  assert.equal(lapsedDots[6].attributes['aria-label'],'20 Dec: 2 occurrences');
  assert.equal(lapsedDots[4].attributes['data-state'],'lapse');
  assert.equal(lapsedDots[5].attributes['data-state'],'on');
  assert.equal(walk(lapsedRow,node=>node.attributes.class==='habit-streak-lbl').length,0);
});

test('Today Reduce habit row displays usage summary, limit progress bar, and measured mini-week dots',()=>{
  const {view}=createHarness();
  const today=new Date(2026,11,20);
  const baseContext={
    el:createNode,
    typeLabels:{daily:'Daily'},
    sanitizeCategory:value=>value||'Personal',
    isCompletedOnDate:()=>false,
    isScheduledOn:()=>true,
    completedInMonth:()=>0,
    expectedForMonth:()=>7,
    pctFor:()=>0,
    statusFor:()=>'neutral',
    getTrackingProgress:()=>null,
    formatTrackingAmount:value=>String(value),
    makeAvatar:()=>createNode('avatar'),
    checkmarkSvg:()=>createNode('checkmark'),
    contrastTextColor:()=>'white',
    openHabitCalendar:()=>{},
    toggleHabitDay:()=>{},
    openTrackingEntry:()=>{},
    logBreakOccurrence:()=>{},
    logReduceMeasurement:()=>{},
    getHabitActivityMap:()=>new Map(),
    formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),
    getActivityRecordForDate:()=>null,
    todayDate:()=>new Date(today),
    formatDate:date=>date.getDate()+' Dec',
    getBit:()=>0,
    loadMonth:()=>0,
    isSameDay:(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate()
  };
  const habit={
    id:'coffee',name:'Coffee',type:'daily',goalDirection:'reduce',
    trackingType:'quantitative',unit:'cups',limitValue:2,limitPeriod:'day',color:'#AABBCC'
  };

  const withinRow=view.renderHabitRow(habit,today,2026,11,{showWeekDots:true},{
    ...baseContext,
    getGoalEventsForHabit:()=>[
      {kind:'measurement',date:'2026-12-20',value:1,durationSeconds:null}
    ],
    getReduceUsage:()=>({total:1,limit:2,remaining:1,withinLimit:true,percent:50,events:1})
  });
  const withinDetail=walk(withinRow,node=>node.attributes.class==='habit-tracking-detail')[0];
  const withinPill=walk(withinRow,node=>node.attributes.class==='pill amber')[0];
  const withinBar=walk(withinRow,node=>node.attributes.class==='habit-tracking-progress')[0];
  const withinDots=walk(withinRow,node=>String(node.attributes.class||'').startsWith('habit-dot '));
  assert.equal(withinDetail.textContent,'1 / 2 cups today · 1 left');
  assert.equal(withinPill.textContent,'50%');
  assert.equal(withinBar.attributes['aria-valuenow'],'50');
  assert.equal(withinDots[6].attributes['data-state'],'measured');
  assert.equal(withinDots[6].attributes['aria-label'],'20 Dec: 1 cups logged');
  assert.equal(withinDots[5].attributes['data-state'],'on');

  const overRow=view.renderHabitRow(habit,today,2026,11,{},{
    ...baseContext,
    getGoalEventsForHabit:()=>[
      {kind:'measurement',date:'2026-12-20',value:3,durationSeconds:null}
    ],
    getReduceUsage:()=>({total:3,limit:2,remaining:0,withinLimit:false,percent:100,events:1})
  });
  const overDetail=walk(overRow,node=>node.attributes.class==='habit-tracking-detail')[0];
  const overPill=walk(overRow,node=>node.attributes.class==='pill red')[0];
  const overBar=walk(overRow,node=>node.attributes.class==='habit-tracking-progress is-over-limit')[0];
  assert.equal(overDetail.textContent,'3 / 2 cups today · over limit');
  assert.equal(overPill.textContent,'Over');
  assert.ok(overBar);
});

test('Today controller state owns isolated query, category, date and carousel defaults',()=>{
  const first = createTodayControllerState();
  const second = createTodayControllerState();
  assert.equal(first.searchQuery,'');
  assert.equal(first.categoryFilter,'all');
  assert.equal(first.dateOffset,0);
  assert.equal(first.filtersOpen,false);
  assert.equal(first.carouselSlotKey,null);
  assert.equal(Object.isFrozen(first),true);

  first.searchQuery = 'read';
  first.categoryFilter = 'Learning';
  first.setCarouselSlotKey('evening');
  assert.equal(first.searchQuery,'read');
  assert.equal(first.categoryFilter,'Learning');
  assert.equal(first.carouselSlotKey,'evening');
  assert.equal(second.searchQuery,'');
  assert.equal(second.categoryFilter,'all');
  assert.equal(second.carouselSlotKey,null);
});

test('app delegates Today To-Do reminders and completion to the extracted controller',()=>{
  const app=read('src/app.js');
  const controller=read('src/controllers/todo-controller.mjs');
  const todayController=read('src/controllers/today-controller.mjs');
  const view=read('src/views/todo-view.mjs');
  assert.match(app,/^import \{ createTodoController \} from '\.\/controllers\/todo-controller\.mjs';/m);
  assert.match(app,/^import \{ createTodayController \} from '\.\/controllers\/today-controller\.mjs';/m);
  assert.match(app,/const todayController = createTodayController\(\{/);
  assert.match(app,/const todoController = createTodoController\(\{/);
  assert.match(app,/import \{ renderTodoView, renderTodayReminderRow \} from '\.\/views\/todo-view\.mjs';/);
  assert.doesNotMatch(app,/window\.TodoController|window\.TodoView/);
  assert.match(todayController,/getTodayDueTasks\(\)/);
  assert.match(todayController,/renderTaskRow:task=>isActive\(\)\?renderTodayReminderRow\(task\):null/);
  assert.match(controller,/^export function createTodoController\(/m);
  assert.match(controller,/function getTodayDueTasks\(\)/);
  assert.match(controller,/model\.selectDueTasks\(tasks\(\),getTodayDate\(\)\)/);
  assert.match(controller,/function renderTodayReminderRow\(task\)/);
  assert.match(controller,/onComplete:\(id,expectedDueDate\)=>complete\(id,expectedDueDate\)/);
  assert.doesNotMatch(controller,/window\.TodoController|globalThis\.TodoController/);
  assert.match(view,/export function renderTodayReminderRow\(task,context\)/);
  assert.match(view,/context\.onComplete\(task\.id,task\.dueDate\)/);
  assert.doesNotMatch(app,/renderTodayAnytimeTasks|renderAnytimeTasks/,
    'Today task rendering must not create a separate Anytime section');
});

test('Today controller date navigation clamps at Today and resets carousel selection only when moving',()=>{
  const state = createTodayControllerState();
  state.setCarouselSlotKey('evening');
  assert.equal(state.moveToPreviousDay(),-1);
  assert.equal(state.dateOffset,-1);
  assert.equal(state.carouselSlotKey,null);

  state.setCarouselSlotKey('morning');
  assert.equal(state.moveToNextDay(),true);
  assert.equal(state.dateOffset,0);
  assert.equal(state.carouselSlotKey,null);

  state.setCarouselSlotKey('afternoon');
  assert.equal(state.moveToNextDay(),false,
    'Today must not move into a future date');
  assert.equal(state.dateOffset,0);
  assert.equal(state.carouselSlotKey,'afternoon',
    'A rejected future navigation must not discard the selected carousel slot');
});

test('Today controller filter transitions preserve toggle and clear semantics',()=>{
  const state = createTodayControllerState();
  state.searchQuery = '  read ';
  state.categoryFilter = 'Learning';
  assert.equal(state.toggleFilters(),true);
  assert.equal(state.filtersOpen,true);
  assert.equal(state.toggleFilters(),false);
  assert.equal(state.filtersOpen,false);
  assert.equal(state.openFilters(),true);

  state.clearFilters();
  assert.equal(state.searchQuery,'');
  assert.equal(state.categoryFilter,'all');
  assert.equal(state.filtersOpen,true);
});

test('Today controller state normalizes invalid external values at its boundary',()=>{
  const state = createTodayControllerState();
  state.searchQuery = null;
  state.categoryFilter = '';
  assert.equal(state.searchQuery,'');
  assert.equal(state.categoryFilter,'all');
  assert.equal(state.setCarouselSlotKey(''),null);
  assert.equal(state.carouselSlotKey,null);
  assert.equal(state.setCarouselSlotKey(7),null);
  assert.equal(state.carouselSlotKey,null);
  state.setCarouselSlotKey('anytime');
  state.resetCarouselSlot();
  assert.equal(state.carouselSlotKey,null);
});

test('Today Controller State is a named ESM dependency and owns its five bindings',()=>{
  const app = read('src/app.js');
  const todayController = read('src/controllers/today-controller.mjs');
  const entry = read('app-entry.js');
  const source = read('src/controllers/today-controller-state.mjs');
  assert.match(app,/^import \{ createTodayControllerState \} from '\.\/controllers\/today-controller-state\.mjs';/m);
  assert.match(app,/const todayControllerState = createTodayControllerState\(\);/);
  assert.doesNotMatch(app,/window\.TodayControllerState/);
  assert.match(source,/^export function createTodayControllerState\(/m);
  assert.doesNotMatch(source,/window\.TodayControllerState|globalThis\.TodayControllerState/);
  assert.doesNotMatch(entry,/today-controller-state\.js|today-controller-state\.mjs/);
  assert.ok(app.includes("import { TodayModel } from './models/today-model.mjs';"),
    'TodayModel remains available to app-owned habit-detail behavior');
  assert.match(todayController,/model\.getViewDate\(todayDate\(\),state\.dateOffset\)/);
  assert.match(todayController,/model\.filterHabits\(habits,query,category,sanitizeCategory\)/);
  assert.ok(app.includes("from './views/today-view.mjs';"),
    'Today View remains an explicit ESM dependency of app.js');
  for (const name of [
    'todaySearchQuery','todayCategoryFilter','todayDateOffset',
    'todayFiltersOpen','todayCarouselSlotKey'
  ]){
    assert.doesNotMatch(app,new RegExp('^let\\s+' + name + '\\b','m'),
      name + ' must be owned by TodayControllerState rather than app.js');
  }
  assert.match(app,/const todayController = createTodayController\(\{/);
  assert.match(todayController,/state\.moveToPreviousDay\(\)/);
  assert.match(todayController,/state\.moveToNextDay\(\)/);
  assert.match(todayController,/state\.clearFilters\(\)/);
  assert.match(todayController,/state\.setCarouselSlotKey\(key\)/);
});

test('Today view renders vacation banner with Manage and End controls and notes paused state on progress card',()=>{
  const {view,context} = createHarness();
  const rootNode = createNode('main');
  let managed = 0;
  let ended = 0;
  assert.equal(view.renderVacationBanner(rootNode,{
    el:createNode,
    show:true,
    habitCount:2,
    rangeLabel:'Dec 19 – Dec 22',
    onManage:() => { managed++; },
    onEnd:() => { ended++; }
  }),true);
  assert.ok(rootNode.textContent.includes('Vacation mode active'));
  assert.ok(rootNode.textContent.includes('2 habits paused'));
  assert.ok(rootNode.textContent.includes('Tasks still shown'));

  walk(rootNode,node => node.id === 'today-vacation-manage')[0].onclick();
  walk(rootNode,node => node.id === 'today-vacation-end')[0].onclick();
  assert.equal(managed,1);
  assert.equal(ended,1);

  const progress = view.renderProgress([],new Date(2026,11,19),{
    ...context,
    vacationPausedCount:2,
    summarizeProgress:() => ({completed:0,total:0,remaining:0,percent:0})
  });
  assert.match(progress.textContent,/Habits paused for vacation/);
});

