'use strict';

const { test,before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let StatsModel;
let SettingsModel;
let CalendarHistoryModel;
let createStatsControllerState;
let renderStatsView;
let renderSreReliabilityOverview;
let classifySreEntry;
before(async()=>{
  const [statsModule,settingsModule,calendarModule,stateModule,viewModule]=await Promise.all([
    import(pathToFileURL(path.join(root,'src','models','stats-model.mjs')).href),
    import(pathToFileURL(path.join(root,'src','models','settings-model.mjs')).href),
    import(pathToFileURL(path.join(root,'src','models','calendar-history-model.mjs')).href),
    import(pathToFileURL(path.join(root,'src','controllers','stats-controller-state.mjs')).href),
    import(pathToFileURL(path.join(root,'src/views/stats-view.mjs')).href)
  ]);
  StatsModel=statsModule.StatsModel;
  SettingsModel=settingsModule.SettingsModel;
  CalendarHistoryModel=calendarModule.CalendarHistoryModel;
  createStatsControllerState=stateModule.createStatsControllerState;
  renderStatsView=viewModule.renderStatsView;
  renderSreReliabilityOverview=viewModule.renderSreReliabilityOverview;
  classifySreEntry=viewModule.classifySreEntry;
});

function createHarness(initialTab = 'habits') {
  const nodes = new Map();
  const createNode = (tag, attributes = {}, ...children) => {
    const node = {
      tag,
      attributes: { ...attributes },
      children: [],
      listeners: Object.create(null),
      focused: false,
      hidden: !!attributes.hidden,
      disabled: !!attributes.disabled,
      appendChild(child) { this.children.push(child); return child; },
      removeChild(child) { const index=this.children.indexOf(child); if(index>=0) this.children.splice(index,1); return child; },
      get firstChild() { return this.children[0] || null; },
      replaceChildren(...items) { this.children = items.filter(item => item !== undefined && item !== null); },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] ?? null; },
      querySelector(selector) {
        if (selector !== '.stats-collapsible-chevron') return null;
        const visit = node => {
          for (const child of node.children || []) {
            if (!child || typeof child !== 'object') continue;
            if (String(child.attributes.class || '').split(' ').includes('stats-collapsible-chevron')) return child;
            const nested = visit(child);
            if (nested) return nested;
          }
          return null;
        };
        return visit(this);
      },
      querySelectorAll(selector) {
        const found = [];
        const matches = node => selector === '.heatmap-day[aria-pressed="true"]' &&
          String(node.attributes.class || '').split(' ').includes('heatmap-day') &&
          node.attributes['aria-pressed'] === 'true';
        const visit = node => {
          for (const child of node.children || []) {
            if (child && typeof child === 'object') {
              if (matches(child)) found.push(child);
              visit(child);
            }
          }
        };
        visit(this);
        return found;
      },
      addEventListener(name, callback) { this.listeners[name] = callback; },
      focus() { this.focused = true; },
      scrollIntoView(options) { this.scrollOptions = options; },
      click() { this.onclick?.(); },
      get textContent() {
        return this.children.map(child =>
          typeof child === 'string' ? child : child?.textContent || ''
        ).join('');
      },
      set textContent(value) {
        this.children = value === '' || value == null ? [] : [String(value)];
      }
    };
    for (const child of children) node.appendChild(child);
    if (attributes.id) nodes.set(attributes.id, node);
    return node;
  };
  const document = { getElementById: id => nodes.get(id) || null };
  const view = createNode('main');
  const viewState = {
    statsTab: initialTab,
    statsPreferences: {
      monthlyCollapsed: true, yearlyCollapsed: true, weeklyCollapsed: true,
      categoriesCollapsed: true, sort: 'attention'
    },
    heatmapState: { y: 0, m: 0 },
    categoryInsightsState: { y:0,m:0,direction:'build' },
    weekReviewOffset: 0,
    yearHeatmapOffset: 0
  };
  const calls = { rerenders: 0, openCalendar:[], openHabitForm:[], toggleHabitDay:[], openTrackingEntry:[] };
  const fn = () => null;
  const context = {
    state: { habits: [], todos: [], weekStart: 1 },
    document,
    el: createNode,
    icon: name => createNode('span', { 'data-icon': name }),
    HABIT_CATEGORIES: [],
    todayDate: () => new Date(2026, 5, 15, 12),
    rerender: () => { calls.rerenders++; },
    viewState,
    CalendarHistoryModel,
    StatsModel,
    statsDisclosureKeys: SettingsModel.STATS_DISCLOSURE_KEYS,
    computeBestDayOfWeek: fn,
    computeForgivingSummary: () => ({last7Days:{completionRate:null,earned:0,eligible:0,tolerated:0},last30Days:{completionRate:null,earned:0,eligible:0,tolerated:0,restDays:0},recovery:{lastRecovery:null,currentMissRun:0}}),
    computeConsistencyPulse: () => ({current:{consistencyRate:75,earned:15,eligible:20},changePoints:5,graceBufferUsed:2,windowStart:'2026-05-17',windowEnd:'2026-06-15'}),
    computeHabitHealth: () => ({
      habits:[],tiers:{thriving:0,building:0,drifting:0,'insufficient-data':0},
      bounceBack:{rate:null,recovered:0,opportunitiesWithFollowUp:0,pending:0},
      windowStart:'2026-05-17',windowEnd:'2026-06-15',habitCount:0,minimumEligible:5
    }),
    computeRhythmPatterns: () => ({
      days:Array.from({length:84},(_,index)=>{
        const date=new Date(2026,3,22+index);
        const dateKey=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
        const status=['full','partial','skipped','missed','excused','future','no-schedule'][index%7];
        return {date,dateKey,status,scheduled:1,eligible:status==='excused'||status==='no-schedule'||status==='future'?0:1,
          excused:status==='excused'?1:0,earned:status==='full'?1:status==='partial'?0.5:0,
          skipped:status==='skipped'?1:0,missed:status==='missed'?1:0,
          entries:status==='no-schedule'||status==='future'?[]:[{habitId:'h1',habitName:'Read',status,credit:status==='full'?1:0.5,timeWindow:'morning'}]};
      }),
      opportunities:[],totalScheduled:60,totalEligible:50,totalExcused:10,totalEarned:35,
      completionRate:70,habitCount:1,windowStart:'2026-04-22',windowEnd:'2026-07-14',
      minimumSampleSize:8,
      patterns:{
        minimumSampleSize:8,
        peakWeekday:{weekday:1,opportunities:12,completionRate:90},
        frictionWeekday:{weekday:5,opportunities:10,completionRate:40},
        peakWindow:{timeWindow:'morning',opportunities:15,completionRate:80},
        frictionWindow:{timeWindow:'evening',opportunities:9,completionRate:45},
        coOccurrence:{topPair:{habitAId:'h1',habitAName:'Read',habitBId:'h2',habitBName:'Journal',overlapDays:12,bothProgressDays:10,coOccurrenceRate:83},pairs:[],minimumSampleSize:8}
      }
    }),
    computeMostConsistent: fn,
    computeStreaks: () => ({current:2,best:4}),
    computeWeekReview: fn,
    computeYearActivity: fn,
    completedInMonth: fn,
    daysInMonth: () => 30,
    expectedForMonth: fn,
    filterTodayHabits: habits => habits,
    formatDate: date => date.toDateString(),
    formatForgivingUnits: String,
    formatLocalDate: date => date.toISOString().slice(0, 10),
    getTrackingProgress: fn,
    getWeekStart: fn,
    getWeekdayLabels: () => ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    isCompletedOnDate: fn,
    isRestDay: fn,
    isSameDay: fn,
    isScheduledOn: fn,
    makeAvatar: () => createNode('span'),
    openCalendar: (...args) => calls.openCalendar.push(args),
    openHabitForm: habit => calls.openHabitForm.push(habit),
    computeHabitAdjustmentSuggestions: () => [],
    toggleHabitDay: (...args) => { calls.toggleHabitDay.push(args); calls.rerenders++; return true; },
    openTrackingEntry: (...args) => calls.openTrackingEntry.push(args),
    pctFor: fn,
    renderSreReliabilityOverview: fn,
    sanitizeCategory: value => value || 'Other',
    saveStatsPreferences: fn,
    statusFor: fn
  };
  return {
    context, viewState, calls, view, nodes,
    render: () => renderStatsView(view, context)
  };
}

