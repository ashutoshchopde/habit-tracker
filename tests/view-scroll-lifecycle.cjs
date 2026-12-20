'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let createViewScrollLifecycle;
const moduleReady = import('../src/utils/view-scroll-lifecycle.mjs').then(module => {
  ({ createViewScrollLifecycle } = module);
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

class FakeEventTarget {
  constructor(){
    this.listeners = new Map();
  }
  addEventListener(type,listener,options){
    const records=this.listeners.get(type)||[];
    records.push({listener,options,active:true});
    this.listeners.set(type,records);
  }
  removeEventListener(type,listener){
    const records=this.listeners.get(type)||[];
    const record=[...records].reverse().find(item=>item.active&&item.listener===listener);
    if(record)record.active=false;
  }
  dispatch(type,event={}){
    for(const record of this.listeners.get(type)||[]){
      if(record.active)record.listener(event);
    }
  }
  activeCount(type){
    return (this.listeners.get(type)||[]).filter(record=>record.active).length;
  }
}

class FakeObserver {
  static instances=[];
  constructor(callback,options){
    this.callback=callback;
    this.options=options;
    this.targets=[];
    this.disconnected=false;
    FakeObserver.instances.push(this);
  }
  observe(target,options){this.targets.push(target);this.observeOptions=options;}
  disconnect(){this.disconnected=true;}
  trigger(records=[]){
    if(!this.disconnected)this.callback(records,this);
  }
}

function createHarness({observers=true}={}){
  FakeObserver.instances=[];
  const frames=[];
  const cancelled=[];
  const window={
    requestAnimationFrame(callback){frames.push(callback);return frames.length;},
    cancelAnimationFrame(id){cancelled.push(id);}
  };
  if(observers){
    window.IntersectionObserver=class extends FakeObserver{};
    window.MutationObserver=class extends FakeObserver{};
  }
  const lifecycle=createViewScrollLifecycle({window});
  const scrollRoot=new FakeEventTarget();
  Object.assign(scrollRoot,{id:'view',scrollTop:0,scrollHeight:1000,clientHeight:500,
    getBoundingClientRect:()=>({top:10})});
  scrollRoot.classList={toggle(){}};
  const heading={getBoundingClientRect:()=>({bottom:20})};
  const sentinel={className:'large-title-sentinel'};
  const edgeCalls=[];
  const scrollCalls=[];
  const options={
    scrollRoot,sentinel,
    onScroll:direction=>scrollCalls.push(direction),
    updateScrollEdgeIndicators:root=>edgeCalls.push(root)
  };
  return {lifecycle,window,frames,cancelled,scrollRoot,heading,sentinel,edgeCalls,scrollCalls,options};
}

test('ViewScrollLifecycle creates an isolated lifecycle scope and validates required inputs',()=>{
  const harness=createHarness();
  assert.throws(()=>harness.lifecycle.start({}),/requires a scroll root/);
  assert.equal(harness.lifecycle.dispose(),false);
});

test('start registers one scroll and one full intent listener set and initializes edge indicators',()=>{
  const h=createHarness();
  h.lifecycle.start(h.options);
  assert.deepEqual(
    ['scroll','wheel','touchstart','touchmove','touchend','touchcancel','keydown'].map(type=>h.scrollRoot.activeCount(type)),
    [1,1,1,1,1,1,1]
  );
  assert.equal(h.edgeCalls.length,1);
  assert.equal(FakeObserver.instances.length,2);
  const [edgeObserver,titleObserver]=FakeObserver.instances;
  assert.equal(titleObserver.targets[0],h.sentinel,
    'The IntersectionObserver must watch the large-title sentinel');
  assert.equal(edgeObserver.targets[0],h.scrollRoot,
    'The MutationObserver must watch the scroll root');
  assert.equal(edgeObserver.observeOptions.childList,true);
  assert.equal(edgeObserver.observeOptions.subtree,true);
  assert.equal(edgeObserver.observeOptions.attributes,true);
  assert.deepEqual(Array.from(edgeObserver.observeOptions.attributeFilter),['hidden']);
});

test('wheel, touch and keyboard direction is passed to the title callback on scroll',()=>{
  const h=createHarness();
  h.lifecycle.start(h.options);
  h.scrollRoot.dispatch('wheel',{deltaY:12});
  h.scrollRoot.dispatch('scroll');
  h.scrollRoot.dispatch('scroll');
  h.scrollRoot.dispatch('wheel',{deltaY:-12});
  h.scrollRoot.dispatch('scroll');
  h.scrollRoot.dispatch('touchstart',{touches:[{clientY:100}]});
  h.scrollRoot.dispatch('touchmove',{touches:[{clientY:75}]});
  h.scrollRoot.dispatch('scroll');
  h.scrollRoot.dispatch('touchend');
  h.scrollRoot.dispatch('keydown',{key:'ArrowUp'});
  h.scrollRoot.dispatch('scroll');
  h.scrollRoot.dispatch('keydown',{key:'PageDown'});
  h.scrollRoot.dispatch('scroll');
  assert.deepEqual(h.scrollCalls,[1,0,-1,1,-1,1]);
});

test('observer callbacks refresh title and edge state without retaining disposed scopes',()=>{
  const h=createHarness();
  h.lifecycle.start(h.options);
  const [titleObserver,edgeObserver]=FakeObserver.instances;
  titleObserver.trigger();
  edgeObserver.trigger();
  assert.deepEqual(h.scrollCalls,[0]);
  assert.equal(h.edgeCalls.length,2);
  h.lifecycle.dispose();
  titleObserver.trigger();
  edgeObserver.trigger();
  assert.deepEqual(h.scrollCalls,[0]);
  assert.equal(h.edgeCalls.length,2);
  assert.equal(titleObserver.disconnected,true);
  assert.equal(edgeObserver.disconnected,true);
});

test('restarting a view disposes the complete previous listener and observer scope',()=>{
  const h=createHarness();
  const firstCleanup=h.lifecycle.start(h.options);
  const [oldTitleObserver,oldEdgeObserver]=FakeObserver.instances;
  const secondCleanup=h.lifecycle.start(h.options);
  assert.notEqual(secondCleanup,firstCleanup);
  assert.equal(oldTitleObserver.disconnected,true);
  assert.equal(oldEdgeObserver.disconnected,true);
  assert.deepEqual(
    ['scroll','wheel','touchstart','touchmove','touchend','touchcancel','keydown'].map(type=>h.scrollRoot.activeCount(type)),
    [1,1,1,1,1,1,1]
  );
  assert.equal(h.lifecycle.dispose(),true);
  assert.equal(h.lifecycle.dispose(),false);
  assert.deepEqual(
    ['scroll','wheel','touchstart','touchmove','touchend','touchcancel','keydown'].map(type=>h.scrollRoot.activeCount(type)),
    [0,0,0,0,0,0,0]
  );
  assert.equal(h.cancelled.length,2);
});

test('cleanup prevents a queued animation frame from executing stale work',()=>{
  const h=createHarness();
  h.lifecycle.start(h.options);
  h.lifecycle.dispose();
  h.frames[0]();
  assert.deepEqual(h.scrollCalls,[]);
});

test('view lifecycle remains functional when scroll-edge updates are not needed',()=>{
  const h=createHarness();
  const {updateScrollEdgeIndicators,...options}=h.options;
  h.lifecycle.start(options);
  assert.equal(h.lifecycle.dispose(),true);
});

test('view lifecycle remains functional without observer APIs',()=>{
  const h=createHarness({observers:false});
  h.lifecycle.start(h.options);
  assert.equal(FakeObserver.instances.length,0);
  assert.equal(h.edgeCalls.length,1);
  h.scrollRoot.dispatch('wheel',{deltaY:10});
  h.scrollRoot.dispatch('scroll');
  assert.deepEqual(h.scrollCalls,[1]);
  assert.equal(h.lifecycle.dispose(),true);
  assert.equal(h.scrollRoot.activeCount('wheel'),0);
});

test('app imports ViewScrollLifecycle directly and delegates resource ownership', () => {
  const app = read('src/app.js');
  const moduleSource = read('src/utils/view-scroll-lifecycle.mjs');
  assert.match(app, /^import \{ createViewScrollLifecycle \} from '\.\/utils\/view-scroll-lifecycle\.mjs';/m);
  assert.doesNotMatch(app, /window\.ViewScrollLifecycle/);
  assert.match(app, /const viewScrollLifecycle = createViewScrollLifecycle\(\{ window \}\);/);
  assert.match(app, /viewScrollLifecycle\.start\(/);
  assert.match(app, /onScroll:updateScrollNavigation/);
  assert.match(moduleSource, /^export function createViewScrollLifecycle\(/m);
  assert.doesNotMatch(moduleSource, /window\.ViewScrollLifecycle|globalThis\.ViewScrollLifecycle/);
  assert.doesNotMatch(app, /updateTitleCollapse|topbar\.classList/);
  assert.doesNotMatch(app, /_titleObserver|_scrollEdgeObserver|_titleScrollRoot|_titleScrollHandler|_titleScrollIntentCleanup/);
});
