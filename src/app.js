import { toLocalDateKey,toUtcDayNumber } from './utils/date-key.mjs';
import { HabitStorage, setStorageAdapterForTests, createIndexedDBStorage } from './stores/storage.mjs';
import { createBackupStore } from './stores/backup-store.mjs';
import { createBackupInspector } from './utils/backup-inspector.mjs';
import { LocalDiagnostics } from './utils/local-diagnostics.mjs';
import {
  colorContrastRatio,
  contrastTextColor,
  contrastSafeColor
} from './utils/color-contrast.mjs';
import {
  csvCell,
  icsEscape,
  icsFold,
  rruleFor
} from './utils/export-formatters.mjs';
import { HabitTrackerBuild } from '../release-version.mjs';
import { StatsModel } from './models/stats-model.mjs';
import { isRestActivityRecord,getSkippedActivityLabel,getActivityCredit } from './utils/activity-semantics.mjs';
import { SettingsModel } from './models/settings-model.mjs';
import { HabitFormModel } from './models/habit-form-model.mjs';
import { HabitTaxonomyModel } from './models/habit-taxonomy-model.mjs';
import { createHabitFormController } from './controllers/habit-form-controller.mjs';
import {
  renderSheetChrome as renderHabitFormSheetChrome,
  renderSummary as renderHabitFormSummary,
  renderSchedulePanel as renderHabitFormSchedulePanel,
  renderTimePanel as renderHabitFormTimePanel,
  renderCategoryPanel as renderHabitFormCategoryPanel,
  renderTrackingPanel as renderHabitFormTrackingPanel,
  renderIconPanel as renderHabitFormIconPanel,
  renderColorPanel as renderHabitFormColorPanel,
  renderStartDatePanel as renderHabitFormStartDatePanel
} from './views/habit-form-view.mjs';
import { TodoModel } from './models/todo-model.mjs';
import { CustomListModel } from './models/custom-list-model.mjs';
import { createCustomListStore, CUSTOM_LIST_STORAGE_KEY } from './stores/custom-list-store.mjs';
import { createCustomListController } from './controllers/custom-list-controller.mjs';
import { renderCustomListManager } from './views/custom-list-view.mjs';
import { createTodoStore, TODO_STORAGE_KEY } from './stores/todo-store.mjs';
import { createTodoController } from './controllers/todo-controller.mjs';
import { createTodoControllerState } from './controllers/todo-controller-state.mjs';
import { renderTodoView, renderTodayReminderRow } from './views/todo-view.mjs';
import { renderTodoFormView } from './views/todo-form-view.mjs';
import { CalendarHistoryModel } from './models/calendar-history-model.mjs';
import { openCalendarView } from './views/calendar-view.mjs';
import { createHabitDetailController } from './controllers/habit-detail-controller.mjs';
import {
  renderTrackingEntry as renderHabitTrackingEntry,
  renderQuickBackfill as renderHabitQuickBackfill
} from './views/habit-detail-view.mjs';
import { HabitForgivingAnalytics } from './utils/forgiving-analytics.mjs';
import { HabitGoalStore } from './stores/goal-store.mjs';
import { HabitActivityStore } from './stores/activity-store.mjs';
import { createActivityHistorySnapshotStore } from './stores/activity-history-snapshot-store.mjs';
import { createBackupController } from './controllers/backup-controller.mjs';
import { TodayModel } from './models/today-model.mjs';
import { WidgetSnapshotModel, parseWidgetDeepLink } from './models/widget-snapshot-model.mjs';
import { createTodayControllerState } from './controllers/today-controller-state.mjs';
import { createTodayController } from './controllers/today-controller.mjs';
import {
  renderHeader as renderTodayViewHeader,
  renderProgress as renderTodayViewProgress,
  renderFilters as renderTodayViewFilters,
  renderCarousel as renderTodayViewCarousel,
  cleanupCarousel as cleanupTodayViewCarousel,
  renderBackupBanner as renderTodayViewBackupBanner,
  renderVacationBanner as renderTodayViewVacationBanner,
  renderEmptyState as renderTodayViewEmptyState,
  renderArchivedSection as renderTodayViewArchivedSection,
  renderHabitRow as renderTodayViewHabitRow
} from './views/today-view.mjs';
import { HABIT_PACKS } from './data/packs.mjs';
import { createModalLifecycle } from './utils/modal-lifecycle.mjs';
import { createViewScrollLifecycle } from './utils/view-scroll-lifecycle.mjs';
import { createPwaInstallController } from './controllers/pwa-install-controller.mjs';
import { renderOnboardingView } from './views/onboarding-view.mjs';
import { renderFloatingActionView } from './views/floating-action-view.mjs';
import {
  renderSettingsView,
  renderTextSizePicker as renderSettingsTextSizePicker,
  renderThemePresetPicker as renderSettingsThemePresetPicker,
  renderAccentPicker as renderSettingsAccentPicker,
  renderNameForm as renderSettingsNameForm,
  renderAppearancePicker as renderSettingsAppearancePicker,
  renderWeekStartPicker as renderSettingsWeekStartPicker,
  renderIOSInstallGuide as renderSettingsIOSInstallGuide,
  renderVacationSheet as renderSettingsVacationSheet
} from './views/settings-view.mjs';
import { createSettingsController } from './controllers/settings-controller.mjs';
import { createStatsController } from './controllers/stats-controller.mjs';
import { createProtectedStorageController } from './controllers/protected-storage-controller.mjs';
import { createApplicationStartupController } from './controllers/application-startup-controller.mjs';
import { downloadScriptableSetup } from './utils/scriptable-installer.mjs';

const SCRIPTABLE_WIDGET_INSTALL_URL = 'https://open.scriptable.app/run/InstallWidgets?target=habit-tracker';
let statsViewModule=null;
let statsViewModulePromise=null;
function loadStatsViewModule(){
  if(!statsViewModulePromise){
    statsViewModulePromise=import('./views/stats-view.mjs')
      .then(module=>(statsViewModule=module))
      .catch(error=>{statsViewModulePromise=null;throw error;});
  }
  return statsViewModulePromise;
}
const statsViewAdapter=Object.freeze({
  renderStatsView:(...args)=>{
    if(!statsViewModule) throw new Error('Stats view has not been loaded yet');
    return statsViewModule.renderStatsView(...args);
  },
  renderSreReliabilityOverview:(...args)=>{
    if(!statsViewModule) throw new Error('Stats view has not been loaded yet');
    return statsViewModule.renderSreReliabilityOverview(...args);
  }
});
const loadBackupViewModule=()=>import('./views/backup-view.mjs');
let backupCryptoPromise=null;
function loadBackupCrypto(){
  if(!backupCryptoPromise){
    backupCryptoPromise=import('./utils/backup-crypto.mjs')
      .then(module=>module.BackupCrypto)
      .catch(error=>{backupCryptoPromise=null;throw error;});
  }
  return backupCryptoPromise;
}
async function encryptData(...args){return (await loadBackupCrypto()).encryptData(...args);}
async function decryptData(...args){return (await loadBackupCrypto()).decryptData(...args);}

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
const APP_DATA_SCHEMA_VERSION = 34;
const FIRST_RUN_COMPLETED_KEY = 'ht:onboarding:completed:v1';
const TOAST_DURATION_MS = 3000;
const MAX_IMPORT_ENTRIES = 5000;
const MAX_TODO_ENTRIES = 1000;
const MAX_NOTE_LENGTH = 2000;

function recordAppDiagnostic(code){
  try { LocalDiagnostics.record(code); }
  catch (_error) { /* Diagnostic collection must not interrupt the user action. */ }
}

// Muted pastel accents make habit colours softer while retaining clear hue distinctions.
const COLORS = ['#E7B0B8','#F0C7A1','#EBDD9D','#B9D0B0','#AFCFC5','#B7CDE3','#BCC3E6','#CBBBE5','#E2BED3','#C6C4BD'];
const HABIT_CATEGORIES = HabitTaxonomyModel.DEFAULT_CATEGORIES;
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
const {TEXT_SIZE_OPTIONS} = SettingsModel;
const STARTER_TEMPLATES = [
  { name:'Drink water', icon:'💧', color:'#00C7BE', type:'daily' },
  { name:'Read 10 pages', icon:'📚', color:'#FF9500', type:'daily' },
  { name:'Walk', icon:'🚶', color:'#34C759', type:'daily' },
  { name:'Meditate', icon:'🧘', color:'#AF52DE', type:'daily' }
];

function sanitizeStoredTodos(value){
  if(!Array.isArray(value)) return [];
  const clean=[];
  const seen=new Set();
  for(const item of value.slice(0,MAX_TODO_ENTRIES)){
    const task=TodoModel.sanitizeTask(item);
    if(!task||seen.has(task.id)) continue;
    seen.add(task.id);
    clean.push(task);
  }
  return clean;
}
function hasCustomListConfiguration(value=customListData){
  const clean=CustomListModel.sanitizeData(value);
  return clean.lists.length>0 ||
    JSON.stringify(clean.quantityPresets)!==JSON.stringify(CustomListModel.DEFAULT_QUANTITY_PRESETS);
}
function sanitizeImportedTodos(value){
  if(value===undefined) return [];
  if(!Array.isArray(value)) throw new Error('Invalid To-Do task list');
  if(value.length>MAX_TODO_ENTRIES){
    throw new Error('Too many To-Do tasks (max '+MAX_TODO_ENTRIES+')');
  }
  const clean=[];
  const seen=new Set();
  for(let index=0;index<value.length;index++){
    const task=TodoModel.sanitizeTask(value[index]);
    if(!task) throw new Error('Invalid To-Do task at index '+(index+1));
    if(seen.has(task.id)) throw new Error('Duplicate To-Do task ID');
    seen.add(task.id);
    clean.push(task);
  }
  return clean;
}
function createEmptyAppState(){
  return {
    version:APP_DATA_SCHEMA_VERSION, habits:[], todos:[], userName:'', theme:'system',
    weekStart:1, lastBackupAt:null, accentColor:'',
    textSize:'standard', textSizeMode:'manual', hapticsEnabled:true,
    graceEnabled:false, graceUsed:{},
    vacation:SettingsModel.defaultVacation(),
    activityMigrationVersion:0,
    themePreset:'default', customTheme:null, customCategories:[]
  };
}
let state = createEmptyAppState();
let customListData = CustomListModel.sanitizeData({});
const todoStore = createTodoStore({
  // Resolve the active adapter on each operation so browser tests can swap
  // storage implementations without leaving this store bound to an old one.
  getItem:key=>HabitStorage.getItem(key),
  getItemAsync:key=>typeof HabitStorage.getItemAsync==='function'
    ?HabitStorage.getItemAsync(key):Promise.resolve(HabitStorage.getItem(key)),
  setItem:(key,value)=>HabitStorage.setItem(key,value)
},sanitizeStoredTodos);
const customListStore = createCustomListStore({
  getItem:key=>HabitStorage.getItem(key),
  getItemAsync:key=>typeof HabitStorage.getItemAsync==='function'
    ?HabitStorage.getItemAsync(key):Promise.resolve(HabitStorage.getItem(key)),
  setItem:(key,value)=>HabitStorage.setItem(key,value)
},CustomListModel);
const activityStore = HabitActivityStore.createActivityStore(HabitStorage);
const activityHistorySnapshotStore=createActivityHistorySnapshotStore(HabitStorage,activityStore,{
  activityPrefix:ACTIVITY_PREFIX,
  legacyPrefix:DATA_PREFIX
});
const goalStore = HabitGoalStore.createGoalStore(HabitStorage);
let appActivityHistoryRevision=null;

async function prepareActivityHistorySnapshot(habits=state.habits){
  const result=await activityHistorySnapshotStore.loadForHabits(habits);
  if(result.loaded) appActivityHistoryRevision=activityHistorySnapshotStore.revision;
  return result;
}

function synchronizeActivityHistoryRevision(){
  const current=activityHistorySnapshotStore.revision;
  if(current!==appActivityHistoryRevision){
    appActivityHistoryRevision=current;
    _monthCache=new Map();
  }
}
const backupStore = createBackupStore(HabitStorage,{
  latestKey:AUTOBACKUP_1,
  previousKey:AUTOBACKUP_2,
  timestampKey:AUTOBACKUP_TIME,
  failedKey:BACKUP_FAILED_FLAG
});
const backupInspector = createBackupInspector(
  HabitStorage,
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
let _monthCache = new Map();
const todayControllerState = createTodayControllerState();
const todoControllerState = createTodoControllerState(formatLocalDate(todayDate()));
const modalLifecycle = createModalLifecycle({ document, window });
const viewScrollLifecycle = createViewScrollLifecycle({ window });
const todoController = createTodoController({
  getTasks:()=>Array.isArray(state.todos) ? state.todos : [],
  getCustomListData:()=>customListData,
  commitTasks:nextTodos=>{ saveTodos(nextTodos); },
  model:TodoModel,
  state:todoControllerState,
  view:Object.freeze({
    render:(container,context)=>renderTodoView(container,{
      ...context,
      renderAddAction:()=>createInlineAddAction('todo')
    }),
    renderTodayReminderRow
  }),
  formView:Object.freeze({render:renderTodoFormView}),
  el,
  getTodayDate:()=>formatLocalDate(todayDate()),
  isTodaySelected:()=>todayControllerState.dateOffset===0,
  formatDate,
  createId:newId,
  getFormHost:()=>document.getElementById('modal-content'),
  captureModalFocusRestore:()=>modalLifecycle.captureFocusRestore(),
  hideModal,
  showModal,
  rerender:render,
  showToast,
  recordDiagnostic:recordAppDiagnostic,
  document,
  focusViewHeading
});
const customListController = createCustomListController({
  model:CustomListModel,
  todoModel:TodoModel,
  view:Object.freeze({renderManager:renderCustomListManager}),
  getData:()=>customListData,
  getTasks:()=>Array.isArray(state.todos)?state.todos:[],
  commitChanges:commitCustomListChanges,
  getModalHost:()=>document.getElementById('modal-content'),
  captureModalFocusRestore:()=>modalLifecycle.captureFocusRestore(),
  showModal:()=>showModal(),
  hideModal,
  el,
  createId:newId,
  rerender:render,
  showToast,
  recordDiagnostic:recordAppDiagnostic
});
const backupController = createBackupController({
  store:backupStore,
  inspector:backupInspector,
  storage:HabitStorage,
  keys:{latestKey:AUTOBACKUP_1,previousKey:AUTOBACKUP_2,failedKey:BACKUP_FAILED_FLAG},
  view:Object.freeze({
    renderExportSheet:async(...args)=>(await loadBackupViewModule()).renderExportSheet(...args),
    renderRestoreCenter:async(...args)=>(await loadBackupViewModule()).renderRestoreCenter(...args)
  }),
  el,
  getHabits:()=>state.habits,
  createSnapshot:()=>collectExportSnapshot(),
  validateImport:parsed=>sanitizeImport(parsed),
  applyImport:clean=>applyImport(clean),
  saveExportFile:json=>saveExportFile(json),
  createWidgetSnapshot:()=>WidgetSnapshotModel.createWidgetSnapshot({
    habits:state.habits,
    tasks:state.todos,
    todoModel:TodoModel,
    today:todayDate(),
    timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,
    selectors:{
      formatLocalDate, getWeekStart, isScheduledOn, isRestDay,
      isCompletedOnDate, expectedForWeek, countDoneInRange
    }
  }),
  FileCtor:File,
  downloadWidgetSnapshot:(json,filename)=>downloadBlob(
    new Blob([json],{type:'application/json'}),filename
  ),
  flushStorage:()=>HabitStorage.flush(),
  encryptData:(contents,password)=>encryptData(contents,password),
  decryptData:(payload,password)=>decryptData(payload,password),
  getModalHost:()=>document.getElementById('modal-content'),
  createFileInput:()=>document.createElement('input'),
  FileReaderCtor:FileReader,
  captureModalFocusRestore:()=>modalLifecycle.captureFocusRestore(),
  showModal,
  hideModal,
  showAppPrompt,
  showAppConfirm,
  showAppAlert,
  showToast,
  recordDiagnostic:recordAppDiagnostic,
  rerender:render,
  eraseAllData:()=>eraseAllAppData(),
  schedule:(callback,delay)=>setTimeout(callback,delay),
  navigator
});
const pwaInstallController = createPwaInstallController({
  window,
  navigator,
  onChange:() => {
    if (currentView === 'settings') render();
  }
});
pwaInstallController.start();

/* ---------- helpers ---------- */
function sanitizeColor(c) { return (typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c)) ? c : COLORS[0]; }
function migrateAccent(raw){
  return SettingsModel.migrateAccent(raw);
}
function sanitizeTextSize(value){
  return SettingsModel.sanitizeTextSize(value);
}
function textSizeOption(value){
  return SettingsModel.textSizeOption(value);
}
function sanitizeTextSizeMode(value){
  return SettingsModel.sanitizeTextSizeMode(value);
}
function supportsSystemTextSize(){
  return Boolean(window.CSS && typeof window.CSS.supports === 'function' &&
    window.CSS.supports('font','-apple-system-body'));
}

