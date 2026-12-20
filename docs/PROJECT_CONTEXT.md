# Habit Tracker — Project Context and Continuity Guide

> **Purpose:** This file is the working handover for future development sessions. Read it together with [README.md](../README.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) before changing the project.
>
> **Last reviewed:** 20 December 2026  
> **Latest main checkpoint:** `d37a31c75f6bb858ab067ad3e08b69861dca47a9`

## 1. What we are creating

Habit Tracker is a free, privacy-first, offline-capable habit-tracking Progressive Web App (PWA). It helps people create routines, record completions, build streaks, and understand consistency over time.

The core product promise is:

- Habit records stay in the user's browser and on their device.
- No account, mandatory subscription, cloud sync, analytics, or third-party tracking.
- The app remains usable offline after its app shell and assets have been cached.
- Users can export their data and control recovery themselves.
- The interface should be fast, accessible, responsive, and usable on phones and desktop browsers.
- The browser UI follows iPhone-oriented hierarchy, safe-area, floating-control, responsive-margin, touch-target, text-reflow, contrast, non-colour status, and reduced-motion principles where web-platform capabilities allow.
- Settings includes five manual text-size presets from 100% to 325%, with adaptive reflow at the largest sizes, plus an opt-in **Match System (Apple)** choice when browser feature detection confirms support for the Apple system body font. This is a web-platform integration, not native SwiftUI/UIKit Dynamic Type; validate it on target iOS devices before claiming device-wide behavior.
- The navigation/control layer uses CSS translucency as a Liquid Glass-inspired web treatment; native SwiftUI/UIKit Liquid Glass APIs are unavailable to this PWA.
- Haptics are optional and feature-detected through `navigator.vibrate()`; iOS Safari/WebKit does not expose that API, so visual interaction feedback remains the fallback.
- Calendar, history, schedule, and best-day weekday labels use locale-aware `Intl.DateTimeFormat` helpers while keeping stable local date keys and the user's Sunday/Monday week-start preference. The UI is not fully translated through a string dictionary.

This is a product built to be useful without collecting user data. Treat privacy, local ownership, and data integrity as design requirements, not optional enhancements.

## 2. Product capabilities already implemented

The following capabilities are present in the current product and should be preserved when extending it:

### Habit creation and daily use
- Daily, weekday, weekend, weekly, fortnightly, custom-frequency, and specific-day schedules.
- Time-of-day groups: Morning, Afternoon, Evening, and Any time.
- Categories: Health, Fitness, Learning, Work, Mindfulness, Personal, and Other.
- Starter habit packs, custom icons, colours, and themes. New habits default to a coordinated muted pastel palette; saved colours remain unchanged.
- Per-habit tracking modes: binary completion, quantity targets with a custom unit, and duration targets entered in minutes and stored in seconds.
- Quantity and duration entries accumulate within a day, render partial progress toward a target, and reach completed status when the target is met; existing binary habits remain unchanged.
- Today view with date navigation, a daily progress bar, collapsible search/category filters, swipeable Morning/Afternoon/Evening panels, Anytime availability, pending-task carryover, and seven-day activity dots.
- Streak tracking, milestones, optional grace, and daily notes.

### Progress and reflection
- Monthly and yearly activity heatmaps.
- Stats dashboard with Overview, Habits, and Trends views; searchable and sortable habit performance; collapsible historical analytics.
- Category-level progress and per-habit insights.
- Weekly habit review and annual consistency metrics.
- Rolling 7-day/30-day forgiving progress, proportional partial credit, planned-rest exclusions, and recovery insights.
- One buffered missed opportunity per calendar week for day-based routines with at least five scheduled days; lower-frequency routines use their weekly targets.
- Shareable progress cards.

### Personalization and data portability
- Light, dark, and system appearance plus built-in themes.
- JSON export/import, including optional password-encrypted AES-GCM exports.
- CSV and calendar (.ics) exports for use in other applications.
- Backup Center with two rotating on-device snapshots, validation status, and a pre-restore safety snapshot.
- Local data-health summary covering habits, history, notes, and approximate storage.

## 3. Architecture and technology

The app is intentionally a static, client-side PWA. There is no application server or remote database.

