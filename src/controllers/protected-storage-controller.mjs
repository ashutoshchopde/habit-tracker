'use strict';

const IDLE_TIMEOUT_MS=5*60*1000;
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
  const listeners=[];

  function ensureActive(){
    return !disposed;
  }

  function requireStorage(){
    const storage=getStorage();
    const methods=['getVaultStatus','initialize','flush','discardLockedVaultData'];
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

  async function lockAndReload(){
    if(disposed || locking) return false;
    locking=true;
    clearLockTimer();
    try{
      await requireStorage().flush();
    }catch(_error){
      // Storage records its own safe diagnostic. Reload still enforces the vault lock.
    }finally{
      reloadWindow();
    }
    return true;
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
      return;
    }
    if(hiddenAt!==null){
      const elapsed=now()-hiddenAt;
      hiddenAt=null;
      if(elapsed>=IDLE_TIMEOUT_MS){
        void lockAndReload();
        return;
      }
    }
    resetLockTimer();
  }

  function handlePageHide(){
    if(hiddenAt===null) hiddenAt=now();
    clearLockTimer();
  }

  function handlePageShow(){
    if(hiddenAt!==null){
      const elapsed=now()-hiddenAt;
      hiddenAt=null;
      if(elapsed>=IDLE_TIMEOUT_MS){
        void lockAndReload();
        return;
      }
    }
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