test('Stats view exposes a renderer and rejects missing application context', () => {
  const harness = createHarness();
  assert.equal(typeof renderStatsView, 'function');
  assert.throws(() => renderStatsView(harness.view, null),
    /application context/);
});

test('Stats view renders accessible section tabs and the empty Habits state', () => {
  const harness = createHarness('habits');
  assert.equal(harness.render(), true);
  assert.match(harness.view.textContent, /OverviewHabitsTasksTrends/);
  assert.match(harness.view.textContent, /Add a habit to see its individual progress and history/);
  assert.equal(harness.nodes.get('stats-tab-habits').getAttribute('aria-selected'), 'true');
  assert.equal(harness.nodes.get('stats-tab-overview').getAttribute('aria-selected'), 'false');
});

test('Stats Overview renders rolling consistency with separate grace and scope filters',()=>{
  const harness=createHarness('overview');
  const build={id:'h1',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0};
  harness.context.state.habits=[build];
  harness.context.computeWeekReview=()=>({totalExpected:5,totalCompleted:3,activeDays:3,habits:[]});
  harness.context.isScheduledOn=()=>true;harness.context.isRestDay=()=>false;harness.context.isCompletedOnDate=()=>true;
  const calls=[];
  harness.context.computeConsistencyPulse=habits=>{
    calls.push(habits.map(h=>h.id));
    return {current:{consistencyRate:75,earned:15,eligible:20},changePoints:5,graceBufferUsed:2,
      windowStart:'2026-05-17',windowEnd:'2026-06-15'};
  };
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/Consistency Pulse/);
  assert.match(harness.view.textContent,/75%/);
  assert.match(harness.view.textContent,/5 percentage points/);
  assert.match(harness.view.textContent,/2 grace opportunities used/);
  assert.match(harness.view.textContent,/grace.*never increases/i);
  assert.deepEqual(calls,[['h1']]);
  const core=(function find(node){if(node.tag==='button'&&node.textContent==='Core')return node;for(const child of node.children||[]){if(child&&typeof child==='object'){const hit=find(child);if(hit)return hit;}}return null;})(harness.view);
  assert.ok(core);core.click();
  assert.equal(harness.calls.rerenders,1);
});

test('Stats Overview presents a weekly progress cockpit with a useful next action',()=>{
  const harness=createHarness('overview');
  const habit={id:'h1',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0};
  harness.context.state.habits=[habit];
  harness.context.computeWeekReview=()=>({totalExpected:5,totalCompleted:3,activeDays:3,
    habits:[{id:'h1',name:'Read',completionRate:60,completed:3,expected:5,paused:false}]});
  harness.context.isScheduledOn=()=>true; harness.context.isRestDay=()=>false; harness.context.isCompletedOnDate=()=>true;
  harness.context.computeForgivingSummary=()=>({last7Days:{completionRate:60,earned:3,eligible:5,tolerated:0},
    last30Days:{completionRate:60,earned:12,eligible:20,tolerated:1,restDays:1},recovery:{lastRecovery:null,currentMissRun:0}});
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/Your week, in motion/); assert.match(harness.view.textContent,/60%/);
  assert.match(harness.view.textContent,/A win worth noticing/); assert.match(harness.view.textContent,/One small next step/);
  assert.match(harness.view.textContent,/How this is counted/);
  assert.match(harness.view.textContent,/Planned rest days are excluded/);
  assert.match(harness.view.textContent,/weekly-frequency habits use their weekly target/);
  assert.match(harness.view.textContent,/This is not a streak/);
  const metricGuides=(node,found=[])=>{
    if(!node || typeof node!=='object') return found;
    if(node.tag==='details' && node.attributes.class==='stats-metric-help') found.push(node);
    for(const child of node.children||[]) metricGuides(child,found);
    return found;
  };
  assert.equal(metricGuides(harness.view).length,3);
  const orderedClasses=[];
  const collectClasses=node=>{
    if(!node||typeof node!=='object') return;
    orderedClasses.push(String(node.attributes.class||''));
    for(const child of node.children||[]) collectClasses(child);
  };
  collectClasses(harness.view);
  const cockpitIndex=orderedClasses.indexOf('stats-progress-cockpit');
  const glanceIndex=orderedClasses.indexOf('stats-overview-supporting');
  assert.ok(cockpitIndex>=0 && glanceIndex>cockpitIndex,
    'the primary weekly cockpit should precede supporting overview metrics');
  const walk=(node,predicate)=>{if(predicate(node))return node;for(const child of node.children||[]){if(child&&typeof child==='object'){const found=walk(child,predicate);if(found)return found;}}return null;};
  const action=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Open habit');
  assert.ok(action,'weekly focus should offer a direct action'); action.click();
  assert.deepEqual(harness.calls.openCalendar,[['h1']]);
});

test('Stats Overview tab omits the Habit snapshot section', () => {
  const harness = createHarness('overview');
  harness.context.state.habits = [
    { id: 'h1', name: 'Read', category: 'Mind', goalDirection: 'build', startDate: '2026-01-01', archived: false, order: 0 }
  ];
  harness.context.computeWeekReview = () => ({
    totalExpected: 5,
    totalCompleted: 4,
    activeDays: 4,
    habits: [{ id: 'h1', completionRate: 80, completed: 4, expected: 5, paused: false }]
  });
  harness.context.isScheduledOn = () => true;
  harness.context.isRestDay = () => false;
  harness.context.isCompletedOnDate = () => true;
  harness.context.computeForgivingSummary = () => ({
    last7Days: { completionRate: 80, earned: 4, eligible: 5, tolerated: 1 },
    last30Days: { completionRate: 85, earned: 20, eligible: 24, tolerated: 2, restDays: 1 },
    recovery: { lastRecovery: null, currentMissRun: 0 }
  });
  assert.equal(harness.render(), true);
  assert.match(harness.view.textContent, /Today/);
  assert.match(harness.view.textContent, /This week/);
  assert.match(harness.view.textContent, /Consistency, not perfection/);
  assert.doesNotMatch(harness.view.textContent, /Habit snapshot|View Build habits|A quick look at this week/);
});

test('Stats Habits tab exposes search, sort, direction and category filters', () => {
  const harness = createHarness('habits');
  const habit = { id: 'h1', name: 'Read', category: 'Learning', archived: false, order: 0 };
  const breakHabit = { id: 'h2', name: 'Avoid soda', category: 'Health', goalDirection: 'break', archived: false, order: 1 };
  harness.context.state.habits = [habit,breakHabit];
  harness.context.computeWeekReview = () => ({
    habits: [
      { id: 'h1', completionRate: 80, completed: 4, expected: 5, paused: false },
      { id: 'h2', completionRate: 50, completed: 2, expected: 4, paused: false }
    ]
  });
  harness.context.getWeekStart = date => new Date(date);
  harness.context.filterTodayHabits = (items, query, category) => {
    assert.equal(category, 'all');
    const q = String(query || '').trim().toLowerCase();
    return q ? items.filter(item =>
      item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
    ) : items;
  };
  assert.equal(harness.render(), true);
  assert.ok(harness.nodes.get('stats-habit-search'));
  assert.ok(harness.nodes.get('stats-habit-sort'));
  assert.match(harness.view.textContent,/AllBuildBreakReduce/);
  assert.match(harness.view.textContent,/All categories/);
  const search = harness.nodes.get('stats-habit-search');
  search.value = 'learn';
  search.listeners.input();
  assert.match(harness.view.textContent, /1 habit/);
  search.value = 'missing';
  search.listeners.input();
  assert.match(harness.view.textContent, /No habits match your filters/);
  search.value=''; search.listeners.input();
  const sort=harness.nodes.get('stats-habit-sort');
  sort.value='name'; sort.listeners.change();
  assert.equal(harness.viewState.statsPreferences.sort,'name');
  const buttons=[];
  const walk=node=>{if(node&&typeof node==='object'){if(node.tag==='button')buttons.push(node);for(const child of node.children||[])walk(child);}};
  walk(harness.view);
  const breakFilter=buttons.find(node=>node.textContent==='Break');
  assert.ok(breakFilter); breakFilter.onclick();
  assert.equal(harness.viewState.statsHabitFilter.direction,'break');
  assert.match(harness.view.textContent,/1 habit/);
});

