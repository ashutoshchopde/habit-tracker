(() => {
'use strict';

const META_KEY = 'ht:meta:v1';
const DATA_PREFIX = 'ht:d:';
const NOTE_PREFIX = 'ht:n:';
const ACTIVITY_PREFIX = 'ht:a:';
const AUTOBACKUP_1 = 'ht:autobackup_1';
const AUTOBACKUP_2 = 'ht:autobackup_2';
const AUTOBACKUP_TIME = 'ht:autobackup_time';
const BACKUP_FAILED_FLAG = 'ht:backup_failed';
const APP_VERSION = 10;

const COLORS = ['#FF3B30','#FF9500','#FFCC00','#34C759','#00C7BE','#007AFF','#5856D6','#AF52DE','#FF2D55','#8E8E93'];
const HABIT_CATEGORIES = ['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'];
/* Accessible names for the habit colour swatches, in COLORS order. */
const COLOR_NAMES = ['Red','Orange','Yellow','Green','Teal','Blue','Indigo','Purple','Pink','Gray'];
const ACCENT_COLORS = ['#007AFF','#34C759','#FF9500','#FF3B30','#AF52DE','#FF2D55','#00C7BE','#5856D6'];
const TYPE_LABELS = {
  daily:'Daily', weekdays:'Mon–Fri', weekend:'Weekends',
  weekly:'1×/week', biweekly:'2×/week', triweekly:'3×/week', fortnightly:'Once/2 weeks',
  custom_week:'Custom (N/week)', specific_days:'Specific Days'
};
const TYPES = Object.keys(TYPE_LABELS);
const SLOT_LABELS = { morning:'Morning', afternoon:'Afternoon', evening:'Evening', anytime:'Anytime' };
const SLOT_ORDER = ['morning','afternoon','evening','anytime'];
const TRACKING_TYPES = ['binary','quantitative','timer'];
const STARTER_TEMPLATES = [
  { name:'Drink water', icon:'💧', color:'#00C7BE', type:'daily' },
  { name:'Read 10 pages', icon:'📚', color:'#FF9500', type:'daily' },
  { name:'Walk', icon:'🚶', color:'#34C759', type:'daily' },
  { name:'Meditate', icon:'🧘', color:'#AF52DE', type:'daily' }
];
const QUOTES = [
  "Small daily improvements are the key to staggering long-term results.",
  "We are what we repeatedly do. Excellence, then, is not an act, but a habit.",
  "You do not rise to the level of your goals. You fall to the level of your systems.",
  "The secret of getting ahead is getting started.",
  "Motivation gets you going, but discipline keeps you growing.",
  "Success is the sum of small efforts repeated day in and day out.",
  "Consistency is what transforms average into excellence.",
  "Don't count the days. Make the days count.",
  "A journey of a thousand miles begins with a single step.",
  "The best time to plant a tree was 20 years ago. The second best time is now.",
  "You don't have to be great to start, but you have to start to be great.",
  "Progress, not perfection.",
  "Every action you take is a vote for the person you wish to become.",
  "Habits are the compound interest of self-improvement.",
  "The pain of discipline weighs ounces; the pain of regret weighs tons.",
  "Discipline equals freedom.",
  "What you do every day matters more than what you do once in a while.",
  "Start where you are. Use what you have. Do what you can.",
  "One day, or day one. You decide.",
  "Little by little, a little becomes a lot.",
  "Fall seven times. Stand up eight.",
  "The comeback is always stronger than the setback.",
  "Focus on being productive instead of busy.",
  "A year from now you may wish you had started today.",
  "Great things are done by a series of small things brought together.",
  "It does not matter how slowly you go as long as you do not stop.",
  "The only bad workout is the one that didn't happen.",
  "Success isn't always about greatness. It's about consistency.",
  "What seems hard now will one day be your warm-up.",
  "You are one decision away from a totally different life.",
  "Don't wish it were easier. Wish you were better.",
  "Slow progress is still progress.",
  "Every accomplishment starts with the decision to try.",
  "The journey is the reward.",
  "Show up. Keep going. That's the whole secret.",
  "Your future is created by what you do today, not tomorrow.",
  "Success is not final, failure is not fatal: it is the courage to continue that counts.",
  "You can do anything, but not everything.",
  "Winners do daily what losers do occasionally.",
  "Do something today that your future self will thank you for."
];

let state = {
  version: APP_VERSION, habits: [], userName: '', theme: 'system',
  weekStart: 1, lastBackupAt: null, accentColor: '',
  graceEnabled: false, graceUsed: {},
  activityMigrationVersion: 0,
  themePreset: 'default', customTheme: null
};
const activityStore = window.HabitActivityStore.createActivityStore(window.localStorage);
let currentView = 'today';
let showArchived = false;
let heatmapState = { y: 0, m: 0 };
let yearHeatmapOffset = 0;
let weekReviewOffset = 0;
let _monthCache = new Map();
let _lastDayKey = '';
let _focusRestore = null;
let _moreExpanded = false;
let _doneExpanded = false;
let todaySearchQuery = '';
let todayCategoryFilter = 'all';

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (currentView === 'settings') render();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (currentView === 'settings') render();
});

/* ---------- crypto ---------- */
function u8ToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}
function b64ToU8(b64) {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
async function deriveKey(password, salt) {
  const enc = new TextEncoder();
  const km = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
async function encryptData(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { encrypted: true, salt: u8ToB64(salt), iv: u8ToB64(iv), data: u8ToB64(new Uint8Array(ct)) };
}
async function decryptData(encObj, password) {
  const salt = b64ToU8(encObj.salt);
  const iv = b64ToU8(encObj.iv);
  const data = b64ToU8(encObj.data);
  const key = await deriveKey(password, salt);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return new TextDecoder().decode(pt);
}

/* ---------- helpers ---------- */
function sanitizeColor(c) { return (typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c)) ? c : COLORS[0]; }
function migrateAccent(raw) {
  if (typeof raw === 'string' && /^#[0-9A-Fa-f]{6}$/.test(raw) && raw.toLowerCase() !== '#007aff') return raw;
  return '';
}
function sanitizeName(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\x00-\x1F\x7F-\x9F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}
function newId() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function formatLocalDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function todayDate() { const d = new Date(); d.setHours(0,0,0,0); return d; }
function dayKey(d) { return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }
const isSameDay = (a,b) => a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();
const daysInMonth = (y,m) => new Date(y,m+1,0).getDate();
const getBit = (m,i) => (m>>>i)&1;
const setBit = (m,i,v) => v ? ((m|(1<<i))>>>0) : ((m&~(1<<i))>>>0);
function getWeekStart(date){
  const d = new Date(date); d.setHours(0,0,0,0);
  const wd = d.getDay(), start = state.weekStart;
  const diff = (wd < start) ? wd + 7 - start : wd - start;
  d.setDate(d.getDate() - diff);
  return d;
}
function getWeekKey(date){ const d = getWeekStart(date); return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; }
function currentTimeSlot(){
  const h = new Date().getHours();
  if (h >= 4 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  return 'evening';
}

/* ---------- storage ---------- */
function loadMeta(){
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.habits)) return;
    const themeSettings = sanitizeThemeSettings(parsed.themePreset, parsed.customTheme);
    const themeSettingsChanged = parsed.themePreset !== themeSettings.themePreset ||
      JSON.stringify(parsed.customTheme == null ? null : parsed.customTheme) !== JSON.stringify(themeSettings.customTheme);
    state = {
      version: APP_VERSION,
      habits: parsed.habits.map(migrateHabit).filter(Boolean),
      userName: typeof parsed.userName === 'string' ? sanitizeName(parsed.userName) : '',
      theme: ['system','light','dark'].includes(parsed.theme) ? parsed.theme : 'system',
      weekStart: [0,1].includes(parsed.weekStart) ? parsed.weekStart : 1,
      lastBackupAt: typeof parsed.lastBackupAt === 'number' ? parsed.lastBackupAt : null,
      accentColor: migrateAccent(parsed.accentColor),
      graceEnabled: !!parsed.graceEnabled,
      graceUsed: sanitizeGraceUsed(parsed.graceUsed),
      activityMigrationVersion: Number.isInteger(parsed.activityMigrationVersion) && parsed.activityMigrationVersion >= 1 ? 1 : 0,
      themePreset: themeSettings.themePreset,
      customTheme: themeSettings.customTheme
    };
    // Persist the sanitized representation so unsafe or obsolete theme values
    // are not repeatedly loaded from localStorage on subsequent launches.
    if (themeSettingsChanged) saveMeta();
  } catch(e) { console.warn('meta load failed', e); }
}
function sanitizeGraceUsed(obj) {
  if (!obj || typeof obj !== 'object') return {};
  const out = {};
  let count = 0;
  for (const [k,v] of Object.entries(obj)) {
    if (count >= 300) break;
    if (typeof k === 'string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(k)) {
      out[k] = true;
      count++;
    }
  }
  return out;
}
function sanitizeCategory(value){ return HABIT_CATEGORIES.includes(value) ? value : 'Personal'; }
function sanitizeTrackingConfig(h){
  const trackingType = TRACKING_TYPES.includes(h && h.trackingType) ? h.trackingType : 'binary';
  if (trackingType === 'binary') return { trackingType:'binary', targetValue:null, unit:'' };
  const targetValue = Number.isFinite(h.targetValue) && h.targetValue > 0 && h.targetValue <= 1000000000 ? h.targetValue : null;
  const unit = trackingType === 'timer' ? 'seconds' :
    (typeof h.unit === 'string' && /^[\p{L}\p{N}µμ%.\/_-]{1,24}$/u.test(h.unit) ? h.unit : '');
  if (targetValue === null || !unit) return { trackingType:'binary', targetValue:null, unit:'' };
  return { trackingType:trackingType, targetValue:targetValue, unit:unit };
}
function migrateHabit(h, i){
  if (!h || typeof h !== 'object') return null;
  if (!h.id || !/^[A-Za-z0-9_-]{1,64}$/.test(h.id)) h.id = 'h' + i + Date.now().toString(36);
  if (typeof h.order !== 'number') h.order = i;
  if (typeof h.archived !== 'boolean') h.archived = false;
  h.color = sanitizeColor(h.color);
  h.category = sanitizeCategory(h.category);
  if (!TYPE_LABELS[h.type]) h.type = 'daily';
  if (typeof h.icon !== 'string') h.icon = '';
  if (typeof h.paused !== 'boolean') h.paused = false;
  if (!Number.isInteger(h.customTarget)) h.customTarget = 4;
  if (!Array.isArray(h.specificDays)) h.specificDays = [1,2,3,4,5];
  h.specificDays = h.specificDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6).slice(0, 7);
  h.name = sanitizeName(h.name);
  if (!['morning','afternoon','evening','anytime'].includes(h.timeOfDay)) h.timeOfDay = 'anytime';
  if (!h.startDate) {
    let earliest = null;
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(`${DATA_PREFIX}${h.id}:`)) {
        const match = k.match(/:(\d{4})-(\d{2})$/);
        if (match) {
          const y = parseInt(match[1], 10), m = parseInt(match[2], 10) - 1;
          const mask = parseInt(localStorage.getItem(k), 36);
          if (Number.isFinite(mask)) {
            for (let d = 1; d <= daysInMonth(y, m); d++) {
              if (getBit(mask, d - 1) === 1) {
                const date = new Date(y, m, d);
                if (!earliest || date < earliest) earliest = date;
              }
            }
          }
        }
      }
    }
    h.startDate = earliest ? formatLocalDate(earliest) : formatLocalDate(new Date());
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(h.startDate)) h.startDate = formatLocalDate(new Date());
  Object.assign(h, sanitizeTrackingConfig(h));
  return h;
}
function saveMeta(){
  for (const h of state.habits){
    if (h && typeof h === 'object') {
      h.category = sanitizeCategory(h.category);
      Object.assign(h, sanitizeTrackingConfig(h));
    }
  }
  localStorage.setItem(META_KEY, JSON.stringify(state));
}
function monthKey(id,y,m){ return `${DATA_PREFIX}${id}:${y}-${String(m+1).padStart(2,'0')}`; }
function noteKey(id,dateStr){ return `${NOTE_PREFIX}${id}:${dateStr}`; }
function loadMonth(id,y,m){
  const k = monthKey(id,y,m);
  if (_monthCache.has(k)) return _monthCache.get(k);
  let v = 0;
  const raw = localStorage.getItem(k);
  if (raw) { const n = parseInt(raw, 36); if (Number.isFinite(n)) v = n >>> 0; }
  _monthCache.set(k, v);
  return v;
}
function saveMonth(id,y,m,mask){
  const k = monthKey(id,y,m);
  localStorage.setItem(k, (mask >>> 0).toString(36));
  _monthCache.delete(k);
}
function migrateActivityHistory(){
  if (state.activityMigrationVersion >= window.HabitActivityStore.SCHEMA_VERSION) {
    return { migrated:0, preserved:0, buckets:0, alreadyMigrated:true };
  }
  try {
    const result = activityStore.migrateLegacyCompletions(state.habits, false);
    state.activityMigrationVersion = window.HabitActivityStore.SCHEMA_VERSION;
    saveMeta();
    return result;
  } catch (error) {
    state.activityMigrationVersion = 0;
    console.warn('Activity history migration was deferred; legacy completion history remains available.', error);
    return { migrated:0, preserved:0, buckets:0, error:error.message };
  }
}
function syncActivityCompletion(habit, date, completed){
  try {
    const dateString = formatLocalDate(date);
    if (!completed) { activityStore.remove(habit.id, dateString); return; }
    const timestamp = new Date().toISOString();
    activityStore.set({
      habitId:habit.id, date:dateString, schemaVersion:window.HabitActivityStore.SCHEMA_VERSION,
      status:'completed', source:'app', value:null, durationSeconds:null,
      completedAt:timestamp, createdAt:timestamp, updatedAt:timestamp, reason:null
    });
  } catch (error) {
    console.warn('Activity record mirror failed; legacy completion history remains available.', error);
  }
}

/* ---------- theme ---------- */
function resolveTheme(pref){
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme(pref){
  state.theme = pref || 'system';
  saveMeta();
  const resolved = resolveTheme(state.theme);
  document.documentElement.setAttribute('data-theme', resolved);
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', resolved === 'dark' ? '#000000' : '#F2F2F7');
}
function applyAccent(color){
  const cleaned = migrateAccent(color);
  state.accentColor = cleaned;
  saveMeta();
  const presetIsDefault = (state.themePreset || 'default') === 'default';
  if (cleaned && presetIsDefault) document.documentElement.style.setProperty('--blue', cleaned);
  else document.documentElement.style.removeProperty('--blue');
}

/* ---------- schedule logic ---------- */
function isScheduledOn(h, date){
  const hDate = new Date(h.startDate + 'T00:00:00');
  if (date < hDate || h.paused) return false;
  const wd = date.getDay();
  if (h.type === 'weekdays') return wd >= 1 && wd <= 5;
  if (h.type === 'weekend') return wd === 0 || wd === 6;
  if (h.type === 'specific_days') return (h.specificDays || []).includes(wd);
  return true;
}
function expectedForMonth(h, y, m, today){
  const dim = daysInMonth(y, m);
  const isCurrent = today && today.getFullYear() === y && today.getMonth() === m;
  const elapsed = isCurrent ? today.getDate() : dim;
  const hDate = new Date(h.startDate + 'T00:00:00');
  if (h.paused || new Date(y, m, dim) < hDate) return 0;
  let count = 0;
  for (let d = 1; d <= elapsed; d++){
    const date = new Date(y, m, d);
    if (date < hDate) continue;
    if (isScheduledOn(h, date)) count++;
  }
  if (['daily','weekdays','weekend','specific_days'].includes(h.type)) return count;
  let weeks = Math.floor(elapsed / 7);
  if (weeks === 0 && hDate.getMonth() === m) weeks = 1;
  switch (h.type){
    case 'weekly': return Math.max(1, weeks);
    case 'biweekly': return Math.max(1, weeks) * 2;
    case 'triweekly': return Math.max(1, weeks) * 3;
    case 'custom_week': return Math.max(1, weeks) * Math.max(1, h.customTarget || 1);
    case 'fortnightly': return Math.max(1, Math.floor(elapsed / 14));
    default: return count;
  }
}
function expectedForWeek(h, weekStart){
  if (h.paused) return 0;
  const hDate = new Date(h.startDate + 'T00:00:00');
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6);
  if (weekEnd < hDate) return 0;
  if (h.type === 'daily') return 7;
  if (h.type === 'weekdays') return 5;
  if (h.type === 'weekend') return 2;
  if (h.type === 'specific_days') return (h.specificDays || []).length;
  if (h.type === 'weekly') return 1;
  if (h.type === 'biweekly') return 2;
  if (h.type === 'triweekly') return 3;
  if (h.type === 'custom_week') return Math.max(1, h.customTarget || 1);
  if (h.type === 'fortnightly'){
    const epoch = new Date(1970, 0, 5);
    const weeks = Math.floor((weekStart - epoch) / (7 * 24 * 3600 * 1000));
    return (weeks % 2 === 0) ? 1 : 0;
  }
  return 0;
}
function completedInMonth(h, y, m){
  const mask = loadMonth(h.id, y, m);
  const dim = daysInMonth(y, m);
  let c = 0;
  for (let d = 1; d <= dim; d++){
    if (getBit(mask, d - 1) === 1 && isScheduledOn(h, new Date(y, m, d))) c++;
  }
  return c;
}
function countDoneInRange(h, start, end){
  let c = 0;
  const d = new Date(start);
  while (d <= end){
    const y = d.getFullYear(), m = d.getMonth(), idx = d.getDate() - 1;
    if (getBit(loadMonth(h.id, y, m), idx) === 1 && isScheduledOn(h, d)) c++;
    d.setDate(d.getDate() + 1);
  }
  return c;
}
function statusFor(c, e){
  if (e <= 0) return 'neutral';
  const pct = (c / e) * 100;
  if (pct >= 80) return 'green';
  if (pct >= 50) return 'amber';
  return 'red';
}
function pctFor(c, e){ if (e <= 0) return null; return Math.round(Math.min(100, (c / e) * 100)); }

/* PURE: computeStreaks no longer mutates state.graceUsed. Each pass uses a
   local Set — current-streak walks backward, best-streak walks forward,
   and both independently decide which weeks have been forgiven. */
function computeStreaks(h, today){
  if (h.paused) return { current: 0, best: 0 };
  const hDate = new Date(h.startDate + 'T00:00:00');

  if (['daily','weekdays','weekend','specific_days'].includes(h.type)){
    let current = 0;
    let d = new Date(today);
    if (isScheduledOn(h, d) && getBit(loadMonth(h.id, d.getFullYear(), d.getMonth()), d.getDate() - 1) !== 1){
      d.setDate(d.getDate() - 1);
    }
    const graceCur = new Set();
    while (d >= hDate){
      if (isScheduledOn(h, d)){
        if (getBit(loadMonth(h.id, d.getFullYear(), d.getMonth()), d.getDate() - 1) === 1){
          current++;
        } else if (state.graceEnabled){
          const wk = getWeekKey(d);
          if (!graceCur.has(wk)){ graceCur.add(wk); }
          else { break; }
        } else {
          break;
        }
      }
      d.setDate(d.getDate() - 1);
    }
    let best = 0, run = 0;
    let s = new Date(hDate);
    const graceBest = new Set();
    while (s <= today){
      if (isScheduledOn(h, s)){
        if (getBit(loadMonth(h.id, s.getFullYear(), s.getMonth()), s.getDate() - 1) === 1){
          run++; if (run > best) best = run;
        } else if (state.graceEnabled){
          const wk = getWeekKey(s);
          if (graceBest.has(wk)){ run = 0; }
          else { graceBest.add(wk); }
        } else {
          run = 0;
        }
      }
      s.setDate(s.getDate() + 1);
    }
    return { current, best };
  }

  const weekStart = getWeekStart(today);
  let current = 0;
  if (expectedForWeek(h, weekStart) > 0 && countDoneInRange(h, weekStart, today) >= expectedForWeek(h, weekStart)) current++;
  let d = new Date(weekStart);
  d.setDate(d.getDate() - 7);
  while (d >= hDate){
    const t = expectedForWeek(h, d);
    if (t === 0){ d.setDate(d.getDate() - 7); continue; }
    const weekEnd = new Date(d); weekEnd.setDate(weekEnd.getDate() + 6);
    if (countDoneInRange(h, d, weekEnd) >= t) current++;
    else break;
    d.setDate(d.getDate() - 7);
  }
  let best = current, run = 0;
  let w = getWeekStart(hDate);
  while (w <= weekStart){
    const t = expectedForWeek(h, w);
    if (t > 0){
      const weekEnd = new Date(w); weekEnd.setDate(weekEnd.getDate() + 6);
      const isCur = w.getTime() === weekStart.getTime();
      if (countDoneInRange(h, w, isCur ? today : weekEnd) >= t){
        run++; if (run > best) best = run;
      } else if (!isCur) run = 0;
    }
    w.setDate(w.getDate() + 7);
  }
  return { current, best };
}

/* ---------- dom ---------- */
const SVG_NS = 'http://www.w3.org/2000/svg';
function svgNode(tag, attrs = {}){
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}
function checkmarkSvg(){
  const svg = svgNode('svg', { viewBox:'0 0 24 24', fill:'none', stroke:'white', 'stroke-width':'3' });
  svg.appendChild(svgNode('path', { d:'M5 12l5 5L20 7' }));
  return svg;
}
function installShareSvg(){
  const svg = svgNode('svg', {
    viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
    'stroke-width':'2', 'stroke-linecap':'round', 'stroke-linejoin':'round'
  });
  svg.appendChild(svgNode('path', { d:'M12 3v12M8 7l4-4 4 4M5 21h14a2 2 0 0 0 2-2V9M3 21a2 2 0 0 0 2-2' }));
  return svg;
}

function el(tag, attrs = {}, ...kids){
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)){
    if (k === 'class') e.className = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids){
    if (c == null) continue;
    e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return e;
}
function getModalFocusable(m){
  const selector = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  return Array.from(m.querySelectorAll(selector)).filter(node =>
    node.getClientRects().length > 0 &&
    node.getAttribute('aria-hidden') !== 'true' &&
    getComputedStyle(node).visibility !== 'hidden'
  );
}
function showModal(initialFocusSelector){
  const m = document.getElementById('modal');
  const dialog = m.querySelector('.modal-sheet');
  const title = m.querySelector('.sheet-title');
  if (title){
    if (!title.id) title.id = 'modal-dialog-title';
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    dialog.setAttribute('aria-labelledby', title.id);
    dialog.removeAttribute('aria-label');
  } else {
    dialog.setAttribute('aria-label', 'Dialog');
    dialog.removeAttribute('aria-labelledby');
  }
  m.classList.remove('hidden');
  m.setAttribute('aria-hidden', 'false');
  const focusable = getModalFocusable(m);
  const preferred = initialFocusSelector ? m.querySelector(initialFocusSelector) : null;
  const first = preferred && focusable.includes(preferred) ? preferred : focusable[0];
  if (first) first.focus();
  else {
    dialog.setAttribute('tabindex', '-1');
    dialog.focus();
  }
}
function hideModal(){
  const m = document.getElementById('modal');
  m.classList.add('hidden');
  m.setAttribute('aria-hidden', 'true');
  if (_focusRestore && _focusRestore.isConnected && typeof _focusRestore.focus === 'function') _focusRestore.focus();
  _focusRestore = null;
}
function handleModalKeydown(e){
  const m = document.getElementById('modal');
  if (!m || m.classList.contains('hidden')) return;
  if (e.key === 'Escape'){
    e.preventDefault();
    hideModal();
    return;
  }
  if (e.key !== 'Tab') return;
  const focusable = getModalFocusable(m);
  const dialog = m.querySelector('.modal-sheet');
  if (!focusable.length){
    e.preventDefault();
    dialog.focus();
    return;
  }
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (e.shiftKey && (document.activeElement === first || !m.contains(document.activeElement))){
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (document.activeElement === last || !m.contains(document.activeElement))){
    e.preventDefault();
    first.focus();
  }
}
function onKeyActivate(handler){
  return (e) => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); handler(e); } };
}
function showToast(message, actionLabel, actionCb){
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const t = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, message);
  if (actionLabel && actionCb){
    const btn = el('button', { class: 'toast-action', type: 'button' }, actionLabel);
    btn.addEventListener('click', () => { actionCb(); t.remove(); });
    t.appendChild(btn);
  }
  document.body.appendChild(t);
  requestAnimationFrame(() => { requestAnimationFrame(() => t.classList.add('show')); });
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 320); }, 4000);
}
function haptic(ms = 10){ if (navigator.vibrate) navigator.vibrate(ms); }
function avatarInitial(name){
  const t = (name || '').trim(); if (!t) return '?';
  const f = t.match(/[\p{L}\p{N}]/u); return f ? f[0].toUpperCase() : t[0];
}
function makeAvatar(h, small){
  const cls = 'habit-avatar' + (small ? ' sm' : '') + (h.icon ? ' has-icon' : '');
  const style = h.icon ? 'background:rgba(0,0,0,0.06)' : `background:${h.color}`;
  return el('div', { class: cls, style, 'aria-hidden': 'true' }, h.icon ? h.icon : avatarInitial(h.name));
}
/* Download helper: create URL, click, revoke 1s later. Delay is required —
   some browsers haven't finished reading the blob when click() returns. */
function downloadBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- milestones ---------- */
function fireConfetti(){
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.style.display = 'block';
  canvas.width = window.innerWidth; canvas.height = window.innerHeight;
  const colors = ['#FF3B30','#FF9500','#FFCC00','#34C759','#00C7BE','#007AFF','#5856D6','#AF52DE','#FF2D55'];
  const particles = [];
  for (let i = 0; i < 100; i++){
    particles.push({
      x: canvas.width/2, y: canvas.height/3,
      vx: (Math.random() - 0.5) * 20, vy: Math.random() * -20 - 5,
      size: Math.random() * 8 + 4, color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * 360, vr: (Math.random() - 0.5) * 20, life: 1
    });
  }
  let frames = 0;
  function tick(){
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of particles){
      p.vy += 0.8; p.vx *= 0.99; p.x += p.vx; p.y += p.vy;
      p.rot += p.vr; p.life -= 0.01; if (p.life <= 0) continue; alive++;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot * Math.PI / 180);
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
      ctx.fillRect(-p.size/2, -p.size/2, p.size, p.size * 0.6); ctx.restore();
    }
    frames++;
    if (alive > 0 && frames < 200) requestAnimationFrame(tick);
    else { canvas.style.display = 'none'; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }
  tick();
}
function checkMilestone(h, date){
  const s = computeStreaks(h, date);
  if (s.current === 7 || s.current === 30 || s.current === 100){
    fireConfetti();
    showToast(`🔥 ${s.current} Day Streak for ${h.name}!`);
  }
}

/* ---------- backup ---------- */
function autoBackup(){
  try {
    const data = { meta: state, data: {}, notes: {}, activities: {} };
    for (const k of Object.keys(localStorage)){
      if (k.startsWith(DATA_PREFIX)) data.data[k] = localStorage.getItem(k);
      if (k.startsWith(NOTE_PREFIX)) data.notes[k] = localStorage.getItem(k);
      if (k.startsWith(ACTIVITY_PREFIX)) data.activities[k] = localStorage.getItem(k);
    }
    const json = JSON.stringify(data);
    const slot1 = localStorage.getItem(AUTOBACKUP_1);
    // A successful slot-1 write is the safety boundary. Rotation is best-effort.
    // Never delete either existing snapshot to force a new write.
    localStorage.setItem(AUTOBACKUP_1, json);
    if (slot1) {
      try { localStorage.setItem(AUTOBACKUP_2, slot1); } catch (e) {}
    }
    try { localStorage.setItem(AUTOBACKUP_TIME, Date.now().toString()); } catch (e) {}
    return true;
  } catch (e) {
    console.warn('auto-backup failed', e);
    try { localStorage.setItem(BACKUP_FAILED_FLAG, '1'); } catch (e2) {}
    return false;
  }
}
function checkAutoBackup(){
  const last = parseInt(localStorage.getItem(AUTOBACKUP_TIME) || '0', 10);
  if (Date.now() - last > 86400000) autoBackup();
}