| Area | Implementation |
|---|---|
| App shell | Root `index.html` |
| Browser module entry | Root `app-entry.js` shim loading `src/app.js` |
| Application composition | `src/app.js` |
| Domain models | `src/models/` |
| Persistence and adapters | `src/stores/` |
| Feature presentation | `src/views/` |
| Feature orchestration | `src/controllers/` |
| Shared helpers | `src/utils/` |
| Starter habit catalogue | `src/data/packs.mjs` |
| Pre-paint theme bootstrap | `src/bootstrap/themes.js` then `src/bootstrap/theme.js` (synchronous classic scripts) |
| Stylesheets | `assets/css/` |
| PWA icons | `assets/icons/` |
| Offline capability | Root `sw.js` and Cache Storage |
| Install metadata | Root `manifest.json` |
| Hosting | GitHub Pages |
| Automated tests | Node's test runner and Playwright |

### Important data-safety constraints

The production storage adapter persists namespaced records in IndexedDB. It may fall back to localStorage only when IndexedDB cannot be initialized; theme bootstrap settings also use a small localStorage entry. Names include metadata, legacy completion bitmasks (`ht:d:`), notes (`ht:n:`), versioned monthly activity (`ht:a:`), goal events (`ht:g:`), preferences, and rotating automatic-backup entries. Data is local to the browser profile but is not encrypted at rest by this app. See [Activity Data Model](activity-data-model.md) and [Storage Architecture](storage-architecture.md). Do not casually rename or remove storage keys.

When changing stored data:

1. Preserve existing habit IDs, completion history, notes, preferences, and backups.
2. Keep legacy completion bitmasks until the activity-record cutover is separately verified.
3. Add explicit migration logic for any schema change.
4. Treat imported JSON and custom themes as untrusted input.
5. Reject malformed or unsafe input instead of partially applying it.
6. Keep import/restore atomic: make a safety copy before replacing current data and cancel if that safety copy fails.
7. Add regression tests for old-format migration, invalid imports, backup validation, and recovery paths.
8. Once a habit has activity history, keep its measurement type and unit immutable; allow target changes without rewriting stored measurements.

Binary logging continues to dual-write legacy bitmasks and activity records. Quantitative and duration tracking reuse activity schema v1: values accumulate in the existing daily record, timer values are stored in seconds, and the legacy completion bitmask is mirrored only when the daily target has been reached. The per-habit calendar can mark and undo a planned rest day using the existing `skipped` activity status; quantitative and duration dates instead expose their measured progress and a date-specific logging action. Forgiving analytics are derived locally from activity records and schedules; they award proportional credit for measured partial activity, exclude planned rest days, and report recovery without rewriting history or changing existing streak calculations.

Do not introduce an account, backend database, cloud sync, analytics, or third-party tracking without an explicit product decision that revisits the privacy promise.

## 4. Security, accessibility, and PWA rules

- Keep user-controlled strings out of unsafe HTML insertion. Prefer DOM APIs, `textContent`, and the existing safe element helpers.
- Keep Content Security Policy restrictions and service-worker same-origin boundaries intact.
- Treat imports, custom themes, filenames, and exported CSV values as untrusted data.
- Preserve CSV formula-injection defenses and encrypted-export behavior.
- Keep privacy controls accurate: the app does not upload habit content to an app backend, but the GitHub Pages host may process normal request metadata. JSON export must cover user-created preferences and quick-log favourites; per-habit and full-app erasure must also remove app-managed snapshots. Explain that downloaded/shared export copies are outside local erasure scope.
- New encrypted backups use the current Web Crypto KDF parameters; retain explicitly versioned legacy decryption and never accept arbitrary attacker-selected PBKDF2 work factors.
- Keep the normal CI workflow token read-only and retain pinned GitHub Actions references.
- Preserve keyboard navigation, accessible names, dialog focus trapping/restoration, selected-state announcements, and visible focus.
- The service worker is intended for same-origin GET resources. Do not broaden it to arbitrary origins.
- When cached application assets change, review and increment the service-worker cache version in `sw.js`. Also review the app's `APP_VERSION` and any test fixtures that assert versions. Do not bump versions for documentation-only edits.

## 5. Repository map

