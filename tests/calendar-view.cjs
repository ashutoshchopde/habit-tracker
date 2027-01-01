'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
let CalendarHistoryModel;
let openCalendarView;
const modelReady = Promise.all([
  import('../src/models/calendar-history-model.mjs'),
  import('../src/views/calendar-view.mjs')
]).then(([modelModule,viewModule]) => {
  CalendarHistoryModel = modelModule.CalendarHistoryModel;
  openCalendarView = viewModule.openCalendarView;
});
const test = (name, callback) => nodeTest(name, async () => {
  await modelReady;
  return callback();
});
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function createNode(tag, attributes = {}, ...children) {
  const node = {
    tag,
    attributes: { ...attributes },
    children: [],
    listeners: Object.create(null),
    style: {},
    classNames: new Set(String(attributes.class || '').split(/\s+/).filter(Boolean)),
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    addEventListener(name, callback) {
      this.listeners[name] = callback;
    },
    get textContent() {
      return this.children.map(child =>
        typeof child === 'string' ? child : child?.textContent || ''
      ).join('');
    },
    set textContent(value) {
      this.children = [String(value ?? '')];
    },
    get innerHTML() {
      return '';
    },
    set innerHTML(value) {
      if (value === '') this.children = [];
    },
    classList: {
      add(...names) {
        for (const name of names) node.classNames.add(name);
        node.attributes.class = [...node.classNames].join(' ');
      },
      contains(name) {
        return node.classNames.has(name);
      }
    }
  };
  for (const [name, value] of Object.entries(attributes)) {
    if (name === 'class') node.className = value;
    else if (name === 'style') node.inlineStyle = value;
    else if (name === 'onclick') node.onclick = value;
    else node[name] = value;
  }
  for (const child of children) node.appendChild(child);
  return node;
}

function findAll(node, predicate, results = []) {
  if (predicate(node)) results.push(node);
  for (const child of node.children || []) {
    if (child && typeof child === 'object') findAll(child, predicate, results);
  }
  return results;
}

function findButton(rootNode, label) {
  return findAll(rootNode, node => node.tag === 'button' && node.textContent === label)[0];
}

function localDateKey(date) {
  return date.getFullYear() + '-' +
    String(date.getMonth() + 1).padStart(2, '0') + '-' +
    String(date.getDate()).padStart(2, '0');
}

