# Step 9 — Decompose `src/app.js` into feature composition modules

**Status:** Step 9A–9F are complete and merged through PRs [#243](https://github.com/ashutoshchopde/habit-tracker/pull/243)–[#248](https://github.com/ashutoshchopde/habit-tracker/pull/248). PR [#261](https://github.com/ashutoshchopde/habit-tracker/pull/261) subsequently corrected Pages path filters for nested runtime files.  
**Current main commit (28 December 2026):** `ffe71d7b956d327183ea8d50bed577fe44c5a91f`  
**Current `src/app.js` blob:** `d8cbab3741622a77ca367c6aaee8c7aabd3a94fc` (`src/app.js`, 3,709 lines; 144 top-level function declarations; five module-scoped mutable bindings)  
**Execution model:** future work should target a concrete coupling, lifecycle or testability problem; do not continue extraction to chase a line-count target.

## Objective

Keep `src/app.js` as the application composition root, not the place where every feature's rendering, event orchestration, preference flow, or platform lifecycle is implemented.

Step 8 established a readable directory layout. Step 9 addresses the separate responsibility problem: the composition module still coordinates too many feature workflows. Reduce that coupling through explicit, dependency-injected modules while preserving one authoritative owner for persisted state and storage.

This is a behavior-preserving architecture programme. Do not combine it with new feature work, visual redesign, schema changes, backup-format changes, service-worker strategy changes, or a bundler introduction.

## Historical Step 9F pre-merge baseline

Measured directly from `src/app.js` on main after PR #247 and before Step 9F; these values are retained for historical comparison and are not the current main metrics:

| Measure | Baseline |
|---|---:|
| Source lines | 3,540 |
| Top-level function declarations | 150 |
| Module-scoped mutable `let` bindings | 5 |
| Module imports | Native ESM |
| Application bundler | None |

The five pre-9F module-scoped mutable bindings were `state`, `currentView`, `firstRunPending`, `_monthCache`, and `_lastDayKey`. Step 9E merged at PR #247, moving `statsPreferences` to `StatsController`. Step 9F moved `_lastDayKey` and app-level vault/startup orchestration into startup controllers. The Step 9F branch snapshot measured 3,400 lines and 146 top-level function declarations with four module-scoped mutable bindings. Subsequent changes on `main` added the `customListData` binding and other code; the current snapshot is recorded in the header above. Storage remains the sole owner of persistent records, encryption and vault metadata. Do not treat every local `let` or every function declaration as an extraction candidate: nested helpers, local algorithms, and stateful callbacks may be correctly scoped.

### Existing boundaries to preserve

| Responsibility | Existing owner | Rule for Step 9 |
|---|---|---|
| Habit/task domain rules | `src/models/` | Do not duplicate schedule, recurrence, validation, or completion rules in controllers. |
| Browser persistence | `src/stores/` | Stores remain the only persistence adapters; controllers receive narrow read/write contracts. |
| Feature DOM/presentation | `src/views/` | Keep markup and accessible DOM composition in views. |
| To-Do orchestration | `TodoController` | Continue delegating due-task selection, task completion and recurrence transitions to it. |
| Backup workflow | `BackupController` | Keep import/restore safety gates and backup workflow ownership there. |
| Habit detail/tracking/calendar | `HabitDetailController` | Continue delegating completion, measured progress, favourites and calendar interactions. |
| PWA installation | `PwaInstallController` | Do not reintroduce install-prompt state into the composition root. |
| Settings and theme policy | `SettingsModel`, `SettingsView`, and `PwaInstallController` | Keep pure theme normalization/style generation in the model, dialogs in the view, and install-prompt state in the PWA controller. |
| Today transient state | `TodayControllerState` | Reuse the single instance; do not create a second filter/date/carousel state store. |
| Stats transient state | `StatsControllerState` | Reuse the existing instance and preserve user preference persistence. |
| Modal and scroll lifecycle | `src/utils/modal-lifecycle.mjs`, `view-scroll-lifecycle.mjs` | Keep listener/observer ownership and idempotent disposal in the lifecycle modules. |
| Protected local storage | `src/stores/storage.mjs` plus current bootstrap in `src/app.js` | Treat vault lifecycle as a high-risk, separate extraction. Preserve fail-closed behavior. |

### Current responsibility map

This map is an ownership guide, not a requirement to move each function mechanically.

| Area still coordinated by `src/app.js` | Current functions / examples | Initial assessment |
|---|---|---|
| Application state, metadata and persistence migration | `loadMeta`, `saveMeta`, `loadMonth`, `saveMonth`, `migrateActivityHistory`, `syncActivityCompletion` | Keep authoritative state and persistence composition centralized until a data-lifecycle boundary is proven. |
| Habit activity and reliability calculations | `isScheduledOn`, `expectedForMonth`, `expectedForWeek`, `getHabitActivityMap`, `recordTrackedProgress`, forgiving-progress and streak helpers | Audit for reuse of existing models/utilities first; extract only pure, cohesive gaps without duplicating domain rules. |
| Shared UI primitives and feedback | `el`, SVG/icon helpers, contrast helpers, `showToast`, `showAppDialog` and related functions | Separate shared UI infrastructure from feature controllers; avoid changing modal behavior while moving it. |
| Import/export and data erasure | `sanitizeImport`, `applyImport`, `collectExportSnapshot`, erasure helpers, CSV and ICS exports | Backup controller already owns workflow orchestration. Review remaining app-owned data transformations separately. |
| Today page composition and interactions | `todayController.render(view)` delegates to `src/controllers/today-controller.mjs`; habit-row markup lives in `src/views/today-view.mjs`. | Extracted in PR #244; preserve `TodayControllerState`, `TodayModel`, To-Do and Habit Detail delegation. |
| Stats computation and interaction orchestration | Weekly/yearly summary helpers, preference persistence, reliability metrics and `renderStats` | Compare current code with `StatsModel`, `StatsView` and `StatsControllerState` before extracting. |
| Habit form flow | `openHabitForm` delegates to `src/controllers/habit-form-controller.mjs`; panel markup stays in `src/views/habit-form-view.mjs`. | Complete in PR #245; `HabitFormModel` remains the draft/validation owner and app state/stores remain the only persistence owner. |
| Settings and theme flow | Settings wrappers in `src/app.js` delegate to `src/controllers/settings-controller.mjs`; dialogs are rendered by `src/views/settings-view.mjs`. | Under review in PR #246; preserve `SettingsModel` as the pure theme/preference rules owner, pre-paint theme bootstrap and `PwaInstallController`. |
| Settings and theme workflows | Theme validation/import/preset functions, preference pickers and `renderSettings` composition | Extract only orchestration not already owned by SettingsModel, SettingsView or PWA install controller. |
| App startup, vault and first-run lifecycle | `init`, `bootApplication`, vault unlock/auto-lock functions, rollover and onboarding | High-risk boundary; defer until feature boundaries are stable and lifecycle tests exist. |

## Pull-request sequence

### Step 9A — Verified inventory and migration design

**Deliverable:** this document, the refreshed controller inventory and synchronized project checkpoints. Completed in PR #243.

- Record the current main commit, source size, top-level declaration count and module-scoped mutable state.
- Map responsibilities to existing models, stores, views, controllers and lifecycle utilities.
- Identify candidate boundaries and explicit non-goals.
- Establish a sequential PR plan and validation gates.

**Exit criteria:** reviewers can identify what remains in the composition module, which module owns each behavior, and which state/persistence contracts must not be duplicated.

### Step 9B — Extract Today orchestration

**Status: Complete — PR #244.**

**Implemented:** `createTodayController` now owns Today filtering, date navigation, carousel composition, row/action wiring and render orchestration. `src/app.js` delegates the Today tab to the controller; Today row/mini-week DOM remains in `src/views/today-view.mjs`.

- Introduce a dependency-injected `createTodayController` only after the exact responsibilities and dependency contract are documented in the implementation PR.
- Reuse the existing `TodayControllerState` instance.
- Keep markup in `src/views/today-view.mjs`; keep domain rules in `TodayModel`.
- Delegate task selection/reminders to `TodoController` and completion/tracking/calendar actions to `HabitDetailController`.
- Inject habit reads, persistence/commit operations and app-wide notifications rather than copying `state.habits` or stores.
- Make disposal idempotent and prevent retained callbacks from acting after teardown.

**Required tests:** date navigation boundaries; filter state and focus/caret restoration; empty/Anytime/multi-slot layouts; task ordering and overdue carryover; completion/undo delegation; archive expansion; carousel state restoration; persistence failures; multiple controller instances; disposal; keyboard and narrow-screen browser regressions.

**Do not:** move Today DOM markup into the controller, duplicate task recurrence, change historical date semantics, or change how completed tasks remain visible.

### Step 9C — Extract Habit Form orchestration

**Implemented in PR [#245](https://github.com/ashutoshchopde/habit-tracker/pull/245):** `createHabitFormController` now owns the `openHabitForm` workflow after the existing `HabitFormModel` and modular `HabitFormView` panels.

- Separate draft/session orchestration from application composition.
- Keep validation and schedule/tracking domain rules in `HabitFormModel`.
- Keep panel markup in `HabitFormView`.
- Inject draft defaults/ID generation, modal host and focus lifecycle, history reads, commit/status/reorder/delete operations, notifications and rerender dependencies.
- Keep `commitHabitDraft` as a narrow adapter: it updates the authoritative `state.habits` array and rolls the array back if `saveMeta()` fails. No second habit collection or persistence path is introduced.
- Keep tracking-history reads fail-closed: if goal/activity/legacy completion history cannot be read, measurement type/unit remain locked.
- Preserve create/edit parity, immutable measurement type/unit rules after activity exists, and cancellation without partial writes.

**Added tests:** `tests/habit-form-controller.cjs` covers dependency contracts, create/edit draft isolation, history locks, schedule/SLO updates, invalid input focus, save failure without partial commit, pause/archive/reorder/delete delegation, cancellation, duplicate-submit protection, instance isolation and disposal. Existing HabitFormModel coverage and browser smoke tests continue covering schedule/tracking validation and full UI behavior.

**Required CI:** unit/model, security and PWA tests; generated app-shell precache; Chromium, Firefox and WebKit; accessibility and deployment gates.

### Step 9D — Extract Settings and theme orchestration

**Implemented in PR [#246](https://github.com/ashutoshchopde/habit-tracker/pull/246):** `createSettingsController` now owns runtime Settings preference commands, theme preset selection/removal, custom-theme import, accent/text-size/name/appearance/week-start dialogs, preference persistence, and theme-color synchronization.

- Keep theme sanitization/validation and CSS generation in `SettingsModel`.
- Keep main Settings and picker/dialog markup in `SettingsView`.
- Delegate week-start, haptics and Streak Grace writes through controller commands; the view must not call `saveMeta()` or mutate these settings directly.
- Preserve synchronous pre-paint bootstrap ordering in `src/bootstrap/theme.js`; this extraction does not change the bootstrap scripts.
- Keep install-prompt lifecycle in `PwaInstallController`; only the iOS guide presentation is rendered through SettingsView.
- Preserve local-only preference persistence, validated custom-theme import and rollback when persistence fails.

**Added tests:** `tests/settings-controller.cjs` covers dependency contracts, controller-to-view command injection, theme/accent/text-size changes, system theme-color metadata, preset CSS generation, failed-save rollback, picker callbacks, import size/schema validation, and disposal with a pending import. `tests/settings-view.cjs` covers the Settings commands and picker markup/selection semantics. Static ESM/PWA ownership checks are extended in `tests/security.cjs`.

**Required CI:** full unit/security/PWA/quality suite; generated app-shell precache; Chromium, Firefox and WebKit; accessibility and deployment gates.

### Step 9E — Extract Stats orchestration and review shared UI ownership

**Implemented on `refactor/step-9e-stats-controller`:** `createStatsController` now owns Stats rendering orchestration, disclosure/sort preference lifecycle, and transient Stats navigation state. It reuses `StatsControllerState` internally. `StatsModel` and `CalendarHistoryModel` remain responsible for domain calculations; `StatsView` retains the dashboard markup and now renders the SLO/reliability overview. App state, activity/goal stores and persistence remain authoritative.

- `statsPreferences` moved out of `src/app.js` and into the controller; the other app-level mutable bindings remain in the composition root.
- The controller injects the existing habit, activity and goal readers; it does not maintain a second record collection or storage path.
- Reliability overview DOM composition moved to `StatsView`; no generic DOM helper was extracted into a feature controller.
- `loadPreferences`/`savePreferences` preserve the existing local preference key and allow-listed diagnostics on read/write failure.

**Added tests:** `tests/stats-controller.cjs` covers dependency contracts, preference sanitization/load/save/reset, storage failures, render context, year/week aggregation, reduce/reliability calculations, view delegation, isolated state and disposal. `tests/stats-view.cjs`, `tests/stats-controller-state.cjs` and `tests/security.cjs` cover view rendering, state ownership, ESM and PWA precache boundaries.

**Required CI:** full unit/security/PWA/quality suite; generated app-shell precache; Chromium, Firefox and WebKit; axe accessibility, demo-assets and deployment gates.

### Step 9F — Extract startup and protected-storage lifecycle orchestration

**Merged in PR [#248](https://github.com/ashutoshchopde/habit-tracker/pull/248) (merge commit `c4321a091d2a5937806ae62f9e5afccdc18fdf30`):** startup, day rollover and vault bootstrap/auto-lock now have explicit modules. `src/app.js` composes three dependencies and calls `applicationStartupController.start()`; it no longer owns unlock prompting, cross-tab vault listeners, idle/background lock timers or day-rollover timers.

- `src/views/vault-unlock-view.mjs` owns the unlock and two-step locked-vault recovery UI, focus/inert handling, passphrase entry and listener disposal. It clears the input after submission and never records the passphrase.
- `src/controllers/protected-storage-controller.mjs` owns protected-storage status checks, initialization, wrong-passphrase retry, fail-closed unavailable/corrupt-storage behavior, cross-tab vault-state listeners, app-owned locked-data erasure, and five-minute idle/background auto-lock. It flushes before lock/reload, and still reloads when flush fails so the next startup enforces the lock.
- `src/controllers/application-startup-controller.mjs` sequences protected-storage listeners, vault initialization, app initialization and auto-lock startup. It owns day rollover and its interval/listener cleanup.
- `src/stores/storage.mjs` is unchanged: encryption, IndexedDB transactions, vault metadata, and persisted record ownership remain in Storage.
- The Settings screen's opt-in enable/change/disable commands remain in `openDeviceDataProtection()`; this extraction moves only startup, unlock/recovery presentation, lifecycle and day-rollover orchestration.
- The Step 9F merge reduced the app composition module to four module-scoped mutable `let` bindings. The current `main` snapshot has five: canonical habit state, custom-list data, current view, first-run flag and month cache. The rollover key remains private to ApplicationStartupController.

**Added tests:** `tests/startup-controller.cjs` covers view dependencies and one-pending-prompt behavior, two-action recovery, erase failure, disposal, cross-tab state changes, storage errors, unencrypted initialization, fail-closed unavailable storage, incorrect-passphrase retry, non-retryable vault errors, erase diagnostics, failed flush, background lock timing, startup ordering, startup failure and day-rollover disposal.

**Deployment acceptance fix:** `scripts/test-deployed-pwa.cjs` now waits for the active worker's actual `activated` state instead of asserting immediately after `navigator.serviceWorker.ready`; the post-#247 deployment log showed the worker could still be `activating` at that point.

**Required CI:** unit/security/PWA/quality, generated app-shell precache, Chromium/Firefox/WebKit, axe accessibility, `npm run test:storage`, clean-install/update/offline deployed-PWA acceptance, demo-assets and post-merge Pages/security checks.
## Cross-cutting implementation rules

1. **One source of truth:** application state and persisted records have one owner. Controllers may own ephemeral view state only when explicitly documented.
2. **Dependency injection:** no new `window.Habit*` globals or implicit DOM lookups for ordinary feature dependencies. Pass explicit services and callbacks.
3. **Model/view/controller separation:** models own domain rules; stores own persistence; views own markup; controllers own interaction orchestration; `src/app.js` wires them.
4. **Lifecycle safety:** every controller with listeners, timers, observers or retained callbacks exposes idempotent `dispose()`; app teardown calls it exactly once.
5. **Failure semantics:** preserve rollback, cancellation and fail-closed behavior. Do not hide a storage/backup failure to make a flow appear successful.
6. **Privacy:** diagnostics remain local and allow-listed. Never log habit names, task titles, storage keys/values, backups, passphrases, key material or raw exception content.
7. **No architecture theatre:** do not introduce a general dependency-injection framework, event bus, global service locator, bundler or speculative abstraction.
8. **No risky parallel edits:** keep changes to `src/app.js`, its controller modules, and shared tests sequential. Parallel work is allowed only for demonstrably disjoint documentation or test-only changes.
9. **Evidence before merge:** test the generated PWA module graph and offline precache after any import/path change.

## Required validation for every Step 9 PR

- `npm ci`
- `npm run lint`
- `npm test`
- `npm run test:unit-browser` where relevant
- `npm run test:smoke` in Chromium, Firefox and WebKit for UI/controller changes
- `npm run test:storage` for persistence, migration, import/restore or vault changes
- `npm run test:a11y` for UI/accessibility changes
- `npm run build:pwa`
- `npm run test:deployed-pwa` for generated/deployed module graph, clean install, update and offline changes
- Review the complete diff and test logs; do not merge with required checks pending or failing.
- Verify latest main CI and applicable Pages/security checks after merge.

## Definition of done

Step 9 is complete when:

- `src/app.js` is demonstrably an application composition root rather than the owner of feature rendering and workflow orchestration.
- Today, Habit Form, Settings/theme and remaining Stats responsibilities have explicit module contracts and test coverage where extraction is justified.
- Startup/vault responsibilities have clear ownership, or are explicitly retained with documented rationale if extraction would increase risk.
- The four remaining top-level mutable bindings have documented ownership; no duplicate persisted state is introduced.
- Every extracted controller has a validated dependency contract and lifecycle disposal where needed.
- All required CI, browser, accessibility, storage, build and applicable deployed-PWA checks pass.
- Documentation and inventories reflect the actual merged architecture.

Step 9 does not require a specific line-count target. Reduced coupling, clear ownership, testability and preserved behavior are the acceptance criteria.