| Path | Responsibility |
|---|---|
| `index.html`, `app-entry.js` | Root browser shell and module-entry shim |
| `src/app.js` | Application composition and persistence coordination |
| `src/models/`, `src/stores/` | Domain logic and browser persistence |
| `src/views/`, `src/controllers/` | Presentation and feature orchestration |
| `src/utils/`, `src/data/` | Shared utilities and static catalogue |
| `src/bootstrap/` | Synchronous pre-paint classic theme scripts |
| `assets/css/`, `assets/icons/` | Stylesheets and app icons |
| `sw.js`, `manifest.json` | Offline caching and install metadata |
| `docs/planning/plan.md` | Active engineering plan |
| `tests/`, `scripts/` | Regression suites and build/acceptance tooling |
| `tests/accessibility.cjs` | axe-core WCAG A/AA audit across light/dark UI states |
| `tests/capture-demo.cjs` | Genuine app screenshot capture |
| `tests/build-demo-gif.py` | Product-tour GIF generation |
| `.github/workflows/ci.yaml` | Pull-request and main-branch validation |
| `README.md` | User-facing product overview and setup |
| `CONTRIBUTING.md` | Contributor setup, test process, and conventions |

## 6. How to work on the project step by step

Use this workflow for every meaningful change:

1. **Refresh repository state.** Read the latest `main` commit, inspect open issues and pull requests, and check recent CI results. Do not assume an old branch or PR is still current.
2. **Understand the existing behavior.** Read the relevant code, tests, README instructions, and user issue. Verify current UI labels and data flows before editing documentation.
3. **Choose a narrow scope.** Prefer one user-visible improvement or one cohesive documentation task per PR. Avoid unrelated refactors.
4. **Create a feature branch from current `main`.** Use a descriptive name such as `fix/...`, `feat/...`, `test/...`, or `docs/...`.
5. **Implement with compatibility in mind.** Preserve offline behavior, local data, accessibility, and the zero-runtime-dependency approach. Add migrations if the stored schema must change.
6. **Add or update tests.** Cover the normal path, edge cases, malformed input, failure recovery, and data preservation. UI changes should include keyboard and narrow-screen coverage.
7. **Run validation locally.** Follow the commands below and run the built-in self-test. Review the complete diff for accidental scope expansion or secrets.
8. **Open a pull request.** State the problem, user impact, design, data/privacy implications, and exact checks performed. Link the relevant issue with `Closes #N` only when the PR fully addresses it.
9. **Wait for required checks.** The required stable job is `lint`. Do not merge while required checks are pending or failing. Investigate failures instead of bypassing them.
10. **Review the result after merge.** Confirm the merge commit, main-branch CI, CodeQL, and Pages deployment. Update this continuity file when the project state or next priorities materially change.

## 7. Local development and test commands

Clone and start the app:

```sh
git clone https://github.com/ashutoshchopde/habit-tracker.git
cd habit-tracker
python3 -m http.server 4173
```

Open `http://localhost:4173`. A local HTTP server is required for service-worker/PWA behavior; opening `index.html` using `file://` is not equivalent.

Install the test-only browser and accessibility dependencies and Chromium:

```sh
npm install --no-save --no-audit --no-fund playwright@1.66.0 axe-core@4.14.1
npx playwright install chromium
```

Run the security, unit, and browser smoke suites, followed by the automated accessibility audit:

```sh
node --test tests/security.cjs tests/unit.cjs tests/smoke.cjs
node tests/accessibility.cjs
```

Run the built-in functional self-test with the local server running:

```text
http://localhost:4173/?selftest=1
```

The CI workflow also performs JavaScript syntax checks, ESLint security linting, critical-function checks, Gitleaks history/secret scanning, Chromium unit/smoke/axe checks and WebKit (Safari-engine) smoke tests, CodeQL, and genuine screenshot/demo generation. `axe-core` and Playwright are test-only tools; the app has no runtime dependency installation or bundling step. The automated axe audit does not emulate VoiceOver or TalkBack speech, gestures, rotor, or installed-PWA screen-reader behavior.


## 8. Current verified development checkpoint — 20 December 2026