/* ---------- import sanitization ---------- */
function sanitizeHabit(h, i){
  if (!h || typeof h !== 'object') return null;
  const name = sanitizeName(h.name);
  if (!name) return null;
  const id = (typeof h.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(h.id))
    ? h.id
    : ('h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const sd = Array.isArray(h.specificDays)
    ? [...new Set(h.specificDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, 7)
    : [];
  return {
    id, name,
    category: sanitizeCategory(h.category),
    type: TYPE_LABELS[h.type] ? h.type : 'daily',
    color: sanitizeColor(h.color),
    icon: (typeof h.icon === 'string') ? h.icon.slice(0, 12) : '',
    order: Number.isFinite(h.order) ? h.order : i,
    ...sanitizeTrackingConfig(h),
    archived: !!h.archived,
    paused: !!h.paused,
    startDate: (typeof h.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(h.startDate))
      ? h.startDate : formatLocalDate(new Date()),
    customTarget: Number.isInteger(h.customTarget) ? Math.max(1, Math.min(7, h.customTarget)) : 4,
    specificDays: sd,
    timeOfDay: ['morning','afternoon','evening','anytime'].includes(h.timeOfDay) ? h.timeOfDay : 'anytime'
  };
}
function sanitizeImport(parsed){
  if (!parsed || typeof parsed !== 'object' || !parsed.meta || !Array.isArray(parsed.meta.habits)) return null;
  if (parsed.meta.habits.length > 100) throw new Error('Too many habits (max 100)');

  const validIds = new Set();
  const seen = new Set();
  const habits = [];
  for (let i = 0; i < parsed.meta.habits.length; i++){
    const h = sanitizeHabit(parsed.meta.habits[i], i);
    if (!h) continue;
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    validIds.add(h.id);
    habits.push(h);
  }

  const data = {};
  let dataCount = 0;
  if (parsed.data && typeof parsed.data === 'object'){
    for (const [k, v] of Object.entries(parsed.data)){
      if (dataCount >= 1000) break;
      const match = k.match(/^ht:d:([A-Za-z0-9_-]+):\d{4}-\d{2}$/);
      if (match && validIds.has(match[1]) && typeof v === 'string' && /^[0-9a-z]{1,10}$/i.test(v)){
        const num = parseInt(v, 36);
        if (Number.isFinite(num) && num <= 0xFFFFFFFF){ data[k] = v; dataCount++; }
      }
    }
  }
  const activities = {};
  let activityCount = 0;
  if (parsed.activities && typeof parsed.activities === 'object' && !Array.isArray(parsed.activities)){
    for (const [k, v] of Object.entries(parsed.activities)){
      if (activityCount >= 1000) throw new Error('Too many activity buckets (max 1000)');
      const match = k.match(/^ht:a:([A-Za-z0-9_-]{1,64}):(\d{4})-(\d{2})$/);
      if (!match || !validIds.has(match[1])) continue;
      const month = match[2] + '-' + match[3];
      const monthNumber = Number(match[3]);
      if (monthNumber < 1 || monthNumber > 12 || typeof v !== 'string') throw new Error('Invalid activity record bucket');
      const cleanBucket = activityStore.sanitizeBucketString(v, month);
      if (!cleanBucket) throw new Error('Activity history failed validation');
      activities[k] = cleanBucket;
      activityCount++;
    }
  }
  const notes = {};
  let noteCount = 0;
  if (parsed.notes && typeof parsed.notes === 'object'){
    for (const [k, v] of Object.entries(parsed.notes)){
      if (noteCount >= 1000) break;
      const match = k.match(/^ht:n:([A-Za-z0-9_-]+):\d{4}-\d{2}-\d{2}$/);
      if (match && validIds.has(match[1]) && typeof v === 'string'){
        notes[k] = v; noteCount++;
      }
    }
  }

  const themeSettings = sanitizeThemeSettings(parsed.meta.themePreset, parsed.meta.customTheme);
  return {
    meta: {
      version: APP_VERSION,
      habits,
      userName: sanitizeName(parsed.meta.userName),
      theme: ['system','light','dark'].includes(parsed.meta.theme) ? parsed.meta.theme : 'system',
      weekStart: [0,1].includes(parsed.meta.weekStart) ? parsed.meta.weekStart : 1,
      accentColor: migrateAccent(parsed.meta.accentColor),
      lastBackupAt: null,
      graceEnabled: !!parsed.meta.graceEnabled,
      graceUsed: sanitizeGraceUsed(parsed.meta.graceUsed),
      activityMigrationVersion: Number.isInteger(parsed.meta.activityMigrationVersion) && parsed.meta.activityMigrationVersion >= 1 ? 1 : 0,
      themePreset: themeSettings.themePreset,
      customTheme: themeSettings.customTheme
    },
    data, notes, activities
  };
}
function applyImport(clean){
  const snapshot = {};
  for (const k of Object.keys(localStorage)){
    if (k === META_KEY || k.startsWith(DATA_PREFIX) || k.startsWith(NOTE_PREFIX) || k.startsWith(ACTIVITY_PREFIX)){
      snapshot[k] = localStorage.getItem(k);
    }
  }
  try {
    for (const k of Object.keys(localStorage)){
      if (k === META_KEY || k.startsWith(DATA_PREFIX) || k.startsWith(NOTE_PREFIX) || k.startsWith(ACTIVITY_PREFIX)) localStorage.removeItem(k);
    }
    state = clean.meta;
    saveMeta();
    for (const [k, v] of Object.entries(clean.data)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(clean.notes)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(clean.activities || {})) localStorage.setItem(k, v);
    migrateActivityHistory();
    applyTheme(state.theme);
    applyAccent(state.accentColor);
    injectThemeStyle(state.themePreset || 'default');
    _monthCache = new Map();
    render();
    showToast('Restore complete ✓');
  } catch (err) {
    for (const k of Object.keys(localStorage)){
      if (k === META_KEY || k.startsWith(DATA_PREFIX) || k.startsWith(NOTE_PREFIX) || k.startsWith(ACTIVITY_PREFIX)) localStorage.removeItem(k);
    }
    for (const [k, v] of Object.entries(snapshot)) localStorage.setItem(k, v);
    loadMeta();
    render();
    alert('Import failed: ' + (err.message || 'storage error') + '. Your existing data was restored.');
  }
}

/* ---------- export / import ---------- */
function collectExportSnapshot(){
  const data = { app: 'habit-tracker', version: APP_VERSION, exportedAt: new Date().toISOString(), meta: state, data: {}, notes: {}, activities: {} };
  for (const k of Object.keys(localStorage)){
    if (k.startsWith(DATA_PREFIX)) data.data[k] = localStorage.getItem(k);
    if (k.startsWith(NOTE_PREFIX)) data.notes[k] = localStorage.getItem(k);
    if (k.startsWith(ACTIVITY_PREFIX)) data.activities[k] = localStorage.getItem(k);
  }
  return data;
}
function exportFilename(){
  return `habit-backup-${formatLocalDate(new Date())}.json`;
}
function markBackupSaved(){
  state.lastBackupAt = Date.now();
  saveMeta();
}
/* Saving a backup always downloads a file. Sharing is a separate, explicit action. */
function saveExportFile(json){
  const name = exportFilename();
  const blob = new Blob([json], { type: 'application/json' });
  downloadBlob(blob, name);
  markBackupSaved();
  return new File([blob], name, { type: 'application/json' });
}
async function shareExportFile(file){
  if (!file){
    showToast('Save the backup before sharing it');
    return;
  }
  if (!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }))){
    showToast('Sharing is not available in this browser');
    return;
  }
  try {
    await navigator.share({ files: [file], title: 'Habit Tracker Backup' });
  } catch (e) {
    if (e && e.name === 'AbortError') showToast('Share cancelled');
    else showToast('Could not open the share sheet');
  }
}
function openExportSheet(){
  autoBackup();
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content');
  c.innerHTML = '';
  let savedFile = null;

  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Export JSON'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  c.appendChild(el('div', { class: 'backup-center-intro' },
    'Saves a JSON file on this device. Nothing is shared unless you tap Share after the file is saved.'));

  const savePlain = el('button', { class: 'btn', type: 'button' }, 'Save JSON');
  savePlain.onclick = () => {
    savedFile = saveExportFile(JSON.stringify(collectExportSnapshot(), null, 2));
    shareBtn.disabled = false;
    showToast('Backup saved');
    render();
  };
  c.appendChild(savePlain);

  c.appendChild(el('label', { for: 'export-password', style: 'margin-top:16px' }, 'Password'));
  const passInput = el('input', {
    id: 'export-password', type: 'password', autocomplete: 'new-password',
    placeholder: 'Password for an encrypted backup'
  });
  c.appendChild(passInput);
  c.appendChild(el('label', { for: 'export-password-confirm' }, 'Confirm password'));
  const passConfirm = el('input', {
    id: 'export-password-confirm', type: 'password', autocomplete: 'new-password',
    placeholder: 'Repeat the password'
  });
  c.appendChild(passConfirm);

  const saveEncrypted = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px' }, 'Save encrypted JSON');
  saveEncrypted.onclick = async () => {
    const pass = passInput.value;
    if (!pass){ showToast('Enter a password'); return; }
    if (pass !== passConfirm.value){ showToast('Passwords do not match'); return; }
    saveEncrypted.disabled = true;
    try {
      const json = JSON.stringify(await encryptData(JSON.stringify(collectExportSnapshot()), pass), null, 2);
      savedFile = saveExportFile(json);
      shareBtn.disabled = false;
      showToast('Encrypted backup saved');
      render();
    } catch (e) {
      saveEncrypted.disabled = false;
      alert('Encryption failed.');
    }
  };
  c.appendChild(saveEncrypted);

  const shareBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px', disabled: 'disabled' }, 'Share saved file');
  shareBtn.onclick = () => shareExportFile(savedFile);
  c.appendChild(shareBtn);
  showModal();
}
function importData(){
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/json';
  input.addEventListener('change', async () => {
    const file = input.files[0]; if (!file) return;
    if (file.size > 2 * 1024 * 1024) { alert('File too large (max 2MB).'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        let parsed = JSON.parse(reader.result);
        if (parsed.encrypted){
          const pass = prompt('Encrypted backup. Enter password:');
          if (!pass) return;
          try { parsed = JSON.parse(await decryptData(parsed, pass)); }
          catch (e) { alert('Incorrect password or corrupt file.'); return; }
        }
        const clean = sanitizeImport(parsed);
        if (!clean) throw new Error('Invalid file format');
        if (!confirm('Replace all current data with the imported file?')) return;
        if (!autoBackup()) {
          alert('A safety backup could not be created. Import was cancelled to protect your current data.');
          return;
        }
        applyImport(clean);
      } catch (e) { alert('Import failed: ' + e.message); }
    };
    reader.readAsText(file);
  });
  input.click();
}

/* ---------- CSV ---------- */
function csvCell(v){
  let s = String(v == null ? '' : v);
  // Spreadsheet apps may ignore leading whitespace/control characters and
  // recognize fullwidth formula operators as formula prefixes.
  if (/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
function exportCSV(){
  let csv = 'Date,Habit,Status,Note,TimeOfDay\n';
  for (const h of state.habits){
    for (const k of Object.keys(localStorage)){
      const match = k.match(new RegExp('^ht:d:' + h.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':(\\d{4})-(\\d{2})
      if (match){
        const y = parseInt(match[1], 10), m = parseInt(match[2], 10) - 1;
        const mask = parseInt(localStorage.getItem(k), 36);
        if (!Number.isFinite(mask)) continue;
        for (let d = 1; d <= daysInMonth(y, m); d++){
          if (getBit(mask, d - 1) === 1){
            const ds = formatLocalDate(new Date(y, m, d));
            const note = localStorage.getItem(noteKey(h.id, ds)) || '';
            csv += [csvCell(ds), csvCell(h.name), csvCell('Done'), csvCell(note), csvCell(h.timeOfDay || 'anytime')].join(',') + '\n';
          }
        }
      }
    }
  }
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `habits-${formatLocalDate(new Date())}.csv`);
  showToast('CSV Exported ✓');
}

/* ---------- ICS ---------- */
function icsEscape(s){
  return String(s).replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
}
function icsFold(line){
  if (line.length <= 75) return line;
  let out = line.slice(0, 75);
  let rest = line.slice(75);
  while (rest.length > 0){
    out += '\r\n ' + rest.slice(0, 74);
    rest = rest.slice(74);
  }
  return out;
}
function rruleFor(h){
  const dayMap = { 0:'SU', 1:'MO', 2:'TU', 3:'WE', 4:'TH', 5:'FR', 6:'SA' };
  switch (h.type){
    case 'daily': return 'FREQ=DAILY';
    case 'weekdays': return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    case 'weekend': return 'FREQ=WEEKLY;BYDAY=SA,SU';
    case 'weekly': return 'FREQ=WEEKLY;BYDAY=MO';
    case 'biweekly': return 'FREQ=WEEKLY;BYDAY=MO,TH';
    case 'triweekly': return 'FREQ=WEEKLY;BYDAY=MO,WE,FR';
    case 'fortnightly': return 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO';
    case 'custom_week': {
      const spreads = {
        1:['MO'], 2:['MO','TH'], 3:['MO','WE','FR'],
        4:['MO','TU','TH','FR'], 5:['MO','TU','WE','TH','FR'],
        6:['MO','TU','WE','TH','FR','SA'], 7:['MO','TU','WE','TH','FR','SA','SU']
      };
      const days = spreads[Math.max(1, Math.min(7, h.customTarget || 1))] || spreads[1];
      return `FREQ=WEEKLY;BYDAY=${days.join(',')}`;
    }
    case 'specific_days': {
      if (!h.specificDays || h.specificDays.length === 0) return 'FREQ=DAILY';
      return `FREQ=WEEKLY;BYDAY=${h.specificDays.map(d => dayMap[d]).join(',')}`;
    }
    default: return 'FREQ=DAILY';
  }
}
function exportICS(h){
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const startDate = h.startDate ? h.startDate.replace(/-/g, '') : formatLocalDate(now).replace(/-/g, '');
  const nextDay = new Date();
  nextDay.setDate(nextDay.getDate() + 1);
  const endDate = formatLocalDate(nextDay).replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Habit Tracker//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${h.id}@habit-tracker`,
    `DTSTAMP:${stamp}Z`,
    `DTSTART;VALUE=DATE:${startDate}`,
    `DTEND;VALUE=DATE:${endDate}`,
    icsFold(`SUMMARY:${icsEscape(h.name)}`),
    `RRULE:${rruleFor(h)}`,
    icsFold(`DESCRIPTION:${icsEscape('From Habit Tracker')}`),
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  const ics = lines.join('\r\n');
  const file = new File([new Blob([ics], { type: 'text/calendar' })], `${h.name.replace(/\s+/g, '_')}.ics`, { type: 'text/calendar' });
  if (navigator.share) navigator.share({ files: [file], title: 'Add Reminder' }).catch(() => {});
  else downloadBlob(file, file.name);
}

/* ---------- streak card with preview modal ---------- */
function openStreakCardModal(h){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Share Streak'),
    el('div', { class: 'sheet-btn primary', style: 'opacity:0;pointer-events:none' }, 'Share')));

  let currentTheme = 'gradient';
  let preparedFile = null;
  const today = todayDate();

  const previewWrap = el('div', { class: 'preview-wrap' });
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1080;
  canvas.style.maxWidth = '100%';
  canvas.style.height = 'auto';
  canvas.style.borderRadius = '8px';
  previewWrap.appendChild(canvas);
  c.appendChild(previewWrap);

  const streaks = computeStreaks(h, today);
  let doneCnt = 0, schedCnt = 0;
  for (let i = 0; i < 30; i++){
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    if (isScheduledOn(h, d)){
      schedCnt++;
      if (getBit(loadMonth(h.id, d.getFullYear(), d.getMonth()), d.getDate() - 1) === 1) doneCnt++;
    }
  }
  const pct30 = schedCnt > 0 ? Math.round(doneCnt / schedCnt * 100) : 0;

  function drawCard(theme){
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(2, 2);
    if (theme === 'gradient'){
      const grad = ctx.createLinearGradient(0, 0, 540, 540);
      grad.addColorStop(0, '#4F8CFF');
      grad.addColorStop(1, '#EC4899');
      ctx.fillStyle = grad;
    } else if (theme === 'dark'){
      ctx.fillStyle = '#1C1C1E';
    } else {
      ctx.fillStyle = '#FFFFFF';
    }
    ctx.fillRect(0, 0, 540, 540);
    const textColor = theme === 'light' ? '#000000' : '#FFFFFF';
    const accentColor = h.color;

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px -apple-system, sans-serif';
    ctx.fillText(h.name.slice(0, 20), 270, 55);

    ctx.font = 'bold 68px -apple-system, sans-serif';
    ctx.fillText(`🔥 ${streaks.current}`, 270, 130);
    ctx.font = '16px -apple-system, sans-serif';
    ctx.globalAlpha = 0.85;
    let subtitle = 'day streak';
    if (streaks.best > streaks.current) subtitle = `current · best ${streaks.best}`;
    ctx.fillText(subtitle, 270, 158);
    ctx.globalAlpha = 1;

    const gridX = 105, gridY = 195, cellSize = 30, gap = 6;
    for (let i = 0; i < 30; i++){
      const daysAgo = 29 - i;
      const d = new Date(today);
      d.setDate(d.getDate() - daysAgo);
      const row = Math.floor(i / 6);
      const col = i % 6;
      const x = gridX + col * (cellSize + gap);
      const y = gridY + row * (cellSize + gap);
      const done = getBit(loadMonth(h.id, d.getFullYear(), d.getMonth()), d.getDate() - 1) === 1;
      const scheduled = isScheduledOn(h, d);
      if (done && scheduled){
        ctx.fillStyle = accentColor;
      } else if (!scheduled){
        ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      } else {
        ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)';
      }
      const r = 6;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + cellSize - r, y);
      ctx.quadraticCurveTo(x + cellSize, y, x + cellSize, y + r);
      ctx.lineTo(x + cellSize, y + cellSize - r);
      ctx.quadraticCurveTo(x + cellSize, y + cellSize, x + cellSize - r, y + cellSize);
      ctx.lineTo(x + r, y + cellSize);
      ctx.quadraticCurveTo(x, y + cellSize, x, y + cellSize - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.fill();
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px -apple-system, sans-serif';
    ctx.fillText(`${pct30}%`, 270, 425);
    ctx.font = '13px -apple-system, sans-serif';
    ctx.globalAlpha = 0.85;
    ctx.fillText(`last 30 days · ${doneCnt}/${schedCnt} scheduled`, 270, 448);
    ctx.globalAlpha = 0.6;
    ctx.font = '11px -apple-system, sans-serif';
    ctx.fillText('Tracked with Habit Tracker', 270, 515);
    ctx.globalAlpha = 1;
  }

  function prepareFile(){
    return new Promise(resolve => {
      canvas.toBlob(blob => {
        preparedFile = new File([blob], 'streak.png', { type: 'image/png' });
        resolve();
      }, 'image/png');
    });
  }

  const themeRow = el('div', { class: 'theme-options' });
  const themeOpts = [
    { id: 'gradient', label: 'Gradient', bg: 'linear-gradient(135deg, #4F8CFF, #EC4899)' },
    { id: 'dark', label: 'Dark', bg: '#1C1C1E' },
    { id: 'light', label: 'Light', bg: '#FFFFFF' }
  ];
  const themeBtns = [];
  for (const opt of themeOpts){
    const b = el('button', {
      type: 'button',
      class: 'theme-opt' + (currentTheme === opt.id ? ' sel' : ''),
      style: `background:${opt.bg}`,
      'aria-label': opt.label
    });
    b._theme = opt.id;
    b.onclick = async () => {
      currentTheme = opt.id;
      themeBtns.forEach(btn => btn.classList.toggle('sel', btn._theme === opt.id));
      drawCard(currentTheme);
      await prepareFile();
    };
    themeBtns.push(b);
    themeRow.appendChild(b);
  }
  c.appendChild(themeRow);

  const shareBtn = el('button', { class: 'btn', type: 'button', style: 'margin-top:16px' }, 'Share');
  shareBtn.onclick = async () => {
    if (!preparedFile) return;
    if (navigator.canShare && navigator.canShare({ files: [preparedFile] })){
      try {
        await navigator.share({ files: [preparedFile], title: `${h.name} streak` });
      } catch (e) {}
    } else {
      downloadBlob(preparedFile, 'streak.png');
    }
  };
  c.appendChild(shareBtn);

  drawCard(currentTheme);
  prepareFile();
  showModal();
}
/* ---------- main render dispatcher ---------- */
function render(){
  _monthCache = new Map();
  _lastDayKey = dayKey(todayDate());
  const view = document.getElementById('view');
  view.innerHTML = '';
  if (currentView === 'today') renderToday(view);
  else if (currentView === 'stats') renderStats(view);
  else renderSettings(view);
  document.getElementById('viewTitle').textContent =
    currentView === 'today' ? 'Today' : currentView === 'stats' ? 'Stats' : 'Settings';
  document.querySelectorAll('#tabs .tab').forEach(t => {
    const active = t.dataset.view === currentView;
    t.classList.toggle('active', active);
    if (active) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
  document.getElementById('btnAdd').style.display = currentView === 'today' ? '' : 'none';
  if (localStorage.getItem(BACKUP_FAILED_FLAG)){
    localStorage.removeItem(BACKUP_FAILED_FLAG);
    setTimeout(() => showToast('⚠️ Auto-backup storage full — export to file', 'Export', openExportSheet), 600);
  }
}

function filterTodayHabits(habits, query = '', category = 'all'){
  const term = String(query || '').trim().toLowerCase();
  const selectedCategory = category === 'all' ? 'all' : sanitizeCategory(category);
  return habits.filter(h => {
    const habitCategory = sanitizeCategory(h.category);
    if (selectedCategory !== 'all' && habitCategory !== selectedCategory) return false;
    if (!term) return true;
    return String(h.name || '').toLowerCase().includes(term) ||
      habitCategory.toLowerCase().includes(term);
  });
}

function rerenderTodayFilters(focusId, cursorPosition){
  render();
  const control = document.getElementById(focusId);
  if (!control) return;
  control.focus();
  if (focusId === 'today-habit-search' && Number.isInteger(cursorPosition) && control.setSelectionRange){
    try { control.setSelectionRange(cursorPosition, cursorPosition); } catch (e) {}
  }
}

/* ---------- today ---------- */
function renderToday(view){
  const today = todayDate();
  const y = today.getFullYear(), m = today.getMonth();
  const active = state.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order);
  const archived = state.habits.filter(h => h.archived).sort((a, b) => a.order - b.order);
  const filteredActive = filterTodayHabits(active, todaySearchQuery, todayCategoryFilter);
  const filteredArchived = filterTodayHabits(archived, todaySearchQuery, todayCategoryFilter);

  if (active.length > 0 && (!state.lastBackupAt || (Date.now() - state.lastBackupAt > 7 * 86400000))){
    const banner = el('div', { class: 'backup-banner', role: 'button', tabindex: '0' },
      el('span', {}, '⚠️ Backup overdue'), el('span', {}, 'Tap to export'));
    banner.onclick = openExportSheet;
    banner.onkeydown = onKeyActivate(openExportSheet);
    view.appendChild(banner);
  }

  if (!active.length && !archived.length){
    view.appendChild(renderHero());
    view.appendChild(el('div', { class: 'empty' }, 'Start your first habit:'));
    const grid = el('div', { class: 'template-grid' });
    for (const t of STARTER_TEMPLATES){
      const btn = el('button', { class: 'template-btn', type: 'button' },
        el('span', {}, t.icon), el('span', {}, t.name));
      btn.onclick = () => {
        const h = { ...t, id: newId(), order: state.habits.length, startDate: formatLocalDate(new Date()), customTarget: 4, specificDays: [1,2,3,4,5], timeOfDay: 'anytime' };
        state.habits.push(h); saveMeta(); render(); fireConfetti();
      };
      grid.appendChild(btn);
    }
    view.appendChild(grid);
    return;
  }

  const schedToday = filteredActive.filter(h => isScheduledOn(h, today));
  const doneToday = schedToday.filter(h => getBit(loadMonth(h.id, y, m), today.getDate() - 1) === 1);

  view.appendChild(renderHero());

  const ring = renderTodayRing(active, today);
  ring.id = 'today-ring';
  view.appendChild(ring);

  const filterPanel = el('section', { class:'habit-filter-panel', 'aria-label':'Find habits' });
  const search = el('input', {
    id:'today-habit-search',
    type:'search',
    placeholder:'Search habits or categories',
    'aria-label':'Search habits by name or category',
    autocomplete:'off'
  });
  search.value = todaySearchQuery;
  search.addEventListener('input', () => {
    const cursor = search.selectionStart;
    todaySearchQuery = search.value;
    rerenderTodayFilters('today-habit-search', cursor);
  });
  const searchWrap = el('div', { class:'habit-filter-search' },
    el('label', { class:'sr-only', for:'today-habit-search' }, 'Search habits'),
    search);

  const categories = Array.from(new Set(state.habits.map(h => sanitizeCategory(h.category)))).sort();
  const categorySelect = el('select', {
    id:'today-habit-category',
    'aria-label':'Filter habits by category'
  });
  categorySelect.appendChild(el('option', { value:'all' }, 'All categories'));
  for (const category of categories){
    categorySelect.appendChild(el('option', { value:category }, category));
  }
  categorySelect.value = todayCategoryFilter;
  categorySelect.addEventListener('change', () => {
    todayCategoryFilter = categorySelect.value;
    rerenderTodayFilters('today-habit-category');
  });
  const categoryWrap = el('div', { class:'habit-filter-category' }, categorySelect);
  filterPanel.appendChild(searchWrap);
  filterPanel.appendChild(categoryWrap);

  const filtersActive = !!todaySearchQuery.trim() || todayCategoryFilter !== 'all';
  if (filtersActive){
    const clear = el('button', { class:'habit-filter-clear', type:'button' }, 'Clear filters');
    clear.onclick = () => {
      todaySearchQuery = '';
      todayCategoryFilter = 'all';
      rerenderTodayFilters('today-habit-search', 0);
    };
    filterPanel.appendChild(clear);
  }
  view.appendChild(filterPanel);

  if (filtersActive){
    const archivedSuffix = filteredArchived.length
      ? ' · ' + filteredArchived.length + ' archived match' + (filteredArchived.length === 1 ? '' : 'es')
      : '';
    view.appendChild(el('div', { class:'habit-filter-summary', role:'status', 'aria-live':'polite' },
      filteredActive.length + ' of ' + active.length + ' active habit' + (active.length === 1 ? '' : 's') + ' match' + archivedSuffix));
    if (!filteredActive.length && !filteredArchived.length){
      view.appendChild(el('div', { class:'habit-filter-empty' }, 'No habits match your search and category filter.'));
    } else if (filteredActive.length && !schedToday.length){
      view.appendChild(el('div', { class:'habit-filter-empty' }, 'No matching active habits are scheduled for today.'));
    }
  }

  const backfillSlot = el('div', { id: 'backfill-slot' });
  view.appendChild(backfillSlot);
  syncBackfillBtn(active, today);

  const current = currentTimeSlot();
  const pendingBySlot = { morning:[], afternoon:[], evening:[], anytime:[] };
  for (const h of schedToday){
    if (doneToday.includes(h)) continue;
    const slot = h.timeOfDay || 'anytime';
    pendingBySlot[slot].push(h);
  }

  const visibleSlots = [current, 'anytime'];
  const hiddenSlots = SLOT_ORDER.filter(s => !visibleSlots.includes(s) && pendingBySlot[s].length > 0);
  const totalHidden = hiddenSlots.reduce((n, s) => n + pendingBySlot[s].length, 0);

  for (const slot of visibleSlots){
    const habitsInSlot = pendingBySlot[slot];
    if (!habitsInSlot.length) continue;
    view.appendChild(el('div', { class: 'section-header' }, SLOT_LABELS[slot]));
    const grouped = el('div', { class: 'grouped' });
    for (const h of habitsInSlot) grouped.appendChild(renderHabitRow(h, today, y, m));
    view.appendChild(grouped);
  }

  if (totalHidden > 0){
    view.appendChild(el('button', {
      class: 'expander', type: 'button',
      onclick: () => { _moreExpanded = !_moreExpanded; render(); }
    }, _moreExpanded ? `▴ Hide ${totalHidden} more` : `▾ ${totalHidden} more today`));
    if (_moreExpanded){
      for (const slot of hiddenSlots){
        view.appendChild(el('div', { class: 'section-header' }, SLOT_LABELS[slot]));
        const grouped = el('div', { class: 'grouped' });
        for (const h of pendingBySlot[slot]) grouped.appendChild(renderHabitRow(h, today, y, m));
        view.appendChild(grouped);
      }
    }
  }

  if (doneToday.length > 0){
    view.appendChild(el('button', {
      class: 'expander', type: 'button', id: 'done-count-btn',
      onclick: () => { _doneExpanded = !_doneExpanded; render(); }
    }, (_doneExpanded ? '▴' : '▸') + ` Done today (${doneToday.length})`));
    if (_doneExpanded){
      const g = el('div', { class: 'grouped' });
      for (const h of doneToday) g.appendChild(renderHabitRow(h, today, y, m));
      view.appendChild(g);
    }
  }

  if (filteredArchived.length){
    if (!showArchived){
      const b = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:18px' }, `Show archived (${filteredArchived.length})`);
      b.onclick = () => { showArchived = true; render(); };
      view.appendChild(b);
    } else {
      view.appendChild(el('div', { class: 'section-header' }, 'Archived'));
      const g = el('div', { class: 'grouped' });
      for (const h of filteredArchived) g.appendChild(renderHabitRow(h, today, y, m));
      view.appendChild(g);
      const b = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:14px' }, 'Hide archived');
      b.onclick = () => { showArchived = false; render(); };
      view.appendChild(b);
    }
  }
}

/* No params — the previous signature (doneCount, totalCount, isEmpty) was
   vestigial. Layout B keeps the hero as greeting + date + quote only, no
   status pill; the ring below shows X of Y. */
function renderHero(){
  const h = new Date().getHours();
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const name = state.userName ? ', ' + state.userName : '';
  return el('div', { class: 'hero' },
    el('div', { class: 'hero-greeting' }, `${g}${name} ☀️`),
    el('div', { class: 'hero-date' }, new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })),
    el('div', { class: 'hero-quote' }, `“${QUOTES[Math.floor(Date.now() / 86400000) % QUOTES.length]}”`)
  );
}

function renderTodayRing(active, today){
  const y = today.getFullYear(), m = today.getMonth();
  const sched = active.filter(h => isScheduledOn(h, today));
  const done = sched.filter(h => getBit(loadMonth(h.id, y, m), today.getDate() - 1) === 1);
  const total = sched.length;
  const completed = done.length;
  const pct = total > 0 ? completed / total : 0;
  const r = 42, circ = 2 * Math.PI * r, offset = circ * (1 - pct);

  const card = el('div', { class: 'ring-card' });
  const wrap = el('div', { class: 'ring-wrap' });
  const ringSvg = svgNode('svg', { class:'ring-svg', viewBox:'0 0 100 100' });
  const defs = svgNode('defs');
  const gradient = svgNode('linearGradient', { id:'rgToday', x1:'0', y1:'0', x2:'1', y2:'1' });
  gradient.appendChild(svgNode('stop', { offset:'0%', 'stop-color':'#4F8CFF' }));
  gradient.appendChild(svgNode('stop', { offset:'100%', 'stop-color':'#EC4899' }));
  defs.appendChild(gradient);
  ringSvg.appendChild(defs);
  ringSvg.appendChild(svgNode('circle', { class:'ring-track', cx:'50', cy:'50', r }));
  ringSvg.appendChild(svgNode('circle', {
    class:'ring-progress', cx:'50', cy:'50', r,
    stroke:'url(#rgToday)', 'stroke-dasharray':circ, 'stroke-dashoffset':offset
  }));
  wrap.appendChild(ringSvg);
  wrap.appendChild(el('div', { class:'ring-center' },
    el('div', { class:'ring-pct' }, `${Math.round(pct * 100)}%`)
  ));
  card.appendChild(wrap);
  const text = el('div', { class: 'ring-text' },
    el('div', { class: 'ring-title' }, 'Today'),
    el('div', { class: 'ring-detail' }, total === 0 ? 'Rest day' : `${completed} of ${total} completed`)
  );
  card.appendChild(text);
  return card;
}

function renderHabitRow(h, today, y, m){
  const mask = loadMonth(h.id, y, m);
  const done = getBit(mask, today.getDate() - 1) === 1;
  const sched = isScheduledOn(h, today) && !h.archived;
  const c = completedInMonth(h, y, m);
  const e = expectedForMonth(h, y, m, today);
  const pct = pctFor(c, e);

  const row = el('div', { class: 'grouped-row' });
  row.dataset.habitId = h.id;
  // The habit opener and completion toggle are sibling buttons, never nested
  // interactive controls. Its name is derived from the visible row content.
  const openButton = el('button', { class: 'habit-open', type: 'button' },
    makeAvatar(h, false),
    el('div', { class: 'habit-main' },
      el('div', { class: 'habit-name' }, h.name),
      el('div', { class: 'habit-meta habit-row-meta' },
        el('span', { class: 'habit-category' }, sanitizeCategory(h.category)),
        el('span', {}, (pct != null ? `${c}/${e} · ` : '') + TYPE_LABELS[h.type]))
    )
  );
  openButton.onclick = (event) => {
    if (swiped) {
      event.preventDefault();
      event.stopPropagation();
      swiped = false;
      return;
    }
    openCalendar(h.id);
  };
  if (h.paused) openButton.appendChild(el('span', { class: 'pill amber' }, 'paused'));

  if (pct != null && statusFor(c, e) !== 'neutral'){
    openButton.appendChild(el('span', { class: 'pill ' + statusFor(c, e) }, pct + '%'));
  }
  row.appendChild(openButton);

  const toggle = el('button', {
    class: 'check' + (done ? ' on' : ''), type: 'button',
    style: done ? `background:${h.color};border-color:${h.color}` : `border-color:${h.color}`,
    disabled: !sched,
    'aria-label': done ? `Mark ${h.name} not done` : `Mark ${h.name} done`,
    'aria-pressed': done ? 'true' : 'false'
  });
  if (done) toggle.appendChild(checkmarkSvg());
  toggle.onclick = (ev) => { ev.stopPropagation(); toggleDay(h.id, today); };
  row.appendChild(toggle);

  let startX = 0, curX = 0, swiped = false;
  row.addEventListener('touchstart', e => { startX = e.touches[0].clientX; curX = 0; swiped = false; row.classList.add('swiping'); }, { passive: true });
  row.addEventListener('touchmove', e => {
    curX = e.touches[0].clientX - startX;
    if (Math.abs(curX) > 10){
      swiped = true;
      row.style.transform = `translateX(${Math.max(-80, Math.min(80, curX))}px)`;
      if (curX > 40) row.classList.add('swipe-done');
      if (curX < -40) row.classList.add('swipe-skip');
    }
  }, { passive: true });
  row.addEventListener('touchend', (e) => {
    row.classList.remove('swiping');
    if (Math.abs(curX) > 10) e.preventDefault();
    if (curX > 50 && !done) toggleDay(h.id, today);
    else if (curX < -50 && done) toggleDay(h.id, today);
    row.style.transform = '';
    row.classList.remove('swipe-done', 'swipe-skip');
    curX = 0;
    if (swiped) setTimeout(() => { swiped = false; }, 50);
  });
  return row;
}

