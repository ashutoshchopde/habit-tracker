(function (global) {
  'use strict';

  const DATABASE_NAME = 'habit-tracker-data';
  const DATABASE_VERSION = 1;
  const RECORDS_STORE = 'records';
  const VAULT_META_KEY = 'ht:__vault_meta:v1';
  const VAULT_VERSION = 1;
  const VAULT_KDF = 'PBKDF2-HMAC-SHA-256';
  const VAULT_ITERATIONS = 600000;
  const VAULT_CHECK_TEXT = 'habit-tracker-local-vault-check:v1';

  function quotaError(message){
    const error = new Error(message || 'The device storage quota was exceeded.');
    error.name = 'QuotaExceededError';
    return error;
  }

  function createIndexedDBStorage(options){
    const config = options || {};
    const indexedDBApi = Object.prototype.hasOwnProperty.call(config,'indexedDB')
      ? config.indexedDB : global.indexedDB;
    const fallback = Object.prototype.hasOwnProperty.call(config,'fallback')
      ? config.fallback : global.localStorage;
    const testMode = config.testMode === true;
    const cache = new Map();
    const versions = new Map();
    const pendingWrites = new Set();
    let database = null;
    let backend = 'uninitialized';
    let initialized = false;
    let initializationPromise = null;
    let broadcastChannel = null;
    let lastWriteError = null;
    let initializationError = null;
    let quotaLimit = null;
    let mutationSequence = 0;
    let vaultEnabled = false;
    let vaultKey = null;
    let vaultMetadata = null;

    function ensureReady(){
      if (!initialized) throw new Error('Habit storage has not been initialized');
    }

    function nextVersion(key){
      mutationSequence += 1;
      versions.set(key,mutationSequence);
      return mutationSequence;
    }

    function requestResult(request){
      return new Promise((resolve,reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
      });
    }

    function openDatabase(){
      return new Promise((resolve,reject) => {
        let request;
        let settled = false;
        try {
          request = indexedDBApi.open(config.databaseName || DATABASE_NAME,DATABASE_VERSION);
        } catch (error) {
          settled = true;
          reject(error);
          return;
        }
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(RECORDS_STORE)){
            db.createObjectStore(RECORDS_STORE,{keyPath:'key'});
          }
        };
        request.onsuccess = () => {
          const openedDatabase = request.result;
          // A blocked request can still complete after initialize() has already
          // switched to its fallback backend. Close that late connection so it
          // cannot keep a future schema upgrade blocked.
          if (settled){
            if (openedDatabase && typeof openedDatabase.close === 'function'){
              openedDatabase.close();
            }
            return;
          }
          settled = true;
          resolve(openedDatabase);
        };
        request.onerror = () => {
          if (settled) return;
          settled = true;
          reject(request.error || new Error('Could not open IndexedDB'));
        };
        request.onblocked = () => {
          if (settled) return;
          settled = true;
          reject(new Error('Habit storage is blocked by another open tab. Close older app tabs and retry.'));
        };
      });
    }

    function readAllRecords(){
      return new Promise((resolve,reject) => {
        let transaction;
        let records = [];
        let settled = false;
        const fail = error => {
          if (settled) return;
          settled = true;
          reject(error || new Error('Could not read saved habit data'));
        };
        try { transaction = database.transaction(RECORDS_STORE,'readonly'); }
        catch (error) { fail(error); return; }
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(records);
        };
        transaction.onerror = () => fail(transaction.error);
        transaction.onabort = () => fail(transaction.error);
        try {
          const request = transaction.objectStore(RECORDS_STORE).getAll();
          request.onsuccess = () => { records = request.result || []; };
          request.onerror = () => fail(request.error);
        } catch (error) {
          try { transaction.abort(); } catch (_) {}
          fail(error);
        }
      });
    }

    function vaultError(code,message){
      const error = new Error(message);
      error.code = code;
      error.name = 'VaultError';
      return error;
    }

    function parseVaultMetadata(raw){
      if(typeof raw!=='string' || !raw) return null;
      let metadata;
      try { metadata=JSON.parse(raw); } catch (_) { return null; }
      if(!metadata || metadata.enabled!==true || metadata.version!==VAULT_VERSION ||
          metadata.kdf!==VAULT_KDF || metadata.iterations!==VAULT_ITERATIONS ||
          !['indexeddb','localstorage'].includes(metadata.backend) ||
          typeof metadata.salt!=='string' || !metadata.check ||
          typeof metadata.check.iv!=='string' || typeof metadata.check.data!=='string'){
        return null;
      }
      return metadata;
    }

    function vaultCrypto(){
      const cryptoApi=global.HabitBackupCrypto;
      if(!global.crypto?.subtle || !cryptoApi ||
          typeof cryptoApi.deriveKey!=='function' ||
          typeof cryptoApi.u8ToB64!=='function' ||
          typeof cryptoApi.b64ToU8!=='function'){
        throw vaultError('VAULT_UNSUPPORTED','This browser cannot provide the cryptography required for device data protection.');
      }
      return cryptoApi;
    }

    async function deriveVaultKey(passphrase,salt){
      if(typeof passphrase!=='string' || passphrase.length<12){
        throw new TypeError('Use a device-vault passphrase with at least 12 characters.');
      }
      return vaultCrypto().deriveKey(passphrase,salt,VAULT_ITERATIONS);
    }

    function vaultAdditionalData(recordKey){
      return new TextEncoder().encode('habit-tracker-vault:v1:'+recordKey);
    }

    async function encryptVaultValue(value,key,recordKey){
      const cryptoApi=vaultCrypto();
      const iv=global.crypto.getRandomValues(new Uint8Array(12));
      const encrypted=await global.crypto.subtle.encrypt({
        name:'AES-GCM',iv,additionalData:vaultAdditionalData(recordKey)
      },key,new TextEncoder().encode(String(value)));
      return JSON.stringify({
        __htVaultRecord:VAULT_VERSION,
        iv:cryptoApi.u8ToB64(iv),
        data:cryptoApi.u8ToB64(new Uint8Array(encrypted))
      });
    }

    async function decryptVaultValue(value,key,recordKey){
      const cryptoApi=vaultCrypto();
      let envelope;
      try { envelope=JSON.parse(value); } catch (_) {
        throw vaultError('VAULT_CORRUPT','Protected browser data is malformed.');
      }
      if(!envelope || envelope.__htVaultRecord!==VAULT_VERSION ||
          typeof envelope.iv!=='string' || typeof envelope.data!=='string'){
        throw vaultError('VAULT_CORRUPT','Protected browser data is incomplete.');
      }
      try {
        const plaintext=await global.crypto.subtle.decrypt({
          name:'AES-GCM',
          iv:cryptoApi.b64ToU8(envelope.iv),
          additionalData:vaultAdditionalData(recordKey)
        },key,cryptoApi.b64ToU8(envelope.data));
        return new TextDecoder().decode(plaintext);
      } catch (_) {
        throw vaultError('VAULT_CORRUPT','Protected browser data failed its integrity check.');
      }
    }

    async function createVaultMetadata(passphrase,storageBackend){
      const cryptoApi=vaultCrypto();
      const salt=global.crypto.getRandomValues(new Uint8Array(16));
      const key=await deriveVaultKey(passphrase,salt);
      const iv=global.crypto.getRandomValues(new Uint8Array(12));
      const check=await global.crypto.subtle.encrypt({
        name:'AES-GCM',iv,additionalData:vaultAdditionalData('__vault_check__')
      },key,new TextEncoder().encode(VAULT_CHECK_TEXT));
      return {
        key,
        metadata:{
          enabled:true,
          version:VAULT_VERSION,
          kdf:VAULT_KDF,
          iterations:VAULT_ITERATIONS,
          backend:storageBackend,
          salt:cryptoApi.u8ToB64(salt),
          check:{
            iv:cryptoApi.u8ToB64(iv),
            data:cryptoApi.u8ToB64(new Uint8Array(check))
          },
          updatedAt:new Date().toISOString()
        }
      };
    }

    async function unlockVaultRecords(records,passphrase){
      const cryptoApi=vaultCrypto();
      const metadataRecord=records.find(record=>record && record.key===VAULT_META_KEY);
      const metadata=parseVaultMetadata(metadataRecord && metadataRecord.value);
      if(!metadata) throw vaultError('VAULT_METADATA_INVALID','The device-vault metadata is missing or invalid.');
      if(typeof passphrase!=='string' || !passphrase){
        throw vaultError('VAULT_UNLOCK_REQUIRED','Enter your device-vault passphrase to unlock this data.');
      }
      try {
        const key=await deriveVaultKey(passphrase,cryptoApi.b64ToU8(metadata.salt));
        const check=await global.crypto.subtle.decrypt({
          name:'AES-GCM',
          iv:cryptoApi.b64ToU8(metadata.check.iv),
          additionalData:vaultAdditionalData('__vault_check__')
        },key,cryptoApi.b64ToU8(metadata.check.data));
        if(new TextDecoder().decode(check)!==VAULT_CHECK_TEXT) throw new Error('Vault verification failed');
        const decrypted=new Map();
        for(const record of records){
          if(!record || typeof record.key!=='string' || record.key===VAULT_META_KEY) continue;
          decrypted.set(record.key,await decryptVaultValue(record.value,key,record.key));
        }
        return {key,metadata,decrypted};
      } catch (error) {
        if(error && error.code==='VAULT_CORRUPT') throw error;
        throw vaultError('VAULT_UNLOCK_FAILED','That passphrase could not unlock this device’s protected data. Your saved data has not been changed.');
      }
    }

    function readRecord(key){
      return new Promise((resolve,reject)=>{
        let transaction;
        try { transaction=database.transaction(RECORDS_STORE,'readonly'); }
        catch(error){ reject(error); return; }
        const request=transaction.objectStore(RECORDS_STORE).get(key);
        request.onsuccess=()=>resolve(request.result || null);
        request.onerror=()=>reject(request.error || new Error('Could not read protected storage metadata'));
        transaction.onabort=()=>reject(transaction.error || new Error('Could not read protected storage metadata'));
      });
    }

    function startCrossTabSync(){
      if (backend !== 'indexeddb' || broadcastChannel) return;
      const Channel = Object.prototype.hasOwnProperty.call(config,'BroadcastChannel')
        ? config.BroadcastChannel : global.BroadcastChannel;
      if (typeof Channel !== 'function') return;
      try {
        broadcastChannel = new Channel('habit-tracker-storage:' + (config.databaseName || DATABASE_NAME));
        broadcastChannel.onmessage = event => {
          const message = event && event.data;
          if(!message) return;
          if(message.type==='vault-state-changed'){
            if(typeof global.dispatchEvent==='function' && typeof global.CustomEvent==='function'){
              global.dispatchEvent(new CustomEvent('habitvaultstatechange'));
            }
            return;
          }
          if (message.type !== 'mutations' || !Array.isArray(message.operations)) return;
          Promise.resolve().then(async()=>{
          for (const operation of message.operations){
            if (!operation || typeof operation.key !== 'string'){
              if (operation && operation.type === 'clear'){
                for (const key of cache.keys()) nextVersion(key);
                cache.clear();
              }
              continue;
            }
            if (operation.type === 'delete') cache.delete(operation.key);
            else if (operation.type === 'put' && typeof operation.value === 'string'){
              const value=vaultEnabled
                ? await decryptVaultValue(operation.value,vaultKey,operation.key)
                : operation.value;
              cache.set(operation.key,value);
            }
            nextVersion(operation.key);
          }
          if (typeof global.CustomEvent === 'function'){
            global.dispatchEvent(new CustomEvent('habitstoragechange',{detail:{source:'remote',operations:message.operations}}));
          }
          }).catch(error=>{
            lastWriteError=error;
            if(typeof global.CustomEvent==='function'){
              global.dispatchEvent(new CustomEvent('habitstorageerror',{detail:{name:error.name,message:error.message}}));
            }
          });
        };
      } catch (_) {
        broadcastChannel = null;
      }
    }

    async function encodePersistedOperations(operations){
      if(!vaultEnabled) return operations;
      const encoded=[];
      for(const operation of operations){
        if(operation.type==='put' && operation.key!==VAULT_META_KEY &&
            (backend==='indexeddb' || operation.key.startsWith('ht:'))){
          encoded.push({...operation,value:await encryptVaultValue(operation.value,vaultKey,operation.key)});
        }else{
          encoded.push(operation);
        }
      }
      return encoded;
    }

    async function persistAndBroadcast(operations){
      const persistedOperations=await encodePersistedOperations(operations);
      await persistOperations(persistedOperations);
      if (broadcastChannel){
        try { broadcastChannel.postMessage({type:'mutations',operations:persistedOperations}); } catch (_) {}
      }
    }

    function closeCrossTabSync(){
      if (!broadcastChannel) return;
      const channel = broadcastChannel;
      broadcastChannel = null;
      try { channel.onmessage = null; } catch (_) {}
      try { channel.close(); } catch (_) {}
    }

    function calculateBytes(entries){
      let total = 0;
      for (const [key,value] of entries){
        total += (String(key).length + String(value).length) * 2;
      }
      return total;
    }

    function checkTestQuota(operations){
      if (!testMode || quotaLimit === null) return;
      const projected = new Map(cache);
      for (const operation of operations){
        if (operation.type === 'delete') projected.delete(operation.key);
        else if (operation.type === 'clear') projected.clear();
        else projected.set(operation.key,operation.value);
      }
      if (calculateBytes(projected) > quotaLimit){
        throw quotaError('Simulated IndexedDB quota exceeded');
      }
    }

    function persistOperations(operations){
      if (!operations.length) return Promise.resolve();
      checkTestQuota(operations);

      if (backend === 'localstorage'){
        const previous = new Map();
        try {
          for (const operation of operations){
            if (operation.type === 'clear'){
              for (let index=0;index<fallback.length;index++){
                const key = fallback.key(index);
                if (key !== null) previous.set(key,fallback.getItem(key));
              }
              fallback.clear();
            } else {
              if (!previous.has(operation.key)) previous.set(operation.key,fallback.getItem(operation.key));
              if (operation.type === 'delete') fallback.removeItem(operation.key);
              else fallback.setItem(operation.key,operation.value);
            }
          }
          return Promise.resolve();
        } catch (error) {
          try {
            fallback.clear();
            for (const [key,value] of previous){
              if (value !== null) fallback.setItem(key,value);
            }
          } catch (_) {}
          return Promise.reject(error);
        }
      }

      if (!database) return Promise.reject(new Error('IndexedDB is not available'));
      return new Promise((resolve,reject) => {
        let transaction;
        let settled = false;
        const fail = error => {
          if (settled) return;
          settled = true;
          reject(error || new Error('Could not save habit data'));
        };
        try { transaction = database.transaction(RECORDS_STORE,'readwrite'); }
        catch (error) { fail(error); return; }
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        transaction.onerror = () => fail(transaction.error);
        transaction.onabort = () => fail(transaction.error);
        try {
          const store = transaction.objectStore(RECORDS_STORE);
          for (const operation of operations){
            if (operation.type === 'clear') store.clear();
            else if (operation.type === 'delete') store.delete(operation.key);
            else store.put({key:operation.key,value:operation.value});
          }
        } catch (error) {
          try { transaction.abort(); } catch (_) {}
          fail(error);
        }
      });
    }

    function trackWrite(promise, rollback){
      const tracked = Promise.resolve(promise).catch(error => {
        lastWriteError = error;
        if (typeof rollback === 'function') rollback();
        if (typeof global.CustomEvent === 'function'){
          global.dispatchEvent(new CustomEvent('habitstorageerror',{detail:{name:error.name,message:error.message}}));
        }
        throw error;
      });
      pendingWrites.add(tracked);
      tracked.finally(() => pendingWrites.delete(tracked)).catch(() => {});
      tracked.catch(() => {});
      return tracked;
    }

    function initialize(){
      if (initialized) return Promise.resolve(api);
      if (initializationPromise) return initializationPromise;
      initializationPromise = (async () => {
      if (indexedDBApi && typeof indexedDBApi.open === 'function'){
        try {
          database = await openDatabase();
          const records = await readAllRecords();
          for (const record of records){
            if (record && typeof record.key === 'string' && typeof record.value === 'string'){
              cache.set(record.key,record.value);
            }
          }
          backend = 'indexeddb';
          database.onversionchange = () => {
            database.close();
            database = null;
            closeCrossTabSync();
            lastWriteError = new Error('Habit storage was upgraded in another tab. Reload this tab to continue.');
          };
        } catch (error) {
          initializationError = error;
          database = null;
          backend = fallback ? 'localstorage' : 'memory';
          if (backend === 'localstorage'){
            if (global.console && typeof global.console.info === 'function') global.console.info('IndexedDB startup fallback:',error && error.name,error && error.message);
            try {
              for (let index = 0; index < fallback.length; index++){
                const key = fallback.key(index);
                if (key !== null) cache.set(key,fallback.getItem(key));
              }
            } catch (fallbackError) {
              backend = 'memory';
              lastWriteError = fallbackError;
            }
          } else {
            lastWriteError = error;
          }
        }
      } else {
        initializationError = new Error('IndexedDB is not available in this browser context');
        backend = fallback ? 'localstorage' : 'memory';
        if (backend === 'localstorage'){
          try {
            for (let index = 0; index < fallback.length; index++){
              const key = fallback.key(index);
              if (key !== null) cache.set(key,fallback.getItem(key));
            }
          } catch (error) {
            backend = 'memory';
            lastWriteError = error;
          }
        }
      }
      initialized = true;
      startCrossTabSync();
      return api;
      })();
      return initializationPromise;
    }

    function getItem(key){
      ensureReady();
      const name = String(key);
      return cache.has(name) ? cache.get(name) : null;
    }

    function setItem(key,value){
      ensureReady();
      const name = String(key), next = String(value);
      const hadPrevious = cache.has(name);
      const previous = cache.get(name);
      const version = nextVersion(name);
      cache.set(name,next);
      const rollback = () => {
        if (versions.get(name) !== version || cache.get(name) !== next) return;
        if (hadPrevious) cache.set(name,previous);
        else cache.delete(name);
        nextVersion(name);
      };
      trackWrite(persistAndBroadcast([{type:'put',key:name,value:next}]),rollback);
    }

    function removeItem(key){
      ensureReady();
      const name = String(key);
      if (!cache.has(name)) return;
      const previous = cache.get(name);
      const version = nextVersion(name);
      cache.delete(name);
      const rollback = () => {
        if (versions.get(name) !== version || cache.has(name)) return;
        cache.set(name,previous);
        nextVersion(name);
      };
      trackWrite(persistAndBroadcast([{type:'delete',key:name}]),rollback);
    }

    function clear(){
      ensureReady();
      const previous = new Map(cache);
      for (const key of cache.keys()) nextVersion(key);
      cache.clear();
      trackWrite(persistAndBroadcast([{type:'clear'}]),() => {
        for (const [key,value] of previous){
          if (!cache.has(key)) cache.set(key,value);
          nextVersion(key);
        }
      });
    }

    function keys(){
      ensureReady();
      return Array.from(cache.keys()).sort();
    }

    async function flush(){
      ensureReady();
      while (pendingWrites.size){
        const writes = Array.from(pendingWrites);
        await Promise.allSettled(writes);
      }
      if (lastWriteError){
        const error = lastWriteError;
        lastWriteError = null;
        throw error;
      }
    }

    async function applyBatch(batch){
      ensureReady();
      await flush();
      const setEntries = Array.isArray(batch && batch.setEntries) ? batch.setEntries : [];
      const removeKeys = Array.isArray(batch && batch.removeKeys) ? batch.removeKeys : [];
      const operations = [];
      const setMap = new Map();
      for (const entry of setEntries){
        if (!Array.isArray(entry) || entry.length < 2) throw new TypeError('Batch entries must be [key, value] pairs');
        setMap.set(String(entry[0]),String(entry[1]));
      }
      const removeSet = new Set(removeKeys.map(String));
      for (const key of removeSet){
        if (!setMap.has(key)) operations.push({type:'delete',key});
      }
      for (const [key,value] of setMap) operations.push({type:'put',key,value});
      await persistAndBroadcast(operations);
      for (const key of removeSet){
        if (!setMap.has(key)){
          cache.delete(key);
          nextVersion(key);
        }
      }
      for (const [key,value] of setMap){
        cache.set(key,value);
        nextVersion(key);
      }
      return true;
    }

    function usedBytes(){
      ensureReady();
      return calculateBytes(cache);
    }

    function setQuotaForTests(limitBytes){
      if (!testMode) throw new Error('Test storage controls are disabled');
      if (limitBytes !== null && (!Number.isFinite(limitBytes) || limitBytes < 0)){
        throw new TypeError('Quota must be a non-negative byte count or null');
      }
      quotaLimit = limitBytes;
      return {usedBytes:usedBytes(),limitBytes:quotaLimit};
    }

    function close(){
      closeCrossTabSync();
      if (database){
        try { database.close(); } catch (_) {}
        database = null;
      }
    }

    const api = Object.freeze({
      // Domain stores validate the Storage interface while app.js is loading,
      // before IndexedDB hydration begins. The cache size is safe to inspect early.
      get length(){ return cache.size; },
      get backend(){ return backend; },
      get persistenceError(){ return lastWriteError; },
      get initializationError(){ return initializationError; },
      key(index){
        const all = keys();
        return Number.isInteger(index) && index >= 0 ? (all[index] === undefined ? null : all[index]) : null;
      },
      keys,getItem,setItem,removeItem,clear,initialize,flush,applyBatch,usedBytes,close,
      setQuotaForTests: testMode ? setQuotaForTests : undefined
    });
    return api;
  }

  function createLocalStorageTestAdapter(storage){
    const nativeSetItem = storage.setItem;
    const nativeClear = storage.clear;
    const api = {
      get length(){ return storage.length; },
      get backend(){ return 'localstorage-test'; },
      get persistenceError(){ return null; },
      key(index){ return storage.key(index); },
      keys(){
        const keys = [];
        for (let index=0;index<storage.length;index++){
          const key = storage.key(index);
          if (key !== null) keys.push(key);
        }
        return keys;
      },
      getItem(key){ return storage.getItem(String(key)); },
      setItem(key,value){ storage.setItem(String(key),String(value)); },
      removeItem(key){ storage.removeItem(String(key)); },
      clear(){ storage.clear(); },
      initialize(){ return Promise.resolve(api); },
      flush(){ return Promise.resolve(); },
      usedBytes(){
        let bytes = 0;
        for (let index=0;index<storage.length;index++){
          const key = storage.key(index);
          if (key !== null) bytes += (key.length + (storage.getItem(key) || '').length) * 2;
        }
        return bytes;
      },
      async applyBatch(batch){
        const before = new Map();
        for (let index=0;index<storage.length;index++){
          const key = storage.key(index);
          if (key !== null) before.set(key,storage.getItem(key));
        }
        try {
          for (const key of (Array.isArray(batch && batch.removeKeys) ? batch.removeKeys : [])){
            storage.removeItem(String(key));
          }
          for (const entry of (Array.isArray(batch && batch.setEntries) ? batch.setEntries : [])){
            if (!Array.isArray(entry) || entry.length < 2) throw new TypeError('Batch entries must be [key, value] pairs');
            storage.setItem(String(entry[0]),String(entry[1]));
          }
          return true;
        } catch (error) {
          try {
            nativeClear.call(storage);
            for (const [key,value] of before) nativeSetItem.call(storage,key,value);
          } catch (_) {}
          throw error;
        }
      }
    };
    return Object.freeze(api);
  }

  if (global.__HT_TEST__ === true){
    global.HabitStorage = createLocalStorageTestAdapter(global.localStorage);
    global.HabitStorageFactory = Object.freeze({createIndexedDBStorage:createIndexedDBStorage});
  } else {
    global.HabitStorage = createIndexedDBStorage();
  }
})(window);