test('Stats Habits rows show a 12-week consistency trend separately from weekly progress',()=>{
  const harness=createHarness('habits');
  const habit={id:'h1',name:'Read',category:'Learning',goalDirection:'build',
    type:'daily',startDate:'2026-01-01',archived:false,order:0};
  harness.context.state.habits=[habit];
  harness.context.computeWeekReview=()=>({
    habits:[{id:'h1',completionRate:80,completed:4,expected:5,paused:false}]
  });
  harness.context.getWeekStart=date=>{
    const start=new Date(date);
    start.setDate(start.getDate()-((start.getDay()+6)%7));
    return start;
  };
  harness.context.isScheduledOn=()=>true;
  harness.context.isRestDay=()=>false;
  harness.context.isCompletedOnDate=()=>true;
  harness.context.filterTodayHabits=items=>items;
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/4\/5 this week/);
  assert.match(harness.view.textContent,/12-week consistency/);
  assert.match(harness.view.textContent,/100% over 12 weeks · Steady/);
  const find=(node,predicate)=>{
    if(predicate(node)) return node;
    for(const child of node.children||[]){
      if(child&&typeof child==='object'){
        const result=find(child,predicate);
        if(result) return result;
      }
    }
    return null;
  };
  const trend=find(harness.view,node=>node.attributes.class==='stats-habit-consistency');
  assert.ok(trend,'long-term consistency should have its own readable summary');
  assert.match(trend.attributes['aria-label'],/current saved schedule/);
});

test('Stats Habits does not apply the Build completion trend to Break or Reduce habits',()=>{
  const harness=createHarness('habits');
  const habits=[
    {id:'break',name:'Avoid soda',category:'Health',goalDirection:'break',archived:false,order:0},
    {id:'reduce',name:'Reduce screen time',category:'Health',goalDirection:'reduce',archived:false,order:1}
  ];
  harness.context.state.habits=habits;
  harness.context.computeWeekReview=()=>({habits:habits.map(h=>({
    id:h.id,completionRate:80,completed:4,expected:5,paused:false
  }))});
  harness.context.getWeekStart=date=>new Date(date);
  harness.context.filterTodayHabits=items=>items;
  assert.equal(harness.render(),true);
  assert.doesNotMatch(harness.view.textContent,/12-week consistency/);
});

test('Stats Tasks tab presents simple task counts without habit analytics',()=>{
  const harness=createHarness('tasks');
  harness.context.state.todos=[
    {id:'weekly',status:'active',completedCount:2},
    {id:'rent',status:'active',completedCount:0},
    {id:'electricity',status:'completed',completedCount:1},
    {id:'stopped',status:'stopped',completedCount:0}
  ];
  assert.equal(harness.render(),true);
  assert.equal(harness.nodes.get('stats-tab-tasks').getAttribute('aria-selected'),'true');
  assert.match(harness.view.textContent,/Total tasks/);
  assert.match(harness.view.textContent,/Pending/);
  assert.match(harness.view.textContent,/Completed occurrences/);
  assert.match(harness.view.textContent,/Stopped/);
  assert.match(harness.view.textContent,/Counts are task records, not individual occurrences/);
  assert.match(harness.view.textContent,/Pending includes active tasks, even when overdue/);
  assert.match(harness.view.textContent,/recurring task can contribute more than one/);
  assert.match(harness.view.textContent,/Stopped tasks are counted separately, not as pending/);
  assert.match(harness.view.textContent,/4/);
  assert.match(harness.view.textContent,/2/);
  assert.match(harness.view.textContent,/3/);
  const taskPanel=harness.view.children[harness.view.children.length-1];
  assert.equal(taskPanel.getAttribute('role'),'tabpanel');
  assert.doesNotMatch(taskPanel.textContent,/streak|trend/i);
});

test('Stats Tasks tab renders month-by-month scrollable cards with status summaries for current and previous months',()=>{
  const harness=createHarness('tasks');
  harness.context.state.todos=[
    {id:'t-curr-pending',title:'Renew passport',dueDate:'2026-06-20',recurrence:'none',status:'active',completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null},
    {id:'t-curr-overdue',title:'File receipt',dueDate:'2026-06-10',recurrence:'none',status:'active',completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null},
    {id:'t-curr-done',title:'Book dentist',dueDate:'2026-06-05',recurrence:'none',status:'completed',completedCount:1,lastCompletedDate:'2026-06-05',lastCompletedDueDate:'2026-06-05'},
    {id:'t-prev-rec',title:'Pay rent',dueDate:'2026-06-01',recurrence:'monthly',status:'active',completedCount:1,lastCompletedDate:'2026-05-02',lastCompletedDueDate:'2026-05-01'},
    {id:'t-prev-stopped',title:'Old newsletter',dueDate:'2026-05-12',recurrence:'none',status:'stopped',completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null}
  ];
  assert.equal(harness.render(),true);
  const walk=(node,predicate,results=[])=>{
    if(!node || typeof node!=='object') return results;
    if(predicate(node)) results.push(node);
    for(const child of node.children||[]) walk(child,predicate,results);
    return results;
  };
  const cards=walk(harness.view,node=>node.tag==='article'&&String(node.attributes.class||'').includes('task-month-card'));
  assert.equal(cards.length,2);
  assert.equal(cards[0].attributes['data-task-month'],'2026-06');
  assert.equal(cards[1].attributes['data-task-month'],'2026-05');
  assert.match(cards[0].textContent,/This month/);
  assert.match(cards[0].textContent,/4 tasks/);
  assert.match(cards[0].textContent,/Completed 1/);
  assert.match(cards[0].textContent,/Pending 1/);
  assert.match(cards[0].textContent,/Overdue 2/);
  assert.match(cards[0].textContent,/Renew passport/);
  assert.match(cards[0].textContent,/File receipt/);
  assert.match(cards[1].textContent,/Last month/);
  assert.match(cards[1].textContent,/2 tasks/);
  assert.match(cards[1].textContent,/Completed 1/);
  assert.match(cards[1].textContent,/Stopped 1/);
  assert.match(cards[1].textContent,/Pay rent/);
  assert.match(cards[1].textContent,/Old newsletter/);
  const taskPanel=harness.view.children[harness.view.children.length-1];
  assert.doesNotMatch(taskPanel.textContent,/streak|trend/i);
});

test('Stats tab activation updates selected state, rerenders and restores focus', () => {
  const harness = createHarness('habits');
  harness.render();
  harness.nodes.get('stats-tab-trends').click();
  assert.equal(harness.viewState.statsTab, 'trends');
  assert.equal(harness.calls.rerenders, 1);
  assert.equal(harness.nodes.get('stats-tab-trends').focused, true);
});

