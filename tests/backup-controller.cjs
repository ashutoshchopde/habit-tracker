'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');

let createBackupController,cryptoApi,maxEncryptedBackupPlaintextBytes,maxBackupFileBytes;
const controllerReady=Promise.all([
  import('../src/controllers/backup-controller.mjs'),
  import('../src/utils/backup-crypto.mjs'),
  import('../src/utils/bounded-json.mjs')
]).then(([controller,crypto,bounds])=>{
  createBackupController=controller.createBackupController;
  cryptoApi=crypto.BackupCrypto;
  maxEncryptedBackupPlaintextBytes=bounds.MAX_ENCRYPTED_BACKUP_PLAINTEXT_BYTES;
  maxBackupFileBytes=bounds.MAX_BACKUP_FILE_BYTES;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await controllerReady;
  return callback();
});

function createHarness(overrides={}){
  const calls=[];
  const scheduled=[];
  const notices=[];
  const alerts=[];
  const prompts=[];
  const confirmations=[];
  const applied=[];
  const saved=[];
  const writes=[];
  let timestamp=1_000;
  let fileInput=null;
  const snapshot={app:'habit-tracker',meta:{habits:[{id:'h1'}]}};
  const createSnapshot=overrides.createSnapshot||(()=>snapshot);
  const storageValues=new Map();
  const view={
    renderExportSheet(_host,context){calls.push(['renderExportSheet']);this.exportContext=context;},
    renderRestoreCenter(_host,context){calls.push(['renderRestoreCenter']);this.restoreContext=context;}
  };
  const store={
    async writeSnapshot(sourceValue){
      writes.push(sourceValue);
      if(overrides.writePromise) await overrides.writePromise;
      if(overrides.writeResult===false) return false;
      if(typeof sourceValue==='function') await sourceValue();
      return true;
    },
    lastSavedAt(){return timestamp;}
  };
  const inspector={
    inspectSlot(key,label){
      calls.push(['inspectSlot',key,label]);
      return overrides.slots?.[key] || {key,label,available:false,valid:false,clean:null};
    },
    getHealth(habits){calls.push(['getHealth',habits]);return {activeHabits:habits.length};},
    formatSize(bytes){return bytes+' B';}
  };
  class FakeReader{
    readAsText(file){
      this.result=file.content;
      queueMicrotask(()=>this.onload&&this.onload());
    }
  }
  let eraseCalls=0;
  const downloads=[];
  class FakeFile{
    constructor(parts,name,options={}){this.content=parts.join('');this.name=name;this.type=options.type||'';this.size=Buffer.byteLength(this.content,'utf8');}
  }
  const dependencies={
    store,inspector,storage:{
      getItem:key=>storageValues.get(key)||null,
      removeItem:key=>storageValues.delete(key)
    },
    keys:{latestKey:'latest',previousKey:'previous',failedKey:'failed'},
    view,el(){},getHabits:()=>[{id:'h1'}],createSnapshot,
    validateImport:value=>value&&value.valid?{clean:true,payload:value}:null,
    applyImport:async value=>{applied.push(value);return true;},
    saveExportFile:json=>{const file={json};saved.push(file);return file;},
    createWidgetSnapshot:overrides.createWidgetSnapshot||(()=>({type:'habit-tracker.widget-snapshot',dateKey:'2026-12-27',dailyHabits:[],weeklyHabits:[]})),
    FileCtor:FakeFile,
    downloadWidgetSnapshot:(json,filename)=>downloads.push({json,filename}),
    flushStorage:async()=>{calls.push(['flush']);if(overrides.flushError) throw new Error('flush failed');},
    encryptData:async(contents,password)=>({encrypted:true,contents,password}),
    decryptData:overrides.decryptData||(async(_payload,password)=>{
      if(password!=='right password') throw new Error('unlock failed');
      return JSON.stringify({valid:true,fromEncrypted:true});
    }),
    getModalHost:()=>({}),createFileInput:()=>{fileInput={addEventListener(_name,fn){this.change=fn;},click(){calls.push(['inputClick']);}};return fileInput;},
    FileReaderCtor:FakeReader,captureModalFocusRestore:()=>calls.push(['captureFocus']),
    showModal:()=>calls.push(['showModal']),hideModal:()=>calls.push(['hideModal']),
    showAppPrompt:async(...args)=>{prompts.push(args);return overrides.password??'right password';},
    showAppConfirm:async(...args)=>{confirmations.push(args);return overrides.confirmation??true;},
    showAppAlert:async(...args)=>{alerts.push(args);},
    showToast:(...args)=>notices.push(args),recordDiagnostic:code=>calls.push(['diagnostic',code]),
    rerender:()=>calls.push(['rerender']),eraseAllData:async()=>{eraseCalls++;return overrides.eraseResult??true;},
    schedule:(callback,delay)=>scheduled.push({callback,delay}),
    navigator:overrides.navigator||{},
    now:()=>overrides.now??100_000_000
  };
  const controller=createBackupController(dependencies);
  return {controller,calls,scheduled,notices,alerts,prompts,confirmations,applied,saved,writes,downloads,storageValues,view,dependencies,getFileInput:()=>fileInput,setTimestamp:value=>{timestamp=value;},get eraseCalls(){return eraseCalls;}};
}

