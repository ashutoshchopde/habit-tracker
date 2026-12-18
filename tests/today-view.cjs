'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function createNode(tag,attributes = {},...children){
  const node = {
    tag,
    attributes:{...attributes},
    children:[],
    appendChild(child){ this.children.push(child); return child; },
    getAttribute(name){ return this.attributes[name] ?? null; },
    get textContent(){
      return this.children.map(child =>
        typeof child === 'string' ? child : child?.textContent || ''
      ).join('');
    }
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
  const window = {};
  vm.runInNewContext(read('today-view.js'),{window});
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
  return {view:window.HabitTodayView,context,calls};
}

test('Today view exposes a narrow presentation API and validates injected dependencies',()=>{
  const {view,context} = createHarness();
  assert.equal(typeof view.renderHeader,'function');
  assert.equal(typeof view.renderProgress,'function');
  assert.throws(() => view.renderHeader(new Date(),null),/application context/);
  assert.throws(() => view.renderHeader(new Date(),{...context,el:null}),/requires el/);
  assert.throws(() => view.renderProgress([],new Date(),{el:createNode}),/requires summarizeProgress/);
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

test('Today view module is loaded before app.js and app delegates overview rendering',()=>{
  const html = read('index.html');
  const app = read('app.js');
  const modelScript = html.indexOf('<script src="./today-model.js"></script>');
  const viewScript = html.indexOf('<script src="./today-view.js"></script>');
  const appScript = html.indexOf('<script src="./app.js"></script>');
  assert.ok(modelScript >= 0 && viewScript > modelScript && appScript > viewScript,
    'Today view must load after its model and before the application bootstrap');
  assert.match(app,/window\.HabitTodayView\.renderHeader\(viewDate,/);
  assert.match(app,/window\.HabitTodayView\.renderProgress\(active,viewDate,/);
});
