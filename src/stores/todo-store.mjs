'use strict';

import {setStorageItem} from '../utils/storage-write-error.mjs';

export const TODO_STORAGE_KEY = 'ht:todo:v1';

export function createTodoStore(storage, sanitizeTasks){
  if(!storage || typeof storage.getItem!=='function' ||
      typeof storage.setItem!=='function'){
    throw new TypeError('To-Do store requires a storage adapter');
  }
  if(typeof sanitizeTasks!=='function'){
    throw new TypeError('To-Do store requires a task sanitizer');
  }

  function normalize(value){
    const tasks=sanitizeTasks(value);
    if(!Array.isArray(tasks)){
      throw new TypeError('To-Do sanitizer must return an array');
    }
    return tasks;
  }

  function snapshot(raw,legacyTasks){
    if(raw===null){
      const tasks=normalize(legacyTasks);
      const hasLegacyTasks=tasks.length>0;
      return Object.freeze({
        tasks,
        serialized:JSON.stringify(tasks),
        needsPersist:hasLegacyTasks,
        migrated:hasLegacyTasks
      });
    }

    let parsed;
    try {
      parsed=JSON.parse(raw);
    }catch(_error){
      throw new Error('Stored To-Do data is malformed. The saved record was left unchanged.');
    }
    if(!Array.isArray(parsed)){
      throw new Error('Stored To-Do data is not a task list. The saved record was left unchanged.');
    }
    const tasks=normalize(parsed);
    const serialized=JSON.stringify(tasks);
    return Object.freeze({
      tasks,
      serialized,
      needsPersist:serialized!==raw,
      migrated:false
    });
  }

  function read(legacyTasks){
    return snapshot(storage.getItem(TODO_STORAGE_KEY),legacyTasks);
  }

  async function readAsync(legacyTasks){
    const raw=typeof storage.getItemAsync==='function'
      ?await storage.getItemAsync(TODO_STORAGE_KEY)
      :storage.getItem(TODO_STORAGE_KEY);
    return snapshot(raw,legacyTasks);
  }

  function save(tasks){
    const clean=normalize(tasks);
    setStorageItem(storage,TODO_STORAGE_KEY,JSON.stringify(clean),'To-Do list');
    return clean;
  }

  return Object.freeze({read,readAsync,save});
}
