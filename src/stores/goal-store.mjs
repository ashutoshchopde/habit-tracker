'use strict';

import {setStorageItem,removeStorageItem} from '../utils/storage-write-error.mjs';

const SCHEMA_VERSION = 1;
const PREFIX = 'ht:g:';
const HABIT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const DIRECTIONS = new Set(['build', 'break', 'reduce']);
const TRACKING_TYPES = new Set(['binary', 'quantitative', 'timer']);
const SOURCES = new Set(['app', 'import']);
const TRIGGERS_MAX = 120;
const MAX_EVENTS_PER_MONTH = 10000;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}
function sanitizeGoalConfig(value) {
  const input = isObject(value) ? value : {};
  const direction = DIRECTIONS.has(input.goalDirection) ? input.goalDirection : 'build';
  const trackingType = TRACKING_TYPES.has(input.trackingType) ? input.trackingType : 'binary';
  const targetMaximum=trackingType==='timer'?86400:1000000000;
  const targetValue = Number.isFinite(input.targetValue) && input.targetValue > 0 &&
    input.targetValue <= targetMaximum ? input.targetValue : null;
  const unit = typeof input.unit === 'string' && /^[\p{L}\p{N}µμ%.\/_-]{1,24}$/u.test(input.unit)
    ? input.unit : '';
  const period = input.limitPeriod === 'weekly' ? 'weekly' : 'daily';
  const sloTarget = Number.isFinite(input.sloTarget) && input.sloTarget >= 50 && input.sloTarget <= 100
    ? input.sloTarget : 80;
  const limit = Number.isFinite(input.limitValue) && input.limitValue > 0 &&
    input.limitValue <= 1000000000 ? input.limitValue : null;
  return {
    goalDirection: direction,
    trackingType: trackingType,
    targetValue: trackingType === 'binary' ? null : targetValue,
    unit: trackingType === 'binary' ? '' : (trackingType === 'timer' ? 'seconds' : unit),
    limitPeriod: period,
    limitValue: direction === 'reduce' ? limit : null,
    sloTarget: sloTarget
  };
}
function sanitizeEvent(value, habitId) {
  if (!isObject(value) || typeof value.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(value.id) || !validDate(value.date) ||
      !SOURCES.has(value.source || 'app')) return null;
  const kind = value.kind;
  if (!['occurrence', 'measurement'].includes(kind)) return null;
  const quantity = value.value === undefined ? null : value.value;
  const durationSeconds = value.durationSeconds === undefined ? null : value.durationSeconds;
  if (quantity !== null && (typeof quantity !== 'number' || !Number.isFinite(quantity) ||
      quantity < 0 || quantity > 1000000000)) return null;
  if (durationSeconds !== null && (!Number.isInteger(durationSeconds) ||
      durationSeconds < 0 || durationSeconds > 86400)) return null;
  if (kind === 'occurrence' && (quantity !== null || durationSeconds !== null)) return null;
  if (kind === 'measurement' && quantity === null && durationSeconds === null) return null;
  const trigger = value.trigger == null ? '' : value.trigger;
  const reason = value.reason == null ? '' : value.reason;
  if (typeof trigger !== 'string' || trigger.length > TRIGGERS_MAX ||
      typeof reason !== 'string' || reason.length > 280) return null;
  const createdAt = value.createdAt || null;
  if (createdAt !== null && (typeof createdAt !== 'string' ||
      createdAt.length > 40 || !Number.isFinite(Date.parse(createdAt)))) return null;
  return {
    id: value.id, habitId: habitId, date: value.date, kind: kind,
    value: quantity, durationSeconds: durationSeconds,
    trigger: trigger, reason: reason, source: value.source || 'app',
    createdAt: createdAt
  };
}
function sanitizeBucket(value, habitId, yearMonth) {
  if (!isObject(value) || value.schemaVersion !== SCHEMA_VERSION ||
      !Array.isArray(value.events) || value.events.length > 10000) return null;
  const ids = new Set();
  const events = [];
  for (const event of value.events) {
    const clean = sanitizeEvent(event, habitId);
    if (!clean || clean.date.slice(0, 7) !== yearMonth || ids.has(clean.id)) return null;
    ids.add(clean.id);
    events.push(clean);
  }
  return { schemaVersion: SCHEMA_VERSION, events: events };
}
function createGoalStore(storage, options) {
  if (!storage || typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function' || typeof storage.removeItem !== 'function' ||
      typeof storage.key !== 'function' || typeof storage.length !== 'number') {
    throw new TypeError('A Storage-compatible object is required');
  }
  const config = options || {};
  const prefix = typeof config.prefix === 'string' ? config.prefix : PREFIX;
  function keyFor(habitId, date) {
    if (typeof habitId !== 'string' || !HABIT_ID.test(habitId) || !validDate(date)) {
      throw new TypeError('Invalid habit ID or goal event date');
    }
    return prefix + habitId + ':' + date.slice(0, 7);
  }
  function read(key, habitId, month) {
    const raw = storage.getItem(key);
    if (raw === null) return { schemaVersion: SCHEMA_VERSION, events: [] };
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { throw new Error('Goal event bucket contains invalid JSON'); }
    const clean = sanitizeBucket(parsed, habitId, month);
    if (!clean) throw new Error('Goal event bucket failed schema validation');
    return clean;
  }
  function listForHabit(habitId) {
    if (typeof habitId !== 'string' || !HABIT_ID.test(habitId)) return [];
    const start = prefix + habitId + ':';
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (typeof key === 'string' && key.startsWith(start)) keys.push(key);
    }
    const events = [];
    for (const key of keys) {
      const month = key.slice(start.length);
      if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) continue;
      events.push(...read(key, habitId, month).events);
    }
    return events.sort((a, b) => a.date.localeCompare(b.date) ||
      String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
  }
  async function listForHabitAsync(habitId) {
    if (typeof habitId !== 'string' || !HABIT_ID.test(habitId)) return [];
    if (typeof storage.getItemsByPrefixAsync !== 'function') return listForHabit(habitId);
    const start = prefix + habitId + ':';
    const buckets = await storage.getItemsByPrefixAsync(start);
    const events = [];
    for (const [key, raw] of buckets) {
      if (typeof key !== 'string' || !key.startsWith(start) || typeof raw !== 'string') continue;
      const month = key.slice(start.length);
      if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) continue;
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch (_) { throw new Error('Goal event bucket contains invalid JSON'); }
      const clean = sanitizeBucket(parsed, habitId, month);
      if (!clean) throw new Error('Goal event bucket failed schema validation');
      events.push(...clean.events);
    }
    return events.sort((a, b) => a.date.localeCompare(b.date) ||
      String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
  }
  function add(event) {
    if (!isObject(event) || typeof event.habitId !== 'string' || !validDate(event.date)) {
      throw new TypeError('Goal event requires habitId and date');
    }
    const clean = sanitizeEvent(event, event.habitId);
    if (!clean) throw new TypeError('Goal event failed schema validation');
    const key = keyFor(event.habitId, event.date);
    const bucket = read(key, event.habitId, event.date.slice(0, 7));
    if (bucket.events.some(item => item.id === clean.id)) {
      throw new Error('Goal event ID already exists');
    }
    if(bucket.events.length>=MAX_EVENTS_PER_MONTH){
      throw new RangeError('Goal event month has reached its safe 10,000-event limit');
    }
    bucket.events.push(clean);
    setStorageItem(storage,key,JSON.stringify(bucket),'Goal event');
    return clean;
  }
  function remove(habitId, eventId, date) {
    if (typeof eventId !== 'string' || !validDate(date)) throw new TypeError('Invalid event ID or date');
    const key = keyFor(habitId, date);
    const bucket = read(key, habitId, date.slice(0, 7));
    const next = bucket.events.filter(event => event.id !== eventId);
    if (next.length === bucket.events.length) return false;
    if (next.length) setStorageItem(storage,key,JSON.stringify({ schemaVersion: SCHEMA_VERSION, events: next }),'Goal event');
    else removeStorageItem(storage,key,'Goal event');
    return true;
  }
  function sanitizeBucketString(raw, habitId, month) {
    if (typeof raw !== 'string' || raw.length > 2000000 ||
        typeof habitId !== 'string' || !HABIT_ID.test(habitId)) return null;
    try {
      const clean = sanitizeBucket(JSON.parse(raw), habitId, month);
      return clean ? JSON.stringify(clean) : null;
    } catch (_) { return null; }
  }
  return Object.freeze({ add: add, remove: remove, listForHabit: listForHabit, listForHabitAsync: listForHabitAsync, sanitizeBucketString: sanitizeBucketString });
}
export const HabitGoalStore = Object.freeze({
  SCHEMA_VERSION: SCHEMA_VERSION, PREFIX: PREFIX,
  sanitizeGoalConfig: sanitizeGoalConfig,
  sanitizeEvent: sanitizeEvent,
  sanitizeBucket: sanitizeBucket,
  createGoalStore: createGoalStore
});
