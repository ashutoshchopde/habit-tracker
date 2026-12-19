'use strict';

const { readModuleOrder, moduleOrderIndex } = require('./module-order.cjs');

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function createHarness({ viewport = true } = {}) {
  const listeners = new Map();
  const styles = new Map();
  const scheduledFrames = [];
  const modal = {
    contains:node => !!node?.insideModal,
    classList:{ hidden:false, contains(name){return name === 'hidden' && this.hidden;} },
    addEventListener(type,listener){ listeners.set('modal:'+type,listener); },
    removeEventListener(type,listener){
      if(listeners.get('modal:'+type)===listener) listeners.delete('modal:'+type);
    }
  };
  const root = {style:{
    setProperty(name,value){styles.set(name,value);},
    removeProperty(name){styles.delete(name);}
  }};
  const document = {
    activeElement:null,
    documentElement:root,
    getElementById:id => id === 'modal' ? modal : null
  };
  const viewportTarget = {
    height:720,offsetTop:12,
    addEventListener(type,listener){listeners.set('viewport:'+type,listener);},
    removeEventListener(type,listener){
      if(listeners.get('viewport:'+type)===listener) listeners.delete('viewport:'+type);
    }
  };
  const window = {
    visualViewport:viewport ? viewportTarget : null,
    requestAnimationFrame:callback=>scheduledFrames.push(callback)
  };
  const appWindow = {};
  vm.runInNewContext(read('modal-lifecycle.js'),{window:appWindow});
  const lifecycle = appWindow.ModalLifecycle.create({document,window});
  return {lifecycle,document,modal,viewportTarget,listeners,styles,scheduledFrames};
}

test('ModalLifecycle exposes a factory and validates injected browser dependencies',()=>{
  const appWindow={};
  vm.runInNewContext(read('modal-lifecycle.js'),{window:appWindow});
  assert.equal(typeof appWindow.ModalLifecycle.create,'function');
  assert.throws(()=>appWindow.ModalLifecycle.create({document:null,window:{}}),/requires a document and window/);
});

test('focus restoration captures the active target, restores once and clears its reference',()=>{
  const harness=createHarness();
  let focused=0;
  const trigger={isConnected:true,focus(){focused++;}};
  harness.document.activeElement=trigger;
  harness.lifecycle.captureFocusRestore();
  harness.document.activeElement=null;
  assert.equal(harness.lifecycle.restoreFocus(),true);
  assert.equal(focused,1);
  assert.equal(harness.lifecycle.restoreFocus(),false,'Focus restoration must consume the captured target');
  assert.equal(focused,1);
});

test('focus restoration accepts an explicit trigger and skips disconnected or invalid targets',()=>{
  const harness=createHarness();
  let focused=0;
  const explicit={isConnected:true,focus(){focused++;}};
  harness.lifecycle.captureFocusRestore(explicit);
  assert.equal(harness.lifecycle.restoreFocus(),true);
  assert.equal(focused,1);
  harness.lifecycle.captureFocusRestore({isConnected:false,focus(){focused++;}});
  assert.equal(harness.lifecycle.restoreFocus(),false);
  harness.lifecycle.captureFocusRestore({isConnected:true});
  assert.equal(harness.lifecycle.restoreFocus(),false);
  assert.equal(focused,1);
});

test('viewport tracking installs one listener set, synchronizes viewport values and cleans up idempotently',()=>{
  const harness=createHarness();
  const cleanup=harness.lifecycle.startViewportTracking();
  assert.equal(typeof cleanup,'function');
  assert.equal(harness.listeners.size,3);
  assert.equal(harness.styles.get('--vv-height'),'720px');
  assert.equal(harness.styles.get('--vv-offset-top'),'12px');
  assert.equal(harness.lifecycle.startViewportTracking(),cleanup,
    'Repeated starts must reuse the active cleanup scope');
  assert.equal(harness.listeners.size,3);
  assert.equal(harness.lifecycle.stopViewportTracking(),true);
  assert.equal(harness.lifecycle.stopViewportTracking(),false);
  cleanup();
  assert.equal(harness.listeners.size,0);
  assert.equal(harness.styles.has('--vv-height'),false);
  assert.equal(harness.styles.has('--vv-offset-top'),false);
});

test('focus-in scrolling is deferred and skipped after modal closure or target disconnection',()=>{
  const harness=createHarness();
  harness.lifecycle.startViewportTracking();
  let scrolls=0;
  const field={insideModal:true,isConnected:true,scrollIntoView(options){
    assert.equal(options.block,'nearest');
    scrolls++;
  }};
  const handler=harness.listeners.get('modal:focusin');
  handler({target:field});
  assert.equal(scrolls,0,'Focus scrolling should wait for the next animation frame');
  harness.scheduledFrames.shift()();
  assert.equal(scrolls,1);
  handler({target:field});
  field.isConnected=false;
  harness.scheduledFrames.shift()();
  assert.equal(scrolls,1,'A detached control must not be scrolled');
  field.isConnected=true;
  handler({target:field});
  harness.modal.classList.hidden=true;
  harness.scheduledFrames.shift()();
  assert.equal(scrolls,1,'A closed modal must not be scrolled');
  harness.lifecycle.stopViewportTracking();
});

test('viewport tracking remains safe when visualViewport is unavailable',()=>{
  const harness=createHarness({viewport:false});
  harness.lifecycle.startViewportTracking();
  assert.equal(harness.listeners.size,1,'Only the modal focus listener should be installed');
  harness.lifecycle.stopViewportTracking();
  assert.equal(harness.listeners.size,0);
  assert.equal(harness.styles.size,0);
});

test('app loads the controller before app.js and delegates focus and viewport ownership',()=>{
  const app=read('app.js');
  const imports=readModuleOrder(root);
  const controller=moduleOrderIndex(imports,'modal-lifecycle.js');
  const appScript=moduleOrderIndex(imports,'app.js');
  assert.ok(controller>=0 && appScript>controller);
  assert.match(app,/const modalLifecycle = window\.ModalLifecycle\.create\(\{ document, window \}\);/);
  assert.match(app,/modalLifecycle\.startViewportTracking\(\)/);
  assert.match(app,/modalLifecycle\.stopViewportTracking\(\)/);
  assert.match(app,/modalLifecycle\.captureFocusRestore\(\)/);
  assert.match(app,/modalLifecycle\.captureFocusRestore\(element\)/);
  assert.match(app,/modalLifecycle\.restoreFocus\(\)/);
  assert.doesNotMatch(app,/\b_focusRestore\b|_modalViewportCleanup|startModalViewportTracking/);
});
