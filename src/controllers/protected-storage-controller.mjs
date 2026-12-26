'use strict';

const IDLE_TIMEOUT_MS=5*60*1000;
const LOCK_FLUSH_TIMEOUT_MS=250;
const VAULT_METADATA_KEY='ht:__vault_meta:v1';

function validate(dependencies){
  if(!dependencies || typeof dependencies!=='object' || Array.isArray(dependencies)){
    throw new TypeError('Protected storage controller dependencies are required');
  }
  const functions=[
    'getStorage','recordDiagnostic','showToast','reloadWindow',
    'setTimeoutFn','clearTimeoutFn','now'
  ];
  for(const name of functions){
    if(typeof dependencies[name]!=='function'){
      throw new TypeError('Protected storage controller requires '+name);
    }
  }
  if(!dependencies.documentRef ||
      typeof dependencies.documentRef.addEventListener!=='function' ||
      typeof dependencies.documentRef.removeEventListener!=='function' ||
      !dependencies.windowRef ||
      typeof dependencies.windowRef.addEventListener!=='function' ||
      typeof dependencies.windowRef.removeEventListener!=='function'){
    throw new TypeError('Protected storage controller requires document and window event targets');
  }
  const view=dependencies.view;
  if(!view || typeof view.requestPassphrase!=='function' ||
      typeof view.showError!=='function' ||
      typeof view.closeUnlockScreen!=='function'){
    throw new TypeError('Protected storage controller requires the vault unlock view');
  }
}

