'use strict';

import { MAX_BACKUP_FILE_BYTES, MAX_ENCRYPTED_BACKUP_PLAINTEXT_BYTES, parseBoundedJson } from '../utils/bounded-json.mjs';

const MAX_IMPORT_BYTES=MAX_BACKUP_FILE_BYTES;
const MAX_EXPORT_BYTES=MAX_IMPORT_BYTES;
const BACKUP_INTERVAL_MS=86400000;
const MIN_PASSWORD_LENGTH=12;
const MAX_WIDGET_SNAPSHOT_BYTES=100_000;

function validate(dependencies){
  if(!dependencies||typeof dependencies!=='object'||Array.isArray(dependencies)){
    throw new TypeError('Backup controller dependencies are required');
  }
  const functions=[
    'getHabits','createSnapshot','validateImport','applyImport','saveExportFile',
    'flushStorage','encryptData','decryptData','getModalHost','createFileInput',
    'captureModalFocusRestore','showModal','hideModal','showAppPrompt',
    'showAppConfirm','showAppAlert','showToast','recordDiagnostic','rerender',
    'eraseAllData','schedule','createWidgetSnapshot','FileCtor','downloadWidgetSnapshot'
  ];
  for(const name of functions){
    if(typeof dependencies[name]!=='function') throw new TypeError('Backup controller requires '+name);
  }
  if(!dependencies.store||typeof dependencies.store.writeSnapshot!=='function'||
    typeof dependencies.store.lastSavedAt!=='function'){
    throw new TypeError('Backup controller requires a backup store');
  }
  if(!dependencies.inspector||typeof dependencies.inspector.inspectSlot!=='function'||
    typeof dependencies.inspector.getHealth!=='function'||
    typeof dependencies.inspector.formatSize!=='function'){
    throw new TypeError('Backup controller requires a backup inspector');
  }
  if(!dependencies.storage||typeof dependencies.storage.getItem!=='function'||
    typeof dependencies.storage.removeItem!=='function'){
    throw new TypeError('Backup controller requires storage status access');
  }
  if(!dependencies.view||typeof dependencies.view.renderExportSheet!=='function'||
    typeof dependencies.view.renderRestoreCenter!=='function'){
    throw new TypeError('Backup controller requires export and restore views');
  }
  if(typeof dependencies.el!=='function') throw new TypeError('Backup controller requires an element factory');
  if(typeof dependencies.FileReaderCtor!=='function') throw new TypeError('Backup controller requires a FileReader constructor');
  if(!dependencies.keys||typeof dependencies.keys.latestKey!=='string'||
    typeof dependencies.keys.previousKey!=='string'||typeof dependencies.keys.failedKey!=='string'){
    throw new TypeError('Backup controller requires backup storage keys');
  }
  if(!dependencies.navigator||typeof dependencies.navigator!=='object'){
    throw new TypeError('Backup controller requires browser sharing capabilities');
  }
}

