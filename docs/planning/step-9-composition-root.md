# Step 9 — Decompose `src/app.js` into feature composition modules

**Status:** Step 9A inventory and migration design prepared against the merged PR #242 baseline. Runtime extraction has not started.  
**Baseline main commit:** `3e18b4f275a4f7b882655255cc57d326b748d248`  
**Baseline source blob:** `a3bde8c09051967ac93b720968be8f985ea4edf8` (`src/app.js`)  
**Execution model:** one feature boundary per pull request, sequential merges, full required CI after each change.

## Objective

Keep `src/app.js` as the application composition root, not the place where every feature's rendering, event orchestration, preference flow, or platform lifecycle is implemented.

Step 8 established a readable directory layout. Step 9 addresses the separate responsibility problem: the composition module still coordinates too many feature workflows. Reduce that coupling through explicit, dependency-injected modules while preserving one authoritative owner for persisted state and storage.

This is a behavior-preserving architecture programme. Do not combine it with new feature work, visual redesign, schema changes, backup-format changes, service-worker strategy changes, or a bundler introduction.

## Verified baseline

Measured directly from `src/app.js` on the Step 8 merge baseline:

| Measure | Baseline |
|---|---:|
| Source lines | 4,757 |
| Top-level function declarations | 176 |
| Module-scoped mutable `let` bindings | 6 |
| Module imports | Native ESM |
| Application bundler | None |

The six module-scoped mutable bindings are `state`, `currentView`, `firstRunPending`, `_monthCache`, `_lastDayKey`, and `statsPreferences`. Do not treat every local `let` or every function declaration as an extraction candidate: nested helpers, local algorithms, and stateful callbacks may be correctly scoped.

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
| Today page composition and interactions | `filterTodayHabits`, `rerenderTodayFilters`, `getTodayViewDate`, `buildTodayCarouselSlides`, `renderToday`, `renderHabitRow`, backfill actions | Strong candidate for the first new feature controller. |
| Stats computation and interaction orchestration | Weekly/yearly summary helpers, preference persistence, reliability metrics and `renderStats` | Compare current code with `StatsModel`, `StatsView` and `StatsControllerState` before extracting. |
| Habit form flow | `openHabitForm` and its draft/validation/save orchestration | Strong candidate after Today; model and view already exist. |
| Settings and theme workflows | Theme validation/import/preset functions, preference pickers and `renderSettings` composition | Extract only orchestration not already owned by SettingsModel, SettingsView or PWA install controller. |
| App startup, vault and first-run lifecycle | `init`, `bootApplication`, vault unlock/auto-lock functions, rollover and onboarding | High-risk boundary; defer until feature boundaries are stable and lifecycle tests exist. |

## Pull-request sequence

### Step 9A — Verified inventory and migration design

**Deliverable:** this document, the refreshed controller inventory and synchronized project checkpoints.

- Record the current main commit, source size, top-level declaration count and module-scoped mutable state.
- Map responsibilities to existing models, stores, views, controllers and lifecycle utilities.
- Identify candidate boundaries and explicit non-goals.
- Establish a sequential PR plan and validation gates.

**Exit criteria:** reviewers can identify what remains in the composition module, which module owns each behavior, and which state/persistence contracts must not be duplicated.

### Step 9B — Extract Today orchestration

**Candidate scope:** the Today-specific filtering, date navigation, carousel composition, row/action wiring and render orchestration currently coordinated by `src/app.js`.

- Introduce a dependency-injected `createTodayController` only after the exact responsibilities and dependency contract are documented in the implementation PR.
- Reuse the existing `TodayControllerState` instance.
- Keep markup in `src/views/today-view.mjs`; keep domain rules in `TodayModel`.
- Delegate task selection/reminders to `TodoController` and completion/tracking/calendar actions to `HabitDetailController`.
- Inject habit reads, persistence/commit operations and app-wide notifications rather than copying `state.habits` or stores.
- Make disposal idempotent and prevent retained callbacks from acting after teardown.

**Required tests:** date navigation boundaries; filter state and focus/caret restoration; empty/Anytime/multi-slot layouts; task ordering and overdue carryover; completion/undo delegation; archive expansion; carousel state restoration; persistence failures; multiple controller instances; disposal; keyboard and narrow-screen browser regressions.

**Do not:** move Today DOM markup into the controller, duplicate task recurrence, change historical date semantics, or change how completed tasks remain visible.

### Step 9C — Extract Habit Form orchestration

**Candidate scope:** the `openHabitForm` workflow after the existing HabitFormModel and modular HabitFormView panels.

- Separate draft/session orchestration from application composition.
- Keep validation and schedule/tracking domain rules in `HabitFormModel`.
- Keep panel markup in `HabitFormView`.
- Inject ID generation, current habit lookup, save/commit, modal/focus, notifications and rerender dependencies.
- Preserve create/edit parity, immutable measurement type/unit rules after activity exists, and cancellation without partial writes.

**Required tests:** create/edit flows; all schedule types; tracking configuration; validation errors; draft preservation; cancellation; save failure; focus restoration; duplicate submission; instance isolation and disposal.

### Step 9D — Extract Settings and theme orchestration

**Candidate scope:** theme preset/import/picker flows and settings-specific command orchestration not already owned by SettingsModel, SettingsView or PwaInstallController.

- Keep theme sanitization/validation pure where possible.
- Keep SettingsView responsible for markup.
- Preserve synchronous pre-paint bootstrap ordering in `src/bootstrap/`.
- Keep PWA installation in `PwaInstallController`.
- Preserve current local-only preference persistence and validated custom-theme import behavior.

**Required tests:** built-in/custom theme selection; malformed theme rejection; preference persistence; focus restoration; import cancellation/failure; install-controller contract; first-paint theme regression.

### Step 9E — Review Stats and shared UI ownership

**Candidate scope:** remaining Stats orchestration and any truly shared UI primitives that have stable contracts.

- Compare analytics with `StatsModel` before extracting.
- Keep visual composition in `StatsView`.
- Reuse `StatsControllerState`.
- Avoid moving general DOM helpers into a feature-specific controller.
- Do not extract a helper solely to reduce line count.

**Required tests:** date boundaries, empty state, trend/weekly/yearly calculations, preference persistence, rendering callbacks, contrast and accessibility assertions.

### Step 9F — Isolate startup and protected-storage lifecycle

**Candidate scope:** first-run startup, day rollover and device-vault bootstrap/auto-lock only after the preceding feature extractions settle.

- Keep storage encryption, transactions and vault metadata owned by Storage.
- Preserve fail-closed startup when protected storage is unavailable or unlock fails.
- Keep vault passphrases and sensitive storage metadata out of diagnostics.
- Ensure idle/background auto-lock and reload behavior is deterministic and teardown-safe.

**Required tests:** unlock retry, unavailable storage, erase-and-restore recovery, lock timer cleanup, visibility/page lifecycle, cross-tab state change, failed flush, no unprotected fallback, and persistence preservation.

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
- The six existing top-level mutable bindings have documented ownership; no duplicate persisted state is introduced.
- Every extracted controller has a validated dependency contract and lifecycle disposal where needed.
- All required CI, browser, accessibility, storage, build and applicable deployed-PWA checks pass.
- Documentation and inventories reflect the actual merged architecture.

Step 9 does not require a specific line-count target. Reduced coupling, clear ownership, testability and preserved behavior are the acceptance criteria.