function makeBackfillBtn(active, yest){
  const btn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:12px; padding:10px; font-size:14px' }, '↺ Log yesterday');
  btn.onclick = () => openQuickBackfill(active, yest);
  return btn;
}

function syncBackfillBtn(active, today){
  const y = today.getFullYear(), m = today.getMonth();
  const sched = active.filter(x => isScheduledOn(x, today));
  const done = sched.filter(x => getBit(loadMonth(x.id, y, m), today.getDate() - 1) === 1);
  const yest = new Date(today); yest.setDate(yest.getDate() - 1);
  const schedYest = active.filter(x => isScheduledOn(x, yest));
  const shouldShow = sched.length > 0 && done.length === sched.length && schedYest.length > 0;

  const slot = document.getElementById('backfill-slot');
  if (!slot) return;
  let btn = slot.querySelector('#backfill-btn');
  if (shouldShow && !btn){
    btn = makeBackfillBtn(active, yest);
    btn.id = 'backfill-btn';
    slot.appendChild(btn);
  } else if (!shouldShow && btn){
    btn.remove();
  }
}

function toggleDay(habitId, date){
  const h = state.habits.find(x => x.id === habitId);
  if (!h || h.archived || h.paused || !isScheduledOn(h, date)) return;
  const y = date.getFullYear(), m = date.getMonth(), idx = date.getDate() - 1;
  const mask = loadMonth(h.id, y, m);
  const wasDone = getBit(mask, idx) === 1;
  saveMonth(h.id, y, m, setBit(mask, idx, wasDone ? 0 : 1));
  syncActivityCompletion(h, date, !wasDone);
  haptic(12);

  const undo = () => { saveMonth(h.id, y, m, mask); syncActivityCompletion(h, date, wasDone); render(); };

  if (!wasDone){
    checkMilestone(h, date);
    const scheduled = state.habits.filter(x => !x.archived && isScheduledOn(x, date));
    const allDone = scheduled.length > 0 && scheduled.every(x => getBit(loadMonth(x.id, y, m), idx) === 1);
    if (allDone){
      fireConfetti();
      showToast('🎉 All done for today!', 'Undo', undo);
    } else {
      showToast(`✓ ${h.name}`, 'Undo', undo);
    }
  } else {
    showToast(`Unmarked ${h.name}`, 'Undo', undo);
  }

  /* Unconditional full render — the targeted-update path was removed because it
     could leave empty section headers, stale "Done today" counts, and
     mid-swipe click leaks. Perf cost is ~10–20 ms at 50 habits; acceptable. */
  render();
}

function openQuickBackfill(active, yest){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  const y = yest.getFullYear(), m = yest.getMonth(), idx = yest.getDate() - 1;
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: () => { hideModal(); render(); } }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Log Yesterday'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => { hideModal(); render(); } }, 'Done')
  ));
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  active.filter(h => isScheduledOn(h, yest)).forEach(h => {
    const done = getBit(loadMonth(h.id, y, m), idx) === 1;
    const row = el('div', { class: 'grouped-row' }, makeAvatar(h, true),
      el('div', { class: 'habit-main' }, el('div', { class: 'habit-name' }, h.name)));
    const check = el('button', { class: 'check' + (done ? ' on' : ''), type: 'button',
      style: done ? `background:${h.color};border-color:${h.color}` : `border-color:${h.color}` });
    if (done) check.appendChild(checkmarkSvg());
    /* Inline toggle — flip the checkbox in place instead of re-opening the
       modal, which previously re-attached listeners on every tap. */
    check.onclick = () => {
      const mask = loadMonth(h.id, y, m);
      const isDone = getBit(mask, idx) === 1;
      saveMonth(h.id, y, m, setBit(mask, idx, isDone ? 0 : 1));
      syncActivityCompletion(h, yest, !isDone);
      haptic(8);
      check.classList.toggle('on', !isDone);
      check.style.background = !isDone ? h.color : '';
      check.style.borderColor = h.color;
      check.replaceChildren();
      if (!isDone) check.appendChild(checkmarkSvg());
    };
    row.appendChild(check); g.appendChild(row);
  });
  c.appendChild(g);
  showModal();
}

/* ---------- insights ---------- */
function computeBestDayOfWeek(active, today){
  const dayStats = Array(7).fill(null).map(() => ({ scheduled: 0, done: 0 }));
  const start = new Date(today); start.setDate(start.getDate() - 90);
  const d = new Date(start);
  while (d <= today){
    const wd = d.getDay();
    const y = d.getFullYear(), m = d.getMonth(), idx = d.getDate() - 1;
    for (const h of active){
      if (isScheduledOn(h, d)){
        dayStats[wd].scheduled++;
        if (getBit(loadMonth(h.id, y, m), idx) === 1) dayStats[wd].done++;
      }
    }
    d.setDate(d.getDate() + 1);
  }
  let best = -1, bestRate = 0;
  for (let i = 0; i < 7; i++){
    if (dayStats[i].scheduled < 8) continue;
    const rate = dayStats[i].done / dayStats[i].scheduled;
    if (rate > bestRate){ bestRate = rate; best = i; }
  }
  if (best === -1) return null;
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  return { day: days[best], rate: Math.round(bestRate * 100) };
}

function computeMostConsistent(active, today){
  if (active.length < 2) return null;
  const start = new Date(today); start.setDate(start.getDate() - 90);
  let best = null;
  for (const h of active){
    const c = countDoneInRange(h, start, today);
    let s = 0;
    const d = new Date(start);
    while (d <= today){
      if (isScheduledOn(h, d)) s++;
      d.setDate(d.getDate() + 1);
    }
    if (s < 8) continue;
    const rate = c / s;
    if (!best || rate > best.rate) best = { habit: h, rate, c, s };
  }
  if (!best) return null;
  return { name: best.habit.name, pct: Math.round(best.rate * 100), c: best.c, s: best.s };
}

function renderInsights(view, active, today){
  const daysOfHistory = active.length ? Math.max(...active.map(h => {
    const hd = new Date(h.startDate + 'T00:00:00');
    return Math.floor((today - hd) / 86400000);
  })) : 0;
  if (daysOfHistory < 14) return;
  const bestDay = computeBestDayOfWeek(active, today);
  const mostCons = computeMostConsistent(active, today);
  if (!bestDay && !mostCons) return;
  const wrap = el('div', { class: 'insights' });
  if (bestDay){
    wrap.appendChild(el('div', { class: 'insight-card' },
      el('div', { class: 'insight-label' }, 'Best day'),
      el('div', { class: 'insight-value' }, bestDay.day),
      el('div', { class: 'insight-detail' }, `${bestDay.rate}% completion`)));
  }
  if (mostCons){
    wrap.appendChild(el('div', { class: 'insight-card' },
      el('div', { class: 'insight-label' }, 'Most consistent'),
      el('div', { class: 'insight-value' }, mostCons.name),
      el('div', { class: 'insight-detail' }, `${mostCons.pct}% · ${mostCons.c}/${mostCons.s}`)));
  }
  view.appendChild(wrap);
}

/* ---------- yearly consistency analytics ---------- */
function computeYearActivity(active, year, today){
  const days = [];
  const total = daysInMonth(year, 0) + Array.from({ length: 11 }, (_, i) => daysInMonth(year, i + 1)).reduce((sum, n) => sum + n, 0);
  let totalScheduled = 0, totalDone = 0, activeDays = 0;
  for (let index = 0; index < total; index++){
    const date = new Date(year, 0, index + 1);
    const future = date > today;
    let scheduled = 0, done = 0;
    if (!future){
      for (const h of active){
        if (!isScheduledOn(h, date)) continue;
        scheduled++;
        if (getBit(loadMonth(h.id, year, date.getMonth()), date.getDate() - 1) === 1) done++;
      }
    }
    const rate = scheduled ? done / scheduled : 0;
    const level = rate >= 1 && scheduled ? 4 : rate >= 0.75 ? 3 : rate >= 0.5 ? 2 : rate > 0 ? 1 : 0;
    if (scheduled){ totalScheduled += scheduled; totalDone += done; }
    if (done > 0) activeDays++;
    days.push({ date, scheduled, done, rate, level, future });
  }
  return {
    year, days, totalScheduled, totalDone, activeDays,
    completionRate: totalScheduled ? Math.round(totalDone / totalScheduled * 100) : 0
  };
}

function renderYearHeatmap(view, active, today){
  const year = today.getFullYear() + yearHeatmapOffset;
  const activity = computeYearActivity(active, year, today);
  const card = el('section', { class: 'year-card', 'aria-label': 'Yearly consistency overview' });
  const header = el('div', { class: 'year-card-header' });
  const title = el('div', { class: 'year-card-title' },
    el('strong', {}, String(year)),
    el('span', {}, 'Year in review'));
  const controls = el('div', { class: 'year-nav' });
  const prev = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Previous year' }, '‹');
  prev.onclick = () => { yearHeatmapOffset--; render(); };
  const next = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Next year' }, '›');
  next.disabled = year >= today.getFullYear();
  next.onclick = () => { if (year < today.getFullYear()){ yearHeatmapOffset++; render(); } };
  controls.appendChild(prev); controls.appendChild(next);
  header.appendChild(title); header.appendChild(controls); card.appendChild(header);

  const metrics = el('div', { class: 'year-metrics' },
    el('div', { class: 'year-metric' },
      el('strong', {}, String(activity.completionRate) + '%'),
      el('span', {}, 'Completion rate')),
    el('div', { class: 'year-metric' },
      el('strong', {}, activity.totalDone + '/' + activity.totalScheduled),
      el('span', {}, 'Habits completed')),
    el('div', { class: 'year-metric' },
      el('strong', {}, String(activity.activeDays)),
      el('span', {}, 'Active days')));
  card.appendChild(metrics);

  const layout = el('div', { class: 'year-grid-scroll', role: 'group', 'aria-label': year + ' daily completion heatmap', tabindex: '0' });
  const gridLayout = el('div', { class: 'year-grid-layout' });
  const labels = el('div', { class: 'year-weekday-labels', 'aria-hidden': 'true' });
  const weekdayNames = state.weekStart === 1 ? ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'] : ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  [1,3,5].forEach(i => labels.appendChild(el('span', {}, weekdayNames[i])));
  const grid = el('div', { class: 'year-grid' });
  const firstOffset = (new Date(year, 0, 1).getDay() - state.weekStart + 7) % 7;
  for (let i = 0; i < firstOffset; i++) grid.appendChild(el('span', { class: 'year-day empty', 'aria-hidden': 'true' }));
  for (const day of activity.days){
    const dateLabel = day.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const detail = day.future ? 'Not yet reached' : day.done + ' of ' + day.scheduled + ' scheduled habits completed';
    grid.appendChild(el('span', {
      class: 'year-day' + (day.future ? ' future' : ''),
      role: 'img',
      'data-level': String(day.level),
      title: dateLabel + ': ' + detail,
      'aria-label': dateLabel + ': ' + detail
    }));
  }
  gridLayout.appendChild(labels); gridLayout.appendChild(grid); layout.appendChild(gridLayout); card.appendChild(layout);
  const legend = el('div', { class: 'year-legend', 'aria-label': 'Completion legend' },
    el('span', {}, 'Less'),
    ...[0,1,2,3,4].map(level => el('span', { class: 'year-day-legend', 'data-level': String(level), 'aria-hidden': 'true' })),
    el('span', {}, 'More'));
  card.appendChild(legend);
  view.appendChild(card);
}

/* ---------- weekly review ---------- */
function computeWeekReview(active, weekStart, today){
  const start = new Date(weekStart);
  start.setHours(0,0,0,0);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const cutoff = today < end ? new Date(today) : end;
  cutoff.setHours(0,0,0,0);
  let totalExpected = 0, totalCompleted = 0;
  const dayKeys = new Set();
  const habits = [];

  for (const h of active){
    const perDaySchedule = ['daily','weekdays','weekend','specific_days'].includes(h.type);
    let expected = 0;
    if (perDaySchedule){
      const cursor = new Date(start);
      while (cursor <= cutoff){
        if (isScheduledOn(h, cursor)) expected++;
        cursor.setDate(cursor.getDate() + 1);
      }
    } else {
      const habitStart = new Date(h.startDate + 'T00:00:00');
      expected = !h.paused && habitStart <= cutoff ? expectedForWeek(h, start) : 0;
    }
    const rawCompleted = countDoneInRange(h, start, cutoff);
    const completed = expected > 0 ? Math.min(expected, rawCompleted) : 0;
    totalExpected += expected;
    totalCompleted += completed;

    if (expected > 0){
      const cursor = new Date(start);
      while (cursor <= cutoff){
        if (isScheduledOn(h, cursor) && getBit(loadMonth(h.id, cursor.getFullYear(), cursor.getMonth()), cursor.getDate() - 1) === 1){
          dayKeys.add(formatLocalDate(cursor));
        }
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    habits.push({
      id:h.id,
      name:h.name,
      category:sanitizeCategory(h.category),
      expected,
      completed,
      completionRate:expected ? Math.round(completed / expected * 100) : null,
      paused:!!h.paused
    });
  }

  const isCurrentWeek = start.getTime() === getWeekStart(today).getTime();
  return {
    start,
    end,
    cutoff,
    isCurrentWeek,
    totalExpected,
    totalCompleted,
    completionRate:totalExpected ? Math.round(totalCompleted / totalExpected * 100) : 0,
    activeDays:dayKeys.size,
    habits
  };
}

function renderWeeklyReview(view, active, today){
  const weekStart = getWeekStart(today);
  weekStart.setDate(weekStart.getDate() + weekReviewOffset * 7);
  const review = computeWeekReview(active, weekStart, today);
  const label = review.isCurrentWeek
    ? 'Week to date'
    : review.start.toLocaleDateString(undefined, { month:'short', day:'numeric' }) +
      ' – ' + review.end.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' });

  const card = el('section', { class:'week-review-card', 'aria-label':'Weekly habit review' });
  const header = el('div', { class:'week-review-header' },
    el('div', { class:'week-review-heading' },
      el('strong', {}, 'Weekly review'),
      el('span', {}, label)));
  const nav = el('div', { class:'week-review-nav' });
  const prev = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Previous week' }, '‹');
  prev.onclick = () => { weekReviewOffset--; render(); };
  const next = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Next week' }, '›');
  next.disabled = weekReviewOffset >= 0;
  next.onclick = () => { if (weekReviewOffset < 0){ weekReviewOffset++; render(); } };
  nav.appendChild(prev);
  nav.appendChild(next);
  header.appendChild(nav);
  card.appendChild(header);

  card.appendChild(el('div', { class:'week-review-note' },
    'Daily habits count scheduled days elapsed; weekly-frequency habits use their full weekly target.'));

  const metrics = el('div', { class:'week-review-metrics' },
    el('div', { class:'week-review-metric' },
      el('strong', {}, review.completionRate + '%'),
      el('span', {}, 'Target completion')),
    el('div', { class:'week-review-metric' },
      el('strong', {}, review.totalCompleted + '/' + review.totalExpected),
      el('span', {}, 'Completed / target')),
    el('div', { class:'week-review-metric' },
      el('strong', {}, String(review.activeDays)),
      el('span', {}, 'Active days')));
  card.appendChild(metrics);

  const list = el('div', { class:'week-review-list' });
  const sorted = review.habits.slice().sort((a,b) => {
    if (a.completionRate == null && b.completionRate == null) return a.name.localeCompare(b.name);
    if (a.completionRate == null) return 1;
    if (b.completionRate == null) return -1;
    return a.completionRate - b.completionRate || a.name.localeCompare(b.name);
  });
  for (const habit of sorted){
    const meta = habit.completionRate == null
      ? (habit.paused ? 'Paused' : 'No target this week')
      : habit.completed + '/' + habit.expected + ' · ' + habit.category;
    const row = el('div', { class:'week-review-row' },
      el('div', { class:'week-review-row-top' },
        el('div', { class:'week-review-habit' },
          el('strong', {}, habit.name),
          el('span', {}, meta)),
        el('span', { class:'week-review-percent' },
          habit.completionRate == null ? '—' : habit.completionRate + '%')));
    if (habit.completionRate != null){
      const track = el('div', { class:'week-review-track', role:'progressbar',
        'aria-label':habit.name + ' weekly completion',
        'aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(habit.completionRate) });
      track.appendChild(el('span', { style:'width:' + habit.completionRate + '%' }));
      row.appendChild(track);
    }
    list.appendChild(row);
  }
  card.appendChild(list);
  view.appendChild(card);
}

/* ---------- stats ---------- */
function renderStats(view){
  const today = todayDate();
  const active = state.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order);
  if (!active.length){
    view.appendChild(el('div', { class: 'empty' }, 'Add habits to see stats.'));
    return;
  }
  if (!heatmapState.y){ heatmapState.y = today.getFullYear(); heatmapState.m = today.getMonth(); }
  const y = heatmapState.y, m = heatmapState.m;

  view.appendChild(el('div', { class: 'section-header' },
    new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })));

  renderInsights(view, active, today);

  const card = el('div', { class: 'heatmap-card' });
  const nav = el('div', { class: 'heatmap-header' });
  const prev = el('button', { class: 'heatmap-nav', type: 'button', 'aria-label': 'Previous month' }, '‹');
  prev.onclick = () => { const d = new Date(y, m - 1, 1); heatmapState.y = d.getFullYear(); heatmapState.m = d.getMonth(); render(); };
  const next = el('button', { class: 'heatmap-nav', type: 'button', 'aria-label': 'Next month' }, '›');
  next.onclick = () => { const d = new Date(y, m + 1, 1); heatmapState.y = d.getFullYear(); heatmapState.m = d.getMonth(); render(); };
  nav.appendChild(prev);
  nav.appendChild(el('div', { class: 'heatmap-title' }, new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long' })));
  nav.appendChild(next);
  card.appendChild(nav);

  const grid = el('div', { class: 'heatmap-grid' });
  (state.weekStart === 1 ? ['M','T','W','T','F','S','S'] : ['S','M','T','W','T','F','S']).forEach(d => grid.appendChild(el('div', { class: 'heatmap-dow' }, d)));
  const first = new Date(y, m, 1);
  let offset = first.getDay() - state.weekStart; if (offset < 0) offset += 7;
  for (let i = 0; i < offset; i++) grid.appendChild(el('div', { class: 'heatmap-day empty' }));
  const dim = daysInMonth(y, m);
  for (let d = 1; d <= dim; d++){
    const date = new Date(y, m, d);
    let sched = 0, done = 0;
    for (const h of active){
      if (isScheduledOn(h, date)){ sched++; if (getBit(loadMonth(h.id, y, m), d - 1) === 1) done++; }
    }
    let level = 0;
    if (sched > 0 && done > 0){ const r = done / sched; level = done >= sched ? 4 : (r >= 0.66 ? 3 : r >= 0.33 ? 2 : 1); }
    grid.appendChild(el('div', { class: 'heatmap-day' + (date > today ? ' future' : '') + (isSameDay(date, today) ? ' today' : ''), 'data-level': String(level) }, String(d)));
  }
  card.appendChild(grid);
  view.appendChild(card);

  renderYearHeatmap(view, active, today);
  renderWeeklyReview(view, active, today);

  const categoryTotals = new Map();
  for (const h of active){
    const category = sanitizeCategory(h.category);
    const current = categoryTotals.get(category) || { done: 0, expected: 0 };
    current.done += completedInMonth(h, y, m);
    current.expected += expectedForMonth(h, y, m, today);
    categoryTotals.set(category, current);
  }
  view.appendChild(el('div', { class: 'section-header' }, 'By category'));
  const categoryGroup = el('div', { class: 'grouped' });
  for (const [category, totals] of [...categoryTotals.entries()].sort((a,b) => a[0].localeCompare(b[0]))){
    const row = el('div', { class: 'grouped-row no-press' },
      el('div', { class: 'category-mark', 'aria-hidden': 'true' }, category.slice(0,1)),
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, category),
        el('div', { class: 'habit-meta' }, totals.done + '/' + (totals.expected || '—') + ' scheduled completions')));
    const pct = pctFor(totals.done, totals.expected);
    if (pct != null) row.appendChild(el('span', { class: 'pill ' + statusFor(totals.done, totals.expected) }, pct + '%'));
    categoryGroup.appendChild(row);
  }
  view.appendChild(categoryGroup);

  view.appendChild(el('div', { class: 'section-header' }, 'By habit'));
  const grouped = el('div', { class: 'grouped' });
  active.forEach(h => {
    const c = completedInMonth(h, y, m), e = expectedForMonth(h, y, m, today), p = pctFor(c, e);
    const row = el('div', { class: 'grouped-row no-press' },
      makeAvatar(h, true),
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, h.name),
        el('div', { class: 'habit-meta' }, `${c}/${e || '—'} · ${TYPE_LABELS[h.type]}`)
      )
    );
    if (p != null) row.appendChild(el('span', { class: 'pill ' + statusFor(c, e) }, p + '%'));
    grouped.appendChild(row);
  });
  view.appendChild(grouped);
}

/* ---------- calendar ---------- */
function openCalendar(habitId){
  _focusRestore = document.activeElement;
  const h = state.habits.find(x => x.id === habitId);
  if (!h) return;
  const today = todayDate();
  let y = today.getFullYear(), m = today.getMonth();
  let selectedDate = new Date(today);

  function draw(){
    const c = document.getElementById('modal-content'); c.innerHTML = '';
    const s = computeStreaks(h, today);
    c.appendChild(el('div', { class: 'sheet-header' },
      el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
      el('div', { class: 'sheet-title', style: 'display:flex;align-items:center;gap:8px' },
        makeAvatar(h, true), document.createTextNode(h.name)),
      el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => { hideModal(); openHabitForm(h); } }, 'Edit')
    ));

    const acts = el('div', { class: 'row-actions' });
    const remBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '📅 Reminder');
    remBtn.onclick = () => exportICS(h);
    const shareBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '🔥 Share Streak');
    shareBtn.onclick = () => openStreakCardModal(h);
    acts.appendChild(remBtn); acts.appendChild(shareBtn);
    c.appendChild(acts);

    c.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;margin-top:14px' },
      `Current streak: ${s.current} · Best: ${s.best}`));

    const nav = el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:16px' });
    const prev = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month' }, '‹');
    prev.onclick = () => { m--; if (m < 0){ m = 11; y--; } selectedDate = new Date(y, m, 1); draw(); };
    const next = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month' }, '›');
    next.onclick = () => { m++; if (m > 11){ m = 0; y++; } selectedDate = new Date(y, m, 1); draw(); };
    nav.appendChild(prev);
    nav.appendChild(el('div', { style: 'flex:1;text-align:center;font-weight:600' },
      new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })));
    nav.appendChild(next);
    c.appendChild(nav);

    const monthLabel = new Date(y, m, 1).toLocaleDateString(undefined, { month:'long', year:'numeric' });
    const grid = el('div', { class:'cal', role:'group', 'aria-label': h.name + ' completion calendar, ' + monthLabel });
    (state.weekStart === 1 ? ['M','T','W','T','F','S','S'] : ['S','M','T','W','T','F','S']).forEach(d => grid.appendChild(el('div', { class: 'dow' }, d)));
    let off = new Date(y, m, 1).getDay() - state.weekStart; if (off < 0) off += 7;
    for (let i = 0; i < off; i++) grid.appendChild(el('div', { class: 'day empty' }));
    const dim = daysInMonth(y, m);
    for (let d = 1; d <= dim; d++){
      const date = new Date(y, m, d);
      const done = getBit(loadMonth(h.id, y, m), d - 1) === 1;
      const hasNote = !!localStorage.getItem(noteKey(h.id, formatLocalDate(date)));
      const isSelected = isSameDay(date, selectedDate);
      const scheduled = isScheduledOn(h, date);
      const dateLabel = date.toLocaleDateString(undefined, { weekday:'long', year:'numeric', month:'long', day:'numeric' });
      const stateLabel = [done ? 'completed' : 'not completed'];
      if (hasNote) stateLabel.push('has a note');
      if (!scheduled) stateLabel.push('not scheduled for this habit');
      if (date > today) stateLabel.push('future date');
      if (isSelected) stateLabel.push('selected');
      const cell = el('button', {
        type:'button',
        class: 'day' +
          (done ? ' done' : '') +
          (date > today ? ' future' : '') +
          (!scheduled ? ' off' : '') +
          (isSameDay(date, today) ? ' today' : '') +
          (hasNote ? ' has-note' : '') +
          (isSelected ? ' sel' : ''),
        style: done ? 'background:' + h.color : '',
        disabled: date > today || !scheduled,
        'aria-label': dateLabel + ', ' + stateLabel.join(', '),
        'aria-current': isSameDay(date, today) ? 'date' : null
      }, String(d));
      if (!cell.disabled){
        cell.onclick = () => {
          toggleDay(h.id, date);
          selectedDate = date;
          draw();
        };
      }
      grid.appendChild(cell);
    }
    c.appendChild(grid);

    const dateStr = formatLocalDate(selectedDate);
    const hasNote = !!localStorage.getItem(noteKey(h.id, dateStr));
    c.appendChild(el('div', { class: 'section-header', style: 'margin-top:20px' }, 'Daily Note'));
    c.appendChild(el('div', { class: 'habit-meta', style: 'margin-bottom:8px' },
      `Note for ${selectedDate.toDateString()}${hasNote ? ' · saved' : ''}`));
    const textarea = el('textarea', {
      rows: '2', placeholder: 'How did it go? Any blockers?',
      style: 'resize:none', 'aria-label': 'Daily note'
    });
    textarea.value = localStorage.getItem(noteKey(h.id, dateStr)) || '';
    const saveNoteBtn = el('button', {
      class: 'btn secondary', type: 'button', style: 'margin-top:10px; padding:10px'
    }, 'Save Note');
    saveNoteBtn.onclick = () => {
      const v = textarea.value.trim();
      if (v) localStorage.setItem(noteKey(h.id, dateStr), v);
      else localStorage.removeItem(noteKey(h.id, dateStr));
      showToast('Note saved');
      draw();
    };
    c.appendChild(textarea);
    c.appendChild(saveNoteBtn);
  }
  draw(); showModal();
}