function sanitizeName(s) {
  if (typeof s !== 'string') return '';
  // eslint-disable-next-line no-control-regex -- Remove control characters from user-entered habit names.
  return s.replace(/[\x00-\x1F\x7F-\x9F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}
function newId() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function formatLocalDate(d) {
  return toLocalDateKey(d);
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
    } catch {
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

const habitDetailController = createHabitDetailController({
  getHabits:()=>state.habits,
  getCalendarContext:()=>({
    state,
    document,
    setFocusRestore:element=>{modalLifecycle.captureFocusRestore(element);},
    todayDate,
    computeStreaks,
    el,
    hideModal,
    makeAvatar,
    openHabitForm,
    logReduceMeasurement,
    logBreakOccurrence,
    getReduceUsage,
    goalStore,
    formatLocalDate,
    showAppConfirm,
    showToast,
    exportICS,
    openStreakCardModal,
    icon,
    CalendarHistoryModel:CalendarHistoryModel,
    getWeekdayLabels,
    formatDate,
    getActivityRecordForDate,
    getTrackingProgress,
    formatTrackingAmount,
    isCompletedOnDate,
    isSameDay,
    isScheduledOn,
    isHabitOnVacation,
    HabitStorage:HabitStorage,
    maxNoteLength:MAX_NOTE_LENGTH,
    noteKey,
    toggleDay:habitDetailController.toggleDay,
    openTrackingEntry:habitDetailController.openTrackingEntry,
    activityStore,
    activitySchemaVersion:HabitActivityStore.SCHEMA_VERSION,
    haptic,
    render,
    showModal
  }),
  todayModel:TodayModel,
  calendarView:Object.freeze({open:openCalendarView}),
  view:Object.freeze({
    renderTrackingEntry:renderHabitTrackingEntry,
    renderQuickBackfill:renderHabitQuickBackfill
  }),
  storage:HabitStorage,
  quickLogFavoritesKey:QUICK_LOG_FAVORITES_KEY,
  maxQuickLogFavorites:MAX_QUICK_LOG_FAVORITES,
  el,
  makeAvatar,
  checkmarkSvg,
  contrastTextColor,
  getModalHost:()=>document.getElementById('modal-content'),
  getTrackingProgress,
  formatTrackingAmount,
  formatLocalDate,
  captureModalFocusRestore:()=>modalLifecycle.captureFocusRestore(),
  showModal,
  hideModal,
  render,
  updateTodayCompletion:(...args)=>currentView==='today'
    ?todayController.updateCompletion(...args):false,
  showToast,
  haptic,
  recordTrackedProgress,
  isScheduledOn,
  isCompletedOnDate,
  isRestDay,
  loadMonth,
  saveMonth,
  syncActivityCompletion,
  getBit,
  setBit,
  checkMilestone,
  fireConfetti,
  recordDiagnostic:recordAppDiagnostic
});


const habitFormController = createHabitFormController({
  model:HabitFormModel,
  view:Object.freeze({
    renderSheetChrome:renderHabitFormSheetChrome,
    renderSummary:renderHabitFormSummary,
    renderSchedulePanel:renderHabitFormSchedulePanel,
    renderTimePanel:renderHabitFormTimePanel,
    renderCategoryPanel:renderHabitFormCategoryPanel,
    renderTrackingPanel:renderHabitFormTrackingPanel,
    renderIconPanel:renderHabitFormIconPanel,
    renderColorPanel:renderHabitFormColorPanel,
    renderStartDatePanel:renderHabitFormStartDatePanel
  }),
  getHabits:()=>state.habits,
  createDraftDefaults:()=>({
    id:newId(),
    color:COLORS[state.habits.length % COLORS.length],
    order:state.habits.reduce((maximum,habit)=>Math.max(maximum,habit.order),-1)+1,
    startDate:formatLocalDate(new Date())
  }),
  getModalHost:()=>document.getElementById('modal-content'),
  getModalSheet:()=>document.querySelector('#modal .modal-sheet'),
  el,
  captureModalFocusRestore:()=>modalLifecycle.captureFocusRestore(),
  showModal,
  hideModal,
  render,
  showToast,
  getHistoryLocks:getHabitFormHistoryLocks,
  commitHabitDraft,
  moveHabit,
  updateHabitStatus,
  showAppConfirm,
  deleteHabitAndHistory,
  todayDate,
  getWeekStart,
  expectedForWeek,
  getWeekdayLabels,
  formatLocalDate,
  formatDate,
  formatTrackingAmount,
  summarizeSloObjective:StatsModel.summarizeSloObjective,
  sanitizeName,
  sanitizeCategory,
  getHabitCategories,
  sanitizeTags:HabitTaxonomyModel.parseTagText,
  types:TYPES,
  typeLabels:TYPE_LABELS,
  trackingTypes:TRACKING_TYPES,
  timeOfDayOptions:TIME_OF_DAY_OPTIONS,
  timeOfDayByValue:TIME_OF_DAY_BY_VALUE,
  quickIcons:Object.freeze(['📚','💪','💧','🧘','🏃','🍎','📝','🌱']),
  categories:HABIT_CATEGORIES,
  colors:COLORS,
  colorNames:COLOR_NAMES
});

const todayController = createTodayController({
  state:todayControllerState,
  model:TodayModel,
  view:Object.freeze({
    renderHeader:renderTodayViewHeader,
    renderProgress:renderTodayViewProgress,
    renderFilters:renderTodayViewFilters,
    renderCarousel:renderTodayViewCarousel,
    renderBackupBanner:renderTodayViewBackupBanner,
    renderVacationBanner:renderTodayViewVacationBanner,
    renderEmptyState:renderTodayViewEmptyState,
    renderArchivedSection:renderTodayViewArchivedSection,
    renderHabitRow:renderTodayViewHabitRow
  }),
  getHabits:()=>state.habits,
  getUserName:()=>state.userName,
  getLastBackupAt:()=>state.lastBackupAt,
  todayDate,
  getNow:()=>new Date(),
  formatLocalDate,
  formatDate,
  currentTimeSlot,
  sanitizeCategory,
  isScheduledOn,
  isRestDay,
  isCompletedOnDate,
  getActivityRecordForDate,
  getTrackingProgress,
  getHabitActivityMap,
  loadMonth,
  getBit,
  formatTrackingAmount,
  isSameDay,
  completedInMonth,
  expectedForMonth,
  pctFor,
  statusFor,
  makeAvatar,
  checkmarkSvg,
  contrastTextColor,
  openHabitCalendar:habitId=>habitDetailController.openCalendar(habitId),
  toggleHabitDay:(...args)=>habitDetailController.toggleDay(...args),
  openTrackingEntry:(...args)=>habitDetailController.openTrackingEntry(...args),
  logBreakOccurrence,
  logReduceMeasurement,
  getGoalEventsForHabit:habitId=>{
    try{return goalStore.listForHabit(habitId);}catch{return [];}
  },
  getReduceUsage,
  addStarterTemplate:template=>{
    const habit={
      ...template,
      id:newId(),
      order:state.habits.length,
      startDate:formatLocalDate(new Date()),
      customTarget:4,
      specificDays:[1,2,3,4,5],
      timeOfDay:'anytime'
    };
    state.habits.push(habit);
    saveMeta();
    render();
    fireConfetti();
  },
  createInlineAddAction,
  getTodayDueTasks:()=>todoController.getTodayDueTasks(),
  renderTodayReminderRow:task=>todoController.renderTodayReminderRow(task),
  openExportSheet:backupController.openExportSheet,
  rerender:render,
  openQuickBackfill:(active,yesterday)=>habitDetailController.openQuickBackfill(active,yesterday),
  el,
  icon,
  document,
  slotOrder:SLOT_ORDER,
  timeOfDayByValue:TIME_OF_DAY_BY_VALUE,
  starterTemplates:STARTER_TEMPLATES,
  typeLabels:TYPE_LABELS,
  requestAnimationFrame:callback=>window.requestAnimationFrame(callback),
  ResizeObserver:window.ResizeObserver,
  matchMedia:query=>window.matchMedia?window.matchMedia(query):null,
  getVacationState:()=>state.vacation,
  isVacationActiveOnDate:(vacation,dateKey)=>SettingsModel.isVacationActiveOnDate(vacation,dateKey),
  isHabitOnVacation,
  openVacationSheet:()=>settingsController.openVacationSheet(),
  endVacation:()=>settingsController.endVacation()
});

const settingsController=createSettingsController({
  model:SettingsModel,
  taxonomyModel:HabitTaxonomyModel,
  view:Object.freeze({
    renderSettingsView,
    renderTextSizePicker:renderSettingsTextSizePicker,
    renderThemePresetPicker:renderSettingsThemePresetPicker,
    renderAccentPicker:renderSettingsAccentPicker,
    renderNameForm:renderSettingsNameForm,
    renderAppearancePicker:renderSettingsAppearancePicker,
    renderWeekStartPicker:renderSettingsWeekStartPicker,
    renderIOSInstallGuide:renderSettingsIOSInstallGuide,
    renderVacationSheet:renderSettingsVacationSheet
  }),
  getState:()=>state,
  getSettingsServices:()=>({
    el,
    icon,
    supportsHaptics,
    getBackupHealth:backupController.getBackupHealth,
    formatDateTime,
    formatBackupSize:backupController.formatBackupSize,
    openExportSheet:backupController.openExportSheet,
    exportWidgetSnapshot:backupController.exportWidgetSnapshot,
    openScriptableInstaller:()=>{ window.location.href = SCRIPTABLE_WIDGET_INSTALL_URL; },
    downloadScriptableSetup:()=>downloadScriptableSetup(document),
    importData:backupController.importFromFile,
    exportCSV,
    restoreAutoBackup:backupController.openRestoreCenter,
    openDeviceDataProtection,
    eraseAllDataOnThisDevice:backupController.eraseAll,
    loadSampleData,
    openPackPicker,
    installState,
    triggerInstall,
    openPrivacy,
    openCustomListManager:customListController.openManager,
    getCustomListSummary:customListController.getSummary,
    habitThemes:window.HABIT_THEMES,
    vaultEnabled:HabitStorage.isVaultEnabled,
    appVersion:HabitTrackerBuild.version
  }),
  getThemeCatalog:()=>window.HABIT_THEMES || {},
  getModalHost:()=>document.getElementById('modal-content'),
  documentRef:document,
  windowRef:window,
  getComputedStyleFn:getComputedStyle,
  captureModalFocusRestore:()=>modalLifecycle.captureFocusRestore(),
  showModal,
  hideModal,
  saveMeta,
  render,
  showToast,
  showAppAlert,
  readThemeFile:file=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error || new Error('Theme file could not be read'));
    reader.readAsText(file);
  }),
  getTextSizeOption:textSizeOption,
  supportsSystemTextSize,
  supportsHaptics,
  installShareSvg,
  sanitizeName,
  currentThemeSurfaceColors,
  contrastSafeColor,
  contrastTextColor,
  recordDiagnostic:recordAppDiagnostic,
  textSizeOptions:TEXT_SIZE_OPTIONS,
  accentColors:ACCENT_COLORS,
  el,
  icon,
  todayDate,
  formatLocalDate,
  formatDate,
  makeAvatar,
  computeStreaks,
  typeLabels:TYPE_LABELS,
  scheduleFocus:(callback,delay)=>setTimeout(callback,delay)
});