test('Stats tablist supports ArrowRight wraparound and Enter-equivalent activation', () => {
  const harness = createHarness('trends');
  harness.render();
  let prevented = false;
  harness.nodes.get('stats-tab-trends').listeners.keydown({
    key: 'ArrowRight',
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.equal(harness.viewState.statsTab, 'overview');
  assert.equal(harness.calls.rerenders, 1);
  assert.equal(harness.nodes.get('stats-tab-overview').focused, true);
});

test('Stats View is composed through StatsController and preserves Settings View ESM composition',()=>{
  const app=read('src/app.js');
  const entry=read('app-entry.js');
  const statsView=read('src/views/stats-view.mjs');
  const controller=read('src/controllers/stats-controller.mjs');
  assert.ok(app.includes('renderSettingsView,') && app.includes("from './views/settings-view.mjs';"));
  assert.match(app,/createSettingsController/);
  assert.ok(app.includes("import('./views/stats-view.mjs')"),
    'Stats View must be loaded only when the Stats route is opened');
  assert.match(app,/const statsViewAdapter=Object\.freeze\(/);
  assert.match(app,/statsViewModule\.renderStatsView\(\.\.\.args\)/);
  assert.match(app,/statsViewModule\.renderSreReliabilityOverview\(\.\.\.args\)/);
  assert.doesNotMatch(app,/^import .*views\/stats-view\.mjs/m,
    'Stats View must not be part of the eager application import graph');
  assert.match(app,/^import \{ createStatsController \} from '\.\/controllers\/stats-controller\.mjs';/m);
  assert.match(app,/const statsController=createStatsController\(\{/);
  assert.doesNotMatch(app,/window\.HabitSettingsView|window\.HabitStatsView/);
  assert.ok(app.includes('async function renderStats(view,generation){'));
  assert.ok(app.includes('await loadStatsViewModule();'));
  assert.ok(app.includes('return statsController.render(view);'));
  assert.doesNotMatch(entry,/stats-view\.js|stats-view\.mjs|stats-controller\.mjs/,
    'Stats modules must be reached through the app static import graph');
  assert.doesNotMatch(entry,/settings-view\.js|settings-view\.mjs/);
  assert.match(statsView,/^export function renderStatsView\(/m);
  assert.match(statsView,/^export function renderSreReliabilityOverview\(/m);
  assert.match(controller,/renderStatsView\(mount,\{/);
  assert.doesNotMatch(statsView,/window\.HabitStatsView|global\.HabitStatsView|globalThis\.HabitStatsView/);
  assert.ok(app.includes("import { SettingsModel } from './models/settings-model.mjs';"));
  assert.ok(app.includes("import { StatsModel } from './models/stats-model.mjs';"));
});

test('Stats view rejects missing model dependencies instead of using hidden globals', () => {
  const harness = createHarness();
  assert.throws(() => renderStatsView(harness.view, {
    ...harness.context,
    StatsModel:null
  }), /application context/);
});


test('Overview renders first-habit guidance when there is no activity yet', () => {
  const harness = createHarness('overview');
  assert.equal(harness.render(), true);
  assert.match(harness.view.textContent, /Your progress starts with your first habit/);
  assert.match(harness.view.textContent, /Your overview will appear here after you add a habit/);
});

test('Stats controller state owns isolated transient defaults',()=>{
  const first = createStatsControllerState();
  const second = createStatsControllerState();
  assert.equal(first.statsTab,'overview');
  assert.equal(first.heatmapState.y,0);
  assert.equal(first.heatmapState.m,0);
  assert.equal(first.weekReviewOffset,0);
  assert.equal(first.yearHeatmapOffset,0);
  first.statsTab='tasks';
  assert.equal(first.statsTab,'tasks');
  first.statsTab='trends';
  first.heatmapState={y:2026,m:5};
  first.weekReviewOffset=-2;
  first.yearHeatmapOffset=-1;
  assert.equal(second.statsTab,'overview');
  assert.equal(second.heatmapState.y,0);
  assert.equal(second.weekReviewOffset,0);
  assert.equal(second.yearHeatmapOffset,0);
});

test('Stats controller state normalizes invalid tabs, month values and future review offsets',()=>{
  const state = createStatsControllerState();
  state.statsTab='unknown';
  assert.equal(state.statsTab,'overview');
  state.statsTab='habits';
  assert.equal(state.statsTab,'habits');
  state.heatmapState={y:2026,m:12};
  assert.equal(state.heatmapState.y,2026);
  assert.equal(state.heatmapState.m,0);
  state.heatmapState={y:'2026',m:6};
  assert.equal(state.heatmapState.y,0);
  assert.equal(state.heatmapState.m,6);
  const snapshot=state.heatmapState;
  snapshot.y=2040;
  assert.equal(state.heatmapState.y,0,'Reading the month state must not leak a mutable internal reference');
  state.weekReviewOffset=-3;
  state.yearHeatmapOffset=-2;
  assert.equal(state.weekReviewOffset,-3);
  assert.equal(state.yearHeatmapOffset,-2);
  state.weekReviewOffset=1;
  state.yearHeatmapOffset=1;
  assert.equal(state.weekReviewOffset,0,'Weekly review must not navigate into a future week');
  assert.equal(state.yearHeatmapOffset,0,'Year heatmap must not navigate into a future year');
  state.weekReviewOffset=1.5;
  state.yearHeatmapOffset=NaN;
  assert.equal(state.weekReviewOffset,0);
  assert.equal(state.yearHeatmapOffset,0);
});

test('Stats controller state is imported by app.js without absorbing persisted preferences', () => {
  const app = read('src/app.js');
  const entry = read('app-entry.js');
  assert.ok(app.includes("import('./views/stats-view.mjs')"));
  assert.ok(app.includes('const statsViewAdapter=Object.freeze('));
  assert.ok(!app.includes("from './views/stats-view.mjs';"),
    'Stats View must not be part of the eager application import graph');
  assert.ok(app.includes('renderSettingsView,') && app.includes("from './views/settings-view.mjs';"));
  assert.match(app, /createSettingsController/);
  assert.doesNotMatch(app, /window\.HabitSettingsView/);
  assert.doesNotMatch(entry, /settings-view\.js|settings-view\.mjs/);
  const controller=read('src/controllers/stats-controller.mjs');
  assert.match(app,/const statsController=createStatsController\(\{/);
  assert.match(controller,/const controllerState=createStatsControllerState\(\);/);
  assert.match(controller,/let statsPreferences=settingsModel\.defaultStatsPreferences\(\)/);
  assert.doesNotMatch(app,/let statsPreferences\s*=/);
  assert.match(app,/const STATS_PREFERENCES_KEY = 'ht:stats_preferences:v1'/);
  for(const name of ['statsTab','heatmapState','categoryInsightsState','weekReviewOffset','yearHeatmapOffset']){
    assert.doesNotMatch(app,new RegExp('^let\\s+'+name+'\\b','m'),
      name+' must be owned by StatsController');
  }
});


test('Stats SLO reliability overview is rendered by Stats View with injected metrics',async()=>{
  const node=(tag,attributes={})=>({
    tag,
    attributes,
    children:[],
    appendChild(child){this.children.push(child);return child;}
  });
  const el=(tag,attributes={},...children)=>{
    const item=node(tag,attributes);
    for(const child of children){
      if(child!==undefined && child!==null) item.appendChild(child);
    }
    return item;
  };
  const textOf=item=>typeof item==='string'
    ? item
    : (item.children || []).map(textOf).join(' ');
  const mount=node('main');
  const habit={id:'h1',name:'Read',goalDirection:'build',sloTarget:80};
  const result=renderSreReliabilityOverview(mount,[habit],new Date(2026,5,15),{
    el,
    getSreReliabilityMetrics:()=>({
      direction:'build',attainment:90,sloTarget:80,eligible:7,
      errorBudgetRemaining:1,allowedFailures:2
    }),
    computeStreaks:()=>({current:3,best:5})
  });
  assert.equal(result,mount.children[0]);
  await new Promise(resolve=>setImmediate(resolve));
  const rendered=textOf(mount);
  assert.match(rendered,/Habit progress overview/);
  assert.match(rendered,/Technical definitions/);
  assert.match(rendered,/share of eligible scheduled opportunities completed/);
  assert.match(rendered,/Remaining budget is the allowance minus misses/);
  assert.match(rendered,/above 1× means the allowance has been exceeded/);
  assert.match(rendered,/SLO attainment/);
  assert.match(rendered,/Error budget/);
  assert.match(rendered,/3 current · 5 best/);
});

test('Stats Grafana SLO dashboard renders gauge, trend chart, KPI panels, multilayered cascading selects, and opens habit history',async()=>{
  const styles=read('assets/css/styles.css');
  assert.match(styles,/\.stats-progress-action\{[^}]*grid-column:2;grid-row:auto;/,
    'weekly progress actions must occupy separate auto-placed grid rows instead of overlapping');
  const makeNode=(tag,attributes={})=>{
    const node={
      tag,
      attributes:{...attributes},
      children:[],
      value:attributes.value!==undefined ? String(attributes.value) : '',
      hidden:!!attributes.hidden,
      disabled:!!attributes.disabled,
      appendChild(child){this.children.push(child);return child;},
      setAttribute(name,value){this.attributes[name]=String(value);}
    };
    return node;
  };
  const el=(tag,attributes={},...children)=>{
    const item=makeNode(tag,attributes);
    for(const child of children){
      if(child!==undefined && child!==null) item.appendChild(child);
    }
    return item;
  };
  const walk=(node,predicate,results=[])=>{
    if(!node || typeof node!=='object') return results;
    if(predicate(node)) results.push(node);
    for(const child of node.children||[]) walk(child,predicate,results);
    return results;
  };
  const textOf=item=>typeof item==='string'
    ? item
    : (item.children || []).map(textOf).join(' ');

  const mount=makeNode('main');
  const opened=[];
  const windowCalls=[];
  const goalHistoryReads=[];
  const viewState={
    sreFilters:{windowDays:7,direction:'all',category:'all',status:'all',habitId:'all'}
  };
  const habits=[
    {id:'h-build-ok',name:'Read',category:'Mind',goalDirection:'build',sloTarget:80},
    {id:'h-build-risk',name:'Stretch',category:'Health',goalDirection:'build',sloTarget:80},
    {id:'h-break',name:'No doomscroll',category:'Mind',goalDirection:'break'},
    {id:'h-reduce',name:'Coffee',category:'Health',goalDirection:'reduce',trackingType:'quantitative',unit:'cups',limitValue:2,limitPeriod:'daily'}
  ];
  const metricsById={
    'h-build-ok':{direction:'build',attainment:100,sloTarget:80,eligible:7,allowedFailures:1,missed:0,errorBudgetRemaining:1,errorBudgetUsedPercent:0},
    'h-build-risk':{direction:'build',attainment:57,sloTarget:80,eligible:7,allowedFailures:1,missed:3,errorBudgetRemaining:0,errorBudgetUsedPercent:100},
    'h-break':{direction:'break',currentStreak:12,bestRecoveryStreak:15,occurrences7d:0,occurrences30d:1},
    'h-reduce':{direction:'reduce',usage:{total:3,limit:2,remaining:0,percent:100,withinLimit:false},adherent:false}
  };
  const today=new Date(2026,5,15);
  renderSreReliabilityOverview(mount,habits,today,{
    el,
    viewState,
    getSreReliabilityMetrics:()=>{throw new Error('synchronous metrics must not be used');},
    getSreReliabilityMetricsAsync:(habit,_,opts={})=>{
      windowCalls.push({id:habit.id,windowDays:opts.windowDays});
      if(habit.goalDirection!=='build'){
        assert.ok(Array.isArray(opts.events),'scoped goal events should be reused for metrics');
      }
      return Promise.resolve(metricsById[habit.id]);
    },
    computeStreaks:habit=>habit.id==='h-build-ok'?{current:7,best:14}:{current:0,best:3},
    getHabitConsistencyTrend:habit=>({
      status:habit.id==='h-build-ok'?'ready':'insufficient-history',
      windowWeeks:12,
      sampledWeeks:habit.id==='h-build-ok'?12:1,
      totalEligible:84,
      totalCompleted:76,
      overallAttainment:90,
      trend:'improving',
      changePoints:8,
      scheduleNote:'Past weeks use the current saved schedule.' ,
      weeks:Array.from({length:12},(_,index)=>({
        startKey:'2026-03-'+String(index+1).padStart(2,'0'),
        eligible:7,completed:index<6?5:7,attainment:index<6?71:100
      }))
    }),
    isScheduledOn:()=>true,
    isRestDay:()=>false,
    isCompletedOnDate:(_habit,date)=>date.getDate()%2===0,
    getGoalEventsForHabit:()=>{throw new Error('synchronous goal history must not be used');},
    getGoalEventsForHabitAsync:habitId=>{
      goalHistoryReads.push(habitId);
      return Promise.resolve(habitId==='h-reduce'
        ? [{kind:'measurement',date:'2026-06-14',value:3,durationSeconds:null}]
        : []);
    },
    formatLocalDate:date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),
    formatDate:date=>date.getDate()+' Jun',
    openCalendar:id=>opened.push(id)
  });
  await new Promise(resolve=>setImmediate(resolve));

  const initialText=textOf(mount);
  assert.deepEqual(goalHistoryReads.sort(),['h-break','h-reduce'],
    'scoped goal history should be loaded once per non-Build habit');
  assert.match(initialText,/Goal progress\s+7d mean/);
  assert.match(initialText,/79%/);
  assert.match(initialText,/Active habits\s+4/);
  assert.match(initialText,/Habits on track\s+2 \/ 4/);
  assert.match(initialText,/Missed leeway left\s+1 \/ 2/);
  assert.match(initialText,/Pace\s+1\.5×/);
  assert.match(initialText,/Daily habit completion vs target/);
  assert.match(initialText,/On target 2/);
  assert.match(initialText,/Off track 2/);

  assert.equal(walk(mount,n=>n.attributes.class==='grafana-gauge-svg').length,1);
  assert.equal(walk(mount,n=>n.attributes.class==='grafana-trend-svg').length,1);
  const consistencyCards=walk(mount,n=>n.attributes.class==='sre-consistency-card');
  assert.equal(consistencyCards.length,2,'only Build habits should render completion consistency trends');
  assert.match(initialText,/Weekly consistency/);
  assert.match(initialText,/90% overall/);
  assert.match(initialText,/Improving · \+8 pp/);
  assert.match(initialText,/Past weeks use the current saved schedule/);
  assert.equal(walk(mount,n=>n.attributes.class==='sre-consistency-bars').length,1,
    'sparse histories should render an explanation instead of a misleading chart');
  assert.match(initialText,/Need 3 completed weeks with eligible opportunities/);

  const strips=walk(mount,node=>node.attributes.class==='sre-uptime-strip');
  assert.equal(strips.length,4);
  for(const strip of strips){
    assert.equal(strip.children.length,7);
  }
  assert.equal(strips[3].children[6].attributes['data-state'],'down');

  const getSelect=id=>walk(mount,n=>n.attributes.id===id)[0];
  const windowSel=getSelect('sre-var-window');
  const dirSel=getSelect('sre-var-direction');
  const catSel=getSelect('sre-var-category');
  const statusSel=getSelect('sre-var-status');
  const svcSel=getSelect('sre-var-service');
  const resetBtn=getSelect('sre-var-reset');
  const filterDisclosure=walk(mount,n=>n.attributes.class==='stats-metric-help grafana-filter-disclosure')[0];
  assert.ok(filterDisclosure,'The cascading filter controls should be tucked behind one Filters disclosure');
  assert.equal(textOf(filterDisclosure.children[0]),'Filters');
  assert.ok(windowSel && dirSel && catSel && statusSel && svcSel && resetBtn);
  assert.equal(resetBtn.hidden,true);

  // Layer 2 -> Layer 3/4/5 cascade: select Type = build
  dirSel.value='build';
  await dirSel.onchange({target:dirSel});
  assert.equal(resetBtn.hidden,false);
  assert.deepEqual(
    catSel.children.map(o=>o.attributes.value),
    ['all','Health','Mind']
  );
  assert.deepEqual(
    svcSel.children.map(o=>o.attributes.value),
    ['all','h-build-ok','h-build-risk']
  );
  assert.equal(walk(mount,n=>n.attributes.class==='stats-sre-row').length,2);

  // Layer 3 -> Layer 4/5 cascade: select Category = Health, then switch Type = break (resets invalid Health for break? Mind only!)
  catSel.value='Health';
  await catSel.onchange({target:catSel});
  assert.deepEqual(
    statusSel.children.map(o=>o.attributes.value),
    ['all','at-risk','breached']
  );
  assert.deepEqual(
    svcSel.children.map(o=>o.attributes.value),
    ['all','h-build-risk']
  );
  assert.equal(walk(mount,n=>n.attributes.class==='stats-sre-row').length,1);

  // Switching Type to break leaves only Mind category, so Health resets to 'all'
  dirSel.value='break';
  await dirSel.onchange({target:dirSel});
  assert.equal(catSel.value,'all');
  assert.deepEqual(catSel.children.map(o=>o.attributes.value),['all','Mind']);
  assert.deepEqual(svcSel.children.map(o=>o.attributes.value),['all','h-break']);
  assert.equal(viewState.sreFilters.direction,'break');
  assert.equal(viewState.sreFilters.category,'all');

  // Window selector recalculates 30d metrics and renders 30 uptime bars
  windowCalls.length=0;
  windowSel.value='30';
  await windowSel.onchange({target:windowSel});
  assert.ok(windowCalls.some(c=>c.windowDays===30));
  const strips30=walk(mount,node=>node.attributes.class==='sre-uptime-strip');
  assert.equal(strips30[0].children.length,30);

  // Reset restores 7d and all 4 services
  await resetBtn.onclick();
  assert.equal(viewState.sreFilters.windowDays,7);
  assert.equal(viewState.sreFilters.direction,'all');
  assert.equal(walk(mount,n=>n.attributes.class==='stats-sre-row').length,4);
  assert.equal(resetBtn.hidden,true);
  assert.deepEqual(goalHistoryReads.sort(),['h-break','h-reduce'],
    'filter changes should reuse the already-loaded scoped history');
  assert.ok(windowCalls.some(call=>call.windowDays===30));
  assert.ok(windowCalls.some(call=>call.id==='h-reduce'));

  const firstTitleBtn=walk(mount,node=>node.attributes.class==='sre-row-title-btn')[0];
  firstTitleBtn.onclick();
  assert.deepEqual(opened,['h-build-ok']);

  const intervalButtons=walk(mount,node=>String(node.attributes.class||'').includes('grafana-trend-point'));
  assert.equal(intervalButtons.length,7);
  intervalButtons[0].onclick();
  const readout=walk(mount,node=>node.attributes.class==='grafana-trend-readout')[0];
  assert.match(readout.textContent,/Jun/);
  assert.match(readout.textContent,/(at or above|below) the 80% target/);
  assert.match(textOf(mount),/Select an interval below to see its exact completion count/);

  const budgetKpi=walk(mount,node=>node.attributes.class==='sre-kpi is-interactive')[0];
  assert.ok(budgetKpi);
  await budgetKpi.onclick();
  assert.equal(viewState.sreFilters.direction,'build');
  assert.equal(walk(mount,node=>node.attributes.class==='stats-sre-row').length,2);
});

test('SLO status uses whole-opportunity error budget rather than rounded attainment',()=>{
  const status=classifySreEntry({
    direction:'build',
    attainment:67,
    sloTarget:67,
    eligible:3,
    completed:2,
    missed:1,
    allowedFailures:0,
    errorBudgetRemaining:0,
    errorBudgetUsedPercent:100
  });
  assert.equal(status.statusKey,'breached');
  assert.equal(status.statusLabel,'Off track');
});

test('Weekly review offers a deliberate habit-review action anchored to the selected week',()=>{
  const harness=createHarness('trends');
  const habit={id:'h1',name:'Read',category:'Learning',goalDirection:'build',
    trackingType:'binary',type:'daily',startDate:'2026-01-01',archived:false,paused:false};
  harness.context.state.habits=[habit];
  harness.viewState.statsPreferences.weeklyCollapsed=false;
  const cutoff=new Date(2026,5,14);
  harness.context.getWeekStart=date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7));
  harness.context.computeYearActivity=()=>({
    completionRate:0,totalDone:0,totalScheduled:0,activeDays:0,days:[]
  });
  harness.context.computeWeekReview=()=>({
    start:new Date(2026,5,8),end:new Date(2026,5,14),cutoff,isCurrentWeek:false,
    totalExpected:7,totalCompleted:4,completionRate:57,activeDays:4,
    habits:[{id:'h1',name:'Read',category:'Learning',expected:7,completed:4,completionRate:57,paused:false}]
  });
  assert.equal(harness.render(),true);
  const walk=(node,predicate,results=[])=>{
    if(!node||typeof node!=='object') return results;
    if(predicate(node)) results.push(node);
    for(const child of node.children||[]) walk(child,predicate,results);
    return results;
  };
  const action=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Review habit')[0];
  assert.ok(action,'Each weekly review row should expose a review action');
  action.onclick();
  assert.equal(harness.calls.openCalendar.length,1);
  assert.equal(harness.calls.openCalendar[0][0],'h1');
  assert.equal(harness.calls.openCalendar[0][1],cutoff);
});

test('Monthly heatmap details offer direct backfill for scheduled binary habits',()=>{
  const harness=createHarness('trends');
  const habit={id:'h1',name:'Read',category:'Learning',goalDirection:'build',
    trackingType:'binary',type:'daily',startDate:'2026-01-01',archived:false,paused:false};
  harness.context.state.habits=[habit];
  harness.viewState.statsPreferences.monthlyCollapsed=false;
  let monthlyOptions=null;
  harness.context.CalendarHistoryModel={...CalendarHistoryModel,summarizeHistoryRange:(...args)=>{
    monthlyOptions=args[5];return CalendarHistoryModel.summarizeHistoryRange(...args);
  }};
  harness.context.isScheduledOn=()=>true;
  harness.context.isRestDay=()=>false;
  harness.context.isCompletedOnDate=()=>false;
  harness.context.getWeekStart=date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7));
  harness.context.computeYearActivity=()=>({
    completionRate:0,totalDone:0,totalScheduled:0,activeDays:0,days:[]
  });
  harness.context.computeWeekReview=()=>({
    start:new Date(2026,5,15),end:new Date(2026,5,21),cutoff:new Date(2026,5,15),
    isCurrentWeek:true,totalExpected:0,totalCompleted:0,completionRate:0,activeDays:0,habits:[]
  });
  assert.equal(harness.render(),true);
  assert.deepEqual(monthlyOptions,{excludeFuture:true,levelThresholds:[1,0.66,0.33]});
  const walk=(node,predicate,results=[])=>{
    if(!node||typeof node!=='object') return results;
    if(predicate(node)) results.push(node);
    for(const child of node.children||[]) walk(child,predicate,results);
    return results;
  };
  const cell=walk(harness.view,node=>node.tag==='button'&&
    node.attributes['data-date']==='2026-06-14'&&
    String(node.attributes.class||'').includes('heatmap-day'))[0];
  assert.ok(cell,'A past date should be selectable from the heatmap');
  const nextMonth=walk(harness.view,node=>node.tag==='button'&&node.attributes['aria-label']==='Next month')[0];
  assert.ok(nextMonth);
  assert.equal(nextMonth.disabled,true,'the current month cannot advance into future browsing');
  cell.onclick();
  const action=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Backfill')[0];
  assert.ok(action,'Selected missed habit should have a direct backfill action');
  action.onclick();
  assert.equal(harness.calls.toggleHabitDay.length,1);
  assert.equal(harness.calls.toggleHabitDay[0][0],'h1');
  assert.equal(harness.context.formatLocalDate(harness.calls.toggleHabitDay[0][1]),'2026-06-14');
  assert.equal(harness.calls.rerenders,1,'the completion controller performs the single required refresh');
});



test('Weekly review exposes direct editing and data-backed changes that require an explicit editor save',()=>{
  const harness=createHarness('trends');
  const habit={id:'h1',name:'Read',category:'Learning',goalDirection:'build',
    trackingType:'binary',type:'weekdays',specificDays:[1,2,3,4,5],
    sloTarget:80,startDate:'2026-01-01',archived:false,paused:false};
  harness.context.state.habits=[habit];
  harness.viewState.statsPreferences.weeklyCollapsed=false;
  const cutoff=new Date(2026,5,14);
  harness.context.getWeekStart=date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7));
  harness.context.computeYearActivity=()=>({
    completionRate:0,totalDone:0,totalScheduled:0,activeDays:0,days:[]
  });
  harness.context.computeWeekReview=()=>({
    start:new Date(2026,5,8),end:new Date(2026,5,14),cutoff,isCurrentWeek:false,
    totalExpected:5,totalCompleted:4,completionRate:80,activeDays:4,
    habits:[{id:'h1',name:'Read',category:'Learning',expected:5,completed:4,completionRate:80,paused:false}]
  });
  const suggestion={
    habitId:'h1',kind:'schedule',title:'Try a more focused schedule',
    summary:'The previous four full weeks show a repeated weekday completion difference.',
    evidence:{windowWeeks:4},
    patch:{type:'specific_days',specificDays:[1,3,4,5]}
  };
  harness.context.computeHabitAdjustmentSuggestions=()=>[suggestion];
  assert.equal(harness.render(),true);
  const walk=(node,predicate,results=[])=>{
    if(!node||typeof node!=='object') return results;
    if(predicate(node)) results.push(node);
    for(const child of node.children||[]) walk(child,predicate,results);
    return results;
  };
  const edit=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Edit')[0];
  const review=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Review habit')[0];
  const apply=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Review change')[0];
  assert.ok(edit);
  assert.ok(review);
  assert.ok(apply);
  assert.match(harness.view.textContent,/Target completion compares completed opportunities with the target for the selected week/);
  assert.match(harness.view.textContent,/Active days are distinct days with at least one completed scheduled habit, not a streak/);
  assert.match(harness.view.textContent,/Suggestions compare the four previous full weeks and open a proposed edit; nothing changes until you save it/);
  edit.onclick();
  assert.equal(harness.calls.openHabitForm[0],habit);
  review.onclick();
  assert.equal(harness.calls.openCalendar[0][0],'h1');
  apply.onclick();
  const proposed=harness.calls.openHabitForm[1];
  assert.equal(proposed.id,'h1');
  assert.equal(proposed.type,'specific_days');
  assert.deepEqual(proposed.specificDays,[1,3,4,5]);
  assert.equal(habit.type,'weekdays','the recommendation must not mutate live application state');
  assert.deepEqual(habit.specificDays,[1,2,3,4,5]);
});


test('Stats reliability overview explains paused Build trends instead of showing a zero-rate chart',async()=>{
  const node=(tag,attributes={})=>({
    tag,attributes,children:[],
    appendChild(child){this.children.push(child);return child;}
  });
  const el=(tag,attributes={},...children)=>{
    const item=node(tag,attributes);
    for(const child of children){
      if(child!==undefined&&child!==null) item.appendChild(child);
    }
    return item;
  };
  const textOf=item=>typeof item==='string'
    ? item : (item.children||[]).map(textOf).join(' ');
  const mount=node('main');
  renderSreReliabilityOverview(mount,[{
    id:'paused',name:'Paused habit',goalDirection:'build',paused:true
  }],new Date(2026,11,27),{
    el,
    getSreReliabilityMetrics:()=>({
      direction:'build',attainment:null,sloTarget:80,eligible:0,
      errorBudgetRemaining:0,allowedFailures:0,missed:0,errorBudgetUsedPercent:0
    }),
    getHabitConsistencyTrend:()=>({status:'paused',sampledWeeks:0}),
    computeStreaks:()=>({current:0,best:0})
  });
  await new Promise(resolve=>setImmediate(resolve));
  const rendered=textOf(mount);
  assert.match(rendered,/Paused · resume this habit to collect new trend data/);
  assert.equal(rendered.includes('sre-consistency-bars'),false);
});


test('Stats Category Insights expands into per-habit progress and opens individual history',()=>{
  const harness=createHarness('trends');
  const habits=[
    {id:'read',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0},
    {id:'course',name:'Course',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:1},
    {id:'walk',name:'Walk',category:'Health',goalDirection:'build',startDate:'2026-01-01',archived:false,order:2},
    {id:'no-scroll',name:'No doomscroll',category:'Social',goalDirection:'break',startDate:'2026-01-01',archived:false,order:3},
    {id:'coffee',name:'Coffee',category:'Health',goalDirection:'reduce',startDate:'2026-01-01',archived:false,order:4}
  ];
  harness.context.state.habits=habits;
  harness.context.computeWeekReview=()=>({
    start:new Date(2026,5,8),end:new Date(2026,5,14),cutoff:new Date(2026,5,14),
    isCurrentWeek:false,totalExpected:10,totalCompleted:7,activeDays:5,
    habits:habits.map(h=>({id:h.id,name:h.name,category:h.category,completionRate:70,completed:7,expected:10,paused:false}))
  });
  harness.context.computeYearActivity=()=>({completionRate:70,totalDone:7,totalScheduled:10,activeDays:5,days:[]});
  harness.context.completedInMonth=habit=>habit.id==='read'?3:habit.id==='course'?1:2;
  harness.context.expectedForMonth=()=>4;
  harness.context.pctFor=(done,expected)=>expected?Math.round(done/expected*100):null;
  harness.context.statusFor=()=> 'good';
  harness.context.getWeekStart=date=>new Date(date);
  harness.context.isScheduledOn=()=>false;
  harness.context.isCompletedOnDate=()=>false;
  assert.equal(harness.render(),true);
  const walk=(node,predicate,results=[])=>{
    if(!node||typeof node!=='object') return results;
    if(predicate(node)) results.push(node);
    for(const child of node.children||[]) walk(child,predicate,results);
    return results;
  };
  const sectionKeys=walk(harness.view,node=>node.attributes && node.attributes['data-stats-section'])
    .map(node=>node.attributes['data-stats-section']);
  assert.deepEqual(sectionKeys,['categories','weekly','monthly','yearly'],
    'Trends sections should follow the agreed progressive-disclosure order');
  const yearlyJump=walk(harness.view,node=>node.tag==='button' &&
    node.textContent==='Yearly Activity' &&
    String(node.attributes.class||'').includes('stats-trends-jump'))[0];
  assert.ok(yearlyJump,'Each trend section should have a direct navigation control');
  yearlyJump.click();
  const yearlySection=harness.nodes.get('stats-section-yearly');
  assert.ok(yearlySection);
  assert.equal(yearlySection.children[1].hidden,false,
    'jumping to a collapsed section should reveal its content');
  assert.equal(yearlySection.children[0].getAttribute('aria-expanded'),'true');
  assert.equal(yearlySection.children[0].focused,true,
    'navigation should move keyboard focus to the section heading');
  assert.deepEqual(yearlySection.scrollOptions,{behavior:'smooth',block:'start'});
  assert.equal(harness.viewState.statsPreferences.yearlyCollapsed,false,
    'opening a section through navigation should persist its disclosure state');
  assert.equal(harness.viewState.statsPreferences.monthlyCollapsed,true,
    'navigation should leave other section preferences unchanged');
  assert.deepEqual(harness.viewState.categoryInsightsState,{y:0,m:0,direction:'build'},
    'Category Insights starts with its own month and Build-only scope, independent of Monthly Activity');

  const categoryFilter=walk(harness.view,node=>node.tag==='button'&&node.attributes&&String(node.attributes.class||'').includes('stats-category-filter'))[0];
  assert.ok(categoryFilter,'category drill-down control should be rendered');
  assert.match(categoryFilter.getAttribute('aria-label'),/^View in Habits:/,
    'accessible name must include the visible button text');
  const explore=walk(harness.view,node=>node.tag==='button'&&node.textContent==='Explore habits');
  assert.equal(explore.length,2,'Build-only Category Insights should exclude Break and Reduce habits by default');
  const categorySection=harness.nodes.get('stats-section-categories');
  const categoryContent=categorySection.children[1];
  assert.equal(categoryContent.textContent.includes('No doomscroll'),false);
  assert.equal(categoryContent.textContent.includes('Coffee'),false);
  const learningRow=explore[1];
  assert.equal(learningRow.getAttribute('aria-expanded'),'false');
  learningRow.click();
  assert.equal(learningRow.getAttribute('aria-expanded'),'true');
  assert.equal(learningRow.textContent,'Hide habits');
  const detailsId=learningRow.getAttribute('aria-controls');
  const details=harness.nodes.get(detailsId);
  assert.ok(details);
  assert.equal(details.hidden,false);
  assert.match(details.textContent,/Read/);
  assert.match(details.textContent,/Course/);
  assert.match(details.textContent,/3\/4 scheduled/);
  const openHistory=walk(details,node=>node.tag==='button'&&node.getAttribute('aria-label')==='Open history for Read')[0];
  assert.ok(openHistory);
  openHistory.click();
  assert.deepEqual(harness.calls.openCalendar,[['read']]);
  const categoryPrevious=walk(harness.view,node=>node.tag==='button'&&node.getAttribute('aria-label')==='Previous Category Insights month')[0];
  assert.ok(categoryPrevious,'Category Insights should expose its own month navigation');
  categoryPrevious.click();
  assert.deepEqual(harness.viewState.heatmapState,{y:2026,m:5},'Category month navigation must not mutate Monthly Activity state');
  assert.equal(harness.viewState.categoryInsightsState.m,4,'Category month navigation updates only Category Insights');
  const directionGroup=walk(harness.view,node=>node.attributes&&node.attributes.id==='stats-category-direction')[0];
  const allDirections=walk(directionGroup,node=>node.tag==='button'&&node.textContent==='All directions')[0];
  assert.ok(allDirections,'The direction control should expose an All directions choice');
  allDirections.click();
  assert.equal(harness.viewState.categoryInsightsState.direction,'all','The direction toggle should explicitly include all goal types when requested');
});

test('Stats Overview renders an accessible 12-week rhythm grid and evidence-backed pattern callouts',()=>{
  const harness=createHarness('overview');
  harness.context.state.habits=[{id:'h1',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0}];
  harness.context.computeWeekReview=()=>({totalExpected:5,totalCompleted:3,activeDays:3,habits:[]});
  harness.context.computeConsistencyPulse=()=>({current:{consistencyRate:70,earned:35,eligible:50},changePoints:2,graceBufferUsed:1,windowStart:'2026-05-17',windowEnd:'2026-06-15'});
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/Rhythm & Patterns/);
  assert.match(harness.view.textContent,/Strongest weekday/);
  assert.match(harness.view.textContent,/Friction time window/);
  assert.match(harness.view.textContent,/reason-aware skips remain visible/);
  const grids=[];
  const cells=[];
  const visit=node=>{
    if(!node||typeof node!=='object') return;
    if(node.attributes?.role==='grid') grids.push(node);
    if(node.attributes?.role==='gridcell') cells.push(node);
    for(const child of node.children||[]) if(typeof child==='object') visit(child);
  };
  visit(harness.view);
  assert.equal(grids.length,1);
  assert.equal(grids[0].getAttribute('aria-rowcount'),'7');
  assert.equal(grids[0].getAttribute('aria-colcount'),'12');
  assert.equal(cells.length,84);
  const rows=[];
  const visitRows=node=>{if(!node||typeof node!=='object')return;if(node.attributes?.role==='row')rows.push(node);for(const child of node.children||[])if(typeof child==='object')visitRows(child);};
  visitRows(harness.view);
  assert.equal(rows.length,7);
  assert.equal(cells[0].getAttribute('tabindex'),'0');
  assert.equal(cells[1].getAttribute('tabindex'),'-1');
  assert.ok(cells.some(cell=>cell.getAttribute('data-status')==='excused'));
  assert.ok(cells.some(cell=>cell.getAttribute('data-status')==='no-schedule'));
  let prevented=false;
  cells[0].onkeydown({key:'ArrowRight',preventDefault(){prevented=true;}});
  assert.equal(prevented,true);
  assert.equal(cells[1].getAttribute('tabindex'),'0');
  assert.equal(cells[1].focused,true);
  cells[0].click();
  assert.match(harness.view.textContent,/Read/);
  const history=(function find(node){if(node.tag==='button'&&node.textContent==='History')return node;for(const child of node.children||[]){if(child&&typeof child==='object'){const hit=find(child);if(hit)return hit;}}return null;})(harness.view);
  assert.ok(history);history.click();
  assert.deepEqual(harness.calls.openCalendar,[['h1']]);
});

test('Stats Overview renders habit health tiers, bounce-back denominator and history drill-down',()=>{
  const harness=createHarness('overview');
  const habits=[
    {id:'h1',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0},
    {id:'h2',name:'Walk',category:'Fitness',goalDirection:'build',startDate:'2026-01-01',archived:false,order:1},
    {id:'h3',name:'Journal',category:'Personal',goalDirection:'build',startDate:'2026-01-01',archived:false,order:2},
    {id:'h4',name:'Stretch',category:'Health',goalDirection:'build',startDate:'2026-01-01',archived:false,order:3}
  ];
  harness.context.state.habits=habits;
  harness.context.computeWeekReview=()=>({totalExpected:5,totalCompleted:3,activeDays:3,habits:[]});
  harness.context.computeConsistencyPulse=()=>({current:{consistencyRate:70,earned:35,eligible:50},changePoints:2,graceBufferUsed:1,windowStart:'2026-05-17',windowEnd:'2026-06-15'});
  const scopedCalls=[];
  harness.context.computeHabitHealth=scope=>{
    scopedCalls.push(scope.map(h=>h.id));
    const tiers=['thriving','building','drifting','insufficient-data'];
    return {
      habits:habits.map((habit,index)=>({
        habitId:habit.id,name:habit.name,category:habit.category,
        health:{tier:tiers[index],consistencyRate:index===3?null:90-index*20,earned:9,eligible:10,minimumEligible:5},
        bounceBack:{rate:50,recovered:2,opportunitiesWithFollowUp:4,pending:1},
        action:['Keep the current rhythm','Protect the next scheduled opportunity','Consider a smaller goal or a different cue or time','Keep recording to build a useful baseline'][index]
      })),
      tiers:{thriving:1,building:1,drifting:1,'insufficient-data':1},
      bounceBack:{rate:50,recovered:2,opportunitiesWithFollowUp:4,pending:1},
      windowStart:'2026-05-17',windowEnd:'2026-06-15',habitCount:4,minimumEligible:5
    };
  };
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/Habit Health & Recovery/);
  assert.match(harness.view.textContent,/Insufficient data/);
  assert.match(harness.view.textContent,/50% · 2\/4 missed opportunities recovered/);
  assert.match(harness.view.textContent,/1 recent miss still awaiting a next eligible opportunity/);
  assert.match(harness.view.textContent,/Consider a smaller goal/);
  assert.deepEqual(scopedCalls,[['h1','h2','h3','h4']]);
  const history=(function find(node){if(node.tag==='button'&&node.textContent==='View history')return node;for(const child of node.children||[]){if(child&&typeof child==='object'){const hit=find(child);if(hit)return hit;}}return null;})(harness.view);
  assert.ok(history);history.click();
  assert.deepEqual(harness.calls.openCalendar,[['h1']]);
});

test('Personal Insights surfaces at most two evidence-backed observations and labels association as non-causal',()=>{
  const harness=createHarness('overview');
  harness.context.state.habits=[{id:'h1',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0}];
  harness.context.computeWeekReview=()=>({totalExpected:5,totalCompleted:3,activeDays:3,habits:[]});
  harness.context.computeConsistencyPulse=()=>({current:{consistencyRate:70,earned:35,eligible:50},changePoints:2,graceBufferUsed:1,windowStart:'2026-05-17',windowEnd:'2026-06-15'});
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/Personal Insights/);
  assert.match(harness.view.textContent,/Read and Journal both showed progress on 10 of 12 overlapping eligible scheduled days/);
  assert.match(harness.view.textContent,/observed association, not evidence that one habit causes the other/);
  const insightItems=[];
  const visit=node=>{if(!node||typeof node!=='object')return;if(node.attributes?.class==='personal-insight-item')insightItems.push(node);for(const child of node.children||[])if(typeof child==='object')visit(child);};
  visit(harness.view);
  assert.equal(insightItems.length,2);
});

test('Personal Insights suppresses weak weekday, time-window and co-occurrence samples',()=>{
  const harness=createHarness('overview');
  harness.context.state.habits=[{id:'h1',name:'Read',category:'Learning',goalDirection:'build',startDate:'2026-01-01',archived:false,order:0}];
  harness.context.computeWeekReview=()=>({totalExpected:5,totalCompleted:3,activeDays:3,habits:[]});
  harness.context.computeConsistencyPulse=()=>({current:{consistencyRate:70,earned:35,eligible:50},changePoints:2,graceBufferUsed:1,windowStart:'2026-05-17',windowEnd:'2026-06-15'});
  harness.context.computeRhythmPatterns=()=>({
    days:[],opportunities:[],totalScheduled:0,totalEligible:0,totalExcused:0,totalEarned:0,
    completionRate:null,habitCount:1,windowStart:'2026-04-22',windowEnd:'2026-07-14',
    patterns:{minimumSampleSize:8,peakWeekday:null,frictionWeekday:null,peakWindow:null,frictionWindow:null,coOccurrence:{topPair:null}}
  });
  assert.equal(harness.render(),true);
  assert.match(harness.view.textContent,/No personal pattern meets the minimum sample yet/);
  assert.doesNotMatch(harness.view.textContent,/Shared progress pattern/);
});