test('controller rejects missing explicit dependencies',()=>{
  assert.throws(()=>createBackupController({}),/requires getHabits/);
});

test('automatic backup runs only after the configured daily interval and delegates snapshot creation to the store',async()=>{
  const h=createHarness();
  h.setTimestamp(100_000_000-86400001);
  assert.equal(await h.controller.checkAutoBackup(),true);
  assert.equal(h.writes.length,1);
  assert.equal(typeof h.writes[0],'function','the store receives a snapshot supplier callback');
  const h2=createHarness();
  h2.setTimestamp(100_000_000-86400000);
  assert.equal(await h2.controller.checkAutoBackup(),false);
  assert.equal(h2.writes.length,0);
});

test('export sheet delegates markup and plain/encrypted save actions to controller workflows',async()=>{
  const h=createHarness({navigator:{
    canShare:()=>true,
    share:async value=>{h.calls.push(['share',value.title]);}
  }});
  assert.equal(await h.controller.openExportSheet(),true);
  assert.ok(h.calls.some(call=>call[0]==='captureFocus'));
  assert.ok(h.calls.some(call=>call[0]==='showModal'));
  const context=h.view.exportContext;
  const plain=await context.onSavePlain();
  assert.equal(JSON.parse(plain.json).app,'habit-tracker');
  assert.ok(h.notices.some(item=>item[0]==='Backup saved'));
  const encrypted=await context.onSaveEncrypted('too short','too short');
  assert.equal(encrypted,null);
  const mismatch=await context.onSaveEncrypted('a sufficiently long password','different password');
  assert.equal(mismatch,null);
  const secure=await context.onSaveEncrypted('a sufficiently long password','a sufficiently long password');
  assert.equal(JSON.parse(secure.json).encrypted,true);
  assert.equal(JSON.parse(secure.json).password,'a sufficiently long password');
  assert.equal(await context.onShare(secure),true);
  assert.ok(h.calls.some(call=>call[0]==='share'));
});

test('widget snapshot invokes the native share sheet synchronously without touching full backup state',()=>{
  let shared=null;
  const h=createHarness({navigator:{
    canShare:value=>value.files?.[0]?.name==='habit-tracker-widget-2026-12-27.json',
    share:value=>{shared=value;return Promise.resolve();}
  }});
  assert.equal(h.controller.exportWidgetSnapshot(),true);
  assert.equal(shared.title,'Habit Tracker Widget Snapshot');
  assert.equal(shared.files[0].type,'application/json');
  assert.equal(JSON.parse(shared.files[0].content).type,'habit-tracker.widget-snapshot');
  assert.equal(h.writes.length,0,'widget export must not write a full backup snapshot');
  assert.equal(h.saved.length,0,'widget export must not update backup restore points');
  assert.equal(h.downloads.length,0);
});

test('widget snapshot falls back to a direct download when file sharing is unavailable',()=>{
  const h=createHarness({navigator:{}});
  assert.equal(h.controller.exportWidgetSnapshot(),true);
  assert.equal(h.downloads.length,1);
  assert.equal(h.downloads[0].filename,'habit-tracker-widget-2026-12-27.json');
  assert.equal(JSON.parse(h.downloads[0].json).type,'habit-tracker.widget-snapshot');
  assert.equal(h.saved.length,0);
});

test('widget snapshot refuses oversized exports and records snapshot failures without mutation',()=>{
  const oversized=createHarness({createWidgetSnapshot:()=>({dateKey:'2026-12-27',data:'x'.repeat(110_000)})});
  assert.equal(oversized.controller.exportWidgetSnapshot(),false);
  assert.equal(oversized.downloads.length,0);
  const failed=createHarness({createWidgetSnapshot:()=>{throw new Error('snapshot unavailable');}});
  assert.equal(failed.controller.exportWidgetSnapshot(),false);
  assert.ok(failed.calls.some(call=>call[0]==='diagnostic'&&call[1]==='app-widget-snapshot-failed'));
  assert.equal(failed.writes.length,0);
});