export function createBackupController(dependencies){
  validate(dependencies);
  const {
    store,inspector,storage,keys,view,el,getHabits,createSnapshot,
    validateImport,applyImport,saveExportFile,flushStorage,encryptData,
    decryptData,getModalHost,createFileInput,FileReaderCtor,
    captureModalFocusRestore,showModal,hideModal,showAppPrompt,
    showAppConfirm,showAppAlert,showToast,recordDiagnostic,rerender,
    eraseAllData,schedule,navigator,createWidgetSnapshot,FileCtor,downloadWidgetSnapshot,now=Date.now
  }=dependencies;
  let disposed=false;

  function active(){return !disposed;}
  function lastSavedAt(){
    return active()?store.lastSavedAt():0;
  }
  function writeSnapshot(){
    if(!active()) return Promise.resolve(false);
    return store.writeSnapshot(()=>createSnapshot());
  }
  async function checkAutoBackup(){
    if(!active()) return false;
    if(now()-store.lastSavedAt()<=BACKUP_INTERVAL_MS) return false;
    return writeSnapshot();
  }
  function inspectSlot(key,label){
    if(!active()) return null;
    return inspector.inspectSlot(key,label);
  }
  function getBackupHealth(){
    if(!active()) return null;
    return inspector.getHealth(getHabits());
  }
  function formatBackupSize(bytes){
    return inspector.formatSize(bytes);
  }

  async function savePlain(){
    if(!active()) return null;
    try{
      await flushStorage();
      if(!active()) return null;
      const snapshot=await createSnapshot();
      const serialized=JSON.stringify(snapshot,null,2);
      const exportBytes=new TextEncoder().encode(serialized).length;
      if(exportBytes>MAX_EXPORT_BYTES){
        await showAppAlert(
          'This backup exceeds the 3,100,000-byte backup file limit. Reduce stored history and try again.',
          {title:'Backup too large'}
        );
        return null;
      }
      const file=saveExportFile(serialized);
      showToast('Backup saved');
      rerender();
      return file;
    }catch(_error){
      showToast('Could not save all changes. Please try again.');
      return null;
    }
  }

  async function saveEncrypted(password,confirmation,focus){
    if(!active()) return null;
    if(!password){
      showToast('Enter a password');
      if(focus&&typeof focus.password==='function') focus.password();
      return null;
    }
    if(password.trim().length<MIN_PASSWORD_LENGTH){
      showToast('Use at least 12 characters for an encrypted-backup password (excluding leading/trailing spaces)');
      if(focus&&typeof focus.password==='function') focus.password();
      return null;
    }
    if(password!==confirmation){
      showToast('Passwords do not match');
      if(focus&&typeof focus.confirmation==='function') focus.confirmation();
      return null;
    }
    try{
      await flushStorage();
      if(!active()) return null;
    }catch(_error){
      showToast('Could not save all changes. Please try again.');
      return null;
    }
    const MAX_ENCRYPTED_PLAINTEXT_BYTES = MAX_ENCRYPTED_BACKUP_PLAINTEXT_BYTES;
    const WARN_ENCRYPTED_PLAINTEXT_BYTES = Math.floor(MAX_ENCRYPTED_PLAINTEXT_BYTES * 0.8);
    const snapshot = await createSnapshot();
    const serialized = JSON.stringify(snapshot);
    const payloadBytes = new TextEncoder().encode(serialized).length;
    if(payloadBytes > MAX_ENCRYPTED_PLAINTEXT_BYTES){
      await showAppAlert(
        'This backup exceeds the ~2.25 MB encrypted-backup limit. Export an unencrypted JSON backup or reduce stored history.',
        {title:'Backup too large for encryption'}
      );
      return null;
    }
    try{
      const encrypted=await encryptData(serialized,password);
      if(!active()) return null;
      const encryptedSerialized=JSON.stringify(encrypted,null,2);
      const encryptedBytes=new TextEncoder().encode(encryptedSerialized).length;
      if(encryptedBytes>MAX_EXPORT_BYTES){
        await showAppAlert(
          'This encrypted backup exceeds the 3,100,000-byte backup file limit. Reduce stored history and try again.',
          {title:'Backup too large'}
        );
        return null;
      }
      const file=saveExportFile(encryptedSerialized);
      if(payloadBytes >= WARN_ENCRYPTED_PLAINTEXT_BYTES){
        showToast('Encrypted backup saved (approaching the ~2.25 MB encrypted-backup limit)');
      }else{
        showToast('Encrypted backup saved');
      }
      rerender();
      return file;
    }catch(_error){
      recordDiagnostic('app-backup-failed');
      await showAppAlert('Encryption failed.',{title:'Encryption failed'});
      return null;
    }
  }

  async function shareFile(file){
    if(!active()) return false;
    if(!file){
      showToast('Save the backup before sharing it');
      return false;
    }
    if(!(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]}))){
      showToast('Sharing is not available in this browser');
      return false;
    }
    try{
      await navigator.share({files:[file],title:'Habit Tracker Backup'});
      return true;
    }catch(error){
      if(error&&error.name==='AbortError') showToast('Share cancelled');
      else showToast('Could not open the share sheet');
      return false;
    }
  }

  function exportWidgetSnapshot(){
    if(!active()) return false;
    try{
      // Build synchronously and invoke Web Share before returning to preserve
      // the transient user activation required by iOS Safari.
      const snapshot=createWidgetSnapshot();
      const serialized=JSON.stringify(snapshot);
      const bytes=new TextEncoder().encode(serialized).length;
      if(bytes>MAX_WIDGET_SNAPSHOT_BYTES){
        showToast('Widget snapshot is too large to share');
        return false;
      }
      const filename='habit-tracker-widget-'+snapshot.dateKey+'.json';
      const file=new FileCtor([serialized],filename,{type:'application/json'});
      if(typeof navigator.share==='function' && typeof navigator.canShare==='function' &&
          navigator.canShare({files:[file]})){
        const sharing=navigator.share({files:[file],title:'Habit Tracker Widget Snapshot'});
        Promise.resolve(sharing).then(()=>{
          if(active()) showToast('Widget snapshot shared');
        }).catch(error=>{
          if(!active()) return;
          if(error&&error.name==='AbortError') showToast('Share cancelled');
          else showToast('Could not share widget snapshot');
        });
        return true;
      }
      downloadWidgetSnapshot(serialized,filename);
      showToast('Widget snapshot downloaded');
      return true;
    }catch(_error){
      recordDiagnostic('app-widget-snapshot-failed');
      showToast('Could not create widget snapshot');
      return false;
    }
  }

  async function openExportSheet(){
    if(!active()) return false;
    await writeSnapshot();
    if(!active()) return false;
    captureModalFocusRestore();
    await view.renderExportSheet(getModalHost(),{
      el,
      onCancel:()=>{if(active()) hideModal();},
      onSavePlain:savePlain,
      onSaveEncrypted:saveEncrypted,
      onShare:shareFile
    });
    showModal();
    return true;
  }

  function readFile(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReaderCtor();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(new Error('Backup file could not be read'));
      reader.readAsText(file);
    });
  }

  async function importFile(file){
    if(!active()||!file) return false;
    if(file.size>MAX_IMPORT_BYTES){
      await showAppAlert('File too large (max 3,100,000 bytes).',{title:'File too large'});
      return false;
    }
    try{
      let parsed=parseBoundedJson(await readFile(file),{maxBytes:MAX_IMPORT_BYTES});
      if(!active()) return false;
      if(parsed&&parsed.encrypted){
        const password=await showAppPrompt('Enter the password used to encrypt this backup.',{
          title:'Encrypted backup',inputType:'password',inputLabel:'Password',
          confirmLabel:'Unlock',cancelLabel:'Cancel'
        });
        if(!active()||!password) return false;
        try{
          const plaintext=await decryptData(parsed,password);
          if(!active()) return false;
          parsed=parseBoundedJson(plaintext,{maxBytes:MAX_ENCRYPTED_BACKUP_PLAINTEXT_BYTES});
        }catch(_error){
          if(!active()) return false;
          await showAppAlert('Incorrect password or corrupt file.',{title:'Unable to unlock backup'});
          return false;
        }
      }
      const clean=validateImport(parsed);
      if(!clean) throw new TypeError('Invalid backup file format');
      const replaceCurrent=await showAppConfirm(
        'Replace all current data with the imported file?',
        {title:'Replace data?',confirmLabel:'Replace',cancelLabel:'Keep current data',destructive:true}
      );
      if(!active()||!replaceCurrent) return false;
      if(!await writeSnapshot()){
        await showAppAlert(
          'A safety backup could not be created. Import was cancelled to protect your current data.',
          {title:'Import cancelled'}
        );
        return false;
      }
      if(!active()) return false;
      return await applyImport(clean)===true;
    }catch(_error){
      if(!active()) return false;
      recordDiagnostic('app-backup-failed');
      await showAppAlert(
        'This backup file could not be imported. Check that it is a valid Habit Tracker backup and try again.',
        {title:'Import failed'}
      );
      return false;
    }
  }

  function importFromFile(){
    if(!active()) return false;
    const input=createFileInput();
    input.type='file';
    input.accept='application/json';
    input.addEventListener('change',()=>{
      if(!active()) return;
      const file=input.files&&input.files[0];
      if(file) void importFile(file);
    });
    input.click();
    return true;
  }

  async function restoreSnapshot(key,label){
    if(!active()) return false;
    const snapshot=inspectSlot(key,label);
    if(!snapshot||!snapshot.valid||!snapshot.clean){
      showToast(snapshot&&snapshot.available
        ? 'This snapshot is damaged and cannot be restored'
        : 'No snapshot available');
      return false;
    }
    const description=snapshot.habitCount+' habits, '+snapshot.todoCount+' To-Do items, '+
      snapshot.completionMonths+' completion months and '+snapshot.noteCount+' notes';
    const shouldRestore=await showAppConfirm(
      'Overwrite current data with '+label.toLowerCase()+'? Snapshot contains '+description+
      '. A safety snapshot of your current data will be created first.',
      {title:'Restore snapshot?',confirmLabel:'Restore',cancelLabel:'Keep current data',destructive:true}
    );
    if(!active()||!shouldRestore) return false;
    if(!await writeSnapshot()){
      await showAppAlert(
        'A safety backup could not be created. Restore was cancelled to protect your current data.',
        {title:'Restore cancelled'}
      );
      return false;
    }
    if(!active()) return false;
    hideModal();
    return await applyImport(snapshot.clean)===true;
  }

  async function openRestoreCenter(){
    if(!active()) return false;
    captureModalFocusRestore();
    const slots=[
      inspectSlot(keys.latestKey,'Latest snapshot'),
      inspectSlot(keys.previousKey,'Previous snapshot')
    ];
    await view.renderRestoreCenter(getModalHost(),{
      el,
      slots,
      formatSize:bytes=>formatBackupSize(bytes),
      onCancel:()=>{if(active()) hideModal();},
      onRestore:(key,label)=>restoreSnapshot(key,label)
    });
    if(!active()) return false;
    showModal();
    return true;
  }

  async function eraseAll(){
    if(!active()) return false;
    const confirmed=await showAppConfirm(
      'This permanently deletes all habits, To-Do items, notes, completion and activity history, saved quick-log favourites, preferences, and both automatic restore points from this browser. Downloaded or shared backup files outside the app are not deleted.',
      {title:'Erase all data?',confirmLabel:'Erase all data',cancelLabel:'Keep my data',destructive:true}
    );
    if(!active()||!confirmed) return false;
    const erased=await eraseAllData();
    if(!active()) return false;
    if(erased){
      showToast('All Habit Tracker data on this device was erased');
      return true;
    }
    await showAppAlert(
      'The app could not confirm that all data was erased. Please retry or remove this site’s stored data in your browser settings.',
      {title:'Erasure not completed'}
    );
    return false;
  }

  function showPendingFailureNotice(){
    if(!active()||!storage.getItem(keys.failedKey)) return false;
    storage.removeItem(keys.failedKey);
    schedule(()=>{
      if(active()) showToast(
        'Auto-backup storage is full — export a file to protect your data',
        'Export',
        ()=>openExportSheet()
      );
    },600);
    return true;
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    return true;
  }

  return Object.freeze({
    createSnapshot:writeSnapshot,
    lastSavedAt,
    checkAutoBackup,
    inspectSlot,
    getBackupHealth,
    formatBackupSize,
    openExportSheet,
    exportWidgetSnapshot,
    importFromFile,
    importFile,
    restoreSnapshot,
    openRestoreCenter,
    eraseAll,
    showPendingFailureNotice,
    dispose,
    get isDisposed(){return disposed;}
  });
}

