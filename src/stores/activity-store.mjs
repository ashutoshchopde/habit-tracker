'use strict';

import {setStorageItem,removeStorageItem,normalizeStorageWriteError} from '../utils/storage-write-error.mjs';

const SCHEMA_VERSION = 1;
const ACTIVITY_PREFIX = 'ht:a:';
const LEGACY_PREFIX = 'ht:d:';
const VALID_STATUSES = new Set(['completed', 'partial', 'skipped']);
const VALID_SOURCES = new Set(['legacy', 'app', 'import', 'widget']);
const VALID_COMPLETION_SLOTS = new Set(['morning', 'afternoon', 'evening', 'anytime']);
const HABIT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
}

function isValidTimestamp(value, nullable) {
  if (nullable && value === null) return true;
  return typeof value === 'string' && value.length <= 40 &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

function sanitizeEntry(value) {
  if (!isObject(value) || value.schemaVersion !== SCHEMA_VERSION ||
      !VALID_STATUSES.has(value.status) || !VALID_SOURCES.has(value.source)) return null;

  const quantity = value.value === undefined ? null : value.value;
  const durationSeconds = value.durationSeconds === undefined ? null : value.durationSeconds;
  const completedAt = value.completedAt === undefined ? null : value.completedAt;
  const createdAt = value.createdAt === undefined ? null : value.createdAt;
  const reason = value.reason === undefined ? null : value.reason;
  const hasCompletionSlot = Object.prototype.hasOwnProperty.call(value, 'completedInSlot');
  const completedInSlot = value.completedInSlot;

  if (hasCompletionSlot && (value.status !== 'completed' ||
      (completedInSlot !== null && !VALID_COMPLETION_SLOTS.has(completedInSlot)))) return null;
  if (quantity !== null && (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0 || quantity > 1000000000)) return null;
  if (durationSeconds !== null && (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 86400)) return null;
  if (!isValidTimestamp(completedAt, true) || !isValidTimestamp(createdAt, true) ||
      !isValidTimestamp(value.updatedAt, false)) return null;
  if (reason !== null && (typeof reason !== 'string' || reason.length > 280)) return null;

  const clean = {
    schemaVersion: SCHEMA_VERSION,
    status: value.status,
    source: value.source,
    value: quantity,
    durationSeconds: durationSeconds,
    completedAt: completedAt,
    createdAt: createdAt,
    updatedAt: value.updatedAt,
    reason: reason
  };
  if (hasCompletionSlot) clean.completedInSlot = completedInSlot;
  return clean;
}

function sanitizeBucket(value, yearMonth) {
  if (!isObject(value) || value.schemaVersion !== SCHEMA_VERSION || !isObject(value.days)) return null;
  let lastDay = 31;
  if (yearMonth !== undefined) {
    if (typeof yearMonth !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(yearMonth)) return null;
    const parts = yearMonth.split('-').map(Number);
    lastDay = new Date(parts[0], parts[1], 0).getDate();
  }
  const days = Object.create(null);
  for (const [day, entry] of Object.entries(value.days)) {
    if (!/^(?:[1-9]|[12]\d|3[01])$/.test(day) || Number(day) > lastDay) return null;
    const clean = sanitizeEntry(entry);
    if (!clean) return null;
    days[day] = clean;
  }
  return { schemaVersion: SCHEMA_VERSION, days: days };
}

function createActivityStore(storage, options) {
  if (!storage || typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function' || typeof storage.removeItem !== 'function' ||
      typeof storage.key !== 'function' || typeof storage.length !== 'number') {
    throw new TypeError('A Storage-compatible object is required');
  }
  const config = options || {};
  const prefix = typeof config.prefix === 'string' ? config.prefix : ACTIVITY_PREFIX;
  const legacyPrefix = typeof config.legacyPrefix === 'string' ? config.legacyPrefix : LEGACY_PREFIX;
  const maxMigratedRecords = Number.isInteger(config.maxMigratedRecords) && config.maxMigratedRecords > 0
    ? config.maxMigratedRecords : 50000;

  function bucketKey(habitId, date) {
    if (typeof habitId !== 'string' || !HABIT_ID_PATTERN.test(habitId) || !isValidDate(date)) {
      throw new TypeError('Invalid habit ID or activity date');
    }
    return prefix + habitId + ':' + date.slice(0, 7);
  }

  function readBucket(key) {
    const raw = storage.getItem(key);
    if (raw === null) return { schemaVersion: SCHEMA_VERSION, days: Object.create(null) };
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { throw new Error('Activity bucket contains invalid JSON'); }
    const monthMatch = key.match(/:(\d{4}-\d{2})$/);
    const clean = sanitizeBucket(parsed, monthMatch ? monthMatch[1] : undefined);
    if (!clean) throw new Error('Activity bucket failed schema validation');
    return clean;
  }

  function get(habitId, date) {
    const key = bucketKey(habitId, date);
    const bucket = readBucket(key);
    const entry = bucket.days[String(Number(date.slice(8, 10)))];
    return entry ? Object.assign({ habitId: habitId, date: date }, entry) : null;
  }

  function set(record) {
    if (!isObject(record) || typeof record.habitId !== 'string' || !isValidDate(record.date)) {
      throw new TypeError('Activity record requires a valid habitId and date');
    }
    const clean = sanitizeEntry(record);
    if (!clean) throw new TypeError('Activity record failed schema validation');
    const key = bucketKey(record.habitId, record.date);
    const bucket = readBucket(key);
    bucket.days[String(Number(record.date.slice(8, 10)))] = clean;
    setStorageItem(storage,key,JSON.stringify(bucket),'Activity record');
    return Object.assign({ habitId: record.habitId, date: record.date }, clean);
  }

  function remove(habitId, date) {
    const key = bucketKey(habitId, date);
    const bucket = readBucket(key);
    delete bucket.days[String(Number(date.slice(8, 10)))];
    if (Object.keys(bucket.days).length === 0) removeStorageItem(storage,key,'Activity record');
    else setStorageItem(storage,key,JSON.stringify(bucket),'Activity record');
  }

  function listForHabit(habitId) {
    if (typeof habitId !== 'string' || !HABIT_ID_PATTERN.test(habitId)) return [];
    const prefixForHabit = prefix + habitId + ':';
    const keys = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (typeof key === 'string' && key.startsWith(prefixForHabit)) keys.push(key);
    }
    const records = [];
    for (const key of keys) {
      const match = key.match(/^.*:(\d{4})-(\d{2})$/);
      if (!match) continue;
      const bucket = readBucket(key);
      for (const [day, entry] of Object.entries(bucket.days)) {
        const date = match[1] + '-' + match[2] + '-' + day.padStart(2, '0');
        if (isValidDate(date)) records.push(Object.assign({ habitId: habitId, date: date }, entry));
      }
    }
    return records.sort((a, b) => a.date.localeCompare(b.date));
  }

  async function listForMonthAsync(habitId,yearMonth) {
    if(typeof habitId!=='string' || !HABIT_ID_PATTERN.test(habitId)) return [];
    if(typeof yearMonth!=='string' || !/^\\d{4}-(?:0[1-9]|1[0-2])$/.test(yearMonth)){
      throw new TypeError('Invalid activity month');
    }
    const monthStorageKey=prefix+habitId+':'+yearMonth;
    const raw=typeof storage.getItemAsync==='function'
      ?await storage.getItemAsync(monthStorageKey):storage.getItem(monthStorageKey);
    if(raw===null) return [];
    if(typeof raw!=='string') throw new Error('Activity bucket contains an invalid value');
    let parsed;
    try{parsed=JSON.parse(raw);}
    catch{throw new Error('Activity bucket contains invalid JSON');}
    const bucket=sanitizeBucket(parsed,yearMonth);
    if(!bucket) throw new Error('Activity bucket failed schema validation');
    return Object.entries(bucket.days).map(([day,entry])=>({
      habitId,
      date:yearMonth+'-'+day.padStart(2,'0'),
      ...entry
    })).sort((left,right)=>left.date.localeCompare(right.date));
  }

  async function listForHabitAsync(habitId) {
    if (typeof habitId !== 'string' || !HABIT_ID_PATTERN.test(habitId)) return [];
    if (typeof storage.getItemsByPrefixAsync !== 'function') return listForHabit(habitId);
    const prefixForHabit = prefix + habitId + ':';
    const buckets = await storage.getItemsByPrefixAsync(prefixForHabit);
    const records = [];
    for (const [key, raw] of buckets) {
      if (typeof key !== 'string' || !key.startsWith(prefixForHabit) || typeof raw !== 'string') continue;
      const match = key.match(/^.*:(\d{4})-(\d{2})$/);
      if (!match) continue;
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch { throw new Error('Activity bucket contains invalid JSON'); }
      const month = match[1] + '-' + match[2];
      const bucket = sanitizeBucket(parsed, month);
      if (!bucket) throw new Error('Activity bucket failed schema validation');
      for (const [day, entry] of Object.entries(bucket.days)) {
        const date = month + '-' + day.padStart(2, '0');
        if (isValidDate(date)) records.push(Object.assign({ habitId: habitId, date: date }, entry));
      }
    }
    return records.sort((left, right) => left.date.localeCompare(right.date));
  }

  function sanitizeBucketString(raw, yearMonth) {
    if (typeof raw !== 'string' || raw.length > 2000000) return null;
    try {
      const clean = sanitizeBucket(JSON.parse(raw), yearMonth);
      return clean ? JSON.stringify(clean) : null;
    } catch {
      return null;
    }
  }

  function migrateLegacyCompletions(habits, alreadyMigrated) {
    if (alreadyMigrated) return { migrated: 0, preserved: 0, buckets: 0, alreadyMigrated: true };
    if (!Array.isArray(habits)) throw new TypeError('Habits must be an array');
    const validIds = new Set(habits.map(h => h && h.id).filter(id => typeof id === 'string' && HABIT_ID_PATTERN.test(id)));
    const legacyKeys = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (typeof key === 'string' && key.startsWith(legacyPrefix)) legacyKeys.push(key);
    }
    const updates = new Map();
    const timestamp = (config.now ? config.now() : new Date()).toISOString();
    let migrated = 0;
    let preserved = 0;

    for (const legacyKey of legacyKeys) {
      const match=legacyKey.startsWith(legacyPrefix)
        ?legacyKey.slice(legacyPrefix.length).match(/^([A-Za-z0-9_-]{1,64}):(\d{4})-(\d{2})$/)
        :null;
      if (!match || !validIds.has(match[1])) continue;
      const year = Number(match[2]);
      const month = Number(match[3]);
      if (month < 1 || month > 12) continue;
      const rawMask = storage.getItem(legacyKey);
      if (typeof rawMask !== 'string' || !/^[0-9a-z]{1,10}$/i.test(rawMask)) continue;
      const mask = parseInt(rawMask, 36);
      if (!Number.isSafeInteger(mask) || mask < 0 || mask > 0xFFFFFFFF) continue;
      const habitId = match[1];
      const monthKey = match[2] + '-' + match[3];
      const lastDay = new Date(year, month, 0).getDate();
      if (mask === 0) continue;
      const bucketKeyForMonth = prefix + habitId + ':' + monthKey;
      let bucket = updates.get(bucketKeyForMonth);
      if (!bucket) {
        bucket = readBucket(bucketKeyForMonth);
        updates.set(bucketKeyForMonth, bucket);
      }
      for (let day = 1; day <= lastDay; day++) {
        if (((mask >>> (day - 1)) & 1) !== 1) continue;
        const dayKey = String(day);
        if (bucket.days[dayKey]) { preserved++; continue; }
        bucket.days[dayKey] = {
          schemaVersion: SCHEMA_VERSION,
          status: 'completed',
          source: 'legacy',
          value: null,
          durationSeconds: null,
          completedAt: null,
          createdAt: null,
          updatedAt: timestamp,
          reason: null
        };
        migrated++;
        if (migrated > maxMigratedRecords) throw new Error('Legacy activity migration exceeds the safe record limit');
      }
    }

    const originals=new Map();
    for(const key of updates.keys()) originals.set(key,storage.getItem(key));
    const committed=[];
    try{
      for(const [key,bucket] of updates.entries()){
        setStorageItem(storage,key,JSON.stringify(bucket),'Activity migration');
        committed.push(key);
      }
    }catch(error){
      let rollbackFailed=false;
      for(const key of committed.reverse()){
        try{
          const previous=originals.get(key);
          if(previous===null) storage.removeItem(key);
          else storage.setItem(key,previous);
        }catch{rollbackFailed=true;}
      }
      if(rollbackFailed&&error&&typeof error==='object'){
        try{error.rollbackFailed=true;}catch{}
      }
      throw normalizeStorageWriteError(error,'Activity migration');
    }
    return { migrated: migrated, preserved: preserved, buckets: updates.size, alreadyMigrated: false };
  }

  return Object.freeze({
    get: get,
    set: set,
    remove: remove,
    listForHabit: listForHabit,
    listForHabitAsync: listForHabitAsync,
    listForMonthAsync: listForMonthAsync,
    sanitizeBucketString: sanitizeBucketString,
    migrateLegacyCompletions: migrateLegacyCompletions
  });
}

export const HabitActivityStore = Object.freeze({
  SCHEMA_VERSION: SCHEMA_VERSION,
  ACTIVITY_PREFIX: ACTIVITY_PREFIX,
  createActivityStore: createActivityStore,
  sanitizeEntry: sanitizeEntry,
  sanitizeBucket: sanitizeBucket
});
