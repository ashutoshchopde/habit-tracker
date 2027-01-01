'use strict';

function validate(dependencies){
  if(!dependencies || typeof dependencies!=='object' || Array.isArray(dependencies)){
    throw new TypeError('Vault unlock view dependencies are required');
  }
  if(!dependencies.documentRef ||
      typeof dependencies.documentRef.getElementById!=='function' ||
      !dependencies.windowRef ||
      typeof dependencies.windowRef.requestAnimationFrame!=='function'){
    throw new TypeError('Vault unlock view requires document and window references');
  }
}

export function createVaultUnlockView(dependencies){
  validate(dependencies);
  const {documentRef,windowRef}=dependencies;
  let disposed=false;
  let pending=null;
  let recoveryWired=false;
  let eraseLockedData=null;
  let recoveryHandlers=null;

  function getNodes(){
    const form=documentRef.getElementById('vault-unlock-form');
    return {
      screen:documentRef.getElementById('vault-unlock'),
      form,
      submit:form&&typeof form.querySelector==='function'
        ?form.querySelector('[type="submit"]'):null,
      input:documentRef.getElementById('vault-unlock-passphrase'),
      error:documentRef.getElementById('vault-unlock-error'),
      trigger:documentRef.getElementById('vault-reset-trigger'),
      panel:documentRef.getElementById('vault-reset-confirm'),
      cancel:documentRef.getElementById('vault-reset-cancel'),
      confirm:documentRef.getElementById('vault-reset-confirm-button'),
      recoveryError:documentRef.getElementById('vault-reset-error')
    };
  }

  function setBackgroundInert(inert){
    for(const id of ['app','modal','system-dialog']){
      const element=documentRef.getElementById(id);
      if(!element) continue;
      if(inert) element.setAttribute('inert','');
      else element.removeAttribute('inert');
    }
  }

  function settlePending(error,value){
    if(!pending) return false;
    const active=pending;
    pending=null;
    active.form.removeEventListener('submit',active.onSubmit);
    if(error) active.reject(error);
    else active.resolve(value);
    return true;
  }

  function closeUnlockScreen(){
    const {screen,input,form,submit}=getNodes();
    if(screen) screen.hidden=true;
    if(input) input.value='';
    if(form) form.setAttribute('aria-busy','false');
    if(submit) submit.disabled=false;
    setBackgroundInert(false);
  }

  function attachRecovery(nodes){
    if(recoveryWired) return true;
    const {trigger,panel,cancel,confirm,recoveryError}=nodes;
    if(!trigger || !panel || !cancel || !confirm || !recoveryError) return false;

    const openRecovery=()=>{
      trigger.hidden=true;
      panel.hidden=false;
      recoveryError.textContent='';
      cancel.focus();
    };
    const closeRecovery=()=>{
      panel.hidden=true;
      trigger.hidden=false;
      trigger.focus();
    };
    const erase=async()=>{
      confirm.disabled=true;
      recoveryError.textContent='Erasing protected app data…';
      try{
        if(typeof eraseLockedData!=='function'){
          throw new Error('Locked-vault recovery is unavailable.');
        }
        await eraseLockedData();
      }catch(_error){
        recoveryError.textContent='Protected data could not be erased. Retry or use your browser site-data controls. The app has not opened an unprotected copy.';
        confirm.disabled=false;
      }
    };
    trigger.hidden=false;
    panel.hidden=true;
    trigger.addEventListener('click',openRecovery);
    cancel.addEventListener('click',closeRecovery);
    confirm.addEventListener('click',erase);
    recoveryHandlers={trigger,cancel,confirm,openRecovery,closeRecovery,erase};
    recoveryWired=true;
    return true;
  }

  function requestPassphrase(errorMessage=''){
    if(disposed){
      return Promise.reject(new Error('Vault unlock view has been disposed.'));
    }
    if(pending){
      return Promise.reject(new Error('A vault unlock request is already active.'));
    }
    const nodes=getNodes();
    const {screen,form,input,error,submit}=nodes;
    if(!screen || !form || !input || !error){
      return Promise.reject(new Error('The device-vault unlock interface is unavailable.'));
    }
    attachRecovery(nodes);
    screen.hidden=false;
    setBackgroundInert(true);
    error.textContent=String(errorMessage || '');
    input.value='';
    form.setAttribute('aria-busy','false');
    if(submit) submit.disabled=false;

    const promise=new Promise((resolve,reject)=>{
      const onSubmit=event=>{
        event.preventDefault();
        const passphrase=input.value;
        if(new TextEncoder().encode(passphrase).length>1024){
          error.textContent='Device-vault passphrases must be 1,024 UTF-8 bytes or fewer.';
          input.focus();
          return;
        }
        input.value='';
        error.textContent='Unlocking protected data…';
        form.setAttribute('aria-busy','true');
        if(submit) submit.disabled=true;
        // Keep the unlock surface visible while PBKDF2 and record authentication
        // run. The protected-storage controller closes it only after success.
        settlePending(null,passphrase);
      };
      pending={form,onSubmit,resolve,reject};
      form.addEventListener('submit',onSubmit);
      windowRef.requestAnimationFrame(()=>{
        if(!disposed && pending && pending.onSubmit===onSubmit) input.focus();
      });
    });
    return promise;
  }

  function showError(message){
    if(disposed) return false;
    const {screen,form,input,error,submit}=getNodes();
    if(!screen || !error) return false;
    screen.hidden=false;
    setBackgroundInert(true);
    if(form) form.setAttribute('aria-busy','false');
    if(submit) submit.disabled=false;
    error.textContent=String(message || 'Protected data could not be unlocked.');
    if(input) input.focus();
    return true;
  }

  function setEraseHandler(handler){
    if(handler!==null && typeof handler!=='function'){
      throw new TypeError('Vault recovery action must be a function');
    }
    eraseLockedData=handler;
    return true;
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    settlePending(new Error('Vault unlock view has been disposed.'));
    closeUnlockScreen();
    if(recoveryHandlers){
      const {trigger,cancel,confirm,openRecovery,closeRecovery,erase}=recoveryHandlers;
      trigger.removeEventListener('click',openRecovery);
      cancel.removeEventListener('click',closeRecovery);
      confirm.removeEventListener('click',erase);
      recoveryHandlers=null;
    }
    recoveryWired=false;
    eraseLockedData=null;
    return true;
  }

  return Object.freeze({
    requestPassphrase,
    showError,
    closeUnlockScreen,
    setEraseHandler,
    dispose,
    get isDisposed(){return disposed;}
  });
}
