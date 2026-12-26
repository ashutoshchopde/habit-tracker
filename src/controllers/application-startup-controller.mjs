'use strict';

function validate(dependencies){
  if(!dependencies || typeof dependencies!=='object' || Array.isArray(dependencies)){
    throw new TypeError('Application startup controller dependencies are required');
  }
  const functions=[
    'initApplication','todayDate','dayKey','createBackupSnapshot','render',
    'showStartupError','setIntervalFn','clearIntervalFn'
  ];
  for(const name of functions){
    if(typeof dependencies[name]!=='function'){
      throw new TypeError('Application startup controller requires '+name);
    }
  }
  const storageController=dependencies.protectedStorageController;
  if(!storageController ||
      typeof storageController.start!=='function' ||
      typeof storageController.initialize!=='function' ||
      typeof storageController.startAutoLock!=='function' ||
      typeof storageController.dispose!=='function'){
    throw new TypeError('Application startup controller requires ProtectedStorageController');
  }
  if(!dependencies.documentRef ||
      typeof dependencies.documentRef.addEventListener!=='function' ||
      typeof dependencies.documentRef.removeEventListener!=='function'){
    throw new TypeError('Application startup controller requires a document event target');
  }
}

export function createApplicationStartupController(dependencies){
  validate(dependencies);
  const {
    protectedStorageController,documentRef,initApplication,todayDate,dayKey,
    createBackupSnapshot,render,showStartupError,setIntervalFn,clearIntervalFn
  }=dependencies;

  let disposed=false;
  let startPromise=null;
  let dayRolloverStarted=false;
  let dayRolloverTimer=null;
  let lastDayKey='';

  function checkDayRollover(){
    if(disposed || documentRef.visibilityState!=='visible') return false;
    const currentDayKey=dayKey(todayDate());
    if(currentDayKey===lastDayKey) return false;
    lastDayKey=currentDayKey;
    try{
      void Promise.resolve(createBackupSnapshot()).catch(()=>{});
    }catch{/* A day-rollover backup is best-effort and must not block rendering. */}
    render();
    return true;
  }

  function markRendered(){
    if(disposed) return false;
    lastDayKey=dayKey(todayDate());
    return true;
  }

  function startDayRollover(){
    if(disposed || dayRolloverStarted) return false;
    if(!lastDayKey) markRendered();
    documentRef.addEventListener('visibilitychange',checkDayRollover);
    dayRolloverTimer=setIntervalFn(checkDayRollover,60000);
    dayRolloverStarted=true;
    return true;
  }

  function start(){
    if(disposed) return Promise.reject(new Error('Application startup controller has been disposed.'));
    if(startPromise) return startPromise;
    protectedStorageController.start();
    const attempt=(async()=>{
      try{
        await protectedStorageController.initialize();
        if(disposed) throw new Error('Application startup was cancelled.');
        await initApplication();
        if(disposed) throw new Error('Application startup was cancelled.');
        protectedStorageController.startAutoLock();
        startDayRollover();
        return true;
      }catch(error){
        if(!disposed) showStartupError(error);
        throw error;
      }
    })();
    startPromise=attempt;
    void attempt.catch(()=>{
      if(!disposed&&startPromise===attempt) startPromise=null;
    });
    return attempt;
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    if(dayRolloverTimer!==null){
      clearIntervalFn(dayRolloverTimer);
      dayRolloverTimer=null;
    }
    if(dayRolloverStarted){
      documentRef.removeEventListener('visibilitychange',checkDayRollover);
      dayRolloverStarted=false;
    }
    protectedStorageController.dispose();
    return true;
  }

  return Object.freeze({
    start,
    checkDayRollover,
    markRendered,
    startDayRollover,
    dispose,
    get isDisposed(){return disposed;},
    get isStarted(){return startPromise!==null;},
    get isDayRolloverStarted(){return dayRolloverStarted;}
  });
}