/* ---------- habit form ---------- */
function openHabitForm(habit){
  _focusRestore = document.activeElement;
  const isEdit = !!habit;
  const draft = habit ? { ...habit, specificDays: habit.specificDays ? [...habit.specificDays] : [] } : {
    id: newId(),
    name: '', color: COLORS[state.habits.length % COLORS.length], type: 'daily',
    order: state.habits.reduce((mx, h) => Math.max(mx, h.order), -1) + 1,
    archived: false, icon: '', startDate: formatLocalDate(new Date()), paused: false,
    customTarget: 4, specificDays: [1,2,3,4,5], timeOfDay: 'anytime', category: 'Personal'
  };

  const QUICK_ICONS = ['📚','💪','💧','🧘','🏃','🍎','📝','🌱'];
  const c = document.getElementById('modal-content');
  c.innerHTML = '';

  const saveBtn = el('button', { class: 'sheet-btn primary', type: 'button' }, 'Save');
  const header = el('div', { class: 'sheet-header habit-form-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, isEdit ? 'Edit Habit' : 'New Habit'),
    saveBtn
  );
  c.appendChild(header);

  const nameLabel = el('label', { for: 'habit-form-name' }, 'Name');
  const nameInput = el('input', {
    id: 'habit-form-name',
    type: 'text',
    value: draft.name,
    placeholder: 'e.g. Read',
    maxlength: '40',
    autocomplete: 'off',
    enterkeyhint: 'done'
  });
  c.appendChild(nameLabel);
  c.appendChild(nameInput);

  const summary = el('div', {
    class: 'habit-config-summary',
    role: 'group',
    'aria-label': 'Habit settings'
  });
  const iconChip = el('button', {
    id: 'habit-summary-icon',
    class: 'habit-config-chip habit-icon-chip',
    type: 'button',
    'aria-controls': 'habit-panel-icon',
    'aria-expanded': 'false'
  });
  const iconPreview = el('span', { class: 'habit-summary-avatar', 'aria-hidden': 'true' });
  iconChip.appendChild(iconPreview);

  const scheduleChip = el('button', {
    id: 'habit-summary-schedule',
    class: 'habit-config-chip',
    type: 'button',
    'aria-controls': 'habit-panel-schedule',
    'aria-expanded': 'false'
  });
  const timeChip = el('button', {
    id: 'habit-summary-time',
    class: 'habit-config-chip',
    type: 'button',
    'aria-controls': 'habit-panel-time',
    'aria-expanded': 'false'
  });
  const categoryChip = el('button', {
    id: 'habit-summary-category',
    class: 'habit-config-chip',
    type: 'button',
    'aria-controls': 'habit-panel-category',
    'aria-expanded': 'false'
  });
  const colorChip = el('button', {
    id: 'habit-summary-color',
    class: 'habit-config-chip habit-color-chip',
    type: 'button',
    'aria-controls': 'habit-panel-color',
    'aria-expanded': 'false'
  });
  const colorDot = el('span', { class: 'habit-color-dot', 'aria-hidden': 'true' });
  colorChip.appendChild(colorDot);

  function addSummarySeparator(){
    summary.appendChild(el('span', { class: 'habit-config-separator', 'aria-hidden': 'true' }, '·'));
  }
  summary.appendChild(iconChip);
  summary.appendChild(scheduleChip);
  addSummarySeparator();
  summary.appendChild(timeChip);
  addSummarySeparator();
  summary.appendChild(categoryChip);
  addSummarySeparator();
  summary.appendChild(colorChip);

  let startChip = null;
  if (isEdit){
    startChip = el('button', {
      id: 'habit-summary-start',
      class: 'habit-config-chip',
      type: 'button',
      'aria-controls': 'habit-panel-start',
      'aria-expanded': 'false'
    }, 'Start date');
    summary.appendChild(startChip);
  }
  c.appendChild(summary);

  const schedulePanel = el('section', {
    id: 'habit-panel-schedule',
    class: 'habit-config-panel',
    'aria-label': 'Schedule options'
  });
  schedulePanel.hidden = true;
  const scheduleLabel = el('label', { for: 'habit-form-schedule' }, 'Schedule');
  const select = el('select', { id: 'habit-form-schedule' });
  for (const t of TYPES){
    const option = el('option', { value: t }, TYPE_LABELS[t]);
    if (draft.type === t) option.selected = true;
    select.appendChild(option);
  }
  schedulePanel.appendChild(scheduleLabel);
  schedulePanel.appendChild(select);

  const targetLabel = el('label', {
    class: 'sr-only',
    for: 'habit-form-target'
  }, 'Custom times per week');
  const targetInput = el('input', {
    id: 'habit-form-target',
    type: 'number',
    min: '1',
    max: '7',
    value: draft.customTarget
  });
  targetLabel.hidden = true;
  targetInput.hidden = true;
  schedulePanel.appendChild(targetLabel);
  schedulePanel.appendChild(targetInput);

  const daysLabel = el('label', { id: 'habit-form-days-label' }, 'Days');
  const daysWrap = el('div', {
    class: 'time-seg day-seg',
    role: 'group',
    'aria-labelledby': 'habit-form-days-label'
  });
  daysLabel.hidden = true;
  daysWrap.hidden = true;
  const dayLabels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const dayValues = [1,2,3,4,5,6,0];
  const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const dayBtns = [];
  for (let i = 0; i < dayValues.length; i++){
    const value = dayValues[i];
    const selected = (draft.specificDays || []).includes(value);
    const button = el('button', {
      type: 'button',
      class: selected ? 'sel' : '',
      'aria-pressed': String(selected),
      'aria-label': dayNames[value]
    }, dayLabels[i]);
    button._day = value;
    button.onclick = () => {
      let selectedDays = draft.specificDays || [];
      selectedDays = selectedDays.includes(value)
        ? selectedDays.filter(day => day !== value)
        : [...selectedDays, value];
      draft.specificDays = selectedDays;
      dayBtns.forEach(dayButton => {
        const isSelected = selectedDays.includes(dayButton._day);
        dayButton.classList.toggle('sel', isSelected);
        dayButton.setAttribute('aria-pressed', String(isSelected));
      });
      updateSummary();
    };
    dayBtns.push(button);
    daysWrap.appendChild(button);
  }
  schedulePanel.appendChild(daysLabel);
  schedulePanel.appendChild(daysWrap);

  function updateScheduleUI(){
    draft.type = select.value;
    const isCustom = select.value === 'custom_week';
    const isSpecific = select.value === 'specific_days';
    targetLabel.hidden = !isCustom;
    targetInput.hidden = !isCustom;
    daysLabel.hidden = !isSpecific;
    daysWrap.hidden = !isSpecific;
    updateSummary();
  }
  select.onchange = updateScheduleUI;
  targetInput.oninput = () => {
    draft.customTarget = Math.max(1, Math.min(7, parseInt(targetInput.value, 10) || 1));
    updateSummary();
  };

  const timePanel = el('section', {
    id: 'habit-panel-time',
    class: 'habit-config-panel',
    'aria-label': 'Time of day options'
  });
  timePanel.hidden = true;
  const timeLabel = el('label', { id: 'habit-form-time-label' }, 'Time of day');
  const timeSeg = el('div', {
    class: 'time-seg',
    id: 'time-of-day-segment',
    role: 'group',
    'aria-labelledby': 'habit-form-time-label'
  });
  const timeLabels = { morning:'AM', afternoon:'PM', evening:'Eve', anytime:'Any' };
  const timeNames = {
    morning:'AM (Morning)',
    afternoon:'PM (Afternoon)',
    evening:'Eve (Evening)',
    anytime:'Any time'
  };
  const timeBtns = [];
  for (const value of SLOT_ORDER){
    const selected = (draft.timeOfDay || 'anytime') === value;
    const button = el('button', {
      type: 'button',
      class: selected ? 'sel' : '',
      'aria-label': timeNames[value],
      'aria-pressed': String(selected),
      title: timeNames[value]
    }, timeLabels[value]);
    button._slot = value;
    button.onclick = () => {
      draft.timeOfDay = value;
      timeBtns.forEach(timeButton => {
        const isSelected = timeButton._slot === value;
        timeButton.classList.toggle('sel', isSelected);
        timeButton.setAttribute('aria-pressed', String(isSelected));
      });
      updateSummary();
    };
    timeBtns.push(button);
    timeSeg.appendChild(button);
  }
  timePanel.appendChild(timeLabel);
  timePanel.appendChild(timeSeg);

  const categoryPanel = el('section', {
    id: 'habit-panel-category',
    class: 'habit-config-panel',
    'aria-label': 'Category options'
  });
  categoryPanel.hidden = true;
  const categoryLabel = el('label', { for: 'habit-form-category' }, 'Category');
  const categorySelect = el('select', { id: 'habit-form-category' });
  for (const category of HABIT_CATEGORIES){
    const option = el('option', { value: category }, category);
    if (sanitizeCategory(draft.category) === category) option.selected = true;
    categorySelect.appendChild(option);
  }
  categorySelect.onchange = () => {
    draft.category = sanitizeCategory(categorySelect.value);
    updateSummary();
  };
  categoryPanel.appendChild(categoryLabel);
  categoryPanel.appendChild(categorySelect);

  const iconPanel = el('section', {
    id: 'habit-panel-icon',
    class: 'habit-config-panel',
    'aria-label': 'Icon options'
  });
  iconPanel.hidden = true;
  const iconLabel = el('label', { id: 'habit-form-icon-label' }, 'Icon');
  const iconWrap = el('div', {
    class: 'icon-grid habit-quick-icons',
    role: 'group',
    'aria-labelledby': 'habit-form-icon-label'
  });
  const iconOpts = [];
  const customInput = el('input', {
    id: 'habit-form-icon-custom',
    type: 'text',
    placeholder: 'Or type emoji',
    value: draft.icon && !QUICK_ICONS.includes(draft.icon) ? draft.icon : ''
  });

  function currentInitial(){
    return (draft.name.trim().charAt(0) || 'A').toLocaleUpperCase();
  }
  function setIcon(value){
    draft.icon = value;
    iconOpts.forEach(option => {
      const selected = option.val === value;
      option.el.classList.toggle('sel', selected);
      option.el.setAttribute('aria-pressed', String(selected));
    });
    customInput.value = value && !QUICK_ICONS.includes(value) ? value : '';
    updateSummary();
  }
  function makeIconButton(value, display){
    const button = el('button', {
      type: 'button',
      class: 'icon-option' + (draft.icon === value ? ' sel' : '') + (value === '' ? ' letter-opt' : ''),
      'aria-label': value === '' ? 'Initials (' + currentInitial() + ')' : value,
      'aria-pressed': String(draft.icon === value)
    }, display);
    button.onclick = () => setIcon(value);
    iconOpts.push({ el: button, val: value });
    return button;
  }
  iconWrap.appendChild(makeIconButton('', currentInitial()));
  QUICK_ICONS.forEach(value => iconWrap.appendChild(makeIconButton(value, value)));
  const customIconLabel = el('label', {
    class: 'sr-only',
    for: 'habit-form-icon-custom'
  }, 'Or type emoji');
  customInput.oninput = () => setIcon(customInput.value.trim());
  iconPanel.appendChild(iconLabel);
  iconPanel.appendChild(iconWrap);
  iconPanel.appendChild(customIconLabel);
  iconPanel.appendChild(customInput);

  const colorPanel = el('section', {
    id: 'habit-panel-color',
    class: 'habit-config-panel',
    'aria-label': 'Color options'
  });
  colorPanel.hidden = true;
  const colorLabel = el('label', { id: 'habit-form-color-label' }, 'Color');
  const swWrap = el('div', {
    class: 'swatches habit-color-swatches',
    role: 'group',
    'aria-labelledby': 'habit-form-color-label'
  });
  COLORS.forEach((color, index) => {
    const selected = draft.color === color;
    const button = el('button', {
      type: 'button',
      class: 'swatch' + (selected ? ' sel' : ''),
      style: 'background:' + color,
      'aria-label': COLOR_NAMES[index],
      'aria-pressed': String(selected)
    });
    button.onclick = () => {
      draft.color = color;
      swWrap.querySelectorAll('.swatch').forEach(swatch => {
        const isSelected = swatch === button;
        swatch.classList.toggle('sel', isSelected);
        swatch.setAttribute('aria-pressed', String(isSelected));
      });
      updateSummary();
    };
    swWrap.appendChild(button);
  });
  colorPanel.appendChild(colorLabel);
  colorPanel.appendChild(swWrap);

  let startPanel = null;
  let startInput = null;
  if (isEdit){
    startPanel = el('section', {
      id: 'habit-panel-start',
      class: 'habit-config-panel',
      'aria-label': 'Start date options'
    });
    startPanel.hidden = true;
    const label = el('label', { for: 'habit-form-start' }, 'Start date');
    startInput = el('input', {
      id: 'habit-form-start',
      type: 'date',
      value: draft.startDate
    });
    startInput.onchange = () => {
      draft.startDate = startInput.value;
      updateSummary();
    };
    startPanel.appendChild(label);
    startPanel.appendChild(startInput);
  }

  const panels = {
    schedule: schedulePanel,
    time: timePanel,
    category: categoryPanel,
    icon: iconPanel,
    color: colorPanel
  };
  const chips = {
    schedule: scheduleChip,
    time: timeChip,
    category: categoryChip,
    icon: iconChip,
    color: colorChip
  };
  if (isEdit){
    panels.start = startPanel;
    chips.start = startChip;
  }
  let activePanel = null;
  function togglePanel(key){
    activePanel = activePanel === key ? null : key;
    Object.keys(panels).forEach(panelKey => {
      const isOpen = panelKey === activePanel;
      panels[panelKey].hidden = !isOpen;
      chips[panelKey].setAttribute('aria-expanded', String(isOpen));
    });
  }
  Object.keys(chips).forEach(key => {
    chips[key].onclick = () => togglePanel(key);
  });

  function scheduleSummary(){
    if (draft.type === 'specific_days'){
      const names = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
      const selected = (draft.specificDays || []).map(day => day === 0 ? 6 : day - 1).sort((a,b) => a - b);
      if (selected.join(',') === '0,1,2,3,4') return 'Mon–Fri';
      if (selected.join(',') === '5,6') return 'Sat–Sun';
      return selected.map(index => names[index]).join(', ') || 'Choose days';
    }
    if (draft.type === 'custom_week') return (draft.customTarget || 4) + '×/week';
    if (draft.type === 'weekend') return 'Sat–Sun';
    return TYPE_LABELS[draft.type] || 'Daily';
  }
  function summaryTime(){
    return {
      morning:'Morning',
      afternoon:'Afternoon',
      evening:'Evening',
      anytime:'Any time'
    }[draft.timeOfDay || 'anytime'] || 'Any time';
  }
  function summaryDate(){
    if (!draft.startDate) return 'Start date';
    const parts = draft.startDate.split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return 'Start date';
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(undefined, {
      month:'short',
      day:'numeric'
    });
  }
  function updateSummary(){
    const letter = currentInitial();
    iconPreview.textContent = draft.icon || letter;
    iconChip.setAttribute('aria-label', draft.icon ? 'Icon: ' + draft.icon : 'Icon: Initials (' + letter + ')');
    iconOpts.forEach(option => {
      if (option.val === '') {
        option.el.textContent = letter;
        option.el.setAttribute('aria-label', 'Initials (' + letter + ')');
      }
    });
    const scheduleText = scheduleSummary();
    const timeText = summaryTime();
    const categoryText = draft.category || 'Personal';
    const colorIndex = COLORS.indexOf(draft.color);
    const colorText = colorIndex >= 0 ? COLOR_NAMES[colorIndex] : 'Custom';
    scheduleChip.textContent = scheduleText;
    scheduleChip.setAttribute('aria-label', 'Schedule: ' + scheduleText);
    timeChip.textContent = timeText;
    timeChip.setAttribute('aria-label', 'Time of day: ' + timeText);
    categoryChip.textContent = categoryText;
    categoryChip.setAttribute('aria-label', 'Category: ' + categoryText);
    colorChip.setAttribute('aria-label', 'Color: ' + colorText);
    colorDot.style.backgroundColor = draft.color;
    if (startChip) {
      startChip.textContent = 'Start: ' + summaryDate();
      startChip.setAttribute('aria-label', 'Start date: ' + summaryDate());
    }
  }

  c.appendChild(schedulePanel);
  c.appendChild(timePanel);
  c.appendChild(categoryPanel);
  c.appendChild(iconPanel);
  c.appendChild(colorPanel);
  if (startPanel) c.appendChild(startPanel);

  function saveHabit(){
    if (!nameInput.value.trim()) return;
    draft.name = sanitizeName(nameInput.value);
    draft.category = sanitizeCategory(categorySelect.value);
    draft.type = select.value;
    if (isEdit){
      const rawDate = startInput.value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) draft.startDate = rawDate;
    } else {
      draft.startDate = formatLocalDate(new Date());
    }
    if (draft.type === 'custom_week') {
      draft.customTarget = Math.max(1, Math.min(7, parseInt(targetInput.value, 10) || 1));
    }
    if (draft.type === 'specific_days' && (!draft.specificDays || draft.specificDays.length === 0)){
      showToast('Pick at least one day');
      return;
    }
    if (isEdit) state.habits[state.habits.findIndex(x => x.id === draft.id)] = draft;
    else state.habits.push(draft);
    saveMeta();
    hideModal();
    render();
  }
  saveBtn.onclick = saveHabit;
  nameInput.oninput = updateSummary;

  if (isEdit){
    const actions = el('div', { class: 'habit-edit-actions' });
    const reorder = el('div', { class: 'row-actions' });
    const up = el('button', { class: 'btn secondary', type: 'button' }, '↑ Move up');
    up.onclick = () => { moveHabit(draft.id, -1); hideModal(); render(); };
    const down = el('button', { class: 'btn secondary', type: 'button' }, '↓ Move down');
    down.onclick = () => { moveHabit(draft.id, 1); hideModal(); render(); };
    reorder.appendChild(up);
    reorder.appendChild(down);
    actions.appendChild(reorder);

    const pause = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px' }, draft.paused ? 'Resume' : 'Pause');
    pause.onclick = () => {
      const saved = state.habits.find(x => x.id === draft.id);
      if (!saved) return;
      saved.paused = !saved.paused;
      saveMeta(); hideModal(); render();
    };
    actions.appendChild(pause);

    const archive = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px' }, draft.archived ? 'Unarchive' : 'Archive');
    archive.onclick = () => {
      const saved = state.habits.find(x => x.id === draft.id);
      if (!saved) return;
      saved.archived = !saved.archived;
      saveMeta(); hideModal(); render();
    };
    actions.appendChild(archive);

    const del = el('button', { class: 'btn danger', type: 'button' }, 'Delete');
    del.onclick = () => {
      if (!confirm('Delete all history?')) return;
      state.habits = state.habits.filter(x => x.id !== draft.id);
      for (const key of Object.keys(localStorage)){
        if (key.startsWith(DATA_PREFIX + draft.id + ':') || key.startsWith(NOTE_PREFIX + draft.id + ':')) {
          localStorage.removeItem(key);
        }
      }
      saveMeta(); hideModal(); render();
    };
    actions.appendChild(del);
    c.appendChild(actions);
  }

  updateScheduleUI();
  updateSummary();
  showModal('#habit-form-name');
}
function moveHabit(id, dir){
  const sorted = state.habits.slice().sort((a, b) => a.order - b.order);
  const i = sorted.findIndex(h => h.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sorted.length) return;
  const tmp = sorted[i].order; sorted[i].order = sorted[j].order; sorted[j].order = tmp;
  sorted.forEach((h, k) => { h.order = k; });
  saveMeta(); render();
}

/* ---------- settings ---------- */
function renderSettings(view){
  view.appendChild(el('div', { class: 'section-header', style: 'margin-top:8px' }, 'Personalize'));
  const gp = el('div', { class: 'grouped' });

  const mkRow = (title, sub, fn) => {
    const r = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name', style: 'color:var(--text)' }, title),
        el('div', { class: 'habit-meta' }, sub)));
    r.onclick = fn; r.onkeydown = onKeyActivate(fn);
    return r;
  };

  gp.appendChild(mkRow(state.userName || 'Your Name',
    state.userName ? 'Tap to change' : 'Get a personalized greeting', openNameForm));

  const themeLabel = { system:'Match system', light:'Light', dark:'Dark' }[state.theme || 'system'];
  gp.appendChild(mkRow('Appearance', themeLabel, openThemePicker));

  const presetName = state.themePreset === 'custom' ? ((state.customTheme && state.customTheme.name) || 'Custom') :
    state.themePreset === 'default' ? 'Default' :
    (window.HABIT_THEMES && window.HABIT_THEMES[state.themePreset] && window.HABIT_THEMES[state.themePreset].name) || 'Default';
  gp.appendChild(mkRow('Theme', presetName, openThemePresetPicker));

  const weekLabel = state.weekStart === 1 ? 'Monday' : 'Sunday';
  gp.appendChild(mkRow('Week starts on', weekLabel, openWeekStartPicker));

  gp.appendChild(mkRow('Accent color',
    state.themePreset !== 'default' ? 'Using theme default' : (state.accentColor || 'Default'),
    openAccentPicker));

  gp.appendChild(mkRow('Streak Grace', state.graceEnabled ? '1 miss/week forgiven' : 'Off',
    () => { state.graceEnabled = !state.graceEnabled; saveMeta(); render(); }));
  view.appendChild(gp);

  view.appendChild(el('div', { class: 'section-header' }, 'Backup health'));
  const backupHealth = getBackupHealth();
  const latestBackupLabel = backupHealth.latestBackupAt
    ? new Date(backupHealth.latestBackupAt).toLocaleString()
    : 'No automatic snapshot recorded yet';
  const healthCard = el('div', { class:'backup-health-card' },
    el('div', { class:'backup-health-top' },
      el('strong', {}, backupHealth.validSnapshots + ' of 2 restore points verified'),
      el('span', { class:'backup-health-status ' + (backupHealth.validSnapshots > 0 ? 'valid' : 'empty') },
        backupHealth.validSnapshots > 0 ? 'Protected' : 'No valid snapshot')),
    el('div', { class:'backup-health-stats' },
      el('div', {}, el('strong', {}, String(backupHealth.activeHabits)), el('span', {}, 'Active habits')),
      el('div', {}, el('strong', {}, String(backupHealth.completionMonths)), el('span', {}, 'History months')),
      el('div', {}, el('strong', {}, String(backupHealth.noteCount)), el('span', {}, 'Daily notes'))),
    el('div', { class:'backup-health-footer' },
      el('span', {}, 'Latest snapshot'),
      el('strong', {}, latestBackupLabel)),
    el('div', { class:'backup-health-storage' },
      'Approx. app data stored on this device: ' + formatBackupSize(backupHealth.appStorageBytes)));
  view.appendChild(healthCard);

  view.appendChild(el('div', { class: 'section-header' }, 'Data & Backup'));
  const g1 = el('div', { class: 'grouped' });
  g1.appendChild(mkRow('Export JSON', 'Saves a file on this device', openExportSheet));
  g1.appendChild(mkRow('Import', 'Restore from file', importData));
  g1.appendChild(mkRow('Export CSV', 'For Excel / Sheets', exportCSV));
  g1.appendChild(mkRow('Restore Auto-Backup', 'Review and verify both restore points', restoreAutoBackup));
  g1.appendChild(mkRow('Load sample data', 'Add demo habits + history', loadSampleData));
  g1.appendChild(mkRow('Habit packs', 'Starter habit collections', openPackPicker));
  view.appendChild(g1);

  const instState = installState();
  if (instState !== 'unsupported'){
    view.appendChild(el('div', { class: 'section-header' }, 'Home Screen'));
    const g2 = el('div', { class: 'grouped' });
    let label, sub;
    if (instState === 'installed'){ label = 'Installed ✓'; sub = 'Running from home screen'; }
    else if (instState === 'chromium-ready'){ label = 'Install app'; sub = 'Add to home screen'; }
    else { label = 'Install app'; sub = 'How to add to home screen'; }
    g2.appendChild(mkRow(label, sub, triggerInstall));
    view.appendChild(g2);
  }

  const g3 = el('div', { class: 'grouped' });
  g3.appendChild(mkRow('Privacy', 'Our promise', openPrivacy));
  view.appendChild(g3);

  view.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;padding:28px 20px 8px' },
    `Version ${APP_VERSION} · Data stays on this device`));
}

/* ---------- install prompt ---------- */
function isStandaloneMode(){
  return window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator.standalone === true);
}
function isIOS(){
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true;
  if (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) return true;
  return false;
}
function installState(){
  if (isStandaloneMode()) return 'installed';
  if (deferredInstallPrompt) return 'chromium-ready';
  if (isIOS()) return 'ios-guide';
  return 'unsupported';
}
async function triggerInstall(){
  const s = installState();
  if (s === 'chromium-ready'){
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    showToast(outcome === 'accepted' ? 'Installed 🎉' : 'Install dismissed');
    render();
  } else if (s === 'ios-guide'){
    openIOSInstallGuide();
  } else if (s === 'installed'){
    showToast('Already installed ✓');
  }
}
function openIOSInstallGuide(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
    el('div', { class: 'sheet-title' }, 'Install Habit Tracker')));
  const iconDiv = el('div', { class: 'ios-share-icon', 'aria-hidden': 'true' }, installShareSvg());
  c.appendChild(iconDiv);
  const steps = el('div', { class: 'ios-steps' });
  ['Tap the Share button in Safari', 'Scroll and tap "Add to Home Screen"', 'Tap "Add" in the top right'].forEach((txt, i) => {
    steps.appendChild(el('div', { class: 'step' },
      el('div', { class: 'step-num' }, String(i + 1)),
      el('div', {}, txt)));
  });
  c.appendChild(steps);
  c.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;padding:10px 4px' },
    'Your habit data will already be waiting.'));
  showModal();
}

/* ---------- theme preset picker + validation + import ---------- */
const THEME_HEX = /^#[0-9A-Fa-f]{6}$/;
const THEME_ALPHA = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(?:0?\.\d+|0|1)\s*)?\)$/;
const THEME_COLOR_KEYS = ['bg','card','text','muted','blue','green','orange','red'];
const THEME_ALPHA_KEYS = ['sep','fill','tabbar-bg'];

function sanitizeThemeSettings(presetId, customTheme){
  const requested = typeof presetId === 'string' ? presetId : 'default';
  if (requested === 'default') return { themePreset: 'default', customTheme: null };
  if (requested === 'custom'){
    const validated = validateTheme(customTheme);
    return validated
      ? { themePreset: 'custom', customTheme: validated }
      : { themePreset: 'default', customTheme: null };
  }
  const presets = window.HABIT_THEMES;
  if (presets && Object.prototype.hasOwnProperty.call(presets, requested)){
    return { themePreset: requested, customTheme: null };
  }
  return { themePreset: 'default', customTheme: null };
}

function validateTheme(raw){
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 40) return null;
  if (!raw.light || !raw.dark || typeof raw.light !== 'object' || typeof raw.dark !== 'object' ||
      Array.isArray(raw.light) || Array.isArray(raw.dark)) return null;
  const out = { name: raw.name.trim(), light: {}, dark: {} };
  for (const mode of ['light', 'dark']){
    for (const k of THEME_COLOR_KEYS){
      const v = raw[mode][k];
      if (v !== undefined && (typeof v !== 'string' || !THEME_HEX.test(v))) return null;
      if (v !== undefined) out[mode][k] = v;
    }
    for (const k of THEME_ALPHA_KEYS){
      const v = raw[mode][k];
      if (v !== undefined && (typeof v !== 'string' ||
          (!THEME_HEX.test(v) && !THEME_ALPHA.test(v)))) return null;
      if (v !== undefined) out[mode][k] = v;
    }
    const gc = raw[mode].gradColors;
    if (gc !== undefined){
      if (!Array.isArray(gc) || gc.length < 2 || gc.length > 4) return null;
      if (!gc.every(c => typeof c === 'string' && THEME_HEX.test(c))) return null;
      out[mode].gradColors = [...gc];
    }
    if (Object.keys(out[mode]).length === 0) return null;
  }
  return out;
}
function buildThemeStyle(theme){
  const css = [];
  for (const mode of ['light', 'dark']){
    const p = theme[mode]; if (!p) continue;
    const rules = [];
    for (const k of THEME_COLOR_KEYS.concat(THEME_ALPHA_KEYS)){
      if (p[k]) rules.push(`--${k}:${p[k]};`);
    }
    if (p.gradColors && p.gradColors.length >= 2){
      const stops = p.gradColors.map((c, i) =>
        c + ' ' + Math.round(i * 100 / (p.gradColors.length - 1)) + '%').join(',');
      rules.push(`--grad:linear-gradient(135deg,${stops});`);
    }
    if (rules.length){
      css.push(':root' + (mode === 'dark' ? '[data-theme="dark"]' : '[data-theme="light"]') + '{' + rules.join('') + '}');
    }
  }
  return css.join('\n');
}
function injectThemeStyle(presetId){
  let style = document.getElementById('theme-override');
  if (!style){
    style = document.createElement('style');
    style.id = 'theme-override';
    document.head.appendChild(style);
  }
  if (presetId === 'default'){ style.textContent = ''; return; }
  let theme = null;
  if (presetId === 'custom') theme = validateTheme(state.customTheme);
  else if (window.HABIT_THEMES && Object.prototype.hasOwnProperty.call(window.HABIT_THEMES, presetId)) {
    theme = window.HABIT_THEMES[presetId];
  }
  if (!theme){ style.textContent = ''; return; }
  style.textContent = buildThemeStyle(theme);
}
function applyThemePreset(presetId){
  const themeSettings = sanitizeThemeSettings(presetId, state.customTheme);
  state.themePreset = themeSettings.themePreset;
  state.customTheme = themeSettings.customTheme;
  presetId = state.themePreset;
  if (presetId !== 'default'){
    state.accentColor = '';
    document.documentElement.style.removeProperty('--blue');
  }
  saveMeta();
  injectThemeStyle(presetId);
  render();
}
function openThemePresetPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Theme'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));

  const g = el('div', { class: 'grouped', style: 'margin:0' });

  const defaultRow = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
    el('div', { class: 'habit-main' }, el('div', { class: 'habit-name' }, 'Default')));
  if (state.themePreset === 'default' || !state.themePreset) defaultRow.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
  defaultRow.onclick = () => { applyThemePreset('default'); hideModal(); };
  defaultRow.onkeydown = onKeyActivate(defaultRow.onclick);
  g.appendChild(defaultRow);

  const themes = window.HABIT_THEMES || {};
  for (const [id, theme] of Object.entries(themes)){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' });
    const main = el('div', { class: 'habit-main' },
      el('div', { class: 'habit-name' }, theme.name));
    row.appendChild(main);
    const dots = el('div', { class: 'theme-dots' });
    const lp = theme.light;
    if (lp.bg) dots.appendChild(el('div', { class: 'theme-dot', style: `background:${lp.bg}; border:1px solid var(--sep)` }));
    if (lp.blue) dots.appendChild(el('div', { class: 'theme-dot', style: `background:${lp.blue}` }));
    if (lp.green) dots.appendChild(el('div', { class: 'theme-dot', style: `background:${lp.green}` }));
    row.appendChild(dots);
    if (state.themePreset === id) row.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px;margin-left:8px' }, '✓'));
    row.onclick = () => { applyThemePreset(id); hideModal(); };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }

  if (state.customTheme){
    const customRow = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, state.customTheme.name || 'Custom')));
    if (state.themePreset === 'custom') customRow.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
    customRow.onclick = () => { applyThemePreset('custom'); hideModal(); };
    customRow.onkeydown = onKeyActivate(customRow.onclick);
    g.appendChild(customRow);
  }
  c.appendChild(g);

  const importBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:16px' }, 'Import theme JSON…');
  importBtn.onclick = importThemeJSON;
  c.appendChild(importBtn);

  if (state.customTheme){
    const rmBtn = el('button', { class: 'btn danger', type: 'button', style: 'margin-top:10px' }, 'Remove custom theme');
    rmBtn.onclick = () => {
      state.customTheme = null;
      if (state.themePreset === 'custom') state.themePreset = 'default';
      saveMeta(); injectThemeStyle(state.themePreset); hideModal(); render();
      showToast('Custom theme removed');
    };
    c.appendChild(rmBtn);
  }
  showModal();
}
function importThemeJSON(){
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/json';
  input.addEventListener('change', () => {
    const file = input.files[0]; if (!file) return;
    if (file.size > 50 * 1024) { alert('Theme file too large (max 50KB).'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const clean = validateTheme(parsed);
        if (!clean) throw new Error('Invalid theme schema');
        state.customTheme = clean;
        state.themePreset = 'custom';
        state.accentColor = '';
        saveMeta();
        injectThemeStyle('custom');
        hideModal(); render();
        showToast(`Theme "${clean.name}" applied`);
      } catch (e) { alert('Theme import failed: ' + e.message); }
    };
    reader.readAsText(file);
  });
  input.click();
}

/* ---------- habit pack picker ---------- */
function openPackPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Habit packs'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));

  const packs = window.HABIT_PACKS || [];
  if (!packs.length){
    c.appendChild(el('div', { class: 'empty' }, 'No packs available'));
    showModal(); return;
  }
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  for (const p of packs){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, p.name),
        el('div', { class: 'habit-meta' }, p.description + ' · ' + p.habits.length + ' habits')));
    row.onclick = () => {
      const today = todayDate();
      let added = 0;
      for (const hDef of p.habits){
        /* Honour pack-defined customTarget / specificDays if present;
           fall back to the safe defaults otherwise. */
        const ct = Number.isInteger(hDef.customTarget)
          ? Math.max(1, Math.min(7, hDef.customTarget))
          : 4;
        const sd = Array.isArray(hDef.specificDays)
          ? hDef.specificDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6).slice(0, 7)
          : [1,2,3,4,5];
        const h = {
          name: hDef.name,
          icon: hDef.icon || '',
          color: hDef.color || COLORS[state.habits.length % COLORS.length],
          type: hDef.type || 'daily',
          timeOfDay: hDef.timeOfDay || 'anytime',
          customTarget: ct,
          specificDays: sd,
          id: newId(),
          order: state.habits.length,
          startDate: formatLocalDate(today),
          archived: false,
          paused: false
        };
        state.habits.push(h);
        added++;
      }
      saveMeta(); hideModal(); render();
      showToast(`Added ${added} habits from ${p.name}`);
    };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }
  c.appendChild(g);
  showModal();
}

/* ---------- existing pickers ---------- */
function openNameForm(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Your Name'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => {
      state.userName = sanitizeName(input.value);
      saveMeta(); hideModal(); render();
    }}, 'Save')));
  c.appendChild(el('label', {}, 'What should we call you?'));
  const input = el('input', { type: 'text', value: state.userName, maxlength: '30', placeholder: 'Your name' });
  c.appendChild(input);
  showModal();
  setTimeout(() => input.focus(), 60);
}

function openThemePicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Appearance'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  const opts = [
    { v: 'system', l: 'System', s: 'Follow phone setting' },
    { v: 'light', l: 'Light', s: 'Always light' },
    { v: 'dark', l: 'Dark', s: 'Always dark' }
  ];
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  for (const o of opts){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, o.l),
        el('div', { class: 'habit-meta' }, o.s)));
    if ((state.theme || 'system') === o.v) row.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
    row.onclick = () => { applyTheme(o.v); hideModal(); render(); };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }
  c.appendChild(g);
  showModal();
}

function openWeekStartPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Week starts on'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  const opts = [{ v: 1, l: 'Monday' }, { v: 0, l: 'Sunday' }];
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  for (const o of opts){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' }, el('div', { class: 'habit-name' }, o.l)));
    if (state.weekStart === o.v) row.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
    row.onclick = () => { state.weekStart = o.v; saveMeta(); hideModal(); render(); };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }
  c.appendChild(g);
  showModal();
}

function openAccentPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Accent Color'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  c.appendChild(el('label', {}, 'Preset'));
  const grid = el('div', { class: 'accent-grid' });
  const displayed = state.accentColor || '#007AFF';
  ACCENT_COLORS.forEach(col => {
    const isSel = col.toLowerCase() === displayed.toLowerCase();
    const b = el('button', { type: 'button', class: 'accent-swatch' + (isSel ? ' sel' : ''), style: `background:${col}`, 'aria-label': `Accent ${col}` });
    b.onclick = () => { applyAccent(col); hideModal(); render(); };
    grid.appendChild(b);
  });
  c.appendChild(grid);
  c.appendChild(el('label', {}, 'Custom hex'));
  const custom = el('div', { class: 'accent-custom' });
  const input = el('input', { type: 'text', placeholder: '#007AFF', value: displayed, maxlength: '7' });
  const apply = el('button', { class: 'btn', type: 'button', style: 'width:auto;margin:0;padding:10px 20px' }, 'Apply');
  apply.onclick = () => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(input.value)){ alert('Use #RRGGBB'); return; }
    applyAccent(input.value); hideModal(); render();
  };
  custom.appendChild(input); custom.appendChild(apply);
  c.appendChild(custom);
  const reset = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:12px' }, 'Use default');
  reset.onclick = () => { applyAccent(''); hideModal(); render(); };
  c.appendChild(reset);
  showModal();
}

function openPrivacy(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
    el('div', { class: 'sheet-title' }, 'Privacy')));
  c.appendChild(el('div', { style: 'padding:20px;line-height:1.6' },
    el('h3', {}, '100% Private'),
    el('p', {}, 'This app has no servers. Your data lives only on this device.'),
    el('p', {}, 'Exports are plaintext unless you encrypt them. Encrypted exports use AES-GCM with PBKDF2 (100k iterations). Keep your password safe — we cannot recover it.')
  ));
  showModal();
}

/* ---------- backup restore & sample ---------- */
function inspectAutoBackupSlot(key, label){
  const raw = localStorage.getItem(key);
  if (!raw) return { key, label, available:false, valid:false, habitCount:0, activeHabits:0, archivedHabits:0, completionMonths:0, noteCount:0, sizeBytes:0, clean:null };
  try {
    const parsed = JSON.parse(raw);
    const clean = sanitizeImport(parsed);
    if (!clean) throw new Error('Invalid snapshot structure');
    const sourceHabitCount = parsed.meta.habits.length;
    const sourceDataCount = parsed.data && typeof parsed.data === 'object' ? Object.keys(parsed.data).length : 0;
    const sourceNoteCount = parsed.notes && typeof parsed.notes === 'object' ? Object.keys(parsed.notes).length : 0;
    const sourceActivityCount = parsed.activities && typeof parsed.activities === 'object' ? Object.keys(parsed.activities).length : 0;
    if (clean.meta.habits.length !== sourceHabitCount ||
        Object.keys(clean.data).length !== sourceDataCount ||
        Object.keys(clean.notes).length !== sourceNoteCount ||
        Object.keys(clean.activities).length !== sourceActivityCount) {
      throw new Error('Snapshot contains records that cannot be restored completely');
    }
    const activeHabits = clean.meta.habits.filter(h => !h.archived).length;
    const archivedHabits = clean.meta.habits.length - activeHabits;
    return {
      key, label, available:true, valid:true,
      habitCount:clean.meta.habits.length, activeHabits, archivedHabits,
      completionMonths:Object.keys(clean.data).length,
      activityMonths:Object.keys(clean.activities).length,
      noteCount:Object.keys(clean.notes).length,
      sizeBytes:raw.length * 2,
      clean
    };
  } catch (e) {
    return { key, label, available:true, valid:false, habitCount:0, activeHabits:0, archivedHabits:0, completionMonths:0, noteCount:0, sizeBytes:raw.length * 2, clean:null };
  }
}
function getBackupHealth(){
  const keys = Object.keys(localStorage);
  const appKeys = keys.filter(k => k === META_KEY || k === AUTOBACKUP_1 || k === AUTOBACKUP_2 ||
    k === AUTOBACKUP_TIME || k === BACKUP_FAILED_FLAG || k.startsWith(DATA_PREFIX) || k.startsWith(NOTE_PREFIX) || k.startsWith(ACTIVITY_PREFIX));
  const activeHabits = state.habits.filter(h => !h.archived).length;
  const archivedHabits = state.habits.length - activeHabits;
  const snapshots = [
    inspectAutoBackupSlot(AUTOBACKUP_1, 'Latest snapshot'),
    inspectAutoBackupSlot(AUTOBACKUP_2, 'Previous snapshot')
  ];
  const timestamp = Number(localStorage.getItem(AUTOBACKUP_TIME) || 0);
  const appStorageBytes = appKeys.reduce((sum, key) => {
    const value = localStorage.getItem(key) || '';
    return sum + (key.length + value.length) * 2;
  }, 0);
  return {
    activeHabits,
    archivedHabits,
    completionMonths:keys.filter(k => k.startsWith(DATA_PREFIX)).length,
    activityMonths:keys.filter(k => k.startsWith(ACTIVITY_PREFIX)).length,
    noteCount:keys.filter(k => k.startsWith(NOTE_PREFIX)).length,
    appStorageBytes,
    latestBackupAt:Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null,
    validSnapshots:snapshots.filter(s => s.valid).length,
    snapshots:snapshots.map(s => ({
      key:s.key,label:s.label,available:s.available,valid:s.valid,
      habitCount:s.habitCount,activeHabits:s.activeHabits,archivedHabits:s.archivedHabits,
      completionMonths:s.completionMonths,activityMonths:s.activityMonths,noteCount:s.noteCount,sizeBytes:s.sizeBytes
    }))
  };
}
function formatBackupSize(bytes){
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return bytes + ' B';
  return (bytes / 1024).toFixed(1) + ' KB';
}
function restoreAutoBackupSlot(key, label){
  const snapshot = inspectAutoBackupSlot(key, label);
  if (!snapshot.valid || !snapshot.clean){
    showToast(snapshot.available ? 'This snapshot is damaged and cannot be restored' : 'No snapshot available');
    return false;
  }
  const description = snapshot.habitCount + ' habits, ' + snapshot.completionMonths + ' completion months and ' + snapshot.noteCount + ' notes';
  if (!confirm('Overwrite current data with ' + label.toLowerCase() + '?\nSnapshot contains ' + description + '. A safety snapshot of your current data will be created first.')) return false;
  if (!autoBackup()){
    alert('A safety backup could not be created. Restore was cancelled to protect your current data.');
    return false;
  }
  hideModal();
  applyImport(snapshot.clean);
  return true;
}
function restoreAutoBackup(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class:'sheet-header' },
    el('button', { class:'sheet-btn', type:'button', onclick:hideModal }, 'Cancel'),
    el('div', { class:'sheet-title' }, 'Backup Center'),
    el('button', { class:'sheet-btn primary', type:'button', onclick:hideModal }, 'Done')));
  c.appendChild(el('div', { class:'backup-center-intro' },
    'Review your two on-device restore points before replacing current data. A fresh safety snapshot is created before any restore.'));
  const slots = [
    inspectAutoBackupSlot(AUTOBACKUP_1, 'Latest snapshot'),
    inspectAutoBackupSlot(AUTOBACKUP_2, 'Previous snapshot')
  ];
  for (const slot of slots){
    const card = el('div', { class:'backup-snapshot-card' });
    const head = el('div', { class:'backup-snapshot-head' },
      el('div', { class:'backup-snapshot-title' }, slot.label),
      el('span', { class:'backup-snapshot-state ' + (slot.valid ? 'valid' : slot.available ? 'invalid' : 'empty') },
        slot.valid ? 'Verified' : slot.available ? 'Needs attention' : 'Not available'));
    card.appendChild(head);
    if (slot.valid){
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.activeHabits + ' active · ' + slot.archivedHabits + ' archived habits'));
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.completionMonths + ' completion months · ' + slot.noteCount + ' daily notes · ' + formatBackupSize(slot.sizeBytes)));
      const restore = el('button', { class:'btn secondary backup-restore-btn', type:'button' }, 'Restore ' + slot.label.toLowerCase());
      restore.onclick = () => restoreAutoBackupSlot(slot.key, slot.label);
      card.appendChild(restore);
    } else {
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.available ? 'This snapshot could not be validated. Your data has not been changed.' : 'There is no saved restore point in this slot.'));
    }
    c.appendChild(card);
  }
  showModal();
}

function loadSampleData(){
  if (state.habits.length > 0 && !confirm('Add sample habits on top of your existing ones?')) return;
  const today = todayDate();
  const samples = [
    { name: 'Drink water', icon: '💧', color: '#00C7BE', type: 'daily', timeOfDay: 'anytime' },
    { name: 'Read', icon: '📚', color: '#FF9500', type: 'daily', timeOfDay: 'evening' },
    { name: 'Exercise', icon: '💪', color: '#FF3B30', type: 'weekdays', timeOfDay: 'morning' }
  ];
  for (const s of samples){
    const id = newId();
    const h = {
      ...s, id,
      order: state.habits.length,
      startDate: formatLocalDate(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      customTarget: 4, specificDays: [1,2,3,4,5],
      archived: false, paused: false
    };
    state.habits.push(h);
    for (let i = 0; i < 14; i++){
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      if (!isScheduledOn(h, d)) continue;
      if (Math.random() > 0.2){
        const mask = loadMonth(h.id, d.getFullYear(), d.getMonth());
        saveMonth(h.id, d.getFullYear(), d.getMonth(), setBit(mask, d.getDate() - 1, 1));
        syncActivityCompletion(h, d, true);
      }
    }
  }
  saveMeta(); render();
  showToast('Sample data loaded ✓');
}

/* ---------- self-test ---------- */
function runSelfTest(){
  const results = [];
  const check = (name, cond) => results.push({ name, pass: !!cond });
  try {
    check('render defined', typeof render === 'function');
    check('checkAutoBackup defined', typeof checkAutoBackup === 'function');
    check('openThemePicker defined', typeof openThemePicker === 'function');
    check('openWeekStartPicker defined', typeof openWeekStartPicker === 'function');
    check('moveHabit defined', typeof moveHabit === 'function');
    check('newId defined', typeof newId === 'function');
    check('migrateAccent defined', typeof migrateAccent === 'function');
    check('applyAccent defined', typeof applyAccent === 'function');
    check('applyThemePreset defined', typeof applyThemePreset === 'function');
    check('injectThemeStyle defined', typeof injectThemeStyle === 'function');
    check('validateTheme defined', typeof validateTheme === 'function');
    check('buildThemeStyle defined', typeof buildThemeStyle === 'function');
    check('currentTimeSlot defined', typeof currentTimeSlot === 'function');
    check('isStandaloneMode defined', typeof isStandaloneMode === 'function');
    check('installState defined', typeof installState === 'function');
    check('computeBestDayOfWeek defined', typeof computeBestDayOfWeek === 'function');
    check('computeMostConsistent defined', typeof computeMostConsistent === 'function');
    check('downloadBlob defined', typeof downloadBlob === 'function');
    check('state has weekStart', typeof state.weekStart === 'number');
    check('COLORS length', COLORS.length === 10);
    check('TYPES includes custom_week', TYPES.includes('custom_week'));
    check('SLOT_ORDER has 4 slots', SLOT_ORDER.length === 4);
    check('snapshot exists', typeof localStorage.getItem(AUTOBACKUP_TIME) === 'string' || localStorage.getItem(AUTOBACKUP_TIME) === null);
    const fmt = formatLocalDate(new Date(2025, 0, 15));
    check('formatLocalDate', fmt === '2025-01-15');
    check('sanitizeName strips newlines', sanitizeName('a\nb') === 'a b');
    check('csvCell prefixes =', csvCell('=SUM(1+1)') === '"\'=SUM(1+1)"');
    check('icsEscape commas', icsEscape('a,b') === 'a\\,b');
    const id1 = newId(), id2 = newId();
    check('newId returns non-empty string', typeof id1 === 'string' && id1.length > 0);
    check('newId returns unique values', id1 !== id2);
    check('migrateAccent("#007AFF") → ""', migrateAccent('#007AFF') === '');
    check('migrateAccent("#007aff") → "" (case)', migrateAccent('#007aff') === '');
    check('migrateAccent("#FF0000") → keeps', migrateAccent('#FF0000') === '#FF0000');
    check('migrateAccent("bad") → ""', migrateAccent('bad') === '');
    check('validateTheme rejects null', validateTheme(null) === null);
    check('validateTheme rejects missing name', validateTheme({ light:{}, dark:{} }) === null);
    check('validateTheme accepts valid', validateTheme({ name:'X', light:{ bg:'#000000' }, dark:{ bg:'#FFFFFF' } }) !== null);
    check('validateTheme rejects bad hex', validateTheme({ name:'X', light:{ bg:'red' }, dark:{ bg:'#FFFFFF' } }) === null);
    check('validateTheme rejects url', validateTheme({ name:'X', light:{ bg:'url(evil)' }, dark:{ bg:'#FFFFFF' } }) === null);
    check('currentTimeSlot returns valid slot', ['morning','afternoon','evening'].includes(currentTimeSlot()));
    check('computeStreaks is pure (does not mutate graceUsed)', (() => {
      const snapshot = JSON.stringify(state.graceUsed);
      try { computeStreaks({ id:'__test__', type:'daily', startDate:'2025-01-01', paused:false, customTarget:4, specificDays:[] }, todayDate()); } catch(e) {}
      return JSON.stringify(state.graceUsed) === snapshot;
    })());
  } catch (e) {
    results.push({ name: 'throw during test: ' + e.message, pass: false });
  }
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.9);color:#fff;z-index:9999;padding:20px;overflow:auto;font-family:monospace;font-size:14px';
  overlay.appendChild(document.createTextNode('Self-test results (v' + APP_VERSION + ')'));
  overlay.appendChild(document.createElement('br'));
  overlay.appendChild(document.createElement('br'));
  for (const r of results){
    const line = document.createElement('div');
    line.style.color = r.pass ? '#34C759' : '#FF3B30';
    line.textContent = (r.pass ? '✓ ' : '✗ ') + r.name;
    overlay.appendChild(line);
  }
  overlay.onclick = () => overlay.remove();
  document.body.appendChild(overlay);
}

/* ---------- day rollover ---------- */
function checkDayRollover(){
  if (document.visibilityState !== 'visible') return;
  if (dayKey(todayDate()) !== _lastDayKey){
    _lastDayKey = dayKey(todayDate());
    _moreExpanded = false;
    _doneExpanded = false;
    autoBackup();
    render();
  }
}

/* ---------- init ---------- */
function init(){
  console.log(`Habit Tracker v${APP_VERSION} loaded`);
  loadMeta();
  migrateActivityHistory();
  applyTheme(state.theme || 'system');
  applyAccent(state.accentColor);
  injectThemeStyle(state.themePreset || 'default');
  checkAutoBackup();

  const params = new URLSearchParams(window.location.search);
  if (params.get('action') === 'add') setTimeout(() => openHabitForm(null), 300);
  if (params.get('selftest') === '1') setTimeout(runSelfTest, 300);

  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if ((state.theme || 'system') === 'system') applyTheme('system'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  } catch (e) {}

  document.querySelectorAll('#tabs .tab').forEach(t => {
    t.onclick = () => {
      currentView = t.dataset.view;
      if (currentView === 'today') { _moreExpanded = false; _doneExpanded = false; }
      render();
    };
  });
  document.getElementById('btnAdd').onclick = () => openHabitForm(null);
  document.querySelector('#modal .modal-backdrop').onclick = hideModal;
  document.addEventListener('keydown', handleModalKeydown);

  document.addEventListener('visibilitychange', checkDayRollover);
  setInterval(checkDayRollover, 60000);

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  render();

  if ('serviceWorker' in navigator){
    const updateBanner = document.getElementById('update-banner');
    const updateText = document.getElementById('update-text');
    let wasControlled = !!navigator.serviceWorker.controller;
    let updateCheckInProgress = false;

    const showUpdateAvailable = () => {
      updateText.textContent = 'A new version is ready. Refresh to update.';
      updateBanner.classList.remove('hidden');
    };

    // skipWaiting() activates the new worker immediately. Keep the page's
    // existing JavaScript running until the user taps Refresh, then reload
    // against the new worker and its freshly precached app shell.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (wasControlled) showUpdateAvailable();
      else wasControlled = true;
    });

    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
      const watchInstallingWorker = () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && wasControlled) showUpdateAvailable();
        });
      };

      reg.addEventListener('updatefound', watchInstallingWorker);
      watchInstallingWorker();

      // Ask the browser to revalidate sw.js immediately and whenever an
      // installed PWA is brought back to the foreground. This avoids waiting
      // for the browser's periodic service-worker update check.
      const checkForUpdates = () => {
        if (document.visibilityState !== 'visible' || updateCheckInProgress) return;
        updateCheckInProgress = true;
        reg.update()
          .catch(err => console.warn('SW update check failed', err))
          .finally(() => { updateCheckInProgress = false; });
      };

      checkForUpdates();
      document.addEventListener('visibilitychange', checkForUpdates);
      window.addEventListener('pageshow', checkForUpdates);
    }).catch(err => console.warn('SW failed', err));
  }
  document.getElementById('btnRefresh').onclick = () => window.location.reload();
}
// Expose internal logic only when an automated test explicitly opts in.
if (window.__HT_TEST__ === true) {
  window.__HT_TEST_API__ = {
    getState: () => state,
    setState: next => { state = next; _monthCache = new Map(); },
    resetMonthCache: () => { _monthCache = new Map(); },
    constants: {
      APP_VERSION, META_KEY, DATA_PREFIX, NOTE_PREFIX, ACTIVITY_PREFIX, TRACKING_TYPES, AUTOBACKUP_1,
      AUTOBACKUP_2, AUTOBACKUP_TIME, BACKUP_FAILED_FLAG,
      COLORS, HABIT_CATEGORIES, TYPES, SLOT_ORDER, STARTER_TEMPLATES
    },
    u8ToB64, b64ToU8, deriveKey, encryptData, decryptData,
    sanitizeColor, sanitizeCategory, migrateAccent, sanitizeName, newId, formatLocalDate,
    daysInMonth, getBit, setBit, getWeekStart, getWeekKey,
    loadMeta, sanitizeGraceUsed, migrateHabit, saveMeta, monthKey,
    noteKey, loadMonth, saveMonth, migrateActivityHistory, syncActivityCompletion, activityStore, sanitizeTrackingConfig, resolveTheme, applyTheme, applyAccent,
    isScheduledOn, expectedForMonth, expectedForWeek, completedInMonth,
    countDoneInRange, statusFor, pctFor, computeStreaks,
    sanitizeHabit, sanitizeImport, applyImport, collectExportSnapshot, csvCell, icsEscape,
    icsFold, rruleFor, validateTheme, buildThemeStyle,
    computeBestDayOfWeek, computeMostConsistent, computeYearActivity, computeWeekReview, filterTodayHabits, autoBackup,
    checkAutoBackup, inspectAutoBackupSlot, getBackupHealth, restoreAutoBackupSlot, restoreAutoBackup
  };
}

document.addEventListener('DOMContentLoaded', init);
})();));
      if (match){
        const y = parseInt(match[1], 10), m = parseInt(match[2], 10) - 1;
        const mask = parseInt(localStorage.getItem(k), 36);
        if (!Number.isFinite(mask)) continue;
        for (let d = 1; d <= daysInMonth(y, m); d++){
          if (getBit(mask, d - 1) === 1){
            const ds = formatLocalDate(new Date(y, m, d));
            const note = localStorage.getItem(noteKey(h.id, ds)) || '';
            csv += [csvCell(ds), csvCell(h.name), csvCell('Done'), csvCell(note), csvCell(h.timeOfDay || 'anytime')].join(',') + '\n';
          }
        }
      }
    }
  }
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `habits-${formatLocalDate(new Date())}.csv`);
  showToast('CSV Exported ✓');
}

/* ---------- ICS ---------- */
function icsEscape(s){
  return String(s).replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
}
function icsFold(line){
  if (line.length <= 75) return line;
  let out = line.slice(0, 75);
  let rest = line.slice(75);
  while (rest.length > 0){
    out += '\r\n ' + rest.slice(0, 74);
    rest = rest.slice(74);
  }
  return out;
}
function rruleFor(h){
  const dayMap = { 0:'SU', 1:'MO', 2:'TU', 3:'WE', 4:'TH', 5:'FR', 6:'SA' };
  switch (h.type){
    case 'daily': return 'FREQ=DAILY';
    case 'weekdays': return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    case 'weekend': return 'FREQ=WEEKLY;BYDAY=SA,SU';
    case 'weekly': return 'FREQ=WEEKLY;BYDAY=MO';
    case 'biweekly': return 'FREQ=WEEKLY;BYDAY=MO,TH';
    case 'triweekly': return 'FREQ=WEEKLY;BYDAY=MO,WE,FR';
    case 'fortnightly': return 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO';
    case 'custom_week': {
      const spreads = {
        1:['MO'], 2:['MO','TH'], 3:['MO','WE','FR'],
        4:['MO','TU','TH','FR'], 5:['MO','TU','WE','TH','FR'],
        6:['MO','TU','WE','TH','FR','SA'], 7:['MO','TU','WE','TH','FR','SA','SU']
      };
      const days = spreads[Math.max(1, Math.min(7, h.customTarget || 1))] || spreads[1];
      return `FREQ=WEEKLY;BYDAY=${days.join(',')}`;
    }
    case 'specific_days': {
      if (!h.specificDays || h.specificDays.length === 0) return 'FREQ=DAILY';
      return `FREQ=WEEKLY;BYDAY=${h.specificDays.map(d => dayMap[d]).join(',')}`;
    }
    default: return 'FREQ=DAILY';
  }
}
function exportICS(h){
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const startDate = h.startDate ? h.startDate.replace(/-/g, '') : formatLocalDate(now).replace(/-/g, '');
  const nextDay = new Date();
  nextDay.setDate(nextDay.getDate() + 1);
  const endDate = formatLocalDate(nextDay).replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Habit Tracker//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${h.id}@habit-tracker`,
    `DTSTAMP:${stamp}Z`,
    `DTSTART;VALUE=DATE:${startDate}`,
    `DTEND;VALUE=DATE:${endDate}`,
    icsFold(`SUMMARY:${icsEscape(h.name)}`),
    `RRULE:${rruleFor(h)}`,
    icsFold(`DESCRIPTION:${icsEscape('From Habit Tracker')}`),
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  const ics = lines.join('\r\n');
  const file = new File([new Blob([ics], { type: 'text/calendar' })], `${h.name.replace(/\s+/g, '_')}.ics`, { type: 'text/calendar' });
  if (navigator.share) navigator.share({ files: [file], title: 'Add Reminder' }).catch(() => {});
  else downloadBlob(file, file.name);
}

/* ---------- streak card with preview modal ---------- */
function openStreakCardModal(h){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Share Streak'),
    el('div', { class: 'sheet-btn primary', style: 'opacity:0;pointer-events:none' }, 'Share')));

  let currentTheme = 'gradient';
  let preparedFile = null;
  const today = todayDate();

  const previewWrap = el('div', { class: 'preview-wrap' });
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1080;
  canvas.style.maxWidth = '100%';
  canvas.style.height = 'auto';
  canvas.style.borderRadius = '8px';
  previewWrap.appendChild(canvas);
  c.appendChild(previewWrap);

  const streaks = computeStreaks(h, today);
  let doneCnt = 0, schedCnt = 0;
  for (let i = 0; i < 30; i++){
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    if (isScheduledOn(h, d)){
      schedCnt++;
      if (getBit(loadMonth(h.id, d.getFullYear(), d.getMonth()), d.getDate() - 1) === 1) doneCnt++;
    }
  }
  const pct30 = schedCnt > 0 ? Math.round(doneCnt / schedCnt * 100) : 0;

  function drawCard(theme){
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(2, 2);
    if (theme === 'gradient'){
      const grad = ctx.createLinearGradient(0, 0, 540, 540);
      grad.addColorStop(0, '#4F8CFF');
      grad.addColorStop(1, '#EC4899');
      ctx.fillStyle = grad;
    } else if (theme === 'dark'){
      ctx.fillStyle = '#1C1C1E';
    } else {
      ctx.fillStyle = '#FFFFFF';
    }
    ctx.fillRect(0, 0, 540, 540);
    const textColor = theme === 'light' ? '#000000' : '#FFFFFF';
    const accentColor = h.color;

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px -apple-system, sans-serif';
    ctx.fillText(h.name.slice(0, 20), 270, 55);

    ctx.font = 'bold 68px -apple-system, sans-serif';
    ctx.fillText(`🔥 ${streaks.current}`, 270, 130);
    ctx.font = '16px -apple-system, sans-serif';
    ctx.globalAlpha = 0.85;
    let subtitle = 'day streak';
    if (streaks.best > streaks.current) subtitle = `current · best ${streaks.best}`;
    ctx.fillText(subtitle, 270, 158);
    ctx.globalAlpha = 1;

    const gridX = 105, gridY = 195, cellSize = 30, gap = 6;
    for (let i = 0; i < 30; i++){
      const daysAgo = 29 - i;
      const d = new Date(today);
      d.setDate(d.getDate() - daysAgo);
      const row = Math.floor(i / 6);
      const col = i % 6;
      const x = gridX + col * (cellSize + gap);
      const y = gridY + row * (cellSize + gap);
      const done = getBit(loadMonth(h.id, d.getFullYear(), d.getMonth()), d.getDate() - 1) === 1;
      const scheduled = isScheduledOn(h, d);
      if (done && scheduled){
        ctx.fillStyle = accentColor;
      } else if (!scheduled){
        ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      } else {
        ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)';
      }
      const r = 6;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + cellSize - r, y);
      ctx.quadraticCurveTo(x + cellSize, y, x + cellSize, y + r);
      ctx.lineTo(x + cellSize, y + cellSize - r);
      ctx.quadraticCurveTo(x + cellSize, y + cellSize, x + cellSize - r, y + cellSize);
      ctx.lineTo(x + r, y + cellSize);
      ctx.quadraticCurveTo(x, y + cellSize, x, y + cellSize - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.fill();
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px -apple-system, sans-serif';
    ctx.fillText(`${pct30}%`, 270, 425);
    ctx.font = '13px -apple-system, sans-serif';
    ctx.globalAlpha = 0.85;
    ctx.fillText(`last 30 days · ${doneCnt}/${schedCnt} scheduled`, 270, 448);
    ctx.globalAlpha = 0.6;
    ctx.font = '11px -apple-system, sans-serif';
    ctx.fillText('Tracked with Habit Tracker', 270, 515);
    ctx.globalAlpha = 1;
  }

  function prepareFile(){
    return new Promise(resolve => {
      canvas.toBlob(blob => {
        preparedFile = new File([blob], 'streak.png', { type: 'image/png' });
        resolve();
      }, 'image/png');
    });
  }

  const themeRow = el('div', { class: 'theme-options' });
  const themeOpts = [
    { id: 'gradient', label: 'Gradient', bg: 'linear-gradient(135deg, #4F8CFF, #EC4899)' },
    { id: 'dark', label: 'Dark', bg: '#1C1C1E' },
    { id: 'light', label: 'Light', bg: '#FFFFFF' }
  ];
  const themeBtns = [];
  for (const opt of themeOpts){
    const b = el('button', {
      type: 'button',
      class: 'theme-opt' + (currentTheme === opt.id ? ' sel' : ''),
      style: `background:${opt.bg}`,
      'aria-label': opt.label
    });
    b._theme = opt.id;
    b.onclick = async () => {
      currentTheme = opt.id;
      themeBtns.forEach(btn => btn.classList.toggle('sel', btn._theme === opt.id));
      drawCard(currentTheme);
      await prepareFile();
    };
    themeBtns.push(b);
    themeRow.appendChild(b);
  }
  c.appendChild(themeRow);

  const shareBtn = el('button', { class: 'btn', type: 'button', style: 'margin-top:16px' }, 'Share');
  shareBtn.onclick = async () => {
    if (!preparedFile) return;
    if (navigator.canShare && navigator.canShare({ files: [preparedFile] })){
      try {
        await navigator.share({ files: [preparedFile], title: `${h.name} streak` });
      } catch (e) {}
    } else {
      downloadBlob(preparedFile, 'streak.png');
    }
  };
  c.appendChild(shareBtn);

  drawCard(currentTheme);
  prepareFile();
  showModal();
}
/* ---------- main render dispatcher ---------- */
function render(){
  _monthCache = new Map();
  _lastDayKey = dayKey(todayDate());
  const view = document.getElementById('view');
  view.innerHTML = '';
  if (currentView === 'today') renderToday(view);
  else if (currentView === 'stats') renderStats(view);
  else renderSettings(view);
  document.getElementById('viewTitle').textContent =
    currentView === 'today' ? 'Today' : currentView === 'stats' ? 'Stats' : 'Settings';
  document.querySelectorAll('#tabs .tab').forEach(t => {
    const active = t.dataset.view === currentView;
    t.classList.toggle('active', active);
    if (active) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
  document.getElementById('btnAdd').style.display = currentView === 'today' ? '' : 'none';
  if (localStorage.getItem(BACKUP_FAILED_FLAG)){
    localStorage.removeItem(BACKUP_FAILED_FLAG);
    setTimeout(() => showToast('⚠️ Auto-backup storage full — export to file', 'Export', openExportSheet), 600);
  }
}

function filterTodayHabits(habits, query = '', category = 'all'){
  const term = String(query || '').trim().toLowerCase();
  const selectedCategory = category === 'all' ? 'all' : sanitizeCategory(category);
  return habits.filter(h => {
    const habitCategory = sanitizeCategory(h.category);
    if (selectedCategory !== 'all' && habitCategory !== selectedCategory) return false;
    if (!term) return true;
    return String(h.name || '').toLowerCase().includes(term) ||
      habitCategory.toLowerCase().includes(term);
  });
}

function rerenderTodayFilters(focusId, cursorPosition){
  render();
  const control = document.getElementById(focusId);
  if (!control) return;
  control.focus();
  if (focusId === 'today-habit-search' && Number.isInteger(cursorPosition) && control.setSelectionRange){
    try { control.setSelectionRange(cursorPosition, cursorPosition); } catch (e) {}
  }
}

/* ---------- today ---------- */
function renderToday(view){
  const today = todayDate();
  const y = today.getFullYear(), m = today.getMonth();
  const active = state.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order);
  const archived = state.habits.filter(h => h.archived).sort((a, b) => a.order - b.order);
  const filteredActive = filterTodayHabits(active, todaySearchQuery, todayCategoryFilter);
  const filteredArchived = filterTodayHabits(archived, todaySearchQuery, todayCategoryFilter);

  if (active.length > 0 && (!state.lastBackupAt || (Date.now() - state.lastBackupAt > 7 * 86400000))){
    const banner = el('div', { class: 'backup-banner', role: 'button', tabindex: '0' },
      el('span', {}, '⚠️ Backup overdue'), el('span', {}, 'Tap to export'));
    banner.onclick = openExportSheet;
    banner.onkeydown = onKeyActivate(openExportSheet);
    view.appendChild(banner);
  }

  if (!active.length && !archived.length){
    view.appendChild(renderHero());
    view.appendChild(el('div', { class: 'empty' }, 'Start your first habit:'));
    const grid = el('div', { class: 'template-grid' });
    for (const t of STARTER_TEMPLATES){
      const btn = el('button', { class: 'template-btn', type: 'button' },
        el('span', {}, t.icon), el('span', {}, t.name));
      btn.onclick = () => {
        const h = { ...t, id: newId(), order: state.habits.length, startDate: formatLocalDate(new Date()), customTarget: 4, specificDays: [1,2,3,4,5], timeOfDay: 'anytime' };
        state.habits.push(h); saveMeta(); render(); fireConfetti();
      };
      grid.appendChild(btn);
    }
    view.appendChild(grid);
    return;
  }

  const schedToday = filteredActive.filter(h => isScheduledOn(h, today));
  const doneToday = schedToday.filter(h => getBit(loadMonth(h.id, y, m), today.getDate() - 1) === 1);

  view.appendChild(renderHero());

  const ring = renderTodayRing(active, today);
  ring.id = 'today-ring';
  view.appendChild(ring);

  const filterPanel = el('section', { class:'habit-filter-panel', 'aria-label':'Find habits' });
  const search = el('input', {
    id:'today-habit-search',
    type:'search',
    placeholder:'Search habits or categories',
    'aria-label':'Search habits by name or category',
    autocomplete:'off'
  });
  search.value = todaySearchQuery;
  search.addEventListener('input', () => {
    const cursor = search.selectionStart;
    todaySearchQuery = search.value;
    rerenderTodayFilters('today-habit-search', cursor);
  });
  const searchWrap = el('div', { class:'habit-filter-search' },
    el('label', { class:'sr-only', for:'today-habit-search' }, 'Search habits'),
    search);

  const categories = Array.from(new Set(state.habits.map(h => sanitizeCategory(h.category)))).sort();
  const categorySelect = el('select', {
    id:'today-habit-category',
    'aria-label':'Filter habits by category'
  });
  categorySelect.appendChild(el('option', { value:'all' }, 'All categories'));
  for (const category of categories){
    categorySelect.appendChild(el('option', { value:category }, category));
  }
  categorySelect.value = todayCategoryFilter;
  categorySelect.addEventListener('change', () => {
    todayCategoryFilter = categorySelect.value;
    rerenderTodayFilters('today-habit-category');
  });
  const categoryWrap = el('div', { class:'habit-filter-category' }, categorySelect);
  filterPanel.appendChild(searchWrap);
  filterPanel.appendChild(categoryWrap);

  const filtersActive = !!todaySearchQuery.trim() || todayCategoryFilter !== 'all';
  if (filtersActive){
    const clear = el('button', { class:'habit-filter-clear', type:'button' }, 'Clear filters');
    clear.onclick = () => {
      todaySearchQuery = '';
      todayCategoryFilter = 'all';
      rerenderTodayFilters('today-habit-search', 0);
    };
    filterPanel.appendChild(clear);
  }
  view.appendChild(filterPanel);

  if (filtersActive){
    const archivedSuffix = filteredArchived.length
      ? ' · ' + filteredArchived.length + ' archived match' + (filteredArchived.length === 1 ? '' : 'es')
      : '';
    view.appendChild(el('div', { class:'habit-filter-summary', role:'status', 'aria-live':'polite' },
      filteredActive.length + ' of ' + active.length + ' active habit' + (active.length === 1 ? '' : 's') + ' match' + archivedSuffix));
    if (!filteredActive.length && !filteredArchived.length){
      view.appendChild(el('div', { class:'habit-filter-empty' }, 'No habits match your search and category filter.'));
    } else if (filteredActive.length && !schedToday.length){
      view.appendChild(el('div', { class:'habit-filter-empty' }, 'No matching active habits are scheduled for today.'));
    }
  }

  const backfillSlot = el('div', { id: 'backfill-slot' });
  view.appendChild(backfillSlot);
  syncBackfillBtn(active, today);

  const current = currentTimeSlot();
  const pendingBySlot = { morning:[], afternoon:[], evening:[], anytime:[] };
  for (const h of schedToday){
    if (doneToday.includes(h)) continue;
    const slot = h.timeOfDay || 'anytime';
    pendingBySlot[slot].push(h);
  }

  const visibleSlots = [current, 'anytime'];
  const hiddenSlots = SLOT_ORDER.filter(s => !visibleSlots.includes(s) && pendingBySlot[s].length > 0);
  const totalHidden = hiddenSlots.reduce((n, s) => n + pendingBySlot[s].length, 0);

  for (const slot of visibleSlots){
    const habitsInSlot = pendingBySlot[slot];
    if (!habitsInSlot.length) continue;
    view.appendChild(el('div', { class: 'section-header' }, SLOT_LABELS[slot]));
    const grouped = el('div', { class: 'grouped' });
    for (const h of habitsInSlot) grouped.appendChild(renderHabitRow(h, today, y, m));
    view.appendChild(grouped);
  }

  if (totalHidden > 0){
    view.appendChild(el('button', {
      class: 'expander', type: 'button',
      onclick: () => { _moreExpanded = !_moreExpanded; render(); }
    }, _moreExpanded ? `▴ Hide ${totalHidden} more` : `▾ ${totalHidden} more today`));
    if (_moreExpanded){
      for (const slot of hiddenSlots){
        view.appendChild(el('div', { class: 'section-header' }, SLOT_LABELS[slot]));
        const grouped = el('div', { class: 'grouped' });
        for (const h of pendingBySlot[slot]) grouped.appendChild(renderHabitRow(h, today, y, m));
        view.appendChild(grouped);
      }
    }
  }

  if (doneToday.length > 0){
    view.appendChild(el('button', {
      class: 'expander', type: 'button', id: 'done-count-btn',
      onclick: () => { _doneExpanded = !_doneExpanded; render(); }
    }, (_doneExpanded ? '▴' : '▸') + ` Done today (${doneToday.length})`));
    if (_doneExpanded){
      const g = el('div', { class: 'grouped' });
      for (const h of doneToday) g.appendChild(renderHabitRow(h, today, y, m));
      view.appendChild(g);
    }
  }

  if (filteredArchived.length){
    if (!showArchived){
      const b = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:18px' }, `Show archived (${filteredArchived.length})`);
      b.onclick = () => { showArchived = true; render(); };
      view.appendChild(b);
    } else {
      view.appendChild(el('div', { class: 'section-header' }, 'Archived'));
      const g = el('div', { class: 'grouped' });
      for (const h of filteredArchived) g.appendChild(renderHabitRow(h, today, y, m));
      view.appendChild(g);
      const b = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:14px' }, 'Hide archived');
      b.onclick = () => { showArchived = false; render(); };
      view.appendChild(b);
    }
  }
}

/* No params — the previous signature (doneCount, totalCount, isEmpty) was
   vestigial. Layout B keeps the hero as greeting + date + quote only, no
   status pill; the ring below shows X of Y. */
function renderHero(){
  const h = new Date().getHours();
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const name = state.userName ? ', ' + state.userName : '';
  return el('div', { class: 'hero' },
    el('div', { class: 'hero-greeting' }, `${g}${name} ☀️`),
    el('div', { class: 'hero-date' }, new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })),
    el('div', { class: 'hero-quote' }, `“${QUOTES[Math.floor(Date.now() / 86400000) % QUOTES.length]}”`)
  );
}

