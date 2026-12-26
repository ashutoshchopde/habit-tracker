'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createProtectedStorageController}=require('../src/controllers/protected-storage-controller.mjs');

class Target{
  constructor(){this.listeners=new Map();}
  addEventListener(name,handler){if(!this.listeners.has(name)) this.listeners.set(name,new Set());this.listeners.get(name).add(handler);}
  removeEventListener(name,handler){this.listeners.get(name)?.delete(handler);}
  dispatch(name,event={}){for(const handler of this.listeners.get(name)||[]) handler(event);}
}

test('background and pagehide events immediately lock protected storage with a bounded flush window',async()=>{
  const documentRef=new Target();
  const windowRef=new Target();
  documentRef.visibilityState='visible';
  const calls=[];
  let reloads=0;
  const storage={
    isVaultEnabled:true,isLocked:false,
    async getVaultStatus(){return {enabled:true,unavailable:false,backend:'indexeddb'};},
    async initialize(){return true;},
    async lock(options){calls.push(options);this.isLocked=true;return true;},
    async flush(){throw new Error('the controller must not await an unbounded flush');},
    async discardLockedVaultData(){return true;}
  };
  const view={
    async requestPassphrase(){return 'test passphrase';},
    showError(message){calls.push(message);return true;},
    closeUnlockScreen(){return true;}
  };
  const controller=createProtectedStorageController({
    getStorage:()=>storage,view,documentRef,windowRef,
    recordDiagnostic:code=>calls.push(code),showToast:()=>{},
    reloadWindow:()=>{reloads++;},
    setTimeoutFn:()=>1,clearTimeoutFn:()=>{},now:()=>1000
  });
  controller.start();
  controller.startAutoLock();

  documentRef.visibilityState='hidden';
  documentRef.dispatch('visibilitychange');
  assert.ok(calls.includes('Your protected data is locked. Unlock to continue.'),
    'the unlock gate must cover previously rendered private content synchronously');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(storage.isLocked,true);
  assert.equal(reloads,1);
  assert.ok(calls.some(value=>value && value.timeoutMs===250),
    'the controller must request a bounded storage lock');
  assert.ok(calls.includes('Your protected data is locked. Unlock to continue.'));

  controller.dispose();

  const pagehideDocument=new Target();
  const pagehideWindow=new Target();
  pagehideDocument.visibilityState='visible';
  const pagehideCalls=[];
  const pagehideStorage={
    isVaultEnabled:true,isLocked:false,
    getVaultStatus:storage.getVaultStatus,
    initialize:storage.initialize,
    async lock(options){pagehideCalls.push(options);this.isLocked=true;return true;},
    discardLockedVaultData:storage.discardLockedVaultData
  };
  let pagehideReloads=0;
  const pagehideController=createProtectedStorageController({
    getStorage:()=>pagehideStorage,view,documentRef:pagehideDocument,windowRef:pagehideWindow,
    recordDiagnostic:code=>pagehideCalls.push(code),showToast:()=>{},
    reloadWindow:()=>{pagehideReloads++;},setTimeoutFn:()=>1,clearTimeoutFn:()=>{},now:()=>2000
  });
  pagehideController.start();
  pagehideController.startAutoLock();
  pagehideWindow.dispatch('pagehide');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pagehideStorage.isLocked,true);
  assert.equal(pagehideReloads,1);
  pagehideWindow.dispatch('pageshow',{persisted:true});
  assert.equal(pagehideReloads,2,
    'a bfcache-restored locked page must reload to reinitialize the passphrase submit handler');
  assert.deepEqual(pagehideCalls,[{timeoutMs:250}]);
  assert.ok(calls.includes('Your protected data is locked. Unlock to continue.'),
    'the shared unlock view must be shown for the pagehide lock');
  pagehideController.dispose();
});