const statsController=createStatsController({
  model:StatsModel,
  calendarHistoryModel:CalendarHistoryModel,
  settingsModel:SettingsModel,
  view:statsViewAdapter,
  getAppState:()=>state,
  getStorage:()=>HabitStorage,
  getGoalStore:()=>goalStore,
  documentRef:document,
  el,
  icon,
  HABIT_CATEGORIES,
  todayDate,
  rerender:render,
  recordDiagnostic:recordAppDiagnostic,
  getWeekStart,
  getWeekdayLabels,
  isScheduledOn,
  isCompletedOnDate,
  getActivityRecordForDate,
  isRestDay,
  isHabitOnVacation,
  expectedForWeek,
  countDoneInRange,
  sanitizeCategory,
  computeBestDayOfWeek,
  computeForgivingSummary,
  computeMostConsistent,
  completedInMonth,
  daysInMonth,
  expectedForMonth,
  formatDate,
  formatForgivingUnits,
  formatLocalDate,
  getTrackingProgress,
  isSameDay,
  makeAvatar,
  openCalendar:habitDetailController.openCalendar,
  openHabitForm,

  toggleHabitDay:(...args)=>habitDetailController.toggleDay(...args),
  openTrackingEntry:(...args)=>habitDetailController.openTrackingEntry(...args),
  pctFor,
  statusFor,
  filterTodayHabits:todayController.filterHabits,
  computeStreaks,
  storageKey:STATS_PREFERENCES_KEY
});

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
async function loadMeta(){
  let parsed=null;
  const raw=typeof HabitStorage.getItemAsync==='function'
    ?await HabitStorage.getItemAsync(META_KEY):HabitStorage.getItem(META_KEY);
  if(raw){
    try { parsed=JSON.parse(raw); }
    catch {
      recordAppDiagnostic('storage-read-failed');
      console.warn('Stored app metadata could not be loaded.');
    }
  }

  const hasMetadata=Boolean(parsed && Array.isArray(parsed.habits));
  // The dedicated record takes precedence. When it is absent, TodoStore uses
  // the old meta.todos array as a one-time migration source.
  const todoSnapshot=typeof todoStore.readAsync==='function'
    ?await todoStore.readAsync(hasMetadata ? parsed.todos : undefined)
    :todoStore.read(hasMetadata ? parsed.todos : undefined);
  const customListSnapshot=typeof customListStore.readAsync==='function'
    ?await customListStore.readAsync():customListStore.read();
  customListData=customListSnapshot.data;
  let metaChanged=false;
  if(hasMetadata){
    const themeSettings=sanitizeThemeSettings(parsed.themePreset,parsed.customTheme);
    const customCategories=HabitTaxonomyModel.sanitizeCustomCategories(parsed.customCategories);
    const categoryOptions=HabitTaxonomyModel.getCategories(customCategories);
    const taxonomyChanged=JSON.stringify(parsed.customCategories===undefined?[]:parsed.customCategories)!==JSON.stringify(customCategories);
    const themeSettingsChanged=parsed.themePreset!==themeSettings.themePreset ||
      JSON.stringify(parsed.customTheme == null ? null : parsed.customTheme) !== JSON.stringify(themeSettings.customTheme);
    const preferences=SettingsModel.sanitizeAppPreferences(
      parsed,themeSettings,sanitizeName
    );
    const habits=(await Promise.all(parsed.habits.map((habit,index)=>
      migrateHabit(habit,index,categoryOptions)
    ))).filter(Boolean);
    const validHabitIds=new Set(habits.map(habit=>habit.id));
    const reconciledVacation=SettingsModel.reconcileExpiredVacation(
      parsed.vacation,formatLocalDate(todayDate()),validHabitIds
    );
    const schemaChanged=parsed.version!==APP_DATA_SCHEMA_VERSION;
    const legacyTodosPresent=Object.prototype.hasOwnProperty.call(parsed,'todos');
    state={
      version:APP_DATA_SCHEMA_VERSION,
      habits,
      todos:todoSnapshot.tasks,
      customCategories,
      ...preferences,
      vacation:reconciledVacation.vacation
    };
    // Remove legacy embedded tasks and persist the standalone record in the
    // same IndexedDB transaction. This keeps migration crash-safe.
    metaChanged=themeSettingsChanged || taxonomyChanged || schemaChanged || legacyTodosPresent || reconciledVacation.changed;
  }else{
    state={...createEmptyAppState(),todos:todoSnapshot.tasks};
  }

  const setEntries=[];
  if(todoSnapshot.needsPersist){
    setEntries.push([TODO_STORAGE_KEY,todoSnapshot.serialized]);
  }
  if(customListSnapshot.needsPersist){
    setEntries.push([CUSTOM_LIST_STORAGE_KEY,customListSnapshot.serialized]);
  }
  if(metaChanged){
    setEntries.push([META_KEY,serializeMetaRecord(state)]);
  }
  if(setEntries.length){
    await HabitStorage.applyBatch({setEntries,removeKeys:[]});
  }
  if(metaChanged) saveThemeBootstrapSettings();
}
function sanitizeGraceUsed(obj){
  return SettingsModel.sanitizeGraceUsed(obj);
}

function getHabitCategories(){ return HabitTaxonomyModel.getCategories(state.customCategories); }
function sanitizeCategory(value,categories=state.customCategories){ return HabitTaxonomyModel.sanitizeCategory(value,categories); }
function sanitizeTrackingConfig(h){
  const trackingType = TRACKING_TYPES.includes(h && h.trackingType) ? h.trackingType : 'binary';
  if (trackingType === 'binary') return { trackingType:'binary', targetValue:null, unit:'' };
  const targetValue = Number.isFinite(h.targetValue) && h.targetValue > 0 && h.targetValue <= 1000000000 ? h.targetValue : null;
  const unit = trackingType === 'timer' ? 'seconds' :
    (typeof h.unit === 'string' && /^[\p{L}\p{N}µμ%.\/_-]{1,24}$/u.test(h.unit) ? h.unit : '');
  if (targetValue === null || !unit) return { trackingType:'binary', targetValue:null, unit:'' };
  return { trackingType:trackingType, targetValue:targetValue, unit:unit };
}
async function migrateHabit(h, i, categoryOptions=getHabitCategories()){
  if (!h || typeof h !== 'object') return null;
  if (!h.id || !/^[A-Za-z0-9_-]{1,64}$/.test(h.id)) h.id = 'h' + i + Date.now().toString(36);
  if (typeof h.order !== 'number') h.order = i;
  if (typeof h.archived !== 'boolean') h.archived = false;
  h.color = sanitizeColor(h.color);
  h.category = sanitizeCategory(h.category,categoryOptions);
  h.tags = HabitTaxonomyModel.sanitizeTags(h.tags);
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
    const prefix=`${DATA_PREFIX}${h.id}:`;
    const history=typeof HabitStorage.getItemsByPrefixAsync==='function'
      ?await HabitStorage.getItemsByPrefixAsync(prefix)
      :new Map(HabitStorage.keys().filter(key=>key.startsWith(prefix)).map(key=>[
        key,HabitStorage.getItem(key)
      ]));
    for(const [key,raw] of history){
      const match=key.match(/:(\d{4})-(\d{2})$/);
      if(!match) continue;
      const y=parseInt(match[1],10),m=parseInt(match[2],10)-1;
      const mask=parseInt(raw,36);
      if(!Number.isFinite(mask)) continue;
      for(let d=1;d<=daysInMonth(y,m);d++){
        if(getBit(mask,d-1)===1){
          const date=new Date(y,m,d);
          if(!earliest || date<earliest) earliest=date;
        }
      }
    }
    h.startDate = earliest ? formatLocalDate(earliest) : formatLocalDate(new Date());
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(h.startDate)) h.startDate = formatLocalDate(new Date());
  Object.assign(h, sanitizeTrackingConfig(h));
  Object.assign(h, HabitGoalStore.sanitizeGoalConfig(h));
  return h;
}
function saveThemeBootstrapSettings(){
  const settings = SettingsModel.themeBootstrapSnapshot(state);
  try { window.localStorage.setItem(THEME_CACHE_KEY,JSON.stringify(settings)); }
  catch {
    recordAppDiagnostic('app-preferences-write-failed');
    /* Bootstrap settings are an optional first-paint cache. */
  }
}
function loadThemeBootstrapSettings(){
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    if (!raw) return false;
    if (typeof raw !== 'string' || raw.length > SettingsModel.MAX_THEME_BOOTSTRAP_CHARS){
      recordAppDiagnostic('app-preferences-read-failed');
      return false;
    }
    const preferences = SettingsModel.sanitizeThemeBootstrap(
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
  } catch {
    recordAppDiagnostic('app-preferences-read-failed');
    return false;
  }
}