export function createProtectedStorageController(dependencies){
  validate(dependencies);
  const {
    getStorage,view,documentRef,windowRef,recordDiagnostic,showToast,
    reloadWindow,setTimeoutFn,clearTimeoutFn,now
  }=dependencies;

  let disposed=false;
  let started=false;
  let initializationPromise=null;
  let autoLockStarted=false;
  let timer=null;
  let hiddenAt=null;
  let locking=false;
  let lockReloadRequested=false;
  const listeners=[];

  function ensureActive(){
    return !disposed;
  }

  function requireStorage(){
    const storage=getStorage();
    const methods=['getVaultStatus','initialize','discardLockedVaultData'];
    if(!storage || methods.some(name=>typeof storage[name]!=='function')){
      throw new TypeError('Protected storage interface is unavailable');
    }
    return storage;
  }

  function addListener(target,eventName,handler,options){
    target.addEventListener(eventName,handler,options);
    listeners.push({target,eventName,handler,options});
  }

  function removeListeners(){
    for(const item of listeners.splice(0)){
      item.target.removeEventListener(item.eventName,item.handler,item.options);
    }
  }

  function clearLockTimer(){
    if(timer===null) return false;
    clearTimeoutFn(timer);
    timer=null;
    return true;
  }

  let lockPromise=null;

  async function lockAndReload(){
    if(disposed) return false;
    if(lockPromise) return lockPromise;
    locking=true;
    clearLockTimer();
    if(!lockReloadRequested){
      // Cover previously rendered private content before waiting for any
      // persistence work or browser lifecycle transition.
      lockReloadRequested=true;
      view.showError('Your protected data is locked. Unlock to continue.');
    }
    lockPromise=(async()=>{
      try{
        const storage=requireStorage();
        if(typeof storage.lock!=='function') throw new TypeError('Protected storage lock operation is unavailable');
        await storage.lock({timeoutMs:LOCK_FLUSH_TIMEOUT_MS});
      }catch(_error){
        recordDiagnostic('vault-lock-failed');
      }finally{
        if(!disposed) reloadWindow();
        locking=false;
        lockPromise=null;
      }
      return true;
    })();
    return lockPromise;
  }

  function resetLockTimer(){
    if(disposed || !autoLockStarted || locking) return false;
    clearLockTimer();
    timer=setTimeoutFn(()=>{void lockAndReload();},IDLE_TIMEOUT_MS);
    return true;
  }

  function handleVisibilityChange(){
    if(documentRef.visibilityState==='hidden'){
      if(hiddenAt===null) hiddenAt=now();
      clearLockTimer();
      void lockAndReload();
      return;
    }
    hiddenAt=null;
    if(lockPromise) return;
    if(getStorage().isLocked){
      if(!lockReloadRequested){
        lockReloadRequested=true;
        view.showError('Your protected data is locked. Unlock to continue.');
      }
      // A reload requested while the page was entering the back-forward cache
      // may not have been applied. Reload again on resume so startup reinstalls
      // the passphrase form handler for this already-locked storage instance.
      reloadWindow();
      return;
    }
    resetLockTimer();
  }

  function handlePageHide(){
    if(hiddenAt===null) hiddenAt=now();
    clearLockTimer();
    void lockAndReload();
  }

  function handlePageShow(){
    if(lockPromise) return;
    if(getStorage().isLocked){
      if(!lockReloadRequested){
        lockReloadRequested=true;
        view.showError('Your protected data is locked. Unlock to continue.');
      }
      // A reload requested while the page was entering the back-forward cache
      // may not have been applied. Reload again on resume so startup reinstalls
      // the passphrase form handler for this already-locked storage instance.
      reloadWindow();
      return;
    }
    hiddenAt=null;
    resetLockTimer();
  }

  function start(){
    if(!ensureActive() || started) return false;
    const onVaultStateChange=()=>reloadWindow();
    const onStorage=event=>{
      if(event && event.key===VAULT_METADATA_KEY) reloadWindow();
    };
    const onStorageError=()=>showToast(
      'Could not save changes. Check available device storage and retry.'
    );
    addListener(windowRef,'habitvaultstatechange',onVaultStateChange);
    addListener(windowRef,'storage',onStorage);
    addListener(windowRef,'habitstorageerror',onStorageError);
    started=true;
    return true;
  }

  async function initialize(){
    if(!ensureActive()) throw new Error('Protected storage controller has been disposed.');
    if(initializationPromise) return initializationPromise;
    const operation=(async()=>{
      const storage=requireStorage();
      const vault=await storage.getVaultStatus();
      if(!ensureActive()) throw new Error('Protected storage initialization was cancelled.');
      if(vault && vault.unavailable){
        throw new Error(
          'This device contains protected data, but its original browser storage is unavailable. The app has not opened an unprotected fallback copy. Restore your encrypted backup in a browser profile where the original storage is available.'
        );
      }
      if(!vault || vault.enabled!==true){
        await storage.initialize();
        if(!ensureActive()) throw new Error('Protected storage initialization was cancelled.');
        view.closeUnlockScreen();
        return true;
      }

      let errorMessage='';
      while(ensureActive()){
        let passphrase=await view.requestPassphrase(errorMessage);
        if(typeof passphrase!=='string' || !passphrase){
          passphrase='';
          throw new Error('A device-vault passphrase is required to unlock protected data.');
        }
        try{
          await storage.initialize({passphrase});
          if(!ensureActive()) throw new Error('Protected storage initialization was cancelled.');
          view.closeUnlockScreen();
          return true;
        }catch(error){
          if(error && error.code==='VAULT_UNLOCK_FAILED'){
            errorMessage='Incorrect passphrase. Your protected data was not changed. Try again.';
            continue;
          }
          if(error && typeof error.code==='string' && error.code.startsWith('VAULT_')){
            view.showError(error.message || 'Protected data could not be unlocked.');
          }
          throw error;
        }finally{
          passphrase='';
        }
      }
      throw new Error('Protected storage initialization was cancelled.');
    })();
    initializationPromise=operation;
    try{
      return await operation;
    }catch(error){
      initializationPromise=null;
      throw error;
    }
  }

  function startAutoLock(){
    if(!ensureActive() || autoLockStarted || !getStorage().isVaultEnabled) return false;
    const activityEvents=['pointerdown','keydown','touchstart','wheel'];
    for(const eventName of activityEvents){
      addListener(documentRef,eventName,resetLockTimer,{passive:true});
    }
    addListener(documentRef,'visibilitychange',handleVisibilityChange);
    addListener(windowRef,'pageshow',handlePageShow);
    addListener(windowRef,'pagehide',handlePageHide);
    autoLockStarted=true;
    hiddenAt=null;
    locking=false;
    resetLockTimer();
    return true;
  }

  async function eraseLockedData(){
    if(!ensureActive()) throw new Error('Protected storage controller has been disposed.');
    try{
      await requireStorage().discardLockedVaultData();
    }catch(_error){
      recordDiagnostic('app-erasure-failed');
      throw new Error('Protected data could not be erased.');
    }
    reloadWindow();
    return true;
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    clearLockTimer();
    removeListeners();
    autoLockStarted=false;
    started=false;
    hiddenAt=null;
    if(typeof view.dispose==='function') view.dispose();
    return true;
  }

  return Object.freeze({
    start,
    initialize,
    startAutoLock,
    eraseLockedData,
    dispose,
    get isDisposed(){return disposed;},
    get isStarted(){return started;},
    get isAutoLockStarted(){return autoLockStarted;}
  });
}
