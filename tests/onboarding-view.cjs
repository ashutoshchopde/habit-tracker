'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');

let renderOnboardingView;
const moduleReady = import('../src/views/onboarding-view.mjs').then(module => {
  ({ renderOnboardingView } = module);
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
    classNames:new Set(String(attributes.class || '').split(/\s+/).filter(Boolean)),
    addEventListener(name,callback){ this.listeners[name] = callback; },
    appendChild(child){ this.children.push(child); return child; },
    append(...children){ for(const child of children) this.appendChild(child); },
    setAttribute(name,value){ this.attributes[name] = String(value); },
    getAttribute(name){ return this.attributes[name] ?? null; },
    removeAttribute(name){ delete this.attributes[name]; },
    get textContent(){
      return this.children.map(child =>
        typeof child === 'string' ? child : child?.textContent || ''
      ).join('');
    }
  };
  node.classList = {
    add(name){ node.classNames.add(name); },
    remove(name){ node.classNames.delete(name); },
    contains(name){ return node.classNames.has(name); }
  };
  for(const [name,value] of Object.entries(attributes)){
    if(name === 'class') node.className = value;
    else node[name] = value;
  }
  for(const child of children) node.appendChild(child);
  return node;
}

function walk(node,predicate,matches = []){
  if(predicate(node)) matches.push(node);
  for(const child of node.children || []){
    if(child && typeof child === 'object') walk(child,predicate,matches);
  }
  return matches;
}

function createHarness(installState='unsupported'){
  const container = createNode('main');
  const calls = [];
  const shareIcon = createNode('svg');
  const context = {
    el:createNode,
    installState,
    installShareSvg:() => shareIcon,
    onTrySampleData:() => calls.push('sample'),
    onStartEmpty:() => calls.push('empty'),
    onShowIOSInstallGuide:() => calls.push('ios-guide'),
    onInstall:() => calls.push('install')
  };
  return {render:renderOnboardingView,container,calls,shareIcon,context};
}

test('onboarding renderer exposes a narrow API and validates its dependencies',()=>{
  const h=createHarness();
  assert.equal(typeof h.render,'function');
  assert.throws(()=>h.render(null,h.context),/root element/);
  assert.throws(()=>h.render(h.container,null),/application context/);
  assert.throws(()=>h.render(h.container,{...h.context,el:null}),/element factory/);
  assert.throws(()=>h.render(h.container,{...h.context,onStartEmpty:null}),/empty-tracker callback/);
  assert.equal(h.container.children.length,0);
});

test('fresh onboarding renders the accessible product promise and delegates both primary actions',()=>{
  const h=createHarness();
  const result=h.render(h.container,h.context);

  assert.equal(h.container.children.length,1);
  assert.equal(result.screen.tag,'section');
  assert.equal(result.screen.classList.contains('first-run-screen'),true);
  assert.equal(result.screen.getAttribute('data-first-run'),'true');
  assert.equal(result.screen.getAttribute('aria-labelledby'),'first-run-promise');

  const heading=walk(result.screen,node=>node.getAttribute?.('id')==='first-run-promise')[0];
  assert.equal(heading.tag,'h2');
  assert.equal(heading.textContent,'Habit SLOs: miss a day, stay within budget');
  assert.match(result.screen.textContent,/Build a few meaningful habits/);

  assert.equal(result.sampleButton.textContent,'Try with sample data');
  assert.equal(result.sampleButton.getAttribute('type'),'button');
  assert.equal(result.emptyButton.textContent,'Start with an empty tracker');
  assert.equal(result.emptyButton.getAttribute('type'),'button');

  result.sampleButton.listeners.click();
  result.emptyButton.listeners.click();
  assert.deepEqual(h.calls,['sample','empty']);
});

test('iOS first-run UI keeps manual install guidance and delegates the guide action',()=>{
  const h=createHarness('ios-guide');
  const result=h.render(h.container,h.context);
  assert.ok(result.installCard);
  assert.equal(result.installCard.getAttribute('aria-label'),'Install on iPhone');
  assert.equal(walk(result.installCard,node=>node.tag==='svg')[0],h.shareIcon);
  assert.match(result.installCard.textContent,/Share, then Add to Home Screen in Safari/);
  assert.equal(result.installGuideButton.textContent,'Show iPhone install steps');
  result.installGuideButton.listeners.click();
  assert.deepEqual(h.calls,['ios-guide']);
  assert.equal(result.installButton,null);
});

test('Chromium-ready first-run UI exposes the deferred install action only',()=>{
  const h=createHarness('chromium-ready');
  const result=h.render(h.container,h.context);
  assert.equal(result.installCard,null);
  assert.equal(result.installButton.textContent,'Install Habit Tracker');
  result.installButton.listeners.click();
  assert.deepEqual(h.calls,['install']);
  assert.equal(result.installGuideButton,null);
});

for(const state of ['installed','unsupported']){
  test('first-run onboarding omits install prompts when state is '+state,()=>{
    const h=createHarness(state);
    const result=h.render(h.container,h.context);
    assert.equal(result.installCard,null);
    assert.equal(result.installGuideButton,null);
    assert.equal(result.installButton,null);
  });
}

test('app imports the onboarding renderer directly and delegates first-run actions', () => {
  const app = read('app.js');
  const entry = read('app-entry.js');
  const moduleSource = read('src/views/onboarding-view.mjs');
  assert.match(app, /^import \{ renderOnboardingView \} from '\.\/src\/views\/onboarding-view\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitOnboardingView/);
  assert.match(app, /renderOnboardingView\(view,/);
  assert.doesNotMatch(entry, /onboarding-view\.js|onboarding-view\.mjs/);
  assert.match(moduleSource, /^export function renderOnboardingView\(/m);
  assert.doesNotMatch(moduleSource, /window\.HabitOnboardingView|globalThis\.HabitOnboardingView/);
  assert.match(app, /onTrySampleData:createSampleData/);
  assert.match(app, /onStartEmpty:\s*\(\)\s*=>\s*finishFirstRun\('empty'\)/);
  assert.match(app, /onShowIOSInstallGuide:openIOSInstallGuide/);
  assert.match(app, /onInstall:triggerInstall/);
  const renderer = app.match(/function renderFirstRun\(view\)\{([\s\S]*?)\n\}/)?.[1] || '';
  assert.doesNotMatch(renderer, /el\('section'/);
  assert.doesNotMatch(renderer, /localStorage|HabitStorage/);
});
