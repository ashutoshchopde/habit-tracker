(() => {
'use strict';

const META_KEY = 'ht:meta:v1';
const DATA_PREFIX = 'ht:d:';
const NOTE_PREFIX = 'ht:n:';
const ACTIVITY_PREFIX = 'ht:a:';
const GOAL_PREFIX = 'ht:g:';
const AUTOBACKUP_1 = 'ht:autobackup_1';
const AUTOBACKUP_2 = 'ht:autobackup_2';
const AUTOBACKUP_TIME = 'ht:autobackup_time';
const BACKUP_FAILED_FLAG = 'ht:backup_failed';
const STATS_PREFERENCES_KEY = 'ht:stats_preferences:v1';
const QUICK_LOG_FAVORITES_KEY = 'ht:quick_log_favorites:v1';
const MAX_QUICK_LOG_FAVORITES = 4;
const THEME_CACHE_KEY = 'ht:theme:v1';
const APP_DATA_SCHEMA_VERSION = 32;
const FIRST_RUN_COMPLETED_KEY = 'ht:onboarding:completed:v1';
const TOAST_DURATION_MS = 3000;
const MAX_IMPORT_ENTRIES = 5000;
const MAX_NOTE_LENGTH = 2000;

// Muted pastel accents make habit colours softer while retaining clear hue distinctions.
const COLORS = ['#E7B0B8','#F0C7A1','#EBDD9D','#B9D0B0','#AFCFC5','#B7CDE3','#BCC3E6','#CBBBE5','#E2BED3','#C6C4BD'];
const HABIT_CATEGORIES = ['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'];
/* Accessible names for the habit colour swatches, in COLORS order. */
const COLOR_NAMES = ['Rose','Peach','Butter','Sage','Mint','Sky','Periwinkle','Lavender','Blush','Stone'];
const ACCENT_COLORS = ['#007AFF','#34C759','#FF9500','#FF3B30','#AF52DE','#FF2D55','#00C7BE','#5856D6'];
const TYPE_LABELS = {
  daily:'Daily', weekdays:'Mon–Fri', weekend:'Weekends',
  weekly:'1×/week', biweekly:'2×/week', triweekly:'3×/week', fortnightly:'Once/2 weeks',
  custom_week:'Custom (N/week)', specific_days:'Specific Days'
};
const TYPES = Object.keys(TYPE_LABELS);
const TIME_OF_DAY_OPTIONS = Object.freeze([
  { value:'morning', label:'Morning', icon:'🌅', description:'Start your day' },
  { value:'afternoon', label:'Afternoon', icon:'☀️', description:'Midday focus' },
  { value:'evening', label:'Evening', icon:'🌆', description:'Wind down' },
  { value:'anytime', label:'Anytime', icon:'✨', description:'No fixed schedule' }
]);
const TIME_OF_DAY_BY_VALUE = Object.freeze(Object.fromEntries(
  TIME_OF_DAY_OPTIONS.map(option => [option.value, option])
));
const SLOT_ORDER = TIME_OF_DAY_OPTIONS.map(option => option.value);
const TRACKING_TYPES = ['binary','quantitative','timer'];
const {TEXT_SIZE_OPTIONS,TEXT_SIZE_MODES} = window.SettingsModel;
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

function createEmptyAppState(){
  return {
    version:APP_DATA_SCHEMA_VERSION, habits:[], userName:'', theme:'system',
    weekStart:1, lastBackupAt:null, accentColor:'',
    textSize:'standard', textSizeMode:'manual', hapticsEnabled:true,
    graceEnabled:false, graceUsed:{},
    activityMigrationVersion:0,
    themePreset:'default', customTheme:null
  };
}
let state = createEmptyAppState();
const activityStore = window.HabitActivityStore.createActivityStore(window.HabitStorage);
const goalStore = window.HabitGoalStore.createGoalStore(window.HabitStorage);
const backupStore = window.HabitBackupStore.createBackupStore(window.HabitStorage,{
  latestKey:AUTOBACKUP_1,
  previousKey:AUTOBACKUP_2,
  timestampKey:AUTOBACKUP_TIME,
  failedKey:BACKUP_FAILED_FLAG
});
const backupInspector = window.HabitBackupInspector.createBackupInspector(
  window.HabitStorage,
  sanitizeImport,
  {
    metaKey:META_KEY,
    latestKey:AUTOBACKUP_1,
    previousKey:AUTOBACKUP_2,
    timestampKey:AUTOBACKUP_TIME,
    failedKey:BACKUP_FAILED_FLAG,
    dataPrefix:DATA_PREFIX,
    notePrefix:NOTE_PREFIX,
    activityPrefix:ACTIVITY_PREFIX,
    goalPrefix:GOAL_PREFIX
  }
);
let currentView = 'today';
let firstRunPending = false;
let showArchived = false;
let heatmapState = { y: 0, m: 0 };
let yearHeatmapOffset = 0;
let weekReviewOffset = 0;
let _monthCache = new Map();
let _lastDayKey = '';
let _focusRestore = null;
let _modalViewportCleanup = null;
let _moreExpanded = false;
let _doneExpanded = false;
let todaySearchQuery = '';
let todayCategoryFilter = 'all';
let todayDateOffset = 0;
let todayFiltersOpen = false;
let todayCarouselIndex = null;
let todayCarouselSlotKey = null;
let _titleObserver = null;
let _scrollEdgeObserver = null;
let _titleScrollRoot = null;
let _titleScrollHandler = null;
let _titleScrollIntentCleanup = null;
let statsTab = 'overview';
let statsPreferences = {
  monthlyCollapsed:true, yearlyCollapsed:true, weeklyCollapsed:true,
  categoriesCollapsed:true, sort:'attention'
};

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
const {
  u8ToB64,b64ToU8,deriveKey,encryptData,decryptData
} = window.HabitBackupCrypto;

/* ---------- helpers ---------- */
function sanitizeColor(c) { return (typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c)) ? c : COLORS[0]; }
function migrateAccent(raw){
  return window.SettingsModel.migrateAccent(raw);
}
function sanitizeTextSize(value){
  return window.SettingsModel.sanitizeTextSize(value);
}
function textSizeOption(value){
  return window.SettingsModel.textSizeOption(value);
}
function sanitizeTextSizeMode(value){
  return window.SettingsModel.sanitizeTextSizeMode(value);
}
function supportsSystemTextSize(){
  return Boolean(window.CSS && typeof window.CSS.supports === 'function' &&
    window.CSS.supports('font','-apple-system-body'));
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
const DATE_FORMATTER_CACHE = new Map();
function formatDate(value, options = {}, locale){
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const cleanOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const requestedLocale = typeof locale === 'string' && locale.trim() ? locale.trim() : undefined;
  const cacheKey = JSON.stringify([requestedLocale || '',cleanOptions]);
  let formatter = DATE_FORMATTER_CACHE.get(cacheKey);
  if (!formatter){
    try {
      formatter = new Intl.DateTimeFormat(requestedLocale,cleanOptions);
    } catch (error) {
      // An invalid optional locale should never break the habit-tracking UI.
      formatter = new Intl.DateTimeFormat(undefined,cleanOptions);
    }
    if (DATE_FORMATTER_CACHE.size >= 32){
      DATE_FORMATTER_CACHE.delete(DATE_FORMATTER_CACHE.keys().next().value);
    }
    DATE_FORMATTER_CACHE.set(cacheKey,formatter);
  }
  return formatter.format(date);
}
function formatDateTime(value, locale){
  return formatDate(value,{},locale);
}
function getWeekdayLabels(weekStart = state.weekStart, width = 'short', locale){
  const firstDay = Number(weekStart) === 0 ? 0 : 1;
  const style = ['long','short','narrow'].includes(width) ? width : 'short';
  // 7 January 2024 is a Sunday; offset from it to avoid locale/time-zone drift.
  return Array.from({length:7},(_,index) => {
    const dayOfWeek = (firstDay + index) % 7;
    return formatDate(new Date(2024,0,7 + dayOfWeek),{weekday:style},locale);
  });
}
function todayDate() { const d = new Date(); d.setHours(0,0,0,0); return d; }
function dayKey(d) { return formatLocalDate(d); }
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
    const raw = window.HabitStorage.getItem(META_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.habits)) return;
    const themeSettings = sanitizeThemeSettings(parsed.themePreset,parsed.customTheme);
    const themeSettingsChanged = parsed.themePreset !== themeSettings.themePreset ||
      JSON.stringify(parsed.customTheme == null ? null : parsed.customTheme) !== JSON.stringify(themeSettings.customTheme);
    const preferences = window.SettingsModel.sanitizeAppPreferences(
      parsed,themeSettings,sanitizeName
    );
    state = {
      version:APP_DATA_SCHEMA_VERSION,
      habits:parsed.habits.map(migrateHabit).filter(Boolean),
      ...preferences
    };
    // Persist invalid or obsolete theme values once so they are not repeatedly
    // normalized on every launch.
    if (themeSettingsChanged) saveMeta();
  } catch(error) {
    console.warn('meta load failed',error);
  }
}
function sanitizeGraceUsed(obj){
  return window.SettingsModel.sanitizeGraceUsed(obj);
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
    for (const k of window.HabitStorage.keys()) {
      if (k.startsWith(`${DATA_PREFIX}${h.id}:`)) {
        const match = k.match(/:(\d{4})-(\d{2})$/);
        if (match) {
          const y = parseInt(match[1], 10), m = parseInt(match[2], 10) - 1;
          const mask = parseInt(window.HabitStorage.getItem(k), 36);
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
  Object.assign(h, window.HabitGoalStore.sanitizeGoalConfig(h));
  return h;
}
function saveThemeBootstrapSettings(){
  const settings = window.SettingsModel.themeBootstrapSnapshot(state);
  try { window.localStorage.setItem(THEME_CACHE_KEY,JSON.stringify(settings)); } catch(error) {}
}
function loadThemeBootstrapSettings(){
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    if (!raw) return false;
    const preferences = window.SettingsModel.sanitizeThemeBootstrap(
      JSON.parse(raw),window.HABIT_THEMES
    );
    if (!preferences) return false;
    state.theme = preferences.theme;
    state.accentColor = preferences.accentColor;
    state.themePreset = preferences.themePreset;
    state.customTheme = preferences.customTheme;
    // Rewrite invalid bootstrap values before IndexedDB-backed metadata loads.
    saveThemeBootstrapSettings();
    return true;
  } catch(error) {
    return false;
  }
}

function saveMeta(){
  for (const h of state.habits){
    if (h && typeof h === 'object') {
      h.category = sanitizeCategory(h.category);
      Object.assign(h, sanitizeTrackingConfig(h));
      Object.assign(h, window.HabitGoalStore.sanitizeGoalConfig(h));
    }
  }
  window.HabitStorage.setItem(META_KEY, JSON.stringify(state));
  saveThemeBootstrapSettings();
}
function monthKey(id,y,m){ return `${DATA_PREFIX}${id}:${y}-${String(m+1).padStart(2,'0')}`; }
function noteKey(id,dateStr){ return `${NOTE_PREFIX}${id}:${dateStr}`; }
function loadMonth(id,y,m){
  const k = monthKey(id,y,m);
  if (_monthCache.has(k)) return _monthCache.get(k);
  let v = 0;
  const raw = window.HabitStorage.getItem(k);
  if (raw) { const n = parseInt(raw, 36); if (Number.isFinite(n)) v = n >>> 0; }
  _monthCache.set(k, v);
  return v;
}
function saveMonth(id,y,m,mask){
  const k = monthKey(id,y,m);
  window.HabitStorage.setItem(k, (mask >>> 0).toString(36));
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
function syncActivityCompletion(habit, date, completed, completionSlot){
  try {
    const dateString = formatLocalDate(date);
    if (!completed) { activityStore.remove(habit.id, dateString); return; }
    const timestamp = new Date().toISOString();
    const record = {
      habitId:habit.id, date:dateString, schemaVersion:window.HabitActivityStore.SCHEMA_VERSION,
      status:'completed', source:'app', value:null, durationSeconds:null,
      completedAt:timestamp, createdAt:timestamp, updatedAt:timestamp, reason:null
    };
    if (habit.timeOfDay === 'anytime'){
      const slot = ['morning','afternoon','evening','anytime'].includes(completionSlot)
        ? completionSlot
        : isSameDay(date,todayDate()) ? currentTimeSlot() : null;
      if (slot) record.completedInSlot = slot;
    }
    activityStore.set(record);
  } catch (error) {
    console.warn('Activity record mirror failed; legacy completion history remains available.', error);
  }
}

/* ---------- theme ---------- */
function resolveTheme(pref){
  const prefersDark = Boolean(window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches);
  return window.SettingsModel.resolveTheme(pref,prefersDark);
}
function applyTextSize(value, mode = state.textSizeMode){
  const selected = sanitizeTextSize(value);
  const selectedMode = sanitizeTextSizeMode(mode);
  state.textSize = selected;
  state.textSizeMode = selectedMode;
  document.documentElement.setAttribute('data-text-size', selected);
  document.documentElement.setAttribute('data-text-size-mode', selectedMode);
  return selected;
}
function refreshAccessibleAccent(){
  const root = document.documentElement;
  const presetIsDefault = (state.themePreset || 'default') === 'default';
  const cleaned = presetIsDefault ? migrateAccent(state.accentColor) : '';
  if (cleaned){
    // Preserve the saved user choice, but render the closest accessible shade
    // for foreground uses against the active theme's background and card.
    const visibleAccent = contrastSafeColor(cleaned, currentThemeSurfaceColors(), 4.6);
    root.style.setProperty('--blue', visibleAccent);
    root.style.setProperty('--blue-foreground', contrastTextColor(visibleAccent));
  } else {
    root.style.removeProperty('--blue');
    root.style.removeProperty('--blue-foreground');
  }
}
function themeSurfaceColor(mode){
  const root = document.documentElement;
  const previous = root.getAttribute('data-theme');
  root.setAttribute('data-theme', mode);
  const color = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (previous === null) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', previous);
  return color || (mode === 'dark' ? '#000000' : '#F2F2F7');
}
function syncThemeColor(){
  const tags = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
  if (!tags.length) return;
  const lightMeta = tags.find(tag => (tag.getAttribute('media') || '').includes('light')) || tags[0];
  const darkMeta = tags.find(tag => (tag.getAttribute('media') || '').includes('dark')) || tags[1] || tags[0];
  const preference = state.theme || 'system';
  if (preference === 'system' && lightMeta !== darkMeta){
    lightMeta.setAttribute('content', themeSurfaceColor('light'));
    lightMeta.setAttribute('media', '(prefers-color-scheme: light)');
    darkMeta.setAttribute('content', themeSurfaceColor('dark'));
    darkMeta.setAttribute('media', '(prefers-color-scheme: dark)');
    return;
  }
  const resolved = resolveTheme(preference);
  const activeMeta = resolved === 'dark' ? darkMeta : lightMeta;
  const inactiveMeta = resolved === 'dark' ? lightMeta : darkMeta;
  activeMeta.setAttribute('content', themeSurfaceColor(resolved));
  activeMeta.removeAttribute('media');
  if (inactiveMeta !== activeMeta) inactiveMeta.setAttribute('media', 'not all');
}
function applyTheme(pref){
  state.theme = pref || 'system';
  saveMeta();
  const resolved = resolveTheme(state.theme);
  document.documentElement.setAttribute('data-theme', resolved);
  refreshAccessibleAccent();
  syncThemeColor();
}
function applyAccent(color){
  state.accentColor = migrateAccent(color);
  saveMeta();
  refreshAccessibleAccent();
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
  const tracked = h && ['quantitative','timer'].includes(h.trackingType);
  const records = tracked ? getHabitActivityMap(h) : null;
  let c = 0;
  for (let d = 1; d <= dim; d++){
    const date = new Date(y,m,d);
    if (!isScheduledOn(h,date)) continue;
    const legacyDone = getBit(mask,d-1) === 1;
    const done = tracked
      ? isTrackedActivityComplete(h,records.get(formatLocalDate(date)),legacyDone)
      : legacyDone;
    if (done) c++;
  }
  return c;
}
function countDoneInRange(h, start, end){
  let c = 0;
  const tracked = h && ['quantitative','timer'].includes(h.trackingType);
  const records = tracked ? getHabitActivityMap(h) : null;
  const d = new Date(start);
  while (d <= end){
    const y = d.getFullYear(), m = d.getMonth(), idx = d.getDate() - 1;
    const legacyDone = getBit(loadMonth(h.id,y,m),idx) === 1;
    const done = tracked
      ? isTrackedActivityComplete(h,records.get(formatLocalDate(d)),legacyDone)
      : legacyDone;
    if (done && isScheduledOn(h,d)) c++;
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

function getHabitActivityMap(h){
  try { return new Map(activityStore.listForHabit(h.id).map(record => [record.date,record])); }
  catch (error) {
    console.warn('Activity records could not be read for forgiving analytics.', error);
    return new Map();
  }
}
function getActivityRecordForDate(h,date){
  try { return activityStore.get(h.id,formatLocalDate(date)); }
  catch (error) { console.warn('Activity record could not be read.', error); return null; }
}
function isRestDay(h,date){
  const record = getActivityRecordForDate(h,date);
  return !!record && record.status === 'skipped';
}
function activityCreditForRecord(h,record){
  if (!record || record.status === 'skipped') return 0;
  if (h.trackingType === 'quantitative' && Number.isFinite(record.value) &&
      Number.isFinite(h.targetValue) && h.targetValue > 0) {
    return Math.max(0,Math.min(1,record.value / h.targetValue));
  }
  if (h.trackingType === 'timer' && Number.isFinite(record.durationSeconds) &&
      Number.isFinite(h.targetValue) && h.targetValue > 0) {
    return Math.max(0,Math.min(1,record.durationSeconds / h.targetValue));
  }
  if (record.status === 'completed') return 1;
  if (record.status !== 'partial') return 0;
  return 0.5;
}

function isTrackedActivityComplete(habit,record,legacyDone){
  if (record && record.status === 'skipped') return false;
  const field = habit.trackingType === 'timer' ? 'durationSeconds' : 'value';
  const measured = record && record[field];
  if (Number.isFinite(measured) && Number.isFinite(habit.targetValue) && habit.targetValue > 0){
    return measured >= habit.targetValue;
  }
  return !!(record && record.status === 'completed') || !!legacyDone;
}
function formatTrackingAmount(value,trackingType){
  const numeric = Number.isFinite(value) ? value : 0;
  const display = trackingType === 'timer' ? numeric / 60 : numeric;
  return new Intl.NumberFormat(undefined,{
    maximumFractionDigits:trackingType === 'timer' ? 1 : 2
  }).format(display);
}
function getTrackingProgress(habit,date){
  if (!habit || !['quantitative','timer'].includes(habit.trackingType)) return null;
  const target = Number.isFinite(habit.targetValue) && habit.targetValue > 0
    ? habit.targetValue : 0;
  const record = getActivityRecordForDate(habit,date);
  const field = habit.trackingType === 'timer' ? 'durationSeconds' : 'value';
  const raw = record && Number.isFinite(record[field]) ? record[field] : null;
  const legacyDone = (!record || record.status !== 'skipped') &&
    getBit(loadMonth(habit.id,date.getFullYear(),date.getMonth()),date.getDate()-1) === 1;
  const current = record && record.status === 'skipped' ? 0 :
    raw !== null ? raw :
      (record && record.status === 'completed' || legacyDone ? target : 0);
  return {
    current:current,
    target:target,
    ratio:target > 0 ? Math.max(0,Math.min(1,current / target)) : 0,
    complete:target > 0 ? current >= target : false,
    record:record
  };
}
function recordTrackedProgress(habitId,date,increment){
  const habit = state.habits.find(item => item.id === habitId);
  if (!habit || !['quantitative','timer'].includes(habit.trackingType) ||
      habit.archived || habit.paused) return null;
  const dateString = typeof date === 'string' ? date :
    date instanceof Date ? formatLocalDate(date) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return null;
  const parts = dateString.split('-').map(Number);
  const selectedDate = new Date(parts[0],parts[1]-1,parts[2]);
  if (formatLocalDate(selectedDate) !== dateString || selectedDate > todayDate() ||
      !isScheduledOn(habit,selectedDate)) return null;
  if (!Number.isFinite(increment) || increment <= 0) return null;

  const target = Number.isFinite(habit.targetValue) ? habit.targetValue : 0;
  if (target <= 0) return null;
  const previous = getActivityRecordForDate(habit,selectedDate);
  if (previous && previous.status === 'skipped') return null;
  const timestamp = new Date().toISOString();
  const field = habit.trackingType === 'timer' ? 'durationSeconds' : 'value';
  const priorValue = previous && Number.isFinite(previous[field]) ? previous[field] : null;
  const legacyDone = getBit(loadMonth(habit.id,selectedDate.getFullYear(),selectedDate.getMonth()),
    selectedDate.getDate()-1) === 1;
  const current = priorValue !== null ? priorValue :
    (previous && previous.status === 'completed' || legacyDone ? target : 0);

  let value = null, durationSeconds = null;
  if (habit.trackingType === 'timer'){
    const delta = Math.round(increment);
    if (!Number.isInteger(delta) || delta < 1 || delta > 86400 ||
        current + delta > 86400) return null;
    durationSeconds = current + delta;
  } else {
    value = Math.round((current + increment + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(value) || value <= current || value > 1000000000) return null;
  }
  const measured = habit.trackingType === 'timer' ? durationSeconds : value;
  const completed = measured >= target;
  const record = {
    habitId:habit.id,
    date:dateString,
    schemaVersion:window.HabitActivityStore.SCHEMA_VERSION,
    status:completed ? 'completed' : 'partial',
    source:'app',
    value:value,
    durationSeconds:durationSeconds,
    completedAt:completed ? (previous && previous.completedAt || timestamp) : null,
    createdAt:previous && previous.createdAt || timestamp,
    updatedAt:timestamp,
    reason:null
  };
  if (completed && previous && previous.completedInSlot){
    record.completedInSlot = previous.completedInSlot;
  }
  let saved;
  try {
    saved = activityStore.set(record);
  } catch (error) {
    console.warn('Tracked progress could not be saved.',error);
    return null;
  }
  // Keep the legacy completion mask as a compatibility mirror. The activity
  // record remains authoritative if a quota error prevents this best-effort write.
  try {
    const mask = loadMonth(habit.id,selectedDate.getFullYear(),selectedDate.getMonth());
    saveMonth(habit.id,selectedDate.getFullYear(),selectedDate.getMonth(),
      setBit(mask,selectedDate.getDate()-1,completed ? 1 : 0));
  } catch (error) {
    console.warn('Tracked progress was saved, but the legacy completion mirror failed.',error);
  }
  return saved;
}

function getForgivingActivity(h,date,records){
  const record = records.get(formatLocalDate(date));
  if (record){
    if (record.status === 'skipped') return { status:'skipped',credit:0 };
    if (record.status === 'completed' || record.status === 'partial'){
      return { status:record.status,credit:activityCreditForRecord(h,record) };
    }
  }
  const done = getBit(loadMonth(h.id,date.getFullYear(),date.getMonth()),date.getDate()-1) === 1;
  return done ? { status:'completed',credit:1 } : { status:'missed',credit:0 };
}
function computeForgivingWindow(active,start,end){
  const totals = { scheduled:0,excused:0,tolerated:0,earned:0,restDays:0 };
  for (const h of active){
    if (h.paused) continue;
    const records = getHabitActivityMap(h);
    const perDaySchedule = ['daily','weekdays','weekend','specific_days'].includes(h.type);
    const weekStats = new Map();
    if (perDaySchedule){
      const cursor = new Date(start);
      const habitStart = new Date(h.startDate + 'T00:00:00');
      if (cursor < habitStart) cursor.setTime(habitStart.getTime());
      while (cursor <= end){
        if (isScheduledOn(h,cursor)){
          const activity = getForgivingActivity(h,cursor,records);
          const weekKey = formatLocalDate(getWeekStart(cursor));
          const week = weekStats.get(weekKey) || { scheduled:0,missed:0 };
          week.scheduled++;
          totals.scheduled++;
          if (activity.status === 'skipped'){
            totals.excused++;
            totals.restDays++;
          } else if (activity.status === 'missed'){
            week.missed++;
          } else totals.earned += activity.credit;
          weekStats.set(weekKey,week);
        }
        cursor.setDate(cursor.getDate()+1);
      }
      for (const week of weekStats.values()){
        // A single missed opportunity is buffered only for routines that
        // actually had at least five scheduled days in that calendar week.
        if (week.scheduled >= 5 && week.missed > 0) totals.tolerated++;
      }
      continue;
    }

    let week = getWeekStart(start);
    while (week <= end){
      const weekEnd = new Date(week);
      weekEnd.setDate(weekEnd.getDate()+6);
      const overlapStart = week > start ? new Date(week) : new Date(start);
      const overlapEnd = weekEnd < end ? weekEnd : new Date(end);
      const weeklyTarget = expectedForWeek(h,week);
      if (weeklyTarget > 0){
        let scheduledDays = 0, skippedDays = 0, earnedRecords = 0;
        const cursor = new Date(overlapStart);
        while (cursor <= overlapEnd){
          if (isScheduledOn(h,cursor)){
            scheduledDays++;
            const activity = getForgivingActivity(h,cursor,records);
            if (activity.status === 'skipped'){
              skippedDays++;
              totals.restDays++;
            } else earnedRecords += activity.credit;
          }
          cursor.setDate(cursor.getDate()+1);
        }
        const target = weeklyTarget * scheduledDays / 7;
        const excluded = Math.min(target,weeklyTarget * skippedDays / 7);
        const eligible = Math.max(0,target-excluded);
        totals.scheduled += target;
        totals.excused += excluded;
        totals.earned += Math.min(weeklyTarget,earnedRecords);
      }
      week.setDate(week.getDate()+7);
    }
  }
  return window.HabitForgivingAnalytics.summarizeWindow(totals);
}
function computeForgivingRecovery(active,start,end){
  const latest = [];
  let currentMissRun = 0;
  for (const h of active){
    if (h.paused) continue;
    const records = getHabitActivityMap(h);
    const opportunities = [];
    const perDaySchedule = ['daily','weekdays','weekend','specific_days'].includes(h.type);
    if (perDaySchedule){
      const cursor = new Date(start);
      const habitStart = new Date(h.startDate + 'T00:00:00');
      if (cursor < habitStart) cursor.setTime(habitStart.getTime());
      while (cursor <= end){
        if (isScheduledOn(h,cursor)){
          const activity = getForgivingActivity(h,cursor,records);
          opportunities.push({ date:formatLocalDate(cursor),status:activity.status });
        }
        cursor.setDate(cursor.getDate()+1);
      }
    } else {
      // Recovery is reported only for fully elapsed weekly periods. A current
      // week is still in progress and must not be labelled as a missed goal.
      let week = getWeekStart(start);
      if (week < start) week.setDate(week.getDate()+7);
      while (week <= end){
        const weekEnd = new Date(week);
        weekEnd.setDate(weekEnd.getDate()+6);
        if (weekEnd > end) break;
        const target = expectedForWeek(h,week);
        let scheduledDays = 0, skippedDays = 0, earnedRecords = 0;
        const cursor = new Date(week);
        while (cursor <= weekEnd){
          if (isScheduledOn(h,cursor)){
            scheduledDays++;
            const activity = getForgivingActivity(h,cursor,records);
            if (activity.status === 'skipped') skippedDays++;
            else earnedRecords += activity.credit;
          }
          cursor.setDate(cursor.getDate()+1);
        }
        const expected = target * scheduledDays / 7;
        const eligible = Math.max(0,expected-target*skippedDays/7);
        if (target > 0){
          const earned = Math.min(eligible,earnedRecords);
          const status = eligible <= 0 ? 'skipped' :
            earned >= eligible - 0.000001 ? 'completed' : earned > 0 ? 'partial' : 'missed';
          opportunities.push({ date:formatLocalDate(weekEnd),status });
        }
        week.setDate(week.getDate()+7);
      }
    }
    const recovery = window.HabitForgivingAnalytics.computeRecovery(opportunities);
    currentMissRun += recovery.currentMissRun;
    if (recovery.lastRecovery){
      latest.push(Object.assign({ habitName:h.name,weekly:!perDaySchedule },recovery.lastRecovery));
    }
  }
  latest.sort((a,b) => b.recoveredOn.localeCompare(a.recoveredOn));
  return { currentMissRun,lastRecovery:latest.length ? latest[0] : null };
}
function computeForgivingSummary(active,today){
  // Both rolling windows use completed days through yesterday. Today's activity
  // remains visible in the Today view and cannot consume a miss buffer early.
  const periodEnd = new Date(today);
  periodEnd.setDate(periodEnd.getDate()-1);
  const windows = {};
  for (const days of [7,30]){
    const start = new Date(periodEnd);
    start.setDate(start.getDate()-(days-1));
    windows[days] = computeForgivingWindow(active,start,periodEnd);
  }
  const recoveryStart = new Date(periodEnd);
  recoveryStart.setDate(recoveryStart.getDate()-29);
  return {
    last7Days:windows[7],
    last30Days:windows[30],
    recovery:computeForgivingRecovery(active,recoveryStart,periodEnd)
  };
}
function formatForgivingUnits(value){
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/,'');
}

/* PURE: computeStreaks no longer mutates state.graceUsed. Each pass uses a
   local Set — current-streak walks backward, best-streak walks forward,
   and both independently decide which weeks have been forgiven. */
function computeStreaks(h, today){
  if (h.paused) return { current: 0, best: 0 };
  const hDate = new Date(h.startDate + 'T00:00:00');

  if (['daily','weekdays','weekend','specific_days'].includes(h.type)){
    let current = 0;
    let d = new Date(today);
    if (isScheduledOn(h, d) && !isCompletedOnDate(h,d)){
      d.setDate(d.getDate() - 1);
    }
    const graceCur = new Set();
    while (d >= hDate){
      if (isScheduledOn(h, d)){
        if (isCompletedOnDate(h,d)){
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
        if (isCompletedOnDate(h,s)){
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
function relativeLuminance(hex){
  const match = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return null;
  const channels = [0,2,4].map(offset => parseInt(match[1].slice(offset,offset+2),16) / 255);
  const linear = channel => channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126*linear(channels[0]) + 0.7152*linear(channels[1]) + 0.0722*linear(channels[2]);
}
function colorContrastRatio(first,second){
  const one = relativeLuminance(first), two = relativeLuminance(second);
  if (one === null || two === null) return 0;
  const values = [one,two].sort((a,b) => b-a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
function contrastTextColor(background){
  const luminance = relativeLuminance(background);
  if (luminance === null) return '#FFFFFF';
  // The WCAG crossover point selects whichever of black or white gives the
  // stronger contrast, keeping palette labels and completion marks legible.
  return luminance > 0.179 ? '#000000' : '#FFFFFF';
}
function contrastSafeColor(color,surfaces,minimum = 4.5){
  const match = /^#([0-9a-f]{6})$/i.exec(String(color || '').trim());
  const validSurfaces = Array.isArray(surfaces)
    ? surfaces.filter(surface => /^#[0-9a-f]{6}$/i.test(String(surface || '').trim()))
    : [];
  if (!match || validSurfaces.length === 0) return color;
  const original = '#' + match[1].toUpperCase();
  const passes = candidate => validSurfaces.every(surface => colorContrastRatio(candidate,surface) >= minimum);
  if (passes(original)) return original;

  const rgb = value => [0,2,4].map(offset => parseInt(value.slice(offset+1,offset+3),16));
  const source = rgb(original);
  const candidates = [];
  for (const target of [0,255]){
    for (let step = 1; step <= 1000; step++){
      const amount = step / 1000;
      const candidate = '#' + source.map(channel =>
        Math.round(channel * (1-amount) + target * amount).toString(16).padStart(2,'0')
      ).join('').toUpperCase();
      if (!passes(candidate)) continue;
      const next = rgb(candidate);
      const distance = Math.sqrt(source.reduce((sum,channel,index) =>
        sum + Math.pow(channel-next[index],2),0));
      candidates.push({ color:candidate, distance });
      break;
    }
  }
  if (candidates.length) return candidates.sort((a,b) => a.distance-b.distance)[0].color;

  // Impossible surface pairs can have no single foreground at the requested
  // ratio. In that case choose black or white for the strongest worst-case
  // contrast rather than leaving the original low-contrast color in place.
  const worst = candidate => Math.min(...validSurfaces.map(surface => colorContrastRatio(candidate,surface)));
  return worst('#000000') >= worst('#FFFFFF') ? '#000000' : '#FFFFFF';
}
function currentThemeSurfaceColors(){
  const rootStyle = getComputedStyle(document.documentElement);
  const mode = document.documentElement.getAttribute('data-theme') || 'light';
  const fallback = mode === 'dark' ? ['#000000','#1C1C1E'] : ['#F2F2F7','#FFFFFF'];
  return ['--bg','--card'].map((key,index) => {
    const value = rootStyle.getPropertyValue(key).trim();
    return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback[index];
  });
}
function icon(name, options = {}){
  const filled = options.filled === true;
  const svg = svgNode('svg', {
    viewBox:'0 0 24 24', width:'24', height:'24',
    fill:'none', stroke:'currentColor', 'stroke-width':'1.65',
    'stroke-linecap':'round', 'stroke-linejoin':'round',
    'aria-hidden':'true', focusable:'false', class:'app-icon'
  });
  const addPath = (d, attrs = {}) => svg.appendChild(svgNode('path', { d, ...attrs }));
  const addCircle = (attrs = {}) => svg.appendChild(svgNode('circle', attrs));
  const addRect = (attrs = {}) => svg.appendChild(svgNode('rect', attrs));
  switch (name){
    case 'plus': addPath('M12 5v14M5 12h14'); break;
    case 'chevron-right': addPath('m9 18 6-6-6-6'); break;
    case 'chevron-left': addPath('m15 18-6-6 6-6'); break;
    case 'close': addPath('m6 6 12 12M18 6 6 18'); break;
    case 'check': svg.classList.add('settings-selected-check'); addPath('m5 12 4.5 4.5L19 7'); break;
    case 'search': addCircle({cx:'10.8',cy:'10.8',r:'6.8'}); addPath('m16 16 4.2 4.2'); break;
    case 'warning': addPath('M10.3 4.1 2.5 18a1.5 1.5 0 0 0 1.3 2.2h16.4a1.5 1.5 0 0 0 1.3-2.2L13.7 4.1a2 2 0 0 0-3.4 0Z'); addPath('M12 9v4.5M12 17h.01'); break;
    case 'today':
      if (filled){ addCircle({cx:'12',cy:'12',r:'9',fill:'currentColor',stroke:'none'}); addPath('m7.5 12.2 2.8 2.8 6.3-6.2',{stroke:'var(--card)','stroke-width':'2.1'}); }
      else { addCircle({cx:'12',cy:'12',r:'9'}); addPath('m8.5 12.2 2.5 2.5 4.5-5'); }
      break;
    case 'stats':
      if (filled){ addRect({x:'4',y:'11',width:'4',height:'9',rx:'1',fill:'currentColor',stroke:'none'}); addRect({x:'10',y:'4',width:'4',height:'16',rx:'1',fill:'currentColor',stroke:'none'}); addRect({x:'16',y:'8',width:'4',height:'12',rx:'1',fill:'currentColor',stroke:'none'}); }
      else { addPath('M6 19V11M12 19V5M18 19v-6'); }
      break;
    case 'settings':
      if (filled){ addPath('M19.4 13.5a1.7 1.7 0 0 0 0-3l-.1-.1a1.7 1.7 0 0 1-.4-1.8l.1-.2a1.7 1.7 0 0 0-2.1-2.1l-.2.1a1.7 1.7 0 0 1-1.8-.4l-.1-.1a1.7 1.7 0 0 0-3 0l-.1.1a1.7 1.7 0 0 1-1.8.4l-.2-.1a1.7 1.7 0 0 0-2.1 2.1l.1.2a1.7 1.7 0 0 1-.4 1.8l-.1.1a1.7 1.7 0 0 0 0 3l.1.1a1.7 1.7 0 0 1 .4 1.8l-.1.2a1.7 1.7 0 0 0 2.1 2.1l.2-.1a1.7 1.7 0 0 1 1.8.4l.1.1a1.7 1.7 0 0 0 3 0l.1-.1a1.7 1.7 0 0 1 1.8-.4l.2.1a1.7 1.7 0 0 0 2.1-2.1l-.1-.2a1.7 1.7 0 0 1 .4-1.8l.1-.1Z',{fill:'currentColor',stroke:'none'}); addCircle({cx:'12',cy:'12',r:'3.1',fill:'var(--card)',stroke:'none'}); }
      else { addCircle({cx:'12',cy:'12',r:'3'}); addPath('M19.4 15.1a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.1h-2.6V20a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.4v-2.6h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.1H15v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1v2.6h-.1a1.7 1.7 0 0 0-1.5 1Z'); }
      break;
    default: addCircle({cx:'12',cy:'12',r:'9'}); addPath('M12 8v4m0 4h.01');
  }
  return svg;
}
function checkmarkSvg(strokeColor = 'white'){
  const svg = svgNode('svg', { viewBox:'0 0 24 24', fill:'none', stroke:strokeColor, 'stroke-width':'3' });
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
function startModalViewportTracking(){
  if (_modalViewportCleanup) return;
  const modal = document.getElementById('modal');
  const root = document.documentElement;
  const viewport = window.visualViewport;
  const sync = () => {
    if (!viewport) return;
    root.style.setProperty('--vv-height', viewport.height + 'px');
    root.style.setProperty('--vv-offset-top', viewport.offsetTop + 'px');
  };
  const onFocusIn = event => {
    const activeEl = event.target;
    if (!modal.contains(activeEl) || typeof activeEl.scrollIntoView !== 'function') return;
    requestAnimationFrame(() => {
      if (!modal.classList.contains('hidden') && activeEl.isConnected) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    });
  };
  if (viewport){
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
  }
  modal.addEventListener('focusin', onFocusIn);
  _modalViewportCleanup = () => {
    if (viewport){
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
    }
    modal.removeEventListener('focusin', onFocusIn);
    root.style.removeProperty('--vv-height');
    root.style.removeProperty('--vv-offset-top');
    _modalViewportCleanup = null;
  };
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
  startModalViewportTracking();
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
  const sheet=m.querySelector('.modal-sheet');
  if(sheet){sheet.classList.remove('has-detents');sheet.removeAttribute('data-sheet-detent');}
  if (_modalViewportCleanup) _modalViewportCleanup();
  m.classList.add('hidden');
  m.setAttribute('aria-hidden', 'true');
  if (_focusRestore && _focusRestore.isConnected && typeof _focusRestore.focus === 'function') _focusRestore.focus();
  _focusRestore = null;
}
function showAppDialog(options = {}){
  const dialog = document.getElementById('system-dialog');
  if (!dialog || typeof dialog.showModal !== 'function'){
    return Promise.reject(new Error('Accessible in-app dialogs are not supported by this browser.'));
  }
  if (dialog.open) return Promise.reject(new Error('An in-app dialog is already open.'));

  const kind = options.kind === 'confirm' || options.kind === 'prompt' ? options.kind : 'alert';
  const titleText = String(options.title || (kind === 'alert' ? 'Notice' : kind === 'confirm' ? 'Confirm action' : 'Enter a value'));
  const messageText = String(options.message ?? '');
  const title = el('h2',{id:'system-dialog-title',class:'system-dialog-title'},titleText);
  const message = el('p',{id:'system-dialog-message',class:'system-dialog-message'},messageText);
  const content = [
    el('div',{class:'system-dialog-grabber','aria-hidden':'true'}),
    title,
    message
  ];

  dialog.dataset.kind = kind;
  dialog.setAttribute('role',kind === 'alert' ? 'alertdialog' : 'dialog');
  dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-labelledby','system-dialog-title');
  dialog.setAttribute('aria-describedby','system-dialog-message');

  let promptInput = null;
  if (kind === 'prompt'){
    const inputType = options.inputType === 'password' ? 'password' : 'text';
    const inputLabel = String(options.inputLabel || (inputType === 'password' ? 'Password' : 'Value'));
    const label = el('label',{class:'system-dialog-label',for:'system-dialog-input'},inputLabel);
    promptInput = el('input',{
      id:'system-dialog-input',
      class:'system-dialog-input',
      type:inputType,
      value:options.value == null ? '' : String(options.value),
      placeholder:String(options.placeholder || ''),
      autocomplete:inputType === 'password' ? 'current-password' : 'off',
      spellcheck:'false'
    });
    content.push(el('div',{class:'system-dialog-field'},label,promptInput));
  }

  const actions = el('div',{class:'system-dialog-actions'});
  let cancelButton = null;
  const confirmLabel = String(options.confirmLabel || (kind === 'alert' ? 'OK' : 'Continue'));
  const cancelLabel = String(options.cancelLabel || 'Cancel');
  const actionButton = el('button',{
    type:'button',
    class:'system-dialog-button system-dialog-primary' +
      (options.destructive ? ' danger' : '')
  },confirmLabel);

  if (kind !== 'alert'){
    cancelButton = el('button',{
      type:'button',
      class:'system-dialog-button system-dialog-secondary'
    },cancelLabel);
    actions.appendChild(cancelButton);
  }
  actions.appendChild(actionButton);
  content.push(actions);
  dialog.replaceChildren(...content);

  return new Promise(resolve => {
    const returnFocus = document.activeElement;
    let settled = false;
    const cancelValue = kind === 'prompt' ? null : false;

    const finish = value => {
      if (settled) return;
      settled = true;
      dialog.removeEventListener('cancel',onCancel);
      if (dialog.open) dialog.close();
      if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function'){
        returnFocus.focus({preventScroll:true});
      }
      resolve(value);
    };
    const onCancel = event => {
      event.preventDefault();
      finish(cancelValue);
    };
    dialog.addEventListener('cancel',onCancel);
    actionButton.addEventListener('click',() => {
      finish(kind === 'confirm' ? true : kind === 'prompt' ? promptInput.value : undefined);
    });
    if (cancelButton){
      cancelButton.addEventListener('click',() => finish(cancelValue));
    }
    if (promptInput){
      promptInput.addEventListener('keydown',event => {
        if (event.key === 'Enter'){
          event.preventDefault();
          finish(promptInput.value);
        }
      });
    }

    dialog.showModal();
    if (promptInput) promptInput.focus();
    else if (options.destructive && cancelButton) cancelButton.focus();
    else actionButton.focus();
  });
}
function showAppAlert(message, options = {}){
  return showAppDialog({...options,kind:'alert',message});
}
function showAppConfirm(message, options = {}){
  return showAppDialog({...options,kind:'confirm',message});
}
function showAppPrompt(message, options = {}){
  return showAppDialog({...options,kind:'prompt',message});
}
function handleModalKeydown(e){
  const systemDialog = document.getElementById('system-dialog');
  if (systemDialog && systemDialog.open) return;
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
  let stack = document.getElementById('toast-stack');
  if (!stack){
    stack = el('div', { id:'toast-stack', class:'toast-stack', role:'region', 'aria-label':'Notifications' });
    document.body.appendChild(stack);
  }

  // Routine status messages are transient. Messages with a recovery action
  // remain visible until the action is used or the user dismisses them.
  const hasAction = Boolean(actionLabel && actionCb);
  const t = el('div', { class:hasAction ? 'toast toast-persistent' : 'toast toast-transient' },
    el('span', { class:'toast-message', role:'status', 'aria-live':'polite' }, String(message ?? '')));
  let dismissTimer = null;

  const removeToast = () => {
    if (dismissTimer !== null){
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    t.remove();
    if (!stack.childElementCount) stack.remove();
  };

  if (hasAction){
    const btn = el('button', { class:'toast-action', type:'button' }, actionLabel);
    btn.addEventListener('click', () => {
      actionCb();
      removeToast();
    });
    t.appendChild(btn);

    const dismiss = el('button', {
      class:'toast-dismiss', type:'button',
      'aria-label':'Dismiss notification'
    }, icon('close'));
    dismiss.addEventListener('click', removeToast);
    t.appendChild(dismiss);
  }

  stack.appendChild(t);
  if (!hasAction) dismissTimer = window.setTimeout(removeToast, TOAST_DURATION_MS);
  stack.scrollTop = stack.scrollHeight;
  requestAnimationFrame(() => { requestAnimationFrame(() => t.classList.add('show')); });
}
function nativeHapticsHandler(){
  if (typeof window === 'undefined') return null;
  const handler = window.webkit && window.webkit.messageHandlers &&
    window.webkit.messageHandlers.habitHaptics;
  return handler && typeof handler.postMessage === 'function' ? handler : null;
}
function supportsHaptics(){
  return Boolean(nativeHapticsHandler() ||
    (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'));
}
function haptic(ms = 10){
  if (state.hapticsEnabled === false) return false;
  const duration = Math.max(1, Math.min(100, Math.round(Number(ms) || 10)));
  const nativeHandler = nativeHapticsHandler();
  if (nativeHandler){
    const style = duration <= 8 ? 'selection' : duration <= 16 ? 'light' : 'medium';
    try {
      nativeHandler.postMessage({type:'impact',style});
      return true;
    } catch (_) { /* Fall back to browser vibration. */ }
  }
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try { return navigator.vibrate(duration) !== false; }
  catch (_) { return false; }
}
function avatarInitial(name){
  const t = (name || '').trim(); if (!t) return '?';
  const f = t.match(/[\p{L}\p{N}]/u); return f ? f[0].toUpperCase() : t[0];
}
function makeAvatar(h, small){
  const cls = 'habit-avatar' + (small ? ' sm' : '') + (h.icon ? ' has-icon' : '');
  const style = h.icon
    ? 'background:rgba(0,0,0,0.06);color:var(--text)'
    : `background:${h.color};color:${contrastTextColor(h.color)}`;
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
  canvas.classList.add('is-active');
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
    else { canvas.classList.remove('is-active'); ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }
  tick();
}
function checkMilestone(h, date){
  const s = computeStreaks(h, date);
  if (s.current === 7 || s.current === 30 || s.current === 100){
    haptic(24);
    fireConfetti();
  }
}

/* ---------- backup ---------- */
async function autoBackup(){
  return backupStore.writeSnapshot(() => collectExportSnapshot());
}
async function checkAutoBackup(){
  if (Date.now() - backupStore.lastSavedAt() > 86400000) await autoBackup();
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
    ...window.HabitGoalStore.sanitizeGoalConfig(h),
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
      const match = k.match(/^ht:d:([A-Za-z0-9_-]+):\d{4}-\d{2}$/);
      if (match && validIds.has(match[1]) && typeof v === 'string' && /^[0-9a-z]{1,10}$/i.test(v)){
        const num = parseInt(v, 36);
        if (Number.isFinite(num) && num <= 0xFFFFFFFF){
          if (dataCount >= MAX_IMPORT_ENTRIES) throw new Error('Too many completion buckets (max ' + MAX_IMPORT_ENTRIES + ')');
          data[k] = v;
          dataCount++;
        }
      }
    }
  }
  const activities = {};
  let activityCount = 0;
  if (parsed.activities && typeof parsed.activities === 'object' && !Array.isArray(parsed.activities)){
    for (const [k, v] of Object.entries(parsed.activities)){
      const match = k.match(/^ht:a:([A-Za-z0-9_-]{1,64}):(\d{4})-(\d{2})$/);
      if (!match || !validIds.has(match[1])) continue;
      const month = match[2] + '-' + match[3];
      const monthNumber = Number(match[3]);
      if (monthNumber < 1 || monthNumber > 12 || typeof v !== 'string') throw new Error('Invalid activity record bucket');
      const cleanBucket = activityStore.sanitizeBucketString(v, month);
      if (!cleanBucket) throw new Error('Activity history failed validation');
      if (activityCount >= MAX_IMPORT_ENTRIES) throw new Error('Too many activity buckets (max ' + MAX_IMPORT_ENTRIES + ')');
      activities[k] = cleanBucket;
      activityCount++;
    }
  }
  const goalEvents = {};
  let goalEventCount = 0;
  if (parsed.goalEvents && typeof parsed.goalEvents === 'object' && !Array.isArray(parsed.goalEvents)){
    for (const [k, v] of Object.entries(parsed.goalEvents)){
      const match = k.match(/^ht:g:([A-Za-z0-9_-]{1,64}):(\d{4})-(\d{2})$/);
      if (!match || !validIds.has(match[1])) continue;
      const month = match[2] + '-' + match[3];
      if (Number(match[3]) < 1 || Number(match[3]) > 12 || typeof v !== 'string') throw new Error('Invalid goal event bucket');
      const cleanBucket = goalStore.sanitizeBucketString(v, match[1], month);
      if (!cleanBucket) throw new Error('Goal event history failed validation');
      if (goalEventCount >= MAX_IMPORT_ENTRIES) throw new Error('Too many goal event buckets (max ' + MAX_IMPORT_ENTRIES + ')');
      goalEvents[k] = cleanBucket;
      goalEventCount++;
    }
  }
  const notes = {};
  let noteCount = 0;
  if (parsed.notes && typeof parsed.notes === 'object'){
    for (const [k, v] of Object.entries(parsed.notes)){
      const match = k.match(/^ht:n:([A-Za-z0-9_-]+):\d{4}-\d{2}-\d{2}$/);
      if (match && validIds.has(match[1]) && typeof v === 'string'){
        if (v.length > MAX_NOTE_LENGTH) throw new Error('Note exceeds maximum length (' + MAX_NOTE_LENGTH + ' characters)');
        if (noteCount >= MAX_IMPORT_ENTRIES) throw new Error('Too many notes (max ' + MAX_IMPORT_ENTRIES + ')');
        notes[k] = v;
        noteCount++;
      }
    }
  }

  const themeSettings = sanitizeThemeSettings(parsed.meta.themePreset, parsed.meta.customTheme);
  const sourcePreferences = parsed.preferences && typeof parsed.preferences === 'object' &&
    !Array.isArray(parsed.preferences) ? parsed.preferences : {};
  const preferences = {
    stats:window.SettingsModel.sanitizeStatsPreferences(sourcePreferences.stats),
    quickLogFavorites:sanitizeQuickLogFavorites(sourcePreferences.quickLogFavorites,habits)
  };
  return {
    meta: {
      version: APP_DATA_SCHEMA_VERSION,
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
      customTheme: themeSettings.customTheme,
      textSize: sanitizeTextSize(parsed.meta.textSize),
      textSizeMode: sanitizeTextSizeMode(parsed.meta.textSizeMode),
      hapticsEnabled: parsed.meta.hapticsEnabled !== false
    },
    data, notes, activities, goalEvents, preferences
  };
}
async function applyImport(clean){
  // Keep the safety restore points produced immediately before import. Only
  // replace the current personal datasets/preferences; never evict the only
  // recovery copy as part of the same restore operation.
  const isAppDataKey = key => key === META_KEY || key === STATS_PREFERENCES_KEY ||
    key === QUICK_LOG_FAVORITES_KEY || key.startsWith(DATA_PREFIX) ||
    key.startsWith(NOTE_PREFIX) || key.startsWith(ACTIVITY_PREFIX) || key.startsWith(GOAL_PREFIX);
  const removeKeys = window.HabitStorage.keys().filter(isAppDataKey);
  const setEntries = [
    [META_KEY,JSON.stringify(clean.meta)],
    [STATS_PREFERENCES_KEY,JSON.stringify(clean.preferences.stats)],
    [QUICK_LOG_FAVORITES_KEY,JSON.stringify(clean.preferences.quickLogFavorites)]
  ];
  for (const [key,value] of Object.entries(clean.data)) setEntries.push([key,value]);
  for (const [key,value] of Object.entries(clean.notes)) setEntries.push([key,value]);
  for (const [key,value] of Object.entries(clean.activities || {})) setEntries.push([key,value]);
  for (const [key,value] of Object.entries(clean.goalEvents || {})) setEntries.push([key,value]);
  try {
    // A single IndexedDB transaction keeps current data intact when an import
    // cannot be committed because of quota, validation or transaction errors.
    await window.HabitStorage.applyBatch({setEntries,removeKeys});
    const legacyCleanupComplete = window.HabitStorage.backend !== 'indexeddb' ||
      removeLegacyLocalAppKeys(isAppDataKey);
    state = clean.meta;
    statsPreferences = clean.preferences.stats;
    saveThemeBootstrapSettings();
    applyTextSize(state.textSize || 'standard');
    applyTheme(state.theme);
    applyAccent(state.accentColor);
    injectThemeStyle(state.themePreset || 'default');
    _monthCache = new Map();
    render();
    showToast(legacyCleanupComplete
      ? 'Restore complete'
      : 'Restore complete, but older browser-stored copies could not be cleared; review this site’s browser storage');
    return true;
  } catch (error) {
    loadMeta();
    render();
    void showAppAlert('Import failed: ' + (error.message || 'storage error') + '. Your existing data was left unchanged.',{title:'Import failed'});
    return false;
  }
}

/* ---------- export / import ---------- */
function collectExportSnapshot(snapshotState = state, options = {}){
  const preferences = options.preferences || {
    stats:window.SettingsModel.sanitizeStatsPreferences(statsPreferences),
    quickLogFavorites:sanitizeQuickLogFavorites(readQuickLogFavorites(),snapshotState.habits)
  };
  const data = {
    app:'habit-tracker',
    version:APP_DATA_SCHEMA_VERSION,
    exportedAt:new Date().toISOString(),
    meta:snapshotState,
    preferences:{
      stats:window.SettingsModel.sanitizeStatsPreferences(preferences.stats),
      quickLogFavorites:sanitizeQuickLogFavorites(preferences.quickLogFavorites,snapshotState.habits)
    },
    data:{},notes:{},activities:{},goalEvents:{}
  };
  const excludedHabitId=typeof options.excludeHabitId==='string' ? options.excludeHabitId : '';
  const belongsToExcludedHabit = key => excludedHabitId && (
    key.startsWith(DATA_PREFIX + excludedHabitId + ':') ||
    key.startsWith(NOTE_PREFIX + excludedHabitId + ':') ||
    key.startsWith(ACTIVITY_PREFIX + excludedHabitId + ':') ||
    key.startsWith(GOAL_PREFIX + excludedHabitId + ':')
  );
  for (const k of window.HabitStorage.keys()){
    if(belongsToExcludedHabit(k)) continue;
    if (k.startsWith(DATA_PREFIX)) data.data[k] = window.HabitStorage.getItem(k);
    if (k.startsWith(NOTE_PREFIX)) data.notes[k] = window.HabitStorage.getItem(k);
    if (k.startsWith(ACTIVITY_PREFIX)) data.activities[k] = window.HabitStorage.getItem(k);
    if (k.startsWith(GOAL_PREFIX)) data.goalEvents[k] = window.HabitStorage.getItem(k);
  }
  return data;
}
function listLegacyLocalAppKeys(){
  const keys=[];
  try{
    for(let index=0;index<window.localStorage.length;index++){
      const key=window.localStorage.key(index);
      if(key && key.startsWith('ht:')) keys.push(key);
    }
    return keys;
  }catch(error){
    return null;
  }
}
function removeLegacyLocalAppKeys(matches){
  const keys=listLegacyLocalAppKeys();
  if(!keys) return false;
  try{
    for(const key of keys){
      if(matches(key)) window.localStorage.removeItem(key);
    }
    return true;
  }catch(error){
    return false;
  }
}

async function deleteHabitAndHistory(habitId){
  const existing=state.habits.find(habit=>habit && habit.id===habitId);
  if(!existing) return {deleted:false,backupSaved:false};
  try{
    await window.HabitStorage.flush();
    const nextState={
      ...state,
      habits:state.habits.filter(habit=>habit.id!==habitId),
      lastBackupAt:null
    };
    const nextStatsPreferences=window.SettingsModel.sanitizeStatsPreferences(statsPreferences);
    const nextFavorites=sanitizeQuickLogFavorites(readQuickLogFavorites(),nextState.habits);
    const keys=window.HabitStorage.keys();
    const matchesDeletedHabit = key =>
      key.startsWith(DATA_PREFIX + habitId + ':') ||
      key.startsWith(NOTE_PREFIX + habitId + ':') ||
      key.startsWith(ACTIVITY_PREFIX + habitId + ':') ||
      key.startsWith(GOAL_PREFIX + habitId + ':');
    const removeKeys=[
      ...keys.filter(matchesDeletedHabit),
      AUTOBACKUP_1,AUTOBACKUP_2,AUTOBACKUP_TIME,BACKUP_FAILED_FLAG
    ];
    // Commit the deletion and clear both old restore points atomically; old
    // snapshots may contain copies of the deleted habit.
    await window.HabitStorage.applyBatch({
      setEntries:[
        [META_KEY,JSON.stringify(nextState)],
        [STATS_PREFERENCES_KEY,JSON.stringify(nextStatsPreferences)],
        [QUICK_LOG_FAVORITES_KEY,JSON.stringify(nextFavorites)]
      ],
      removeKeys
    });
    state=nextState;
    statsPreferences=nextStatsPreferences;
    _monthCache=new Map();
    const legacyRemoved=removeLegacyLocalAppKeys(matchesDeletedHabit);
    if(!legacyRemoved){
      return {deleted:true,backupSaved:false,legacyCleanupFailed:true};
    }
    // A fresh snapshot is best-effort and contains only the remaining habits.
    // Failure to allocate backup space must never undo a completed erasure.
    const backupSaved=await backupStore.writeSnapshot(()=>collectExportSnapshot());
    if(backupSaved){
      state.lastBackupAt=backupStore.lastSavedAt();
      try{
        saveMeta();
        await window.HabitStorage.flush();
      }catch(error){}
    }
    return {deleted:true,backupSaved,legacyCleanupFailed:false};
  }catch(error){
    return {deleted:false,backupSaved:false};
  }
}

async function eraseAllAppData(){
  try{
    // Restrict deletion to this app's namespace. Cache Storage and browser
    // storage are origin-shared; never clear unrelated same-origin apps.
    const appKeys=window.HabitStorage.keys().filter(key=>key.startsWith('ht:'));
    await window.HabitStorage.applyBatch({setEntries:[],removeKeys:appKeys});
    if(window.HabitStorage.isVaultEnabled){
      await window.HabitStorage.disableEncryption();
    }
    if(!removeLegacyLocalAppKeys(()=>true)) return false;
    window.localStorage.removeItem(THEME_CACHE_KEY);
    await window.HabitStorage.flush();
    state=createEmptyAppState();
    statsPreferences=window.SettingsModel.defaultStatsPreferences();
    _monthCache=new Map();
    currentView='today';
    statsTab='overview';
    applyTheme('system');
    applyAccent('');
    applyTextSize('standard');
    injectThemeStyle('default');
    render();
    // Resetting theme and rendering may write fresh default bootstrap/meta
    // values. Remove those as the final operation so a completed erasure
    // leaves no app-owned records in either active or legacy browser storage.
    const postRenderKeys=window.HabitStorage.keys().filter(key=>key.startsWith('ht:'));
    if(postRenderKeys.length){
      await window.HabitStorage.applyBatch({setEntries:[],removeKeys:postRenderKeys});
    }
    if(!removeLegacyLocalAppKeys(()=>true)) return false;
    window.localStorage.removeItem(THEME_CACHE_KEY);
    await window.HabitStorage.flush();
    return window.HabitStorage.keys().every(key=>!key.startsWith('ht:')) &&
      listLegacyLocalAppKeys()?.length===0;
  }catch(error){
    return false;
  }
}
async function eraseAllDataOnThisDevice(){
  const confirmed=await showAppConfirm(
    'This permanently deletes all habits, notes, completion and activity history, saved quick-log favourites, preferences, and both automatic restore points from this browser. Downloaded or shared backup files outside the app are not deleted.',
    {title:'Erase all data?',confirmLabel:'Erase all data',cancelLabel:'Keep my data',destructive:true}
  );
  if(!confirmed) return false;
  const erased=await eraseAllAppData();
  if(erased){
    showToast('All Habit Tracker data on this device was erased');
    return true;
  }
  await showAppAlert('The app could not confirm that all data was erased. Please retry or remove this site’s stored data in your browser settings.',{
    title:'Erasure not completed'
  });
  return false;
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
async function openExportSheet(){
  await autoBackup();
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
  savePlain.onclick = async () => {
    try { await window.HabitStorage.flush(); } catch (error) { showToast('Could not save all changes. Please try again.'); return; }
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
  c.appendChild(el('p',{class:'habit-meta'},
    'New encrypted backups require a password of at least 12 characters. Older encrypted backups can still be opened.'));

  const saveEncrypted = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:10px' }, 'Save encrypted JSON');
  saveEncrypted.onclick = async () => {
    const pass = passInput.value;
    if (!pass){ showToast('Enter a password'); passInput.focus(); return; }
    if (pass.length<12){ showToast('Use at least 12 characters for an encrypted-backup password'); passInput.focus(); return; }
    if (pass !== passConfirm.value){ showToast('Passwords do not match'); passConfirm.focus(); return; }
    saveEncrypted.disabled = true;
    try {
      await window.HabitStorage.flush();
      const json = JSON.stringify(await encryptData(JSON.stringify(collectExportSnapshot()), pass), null, 2);
      savedFile = saveExportFile(json);
      shareBtn.disabled = false;
      showToast('Encrypted backup saved');
      render();
    } catch (e) {
      saveEncrypted.disabled = false;
      await showAppAlert('Encryption failed.',{title:'Encryption failed'});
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
    if (file.size > 2 * 1024 * 1024){
      await showAppAlert('File too large (max 2MB).',{title:'File too large'});
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        let parsed = JSON.parse(reader.result);
        if (parsed.encrypted){
          const pass = await showAppPrompt('Enter the password used to encrypt this backup.',{
            title:'Encrypted backup',inputType:'password',inputLabel:'Password',confirmLabel:'Unlock',cancelLabel:'Cancel'
          });
          if (!pass) return;
          try { parsed = JSON.parse(await decryptData(parsed, pass)); }
          catch (e){
            await showAppAlert('Incorrect password or corrupt file.',{title:'Unable to unlock backup'});
            return;
          }
        }
        const clean = sanitizeImport(parsed);
        if (!clean) throw new Error('Invalid file format');
        const replaceCurrent = await showAppConfirm('Replace all current data with the imported file?',{
          title:'Replace data?',confirmLabel:'Replace',cancelLabel:'Keep current data',destructive:true
        });
        if (!replaceCurrent) return;
        if (!await autoBackup()) {
          await showAppAlert('A safety backup could not be created. Import was cancelled to protect your current data.',{title:'Import cancelled'});
          return;
        }
        await applyImport(clean);
      } catch (e){
        await showAppAlert('Import failed: ' + e.message,{title:'Import failed'});
      }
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
function buildCSVContent(){
  let csv = 'Date,Habit,Status,Actual,Target,Unit,Note,TimeOfDay\n';
  for (const h of state.habits){
    const dates = new Set();
    try {
      activityStore.listForHabit(h.id).forEach(record => dates.add(record.date));
    } catch (error) {
      console.warn('Activity records could not be read for CSV export.',error);
    }
    const legacyPrefix = DATA_PREFIX + h.id + ':';
    for (const key of window.HabitStorage.keys()){
      if (!key.startsWith(legacyPrefix)) continue;
      const match = key.slice(legacyPrefix.length).match(/^(\d{4})-(\d{2})$/);
      if (!match) continue;
      const year = Number(match[1]), month = Number(match[2]) - 1;
      const mask = parseInt(window.HabitStorage.getItem(key),36);
      if (!Number.isFinite(mask)) continue;
      for (let day=1;day<=daysInMonth(year,month);day++){
        if (getBit(mask,day-1) === 1) dates.add(formatLocalDate(new Date(year,month,day)));
      }
    }
    for (const dateString of Array.from(dates).sort()){
      const date = new Date(dateString + 'T00:00:00');
      const record = getActivityRecordForDate(h,date);
      const legacyDone = getBit(loadMonth(h.id,date.getFullYear(),date.getMonth()),date.getDate()-1) === 1;
      let status = '', actual = '', target = '', unit = '';
      if (record && record.status === 'skipped'){
        status = 'Rest day';
      } else if (['quantitative','timer'].includes(h.trackingType)){
        const progress = getTrackingProgress(h,date);
        if (!record && !legacyDone) continue;
        actual = h.trackingType === 'timer'
          ? (record && Number.isFinite(record.durationSeconds) ? record.durationSeconds : progress.current)
          : (record && Number.isFinite(record.value) ? record.value : progress.current);
        target = h.targetValue;
        unit = h.unit;
        status = progress.complete ? 'Completed' : Number(actual) > 0 ? 'Partial' : 'Not completed';
      } else if (record && record.status === 'partial'){
        status = 'Partial';
      } else if ((record && record.status === 'completed') || legacyDone){
        status = 'Done';
      } else {
        continue;
      }
      const note = window.HabitStorage.getItem(noteKey(h.id,dateString)) || '';
      csv += [
        csvCell(dateString),csvCell(h.name),csvCell(status),
        csvCell(actual),csvCell(target),csvCell(unit),csvCell(note),
        csvCell(h.timeOfDay || 'anytime')
      ].join(',') + '\n';
    }
  }
  return csv;
}
function exportCSV(){
  const csv = buildCSVContent();
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'habits-' + formatLocalDate(new Date()) + '.csv');
  showToast('CSV exported');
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
      if (isCompletedOnDate(h,d)) doneCnt++;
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
      const done = isCompletedOnDate(h,d);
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
/* ---------- large-title navigation ---------- */
function updateScrollEdgeIndicators(scrollRoot){
  if(!scrollRoot) return;
  const maxScroll=Math.max(0,scrollRoot.scrollHeight-scrollRoot.clientHeight);
  const position=Math.max(0,scrollRoot.scrollTop);
  scrollRoot.classList.toggle('has-scroll-before',position>8);
  scrollRoot.classList.toggle('has-scroll-after',maxScroll-position>8);
}

function renderLargeTitle(view,title){
  const topbar = document.getElementById('topbar');
  const inlineTitle = document.getElementById('viewTitle');
  const tabbar = document.getElementById('tabs');
  inlineTitle.textContent = title;
  topbar.classList.remove('is-scrolled');
  tabbar.classList.remove('is-minimized');
  const heading = el('h1',{class:'large-title',tabindex:'-1'},title);
  const sentinel = el('div',{class:'large-title-sentinel','aria-hidden':'true'});
  view.appendChild(heading);
  view.appendChild(sentinel);
  if (_titleObserver){ _titleObserver.disconnect(); _titleObserver = null; }
  if (_titleScrollRoot && _titleScrollHandler){
    _titleScrollRoot.removeEventListener('scroll',_titleScrollHandler);
  }
  if (_titleScrollIntentCleanup) _titleScrollIntentCleanup();
  if (_scrollEdgeObserver) _scrollEdgeObserver.disconnect();
  const scrollRoot = document.getElementById('view');
  let userScrollDirection = 0;
  let touchStartY = null;
  const onWheel = event => {
    if (Math.abs(event.deltaY) > 3) userScrollDirection = Math.sign(event.deltaY);
  };
  const onTouchStart = event => {
    touchStartY = event.touches && event.touches.length ? event.touches[0].clientY : null;
  };
  const onTouchMove = event => {
    if (touchStartY === null || !event.touches || !event.touches.length) return;
    const nextY = event.touches[0].clientY;
    const fingerDelta = touchStartY - nextY;
    if (Math.abs(fingerDelta) > 3) userScrollDirection = Math.sign(fingerDelta);
    touchStartY = nextY;
  };
  const onTouchEnd = () => { touchStartY = null; };
  const onKeyDown = event => {
    if (['ArrowDown','PageDown',' '].includes(event.key)) userScrollDirection = 1;
    else if (['ArrowUp','PageUp'].includes(event.key)) userScrollDirection = -1;
  };
  scrollRoot.addEventListener('wheel',onWheel,{passive:true});
  scrollRoot.addEventListener('touchstart',onTouchStart,{passive:true});
  scrollRoot.addEventListener('touchmove',onTouchMove,{passive:true});
  scrollRoot.addEventListener('touchend',onTouchEnd,{passive:true});
  scrollRoot.addEventListener('touchcancel',onTouchEnd,{passive:true});
  scrollRoot.addEventListener('keydown',onKeyDown);
  _titleScrollIntentCleanup = () => {
    scrollRoot.removeEventListener('wheel',onWheel);
    scrollRoot.removeEventListener('touchstart',onTouchStart);
    scrollRoot.removeEventListener('touchmove',onTouchMove);
    scrollRoot.removeEventListener('touchend',onTouchEnd);
    scrollRoot.removeEventListener('touchcancel',onTouchEnd);
    scrollRoot.removeEventListener('keydown',onKeyDown);
    touchStartY = null;
    userScrollDirection = 0;
  };
  const updateTitleCollapse = () => {
    const titleBottom = heading.getBoundingClientRect().bottom;
    const viewTop = scrollRoot.getBoundingClientRect().top;
    const currentScrollTop = scrollRoot.scrollTop;
    updateScrollEdgeIndicators(scrollRoot);
    topbar.classList.toggle('is-scrolled',titleBottom <= viewTop);
    if (currentScrollTop <= 8 || userScrollDirection < 0) tabbar.classList.remove('is-minimized');
    else if (userScrollDirection > 0 && currentScrollTop > 8) tabbar.classList.add('is-minimized');
    userScrollDirection = 0;
  };
  _titleScrollRoot = scrollRoot;
  _titleScrollHandler = updateTitleCollapse;
  scrollRoot.addEventListener('scroll',updateTitleCollapse,{passive:true});
  updateScrollEdgeIndicators(scrollRoot);
  if(typeof MutationObserver==='function'){
    _scrollEdgeObserver=new MutationObserver(()=>updateScrollEdgeIndicators(scrollRoot));
    _scrollEdgeObserver.observe(scrollRoot,{
      childList:true,subtree:true,attributes:true,attributeFilter:['hidden']
    });
  }
  requestAnimationFrame(updateTitleCollapse);
  if (typeof IntersectionObserver === 'function'){
    _titleObserver = new IntersectionObserver(() => updateTitleCollapse(),{
      root:scrollRoot,rootMargin:'0px',threshold:0
    });
    _titleObserver.observe(sentinel);
  }
}

function focusViewHeading(){
  const heading = document.querySelector('#view .large-title');
  if (heading && typeof heading.focus === 'function') heading.focus({preventScroll:true});
}

function finishFirstRun(mode='empty'){
  window.HabitStorage.setItem(FIRST_RUN_COMPLETED_KEY,mode);
  firstRunPending = false;
  render();
  focusViewHeading();
}

function createSampleData(){
  if (state.habits.length) return;
  const today = todayDate();
  const definitions = [
    {name:'Morning walk',icon:'🚶',color:COLORS[5],type:'daily',timeOfDay:'morning',category:'Fitness'},
    {name:'Read 10 pages',icon:'📚',color:COLORS[7],type:'weekdays',timeOfDay:'evening',category:'Learning'},
    {name:'Stretch',icon:'🧘',color:COLORS[3],type:'weekend',timeOfDay:'anytime',category:'Health'}
  ];
  state.habits = definitions.map((definition,index)=>({
    ...definition,
    id:newId(),
    order:index,
    startDate:formatLocalDate(new Date(today.getFullYear(),today.getMonth(),today.getDate()-20)),
    customTarget:4,
    specificDays:[1,2,3,4,5],
    archived:false,
    paused:false,
    trackingType:'binary',
    targetValue:null,
    unit:'',
    goalDirection:'build'
  }));

  state.habits.forEach((habit,index)=>{
    const months = new Map();
    for(let offset=20;offset>=0;offset--){
      const date = new Date(today);
      date.setDate(today.getDate()-offset);
      if(!isScheduledOn(habit,date)) continue;
      const completionInterval = index===0 ? 5 : index===1 ? 4 : 3;
      if((offset + index*2) % completionInterval === 0) continue;
      const key = monthKey(habit.id,date.getFullYear(),date.getMonth());
      const mask = months.get(key) || 0;
      months.set(key,(mask | (1 << (date.getDate()-1))) >>> 0);
    }
    for(const [key,mask] of months){
      const match = key.match(/^ht:d:[^:]+:(\d{4})-(\d{2})$/);
      if(match) saveMonth(habit.id,Number(match[1]),Number(match[2])-1,mask);
    }
  });

  window.HabitStorage.setItem(
    noteKey(state.habits[0].id,formatLocalDate(today)),
    'Sample note: a short walk helped me reset and focus.'
  );
  window.HabitStorage.setItem(FIRST_RUN_COMPLETED_KEY,'sample');
  saveMeta();
  firstRunPending = false;
  render();
  focusViewHeading();
  showToast('Sample habits and progress are ready to explore');
}

function renderFirstRun(view){
  const screen = el('section',{
    class:'first-run-screen',
    'data-first-run':'true',
    'aria-labelledby':'first-run-promise'
  });
  const hero = el('div',{class:'first-run-hero'},
    el('div',{class:'first-run-eyebrow'},'HABIT TRACKER'),
    el('h2',{id:'first-run-promise'},'Habit SLOs: miss a day, stay within budget'),
    el('p',{},'Build a few meaningful habits, see your progress, and recover without turning one missed day into a lost streak.')
  );
  const actions = el('div',{class:'first-run-actions'});
  const sample = el('button',{class:'first-run-primary',type:'button'},'Try with sample data');
  sample.addEventListener('click',createSampleData);
  const empty = el('button',{class:'first-run-secondary',type:'button'},'Start with an empty tracker');
  empty.addEventListener('click',()=>finishFirstRun('empty'));
  actions.append(sample,empty);
  screen.append(hero,actions);

  if(installState()==='ios-guide'){
    const installCard = el('section',{class:'first-run-install','aria-label':'Install on iPhone'},
      el('div',{class:'first-run-share-icon','aria-hidden':'true'},installShareSvg()),
      el('div',{class:'first-run-install-copy'},
        el('h3',{},'Add to Home Screen'),
        el('p',{},'Share, then Add to Home Screen in Safari for an app-like experience.')
      )
    );
    const guide = el('button',{class:'first-run-install-button',type:'button'},'Show iPhone install steps');
    guide.addEventListener('click',openIOSInstallGuide);
    installCard.append(guide);
    screen.append(installCard);
  } else if(installState()==='chromium-ready'){
    const install = el('button',{class:'first-run-install-button',type:'button'},'Install Habit Tracker');
    install.addEventListener('click',triggerInstall);
    screen.append(install);
  }

  view.append(screen);
}

/* ---------- main render dispatcher ---------- */
function render(){
  _monthCache = new Map();
  _lastDayKey = dayKey(todayDate());
  const view = document.getElementById('view');
  view.innerHTML = '';
  if(firstRunPending){
    renderLargeTitle(view,'Welcome');
    renderFirstRun(view);
    document.getElementById('tabs').hidden = true;
    document.getElementById('btnAdd').hidden = true;
    return;
  }
  document.getElementById('tabs').hidden = false;
  const title = currentView === 'today' ? 'Today' : currentView === 'stats' ? 'Stats' : 'Settings';
  renderLargeTitle(view,title);
  if (currentView === 'today') renderToday(view);
  else if (currentView === 'stats') renderStats(view);
  else renderSettings(view);
  document.querySelectorAll('#tabs .tab').forEach(t => {
    const active = t.dataset.view === currentView;
    t.classList.toggle('active', active);
    if (active) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
    const symbol = t.dataset.icon;
    const existingIcon = t.querySelector('svg');
    if (symbol && existingIcon) existingIcon.replaceWith(icon(symbol,{filled:active}));
  });
  document.getElementById('btnAdd').hidden = currentView !== 'today';
  if (window.HabitStorage.getItem(BACKUP_FAILED_FLAG)){
    window.HabitStorage.removeItem(BACKUP_FAILED_FLAG);
    setTimeout(() => showToast('Auto-backup storage is full — export a file to protect your data', 'Export', openExportSheet), 600);
  }
}

function filterTodayHabits(habits,query = '',category = 'all'){
  return window.TodayModel.filterHabits(habits,query,category,sanitizeCategory);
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
function getTodayViewDate(){
  return window.TodayModel.getViewDate(todayDate(),todayDateOffset);
}

function isCompletedOnDate(habit,date){
  if (habit && habit.goalDirection && habit.goalDirection !== 'build') return false;
  if (habit && ['quantitative','timer'].includes(habit.trackingType)){
    const progress = getTrackingProgress(habit,date);
    return !!progress && progress.complete;
  }
  const record = getActivityRecordForDate(habit,date);
  if (record) return record.status === 'completed';
  return getBit(loadMonth(habit.id,date.getFullYear(),date.getMonth()),date.getDate()-1) === 1;
}

function buildTodayCarouselSlides(bySlot,isPending,completedInSlotFor){
  return window.TodayModel.buildCarouselSlides(
    bySlot,
    isPending,
    completedInSlotFor,
    TIME_OF_DAY_BY_VALUE
  );
}

function renderTodayHeader(viewDate){
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = state.userName ? ', ' + state.userName : '';
  const dateText = formatDate(viewDate,{
    weekday:'long',day:'numeric',month:'long'
  });
  const datePrefix = todayDateOffset === 0 ? 'Today' : todayDateOffset === -1 ? 'Yesterday' : '';
  const dateLabel = datePrefix ? datePrefix + ' · ' + dateText : dateText;

  const previous = el('button',{
    class:'date-step-btn',type:'button','aria-label':'Previous day',
    title:'View previous day'
  },icon('chevron-left'));
  previous.onclick = () => {
    todayDateOffset--;
    todayCarouselIndex = null;
    todayCarouselSlotKey = null;
    render();
  };
  const next = el('button',{
    class:'date-step-btn',type:'button','aria-label':'Next day',
    title:'View next day',disabled:todayDateOffset >= 0
  },icon('chevron-right'));
  next.onclick = () => {
    if (todayDateOffset < 0){
      todayDateOffset++;
      todayCarouselIndex = null;
      todayCarouselSlotKey = null;
      render();
    }
  };

  const dateNav = el('div',{class:'today-date-nav','role':'group','aria-label':'Date navigation'},
    previous,
    el('span',{class:'today-date-label','aria-live':'polite'},dateLabel),
    next
  );

  const searchAndFilterButton = el('button',{
    class:'today-icon-btn',type:'button','aria-label':'Search and filter habits',
    'aria-expanded':String(todayFiltersOpen),'aria-controls':'today-filter-panel',
    title:'Search and filter habits'
  },icon('search'));
  searchAndFilterButton.onclick = () => {
    todayFiltersOpen = !todayFiltersOpen;
    render();
    if (todayFiltersOpen){
      const input = document.getElementById('today-habit-search');
      if (input) input.focus();
    }
  };

  const actions = state.habits.length
    ? el('div',{class:'today-actions'},searchAndFilterButton)
    : el('div',{class:'today-actions','aria-hidden':'true'});
  return el('section',{class:'today-header','aria-label':'Today overview'},
    el('div',{class:'today-header-copy'},
      el('div',{class:'today-greeting'},greeting + name + ' ☀️'),
      dateNav
    ),
    actions
  );
}

function renderTodayProgress(active,viewDate){
  const summary = window.TodayModel.summarizeProgress(
    active,
    viewDate,
    isScheduledOn,
    isRestDay,
    isCompletedOnDate
  );
  const title = todayDateOffset === 0 ? "Today's progress" : 'Daily progress';
  const subtitle = summary.total === 0 ? 'No habits scheduled for this day' :
    summary.remaining === 0 ? 'All scheduled habits completed!' :
    summary.remaining + ' habit' + (summary.remaining === 1 ? '' : 's') + ' remaining';

  const percent = Number.isFinite(summary.percent) ? Math.max(0,Math.min(100,summary.percent)) : 0;
  return el('section',{
    class:'today-progress-card',id:'today-progress-card','aria-label':'Daily progress'
  },
    el('div',{class:'today-progress-layout'},
      el('div',{
        class:'today-progress-ring',role:'progressbar',
        'aria-label':'Scheduled habits completed',
        'aria-valuemin':'0','aria-valuemax':'100',
        'aria-valuenow':String(percent),
        'aria-valuetext':summary.completed + ' of ' + summary.total + ' completed',
        style:'--progress:' + percent + '%'
      },el('span',{class:'today-progress-ring-value'},percent + '%')),
      el('div',{class:'today-progress-details'},
        el('div',{class:'today-progress-top'},
          el('span',{},title),
          el('span',{class:'today-progress-count'},summary.completed + ' / ' + summary.total)
        ),
        el('div',{class:'today-progress-sub','aria-live':'polite'},subtitle)
      )
    )
  );
}

function renderMiniWeekDots(h,refDate){
  const wrap = el('div',{
    class:'habit-dots-row','role':'group',
    'aria-label':'Last seven days for ' + h.name
  });
  const today = todayDate();
  const records = getHabitActivityMap(h);
  let streak = 0;
  const supportsDailyStreak = ['daily','weekdays','weekend','specific_days'].includes(h.type);

  for (let offset=6; offset>=0; offset--){
    const date = new Date(refDate);
    date.setDate(date.getDate()-offset);
    const record = records.get(formatLocalDate(date)) || null;
    const scheduled = isScheduledOn(h,date);
    const rest = !!record && record.status === 'skipped';
    const trackedProgress = getTrackingProgress(h,date);
    const completed = trackedProgress ? trackedProgress.complete :
      record ? record.status === 'completed' :
        getBit(loadMonth(h.id,date.getFullYear(),date.getMonth()),date.getDate()-1) === 1;
    const partial = trackedProgress
      ? trackedProgress.current > 0 && !trackedProgress.complete
      : !!(record && record.status === 'partial');
    let stateKey = 'off', label = 'Not scheduled';
    if (rest){
      stateKey = 'rest';
      label = 'Rest day';
    } else if (partial){
      stateKey = 'partial';
      label = trackedProgress
        ? 'Partially completed · ' + (h.trackingType === 'timer'
          ? formatTrackingAmount(trackedProgress.current,'timer') + ' of ' + formatTrackingAmount(trackedProgress.target,'timer') + ' minutes'
          : formatTrackingAmount(trackedProgress.current,'quantitative') + ' of ' + formatTrackingAmount(trackedProgress.target,'quantitative') + ' ' + h.unit)
        : 'Partially completed';
    } else if (completed){
      stateKey = 'on';
      label = 'Completed';
    } else if (scheduled){
      stateKey = date < today ? 'missed' : 'pending';
      label = date < today ? 'Not completed' : 'Not yet completed';
    }
    const dateLabel = formatDate(date,{month:'short',day:'numeric'});
    wrap.appendChild(el('span',{
      class:'habit-dot ' + stateKey,
      role:'img',
      title:dateLabel + ': ' + label,
      'aria-label':dateLabel + ': ' + label,
      'data-state':stateKey
    }));
  }

  if (supportsDailyStreak){
    for (let offset=0; offset<7; offset++){
      const date = new Date(refDate);
      date.setDate(date.getDate()-offset);
      if (date > today || !isScheduledOn(h,date)) continue;
      const record = records.get(formatLocalDate(date)) || null;
      if (record && record.status === 'skipped') continue;
      const completed = isCompletedOnDate(h,date);
      if (completed) streak++;
      else if (isSameDay(date,today)) continue;
      else break;
    }
    if (streak > 0){
      wrap.appendChild(el('span',{class:'habit-streak-lbl'},streak + 'd streak'));
    }
  }
  return wrap;
}

function renderToday(view){
  const today = todayDate();
  const viewDate = getTodayViewDate();
  const y = viewDate.getFullYear(), m = viewDate.getMonth();
  const active = state.habits.filter(h => !h.archived).sort((a,b) => a.order-b.order);
  const archived = state.habits.filter(h => h.archived).sort((a,b) => a.order-b.order);
  const filteredActive = filterTodayHabits(active,todaySearchQuery,todayCategoryFilter);
  const filteredArchived = filterTodayHabits(archived,todaySearchQuery,todayCategoryFilter);

  view.appendChild(renderTodayHeader(viewDate));

  if (active.length > 0 && (!state.lastBackupAt ||
      (Date.now()-state.lastBackupAt > 7*86400000))){
    const banner = el('button',{class:'backup-banner',type:'button'},
      el('span',{class:'backup-warning-label'},icon('warning'),el('span',{},'Backup overdue')),el('span',{},'Tap to export'));
    banner.addEventListener('click',openExportSheet);
    view.appendChild(banner);
  }

  if (!active.length && !archived.length){
    view.appendChild(el('div',{class:'empty'},'Start your first habit using the + button above.'));
    const grid = el('div',{class:'template-grid'});
    for (const template of STARTER_TEMPLATES){
      const button = el('button',{class:'template-btn',type:'button'},
        el('span',{},template.icon),el('span',{},template.name));
      button.onclick = () => {
        const habit = {
          ...template,id:newId(),order:state.habits.length,
          startDate:formatLocalDate(new Date()),customTarget:4,
          specificDays:[1,2,3,4,5],timeOfDay:'anytime'
        };
        state.habits.push(habit);
        saveMeta();
        render();
        fireConfetti();
      };
      grid.appendChild(button);
    }
    view.appendChild(grid);
    return;
  }

  view.appendChild(renderTodayProgress(active,viewDate));

  const filtersActive = !!todaySearchQuery.trim() || todayCategoryFilter !== 'all';
  const filterPanel = el('section',{
      id:'today-filter-panel',class:'habit-filter-panel','aria-label':'Find habits'
    });
    const search = el('input',{
      id:'today-habit-search',type:'search',
      placeholder:'Search habits or categories',
      'aria-label':'Search habits by name or category',
      autocomplete:'off'
    });
    search.value = todaySearchQuery;
    search.addEventListener('input',() => {
      const cursor = search.selectionStart;
      todaySearchQuery = search.value;
      rerenderTodayFilters('today-habit-search',cursor);
    });
    const searchWrap = el('div',{class:'habit-filter-search'},
      el('label',{class:'sr-only',for:'today-habit-search'},'Search habits'),
      search);

    const categories = Array.from(new Set(
      state.habits.map(h => sanitizeCategory(h.category))
    )).sort();
    const categorySelect = el('select',{
      id:'today-habit-category',
      'aria-label':'Filter habits by category'
    });
    categorySelect.appendChild(el('option',{value:'all'},'All categories'));
    for (const category of categories){
      categorySelect.appendChild(el('option',{value:category},category));
    }
    categorySelect.value = todayCategoryFilter;
    categorySelect.addEventListener('change',() => {
      todayCategoryFilter = categorySelect.value;
      rerenderTodayFilters('today-habit-category');
    });

    filterPanel.appendChild(searchWrap);
    filterPanel.appendChild(el('div',{class:'habit-filter-category'},categorySelect));
    if (filtersActive){
      const clear = el('button',{class:'habit-filter-clear',type:'button'},'Clear filters');
      clear.onclick = () => {
        todaySearchQuery = '';
        todayCategoryFilter = 'all';
        todayFiltersOpen = true;
        rerenderTodayFilters('today-habit-search',0);
      };
      filterPanel.appendChild(clear);
    }
  filterPanel.hidden = !todayFiltersOpen;
  view.appendChild(filterPanel);

  if (filtersActive){
    const archivedSuffix = filteredArchived.length
      ? ' · ' + filteredArchived.length + ' archived match' +
        (filteredArchived.length === 1 ? '' : 'es')
      : '';
    view.appendChild(el('div',{
      class:'habit-filter-summary',role:'status','aria-live':'polite'
    },filteredActive.length + ' of ' + active.length + ' active habit' +
      (active.length === 1 ? '' : 's') + ' match' + archivedSuffix));
    if (!filteredActive.length && !filteredArchived.length){
      view.appendChild(el('div',{class:'habit-filter-empty'},
        'No habits match your search and category filter.'));
    } else if (filteredActive.length && !filteredActive.some(h =>
      isScheduledOn(h,viewDate) && !isRestDay(h,viewDate))){
      view.appendChild(el('div',{class:'habit-filter-empty'},
        'No matching active habits are scheduled for this day.'));
    }
  }

  if (todayDateOffset === 0){
    const backfillSlot = el('div',{id:'backfill-slot'});
    view.appendChild(backfillSlot);
    syncBackfillBtn(active,today);
  }

  const scheduled = filteredActive.filter(h =>
    isScheduledOn(h,viewDate) && !isRestDay(h,viewDate));
  const bySlot = {morning:[],afternoon:[],evening:[],anytime:[]};
  for (const habit of scheduled){
    const slot = SLOT_ORDER.includes(habit.timeOfDay) ? habit.timeOfDay : 'anytime';
    bySlot[slot].push(habit);
  }

  const isPending = habit => !isCompletedOnDate(habit,viewDate);
  const slideDefs = buildTodayCarouselSlides(
    bySlot,
    isPending,
    habit => {
      const record = getActivityRecordForDate(habit,viewDate);
      return record && record.completedInSlot;
    }
  );

  if (!slideDefs.length){
    todayCarouselIndex = null;
    todayCarouselSlotKey = null;
    view.appendChild(el('div',{class:'today-slide-empty'},
      'No matching habits are scheduled for this day.'));
  } else {
    const slotKeys = ['morning','afternoon','evening'];
    const rememberedIndex = slideDefs.findIndex(definition => definition.key === todayCarouselSlotKey);
    let defaultSlide = rememberedIndex;
    if (defaultSlide < 0){
      const preferredIndex = slotKeys.indexOf(currentTimeSlot());
      const searchOrder = [0,1,2].map(offset => (preferredIndex + offset) % 3);
      const preferredKey = searchOrder
        .map(index => slotKeys[index])
        .find(key => slideDefs.some(definition => definition.key === key));
      defaultSlide = preferredKey
        ? slideDefs.findIndex(definition => definition.key === preferredKey)
        : slideDefs.findIndex(definition => definition.key === 'anytime');
      if (defaultSlide < 0) defaultSlide = 0;
    }
    todayCarouselIndex = defaultSlide;
    todayCarouselSlotKey = slideDefs[defaultSlide].key;

    const paginationEnabled = slideDefs.length > 1;
    const dotsWrap = paginationEnabled ? el('div',{
      class:'carousel-dots','role':'group','aria-label':'Time of day views'
    }) : null;
    const slideLabels = slideDefs.map(definition => TIME_OF_DAY_BY_VALUE[definition.key].label);
    const carousel = el('div',{
      class:'today-carousel',role:'region',
      'aria-label':'Swipe between ' + slideLabels.join(', ') + ' habit views',
      tabindex:'0'
    });
    const slideElements = [];
    const dotElements = [];

    const setActiveDot = index => {
      dotElements.forEach((dot,dotIndex) => {
        dot.classList.toggle('active',dotIndex === index);
        if (dotIndex === index) dot.setAttribute('aria-current','true');
        else dot.removeAttribute('aria-current');
      });
      slideElements.forEach((slide,slideIndex) => {
        const active = slideIndex === index;
        slide.classList.toggle('active',active);
        slide.inert = !active;
        if (active) slide.removeAttribute('aria-hidden');
        else slide.setAttribute('aria-hidden','true');
      });
    };
    const scrollToSlide = index => {
      const slide = slideElements[index];
      if (!slide) return;
      todayCarouselIndex = index;
      todayCarouselSlotKey = slideDefs[index].key;
      const left = carousel.scrollLeft +
        slide.getBoundingClientRect().left - carousel.getBoundingClientRect().left;
      const reduceMotion = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const previousScrollBehavior = carousel.style.scrollBehavior;
      if (reduceMotion) carousel.style.scrollBehavior = 'auto';
      carousel.scrollTo({left,behavior:reduceMotion ? 'auto' : 'smooth'});
      carousel.style.scrollBehavior = previousScrollBehavior;
      setActiveDot(index);
    };

    slideDefs.forEach((definition,index) => {
      const timeOption = TIME_OF_DAY_BY_VALUE[definition.key];
      const slide = el('section',{
        class:'today-slide','data-slide-index':String(index),
        'data-time-of-day':definition.key,
        'aria-label':timeOption.label + ' habits'
      });
      if (!definition.rows.length){
        slide.appendChild(el('div',{class:'today-slide-empty'},
          'No ' + timeOption.label + ' habits scheduled.'));
      } else {
        const group = el('div',{class:'grouped'});
        for (const item of definition.rows){
          group.appendChild(renderHabitRow(item.habit,viewDate,y,m,{
            disableSwipe:true,showWeekDots:true,completionSlot:definition.key,
            ...(item.carryoverLabel ? {carryoverLabel:item.carryoverLabel} : {})
          }));
        }
        slide.appendChild(group);
      }
      slideElements.push(slide);
      carousel.appendChild(slide);

      if (paginationEnabled){
        const dot = el('button',{
          class:'carousel-dot' + (index === defaultSlide ? ' active' : ''),
          type:'button','aria-label':'View ' + timeOption.label + ' habits',
          title:'View ' + timeOption.label + ' habits'
        });
        dot.dataset.slideIndex = String(index);
        dot.onclick = () => scrollToSlide(index);
        if (index === defaultSlide) dot.setAttribute('aria-current','true');
        dotElements.push(dot);
        dotsWrap.appendChild(dot);
      }
    });

    setActiveDot(defaultSlide);
    if (paginationEnabled) view.appendChild(dotsWrap);
    view.appendChild(carousel);

    let carouselReady = false;
    const currentSlideIndex = () => Math.max(0,Math.min(slideElements.length-1,
      Number.isInteger(todayCarouselIndex) ? todayCarouselIndex : defaultSlide));
    const alignActiveSlide = () => {
      if (!carousel.isConnected || !carousel.clientWidth) return;
      const index = currentSlideIndex();
      const previousScrollBehavior = carousel.style.scrollBehavior;
      carousel.style.scrollBehavior = 'auto';
      carousel.scrollLeft = index * carousel.clientWidth;
      carousel.style.scrollBehavior = previousScrollBehavior;
      setActiveDot(index);
    };
    requestAnimationFrame(() => {
      if (!carousel.isConnected) return;
      alignActiveSlide();
      carouselReady = true;
      if (typeof ResizeObserver === 'function'){
        const resizeObserver = new ResizeObserver(() => {
          if (!carouselReady || !carousel.isConnected) return;
          requestAnimationFrame(alignActiveSlide);
        });
        resizeObserver.observe(carousel);
      }
    });

    let scrollFrame = null;
    carousel.addEventListener('scroll',() => {
      if (!carouselReady || scrollFrame) return;
      scrollFrame = requestAnimationFrame(() => {
        const index = Math.max(0,Math.min(slideElements.length-1,
          Math.round(carousel.scrollLeft / Math.max(1,carousel.clientWidth))));
        todayCarouselIndex = index;
        todayCarouselSlotKey = slideDefs[index].key;
        setActiveDot(index);
        scrollFrame = null;
      });
    },{passive:true});
  }

  if (filteredArchived.length){
    if (!showArchived){
      const button = el('button',{
        class:'btn secondary',type:'button',style:'margin-top:18px'
      },'Show archived (' + filteredArchived.length + ')');
      button.onclick = () => { showArchived = true; render(); };
      view.appendChild(button);
    } else {
      view.appendChild(el('div',{class:'section-header'},'Archived'));
      const group = el('div',{class:'grouped'});
      for (const habit of filteredArchived){
        group.appendChild(renderHabitRow(habit,viewDate,y,m,{disableSwipe:true}));
      }
      view.appendChild(group);
      const button = el('button',{
        class:'btn secondary',type:'button',style:'margin-top:14px'
      },'Hide archived');
      button.onclick = () => { showArchived = false; render(); };
      view.appendChild(button);
    }
  }
}

function renderHabitRow(h,today,y,m,options = {}){
  const isBuild = !h.goalDirection || h.goalDirection === 'build';
  const done = isCompletedOnDate(h,today);
  const sched = isScheduledOn(h, today) && !h.archived;
  const c = isBuild ? completedInMonth(h, y, m) : 0;
  const e = isBuild ? expectedForMonth(h, y, m, today) : 0;
  const pct = isBuild ? pctFor(c, e) : null;

  const row = el('div', { class: 'grouped-row' });
  row.dataset.habitId = h.id;
  const trackingProgress = isBuild ? getTrackingProgress(h,today) : null;
  const trackingLabel = trackingProgress
    ? (h.trackingType === 'timer'
      ? formatTrackingAmount(trackingProgress.current,'timer') + ' / ' +
        formatTrackingAmount(trackingProgress.target,'timer') + ' min'
      : formatTrackingAmount(trackingProgress.current,'quantitative') + ' / ' +
        formatTrackingAmount(trackingProgress.target,'quantitative') + ' ' + h.unit)
    : '';
  const habitMain = el('div',{class:'habit-main'},
    el('div',{class:'habit-name'},h.name),
    el('div',{class:'habit-meta habit-row-meta'},
      el('span',{class:'habit-category','data-category':sanitizeCategory(h.category)},sanitizeCategory(h.category)),
      el('span',{},(pct != null ? `${c}/${e} · ` : '') + TYPE_LABELS[h.type]),
      !isBuild ? el('span',{class:'habit-category'},h.goalDirection === 'break' ? 'Break' : 'Reduce') : null)
  );
  if (trackingProgress){
    habitMain.appendChild(el('div',{class:'habit-tracking-detail'},trackingLabel));
    habitMain.appendChild(el('div',{
      class:'habit-tracking-progress',
      role:'progressbar',
      'aria-label':h.name + ' daily progress',
      'aria-valuemin':'0',
      'aria-valuemax':'100',
      'aria-valuenow':String(Math.round(trackingProgress.ratio * 100)),
      'aria-valuetext':trackingLabel
    },el('span',{style:'width:' + Math.round(trackingProgress.ratio * 100) + '%'})));
  }
  if (options.showWeekDots) habitMain.appendChild(renderMiniWeekDots(h,today));
  // The habit opener and completion action are sibling buttons, never nested.
  const openButton = el('button', { class: 'habit-open', type: 'button' },
    makeAvatar(h, false),habitMain
  );
  let swiped = false;
  openButton.onclick = (event) => {
    if (!options.disableSwipe && swiped) {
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
  if (options.carryoverLabel){
    row.appendChild(el('span',{
      class:'slot-pill','aria-label':'Continued from ' + options.carryoverLabel
    },options.carryoverLabel));
  }

  if (!isBuild){
    const logLabel = h.goalDirection === 'break' ? 'Log occurrence' : 'Log usage';
    const logButton = el('button',{
      class:'btn secondary habit-log-action',
      type:'button',
      'aria-label':logLabel,
      title:logLabel
    },'＋');
    logButton.disabled = !sched;
    logButton.onclick = async event => {
      event.stopPropagation();
      if (h.goalDirection === 'break') await logBreakOccurrence(h);
      else await logReduceMeasurement(h);
    };
    row.appendChild(logButton);
  } else if (trackingProgress){
    const logButton = el('button',{
      class:'check tracking-check',
      type:'button',
      disabled:!sched,
      'aria-label':'Log ' + h.name + ' progress',
      title:'Log ' + h.name + ' progress'
    },'+');
    logButton.onclick = event => {
      event.stopPropagation();
      openTrackingEntry(h.id,today);
    };
    row.appendChild(logButton);
  } else {
    const toggle = el('button', {
      class: 'check' + (done ? ' on' : ''), type: 'button',
      style: done ? `background:${h.color};border-color:${h.color}` : `border-color:${h.color}`,
      disabled: !sched,
      'aria-label': done ? `Mark ${h.name} not done` : `Mark ${h.name} done`,
      'aria-pressed': done ? 'true' : 'false'
    });
    if (done) toggle.appendChild(checkmarkSvg(contrastTextColor(h.color)));
    toggle.onclick = (ev) => { ev.stopPropagation(); toggleDay(h.id, today, options.completionSlot); };
    row.appendChild(toggle);
  }

  if (isBuild && !options.disableSwipe && !trackingProgress){
    let startX = 0, curX = 0;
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
  }
  return row;
}

function makeBackfillBtn(active, yest){
  const btn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:12px; padding:10px; font-size:0.875rem' }, '↺ Log yesterday');
  btn.onclick = () => openQuickBackfill(active, yest);
  return btn;
}

function syncBackfillBtn(active, today){
  const sched = active.filter(x => isScheduledOn(x, today) && !isRestDay(x,today));
  const done = sched.filter(x => isCompletedOnDate(x,today));
  const yest = new Date(today); yest.setDate(yest.getDate() - 1);
  const schedYest = active.filter(x => isScheduledOn(x, yest) && !isRestDay(x,yest));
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

function toggleDay(habitId, date, completionSlot){
  const h = state.habits.find(x => x.id === habitId);
  const plan = window.TodayModel.planCompletionToggle(h,date,{
    isScheduledOn,
    isCompletedOnDate,
    readMonthMask:(habitValue,targetDate) =>
      loadMonth(habitValue.id,targetDate.getFullYear(),targetDate.getMonth()),
    setBit
  });
  if (!plan) return;
  saveMonth(h.id,plan.year,plan.month,plan.nextMask);
  syncActivityCompletion(h,date,plan.completed,completionSlot);
  haptic(12);

  if (plan.completed){
    checkMilestone(h,date);
    const scheduled = state.habits.filter(x =>
      !x.archived && isScheduledOn(x,date) && !isRestDay(x,date)
    );
    const allDone = scheduled.length > 0 &&
      scheduled.every(x => isCompletedOnDate(x,date));
    if (allDone) fireConfetti();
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
  active.filter(h => isScheduledOn(h, yest) && !isRestDay(h,yest)).forEach(h => {
    const row = el('div', { class: 'grouped-row' }, makeAvatar(h, true));
    const main = el('div',{class:'habit-main'},el('div',{class:'habit-name'},h.name));
    if (['quantitative','timer'].includes(h.trackingType)){
      const progress = getTrackingProgress(h,yest);
      const detail = h.trackingType === 'timer'
        ? formatTrackingAmount(progress.current,'timer') + ' / ' +
          formatTrackingAmount(progress.target,'timer') + ' min'
        : formatTrackingAmount(progress.current,'quantitative') + ' / ' +
          formatTrackingAmount(progress.target,'quantitative') + ' ' + h.unit;
      main.appendChild(el('div',{class:'habit-tracking-detail'},detail));
      row.appendChild(main);
      const log = el('button',{
        class:'btn secondary',type:'button',
        'aria-label':'Log ' + h.name + ' progress'
      },'Log progress');
      log.onclick = () => openTrackingEntry(h.id,yest);
      row.appendChild(log);
      g.appendChild(row);
      return;
    }
    row.appendChild(main);
    const done = isCompletedOnDate(h,yest);
    const check = el('button', { class: 'check' + (done ? ' on' : ''), type: 'button',
      style: done ? `background:${h.color};border-color:${h.color}` : `border-color:${h.color}`,
      'aria-label':done ? 'Mark ' + h.name + ' not done' : 'Mark ' + h.name + ' done',
      'aria-pressed':String(done) });
    if (done) check.appendChild(checkmarkSvg(contrastTextColor(h.color)));
    /* Inline toggle — flip the checkbox in place instead of re-opening the
       modal, which previously re-attached listeners on every tap. */
    check.onclick = () => {
      const mask = loadMonth(h.id, y, m);
      const isDone = getBit(mask, idx) === 1;
      saveMonth(h.id, y, m, setBit(mask, idx, isDone ? 0 : 1));
      syncActivityCompletion(h, yest, !isDone);
      haptic(8);
      check.classList.toggle('on', !isDone);
      check.setAttribute('aria-pressed',String(!isDone));
      check.style.background = !isDone ? h.color : '';
      check.style.borderColor = h.color;
      check.replaceChildren();
      if (!isDone) check.appendChild(checkmarkSvg(contrastTextColor(h.color)));
    };
    row.appendChild(check); g.appendChild(row);
  });
  c.appendChild(g);
  showModal();
}

/* ---------- insights ---------- */
function computeBestDayOfWeek(active,today){
  const result = window.StatsModel.computeBestDayOfWeek(
    active,today,{isScheduledOn,isCompletedOnDate}
  );
  return result ? {
    day:getWeekdayLabels(0,'long')[result.dayIndex],
    rate:result.rate
  } : null;
}
function computeMostConsistent(active,today){
  return window.StatsModel.computeMostConsistent(
    active,today,{isScheduledOn,countDoneInRange}
  );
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
  const summary = window.CalendarHistoryModel.summarizeHistoryRange(
    active,
    new Date(year,0,1),
    new Date(year,11,31),
    today,
    {isScheduledOn,isCompletedOnDate},
    {excludeFuture:true,levelThresholds:[1,0.75,0.5]}
  );
  return {year,...summary};
}

function renderHeatmapDayDetails(container,active,date){
  const label = formatDate(date,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  const scheduled = active.filter(h=>isScheduledOn(h,date));
  const completed = scheduled.filter(h=>isCompletedOnDate(h,date));
  container.replaceChildren();
  container.appendChild(el('div',{class:'heatmap-day-details-heading'},
    el('strong',{},label),
    el('span',{},completed.length+' of '+scheduled.length+' scheduled habits completed')
  ));
  if (!scheduled.length){
    container.appendChild(el('p',{class:'habit-meta'},'No habits were scheduled for this date.'));
    return;
  }
  const list = el('div',{class:'heatmap-day-detail-list'});
  for (const habit of scheduled){
    const rest = isRestDay(habit,date);
    const done = isCompletedOnDate(habit,date);
    const tracked = ['quantitative','timer'].includes(habit.trackingType) ? getTrackingProgress(habit,date) : null;
    const status = rest ? 'Rest day' : done ? 'Completed' :
      tracked && tracked.current>0 ? 'In progress' : 'Not completed';
    list.appendChild(el('div',{class:'heatmap-day-detail-row'},
      el('span',{},habit.name),
      el('span',{class:'heatmap-day-detail-status'+(done?' is-complete':'')},status)
    ));
  }
  container.appendChild(list);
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
  const prev = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Previous year' }, icon('chevron-left'));
  prev.onclick = () => { yearHeatmapOffset--; render(); };
  const next = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Next year' }, icon('chevron-right'));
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
  const weekdayNames = getWeekdayLabels(state.weekStart,'short');
  [1,3,5].forEach(i => labels.appendChild(el('span', {}, weekdayNames[i])));
  const grid = el('div', { class: 'year-grid',role:'group','aria-label':year+' daily activity cells' });
  const firstOffset = (new Date(year, 0, 1).getDay() - state.weekStart + 7) % 7;
  for (let i = 0; i < firstOffset; i++) grid.appendChild(el('span', { class: 'year-day empty', 'aria-hidden': 'true' }));
  const dayDetails = el('div',{id:'year-heatmap-day-details',class:'heatmap-day-details','aria-live':'polite'});
  for (const day of activity.days){
    const dateLabel = formatDate(day.date,{month:'short',day:'numeric',year:'numeric'});
    const detail = day.future ? 'Not yet reached' : day.done+' of '+day.scheduled+' scheduled habits completed';
    const dateButton = el('button',{
      type:'button',class:'year-day'+(day.future?' future':''),
      'data-date':formatLocalDate(day.date),'data-level':String(day.level),
      'aria-pressed':'false',
      'aria-label':dateLabel+': '+detail+'. Select to view habit details.',
      title:dateLabel+': '+detail,disabled:!!day.future
    },el('span',{class:'year-day-marker','aria-hidden':'true'}));
    dateButton.onclick = () => {
      grid.querySelectorAll('.year-day[aria-pressed="true"]').forEach(node=>node.setAttribute('aria-pressed','false'));
      dateButton.setAttribute('aria-pressed','true');
      renderHeatmapDayDetails(dayDetails,active,day.date);
    };
    grid.appendChild(dateButton);
  }
  gridLayout.appendChild(labels); gridLayout.appendChild(grid); layout.appendChild(gridLayout); card.appendChild(layout);
  const legend = el('div', { class: 'year-legend', 'aria-label': 'Completion legend' },
    el('span', {}, 'Less'),
    ...[0,1,2,3,4].map(level => el('span', { class: 'year-day-legend', 'data-level': String(level), 'aria-hidden': 'true' })),
    el('span', {}, 'More'));
  card.appendChild(legend);
  card.appendChild(dayDetails);
  view.appendChild(card);
}

/* ---------- weekly review ---------- */
function computeWeekReview(active,weekStart,today){
  return window.StatsModel.computeWeekReview(active,weekStart,today,{
    isScheduledOn,
    expectedForWeek,
    countDoneInRange,
    isCompletedOnDate,
    sanitizeCategory,
    getWeekStart
  });
}

function renderWeeklyReview(view, active, today){
  const weekStart = getWeekStart(today);
  weekStart.setDate(weekStart.getDate() + weekReviewOffset * 7);
  const review = computeWeekReview(active, weekStart, today);
  const label = review.isCurrentWeek
    ? 'Week to date'
    : formatDate(review.start,{month:'short',day:'numeric'}) +
      ' – ' + formatDate(review.end,{month:'short',day:'numeric',year:'numeric'});

  const card = el('section', { class:'week-review-card', 'aria-label':'Weekly habit review' });
  const header = el('div', { class:'week-review-header' },
    el('div', { class:'week-review-heading' },
      el('strong', {}, 'Weekly review'),
      el('span', {}, label)));
  const nav = el('div', { class:'week-review-nav' });
  const prev = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Previous week' }, icon('chevron-left'));
  prev.onclick = () => { weekReviewOffset--; render(); };
  const next = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Next week' }, icon('chevron-right'));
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
const STATS_DISCLOSURE_KEYS = window.SettingsModel.STATS_DISCLOSURE_KEYS;

function loadStatsPreferences(){
  try {
    const parsed = JSON.parse(window.HabitStorage.getItem(STATS_PREFERENCES_KEY) || '{}');
    statsPreferences = window.SettingsModel.sanitizeStatsPreferences(parsed);
  } catch(error) {
    statsPreferences = window.SettingsModel.defaultStatsPreferences();
  }
}

function saveStatsPreferences(){
  try { window.HabitStorage.setItem(STATS_PREFERENCES_KEY, JSON.stringify(statsPreferences)); }
  catch (e) { console.warn('Stats preferences could not be saved', e); }
}
function setStatsSectionsExpanded(expanded){
  for (const key of STATS_DISCLOSURE_KEYS){
    statsPreferences[key + 'Collapsed'] = !expanded;
    const body = document.getElementById('stats-' + key + '-content');
    const toggle = document.querySelector('[data-stats-toggle="' + key + '"]');
    if (body) body.hidden = !expanded;
    if (toggle){
      toggle.setAttribute('aria-expanded', String(expanded));
      const chevron = toggle.querySelector('.stats-collapsible-chevron');
      if (chevron) chevron.textContent = expanded ? '⌃' : '⌄';
    }
  }
  saveStatsPreferences();

}
function appendStatsDisclosure(view,key,title,summary,renderContent){
  const preferenceKey = key + 'Collapsed';
  const expanded = !statsPreferences[preferenceKey];
  const section = el('section', { class:'stats-collapsible', 'data-stats-section':key });
  const toggle = el('button', {
    class:'stats-collapsible-toggle',
    type:'button',
    'data-stats-toggle':key,
    'aria-expanded':String(expanded),
    'aria-controls':'stats-' + key + '-content'
  },
    el('span', { class:'stats-collapsible-copy' },
      el('strong', { class:'stats-collapsible-title' }, title),
      el('span', { class:'stats-collapsible-summary' }, summary)),
    el('span', { class:'stats-collapsible-chevron', 'aria-hidden':'true' }, expanded ? '⌃' : '⌄')
  );
  const content = el('div', {
    id:'stats-' + key + '-content',
    class:'stats-collapsible-content',
    hidden:!expanded
  });
  renderContent(content);
  toggle.onclick = () => {
    const nextExpanded = content.hidden;
    content.hidden = !nextExpanded;
    toggle.setAttribute('aria-expanded', String(nextExpanded));
    toggle.querySelector('.stats-collapsible-chevron').textContent = nextExpanded ? '⌃' : '⌄';
    statsPreferences[preferenceKey] = !nextExpanded;
    saveStatsPreferences();

  };
  section.appendChild(toggle);
  section.appendChild(content);
  view.appendChild(section);
}
function statsWeekReview(active,today){
  const start = getWeekStart(today);
  return computeWeekReview(active,start,today);
}
function statsHabitRow(h,stats){
  const row = el('button', {
    class:'stats-habit-row',
    type:'button',
    'data-stats-habit':h.id
  });
  row.appendChild(makeAvatar(h,true));
  const main = el('span', { class:'stats-habit-main' });
  const top = el('span', { class:'stats-habit-top' },
    el('span', { class:'stats-habit-name' }, h.name),
    el('span', { class:'stats-habit-percent' },
      stats.completionRate == null ? (stats.paused ? 'Paused' : '—') : stats.completionRate + '%')
  );
  const detail = stats.completionRate == null
    ? (stats.paused ? 'Paused' : 'No target this week')
    : stats.completed + '/' + stats.expected + ' this week';
  main.appendChild(top);
  main.appendChild(el('span', { class:'stats-habit-meta' }, sanitizeCategory(h.category) + ' · ' + detail));
  if (stats.completionRate != null){
    const progress = el('span', {
      class:'stats-habit-progress',
      role:'progressbar',
      'aria-label':h.name + ' weekly progress',
      'aria-valuemin':'0',
      'aria-valuemax':'100',
      'aria-valuenow':String(stats.completionRate)
    });
    progress.appendChild(el('span', { style:'width:' + stats.completionRate + '%' }));
    main.appendChild(progress);
  }
  row.appendChild(main);
  row.appendChild(el('span', { class:'stats-habit-arrow', 'aria-hidden':'true' }, icon('chevron-right')));
  row.onclick = () => openCalendar(h.id);
  return row;
}
function rankedStatsHabits(active,review,sort){
  return window.StatsModel.rankHabits(active,review,sort);
}

function renderStatsHabitRows(container,habits,statsById,emptyMessage){
  container.replaceChildren();
  if (!habits.length){
    container.appendChild(el('div',{class:'stats-empty'},emptyMessage));
    return;
  }
  for (const h of habits){
    const stats = statsById.get(h.id);
    if (stats) container.appendChild(statsHabitRow(h,stats));
  }
}
function renderForgivingInsights(view,active,today){
  const summary = computeForgivingSummary(active,today);
  const card = el('section',{class:'forgiving-card','aria-label':'Forgiving consistency insights'});
  card.appendChild(el('div',{class:'forgiving-heading'},
    el('strong',{},'Consistency, not perfection'),
    el('p',{},'Small wins count. One missed opportunity per week is forgiven for routines scheduled at least five days a week; planned rest days are excluded.')));
  const metrics = el('div',{class:'forgiving-metrics'});
  const metric = (value,label,detail) => el('div',{class:'forgiving-metric'},
    el('strong',{},value),el('span',{},label),el('small',{},detail));
  const last7 = summary.last7Days, last30 = summary.last30Days;
  metrics.appendChild(metric(last7.completionRate == null ? '—' : last7.completionRate + '%',
    'Last 7 days',formatForgivingUnits(last7.earned) + ' / ' + formatForgivingUnits(last7.eligible) +
      ' eligible · ' + formatForgivingUnits(last7.tolerated) + ' forgiven'));
  metrics.appendChild(metric(last30.completionRate == null ? '—' : last30.completionRate + '%',
    'Last 30 days',formatForgivingUnits(last30.earned) + ' / ' + formatForgivingUnits(last30.eligible) +
      ' eligible · ' + formatForgivingUnits(last30.tolerated) + ' forgiven'));
  metrics.appendChild(metric(String(last30.restDays),'Rest days','Excluded from progress'));
  card.appendChild(metrics);

  const recovery = summary.recovery.lastRecovery;
  let recoveryText = 'A missed opportunity does not erase earlier progress. Keep your next step small.';
  if (recovery){
    const unit = recovery.weekly ? 'weekly goal' : 'scheduled day';
    const plural = recovery.missedOpportunities === 1 ? '' : 's';
    recoveryText = recovery.habitName + ' picked back up after ' + recovery.missedOpportunities +
      ' ' + unit + plural + (recovery.daysBetween === null ? '.' :
      ' over ' + recovery.daysBetween + ' calendar days.');
  } else if (summary.recovery.currentMissRun > 0){
    recoveryText = 'Your next small action can restart the routine. Earlier progress still counts.';
  }
  card.appendChild(el('p',{class:'forgiving-recovery'},recoveryText));
  card.appendChild(el('p',{class:'forgiving-footnote'},
    'Progress windows use completed days through yesterday. Lower-frequency habits use their weekly targets instead of a daily buffer; existing streaks and history are unchanged.'));
  view.appendChild(card);
}

function renderStatsOverview(view,active,today){
  if (!active.length){
    view.appendChild(el('section',{class:'stats-welcome-card'},
      el('strong',{},'Your progress starts with your first habit'),
      el('p',{},'Add a habit, record a little progress, and your dashboard will grow with you.')));
    view.appendChild(el('div',{class:'stats-empty'},'Your overview will appear here after you add a habit.'));
    return;
  }
  const buildHabits = active.filter(h => !h.goalDirection || h.goalDirection === 'build');
  const review = statsWeekReview(buildHabits,today);
  const scheduledToday = buildHabits.filter(h => isScheduledOn(h,today) && !isRestDay(h,today));
  const completedToday = scheduledToday.filter(h => isCompletedOnDate(h,today)).length;
  const todayLabel = scheduledToday.length ? completedToday + '/' + scheduledToday.length : '—';
  const weeklyLabel = review.totalExpected ? review.totalCompleted + '/' + review.totalExpected : '—';
  const metrics = el('div',{class:'stats-metrics'},
    el('div',{class:'stats-metric'},
      el('strong',{},todayLabel),
      el('span',{},'Today')),
    el('div',{class:'stats-metric'},
      el('strong',{},weeklyLabel),
      el('span',{},'This week')),
    el('div',{class:'stats-metric'},
      el('strong',{},String(review.activeDays)),
      el('span',{},'Active days'))
  );
  view.appendChild(metrics);
  renderSreReliabilityOverview(view,active,today);
  renderForgivingInsights(view,buildHabits,today);

  const firstStart = active.reduce((earliest,h) => {
    const date = new Date(h.startDate + 'T00:00:00');
    return !earliest || date < earliest ? date : earliest;
  },null);
  const daysSinceStart = firstStart ? Math.max(0,Math.floor((today - firstStart) / 86400000)) : 0;
  if (daysSinceStart < 14){
    view.appendChild(el('div',{class:'stats-welcome-card'},
      el('strong',{},'You’re building your baseline'),
      el('p',{},'Keep recording your habits. Longer-term patterns and insights will become more useful as your history grows.')));
  }

  const snapshotHeading = el('div',{class:'stats-section-heading'},
    el('div',{},
      el('strong',{},'Habit snapshot'),
      el('span',{},'A quick look at this week’s progress')
    ),
    el('button',{class:'stats-text-action',type:'button'},'View Build habits (' + buildHabits.length + ')')
  );
  snapshotHeading.querySelector('button').onclick = () => {
    statsTab = 'habits';
    render();
    const tab = document.getElementById('stats-tab-habits');
    if (tab) tab.focus();
  };
  view.appendChild(snapshotHeading);
  const ranked = rankedStatsHabits(buildHabits,review,'attention');
  const eligible = ranked.habits.filter(h => {
    const stats = ranked.statsById.get(h.id);
    return stats && stats.completionRate != null;
  });
  const snapshot = el('div',{class:'stats-habit-list stats-habit-list-compact'});
  renderStatsHabitRows(snapshot,eligible.slice(0,3),ranked.statsById,
    'No habits have a scheduled target for the rest of this week.');
  view.appendChild(snapshot);
}
function renderStatsHabits(view,active,today){
  if (!active.length){
    view.appendChild(el('div',{class:'stats-empty'},'Add a habit to see its individual progress and history.'));
    return;
  }
  const review = statsWeekReview(active,today);
  const controls = el('div',{class:'stats-filters'});
  const searchLabel = el('label',{for:'stats-habit-search'},'Search habits');
  const search = el('input',{
    id:'stats-habit-search',
    type:'search',
    placeholder:'Search by habit or category',
    'aria-label':'Search habits by name or category'
  });
  const categoryLabel = el('label',{for:'stats-habit-category'},'Category');
  const category = el('select',{id:'stats-habit-category','aria-label':'Filter habits by category'});
  category.appendChild(el('option',{value:'all'},'All categories'));
  for (const name of HABIT_CATEGORIES) category.appendChild(el('option',{value:name},name));
  const sortLabel = el('label',{for:'stats-habit-sort'},'Sort by');
  const sort = el('select',{id:'stats-habit-sort','aria-label':'Sort habits'});
  for (const [value,label] of [['attention','Needs attention'],['highest','Highest progress'],['name','Name']]){
    sort.appendChild(el('option',{value},label));
  }
  sort.value = statsPreferences.sort || 'attention';
  controls.appendChild(el('div',{class:'stats-filter-field stats-search-field'},searchLabel,search));
  controls.appendChild(el('div',{class:'stats-filter-field'},categoryLabel,category));
  controls.appendChild(el('div',{class:'stats-filter-field stats-sort-field'},sortLabel,sort));
  view.appendChild(controls);

  const count = el('div',{class:'stats-results-count','aria-live':'polite'});
  const list = el('div',{class:'stats-habit-list'});
  view.appendChild(count);
  view.appendChild(list);
  const updateRows = () => {
    const filtered = filterTodayHabits(active,search.value,category.value);
    const ranked = rankedStatsHabits(filtered,review,sort.value);
    count.textContent = filtered.length + (filtered.length === 1 ? ' habit' : ' habits');
    renderStatsHabitRows(list,ranked.habits,ranked.statsById,
      'No habits match your search and category filter.');
  };
  search.addEventListener('input',updateRows);
  category.addEventListener('change',updateRows);
  sort.addEventListener('change',() => {
    statsPreferences.sort = sort.value;
    saveStatsPreferences();
    updateRows();
  });
  updateRows();
}
function renderMonthlyActivity(view,active,today){
  if (!heatmapState.y){
    heatmapState.y = today.getFullYear();
    heatmapState.m = today.getMonth();
  }
  const y = heatmapState.y, m = heatmapState.m;
  const monthGrid = window.CalendarHistoryModel.buildMonthGrid(y,m,state.weekStart);
  const history = window.CalendarHistoryModel.summarizeHistoryRange(
    active,
    new Date(y,m,1),
    new Date(y,m,monthGrid.daysInMonth),
    today,
    {isScheduledOn,isCompletedOnDate},
    {levelThresholds:[1,0.66,0.33]}
  );
  view.appendChild(el('div',{class:'section-header'},
    formatDate(new Date(y,m,1),{month:'long',year:'numeric'})));
  const card = el('div',{class:'heatmap-card'});
  const nav = el('div',{class:'heatmap-header'});
  const prev = el('button',{class:'heatmap-nav',type:'button','aria-label':'Previous month'},icon('chevron-left'));
  prev.onclick = () => {
    const previous = window.CalendarHistoryModel.normalizeMonth(y,m,-1);
    heatmapState.y = previous.year;
    heatmapState.m = previous.month;
    render();
  };
  const next = el('button',{class:'heatmap-nav',type:'button','aria-label':'Next month'},icon('chevron-right'));
  next.onclick = () => {
    const following = window.CalendarHistoryModel.normalizeMonth(y,m,1);
    heatmapState.y = following.year;
    heatmapState.m = following.month;
    render();
  };
  nav.appendChild(prev);
  nav.appendChild(el('div',{class:'heatmap-title'},
    formatDate(new Date(y,m,1),{month:'long'})));
  nav.appendChild(next);
  card.appendChild(nav);

  const monthLabel = formatDate(new Date(y,m,1),{month:'long',year:'numeric'});
  const grid = el('div',{class:'heatmap-grid',role:'group','aria-label':monthLabel+' daily completion heatmap'});
  getWeekdayLabels(state.weekStart,'narrow')
    .forEach(d=>grid.appendChild(el('div',{class:'heatmap-dow'},d)));
  for(let index=0;index<monthGrid.leadingEmptyCells;index++){
    grid.appendChild(el('span',{class:'heatmap-day empty','aria-hidden':'true'}));
  }
  const dayDetails = el('div',{id:'monthly-heatmap-day-details',class:'heatmap-day-details','aria-live':'polite'});
  for(const day of history.days){
    const date=day.date;
    const dateLabel=formatDate(date,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
    const detail=day.future?'Not yet reached':day.done+' of '+day.scheduled+' scheduled habits completed';
    const dayButton=el('button',{
      type:'button',
      class:'heatmap-day'+(day.future?' future':'')+(isSameDay(date,today)?' today':''),
      'data-date':formatLocalDate(date),'data-level':String(day.level),
      'aria-label':dateLabel+': '+detail+'. Select to view habit details.',
      'aria-pressed':'false',title:dateLabel+': '+detail,disabled:!!day.future
    },String(date.getDate()));
    dayButton.onclick=()=>{
      grid.querySelectorAll('.heatmap-day[aria-pressed="true"]').forEach(node=>node.setAttribute('aria-pressed','false'));
      dayButton.setAttribute('aria-pressed','true');
      renderHeatmapDayDetails(dayDetails,active,date);
    };
    grid.appendChild(dayButton);
  }
  card.appendChild(el('div',{class:'heatmap-grid-scroll',tabindex:'0','aria-label':monthLabel+' heatmap scroll area'},grid));
  card.appendChild(dayDetails);
  view.appendChild(card);
}
function renderStatsCategoryBreakdown(view,active,today){
  const y = heatmapState.y || today.getFullYear();
  const m = heatmapState.y ? heatmapState.m : today.getMonth();
  const totals = new Map();
  for (const h of active){
    const name = sanitizeCategory(h.category);
    const current = totals.get(name) || {done:0,expected:0};
    current.done += completedInMonth(h,y,m);
    current.expected += expectedForMonth(h,y,m,today);
    totals.set(name,current);
  }
  const group = el('div',{class:'grouped'});
  for (const [name,value] of [...totals.entries()].sort((a,b) => a[0].localeCompare(b[0]))){
    const row = el('div',{class:'grouped-row no-press'},
      el('div',{class:'category-mark','data-category':name,'aria-hidden':'true'},name.slice(0,1)),
      el('div',{class:'habit-main'},
        el('div',{class:'habit-name'},name),
        el('div',{class:'habit-meta'},value.done + '/' + (value.expected || '—') + ' scheduled completions')
      )
    );
    const pct = pctFor(value.done,value.expected);
    if (pct != null) row.appendChild(el('span',{class:'pill ' + statusFor(value.done,value.expected)},pct + '%'));
    group.appendChild(row);
  }
  view.appendChild(group);
}
function renderStatsTrends(view,active,today){
  if (!active.length){
    view.appendChild(el('div',{class:'stats-empty'},'Add habits and record activity to start building your trends.'));
    return;
  }
  renderInsights(view,active,today);
  const expandAll = el('button',{
    class:'btn secondary stats-bulk-action',
    type:'button'
  },'Expand all');
  expandAll.onclick = () => setStatsSectionsExpanded(true);
  const collapseAll = el('button',{
    class:'btn secondary stats-bulk-action',
    type:'button'
  },'Collapse all');
  collapseAll.onclick = () => setStatsSectionsExpanded(false);
  const toolbar = el('div',{class:'stats-trends-toolbar'},
    el('span',{},'Explore your activity over time'),
    el('div',{class:'stats-bulk-actions'},expandAll,collapseAll)
  );
  view.appendChild(toolbar);

  const categoryLabel = 'Completion by category · ' + new Set(active.map(h => sanitizeCategory(h.category))).size + ' categories';
  appendStatsDisclosure(view,'categories','Category Insights',categoryLabel,
    content => {
      content.appendChild(el('div',{class:'section-header'},'By category'));
      renderStatsCategoryBreakdown(content,active,today);
    });
  appendStatsDisclosure(view,'weekly','Weekly review','Review completion against your weekly targets',
    content => renderWeeklyReview(content,active,today));
  const monthSummary = formatDate(
    new Date(heatmapState.y || today.getFullYear(),heatmapState.y ? heatmapState.m : today.getMonth(),1),
    {month:'long',year:'numeric'});
  appendStatsDisclosure(view,'monthly','Monthly Activity',monthSummary,
    content => renderMonthlyActivity(content,active,today));
  appendStatsDisclosure(view,'yearly','Yearly Activity',String(today.getFullYear() + yearHeatmapOffset),
    content => renderYearHeatmap(content,active,today));

}
function renderStats(view){
  const today = todayDate();
  const active = state.habits.filter(h => !h.archived).sort((a,b) => a.order - b.order);
  const views = [
    {id:'overview',label:'Overview'},
    {id:'habits',label:'Habits'},
    {id:'trends',label:'Trends'}
  ];
  const tabs = el('div',{class:'stats-tabs',role:'tablist','aria-label':'Stats sections'});
  for (const item of views){
    const selected = statsTab === item.id;
    const tab = el('button',{
      id:'stats-tab-' + item.id,
      class:'stats-tab',
      type:'button',
      role:'tab',
      'aria-selected':String(selected),
      'aria-controls':'stats-panel',
      tabindex:selected ? '0' : '-1'
    },item.label);
    tab.onclick = () => {
      if (statsTab === item.id) return;
      statsTab = item.id;
      render();
      const focused = document.getElementById('stats-tab-' + item.id);
      if (focused) focused.focus();
    };
    tab.addEventListener('keydown',event => {
      const index = views.findIndex(option => option.id === item.id);
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % views.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index + views.length - 1) % views.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = views.length - 1;
      if (nextIndex == null) return;
      event.preventDefault();
      const next = document.getElementById('stats-tab-' + views[nextIndex].id);
      if (next) { next.focus(); next.click(); }
    });
    tabs.appendChild(tab);
  }
  view.appendChild(tabs);
  const panel = el('section',{
    id:'stats-panel',
    class:'stats-view-panel',
    role:'tabpanel',
    'aria-labelledby':'stats-tab-' + statsTab,
    tabindex:'0'
  });
  if (statsTab === 'habits') renderStatsHabits(panel,active,today);
  else if (statsTab === 'trends') renderStatsTrends(panel,active,today);
  else renderStatsOverview(panel,active,today);
  view.appendChild(panel);
}

async function logReduceMeasurement(habit){
  if (!habit || habit.goalDirection !== 'reduce') return false;
  const isTimer = habit.trackingType === 'timer';
  const isBinary = habit.trackingType === 'binary';
  const entered = isBinary ? '1' : await showAppPrompt(
    isTimer ? 'How many minutes did you spend?' : 'How much did you use or consume?',
    {title:'Log usage',inputLabel:isTimer ? 'Minutes' : ('Amount ('+(habit.unit || 'units')+')'),inputType:'number',confirmLabel:'Save',cancelLabel:'Cancel'}
  );
  if (entered === null || entered === '') return false;
  const amount = Number(entered);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000){
    showToast('Enter a valid amount greater than zero');
    return false;
  }
  try {
    goalStore.add({
      id:newId(),habitId:habit.id,date:formatLocalDate(new Date()),kind:'measurement',
      value:isTimer ? null : amount,
      durationSeconds:isTimer ? Math.round(amount*60) : null,
      trigger:'',reason:'',source:'app',createdAt:new Date().toISOString()
    });
    showToast('Usage recorded');
    return true;
  } catch (error) {
    showToast('Could not save usage. Existing history is unchanged.');
    console.warn('reduce measurement write failed',error);
    return false;
  }
}
function getReducePeriodStart(date,period){
  return window.StatsModel.getReducePeriodStart(date,period,state.weekStart);
}
function getReduceUsage(habit,date){
  return window.StatsModel.summarizeReduceUsage(
    habit,date,goalStore.listForHabit(habit.id),state.weekStart
  );
}

function getSreReliabilityMetrics(habit,today){
  const direction = habit && habit.goalDirection ? habit.goalDirection : 'build';
  const context = {
    weekStart:state.weekStart,
    isScheduledOn,
    isRestDay,
    isCompletedOnDate,
    expectedForWeek,
    getWeekStart
  };
  if(direction==='break' || direction==='reduce'){
    context.events = goalStore.listForHabit(habit.id);
  }
  return window.StatsModel.computeReliabilityMetrics(habit,today,context);
}

function renderSreReliabilityOverview(view,habits,today){
  const section = el('section',{class:'stats-welcome-card',style:'margin-top:16px'});
  section.appendChild(el('strong',{},'Personal reliability overview'));
  section.appendChild(el('p',{},'SLO attainment and error-budget health use the last seven complete days; streaks are tracked separately as consecutive completions.'));
  const rows = el('div',{class:'stats-sre-rows'});
  for (const habit of habits){
    const metrics = getSreReliabilityMetrics(habit,today);
    const row=el('div',{class:'stats-sre-row'},
      el('strong',{},habit.name)
    );
    if (metrics.direction === 'build'){
      const streak=computeStreaks(habit,today);
      const metricGroup=el('div',{
        class:'stats-sre-metrics',
        role:'group',
        'aria-label':habit.name+' reliability metrics'
      });
      const sloValue=metrics.attainment === null
        ? 'Not evaluated'
        : metrics.attainment+'% actual · '+metrics.sloTarget+'% objective';
      const budgetValue=metrics.eligible
        ? metrics.errorBudgetRemaining+' of '+metrics.allowedFailures+' remaining'
        : 'Not evaluated';
      const addMetric=(label,value)=>{
        metricGroup.appendChild(el('div',{class:'stats-sre-metric'},
          el('span',{class:'stats-sre-metric-label'},label),
          el('strong',{class:'stats-sre-metric-value'},value)
        ));
      };
      addMetric('SLO attainment',sloValue);
      addMetric('Error budget',budgetValue);
      addMetric('Streak',streak.current+' current · '+streak.best+' best');
      row.appendChild(metricGroup);
    } else {
      let detail = '';
      if (metrics.direction === 'break'){
        detail = metrics.currentStreak+' lapse-free days · '+metrics.occurrences7d+' occurrences / 7d · '+metrics.occurrences30d+' / 30d · best recovery '+metrics.bestRecoveryStreak+' days';
      } else {
        const usage = metrics.usage;
        const unit = habit.trackingType === 'timer' ? 'min' : (habit.unit || 'units');
        detail = usage.total+' / '+usage.limit+' '+unit+' this '+habit.limitPeriod+' · '+(metrics.adherent ? 'within limit' : 'limit exceeded');
      }
      row.appendChild(el('span',{},detail));
    }
    rows.appendChild(row);
  }
  section.appendChild(rows);
  view.appendChild(section);
}

async function logBreakOccurrence(habit){
  if (!habit || habit.goalDirection !== 'break') return false;
  const trigger = await showAppPrompt('What was the main trigger? You can leave this blank.',{
    title:'Log an occurrence',inputLabel:'Trigger (optional)',confirmLabel:'Continue',cancelLabel:'Cancel'
  });
  if (trigger === null) return false;
  const reason = await showAppPrompt('Add any context that could help you prevent a repeat. This is optional.',{
    title:'Blameless review',inputLabel:'Context (optional)',confirmLabel:'Save event',cancelLabel:'Cancel'
  });
  if (reason === null) return false;
  try {
    goalStore.add({
      id:newId(),habitId:habit.id,date:formatLocalDate(new Date()),kind:'occurrence',
      trigger:String(trigger).slice(0,120),reason:String(reason).slice(0,280),
      source:'app',createdAt:new Date().toISOString()
    });
    showToast('Occurrence recorded — use the insight to improve your system');
    return true;
  } catch (error) {
    showToast('Could not save occurrence. Your existing history is unchanged.');
    console.warn('goal event write failed',error);
    return false;
  }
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
    const s = h.goalDirection === 'break' || h.goalDirection === 'reduce' ? {current:0,best:0} : computeStreaks(h, today);
    c.appendChild(el('div', { class: 'sheet-header' },
      el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
      el('div', { class: 'sheet-title', style: 'display:flex;align-items:center;gap:8px' },
        makeAvatar(h, true), document.createTextNode(h.name)),
      el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => { hideModal(); openHabitForm(h); } }, 'Edit')
    ));

    const acts = el('div', { class: 'row-actions' });
    if (h.goalDirection === 'reduce'){
      const logUsage = el('button',{class:'btn primary',type:'button',style:'margin-top:0'},'＋ Log usage');
      logUsage.onclick = async () => { if (await logReduceMeasurement(h)) draw(); };
      acts.appendChild(logUsage);
      const usage = getReduceUsage(h,todayDate());
      const unit = h.trackingType === 'timer' ? 'minutes' : (h.unit || 'units');
      c.appendChild(el('div',{class:'habit-meta',style:'text-align:center;margin-top:10px'},
        usage.total+' / '+usage.limit+' '+unit+' · '+(usage.withinLimit ? usage.remaining+' remaining' : 'limit exceeded')));
      c.appendChild(el('div',{class:'habit-progress-track',role:'progressbar','aria-label':'Usage against limit','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(usage.percent)},
        el('div',{class:'habit-progress-fill',style:'width:'+usage.percent+'%'})));
    }
    if (h.goalDirection === 'break'){
      const logOccurrence = el('button',{class:'btn primary',type:'button',style:'margin-top:0'},'＋ Log occurrence');
      logOccurrence.onclick = async () => { if (await logBreakOccurrence(h)) draw(); };
      acts.appendChild(logOccurrence);
      const events = goalStore.listForHabit(h.id).filter(event => event.kind === 'occurrence');
      const last = events.length ? events[events.length - 1] : null;
      const daysSince = last ? Math.max(0,Math.floor((Date.parse(formatLocalDate(todayDate())+'T00:00:00Z')-Date.parse(last.date+'T00:00:00Z'))/86400000)) : null;
      c.appendChild(el('div',{class:'habit-meta',style:'text-align:center;margin-top:10px'},
        last ? ('Last occurrence: '+last.date+' · '+daysSince+' lapse-free days') : 'No occurrences recorded yet'));
      const eventList = el('div',{class:'habit-meta',style:'margin-top:10px'});
      eventList.appendChild(el('strong',{},'Recent occurrence history'));
      events.slice(-5).reverse().forEach(event => {
        const row = el('div',{class:'row-actions',style:'justify-content:space-between;align-items:center;margin-top:6px'});
        row.appendChild(el('span',{},event.date+(event.trigger ? ' · '+event.trigger : '')));
        const undo = el('button',{class:'btn secondary',type:'button',style:'margin-top:0'},'Remove');
        undo.setAttribute('aria-label','Remove accidental occurrence from '+event.date);
        undo.onclick = async () => {
          const confirmed = await showAppConfirm('Remove this occurrence? This is intended for accidental or incorrect entries.',{title:'Correct occurrence',confirmLabel:'Remove',cancelLabel:'Keep'});
          if (!confirmed) return;
          try { goalStore.remove(h.id,event.id,event.date); draw(); showToast('Occurrence corrected'); }
          catch(error){ showToast('Could not correct occurrence'); }
        };
        row.appendChild(undo); eventList.appendChild(row);
      });
      c.appendChild(eventList);
    }
    const remBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '📅 Reminder');
    remBtn.onclick = () => exportICS(h);
    acts.appendChild(remBtn);
    if (!h.goalDirection || h.goalDirection === 'build'){
      const shareBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '🔥 Share Streak');
      shareBtn.onclick = () => openStreakCardModal(h);
      acts.appendChild(shareBtn);
    }
    c.appendChild(acts);

    if (!h.goalDirection || h.goalDirection === 'build'){
      c.appendChild(el('section',{class:'habit-streak-summary','aria-label':'Streak summary'},
        el('div',{class:'habit-streak-current'},
          el('span',{class:'habit-streak-flame','aria-hidden':'true'},'🔥'),
          el('div',{class:'habit-streak-current-copy'},
            el('strong',{},String(s.current)),
            el('span',{},'Current streak:')
          )
        ),
        el('div',{class:'habit-streak-longest'},
          el('span',{},'Longest streak'),
          el('strong',{},s.best+' days')
        )
      ));
    }

    const nav = el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:16px' });
    const prev = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month' }, icon('chevron-left'));
    prev.onclick = () => { const previous = window.CalendarHistoryModel.normalizeMonth(y,m,-1); y = previous.year; m = previous.month; selectedDate = new Date(y,m,1); draw(); };
    const next = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month' }, icon('chevron-right'));
    next.onclick = () => { const following = window.CalendarHistoryModel.normalizeMonth(y,m,1); y = following.year; m = following.month; selectedDate = new Date(y,m,1); draw(); };
    nav.appendChild(prev);
    nav.appendChild(el('div', { style: 'flex:1;text-align:center;font-weight:600' },
      formatDate(new Date(y,m,1),{month:'long',year:'numeric'})));
    nav.appendChild(next);
    c.appendChild(nav);

    const monthLabel = formatDate(new Date(y,m,1),{month:'long',year:'numeric'});
    const grid = el('div', { class:'cal', role:'group', 'aria-label': h.name + ' completion calendar, ' + monthLabel });
    getWeekdayLabels(state.weekStart,'narrow').forEach(d => grid.appendChild(el('div', { class:'dow' },d)));
    const monthGrid = window.CalendarHistoryModel.buildMonthGrid(y,m,state.weekStart);
    for(let index=0;index<monthGrid.leadingEmptyCells;index++){
      grid.appendChild(el('div',{class:'day empty'}));
    }
    const goalEventsForMonth = h.goalDirection === 'break' || h.goalDirection === 'reduce'
      ? goalStore.listForHabit(h.id) : [];
    for (const monthDay of monthGrid.days){
      const d = monthDay.day;
      const date = monthDay.date;
      const dateKey = formatLocalDate(date);
      const goalEventsOnDate = goalEventsForMonth.filter(event => event.date === dateKey);
      const activityRecord = getActivityRecordForDate(h,date);
      const trackedProgress = h.goalDirection === 'build' ? getTrackingProgress(h,date) : null;
      const done = h.goalDirection === 'build' && (trackedProgress ? trackedProgress.complete : isCompletedOnDate(h,date));
      const hasNote = !!window.HabitStorage.getItem(noteKey(h.id, formatLocalDate(date)));
      const isSelected = isSameDay(date, selectedDate);
      const scheduled = isScheduledOn(h, date);
      const restDay = !!activityRecord && activityRecord.status === 'skipped';
      const dateLabel = formatDate(date,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
      const progressDescription = trackedProgress
        ? (h.trackingType === 'timer'
          ? formatTrackingAmount(trackedProgress.current,'timer') + ' of ' +
            formatTrackingAmount(trackedProgress.target,'timer') + ' minutes'
          : formatTrackingAmount(trackedProgress.current,'quantitative') + ' of ' +
            formatTrackingAmount(trackedProgress.target,'quantitative') + ' ' + h.unit)
        : '';
      const dayState = window.CalendarHistoryModel.describeCalendarDay({
        goalDirection:h.goalDirection,
        trackingType:h.trackingType,
        goalEventCount:goalEventsOnDate.length,
        trackedProgress:trackedProgress,
        progressDescription:progressDescription,
        done:done,
        restDay:restDay,
        hasNote:hasNote,
        scheduled:scheduled,
        future:date > today,
        today:isSameDay(date,today),
        selected:isSelected
      });
      const cell = el('button', {
        type:'button',
        class:dayState.className,
        style:done ? 'background:' + h.color : '',
        disabled:dayState.disabled,
        'aria-label':dateLabel + ', ' + dayState.stateLabels.join(', '),
        'aria-current':dayState.ariaCurrent
      },String(d));
      if (!dayState.disabled){
        cell.onclick = () => {
          // Selecting a rest day or measured-habit date must never create
          // a binary completion as a side effect of opening its detail.
          if (dayState.canToggleCompletion) toggleDay(h.id,date);
          selectedDate = date;
          draw();
        };
      }
      grid.appendChild(cell);
    }
    c.appendChild(grid);

    const dateStr = formatLocalDate(selectedDate);
    const hasNote = !!window.HabitStorage.getItem(noteKey(h.id, dateStr));
    c.appendChild(el('div', { class: 'section-header', style: 'margin-top:20px' }, 'Daily Note'));
    c.appendChild(el('div', { class: 'habit-meta', style: 'margin-bottom:8px' },
      `Note for ${formatDate(selectedDate,{weekday:'short',month:'short',day:'numeric',year:'numeric'})}${hasNote ? ' · saved' : ''}`));
    const textarea = el('textarea', {
      rows: '2', placeholder: 'How did it go? Any blockers?',
      maxlength: String(MAX_NOTE_LENGTH),
      style: 'resize:none', 'aria-label': 'Daily note'
    });
    textarea.value = window.HabitStorage.getItem(noteKey(h.id, dateStr)) || '';
    const saveNoteBtn = el('button', {
      class: 'btn secondary', type: 'button', style: 'margin-top:10px; padding:10px'
    }, 'Save Note');
    saveNoteBtn.onclick = () => {
      if (textarea.value.length > MAX_NOTE_LENGTH){
        showToast('Notes are limited to ' + MAX_NOTE_LENGTH.toLocaleString() + ' characters');
        return;
      }
      const v = textarea.value.trim();
      if (v) window.HabitStorage.setItem(noteKey(h.id, dateStr), v);
      else window.HabitStorage.removeItem(noteKey(h.id, dateStr));
      showToast('Note saved');
      draw();
    };
    c.appendChild(textarea);
    c.appendChild(saveNoteBtn);

    const selectedRecord = getActivityRecordForDate(h,selectedDate);
    const selectedProgress = getTrackingProgress(h,selectedDate);
    if (selectedProgress && (!selectedRecord || selectedRecord.status !== 'skipped') &&
        isScheduledOn(h,selectedDate) && selectedDate <= today){
      const progressText = h.trackingType === 'timer'
        ? formatTrackingAmount(selectedProgress.current,'timer') + ' / ' +
          formatTrackingAmount(selectedProgress.target,'timer') + ' minutes'
        : formatTrackingAmount(selectedProgress.current,'quantitative') + ' / ' +
          formatTrackingAmount(selectedProgress.target,'quantitative') + ' ' + h.unit;
      c.appendChild(el('div',{class:'habit-tracking-entry-summary'},
        el('strong',{},'Daily measured progress'),
        el('span',{},progressText + (selectedProgress.complete ? ' · Goal reached' : ''))
      ));
      const logProgressButton = el('button',{
        class:'btn secondary',type:'button',style:'margin-top:10px;width:100%'
      },'Log progress');
      logProgressButton.onclick = () => openTrackingEntry(h.id,selectedDate);
      c.appendChild(logProgressButton);
    }
    const isRestDay = !!selectedRecord && selectedRecord.status === 'skipped' &&
      selectedRecord.reason === 'Rest day';
    const selectedDone = isCompletedOnDate(h,selectedDate);
    if (isScheduledOn(h,selectedDate) && selectedDate <= today &&
        (!selectedRecord || isRestDay) && !selectedDone){
      const restButton = el('button',{
        class:'btn secondary',type:'button',style:'margin-top:10px;width:100%'
      },isRestDay ? 'Undo rest day' : 'Mark as rest day');
      restButton.classList.add('rest-day-action');
      restButton.onclick = () => {
        if (isRestDay){
          activityStore.remove(h.id,dateStr);
          showToast('Rest day removed');
        } else {
          const timestamp = new Date().toISOString();
          activityStore.set({
            habitId:h.id,date:dateStr,schemaVersion:window.HabitActivityStore.SCHEMA_VERSION,
            status:'skipped',source:'app',value:null,durationSeconds:null,
            completedAt:null,createdAt:timestamp,updatedAt:timestamp,reason:'Rest day'
          });
          showToast('Rest day recorded');
        }
        haptic(8);
        render();
        _focusRestore = document.querySelector('#tabs .tab[aria-current="page"]') ||
          document.getElementById('btnAdd');
        draw();
        showModal('.rest-day-action');
      };
      c.appendChild(restButton);
    } else if (isRestDay){
      c.appendChild(el('div',{class:'habit-meta','aria-live':'polite'},'This date is marked as a rest day.'));
    }
  }
  draw(); showModal();
}


function readQuickLogFavorites(){
  try{
    const raw=window.HabitStorage.getItem(QUICK_LOG_FAVORITES_KEY);
    const parsed=raw ? JSON.parse(raw) : {};
    return sanitizeQuickLogFavorites(parsed,state.habits);
  }catch(error){
    return {};
  }
}
function quickLogFavoriteScopeKey(habitId,trackingType,unit){
  const scope=trackingType==='timer' ? 'timer-seconds' : 'quantity-'+String(unit || 'units');
  return String(habitId)+'::'+scope;
}
function sanitizeQuickLogFavorites(value,habits){
  const source=value && typeof value==='object' && !Array.isArray(value) ? value : {};
  const validHabits=Array.isArray(habits) ? habits : [];
  const clean={};
  for(const habit of validHabits){
    if(!habit || !['quantitative','timer'].includes(habit.trackingType) ||
        typeof habit.id!=='string') continue;
    const key=quickLogFavoriteScopeKey(habit.id,habit.trackingType,habit.unit);
    const values=source[key];
    if(!Array.isArray(values)) continue;
    const maximum=habit.trackingType==='timer' ? 86400 : 1000000000;
    const selected=[];
    for(const value of values){
      if(!Number.isFinite(value) || value<=0 || value>maximum) continue;
      if(selected.some(existing=>Math.abs(existing-value)<0.000001)) continue;
      selected.push(value);
      if(selected.length>=MAX_QUICK_LOG_FAVORITES) break;
    }
    if(selected.length) clean[key]=selected;
  }
  return clean;
}
function getQuickLogFavorites(habitId,trackingType,unit){
  const key=quickLogFavoriteScopeKey(habitId,trackingType,unit);
  const values=readQuickLogFavorites()[key];
  if(!Array.isArray(values)) return [];
  const maximum=trackingType==='timer' ? 86400 : 1000000000;
  return values.filter(value=>Number.isFinite(value) && value>0 && value<=maximum)
    .slice(0,MAX_QUICK_LOG_FAVORITES);
}
async function persistQuickLogFavorites(map){
  window.HabitStorage.setItem(QUICK_LOG_FAVORITES_KEY,JSON.stringify(map));
  // IndexedDB writes are asynchronous; do not announce success until the
  // preference has committed and the storage layer has not rolled it back.
  await window.HabitStorage.flush();
}
async function addQuickLogFavorite(habitId,amount,trackingType,unit){
  const maximum=trackingType==='timer' ? 86400 : 1000000000;
  if(!Number.isFinite(amount) || amount<=0 || amount>maximum) return 'invalid';
  const key=quickLogFavoriteScopeKey(habitId,trackingType,unit);
  const map=readQuickLogFavorites();
  const values=getQuickLogFavorites(habitId,trackingType,unit);
  if(values.some(value=>Math.abs(value-amount)<0.000001)) return 'duplicate';
  if(values.length>=MAX_QUICK_LOG_FAVORITES) return 'limit';
  map[key]=[...values,amount];
  try{
    await persistQuickLogFavorites(map);
    return 'saved';
  }catch(error){
    return 'storage-error';
  }
}
async function removeQuickLogFavorite(habitId,amount,trackingType,unit){
  const key=quickLogFavoriteScopeKey(habitId,trackingType,unit);
  const map=readQuickLogFavorites();
  const values=getQuickLogFavorites(habitId,trackingType,unit);
  map[key]=values.filter(value=>Math.abs(value-amount)>=0.000001);
  try{
    await persistQuickLogFavorites(map);
    return true;
  }catch(error){
    return false;
  }
}

function openTrackingEntry(habitId,date){
  const habit = state.habits.find(item => item.id === habitId);
  if (!habit || !['quantitative','timer'].includes(habit.trackingType)) return;
  const selectedDate = date instanceof Date ? new Date(date) : new Date(String(date) + 'T00:00:00');
  if (!Number.isFinite(selectedDate.getTime())) return;
  const dateString = formatLocalDate(selectedDate);
  const isTimer = habit.trackingType === 'timer';
  const progress = getTrackingProgress(habit,selectedDate);
  _focusRestore = document.activeElement;
  const content = document.getElementById('modal-content');
  content.innerHTML = '';
  const addButton = el('button',{class:'sheet-btn primary',type:'button'},'Add progress');
  content.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:hideModal},'Cancel'),
    el('div',{class:'sheet-title'},'Log progress'),
    addButton
  ));
  const currentText = isTimer
    ? formatTrackingAmount(progress.current,'timer') + ' / ' +
      formatTrackingAmount(progress.target,'timer') + ' min'
    : formatTrackingAmount(progress.current,'quantitative') + ' / ' +
      formatTrackingAmount(progress.target,'quantitative') + ' ' + habit.unit;
  content.appendChild(el('div',{class:'habit-tracking-entry-summary'},
    el('strong',{},habit.name),
    el('span',{},currentText + (progress.complete ? ' · Goal reached' : ''))
  ));
  const labelText = isTimer ? 'Minutes to add' : 'Amount to add (' + habit.unit + ')';
  const input = el('input',{
    id:'habit-progress-amount',
    type:'number',
    min:isTimer ? '0.1' : '0.01',
    max:isTimer ? String(Math.max(0,(86400-progress.current)/60)) : '1000000000',
    step:isTimer ? '0.1' : '0.01',
    inputmode:'decimal',
    placeholder:isTimer ? 'e.g. 15' : 'e.g. 500',
    'aria-describedby':'habit-progress-help'
  });
  content.appendChild(el('label',{for:'habit-progress-amount'},labelText));
  content.appendChild(input);
  content.appendChild(el('p',{id:'habit-progress-help',class:'habit-meta'},
    isTimer
      ? 'Enter elapsed minutes. Time is added to this day, up to 24 hours.'
      : 'This amount is added to the total recorded for this day.'));
  const favoriteSection=el('div',{
    class:'quick-log-favorites',
    role:'group',
    'aria-label':'Saved quick-log favourites',
    hidden:true
  });
  function favoriteAmountLabel(amount){
    return isTimer
      ? formatTrackingAmount(amount,'timer')+' min'
      : formatTrackingAmount(amount,'quantitative')+' '+habit.unit;
  }
  function renderFavoriteSection(){
    favoriteSection.replaceChildren();
    const favorites=getQuickLogFavorites(habitId,habit.trackingType,habit.unit);
    favoriteSection.hidden=favorites.length===0;
    if(!favorites.length) return;
    favoriteSection.appendChild(el('span',{class:'quick-log-heading'},'Your favourites'));
    for(const amount of favorites){
      const entry=el('div',{class:'quick-log-favorite-entry'});
      const displayAmount=favoriteAmountLabel(amount);
      const button=el('button',{
        class:'quick-log-preset',
        type:'button',
        'data-quick-log-favorite':String(amount),
        'aria-label':'Add '+displayAmount+' from favourites'
      },el('strong',{},'+'+displayAmount),el('span',{},'Favourite · tap to add'));
      button.onclick=()=>saveIncrement(amount);
      const remove=el('button',{
        class:'quick-log-favorite-remove',
        type:'button',
        'data-remove-quick-log-favorite':String(amount),
        'aria-label':'Remove favourite '+displayAmount
      },'×');
      remove.onclick=async()=>{
        const removed=await removeQuickLogFavorite(habitId,amount,habit.trackingType,habit.unit);
        if(!removed){
          showToast('Favourite could not be removed. Check available storage.');
          return;
        }
        renderFavoriteSection();
      };
      entry.appendChild(button);
      entry.appendChild(remove);
      favoriteSection.appendChild(entry);
    }
  }
  renderFavoriteSection();
  content.appendChild(favoriteSection);

  const quickPresets=el('div',{class:'quick-log-presets',role:'group','aria-label':'Quick add progress'});
  quickPresets.appendChild(el('span',{class:'quick-log-heading'},'Quick add'));
  for(const preset of [
    {fraction:0.25,label:'¼ target'},
    {fraction:0.5,label:'½ target'},
    {fraction:1,label:'Full target'}
  ]){
    const increment=Math.round(progress.target*preset.fraction*100)/100;
    const displayAmount=isTimer
      ? formatTrackingAmount(increment,'timer')+' min'
      : formatTrackingAmount(increment,'quantitative')+' '+habit.unit;
    const button=el('button',{
      class:'quick-log-preset',type:'button',
      'data-quick-log-preset':String(Math.round(preset.fraction*100))
    },el('strong',{},preset.label),el('span',{},'+'+displayAmount));
    button.onclick=()=>saveIncrement(increment);
    quickPresets.appendChild(button);
  }
  content.appendChild(quickPresets);
  const saveFavoriteButton=el('button',{
    id:'habit-progress-save-favorite',
    class:'btn secondary quick-log-save-favorite',
    type:'button'
  },'Save entered amount as favourite');
  saveFavoriteButton.onclick=async()=>{
    const amount=Number(input.value);
    const increment=isTimer ? Math.round(amount*60) : amount;
    if(!Number.isFinite(amount) || amount<=0 || !Number.isFinite(increment) || increment<=0){
      showToast('Enter a valid amount before saving it as a favourite');
      input.focus();
      return;
    }
    saveFavoriteButton.disabled=true;
    const result=await addQuickLogFavorite(habitId,increment,habit.trackingType,habit.unit);
    saveFavoriteButton.disabled=false;
    if(result==='saved'){
      renderFavoriteSection();
      showToast('Quick-log favourite saved');
    }else if(result==='duplicate'){
      showToast('That quick-log favourite is already saved');
    }else if(result==='limit'){
      showToast('You can save up to '+MAX_QUICK_LOG_FAVORITES+' favourites per habit');
    }else if(result==='storage-error'){
      showToast('Favourite could not be saved. Check available storage.');
    }else{
      showToast('Enter a valid amount before saving it as a favourite');
      input.focus();
    }
  };
  content.appendChild(saveFavoriteButton);

  function saveIncrement(increment){
    if(!Number.isFinite(increment)||increment<=0){
      showToast('Enter a value greater than zero');
      input.focus();
      return;
    }
    const saved=recordTrackedProgress(habitId,dateString,increment);
    if(!saved){
      showToast(isTimer
        ? 'Progress could not be saved. Check the daily 24-hour limit and available storage.'
        : 'Progress could not be saved. Check the value and available storage.');
      return;
    }
    haptic(8);
    hideModal();
    render();
    showToast(saved.status==='completed'?'Daily target reached':'Progress recorded');
  }
  addButton.onclick=()=>{
    const amount=Number(input.value);
    const increment=isTimer?Math.round(amount*60):amount;
    if(!Number.isFinite(amount)||amount<=0||(isTimer&&(!Number.isFinite(increment)||increment<1))){
      showToast('Enter a value greater than zero');
      input.focus();
      return;
    }
    saveIncrement(increment);
  };
  showModal('#habit-progress-amount');
}

/* ---------- habit form ---------- */
function openHabitForm(habit){
  _focusRestore = document.activeElement;
  const isEdit = !!habit;
  const draft = window.HabitFormModel.createDraft(habit,{
    id:newId(),
    color:COLORS[state.habits.length % COLORS.length],
    order:state.habits.reduce((mx,h) => Math.max(mx,h.order),-1) + 1,
    startDate:formatLocalDate(new Date())
  });

  const QUICK_ICONS = ['📚','💪','💧','🧘','🏃','🍎','📝','🌱'];
  const c = document.getElementById('modal-content');
  c.innerHTML = '';
  const modalSheet=document.querySelector('#modal .modal-sheet');
  modalSheet.classList.add('has-detents');
  modalSheet.dataset.sheetDetent='medium';
  const detentToggle=el('button',{
    id:'habit-form-sheet-detent',class:'sheet-detent-toggle',type:'button',
    'aria-label':'Expand sheet','aria-expanded':'false'
  },el('span',{'aria-hidden':'true'}));
  function setSheetDetent(detent){
    const large=detent==='large';
    modalSheet.dataset.sheetDetent=large?'large':'medium';
    detentToggle.setAttribute('aria-label',large?'Collapse sheet':'Expand sheet');
    detentToggle.setAttribute('aria-expanded',String(large));
  }
  let dragStartY=null,dragChangedDetent=false;
  detentToggle.addEventListener('pointerdown',event=>{
    dragStartY=event.clientY;dragChangedDetent=false;
  });
  detentToggle.addEventListener('pointerup',event=>{
    if(dragStartY===null)return;
    const delta=event.clientY-dragStartY;
    dragStartY=null;
    if(Math.abs(delta)>28){
      setSheetDetent(delta<0?'large':'medium');
      dragChangedDetent=true;
    }
  });
  detentToggle.addEventListener('pointercancel',()=>{dragStartY=null;});
  detentToggle.onclick=()=>{
    if(dragChangedDetent){dragChangedDetent=false;return;}
    setSheetDetent(modalSheet.dataset.sheetDetent==='large'?'medium':'large');
  };
  c.appendChild(detentToggle);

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

  const trackingChip = el('button', {
    id:'habit-summary-tracking',
    class:'habit-config-chip',
    type:'button',
    'aria-controls':'habit-panel-tracking',
    'aria-expanded':'false'
  });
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
  summary.appendChild(trackingChip);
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
  const dayLabels = getWeekdayLabels(1,'short');
  const dayValues = [1,2,3,4,5,6,0];
  const dayNames = getWeekdayLabels(1,'long');
  const dayBtns = [];
  for (let i = 0; i < dayValues.length; i++){
    const value = dayValues[i];
    const selected = (draft.specificDays || []).includes(value);
    const button = el('button', {
      type: 'button',
      class: selected ? 'sel' : '',
      'aria-pressed': String(selected),
      'aria-label': dayNames[i]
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
      updateSloExplanation();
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
    updateSloExplanation();
  }
  select.onchange = updateScheduleUI;
  targetInput.oninput = () => {
    draft.customTarget = Math.max(1, Math.min(7, parseInt(targetInput.value, 10) || 1));
    updateSummary();
    updateSloExplanation();
  };


  const trackingPanel = el('section',{
    id:'habit-panel-tracking',
    class:'habit-config-panel',
    'aria-label':'Tracking options'
  });
  trackingPanel.hidden = true;
  const goalHistoryLocked = isEdit ? (() => {
    try { return goalStore.listForHabit(draft.id).length > 0; }
    catch (_) { return true; }
  })() : false;
  const trackingHistoryLocked = isEdit ? (() => {
    try {
      const hasActivityRecords = activityStore.listForHabit(draft.id).length > 0;
      const hasLegacyCompletions = window.HabitStorage.keys().some(key => {
        if (!key.startsWith(DATA_PREFIX + draft.id + ':')) return false;
        const mask = parseInt(window.HabitStorage.getItem(key),36);
        return Number.isFinite(mask) && mask !== 0;
      });
      return hasActivityRecords || hasLegacyCompletions || goalHistoryLocked;
    } catch (error) {
      // When history cannot be read safely, do not permit a measurement change.
      return true;
    }
  })() : false;
  const goalDirectionLabel = el('label',{for:'habit-form-goal-direction'},'Goal direction');
  const goalDirectionSelect = el('select',{id:'habit-form-goal-direction',disabled:goalHistoryLocked});
  [{value:'build',label:'Build — establish a behaviour'},{value:'break',label:'Break — stop an unwanted behaviour'},{value:'reduce',label:'Reduce — stay within a limit'}].forEach(option => goalDirectionSelect.appendChild(el('option',{value:option.value},option.label)));
  goalDirectionSelect.value = ['build','break','reduce'].includes(draft.goalDirection) ? draft.goalDirection : 'build';
  const goalDirectionHelp = el('p',{class:'habit-meta habit-tracking-form-help'},'Build consistency, record unwanted-behaviour occurrences, or manage a daily/weekly limit.');
  const sloTargetLabel = el('label',{for:'habit-form-slo-target'},'Weekly SLO objective (%)');
  const sloTargetInput = el('input',{id:'habit-form-slo-target',type:'number',min:'50',max:'100',step:'1',value:Number.isFinite(draft.sloTarget) ? String(draft.sloTarget) : '80'});
  const sloHelp = el('p',{id:'habit-form-slo-help',class:'habit-meta habit-slo-help'},
    'This is the minimum completion rate across scheduled opportunities in the last seven complete days. Today is excluded; unscheduled days and recorded rest days do not count. The error budget is the number of scheduled opportunities you can miss while still meeting the objective. SLO attainment and error budget are independent of streaks: one missed opportunity can reset a consecutive streak even when the SLO is still met.');
  const sloExample = el('p',{id:'habit-form-slo-example',class:'habit-meta habit-slo-example','aria-live':'polite'});
  const limitPeriodLabel = el('label',{for:'habit-form-limit-period'},'Limit period');
  const limitPeriodSelect = el('select',{id:'habit-form-limit-period'});
  [{value:'daily',label:'Daily'},{value:'weekly',label:'Weekly'}].forEach(option => limitPeriodSelect.appendChild(el('option',{value:option.value},option.label)));
  limitPeriodSelect.value = draft.limitPeriod === 'weekly' ? 'weekly' : 'daily';
  const limitValueLabel = el('label',{for:'habit-form-limit-value'},'Maximum allowed');
  const limitValueInput = el('input',{id:'habit-form-limit-value',type:'number',min:'0.01',max:'1000000000',step:'0.01',value:Number.isFinite(draft.limitValue) ? String(draft.limitValue) : ''});
  function updateSloExplanation(){
    if (goalDirectionSelect.value !== 'build') return;
    const target=Number(sloTargetInput.value);
    if (!Number.isFinite(target) || target<50 || target>100){
      sloExample.textContent='Enter an objective between 50% and 100% to preview the permitted misses.';
      return;
    }
    let eligible=7;
    switch(select.value){
      case 'weekdays': eligible=5; break;
      case 'weekend': eligible=2; break;
      case 'weekly': eligible=1; break;
      case 'biweekly': eligible=2; break;
      case 'triweekly': eligible=3; break;
      case 'fortnightly': {
        const yesterday=todayDate();
        yesterday.setDate(yesterday.getDate()-1);
        const windowStart=new Date(yesterday);
        windowStart.setDate(windowStart.getDate()-6);
        const midpoint=new Date(windowStart);
        midpoint.setDate(midpoint.getDate()+3);
        eligible=expectedForWeek(draft,getWeekStart(midpoint));
        break;
      }
      case 'custom_week': eligible=Math.max(1,Math.min(7,parseInt(targetInput.value,10)||1)); break;
      case 'specific_days': eligible=(draft.specificDays||[]).length; break;
      default: eligible=7; break;
    }
    if (!eligible){
      sloExample.textContent=select.value==='fortnightly'
        ? 'No fortnightly opportunity falls in the last seven complete days (today excluded), so this objective is not evaluated in this window.'
        : 'Choose at least one scheduled opportunity to preview this objective.';
      return;
    }
    const budget=window.StatsModel.summarizeSloObjective(eligible,target);
    const schedule=select.value==='fortnightly' ? 'an active fortnightly week' : scheduleSummary();
    const opportunityLabel=eligible===1 ? 'opportunity' : 'opportunities';
    const budgetOpportunityLabel=budget.allowedFailures===1 ? 'opportunity' : 'opportunities';
    sloExample.textContent='For '+schedule+', complete at least '+
      budget.requiredCompletions+' of '+eligible+' scheduled '+opportunityLabel+
      ' in the last seven complete days (today excluded). This leaves an error budget of '+
      budget.allowedFailures+' missed '+budgetOpportunityLabel+'. Recorded rest days and unscheduled dates are excluded.';
    if(select.value==='fortnightly'){
      sloExample.textContent+=' Fortnightly targets are evaluated only when an opportunity falls inside the rolling window.';
    }
  }

  function updateGoalDirectionUI(){
    const isReduce = goalDirectionSelect.value === 'reduce';
    const isBuild = goalDirectionSelect.value === 'build';
    sloTargetLabel.hidden = !isBuild;
    sloTargetInput.hidden = !isBuild;
    sloHelp.hidden = !isBuild;
    sloExample.hidden = !isBuild;
    limitPeriodLabel.hidden = !isReduce;
    limitPeriodSelect.hidden = !isReduce;
    limitValueLabel.hidden = !isReduce;
    limitValueInput.hidden = !isReduce;
    goalDirectionHelp.textContent = goalDirectionSelect.value === 'break'
      ? 'Log each occurrence with an optional trigger and reason. A lapse is data, not a failure.'
      : goalDirectionSelect.value === 'reduce'
        ? 'Set a daily or weekly maximum. Progress is measured against the limit, not a completion streak.'
        : 'Build consistency against your existing schedule and tracking target.';
    updateSummary();
  }
  goalDirectionSelect.addEventListener('change',updateGoalDirectionUI);
  const trackingTypeLabel = el('label',{for:'habit-form-tracking-type'},'Tracking type');
  const trackingTypeSelect = el('select',{
    id:'habit-form-tracking-type',
    disabled:trackingHistoryLocked
  });
  [
    {value:'binary',label:'Yes / No'},
    {value:'quantitative',label:'Quantity'},
    {value:'timer',label:'Duration'}
  ].forEach(option => trackingTypeSelect.appendChild(
    el('option',{value:option.value},option.label)
  ));
  trackingTypeSelect.value = TRACKING_TYPES.includes(draft.trackingType)
    ? draft.trackingType : 'binary';
  const trackingTargetLabel = el('label',{for:'habit-form-tracking-target'},'Daily target');
  const trackingTargetInput = el('input',{
    id:'habit-form-tracking-target',
    type:'number',
    min:'0.01',
    max:'1000000000',
    step:'0.01',
    value:draft.trackingType === 'timer' && Number.isFinite(draft.targetValue)
      ? String(draft.targetValue / 60)
      : Number.isFinite(draft.targetValue) ? String(draft.targetValue) : ''
  });
  const trackingUnitLabel = el('label',{for:'habit-form-tracking-unit'},'Unit');
  const trackingUnitInput = el('input',{
    id:'habit-form-tracking-unit',
    type:'text',
    maxlength:'24',
    disabled:trackingHistoryLocked,
    autocomplete:'off',
    placeholder:'e.g. ml, pages, steps',
    value:draft.trackingType === 'quantitative' ? draft.unit : ''
  });
  const trackingHelp = el('p',{class:'habit-meta habit-tracking-form-help'});
  function updateTrackingUI(){
    const type = trackingTypeSelect.value;
    const isQuantity = type === 'quantitative';
    const isTimer = type === 'timer';
    trackingTargetLabel.textContent = isTimer ? 'Daily target (minutes)' : 'Daily target';
    trackingTargetInput.max = isTimer ? '1440' : '1000000000';
    trackingTargetInput.step = isTimer ? '0.1' : '0.01';
    trackingTargetLabel.hidden = !isQuantity && !isTimer;
    trackingTargetInput.hidden = !isQuantity && !isTimer;
    trackingUnitLabel.hidden = !isQuantity;
    trackingUnitInput.hidden = !isQuantity;
    trackingHelp.textContent = type === 'binary'
      ? 'Tap once when this habit is complete.'
      : isTimer
        ? 'Log elapsed time in minutes. The saved activity is stored in seconds.'
        : 'Log amounts toward a daily target. Use a short unit such as ml, pages or steps.';
    if (trackingHistoryLocked){
      trackingHelp.textContent += isQuantity || isTimer
        ? ' Measurement type and unit are locked because this habit has activity history. You can still change its daily target.'
        : ' Tracking mode is locked because this habit already has activity history. Create a new habit to use a different measurement.';
    }
    trackingHelp.hidden = type === 'binary' && !trackingHistoryLocked;
    updateSummary();
  }
  trackingTypeSelect.addEventListener('change',updateTrackingUI);
  trackingTargetInput.addEventListener('input',updateSummary);
  trackingUnitInput.addEventListener('input',updateSummary);
  sloTargetInput.addEventListener('input',updateSloExplanation);
  trackingPanel.appendChild(goalDirectionLabel);
  trackingPanel.appendChild(goalDirectionSelect);
  trackingPanel.appendChild(goalDirectionHelp);
  trackingPanel.appendChild(sloTargetLabel);
  trackingPanel.appendChild(sloTargetInput);
  trackingPanel.appendChild(sloHelp);
  trackingPanel.appendChild(sloExample);
  trackingPanel.appendChild(limitPeriodLabel);
  trackingPanel.appendChild(limitPeriodSelect);
  trackingPanel.appendChild(limitValueLabel);
  trackingPanel.appendChild(limitValueInput);
  trackingPanel.appendChild(trackingTypeLabel);
  trackingPanel.appendChild(trackingTypeSelect);
  trackingPanel.appendChild(trackingTargetLabel);
  trackingPanel.appendChild(trackingTargetInput);
  trackingPanel.appendChild(trackingUnitLabel);
  trackingPanel.appendChild(trackingUnitInput);
  trackingPanel.appendChild(trackingHelp);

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
  const timeBtns = [];
  for (const option of TIME_OF_DAY_OPTIONS){
    const selected = (draft.timeOfDay || 'anytime') === option.value;
    const button = el('button', {
      type: 'button',
      class: selected ? 'sel' : '',
      'data-time-of-day': option.value,
      'aria-label': option.label + ', ' + option.description,
      'aria-pressed': String(selected),
      title: option.label + ': ' + option.description
    },
      el('span', { class:'time-option-icon', 'aria-hidden':'true' }, option.icon),
      el('span', { class:'time-option-label' }, option.label),
      el('span', { class:'time-option-description' }, option.description)
    );
    button._slot = option.value;
    button.onclick = () => {
      draft.timeOfDay = option.value;
      timeBtns.forEach(timeButton => {
        const isSelected = timeButton._slot === option.value;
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
    tracking: trackingPanel,
    time: timePanel,
    category: categoryPanel,
    icon: iconPanel,
    color: colorPanel
  };
  const chips = {
    schedule: scheduleChip,
    tracking: trackingChip,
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
      const names = getWeekdayLabels(1,'short');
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
    return TIME_OF_DAY_BY_VALUE[draft.timeOfDay || 'anytime']?.label || 'Anytime';
  }
  function summaryDate(){
    if (!draft.startDate) return 'Start date';
    const parts = draft.startDate.split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return 'Start date';
    return formatDate(new Date(parts[0],parts[1]-1,parts[2]),{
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
    const trackingType = trackingTypeSelect.value;
    const trackingTarget = Number(trackingTargetInput.value);
    const trackingText = trackingType === 'binary' ? 'Binary' :
      trackingType === 'timer'
        ? 'Duration' + (trackingTarget > 0 ? ' · ' + formatTrackingAmount(trackingTarget * 60,'timer') + ' min' : '')
        : 'Quantity' + (trackingTarget > 0 ? ' · ' + formatTrackingAmount(trackingTarget,'quantitative') +
          ' ' + trackingUnitInput.value.trim() : '');
    const categoryText = draft.category || 'Personal';
    const colorIndex = COLORS.indexOf(draft.color);
    const colorText = colorIndex >= 0 ? COLOR_NAMES[colorIndex] : 'Custom';
    scheduleChip.textContent = scheduleText;
    scheduleChip.setAttribute('aria-label', 'Schedule: ' + scheduleText);
    trackingChip.textContent = trackingText;
    trackingChip.setAttribute('aria-label','Tracking: ' + trackingText);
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
    updateSloExplanation();
  }

  c.appendChild(schedulePanel);
  c.appendChild(trackingPanel);
  c.appendChild(timePanel);
  c.appendChild(categoryPanel);
  c.appendChild(iconPanel);
  c.appendChild(colorPanel);
  if (startPanel) c.appendChild(startPanel);

  function saveHabit(){
    const prepared = window.HabitFormModel.prepareSave({
      draft,
      name:nameInput.value,
      category:categorySelect.value,
      scheduleType:select.value,
      isEdit,
      startDate:startInput ? startInput.value : '',
      today:formatLocalDate(new Date()),
      customTarget:targetInput.value,
      goalDirection:goalDirectionSelect.value,
      sloTarget:sloTargetInput.value,
      limitPeriod:limitPeriodSelect.value,
      limitValue:limitValueInput.value,
      trackingType:trackingTypeSelect.value,
      trackingTarget:trackingTargetInput.value,
      trackingUnit:trackingUnitInput.value
    },{sanitizeName,sanitizeCategory});

    if (!prepared.valid){
      if (prepared.error === 'invalid-slo'){
        showToast('Set an SLO objective between 50% and 100%');
        sloTargetInput.focus();
      } else if (prepared.error === 'invalid-limit'){
        showToast('Enter a valid daily or weekly maximum');
        limitValueInput.focus();
      } else if (prepared.error === 'invalid-tracking-target'){
        showToast(trackingTypeSelect.value === 'timer'
          ? 'Enter a duration target between 0.1 and 1,440 minutes'
          : 'Enter a quantity target greater than zero');
        trackingTargetInput.focus();
      } else if (prepared.error === 'invalid-tracking-unit'){
        showToast('Enter a valid unit, such as ml, pages or steps');
        trackingUnitInput.focus();
      } else if (prepared.error === 'no-specific-days'){
        showToast('Pick at least one day');
      } else if (prepared.error === 'invalid-tracking-type'){
        showToast('Select a valid tracking type');
        trackingTypeSelect.focus();
      }
      return;
    }

    const savedDraft = prepared.draft;
    if (isEdit) state.habits[state.habits.findIndex(x => x.id === savedDraft.id)] = savedDraft;
    else state.habits.push(savedDraft);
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
    del.onclick = async () => {
      const shouldDelete = await showAppConfirm('Delete this habit and its history, including all copies in the local automatic restore points?',{
        title:'Delete habit and history?',confirmLabel:'Delete',cancelLabel:'Keep habit',destructive:true
      });
      if (!shouldDelete) return;
      del.disabled=true;
      const result=await deleteHabitAndHistory(draft.id);
      del.disabled=false;
      if(!result.deleted){
        showToast('Habit and history could not be fully deleted. Please retry.');
        return;
      }
      hideModal(); render();
      showToast(result.legacyCleanupFailed
        ? 'Habit removed from active data, but an older browser-storage copy could not be cleared; use Erase all data or browser site-data settings'
        : result.backupSaved
          ? 'Habit deleted and local restore points refreshed'
          : 'Habit deleted; old restore points were cleared, but a new backup could not be created');
    };
    actions.appendChild(del);
    c.appendChild(actions);
  }

  updateScheduleUI();
  updateTrackingUI();
  updateGoalDirectionUI();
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
function openTextSizePicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content');
  c.innerHTML = '';
  c.appendChild(el('div', { class:'sheet-header' },
    el('div', { class:'sheet-title' }, 'Text size'),
    el('button', { class:'sheet-btn primary', type:'button', onclick:() => {
      hideModal();
      render();
      const row = document.getElementById('setting-text-size');
      if (row) row.focus();
    } }, 'Done')));
  c.appendChild(el('p', { class:'text-size-description' },
    'Choose a comfortable reading size. Larger settings also rearrange dense layouts. Browser zoom remains available.'));
  const options = el('div', { class:'text-size-options', role:'group', 'aria-label':'Text size options' });
  const preview = el('div', { class:'text-size-preview', 'aria-live':'polite' },
    el('strong', {}, 'Preview'),
    el('span', {}, 'Your habits and progress stay easy to read.'));
  const systemSupported = supportsSystemTextSize();
  const systemOption = el('button', {
    class:'text-size-option',
    type:'button',
    'data-text-size-mode':'system',
    'aria-pressed':String(sanitizeTextSizeMode(state.textSizeMode) === 'system')
  }, 'Match System (Apple)');
  systemOption.disabled = !systemSupported;
  systemOption.title = systemSupported
    ? 'Use the Apple system text size setting'
    : 'Available in browsers that support Apple system text styles';
  systemOption.onclick = () => {
    if (!supportsSystemTextSize()) return;
    applyTextSize(state.textSize,'system');
    saveMeta();
    updateSelection();
  };
  options.appendChild(systemOption);
  const updateSelection = () => {
    options.querySelectorAll('button[data-text-size-option]').forEach(button => {
      const selected = state.textSizeMode === 'manual' &&
        button.dataset.textSizeOption === state.textSize;
      button.setAttribute('aria-pressed', String(selected));
    });
    systemOption.setAttribute('aria-pressed',String(state.textSizeMode === 'system'));
    const option = textSizeOption(state.textSize);
    preview.querySelector('strong').textContent =
      state.textSizeMode === 'system' ? 'Match System (Apple)' : option.label;
  };
  for (const option of TEXT_SIZE_OPTIONS){
    const button = el('button', {
      class:'text-size-option',
      type:'button',
      'data-text-size-option':option.value,
      'aria-pressed':String(state.textSizeMode === 'manual' &&
        sanitizeTextSize(state.textSize) === option.value)
    }, option.label);
    button.onclick = () => {
      applyTextSize(option.value,'manual');
      saveMeta();
      updateSelection();
    };
    options.appendChild(button);
  }
  c.appendChild(options);
  c.appendChild(el('p',{class:'text-size-system-note'},
    systemSupported
      ? 'Uses your Apple system text size. Reopen the app after changing the system text size if the change is not reflected.'
      : 'System text matching is available in Safari on supported Apple devices. Manual text sizes work in every browser.'));
  c.appendChild(preview);
  showModal();
}
function renderSettings(view){
  view.appendChild(el('div', { class:'section-header settings-section-header' }, 'Personalize'));
  const gp = el('div', { class:'grouped settings-grouped' });

  const mkRow = (title, sub, fn, id) => {
    const row = el('button', {
      class:'grouped-row settings-disclosure-row', type:'button'
    });
    if (id) row.id = id;
    row.appendChild(el('span',{class:'settings-row-copy'},
      el('span',{class:'settings-row-title'},title),
      el('span',{class:'settings-row-value'},sub || '')));
    row.appendChild(icon('chevron-right'));
    row.onclick = fn;
    return row;
  };
  const mkSelectRow = (title, options, value, onChange) => {
    const row = el('div',{class:'grouped-row settings-select-row'});
    row.appendChild(el('span',{class:'settings-row-copy'},
      el('span',{class:'settings-row-title'},title)));
    const select = el('select',{
      class:'settings-inline-select','aria-label':title
    });
    for (const option of options){
      select.appendChild(el('option',{value:option.value},option.label));
    }
    select.value = String(value);
    select.addEventListener('change',() => onChange(select.value));
    row.appendChild(select);
    return row;
  };
  const mkSwitchRow = (title, value, description, onChange, disabled = false) => {
    const row = el('div',{class:'grouped-row settings-switch-row'});
    row.appendChild(el('span',{class:'settings-row-copy'},
      el('span',{class:'settings-row-title'},title),
      el('span',{class:'settings-row-value'},description || '')));
    const control = el('input',{
      type:'checkbox',role:'switch','aria-label':title,
      class:'settings-switch',...(disabled ? {disabled:true} : {})
    });
    control.checked = Boolean(value);
    control.addEventListener('change',() => onChange(control.checked));
    const hitArea = el('label',{class:'settings-switch-hit-area'});
    hitArea.appendChild(control);
    row.appendChild(hitArea);
    return row;
  };

  gp.appendChild(mkRow(state.userName || 'Your Name',
    state.userName ? 'Tap to change' : 'Get a personalized greeting', openNameForm));
  gp.appendChild(mkSelectRow('Appearance',[
    {value:'system',label:'System'},
    {value:'light',label:'Light'},
    {value:'dark',label:'Dark'}
  ],state.theme || 'system',value => { applyTheme(value); render(); }));

  const presetName = state.themePreset === 'custom' ? ((state.customTheme && state.customTheme.name) || 'Custom') :
    state.themePreset === 'default' ? 'Default' :
    (window.HABIT_THEMES && window.HABIT_THEMES[state.themePreset] && window.HABIT_THEMES[state.themePreset].name) || 'Default';
  gp.appendChild(mkRow('Theme',presetName,openThemePresetPicker));
  gp.appendChild(mkSelectRow('Week starts on',[
    {value:'0',label:'Sunday'},
    {value:'1',label:'Monday'}
  ],state.weekStart === 1 ? '1' : '0',value => {
    state.weekStart = Number(value); saveMeta(); render();
  }));

  const textSizeLabel = state.textSizeMode === 'system' ? 'Match System (Apple)' : textSizeOption(state.textSize).label;
  const textSizeRow = mkRow('Text size',textSizeLabel,openTextSizePicker,'setting-text-size');
  gp.appendChild(textSizeRow);
  const hapticsSupported = supportsHaptics();
  gp.appendChild(mkSwitchRow('Haptic feedback',state.hapticsEnabled !== false,
    hapticsSupported ? 'Where supported by this device' : 'Not supported in this browser',
    value => { state.hapticsEnabled = value; saveMeta(); render(); },!hapticsSupported));
  gp.appendChild(mkRow('Accent color',
    state.themePreset !== 'default' ? 'Using theme default' : (state.accentColor || 'Default'),
    openAccentPicker));
  gp.appendChild(mkSwitchRow('Streak Grace',state.graceEnabled,
    'Forgive one missed opportunity each week',
    value => { state.graceEnabled = value; saveMeta(); render(); }));
  view.appendChild(gp);

  view.appendChild(el('div', { class: 'section-header' }, 'Backup health'));
  const backupHealth = getBackupHealth();
  const latestBackupLabel = backupHealth.latestBackupAt
    ? formatDateTime(new Date(backupHealth.latestBackupAt))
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
  const g1 = el('div', { class:'grouped settings-grouped' });
  g1.appendChild(mkRow('Export JSON', 'Saves a file on this device', openExportSheet));
  g1.appendChild(mkRow('Import', 'Restore from file', importData));
  g1.appendChild(mkRow('Export CSV', 'For Excel / Sheets', exportCSV));
  g1.appendChild(mkRow('Restore Auto-Backup', 'Review and verify both restore points', restoreAutoBackup));
  g1.appendChild(mkRow(
    window.HabitStorage.isVaultEnabled ? 'Device data protection · On' : 'Device data protection',
    window.HabitStorage.isVaultEnabled ? 'Encrypted local records · Auto-lock after 5 minutes' : 'Encrypt browser records with a passphrase',
    openDeviceDataProtection,
    'setting-device-data-protection'
  ));
  g1.appendChild(mkRow('Erase all data on this device', 'Permanently removes app data and local restore points', eraseAllDataOnThisDevice));
  g1.appendChild(mkRow('Load sample data', 'Add demo habits + history', loadSampleData));
  g1.appendChild(mkRow('Habit packs', 'Starter habit collections', openPackPicker));
  view.appendChild(g1);

  const instState = installState();
  if (instState !== 'unsupported'){
    view.appendChild(el('div', { class: 'section-header' }, 'Home Screen'));
    const g2 = el('div', { class:'grouped settings-grouped' });
    let label, sub;
    if (instState === 'installed'){ label = 'Installed'; sub = 'Running from home screen'; }
    else if (instState === 'chromium-ready'){ label = 'Install app'; sub = 'Add to home screen'; }
    else { label = 'Install app'; sub = 'How to add to home screen'; }
    g2.appendChild(mkRow(label, sub, triggerInstall));
    view.appendChild(g2);
  }

  const g3 = el('div', { class:'grouped settings-grouped' });
  g3.appendChild(mkRow('Privacy', 'Our promise', openPrivacy));
  view.appendChild(g3);

  view.appendChild(el('div', { class: 'habit-meta', style: 'text-align:center;padding:28px 20px 8px' },
    `Version ${window.HabitTrackerBuild?.version || 'development'} · Data stays on this device`));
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
    showToast('Already installed');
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
function sanitizeThemeSettings(presetId,customTheme){
  return window.SettingsModel.sanitizeThemeSettings(
    presetId,customTheme,window.HABIT_THEMES
  );
}
function validateTheme(raw){
  return window.SettingsModel.validateTheme(raw);
}
function buildThemeStyle(theme){
  return window.SettingsModel.buildThemeStyle(theme,{
    contrastSafeColor,
    contrastTextColor
  });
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
  syncThemeColor();
  render();
}
function openThemePresetPicker(){
  _focusRestore = document.activeElement;
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Theme'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));

  const g = el('div', {
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Theme choices',
    style:'margin:0'
  });
  const makeThemeChoice = (label, selected, onSelect) => {
    const row = el('button',{
      class:'grouped-row picker-choice-row',
      type:'button',
      'aria-pressed':String(selected)
    },el('span',{class:'habit-main'},el('span',{class:'habit-name'},label)));
    if (selected) row.appendChild(icon('check'));
    row.addEventListener('click',onSelect);
    return row;
  };

  g.appendChild(makeThemeChoice(
    'Default',
    state.themePreset === 'default' || !state.themePreset,
    () => { applyThemePreset('default'); hideModal(); }
  ));

  const themes = window.HABIT_THEMES || {};
  for (const [id, theme] of Object.entries(themes)){
    const row = makeThemeChoice(theme.name,state.themePreset === id,
      () => { applyThemePreset(id); hideModal(); });
    const dots = el('span', { class:'theme-dots', 'aria-hidden':'true' });
    const lp = theme.light;
    if (lp.bg) dots.appendChild(el('span', { class:'theme-dot', style:`background:${lp.bg};border:1px solid var(--sep)` }));
    if (lp.blue) dots.appendChild(el('span', { class:'theme-dot', style:`background:${lp.blue}` }));
    if (lp.green) dots.appendChild(el('span', { class:'theme-dot', style:`background:${lp.green}` }));
    row.querySelector('.habit-main').appendChild(dots);
    g.appendChild(row);
  }

  if (state.customTheme){
    g.appendChild(makeThemeChoice(
      state.customTheme.name || 'Custom',
      state.themePreset === 'custom',
      () => { applyThemePreset('custom'); hideModal(); }
    ));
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
  input.addEventListener('change', async () => {
    const file = input.files[0]; if (!file) return;
    if (file.size > 50 * 1024){
      await showAppAlert('Theme file too large (max 50KB).',{title:'Theme file too large'});
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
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
      } catch (e){
        await showAppAlert('Theme import failed: ' + e.message,{title:'Theme import failed'});
      }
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
  const g = el('div', {
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Habit packs',
    style:'margin:0'
  });
  for (const p of packs){
    const row = el('button', {
      class:'grouped-row picker-choice-row',
      type:'button'
    },el('span',{class:'habit-main'},
      el('span',{class:'habit-name'},p.name),
      el('span',{class:'habit-meta'},p.description + ' · ' + p.habits.length + ' habits')));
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
    { v:'system', l:'System', s:'Follow phone setting' },
    { v:'light', l:'Light', s:'Always light' },
    { v:'dark', l:'Dark', s:'Always dark' }
  ];
  const g = el('div',{
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Appearance choices',
    style:'margin:0'
  });
  for (const o of opts){
    const selected = (state.theme || 'system') === o.v;
    const row = el('button',{
      class:'grouped-row picker-choice-row',
      type:'button',
      'aria-pressed':String(selected)
    },el('span',{class:'habit-main'},
      el('span',{class:'habit-name'},o.l),
      el('span',{class:'habit-meta'},o.s)));
    if (selected) row.appendChild(icon('check'));
    row.onclick = () => { applyTheme(o.v); hideModal(); render(); };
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
  const g = el('div', {
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Week start options',
    style:'margin:0'
  });
  for (const o of opts){
    const row = el('button', {
      class:'grouped-row picker-choice-row',
      type:'button',
      'aria-pressed':String(state.weekStart === o.v)
    },el('span',{class:'habit-main'},el('span',{class:'habit-name'},o.l)));
    if (state.weekStart === o.v) row.appendChild(icon('check'));
    row.onclick = () => { state.weekStart = o.v; saveMeta(); hideModal(); render(); };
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
  c.appendChild(el('div', { class:'section-header' }, 'Preset'));
  const grid = el('div', {
    class:'accent-grid',
    role:'group',
    'aria-label':'Accent color presets'
  });
  const displayed = state.accentColor || '#007AFF';
  ACCENT_COLORS.forEach(col => {
    const isSel = col.toLowerCase() === displayed.toLowerCase();
    const b = el('button', {
      type:'button',
      class:'accent-swatch' + (isSel ? ' sel' : ''),
      style:`background:${col}`,
      'aria-label':`Accent ${col}`,
      'aria-pressed':String(isSel)
    });
    b.onclick = () => { applyAccent(col); hideModal(); render(); };
    grid.appendChild(b);
  });
  c.appendChild(grid);
  const custom = el('div', { class:'accent-custom' });
  const label = el('label',{for:'accent-custom-input'},'Custom hex');
  const input = el('input', {
    id:'accent-custom-input',
    type:'text',
    placeholder:'#007AFF',
    value:displayed,
    maxlength:'7',
    autocomplete:'off',
    'aria-describedby':'accent-custom-help'
  });
  const inputHelp = el('span',{id:'accent-custom-help',class:'accent-custom-help'},'Enter a six-digit hexadecimal color such as #007AFF.');
  const apply = el('button', { class: 'btn', type: 'button', style: 'width:auto;margin:0;padding:10px 20px' }, 'Apply');
  apply.onclick = async () => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(input.value)){
      await showAppAlert('Use #RRGGBB',{title:'Invalid accent color'});
      return;
    }
    applyAccent(input.value); hideModal(); render();
  };
  custom.appendChild(label);
  custom.appendChild(input);
  custom.appendChild(inputHelp);
  custom.appendChild(apply);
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
    el('h3', {}, 'Your habits stay in this browser'),
    el('p', {}, 'Habit Tracker has no user account or app database. No analytics or third-party tracking is used. Habit records are stored in this browser using IndexedDB; if IndexedDB is unavailable, the app may use this site’s localStorage fallback. By default, live browser records are not encrypted at rest. Settings can enable an optional passphrase-protected device vault that encrypts app records before they are persisted and locks after five minutes without activity or in the background. While the vault is unlocked, data is available to the running app; it does not protect against malicious same-origin scripts, browser extensions or malware. A forgotten vault passphrase cannot be reset; keep a separate encrypted JSON backup. The app does not send your habit records to an app backend.'),
    el('p', {}, 'The app is hosted as a static site on GitHub Pages. Like other websites, the hosting provider may process ordinary request metadata and related security/operational metadata when your browser downloads app pages and files. The service worker also makes same-origin requests to refresh app resources.'),
    el('p', {}, 'JSON exports include your habits, notes, activity, goal history and saved app preferences. They are plaintext unless you choose encryption. New encrypted exports use AES-GCM with PBKDF2-HMAC-SHA-256 (600,000 iterations); older encrypted backups remain supported. Use a strong password of at least 12 characters. We cannot recover it.'),
    el('p', {}, 'Use Settings → Erase all data on this device to remove this app’s local records and automatic restore points. This does not delete files you previously downloaded, shared or copied outside the app; remove those separately. Clearing this site’s browser data also removes local app data.')
  ));
  showModal();
}

/* ---------- backup restore & sample ---------- */
function inspectAutoBackupSlot(key,label){
  return backupInspector.inspectSlot(key,label);
}
function getBackupHealth(){
  return backupInspector.getHealth(state.habits);
}
function formatBackupSize(bytes){
  return backupInspector.formatSize(bytes);
}
async function restoreAutoBackupSlot(key, label){
  const snapshot = inspectAutoBackupSlot(key, label);
  if (!snapshot.valid || !snapshot.clean){
    showToast(snapshot.available ? 'This snapshot is damaged and cannot be restored' : 'No snapshot available');
    return false;
  }
  const description = snapshot.habitCount + ' habits, ' + snapshot.completionMonths + ' completion months and ' + snapshot.noteCount + ' notes';
  const shouldRestore = await showAppConfirm(
    'Overwrite current data with ' + label.toLowerCase() + '? Snapshot contains ' + description + '. A safety snapshot of your current data will be created first.',
    {title:'Restore snapshot?',confirmLabel:'Restore',cancelLabel:'Keep current data',destructive:true}
  );
  if (!shouldRestore) return false;
  if (!await autoBackup()){
    await showAppAlert('A safety backup could not be created. Restore was cancelled to protect your current data.',{title:'Restore cancelled'});
    return false;
  }
  hideModal();
  return await applyImport(snapshot.clean) === true;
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
  if (!slots[0].valid && slots[1].valid){
    const latestProblem = slots[0].available
      ? 'The latest snapshot could not be verified.'
      : 'The latest snapshot is not available.';
    c.appendChild(el('div', {
      class:'backup-center-intro backup-recovery-notice',
      role:'status'
    }, latestProblem + ' Your previous snapshot is verified and available below. You can restore it after confirming; your current data will be saved in a fresh safety snapshot first.'));
  }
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
      restore.onclick = async () => { await restoreAutoBackupSlot(slot.key, slot.label); };
      card.appendChild(restore);
    } else {
      card.appendChild(el('div', { class:'backup-snapshot-detail' },
        slot.available ? 'This snapshot could not be validated. Your data has not been changed.' : 'There is no saved restore point in this slot.'));
    }
    c.appendChild(card);
  }
  showModal();
}

async function loadSampleData(){
  if (state.habits.length > 0){
    const addSamples = await showAppConfirm('Add sample habits on top of your existing ones?',{
      title:'Add sample habits?',confirmLabel:'Add sample habits',cancelLabel:'Cancel'
    });
    if (!addSamples) return;
  }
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
  showToast('Sample data loaded');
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
    check('snapshot exists', typeof window.HabitStorage.getItem(AUTOBACKUP_TIME) === 'string' || window.HabitStorage.getItem(AUTOBACKUP_TIME) === null);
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
  overlay.className = 'self-test-results';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.9);color:#fff;z-index:9999;padding:20px;overflow:auto;font-family:monospace;font-size:0.875rem';
  overlay.appendChild(document.createTextNode('Self-test results (v' + (window.HabitTrackerBuild?.version || 'development') + ')'));
  overlay.appendChild(document.createElement('br'));
  overlay.appendChild(document.createElement('br'));
  for (const r of results){
    const line = document.createElement('div');
    line.className = 'self-test-result';
    line.dataset.pass = String(r.pass);
    line.style.color = r.pass ? '#34C759' : '#FF3B30';
    line.appendChild(icon(r.pass ? 'check' : 'close'));
    line.appendChild(document.createTextNode(r.name));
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
    void autoBackup();
    render();
  }
}

/* ---------- init ---------- */
function init(){
  console.log(`Habit Tracker v${window.HabitTrackerBuild?.version || 'development'} loaded`);
  loadMeta();
  firstRunPending = state.habits.length === 0 &&
    !window.HabitStorage.getItem(FIRST_RUN_COMPLETED_KEY);
  loadThemeBootstrapSettings();
  loadStatsPreferences();
  applyTextSize(state.textSize || 'standard');
  applyTheme(state.theme || 'system');
  applyAccent(state.accentColor);
  injectThemeStyle(state.themePreset || 'default');
  syncThemeColor();
  void checkAutoBackup();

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
      APP_DATA_SCHEMA_VERSION, FIRST_RUN_COMPLETED_KEY, TOAST_DURATION_MS, MAX_IMPORT_ENTRIES, MAX_NOTE_LENGTH, META_KEY, DATA_PREFIX, NOTE_PREFIX, ACTIVITY_PREFIX, GOAL_PREFIX, TRACKING_TYPES, TEXT_SIZE_OPTIONS, AUTOBACKUP_1,
      AUTOBACKUP_2, AUTOBACKUP_TIME, BACKUP_FAILED_FLAG,
      COLORS, COLOR_NAMES, HABIT_CATEGORIES, TYPES, SLOT_ORDER, STARTER_TEMPLATES
    },
    u8ToB64, b64ToU8, deriveKey, encryptData, decryptData,
    sanitizeColor, contrastTextColor, contrastSafeColor, colorContrastRatio, sanitizeCategory, migrateAccent, sanitizeName, newId, formatLocalDate, dayKey,
    applyTheme, applyThemePreset, syncThemeColor, applyAccent, applyTextSize, sanitizeTextSize, sanitizeTextSizeMode, supportsSystemTextSize, formatDate, formatDateTime, getWeekdayLabels, refreshAccessibleAccent,
    supportsHaptics, haptic, checkMilestone,
    daysInMonth, getBit, setBit, getWeekStart, getWeekKey,
    loadMeta, loadThemeBootstrapSettings, sanitizeGraceUsed, migrateHabit, saveMeta, monthKey,
    loadStatsPreferences, readQuickLogFavorites, sanitizeQuickLogFavorites, deleteHabitAndHistory, eraseAllAppData,
    noteKey, loadMonth, saveMonth, migrateActivityHistory, syncActivityCompletion, activityStore, goalStore, backupStore, backupInspector, sanitizeTrackingConfig, resolveTheme, applyTheme, applyAccent,
    showToast, showAppAlert, showAppConfirm, showAppPrompt,
    createSampleData, finishFirstRun,
    isScheduledOn, expectedForMonth, expectedForWeek, completedInMonth,
    countDoneInRange, statusFor, pctFor, computeStreaks,
    sanitizeHabit, sanitizeImport, applyImport, collectExportSnapshot, csvCell, buildCSVContent, icsEscape,
    icsFold, rruleFor, validateTheme, buildThemeStyle,
    computeBestDayOfWeek, computeMostConsistent, computeYearActivity, computeWeekReview, filterTodayHabits, buildTodayCarouselSlides, autoBackup,
    computeForgivingWindow, computeForgivingSummary, computeForgivingRecovery, activityCreditForRecord,
    formatTrackingAmount,getTrackingProgress,recordTrackedProgress,openTrackingEntry,openHabitForm,
    getReduceUsage, getReducePeriodStart, getSreReliabilityMetrics, renderSreReliabilityOverview, logBreakOccurrence, logReduceMeasurement,
    checkAutoBackup, inspectAutoBackupSlot, getBackupHealth, restoreAutoBackupSlot, restoreAutoBackup
  };
}

function setupVaultUnlockRecovery(screen){
  const trigger=document.getElementById('vault-reset-trigger');
  const panel=document.getElementById('vault-reset-confirm');
  const cancel=document.getElementById('vault-reset-cancel');
  const confirm=document.getElementById('vault-reset-confirm-button');
  const error=document.getElementById('vault-reset-error');
  if(!trigger || !panel || !cancel || !confirm || !error) return;
  trigger.hidden=false;
  panel.hidden=true;
  error.textContent='';
  trigger.onclick=()=>{
    trigger.hidden=true;
    panel.hidden=false;
    cancel.focus();
  };
  cancel.onclick=()=>{
    panel.hidden=true;
    trigger.hidden=false;
    trigger.focus();
  };
  confirm.onclick=async()=>{
    confirm.disabled=true;
    error.textContent='Erasing protected app data…';
    try{
      await window.HabitStorage.discardLockedVaultData();
      screen.hidden=true;
      document.getElementById('app')?.removeAttribute('inert');
      document.getElementById('modal')?.removeAttribute('inert');
      document.getElementById('system-dialog')?.removeAttribute('inert');
      window.location.reload();
    }catch(cause){
      error.textContent=cause && cause.message
        ? cause.message
        : 'Protected data could not be erased. The app has not opened an unprotected copy.';
      confirm.disabled=false;
    }
  };
}

function requestVaultPassphrase(errorMessage=''){
  const screen=document.getElementById('vault-unlock');
  const form=document.getElementById('vault-unlock-form');
  const input=document.getElementById('vault-unlock-passphrase');
  const error=document.getElementById('vault-unlock-error');
  if(!screen || !form || !input || !error){
    return Promise.reject(new Error('The device-vault unlock interface is unavailable.'));
  }
  setupVaultUnlockRecovery(screen);
  screen.hidden=false;
  document.getElementById('app')?.setAttribute('inert','');
  document.getElementById('modal')?.setAttribute('inert','');
  document.getElementById('system-dialog')?.setAttribute('inert','');
  error.textContent=errorMessage;
  input.value='';
  return new Promise(resolve=>{
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const passphrase=input.value;
      screen.hidden=true;
      document.getElementById('app')?.removeAttribute('inert');
      document.getElementById('modal')?.removeAttribute('inert');
      document.getElementById('system-dialog')?.removeAttribute('inert');
      resolve(passphrase);
    },{once:true});
    requestAnimationFrame(()=>input.focus());
  });
}

async function initializeProtectedStorage(){
  const vault=await window.HabitStorage.getVaultStatus();
  if(vault.unavailable){
    throw new Error('This device contains protected data, but its original browser storage is unavailable. The app has not opened an unprotected fallback copy. Restore your encrypted backup in a browser profile where the original storage is available.');
  }
  if(!vault.enabled){
    await window.HabitStorage.initialize();
    return;
  }
  let errorMessage='';
  while(true){
    const passphrase=await requestVaultPassphrase(errorMessage);
    try{
      await window.HabitStorage.initialize({passphrase});
      return;
    }catch(error){
      if(error && error.code==='VAULT_UNLOCK_FAILED'){
        errorMessage='Incorrect passphrase. Your protected data was not changed. Try again.';
        continue;
      }
      if(error && typeof error.code==='string' && error.code.startsWith('VAULT_')){
        const screen=document.getElementById('vault-unlock');
        const unlockError=document.getElementById('vault-unlock-error');
        if(screen) screen.hidden=false;
        if(unlockError) unlockError.textContent=error.message || 'Protected data could not be unlocked.';
        document.getElementById('app')?.setAttribute('inert','');
        document.getElementById('modal')?.setAttribute('inert','');
        document.getElementById('system-dialog')?.setAttribute('inert','');
      }
      throw error;
    }
  }
}

function setupVaultAutoLock(){
  if(!window.HabitStorage.isVaultEnabled) return;
  const idleTimeout=5*60*1000;
  let timer=null;
  let hiddenAt=null;
  let locking=false;
  const lock=()=>{
    if(locking) return;
    locking=true;
    if(timer) clearTimeout(timer);
    window.HabitStorage.flush().catch(()=>{}).finally(()=>window.location.reload());
  };
  const reset=()=>{
    if(locking) return;
    if(timer) clearTimeout(timer);
    timer=setTimeout(lock,idleTimeout);
  };
  ['pointerdown','keydown','touchstart','wheel'].forEach(eventName=>{
    document.addEventListener(eventName,reset,{passive:true});
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden'){
      hiddenAt=Date.now();
      return;
    }
    if(hiddenAt!==null){
      const elapsed=Date.now()-hiddenAt;
      hiddenAt=null;
      if(elapsed>=idleTimeout){
        lock();
        return;
      }
    }
    reset();
  });
  window.addEventListener('pageshow',()=>{
    if(hiddenAt!==null && Date.now()-hiddenAt>=idleTimeout){
      lock();
      return;
    }
    reset();
  });
  window.addEventListener('pagehide',()=>{if(timer) clearTimeout(timer);});
  reset();
}

function openDeviceDataProtection(){
  _focusRestore=document.activeElement;
  const c=document.getElementById('modal-content');
  c.innerHTML='';
  c.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:hideModal},'Done'),
    el('div',{class:'sheet-title'},'Device data protection')));
  const enabled=window.HabitStorage.isVaultEnabled;
  c.appendChild(el('p',{class:'habit-meta'},
    enabled
      ? 'Your app-owned browser records are encrypted before they are written to persistent storage. The vault unlocks with your passphrase and automatically locks after five minutes without activity or five minutes in the background.'
      : 'Turn on a local encrypted vault for app-owned browser records. A passphrase-derived AES-GCM key encrypts each stored record. You will need the passphrase when the app opens and after automatic locking.'));
  c.appendChild(el('p',{class:'habit-meta'},
    'This protects stored records against offline inspection of the browser database. It does not protect data while the app is unlocked from malicious same-origin scripts, browser extensions, malware or someone using the unlocked device.'));
  c.appendChild(el('p',{class:'habit-meta'},
    'Before enabling, save a separate encrypted JSON backup. Use at least 12 characters; a memorable passphrase made from four or more random words is stronger than a short predictable password. The app does not store or recover this passphrase; if you lose it, the protected local data cannot be unlocked.'));
  const password=el('input',{
    id:'device-vault-passphrase',type:'password',autocomplete:'new-password',
    placeholder:'At least 12 characters',minLength:12,maxLength:256,required:true
  });
  const confirm=el('input',{
    id:'device-vault-passphrase-confirm',type:'password',autocomplete:'new-password',
    placeholder:'Confirm passphrase',minLength:12,maxLength:256,required:true
  });
  const status=el('p',{id:'device-vault-status',class:'habit-meta','aria-live':'polite'});
  const action=el('button',{
    class:'btn primary',type:'button',style:'width:100%;margin-top:12px'
  },enabled?'Change vault passphrase':'Encrypt local data on this device');
  action.onclick=async()=>{
    const value=password.value;
    if(value.length<12){
      status.textContent='Use at least 12 characters.';
      password.focus();
      return;
    }
    if(value!==confirm.value){
      status.textContent='The passphrases do not match.';
      confirm.focus();
      return;
    }
    action.disabled=true;
    try{
      if(enabled) await window.HabitStorage.changeVaultPassphrase(value);
      else await window.HabitStorage.enableEncryption(value);
      status.textContent='Device data protection saved. Reloading into the protected session…';
      await window.HabitStorage.flush();
      window.location.reload();
    }catch(error){
      status.textContent=error.message || 'Device protection could not be enabled.';
      action.disabled=false;
    }
  };
  c.appendChild(el('label',{htmlFor:'device-vault-passphrase',class:'system-dialog-label'},enabled?'New passphrase':'Create passphrase'));
  c.appendChild(password);
  c.appendChild(el('label',{htmlFor:'device-vault-passphrase-confirm',class:'system-dialog-label'},'Confirm passphrase'));
  c.appendChild(confirm);
  c.appendChild(action);
  c.appendChild(status);
  if(enabled){
    const lockButton=el('button',{class:'btn secondary',type:'button',style:'width:100%;margin-top:10px'},'Lock now');
    lockButton.onclick=async()=>{
      lockButton.disabled=true;
      await window.HabitStorage.flush();
      window.location.reload();
    };
    const disableButton=el('button',{class:'btn danger',type:'button',style:'width:100%;margin-top:10px'},'Turn off device encryption');
    disableButton.onclick=async()=>{
      const confirmed=await showAppConfirm(
        'This writes app records back to browser storage without encryption. Your encrypted JSON backup is not affected.',
        {title:'Turn off device encryption?',confirmLabel:'Turn off encryption',cancelLabel:'Keep protection',destructive:true}
      );
      if(!confirmed) return;
      disableButton.disabled=true;
      try{
        await window.HabitStorage.disableEncryption();
        showToast('Device encryption turned off');
        render();
        hideModal();
      }catch(error){
        status.textContent=error.message || 'Encryption could not be turned off.';
        disableButton.disabled=false;
      }
    };
    c.appendChild(lockButton);
    c.appendChild(disableButton);
  }
  showModal('#device-vault-passphrase');
}

function bootApplication(){
  window.addEventListener('habitvaultstatechange',()=>window.location.reload());
  window.addEventListener('storage',event=>{
    if(event && event.key==='ht:__vault_meta:v1') window.location.reload();
  });
  window.addEventListener('habitstorageerror',() => {
    showToast('Could not save changes. Check available device storage and retry.');
  });
  const start = async () => {
    await initializeProtectedStorage();
    init();
    setupVaultAutoLock();
  };
  window.HabitAppReady = start().catch(error => {
    console.error('Habit Tracker could not initialize persistent storage.',error);
    const view = document.getElementById('view');
    if (view){
      view.textContent = error && error.message
        ? error.message
        : 'This browser could not open local app storage. Please enable site storage and reload.';
      view.setAttribute('role','alert');
    }
    throw error;
  });
}
if (document.readyState === 'loading'){
  document.addEventListener('DOMContentLoaded',bootApplication,{once:true});
} else {
  bootApplication();
}
})();