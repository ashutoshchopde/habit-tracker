'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');

let createVaultUnlockView;
let createProtectedStorageController;
let createApplicationStartupController;
const modulesReady=Promise.all([
  import('../src/views/vault-unlock-view.mjs'),
  import('../src/controllers/protected-storage-controller.mjs'),
  import('../src/controllers/application-startup-controller.mjs')
]).then(([viewModule,storageModule,startupModule])=>{
  createVaultUnlockView=viewModule.createVaultUnlockView;
  createProtectedStorageController=storageModule.createProtectedStorageController;
  createApplicationStartupController=startupModule.createApplicationStartupController;
});

class FakeTarget{
  constructor(){
    this.listeners=new Map();
    this.attributes=Object.create(null);
    this.hidden=false;
    this.value='';
    this.textContent='';
    this.disabled=false;
    this.focused=false;
  }
  addEventListener(name,handler){
    const handlers=this.listeners.get(name)||new Set();
    handlers.add(handler);
    this.listeners.set(name,handlers);
  }
  removeEventListener(name,handler){
    const handlers=this.listeners.get(name);
    if(!handlers) return;
    handlers.delete(handler);
    if(!handlers.size) this.listeners.delete(name);
  }
  dispatch(name,event={}){
    for(const handler of [...(this.listeners.get(name)||[])]){
      handler({preventDefault(){},...event});
    }
  }
  setAttribute(name,value){this.attributes[name]=String(value);}
  removeAttribute(name){delete this.attributes[name];}
  getAttribute(name){return this.attributes[name]??null;}
  focus(){this.focused=true;}
}

function createUnlockFixture(){
  const ids=[
    'vault-unlock','vault-unlock-form','vault-unlock-passphrase',
    'vault-unlock-error','vault-reset-trigger','vault-reset-confirm',
    'vault-reset-cancel','vault-reset-confirm-button','vault-reset-error',
    'app','modal','system-dialog'
  ];
  const nodes=new Map(ids.map(id=>[id,new FakeTarget()]));
  nodes.get('vault-unlock').hidden=true;
  nodes.get('vault-reset-confirm').hidden=true;
  const documentRef={
    getElementById:id=>nodes.get(id)||null
  };
  const windowRef={
    requestAnimationFrame:callback=>callback()
  };
  const view=createVaultUnlockView({documentRef,windowRef});
  return {view,nodes,documentRef,windowRef};
}

function createEventTarget(){
  const target=new FakeTarget();
  target.visibilityState='visible';
  return target;
}

function createTimerHarness(){
  let nextId=1;
  const timers=new Map();
  return {
    timers,
    setTimeoutFn:(callback,delay)=>{
      const id=nextId++;
      timers.set(id,{callback,delay});
      return id;
    },
    clearTimeoutFn:id=>timers.delete(id),
    run(id){
      const timer=timers.get(id);
      if(!timer) throw new Error('timer not found');
      timers.delete(id);
      timer.callback();
      return timer;
    }
  };
}

function createProtectedHarness(options={}){
  const documentRef=createEventTarget();
  const windowRef=createEventTarget();
  const timer=createTimerHarness();
  const calls={
    diagnostics:[],toasts:[],reloads:0,passphrasePrompts:[],
    errors:[],closed:0,initializations:[],flushes:0,erasures:0
  };
  const view={
    requestPassphrase:async message=>{
      calls.passphrasePrompts.push(message);
      if(options.passphraseQueue && options.passphraseQueue.length){
        return options.passphraseQueue.shift();
      }
      return options.passphrase || 'correct device passphrase';
    },
    showError:message=>calls.errors.push(message),
    closeUnlockScreen:()=>{calls.closed++;},
    dispose:()=>{calls.viewDisposed=true;}
  };
  const storage={
    vaultStatus:options.vaultStatus || {enabled:false,unavailable:false,backend:'indexeddb'},
    isVaultEnabled:options.isVaultEnabled===undefined
      ? Boolean(options.vaultStatus && options.vaultStatus.enabled)
      : options.isVaultEnabled,
    isLocked:false,
    getVaultStatus:async()=>storage.vaultStatus,
    initialize:async config=>{
      calls.initializations.push(config || null);
      if(options.initializeFailure){
        const error=new Error(options.initializeFailure.message||'storage failure');
        if(options.initializeFailure.code) error.code=options.initializeFailure.code;
        throw error;
      }
      if(options.wrongPassphrases && calls.initializations.length<=options.wrongPassphrases){
        const error=new Error('Incorrect passphrase.');
        error.code='VAULT_UNLOCK_FAILED';
        throw error;
      }
      return true;
    },
    flush:async()=>{
      calls.flushes++;
      if(options.flushFailure) throw new Error('flush failed');
      return true;
    },
    lock:async lockOptions=>{
      calls.locks=(calls.locks||[]);
      calls.locks.push(lockOptions);
      storage.isLocked=true;
      if(options.lockFailure) throw new Error('lock flush timed out');
      return true;
    },
    discardLockedVaultData:async()=>{
      calls.erasures++;
      if(options.eraseFailure) throw new Error('erase failed');
      return true;
    }
  };
  const controller=createProtectedStorageController({
    getStorage:()=>storage,
    view,
    documentRef,
    windowRef,
    recordDiagnostic:code=>calls.diagnostics.push(code),
    showToast:message=>calls.toasts.push(message),
    reloadWindow:()=>{calls.reloads++;},
    setTimeoutFn:timer.setTimeoutFn,
    clearTimeoutFn:timer.clearTimeoutFn,
    now:()=>options.now ? options.now() : 0
  });
  return {controller,storage,view,calls,documentRef,windowRef,timer};
}

