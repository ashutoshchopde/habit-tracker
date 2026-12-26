'use strict';

import { MAX_BACKUP_FILE_BYTES, parseBoundedJson } from './bounded-json.mjs';

export function createBackupInspector(storage, sanitizeImport, keys){
    if (!storage || typeof storage.keys !== 'function' ||
        typeof storage.getItem !== 'function' ||
        typeof sanitizeImport !== 'function'){
      throw new TypeError('Backup inspector requires storage and import validation');
    }
    const config = keys || {};
    const requiredKeys = [
      'metaKey','latestKey','previousKey','timestampKey','failedKey',
      'dataPrefix','notePrefix','activityPrefix','goalPrefix'
    ];
    for (const keyName of requiredKeys){
      if (typeof config[keyName] !== 'string' || !config[keyName]){
        throw new TypeError('Backup inspector key is missing: ' + keyName);
      }
    }

    function inspectSlot(key,label){
      const raw = storage.getItem(key);
      if (!raw){
        return {
          key,label,available:false,valid:false,
          habitCount:0,activeHabits:0,archivedHabits:0,
          todoCount:0,completionMonths:0,noteCount:0,sizeBytes:0,clean:null
        };
      }
      try {
        const parsed = parseBoundedJson(raw,{maxBytes:MAX_BACKUP_FILE_BYTES});
        const clean = sanitizeImport(parsed);
        if (!clean) throw new Error('Invalid snapshot structure');
        const isRecord=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
        for(const section of ['data','notes','activities','goalEvents']){
          if(Object.prototype.hasOwnProperty.call(parsed,section)&&!isRecord(parsed[section])){
            throw new Error('Invalid snapshot '+section+' section');
          }
        }

        const sourceHabitCount = parsed.meta.habits.length;
        const sourceTodoCount = Array.isArray(parsed.meta.todos) ? parsed.meta.todos.length : 0;
        const cleanTodoCount = Array.isArray(clean.meta.todos) ? clean.meta.todos.length : 0;
        const sourceDataCount = isRecord(parsed.data)
          ? Object.keys(parsed.data).length : 0;
        const sourceNoteCount = isRecord(parsed.notes)
          ? Object.keys(parsed.notes).length : 0;
        const sourceActivityCount = isRecord(parsed.activities)
          ? Object.keys(parsed.activities).length : 0;
        const sourceGoalEventCount = isRecord(parsed.goalEvents)
          ? Object.keys(parsed.goalEvents).length : 0;

        if (clean.meta.habits.length !== sourceHabitCount ||
            cleanTodoCount !== sourceTodoCount ||
            Object.keys(clean.data).length !== sourceDataCount ||
            Object.keys(clean.notes).length !== sourceNoteCount ||
            Object.keys(clean.activities).length !== sourceActivityCount ||
            Object.keys(clean.goalEvents).length !== sourceGoalEventCount){
          throw new Error('Snapshot contains records that cannot be restored completely');
        }

        const activeHabits = clean.meta.habits.filter(habit => !habit.archived).length;
        const archivedHabits = clean.meta.habits.length - activeHabits;
        return {
          key,label,available:true,valid:true,
          habitCount:clean.meta.habits.length,
          activeHabits,archivedHabits,
          todoCount:cleanTodoCount,
          completionMonths:Object.keys(clean.data).length,
          activityMonths:Object.keys(clean.activities).length,
          goalEventMonths:Object.keys(clean.goalEvents).length,
          noteCount:Object.keys(clean.notes).length,
          sizeBytes:new TextEncoder().encode(raw).length,
          clean
        };
      } catch {
        return {
          key,label,available:true,valid:false,
          habitCount:0,activeHabits:0,archivedHabits:0,
          todoCount:0,completionMonths:0,noteCount:0,
          sizeBytes:new TextEncoder().encode(raw).length,clean:null
        };
      }
    }

    function getHealth(habits){
      const allKeys = storage.keys();
      const appKeys = allKeys.filter(key =>
        key === config.metaKey || key === config.latestKey ||
        key === config.previousKey || key === config.timestampKey ||
        key === config.failedKey || key.startsWith(config.dataPrefix) ||
        key.startsWith(config.notePrefix) || key.startsWith(config.activityPrefix) ||
        key.startsWith(config.goalPrefix)
      );
      const currentHabits = Array.isArray(habits) ? habits : [];
      const activeHabits = currentHabits.filter(habit => !habit.archived).length;
      const archivedHabits = currentHabits.length - activeHabits;
      const snapshots = [
        inspectSlot(config.latestKey,'Latest snapshot'),
        inspectSlot(config.previousKey,'Previous snapshot')
      ];
      const timestamp = Number(storage.getItem(config.timestampKey) || 0);
      const appStorageBytes = appKeys.reduce((sum,key) => {
        const value = storage.getItem(key) || '';
        return sum + (key.length + value.length) * 2;
      },0);
      return {
        activeHabits,
        archivedHabits,
        completionMonths:allKeys.filter(key => key.startsWith(config.dataPrefix)).length,
        activityMonths:allKeys.filter(key => key.startsWith(config.activityPrefix)).length,
        noteCount:allKeys.filter(key => key.startsWith(config.notePrefix)).length,
        appStorageBytes,
        latestBackupAt:Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null,
        validSnapshots:snapshots.filter(snapshot => snapshot.valid).length,
        snapshots:snapshots.map(snapshot => ({
          key:snapshot.key,label:snapshot.label,available:snapshot.available,valid:snapshot.valid,
          habitCount:snapshot.habitCount,activeHabits:snapshot.activeHabits,
          archivedHabits:snapshot.archivedHabits,todoCount:snapshot.todoCount,
          completionMonths:snapshot.completionMonths,
          activityMonths:snapshot.activityMonths,noteCount:snapshot.noteCount,
          sizeBytes:snapshot.sizeBytes
        }))
      };
    }

    function formatSize(bytes){
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
      if (bytes < 1024) return bytes + ' B';
      return (bytes / 1024).toFixed(1) + ' KB';
    }

    return Object.freeze({inspectSlot,getHealth,formatSize});
  }