function serializeMetaRecord(sourceState=state){
  const metadata={...sourceState};
  delete metadata.todos;
  return JSON.stringify(metadata);
}
function saveTodos(nextTodos=state.todos){
  const previousTodos=state.todos;
  try{
    const clean=todoStore.save(nextTodos);
    state.todos=clean;
    return clean;
  }catch(error){
    state.todos=previousTodos;
    throw error;
  }
}
async function commitCustomListChanges(nextData,nextTodos){
  const cleanData=CustomListModel.sanitizeData(nextData);
  const cleanTodos=sanitizeStoredTodos(nextTodos);
  if(!Array.isArray(nextTodos)||cleanTodos.length!==nextTodos.length){
    throw new TypeError('Custom-list transaction contains an invalid To-Do task');
  }
  await HabitStorage.applyBatch({
    setEntries:[
      [CUSTOM_LIST_STORAGE_KEY,JSON.stringify(cleanData)],
      [TODO_STORAGE_KEY,JSON.stringify(cleanTodos)]
    ],
    removeKeys:[]
  });
  customListData=cleanData;
  state.todos=cleanTodos;
  return true;
}
function saveMeta(){
  state.customCategories=HabitTaxonomyModel.sanitizeCustomCategories(state.customCategories);
  for (const h of state.habits){
    if (h && typeof h === 'object') {
      h.category = sanitizeCategory(h.category);
      h.tags = HabitTaxonomyModel.sanitizeTags(h.tags);
      Object.assign(h, sanitizeTrackingConfig(h));
      Object.assign(h, HabitGoalStore.sanitizeGoalConfig(h));
    }
  }
  HabitStorage.setItem(META_KEY,serializeMetaRecord(state));
  saveThemeBootstrapSettings();
}
function monthKey(id,y,m){ return `${DATA_PREFIX}${id}:${y}-${String(m+1).padStart(2,'0')}`; }
function noteKey(id,dateStr){ return `${NOTE_PREFIX}${id}:${dateStr}`; }
function loadMonth(id,y,m){
  synchronizeActivityHistoryRevision();
  const k = monthKey(id,y,m);
  if (_monthCache.has(k)) return _monthCache.get(k);
  const preloaded=activityHistorySnapshotStore.getLegacyMask(
    id,String(y)+'-'+String(m+1).padStart(2,'0')
  );
  if(preloaded!==null){
    _monthCache.set(k,preloaded);
    return preloaded;
  }
  let v = 0;
  const raw = HabitStorage.getItem(k);
  if (raw) { const n = parseInt(raw, 36); if (Number.isFinite(n)) v = n >>> 0; }
  _monthCache.set(k, v);
  return v;
}
function saveMonth(id,y,m,mask){
  const k = monthKey(id,y,m);
  HabitStorage.setItem(k, (mask >>> 0).toString(36));
  _monthCache.delete(k);
}
function migrateActivityHistory(){
  if (state.activityMigrationVersion >= HabitActivityStore.SCHEMA_VERSION) {
    return { migrated:0, preserved:0, buckets:0, alreadyMigrated:true };
  }
  try {
    const result = activityStore.migrateLegacyCompletions(state.habits, false);
    state.activityMigrationVersion = HabitActivityStore.SCHEMA_VERSION;
    saveMeta();
    return result;
  } catch {
    state.activityMigrationVersion = 0;
    recordAppDiagnostic('storage-read-failed');
    console.warn('Activity history migration was deferred; legacy completion history remains available.');
    return { migrated:0, preserved:0, buckets:0, error:'migration-failed' };
  }
}
function syncActivityCompletion(habit, date, completed, completionSlot){
  try {
    const dateString = formatLocalDate(date);
    if (!completed) { activityStore.remove(habit.id, dateString); return; }
    const timestamp = new Date().toISOString();
    const record = {
      habitId:habit.id, date:dateString, schemaVersion:HabitActivityStore.SCHEMA_VERSION,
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
  } catch {
    recordAppDiagnostic('storage-write-failed');
    console.warn('Activity record mirror failed; legacy completion history remains available.');
  }
}

/* ---------- theme preferences (SettingsController) ---------- */
function resolveTheme(preference){
  return settingsController.resolveTheme(preference);
}
function applyTextSize(value,mode){
  return settingsController.applyTextSize(value,mode);
}
function refreshAccessibleAccent(){
  return settingsController.refreshAccessibleAccent();
}
function syncThemeColor(){
  return settingsController.syncThemeColor();
}
function applyTheme(preference){
  return settingsController.applyTheme(preference);
}
function applyAccent(color){
  return settingsController.applyAccent(color);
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
function isHabitOnVacation(h, date, todayKey){
  const dateKey = typeof date === 'string' ? date : formatLocalDate(date);
  const refTodayKey = typeof todayKey === 'string' ? todayKey : formatLocalDate(todayDate());
  return SettingsModel.isHabitOnVacation(state.vacation, h, dateKey, refTodayKey);
}
function expectedForMonth(h, y, m, today){
  const dim = daysInMonth(y, m);
  const isCurrent = today && today.getFullYear() === y && today.getMonth() === m;
  const elapsed = isCurrent ? today.getDate() : dim;
  const hDate = new Date(h.startDate + 'T00:00:00');
  const todayKey = formatLocalDate(today || todayDate());
  if (h.paused || new Date(y, m, dim) < hDate) return 0;
  let count = 0;
  let scheduledDays = 0;
  let excusedScheduledDays = 0;
  for (let d = 1; d <= elapsed; d++){
    const date = new Date(y, m, d);
    if (date < hDate || !isScheduledOn(h,date)) continue;
    scheduledDays++;
    if (isExcusedDay(h, date, todayKey)){
      excusedScheduledDays++;
      continue;
    }
    count++;
  }
  if (['daily','weekdays','weekend','specific_days'].includes(h.type)) return count;
  let weeks = Math.floor(elapsed / 7);
  if (weeks === 0 && hDate.getFullYear() === y && hDate.getMonth() === m) weeks = 1;
  const availability = scheduledDays > 0
    ? Math.max(0,(scheduledDays-excusedScheduledDays)/scheduledDays) : 0;
  const scaleTarget = target => Math.max(0,Math.round(target*availability));
  switch (h.type){
    case 'weekly': return scaleTarget(Math.max(1, weeks));
    case 'biweekly': return scaleTarget(Math.max(1, weeks) * 2);
    case 'triweekly': return scaleTarget(Math.max(1, weeks) * 3);
    case 'custom_week': return scaleTarget(Math.max(1, weeks) * Math.max(1, h.customTarget || 1));
    case 'fortnightly': return scaleTarget(Math.max(1, Math.floor(elapsed / 14)));
    default: return count;
  }
}
function baseExpectedForWeek(h,weekStart){
  if(h.paused) return 0;
  const hDate=new Date(h.startDate+'T00:00:00');
  const weekEnd=new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate()+6);
  if(weekEnd<hDate) return 0;
  if(h.type==='daily') return 7;
  if(h.type==='weekdays') return 5;
  if(h.type==='weekend') return 2;
  if(h.type==='specific_days') return (h.specificDays||[]).length;
  if(h.type==='weekly') return 1;
  if(h.type==='biweekly') return 2;
  if(h.type==='triweekly') return 3;
  if(h.type==='custom_week') return Math.max(1,h.customTarget||1);
  if(h.type==='fortnightly'){
    const epoch=new Date(1970,0,5);
    const weeks=Math.floor((toUtcDayNumber(weekStart)-toUtcDayNumber(epoch))/7);
    return weeks%2===0?1:0;
  }
  return 0;
}
function expectedForWeek(h,weekStart){
  const base=baseExpectedForWeek(h,weekStart);
  if(base<=0) return 0;
  const hDate=new Date(h.startDate+'T00:00:00');
  let scheduledDays=0;
  let excusedScheduledDays=0;
  let availableDays=0;
  for(let offset=0;offset<7;offset++){
    const date=new Date(weekStart.getFullYear(),weekStart.getMonth(),weekStart.getDate()+offset);
    if(date<hDate || !isScheduledOn(h,date)) continue;
    scheduledDays++;
    if(isExcusedDay(h,date)) excusedScheduledDays++;
    else availableDays++;
  }
  if(['daily','weekdays','weekend','specific_days'].includes(h.type)){
    return availableDays;
  }
  if(scheduledDays===0 || availableDays===0) return 0;
  if(excusedScheduledDays===0) return base;
  return Math.min(availableDays,Math.round(base*availableDays/scheduledDays));
}
function completedInMonth(h, y, m){
  const mask = loadMonth(h.id, y, m);
  const dim = daysInMonth(y, m);
  const tracked = h && ['quantitative','timer'].includes(h.trackingType);
  const records = tracked ? getHabitActivityMap(h) : null;
  let c = 0;
  for (let d = 1; d <= dim; d++){
    const date = new Date(y,m,d);
    if (!isScheduledOn(h,date) || isExcusedDay(h,date)) continue;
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
    if (done && isScheduledOn(h,d) && !isExcusedDay(h,d)) c++;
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

async function prepareActivityHistorySnapshot(habits=state.habits){
  return activityHistorySnapshotStore.loadForHabits(habits);
}

function getHabitActivityMap(h){
  synchronizeActivityHistoryRevision();
  const snapshot=activityHistorySnapshotStore.getActivityMap(h.id);
  if(snapshot) return snapshot;
  try { return new Map(activityStore.listForHabit(h.id).map(record => [record.date,record])); }
  catch(error) {
    if(error&&error.code==='VAULT_CORRUPT') throw error;
    recordAppDiagnostic('storage-read-failed');
    console.warn('Activity records could not be read for forgiving analytics.');
    return new Map();
  }
}
function getActivityRecordForDate(h,date){
  synchronizeActivityHistoryRevision();
  const snapshot=activityHistorySnapshotStore.getActivityRecord(h.id,formatLocalDate(date));
  if(snapshot!==undefined) return snapshot;
  try { return activityStore.get(h.id,formatLocalDate(date)); }
  catch(error) {
    if(error&&error.code==='VAULT_CORRUPT') throw error;
    recordAppDiagnostic('storage-read-failed');
    console.warn('Activity record could not be read.');
    return null;
  }
}
function isExcusedDay(h,date,todayKey){
  if (isHabitOnVacation(h,date,todayKey)) return true;
  const record = getActivityRecordForDate(h,date);
  return isRestActivityRecord(record);
}
function isRestDay(h,date){
  return isExcusedDay(h,date);
}
function activityCreditForRecord(h,record){
  return getActivityCredit(record,h && h.trackingType,h && h.targetValue);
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
    schemaVersion:HabitActivityStore.SCHEMA_VERSION,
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
  } catch {
    recordAppDiagnostic('storage-write-failed');
    console.warn('Tracked progress could not be saved.');
    return null;
  }
  // Keep the legacy completion mask as a compatibility mirror. The activity
  // record remains authoritative if a quota error prevents this best-effort write.
  try {
    const mask = loadMonth(habit.id,selectedDate.getFullYear(),selectedDate.getMonth());
    saveMonth(habit.id,selectedDate.getFullYear(),selectedDate.getMonth(),
      setBit(mask,selectedDate.getDate()-1,completed ? 1 : 0));
  } catch {
    recordAppDiagnostic('storage-write-failed');
    console.warn('Tracked progress was saved, but the legacy completion mirror failed.');
  }
  return saved;
}

function getForgivingActivity(h,date,records){
  const record = records.get(formatLocalDate(date));
  if (isHabitOnVacation(h,date) && (!record || record.status === 'skipped')){
    return { status:'skipped',credit:0 };
  }
  if (record){
    if (record.status === 'skipped') return {
      status:isRestActivityRecord(record) ? 'skipped' : 'missed',credit:0
    };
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

    const week = getWeekStart(start);
    while (week <= end){
      const weekEnd = new Date(week);
      weekEnd.setDate(weekEnd.getDate()+6);
      const overlapStart = week > start ? new Date(week) : new Date(start);
      const overlapEnd = weekEnd < end ? weekEnd : new Date(end);
      const weeklyTarget = baseExpectedForWeek(h,week);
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
        totals.scheduled += target;
        totals.excused += excluded;
        totals.earned += HabitForgivingAnalytics.capEarnedCredit(earnedRecords,Math.max(0,target-excluded));
      }
      week.setDate(week.getDate()+7);
    }
  }
  return HabitForgivingAnalytics.summarizeWindow(totals);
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
      const week = getWeekStart(start);
      if (week < start) week.setDate(week.getDate()+7);
      while (week <= end){
        const weekEnd = new Date(week);
        weekEnd.setDate(weekEnd.getDate()+6);
        if (weekEnd > end) break;
        const target = baseExpectedForWeek(h,week);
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
    const recovery = HabitForgivingAnalytics.computeRecovery(opportunities);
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
    const todayKey = formatLocalDate(today);
    let current = 0;
    const d = new Date(today);
    if (isScheduledOn(h, d) && !isCompletedOnDate(h,d) && !isExcusedDay(h,d,todayKey)){
      d.setDate(d.getDate() - 1);
    }
    const graceCur = new Set();
    while (d >= hDate){
      if (isScheduledOn(h, d)){
        if (isCompletedOnDate(h,d)){
          current++;
        } else if (isExcusedDay(h,d,todayKey)){
          // Vacation freezes the streak without breaking or advancing it.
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
    const s = new Date(hDate);
    const graceBest = new Set();
    while (s <= today){
      if (isScheduledOn(h, s)){
        if (isCompletedOnDate(h,s)){
          run++; if (run > best) best = run;
        } else if (isExcusedDay(h,s,todayKey)){
          // Preserve run across vacation dates.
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

  // Weekly-frequency streaks use completed weekly targets. The optional
  // per-day grace allowance applies only to daily-style schedules.
  return StatsModel.computeWeeklyStreaks(h,today,{
    getWeekStart,expectedForWeek,countDoneInRange
  });
}

/* ---------- dom ---------- */
const SVG_NS = 'http://www.w3.org/2000/svg';
function svgNode(tag, attrs = {}){
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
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

function applyInlineStyleProperties(element,declarations){
  if(typeof declarations!=='string' || !declarations.trim()) return;
  for(const declaration of declarations.split(';')){
    const separator=declaration.indexOf(':');
    if(separator<=0) continue;
    const property=declaration.slice(0,separator).trim();
    const rawValue=declaration.slice(separator+1).trim();
    if(!/^(?:--[a-z][a-z0-9_-]*|[a-z][a-z0-9-]*)$/i.test(property) || !rawValue) continue;
    const important=rawValue.toLowerCase().endsWith('!important');
    const value=important?rawValue.slice(0,-10).trim():rawValue;
    if(value){
      if(important) element.style.setProperty(property,value,'important');
      else element.style.setProperty(property,value);
    }
  }
}
function el(tag, attrs = {}, ...kids){
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)){
    if (k === 'class') e.className = v;
    else if (k === 'style') applyInlineStyleProperties(e,v);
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
  const sheet = m.querySelector('.modal-sheet');
  const title = m.querySelector('.sheet-title');
  if (title){
    if (!title.id) title.id = 'modal-dialog-title';
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    m.setAttribute('aria-labelledby', title.id);
    m.removeAttribute('aria-label');
  } else {
    m.setAttribute('aria-label', 'Dialog');
    m.removeAttribute('aria-labelledby');
  }
  m.classList.remove('hidden');
  if (typeof m.showModal === 'function' && !m.open) m.showModal();
  modalLifecycle.startViewportTracking();
  const focusable = getModalFocusable(m);
  const preferred = initialFocusSelector ? m.querySelector(initialFocusSelector) : null;
  const first = preferred && focusable.includes(preferred) ? preferred : focusable[0];
  if (first) first.focus();
  else if (sheet){
    sheet.setAttribute('tabindex', '-1');
    sheet.focus();
  }
}
function hideModal(){
  const m = document.getElementById('modal');
  const sheet=m.querySelector('.modal-sheet');
  if(sheet){sheet.classList.remove('has-detents');sheet.removeAttribute('data-sheet-detent');}
  modalLifecycle.stopViewportTracking();
  if (typeof m.close === 'function' && m.open) m.close();
  m.classList.add('hidden');
  modalLifecycle.restoreFocus();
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
  if (!m || (!m.open && m.classList.contains('hidden'))) return;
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
  catch (_) { /* Vibration is optional; a failed device API must not block input. */ return false; }
}
function avatarInitial(name){
  const t = (name || '').trim(); if (!t) return '?';
  const f = t.match(/[\p{L}\p{N}]/u); return f ? f[0].toUpperCase() : t[0];
}
function makeAvatar(h, small){
  const cls = 'habit-avatar' + (small ? ' sm' : '') + (h.icon ? ' has-icon' : '');
  const avatar = el('div', { class: cls, 'aria-hidden': 'true' }, h.icon ? h.icon : avatarInitial(h.name));
  if(h.icon){
    avatar.style.background = 'rgba(0,0,0,0.06)';
    avatar.style.color = 'var(--text)';
  }else{
    avatar.style.background = h.color;
    avatar.style.color = contrastTextColor(h.color);
  }
  return avatar;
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


/* ---------- import sanitization ---------- */
function sanitizeHabit(h, i, categoryOptions=getHabitCategories()){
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
    category: sanitizeCategory(h.category,categoryOptions),
    tags: HabitTaxonomyModel.sanitizeTags(h.tags),
    type: TYPE_LABELS[h.type] ? h.type : 'daily',
    color: sanitizeColor(h.color),
    icon: (typeof h.icon === 'string') ? h.icon.slice(0, 12) : '',
    order: Number.isFinite(h.order) ? h.order : i,
    ...sanitizeTrackingConfig(h),
    ...HabitGoalStore.sanitizeGoalConfig(h),
    archived: !!h.archived,
    paused: !!h.paused,
    startDate: isValidCalendarDateKey(h.startDate)
      ? h.startDate : formatLocalDate(new Date()),
    customTarget: Number.isInteger(h.customTarget) ? Math.max(1, Math.min(7, h.customTarget)) : 4,
    specificDays: sd,
    timeOfDay: ['morning','afternoon','evening','anytime'].includes(h.timeOfDay) ? h.timeOfDay : 'anytime'
  };
}
function isValidCalendarDateKey(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year,month,day]=value.split('-').map(Number);
  return year>=1&&year<=9999&&isValidCalendarDate(year,month,day);
}
function isValidCalendarDate(year,month,day){
  if(!Number.isInteger(year)||!Number.isInteger(month)||!Number.isInteger(day)||
      month<1||month>12||day<1) return false;
  const leapYear=year%4===0&&(year%100!==0||year%400===0);
  const daysInMonth=[31,leapYear?29:28,31,30,31,30,31,31,30,31,30,31];
  return day<=daysInMonth[month-1];
}
function sanitizeImport(parsed){
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      !parsed.meta || typeof parsed.meta !== 'object' || Array.isArray(parsed.meta) ||
      !Array.isArray(parsed.meta.habits)) return null;
  if (parsed.meta.habits.length > 100) throw new Error('Too many habits (max 100)');

  const historySections=['data','notes','activities','goalEvents'];
  for(const section of historySections){
    if(Object.prototype.hasOwnProperty.call(parsed,section) &&
        (!parsed[section] || typeof parsed[section] !== 'object' || Array.isArray(parsed[section]))){
      throw new TypeError(section+' must be a JSON object');
    }
  }

  // A habit ID may be repaired or a malformed habit discarded only when no
  // history refers to it; duplicate IDs are ambiguous and must be rejected.
  const historyPrefixes={data:'ht:d:',notes:'ht:n:',activities:'ht:a:',goalEvents:'ht:g:'};
  const importedHabitIds=new Set();
  const hasHistoryForHabitId=habitId=>historySections.some(section=>{
    const records=parsed[section];
    if(!records) return false;
    const prefix=historyPrefixes[section]+habitId+':';
    return Object.keys(records).some(key=>key.startsWith(prefix));
  });
  for(const rawHabit of parsed.meta.habits){
    if(!rawHabit||typeof rawHabit!=='object'||Array.isArray(rawHabit)) continue;
    const hasValidId=typeof rawHabit.id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(rawHabit.id);
    if(hasValidId){
      if(importedHabitIds.has(rawHabit.id)){
        throw new TypeError('Duplicate habit id cannot be restored safely');
      }
      importedHabitIds.add(rawHabit.id);
      if(!sanitizeName(rawHabit.name)&&hasHistoryForHabitId(rawHabit.id)){
        throw new TypeError('A discarded habit cannot be restored with its history');
      }
      continue;
    }
    const recoverableId=typeof rawHabit.id==='string'
      ? rawHabit.id
      : (typeof rawHabit.id==='number'&&Number.isSafeInteger(rawHabit.id)?String(rawHabit.id):'');
    if(recoverableId&&hasHistoryForHabitId(recoverableId)){
      throw new TypeError('Invalid habit id cannot be restored with its history');
    }
  }

  const customCategories=HabitTaxonomyModel.sanitizeCustomCategories(parsed.meta.customCategories);
  const categoryOptions=HabitTaxonomyModel.getCategories(customCategories);
  const validIds = new Set();
  const seen = new Set();
  const habits = [];
  for (let i = 0; i < parsed.meta.habits.length; i++){
    const h = sanitizeHabit(parsed.meta.habits[i], i, categoryOptions);
    if (!h) continue;
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    validIds.add(h.id);
    habits.push(h);
  }

  const sourceData=parsed.data===undefined?{}:parsed.data;
  const data = {};
  let dataCount = 0;
  for (const [k, v] of Object.entries(sourceData)){
    const match = k.match(/^ht:d:([A-Za-z0-9_-]{1,64}):(\d{4})-(\d{2})$/);
    if (!match || !validIds.has(match[1])) continue;
    const monthNumber=Number(match[3]);
    if(monthNumber<1||monthNumber>12) throw new Error('Invalid completion month');
    if(typeof v!=='string'||!/^[0-9a-z]{1,10}$/i.test(v)) throw new Error('Invalid completion record bucket');
    const num = parseInt(v, 36);
    if (!Number.isFinite(num) || num > 0xFFFFFFFF) throw new Error('Invalid completion record bucket');
    if (dataCount >= MAX_IMPORT_ENTRIES) throw new Error('Too many completion buckets (max ' + MAX_IMPORT_ENTRIES + ')');
    data[k] = v;
    dataCount++;
  }

  const sourceActivities=parsed.activities===undefined?{}:parsed.activities;
  const activities = {};
  let activityCount = 0;
  for (const [k, v] of Object.entries(sourceActivities)){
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

  const sourceGoalEvents=parsed.goalEvents===undefined?{}:parsed.goalEvents;
  const goalEvents = {};
  let goalEventCount = 0;
  for (const [k, v] of Object.entries(sourceGoalEvents)){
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

  const sourceNotes=parsed.notes===undefined?{}:parsed.notes;
  const notes = {};
  let noteCount = 0;
  for (const [k, v] of Object.entries(sourceNotes)){
    const match = k.match(/^ht:n:([A-Za-z0-9_-]{1,64}):(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || !validIds.has(match[1])) continue;
    if(!isValidCalendarDate(Number(match[2]),Number(match[3]),Number(match[4]))){
      throw new Error('Invalid note date');
    }
    if(typeof v!=='string') throw new Error('Invalid note record');
    if (v.length > MAX_NOTE_LENGTH) throw new Error('Note exceeds maximum length (' + MAX_NOTE_LENGTH + ' characters)');
    if (noteCount >= MAX_IMPORT_ENTRIES) throw new Error('Too many notes (max ' + MAX_IMPORT_ENTRIES + ')');
    notes[k] = v;
    noteCount++;
  }

  const todos=sanitizeImportedTodos(parsed.meta.todos);
  const customLists=CustomListModel.sanitizeData(parsed.customLists);
  const themeSettings = sanitizeThemeSettings(parsed.meta.themePreset, parsed.meta.customTheme);
  const sourcePreferences = parsed.preferences && typeof parsed.preferences === 'object' &&
    !Array.isArray(parsed.preferences) ? parsed.preferences : {};
  const preferences = {
    stats:SettingsModel.sanitizeStatsPreferences(sourcePreferences.stats),
    quickLogFavorites:habitDetailController.sanitizeQuickLogFavorites(sourcePreferences.quickLogFavorites,habits)
  };
  return {
    meta: {
      version: APP_DATA_SCHEMA_VERSION,
      habits,
      todos,
      customCategories,
      userName: sanitizeName(parsed.meta.userName),
      theme: ['system','light','dark'].includes(parsed.meta.theme) ? parsed.meta.theme : 'system',
      weekStart: [0,1].includes(parsed.meta.weekStart) ? parsed.meta.weekStart : 1,
      accentColor: migrateAccent(parsed.meta.accentColor),
      lastBackupAt: null,
      graceEnabled: !!parsed.meta.graceEnabled,
      graceUsed: sanitizeGraceUsed(parsed.meta.graceUsed),
      vacation: SettingsModel.sanitizeVacation(parsed.meta.vacation, validIds),
      activityMigrationVersion: Number.isInteger(parsed.meta.activityMigrationVersion) && parsed.meta.activityMigrationVersion >= 1 ? 1 : 0,
      themePreset: themeSettings.themePreset,
      customTheme: themeSettings.customTheme,
      textSize: sanitizeTextSize(parsed.meta.textSize),
      textSizeMode: sanitizeTextSizeMode(parsed.meta.textSizeMode),
      hapticsEnabled: parsed.meta.hapticsEnabled !== false
    },
    data, notes, activities, goalEvents, preferences, customLists
  };
}
async function applyImport(clean){
  // Keep the safety restore points produced immediately before import. Only
  // replace the current personal datasets/preferences; never evict the only
  // recovery copy as part of the same restore operation.
  const isAppDataKey = key => key === META_KEY || key === TODO_STORAGE_KEY || key === CUSTOM_LIST_STORAGE_KEY || key === STATS_PREFERENCES_KEY ||
    key === QUICK_LOG_FAVORITES_KEY || key.startsWith(DATA_PREFIX) ||
    key.startsWith(NOTE_PREFIX) || key.startsWith(ACTIVITY_PREFIX) || key.startsWith(GOAL_PREFIX);
  const existingKeys=typeof HabitStorage.keysAsync==='function'
    ?await HabitStorage.keysAsync():HabitStorage.keys();
  const removeKeys=existingKeys.filter(isAppDataKey);
  const setEntries = [
    [META_KEY,serializeMetaRecord(clean.meta)],
    [TODO_STORAGE_KEY,JSON.stringify(sanitizeStoredTodos(clean.meta.todos))],
    [STATS_PREFERENCES_KEY,JSON.stringify(clean.preferences.stats)],
    [QUICK_LOG_FAVORITES_KEY,JSON.stringify(clean.preferences.quickLogFavorites)]
  ];
  if(hasCustomListConfiguration(clean.customLists)){
    setEntries.push([CUSTOM_LIST_STORAGE_KEY,JSON.stringify(CustomListModel.sanitizeData(clean.customLists))]);
  }
  for (const [key,value] of Object.entries(clean.data)) setEntries.push([key,value]);
  for (const [key,value] of Object.entries(clean.notes)) setEntries.push([key,value]);
  for (const [key,value] of Object.entries(clean.activities || {})) setEntries.push([key,value]);
  for (const [key,value] of Object.entries(clean.goalEvents || {})) setEntries.push([key,value]);
  try {
    // A single IndexedDB transaction keeps current data intact when an import
    // cannot be committed because of quota, validation or transaction errors.
    await HabitStorage.applyBatch({setEntries,removeKeys});
    const legacyCleanupComplete = HabitStorage.backend !== 'indexeddb' ||
      removeLegacyLocalAppKeys(isAppDataKey);
    state = clean.meta;
    customListData=CustomListModel.sanitizeData(clean.customLists);
    statsController.setPreferences(clean.preferences.stats);
    saveThemeBootstrapSettings();
    applyTextSize(state.textSize || 'standard');
    applyTheme(state.theme);
    applyAccent(state.accentColor);
    _monthCache = new Map();
    render();
    showToast(legacyCleanupComplete
      ? 'Restore complete'
      : 'Restore complete, but older browser-stored copies could not be cleared; review this site’s browser storage');
    return true;
  } catch {
    recordAppDiagnostic('storage-write-failed');
    // applyBatch is atomic; a failed commit has not changed the active cache or
    // the in-memory state, so do not retry a second write during error recovery.
    render();
    void showAppAlert('The backup could not be imported. Your existing data was left unchanged.',{title:'Import failed'});
    return false;
  }
}

/* ---------- export / import ---------- */
async function collectExportSnapshot(snapshotState = state, options = {}){
  let preferences=options.preferences;
  if(!preferences){
    let quickLogFavorites={};
    try{
      const raw=typeof HabitStorage.getItemAsync==='function'
        ?await HabitStorage.getItemAsync(QUICK_LOG_FAVORITES_KEY)
        :HabitStorage.getItem(QUICK_LOG_FAVORITES_KEY);
      quickLogFavorites=raw?JSON.parse(raw):{};
    }catch(error){
      if(error && error.code==='VAULT_CORRUPT') throw error;
      recordAppDiagnostic('app-preferences-read-failed');
    }
    preferences={
      stats:statsController.getPreferences(),
      quickLogFavorites:habitDetailController.sanitizeQuickLogFavorites(
        quickLogFavorites,snapshotState.habits
      )
    };
  }
  const data = {
    app:'habit-tracker',
    version:APP_DATA_SCHEMA_VERSION,
    exportedAt:new Date().toISOString(),
    meta:{
      ...snapshotState,
      todos:sanitizeStoredTodos(snapshotState.todos)
    },
    preferences:{
      stats:SettingsModel.sanitizeStatsPreferences(preferences.stats),
      quickLogFavorites:habitDetailController.sanitizeQuickLogFavorites(preferences.quickLogFavorites,snapshotState.habits)
    },
    data:{},notes:{},activities:{},goalEvents:{}
  };
  if(hasCustomListConfiguration(customListData)){
    data.customLists=CustomListModel.sanitizeData(customListData);
  }
  const excludedHabitId=typeof options.excludeHabitId==='string' ? options.excludeHabitId : '';
  const belongsToExcludedHabit = key => excludedHabitId && (
    key.startsWith(DATA_PREFIX + excludedHabitId + ':') ||
    key.startsWith(NOTE_PREFIX + excludedHabitId + ':') ||
    key.startsWith(ACTIVITY_PREFIX + excludedHabitId + ':') ||
    key.startsWith(GOAL_PREFIX + excludedHabitId + ':')
  );
  const readPrefix=async prefix=>{
    if(typeof HabitStorage.getItemsByPrefixAsync==='function'){
      return HabitStorage.getItemsByPrefixAsync(prefix);
    }
    const entries=new Map();
    for(const key of HabitStorage.keys()){
      if(key.startsWith(prefix)) entries.set(key,HabitStorage.getItem(key));
    }
    return entries;
  };
  const [legacyData,notes,activities,goalEvents]=await Promise.all([
    readPrefix(DATA_PREFIX),
    readPrefix(NOTE_PREFIX),
    readPrefix(ACTIVITY_PREFIX),
    readPrefix(GOAL_PREFIX)
  ]);
  for(const [key,value] of legacyData){
    if(!belongsToExcludedHabit(key)) data.data[key]=value;
  }
  for(const [key,value] of notes){
    if(!belongsToExcludedHabit(key)) data.notes[key]=value;
  }
  for(const [key,value] of activities){
    if(!belongsToExcludedHabit(key)) data.activities[key]=value;
  }
  for(const [key,value] of goalEvents){
    if(!belongsToExcludedHabit(key)) data.goalEvents[key]=value;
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
  }catch{
    recordAppDiagnostic('storage-read-failed');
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
  }catch{
    recordAppDiagnostic('storage-cleanup-failed');
    return false;
  }
}

async function deleteHabitAndHistory(habitId){
  const existing=state.habits.find(habit=>habit && habit.id===habitId);
  if(!existing) return {deleted:false,backupSaved:false};
  try{
    await HabitStorage.flush();
    const remainingHabits=state.habits.filter(habit=>habit.id!==habitId);
    const remainingIds=new Set(remainingHabits.map(habit=>habit.id));
    const nextState={
      ...state,
      habits:remainingHabits,
      vacation:SettingsModel.sanitizeVacation(state.vacation,remainingIds),
      lastBackupAt:null
    };
    const nextStatsPreferences=statsController.getPreferences();
    const nextFavorites=habitDetailController.sanitizeQuickLogFavorites(habitDetailController.readQuickLogFavorites(),nextState.habits);
    const historyPrefixes=[
      DATA_PREFIX + habitId + ':',
      NOTE_PREFIX + habitId + ':',
      ACTIVITY_PREFIX + habitId + ':',
      GOAL_PREFIX + habitId + ':'
    ];
    const historyKeys=typeof HabitStorage.getKeysByPrefixAsync==='function'
      ?(await Promise.all(historyPrefixes.map(prefix=>HabitStorage.getKeysByPrefixAsync(prefix)))).flat()
      :HabitStorage.keys().filter(key=>historyPrefixes.some(prefix=>key.startsWith(prefix)));
    const removeKeys=[
      ...new Set(historyKeys),
      AUTOBACKUP_1,AUTOBACKUP_2,AUTOBACKUP_TIME,BACKUP_FAILED_FLAG
    ];
    // Commit the deletion and clear both old restore points atomically; old
    // snapshots may contain copies of the deleted habit.
    await HabitStorage.applyBatch({
      setEntries:[
        [META_KEY,serializeMetaRecord(nextState)],
        [STATS_PREFERENCES_KEY,JSON.stringify(nextStatsPreferences)],
        [QUICK_LOG_FAVORITES_KEY,JSON.stringify(nextFavorites)]
      ],
      removeKeys
    });
    state=nextState;
    statsController.setPreferences(nextStatsPreferences);
    _monthCache=new Map();
    const matchesDeletedHabit=key=>historyPrefixes.some(prefix=>key.startsWith(prefix)) ||
      key===AUTOBACKUP_1 || key===AUTOBACKUP_2 ||
      key===AUTOBACKUP_TIME || key===BACKUP_FAILED_FLAG;
    const legacyRemoved=removeLegacyLocalAppKeys(matchesDeletedHabit);
    if(!legacyRemoved){
      return {deleted:true,backupSaved:false,legacyCleanupFailed:true};
    }
    // A fresh snapshot is best-effort and contains only the remaining habits.
    // Failure to allocate backup space must never undo a completed erasure.
    const backupSaved=await backupController.createSnapshot();
    if(backupSaved){
      state.lastBackupAt=backupController.lastSavedAt();
      try{
        saveMeta();
        await HabitStorage.flush();
      }catch { /* The completed erasure is not undone by a failed metadata flush. */ }
    }
    return {deleted:true,backupSaved,legacyCleanupFailed:false};
  }catch{
    recordAppDiagnostic('app-erasure-failed');
    return {deleted:false,backupSaved:false};
  }
}

async function eraseAllAppData(){
  try{
    // Restrict deletion to this app's namespace. Cache Storage and browser
    // storage are origin-shared; never clear unrelated same-origin apps.
    const listStorageKeys=async()=>typeof HabitStorage.keysAsync==='function'
      ?await HabitStorage.keysAsync():HabitStorage.keys();
    const appKeys=(await listStorageKeys()).filter(key=>key.startsWith('ht:'));
    await HabitStorage.applyBatch({setEntries:[],removeKeys:appKeys});
    if(HabitStorage.isVaultEnabled){
      await HabitStorage.disableEncryption();
    }
    if(!removeLegacyLocalAppKeys(()=>true)) return false;
    window.localStorage.removeItem(THEME_CACHE_KEY);
    await HabitStorage.flush();
    state=createEmptyAppState();
    customListData=CustomListModel.sanitizeData({});
    statsController.resetPreferences();
    _monthCache=new Map();
    currentView='today';
    statsController.resetViewState();
    applyTheme('system');
    applyAccent('');
    applyTextSize('standard');
    render();
    // Resetting theme and rendering may write fresh default bootstrap/meta
    // values. Remove those as the final operation so a completed erasure
    // leaves no app-owned records in either active or legacy browser storage.
    const postRenderKeys=(await listStorageKeys()).filter(key=>key.startsWith('ht:'));
    if(postRenderKeys.length){
      await HabitStorage.applyBatch({setEntries:[],removeKeys:postRenderKeys});
    }
    if(!removeLegacyLocalAppKeys(()=>true)) return false;
    window.localStorage.removeItem(THEME_CACHE_KEY);
    await HabitStorage.flush();
    return (await listStorageKeys()).every(key=>!key.startsWith('ht:')) &&
      listLegacyLocalAppKeys()?.length===0;
  }catch{
    recordAppDiagnostic('app-erasure-failed');
    return false;
  }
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

/* ---------- CSV ---------- */
async function buildCSVContent(){
  let csv = 'Date,Habit,Status,Actual,Target,Unit,Note,TimeOfDay\n';
  const readPrefix=async prefix=>{
    if(typeof HabitStorage.getItemsByPrefixAsync==='function'){
      return HabitStorage.getItemsByPrefixAsync(prefix);
    }
    const entries=new Map();
    for(const key of HabitStorage.keys()){
      if(key.startsWith(prefix)) entries.set(key,HabitStorage.getItem(key));
    }
    return entries;
  };
  for(const h of state.habits){
    let activityRecords=[];
    try{
      activityRecords=typeof activityStore.listForHabitAsync==='function'
        ?await activityStore.listForHabitAsync(h.id):activityStore.listForHabit(h.id);
    }catch(error){
      if(error && error.code==='VAULT_CORRUPT') throw error;
      recordAppDiagnostic('storage-read-failed');
      console.warn('Activity records could not be read for CSV export.');
    }
    const [legacyHistory,notes]=await Promise.all([
      readPrefix(DATA_PREFIX+h.id+':'),
      readPrefix(NOTE_PREFIX+h.id+':')
    ]);
    const activityByDate=new Map(activityRecords.map(record=>[record.date,record]));
    const dates=new Set(activityByDate.keys());
    for(const [key,raw] of legacyHistory){
      const match=key.slice((DATA_PREFIX+h.id+':').length).match(/^(\d{4})-(\d{2})$/);
      if(!match) continue;
      const year=Number(match[1]),month=Number(match[2])-1;
      const mask=parseInt(raw,36);
      if(!Number.isFinite(mask)) continue;
      for(let day=1;day<=daysInMonth(year,month);day++){
        if(getBit(mask,day-1)===1){
          dates.add(formatLocalDate(new Date(year,month,day)));
        }
      }
    }
    for(const dateString of Array.from(dates).sort()){
      const date=new Date(dateString+'T00:00:00');
      const record=activityByDate.get(dateString)||null;
      const rawMask=legacyHistory.get(monthKey(h.id,date.getFullYear(),date.getMonth()));
      const parsedMask=rawMask===undefined?0:parseInt(rawMask,36);
      const mask=Number.isFinite(parsedMask)?parsedMask>>>0:0;
      const legacyDone=getBit(mask,date.getDate()-1)===1;
      let status='',actual='',target='',unit='';
      if(record && record.status==='skipped'){
        status=getSkippedActivityLabel(record);
      }else if(['quantitative','timer'].includes(h.trackingType)){
        const targetValue=Number.isFinite(h.targetValue)&&h.targetValue>0?h.targetValue:0;
        const field=h.trackingType==='timer'?'durationSeconds':'value';
        const measured=record && Number.isFinite(record[field])?record[field]:null;
        const current=measured!==null?measured:
          (record && record.status==='completed' || legacyDone?targetValue:0);
        const complete=targetValue>0 && current>=targetValue;
        if(!record && !legacyDone) continue;
        actual=h.trackingType==='timer'
          ?(record && Number.isFinite(record.durationSeconds)?record.durationSeconds:current)
          :(record && Number.isFinite(record.value)?record.value:current);
        target=h.targetValue;
        unit=h.unit;
        status=complete?'Completed':Number(actual)>0?'Partial':'Not completed';
      }else if(record && record.status==='partial'){
        status='Partial';
      }else if((record && record.status==='completed') || legacyDone){
        status='Done';
      }else{
        continue;
      }
      const note=notes.get(noteKey(h.id,dateString))||'';
      csv += [
        csvCell(dateString),csvCell(h.name),csvCell(status),
        csvCell(actual),csvCell(target),csvCell(unit),csvCell(note),
        csvCell(h.timeOfDay || 'anytime')
      ].join(',')+'\n';
    }
  }
  return csv;
}
async function exportCSV(){
  try{
    const csv=await buildCSVContent();
    downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),
      'habits-'+formatLocalDate(new Date())+'.csv');
    showToast('CSV exported');
  }catch{
    recordAppDiagnostic('storage-read-failed');
    showToast('Could not export CSV. Existing data is unchanged.');
  }
}

/* ---------- ICS ---------- */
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
  if (navigator.share) navigator.share({ files: [file], title: 'Add Reminder' }).catch(() => { /* Sharing is optional; the downloaded file remains available. */ });
  else downloadBlob(file, file.name);
}

/* ---------- streak card with preview modal ---------- */
function openStreakCardModal(h){
  modalLifecycle.captureFocusRestore();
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
      } catch { /* The user may cancel sharing or the browser may reject the share request. */ }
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
function renderLargeTitle(view,title){
  const tabbar = document.getElementById('tabs');
  tabbar.classList.remove('is-minimized');
  const heading = el('h1',{class:'large-title',tabindex:'-1'},title);
  const sentinel = el('div',{class:'large-title-sentinel','aria-hidden':'true'});
  view.appendChild(heading);
  view.appendChild(sentinel);
  const scrollRoot = document.getElementById('view');
  const updateScrollNavigation = direction => {
    if (direction > 0) tabbar.classList.add('is-minimized');
    else if (direction < 0 || scrollRoot.scrollTop <= 0) tabbar.classList.remove('is-minimized');
  };
  viewScrollLifecycle.start({
    scrollRoot,
    sentinel,
    onScroll:updateScrollNavigation
  });
}

function focusViewHeading(){
  const heading = document.querySelector('#view .large-title');
  if (heading && typeof heading.focus === 'function') heading.focus({preventScroll:true});
}

function finishFirstRun(mode='empty'){
  HabitStorage.setItem(FIRST_RUN_COMPLETED_KEY,mode);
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

  HabitStorage.setItem(
    noteKey(state.habits[0].id,formatLocalDate(today)),
    'Sample note: a short walk helped me reset and focus.'
  );
  HabitStorage.setItem(FIRST_RUN_COMPLETED_KEY,'sample');
  saveMeta();
  firstRunPending = false;
  render();
  focusViewHeading();
  showToast('Sample habits and progress are ready to explore');
}

function renderFirstRun(view){
  renderOnboardingView(view,{
    el,
    installState:installState(),
    installShareSvg,
    onTrySampleData:createSampleData,
    onStartEmpty:() => finishFirstRun('empty'),
    onShowIOSInstallGuide:openIOSInstallGuide,
    onInstall:triggerInstall
  });
}

function createInlineAddAction(action){
  const isTodo=action==='todo';
  const host=el('div',{class:'inline-add-action-slot'});
  renderFloatingActionView(host,{
    el,
    icon,
    id:isTodo?'inline-add-task':'inline-add-habit',
    label:isTodo?'Add task':'Add habit',
    action,
    onClick:isTodo?()=>todoController.openForm():()=>openHabitForm(null)
  });
  return host;
}

function updateConnectivityStatus(){
  const indicator=document.getElementById('connectivity-status');
  if(!indicator) return;
  if(navigator.onLine===false){
    indicator.hidden=false;
    indicator.dataset.state='offline';
    indicator.textContent='Offline · changes stay on this device';
    return;
  }
  if(offlineAssetsReady){
    indicator.hidden=false;
    indicator.dataset.state='ready';
    indicator.textContent='Offline ready';
    return;
  }
  indicator.hidden=true;
  indicator.removeAttribute('data-state');
}

let offlineAssetsReady=false;
function initializeConnectivityStatus(){
  window.addEventListener('online',updateConnectivityStatus);
  window.addEventListener('offline',updateConnectivityStatus);
  if(navigator.serviceWorker){
    navigator.serviceWorker.addEventListener('controllerchange',updateConnectivityStatus);
    navigator.serviceWorker.ready.then(registration=>{
      // The active worker is only reached after its install event (including
      // the generated precache) has completed successfully.
      offlineAssetsReady=Boolean(registration && registration.active);
      updateConnectivityStatus();
    }).catch(()=>{});
  }
  updateConnectivityStatus();
}

function updateDockAddAction(){
  const button = document.querySelector('#tabs .tab-add');
  if (!button) return;
  const isToday = currentView === 'today';
  const isTodo = currentView === 'todo';
  const isAddView = isToday || isTodo;
  button.hidden = !isAddView;
  if (!isAddView) {
    button.removeAttribute('id');
    return;
  }
  const label = isTodo ? 'Add task' : 'Add habit';
  button.id = isTodo ? 'inline-add-task' : 'inline-add-habit';
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
  button.setAttribute('data-floating-action', isTodo ? 'todo' : 'habit');
  button.onclick = isTodo ? () => todoController.openForm() : () => openHabitForm(null);
}

async function renderTodayWithHistory(view,generation){
  await prepareActivityHistorySnapshot(state.habits);
  if(generation!==renderGeneration || currentView!=='today' || !view.isConnected) return false;
  view.querySelector('.today-history-loading')?.remove();
  todayController.render(view);
  return true;
}

/* ---------- main render dispatcher ---------- */
let renderGeneration=0;
function render(){
  const generation=++renderGeneration;
  _monthCache = new Map();
  applicationStartupController.markRendered();
  const view = document.getElementById('view');
  cleanupTodayViewCarousel(view);
  view.innerHTML = '';
  if(firstRunPending){
    renderLargeTitle(view,'Welcome');
    renderFirstRun(view);
    document.getElementById('tabs').hidden = true;
    return;
  }
  document.getElementById('tabs').hidden = false;
  const title = currentView === 'today' ? 'Today' : currentView === 'todo' ? 'To-Do' : currentView === 'stats' ? 'Stats' : 'Settings';
  renderLargeTitle(view,title);
  if (currentView === 'today'){
    const loading=el('p',{class:'today-history-loading',role:'status'},'Loading habit history…');
    view.appendChild(loading);
    void renderTodayWithHistory(view,generation).catch(error=>{
      if(generation!==renderGeneration || currentView!=='today' || !view.isConnected) return;
      const panel=el('div',{class:'today-history-error'},
        el('p',{role:'alert'},'Habit history could not be loaded. Your saved data has not been changed.'));
      const retry=el('button',{class:'btn secondary',type:'button'},'Retry');
      retry.onclick=()=>{if(currentView==='today') render();};
      panel.appendChild(retry);
      loading.replaceWith(panel);
      recordAppDiagnostic(error&&error.code==='VAULT_CORRUPT'
        ?'vault-integrity-failed':'activity-history-read-failed');
      console.warn('Today activity history could not be loaded.');
    });
  }else if (currentView === 'todo') todoController.render(view);
  else if (currentView === 'stats'){
    view.appendChild(el('p',{class:'stats-loading','role':'status'},'Loading insights…'));
    void renderStats(view,generation).catch(()=>{
      if(generation!==renderGeneration || currentView!=='stats' || !view.isConnected) return;
      view.replaceChildren(el('p',{class:'stats-load-error',role:'alert'},
        'Stats could not be loaded. Return to Today and try again.'));
      recordAppDiagnostic('stats-view-load-failed');
      console.warn('Stats view could not be loaded.');
    });
  }else renderSettings(view);
  view.querySelectorAll('.inline-add-action-slot').forEach(slot => slot.remove());
  updateDockAddAction();
  const navigationTabs = [...document.querySelectorAll('#tabs .tab[data-view]')];
  // Clear every tab first so stale focus/active state can never leave two
  // destinations visually selected after a navigation transition.
  for (const tab of navigationTabs){
    tab.classList.remove('active');
    tab.removeAttribute('aria-current');
  }
  const activeTab = navigationTabs.find(tab => tab.dataset.view === currentView);
  if (activeTab){
    activeTab.classList.add('active');
    activeTab.setAttribute('aria-current','page');
  }
  for (const tab of navigationTabs){
    const active = tab === activeTab;
    const symbol = tab.dataset.icon;
    const existingIcon = tab.querySelector('svg');
    if (symbol && existingIcon) existingIcon.replaceWith(icon(symbol,{filled:active}));
  }
  backupController.showPendingFailureNotice();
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

/* ---------- insights ---------- */
function computeBestDayOfWeek(active,today){
  const result = StatsModel.computeBestDayOfWeek(
    active,today,{isScheduledOn,isCompletedOnDate,isExcusedDay:isRestDay}
  );
  return result ? {
    day:getWeekdayLabels(0,'long')[result.dayIndex],
    dayIndex:result.dayIndex,
    rate:result.rate
  } : null;
}

function computeMostConsistent(active,today){
  return StatsModel.computeMostConsistent(
    active,today,{isScheduledOn,countDoneInRange,isExcusedDay:isRestDay}
  );
}

function computeYearActivity(active,year,today){
  return statsController.computeYearActivity(active,year,today);
}
function computeWeekReview(active,weekStart,today){
  return statsController.computeWeekReview(active,weekStart,today);
}
async function loadStatsPreferences(){
  return typeof statsController.loadPreferencesAsync==='function'
    ?await statsController.loadPreferencesAsync()
    :statsController.loadPreferences();
}
async function renderStats(view,generation){
  await prepareActivityHistorySnapshot(state.habits);
  if(generation!==renderGeneration || currentView!=='stats' || !view.isConnected) return false;
  await loadStatsViewModule();
  if(generation!==renderGeneration || currentView!=='stats' || !view.isConnected) return false;
  view.querySelector('.stats-loading')?.remove();
  return statsController.render(view);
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
    haptic(15);
    render();
    let usage = null;
    try { usage = getReduceUsage(habit, new Date()); } catch { usage = null; }
    if (usage) {
      const unitLabel = isTimer ? 'min' : (habit.unit || (isBinary ? (usage.total === 1 ? 'time' : 'times') : 'units'));
      const totalLabel = formatTrackingAmount(usage.total, isTimer ? 'timer' : 'quantitative');
      if (usage.limit > 0) {
        const limitLabel = formatTrackingAmount(usage.limit, isTimer ? 'timer' : 'quantitative');
        const suffix = usage.withinLimit ? '' : ' (over limit)';
        showToast('Usage recorded · '+totalLabel+' / '+limitLabel+' '+unitLabel+suffix);
      } else {
        showToast('Usage recorded · '+totalLabel+' '+unitLabel);
      }
    } else {
      showToast('Usage recorded');
    }
    return true;
  } catch {
    recordAppDiagnostic('storage-write-failed');
    showToast('Could not save usage. Existing history is unchanged.');
    console.warn('Reduce measurement write failed.');
    return false;
  }
}
function getReducePeriodStart(date,period){
  return statsController.getReducePeriodStart(date,period);
}
function getReduceUsage(habit,date){
  return statsController.getReduceUsage(habit,date);
}
function getSreReliabilityMetrics(habit,today){
  return statsController.getSreReliabilityMetrics(habit,today);
}
function renderSreReliabilityOverview(view,habits,today){
  return statsController.renderSreReliabilityOverview(view,habits,today);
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
    const todayKey = formatLocalDate(new Date());
    goalStore.add({
      id:newId(),habitId:habit.id,date:todayKey,kind:'occurrence',
      trigger:String(trigger).slice(0,120),reason:String(reason).slice(0,280),
      source:'app',createdAt:new Date().toISOString()
    });
    haptic(15);
    render();
    let todayCount = 0;
    try {
      todayCount = goalStore.listForHabit(habit.id).filter(
        event => event && event.kind === 'occurrence' && event.date === todayKey
      ).length;
    } catch {
      todayCount = 0;
    }
    showToast(
      todayCount > 1
        ? 'Occurrence recorded ('+todayCount+' today) — use the insight to improve your system'
        : 'Occurrence recorded — use the insight to improve your system'
    );
    return true;
  } catch {
    recordAppDiagnostic('storage-write-failed');
    showToast('Could not save occurrence. Your existing history is unchanged.');
    console.warn('Goal event write failed.');
    return false;
  }
}

/* ---------- calendar ---------- */

/* ---------- habit form ---------- */
let habitFormOpenGeneration=0;
async function openHabitForm(habit){
  const generation=++habitFormOpenGeneration;
  if(!habit) return habitFormController.open(habit);
  const historyLocks=await getHabitFormHistoryLocksAsync(habit.id);
  if(generation!==habitFormOpenGeneration) return false;
  return habitFormController.open(habit,historyLocks);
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


function getHabitFormHistoryLocks(habitId){
  let goalHistoryLocked = false;
  try{
    goalHistoryLocked = goalStore.listForHabit(habitId).length > 0;
  }catch{
    // Unknown goal history must conservatively prevent changing tracked settings.
    goalHistoryLocked = true;
  }

  let trackingHistoryLocked = false;
  try{
    const hasActivityRecords = activityStore.listForHabit(habitId).length > 0;
    const hasLegacyCompletions = HabitStorage.keys().some(key=>{
      if(!key.startsWith(DATA_PREFIX+habitId+':')) return false;
      const mask = parseInt(HabitStorage.getItem(key),36);
      return Number.isFinite(mask) && mask !== 0;
    });
    trackingHistoryLocked = hasActivityRecords || hasLegacyCompletions || goalHistoryLocked;
  }catch{
    // When history cannot be read safely, do not permit a measurement change.
    trackingHistoryLocked = true;
  }
  return {goalHistoryLocked,trackingHistoryLocked};
}

async function getHabitFormHistoryLocksAsync(habitId){
  if(typeof habitId!=='string' || !/^[A-Za-z0-9_-]{1,64}$/.test(habitId)){
    return {goalHistoryLocked:true,trackingHistoryLocked:true};
  }
  try{
    const [goalEvents,activityRecords,legacyHistory]=await Promise.all([
      typeof goalStore.listForHabitAsync==='function'
        ?goalStore.listForHabitAsync(habitId):goalStore.listForHabit(habitId),
      typeof activityStore.listForHabitAsync==='function'
        ?activityStore.listForHabitAsync(habitId):activityStore.listForHabit(habitId),
      typeof HabitStorage.getItemsByPrefixAsync==='function'
        ?HabitStorage.getItemsByPrefixAsync(DATA_PREFIX+habitId+':')
        :new Map(HabitStorage.keys().filter(key=>key.startsWith(DATA_PREFIX+habitId+':')).map(key=>[
          key,HabitStorage.getItem(key)
        ]))
    ]);
    const goalHistoryLocked=goalEvents.length>0;
    const hasLegacyCompletions=Array.from(legacyHistory.values()).some(raw=>{
      const mask=parseInt(raw,36);
      return Number.isFinite(mask) && mask!==0;
    });
    return {
      goalHistoryLocked,
      trackingHistoryLocked:activityRecords.length>0 || hasLegacyCompletions || goalHistoryLocked
    };
  }catch{
    // Unknown history must conservatively prevent changing tracked settings.
    return {goalHistoryLocked:true,trackingHistoryLocked:true};
  }
}

function commitHabitDraft(draft,isEdit){
  const habits = state.habits;
  if(!Array.isArray(habits)) throw new TypeError('Habit state is unavailable');
  const previous = habits.slice();
  const index = isEdit ? habits.findIndex(habit=>habit && habit.id===draft.id) : -1;
  if(isEdit && index < 0) return false;
  try{
    if(isEdit) habits[index] = draft;
    else habits.push(draft);
    saveMeta();
    return true;
  }catch(error){
    habits.splice(0,habits.length,...previous);
    throw error;
  }
}

function updateHabitStatus(habitId,field,value){
  if(!['paused','archived'].includes(field)){
    throw new TypeError('Unsupported habit status field');
  }
  const habit = state.habits.find(item=>item && item.id===habitId);
  if(!habit) return false;
  const previous = habit[field];
  habit[field] = Boolean(value);
  try{
    saveMeta();
    return true;
  }catch(error){
    habit[field] = previous;
    throw error;
  }
}

/* ---------- settings ---------- */
function renderSettings(view){
  return settingsController.renderSettings(view);
}

/* ---------- install prompt ---------- */
/* ---------- install prompt ---------- */
function isStandaloneMode(){
  return pwaInstallController.isStandaloneMode();
}
function installState(){
  return pwaInstallController.getState();
}
async function triggerInstall(){
  const s = installState();
  if (s === 'chromium-ready'){
    const outcome = await pwaInstallController.prompt();
    if (outcome === 'accepted') showToast('Installed 🎉');
    else if (outcome === 'dismissed') showToast('Install dismissed');
    else if (outcome === 'failed') showToast('The install prompt could not be completed');
    render();
  } else if (s === 'ios-guide'){
    openIOSInstallGuide();
  } else if (s === 'installed'){
    showToast('Already installed');
  }
}
function openIOSInstallGuide(){
  return settingsController.openIOSInstallGuide();
}

/* ---------- theme preferences ---------- */
function sanitizeThemeSettings(presetId,customTheme){
  return settingsController.sanitizeThemeSettings(presetId,customTheme);
}
function validateTheme(raw){
  return settingsController.validateTheme(raw);
}
function buildThemeVariables(theme,mode){
  return settingsController.buildThemeVariables(theme,mode);
}
function applyThemeVariables(presetId,mode){
  return settingsController.applyThemeVariables(presetId,mode);
}
function applyThemePreset(presetId){
  return settingsController.applyThemePreset(presetId);
}

/* ---------- habit pack picker ---------- */
/* ---------- habit pack picker ---------- */
function openPackPicker(){
  modalLifecycle.captureFocusRestore();
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Cancel'),
    el('div', { class: 'sheet-title' }, 'Habit packs'),
    el('button', { class: 'sheet-btn primary', type: 'button', onclick: hideModal }, 'Done')));

  const packs = HABIT_PACKS;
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

/* ---------- settings pickers ---------- */
function openThemePicker(){
  return settingsController.openAppearancePicker();
}
function openWeekStartPicker(){
  return settingsController.openWeekStartPicker();
}

function openPrivacy(){
  modalLifecycle.captureFocusRestore();
  const c = document.getElementById('modal-content'); c.innerHTML = '';
  c.appendChild(el('div', { class: 'sheet-header' },
    el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
    el('div', { class: 'sheet-title' }, 'Privacy')));
  c.appendChild(el('div', { style: 'padding:20px;line-height:1.6' },
    el('h3', {}, 'Your habits stay in this browser'),
    el('p', {}, 'Habit Tracker has no user account or app database. No analytics or third-party tracking is used. Habit records are stored in this browser using IndexedDB; if IndexedDB is unavailable, the app may use this site’s localStorage fallback. By default, live browser records are not encrypted at rest. Settings can enable an optional passphrase-protected device vault that encrypts app records before they are persisted and locks after five minutes without activity and immediately when the app is backgrounded or the page is hidden. While the vault is unlocked, data is available to the running app; it does not protect against malicious same-origin scripts, browser extensions or malware. A forgotten vault passphrase cannot be reset; keep a separate encrypted JSON backup. The app does not send your habit records to an app backend.'),
    el('p', {}, 'The app is hosted as a static site on GitHub Pages. Like other websites, the hosting provider may process ordinary request metadata and related security/operational metadata when your browser downloads app pages and files. The service worker also makes same-origin requests to refresh app resources.'),
    el('p', {}, 'JSON exports include your habits, To-Do items, notes, activity, goal history and saved app preferences. They are plaintext unless you choose encryption. New encrypted exports use AES-GCM with PBKDF2-HMAC-SHA-256 (600,000 iterations); older encrypted backups remain supported. Use a strong password of at least 12 characters. We cannot recover it.'),
    el('p', {}, 'Use Settings → Erase all data on this device to remove this app’s local records and automatic restore points. This does not delete files you previously downloaded, shared or copied outside the app; remove those separately. Clearing this site’s browser data also removes local app data.')
  ));
  showModal();
}

/* ---------- backup restore & sample ---------- */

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
  for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++){
    const s = samples[sampleIndex];
    const id = newId();
    const h = {
      ...s, id,
      order: state.habits.length,
      startDate: formatLocalDate(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      customTarget: 4, specificDays: [1,2,3,4,5],
      archived: false, paused: false
    };
    state.habits.push(h);
    // Keep today's sample occurrences pending so the Today carousel remains
    // useful in every time window. Build a deterministic history for repeatable
    // screenshots and demos instead of random completion states.
    for (let i = 1; i < 14; i++){
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      if (!isScheduledOn(h, d) || (i + sampleIndex * 2) % 5 === 0) continue;
      const mask = loadMonth(h.id, d.getFullYear(), d.getMonth());
      saveMonth(h.id, d.getFullYear(), d.getMonth(), setBit(mask, d.getDate() - 1, 1));
      syncActivityCompletion(h, d, true);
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
    check('checkAutoBackup defined', typeof backupController.checkAutoBackup === 'function');
    check('openThemePicker defined', typeof openThemePicker === 'function');
    check('openWeekStartPicker defined', typeof openWeekStartPicker === 'function');
    check('moveHabit defined', typeof moveHabit === 'function');
    check('newId defined', typeof newId === 'function');
    check('migrateAccent defined', typeof migrateAccent === 'function');
    check('applyAccent defined', typeof applyAccent === 'function');
    check('applyThemePreset defined', typeof applyThemePreset === 'function');
    check('applyThemeVariables defined', typeof settingsController.applyThemeVariables === 'function');
    check('validateTheme defined', typeof validateTheme === 'function');
    check('buildThemeVariables defined', typeof settingsController.buildThemeVariables === 'function');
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
    check('snapshot exists', typeof HabitStorage.getItem(AUTOBACKUP_TIME) === 'string' || HabitStorage.getItem(AUTOBACKUP_TIME) === null);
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
      try { computeStreaks({ id:'__test__', type:'daily', startDate:'2025-01-01', paused:false, customTarget:4, specificDays:[] }, todayDate()); } catch { /* This self-test probe must not disturb live application state. */ }
      return JSON.stringify(state.graceUsed) === snapshot;
    })());
  } catch (e) {
    results.push({ name: 'throw during test: ' + e.message, pass: false });
  }
  const overlay = document.createElement('div');
  overlay.className = 'self-test-results';
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.background = 'rgba(0,0,0,0.9)';
  overlay.style.color = '#fff';
  overlay.style.zIndex = '9999';
  overlay.style.padding = '20px';
  overlay.style.overflow = 'auto';
  overlay.style.fontFamily = 'monospace';
  overlay.style.fontSize = '0.875rem';
  overlay.appendChild(document.createTextNode('Self-test results (v' + (HabitTrackerBuild.version) + ')'));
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

/* ---------- init ---------- */
async function init(){
  console.log(`Habit Tracker v${HabitTrackerBuild.version} loaded`);
  await loadMeta();
  if(typeof HabitStorage.getItemAsync==='function'){
    await Promise.all([
      HabitStorage.getItemAsync(FIRST_RUN_COMPLETED_KEY),
      HabitStorage.getItemAsync(AUTOBACKUP_TIME),
      HabitStorage.getItemAsync(BACKUP_FAILED_FLAG)
    ]);
  }
  const firstRunCompleted=typeof HabitStorage.getItemAsync==='function'
    ?await HabitStorage.getItemAsync(FIRST_RUN_COMPLETED_KEY)
    :HabitStorage.getItem(FIRST_RUN_COMPLETED_KEY);
  firstRunPending = state.habits.length === 0 && !firstRunCompleted;
  loadThemeBootstrapSettings();
  await loadStatsPreferences();
  applyTextSize(state.textSize || 'standard');
  applyTheme(state.theme || 'system');
  applyAccent(state.accentColor);
  syncThemeColor();
  void backupController.checkAutoBackup();

  const params = new URLSearchParams(window.location.search);
  const widgetTarget = parseWidgetDeepLink(window.location.search);
  if (widgetTarget && widgetTarget.type === 'task') {
    currentView = 'todo';
    todoControllerState.setMonth(widgetTarget.date.slice(0, 7));
  } else if (widgetTarget) {
    currentView = 'today';
  }
  if (params.get('action') === 'add') setTimeout(() => openHabitForm(null), 300);
  if (params.get('selftest') === '1') setTimeout(runSelfTest, 300);
  if (widgetTarget && window.history && typeof window.history.replaceState === 'function') {
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('widgetItem');
    cleanUrl.searchParams.delete('widgetId');
    cleanUrl.searchParams.delete('widgetDate');
    window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
  }

  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if ((state.theme || 'system') === 'system') applyTheme('system'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  } catch { /* System-colour preference monitoring is optional. */ }

  document.querySelectorAll('#tabs .tab[data-view]').forEach(t => {
    t.onclick = () => {
      currentView = t.dataset.view;
      render();
    };
  });
  const modalDialog = document.getElementById('modal');
  modalDialog.addEventListener('cancel', e => {
    e.preventDefault();
    hideModal();
  });
  modalDialog.querySelector('.modal-backdrop').onclick = hideModal;
  document.addEventListener('keydown', handleModalKeydown);

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { /* Persistent-storage grants are browser-controlled and optional. */ });

  render();
  initializeConnectivityStatus();

  if (widgetTarget) {
    setTimeout(() => {
      if (widgetTarget.type === 'habit') {
        const habit = state.habits.find(item => item && item.id === widgetTarget.id);
        if (!habit) {
          showToast('This habit is no longer available from the widget snapshot.');
          return;
        }
        const opened = habitDetailController.openCalendar(
          widgetTarget.id,
          new Date(widgetTarget.date + 'T12:00:00')
        );
        if (!opened) showToast('This habit could not be opened. Refresh the widget snapshot.');
        return;
      }
      const row = Array.from(document.querySelectorAll('[data-task-id]')).find(item =>
        item.dataset.taskId === widgetTarget.id && item.dataset.dueDate === widgetTarget.date
      );
      if (!row) {
        showToast('This task occurrence is no longer available from the widget snapshot.');
        return;
      }
      if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const action = row.querySelector('.todo-task-toggle, .todo-reminder-complete');
      if (action && typeof action.focus === 'function') action.focus({ preventScroll: true });
    }, 150);
  }

  if ('serviceWorker' in navigator){
    const updateBanner = document.getElementById('update-banner');
    const updateText = document.getElementById('update-text');
    const refreshButton = document.getElementById('btnRefresh');
    let wasControlled = !!navigator.serviceWorker.controller;
    let updateCheckInProgress = false;

    const showUpdateAvailable = () => {
      updateText.textContent = 'A new version is ready. Refresh to update.';
      updateBanner.classList.remove('hidden');
      refreshButton.disabled = false;
    };

    let updateReloadInProgress = false;
    const flushAndReloadForUpdate = async () => {
      if (updateReloadInProgress) return;
      updateReloadInProgress = true;
      refreshButton.disabled = true;
      updateText.textContent = 'Saving changes before updating…';
      updateBanner.classList.remove('hidden');
      try {
        await HabitStorage.flush();
        window.location.reload();
      } catch (_error) {
        updateReloadInProgress = false;
        refreshButton.disabled = false;
        updateText.textContent = 'Changes could not be saved yet. Retry the update after storage is available.';
      }
    };

    // Every new-version-controlled tab flushes its pending IndexedDB writes
    // before reloading, preventing a controller swap from interrupting a save.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (wasControlled) {
        flushAndReloadForUpdate();
        return;
      }
      wasControlled = true;
    });

    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
      const showWaitingWorker = () => {
        if (reg.waiting && wasControlled) showUpdateAvailable();
      };
      const watchInstallingWorker = () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && wasControlled && reg.waiting) {
            showUpdateAvailable();
          }
        });
      };

      reg.addEventListener('updatefound', watchInstallingWorker);
      watchInstallingWorker();
      showWaitingWorker();

      // Revalidate sw.js when the app is opened and when it returns to the
      // foreground, while all app assets remain pinned to the active cache.
      const checkForUpdates = () => {
        if (document.visibilityState !== 'visible' || updateCheckInProgress) return;
        updateCheckInProgress = true;
        reg.update()
          .catch(() => console.warn('Service worker update check failed.'))
          .finally(() => { updateCheckInProgress = false; });
      };

      checkForUpdates();
      document.addEventListener('visibilitychange', checkForUpdates);
      window.addEventListener('pageshow', checkForUpdates);
    }).catch(() => console.warn('Service worker registration failed.'));

    refreshButton.onclick = flushAndReloadForUpdate;
  } else {
    document.getElementById('btnRefresh').onclick = () => window.location.reload();
  }
}
/* HT_TEST_ONLY_START */
// Expose internal logic only when an automated test explicitly opts in.
if (window.__HT_TEST__ === true) {
  window.__HT_TEST_API__ = {
    get storage(){ return HabitStorage; },
    set storage(adapter){ setStorageAdapterForTests(adapter); },
    setStorageAdapterForTests,
    storageFactory:Object.freeze({createIndexedDBStorage}),
    createBackupStore,
    createBackupInspector,
    diagnostics:LocalDiagnostics,
    getState: () => state,
    getCustomListData:()=>CustomListModel.sanitizeData(customListData),
    customListController,
    createEmptyAppState,
    sanitizeStoredTodos,
    sanitizeImportedTodos,
    saveTodos,
    setState: next => {
      state=next;
      _monthCache=new Map();
      activityHistorySnapshotStore.invalidate();
      appActivityHistoryRevision=null;
    },
    resetMonthCache: () => { _monthCache = new Map(); },
    constants: {
      APP_DATA_SCHEMA_VERSION, FIRST_RUN_COMPLETED_KEY, TOAST_DURATION_MS, MAX_IMPORT_ENTRIES, MAX_TODO_ENTRIES, MAX_NOTE_LENGTH, META_KEY, TODO_STORAGE_KEY, CUSTOM_LIST_STORAGE_KEY, DATA_PREFIX, NOTE_PREFIX, ACTIVITY_PREFIX, GOAL_PREFIX, TRACKING_TYPES, TEXT_SIZE_OPTIONS, AUTOBACKUP_1,
      AUTOBACKUP_2, AUTOBACKUP_TIME, BACKUP_FAILED_FLAG,
      COLORS, COLOR_NAMES, HABIT_CATEGORIES, TYPES, SLOT_ORDER, STARTER_TEMPLATES
    },
    encryptData, decryptData,
    backupController,
    habitDetailController,
    applyInlineStyleProperties,
    sanitizeColor, contrastTextColor, contrastSafeColor, colorContrastRatio, sanitizeCategory, migrateAccent, sanitizeName, newId, formatLocalDate, dayKey,
    applyTheme, applyThemePreset, syncThemeColor, applyAccent, applyTextSize, sanitizeTextSize, sanitizeTextSizeMode, supportsSystemTextSize, formatDate, formatDateTime, getWeekdayLabels, refreshAccessibleAccent,
    supportsHaptics, haptic, checkMilestone,
    daysInMonth, getBit, setBit, getWeekStart, getWeekKey,
    loadMeta, loadThemeBootstrapSettings, sanitizeGraceUsed, migrateHabit, saveMeta, monthKey,
    prepareActivityHistorySnapshot,
    getHabitActivityMap,
    getActivityRecordForDate,
    activityHistorySnapshotStore,
    settingsController, isHabitOnVacation,
    loadStatsPreferences, readQuickLogFavorites:habitDetailController.readQuickLogFavorites, sanitizeQuickLogFavorites:habitDetailController.sanitizeQuickLogFavorites, deleteHabitAndHistory, eraseAllAppData,
    noteKey, loadMonth, saveMonth, migrateActivityHistory, syncActivityCompletion, activityStore, goalStore, backupStore, backupInspector, sanitizeTrackingConfig, resolveTheme,
    showToast, showAppAlert, showAppConfirm, showAppPrompt,
    createSampleData, finishFirstRun,
    isScheduledOn, isCompletedOnDate, expectedForMonth, expectedForWeek, completedInMonth,
    countDoneInRange, statusFor, pctFor, computeStreaks,
    sanitizeHabit, sanitizeImport, applyImport, collectExportSnapshot, csvCell, buildCSVContent, icsEscape,
    icsFold, rruleFor, validateTheme, buildThemeVariables, applyThemeVariables,
    computeBestDayOfWeek, computeMostConsistent, computeYearActivity, computeWeekReview, filterTodayHabits:todayController.filterHabits, buildTodayCarouselSlides:todayController.buildCarouselSlides, autoBackup:backupController.createSnapshot,
    computeForgivingWindow, computeForgivingSummary, computeForgivingRecovery, activityCreditForRecord,
    formatTrackingAmount,getTrackingProgress,recordTrackedProgress,openTrackingEntry:habitDetailController.openTrackingEntry,openHabitForm,
    getReduceUsage, getReducePeriodStart, getSreReliabilityMetrics, renderSreReliabilityOverview, logBreakOccurrence, logReduceMeasurement,
    checkAutoBackup:backupController.checkAutoBackup, inspectAutoBackupSlot:backupController.inspectSlot, getBackupHealth:backupController.getBackupHealth, restoreAutoBackupSlot:backupController.restoreSnapshot, restoreAutoBackup:backupController.openRestoreCenter
  };
}
/* HT_TEST_ONLY_END */