function createHarness(options = {}) {


  const modalContent = createNode('div');
  const activeElement = createNode('button', { id: 'previous-focus' });
  const tabsButton = createNode('button', { 'aria-current': 'page' });
  const addButton = createNode('button', { id: 'btnAdd' });
  const document = {
    activeElement,
    getElementById(id) {
      if (id === 'modal-content') return modalContent;
      if (id === 'btnAdd') return addButton;
      return null;
    },
    createTextNode(value) {
      return String(value);
    },
    querySelector(selector) {
      if (selector === '#tabs .tab[aria-current="page"]') return tabsButton;
      return null;
    }
  };

  const habit = {
    id: 'habit-1',
    name: 'Morning walk',
    goalDirection: options.goalDirection || 'build',
    trackingType: options.trackingType || 'binary',
    color: '#A8C9B8',
    icon: '🚶',
    unit: 'steps'
  };
  const state = {
    habits: options.habits || [habit],
    weekStart: 1
  };
  const calls = {
    focus: [],
    modal: [],
    toasts: [],
    storageWrites: [],
    storageRemoves: [],
    toggles: [],
    activityWrites: [],
    activityRemoves: [],
    renders: 0,
    haptics: []
  };
  const records = options.records || new Map();
  const storage = new Map();
  const today = new Date(2026, 5, 15, 12, 0, 0);
  const context = {
    state,
    document,
    setFocusRestore: element => calls.focus.push(element),
    todayDate: () => new Date(today),
    computeStreaks: () => ({ current: 3, best: 7 }),
    el: createNode,
    hideModal: () => calls.modal.push('hide'),
    makeAvatar: () => createNode('span', {}, 'M'),
    openHabitForm: selected => calls.modal.push(['edit', selected.id]),
    logReduceMeasurement: async () => false,
    logBreakOccurrence: async () => { calls.breakOccurrences = (calls.breakOccurrences || 0) + 1; return true; },
    getReduceUsage: () => ({
      total: 2, limit: 5, withinLimit: true, remaining: 3, percent: 40
    }),
    goalStore: {
      listForHabit: () => options.goalEvents || [],
      listForHabitAsync: options.asyncGoalEvents
        ? async habitId => {
          calls.asyncGoalReads = (calls.asyncGoalReads || []).concat(habitId);
          return options.asyncGoalEvents;
        }
        : undefined
    },
    formatLocalDate: localDateKey,
    showAppConfirm: async () => false,
    showToast: message => calls.toasts.push(message),
    exportICS: () => calls.modal.push('exportICS'),
    openStreakCardModal: () => calls.modal.push('streak'),
    icon: name => createNode('span', { 'data-icon': name }),
    CalendarHistoryModel,
    getWeekdayLabels: () => ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    formatDate: (date, display = {}) => display.month === 'long'
      ? (date.getMonth() === 4 ? 'May 2026' :
        date.getMonth() === 5 ? 'June 2026' : 'Month ' + (date.getMonth() + 1) + ' ' + date.getFullYear())
      : new Intl.DateTimeFormat('en-US', display).format(date),
    getActivityRecordForDate: (_habit, date) => {
      if(options.throwOnSyncActivityReads) throw new Error('synchronous activity lookup must not be used');
      return records.get(localDateKey(date)) || null;
    },
    getTrackingProgress: () => null,
    formatTrackingAmount: amount => String(amount),
    isCompletedOnDate: () => false,
    isSameDay: (left, right) => left.getFullYear() === right.getFullYear() &&
      left.getMonth() === right.getMonth() && left.getDate() === right.getDate(),
    isScheduledOn: () => true,
    isHabitOnVacation: options.isHabitOnVacation,
    HabitStorage: {
      getItem: key => storage.get(key) || null,
      getItemAsync: options.asyncMonthHistory
        ?async key=>{calls.asyncExactReads=(calls.asyncExactReads||[]).concat(key);return storage.get(key)??null;}
        :undefined,
      getItemsByPrefixAsync: options.asyncMonthHistory
        ?async prefix=>{
          calls.asyncPrefixReads=(calls.asyncPrefixReads||[]).concat(prefix);
          return new Map([...storage.entries()].filter(([key])=>key.startsWith(prefix)));
        }
        :undefined,
      setItem: (key, value) => {
        calls.storageWrites.push([key, value]);
        storage.set(key, value);
      },
      removeItem: key => {
        calls.storageRemoves.push(key);
        storage.delete(key);
      }
    },
    maxNoteLength: 2000,
    noteKey: (habitId, date) => 'ht:n:' + habitId + ':' + date,
    toggleDay: (habitId, date) => calls.toggles.push([habitId, localDateKey(date)]),
    openTrackingEntry: (habitId, date) => calls.modal.push(['tracking', habitId, localDateKey(date)]),
    activityStore: {
      listForMonthAsync: options.asyncMonthHistory
        ?async (habitId,yearMonth)=>{
          calls.asyncMonthReads=(calls.asyncMonthReads||[]).concat([[habitId,yearMonth]]);
          return [...records.entries()]
            .filter(([date])=>date.startsWith(yearMonth))
            .map(([date,record])=>({habitId,date,...record}));
        }
        :undefined,
      set: value => calls.activityWrites.push(value),
      remove: (habitId, date) => calls.activityRemoves.push([habitId, date])
    },
    activitySchemaVersion: 1,
    haptic: value => calls.haptics.push(value),
    render: () => { calls.renders++; },
    showModal: selector => calls.modal.push(['show', selector || null])
  };

  return {
    context,
    calls,
    document,
    modalContent,
    habit,
    storage,
    open: (habitId = habit.id, initialDate) => openCalendarView(habitId, context, initialDate)
  };
}

test('Calendar view exports an explicit renderer and rejects a missing context', () => {
  assert.equal(typeof openCalendarView, 'function');
  assert.throws(() => openCalendarView('habit-1', null),
    /application context/);
});