test('Vault Unlock View validates dependencies and bounds one pending request',async()=>{
  await modulesReady;
  assert.throws(()=>createVaultUnlockView(),/dependencies are required/);
  const fixture=createUnlockFixture();
  const first=fixture.view.requestPassphrase('Incorrect passphrase. Try again.');
  await assert.rejects(fixture.view.requestPassphrase(),/already active/);
  assert.equal(fixture.nodes.get('vault-unlock').hidden,false);
  assert.equal(fixture.nodes.get('vault-unlock-error').textContent,'Incorrect passphrase. Try again.');
  assert.equal(fixture.nodes.get('app').getAttribute('inert'),'');
  assert.equal(fixture.nodes.get('vault-unlock-passphrase').focused,true);
  fixture.nodes.get('vault-unlock-passphrase').value='correct device passphrase';
  fixture.nodes.get('vault-unlock-form').dispatch('submit');
  assert.equal(await first,'correct device passphrase');
  assert.equal(fixture.nodes.get('vault-unlock-passphrase').value,'');
  assert.equal(fixture.nodes.get('vault-unlock').hidden,false,
    'the unlock view remains visible while the protected-storage controller authenticates the passphrase');
  assert.equal(fixture.nodes.get('vault-unlock-form').getAttribute('aria-busy'),'true');
  assert.equal(fixture.nodes.get('app').getAttribute('inert'),'');
  fixture.view.closeUnlockScreen();
  assert.equal(fixture.nodes.get('vault-unlock').hidden,true,
    'successful authentication closes the unlock view through the controller');
  assert.equal(fixture.nodes.get('app').getAttribute('inert'),null);
  fixture.view.dispose();
});

test('Vault Unlock View enforces the 1,024-byte UTF-8 passphrase limit',async()=>{
  await modulesReady;
  const fixture=createUnlockFixture();
  const pending=fixture.view.requestPassphrase();
  const input=fixture.nodes.get('vault-unlock-passphrase');
  input.value='😀'.repeat(257);
  fixture.nodes.get('vault-unlock-form').dispatch('submit');
  assert.equal(fixture.nodes.get('vault-unlock').hidden,false,
    'an over-limit passphrase must not close the unlock screen');
  assert.match(fixture.nodes.get('vault-unlock-error').textContent,/1,024 UTF-8 bytes/);
  assert.equal(input.focused,true);

  input.value='😀'.repeat(256);
  fixture.nodes.get('vault-unlock-form').dispatch('submit');
  assert.equal(await pending,'😀'.repeat(256),
    'the exact 1,024-byte boundary must remain accepted');
  fixture.view.dispose();
});

