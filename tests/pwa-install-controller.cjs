'use strict';

const { test: nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

let createPwaInstallController;
const moduleReady = import('../src/controllers/pwa-install-controller.mjs').then(module => {
  ({ createPwaInstallController } = module);
});
const test = (name, callback) => nodeTest(name, async () => {
  await moduleReady;
  return callback();
});

class FakeWindow {
  constructor(){
    this.listeners = new Map();
    this.standalone = false;
  }
  addEventListener(type,listener){
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type,listeners);
  }
  removeEventListener(type,listener){
    const listeners = this.listeners.get(type) || [];
    this.listeners.set(type,listeners.filter(item => item !== listener));
  }
  dispatch(type,event = {}){
    for (const listener of this.listeners.get(type) || []) listener(event);
  }
  listenerCount(type){
    return (this.listeners.get(type) || []).length;
  }
  matchMedia(){
    return { matches:this.standalone };
  }
}

function createHarness({userAgent='Chrome',maxTouchPoints=0,standalone=false}={}){
  const windowRef = new FakeWindow();
  windowRef.standalone = standalone;
  const navigatorRef = {userAgent,maxTouchPoints,standalone:false};
  const changes = [];
  const controller = createPwaInstallController({
    window:windowRef,
    navigator:navigatorRef,
    onChange:state => changes.push(state)
  });
  return {windowRef,navigatorRef,controller,changes};
}

function installEvent({outcome='accepted',rejectPrompt=false}={}){
  let prevented = false;
  let promptCalls = 0;
  const event = {
    preventDefault(){prevented = true;},
    prompt(){
      promptCalls++;
      if (rejectPrompt) return Promise.reject(new Error('prompt failed'));
      return Promise.resolve();
    },
    userChoice:Promise.resolve({outcome})
  };
  return {
    event,
    wasPrevented:() => prevented,
    promptCalls:() => promptCalls
  };
}

test('PWA install state distinguishes standalone, Chromium prompt, iOS guide and unsupported browsers',()=>{
  const standalone=createHarness({standalone:true});
  assert.equal(standalone.controller.getState(),'installed');
  assert.equal(standalone.controller.isStandaloneMode(),true);

  const ios=createHarness({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit'});
  assert.equal(ios.controller.isIOS(),true);
  assert.equal(ios.controller.getState(),'ios-guide');

  const ipadOs=createHarness({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',maxTouchPoints:5});
  assert.equal(ipadOs.controller.isIOS(),true);
  assert.equal(ipadOs.controller.getState(),'ios-guide');

  const unsupported=createHarness({userAgent:'Firefox'});
  assert.equal(unsupported.controller.getState(),'unsupported');
});

test('start is idempotent and beforeinstallprompt is prevented and published to the app',()=>{
  const h=createHarness();
  assert.equal(h.controller.start(),true);
  assert.equal(h.controller.start(),false);
  assert.equal(h.windowRef.listenerCount('beforeinstallprompt'),1);
  assert.equal(h.windowRef.listenerCount('appinstalled'),1);

  const prompt=installEvent();
  h.windowRef.dispatch('beforeinstallprompt',prompt.event);
  assert.equal(prompt.wasPrevented(),true);
  assert.equal(h.controller.getState(),'chromium-ready');
  assert.deepEqual(h.changes,['chromium-ready']);
});

for (const outcome of ['accepted','dismissed']){
  test('prompt consumes the one-shot event after a '+outcome+' choice',async()=>{
    const h=createHarness();
    h.controller.start();
    const prompt=installEvent({outcome});
    h.windowRef.dispatch('beforeinstallprompt',prompt.event);

    assert.equal(await h.controller.prompt(),outcome);
    assert.equal(prompt.promptCalls(),1);
    assert.equal(h.controller.getState(),'unsupported');
    assert.equal(await h.controller.prompt(),null);
    assert.equal(prompt.promptCalls(),1);
  });
}

test('appinstalled clears a deferred prompt without invoking it',()=>{
  const h=createHarness();
  h.controller.start();
  const prompt=installEvent();
  h.windowRef.dispatch('beforeinstallprompt',prompt.event);
  h.windowRef.dispatch('appinstalled');
  assert.equal(h.controller.getState(),'unsupported');
  assert.equal(prompt.promptCalls(),0);
  assert.equal(h.changes.at(-1),'unsupported');
});

test('a rejected browser prompt is consumed and reported as failed',async()=>{
  const h=createHarness();
  h.controller.start();
  const prompt=installEvent({rejectPrompt:true});
  h.windowRef.dispatch('beforeinstallprompt',prompt.event);
  assert.equal(await h.controller.prompt(),'failed');
  assert.equal(h.controller.getState(),'unsupported');
  assert.equal(await h.controller.prompt(),null);
  assert.equal(prompt.promptCalls(),1);
});

test('stop removes both browser listeners, clears deferred state and is idempotent',()=>{
  const h=createHarness();
  h.controller.start();
  const prompt=installEvent();
  h.windowRef.dispatch('beforeinstallprompt',prompt.event);
  assert.equal(h.controller.stop(),true);
  assert.equal(h.controller.stop(),false);
  assert.equal(h.windowRef.listenerCount('beforeinstallprompt'),0);
  assert.equal(h.windowRef.listenerCount('appinstalled'),0);
  assert.equal(h.controller.getState(),'unsupported');
  assert.equal(h.changes.at(-1),'unsupported');
});

test('app imports PWA Install Controller directly and delegates install behavior', () => {
  const app = read('src/app.js');
  const moduleSource = read('src/controllers/pwa-install-controller.mjs');
  assert.match(app, /^import \{ createPwaInstallController \} from '\.\/controllers\/pwa-install-controller\.mjs';/m);
  assert.doesNotMatch(app, /window\.HabitPWAInstall/);
  assert.match(app, /const pwaInstallController = createPwaInstallController\(/);
  assert.match(app, /pwaInstallController\.start\(\)/);
  assert.match(app, /return pwaInstallController\.getState\(\)/);
  assert.match(app, /return pwaInstallController\.isStandaloneMode\(\)/);
  assert.match(moduleSource, /^export function createPwaInstallController\(/m);
  assert.doesNotMatch(moduleSource, /window\.HabitPWAInstall|globalThis\.HabitPWAInstall/);
  assert.doesNotMatch(app, /deferredInstallPrompt/);
});


test('a prompt settling after stop does not emit a second stale lifecycle notification',async()=>{
  const h=createHarness();
  let resolvePrompt;
  h.controller.start();
  const event={
    preventDefault(){},
    prompt(){return new Promise(resolve=>{resolvePrompt=resolve;});},
    userChoice:Promise.resolve({outcome:'accepted'})
  };
  h.windowRef.dispatch('beforeinstallprompt',event);
  const pending=h.controller.prompt();
  assert.equal(typeof resolvePrompt,'function');
  assert.equal(h.controller.stop(),true);
  const changesAfterStop=h.changes.length;
  resolvePrompt();
  assert.equal(await pending,'accepted');
  assert.equal(h.changes.length,changesAfterStop);
});