function openDeviceDataProtection(){
  modalLifecycle.captureFocusRestore();
  const c=document.getElementById('modal-content');
  c.innerHTML='';
  c.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:hideModal},'Done'),
    el('div',{class:'sheet-title'},'Device data protection')));
  const enabled=HabitStorage.isVaultEnabled;
  c.appendChild(el('p',{class:'habit-meta'},
    enabled
      ? 'Your app-owned browser records are encrypted before they are written to persistent storage. The vault unlocks with your passphrase and automatically locks after five minutes without activity and immediately when the app is backgrounded.'
      : 'Turn on a local encrypted vault for app-owned browser records. A passphrase-derived AES-GCM key encrypts each stored record. You will need the passphrase when the app opens and after automatic locking.'));
  c.appendChild(el('p',{class:'habit-meta'},
    'This protects stored records against offline inspection of the browser database. It does not protect data while the app is unlocked from malicious same-origin scripts, browser extensions, malware or someone using the unlocked device.'));
  c.appendChild(el('p',{class:'habit-meta'},
    'Before enabling, save a separate encrypted JSON backup. Use at least 12 characters; a memorable passphrase made from four or more random words is stronger than a short predictable password. The app does not store or recover this passphrase; if you lose it, the protected local data cannot be unlocked.'));
  const password=el('input',{
    id:'device-vault-passphrase',type:'password',autocomplete:'new-password',
    placeholder:'At least 12 characters (up to 1,024 UTF-8 bytes)',minLength:12,maxLength:1024,required:true
  });
  const confirm=el('input',{
    id:'device-vault-passphrase-confirm',type:'password',autocomplete:'new-password',
    placeholder:'Confirm passphrase',minLength:12,maxLength:1024,required:true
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
    if(new TextEncoder().encode(value).length>1024){
      status.textContent='Passphrases must be 1,024 UTF-8 bytes or fewer.';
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
      if(enabled) await HabitStorage.changeVaultPassphrase(value);
      else await HabitStorage.enableEncryption(value);
      status.textContent='Device data protection saved. Reloading into the protected session…';
      await HabitStorage.flush();
      window.location.reload();
    }catch{
      recordAppDiagnostic('vault-storage-unavailable');
      status.textContent='Device protection could not be enabled. Your saved data was not changed.';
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
      vaultUnlockView.showError('Your protected data is locked. Unlock to continue.');
      try { await HabitStorage.lock({timeoutMs:250}); }
      finally { window.location.reload(); }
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
        await HabitStorage.disableEncryption();
        showToast('Device encryption turned off');
        render();
        hideModal();
      }catch{
        recordAppDiagnostic('vault-storage-unavailable');
        status.textContent='Device protection could not be turned off. Your saved data remains protected.';
        disableButton.disabled=false;
      }
    };
    c.appendChild(lockButton);
    c.appendChild(disableButton);
  }
  showModal('#device-vault-passphrase');
}