test('Calendar opens on the historical date supplied by weekly review',()=>{
  const harness=createHarness();
  const selectedDate=new Date(2026,4,13);
  assert.equal(harness.open('habit-1',selectedDate),true);
  assert.ok(harness.modalContent.textContent.includes('May 2026'));
  assert.ok(harness.modalContent.textContent.includes('May 13, 2026'));
  const selectedCell=findAll(harness.modalContent,node=>
    node.tag==='button' && node.textContent==='13' &&
    String(node.attributes.class||'').split(' ').includes('sel')
  )[0];
  assert.ok(selectedCell,'The requested historical date should be selected in the calendar');
  assert.ok(String(selectedCell.attributes.class||'').split(' ').includes('sel'));
  assert.equal(selectedDate.getDate(),13,'the caller-owned date must not be mutated');
});

test('opening a missing habit is a no-op and does not show the modal', () => {
  const harness = createHarness();
  assert.equal(harness.open('not-present'), false);
  assert.equal(harness.calls.modal.length, 0);
  assert.equal(harness.calls.focus.length, 1);
});

test('Calendar loads only the visible month activity, legacy mask and notes asynchronously',async()=>{
  const records=new Map([['2026-06-15',{
    schemaVersion:1,status:'skipped',source:'app',value:null,durationSeconds:null,
    completedAt:null,createdAt:'2026-06-15T08:00:00.000Z',
    updatedAt:'2026-06-15T08:00:00.000Z',reason:'Rest day'
  }]]);
  const harness=createHarness({
    records,
    asyncMonthHistory:true,
    throwOnSyncActivityReads:true
  });
  harness.storage.set('ht:d:habit-1:2026-06',((1<<14)>>>0).toString(36));
  harness.storage.set('ht:n:habit-1:2026-06-15','A month-scoped async note');
  assert.equal(harness.open(),true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(harness.calls.asyncMonthReads,[['habit-1','2026-06']]);
  assert.deepEqual(harness.calls.asyncExactReads,['ht:d:habit-1:2026-06']);
  assert.deepEqual(harness.calls.asyncPrefixReads,['ht:n:habit-1:2026-06-']);
  const textarea=findAll(harness.modalContent,node=>node.tag==='textarea')[0];
  assert.equal(textarea.value,'A month-scoped async note');
  const restCell=findAll(harness.modalContent,node=>
    node.tag==='button'&&node.textContent==='15'&&
    String(node.attributes.class||'').split(/\\s+/).includes('day')
  )[0];
  assert.ok(restCell,'the calendar should render the month-scoped activity result');
  const classes=String(restCell.attributes.class||'').split(/\\s+/);
  assert.ok(classes.includes('rest-day'),'the month-scoped skipped record should be treated as a rest day');
  assert.equal(classes.includes('done'),false,
    'an explicit rest record must override a legacy completion bit');
});

test('Calendar view renders the month grid, streak summary and bounded daily note', () => {
  const harness = createHarness();
  assert.equal(harness.open(), true);
  assert.equal(harness.calls.modal.length, 1);
  assert.equal(harness.calls.modal[0][0], 'show');

  const text = harness.modalContent.textContent;
  assert.match(text, /Morning walk/);
  assert.match(text, /Current streak:/);
  assert.match(text, /Longest streak/);
  assert.match(text, /Daily Note/);
  assert.match(text, /June 2026/);

  const days = findAll(harness.modalContent, node =>
    node.tag === 'button' && String(node.attributes.class || '').split(/\s+/).includes('day')
  );
  assert.equal(days.length, 30, 'June 2026 should render all thirty date cells');
  const textarea = findAll(harness.modalContent, node => node.tag === 'textarea')[0];
  assert.ok(textarea, 'Daily note editor should be present');
  assert.equal(textarea.attributes.maxlength, '2000');
});

test('Daily note save rejects over-limit values and saves trimmed content within the limit', () => {
  const harness = createHarness();
  harness.open();

  const textarea = findAll(harness.modalContent, node => node.tag === 'textarea')[0];
  const save = findButton(harness.modalContent, 'Save Note');
  textarea.value = 'x'.repeat(2001);
  save.onclick();
  assert.equal(harness.calls.storageWrites.length, 0);
  assert.equal(harness.calls.storageRemoves.length, 0);
  assert.match(harness.calls.toasts.at(-1), /characters/);

  textarea.value = '  meaningful reflection  ';
  save.onclick();
  const expectedKey = 'ht:n:habit-1:2026-06-15';
  assert.deepEqual(harness.calls.storageWrites.at(-1), [expectedKey, 'meaningful reflection']);
  assert.equal(harness.storage.get(expectedKey), 'meaningful reflection');
});

test('Month navigation redraws the previous month without changing the habit', () => {
  const harness = createHarness();
  harness.open();

  const previous = findAll(harness.modalContent, node =>
    node.tag === 'button' && node.attributes['aria-label'] === 'Previous month'
  )[0];
  assert.ok(previous);
  previous.onclick();

  assert.match(harness.modalContent.textContent, /May 2026/);
  assert.equal(harness.habit.name, 'Morning walk');
  assert.equal(harness.calls.modal.length, 1,
    'Month navigation should redraw inside the existing modal');
});

test('Selecting a scheduled build-habit date delegates completion to the controller', () => {
  const harness = createHarness();
  harness.open();

  const todayCell = findAll(harness.modalContent, node =>
    node.tag === 'button' &&
    String(node.attributes.class || '').split(/\s+/).includes('day') &&
    String(node.attributes.class || '').split(/\s+/).includes('today')
  )[0];
  assert.ok(todayCell, 'Today should appear as an accessible calendar day');
  todayCell.onclick();
  assert.deepEqual(harness.calls.toggles, [['habit-1', '2026-06-15']]);
});

test('Rest skip reason records a planned rest event through the unified selector', () => {
  const records = new Map([['2026-06-15', null]]);
  const harness = createHarness({ records });
  harness.open();
  const selector = findAll(harness.modalContent, node =>
    node.tag === 'select' && node.attributes['aria-label'] === 'Skip reason'
  )[0];
  assert.ok(selector);
  selector.value = 'Rest';
  findButton(harness.modalContent, 'Save skip').onclick();

  assert.equal(harness.calls.activityWrites.length, 1);
  assert.equal(harness.calls.activityWrites[0].habitId, 'habit-1');
  assert.equal(harness.calls.activityWrites[0].status, 'skipped');
  assert.equal(harness.calls.activityWrites[0].reason, 'Rest');
  assert.equal(harness.calls.renders, 1);
  assert.equal(harness.calls.haptics[0], 8);
});

test('Calendar view records quick skip reasons and can undo an existing tagged skip', () => {
  const harness = createHarness({ records:new Map([['2026-06-15', null]]) });
  harness.open();
  const selector = findAll(harness.modalContent, node =>
    node.tag === 'select' && node.attributes['aria-label'] === 'Skip reason'
  )[0];
  assert.ok(selector, 'A bounded skip-reason selector should be available');
  selector.value = 'Busy';
  findButton(harness.modalContent, 'Save skip').onclick();
  assert.equal(harness.calls.activityWrites.at(-1).status, 'skipped');
  assert.equal(harness.calls.activityWrites.at(-1).reason, 'Busy');

  const tagged = createHarness({ records:new Map([['2026-06-15', {
    status:'skipped',reason:'Sick'
  }]]) });
  tagged.open();
  assert.ok(findButton(tagged.modalContent, 'Undo skip'));
  findButton(tagged.modalContent, 'Undo skip').onclick();
  assert.deepEqual(tagged.calls.activityRemoves, [['habit-1','2026-06-15']]);
});

test('Skip selector does not overwrite an existing non-skip activity record',()=>{
  const records=new Map([['2026-06-15',{status:'partial',value:2}]]);
  const harness=createHarness({records});
  harness.open();
  assert.equal(findAll(harness.modalContent,node=>
    node.tag==='select' && node.attributes['aria-label']==='Skip reason'
  ).length,0);
  assert.equal(findButton(harness.modalContent,'Mark as rest day'),undefined);
  assert.equal(harness.calls.activityWrites.length,0);
});

test('Measured and break-habit calendars do not render binary streak controls', () => {
  const reduce = createHarness({ goalDirection: 'reduce', trackingType: 'quantitative' });
  reduce.open();
  assert.doesNotMatch(reduce.modalContent.textContent, /Current streak:/);
  assert.ok(reduce.modalContent.textContent.includes('Log usage'));

  const breaking = createHarness({ goalDirection: 'break' });
  breaking.open();
  assert.doesNotMatch(breaking.modalContent.textContent, /Current streak:/);
  assert.ok(breaking.modalContent.textContent.includes('Recent occurrence history'));
});

test('Break-habit calendar prefers scoped async history and renders the returned events', async () => {
  const events = [{
    id: 'async-occurrence',
    habitId: 'habit-1',
    kind: 'occurrence',
    date: '2026-06-12',
    trigger: 'Stress'
  }];
  const harness = createHarness({ goalDirection: 'break', asyncGoalEvents: events });
  harness.context.goalStore.listForHabit = () => {
    throw new Error('Synchronous full-history read must not be used');
  };
  assert.equal(harness.open(), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(harness.calls.asyncGoalReads, ['habit-1']);
  assert.match(harness.modalContent.textContent, /2026-06-12 · Stress/);
  assert.match(harness.modalContent.textContent, /Last occurrence: 2026-06-12/);
});

test('Calendar View is a named ESM dependency and removes the legacy global', () => {
  const appEntry = read('app-entry.js');
  const app = read('src/app.js');
  const detailController = read('src/controllers/habit-detail-controller.mjs');
  const source = read('src/views/calendar-view.mjs');
  assert.match(app,/^import \{ openCalendarView \} from '\.\/views\/calendar-view\.mjs';/m);
  assert.match(app,/calendarView:Object\.freeze\(\{\s*open:openCalendarView\s*\}\)/);
  assert.doesNotMatch(app,/window\.HabitCalendarView/);
  assert.match(source,/^export function openCalendarView\(/m);
  assert.doesNotMatch(source,/window\.HabitCalendarView|globalThis\.HabitCalendarView/);
  assert.doesNotMatch(appEntry,/calendar-view\.js|calendar-view\.mjs/);
  assert.ok(app.includes("import { CalendarHistoryModel } from './models/calendar-history-model.mjs';"),
    'CalendarHistoryModel must remain a direct ESM dependency of app.js');
  assert.doesNotMatch(app,/window\.CalendarHistoryModel/);
  assert.doesNotMatch(app,/function openCalendar\(habitId\)/);
  assert.match(app,/^import \{ createHabitDetailController \} from '\.\/controllers\/habit-detail-controller\.mjs';/m);
  assert.match(app,/const habitDetailController = createHabitDetailController\(\{/);
  assert.match(app,/openCalendar:habitDetailController\.openCalendar/);
  assert.match(detailController,/^export function createHabitDetailController\(/m);
  assert.doesNotMatch(detailController,/window\.HabitDetailController|globalThis\.HabitDetailController/);
  assert.match(detailController,/return calendarView\.open\(habitId,getCalendarContext\(\),initialDate\)/);
});

test('Break-habit calendar delegates occurrence logging to the application controller', async () => {
  const harness = createHarness({ goalDirection: 'break' });
  harness.open();
  const logOccurrence = findButton(harness.modalContent, '＋ Log occurrence');
  assert.ok(logOccurrence);
  await logOccurrence.onclick();
  assert.equal(harness.calls.breakOccurrences, 1);
});

test('Calendar view marks vacation dates as rest days and explains frozen streak state', () => {
  const harness = createHarness({
    isHabitOnVacation: (_habit, date) => localDateKey(date) === '2026-06-15'
  });
  harness.open();
  assert.ok(harness.modalContent.textContent.includes('Vacation day — streak frozen on this date.'));
  assert.equal(findButton(harness.modalContent, 'Mark as rest day'), undefined);
});