function renderTodayRing(active, today){
  const y = today.getFullYear(), m = today.getMonth();
  const sched = active.filter(h => isScheduledOn(h, today));
  const done = sched.filter(h => getBit(loadMonth(h.id, y, m), today.getDate() - 1) === 1);
  const total = sched.length;
  const completed = done.length;
  const pct = total > 0 ? completed / total : 0;
  const r = 42, circ = 2 * Math.PI * r, offset = circ * (1 - pct);

  const card = el('div', { class: 'ring-card' });
  const wrap = el('div', { class: 'ring-wrap' });
  const ringSvg = svgNode('svg', { class:'ring-svg', viewBox:'0 0 100 100' });
  const defs = svgNode('defs');
  const gradient = svgNode('linearGradient', { id:'rgToday', x1:'0', y1:'0', x2:'1', y2:'1' });
  gradient.appendChild(svgNode('stop', { offset:'0%', 'stop-color':'#4F8CFF' }));
  gradient.appendChild(svgNode('stop', { offset:'100%', 'stop-color':'#EC4899' }));
  defs.appendChild(gradient);
  ringSvg.appendChild(defs);
  ringSvg.appendChild(svgNode('circle', { class:'ring-track', cx:'50', cy:'50', r }));
  ringSvg.appendChild(svgNode('circle', {
    class:'ring-progress', cx:'50', cy:'50', r,
    stroke:'url(#rgToday)', 'stroke-dasharray':circ, 'stroke-dashoffset':offset
  }));
  wrap.appendChild(ringSvg);
  wrap.appendChild(el('div', { class:'ring-center' },
    el('div', { class:'ring-pct' }, `${Math.round(pct * 100)}%`)
  ));
  card.appendChild(wrap);
  const text = el('div', { class: 'ring-text' },
    el('div', { class: 'ring-title' }, 'Today'),
    el('div', { class: 'ring-detail' }, total === 0 ? 'Rest day' : `${completed} of ${total} completed`)
  );
  card.appendChild(text);
  return card;
}

function renderHabitRow(h, today, y, m){
  const mask = loadMonth(h.id, y, m);
  const done = getBit(mask, today.getDate() - 1) === 1;
  const sched = isScheduledOn(h, today) && !h.archived;
  const c = completedInMonth(h, y, m);
  const e = expectedForMonth(h, y, m, today);
  const pct = pctFor(c, e);

  const row = el('div', { class: 'grouped-row' });
  row.dataset.habitId = h.id;
  // The habit opener and completion toggle are sibling buttons, never nested
  // interactive controls. Its name is derived from the visible row content.
  const openButton = el('button', { class: 'habit-open', type: 'button' },
    makeAvatar(h, false),
    el('div', { class: 'habit-main' },
      el('div', { class: 'habit-name' }, h.name),
      el('div', { class: 'habit-meta habit-row-meta' },
        el('span', { class: 'habit-category' }, sanitizeCategory(h.category)),
        el('span', {}, (pct != null ? `${c}/${e} · ` : '') + TYPE_LABELS[h.type]))
    )
  );
  openButton.onclick = (event) => {
    if (swiped) {
      event.preventDefault();
      event.stopPropagation();
      swiped = false;
      return;
    }
    openCalendar(h.id);
  };
  if (h.paused) openButton.appendChild(el('span', { class: 'pill amber' }, 'paused'));

  if (pct != null && statusFor(c, e) !== 'neutral'){
    openButton.appendChild(el('span', { class: 'pill ' + statusFor(c, e) }, pct + '%'));
  }
  row.appendChild(openButton);

  const toggle = el('button', {
    class: 'check' + (done ? ' on' : ''), type: 'button',
    style: done ? `background:${h.color};border-color:${h.color}` : `border-color:${h.color}`,
    disabled: !sched,
    'aria-label': done ? `Mark ${h.name} not done` : `Mark ${h.name} done`,
    'aria-pressed': done ? 'true' : 'false'
  });
  if (done) toggle.appendChild(checkmarkSvg());
  toggle.onclick = (ev) => { ev.stopPropagation(); toggleDay(h.id, today); };
  row.appendChild(toggle);

  let startX = 0, curX = 0, swiped = false;
  row.addEventListener('touchstart', e => { startX = e.touches[0].clientX; curX = 0; swiped = false; row.classList.add('swiping'); }, { passive: true });
  row.addEventListener('touchmove', e => {
    curX = e.touches[0].clientX - startX;
    if (Math.abs(curX) > 10){
      swiped = true;
      row.style.transform = `translateX(${Math.max(-80, Math.min(80, curX))}px)`;
      if (curX > 40) row.classList.add('swipe-done');
      if (curX < -40) row.classList.add('swipe-skip');
    }
  }, { passive: true });
  row.addEventListener('touchend', (e) => {
    row.classList.remove('swiping');
    if (Math.abs(curX) > 10) e.preventDefault();
    if (curX > 50 && !done) toggleDay(h.id, today);
    else if (curX < -50 && done) toggleDay(h.id, today);
    row.style.transform = '';
    row.classList.remove('swipe-done', 'swipe-skip');
    curX = 0;
    if (swiped) setTimeout(() => { swiped = false; }, 50);
  });
  return row;
}

function makeBackfillBtn(active, yest){
  const btn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:12px; padding:10px; font-size:14px' }, '↺ Log yesterday');
  btn.onclick = () => openQuickBackfill(active, yest);
  return btn;
}

function syncBackfillBtn(active, today){
  const y = today.getFullYear(), m = today.getMonth();
  const sched = active.filter(x => isScheduledOn(x, today));
  const done = sched.filter(x => getBit(loadMonth(x.id, y, m), today.getDate() - 1) === 1);
  const yest = new Date(today); yest.setDate(yest.getDate() - 1);
  const schedYest = active.filter(x => isScheduledOn(x, yest));
  const shouldShow = sched.length > 0 && done.length === sched.length && schedYest.length > 0;

  const slot = document.getElementById('backfill-slot');
  if (!slot) return;
  let btn = slot.querySelector('#backfill-btn');
  if (shouldShow && !btn){
    btn = makeBackfillBtn(active, yest);
    btn.id = 'backfill-btn';
    slot.appendChild(btn);
  } else if (!shouldShow && btn){
    btn.remove();
  }
}

function toggleDay(habitId, date){
  const h = state.habits.find(x => x.id === habitId);
  if (!h || h.archived || h.paused || !isScheduledOn(h, date)) return;
  const y = date.getFullYear(), m = date.getMonth(), idx = date.getDate() - 1;
  const mask = loadMonth(h.id, y, m);
  const wasDone = getBit(mask, idx) === 1;
  saveMonth(h.id, y, m, setBit(mask, idx, wasDone ? 0 : 1));
  syncActivityCompletion(h, date, !wasDone);
  haptic(12);

  const undo = () => { saveMonth(h.id, y, m, mask); syncActivityCompletion(h, date, wasDone); render(); };

  if (!wasDone){
    checkMilestone(h, date);
    const scheduled = state.habits.filter(x => !x.archived && isScheduledOn(x, date));
    const allDone = scheduled.length > 0 && scheduled.every(x => getBit(loadMonth(x.id, y, m), idx) === 1);
    if (allDone){
      fireConfetti();
      showToast('🎉 All done for today!', 'Undo', undo);
    } else {
      showToast(`✓ ${h.name}`, 'Undo', undo);
    }
  } else {
    showToast(`Unmarked ${h.name}`, 'Undo', undo);
  }

  /* Unconditional full render — the targeted-update path was removed because it
     could leave empty section headers, stale "Done today" counts, and
     mid-swipe click leaks. Perf cost is ~10–20 ms at 50 habits; acceptable. */
  render();
}

function openQuickBackfill(active, yest){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  const y = yest.getFullYear(), m = yest.getMonth(), idx = yest.getDate() - 1;
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: () => { hideModal(); render(); } }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Log Yesterday'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => { hideModal(); render(); } }, 'Done')
  ));
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  active.filter(h => isScheduledOn(h, yest)).forEach(h => {
    const done = getBit(loadMonth(h.id, y, m), idx) === 1;
    const row = el('div', { class: 'grouped-row' }, makeAvatar(h, true),
      el('div', { class: 'habit-main' }, el('div', { class: 'habit-name' }, h.name)));
    const check = el('button', { class: 'check' + (done ? ' on' : ''), type: 'button',
      style: done ? `background:${h.color};border-color:${h.color}` : `border-color:${h.color}` });
    if (done) check.appendChild(checkmarkSvg());
    /* Inline toggle — flip the checkbox in place instead of re-opening the
       modal, which previously re-attached listeners on every tap. */
    check.onclick = () => {
      const mask = loadMonth(h.id, y, m);
      const isDone = getBit(mask, idx) === 1;
      saveMonth(h.id, y, m, setBit(mask, idx, isDone ? 0 : 1));
      syncActivityCompletion(h, yest, !isDone);
      haptic(8);
      check.classList.toggle('on', !isDone);
      check.style.background = !isDone ? h.color : '';
      check.style.borderColor = h.color;
      check.replaceChildren();
      if (!isDone) check.appendChild(checkmarkSvg());
    };
    row.appendChild(check); g.appendChild(row);
  });
  c.appendChild(g);
  showModal();
}

/* ---------- insights ---------- */
function computeBestDayOfWeek(active, today){
  const dayStats = Array(7).fill(null).map(() => ({ scheduled: 0, done: 0 }));
  const start = new Date(today); start.setDate(start.getDate() - 90);
  const d = new Date(start);
  while (d <= today){
    const wd = d.getDay();
    const y = d.getFullYear(), m = d.getMonth(), idx = d.getDate() - 1;
    for (const h of active){
      if (isScheduledOn(h, d)){
        dayStats[wd].scheduled++;
        if (getBit(loadMonth(h.id, y, m), idx) === 1) dayStats[wd].done++;
      }
    }
    d.setDate(d.getDate() + 1);
  }
  let best = -1, bestRate = 0;
  for (let i = 0; i < 7; i++){
    if (dayStats[i].scheduled < 8) continue;
    const rate = dayStats[i].done / dayStats[i].scheduled;
    if (rate > bestRate){ bestRate = rate; best = i; }
  }
  if (best === -1) return null;
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  return { day: days[best], rate: Math.round(bestRate * 100) };
}

function computeMostConsistent(active, today){
  if (active.length < 2) return null;
  const start = new Date(today); start.setDate(start.getDate() - 90);
  let best = null;
  for (const h of active){
    const c = countDoneInRange(h, start, today);
    let s = 0;
    const d = new Date(start);
    while (d <= today){
      if (isScheduledOn(h, d)) s++;
      d.setDate(d.getDate() + 1);
    }
    if (s < 8) continue;
    const rate = c / s;
    if (!best || rate > best.rate) best = { habit: h, rate, c, s };
  }
  if (!best) return null;
  return { name: best.habit.name, pct: Math.round(best.rate * 100), c: best.c, s: best.s };
}

function renderInsights(view, active, today){
  const daysOfHistory = active.length ? Math.max(...active.map(h => {
    const hd = new Date(h.startDate + 'T00:00:00');
    return Math.floor((today - hd) / 86400000);
  })) : 0;
  if (daysOfHistory < 14) return;
  const bestDay = computeBestDayOfWeek(active, today);
  const mostCons = computeMostConsistent(active, today);
  if (!bestDay && !mostCons) return;
  const wrap = el('div', { class: 'insights' });
  if (bestDay){
    wrap.appendChild(el('div', { class: 'insight-card' },
      el('div', { class: 'insight-label' }, 'Best day'),
      el('div', { class: 'insight-value' }, bestDay.day),
      el('div', { class: 'insight-detail' }, `${bestDay.rate}% completion`)));
  }
  if (mostCons){
    wrap.appendChild(el('div', { class: 'insight-card' },
      el('div', { class: 'insight-label' }, 'Most consistent'),
      el('div', { class: 'insight-value' }, mostCons.name),
      el('div', { class: 'insight-detail' }, `${mostCons.pct}% · ${mostCons.c}/${mostCons.s}`)));
  }
  view.appendChild(wrap);
}

/* ---------- yearly consistency analytics ---------- */
function computeYearActivity(active, year, today){
  const days = [];
  const total = daysInMonth(year, 0) + Array.from({ length: 11 }, (_, i) => daysInMonth(year, i + 1)).reduce((sum, n) => sum + n, 0);
  let totalScheduled = 0, totalDone = 0, activeDays = 0;
  for (let index = 0; index < total; index++){
    const date = new Date(year, 0, index + 1);
    const future = date > today;
    let scheduled = 0, done = 0;
    if (!future){
      for (const h of active){
        if (!isScheduledOn(h, date)) continue;
        scheduled++;
        if (getBit(loadMonth(h.id, year, date.getMonth()), date.getDate() - 1) === 1) done++;
      }
    }
    const rate = scheduled ? done / scheduled : 0;
    const level = rate >= 1 && scheduled ? 4 : rate >= 0.75 ? 3 : rate >= 0.5 ? 2 : rate > 0 ? 1 : 0;
    if (scheduled){ totalScheduled += scheduled; totalDone += done; }
    if (done > 0) activeDays++;
    days.push({ date, scheduled, done, rate, level, future });
  }
  return {
    year, days, totalScheduled, totalDone, activeDays,
    completionRate: totalScheduled ? Math.round(totalDone / totalScheduled * 100) : 0
  };
}

function renderYearHeatmap(view, active, today){
  const year = today.getFullYear() + yearHeatmapOffset;
  const activity = computeYearActivity(active, year, today);
  const card = el('section', { class: 'year-card', 'aria-label': 'Yearly consistency overview' });
  const header = el('div', { class: 'year-card-header' });
  const title = el('div', { class: 'year-card-title' },
    el('strong', {}, String(year)),
    el('span', {}, 'Year in review'));
  const controls = el('div', { class: 'year-nav' });
  const prev = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Previous year' }, '‹');
  prev.onclick = () => { yearHeatmapOffset--; render(); };
  const next = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Next year' }, '›');
  next.disabled = year >= today.getFullYear();
  next.onclick = () => { if (year < today.getFullYear()){ yearHeatmapOffset++; render(); } };
  controls.appendChild(prev); controls.appendChild(next);
  header.appendChild(title); header.appendChild(controls); card.appendChild(header);

  const metrics = el('div', { class: 'year-metrics' },
    el('div', { class: 'year-metric' },
      el('strong', {}, String(activity.completionRate) + '%'),
      el('span', {}, 'Completion rate')),
    el('div', { class: 'year-metric' },
      el('strong', {}, activity.totalDone + '/' + activity.totalScheduled),
      el('span', {}, 'Habits completed')),
    el('div', { class: 'year-metric' },
      el('strong', {}, String(activity.activeDays)),
      el('span', {}, 'Active days')));
  card.appendChild(metrics);

  const layout = el('div', { class: 'year-grid-scroll', role: 'group', 'aria-label': year + ' daily completion heatmap', tabindex: '0' });
  const gridLayout = el('div', { class: 'year-grid-layout' });
  const labels = el('div', { class: 'year-weekday-labels', 'aria-hidden': 'true' });
  const weekdayNames = state.weekStart === 1 ? ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'] : ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  [1,3,5].forEach(i => labels.appendChild(el('span', {}, weekdayNames[i])));
  const grid = el('div', { class: 'year-grid' });
  const firstOffset = (new Date(year, 0, 1).getDay() - state.weekStart + 7) % 7;
  for (let i = 0; i < firstOffset; i++) grid.appendChild(el('span', { class: 'year-day empty', 'aria-hidden': 'true' }));
  for (const day of activity.days){
    const dateLabel = day.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const detail = day.future ? 'Not yet reached' : day.done + ' of ' + day.scheduled + ' scheduled habits completed';
    grid.appendChild(el('span', {
      class: 'year-day' + (day.future ? ' future' : ''),
      role: 'img',
      'data-level': String(day.level),
      title: dateLabel + ': ' + detail,
      'aria-label': dateLabel + ': ' + detail
    }));
  }
  gridLayout.appendChild(labels); gridLayout.appendChild(grid); layout.appendChild(gridLayout); card.appendChild(layout);
  const legend = el('div', { class: 'year-legend', 'aria-label': 'Completion legend' },
    el('span', {}, 'Less'),
    ...[0,1,2,3,4].map(level => el('span', { class: 'year-day-legend', 'data-level': String(level), 'aria-hidden': 'true' })),
    el('span', {}, 'More'));
  card.appendChild(legend);
  view.appendChild(card);
}

/* ---------- weekly review ---------- */
function computeWeekReview(active, weekStart, today){
  const start = new Date(weekStart);
  start.setHours(0,0,0,0);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const cutoff = today < end ? new Date(today) : end;
  cutoff.setHours(0,0,0,0);
  let totalExpected = 0, totalCompleted = 0;
  const dayKeys = new Set();
  const habits = [];

  for (const h of active){
    const perDaySchedule = ['daily','weekdays','weekend','specific_days'].includes(h.type);
    let expected = 0;
    if (perDaySchedule){
      const cursor = new Date(start);
      while (cursor <= cutoff){
        if (isScheduledOn(h, cursor)) expected++;
        cursor.setDate(cursor.getDate() + 1);
      }
    } else {
      const habitStart = new Date(h.startDate + 'T00:00:00');
      expected = !h.paused && habitStart <= cutoff ? expectedForWeek(h, start) : 0;
    }
    const rawCompleted = countDoneInRange(h, start, cutoff);
    const completed = expected > 0 ? Math.min(expected, rawCompleted) : 0;
    totalExpected += expected;
    totalCompleted += completed;

    if (expected > 0){
      const cursor = new Date(start);
      while (cursor <= cutoff){
        if (isScheduledOn(h, cursor) && getBit(loadMonth(h.id, cursor.getFullYear(), cursor.getMonth()), cursor.getDate() - 1) === 1){
          dayKeys.add(formatLocalDate(cursor));
        }
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    habits.push({
      id:h.id,
      name:h.name,
      category:sanitizeCategory(h.category),
      expected,
      completed,
      completionRate:expected ? Math.round(completed / expected * 100) : null,
      paused:!!h.paused
    });
  }

  const isCurrentWeek = start.getTime() === getWeekStart(today).getTime();
  return {
    start,
    end,
    cutoff,
    isCurrentWeek,
    totalExpected,
    totalCompleted,
    completionRate:totalExpected ? Math.round(totalCompleted / totalExpected * 100) : 0,
    activeDays:dayKeys.size,
    habits
  };
}

function renderWeeklyReview(view, active, today){
  const weekStart = getWeekStart(today);
  weekStart.setDate(weekStart.getDate() + weekReviewOffset * 7);
  const review = computeWeekReview(active, weekStart, today);
  const label = review.isCurrentWeek
    ? 'Week to date'
    : review.start.toLocaleDateString(undefined, { month:'short', day:'numeric' }) +
      ' – ' + review.end.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' });

  const card = el('section', { class:'week-review-card', 'aria-label':'Weekly habit review' });
  const header = el('div', { class:'week-review-header' },
    el('div', { class:'week-review-heading' },
      el('strong', {}, 'Weekly review'),
      el('span', {}, label)));
  const nav = el('div', { class:'week-review-nav' });
  const prev = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Previous week' }, '‹');
  prev.onclick = () => { weekReviewOffset--; render(); };
  const next = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Next week' }, '›');
  next.disabled = weekReviewOffset >= 0;
  next.onclick = () => { if (weekReviewOffset < 0){ weekReviewOffset++; render(); } };
  nav.appendChild(prev);
  nav.appendChild(next);
  header.appendChild(nav);
  card.appendChild(header);

  card.appendChild(el('div', { class:'week-review-note' },
    'Daily habits count scheduled days elapsed; weekly-frequency habits use their full weekly target.'));

  const metrics = el('div', { class:'week-review-metrics' },
    el('div', { class:'week-review-metric' },
      el('strong', {}, review.completionRate + '%'),
      el('span', {}, 'Target completion')),
    el('div', { class:'week-review-metric' },
      el('strong', {}, review.totalCompleted + '/' + review.totalExpected),
      el('span', {}, 'Completed / target')),
    el('div', { class:'week-review-metric' },
      el('strong', {}, String(review.activeDays)),
      el('span', {}, 'Active days')));
  card.appendChild(metrics);

  const list = el('div', { class:'week-review-list' });
  const sorted = review.habits.slice().sort((a,b) => {
    if (a.completionRate == null && b.completionRate == null) return a.name.localeCompare(b.name);
    if (a.completionRate == null) return 1;
    if (b.completionRate == null) return -1;
    return a.completionRate - b.completionRate || a.name.localeCompare(b.name);
  });
  for (const habit of sorted){
    const meta = habit.completionRate == null
      ? (habit.paused ? 'Paused' : 'No target this week')
      : habit.completed + '/' + habit.expected + ' · ' + habit.category;
    const row = el('div', { class:'week-review-row' },
      el('div', { class:'week-review-row-top' },
        el('div', { class:'week-review-habit' },
          el('strong', {}, habit.name),
          el('span', {}, meta)),
        el('span', { class:'week-review-percent' },
          habit.completionRate == null ? '—' : habit.completionRate + '%')));
    if (habit.completionRate != null){
      const track = el('div', { class:'week-review-track', role:'progressbar',
        'aria-label':habit.name + ' weekly completion',
        'aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(habit.completionRate) });
      track.appendChild(el('span', { style:'width:' + habit.completionRate + '%' }));
      row.appendChild(track);
    }
    list.appendChild(row);
  }
  card.appendChild(list);
  view.appendChild(card);
}

/* ---------- stats ---------- */
function renderStats(view){
  const today = todayDate();
  const active = state.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order);
  if (!active.length){
    view.appendChild(el('div', { class: 'empty' }, 'Add habits to see stats.'));
    return;
  }
  if (!heatmapState.y){ heatmapState.y = today.getFullYear(); heatmapState.m = today.getMonth(); }
  const y = heatmapState.y, m = heatmapState.m;

  view.appendChild(el('div', { class: 'section-header' },
    new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })));

  renderInsights(view, active, today);

  const card = el('div', { class: 'heatmap-card' });
  const nav = el('div', { class: 'heatmap-header' });
  const prev = el('button', { class: 'heatmap-nav', type: 'button', 'aria-label': 'Previous month' }, '‹');
  prev.onclick = () => { const d = new Date(y, m - 1, 1); heatmapState.y = d.getFullYear(); heatmapState.m = d.getMonth(); render(); };
  const next = el('button', { class: 'heatmap-nav', type: 'button', 'aria-label': 'Next month' }, '›');
  next.onclick = () => { const d = new Date(y, m + 1, 1); heatmapState.y = d.getFullYear(); heatmapState.m = d.getMonth(); render(); };
  nav.appendChild(prev);
  nav.appendChild(el('div', { class: 'heatmap-title' }, new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long' })));
  nav.appendChild(next);
  card.appendChild(nav);

  const grid = el('div', { class: 'heatmap-grid' });
  (state.weekStart === 1 ? ['M','T','W','T','F','S','S'] : ['S','M','T','W','T','F','S']).forEach(d => grid.appendChild(el('div', { class: 'heatmap-dow' }, d)));
  const first = new Date(y, m, 1);
  let offset = first.getDay() - state.weekStart; if (offset < 0) offset += 7;
  for (let i = 0; i < offset; i++) grid.appendChild(el('div', { class: 'heatmap-day empty' }));
  const dim = daysInMonth(y, m);
  for (let d = 1; d <= dim; d++){
    const date = new Date(y, m, d);
    let sched = 0, done = 0;
    for (const h of active){
      if (isScheduledOn(h, date)){ sched++; if (getBit(loadMonth(h.id, y, m), d - 1) === 1) done++; }
    }
    let level = 0;
    if (sched > 0 && done > 0){ const r = done / sched; level = done >= sched ? 4 : (r >= 0.66 ? 3 : r >= 0.33 ? 2 : 1); }
    grid.appendChild(el('div', { class: 'heatmap-day' + (date > today ? ' future' : '') + (isSameDay(date, today) ? ' today' : ''), 'data-level': String(level) }, String(d)));
  }
  card.appendChild(grid);
  view.appendChild(card);

  renderYearHeatmap(view, active, today);
  renderWeeklyReview(view, active, today);

  const categoryTotals = new Map();
  for (const h of active){
    const category = sanitizeCategory(h.category);
    const current = categoryTotals.get(category) || { done: 0, expected: 0 };
    current.done += completedInMonth(h, y, m);
    current.expected += expectedForMonth(h, y, m, today);
    categoryTotals.set(category, current);
  }
  view.appendChild(el('div', { class: 'section-header' }, 'By category'));
  const categoryGroup = el('div', { class: 'grouped' });
  for (const [category, totals] of [...categoryTotals.entries()].sort((a,b) => a[0].localeCompare(b[0]))){
    const row = el('div', { class: 'grouped-row no-press' },
      el('div', { class: 'category-mark', 'aria-hidden': 'true' }, category.slice(0,1)),
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, category),
        el('div', { class: 'habit-meta' }, totals.done + '/' + (totals.expected || '—') + ' scheduled completions')));
    const pct = pctFor(totals.done, totals.expected);
    if (pct != null) row.appendChild(el('span', { class: 'pill ' + statusFor(totals.done, totals.expected) }, pct + '%'));
    categoryGroup.appendChild(row);
  }
  view.appendChild(categoryGroup);

  view.appendChild(el('div', { class: 'section-header' }, 'By habit'));
  const grouped = el('div', { class: 'grouped' });
  active.forEach(h => {
    const c = completedInMonth(h, y, m), e = expectedForMonth(h, y, m, today), p = pctFor(c, e);
    const row = el('div', { class: 'grouped-row no-press' },
      makeAvatar(h, true),
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, h.name),
        el('div', { class: 'habit-meta' }, `${c}/${e || '—'} · ${TYPE_LABELS[h.type]}`)
      )
    );
    if (p != null) row.appendChild(el('span', { class: 'pill ' + statusFor(c, e) }, p + '%'));
    grouped.appendChild(row);
  });
  view.appendChild(grouped);
}

