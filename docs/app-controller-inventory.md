# Application controller and mutable-state inventory

> **Current status after PR #246:** the live application composition module is `src/app.js`; Today, Habit Form and Settings/theme orchestration are owned by their feature controllers. The detailed function/line lists below are historical baselines and must not be treated as current line references. Step 9E Stats orchestration is under review in [PR #247](https://github.com/ashutoshchopde/habit-tracker/pull/247); see [Step 9 — Decompose src/app.js](planning/step-9-composition-root.md) for current metrics and ownership.

**Baseline commit:** `cb99145ffd676c6193cc4b36d4b5e9cc3c43502f`  
**Baseline file:** `app.js` (5157 lines)  
**Inventory method:** top-level function declarations anchored at column zero; top-level `let` bindings anchored at column zero. Line references below are for this baseline commit only.

## Historical post-6C / Step 6D composition snapshot

**Starting commit for Step 6D:** `7dab665710ac8210e642448d41d5be03ec3bf869`  
**Starting app.js size:** 4,698 lines; 175 top-level function declarations.  
**Merged post-6D app.js size:** 4,652 lines; 166 top-level function declarations (46 fewer lines and nine fewer top-level functions).  
**Step 6D merge:** PR [#184](https://github.com/ashutoshchopde/habit-tracker/pull/184), merge commit `b364718ef9925585975c5f03a697ba60d866d39d`.  
**Post-merge verification:** [CI](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50455337625), [deployed security posture](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50455337685) and [GitHub Pages deployment](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50455337686) succeeded.  
**Mutable state ownership:** remains in app.js; Step 6D did not relocate persisted state or create secondary copies.

| Concern | Verified owner after PR 6D | Result |
|---|---|---|
| To-Do workflows | `TodoController` / `TodoModel` / To-Do views | Existing ownership retained; no duplicate task-state copy. |
| Backup workflows | `BackupController` / backup store, inspector and crypto | Runtime composition passes controller methods directly; test API keeps stable names as aliases. |
| Habit detail/calendar/tracking | `HabitDetailController` / model and views | Runtime views and event callbacks receive controller methods directly. |
| Page heading | `renderLargeTitle()` and the in-view `.large-title` heading | Empty compact `#topbar` removed; in-view heading and top safe-area spacing retained. |
| Scroll and navigation lifecycle | `ViewScrollLifecycle`, scroll-edge indicator and tab-bar state | Observer/listener disposal, scroll-edge indicators and tab-bar hide/reveal retained; duplicate compact-title collapse removed. |
| Application bootstrap/state | `app.js` | State, persistence, dependency composition, first-run and app lifecycle retained. |

The detailed function/line inventory below records the original pre-extraction baseline for historical traceability; its line references are not current locations.
## Feature-controller extraction status

### To-Do controller — PR 6A

The To-Do feature orchestration is extracted into `src/controllers/todo-controller.mjs`, exporting `createTodoController` as a named ESM factory. The controller is imported directly by `app.js`; no browser global or entrypoint side-effect import remains.

**Ownership**
- `TodoController` owns planner composition, month navigation callbacks, create/edit form orchestration, completion/reopen/stop transitions, Today due-task selection, Today reminder callbacks and action-focus restoration.
- `TodoModel` remains the sole owner of task validation, recurrence scheduling, completion rules and undo semantics.
- `TodoControllerState` remains the sole owner of the selected planner month.
- `TodoView` and `TodoFormView` remain the owners of planner/form markup. `TodoView.renderTodayReminderRow()` also owns the Today reminder row markup.
- `app.js` continues to own the authoritative `state.todos` array and its existing `saveMeta()` persistence path. It injects read/commit callbacks into the controller; no second task collection is introduced.

**Controller dependencies**
- Task access/commit callbacks, the existing model/state/view/form-view modules, the app element factory, date/format/ID services, modal/focus services, rerender/notification callbacks and a diagnostic callback.
- `dispose()` is idempotent and prevents retained view/form callbacks from invoking app services after teardown.

**Remaining composition in `app.js`**
- Construct the controller and connect it to the shared state and app lifecycle.
- Dispatch the To-Do tab to `todoController.render()`.
- Supply Today carousel integration through `getTodayDueTasks()` and `renderTodayReminderRow()` controller methods.

**Validation**
- `tests/todo-controller.cjs` covers model delegation, planner navigation, create/edit, complete/undo/stop, persistence failures, instance isolation and disposal.
- `tests/todo-view.cjs` covers the Today reminder row contract.
- Existing To-Do model/view/form and browser smoke suites remain in the required merge gate.

### Backup controller — PR 6B

The backup workflow orchestration is extracted into `src/controllers/backup-controller.mjs`, exporting `createBackupController` as a named ESM factory; `src/views/backup-view.mjs` owns export and restore-center markup. The controller is imported directly by `app.js`; no browser global or entrypoint side-effect import remains.

**Ownership**
- `BackupController` owns export/import sheet actions, encrypted password prompts, file reading and validation flow, safety-backup gating, restore confirmation, erase confirmation, automatic-backup scheduling and failure-status feedback.
- `BackupStore` remains the transactional owner of snapshot writes, rotation and last-saved timestamps.
- `BackupInspector` remains the owner of snapshot validation/health inspection and safe restore summaries.
- `BackupCrypto` remains the owner of encryption, decryption, KDF metadata and Base64 conversion.
- `app.js` retains snapshot construction, import sanitization/application, storage transactions, metadata state and actual data erasure. The controller receives narrow callbacks for those operations.
- `BackupView` owns export-sheet and restore-center markup; controller callbacks provide behavior without duplicating view markup.

**Remaining composition in `app.js`**
- Construct the controller with existing stores, crypto APIs, import/export callbacks, storage/file/dialog services and the current app render lifecycle.
- Pass controller methods directly to Settings, Today and test-only integration points; the redundant production pass-through wrappers have been removed in Step 6D.
- Route settings, Today export, day-rollover backup and post-delete backup through the controller.

**Validation**
- `tests/backup-controller.cjs` covers dependency contracts, auto-backup scheduling, export/import/restore safety gates, erasure confirmation, failure notices, instance isolation and disposal.
- `tests/backup-view.cjs` covers export/restore markup and callback wiring.
- Existing browser backup/import/restore quota, crypto, inspector, store, privacy and storage tests remain in the required merge gate.

### Habit detail controller — PR 6C

The habit detail interaction boundary is extracted into `src/controllers/habit-detail-controller.mjs`, exporting `createHabitDetailController` as a named ESM factory imported directly by `app.js`; `src/views/habit-detail-view.mjs` owns measured-progress and quick-backfill sheet markup. No browser global or entrypoint side-effect import remains.

**Ownership**
- `HabitDetailController` owns measured-progress form orchestration, saved quick-log favourites, completion-toggle orchestration, quick-backfill interactions and calendar-view composition. Its `createHabitDetailController` factory is a named ESM export with no legacy global.
- `TodayModel.planCompletionToggle()` remains the sole planner for binary completion changes; the controller commits through the existing month/activity persistence callbacks and retains milestone, haptic, full-render and all-done celebration behavior.
- `HabitDetailView` owns tracking-entry and quick-backfill DOM markup. Existing `CalendarView` remains the owner of the calendar/detail sheet presentation.
- The controller receives the current habit collection through a read callback and does not own a second copy of habit state.
- `app.js` remains responsible for dependency composition, persisted habit state, activity-store integration, tracked-progress recording and app-wide notifications/rendering. Step 6D removes the remaining pass-through wrappers and supplies controller methods directly to render/event callbacks.

**Kept separate**
- The canvas-based streak-share composition remains in `app.js` for now; it is a standalone share-card experience rather than part of calendar/tracking orchestration.
- `CalendarHistoryModel`, `CalendarView`, `TodayModel`, `HabitFormModel` and `HabitFormView` retain their current domain/presentation boundaries.

**Validation**
- `tests/habit-detail-controller.cjs` covers dependency validation, calendar delegation, completion planning/committing, tracking-flow validation, favorite preference limits/persistence failures, quick-backfill transitions and disposal.
- `tests/habit-detail-view.cjs` covers measured-progress and backfill markup/callback contracts.
- Existing browser smoke coverage continues to exercise habit calendar, tracked progress, custom favourites, quick presets, completion, focus and persistence.

## Historical executive inventory

- **193 top-level function declarations** are present in `app.js`. This count excludes arrow functions, function expressions, class methods and nested functions.
- **26 top-level mutable `let` bindings** are present. `state` is the primary domain-state object; the remaining 25 are controller, preference, cache or lifecycle state.
- The file is a mixed composition root: domain/persistence operations, UI controllers, DOM/accessibility primitives, rendering orchestration, PWA lifecycle and protected-storage setup coexist in one script.
- Existing model/view modules provide established boundaries. New extractions should respect them rather than create a second copy of model rules or persistence responsibilities.

## Top-level function inventory

### State, persistence and bootstrap (39)

- `createEmptyAppState` — L54
- `sanitizeColor` — L133
- `migrateAccent` — L134
- `sanitizeTextSize` — L137
- `textSizeOption` — L140
- `sanitizeTextSizeMode` — L143
- `supportsSystemTextSize` — L146
- `sanitizeName` — L151
- `newId` — L155
- `formatLocalDate` — L160
- `formatDate` — L164
- `formatDateTime` — L185
- `getWeekdayLabels` — L188
- `todayDate` — L197
- `dayKey` — L198
- `getWeekStart` — L203
- `getWeekKey` — L210
- `currentTimeSlot` — L211
- `loadMeta` — L219
- `sanitizeGraceUsed` — L243
- `sanitizeCategory` — L247
- `sanitizeTrackingConfig` — L248
- `migrateHabit` — L257
- `saveThemeBootstrapSettings` — L298
- `loadThemeBootstrapSettings` — L302
- `saveMeta` — L322
- `monthKey` — L333
- `noteKey` — L334
- `loadMonth` — L335
- `saveMonth` — L344
- `migrateActivityHistory` — L349
- `syncActivityCompletion` — L364
- `resolveTheme` — L387
- `applyTextSize` — L392
- `refreshAccessibleAccent` — L401
- `themeSurfaceColor` — L416
- `syncThemeColor` — L425
- `applyTheme` — L445
- `applyAccent` — L453

### Scheduling, activity and reliability domain (21)

- `isScheduledOn` — L460
- `expectedForMonth` — L469
- `expectedForWeek` — L493
- `completedInMonth` — L513
- `countDoneInRange` — L530
- `statusFor` — L546
- `pctFor` — L553
- `getHabitActivityMap` — L555
- `getActivityRecordForDate` — L562
- `isRestDay` — L566
- `activityCreditForRecord` — L570
- `isTrackedActivityComplete` — L585
- `formatTrackingAmount` — L594
- `getTrackingProgress` — L601
- `recordTrackedProgress` — L621
- `getForgivingActivity` — L693
- `computeForgivingWindow` — L704
- `computeForgivingRecovery` — L772
- `computeForgivingSummary` — L832
- `formatForgivingUnits` — L851
- `computeStreaks` — L858

### DOM, accessibility, modal and shared UI infrastructure (27)

- `svgNode` — L934
- `relativeLuminance` — L939
- `colorContrastRatio` — L948
- `contrastTextColor` — L954
- `contrastSafeColor` — L961
- `currentThemeSurfaceColors` — L996
- `icon` — L1005
- `checkmarkSvg` — L1040
- `installShareSvg` — L1045
- `el` — L1054
- `getModalFocusable` — L1068
- `startModalViewportTracking` — L1076
- `showModal` — L1112
- `hideModal` — L1138
- `showAppDialog` — L1148
- `showAppAlert` — L1251
- `showAppConfirm` — L1254
- `showAppPrompt` — L1257
- `handleModalKeydown` — L1260
- `showToast` — L1287
- `nativeHapticsHandler` — L1331
- `supportsHaptics` — L1337
- `haptic` — L1341
- `avatarInitial` — L1356
- `makeAvatar` — L1360
- `downloadBlob` — L1369
- `fireConfetti` — L1381

### Backup, import/export and data lifecycle (25)

- `checkMilestone` — L1415
- `autoBackup` — L1424
- `checkAutoBackup` — L1427
- `sanitizeHabit` — L1432
- `sanitizeImport` — L1460
- `applyImport` — L1564
- `collectExportSnapshot` — L1609
- `listLegacyLocalAppKeys` — L1641
- `removeLegacyLocalAppKeys` — L1653
- `deleteHabitAndHistory` — L1666
- `eraseAllAppData` — L1721
- `eraseAllDataOnThisDevice` — L1759
- `exportFilename` — L1776
- `markBackupSaved` — L1779
- `saveExportFile` — L1784
- `shareExportFile` — L1791
- `openExportSheet` — L1807
- `importData` — L1872
- `csvCell` — L1917
- `buildCSVContent` — L1924
- `exportCSV` — L1978
- `icsEscape` — L1985
- `icsFold` — L1988
- `rruleFor` — L1998
- `exportICS` — L2024

### Streak detail, scroll/navigation and first-run rendering (8)

- `openStreakCardModal` — L2054
- `updateScrollEdgeIndicators` — L2217
- `renderLargeTitle` — L2225
- `focusViewHeading` — L2308
- `finishFirstRun` — L2313
- `createSampleData` — L2320
- `renderFirstRun` — L2373
- `render` — L2414

### Today controller and presentation orchestration (14)

- `filterTodayHabits` — L2448
- `rerenderTodayFilters` — L2452
- `getTodayViewDate` — L2463
- `isCompletedOnDate` — L2467
- `buildTodayCarouselSlides` — L2478
- `renderTodayHeader` — L2487
- `renderTodayProgress` — L2520
- `renderMiniWeekDots` — L2534
- `renderToday` — L2604
- `renderHabitRow` — L2728
- `makeBackfillBtn` — L2859
- `syncBackfillBtn` — L2865
- `toggleDay` — L2884
- `openQuickBackfill` — L2914

### Stats, weekly review and reliability presentation (13)

- `computeBestDayOfWeek` — L2974
- `computeMostConsistent` — L2984
- `computeYearActivity` — L2990
- `computeWeekReview` — L3002
- `loadStatsPreferences` — L3013
- `saveStatsPreferences` — L3022
- `renderStats` — L3027
- `logReduceMeasurement` — L3078
- `getReducePeriodStart` — L3107
- `getReduceUsage` — L3110
- `getSreReliabilityMetrics` — L3116
- `renderSreReliabilityOverview` — L3132
- `logBreakOccurrence` — L3182

### Calendar and quick-log controller (9)

- `openCalendar` — L3208
- `readQuickLogFavorites` — L3251
- `quickLogFavoriteScopeKey` — L3260
- `sanitizeQuickLogFavorites` — L3264
- `getQuickLogFavorites` — L3286
- `persistQuickLogFavorites` — L3294
- `addQuickLogFavorite` — L3300
- `removeQuickLogFavorite` — L3316
- `openTrackingEntry` — L3329

### Habit form orchestration (1)

- `openHabitForm` — L3504

### Settings, install, theme and backup recovery (27)

- `moveHabit` — L4035
- `openTextSizePicker` — L4046
- `renderSettings` — L4116
- `isStandaloneMode` — L4150
- `isIOS` — L4154
- `installState` — L4159
- `triggerInstall` — L4165
- `openIOSInstallGuide` — L4179
- `sanitizeThemeSettings` — L4200
- `validateTheme` — L4205
- `buildThemeStyle` — L4208
- `injectThemeStyle` — L4215
- `applyThemePreset` — L4231
- `openThemePresetPicker` — L4245
- `importThemeJSON` — L4314
- `openPackPicker` — L4346
- `openNameForm` — L4411
- `openThemePicker` — L4428
- `openWeekStartPicker` — L4463
- `openAccentPicker` — L4491
- `openPrivacy` — L4549
- `inspectAutoBackupSlot` — L4566
- `getBackupHealth` — L4569
- `formatBackupSize` — L4572
- `restoreAutoBackupSlot` — L4575
- `restoreAutoBackup` — L4594
- `loadSampleData` — L4640

### Self-test, application startup and protected storage (9)

- `runSelfTest` — L4679
- `checkDayRollover` — L4752
- `init` — L4764
- `setupVaultUnlockRecovery` — L4889
- `requestVaultPassphrase` — L4928
- `initializeProtectedStorage` — L4957
- `setupVaultAutoLock` — L4991
- `openDeviceDataProtection` — L5037
- `bootApplication` — L5126

## Mutable module-level state inventory

The following groups enumerate all 26 top-level mutable bindings in `app.js` at the baseline commit. The `state` object is intentionally distinguished from transient UI state.

| Binding(s) | Responsibility | Primary owner / boundary | Extraction guidance |
|---|---|---|---|
| `state` | Main persisted domain state (habits, profile and settings metadata) | Persistence / domain | High coupling; do not relocate as UI state. |
| `currentView`, `firstRunPending` | Navigation and onboarding lifecycle | Application shell | Keep transitions at controller boundary. |
| `showArchived`, `_moreExpanded`, `_doneExpanded` | Today presentation expansion state | Today controller | Candidate for later consolidation with Today state. |
| `todaySearchQuery`, `todayCategoryFilter`, `todayDateOffset`, `todayFiltersOpen`, `todayCarouselSlotKey` | Today-only query, filter, date navigation and carousel selection | Today controller | First safe state slice selected for extraction. |
| `heatmapState`, `yearHeatmapOffset`, `weekReviewOffset`, `statsTab`, `statsPreferences` | Stats/heatmap selection and user preferences | Stats controller / SettingsModel | Keep persisted preferences distinct from ephemeral navigation. |
| `_monthCache`, `_lastDayKey` | Derived month data cache and local-day rollover marker | Domain/cache lifecycle | Cache invalidation must remain coupled to mutations. |
| `_focusRestore` | Focus restoration target across dialogs/sheets | Accessibility / modal controller | Must preserve DOM element identity and focus order. |
| `_modalViewportCleanup` | Modal viewport listener cleanup callback | Modal lifecycle | Cleanup must run exactly once on close/teardown. |
| `_titleObserver`, `_scrollEdgeObserver`, `_titleScrollRoot`, `_titleScrollHandler`, `_titleScrollIntentCleanup` | Large-title and scroll-edge observer/listener lifecycle | Navigation / scroll infrastructure | Observer disconnect and listener cleanup are lifecycle-sensitive. |
| `deferredInstallPrompt` | Captured PWA install prompt event | PWA install controller | Event is one-shot; keep consumption/reset semantics. |

**Binding reconciliation:** the grouped table accounts for all 26 bindings. Current baseline declaration locations:

- L64: `let state = createEmptyAppState();`
- L88: `let currentView = 'today';`
- L89: `let firstRunPending = false;`
- L90: `let showArchived = false;`
- L91: `let heatmapState = { y: 0, m: 0 };`
- L92: `let yearHeatmapOffset = 0;`
- L93: `let weekReviewOffset = 0;`
- L94: `let _monthCache = new Map();`
- L95: `let _lastDayKey = '';`
- L96: `let _focusRestore = null;`
- L97: `let _modalViewportCleanup = null;`
- L98: `let _moreExpanded = false;`
- L99: `let _doneExpanded = false;`
- L100: `let todaySearchQuery = '';`
- L101: `let todayCategoryFilter = 'all';`
- L102: `let todayDateOffset = 0;`
- L103: `let todayFiltersOpen = false;`
- L104: `let todayCarouselSlotKey = null;`
- L105: `let _titleObserver = null;`
- L106: `let _scrollEdgeObserver = null;`
- L107: `let _titleScrollRoot = null;`
- L108: `let _titleScrollHandler = null;`
- L109: `let _titleScrollIntentCleanup = null;`
- L110: `let statsTab = 'overview';`
- L111: `let statsPreferences = {`
- L116: `let deferredInstallPrompt = null;`

## Controller and module boundary map

| Concern | Current in-repo boundary | Remaining `app.js` responsibility |
|---|---|---|
| Habit form state and save preparation | `habit-form-model.js` | Invoke the form, connect controls, route save/cancel and refresh UI. |
| Habit form presentation | `habit-form-view.js` | Supply explicit render context and own state transitions/events. |
| Today derived calculations | `today-model.js` | Coordinate current date, filters, state and view lifecycle. |
| Today presentation | `today-view.js` | Supply computed rows/progress and handle user intent callbacks. |
| Calendar history model | `calendar-history-model.js` | Open the calendar and connect operations to stores. |
| Calendar presentation | `calendar-view.js` | Supply validated habit/history context and handle callbacks. |
| Stats model / settings model | `stats-model.js`, `settings-model.js` | Coordinate selected tab, filters and preference persistence. |
| Settings / Stats presentation | `settings-view.js`, `stats-view.js` | Inject commands and refresh after actions. |
| Storage and domain stores | `storage.mjs`, `activity-store.js`, `goal-store.js`, `backup-store.mjs`, `backup-inspector.mjs` | Compose stores and coordinate transaction outcomes. |
| PWA / protected storage | Service worker and vault/storage modules | Coordinate lifecycle and user-facing recovery; do not duplicate security logic. |

## Dependency and ownership observations

1. **Composition root and domain state:** `app.js` creates `state` and the activity, goal, backup and inspector services near the top of the file. This is a legitimate application-composition responsibility, but it should not become a dumping ground for view-local transient state.
2. **Controller state is currently implicit:** Today filters/date/carousel state, Stats tab/offsets, navigation, focus restoration and scroll observers are file-scoped mutable bindings. This makes ownership and reset semantics harder to discover than the view/module APIs.
3. **Persistence boundaries already exist:** `saveMeta`, `loadMonth`, imports, backups and stores must continue to route through current validation/transaction boundaries. View extraction must not move or bypass them.
4. **Accessibility lifecycle is stateful:** focus restoration, modal viewport tracking, observer disconnects and scroll listener cleanup require deterministic setup/teardown. Avoid moving these as passive utility functions without lifecycle tests.
5. **Cross-cutting dependencies remain:** date/time formatting, scheduling and habit calculations are called by multiple controllers. Extract them only after their dependency inputs and contracts are explicit.

## Recommended sequencing

1. **Inventory and ownership baseline (this document):** identify function clusters and mutable-state ownership before moving code.
2. **Today controller state boundary:** encapsulate the five Today-only transient bindings (`todaySearchQuery`, `todayCategoryFilter`, `todayDateOffset`, `todayFiltersOpen`, `todayCarouselSlotKey`) behind a small tested module. Keep rendering, schedule calculations, data state and persistence in their existing owners.
3. **Stats UI state boundary:** separately assess the view-local tab/period/heatmap state. Do not include persisted `statsPreferences` in an ephemeral state module.
4. **Lifecycle state:** evaluate focus restoration and scroll/modal observer state separately, with setup/teardown and focus regressions before extraction.
5. **Controller composition:** only after smaller state seams are stable, define explicit controller dependency objects. Avoid a broad `appContext` bag that merely re-exports every global.

## Change acceptance criteria

For each follow-on extraction:

- Tests first; include contract tests for default values, state transitions and reset/cleanup behavior.
- Keep each PR to one state owner or one controller seam.
- Do not change storage schemas, import/export formats, scheduling behavior, accessibility names, or user-visible behavior as incidental refactoring.
- Keep changed-file sets disjoint for parallel PRs. Merge one PR, then rebase/retarget the other onto the new `main` and re-check the exact diff before merging.
- Require full CI, Chromium/Firefox/WebKit smoke, IndexedDB/storage and axe checks where applicable; verify post-merge CI and deployments.

## Non-goals

- No wholesale rewrite of `app.js`.
- No migration or schema changes as part of controller cleanup.
- No promise of GDPR or Canadian legal certification from engineering tests; compliance mappings remain engineering controls, not legal advice or certification.
## Native ESM composition and deployed acceptance

- **Step 7E:** PR [#226](https://github.com/ashutoshchopde/habit-tracker/pull/226) merged at `8479b7c`. `app.js` owns explicit imports for storage, backup crypto/store/inspector, diagnostics and release metadata. The remaining support-module `window.Habit*` compatibility facades are removed.
- **Test API:** automated tests opt in through `window.__HT_TEST__` and use the gated `window.__HT_TEST_API__`. Tests select the localStorage adapter by default and explicitly request IndexedDB when validating the production persistence path.
- **Step 7F:** PR [#228](https://github.com/ashutoshchopde/habit-tracker/pull/228) adds `scripts/test-deployed-pwa.cjs` and runs it against the generated `_site` artifact in PR CI and the deployed Pages URL after deployment. It verifies a fresh install, the complete transitive ESM precache graph, persistence across reload, Service Worker update behavior, offline reload and absence of production test APIs or legacy support globals.

## Step 7F deployed PWA acceptance — publishing-source prerequisite

- **PR #228** merged at `06efe13`: adds `scripts/test-deployed-pwa.cjs`, generated-artifact CI acceptance and a post-deploy Pages acceptance step.
- **PR #229** merged at `303e14b`: resolves expected cache paths against the active Service Worker registration scope and emits cache diagnostics.
- **Verified locally in CI:** clean install, complete transitive ESM precache, persisted data across reload, Service Worker update activation, offline reload, Chromium/Firefox/WebKit, IndexedDB/storage and axe all pass.
- **Live deployment finding:** the repository's automatic `pages build and deployment` Jekyll publisher is still enabled alongside `.github/workflows/pages.yml`. It publishes the raw repository tree and overwrites the custom generated `_site` artifact; the live worker then exposes `CACHE = 'habit-tracker-source'` and `ASSETS = []`, leaving the deployed app without the generated module precache.
- **Required one-time repository setting:** Settings → Pages → Build and deployment → Source → **GitHub Actions**. This stops branch-based publishing so the custom PWA build is the sole publisher. After switching, rerun `Deploy Habit Tracker to GitHub Pages`; require the post-deploy `test:deployed-pwa` gate to pass before marking Step 7F complete.


## Module layout after Step 8E and 8F

The historical function and mutable-state line inventory above refers to its explicitly identified baseline commit. The current module organization is:

- `src/models/`: domain models for Calendar History, Habit Form, Settings, Stats, Today and To-Do.
- `src/stores/`: Activity, Backup, Goal, Storage and To-Do persistence modules.
- `src/views/`: all feature views and form/presentation modules.
- `src/controllers/`: Application Startup, Backup, Habit Detail, Habit Form, Protected Storage, PWA Install, Settings, Stats, Today and To-Do controllers plus controller-state modules.
- `src/views/`: includes the new `vault-unlock-view.mjs` for unlock and recovery presentation.
- `src/utils/`: `backup-crypto.mjs`, `backup-inspector.mjs`, `date-key.mjs`, `forgiving-analytics.mjs`, `local-diagnostics.mjs`, `modal-lifecycle.mjs` and `view-scroll-lifecycle.mjs`.
- `src/data/`: `packs.mjs`, the static starter habit-pack catalogue.

The root remains the browser/build boundary: `index.html`, the small `app-entry.js` module shim, `sw.js`, `manifest.json`, generated `release-version.mjs`, package/tooling configuration, and conventional repository guidance. Application composition is in `src/app.js`; pre-paint classic scripts are in `src/bootstrap/`; CSS is in `assets/css/`; icons are in `assets/icons/`; and the active plan is `docs/planning/plan.md`. The moves do not change runtime behavior, persisted records, backup formats, or pre-paint theme ordering. See the [README project structure](../README.md#project-structure) and the [engineering plan](planning/plan.md) for the directory contract and migration evidence.


## Current Step 9 handoff — 20 December 2026

Step 8A–8F is complete through PR #242. Step 9A–9E are complete through PRs #243–#247. Step 9F startup and protected-storage lifecycle is being validated on `refactor/step-9f-bootstrap-storage-lifecycle`.

Main after PR #247 is `8959fc1d117aa0ddcda4e68fb3fa540f3cdb0a20`; its `src/app.js` measures 3,540 lines, 150 top-level function declarations and five module-scoped mutable bindings. The Step 9F branch reduces the composition module to 3,400 lines and 146 top-level function declarations; the day-rollover key and vault/startup workflow are no longer app-level state/logic, leaving four mutable bindings.

`ApplicationStartupController` sequences vault setup and application init, and owns day rollover. `ProtectedStorageController` owns vault status, fail-closed initialization/retry, cross-tab vault listeners, erase recovery action and auto-lock lifecycle. `VaultUnlockView` owns unlock/recovery markup interaction, input clearing and focus/inert lifecycle. `Storage` remains unchanged and solely owns encryption, transactions, vault metadata and persisted records.

The Step 9F branch also fixes the deployed-PWA acceptance race by waiting for the worker to reach `activated`. The post-#247 Pages run had failed because the test asserted while the worker was still `activating`; quality, browser matrix, CodeQL and deployed security had passed.

Use [step-9-composition-root.md](planning/step-9-composition-root.md) for the current responsibility map, test gates and remaining handoff.