test('Vault Unlock View recovery requires two explicit actions and delegates erasure',async()=>{
  await modulesReady;
  const fixture=createUnlockFixture();
  const calls=[];
  fixture.view.setEraseHandler(async()=>{calls.push('erase');});
  const pending=fixture.view.requestPassphrase();
  fixture.nodes.get('vault-reset-trigger').dispatch('click');
  assert.equal(fixture.nodes.get('vault-reset-confirm').hidden,false);
  fixture.nodes.get('vault-reset-cancel').dispatch('click');
  assert.equal(fixture.nodes.get('vault-reset-confirm').hidden,true);
  assert.equal(fixture.nodes.get('vault-reset-trigger').hidden,false);

  fixture.nodes.get('vault-reset-trigger').dispatch('click');
  fixture.nodes.get('vault-reset-confirm-button').dispatch('click');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['erase']);
  assert.equal(fixture.nodes.get('vault-reset-error').textContent,'Erasing protected app data…');
  assert.equal(fixture.nodes.get('vault-reset-confirm-button').disabled,true);
  fixture.nodes.get('vault-unlock-passphrase').value='valid recovery test phrase';
  fixture.nodes.get('vault-unlock-form').dispatch('submit');
  assert.equal(await pending,'valid recovery test phrase');
  fixture.view.dispose();
});

test('Vault Unlock View keeps recovery open after erase failure and disposal cancels a pending prompt',async()=>{
  await modulesReady;
  const fixture=createUnlockFixture();
  fixture.view.setEraseHandler(async()=>{throw new Error('private storage detail');});
  const pending=fixture.view.requestPassphrase();
  const pendingRejection=assert.rejects(pending,/disposed/);
  fixture.nodes.get('vault-reset-trigger').dispatch('click');
  fixture.nodes.get('vault-reset-confirm-button').dispatch('click');
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(fixture.nodes.get('vault-reset-error').textContent,/could not be erased/);
  assert.doesNotMatch(fixture.nodes.get('vault-reset-error').textContent,/private storage detail/);
  fixture.view.dispose();
  await pendingRejection;
  assert.equal(fixture.view.isDisposed,true);
  assert.equal(fixture.nodes.get('app').getAttribute('inert'),null);
});

test('Protected Storage validates dependencies and starts cross-tab/error listeners once',async()=>{
  await modulesReady;
  assert.throws(()=>createProtectedStorageController(),/dependencies are required/);
  const h=createProtectedHarness();
  assert.equal(h.controller.start(),true);
  assert.equal(h.controller.start(),false);
  h.windowRef.dispatch('habitvaultstatechange');
  h.windowRef.dispatch('storage',{key:'unrelated'});
  h.windowRef.dispatch('storage',{key:'ht:__vault_meta:v1'});
  h.windowRef.dispatch('habitstorageerror');
  assert.equal(h.calls.reloads,2);
  assert.equal(h.calls.toasts.length,1);
  assert.match(h.calls.toasts[0],/Could not save changes/);
  assert.equal(h.controller.isStarted,true);
  h.controller.dispose();
  h.windowRef.dispatch('habitvaultstatechange');
  assert.equal(h.calls.reloads,2);
  assert.equal(h.calls.viewDisposed,true);
});

test('Protected Storage initializes an unencrypted store without asking for a passphrase',async()=>{
  await modulesReady;
  const h=createProtectedHarness();
  h.controller.start();
  assert.equal(await h.controller.initialize(),true);
  assert.deepEqual(h.calls.initializations,[null]);
  assert.deepEqual(h.calls.passphrasePrompts,[]);
  assert.equal(h.calls.closed,1);
  h.controller.dispose();
});

test('Unavailable protected storage fails closed and never initializes a plaintext fallback',async()=>{
  await modulesReady;
  const h=createProtectedHarness({vaultStatus:{enabled:false,unavailable:true}});
  h.controller.start();
  await assert.rejects(h.controller.initialize(),/original browser storage is unavailable/);
  assert.equal(h.calls.initializations.length,0);
  assert.equal(h.calls.passphrasePrompts.length,0);
  assert.equal(h.calls.reloads,0);
  h.controller.dispose();
});

test('Protected Storage retries only a failed vault unlock and clears each entered passphrase',async()=>{
  await modulesReady;
  const h=createProtectedHarness({
    vaultStatus:{enabled:true,unavailable:false,backend:'indexeddb'},
    isVaultEnabled:true,
    passphraseQueue:['incorrect phrase','correct device passphrase'],
    wrongPassphrases:1
  });
  h.controller.start();
  assert.equal(await h.controller.initialize(),true);
  assert.equal(h.calls.initializations.length,2);
  assert.deepEqual(h.calls.passphrasePrompts,['','Incorrect passphrase. Your protected data was not changed. Try again.']);
  assert.equal(h.calls.errors.length,0);
  assert.equal(h.calls.closed,1);
  assert.equal(h.controller.startAutoLock(),true);
  assert.equal(h.controller.startAutoLock(),false);
  h.controller.dispose();
});

