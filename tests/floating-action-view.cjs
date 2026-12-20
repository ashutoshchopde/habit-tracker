'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');

let renderFloatingActionView;
const moduleReady = import('../src/views/floating-action-view.mjs').then(module => {
  ({ renderFloatingActionView } = module);
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

function createNode(tag,attributes = {},...children){
  const node = {
    tag,
    attributes:{...attributes},
    children:[],
    listeners:Object.create(null),
    classList:{
      values:new Set(String(attributes.class || '').split(/\s+/).filter(Boolean)),
      add(name){ this.values.add(name); },
      contains(name){ return this.values.has(name); }
    },
    addEventListener(name,callback){ this.listeners[name] = callback; },
    appendChild(child){ this.children.push(child); return child; },
    setAttribute(name,value){ this.attributes[name] = String(value); },
    getAttribute(name){ return this.attributes[name] ?? null; },
    get textContent(){ return this.children.map(child => child?.textContent || '').join(''); }
  };
  for(const [name,value] of Object.entries(attributes)) node[name] = value;
  for(const child of children) node.appendChild(child);
  return node;
}

function createHarness(){
  const host=createNode('div');
  const calls=[];
  const plusIcon=createNode('svg');
  const context={
    el:createNode,
    icon:name=>{
      assert.equal(name,'plus');
      return plusIcon;
    },
    label:'Add habit',
    id:'floating-add-habit',
    action:'habit',
    onClick:()=>calls.push('add-habit')
  };
  return {render:renderFloatingActionView,host,calls,plusIcon,context};
}

test('floating action renderer validates its host and explicit dependencies',()=>{
  const h=createHarness();
  assert.equal(typeof h.render,'function');
  assert.throws(()=>h.render(null,h.context),/host element/);
  assert.throws(()=>h.render(h.host,null),/context/);
  assert.throws(()=>h.render(h.host,{...h.context,el:null}),/element factory/);
  assert.throws(()=>h.render(h.host,{...h.context,icon:null}),/icon factory/);
  assert.throws(()=>h.render(h.host,{...h.context,onClick:null}),/click callback/);
  assert.equal(h.host.children.length,0);
});

test('floating action renders an accessible circular button and delegates one activation',()=>{
  const h=createHarness();
  const button=h.render(h.host,h.context);

  assert.equal(h.host.children.length,1);
  assert.equal(button.tag,'button');
  assert.equal(button.id,'floating-add-habit');
  assert.equal(button.getAttribute('type'),'button');
  assert.equal(button.getAttribute('aria-label'),'Add habit');
  assert.equal(button.getAttribute('title'),'Add habit');
  assert.equal(button.getAttribute('data-floating-action'),'habit');
  assert.equal(button.classList.contains('floating-action'),true);
  assert.equal(button.children.length,1);
  assert.equal(button.children[0],h.plusIcon);

  button.listeners.click();
  assert.deepEqual(h.calls,['add-habit']);
});

test('renderer does not mutate the host or register duplicate actions on its own',()=>{
  const h=createHarness();
  const first=h.render(h.host,h.context);
  const second=h.render(h.host,{...h.context,id:'floating-add-task',label:'Add task',action:'todo'});

  assert.equal(h.host.children.length,2);
  assert.equal(first.getAttribute('aria-label'),'Add habit');
  assert.equal(second.getAttribute('aria-label'),'Add task');
  assert.deepEqual(h.calls,[]);
});

test('app places accessible add actions after Today and To-Do lists instead of using a fixed overlay', () => {
  const html = read('index.html');
  const app = read('src/app.js');
  const todayController = read('src/controllers/today-controller.mjs');
  const entry = read('app-entry.js');
  const moduleSource = read('src/views/floating-action-view.mjs');
  const todoView = read('src/views/todo-view.mjs');
  const css = read('assets/css/styles.css');
  assert.match(app, /^import \{ renderFloatingActionView \} from '\.\/views\/floating-action-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitFloatingActionView/);
  assert.match(app, /function createInlineAddAction\(action\)/);
  assert.match(app, /renderAddAction:\(\)=>createInlineAddAction\('todo'\)/);
  assert.equal((todayController.match(/container\.appendChild\(createInlineAddAction\('habit'\)\)/g) || []).length, 2,
    'TodayController appends the Add Habit action after empty and populated Today content');
  assert.match(todoView, /const addAction=context\.renderAddAction\(\);\s*root\.appendChild\(addAction\);/);
  assert.doesNotMatch(app, /syncFloatingAction/);
  assert.doesNotMatch(html, /id="floating-action-slot"/);
  assert.doesNotMatch(html, /id="btnAdd"/);
  assert.doesNotMatch(app, /getElementById\('btnAdd'\)/);
  assert.doesNotMatch(entry, /floating-action-view\.js|floating-action-view\.mjs/);
  assert.match(css, /\.inline-add-action-slot\s*\{/);
  const buttonRules = css.match(/\.floating-action\s*\{([^}]*)\}/);
  assert.ok(buttonRules);
  assert.doesNotMatch(buttonRules[1], /position\s*:\s*fixed/);
  assert.match(moduleSource, /^export function renderFloatingActionView\(/m);
  assert.doesNotMatch(moduleSource, /window\.HabitFloatingActionView|globalThis\.HabitFloatingActionView/);
});
