'use strict';

import {setStorageItem} from '../utils/storage-write-error.mjs';

export const CUSTOM_LIST_STORAGE_KEY='ht:custom_lists:v1';

export function createCustomListStore(storage,model){
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function'){
    throw new TypeError('Custom list store requires a storage adapter');
  }
  if(!model||typeof model.sanitizeData!=='function'){
    throw new TypeError('Custom list store requires the CustomListModel');
  }
  function normalize(value){
    const clean=model.sanitizeData(value);
    if(!clean||!Array.isArray(clean.lists)||!Array.isArray(clean.quantityPresets)){
      throw new TypeError('Custom list model returned invalid data');
    }
    return clean;
  }
  function snapshot(raw){
    if(raw===null){
      const data=normalize({});
      // Built-in presets are an in-memory default. Persist only user-customized
      // lists and presets so a clean install does not consume storage quota.
      return Object.freeze({data,serialized:JSON.stringify(data),needsPersist:false,migrated:false});
    }
    let parsed;
    try{parsed=JSON.parse(raw);}
    catch(_error){throw new Error('Stored custom lists are malformed. The saved record was left unchanged.');}
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)){
      throw new Error('Stored custom lists are invalid. The saved record was left unchanged.');
    }
    const data=normalize(parsed);
    const serialized=JSON.stringify(data);
    return Object.freeze({data,serialized,needsPersist:serialized!==raw,migrated:false});
  }
  function read(){
    return snapshot(storage.getItem(CUSTOM_LIST_STORAGE_KEY));
  }
  async function readAsync(){
    const raw=typeof storage.getItemAsync==='function'
      ?await storage.getItemAsync(CUSTOM_LIST_STORAGE_KEY)
      :storage.getItem(CUSTOM_LIST_STORAGE_KEY);
    return snapshot(raw);
  }
  function save(value){
    const data=normalize(value);
    setStorageItem(storage,CUSTOM_LIST_STORAGE_KEY,JSON.stringify(data),'Custom lists');
    return data;
  }
  return Object.freeze({read,readAsync,save});
}