/* ---------- calendar ---------- */
function openCalendar(habitId){
  _focusRestore = document.activeElement;
  const h = state.habits.find(x => x.id === habitId);
  if (!h) return;
  const today = todayDate();
  let y = today.getFullYear(), m = today.getMonth();
  let selectedDate = new Date(today);

  function draw(){
    const c = document.getElementById('modal-content'); c.innerHTML = '';
    const s = computeStreaks(h, today);
    c.appendChild(el('div', { class: 'sheet-header' },
      el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
      el('div', { class: 'sheet-title', style: 'display:flex;align-items:center;gap:8px' },
        makeAvatar(h, true), document.createTextNode(h.name)),
      el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => { hideModal(); openHabitForm(h); } }, 'Edit')
    ));

    const acts = el('div', { class: 'row-actions' });
    const remBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '📅 Reminder');
    remBtn.onclick = () => exportICS(h);
    const shareBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '🔥 Share Streak');
    shareBtn.onclick = () => openStreakCardModal(h);
    acts.appendChild(remBtn); acts.appendChild(shareBtn);
    c.appendChild(acts);

    c.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;margin-top:14px' },
      `Current streak: ${s.current} · Best: ${s.best}`));

    const nav = el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:16px' });
    const prev = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month' }, '‹');
    prev.onclick = () => { m--; if (m < 0){ m = 11; y--; } selectedDate = new Date(y, m, 1); draw(); };
    const next = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month' }, '›');
    next.onclick = () => { m++; if (m > 11){ m = 0; y++; } selectedDate = new Date(y, m, 1); draw(); };
    nav.appendChild(prev);
    nav.appendChild(el('div', { style: 'flex:1;text-align:center;font-weight:600' },
      new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })));
    nav.appendChild(next);
    c.appendChild(nav);

    const monthLabel = new Date(y, m, 1).toLocaleDateString(undefined, { month:'long', year:'numeric' });
    const grid = el('div', { class:'cal', role:'group', 'aria-label': h.name + ' completion calendar, ' + monthLabel });
    (state.weekStart === 1 ? ['M','T','W','T','F','S','S'] : ['S','M','T','W','T','F','S']).forEach(d => grid.appendChild(el('div', { class: 'dow' }, d)));
    let off = new Date(y, m, 1).getDay() - state.weekStart; if (off < 0) off += 7;
    for (let i = 0; i < off; i++) grid.appendChild(el('div', { class: 'day empty' }));
    const dim = daysInMonth(y, m);
    for (let d = 1; d <= dim; d++){
      const date = new Date(y, m, d);
      const done = getBit(loadMonth(h.id, y, m), d - 1) === 1;
      const hasNote = !!localStorage.getItem(noteKey(h.id, formatLocalDate(date)));
      const isSelected = isSameDay(date, selectedDate);
      const scheduled = isScheduledOn(h, date);
      const dateLabel = date.toLocaleDateString(undefined, { weekday:'long', year:'numeric', month:'long', day:'numeric' });
      const stateLabel = [done ? 'completed' : 'not completed'];
      if (hasNote) stateLabel.push('has a note');
      if (!scheduled) stateLabel.push('not scheduled for this habit');
      if (date > today) stateLabel.push('future date');
      if (isSelected) stateLabel.push('selected');
      const cell = el('button', {
        type:'button',
        class: 'day' +
          (done ? ' done' : '') +
          (date > today ? ' future' : '') +
          (!scheduled ? ' off' : '') +
          (isSameDay(date, today) ? ' today' : '') +
          (hasNote ? ' has-note' : '') +
          (isSelected ? ' sel' : ''),
        style: done ? 'background:' + h.color : '',
        disabled: date > today || !scheduled,
        'aria-label': dateLabel + ', ' + stateLabel.join(', '),
        'aria-current': isSameDay(date, today) ? 'date' : null
      }, String(d));
      if (!cell.disabled){
        cell.onclick = () => {
          toggleDay(h.id, date);
          selectedDate = date;
          draw();
        };
      }
      grid.appendChild(cell);
    }
    c.appendChild(grid);

    const dateStr = formatLocalDate(selectedDate);
    const hasNote = !!localStorage.getItem(noteKey(h.id, dateStr));
    c.appendChild(el('div', { class: 'section-header', style: 'margin-top:20px' }, 'Daily Note'));
    c.appendChild(el('div', { class: 'habit-meta', style: 'margin-bottom:8px' },
      `Note for ${selectedDate.toDateString()}${hasNote ? ' · saved' : ''}`));
    const textarea = el('textarea', {
      rows: '2', placeholder: 'How did it go? Any blockers?',
      style: 'resize:none', 'aria-label': 'Daily note'
    });
    textarea.value = localStorage.getItem(noteKey(h.id, dateStr)) || '';
    const saveNoteBtn = el('button', {
      class: 'btn secondary', type: 'button', style: 'margin-top:10px; padding:10px'
    }, 'Save Note');
    saveNoteBtn.onclick = () => {
      const v = textarea.value.trim();
      if (v) localStorage.setItem(noteKey(h.id, dateStr), v);
      else localStorage.removeItem(noteKey(h.id, dateStr));
      showToast('Note saved');
      draw();
    };
    c.appendChild(textarea);
    c.appendChild(saveNoteBtn);
  }
  draw(); showModal();
}

/* ---------- habit form ---------- */
function openHabitForm(habit){
  _focusRestore = document.activeElement;
  const isEdit = !!habit;
  const draft = habit ? { ...habit, specificDays: habit.specificDays ? [...habit.specificDays] : [] } : {
    id: newId(),
    name: '', color: COLORS[state.habits.length % COLORS.length], type: 'daily',
    order: state.habits.reduce((mx, h) => Math.max(mx, h.order), -1) + 1,
    archived: false, icon: '', startDate: formatLocalDate(new Date()), paused: false,
    customTarget: 4, specificDays: [1,2,3,4,5], timeOfDay: 'anytime', category: 'Personal'
  };

  const QUICK_ICONS = ['📚','💪','💧','🧘','🏃','🍎','📝','🌱'];
  const c = document.getElementById('modal-content');
  c.innerHTML = '';

  const saveBtn = el('button', { class: 'sheet-btn primary', type: 'button' }, 'Save');
  const header = el('div', { class: 'sheet-header habit-form-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, isEdit ? 'Edit Habit' : 'New Habit'),
    saveBtn
  );
  c.appendChild(header);

  const nameLabel = el('label', { for: 'habit-form-name' }, 'Name');
  const nameInput = el('input', {
    id: 'habit-form-name',
    type: 'text',
    value: draft.name,
    placeholder: 'e.g. Read',
    maxlength: '40',
    autocomplete: 'off',
    enterkeyhint: 'done'
  });
  c.appendChild(nameLabel);
  c.appendChild(nameInput);

  const summary = el('div', {
    class: 'habit-config-summary',
    role: 'group',
    'aria-label': 'Habit settings'
  });
  const iconChip = el('button', {
    id: 'habit-summary-icon',
    class: 'habit-config-chip habit-icon-chip',
    type: 'button',
    'aria-controls': 'habit-panel-icon',
    'aria-expanded': 'false'
  });
  const iconPreview = el('span', { class: 'habit-summary-avatar', 'aria-hidden': 'true' });
  iconChip.appendChild(iconPreview);

  const scheduleChip = el('button', {
    id: 'habit-summary-schedule',
    class: 'habit-config-chip',
    type: 'button',
    'aria-controls': 'habit-panel-schedule',
    'aria-expanded': 'false'
  });
  const timeChip = el('button', {
    id: 'habit-summary-time',
    class: 'habit-config-chip',
    type: 'button',
    'aria-controls': 'habit-panel-time',
    'aria-expanded': 'false'
  });
  const categoryChip = el('button', {
    id: 'habit-summary-category',
    class: 'habit-config-chip',
    type: 'button',
    'aria-controls': 'habit-panel-category',
    'aria-expanded': 'false'
  });
  const colorChip = el('button', {
    id: 'habit-summary-color',
    class: 'habit-config-chip habit-color-chip',
    type: 'button',
    'aria-controls': 'habit-panel-color',
    'aria-expanded': 'false'
  });
  const colorDot = el('span', { class: 'habit-color-dot', 'aria-hidden': 'true' });
  colorChip.appendChild(colorDot);

  function addSummarySeparator(){
    summary.appendChild(el('span', { class: 'habit-config-separator', 'aria-hidden': 'true' }, '·'));
  }
  summary.appendChild(iconChip);
  summary.appendChild(scheduleChip);
  addSummarySeparator();
  summary.appendChild(timeChip);
  addSummarySeparator();
  summary.appendChild(categoryChip);
  addSummarySeparator();
  summary.appendChild(colorChip);

  let startChip = null;
  if (isEdit){
    startChip = el('button', {
      id: 'habit-summary-start',
      class: 'habit-config-chip',
      type: 'button',
      'aria-controls': 'habit-panel-start',
      'aria-expanded': 'false'
    }, 'Start date');
    summary.appendChild(startChip);
  }
  c.appendChild(summary);

  const schedulePanel = el('section', {
    id: 'habit-panel-schedule',
    class: 'habit-config-panel',
    'aria-label': 'Schedule options'
  });
  schedulePanel.hidden = true;
  const scheduleLabel = el('label', { for: 'habit-form-schedule' }, 'Schedule');
  const select = el('select', { id: 'habit-form-schedule' });
  for (const t of TYPES){
    const option = el('option', { value: t }, TYPE_LABELS[t]);
    if (draft.type === t) option.selected = true;
    select.appendChild(option);
  }
  schedulePanel.appendChild(scheduleLabel);
  schedulePanel.appendChild(select);

  const targetLabel = el('label', {
    class: 'sr-only',
    for: 'habit-form-target'
  }, 'Custom times per week');
  const targetInput = el('input', {
    id: 'habit-form-target',
    type: 'number',
    min: '1',
    max: '7',
    value: draft.customTarget
  });
  targetLabel.hidden = true;
  targetInput.hidden = true;
  schedulePanel.appendChild(targetLabel);
  schedulePanel.appendChild(targetInput);

  const daysLabel = el('label', { id: 'habit-form-days-label' }, 'Days');
  const daysWrap = el('div', {
    class: 'time-seg day-seg',
    role: 'group',
    'aria-labelledby': 'habit-form-days-label'
  });
  daysLabel.hidden = true;
  daysWrap.hidden = true;
  const dayLabels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const dayValues = [1,2,3,4,5,6,0];
  const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const dayBtns = [];
  for (let i = 0; i < dayValues.length; i++){
    const value = dayValues[i];
    const selected = (draft.specificDays || []).includes(value);
    const button = el('button', {
      type: 'button',
      class: selected ? 'sel' : '',
      'aria-pressed': String(selected),
      'aria-label': dayNames[value]
    }, dayLabels[i]);
    button._day = value;
    button.onclick = () => {
      let selectedDays = draft.specificDays || [];
      selectedDays = selectedDays.includes(value)
        ? selectedDays.filter(day => day !== value)
        : [...selectedDays, value];
      draft.specificDays = selectedDays;
      dayBtns.forEach(dayButton => {
        const isSelected = selectedDays.includes(dayButton._day);
        dayButton.classList.toggle('sel', isSelected);
        dayButton.setAttribute('aria-pressed', String(isSelected));
      });
      updateSummary();
    };
    dayBtns.push(button);
    daysWrap.appendChild(button);
  }
  schedulePanel.appendChild(daysLabel);
  schedulePanel.appendChild(daysWrap);

  function updateScheduleUI(){
    draft.type = select.value;
    const isCustom = select.value === 'custom_week';
    const isSpecific = select.value === 'specific_days';
    targetLabel.hidden = !isCustom;
    targetInput.hidden = !isCustom;
    daysLabel.hidden = !isSpecific;
    daysWrap.hidden = !isSpecific;
    updateSummary();
  }
  select.onchange = updateScheduleUI;
  targetInput.oninput = () => {
    draft.customTarget = Math.max(1, Math.min(7, parseInt(targetInput.value, 10) || 1));
    updateSummary();
  };

  const timePanel = el('section', {
    id: 'habit-panel-time',
    class: 'habit-config-panel',
    'aria-label': 'Time of day options'
  });
  timePanel.hidden = true;
  const timeLabel = el('label', { id: 'habit-form-time-label' }, 'Time of day');
  const timeSeg = el('div', {
    class: 'time-seg',
    id: 'time-of-day-segment',
    role: 'group',
    'aria-labelledby': 'habit-form-time-label'
  });
  const timeLabels = { morning:'AM', afternoon:'PM', evening:'Eve', anytime:'Any' };
  const timeNames = {
    morning:'AM (Morning)',
    afternoon:'PM (Afternoon)',
    evening:'Eve (Evening)',
    anytime:'Any time'
  };
  const timeBtns = [];
  for (const value of SLOT_ORDER){
    const selected = (draft.timeOfDay || 'anytime') === value;
    const button = el('button', {
      type: 'button',
      class: selected ? 'sel' : '',
      'aria-label': timeNames[value],
      'aria-pressed': String(selected),
      title: timeNames[value]
    }, timeLabels[value]);
    button._slot = value;
    button.onclick = () => {
      draft.timeOfDay = value;
      timeBtns.forEach(timeButton => {
        const isSelected = timeButton._slot === value;
        timeButton.classList.toggle('sel', isSelected);
        timeButton.setAttribute('aria-pressed', String(isSelected));
      });
      updateSummary();
    };
    timeBtns.push(button);
    timeSeg.appendChild(button);
  }
  timePanel.appendChild(timeLabel);
  timePanel.appendChild(timeSeg);

  const categoryPanel = el('section', {
    id: 'habit-panel-category',
    class: 'habit-config-panel',
    'aria-label': 'Category options'
  });
  categoryPanel.hidden = true;
  const categoryLabel = el('label', { for: 'habit-form-category' }, 'Category');
  const categorySelect = el('select', { id: 'habit-form-category' });
  for (const category of HABIT_CATEGORIES){
    const option = el('option', { value: category }, category);
    if (sanitizeCategory(draft.category) === category) option.selected = true;
    categorySelect.appendChild(option);
  }
  categorySelect.onchange = () => {
    draft.category = sanitizeCategory(categorySelect.value);
    updateSummary();
  };
  categoryPanel.appendChild(categoryLabel);
  categoryPanel.appendChild(categorySelect);

  const iconPanel = el('section', {
    id: 'habit-panel-icon',
    class: 'habit-config-panel',
    'aria-label': 'Icon options'
  });
  iconPanel.hidden = true;
  const iconLabel = el('label', { id: 'habit-form-icon-label' }, 'Icon');
  const iconWrap = el('div', {
    class: 'icon-grid habit-quick-icons',
    role: 'group',
    'aria-labelledby': 'habit-form-icon-label'
  });
  const iconOpts = [];
  const customInput = el('input', {
    id: 'habit-form-icon-custom',
    type: 'text',
    placeholder: 'Or type emoji',
    value: draft.icon && !QUICK_ICONS.includes(draft.icon) ? draft.icon : ''
  });

  function currentInitial(){
    return (draft.name.trim().charAt(0) || 'A').toLocaleUpperCase();
  }
  function setIcon(value){
    draft.icon = value;
    iconOpts.forEach(option => {
      const selected = option.val === value;
      option.el.classList.toggle('sel', selected);
      option.el.setAttribute('aria-pressed', String(selected));
    });
    customInput.value = value && !QUICK_ICONS.includes(value) ? value : '';
    updateSummary();
  }
  function makeIconButton(value, display){
    const button = el('button', {
      type: 'button',
      class: 'icon-option' + (draft.icon === value ? ' sel' : '') + (value === '' ? ' letter-opt' : ''),
      'aria-label': value === '' ? 'Initials (' + currentInitial() + ')' : value,
      'aria-pressed': String(draft.icon === value)
    }, display);
    button.onclick = () => setIcon(value);
    iconOpts.push({ el: button, val: value });
    return button;
  }
  iconWrap.appendChild(makeIconButton('', currentInitial()));
  QUICK_ICONS.forEach(value => iconWrap.appendChild(makeIconButton(value, value)));
  const customIconLabel = el('label', {
    class: 'sr-only',
    for: 'habit-form-icon-custom'
  }, 'Or type emoji');
  customInput.oninput = () => setIcon(customInput.value.trim());
  iconPanel.appendChild(iconLabel);
  iconPanel.appendChild(iconWrap);
  iconPanel.appendChild(customIconLabel);
  iconPanel.appendChild(customInput);

  const colorPanel = el('section', {
    id: 'habit-panel-color',
    class: 'habit-config-panel',
    'aria-label': 'Color options'
  });
  colorPanel.hidden = true;
  const colorLabel = el('label', { id: 'habit-form-color-label' }, 'Color');
  const swWrap = el('div', {
    class: 'swatches habit-color-swatches',
    role: 'group',
    'aria-labelledby': 'habit-form-color-label'
  });
  COLORS.forEach((color, index) => {
    const selected = draft.color === color;
    const button = el('button', {
      type: 'button',
      class: 'swatch' + (selected ? ' sel' : ''),
      style: 'background:' + color,
      'aria-label': COLOR_NAMES[index],
      'aria-pressed': String(selected)
    });
    button.onclick = () => {
      draft.color = color;
      swWrap.querySelectorAll('.swatch').forEach(swatch => {
        const isSelected = swatch === button;
        swatch.classList.toggle('sel', isSelected);
        swatch.setAttribute('aria-pressed', String(isSelected));
      });
      updateSummary();
    };
    swWrap.appendChild(button);
  });
  colorPanel.appendChild(colorLabel);
  colorPanel.appendChild(swWrap);

  let startPanel = null;
  let startInput = null;
  if (isEdit){
    startPanel = el('section', {
      id: 'habit-panel-start',
      class: 'habit-config-panel',
      'aria-label': 'Start date options'
    });
    startPanel.hidden = true;
    const label = el('label', { for: 'habit-form-start' }, 'Start date');
    startInput = el('input', {
      id: 'habit-form-start',
      type: 'date',
      value: draft.startDate
    });
    startInput.onchange = () => {
      draft.startDate = startInput.value;
      updateSummary();
    };
    startPanel.appendChild(label);
    startPanel.appendChild(startInput);
  }

  const panels = {
    schedule: schedulePanel,
    time: timePanel,
    category: categoryPanel,
    icon: iconPanel,
    color: colorPanel
  };
  const chips = {
    schedule: scheduleChip,
    time: timeChip,
    category: categoryChip,
    icon: iconChip,
    color: colorChip
  };
  if (isEdit){
    panels.start = startPanel;
    chips.start = startChip;
  }
  let activePanel = null;
  function togglePanel(key){
    activePanel = activePanel === key ? null : key;
    Object.keys(panels).forEach(panelKey => {
      const isOpen = panelKey === activePanel;
      panels[panelKey].hidden = !isOpen;
      chips[panelKey].setAttribute('aria-expanded', String(isOpen));
    });
  }
  Object.keys(chips).forEach(key => {
    chips[key].onclick = () => togglePanel(key);
  });

  function scheduleSummary(){
    if (draft.type === 'specific_days'){
      const names = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
      const selected = (draft.specificDays || []).map(day => day === 0 ? 6 : day - 1).sort((a,b) => a - b);
      if (selected.join(',') === '0,1,2,3,4') return 'Mon–Fri';
      if (selected.join(',') === '5,6') return 'Sat–Sun';
      return selected.map(index => names[index]).join(', ') || 'Choose days';
    }
    if (draft.type === 'custom_week') return (draft.customTarget || 4) + '×/week';
    if (draft.type === 'weekend') return 'Sat–Sun';
    return TYPE_LABELS[draft.type] || 'Daily';
  }
  function summaryTime(){
    return {
      morning:'Morning',
      afternoon:'Afternoon',
      evening:'Evening',
      anytime:'Any time'
    }[draft.timeOfDay || 'anytime'] || 'Any time';
  }
  function summaryDate(){
    if (!draft.startDate) return 'Start date';
    const parts = draft.startDate.split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return 'Start date';
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(undefined, {
      month:'short',
      day:'numeric'
    });
  }
  function updateSummary(){
    const letter = currentInitial();
    iconPreview.textContent = draft.icon || letter;
    iconChip.setAttribute('aria-label', draft.icon ? 'Icon: ' + draft.icon : 'Icon: Initials (' + letter + ')');
    iconOpts.forEach(option => {
      if (option.val === '') {
        option.el.textContent = letter;
        option.el.setAttribute('aria-label', 'Initials (' + letter + ')');
      }
    });
    const scheduleText = scheduleSummary();
    const timeText = summaryTime();
    const categoryText = draft.category || 'Personal';
    const colorIndex = COLORS.indexOf(draft.color);
    const colorText = colorIndex >= 0 ? COLOR_NAMES[colorIndex] : 'Custom';
    scheduleChip.textContent = scheduleText;
    scheduleChip.setAttribute('aria-label', 'Schedule: ' + scheduleText);
    timeChip.textContent = timeText;
    timeChip.setAttribute('aria-label', 'Time of day: ' + timeText);
    categoryChip.textContent = categoryText;
    categoryChip.setAttribute('aria-label', 'Category: ' + categoryText);
    colorChip.setAttribute('aria-label', 'Color: ' + colorText);
    colorDot.style.backgroundColor = draft.color;
    if (startChip) {
      startChip.textContent = 'Start: ' + summaryDate();
      startChip.setAttribute('aria-label', 'Start date: ' + summaryDate());
    }
  }

  c.appendChild(schedulePanel);
  c.appendChild(timePanel);
  c.appendChild(categoryPanel);
  c.appendChild(iconPanel);
  c.appendChild(colorPanel);
  if (startPanel) c.appendChild(startPanel);

  function saveHabit(){
    if (!nameInput.value.trim()) return;
    draft.name = sanitizeName(nameInput.value);
    draft.category = sanitizeCategory(categorySelect.value);
    draft.type = select.value;
    if (isEdit){
      const rawDate = startInput.value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) draft.startDate = rawDate;
    } else {
      draft.startDate = formatLocalDate(new Date());
    }
    if (draft.type === 'custom_week') {
      draft.customTarget = Math.max(1, Math.min(7, parseInt(targetInput.value, 10) || 1));
    }
    if (draft.type === 'specific_days' && (!draft.specificDays || draft.specificDays.length === 0)){
      showToast('Pick at least one day');
      return;
    }
    if (isEdit) state.habits[state.habits.findIndex(x => x.id === draft.id)] = draft;
    else state.habits.push(draft);
    saveMeta();
    hideModal();
    render();
  }
  saveBtn.onclick = saveHabit;
  nameInput.oninput = updateSummary;

  if (isEdit){
    const actions = el('div', { class: 'habit-edit-actions' });
    const reorder = el('div', { class: 'row-actions' });
    const up = el('button', { class: 'btn secondary', type: 'button' }, '↑ Move up');
    up.onclick = () => { moveHabit(draft.id, -1); hideModal(); render(); };
    const down = el('button', { class: 'btn secondary', type: 'button' }, '↓ Move down');
    down.onclick = () => { moveHabit(draft.id, 1); hideModal(); render(); };
    reorder.appendChild(up);
    reorder.appendChild(down);
    actions.appendChild(reorder);

    const pause = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px' }, draft.paused ? 'Resume' : 'Pause');
    pause.onclick = () => {
      const saved = state.habits.find(x => x.id === draft.id);
      if (!saved) return;
      saved.paused = !saved.paused;
      saveMeta(); hideModal(); render();
    };
    actions.appendChild(pause);

    const archive = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px' }, draft.archived ? 'Unarchive' : 'Archive');
    archive.onclick = () => {
      const saved = state.habits.find(x => x.id === draft.id);
      if (!saved) return;
      saved.archived = !saved.archived;
      saveMeta(); hideModal(); render();
    };
    actions.appendChild(archive);

    const del = el('button', { class: 'btn danger', type: 'button' }, 'Delete');
    del.onclick = () => {
      if (!confirm('Delete all history?')) return;
      state.habits = state.habits.filter(x => x.id !== draft.id);
      for (const key of Object.keys(localStorage)){
        if (key.startsWith(DATA_PREFIX + draft.id + ':') || key.startsWith(NOTE_PREFIX + draft.id + ':')) {
          localStorage.removeItem(key);
        }
      }
      saveMeta(); hideModal(); render();
    };
    actions.appendChild(del);
    c.appendChild(actions);
  }

  updateScheduleUI();
  updateSummary();
  showModal('#habit-form-name');
}
function moveHabit(id, dir){
  const sorted = state.habits.slice().sort((a, b) => a.order - b.order);
  const i = sorted.findIndex(h => h.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sorted.length) return;
  const tmp = sorted[i].order; sorted[i].order = sorted[j].order; sorted[j].order = tmp;
  sorted.forEach((h, k) => { h.order = k; });
  saveMeta(); render();
}

/* ---------- settings ---------- */
function renderSettings(view){
  view.appendChild(el('div', { class: 'section-header', style: 'margin-top:8px' }, 'Personalize'));
  const gp = el('div', { class: 'grouped' });

  const mkRow = (title, sub, fn) => {
    const r = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name', style: 'color:var(--text)' }, title),
        el('div', { class: 'habit-meta' }, sub)));
    r.onclick = fn; r.onkeydown = onKeyActivate(fn);
    return r;
  };

  gp.appendChild(mkRow(state.userName || 'Your Name',
    state.userName ? 'Tap to change' : 'Get a personalized greeting', openNameForm));

  const themeLabel = { system:'Match system', light:'Light', dark:'Dark' }[state.theme || 'system'];
  gp.appendChild(mkRow('Appearance', themeLabel, openThemePicker));

  const presetName = state.themePreset === 'custom' ? ((state.customTheme && state.customTheme.name) || 'Custom') :
    state.themePreset === 'default' ? 'Default' :
    (window.HABIT_THEMES && window.HABIT_THEMES[state.themePreset] && window.HABIT_THEMES[state.themePreset].name) || 'Default';
  gp.appendChild(mkRow('Theme', presetName, openThemePresetPicker));

  const weekLabel = state.weekStart === 1 ? 'Monday' : 'Sunday';
  gp.appendChild(mkRow('Week starts on', weekLabel, openWeekStartPicker));

  gp.appendChild(mkRow('Accent color',
    state.themePreset !== 'default' ? 'Using theme default' : (state.accentColor || 'Default'),
    openAccentPicker));

  gp.appendChild(mkRow('Streak Grace', state.graceEnabled ? '1 miss/week forgiven' : 'Off',
    () => { state.graceEnabled = !state.graceEnabled; saveMeta(); render(); }));
  view.appendChild(gp);

  view.appendChild(el('div', { class: 'section-header' }, 'Backup health'));
  const backupHealth = getBackupHealth();
  const latestBackupLabel = backupHealth.latestBackupAt
    ? new Date(backupHealth.latestBackupAt).toLocaleString()
    : 'No automatic snapshot recorded yet';
  const healthCard = el('div', { class:'backup-health-card' },
    el('div', { class:'backup-health-top' },
      el('strong', {}, backupHealth.validSnapshots + ' of 2 restore points verified'),
      el('span', { class:'backup-health-status ' + (backupHealth.validSnapshots > 0 ? 'valid' : 'empty') },
        backupHealth.validSnapshots > 0 ? 'Protected' : 'No valid snapshot')),
    el('div', { class:'backup-health-stats' },
      el('div', {}, el('strong', {}, String(backupHealth.activeHabits)), el('span', {}, 'Active habits')),
      el('div', {}, el('strong', {}, String(backupHealth.completionMonths)), el('span', {}, 'History months')),
      el('div', {}, el('strong', {}, String(backupHealth.noteCount)), el('span', {}, 'Daily notes'))),
    el('div', { class:'backup-health-footer' },
      el('span', {}, 'Latest snapshot'),
      el('strong', {}, latestBackupLabel)),
    el('div', { class:'backup-health-storage' },
      'Approx. app data stored on this device: ' + formatBackupSize(backupHealth.appStorageBytes)));
  view.appendChild(healthCard);

  view.appendChild(el('div', { class: 'section-header' }, 'Data & Backup'));
  const g1 = el('div', { class: 'grouped' });
  g1.appendChild(mkRow('Export JSON', 'Saves a file on this device', openExportSheet));
  g1.appendChild(mkRow('Import', 'Restore from file', importData));
  g1.appendChild(mkRow('Export CSV', 'For Excel / Sheets', exportCSV));
  g1.appendChild(mkRow('Restore Auto-Backup', 'Review and verify both restore points', restoreAutoBackup));
  g1.appendChild(mkRow('Load sample data', 'Add demo habits + history', loadSampleData));
  g1.appendChild(mkRow('Habit packs', 'Starter habit collections', openPackPicker));
  view.appendChild(g1);

  const instState = installState();
  if (instState !== 'unsupported'){
    view.appendChild(el('div', { class: 'section-header' }, 'Home Screen'));
    const g2 = el('div', { class: 'grouped' });
    let label, sub;
    if (instState === 'installed'){ label = 'Installed ✓'; sub = 'Running from home screen'; }
    else if (instState === 'chromium-ready'){ label = 'Install app'; sub = 'Add to home screen'; }
    else { label = 'Install app'; sub = 'How to add to home screen'; }
    g2.appendChild(mkRow(label, sub, triggerInstall));
    view.appendChild(g2);
  }

  const g3 = el('div', { class: 'grouped' });
  g3.appendChild(mkRow('Privacy', 'Our promise', openPrivacy));
  view.appendChild(g3);

  view.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;padding:28px 20px 8px' },
    `Version ${APP_VERSION} · Data stays on this device`));
}