test('export flush failure does not create a file or report a successful save',async()=>{
  const h=createHarness({flushError:true});
  await h.controller.openExportSheet();
  const file=await h.view.exportContext.onSavePlain();
  assert.equal(file,null);
  assert.equal(h.saved.length,0);
  assert.ok(h.notices.some(item=>/Could not save all changes/.test(item[0])));
});

test('JSON import confirms replacement, takes a safety snapshot and then delegates the transactional apply',async()=>{
  const h=createHarness();
  assert.equal(await h.controller.importFile({size:10,content:JSON.stringify({valid:true})}),true);
  assert.equal(h.writes.length,1);
  assert.equal(h.applied.length,1);
  assert.equal(h.applied[0].clean,true);
  assert.equal(h.confirmations.length,1);
});

test('backup file size limit accommodates the complete encrypted JSON envelope',async()=>{
  const maxBytes=3_100_000;
  const accepted=createHarness();
  assert.equal(await accepted.controller.importFile({
    size:maxBytes,
    content:JSON.stringify({valid:true})
  }),true,'a backup at the shared file-size limit should be accepted');
  const rejected=createHarness();
  assert.equal(await rejected.controller.importFile({
    size:maxBytes+1,
    content:JSON.stringify({valid:true})
  }),false,'a backup beyond the shared file-size limit must be rejected');
  assert.equal(rejected.applied.length,0);
  assert.equal(rejected.alerts.at(-1)[1].title,'File too large');
  assert.match(rejected.alerts.at(-1)[0],/3,100,000 bytes/);
});

test('plain export refuses to create a backup larger than the matching import limit',async()=>{
  const h=createHarness({createSnapshot:()=>({payload:'x'.repeat(3_100_001)})});
  await h.controller.openExportSheet();
  assert.equal(await h.view.exportContext.onSavePlain(),null);
  assert.equal(h.saved.length,0);
  assert.equal(h.alerts.at(-1)[1].title,'Backup too large');
});

test('encrypted import prompts for a password and rejects an incorrect password without applying data',async()=>{
  const h=createHarness({password:'wrong password'});
  const encrypted=JSON.stringify({encrypted:true,version:3});
  assert.equal(await h.controller.importFile({size:encrypted.length,content:encrypted}),false);
  assert.equal(h.prompts.length,1);
  assert.equal(h.applied.length,0);
  assert.ok(h.alerts.some(item=>item[1]?.title==='Unable to unlock backup'));
});

test('import rejects deeply nested JSON before confirmation or mutation',async()=>{
  const nested='['.repeat(65)+'0'+']'.repeat(65);
  const h=createHarness();
  assert.equal(await h.controller.importFile({size:Buffer.byteLength(nested,'utf8'),content:nested}),false);
  assert.equal(h.confirmations.length,0);
  assert.equal(h.applied.length,0);
  assert.equal(h.alerts.at(-1)[1].title,'Import failed');
});

test('encrypted import applies the structural guard to decrypted plaintext',async()=>{
  const nested='['.repeat(65)+'0'+']'.repeat(65);
  const h=createHarness({decryptData:async()=>nested});
  const encrypted=JSON.stringify({encrypted:true,version:3});
  assert.equal(await h.controller.importFile({size:Buffer.byteLength(encrypted,'utf8'),content:encrypted}),false);
  assert.equal(h.prompts.length,1);
  assert.equal(h.confirmations.length,0);
  assert.equal(h.applied.length,0);
  assert.equal(h.alerts.at(-1)[1].title,'Unable to unlock backup');
});

test('import is stopped when the safety snapshot cannot be committed',async()=>{
  const h=createHarness({writeResult:false});
  assert.equal(await h.controller.importFile({size:10,content:JSON.stringify({valid:true})}),false);
  assert.equal(h.applied.length,0);
  assert.equal(h.alerts.at(-1)[1].title,'Import cancelled');
});

test('restore requires a verified snapshot, confirmation and a fresh safety copy',async()=>{
  const h=createHarness({slots:{
    latest:{key:'latest',label:'Latest snapshot',available:true,valid:true,clean:{from:'latest'},habitCount:2,todoCount:1,completionMonths:3,noteCount:4,activeHabits:2,archivedHabits:0,sizeBytes:90}
  }});
  await h.controller.openRestoreCenter();
  assert.equal(h.view.restoreContext.slots.length,2);
  assert.equal(await h.view.restoreContext.onRestore('latest','Latest snapshot'),true);
  assert.equal(h.applied[0].from,'latest');
  assert.ok(h.calls.some(call=>call[0]==='hideModal'));
  const h2=createHarness();
  assert.equal(await h2.controller.restoreSnapshot('missing','Missing'),false);
  assert.ok(h2.notices.some(item=>item[0]==='No snapshot available'));
});

