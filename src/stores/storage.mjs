import { LocalDiagnostics } from '../utils/local-diagnostics.mjs';

const storageFactories = (() => {
  'use strict';
  const global = typeof window !== 'undefined' ? window : globalThis;

  const DATABASE_NAME = 'habit-tracker-data';
  const DATABASE_VERSION = 1;
  const RECORDS_STORE = 'records';
  const VAULT_META_KEY = 'ht:__vault_meta:v1';
  const VAULT_INDEX_KEY = 'ht:__vault_index:v1';
  const VAULT_INDEX_VERSION = 1;
  const VAULT_VERSION = 1;
  const VAULT_KDF = 'PBKDF2-HMAC-SHA-256';
  const VAULT_ITERATIONS = 600000;
  // KDF version 0 represents existing metadata without an explicit version.
  // Version 1 keeps the same work factor; future versions add bounded policies
  // here and advance VAULT_CURRENT_KDF_VERSION.
  const VAULT_CURRENT_KDF_VERSION = 1;
  const VAULT_KDF_POLICIES = Object.freeze({
    0:Object.freeze({kdf:VAULT_KDF,iterations:VAULT_ITERATIONS}),
    1:Object.freeze({kdf:VAULT_KDF,iterations:VAULT_ITERATIONS})
  });
  const VAULT_CHECK_TEXT = 'habit-tracker-local-vault-check:v1';

  function recordLocalDiagnostic(code){
    try { LocalDiagnostics.record(code); }
    catch (_error) { /* Diagnostics must never alter storage success or failure semantics. */ }
  }

  function diagnosticCodeForError(error,fallback){
    if(error && error.name==='AbortError') return 'indexeddb-transaction-aborted';
    if(error && error.name==='QuotaExceededError') return 'storage-quota-exceeded';
    if(error && error.code==='VAULT_CORRUPT') return 'vault-integrity-failed';
    if(error && error.code==='VAULT_METADATA_INVALID') return 'vault-metadata-invalid';
    if(error && error.code==='VAULT_STORAGE_UNAVAILABLE') return 'vault-storage-unavailable';
    return fallback;
  }

  /* HT_TEST_ONLY_START */
  function quotaError(message){
    const error = new Error(message || 'The device storage quota was exceeded.');
    error.name = 'QuotaExceededError';
    return error;
  }  /* HT_TEST_ONLY_END */


  function createIndexedDBStorage(options){
    const config = options || {};
    const indexedDBApi = Object.prototype.hasOwnProperty.call(config,'indexedDB')
      ? config.indexedDB : global.indexedDB;
    const fallback = Object.prototype.hasOwnProperty.call(config,'fallback')
      ? config.fallback : global.localStorage;
    /* HT_TEST_ONLY_START */
    const testMode = config.testMode === true;
    /* HT_TEST_ONLY_END */
    const cache = new Map();
    const versions = new Map();
    const pendingWrites = new Set();
    const activeTransactions = new Set();
    let database = null;
    let backend = 'uninitialized';
    let initialized = false;
    let initializationPromise = null;
    let broadcastChannel = null;
    // Preserve BroadcastChannel delivery order even when a message needs an
    // asynchronous vault-metadata check before its cache mutation is applied.
    let crossTabMessageQueue = Promise.resolve();
    let persistQueue = Promise.resolve();
    let lastWriteError = null;
    let initializationError = null;
    /* HT_TEST_ONLY_START */
    let quotaLimit = null;
    /* HT_TEST_ONLY_END */
    let mutationSequence = 0;
    const prefixRevisions = new Map();
    let vaultEnabled = false;
    let vaultKey = null;
    let vaultMetadata = null;
    let vaultRecordKeys = new Set();
    let vaultIndexCiphertext = null;
    let locked = false;

    function ensureReady(){
      if(locked) throw vaultError('VAULT_LOCKED','Protected device data is locked. Unlock the device vault to continue.');
      if (!initialized) throw new Error('Habit storage has not been initialized');
    }

    function revisionForPrefixes(prefixes){
      if(!Array.isArray(prefixes)){
        throw new TypeError('Storage revision prefixes must be an array');
      }
      const normalized=Array.from(new Set(prefixes.map(prefix=>{
        if(typeof prefix!=='string' || !prefix || prefix.length>128){
          throw new TypeError('Storage revision prefixes must be non-empty strings up to 128 characters');
        }
        return prefix;
      }))).sort();
      for(const prefix of normalized){
        if(!prefixRevisions.has(prefix)){
          if(prefixRevisions.size>=32){
            throw new RangeError('Storage revision prefix limit exceeded');
          }
          // Registration establishes the current revision as the baseline.
          // Future mutations to matching keys advance this scoped token.
          prefixRevisions.set(prefix,mutationSequence);
        }
      }
      return normalized.map(prefix=>prefix+':'+prefixRevisions.get(prefix)).join('|');
    }

    function nextVersion(key){
      mutationSequence += 1;
      versions.set(key,mutationSequence);
      for(const prefix of prefixRevisions.keys()){
        if(key===prefix || key.startsWith(prefix)){
          prefixRevisions.set(prefix,mutationSequence);
        }
      }
      return mutationSequence;
    }

    function openDatabase(){
      return new Promise((resolve,reject) => {
        let request;
        let settled = false;
        try {
          request = indexedDBApi.open(config.databaseName || DATABASE_NAME,DATABASE_VERSION);
        } catch (error) {
          settled = true;
          recordLocalDiagnostic('indexeddb-open-failed');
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
          recordLocalDiagnostic('indexeddb-open-failed');
          reject(request.error || new Error('Could not open IndexedDB'));
        };
        request.onblocked = () => {
          if (settled) return;
          settled = true;
          recordLocalDiagnostic('indexeddb-open-failed');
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
          recordLocalDiagnostic(diagnosticCodeForError(error,'indexeddb-read-failed'));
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
        transaction.onabort = () => fail(transaction.error || new DOMException('IndexedDB read aborted','AbortError'));
        try {
          const request = transaction.objectStore(RECORDS_STORE).getAll();
          request.onsuccess = () => { records = request.result || []; };
          request.onerror = () => fail(request.error);
        } catch (error) {
          // Abort is best-effort cleanup; the original read error remains observable.
          try { transaction.abort(); } catch (_abortError) { /* The read failure below remains authoritative. */ }
          fail(error);
        }
      });
    }

    async function mapInChunks(items,mapper,chunkSize=16){
      const source=Array.from(items||[]);
      const size=Number.isInteger(chunkSize)?Math.max(1,Math.min(32,chunkSize)):16;
      const output=[];
      for(let offset=0;offset<source.length;offset+=size){
        const chunk=source.slice(offset,offset+size);
        const mapped=await Promise.all(chunk.map(mapper));
        output.push(...mapped);
      }
      return output;
    }

    function vaultError(code,message){
      if(code==='VAULT_CORRUPT') recordLocalDiagnostic('vault-integrity-failed');
      else if(code==='VAULT_METADATA_INVALID') recordLocalDiagnostic('vault-metadata-invalid');
      else if(code==='VAULT_UNLOCK_FAILED') recordLocalDiagnostic('vault-unlock-failed');
      else if(code==='VAULT_STORAGE_UNAVAILABLE') recordLocalDiagnostic('vault-storage-unavailable');
      const error = new Error(message);
      error.code = code;
      error.name = 'VaultError';
      return error;
    }

    function parseVaultMetadata(raw){
      if(typeof raw!=='string' || !raw) return null;
      let metadata;
      try { metadata=JSON.parse(raw); }
      catch (_error) {
        // Callers distinguish a missing marker from malformed non-empty metadata.
        return null;
      }
      if(!metadata || metadata.enabled!==true || metadata.version!==VAULT_VERSION ||
          !['indexeddb','localstorage'].includes(metadata.backend) ||
          typeof metadata.salt!=='string' || !metadata.check ||
          typeof metadata.check.iv!=='string' || typeof metadata.check.data!=='string'){
        return null;
      }
      // Missing KDF versions are the original metadata format. Only a fixed
      // allowlist is accepted; never derive with attacker-selected work factors.
      const kdfVersion=metadata.kdfVersion===undefined ? 0 : metadata.kdfVersion;
      if(!Number.isSafeInteger(kdfVersion) || kdfVersion<0 ||
          kdfVersion>VAULT_CURRENT_KDF_VERSION ||
          !Object.prototype.hasOwnProperty.call(VAULT_KDF_POLICIES,kdfVersion)){
        return null;
      }
      const policy=VAULT_KDF_POLICIES[kdfVersion];
      if(metadata.kdf!==policy.kdf || metadata.iterations!==policy.iterations) return null;
      return {...metadata,kdfVersion};
    }

    function isCurrentVaultMetadata(metadata){
      return Boolean(vaultEnabled && vaultMetadata && metadata &&
        metadata.version===vaultMetadata.version &&
        metadata.kdfVersion===vaultMetadata.kdfVersion &&
        metadata.kdf===vaultMetadata.kdf &&
        metadata.iterations===vaultMetadata.iterations &&
        metadata.salt===vaultMetadata.salt &&
        metadata.check && vaultMetadata.check &&
        metadata.check.iv===vaultMetadata.check.iv &&
        metadata.check.data===vaultMetadata.check.data);
    }

    let vaultCryptoPromise=null;
    async function vaultCrypto(){
      if(!global.crypto?.subtle){
        throw vaultError('VAULT_UNSUPPORTED','This browser cannot provide the cryptography required for device data protection.');
      }
      if(!vaultCryptoPromise){
        vaultCryptoPromise=import('../utils/backup-crypto.mjs')
          .then(module=>module.BackupCrypto)
          .catch(error=>{vaultCryptoPromise=null;throw error;});
      }
      const cryptoApi=await vaultCryptoPromise;
      if(!cryptoApi ||
          typeof cryptoApi.deriveKey!=='function' ||
          typeof cryptoApi.u8ToB64!=='function' ||
          typeof cryptoApi.b64ToU8!=='function'){
        throw vaultError('VAULT_UNSUPPORTED','This browser cannot provide the cryptography required for device data protection.');
      }
      return cryptoApi;
    }

    async function deriveVaultKey(passphrase,salt,kdfVersion){
      if(typeof passphrase!=='string' || passphrase.length<12){
        throw new TypeError('Use a device-vault passphrase with at least 12 characters.');
      }
      if(new TextEncoder().encode(passphrase).length>1024){
        throw new TypeError('Device-vault passphrases must be 1,024 UTF-8 bytes or fewer.');
      }
      const version=kdfVersion===undefined ? VAULT_CURRENT_KDF_VERSION : kdfVersion;
      if(!Number.isSafeInteger(version) ||
          !Object.prototype.hasOwnProperty.call(VAULT_KDF_POLICIES,version) ||
          version>VAULT_CURRENT_KDF_VERSION){
        throw vaultError('VAULT_METADATA_INVALID','The device-vault KDF version is unsupported.');
      }
      return (await vaultCrypto()).deriveKey(passphrase,salt,VAULT_KDF_POLICIES[version].iterations);
    }

    function vaultAdditionalData(recordKey){
      return new TextEncoder().encode('habit-tracker-vault:v1:'+recordKey);
    }

    async function encryptVaultValue(value,key,recordKey){
      const cryptoApi=await vaultCrypto();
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
      const cryptoApi=await vaultCrypto();
      let envelope;
      try { envelope=JSON.parse(value); }
      catch (_error) {
        // The caller receives a safe integrity error; the parse message is discarded.
        throw vaultError('VAULT_CORRUPT','Protected browser data is malformed.');
      }
      if(!envelope || envelope.__htVaultRecord!==VAULT_VERSION ||
          typeof envelope.iv!=='string' || typeof envelope.data!=='string'){
        throw vaultError('VAULT_CORRUPT','Protected browser data is incomplete.');
      }
      const iv=cryptoApi.b64ToU8(envelope.iv);
      const ciphertext=cryptoApi.b64ToU8(envelope.data);
      if(iv.length!==12 || ciphertext.length<16){
        throw vaultError('VAULT_CORRUPT','Protected browser data has invalid cryptographic fields.');
      }
      try {
        const plaintext=await global.crypto.subtle.decrypt({
          name:'AES-GCM',
          iv,
          additionalData:vaultAdditionalData(recordKey)
        },key,ciphertext);
        return new TextDecoder('utf-8',{fatal:true}).decode(plaintext);
      } catch (_decryptError) {
        // Authentication failures must never expose WebCrypto's low-level detail.
        throw vaultError('VAULT_CORRUPT','Protected browser data failed its integrity check.');
      }
    }

    async function createVaultMetadata(passphrase,storageBackend){
      const cryptoApi=await vaultCrypto();
      const salt=global.crypto.getRandomValues(new Uint8Array(16));
      const key=await deriveVaultKey(passphrase,salt,VAULT_CURRENT_KDF_VERSION);
      const iv=global.crypto.getRandomValues(new Uint8Array(12));
      const check=await global.crypto.subtle.encrypt({
        name:'AES-GCM',iv,additionalData:vaultAdditionalData('__vault_check__')
      },key,new TextEncoder().encode(VAULT_CHECK_TEXT+':'+storageBackend));
      return {
        key,
        metadata:{
          enabled:true,
          version:VAULT_VERSION,
          kdfVersion:VAULT_CURRENT_KDF_VERSION,
          kdf:VAULT_KDF_POLICIES[VAULT_CURRENT_KDF_VERSION].kdf,
          iterations:VAULT_KDF_POLICIES[VAULT_CURRENT_KDF_VERSION].iterations,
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
      const cryptoApi=await vaultCrypto();
      const metadataRecord=records.find(record=>record && record.key===VAULT_META_KEY);
      const metadata=parseVaultMetadata(metadataRecord && metadataRecord.value);
      if(!metadata) throw vaultError('VAULT_METADATA_INVALID','The device-vault metadata is missing or invalid.');
      if(typeof passphrase!=='string' || !passphrase){
        throw vaultError('VAULT_UNLOCK_REQUIRED','Enter your device-vault passphrase to unlock this data.');
      }
      try {
        const salt=cryptoApi.b64ToU8(metadata.salt);
        const checkIv=cryptoApi.b64ToU8(metadata.check.iv);
        const checkData=cryptoApi.b64ToU8(metadata.check.data);
        if(salt.length!==16 || checkIv.length!==12 || checkData.length<16){
          throw vaultError('VAULT_METADATA_INVALID','The device-vault metadata contains invalid cryptographic fields.');
        }
        const key=await deriveVaultKey(passphrase,salt,metadata.kdfVersion);
        const check=await global.crypto.subtle.decrypt({
          name:'AES-GCM',
          iv:checkIv,
          additionalData:vaultAdditionalData('__vault_check__')
        },key,checkData);
        if(new TextDecoder('utf-8',{fatal:true}).decode(check)!==VAULT_CHECK_TEXT+':'+metadata.backend){
          throw new Error('Vault verification failed');
        }
        const indexRecord=metadata.backend==='indexeddb'
          ?records.find(record=>record && record.key===VAULT_INDEX_KEY) : null;
        const protectedRecords=records.filter(record=>
          record && typeof record.key==='string' &&
          record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY &&
          !(metadata.backend==='localstorage' &&
            (!record.key.startsWith('ht:') || record.key==='ht:theme:v1'))
        );
        const decryptedEntries=await mapInChunks(protectedRecords,async record=>{
          try{
            return [record.key,await decryptVaultValue(record.value,key,record.key)];
          }catch(error){
            // Retain the offending key for diagnostics without exposing values.
            if(error && error.code==='VAULT_CORRUPT') error.recordKey=record.key;
            throw error;
          }
        });
        const decrypted=new Map(decryptedEntries);
        const recordKeys=Array.from(decrypted.keys()).sort();
        if(indexRecord){
          let indexPlaintext;
          try{
            indexPlaintext=await decryptVaultValue(indexRecord.value,key,VAULT_INDEX_KEY);
          }catch(error){
            if(error && error.code==='VAULT_CORRUPT') error.recordKey=VAULT_INDEX_KEY;
            throw error;
          }
          let indexPayload;
          try { indexPayload=JSON.parse(indexPlaintext); }
          catch(_error){
            throw vaultError('VAULT_CORRUPT','The protected record index is malformed.');
          }
          const indexedKeys=indexPayload && indexPayload.version===VAULT_INDEX_VERSION
            ?indexPayload.keys:null;
          if(!Array.isArray(indexedKeys) ||
              indexedKeys.some(item=>typeof item!=='string' || !item || item===VAULT_META_KEY || item===VAULT_INDEX_KEY) ||
              new Set(indexedKeys).size!==indexedKeys.length ||
              indexedKeys.some((item,index)=>index>0 && indexedKeys[index-1]>=item) ||
              indexedKeys.length!==recordKeys.length ||
              indexedKeys.some((item,index)=>item!==recordKeys[index])){
            throw vaultError('VAULT_CORRUPT','The protected record index failed its integrity check.');
          }
        }
        return {
          key,metadata,decrypted,recordKeys,
          indexValue:indexRecord && indexRecord.value,
          indexMissing:metadata.backend==='indexeddb' && !indexRecord
        };
      } catch (error) {
        if(error && error.code==='VAULT_CORRUPT') throw error;
        throw vaultError('VAULT_UNLOCK_FAILED','That passphrase could not unlock this device’s protected data. Your saved data has not been changed.');
      }
    }

    async function migrateVaultKdf(passphrase){
      if(!vaultEnabled || !vaultMetadata || vaultMetadata.kdfVersion===VAULT_CURRENT_KDF_VERSION) return false;
      try{
        const currentPolicy=VAULT_KDF_POLICIES[VAULT_CURRENT_KDF_VERSION];
        const requiresRekey=vaultMetadata.kdf!==currentPolicy.kdf ||
          vaultMetadata.iterations!==currentPolicy.iterations;
        let nextKey=vaultKey;
        let nextMetadata;
        let nextRecordKeys=vaultRecordKeys;
        let nextIndexValue=vaultIndexCiphertext;
        const operations=[];
        if(requiresRekey){
          // Future work-factor increases get a fresh salt/key; every record
          // is encrypted before the new ciphertext and metadata are committed.
          const created=await createVaultMetadata(passphrase,backend);
          nextKey=created.key;
          nextMetadata=created.metadata;
          const entries=[...cache.entries()].filter(([key])=>
            backend==='indexeddb' || (key.startsWith('ht:') && key!=='ht:theme:v1')
          );
          const reencrypted=await mapInChunks(entries,async([key,value])=>({
            type:'put',key,value:await encryptVaultValue(value,nextKey,key)
          }));
          operations.push(...reencrypted);
          if(backend==='indexeddb'){
            const recordKeys=entries.map(([key])=>key).sort();
            nextIndexValue=await encryptVaultValue(
              JSON.stringify({version:VAULT_INDEX_VERSION,keys:recordKeys}),nextKey,VAULT_INDEX_KEY
            );
            operations.push({type:'put',key:VAULT_INDEX_KEY,value:nextIndexValue});
            nextRecordKeys=new Set(recordKeys);
          }
        }else{
          // Version 0 and 1 intentionally share the same work factor today;
          // upgrade only metadata, preserving all existing ciphertext bytes.
          nextMetadata={...vaultMetadata,kdfVersion:VAULT_CURRENT_KDF_VERSION,updatedAt:new Date().toISOString()};
        }
        operations.push({type:'put',key:VAULT_META_KEY,value:JSON.stringify(nextMetadata)});
        await persistOperations(operations,requiresRekey && backend==='indexeddb'
          ?vaultIndexCiphertext:undefined);
        if(backend==='indexeddb'){
          vaultRecordKeys=nextRecordKeys;
          vaultIndexCiphertext=nextIndexValue;
        }
        if(backend==='indexeddb' && fallback){
          try { fallback.setItem(VAULT_META_KEY,JSON.stringify(nextMetadata)); }
          catch(_error){ recordLocalDiagnostic('vault-marker-write-failed'); }
        }
        vaultKey=nextKey;
        vaultMetadata=nextMetadata;
        if(broadcastChannel){
          try { broadcastChannel.postMessage({type:'vault-state-changed'}); }
          catch(_error){ /* The metadata transaction is authoritative. */ }
        }
        return true;
      }catch(_error){
        // A failed upgrade leaves the old authenticated vault and active key intact.
        recordLocalDiagnostic('vault-kdf-upgrade-failed');
        return false;
      }
    }

    function readRecord(key){
      return new Promise((resolve,reject)=>{
        let transaction;
        let settled=false;
        let record=null;
        let requestSucceeded=false;
        const fail=error=>{
          if(settled) return;
          settled=true;
          recordLocalDiagnostic(diagnosticCodeForError(error,'indexeddb-read-failed'));
          reject(error || new Error('Could not read protected storage metadata'));
        };
        try { transaction=database.transaction(RECORDS_STORE,'readonly'); }
        catch(error){ fail(error); return; }
        transaction.oncomplete=()=>{
          if(settled) return;
          settled=true;
          resolve(requestSucceeded ? record : null);
        };
        transaction.onerror=()=>fail(transaction.error);
        transaction.onabort=()=>fail(transaction.error || new DOMException('IndexedDB metadata read aborted','AbortError'));
        try {
          const request=transaction.objectStore(RECORDS_STORE).get(key);
          request.onsuccess=()=>{
            record=request.result || null;
            requestSucceeded=true;
          };
          request.onerror=()=>fail(request.error);
        } catch(error) {
          try { transaction.abort(); } catch (_abortError) { /* The read error below remains authoritative. */ }
          fail(error);
        }
      });
    }

    async function readAuthenticatedVaultIndex(){
      if(!vaultEnabled || backend!=='indexeddb' || !vaultKey){
        throw vaultError('VAULT_LOCKED','Protected device data is locked.');
      }
      const sessionKey=vaultKey;
      const metadataRecord=await readRecord(VAULT_META_KEY);
      const currentMetadata=parseVaultMetadata(metadataRecord && metadataRecord.value);
      if(!isCurrentVaultMetadata(currentMetadata)){
        throw vaultError('VAULT_SESSION_STALE','The device-vault session changed in another tab. Reload and unlock before continuing.');
      }
      const record=await readRecord(VAULT_INDEX_KEY);
      if(!record || typeof record.value!=='string'){
        throw vaultError('VAULT_CORRUPT','The protected record index is missing.');
      }
      const plaintext=await decryptVaultValue(record.value,sessionKey,VAULT_INDEX_KEY);
      if(locked || vaultKey!==sessionKey){
        throw vaultError('VAULT_LOCKED','Protected browser data was locked while the index was being read.');
      }
      let payload;
      try { payload=JSON.parse(plaintext); }
      catch(_error){ throw vaultError('VAULT_CORRUPT','The protected record index is malformed.'); }
      const keys=payload && payload.version===VAULT_INDEX_VERSION ? payload.keys : null;
      if(!Array.isArray(keys) ||
          keys.some(item=>typeof item!=='string' || !item || item===VAULT_META_KEY || item===VAULT_INDEX_KEY) ||
          new Set(keys).size!==keys.length ||
          keys.some((item,index)=>index>0 && keys[index-1]>=item)){
        throw vaultError('VAULT_CORRUPT','The protected record index failed its integrity check.');
      }
      return {keys:new Set(keys),value:record.value};
    }

    function readRecordsByPrefix(prefix){
      return new Promise((resolve,reject)=>{
        let transaction;
        const records=[];
        let settled=false;
        const fail=error=>{
          if(settled) return;
          settled=true;
          recordLocalDiagnostic(diagnosticCodeForError(error,'indexeddb-read-failed'));
          reject(error || new Error('Could not read protected storage records'));
        };
        try{
          transaction=database.transaction(RECORDS_STORE,'readonly');
          const store=transaction.objectStore(RECORDS_STORE);
          const range=global.IDBKeyRange && typeof global.IDBKeyRange.bound==='function'
            ?global.IDBKeyRange.bound(prefix,prefix+'\uffff')
            :null;
          const request=range?store.openCursor(range):store.openCursor();
          request.onsuccess=()=>{
            const cursor=request.result;
            if(!cursor) return;
            const record=cursor.value;
            if(record && typeof record.key==='string' && record.key.startsWith(prefix)){
              records.push(record);
            }
            if(!range && record && typeof record.key==='string' && record.key>prefix+'\uffff'){
              return;
            }
            cursor.continue();
          };
          request.onerror=()=>fail(request.error);
          transaction.oncomplete=()=>{
            if(settled) return;
            settled=true;
            resolve(records);
          };
          transaction.onerror=()=>fail(transaction.error);
          transaction.onabort=()=>fail(transaction.error || new DOMException('IndexedDB prefix read aborted','AbortError'));
        }catch(error){ fail(error); }
      });
    }

    async function getItemAsync(key){
      ensureReady();
      const name=String(key);
      if(name===VAULT_META_KEY || name===VAULT_INDEX_KEY) return null;
      if(cache.has(name)) return cache.get(name);
      await flush();
      ensureReady();
      if(vaultEnabled && backend==='indexeddb' && !vaultRecordKeys.has(name)) return null;
      const readVersion=versions.get(name)||0;
      let record=null;
      if(backend==='indexeddb' && database){
        record=await readRecord(name);
      }else if(backend==='localstorage' && fallback){
        const value=fallback.getItem(name);
        record=value===null?null:{key:name,value};
      }
      const sessionKey=vaultEnabled?vaultKey:null;
      if(!record || typeof record.value!=='string'){
        if(locked || (vaultEnabled && vaultKey!==sessionKey)){
          throw vaultError('VAULT_LOCKED','Protected device data was locked while the read was in progress.');
        }
        if((versions.get(name)||0)!==readVersion){
          return cache.has(name)?cache.get(name):null;
        }
        if(vaultEnabled && backend==='indexeddb' && vaultRecordKeys.has(name)){
          const error=vaultError('VAULT_CORRUPT','A protected record listed in the authenticated index is missing.');
          error.recordKey=name;
          throw error;
        }
        return null;
      }
      const value=vaultEnabled
        ?await decryptVaultValue(record.value,sessionKey,name)
        :record.value;
      if(locked || (vaultEnabled && vaultKey!==sessionKey)){
        throw vaultError('VAULT_LOCKED','Protected device data was locked while the read was in progress.');
      }
      if((versions.get(name)||0)!==readVersion){
        return cache.has(name)?cache.get(name):null;
      }
      cache.set(name,value);
      return value;
    }

    async function getItemsByPrefixAsync(prefix){
      ensureReady();
      if(typeof prefix!=='string' || !prefix || prefix.length>128){
        throw new TypeError('Storage query prefix must be a non-empty string up to 128 characters');
      }
      await flush();
      ensureReady();
      let records=[];
      if(vaultEnabled && backend==='indexeddb' && database){
        const sessionKey=vaultKey;
        const index=await readAuthenticatedVaultIndex();
        if(locked || vaultKey!==sessionKey){
          throw vaultError('VAULT_LOCKED','Protected browser data was locked while the index was being read.');
        }
        vaultRecordKeys=index.keys;
        vaultIndexCiphertext=index.value;
        records=await readRecordsByPrefix(prefix);
        const indexedKeys=Array.from(index.keys).filter(key=>key.startsWith(prefix));
        const actualKeys=new Set(records.filter(record=>record && typeof record.key==='string' &&
          record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY).map(record=>record.key));
        if(indexedKeys.length!==actualKeys.size || indexedKeys.some(key=>!actualKeys.has(key))){
          const error=vaultError('VAULT_CORRUPT','Protected history records do not match the authenticated index.');
          error.recordKey=indexedKeys.find(key=>!actualKeys.has(key)) || null;
          throw error;
        }
      }else if(backend==='indexeddb' && database){
        records=await readRecordsByPrefix(prefix);
      }else if(backend==='localstorage' && fallback){
        for(let index=0;index<fallback.length;index++){
          const key=fallback.key(index);
          if(typeof key==='string' && key.startsWith(prefix)){
            const value=fallback.getItem(key);
            if(value!==null) records.push({key,value});
          }
        }
      }else{
        records=Array.from(cache,([key,value])=>({key,value})).filter(record=>record.key.startsWith(prefix));
      }
      const sessionKey=vaultEnabled?vaultKey:null;
      const values=await mapInChunks(records.filter(record=>record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY),async record=>[
        record.key,
        vaultEnabled?await decryptVaultValue(record.value,sessionKey,record.key):record.value
      ]);
      if(locked || (vaultEnabled && vaultKey!==sessionKey)){
        throw vaultError('VAULT_LOCKED','Protected device data was locked while the read was in progress.');
      }
      return new Map(values);
    }

    async function getKeysByPrefixAsync(prefix){
      ensureReady();
      if(typeof prefix!=='string' || !prefix || prefix.length>128){
        throw new TypeError('Storage query prefix must be a non-empty string up to 128 characters');
      }
      await flush();
      if(vaultEnabled && backend==='indexeddb'){
        const sessionKey=vaultKey;
        const index=await readAuthenticatedVaultIndex();
        if(locked || vaultKey!==sessionKey){
          throw vaultError('VAULT_LOCKED','Protected browser data was locked while the key index was being read.');
        }
        vaultRecordKeys=index.keys;
        vaultIndexCiphertext=index.value;
        return Array.from(index.keys).filter(key=>key.startsWith(prefix)).sort();
      }
      if(backend==='indexeddb' && database){
        const records=await readRecordsByPrefix(prefix);
        return records
          .filter(record=>record && typeof record.key==='string' &&
            record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY)
          .map(record=>record.key).sort();
      }
      if(backend==='localstorage' && fallback){
        const keys=[];
        for(let index=0;index<fallback.length;index++){
          const key=fallback.key(index);
          if(typeof key==='string' && key.startsWith(prefix) &&
              key!==VAULT_META_KEY && key!==VAULT_INDEX_KEY) keys.push(key);
        }
        return keys.sort();
      }
      return Array.from(cache.keys()).filter(key=>key.startsWith(prefix)).sort();
    }

    async function keysAsync(){
      ensureReady();
      await flush();
      if(vaultEnabled && backend==='indexeddb'){
        const sessionKey=vaultKey;
        const index=await readAuthenticatedVaultIndex();
        if(locked || vaultKey!==sessionKey){
          throw vaultError('VAULT_LOCKED','Protected browser data was locked while the key index was being read.');
        }
        vaultRecordKeys=index.keys;
        vaultIndexCiphertext=index.value;
        return Array.from(index.keys).sort();
      }
      if(backend==='indexeddb' && database){
        const records=await readAllRecords();
        return records
          .filter(record=>record && typeof record.key==='string' &&
            record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY)
          .map(record=>record.key).sort();
      }
      if(backend==='localstorage' && fallback){
        const keys=[];
        for(let index=0;index<fallback.length;index++){
          const key=fallback.key(index);
          if(typeof key==='string' && key!==VAULT_META_KEY && key!==VAULT_INDEX_KEY) keys.push(key);
        }
        return keys.sort();
      }
      return Array.from(cache.keys()).sort();
    }

    async function hasCurrentVaultSessionForRemoteClear(){
      // Read the authoritative metadata from IndexedDB before applying a
      // remote clear. A stale tab must not wipe its decrypted cache after
      // another tab has replaced or enabled the vault.
      let record;
      try { record=await readRecord(VAULT_META_KEY); }
      catch (_error) { return false; }
      if(vaultEnabled){
        return isCurrentVaultMetadata(parseVaultMetadata(record && record.value));
      }
      // A metadata record (including malformed metadata) means this unprotected
      // tab no longer represents the current storage session.
      return !record;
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
          if(locked || !message) return;
          if(message.type==='vault-state-changed'){
            if(typeof global.dispatchEvent==='function' && typeof global.CustomEvent==='function'){
              global.dispatchEvent(new CustomEvent('habitvaultstatechange'));
            }
            return;
          }
          if (message.type !== 'mutations' || !Array.isArray(message.operations)) return;
          crossTabMessageQueue = crossTabMessageQueue.then(async()=>{
          if(locked) return;
          const containsClear=message.operations.some(operation=>operation && operation.type==='clear');
          if(containsClear && !await hasCurrentVaultSessionForRemoteClear()) return;
          const sessionKey=vaultEnabled?vaultKey:null;
          const knownKeysBeforeRemote=new Set(vaultEnabled?vaultRecordKeys:cache.keys());
          const remoteIndex=message.operations.find(operation=>
            operation && operation.type==='put' && operation.key===VAULT_INDEX_KEY &&
            typeof operation.value==='string'
          );
          const operations=vaultEnabled
            ? await mapInChunks(message.operations,async operation=>{
              if(locked || !operation || operation.type!=='put' ||
                  typeof operation.key!=='string' || operation.key===VAULT_META_KEY ||
                  operation.key===VAULT_INDEX_KEY || typeof operation.value!=='string') return operation;
              const value=await decryptVaultValue(operation.value,sessionKey,operation.key);
              return {...operation,value};
            })
            : message.operations;
          if(locked || (vaultEnabled && vaultKey!==sessionKey)) return;
          const applyRemote=async()=>{
            if(locked || (vaultEnabled && vaultKey!==sessionKey)) return;
            if(remoteIndex && vaultEnabled){
              // A message from another tab can arrive after a later writer has
              // already committed. Read the authoritative index rather than
              // applying a possibly stale cross-sender message to our key set.
              const latestIndex=await readAuthenticatedVaultIndex();
              vaultIndexCiphertext=latestIndex.value;
              vaultRecordKeys=latestIndex.keys;
            }
            // Apply mutations in the sender's original order after decryption.
            // Chunked parallel crypto reduces a large batch's sequential wait
            // without changing delete/put ordering for repeated keys.
            for (const operation of operations){
              if (!operation || typeof operation.key !== 'string'){
                if (operation && operation.type === 'clear'){
                  const keysToInvalidate=new Set([...knownKeysBeforeRemote,...cache.keys()]);
                  for(const key of keysToInvalidate) nextVersion(key);
                  cache.clear();
                }
                continue;
              }
              if(operation.key===VAULT_META_KEY || operation.key===VAULT_INDEX_KEY){
                nextVersion(operation.key);
                continue;
              }
              if (operation.type === 'delete') cache.delete(operation.key);
              else if (operation.type === 'put' && typeof operation.value === 'string'){
                cache.set(operation.key,operation.value);
              }
              nextVersion(operation.key);
            }
            if (typeof global.CustomEvent === 'function'){
              global.dispatchEvent(new CustomEvent('habitstoragechange',{detail:{source:'remote',operations:message.operations}}));
            }
          };
          const queued=persistQueue.then(applyRemote,applyRemote);
          persistQueue=queued.catch(()=>{});
          await queued;
          }).catch(error=>{
            recordLocalDiagnostic(diagnosticCodeForError(error,'indexeddb-read-failed'));
            lastWriteError=error;
            if(typeof global.CustomEvent==='function'){
              global.dispatchEvent(new CustomEvent('habitstorageerror',{detail:{code:diagnosticCodeForError(error,'indexeddb-read-failed')}}));
            }
          });
        };
      } catch (_error) {
        // BroadcastChannel is optional; other storage APIs remain available.
        broadcastChannel = null;
      }
    }

    async function encodePersistedOperations(operations){
      if(!vaultEnabled) return operations;
      const encryptionKey=vaultKey;
      if(!encryptionKey) throw vaultError('VAULT_LOCKED','Protected device data is locked.');
      return mapInChunks(operations,async operation=>{
        if(operation.type==='put' && operation.key!==VAULT_META_KEY && operation.key!==VAULT_INDEX_KEY &&
            (backend==='indexeddb' || (operation.key.startsWith('ht:') && operation.key!=='ht:theme:v1'))){
          return {...operation,value:await encryptVaultValue(operation.value,encryptionKey,operation.key)};
        }
        return operation;
      });
    }

    function persistAndBroadcast(operations){
      if(!operations.length) return Promise.resolve();
      const execute=async()=>{
        const indexedVault=vaultEnabled && backend==='indexeddb';
        if(!indexedVault){
          const persistedOperations=await encodePersistedOperations(operations);
          if(locked) throw vaultError('VAULT_LOCKED','Protected device data was locked before the write could commit.');
          await persistOperations(persistedOperations);
          if(broadcastChannel){
            try { broadcastChannel.postMessage({type:'mutations',operations:persistedOperations}); }
            catch (_error) { /* Cross-tab notifications are optional after persistence commits. */ }
          }
          return;
        }

        for(let attempt=0;attempt<4;attempt++){
          const expectedIndexValue=vaultIndexCiphertext;
          const nextKeys=new Set(vaultRecordKeys);
          let indexChanged=false;
          for(const operation of operations){
            if(!operation) continue;
            if(operation.type==='clear'){
              if(nextKeys.size) indexChanged=true;
              nextKeys.clear();
            }else if(typeof operation.key==='string' && operation.key!==VAULT_META_KEY &&
                operation.key!==VAULT_INDEX_KEY){
              if(operation.type==='delete'){
                if(nextKeys.delete(operation.key)) indexChanged=true;
              }else if(operation.type==='put' && !nextKeys.has(operation.key)){
                nextKeys.add(operation.key);
                indexChanged=true;
              }
            }
          }
          const sourceOperations=operations.slice();
          let nextIndexValue=expectedIndexValue;
          if(indexChanged){
            nextIndexValue=await encryptVaultValue(JSON.stringify({
              version:VAULT_INDEX_VERSION,keys:Array.from(nextKeys).sort()
            }),vaultKey,VAULT_INDEX_KEY);
            sourceOperations.push({type:'put',key:VAULT_INDEX_KEY,value:nextIndexValue});
          }
          const persistedOperations=await encodePersistedOperations(sourceOperations);
          if(locked) throw vaultError('VAULT_LOCKED','Protected device data was locked before the write could commit.');
          try{
            // The compare-and-swap runs in the same IndexedDB transaction as
            // the mutation, so concurrent tabs cannot overwrite each other's
            // authenticated key inventory.
            await persistOperations(persistedOperations,expectedIndexValue);
          }catch(error){
            if(!error || error.code!=='VAULT_INDEX_CONFLICT' || attempt===3) throw error;
            const latest=await readAuthenticatedVaultIndex();
            vaultRecordKeys=latest.keys;
            vaultIndexCiphertext=latest.value;
            continue;
          }
          vaultRecordKeys=nextKeys;
          vaultIndexCiphertext=nextIndexValue;
          if(broadcastChannel){
            try { broadcastChannel.postMessage({type:'mutations',operations:persistedOperations}); }
            catch (_error) { /* Cross-tab notifications are optional after persistence commits. */ }
          }
          return;
        }
      };
      const queued=persistQueue.then(execute,execute);
      persistQueue=queued.catch(()=>{});
      return queued;
    }

    function closeCrossTabSync(){
      if (!broadcastChannel) return;
      const channel = broadcastChannel;
      broadcastChannel = null;
      try { channel.onmessage = null; } catch (_error) { /* The channel is already leaving service. */ }
      try { channel.close(); } catch (_error) { /* Closing a failed notification channel is best-effort cleanup. */ }
    }

    function calculateBytes(entries){
      let total = 0;
      for (const [key,value] of entries){
        total += (String(key).length + String(value).length) * 2;
      }
      return total;
    }

  /* HT_TEST_ONLY_START */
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
    }  /* HT_TEST_ONLY_END */


    function persistOperations(operations,expectedIndexValue){
      if(locked) return Promise.reject(vaultError('VAULT_LOCKED','Protected device data is locked.'));
      if (!operations.length) return Promise.resolve();
  /* HT_TEST_ONLY_START */
      try { checkTestQuota(operations); }
      catch(error){
        recordLocalDiagnostic(diagnosticCodeForError(error,'storage-quota-exceeded'));
        throw error;
      }  /* HT_TEST_ONLY_END */


      if (backend === 'localstorage'){
        let stored;
        try { stored=parseVaultMetadata(fallback.getItem(VAULT_META_KEY)); }
        catch(error){
          recordLocalDiagnostic('storage-read-failed');
          throw error;
        }
        if(vaultEnabled && !isCurrentVaultMetadata(stored)){
          throw vaultError('VAULT_SESSION_STALE','This vault session is no longer current. Reload and unlock the device vault again before saving changes.');
        }
        if(!vaultEnabled && stored){
          throw vaultError('VAULT_SESSION_STALE','This browser tab is not unlocked for the active device vault. Reload and unlock before saving changes.');
        }
        const previous = new Map();
        try {
          for (const operation of operations){
            if (operation.type === 'clear'){
              // localStorage is shared by all applications on this origin.
              // A clear operation may only clear Habit Tracker's namespace.
              for (let index=0;index<fallback.length;index++){
                const key = fallback.key(index);
                if(key && key.startsWith('ht:') && key!==VAULT_META_KEY){
                  previous.set(key,fallback.getItem(key));
                }
              }
              for(const key of previous.keys()) fallback.removeItem(key);
            } else {
              if (!previous.has(operation.key)) previous.set(operation.key,fallback.getItem(operation.key));
              if (operation.type === 'delete') fallback.removeItem(operation.key);
              else fallback.setItem(operation.key,operation.value);
            }
          }
          return Promise.resolve();
        } catch (error) {
          // Roll back only keys touched by this transaction. localStorage is
          // shared by every app on the origin; calling clear() here could erase
          // unrelated applications when a single write hits quota.
          recordLocalDiagnostic(diagnosticCodeForError(error,'storage-write-failed'));
          try {
            for (const [key,value] of previous){
              if (value === null) fallback.removeItem(key);
              else fallback.setItem(key,value);
            }
          } catch (_rollbackError) {
            recordLocalDiagnostic('storage-rollback-failed');
          }
          return Promise.reject(error);
        }
      }

      if (!database){
        recordLocalDiagnostic('indexeddb-write-failed');
        return Promise.reject(new Error('IndexedDB is not available'));
      }
      return new Promise((resolve,reject) => {
        let transaction;
        let settled = false;
        const forgetTransaction=()=>{
          if(transaction) activeTransactions.delete(transaction);
        };
        const fail = error => {
          if (settled) return;
          settled = true;
          forgetTransaction();
          if(!error || error.code!=='VAULT_INDEX_CONFLICT'){
            recordLocalDiagnostic(diagnosticCodeForError(error,'indexeddb-write-failed'));
          }
          reject(error || new Error('Could not save habit data'));
        };
        try { transaction = database.transaction(RECORDS_STORE,'readwrite'); }
        catch (error) { fail(error); return; }
        activeTransactions.add(transaction);
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          forgetTransaction();
          resolve();
        };
        transaction.onerror = () => fail(transaction.error);
        transaction.onabort = () => fail(transaction.error || new DOMException('IndexedDB write aborted','AbortError'));
        try {
          const store = transaction.objectStore(RECORDS_STORE);
          const applyOperations=()=>{
            for (const operation of operations){
              if (operation.type === 'clear') store.clear();
              else if (operation.type === 'delete') store.delete(operation.key);
              else store.put({key:operation.key,value:operation.value});
            }
          };
          const commitIfIndexCurrent=()=>{
            if(expectedIndexValue===undefined){
              try { applyOperations(); }
              catch(error){
                try { transaction.abort(); } catch (_abortError) { /* The original transaction failure is returned by fail(). */ }
                fail(error);
              }
              return;
            }
            const indexRequest=store.get(VAULT_INDEX_KEY);
            indexRequest.onsuccess=()=>{
              const currentIndex=indexRequest.result && typeof indexRequest.result.value==='string'
                ?indexRequest.result.value:null;
              if(currentIndex!==expectedIndexValue){
                const conflict=new Error('The encrypted record index changed in another tab. Retrying the storage mutation.');
                conflict.code='VAULT_INDEX_CONFLICT';
                try { transaction.abort(); } catch (_abortError) { /* The conflict is returned by fail(). */ }
                fail(conflict);
                return;
              }
              try { applyOperations(); }
              catch(error){
                try { transaction.abort(); } catch (_abortError) { /* The original transaction failure is returned by fail(). */ }
                fail(error);
              }
            };
            indexRequest.onerror=()=>fail(indexRequest.error || new Error('Could not verify the encrypted record index'));
          };
          const metadataRequest=store.get(VAULT_META_KEY);
          metadataRequest.onsuccess=()=>{
            const hasStoredVault=Boolean(metadataRequest.result);
            const current=parseVaultMetadata(metadataRequest.result && metadataRequest.result.value);
            if(vaultEnabled && !isCurrentVaultMetadata(current)){
              const error=vaultError('VAULT_SESSION_STALE',
                'This vault session is no longer current. Reload and unlock the device vault again before saving changes.');
              try { transaction.abort(); } catch (_abortError) { /* The write failure is reported through fail(). */ }
              fail(error);
              return;
            }
            if(!vaultEnabled && hasStoredVault){
              const error=vaultError('VAULT_SESSION_STALE',
                'This browser tab is not unlocked for the active device vault. Reload and unlock before saving changes.');
              try { transaction.abort(); } catch (_abortError) { /* The original transaction failure is returned by fail(). */ }
              fail(error);
              return;
            }
            commitIfIndexCurrent();
          };
          metadataRequest.onerror=()=>fail(metadataRequest.error || new Error('Could not verify the active device-vault session'));
        } catch (error) {
          try { transaction.abort(); } catch (_abortError) { /* The original transaction failure is returned by fail(). */ }
          fail(error);
        }
      });
    }

    function trackWrite(promise, rollback){
      const tracked = Promise.resolve(promise).catch(error => {
        if(!locked) lastWriteError = error;
        if (!locked && typeof rollback === 'function') rollback();
        if (typeof global.CustomEvent === 'function'){
          global.dispatchEvent(new CustomEvent('habitstorageerror',{detail:{code:diagnosticCodeForError(error,'storage-write-failed')}}));
        }
        throw error;
      });
      pendingWrites.add(tracked);
      // Observe the derivative promises to prevent unhandled-rejection noise;
      // the tracked promise remains in pendingWrites and flush() rethrows it.
      tracked.finally(() => pendingWrites.delete(tracked)).catch(() => {
        // finally() creates a separate promise that mirrors tracked's rejection.
        // Consume only that cleanup-chain rejection; tracked remains observable
        // through callers and settlePendingWrites()/flush().
      });
      tracked.catch(() => {
        // Mark fire-and-forget writes as handled to avoid unhandled-rejection
        // noise. The original tracked promise remains in pendingWrites, and
        // settlePendingWrites()/flush() still surfaces its failure.
      });
      return tracked;
    }

    async function getVaultStatus(){
      if(vaultEnabled) return {enabled:true,locked,unavailable:false,backend};
      let markerRaw=null;
      try { markerRaw=fallback ? fallback.getItem(VAULT_META_KEY) : null; }
      catch (_error) { recordLocalDiagnostic('storage-read-failed'); }
      const marker=parseVaultMetadata(markerRaw);
      if(indexedDBApi && typeof indexedDBApi.open==='function'){
        try {
          database=database || await openDatabase();
          const record=await readRecord(VAULT_META_KEY);
          if(record){
            const metadata=parseVaultMetadata(record.value);
            if(!metadata) recordLocalDiagnostic('vault-metadata-invalid');
            return metadata
              ? {enabled:true,unavailable:false,backend:'indexeddb'}
              : {enabled:true,unavailable:true,backend:'indexeddb'};
          }
          if(markerRaw){
            if(marker && marker.backend==='localstorage'){
              return {enabled:true,unavailable:false,backend:'localstorage'};
            }
            if(marker && marker.backend==='indexeddb'){
              // A readable IndexedDB database with no vault record means a
              // previous disable operation committed before clearing its marker.
              try { fallback.removeItem(VAULT_META_KEY); }
              catch (_error) { recordLocalDiagnostic('vault-marker-cleanup-failed'); }
              return {enabled:false,unavailable:false,backend:'indexeddb'};
            }
            return {enabled:true,unavailable:true,backend:'indexeddb'};
          }
          return {enabled:false,unavailable:false,backend:'indexeddb'};
        }catch(_error){
          // openDatabase() and readRecord() record the underlying failure once.
          if(marker){
            return {enabled:true,unavailable:marker.backend==='indexeddb',backend:marker.backend};
          }
          if(markerRaw){
            return {enabled:true,unavailable:true,backend:'unknown'};
          }
          return {enabled:false,unavailable:false,backend:'unavailable'};
        }
      }
      if(markerRaw && !marker){
        recordLocalDiagnostic('vault-metadata-invalid');
        return {enabled:true,unavailable:true,backend:'unknown'};
      }
      return {
        enabled:Boolean(marker),
        unavailable:false,
        backend:marker ? marker.backend : (fallback ? 'localstorage' : 'memory')
      };
    }

    function cacheLocalStorageRecords(){
      // localStorage is shared across every application on this origin.
      // Only hydrate Habit Tracker's own namespace into this adapter.
      try {
        for(let index=0;index<fallback.length;index++){
          const key=fallback.key(index);
          if(key!==null && key.startsWith('ht:') && key!==VAULT_META_KEY && key!==VAULT_INDEX_KEY){
            cache.set(key,fallback.getItem(key));
          }
        }
      } catch (error) {
        recordLocalDiagnostic('storage-read-failed');
        throw error;
      }
    }

    async function hydrateEncryptedLocalStorage(passphrase){
      const raw=fallback.getItem(VAULT_META_KEY);
      const metadata=parseVaultMetadata(raw);
      if(!metadata) throw vaultError('VAULT_METADATA_INVALID','The device-vault metadata is missing or invalid.');
      if(metadata.backend!=='localstorage'){
        throw vaultError('VAULT_STORAGE_UNAVAILABLE','Protected data belongs to IndexedDB, which is not available in this browser session. No unprotected fallback copy was opened.');
      }
      const records=[];
      for(let index=0;index<fallback.length;index++){
        const key=fallback.key(index);
        if(key!==null) records.push({key,value:fallback.getItem(key)});
      }
      const unlocked=await unlockVaultRecords(records,passphrase);
      vaultEnabled=true;
      vaultKey=unlocked.key;
      vaultMetadata=unlocked.metadata;
      vaultRecordKeys=new Set(unlocked.recordKeys);
      vaultIndexCiphertext=null;
      for(const [key,value] of unlocked.decrypted) cache.set(key,value);
      locked=false;
      await migrateVaultKdf(passphrase);
    }

    function initialize(options){
      if(initialized && !locked) return Promise.resolve(api);
      if(initializationPromise) return initializationPromise;
      const config=options || {};
      const attempt=(async()=>{
        if(indexedDBApi && typeof indexedDBApi.open==='function'){
          try {
            database=database || await openDatabase();
            const records=await readAllRecords();
            const metadataRecord=records.find(record=>record && record.key===VAULT_META_KEY);
            const storedMetadata=parseVaultMetadata(metadataRecord && metadataRecord.value);
            const markerRaw=fallback ? fallback.getItem(VAULT_META_KEY) : null;
            const localMarker=parseVaultMetadata(markerRaw);
            if(metadataRecord && !storedMetadata){
              throw vaultError('VAULT_METADATA_INVALID','The device-vault metadata in IndexedDB is invalid. Data was not opened.');
            }
            if(storedMetadata){
              const unlocked=await unlockVaultRecords(records,config.passphrase);
              // IndexedDB is authoritative for the vault key. The localStorage
              // sentinel is only a fail-closed availability marker and may be
              // stale after key rotation; never use it as key metadata.
              vaultEnabled=true;
              vaultKey=unlocked.key;
              vaultMetadata=unlocked.metadata;
              vaultRecordKeys=new Set(unlocked.recordKeys);
              vaultIndexCiphertext=unlocked.indexValue;
              for(const [key,value] of unlocked.decrypted) cache.set(key,value);
              backend='indexeddb';
              locked=false;
              if(unlocked.indexMissing){
                const indexValue=await encryptVaultValue(JSON.stringify({
                  version:VAULT_INDEX_VERSION,keys:unlocked.recordKeys
                }),vaultKey,VAULT_INDEX_KEY);
                try{
                  // Compare against an absent index in the same transaction.
                  // If another tab completed migration first, fail closed and
                  // require a reload rather than overwrite its newer inventory.
                  await persistOperations([{type:'put',key:VAULT_INDEX_KEY,value:indexValue}],null);
                  vaultIndexCiphertext=indexValue;
                }catch(error){
                  vaultEnabled=false;
                  vaultKey=null;
                  vaultMetadata=null;
                  vaultRecordKeys.clear();
                  vaultIndexCiphertext=null;
                  cache.clear();
                  locked=true;
                  if(error && error.code==='VAULT_INDEX_CONFLICT'){
                    throw vaultError('VAULT_SESSION_STALE',
                      'Another tab updated the protected storage index during migration. Reload and unlock again.');
                  }
                  throw vaultError('VAULT_STORAGE_UNAVAILABLE',
                    'Could not commit the authenticated record index. Protected data remains unchanged; retry unlock after storage is available.');
                }
              }
              await migrateVaultKdf(config.passphrase);
            }else if(markerRaw){
              if(!localMarker) throw vaultError('VAULT_METADATA_INVALID','The browser vault marker is invalid. Data was not opened.');
              if(localMarker.backend==='indexeddb'){
                // IndexedDB opened and no vault record exists: a previous
                // plaintext disable transaction committed before marker cleanup.
                try { fallback.removeItem(VAULT_META_KEY); }
                catch (_error) { recordLocalDiagnostic('vault-marker-cleanup-failed'); }
                vaultRecordKeys=new Set();
                vaultIndexCiphertext=null;
                for(const record of records){
                  if(record && typeof record.key==='string' && typeof record.value==='string' &&
                      record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY){
                    cache.set(record.key,record.value);
                    vaultRecordKeys.add(record.key);
                  }
                }
                backend='indexeddb';
              }else{
                backend='localstorage';
                await hydrateEncryptedLocalStorage(config.passphrase);
              }
            }else{
              vaultRecordKeys=new Set();
              vaultIndexCiphertext=null;
              for(const record of records){
                if(record && typeof record.key==='string' && typeof record.value==='string' &&
                    record.key!==VAULT_META_KEY && record.key!==VAULT_INDEX_KEY){
                  cache.set(record.key,record.value);
                  vaultRecordKeys.add(record.key);
                }
              }
              backend='indexeddb';
            }
            if(database){
              database.onversionchange=()=>{
                database.close();
                database=null;
                closeCrossTabSync();
                lastWriteError=new Error('Habit storage was upgraded in another tab. Reload this tab to continue.');
              };
            }
          }catch(error){
            if(error && typeof error.code==='string' && error.code.startsWith('VAULT_')) throw error;
            initializationError=error;
            database=null;
            let markerRaw=null;
            try { markerRaw=fallback ? fallback.getItem(VAULT_META_KEY) : null; }
            catch (_markerReadError) { recordLocalDiagnostic('storage-read-failed'); }
            const marker=parseVaultMetadata(markerRaw);
            if(markerRaw && !marker) throw vaultError('VAULT_METADATA_INVALID','The browser vault marker is invalid. Data was not opened.');
            if(marker && marker.backend==='indexeddb'){
              throw vaultError('VAULT_STORAGE_UNAVAILABLE','The protected IndexedDB database is unavailable. The app will not open an unprotected fallback copy.');
            }
            recordLocalDiagnostic('indexeddb-initialization-fallback');
            backend=fallback ? 'localstorage' : 'memory';
            if(backend==='localstorage'){
              // The fallback event contains only a safe category, never the error message.
              if(marker) await hydrateEncryptedLocalStorage(config.passphrase);
              else cacheLocalStorageRecords();
            }else{
              lastWriteError=error;
            }
          }
        }else{
          recordLocalDiagnostic('indexeddb-initialization-fallback');
          initializationError=new Error('IndexedDB is not available in this browser context');
          backend=fallback ? 'localstorage' : 'memory';
          if(backend==='localstorage'){
            let markerRaw=null;
            try { markerRaw=fallback.getItem(VAULT_META_KEY); }
            catch (error) {
              recordLocalDiagnostic('storage-read-failed');
              throw error;
            }
            if(markerRaw) await hydrateEncryptedLocalStorage(config.passphrase);
            else cacheLocalStorageRecords();
          }
        }
        locked=false;
        initialized=true;
        startCrossTabSync();
        return api;
      })();
      initializationPromise=attempt;
      // Reset the retry handle; callers still receive and observe the original rejection.
      attempt.catch(()=>{
        if(initializationPromise===attempt && !initialized) initializationPromise=null;
      });
      return attempt;
    }

    function getItem(key){
      ensureReady();
      const name = String(key);
      return cache.has(name) ? cache.get(name) : null;
    }

    function setItem(key,value){
      ensureReady();
      const name = String(key), next = String(value);
      if(name===VAULT_META_KEY || name===VAULT_INDEX_KEY) throw new Error('The reserved device-vault metadata key cannot be changed through the app storage API.');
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
      if(name===VAULT_META_KEY || name===VAULT_INDEX_KEY) throw new Error('The reserved device-vault metadata key cannot be removed through the app storage API.');
      const hadPrevious=cache.has(name);
      if(!hadPrevious && !(vaultEnabled && vaultRecordKeys.has(name))) return;
      const previous=cache.get(name);
      const version=nextVersion(name);
      cache.delete(name);
      const rollback=()=>{
        if(versions.get(name)!==version || cache.has(name)) return;
        if(hadPrevious) cache.set(name,previous);
        nextVersion(name);
      };
      trackWrite(persistAndBroadcast([{type:'delete',key:name}]),rollback);
    }

    function clear(){
      ensureReady();
      const previous = new Map(cache);
      let operations;
      let keysToClear;
      if(backend==='localstorage'){
        // The fallback backend is origin-shared. Only clear this app's records;
        // preserve unrelated same-origin keys and the reserved vault marker.
        keysToClear=Array.from(cache.keys()).filter(key=>
          key.startsWith('ht:') && key!==VAULT_META_KEY
        );
        operations=keysToClear.map(key=>({type:'delete',key}));
      }else{
        keysToClear=Array.from(new Set([
          ...cache.keys(),
          ...(vaultEnabled && backend==='indexeddb'?vaultRecordKeys:[])
        ]));
        operations=[{type:'clear'}];
        if(vaultEnabled && vaultMetadata){
          operations.push({type:'put',key:VAULT_META_KEY,value:JSON.stringify(vaultMetadata)});
        }
      }
      for(const key of keysToClear){
        cache.delete(key);
        nextVersion(key);
      }
      trackWrite(persistAndBroadcast(operations),() => {
        for(const [key,value] of previous){
          if(!cache.has(key)) cache.set(key,value);
          nextVersion(key);
        }
      });
    }

    function keys(){
      ensureReady();
      return Array.from(cache.keys()).sort();
    }

    async function settlePendingWrites(){
      while (pendingWrites.size){
        const writes = Array.from(pendingWrites);
        await Promise.allSettled(writes);
      }
      if(lastWriteError){
        const error=lastWriteError;
        lastWriteError=null;
        throw error;
      }
    }

    async function flush(){
      // Flushing is a wait-only lifecycle operation: it remains safe while the
      // vault is locked, when reads and new mutations are already blocked.
      if(!initialized && !locked) throw new Error('Habit storage has not been initialized');
      return settlePendingWrites();
    }

    async function lock(options){
      if(!vaultEnabled) return false;
      if(locked) return true;
      // Block reads/mutations and revoke application-owned plaintext/key references
      // synchronously. Never leave decrypted records resident during the flush window.
      locked=true;
      closeCrossTabSync();
      for(const key of cache.keys()) nextVersion(key);
      cache.clear();
      vaultRecordKeys.clear();
      vaultIndexCiphertext=null;
      vaultKey=null;
      initialized=false;
      initializationPromise=null;
      const requested=options && Number.isFinite(options.timeoutMs) ? options.timeoutMs : 250;
      const timeoutMs=Math.max(0,Math.min(1000,requested));
      let timeoutHandle=null;
      const pending=settlePendingWrites().catch(error=>{
        recordLocalDiagnostic(diagnosticCodeForError(error,'storage-write-failed'));
      });
      try{
        if(timeoutMs===0) await Promise.resolve();
        else await Promise.race([
          pending,
          new Promise(resolve=>{
            timeoutHandle=global.setTimeout(resolve,timeoutMs);
          })
        ]);
      }finally{
        if(pendingWrites.size){
          for(const transaction of activeTransactions){
            try { transaction.abort(); } catch(_error) { /* A transaction already completed needs no abort. */ }
          }
          await Promise.race([
            pending,
            new Promise(resolve=>global.setTimeout(resolve,50))
          ]);
        }
        if(timeoutHandle!==null && typeof global.clearTimeout==='function'){
          global.clearTimeout(timeoutHandle);
        }
        // Earlier failures are no longer actionable once this locked instance
        // has dropped its in-memory state.
        lastWriteError=null;
      }
      return true;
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
        const key=String(entry[0]);
        if(key===VAULT_META_KEY) throw new Error('The reserved device-vault metadata key cannot be changed through the app storage API.');
        setMap.set(key,String(entry[1]));
      }
      const removeSet = new Set(removeKeys.map(String));
      if(removeSet.has(VAULT_META_KEY) || removeSet.has(VAULT_INDEX_KEY)) throw new Error('The reserved device-vault metadata key cannot be removed through the app storage API.');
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

    function findUnprotectedLegacyKeys(){
      if(backend!=='indexeddb' || !fallback) return [];
      const keys=[];
      try{
        for(let index=0;index<fallback.length;index++){
          const key=fallback.key(index);
          if(key && key.startsWith('ht:') && key!=='ht:theme:v1' && key!==VAULT_META_KEY){
            keys.push(key);
          }
        }
      }catch(_error){
        // A partial scan cannot prove that plaintext legacy records are absent.
        throw vaultError('VAULT_STORAGE_UNAVAILABLE',
          'Could not verify legacy app records before enabling the device vault. No data was changed.');
      }
      return keys;
    }

    async function discardLockedVaultData(){
      const status=await getVaultStatus();
      if(!status.enabled && !status.unavailable){
        throw new Error('There is no protected device vault to erase.');
      }
      const previousBackend=backend;
      if(status.backend==='indexeddb'){
        backend='indexeddb';
        startCrossTabSync();
      }
      if(status.backend==='indexeddb' || status.backend==='unknown' || database){
        if(!database){
          if(!indexedDBApi || typeof indexedDBApi.open!=='function'){
            throw new Error('The original protected browser database is unavailable. Habit Tracker cannot confirm complete erasure; clear this site’s browser data or restore access to the original browser profile.');
          }
          database=await openDatabase();
        }
        await new Promise((resolve,reject)=>{
          let transaction;
          let settled=false;
          const fail=error=>{
            if(settled) return;
            settled=true;
            recordLocalDiagnostic(diagnosticCodeForError(error,'indexeddb-write-failed'));
            reject(error || new Error('Could not erase protected IndexedDB records'));
          };
          try { transaction=database.transaction(RECORDS_STORE,'readwrite'); }
          catch(error){ fail(error); return; }
          transaction.objectStore(RECORDS_STORE).clear();
          transaction.oncomplete=()=>{
            if(settled) return;
            settled=true;
            resolve();
          };
          transaction.onerror=()=>fail(transaction.error || new Error('Could not erase protected IndexedDB records'));
          transaction.onabort=()=>fail(transaction.error || new DOMException('Protected data erasure aborted','AbortError'));
        });
      }
      if(fallback){
        const keys=[];
        for(let index=0;index<fallback.length;index++){
          const key=fallback.key(index);
          if(key && key.startsWith('ht:')) keys.push(key);
        }
        for(const key of keys) fallback.removeItem(key);
      }
      for(const key of cache.keys()) nextVersion(key);
      cache.clear();
      vaultRecordKeys.clear();
      vaultIndexCiphertext=null;
      vaultEnabled=false;
      vaultKey=null;
      vaultMetadata=null;
      locked=false;
      lastWriteError=null;
      if(broadcastChannel){
        try { broadcastChannel.postMessage({type:'vault-state-changed'}); }
        catch (_error) { /* Storage has committed; cross-tab notification is optional. */ }
      }
      closeCrossTabSync();
      backend=previousBackend;
      return true;
    }

    async function enableEncryption(passphrase){
      ensureReady();
      if(vaultEnabled) throw new Error('Device data protection is already enabled.');
      await flush();
      const legacyKeys=findUnprotectedLegacyKeys();
      if(legacyKeys.length){
        throw vaultError('VAULT_LEGACY_COPIES',
          'Older app records still exist in localStorage and are not part of the active IndexedDB data. Export a backup and review those legacy copies before enabling the vault. They were left untouched.');
      }
      const created=await createVaultMetadata(passphrase,backend);
      const metadataValue=JSON.stringify(created.metadata);
      const operations=[];
      let nextIndexValue=null;
      let nextRecordKeys=new Set();
      for(const [key,value] of cache.entries()){
        if(backend==='indexeddb' || (key.startsWith('ht:') && key!=='ht:theme:v1')){
          operations.push({type:'put',key,value:await encryptVaultValue(value,created.key,key)});
        }
      }
      if(backend==='indexeddb'){
        const recordKeys=Array.from(cache.keys()).sort();
        nextRecordKeys=new Set(recordKeys);
        nextIndexValue=await encryptVaultValue(JSON.stringify({
          version:VAULT_INDEX_VERSION,keys:recordKeys
        }),created.key,VAULT_INDEX_KEY);
        operations.push({type:'put',key:VAULT_INDEX_KEY,value:nextIndexValue});
      }
      operations.push({type:'put',key:VAULT_META_KEY,value:metadataValue});
      // Commit ciphertext and the vault metadata atomically in IndexedDB
      // before writing the fail-closed sentinel to the fallback store.
      await persistOperations(operations,backend==='indexeddb'?vaultIndexCiphertext:undefined);
      if(backend==='indexeddb'){
        vaultRecordKeys=nextRecordKeys;
        vaultIndexCiphertext=nextIndexValue;
      }
      if(backend==='indexeddb' && fallback){
        try { fallback.setItem(VAULT_META_KEY,metadataValue); }
        catch(error){
          // The encrypted DB contains its own unlock metadata, so the app can
          // still unlock when IndexedDB is available. Do not claim to have a
          // fallback unlock sentinel if localStorage rejected this write.
          initializationError=error;
          recordLocalDiagnostic('vault-marker-write-failed');
        }
      }
      vaultEnabled=true;
      vaultKey=created.key;
      vaultMetadata=created.metadata;
      if(broadcastChannel){
        try { broadcastChannel.postMessage({type:'vault-state-changed'}); }
        catch (_error) { /* Storage has committed; cross-tab notification is optional. */ }
      }
      return true;
    }

    async function changeVaultPassphrase(passphrase){
      ensureReady();
      if(!vaultEnabled || !vaultKey) throw new Error('Unlock device data protection before changing its passphrase.');
      await flush();
      const created=await createVaultMetadata(passphrase,backend);
      const metadataValue=JSON.stringify(created.metadata);
      const operations=[];
      let nextIndexValue=null;
      let nextRecordKeys=new Set();
      for(const [key,value] of cache.entries()){
        if(backend==='indexeddb' || (key.startsWith('ht:') && key!=='ht:theme:v1')){
          operations.push({type:'put',key,value:await encryptVaultValue(value,created.key,key)});
        }
      }
      if(backend==='indexeddb'){
        const recordKeys=Array.from(cache.keys()).sort();
        nextRecordKeys=new Set(recordKeys);
        nextIndexValue=await encryptVaultValue(JSON.stringify({
          version:VAULT_INDEX_VERSION,keys:recordKeys
        }),created.key,VAULT_INDEX_KEY);
        operations.push({type:'put',key:VAULT_INDEX_KEY,value:nextIndexValue});
      }
      operations.push({type:'put',key:VAULT_META_KEY,value:metadataValue});
      // Re-encrypt all records and rotate metadata in the same IDB
      // transaction. Compare the index to avoid dropping another tab's writes.
      await persistOperations(operations,backend==='indexeddb'?vaultIndexCiphertext:undefined);
      if(backend==='indexeddb'){
        vaultRecordKeys=nextRecordKeys;
        vaultIndexCiphertext=nextIndexValue;
      }
      if(backend==='indexeddb' && fallback){
        try { fallback.setItem(VAULT_META_KEY,metadataValue); }
        catch(error){
          initializationError=error;
          recordLocalDiagnostic('vault-marker-write-failed');
        }
      }
      vaultKey=created.key;
      vaultMetadata=created.metadata;
      if(broadcastChannel){
        try { broadcastChannel.postMessage({type:'vault-state-changed'}); }
        catch (_error) { /* Storage has committed; cross-tab notification is optional. */ }
      }
      return true;
    }

    async function disableEncryption(){
      ensureReady();
      if(!vaultEnabled) return true;
      await flush();
      const operations=[];
      for(const [key,value] of cache.entries()){
        if(backend==='indexeddb' || (key.startsWith('ht:') && key!=='ht:theme:v1')){
          operations.push({type:'put',key,value});
        }
      }
      if(backend==='indexeddb') operations.push({type:'delete',key:VAULT_INDEX_KEY});
      operations.push({type:'delete',key:VAULT_META_KEY});
      let previousMarker=null;
      if(backend==='indexeddb' && fallback){
        previousMarker=fallback.getItem(VAULT_META_KEY);
      }
      await persistOperations(operations,backend==='indexeddb'?vaultIndexCiphertext:undefined);
      vaultEnabled=false;
      vaultKey=null;
      vaultMetadata=null;
      vaultRecordKeys.clear();
      vaultIndexCiphertext=null;
      locked=false;
      if(backend==='indexeddb' && fallback && previousMarker!==null){
        // Clear the marker only after the unencrypted transaction commits.
        // If marker removal fails, the readable IndexedDB record state is
        // authoritative and startup can safely clear the stale sentinel.
        try { fallback.removeItem(VAULT_META_KEY); }
        catch(error){
          initializationError=error;
          recordLocalDiagnostic('vault-marker-cleanup-failed');
        }
      }
      if(broadcastChannel){
        try { broadcastChannel.postMessage({type:'vault-state-changed'}); }
        catch (_error) { /* Storage is committed; cross-tab notification is optional. */ }
      }
      return true;
    }

    function usedBytes(){
      ensureReady();
      return calculateBytes(cache);
    }

  /* HT_TEST_ONLY_START */
    function setQuotaForTests(limitBytes){
      if (!testMode) throw new Error('Test storage controls are disabled');
      if (limitBytes !== null && (!Number.isFinite(limitBytes) || limitBytes < 0)){
        throw new TypeError('Quota must be a non-negative byte count or null');
      }
      quotaLimit = limitBytes;
      return {usedBytes:usedBytes(),limitBytes:quotaLimit};
    }  /* HT_TEST_ONLY_END */


    function close(){
      closeCrossTabSync();
      if (database){
        // Closing an already closed connection is harmless shutdown cleanup.
        try { database.close(); } catch (_error) { /* The connection is already unavailable; closing is cleanup only. */ }
        database = null;
      }
    }

    const api = Object.freeze({
      // Domain stores validate the Storage interface while app.js is loading,
      // before IndexedDB hydration begins. The cache size is safe to inspect early.
      get length(){ return cache.size; },
      get backend(){ return backend; },
      get revision(){ return mutationSequence; },
      revisionForPrefixes,
      get persistenceError(){ return lastWriteError; },
      get initializationError(){ return initializationError; },
      key(index){
        const all = keys();
        return Number.isInteger(index) && index >= 0 ? (all[index] === undefined ? null : all[index]) : null;
      },
      keys,keysAsync,getKeysByPrefixAsync,getItem,getItemAsync,getItemsByPrefixAsync,setItem,removeItem,clear,initialize,flush,lock,applyBatch,usedBytes,close,
      getVaultStatus,enableEncryption,changeVaultPassphrase,disableEncryption,discardLockedVaultData,
      get isVaultEnabled(){ return vaultEnabled; },
      get isLocked(){ return locked; },
      /* HT_TEST_ONLY_START */
      setQuotaForTests: testMode ? setQuotaForTests : undefined
      /* HT_TEST_ONLY_END */
    });
    return api;
  }

  /* HT_TEST_ONLY_START */
  function createLocalStorageTestAdapter(storage){
    const nativeSetItem = storage.setItem;
    const nativeClear = storage.clear;
    let revisionSequence=0;
    const prefixRevisions=new Map();
    function markMutation(key){
      revisionSequence++;
      for(const prefix of prefixRevisions.keys()){
        if(key===prefix || key.startsWith(prefix)) prefixRevisions.set(prefix,revisionSequence);
      }
    }
    function revisionForPrefixes(prefixes){
      if(!Array.isArray(prefixes)) throw new TypeError('Storage revision prefixes must be an array');
      const normalized=Array.from(new Set(prefixes.map(prefix=>{
        if(typeof prefix!=='string'||!prefix||prefix.length>128){
          throw new TypeError('Storage revision prefixes must be non-empty strings up to 128 characters');
        }
        return prefix;
      }))).sort();
      for(const prefix of normalized){
        if(!prefixRevisions.has(prefix)) prefixRevisions.set(prefix,revisionSequence);
      }
      return normalized.map(prefix=>prefix+':'+prefixRevisions.get(prefix)).join('|');
    }
    const api = {
      get length(){ return storage.length; },
      get backend(){ return 'localstorage-test'; },
      get persistenceError(){ return null; },
      revisionForPrefixes,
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
      async getItemAsync(key){ return storage.getItem(String(key)); },
      async getItemsByPrefixAsync(prefix){
        if(typeof prefix!=='string' || !prefix || prefix.length>128){
          throw new TypeError('Storage query prefix must be a non-empty string up to 128 characters');
        }
        const result=new Map();
        for(let index=0;index<storage.length;index++){
          const key=storage.key(index);
          if(typeof key==='string' && key.startsWith(prefix)){
            const value=storage.getItem(key);
            if(value!==null) result.set(key,value);
          }
        }
        return result;
      },
      async getKeysByPrefixAsync(prefix){
        if(typeof prefix!=='string' || !prefix || prefix.length>128){
          throw new TypeError('Storage query prefix must be a non-empty string up to 128 characters');
        }
        return api.keys().filter(key=>key.startsWith(prefix) &&
          key!=='ht:__vault_meta:v1' && key!=='ht:__vault_index:v1');
      },
      async keysAsync(){
        return api.keys().filter(key=>key!=='ht:__vault_meta:v1' && key!=='ht:__vault_index:v1');
      },
      setItem(key,value){
        const name=String(key);
        storage.setItem(name,String(value));
        markMutation(name);
      },
      removeItem(key){
        const name=String(key);
        storage.removeItem(name);
        markMutation(name);
      },
      clear(){
        const removed=api.keys();
        storage.clear();
        for(const key of removed) markMutation(key);
      },
      initialize(){ return Promise.resolve(api); },
      getVaultStatus(){ return Promise.resolve({enabled:false,unavailable:false,backend:'localstorage-test'}); },
      get isVaultEnabled(){ return false; },
      async enableEncryption(){ throw new Error('Device-vault encryption is unavailable in the localStorage test adapter.'); },
      async changeVaultPassphrase(){ throw new Error('Device-vault encryption is unavailable in the localStorage test adapter.'); },
      async disableEncryption(){ return true; },
      async discardLockedVaultData(){
        const keys=api.keys().filter(key=>key.startsWith('ht:'));
        for(const key of keys){
          storage.removeItem(key);
          markMutation(key);
        }
        return true;
      },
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
            const name=String(key);
            storage.removeItem(name);
            markMutation(name);
          }
          for (const entry of (Array.isArray(batch && batch.setEntries) ? batch.setEntries : [])){
            if (!Array.isArray(entry) || entry.length < 2) throw new TypeError('Batch entries must be [key, value] pairs');
            const name=String(entry[0]);
            storage.setItem(name,String(entry[1]));
            markMutation(name);
          }
          return true;
        } catch (error) {
          try {
            nativeClear.call(storage);
            for (const [key,value] of before){
              nativeSetItem.call(storage,key,value);
              markMutation(key);
            }
          } catch (_rollbackError) {
            recordLocalDiagnostic('storage-rollback-failed');
          }
          throw error;
        }
      }
    };
    return Object.freeze(api);
  }  /* HT_TEST_ONLY_END */


  return {createIndexedDBStorage,createLocalStorageTestAdapter};
})();
export const {createIndexedDBStorage,createLocalStorageTestAdapter} = storageFactories;
/* HT_TEST_ONLY_START */
const storageGlobal = typeof window !== 'undefined' ? window : globalThis;
export let HabitStorage = storageGlobal.__HT_TEST__ === true &&
    storageGlobal.__HT_TEST_USE_INDEXEDDB__ !== true
  ? createLocalStorageTestAdapter(storageGlobal.localStorage)
  : createIndexedDBStorage({testMode:storageGlobal.__HT_TEST__ === true});
export function setStorageAdapterForTests(adapter){
  if (storageGlobal.__HT_TEST__ !== true){
    throw new Error('Storage adapter overrides are disabled outside automated test mode');
  }
  if (!adapter || typeof adapter.getItem !== 'function' ||
      typeof adapter.setItem !== 'function' || typeof adapter.applyBatch !== 'function'){
    throw new TypeError('Test storage adapter must expose getItem, setItem and applyBatch');
  }
  HabitStorage = adapter;
  return adapter;
}

/* HT_TEST_ONLY_END */