test('Non-retryable vault errors keep the unlock screen available and propagate failure',async()=>{
  await modulesReady;
  const h=createProtectedHarness({
    vaultStatus:{enabled:true,unavailable:false},
    isVaultEnabled:true,
    initializeFailure:{code:'VAULT_CORRUPT',message:'Protected browser data failed its integrity check.'}
  });
  h.controller.start();
  await assert.rejects(h.controller.initialize(),/integrity check/);
  assert.deepEqual(h.calls.errors,['Protected browser data failed its integrity check.']);
  assert.deepEqual(h.calls.diagnostics,[]);
  h.controller.dispose();
});

test('Locked vault recovery delegates app-owned erasure and reports only a safe diagnostic',async()=>{
  await modulesReady;
  const success=createProtectedHarness();
  assert.equal(await success.controller.eraseLockedData(),true);
  assert.equal(success.calls.erasures,1);
  assert.equal(success.calls.reloads,1);
  assert.deepEqual(success.calls.diagnostics,[]);

  const failed=createProtectedHarness({eraseFailure:true});
  await assert.rejects(failed.controller.eraseLockedData(),/Protected data could not be erased/);
  assert.equal(failed.calls.erasures,1);
  assert.equal(failed.calls.reloads,0);
  assert.deepEqual(failed.calls.diagnostics,['app-erasure-failed']);
  failed.controller.dispose();
});

test('Idle lock uses the bounded in-memory lock operation instead of an unbounded flush',async()=>{
  await modulesReady;
  const h=createProtectedHarness({isVaultEnabled:true,lockFailure:true});
  h.controller.start();
  assert.equal(h.controller.startAutoLock(),true);
  const [timerId,timer]=[...h.timer.timers.entries()][0];
  assert.equal(timer.delay,5*60*1000);
  h.timer.run(timerId);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.calls.flushes,0);
  assert.deepEqual(h.calls.locks,[{timeoutMs:250}]);
  assert.equal(h.calls.reloads,1);
  assert.deepEqual(h.calls.diagnostics,['vault-lock-failed']);
  h.controller.dispose();
});

test('Backgrounding locks immediately instead of waiting for the idle threshold',async()=>{
  await modulesReady;
  const h=createProtectedHarness({isVaultEnabled:true});
  h.controller.start();
  h.controller.startAutoLock();
  h.documentRef.visibilityState='hidden';
  h.documentRef.dispatch('visibilitychange');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(h.calls.locks,[{timeoutMs:250}]);
  assert.equal(h.storage.isLocked,true);
  assert.equal(h.calls.reloads,1);
  h.documentRef.visibilityState='visible';
  h.documentRef.dispatch('visibilitychange');
  h.windowRef.dispatch('pageshow');
  assert.equal(h.calls.reloads,1,'resume must not enqueue duplicate reloads');
  h.controller.dispose();
});

test('Application Startup sequences vault, app initialization, auto-lock and day rollover',async()=>{
  await modulesReady;
  const calls=[];
  const documentRef=createEventTarget();
  const protectedStorageController={
    start:()=>calls.push('storage-listeners'),
    initialize:async()=>{calls.push('vault-initialize');},
    startAutoLock:()=>calls.push('auto-lock'),
    dispose:()=>calls.push('storage-dispose')
  };
  let day='2026-12-20';
  let nextInterval=1;
  const intervals=new Map();
  const startup=createApplicationStartupController({
    protectedStorageController,
    documentRef,
    initApplication:async()=>{calls.push('app-init');},
    todayDate:()=>new Date(day+'T12:00:00'),
    dayKey:date=>date.toISOString().slice(0,10),
    createBackupSnapshot:()=>{calls.push('backup');},
    render:()=>{calls.push('render');},
    showStartupError:error=>calls.push('startup-error:'+error.message),
    setIntervalFn:(callback,delay)=>{
      const id=nextInterval++;
      intervals.set(id,{callback,delay});
      return id;
    },
    clearIntervalFn:id=>intervals.delete(id)
  });
  assert.equal(await startup.start(),true);
  assert.deepEqual(calls.slice(0,4),[
    'storage-listeners','vault-initialize','app-init','auto-lock'
  ]);
  assert.equal(startup.isDayRolloverStarted,true);
  const interval=[...intervals.values()][0];
  assert.equal(interval.delay,60000);
  documentRef.dispatch('visibilitychange');
  assert.equal(calls.filter(item=>item==='backup').length,0);
  day='2026-12-21';
  interval.callback();
  assert.deepEqual(calls.slice(-2),['backup','render']);
  documentRef.dispatch('visibilitychange');
  assert.equal(calls.filter(item=>item==='backup').length,1);
  startup.dispose();
  assert.equal(intervals.size,0);
  assert.equal(startup.isDisposed,true);
  assert.equal(calls.at(-1),'storage-dispose');
});