test('restore preserves the open Backup Center when a safety snapshot cannot be created',async()=>{
  const h=createHarness({writeResult:false,slots:{
    latest:{key:'latest',label:'Latest snapshot',available:true,valid:true,clean:{from:'latest'},habitCount:1,todoCount:0,completionMonths:0,noteCount:0}
  }});
  assert.equal(await h.controller.restoreSnapshot('latest','Latest snapshot'),false);
  assert.equal(h.applied.length,0);
  assert.equal(h.calls.some(call=>call[0]==='hideModal'),false);
  assert.equal(h.alerts.at(-1)[1].title,'Restore cancelled');
});

test('erase confirmation delegates actual erasure and reports the outcome',async()=>{
  const h=createHarness();
  assert.equal(await h.controller.eraseAll(),true);
  assert.ok(h.confirmations[0][1].destructive);
  assert.ok(h.notices.some(item=>item[0]==='All Habit Tracker data on this device was erased'));
  const cancelled=createHarness({confirmation:false});
  assert.equal(await cancelled.controller.eraseAll(),false);
  assert.equal(cancelled.eraseCalls,0);
});

test('backup failure marker is consumed once and shows an export recovery action',()=>{
  const h=createHarness();
  h.storageValues.set('failed','1');
  assert.equal(h.controller.showPendingFailureNotice(),true);
  assert.equal(h.storageValues.has('failed'),false);
  assert.equal(h.scheduled[0].delay,600);
  h.scheduled[0].callback();
  assert.equal(h.notices.at(-1)[0],'Auto-backup storage is full — export a file to protect your data');
  assert.equal(typeof h.notices.at(-1)[2],'function');
  assert.equal(h.controller.showPendingFailureNotice(),false);
});

test('controller instances are isolated and disposal prevents further service calls',async()=>{
  const first=createHarness(),second=createHarness();
  assert.equal(await first.controller.openExportSheet(),true);
  assert.equal(second.calls.length,0);
  assert.equal(first.controller.dispose(),true);
  assert.equal(first.controller.dispose(),false);
  const count=first.calls.length;
  assert.equal(await first.controller.openExportSheet(),false);
  assert.equal(await first.controller.createSnapshot(),false);
  assert.equal(first.calls.length,count);
  assert.equal(first.controller.isDisposed,true);
});

test('disposing during asynchronous sheet preparation prevents a late modal render',async()=>{
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const h=createHarness({writePromise:pending});
  const opening=h.controller.openExportSheet();
  await Promise.resolve();
  h.controller.dispose();
  release(true);
  assert.equal(await opening,false);
  assert.equal(h.calls.some(call=>call[0]==='renderExportSheet'),false);
  assert.equal(h.calls.some(call=>call[0]==='showModal'),false);
});

test('near-maximum encrypted backup completes the real AES-GCM import round-trip within both byte limits',async()=>{
  const prefix='{"valid":true,"payload":"';
  const suffix='"}';
  const paddingBytes=maxEncryptedBackupPlaintextBytes-
    Buffer.byteLength(prefix+suffix,'utf8');
  assert.ok(paddingBytes>0);
  const plaintext=prefix+'x'.repeat(paddingBytes)+suffix;
  assert.equal(Buffer.byteLength(plaintext,'utf8'),maxEncryptedBackupPlaintextBytes,
    'the fixture must exercise the exact decrypted-plaintext boundary');

  const password='correct horse battery staple';
  const envelope=await cryptoApi.encryptData(plaintext,password);
  const encryptedFile=JSON.stringify(envelope);
  const encryptedFileBytes=Buffer.byteLength(encryptedFile,'utf8');
  assert.ok(encryptedFileBytes<=maxBackupFileBytes,
    'the Base64-expanded encrypted envelope must remain within the import file cap');
  assert.equal(envelope.data.length,3_000_000,
    'the boundary fixture must exercise the maximum Base64 ciphertext field');

  const h=createHarness({
    password,
    decryptData:(candidate,passphrase)=>cryptoApi.decryptData(candidate,passphrase)
  });
  assert.equal(await h.controller.importFile({
    size:encryptedFileBytes,
    content:encryptedFile
  }),true,'the encrypted file at the supported plaintext limit must import successfully');
  assert.equal(h.prompts.length,1);
  assert.equal(h.confirmations.length,1);
  assert.equal(h.applied.length,1);
  assert.equal(h.applied[0].payload.payload.length,paddingBytes,
    'the imported payload must survive encryption, Base64, decryption and bounded JSON parsing intact');
});