let vaultUnlockViewInstance=null;
let vaultUnlockViewPromise=null;
let vaultUnlockEraseHandler=null;
function loadVaultUnlockView(){
  if(!vaultUnlockViewPromise){
    vaultUnlockViewPromise=import('./views/vault-unlock-view.mjs')
      .then(module=>{
        vaultUnlockViewInstance=module.createVaultUnlockView({
          documentRef:document,
          windowRef:window
        });
        if(typeof vaultUnlockEraseHandler==='function'){
          vaultUnlockViewInstance.setEraseHandler(vaultUnlockEraseHandler);
        }
        return vaultUnlockViewInstance;
      })
      .catch(error=>{vaultUnlockViewPromise=null;throw error;});
  }
  return vaultUnlockViewPromise;
}
const vaultUnlockView=Object.freeze({
  requestPassphrase:(...args)=>loadVaultUnlockView().then(view=>view.requestPassphrase(...args)),
  showError:(...args)=>{
    if(vaultUnlockViewInstance) return vaultUnlockViewInstance.showError(...args);
    void loadVaultUnlockView().then(view=>view.showError(...args)).catch(()=>{});
    return true;
  },
  closeUnlockScreen:()=>vaultUnlockViewInstance
    ?vaultUnlockViewInstance.closeUnlockScreen():false,
  setEraseHandler:handler=>{
    vaultUnlockEraseHandler=handler;
    if(vaultUnlockViewInstance) return vaultUnlockViewInstance.setEraseHandler(handler);
    return true;
  }
});
const protectedStorageController=createProtectedStorageController({
  getStorage:()=>HabitStorage,
  view:vaultUnlockView,
  documentRef:document,
  windowRef:window,
  recordDiagnostic:recordAppDiagnostic,
  showToast,
  reloadWindow:()=>window.location.reload(),
  setTimeoutFn:(callback,delay)=>window.setTimeout(callback,delay),
  clearTimeoutFn:handle=>window.clearTimeout(handle),
  now:()=>Date.now()
});
vaultUnlockView.setEraseHandler(()=>protectedStorageController.eraseLockedData());

const applicationStartupController=createApplicationStartupController({
  protectedStorageController,
  documentRef:document,
  initApplication:init,
  todayDate,
  dayKey,
  createBackupSnapshot:backupController.createSnapshot,
  render,
  showStartupError:error=>{
    console.error('Habit Tracker could not initialize persistent storage.');
    const view=document.getElementById('view');
    if(view){
      view.textContent=error && error.message
        ? error.message
        : 'This browser could not open local app storage. Please enable site storage and reload.';
      view.setAttribute('role','alert');
    }
  },
  setIntervalFn:(callback,delay)=>window.setInterval(callback,delay),
  clearIntervalFn:handle=>window.clearInterval(handle)
});

function bootApplication(){
  window.HabitAppReady=applicationStartupController.start();
}
if (document.readyState === 'loading'){
  document.addEventListener('DOMContentLoaded',bootApplication,{once:true});
} else {
  bootApplication();
}