test('Application Startup fails closed when vault setup fails and skips app initialization',async()=>{
  await modulesReady;
  const failure=new Error('Protected storage unavailable.');
  const calls=[];
  const startup=createApplicationStartupController({
    protectedStorageController:{
      start:()=>calls.push('storage-start'),
      initialize:async()=>{throw failure;},
      startAutoLock:()=>calls.push('auto-lock'),
      dispose:()=>calls.push('dispose')
    },
    documentRef:createEventTarget(),
    initApplication:async()=>{calls.push('app-init');},
    todayDate:()=>new Date(2026,11,20),
    dayKey:()=> '2026-12-20',
    createBackupSnapshot:()=>{},
    render:()=>{},
    showStartupError:error=>calls.push(error),
    setIntervalFn:()=>1,
    clearIntervalFn:()=>{}
  });
  await assert.rejects(startup.start(),/Protected storage unavailable/);
  assert.deepEqual(calls,['storage-start',failure]);
  startup.dispose();
  assert.equal(calls.at(-1),'dispose');
});

test('Application Startup can retry after initialization rejects',async()=>{
  await modulesReady;
  let attempts=0;
  let appInitializations=0;
  const startup=createApplicationStartupController({
    protectedStorageController:{
      start(){},
      async initialize(){
        attempts++;
        if(attempts===1) throw new Error('temporary vault startup failure');
      },
      startAutoLock(){},
      dispose(){}
    },
    documentRef:createEventTarget(),
    initApplication:async()=>{appInitializations++;},
    todayDate:()=>new Date(2026,11,20),
    dayKey:()=> '2026-12-20',
    createBackupSnapshot:async()=>{},
    render:()=>{},
    showStartupError:()=>{},
    setIntervalFn:()=>1,
    clearIntervalFn:()=>{}
  });
  await assert.rejects(startup.start(),/temporary vault startup failure/);
  assert.equal(startup.isStarted,false);
  assert.equal(await startup.start(),true);
  assert.equal(attempts,2);
  assert.equal(appInitializations,1);
  startup.dispose();
});

test('Application Startup day rollover is visibility-aware and disposal removes listeners',async()=>{
  await modulesReady;
  const documentRef=createEventTarget();
  const calls=[];
  const intervals=new Map();
  let nextId=1;
  let day='2026-12-20';
  const startup=createApplicationStartupController({
    protectedStorageController:{
      start:()=>{},
      initialize:async()=>{},
      startAutoLock:()=>{},
      dispose:()=>{}
    },
    documentRef,
    initApplication:async()=>{},
    todayDate:()=>new Date(day+'T12:00:00Z'),
    dayKey:date=>date.toISOString().slice(0,10),
    createBackupSnapshot:()=>calls.push('backup'),
    render:()=>calls.push('render'),
    showStartupError:()=>{},
    setIntervalFn:callback=>{
      const id=nextId++;
      intervals.set(id,callback);
      return id;
    },
    clearIntervalFn:id=>intervals.delete(id)
  });
  await startup.start();
  documentRef.visibilityState='hidden';
  documentRef.dispatch('visibilitychange');
  assert.deepEqual(calls,[]);
  documentRef.visibilityState='visible';
  documentRef.dispatch('visibilitychange');
  assert.deepEqual(calls,[]);
  day='2026-12-21';
  documentRef.dispatch('visibilitychange');
  assert.deepEqual(calls,['backup','render']);
  startup.dispose();
  documentRef.dispatch('visibilitychange');
  assert.deepEqual(calls,['backup','render']);
});