**Verified main:** `3e18b4f275a4f7b882655255cc57d326b748d248` (PR #242 merge).  
**Application version:** `7.0.0`.  
**Open pull requests:** 0. **Open issues:** #58 and #170.  
**Last merged PR:** #242 — organize remaining root files.

### Verified CI and deployment

The latest main-push runs completed successfully:

- [CI — 50539549596](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50539549596): quality, Chromium, Firefox, WebKit, aggregate lint and demo-assets passed.
- [GitHub Pages — 50539549620](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50539549620): build and deploy passed.
- [Deployed security posture — 50539549586](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50539549586): passed.

These are automated checks. They do not establish physical iOS/Android behavior or native screen-reader acceptance.

### Merged architecture work

- PR #234 — domain models under `src/models/`.
- PR #235 — stores under `src/stores/`.
- PR #237 — views under `src/views/`.
- PR #240 — controllers under `src/controllers/`.
- PR #241 — shared utilities under `src/utils/` and static catalogue under `src/data/`.
- PR #242 — application composition at `src/app.js`, synchronous bootstrap scripts under `src/bootstrap/`, styles under `assets/css/`, icons under `assets/icons/`, and the active plan under `docs/planning/`.

The root intentionally retains browser/PWA/build boundaries, the thin `app-entry.js` module shim, generated `release-version.mjs`, package/tooling files and conventional project documents. The pre-paint theme scripts remain synchronous and retain their order.

### Current next engineering work — Step 9

Step 8 is complete. Step 9 is in progress and addresses the responsibilities still concentrated in `src/app.js`; it is not another file-move exercise.

PR [#243](https://github.com/ashutoshchopde/habit-tracker/pull/243) completed the 9A responsibility inventory. PR [#244](https://github.com/ashutoshchopde/habit-tracker/pull/244) extracted Today orchestration into `src/controllers/today-controller.mjs`, reusing `TodayControllerState`, `TodayModel`, the existing Today views, `TodoController` and `HabitDetailController`.

Main after PR #246 is `d37a31c75f6bb858ab067ad3e08b69861dca47a9`; `src/app.js` measures 3,639 lines, 151 top-level function declarations and six module-scoped mutable bindings. PRs #245 and #246 extracted Habit Form and Settings/theme orchestration into their feature controllers while preserving model, view, app-state, store and PWA lifecycle ownership.

The Step 9E branch `refactor/step-9e-stats-controller` reduces `src/app.js` to 3,537 lines and 151 top-level function declarations. `StatsController` takes ownership of Stats presentation orchestration, preference lifecycle and transient navigation state; `StatsModel`/`CalendarHistoryModel` retain calculation rules, `StatsView` retains dashboard markup and renders the reliability overview, and the existing app state and stores remain the only record/persistence owners. The move of `statsPreferences` leaves five module-scoped mutable `let` bindings in the composition root.

See [Step 9 — Decompose src/app.js](planning/step-9-composition-root.md) for the current responsibility map, sequence and acceptance tests.

### Outstanding acceptance and hygiene

- **Physical-device acceptance:** [issue #170](https://github.com/ashutoshchopde/habit-tracker/issues/170) covers iPhone/Android browser and installed-PWA behavior, layout, offline/update, backup and core workflows.
- **Native screen readers:** [issue #58](https://github.com/ashutoshchopde/habit-tracker/issues/58) covers VoiceOver and TalkBack on actual devices. Keep it linked to the broader #170 acceptance.
- **Remote branches:** 239 branches were visible during the audit. Review branch ancestry and unique commits before deletion. A historical-looking name or closed PR is not sufficient evidence that a branch is disposable.

### Product behavior to preserve

A recurring To-Do has at most one active occurrence. An overdue occurrence retains its original due date and stays visible in Today’s Anytime section until completed. Completion from Today or the planner uses the same `TodoModel.completeTask()` transition. Late completion skips missed slots and schedules one next due date. Future tasks do not appear in Today before their local due date, and To-Do records remain separate from habit history, streaks, reliability metrics and Stats.

## 9. How to resume development

1. Read this file, [README.md](../README.md), [CONTRIBUTING.md](../CONTRIBUTING.md), and the active [engineering plan](planning/plan.md).
2. Refresh the live main SHA, open PRs/issues, required checks and deployment state; this checkpoint is not a substitute for live GitHub state.
3. Follow [Step 9 — Decompose src/app.js](planning/step-9-composition-root.md); Today orchestration is complete in PR #244, and the next boundary is Habit Form orchestration (Step 9C).
4. Inspect current source and tests before editing; reuse existing model/view/store/controller contracts.
5. Create each feature branch from current main, keep the file set bounded, and merge only after required checks pass.
6. Update the current checkpoint and responsibility inventory after each merged extraction.

**Non-negotiable:** preserve user data, backup compatibility, privacy, offline operation, accessibility and fail-closed protected-storage behavior.
