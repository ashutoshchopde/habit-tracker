'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const LONG_VAULT_PASSPHRASE='v'.repeat(300);

async function reservePort(){
  const server = net.createServer();
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function main(){
  const port = await reservePort();
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{
    cwd:process.cwd(),stdio:'ignore'
  });
  let browser;
  let context;
  try {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline){
      try {
        if ((await fetch(origin)).ok) break;
      } catch (_) {}
      await new Promise(resolve => setTimeout(resolve,200));
    }
    browser = await chromium.launch({headless:true});
    context = await browser.newContext();
    await context.addInitScript(() => {
      window.__HT_TEST__ = true;
      window.__HT_TEST_USE_INDEXEDDB__ = true;
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('ht:meta:v1',JSON.stringify({
        version:1,habits:[{id:'legacy-habit',name:'Legacy habit',type:'daily'}]
      }));
    });
    await page.goto(origin,{waitUntil:'networkidle'});
    await page.evaluate(() => window.HabitAppReady);

    const initial = await page.evaluate(() => ({
      backend:window.__HT_TEST_API__.storage.backend,
      meta:window.__HT_TEST_API__.storage.getItem('ht:meta:v1'),
      legacyMetaStillLocal:localStorage.getItem('ht:meta:v1')
    }));
    assert.equal(initial.backend,'indexeddb','production pages must use IndexedDB as the primary backend');
    const storedMeta = initial.meta ? JSON.parse(initial.meta) : null;
    assert.ok(storedMeta,'the app may seed an empty metadata record on first launch');
    assert.deepEqual(storedMeta.habits,[],
      'legacy habits in localStorage must not be imported into a fresh IndexedDB database');
    assert.ok(initial.legacyMetaStillLocal,'the old localStorage record should remain untouched rather than migrated or deleted');
    assert.match(initial.legacyMetaStillLocal,/Legacy habit/,
      'the fixture must still contain the legacy habit name after startup');

    const write = await page.evaluate(async () => {
      await window.__HT_TEST_API__.storage.applyBatch({
        setEntries:[['integration:durable','persisted across reload'],['integration:second','batch']],
        removeKeys:[]
      });
      await window.__HT_TEST_API__.storage.flush();
      return {
        primary:window.__HT_TEST_API__.storage.getItem('integration:durable'),
        second:window.__HT_TEST_API__.storage.getItem('integration:second'),
        localStorageCopy:localStorage.getItem('integration:durable')
      };
    });
    assert.equal(write.primary,'persisted across reload');
    assert.equal(write.second,'batch');
    assert.equal(write.localStorageCopy,null,'application records must not be mirrored into localStorage');

    const asyncReads=await page.evaluate(async()=>{
      const storage=window.__HT_TEST_API__.storage;
      const exact=await storage.getItemAsync('integration:durable');
      const grouped=await storage.getItemsByPrefixAsync('integration:');
      const allKeys=await storage.keysAsync();
      const prefixKeys=await storage.getKeysByPrefixAsync('integration:');
      let invalidPrefixRejected=false;
      let invalidKeyPrefixRejected=false;
      try { await storage.getItemsByPrefixAsync(''); }
      catch(error){ invalidPrefixRejected=error instanceof TypeError; }
      try { await storage.getKeysByPrefixAsync(''); }
      catch(error){ invalidKeyPrefixRejected=error instanceof TypeError; }
      return {
        exact,
        entries:Array.from(grouped.entries()).sort((a,b)=>a[0].localeCompare(b[0])),
        allKeys,prefixKeys,invalidPrefixRejected,invalidKeyPrefixRejected
      };
    });
    assert.equal(asyncReads.exact,'persisted across reload');
    assert.deepEqual(asyncReads.entries,[
      ['integration:durable','persisted across reload'],
      ['integration:second','batch']
    ]);
    assert.equal(asyncReads.invalidPrefixRejected,true,
      'prefix reads must reject empty or malformed selectors');
    assert.equal(asyncReads.invalidKeyPrefixRejected,true,
      'key-only prefix reads must reject empty or malformed selectors');
    assert.ok(asyncReads.allKeys.includes('integration:durable'));
    assert.deepEqual(asyncReads.prefixKeys,['integration:durable','integration:second'],
      'key-only prefix reads must return the matching record names without reading values');

    const asyncExactCache=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put({
          key:'integration:async-only',
          value:'loaded through the async storage path'
        });
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      db.close();
      const storage=window.__HT_TEST_API__.storage;
      const value=await storage.getItemAsync('integration:async-only');
      return {value,synchronous:storage.getItem('integration:async-only')};
    });
    assert.equal(asyncExactCache.value,'loaded through the async storage path');
    assert.equal(asyncExactCache.synchronous,asyncExactCache.value,
      'an authenticated async exact read must populate the compatibility cache');
    await page.evaluate(async()=>{
      await window.__HT_TEST_API__.storage.applyBatch({
        setEntries:[],removeKeys:['integration:async-only']
      });
      await window.__HT_TEST_API__.storage.flush();
    });

    const revisionBehavior=await page.evaluate(async()=>{
      const storage=window.__HT_TEST_API__.storage;
      const prefixes=['ht:meta:v1','ht:a:','ht:g:','ht:d:'];
      const initial=storage.revisionForPrefixes(prefixes);
      const globalBefore=storage.revision;
      await storage.applyBatch({
        setEntries:[['ht:todo:benchmark:v1','[]']],
        removeKeys:[]
      });
      const afterTodo=storage.revisionForPrefixes(prefixes);
      const globalAfterTodo=storage.revision;
      await storage.applyBatch({
        setEntries:[['ht:a:benchmark:2027-01','{}']],
        removeKeys:[]
      });
      const afterActivity=storage.revisionForPrefixes(prefixes);
      await storage.applyBatch({
        setEntries:[['ht:meta:v1',storage.getItem('ht:meta:v1')]],
        removeKeys:[]
      });
      const afterMetadata=storage.revisionForPrefixes(prefixes);
      return {initial,afterTodo,afterActivity,afterMetadata,globalBefore,globalAfterTodo};
    });
    assert.equal(revisionBehavior.afterTodo,revisionBehavior.initial,
      'To-Do writes must not invalidate the Stats activity revision');
    assert.ok(revisionBehavior.globalAfterTodo>revisionBehavior.globalBefore,
      'unrelated writes must still advance the general storage revision');
    assert.notEqual(revisionBehavior.afterActivity,revisionBehavior.afterTodo,
      'activity writes must invalidate Stats analytics');
    assert.notEqual(revisionBehavior.afterMetadata,revisionBehavior.afterActivity,
      'habit metadata writes must invalidate Stats analytics');


    await page.reload({waitUntil:'networkidle'});
    await page.evaluate(() => window.HabitAppReady);
    const reopened = await page.evaluate(async () => {
      const result = {
        backend:window.__HT_TEST_API__.storage.backend,
        primary:window.__HT_TEST_API__.storage.getItem('integration:durable'),
        second:window.__HT_TEST_API__.storage.getItem('integration:second')
      };
      await window.__HT_TEST_API__.storage.applyBatch({
        setEntries:[],
        removeKeys:['integration:durable','integration:second']
      });
      await window.__HT_TEST_API__.storage.flush();
      return result;
    });
    assert.equal(reopened.backend,'indexeddb');
    assert.equal(reopened.primary,'persisted across reload');
    assert.equal(reopened.second,'batch');

    // Vault activation must fail closed while old plaintext app records remain in localStorage.
    const legacyGuard=await page.evaluate(async()=>{
      try{
        await window.__HT_TEST_API__.storage.enableEncryption('long secure device vault passphrase');
        return null;
      }catch(error){
        return {code:error.code,message:error.message};
      }
    });
    assert.equal(legacyGuard.code,'VAULT_LEGACY_COPIES',
      'The vault must not claim to protect the profile while older plaintext app records remain outside IndexedDB');
    await page.evaluate(()=>localStorage.removeItem('ht:meta:v1'));

    // A database created by the previous schema can contain tasks in ht:meta:v1.
    // Migration moves that list into ht:todo:v1 and removes it from metadata in
    // one transaction, preserving the list if the migration commit fails.
    const migration=await page.evaluate(async()=>{
      const storage=window.__HT_TEST_API__.storage;
      const {TodoModel}=await import('/src/models/todo-model.mjs');
      const legacyTodo=TodoModel.createTask({
        id:'legacy-todo-migration',
        title:'Migrated electricity bill',
        dueDate:'2026-12-19',
        recurrence:'monthly'
      });
      const previousMeta=JSON.parse(storage.getItem('ht:meta:v1') || '{}');
      const legacyMeta={
        ...previousMeta,
        version:33,
        habits:Array.isArray(previousMeta.habits) ? previousMeta.habits : [],
        todos:[legacyTodo]
      };
      await storage.applyBatch({
        setEntries:[['ht:meta:v1',JSON.stringify(legacyMeta)]],
        removeKeys:['ht:todo:v1']
      });
      await storage.flush();
      await window.__HT_TEST_API__.loadMeta();
      await storage.flush();
      const persistedMeta=JSON.parse(storage.getItem('ht:meta:v1') || '{}');
      return {
        tasks:window.__HT_TEST_API__.getState().todos,
        storedTasks:JSON.parse(storage.getItem('ht:todo:v1') || '[]'),
        metadataHasTodos:Object.prototype.hasOwnProperty.call(persistedMeta,'todos')
      };
    });
    assert.equal(migration.tasks[0].title,'Migrated electricity bill');
    assert.deepEqual(migration.storedTasks,migration.tasks);
    assert.equal(migration.metadataHasTodos,false,
      'the legacy embedded task array must be removed after its separate record is committed');

    // Startup migration resolves legacy start dates through the async per-habit history query.
    const asyncStartDate=await page.evaluate(async()=>{
      const storage=window.__HT_TEST_API__.storage;
      const meta=JSON.parse(storage.getItem('ht:meta:v1') || '{}');
      const habits=Array.isArray(meta.habits)?meta.habits.slice():[];
      habits.push({
        id:'async-start-date-habit',
        name:'Legacy start date',
        type:'daily',
        order:habits.length
      });
      const legacyMask=(1<<6)>>>0;
      await storage.applyBatch({
        setEntries:[
          ['ht:meta:v1',JSON.stringify({...meta,habits})],
          ['ht:d:async-start-date-habit:2026-11',legacyMask.toString(36)]
        ],
        removeKeys:[]
      });
      await window.__HT_TEST_API__.loadMeta();
      const habit=window.__HT_TEST_API__.getState().habits.find(item=>item.id==='async-start-date-habit');
      return habit && habit.startDate;
    });
    assert.equal(asyncStartDate,'2026-11-07',
      'legacy start-date migration must query only that habit history asynchronously and preserve its earliest completion');
    const csvHistory=await page.evaluate(()=>window.__HT_TEST_API__.buildCSVContent());
    assert.match(csvHistory,/\"2026-11-07\",\"Legacy start date\",\"Done\"/,
      'CSV export must read legacy month history asynchronously rather than relying on a fully hydrated cache');

    // Encrypt current IndexedDB records with a user passphrase and verify raw persisted values are ciphertext.
    const encrypted=await page.evaluate(async passphrase=>{
      const storage=window.__HT_TEST_API__.storage;
      const {TodoModel}=await import('/src/models/todo-model.mjs');
      const todo=TodoModel.createTask({
        id:'vault-todo-protected',
        title:'Pay electricity bill',
        dueDate:'2026-12-19',
        recurrence:'monthly'
      });
      window.__HT_TEST_API__.saveTodos([todo]);
      storage.setItem('integration:protected','private habit data should not be visible in IndexedDB');
      storage.setItem('ht:test:protected-record','sensitive local note');
      await storage.flush();
      await storage.enableEncryption(passphrase);
      await storage.flush();

      const readRecords=async()=>{
        const db=await new Promise((resolve,reject)=>{
          const request=indexedDB.open('habit-tracker-data');
          request.onsuccess=()=>resolve(request.result);
          request.onerror=()=>reject(request.error);
        });
        const get=key=>new Promise((resolve,reject)=>{
          const request=db.transaction('records','readonly').objectStore('records').get(key);
          request.onsuccess=()=>resolve(request.result);
          request.onerror=()=>reject(request.error);
        });
        const [raw,rawMeta,rawTodo,rawVaultMeta,rawNote,rawVaultIndex]=await Promise.all([
          get('integration:protected'),get('ht:meta:v1'),get('ht:todo:v1'),get('ht:__vault_meta:v1'),
          get('ht:test:protected-record'),get('ht:__vault_index:v1')
        ]);
        db.close();
        return {raw,rawMeta,rawTodo,rawVaultMeta,rawNote,rawVaultIndex};
      };

      const beforeUpdate=await readRecords();
      const metadata=JSON.parse(storage.getItem('ht:meta:v1'));
      const visibleTodos=JSON.parse(storage.getItem('ht:todo:v1'));

      // A task edit must re-encrypt only the To-Do record, not the larger app metadata.
      const changedTodos=visibleTodos.map(item=>({...item,title:'Pay electricity bill updated'}));
      window.__HT_TEST_API__.saveTodos(changedTodos);
      await storage.flush();
      const afterUpdate=await readRecords();
      // Value-only changes do not alter the key inventory and should not rewrite its ciphertext.
      storage.setItem('integration:index-membership','index entry');
      await storage.flush();
      const afterIndexAdd=await readRecords();
      const indexedKeys=await storage.keysAsync();
      const indexedPrefixKeys=await storage.getKeysByPrefixAsync('integration:');
      storage.removeItem('integration:index-membership');
      await storage.flush();
      const afterIndexDelete=await readRecords();
      const legacyVaultMetadata=JSON.parse(afterUpdate.rawVaultMeta.value);
      delete legacyVaultMetadata.kdfVersion;
      const migrationDb=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=migrationDb.transaction('records','readwrite');
        transaction.objectStore('records').put({
          ...afterUpdate.rawVaultMeta,value:JSON.stringify(legacyVaultMetadata)
        });
        // Simulate a vault created before the authenticated index was introduced.
        transaction.objectStore('records').delete('ht:__vault_index:v1');
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      migrationDb.close();
      return {
        legacyMetadataMissingKdfVersion:!Object.prototype.hasOwnProperty.call(legacyVaultMetadata,'kdfVersion'),
        enabled:storage.isVaultEnabled,
        visible:storage.getItem('integration:protected'),
        persisted:beforeUpdate.raw.value,
        metadataPersisted:beforeUpdate.rawMeta.value,
        todoPersisted:beforeUpdate.rawTodo.value,
        metadataHasTodos:Object.prototype.hasOwnProperty.call(metadata,'todos'),
        visibleTodoTitle:JSON.parse(storage.getItem('ht:todo:v1'))[0].title,
        metadataCiphertextUnchanged:afterUpdate.rawMeta.value===beforeUpdate.rawMeta.value,
        todoCiphertextChanged:afterUpdate.rawTodo.value!==beforeUpdate.rawTodo.value,
        protectedCiphertextBeforeMigration:afterUpdate.raw.value,
        noteCiphertextBeforeMigration:afterUpdate.rawNote.value,
        vaultIndexPersisted:beforeUpdate.rawVaultIndex && beforeUpdate.rawVaultIndex.value,
        vaultIndexStableForValueUpdate:afterUpdate.rawVaultIndex && afterUpdate.rawVaultIndex.value===beforeUpdate.rawVaultIndex.value,
        vaultIndexChangedOnAdd:afterIndexAdd.rawVaultIndex && afterIndexAdd.rawVaultIndex.value!==afterUpdate.rawVaultIndex.value,
        vaultIndexChangedOnDelete:afterIndexDelete.rawVaultIndex && afterIndexDelete.rawVaultIndex.value!==afterIndexAdd.rawVaultIndex.value,
        indexedKeys,
        indexedPrefixKeys
      };
    },LONG_VAULT_PASSPHRASE);
    assert.equal(encrypted.enabled,true);
    assert.equal(encrypted.legacyMetadataMissingKdfVersion,true,
      'the integration test must emulate the metadata format used before KDF versioning');
    assert.equal(encrypted.visible,'private habit data should not be visible in IndexedDB');
    assert.match(encrypted.vaultIndexPersisted,/"__htVaultRecord":1/,
      'IndexedDB vaults must persist an authenticated encrypted record-key index');
    assert.equal(encrypted.vaultIndexPersisted.includes('integration:protected'),false,
      'The persisted key index must not expose record names in plaintext');
    assert.equal(encrypted.vaultIndexStableForValueUpdate,true,
      'Updating a value under an existing key must not rewrite a key-only index');
    assert.equal(encrypted.vaultIndexChangedOnAdd,true,
      'Adding a record must update the encrypted index atomically');
    assert.equal(encrypted.vaultIndexChangedOnDelete,true,
      'Deleting a record must update the encrypted index atomically');
    assert.ok(encrypted.indexedKeys.includes('integration:protected'),
      'authenticated key enumeration must include protected records without decrypting them again');
    assert.ok(encrypted.indexedPrefixKeys.includes('integration:protected'),
      'authenticated prefix enumeration must use the encrypted index');
    assert.match(encrypted.persisted,/"__htVaultRecord":1/);
    assert.equal(encrypted.persisted.includes('private habit data'),false,
      'Raw IndexedDB values must contain authenticated ciphertext, not habit contents');
    assert.match(encrypted.metadataPersisted,/"__htVaultRecord":1/,
      'The app metadata record must remain encrypted by the same vault boundary');
    assert.equal(encrypted.metadataPersisted.includes('Pay electricity bill'),false,
      'Raw metadata must not reveal a task title');
    assert.match(encrypted.todoPersisted,/"__htVaultRecord":1/,
      'The dedicated To-Do record must be encrypted by the device vault');
    assert.equal(encrypted.todoPersisted.includes('Pay electricity bill'),false,
      'Raw To-Do storage must not reveal task titles');
    assert.equal(encrypted.metadataHasTodos,false,
      'App metadata must not contain a duplicate embedded To-Do list');
    assert.equal(encrypted.visibleTodoTitle,'Pay electricity bill updated');
    assert.equal(encrypted.metadataCiphertextUnchanged,true,
      'Editing a task must not re-encrypt the habits and settings metadata record');
    assert.equal(encrypted.todoCiphertextChanged,true,
      'Editing a task must update its dedicated encrypted record');



    // The app must remain locked on a wrong passphrase, then decrypt records only after a valid unlock.
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('incorrect vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.locator('#vault-unlock-error').filter({hasText:'Incorrect passphrase'}).waitFor();
    assert.ok(await page.evaluate(()=>
      window.__HT_TEST_API__.diagnostics.snapshot().some(entry=>entry.code==='vault-unlock-failed')
    ),'wrong passphrases must be observable through a safe category only');
    assert.equal(await page.locator('#view').innerText(),'' ,
      'The app must not render private habit content behind the unlock gate');
    await page.locator('#vault-unlock-passphrase').fill(LONG_VAULT_PASSPHRASE);
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>window.HabitAppReady);
    const kdfMigration=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const [vaultMeta,protectedRecord,noteRecord,vaultIndex]=await Promise.all([
        'ht:__vault_meta:v1','integration:protected','ht:test:protected-record','ht:__vault_index:v1'
      ].map(key=>new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get(key);
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      })));
      db.close();
      return {
        metadata:JSON.parse(vaultMeta.value),
        protectedCiphertext:protectedRecord.value,
        noteCiphertext:noteRecord.value,
        vaultIndexCiphertext:vaultIndex && vaultIndex.value,
        fallbackMarker:JSON.parse(localStorage.getItem('ht:__vault_meta:v1')||'null')
      };
    });
    assert.equal(kdfMigration.metadata.kdfVersion,1,
      'legacy metadata without a KDF version must be upgraded after a successful unlock');
    assert.equal(kdfMigration.metadata.iterations,600000);
    assert.match(kdfMigration.vaultIndexCiphertext,/"__htVaultRecord":1/,
      'A legacy vault must receive its authenticated encrypted index only after all old records decrypt successfully');
    assert.equal(kdfMigration.protectedCiphertext,encrypted.protectedCiphertextBeforeMigration,
      'a metadata-only KDF version upgrade must not rewrite protected ciphertext');
    assert.equal(kdfMigration.noteCiphertext,encrypted.noteCiphertextBeforeMigration,
      'a metadata-only KDF version upgrade must preserve independent protected record ciphertext');
    assert.equal(kdfMigration.fallbackMarker.kdfVersion,1,
      'the IndexedDB recovery marker must be kept in sync with migrated KDF metadata');
    const unlocked=await page.evaluate(()=>({
      enabled:window.__HT_TEST_API__.storage.isVaultEnabled,
      value:window.__HT_TEST_API__.storage.getItem('integration:protected'),
      note:window.__HT_TEST_API__.storage.getItem('ht:test:protected-record'),
      todoTitle:JSON.parse(window.__HT_TEST_API__.storage.getItem('ht:todo:v1') || '[]')[0]?.title,
      metadataHasTodos:Object.prototype.hasOwnProperty.call(
        JSON.parse(window.__HT_TEST_API__.storage.getItem('ht:meta:v1') || '{}'),'todos'
      )
    }));
    assert.equal(unlocked.enabled,true);
    assert.equal(unlocked.value,'private habit data should not be visible in IndexedDB');
    assert.equal(unlocked.note,'sensitive local note');
    assert.equal(unlocked.todoTitle,'Pay electricity bill updated',
      'The separate To-Do record must round-trip after the device vault is unlocked');
    assert.equal(unlocked.metadataHasTodos,false,
      'The app metadata record must remain independent of To-Do data');

    const missingIndexedRecord=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const record=await new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get('integration:protected');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').delete('integration:protected');
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      db.close();
      let code='';
      try{await window.__HT_TEST_API__.storage.getItemsByPrefixAsync('integration:');}
      catch(error){code=error.code||error.name;}
      const restoreDb=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=restoreDb.transaction('records','readwrite');
        transaction.objectStore('records').put(record);
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      restoreDb.close();
      return code;
    });
    assert.equal(missingIndexedRecord,'VAULT_CORRUPT',
      'an indexed encrypted record missing from IndexedDB must fail closed instead of looking like an empty history result');

    const locked=await page.evaluate(async()=>{
      const storage=window.__HT_TEST_API__.storage;
      const lockPromise=storage.lock({timeoutMs:100});
      const immediate={
        locked:storage.isLocked,
        cacheLength:storage.length
      };
      let readCode='';
      try{storage.getItem('integration:protected');}
      catch(error){readCode=error.code || error.name;}
      await lockPromise;
      const flushWhileLocked=await storage.flush().then(()=>true,()=>false);
      return {...immediate,enabled:storage.isVaultEnabled,readCode,flushWhileLocked};
    });
    assert.deepEqual(locked,{locked:true,enabled:true,cacheLength:0,readCode:'VAULT_LOCKED',flushWhileLocked:true},
      'locking must block reads, clear decrypted cache entries, and still allow pending writes to settle');
    await page.evaluate(async passphrase=>window.__HT_TEST_API__.storage.initialize({passphrase}),
      LONG_VAULT_PASSPHRASE);
    assert.equal(await page.evaluate(()=>window.__HT_TEST_API__.storage.isLocked),false,
      'a valid passphrase must unlock the same storage instance after an in-memory lock');
    assert.equal(await page.evaluate(()=>window.__HT_TEST_API__.storage.getItem('integration:protected')),
      'private habit data should not be visible in IndexedDB',
      'locking must not alter persisted encrypted records');

    // Another tab must unlock independently and receive only decrypted values through the storage channel.
    const peer=await context.newPage();
    await peer.goto(origin,{waitUntil:'networkidle'});
    await peer.locator('#vault-unlock').waitFor({state:'visible'});
    await peer.locator('#vault-unlock-passphrase').fill(LONG_VAULT_PASSPHRASE);
    await peer.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await peer.evaluate(()=>window.HabitAppReady);
    const crossTabEntries=Array.from({length:40},(_,index)=>[
      'ht:test:cross-tab:'+index,'cross-tab protected note '+index
    ]);
    const crossTabKeys=crossTabEntries.map(([key])=>key);
    await page.evaluate(async entries=>{
      await window.__HT_TEST_API__.storage.applyBatch({setEntries:entries,removeKeys:[]});
      await window.__HT_TEST_API__.storage.flush();
    },crossTabEntries);
    await peer.waitForFunction(keys=>keys.every((key,index)=>
      window.__HT_TEST_API__.storage.getItem(key)==='cross-tab protected note '+index
    ),crossTabKeys);
    assert.equal(await peer.evaluate(()=>window.__HT_TEST_API__.storage.isVaultEnabled),true,
      'the peer tab must independently decrypt the protected remote batch');

    // Concurrent writers in separate tabs must not lose each other's key-index updates.
    const concurrentKeys=['ht:test:concurrent:page','ht:test:concurrent:peer'];
    await Promise.all([
      page.evaluate(async()=>{
        await window.__HT_TEST_API__.storage.applyBatch({
          setEntries:[['ht:test:concurrent:page','written by first tab']],removeKeys:[]
        });
        await window.__HT_TEST_API__.storage.flush();
      }),
      peer.evaluate(async()=>{
        await window.__HT_TEST_API__.storage.applyBatch({
          setEntries:[['ht:test:concurrent:peer','written by second tab']],removeKeys:[]
        });
        await window.__HT_TEST_API__.storage.flush();
      })
    ]);
    const indexedPresence=await page.evaluate(async keys=>{
      const inventory=await window.__HT_TEST_API__.storage.keysAsync();
      return keys.map(key=>inventory.includes(key));
    },concurrentKeys);
    assert.deepEqual(indexedPresence,[true,true],
      'the authenticated index must retain both concurrent cross-tab key additions');
    const concurrentValues=await page.evaluate(async keys=>
      Promise.all(keys.map(key=>window.__HT_TEST_API__.storage.getItemAsync(key)))
    ,concurrentKeys);
    assert.deepEqual(concurrentValues,['written by first tab','written by second tab'],
      'both concurrent cross-tab records must remain readable from IndexedDB');
    await page.evaluate(async keys=>{
      await window.__HT_TEST_API__.storage.applyBatch({setEntries:[],removeKeys:keys});
      await window.__HT_TEST_API__.storage.flush();
    },concurrentKeys);
    await peer.waitForFunction(keys=>keys.every(key=>
      window.__HT_TEST_API__.storage.getItem(key)===null
    ),concurrentKeys);

    await page.evaluate(async keys=>{
      await window.__HT_TEST_API__.storage.applyBatch({setEntries:[],removeKeys:keys});
      await window.__HT_TEST_API__.storage.flush();
    },crossTabKeys);
    await peer.waitForFunction(keys=>keys.every(key=>
      window.__HT_TEST_API__.storage.getItem(key)===null
    ),crossTabKeys);

    // A remote clear must be ignored when authoritative vault metadata no longer
    // matches the session that originally populated the in-memory cache.
    const savedVaultMetadata=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const record=await new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get('ht:__vault_meta:v1');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const metadata=JSON.parse(record.value);
      metadata.salt=(metadata.salt.startsWith('A')?'B':'A')+metadata.salt.slice(1);
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put({...record,value:JSON.stringify(metadata)});
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error || new Error('metadata fixture update aborted'));
      });
      db.close();
      return record.value;
    });
    await page.evaluate(async()=>{
      const channel=new BroadcastChannel('habit-tracker-storage:habit-tracker-data');
      channel.postMessage({type:'mutations',operations:[{type:'clear'}]});
      await new Promise(resolve=>setTimeout(resolve,150));
      channel.close();
    });
    assert.equal(await page.evaluate(()=>window.__HT_TEST_API__.storage.getItem('integration:protected')),
      'private habit data should not be visible in IndexedDB','a stale remote clear must not erase this tab cache');
    assert.equal(await peer.evaluate(()=>window.__HT_TEST_API__.storage.getItem('integration:protected')),
      'private habit data should not be visible in IndexedDB','a stale remote clear must not erase the peer cache');
    await page.evaluate(async originalValue=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put({key:'ht:__vault_meta:v1',value:originalValue});
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error || new Error('metadata fixture restore aborted'));
      });
      db.close();
    },savedVaultMetadata);
    await peer.close();

    // Passphrase rotation re-encrypts the entire store; the old passphrase must no longer work.
    await page.evaluate(async()=>{
      await window.__HT_TEST_API__.storage.changeVaultPassphrase('another strong vault passphrase');
      await window.__HT_TEST_API__.storage.flush();
    });
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill(LONG_VAULT_PASSPHRASE);
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.locator('#vault-unlock-error').filter({hasText:'Incorrect passphrase'}).waitFor();
    await page.locator('#vault-unlock-passphrase').fill('another strong vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>window.HabitAppReady);
    assert.equal(await page.evaluate(()=>window.__HT_TEST_API__.storage.getItem('integration:protected')),
      'private habit data should not be visible in IndexedDB');

    // Record-key binding and AES-GCM authentication must detect tampering before app records are exposed.
    const originalRecord=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const record=await new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get('integration:protected');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const other=await new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get('ht:test:protected-record');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      // A valid envelope copied from another record must fail because the
      // authenticated additional data binds ciphertext to its original key.
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put({...record,value:other.value});
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      db.close();
      return record;
    });
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('another strong vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.locator('#vault-unlock-error').filter({hasText:'integrity check'}).waitFor();
    const integrityDiagnostics=await page.evaluate(()=>window.__HT_TEST_API__.diagnostics.snapshot());
    assert.ok(integrityDiagnostics.some(entry=>entry.code==='vault-integrity-failed'));
    assert.ok(integrityDiagnostics.every(entry=>Object.keys(entry).length===2));
    assert.equal(await page.locator('#view').innerText().then(text=>text.includes('private habit data should not be visible')),false,
      'Corrupt encrypted data must not be partially exposed to the UI');
    await page.evaluate(async(record)=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put(record);
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      db.close();
    },originalRecord);
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('another strong vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>window.HabitAppReady);

    // The encrypted index is itself authenticated and must fail closed when tampered.
    const originalIndex=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const record=await new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get('ht:__vault_index:v1');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const tamperedEnvelope=JSON.parse(record.value);
      tamperedEnvelope.data=(tamperedEnvelope.data[0]==='A'?'B':'A')+tamperedEnvelope.data.slice(1);
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put({...record,value:JSON.stringify(tamperedEnvelope)});
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      db.close();
      return record;
    });
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('another strong vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.locator('#view[role="alert"]').filter({hasText:'integrity check'}).waitFor();
    await page.evaluate(async(record)=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('records','readwrite');
        transaction.objectStore('records').put(record);
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
        transaction.onabort=()=>reject(transaction.error);
      });
      db.close();
    },originalIndex);
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('another strong vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>window.HabitAppReady);

    // Explicit disable is tested here; auto-lock and locked-vault recovery use an isolated profile below.\n\n// Disabling the vault while unlocked writes plaintext deliberately, removes the marker and needs no unlock on reload.
    await page.evaluate(async()=>{
      await window.__HT_TEST_API__.storage.disableEncryption();
      await window.__HT_TEST_API__.storage.flush();
    });
    await page.reload({waitUntil:'networkidle'});
    await page.evaluate(()=>window.HabitAppReady);
    const disabled=await page.evaluate(()=>({
      enabled:window.__HT_TEST_API__.storage.isVaultEnabled,
      value:window.__HT_TEST_API__.storage.getItem('integration:protected'),
      marker:localStorage.getItem('ht:__vault_meta:v1')
    }));
    assert.equal(disabled.enabled,false);
    assert.equal(disabled.value,'private habit data should not be visible in IndexedDB');
    assert.equal(disabled.marker,null);
    await page.evaluate(async()=>{
      await window.__HT_TEST_API__.storage.applyBatch({
        setEntries:[],
        removeKeys:['integration:protected','ht:test:protected-record','ht:test:cross-tab']
      });
      await window.__HT_TEST_API__.storage.flush();
    });

    // Simulate a browser without IndexedDB: the namespaced localStorage fallback
    // must encrypt app records while preserving unrelated same-origin data.
    // Keep the fallback backend in an independent browser profile. localStorage
    // is origin-shared across pages in one context; sharing it with the IndexedDB
    // test page can let one backend contaminate the other's storage lifecycle.
    const fallbackContext=await browser.newContext();
    await fallbackContext.addInitScript(() => {
      window.__HT_TEST__ = true;
      window.__HT_TEST_USE_INDEXEDDB__ = true;
    });
    const fallbackPage=await fallbackContext.newPage();
    await fallbackPage.addInitScript(()=>{
      Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined});
      // addInitScript runs on every reload; seed once so a successful erase is
      // not undone by the test fixture on the post-erasure navigation.
      if(sessionStorage.getItem('ht-test:fallback-fixture-seeded')!=='1'){
        sessionStorage.setItem('ht-test:fallback-fixture-seeded','1');
        if(!localStorage.getItem('ht:test:fallback-record')){
          localStorage.setItem('ht:test:fallback-record','fallback private note');
        }
        if(!localStorage.getItem('unrelated-app:key')){
          localStorage.setItem('unrelated-app:key','leave this other app alone');
        }
      }
    });
    await fallbackPage.goto(origin,{waitUntil:'networkidle'});
    await fallbackPage.evaluate(()=>window.HabitAppReady);
    assert.equal(await fallbackPage.evaluate(()=>window.__HT_TEST_API__.storage.backend),'localstorage');
    const failedFallbackWrite=await fallbackPage.evaluate(async()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(key==='ht:test:quota-fail') throw new DOMException('Simulated quota error','QuotaExceededError');
        return original.call(this,key,value);
      };
      window.__HT_TEST_API__.storage.setItem('ht:test:quota-fail','must roll back');
      let errorName='';
      try { await window.__HT_TEST_API__.storage.flush(); }
      catch(error){ errorName=error.name; }
      Storage.prototype.setItem=original;
      return {
        errorName,
        unrelated:localStorage.getItem('unrelated-app:key'),
        fallbackRecord:localStorage.getItem('ht:test:fallback-record'),
        failedRecord:localStorage.getItem('ht:test:quota-fail'),
        diagnostics:window.__HT_TEST_API__.diagnostics.snapshot()
      };
    });
    assert.equal(failedFallbackWrite.errorName,'QuotaExceededError');
    assert.equal(failedFallbackWrite.unrelated,'leave this other app alone');
    assert.equal(failedFallbackWrite.fallbackRecord,'fallback private note');
    assert.equal(failedFallbackWrite.failedRecord,null,
      'A failed fallback write must roll back only its own key');
    assert.ok(failedFallbackWrite.diagnostics.some(entry=>entry.code==='storage-quota-exceeded'),
      'QuotaExceededError must remain visible to the caller and create a safe local diagnostic');
    assert.ok(failedFallbackWrite.diagnostics.every(entry=>
      Object.keys(entry).sort().join(',')==='code,timestamp'),
      'diagnostics may contain only a safe category and timestamp');
    assert.equal(JSON.stringify(failedFallbackWrite.diagnostics).includes('quota-fail'),false);
    assert.equal(JSON.stringify(failedFallbackWrite.diagnostics).includes('Simulated quota error'),false);
    const fallbackEnable=await fallbackPage.evaluate(async()=>{
      await window.__HT_TEST_API__.storage.enableEncryption('strong fallback device passphrase');
      await window.__HT_TEST_API__.storage.flush();
      return {
        enabled:window.__HT_TEST_API__.storage.isVaultEnabled,
        value:window.__HT_TEST_API__.storage.getItem('ht:test:fallback-record'),
        raw:localStorage.getItem('ht:test:fallback-record'),
        unrelated:localStorage.getItem('unrelated-app:key'),
        marker:JSON.parse(localStorage.getItem('ht:__vault_meta:v1')||'null')
      };
    });
    assert.equal(fallbackEnable.enabled,true);
    assert.equal(fallbackEnable.value,'fallback private note');
    assert.match(fallbackEnable.raw,/"__htVaultRecord":1/);
    assert.equal(fallbackEnable.raw.includes('fallback private note'),false);
    assert.equal(fallbackEnable.unrelated,'leave this other app alone');
    assert.equal(fallbackEnable.marker.backend,'localstorage');
    const fallbackCiphertextAudit=await fallbackPage.evaluate(()=>{
      const excluded=new Set(['ht:theme:v1','ht:__vault_meta:v1']);
      return Object.keys(localStorage)
        .filter(key=>key.startsWith('ht:') && !excluded.has(key))
        .filter(key=>{
          let record;
          try { record=JSON.parse(localStorage.getItem(key)); } catch (_) { return true; }
          return !record || record.__htVaultRecord!==1 ||
            typeof record.iv!=='string' || typeof record.data!=='string';
        });
    });
    assert.deepEqual(fallbackCiphertextAudit,[],
      'Every namespaced localStorage record except the documented theme cache must be encrypted before reload');
    await fallbackPage.reload({waitUntil:'networkidle'});
    await fallbackPage.locator('#vault-unlock').waitFor({state:'visible'});
    await fallbackPage.locator('#vault-unlock-passphrase').fill('wrong fallback passphrase');
    await fallbackPage.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await fallbackPage.locator('#vault-unlock-error').filter({hasText:'Incorrect passphrase'}).waitFor();
    await fallbackPage.locator('#vault-unlock-passphrase').fill('strong fallback device passphrase');
    // Exercise the real UI unlock path; do not initialize storage directly here,
    // which would race the unlock form's own initialization attempt.
    await fallbackPage.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await fallbackPage.evaluate(()=>window.HabitAppReady);
    assert.equal(await fallbackPage.evaluate(()=>window.__HT_TEST_API__.storage.getItem('ht:test:fallback-record')),
      'fallback private note');

    // Exercise the legacy KDF metadata upgrade on the localStorage backend.
    // Version 0 and version 1 use the same 600k work factor, so migration must
    // update metadata without rewriting any record ciphertext.
    await fallbackPage.evaluate(()=>{
      const marker=JSON.parse(localStorage.getItem('ht:__vault_meta:v1'));
      delete marker.kdfVersion;
      localStorage.setItem('ht:__vault_meta:v1',JSON.stringify(marker));
    });
    await fallbackPage.reload({waitUntil:'networkidle'});
    await fallbackPage.locator('#vault-unlock').waitFor({state:'visible'});
    await fallbackPage.locator('#vault-unlock-passphrase').fill('strong fallback device passphrase');
    await fallbackPage.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await fallbackPage.evaluate(()=>window.HabitAppReady);
    const fallbackKdfMigration=await fallbackPage.evaluate(()=>({
      marker:JSON.parse(localStorage.getItem('ht:__vault_meta:v1')||'null'),
      ciphertext:localStorage.getItem('ht:test:fallback-record'),
      value:window.__HT_TEST_API__.storage.getItem('ht:test:fallback-record'),
      unrelated:localStorage.getItem('unrelated-app:key')
    }));
    assert.equal(fallbackKdfMigration.marker.kdfVersion,1,
      'legacy localStorage vault metadata must be upgraded after a successful unlock');
    assert.equal(fallbackKdfMigration.marker.iterations,600000);
    assert.equal(fallbackKdfMigration.ciphertext,fallbackEnable.raw,
      'metadata-only KDF migration must not rewrite localStorage record ciphertext');
    assert.equal(fallbackKdfMigration.value,'fallback private note');
    assert.equal(fallbackKdfMigration.unrelated,'leave this other app alone');

    // Use the real inactivity lifecycle to reach the locked screen. This
    // mirrors the IndexedDB recovery acceptance path and avoids manually
    // locking only the storage adapter while leaving its controller active.
    await fallbackPage.addInitScript(()=>{
      const nativeSetTimeout=window.setTimeout.bind(window);
      window.setTimeout=(callback,delay,...args)=>
        nativeSetTimeout(callback,delay===300000?500:delay,...args);
    });
    await fallbackPage.reload({waitUntil:'networkidle'});
    await fallbackPage.locator('#vault-unlock').waitFor({state:'visible'});
    await fallbackPage.locator('#vault-unlock-passphrase').fill('strong fallback device passphrase');
    await fallbackPage.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await fallbackPage.evaluate(()=>window.HabitAppReady);
    await fallbackPage.locator('#vault-unlock').waitFor({state:'visible',timeout:5000});
    assert.equal(await fallbackPage.locator('#view').innerText(),'',
      'The localStorage inactivity timer must hide app data before locked-screen recovery');
    // Exercise the actual locked-vault recovery flow with the localStorage backend.
    fallbackPage.on('dialog',dialog=>dialog.accept());
    await fallbackPage.getByRole('button',{name:'Forgot your passphrase?'}).click();
    const fallbackEraseReload=fallbackPage.waitForNavigation({waitUntil:'networkidle'});
    await fallbackPage.getByRole('button',{name:'Erase this device'}).click();
    await fallbackEraseReload;
    await fallbackPage.evaluate(()=>window.HabitAppReady);
    const fallbackErasure=await fallbackPage.evaluate(()=>({
      enabled:window.__HT_TEST_API__.storage.isVaultEnabled,
      record:window.__HT_TEST_API__.storage.getItem('ht:test:fallback-record'),
      marker:localStorage.getItem('ht:__vault_meta:v1'),
      unrelated:localStorage.getItem('unrelated-app:key'),
      remainingAppKeys:Object.keys(localStorage).filter(key=>
        key.startsWith('ht:') && key!=='ht:theme:v1'
      ),
      meta:JSON.parse(localStorage.getItem('ht:meta:v1')||'{}'),
      snapshot:JSON.parse(localStorage.getItem('ht:autobackup_1')||'null')
    }));
    assert.equal(fallbackErasure.enabled,false);
    assert.equal(fallbackErasure.record,null);
    assert.equal(fallbackErasure.marker,null);
    assert.equal(fallbackErasure.unrelated,'leave this other app alone',
      'Locked-vault erasure on the localStorage backend must preserve other same-origin applications');
    // Startup creates fresh empty metadata and an automatic snapshot after a
    // successful erase. These are expected new records, not surviving user data.
    assert.deepEqual(
      fallbackErasure.remainingAppKeys.sort(),
      ['ht:autobackup_1','ht:autobackup_time','ht:meta:v1'],
      'Only fresh startup metadata and the empty auto-backup may be recreated after vault erasure'
    );
    assert.deepEqual(fallbackErasure.meta.habits,[],
      'A fresh app metadata record after vault erasure must not restore any prior habits');
    assert.ok(fallbackErasure.snapshot && fallbackErasure.snapshot.meta,
      'The app may create a fresh automatic restore point after erasure');
    assert.deepEqual(fallbackErasure.snapshot.meta.habits,[],
      'The fresh automatic restore point must not contain erased habits');
    for(const section of ['data','notes','activities','goalEvents']){
      assert.deepEqual(fallbackErasure.snapshot[section]||{}, {},
        'The fresh automatic restore point must not contain erased '+section+' records');
    }
    assert.equal(JSON.stringify({
      meta:fallbackErasure.meta,snapshot:fallbackErasure.snapshot
    }).includes('fallback private note'),false,
    'Fresh startup records must not resurrect the protected test value');
    await fallbackContext.close();

    // Confirm that an open failure is recorded while the existing fallback remains usable.
    const openFailureContext=await browser.newContext();
    await openFailureContext.addInitScript(() => {
      window.__HT_TEST__ = true;
      window.__HT_TEST_USE_INDEXEDDB__ = true;
    });
    const openFailurePage=await openFailureContext.newPage();
    await openFailurePage.addInitScript(()=>{
      Object.defineProperty(window,'indexedDB',{
        configurable:true,
        value:{open(){ throw new DOMException('IDB blocked','SecurityError'); }}
      });
    });
    await openFailurePage.goto(origin,{waitUntil:'networkidle'});
    await openFailurePage.evaluate(()=>window.HabitAppReady);
    const openFailure=await openFailurePage.evaluate(()=>({
      backend:window.__HT_TEST_API__.storage.backend,
      diagnostics:window.__HT_TEST_API__.diagnostics.snapshot()
    }));
    assert.equal(openFailure.backend,'localstorage');
    assert.ok(openFailure.diagnostics.some(entry=>entry.code==='indexeddb-open-failed'));
    assert.equal(JSON.stringify(openFailure.diagnostics).includes('IDB blocked'),false);
    await openFailureContext.close();

    // Force real IndexedDB transactions to abort and verify their safe error category.
    const abortContext=await browser.newContext();
    await abortContext.addInitScript(() => {
      window.__HT_TEST__ = true;
      window.__HT_TEST_USE_INDEXEDDB__ = true;
    });
    const abortPage=await abortContext.newPage();
    await abortPage.goto(origin,{waitUntil:'networkidle'});
    await abortPage.evaluate(()=>window.HabitAppReady);
    const abortResults=await abortPage.evaluate(async()=>{
      const original=IDBDatabase.prototype.transaction;
      let abortMode='readonly';
      IDBDatabase.prototype.transaction=function(...args){
        const transaction=original.apply(this,args);
        if(args[1]===abortMode){
          queueMicrotask(()=>{
            try { transaction.abort(); }
            catch (_abortError) { /* The transaction may already be complete. */ }
          });
        }
        return transaction;
      };
      await window.__HT_TEST_API__.storage.getVaultStatus();
      abortMode='readwrite';
      window.__HT_TEST_API__.storage.setItem('ht:test:abort','test');
      let writeErrorName='';
      try { await window.__HT_TEST_API__.storage.flush(); }
      catch(error){ writeErrorName=error.name; }
      IDBDatabase.prototype.transaction=original;
      return {
        writeErrorName,
        codes:window.__HT_TEST_API__.diagnostics.snapshot().map(entry=>entry.code)
      };
    });
    assert.equal(abortResults.writeErrorName,'AbortError');
    assert.ok(abortResults.codes.includes('indexeddb-transaction-aborted'));
    await abortContext.close();

    // Isolated profile exercises the real five-minute timer without making the
    // primary encryption/disable path flaky or shortening the production timer.
    const recoveryContext=await browser.newContext();
    await recoveryContext.addInitScript(() => {
      window.__HT_TEST__ = true;
      window.__HT_TEST_USE_INDEXEDDB__ = true;
    });
    const recoveryPage=await recoveryContext.newPage();
    await recoveryPage.goto(origin,{waitUntil:'networkidle'});
    await recoveryPage.evaluate(()=>window.HabitAppReady);
    await recoveryPage.evaluate(async()=>{
      window.__HT_TEST_API__.storage.setItem('ht:recovery:private','recover from encrypted backup after lockout');
      await window.__HT_TEST_API__.storage.flush();
      await window.__HT_TEST_API__.storage.enableEncryption('recovery profile strong passphrase');
      await window.__HT_TEST_API__.storage.flush();
    });
    await recoveryPage.addInitScript(()=>{
      const nativeSetTimeout=window.setTimeout.bind(window);
      window.setTimeout=(callback,delay,...args)=>
        nativeSetTimeout(callback,delay===300000?500:delay,...args);
    });
    await recoveryPage.reload({waitUntil:'networkidle'});
    await recoveryPage.locator('#vault-unlock').waitFor({state:'visible'});
    await recoveryPage.locator('#vault-unlock-passphrase').fill('recovery profile strong passphrase');
    await recoveryPage.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await recoveryPage.evaluate(()=>window.HabitAppReady);
    await recoveryPage.locator('#vault-unlock').waitFor({state:'visible',timeout:5000});
    assert.equal(await recoveryPage.locator('#view').innerText(),'',
      'The inactivity timer must hide app data again after the deadline');

    // The locked-screen recovery flow is a destructive, explicit path for a
    // user who has lost the passphrase but still has an external backup.
    recoveryPage.on('dialog',dialog=>dialog.accept());
    await recoveryPage.getByRole('button',{name:'Forgot your passphrase?'}).click();
    const eraseReload=recoveryPage.waitForNavigation({waitUntil:'networkidle'});
    await recoveryPage.getByRole('button',{name:'Erase this device'}).click();
    await eraseReload;
    await recoveryPage.evaluate(()=>window.HabitAppReady);
    const recoveryResult=await recoveryPage.evaluate(()=>({
      enabled:window.__HT_TEST_API__.storage.isVaultEnabled,
      record:window.__HT_TEST_API__.storage.getItem('ht:recovery:private'),
      marker:localStorage.getItem('ht:__vault_meta:v1')
    }));
    assert.equal(recoveryResult.enabled,false);
    assert.equal(recoveryResult.record,null);
    assert.equal(recoveryResult.marker,null);
    await recoveryContext.close();
    console.log('IndexedDB, localStorage, auto-lock and locked-vault recovery integrations passed.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});