/* ---------- install prompt ---------- */
function isStandaloneMode(){
  return window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator.standalone === true);
}
function isIOS(){
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true;
  if (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) return true;
  return false;
}
function installState(){
  if (isStandaloneMode()) return 'installed';
  if (deferredInstallPrompt) return 'chromium-ready';
  if (isIOS()) return 'ios-guide';
  return 'unsupported';
}
async function triggerInstall(){
  const s = installState();
  if (s === 'chromium-ready'){
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    showToast(outcome === 'accepted' ? 'Installed 🎉' : 'Install dismissed');
    render();
  } else if (s === 'ios-guide'){
    openIOSInstallGuide();
  } else if (s === 'installed'){
    showToast('Already installed ✓');
  }
}
function openIOSInstallGuide(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
    el('div', { class: 'sheet-title' }, 'Install Habit Tracker')));
  const iconDiv = el('div', { class: 'ios-share-icon', 'aria-hidden': 'true' }, installShareSvg());
  c.appendChild(iconDiv);
  const steps = el('div', { class: 'ios-steps' });
  ['Tap the Share button in Safari', 'Scroll and tap "Add to Home Screen"', 'Tap "Add" in the top right'].forEach((txt, i) => {
    steps.appendChild(el('div', { class: 'step' },
      el('div', { class: 'step-num' }, String(i + 1)),
      el('div', {}, txt)));
  });
  c.appendChild(steps);
  c.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;padding:10px 4px' },
    'Your habit data will already be waiting.'));
  showModal();
}

/* ---------- theme preset picker + validation + import ---------- */
const THEME_HEX = /^#[0-9A-Fa-f]{6}$/;
const THEME_ALPHA = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(?:0?\.\d+|0|1)\s*)?\)$/;
const THEME_COLOR_KEYS = ['bg','card','text','muted','blue','green','orange','red'];
const THEME_ALPHA_KEYS = ['sep','fill','tabbar-bg'];

function sanitizeThemeSettings(presetId, customTheme){
  const requested = typeof presetId === 'string' ? presetId : 'default';
  if (requested === 'default') return { themePreset: 'default', customTheme: null };
  if (requested === 'custom'){
    const validated = validateTheme(customTheme);
    return validated
      ? { themePreset: 'custom', customTheme: validated }
      : { themePreset: 'default', customTheme: null };
  }
  const presets = window.HABIT_THEMES;
  if (presets && Object.prototype.hasOwnProperty.call(presets, requested)){
    return { themePreset: requested, customTheme: null };
  }
  return { themePreset: 'default', customTheme: null };
}

function validateTheme(raw){
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 40) return null;
  if (!raw.light || !raw.dark || typeof raw.light !== 'object' || typeof raw.dark !== 'object' ||
      Array.isArray(raw.light) || Array.isArray(raw.dark)) return null;
  const out = { name: raw.name.trim(), light: {}, dark: {} };
  for (const mode of ['light', 'dark']){
    for (const k of THEME_COLOR_KEYS){
      const v = raw[mode][k];
      if (v !== undefined && (typeof v !== 'string' || !THEME_HEX.test(v))) return null;
      if (v !== undefined) out[mode][k] = v;
    }
    for (const k of THEME_ALPHA_KEYS){
      const v = raw[mode][k];
      if (v !== undefined && (typeof v !== 'string' ||
          (!THEME_HEX.test(v) && !THEME_ALPHA.test(v)))) return null;
      if (v !== undefined) out[mode][k] = v;
    }
    const gc = raw[mode].gradColors;
    if (gc !== undefined){
      if (!Array.isArray(gc) || gc.length < 2 || gc.length > 4) return null;
      if (!gc.every(c => typeof c === 'string' && THEME_HEX.test(c))) return null;
      out[mode].gradColors = [...gc];
    }
    if (Object.keys(out[mode]).length === 0) return null;
  }
  return out;
}
function buildThemeStyle(theme){
  const css = [];
  for (const mode of ['light', 'dark']){
    const p = theme[mode]; if (!p) continue;
    const rules = [];
    for (const k of THEME_COLOR_KEYS.concat(THEME_ALPHA_KEYS)){
      if (p[k]) rules.push(`--${k}:${p[k]};`);
    }
    if (p.gradColors && p.gradColors.length >= 2){
      const stops = p.gradColors.map((c, i) =>
        c + ' ' + Math.round(i * 100 / (p.gradColors.length - 1)) + '%').join(',');
      rules.push(`--grad:linear-gradient(135deg,${stops});`);
    }
    if (rules.length){
      css.push(':root' + (mode === 'dark' ? '[data-theme="dark"]' : '[data-theme="light"]') + '{' + rules.join('') + '}');
    }
  }
  return css.join('\n');
}
function injectThemeStyle(presetId){
  let style = document.getElementById('theme-override');
  if (!style){
    style = document.createElement('style');
    style.id = 'theme-override';
    document.head.appendChild(style);
  }
  if (presetId === 'default'){ style.textContent = ''; return; }
  let theme = null;
  if (presetId === 'custom') theme = validateTheme(state.customTheme);
  else if (window.HABIT_THEMES && Object.prototype.hasOwnProperty.call(window.HABIT_THEMES, presetId)) {
    theme = window.HABIT_THEMES[presetId];
  }
  if (!theme){ style.textContent = ''; return; }
  style.textContent = buildThemeStyle(theme);
}
function applyThemePreset(presetId){
  const themeSettings = sanitizeThemeSettings(presetId, state.customTheme);
  state.themePreset = themeSettings.themePreset;
  state.customTheme = themeSettings.customTheme;
  presetId = state.themePreset;
  if (presetId !== 'default'){
    state.accentColor = '';
    document.documentElement.style.removeProperty('--blue');
  }
  saveMeta();
  injectThemeStyle(presetId);
  render();
}
function openThemePresetPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Theme'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));

  const g = el('div', { class: 'grouped', style: 'margin:0' });

  const defaultRow = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
    el('div', { class: 'habit-main' }, el('div', { class: 'habit-name' }, 'Default')));
  if (state.themePreset === 'default' || !state.themePreset) defaultRow.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
  defaultRow.onclick = () => { applyThemePreset('default'); hideModal(); };
  defaultRow.onkeydown = onKeyActivate(defaultRow.onclick);
  g.appendChild(defaultRow);

  const themes = window.HABIT_THEMES || {};
  for (const [id, theme] of Object.entries(themes)){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' });
    const main = el('div', { class: 'habit-main' },
      el('div', { class: 'habit-name' }, theme.name));
    row.appendChild(main);
    const dots = el('div', { class: 'theme-dots' });
    const lp = theme.light;
    if (lp.bg) dots.appendChild(el('div', { class: 'theme-dot', style: `background:${lp.bg}; border:1px solid var(--sep)` }));
    if (lp.blue) dots.appendChild(el('div', { class: 'theme-dot', style: `background:${lp.blue}` }));
    if (lp.green) dots.appendChild(el('div', { class: 'theme-dot', style: `background:${lp.green}` }));
    row.appendChild(dots);
    if (state.themePreset === id) row.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px;margin-left:8px' }, '✓'));
    row.onclick = () => { applyThemePreset(id); hideModal(); };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }

  if (state.customTheme){
    const customRow = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, state.customTheme.name || 'Custom')));
    if (state.themePreset === 'custom') customRow.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
    customRow.onclick = () => { applyThemePreset('custom'); hideModal(); };
    customRow.onkeydown = onKeyActivate(customRow.onclick);
    g.appendChild(customRow);
  }
  c.appendChild(g);

  const importBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:16px' }, 'Import theme JSON…');
  importBtn.onclick = importThemeJSON;
  c.appendChild(importBtn);

  if (state.customTheme){
    const rmBtn = el('button', { class: 'btn danger', type: 'button', style: 'margin-top:10px' }, 'Remove custom theme');
    rmBtn.onclick = () => {
      state.customTheme = null;
      if (state.themePreset === 'custom') state.themePreset = 'default';
      saveMeta(); injectThemeStyle(state.themePreset); hideModal(); render();
      showToast('Custom theme removed');
    };
    c.appendChild(rmBtn);
  }
  showModal();
}
function importThemeJSON(){
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/json';
  input.addEventListener('change', () => {
    const file = input.files[0]; if (!file) return;
    if (file.size > 50 * 1024) { alert('Theme file too large (max 50KB).'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const clean = validateTheme(parsed);
        if (!clean) throw new Error('Invalid theme schema');
        state.customTheme = clean;
        state.themePreset = 'custom';
        state.accentColor = '';
        saveMeta();
        injectThemeStyle('custom');
        hideModal(); render();
        showToast(`Theme "${clean.name}" applied`);
      } catch (e) { alert('Theme import failed: ' + e.message); }
    };
    reader.readAsText(file);
  });
  input.click();
}

/* ---------- habit pack picker ---------- */
function openPackPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Habit packs'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));

  const packs = window.HABIT_PACKS || [];
  if (!packs.length){
    c.appendChild(el('div', { class: 'empty' }, 'No packs available'));
    showModal(); return;
  }
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  for (const p of packs){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, p.name),
        el('div', { class: 'habit-meta' }, p.description + ' · ' + p.habits.length + ' habits')));
    row.onclick = () => {
      const today = todayDate();
      let added = 0;
      for (const hDef of p.habits){
        /* Honour pack-defined customTarget / specificDays if present;
           fall back to the safe defaults otherwise. */
        const ct = Number.isInteger(hDef.customTarget)
          ? Math.max(1, Math.min(7, hDef.customTarget))
          : 4;
        const sd = Array.isArray(hDef.specificDays)
          ? hDef.specificDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6).slice(0, 7)
          : [1,2,3,4,5];
        const h = {
          name: hDef.name,
          icon: hDef.icon || '',
          color: hDef.color || COLORS[state.habits.length % COLORS.length],
          type: hDef.type || 'daily',
          timeOfDay: hDef.timeOfDay || 'anytime',
          customTarget: ct,
          specificDays: sd,
          id: newId(),
          order: state.habits.length,
          startDate: formatLocalDate(today),
          archived: false,
          paused: false
        };
        state.habits.push(h);
        added++;
      }
      saveMeta(); hideModal(); render();
      showToast(`Added ${added} habits from ${p.name}`);
    };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }
  c.appendChild(g);
  showModal();
}

/* ---------- existing pickers ---------- */
function openNameForm(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Your Name'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => {
      state.userName = sanitizeName(input.value);
      saveMeta(); hideModal(); render();
    }}, 'Save')));
  c.appendChild(el('label', {}, 'What should we call you?'));
  const input = el('input', { type: 'text', value: state.userName, maxlength: '30', placeholder: 'Your name' });
  c.appendChild(input);
  showModal();
  setTimeout(() => input.focus(), 60);
}

function openThemePicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Appearance'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  const opts = [
    { v: 'system', l: 'System', s: 'Follow phone setting' },
    { v: 'light', l: 'Light', s: 'Always light' },
    { v: 'dark', l: 'Dark', s: 'Always dark' }
  ];
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  for (const o of opts){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' },
        el('div', { class: 'habit-name' }, o.l),
        el('div', { class: 'habit-meta' }, o.s)));
    if ((state.theme || 'system') === o.v) row.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
    row.onclick = () => { applyTheme(o.v); hideModal(); render(); };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }
  c.appendChild(g);
  showModal();
}

function openWeekStartPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Week starts on'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  const opts = [{ v: 1, l: 'Monday' }, { v: 0, l: 'Sunday' }];
  const g = el('div', { class: 'grouped', style: 'margin:0' });
  for (const o of opts){
    const row = el('div', { class: 'grouped-row', role: 'button', tabindex: '0' },
      el('div', { class: 'habit-main' }, el('div', { class: 'habit-name' }, o.l)));
    if (state.weekStart === o.v) row.appendChild(el('span', { style: 'color:var(--blue);font-weight:700;font-size:18px' }, '✓'));
    row.onclick = () => { state.weekStart = o.v; saveMeta(); hideModal(); render(); };
    row.onkeydown = onKeyActivate(row.onclick);
    g.appendChild(row);
  }
  c.appendChild(g);
  showModal();
}

function openAccentPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Accent Color'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));
  c.appendChild(el('label', {}, 'Preset'));
  const grid = el('div', { class: 'accent-grid' });
  const displayed = state.accentColor || '#007AFF';
  ACCENT_COLORS.forEach(col => {
    const isSel = col.toLowerCase() === displayed.toLowerCase();
    const b = el('button', { type: 'button', class: 'accent-swatch' + (isSel ? ' sel' : ''), style: `background:${col}`, 'aria-label': `Accent ${col}` });
    b.onclick = () => { applyAccent(col); hideModal(); render(); };
    grid.appendChild(b);
  });
  c.appendChild(grid);
  c.appendChild(el('label', {}, 'Custom hex'));
  const custom = el('div', { class: 'accent-custom' });
  const input = el('input', { type: 'text', placeholder: '#007AFF', value: displayed, maxlength: '7' });
  const apply = el('button', { class: 'btn', type: 'button', style: 'width:auto;margin:0;padding:10px 20px' }, 'Apply');
  apply.onclick = () => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(input.value)){ alert('Use #RRGGBB'); return; }
    applyAccent(input.value); hideModal(); render();
  };
  custom.appendChild(input); custom.appendChild(apply);
  c.appendChild(custom);
  const reset = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:12px' }, 'Use default');
  reset.onclick = () => { applyAccent(''); hideModal(); render(); };
  c.appendChild(reset);
  showModal();
}

function openPrivacy(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
    el('div', { class: 'sheet-title' }, 'Privacy')));
  c.appendChild(el('div', { style: 'padding:20px;line-height:1.6' },
    el('h3', {}, '100% Private'),
    el('p', {}, 'This app has no servers. Your data lives only on this device.'),
    el('p', {}, 'Exports are plaintext unless you encrypt them. Encrypted exports use AES-GCM with PBKDF2 (100k iterations). Keep your password safe — we cannot recover it.')
  ));
  showModal();
}

/* ---------- backup restore & sample ---------- */
function inspectAutoBackupSlot(key, label){
  const raw = localStorage.getItem(key);
  if (!raw) return { key, label, available:false, valid:false, habitCount:0, activeHabits:0, archivedHabits:0, completionMonths:0, noteCount:0, sizeBytes:0, clean:null };
  try {
    const parsed = JSON.parse(raw);
    const clean = sanitizeImport(parsed);
    if (!clean) throw new Error('Invalid snapshot structure');
    const sourceHabitCount = parsed.meta.habits.length;
    const sourceDataCount = parsed.data && typeof parsed.data === 'object' ? Object.keys(parsed.data).length : 0;
    const sourceNoteCount = parsed.notes && typeof parsed.notes === 'object' ? Object.keys(parsed.notes).length : 0;
    const sourceActivityCount = parsed.activities && typeof parsed.activities === 'object' ? Object.keys(parsed.activities).length : 0;
    if (clean.meta.habits.length !== sourceHabitCount ||
        Object.keys(clean.data).length !== sourceDataCount ||
        Object.keys(clean.notes).length !== sourceNoteCount ||
        Object.keys(clean.activities).length !== sourceActivityCount) {
      throw new Error('Snapshot contains records that cannot be restored completely');
    }
    const activeHabits = clean.meta.habits.filter(h => !h.archived).length;
    const archivedHabits = clean.meta.habits.length - activeHabits;
    return {
      key, label, available:true, valid:true,
      habitCount:clean.meta.habits.length, activeHabits, archivedHabits,
      completionMonths:Object.keys(clean.data).length,
      activityMonths:Object.keys(clean.activities).length,
      noteCount:Object.keys(clean.notes).length,
      sizeBytes:raw.length * 2,
      clean
    };
  } catch (e) {
    return { key, label, available:true, valid:false, habitCount:0, activeHabits:0, archivedHabits:0, completionMonths:0, noteCount:0, sizeBytes:raw.length * 2, clean:null };
  }
}
function getBackupHealth(){
  const keys = Object.keys(localStorage);
  const appKeys = keys.filter(k => k === META_KEY || k === AUTOBACKUP_1 || k === AUTOBACKUP_2 ||
    k === AUTOBACKUP_TIME || k === BACKUP_FAILED_FLAG || k.startsWith(DATA_PREFIX) || k.startsWith(NOTE_PREFIX) || k.startsWith(ACTIVITY_PREFIX));
  const activeHabits = state.habits.filter(h => !h.archived).length;
  const archivedHabits = state.habits.length - activeHabits;
  const snapshots = [
    inspectAutoBackupSlot(AUTOBACKUP_1, 'Latest snapshot'),
    inspectAutoBackupSlot(AUTOBACKUP_2, 'Previous snapshot')
  ];
  const timestamp = Number(localStorage.getItem(AUTOBACKUP_TIME) || 0);
  const appStorageBytes = appKeys.reduce((sum, key) => {
    const value = localStorage.getItem(key) || '';
    return sum + (key.length + value.length) * 2;
  }, 0);
  return {
    activeHabits,
    archivedHabits,
    completionMonths:keys.filter(k => k.startsWith(DATA_PREFIX)).length,
    activityMonths:keys.filter(k => k.startsWith(ACTIVITY_PREFIX)).length,
    noteCount:keys.filter(k => k.startsWith(NOTE_PREFIX)).length,
    appStorageBytes,
    latestBackupAt:Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null,
    validSnapshots:snapshots.filter(s => s.valid).length,
    snapshots:snapshots.map(s => ({
      key:s.key,label:s.label,available:s.available,valid:s.valid,
      habitCount:s.habitCount,activeHabits:s.activeHabits,archivedHabits:s.archivedHabits,
      completionMonths:s.completionMonths,activityMonths:s.activityMonths,noteCount:s.noteCount,sizeBytes:s.sizeBytes
    }))
  };
}
function formatBackupSize(bytes){
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return bytes + ' B';
  return (bytes / 1024).toFixed(1) + ' KB';
}
function restoreAutoBackupSlot(key, label){
  const snapshot = inspectAutoBackupSlot(key, label);
  if (!snapshot.valid || !snapshot.clean){
    showToast(snapshot.available ? 'This snapshot is damaged and cannot be restored' : 'No snapshot available');
    return false;
  }
  const description = snapshot.habitCount + ' habits, ' + snapshot.completionMonths + ' completion months and ' + snapshot.noteCount + ' notes';
  if (!confirm('Overwrite current data with ' + label.toLowerCase() + '?\nSnapshot contains ' + description + '. A safety snapshot of your current data will be created first.')) return false;
  if (!autoBackup()){
    alert('A safety backup could not be created. Restore was cancelled to protect your current data.');
    return false;
  }
  hideModal();
  applyImport(snapshot.clean);
  return true;
}
function restoreAutoBackup(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class:'sheet-header' },
    el('button', { class:'sheet-btn', type:'button', onclick:hideModal }, 'Cancel'),
    el('div', { class:'sheet-title' }, 'Backup Center'),
    el('button', { class:'sheet-btn primary', type:'button', onclick:hideModal }, 'Done')));
  c.appendChild(el('div', { class:'backup-center-intro' },
    'Review your two on-device restore points before replacing current data. A fresh safety snapshot is created before any restore.'));
  const slots = [
    inspectAutoBackupSlot(AUTOBACKUP_1, 'Latest snapshot'),
    inspectAutoBackupSlot(AUTOBACKUP_2, 'Previous snapshot')
  ];
  for (const slot of slots){
    const card = el('div', { class:'backup-snapshot-card' });
    const head = el('div', { class:'backup-snapshot-head' },
      el('div', { class:'backup-snapshot-title' }, slot.label),
      el('span', { class:'backup-snapshot-state ' + (slot.valid ? 'valid' : slot.available ? 'invalid' : 'empty') },
        slot.valid ? 'Verified' : slot.available ? 'Needs attention' : 'Not available'));
    card.appendChild(head);
    if (slot.valid){
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.activeHabits + ' active · ' + slot.archivedHabits + ' archived habits'));
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.completionMonths + ' completion months · ' + slot.noteCount + ' daily notes · ' + formatBackupSize(slot.sizeBytes)));
      const restore = el('button', { class:'btn secondary backup-restore-btn', type:'button' }, 'Restore ' + slot.label.toLowerCase());
      restore.onclick = () => restoreAutoBackupSlot(slot.key, slot.label);
      card.appendChild(restore);
    } else {
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.available ? 'This snapshot could not be validated. Your data has not been changed.' : 'There is no saved restore point in this slot.'));
    }
    c.appendChild(card);
  }
  showModal();
}

function loadSampleData(){
  if (state.habits.length > 0 && !confirm('Add sample habits on top of your existing ones?')) return;
  const today = todayDate();
  const samples = [
    { name: 'Drink water', icon: '💧', color: '#00C7BE', type: 'daily', timeOfDay: 'anytime' },
    { name: 'Read', icon: '📚', color: '#FF9500', type: 'daily', timeOfDay: 'evening' },
    { name: 'Exercise', icon: '💪', color: '#FF3B30', type: 'weekdays', timeOfDay: 'morning' }
  ];
  for (const s of samples){
    const id = newId();
    const h = {
      ...s, id,
      order: state.habits.length,
      startDate: formatLocalDate(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      customTarget: 4, specificDays: [1,2,3,4,5],
      archived: false, paused: false
    };
    state.habits.push(h);
    for (let i = 0; i < 14; i++){
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      if (!isScheduledOn(h, d)) continue;
      if (Math.random() > 0.2){
        const mask = loadMonth(h.id, d.getFullYear(), d.getMonth());
        saveMonth(h.id, d.getFullYear(), d.getMonth(), setBit(mask, d.getDate() - 1, 1));
        syncActivityCompletion(h, d, true);
      }
    }
  }
  saveMeta(); render();
  showToast('Sample data loaded ✓');
}

/* ---------- self-test ---------- */
function runSelfTest(){
  const results = [];
  const check = (name, cond) => results.push({ name, pass: !!cond });
  try {
    check('render defined', typeof render === 'function');
    check('checkAutoBackup defined', typeof checkAutoBackup === 'function');
    check('openThemePicker defined', typeof openThemePicker === 'function');
    check('openWeekStartPicker defined', typeof openWeekStartPicker === 'function');
    check('moveHabit defined', typeof moveHabit === 'function');
    check('newId defined', typeof newId === 'function');
    check('migrateAccent defined', typeof migrateAccent === 'function');
    check('applyAccent defined', typeof applyAccent === 'function');
    check('applyThemePreset defined', typeof applyThemePreset === 'function');
    check('injectThemeStyle defined', typeof injectThemeStyle === 'function');
    check('validateTheme defined', typeof validateTheme === 'function');
    check('buildThemeStyle defined', typeof buildThemeStyle === 'function');
    check('currentTimeSlot defined', typeof currentTimeSlot === 'function');
    check('isStandaloneMode defined', typeof isStandaloneMode === 'function');
    check('installState defined', typeof installState === 'function');
    check('computeBestDayOfWeek defined', typeof computeBestDayOfWeek === 'function');
    check('computeMostConsistent defined', typeof computeMostConsistent === 'function');
    check('downloadBlob defined', typeof downloadBlob === 'function');
    check('state has weekStart', typeof state.weekStart === 'number');
    check('COLORS length', COLORS.length === 10);
    check('TYPES includes custom_week', TYPES.includes('custom_week'));
    check('SLOT_ORDER has 4 slots', SLOT_ORDER.length === 4);
    check('snapshot exists', typeof localStorage.getItem(AUTOBACKUP_TIME) === 'string' || localStorage.getItem(AUTOBACKUP_TIME) === null);
    const fmt = formatLocalDate(new Date(2025, 0, 15));
    check('formatLocalDate', fmt === '2025-01-15');
    check('sanitizeName strips newlines', sanitizeName('a\nb') === 'a b');
    check('csvCell prefixes =', csvCell('=SUM(1+1)') === '"\'=SUM(1+1)"');
    check('icsEscape commas', icsEscape('a,b') === 'a\\,b');
    const id1 = newId(), id2 = newId();
    check('newId returns non-empty string', typeof id1 === 'string' && id1.length > 0);
    check('newId returns unique values', id1 !== id2);
    check('migrateAccent("#007AFF") → ""', migrateAccent('#007AFF') === '');
    check('migrateAccent("#007aff") → "" (case)', migrateAccent('#007aff') === '');
    check('migrateAccent("#FF0000") → keeps', migrateAccent('#FF0000') === '#FF0000');
    check('migrateAccent("bad") → ""', migrateAccent('bad') === '');
    check('validateTheme rejects null', validateTheme(null) === null);
    check('validateTheme rejects missing name', validateTheme({ light:{}, dark:{} }) === null);
    check('validateTheme accepts valid', validateTheme({ name:'X', light:{ bg:'#000000' }, dark:{ bg:'#FFFFFF' } }) !== null);
    check('validateTheme rejects bad hex', validateTheme({ name:'X', light:{ bg:'red' }, dark:{ bg:'#FFFFFF' } }) === null);
    check('validateTheme rejects url', validateTheme({ name:'X', light:{ bg:'url(evil)' }, dark:{ bg:'#FFFFFF' } }) === null);
    check('currentTimeSlot returns valid slot', ['morning','afternoon','evening'].includes(currentTimeSlot()));
    check('computeStreaks is pure (does not mutate graceUsed)', (() => {
      const snapshot = JSON.stringify(state.graceUsed);
      try { computeStreaks({ id:'__test__', type:'daily', startDate:'2025-01-01', paused:false, customTarget:4, specificDays:[] }, todayDate()); } catch(e) {}
      return JSON.stringify(state.graceUsed) === snapshot;
    })());
  } catch (e) {
    results.push({ name: 'throw during test: ' + e.message, pass: false });
  }
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.9);color:#fff;z-index:9999;padding:20px;overflow:auto;font-family:monospace;font-size:14px';
  overlay.appendChild(document.createTextNode('Self-test results (v' + APP_VERSION + ')'));
  overlay.appendChild(document.createElement('br'));
  overlay.appendChild(document.createElement('br'));
  for (const r of results){
    const line = document.createElement('div');
    line.style.color = r.pass ? '#34C759' : '#FF3B30';
    line.textContent = (r.pass ? '✓ ' : '✗ ') + r.name;
    overlay.appendChild(line);
  }
  overlay.onclick = () => overlay.remove();
  document.body.appendChild(overlay);
}

/* ---------- day rollover ---------- */
function checkDayRollover(){
  if (document.visibilityState !== 'visible') return;
  if (dayKey(todayDate()) !== _lastDayKey){
    _lastDayKey = dayKey(todayDate());
    _moreExpanded = false;
    _doneExpanded = false;
    autoBackup();
    render();
  }
}

/* ---------- init ---------- */
function init(){
  console.log(`Habit Tracker v${APP_VERSION} loaded`);
  loadMeta();
  migrateActivityHistory();
  applyTheme(state.theme || 'system');
  applyAccent(state.accentColor);
  injectThemeStyle(state.themePreset || 'default');
  checkAutoBackup();

  const params = new URLSearchParams(window.location.search);
  if (params.get('action') === 'add') setTimeout(() => openHabitForm(null), 300);
  if (params.get('selftest') === '1') setTimeout(runSelfTest, 300);

  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if ((state.theme || 'system') === 'system') applyTheme('system'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  } catch (e) {}

  document.querySelectorAll('#tabs .tab').forEach(t => {
    t.onclick = () => {
      currentView = t.dataset.view;
      if (currentView === 'today') { _moreExpanded = false; _doneExpanded = false; }
      render();
    };
  });
  document.getElementById('btnAdd').onclick = () => openHabitForm(null);
  document.querySelector('#modal .modal-backdrop').onclick = hideModal;
  document.addEventListener('keydown', handleModalKeydown);

  document.addEventListener('visibilitychange', checkDayRollover);
  setInterval(checkDayRollover, 60000);

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  render();

  if ('serviceWorker' in navigator){
    const updateBanner = document.getElementById('update-banner');
    const updateText = document.getElementById('update-text');
    let wasControlled = !!navigator.serviceWorker.controller;
    let updateCheckInProgress = false;

    const showUpdateAvailable = () => {
      updateText.textContent = 'A new version is ready. Refresh to update.';
      updateBanner.classList.remove('hidden');
    };

    // skipWaiting() activates the new worker immediately. Keep the page's
    // existing JavaScript running until the user taps Refresh, then reload
    // against the new worker and its freshly precached app shell.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (wasControlled) showUpdateAvailable();
      else wasControlled = true;
    });

    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
      const watchInstallingWorker = () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && wasControlled) showUpdateAvailable();
        });
      };

      reg.addEventListener('updatefound', watchInstallingWorker);
      watchInstallingWorker();

      // Ask the browser to revalidate sw.js immediately and whenever an
      // installed PWA is brought back to the foreground. This avoids waiting
      // for the browser's periodic service-worker update check.
      const checkForUpdates = () => {
        if (document.visibilityState !== 'visible' || updateCheckInProgress) return;
        updateCheckInProgress = true;
        reg.update()
          .catch(err => console.warn('SW update check failed', err))
          .finally(() => { updateCheckInProgress = false; });
      };

      checkForUpdates();
      document.addEventListener('visibilitychange', checkForUpdates);
      window.addEventListener('pageshow', checkForUpdates);
    }).catch(err => console.warn('SW failed', err));
  }
  document.getElementById('btnRefresh').onclick = () => window.location.reload();
}
// Expose internal logic only when an automated test explicitly opts in.
if (window.__HT_TEST__ === true) {
  window.__HT_TEST_API__ = {
    getState: () => state,
    setState: next => { state = next; _monthCache = new Map(); },
    resetMonthCache: () => { _monthCache = new Map(); },
    constants: {
      APP_VERSION, META_KEY, DATA_PREFIX, NOTE_PREFIX, ACTIVITY_PREFIX, TRACKING_TYPES, AUTOBACKUP_1,
      AUTOBACKUP_2, AUTOBACKUP_TIME, BACKUP_FAILED_FLAG,
      COLORS, HABIT_CATEGORIES, TYPES, SLOT_ORDER, STARTER_TEMPLATES
    },
    u8ToB64, b64ToU8, deriveKey, encryptData, decryptData,
    sanitizeColor, sanitizeCategory, migrateAccent, sanitizeName, newId, formatLocalDate,
    daysInMonth, getBit, setBit, getWeekStart, getWeekKey,
    loadMeta, sanitizeGraceUsed, migrateHabit, saveMeta, monthKey,
    noteKey, loadMonth, saveMonth, migrateActivityHistory, syncActivityCompletion, activityStore, sanitizeTrackingConfig, resolveTheme, applyTheme, applyAccent,
    isScheduledOn, expectedForMonth, expectedForWeek, completedInMonth,
    countDoneInRange, statusFor, pctFor, computeStreaks,
    sanitizeHabit, sanitizeImport, applyImport, collectExportSnapshot, csvCell, icsEscape,
    icsFold, rruleFor, validateTheme, buildThemeStyle,
    computeBestDayOfWeek, computeMostConsistent, computeYearActivity, computeWeekReview, filterTodayHabits, autoBackup,
    checkAutoBackup, inspectAutoBackupSlot, getBackupHealth, restoreAutoBackupSlot, restoreAutoBackup
  };
}

document.addEventListener('DOMContentLoaded', init);
})();