'use strict';

const HABIT_ID_PATTERN=/^[A-Za-z0-9_-]{1,64}$/;
const YEAR_MONTH_PATTERN=/^[0-9]{4}-(?:0[1-9]|1[0-2])$/;

function normalizeHabits(habits){
  if(!Array.isArray(habits)) throw new TypeError('Activity history habits must be an array');
  return Array.from(new Set(habits
    .map(habit=>habit&&habit.id)
    .filter(id=>typeof id==='string'&&HABIT_ID_PATTERN.test(id))));
}

function parseLegacyMask(raw){
  if(typeof raw!=='string' || !/^[0-9a-z]{1,10}$/i.test(raw)) return null;
  const value=parseInt(raw,36);
  return Number.isSafeInteger(value)&&value>=0&&value<=0xFFFFFFFF ? value>>>0 : null;
}

export function createActivityHistorySnapshotStore(storage,activityStore,options={}){
  if(!storage || typeof storage!=='object'){
    throw new TypeError('Activity history snapshots require a Storage adapter');
  }
  const supportsScopedRevisions=typeof storage.revisionForPrefixes==='function';
  if(!activityStore || (typeof activityStore.listForHabitAsync!=='function'&&
      typeof activityStore.listForHabit!=='function')){
    throw new TypeError('Activity history snapshots require an ActivityStore');
  }
  const activityPrefix=typeof options.activityPrefix==='string'?options.activityPrefix:'ht:a:';
  const legacyPrefix=typeof options.legacyPrefix==='string'?options.legacyPrefix:'ht:d:';
  const revisionPrefixes=[activityPrefix,legacyPrefix];
  const maxRetries=Number.isInteger(options.maxConsistencyRetries)&&options.maxConsistencyRetries>=0
    ?Math.min(3,options.maxConsistencyRetries):2;
  let snapshot=null;
  let loadGeneration=0;

  function readRevision(){
    return supportsScopedRevisions ? storage.revisionForPrefixes(revisionPrefixes) : null;
  }

  function currentSnapshot(){
    if(!snapshot) return null;
    let revision;
    try{revision=readRevision();}
    catch{snapshot=null;return null;}
    if(revision!==snapshot.revision){
      snapshot=null;
      return null;
    }
    return snapshot;
  }

  async function readLegacyBuckets(habitId){
    const prefix=legacyPrefix+habitId+':';
    let entries;
    if(typeof storage.getItemsByPrefixAsync==='function'){
      entries=await storage.getItemsByPrefixAsync(prefix);
    }else{
      entries=new Map();
      if(typeof storage.keys!=='function' || typeof storage.getItem!=='function'){
        throw new TypeError('Storage adapter cannot enumerate legacy completion masks');
      }
      for(const key of storage.keys()){
        if(typeof key==='string'&&key.startsWith(prefix)){
          const raw=storage.getItem(key);
          if(raw!==null) entries.set(key,raw);
        }
      }
    }
    const masks=new Map();
    for(const [key,raw] of entries){
      if(typeof key!=='string'||!key.startsWith(prefix)) continue;
      const month=key.slice(prefix.length);
      if(!YEAR_MONTH_PATTERN.test(month)) continue;
      const mask=parseLegacyMask(raw);
      if(mask!==null) masks.set(month,mask);
    }
    return masks;
  }

  async function readHabit(habitId){
    const [activityRecords,legacyMasks]=await Promise.all([
      typeof activityStore.listForHabitAsync==='function'
        ?activityStore.listForHabitAsync(habitId)
        :activityStore.listForHabit(habitId),
      readLegacyBuckets(habitId)
    ]);
    const recordsByDate=new Map();
    for(const record of activityRecords||[]){
      if(record&&record.habitId===habitId&&typeof record.date==='string'){
        recordsByDate.set(record.date,record);
      }
    }
    return {recordsByDate,legacyMasks};
  }

  async function loadForHabits(habits){
    const ids=normalizeHabits(habits);
    const generation=++loadGeneration;
    if(!supportsScopedRevisions){
      snapshot=null;
      return Object.freeze({loaded:false,unsupported:true,revision:null});
    }
    let existing=currentSnapshot();
    const initialRevision=readRevision();
    if(existing&&existing.revision===initialRevision&&ids.every(id=>existing.histories.has(id))){
      return Object.freeze({loaded:true,revision:existing.revision,reused:true});
    }

    for(let attempt=0;attempt<=maxRetries;attempt++){
      const revisionBefore=readRevision();
      const histories=new Map(
        existing&&existing.revision===revisionBefore ? existing.histories : []
      );
      const missing=ids.filter(id=>!histories.has(id));
      const loaded=await Promise.all(missing.map(async id=>[id,await readHabit(id)]));
      for(const [id,history] of loaded) histories.set(id,history);
      const revisionAfter=readRevision();
      if(revisionBefore!==revisionAfter){
        existing=null;
        if(attempt===maxRetries){
          const error=new Error('Activity history changed while it was being loaded');
          error.code='ACTIVITY_HISTORY_CHANGED';
          throw error;
        }
        continue;
      }
      if(generation!==loadGeneration){
        return Object.freeze({loaded:false,stale:true,revision:revisionAfter});
      }
      snapshot={revision:revisionAfter,histories};
      return Object.freeze({loaded:true,revision:revisionAfter,reused:false});
    }
    return Object.freeze({loaded:false,stale:true,revision:readRevision()});
  }

  function getHistory(habitId){
    const current=currentSnapshot();
    if(!current||typeof habitId!=='string') return null;
    return current.histories.get(habitId)||null;
  }

  function getActivityRecord(habitId,date){
    if(typeof date!=='string') return undefined;
    const history=getHistory(habitId);
    return history ? (history.recordsByDate.get(date)||null) : undefined;
  }

  function getActivityMap(habitId){
    const history=getHistory(habitId);
    return history ? new Map(history.recordsByDate) : null;
  }

  function getLegacyMask(habitId,yearMonth){
    if(typeof yearMonth!=='string'||!YEAR_MONTH_PATTERN.test(yearMonth)) return null;
    const history=getHistory(habitId);
    return history ? (history.legacyMasks.get(yearMonth)||0) : null;
  }

  function invalidate(){
    loadGeneration++;
    snapshot=null;
  }

  return Object.freeze({
    loadForHabits,
    getActivityRecord,
    getActivityMap,
    getLegacyMask,
    invalidate,
    get revision(){
      return currentSnapshot()?.revision??null;
    }
  });
}
