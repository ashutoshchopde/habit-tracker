# Habit Tracker — Project Context and Continuity Guide

> **Purpose:** This file is the working handover for future development sessions. Read it together with [README.md](../README.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) before changing the project.
>
> **Last reviewed:** 18 December 2026  
> **Latest main checkpoint:** `c63161c8349ce5fd550c96aaf82a7c45a3d1a87b`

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
| UI and application logic | HTML, CSS, vanilla JavaScript |
| Main application | `app.js` |
| Activity persistence and legacy migration | `activity-store.js` (schema v1) |
| Forgiving calculations | `forgiving-analytics.js` (pure local calculation engine) |
| Themes | `theme.js`, `themes.js`, `styles.css` |
| Starter habit collections | `packs.js` |
| Persistent habit data | Browser IndexedDB via `storage.js` (with a localStorage compatibility fallback if IndexedDB is unavailable); app-owned keys use the `ht:` namespace |
| Encrypted exports | Web Crypto API (PBKDF2 key derivation + AES-GCM) |
| Offline capability | `sw.js` service worker and Cache Storage |
| Install metadata | `manifest.json` |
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
| `index.html` | Application shell and security policy |
| `app.js` | Habit, stats, settings, storage, backup, and export logic |
| `forgiving-analytics.js` | Pure progress-window and recovery calculations |
| `styles.css` | Layout, responsive UI, and styling |
| `theme.js`, `themes.js` | Early theme setup and theme palettes |
| `packs.js` | Starter habit packs |
| `sw.js` | PWA caching and offline behavior |
| `manifest.json` | Installable PWA metadata |
| `tests/security.cjs` | Security policy and regression checks |
| `tests/unit.cjs` | Unit and functional logic tests |
| `tests/smoke.cjs` | Playwright browser and PWA smoke coverage |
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

## 8. Current development checkpoint — 18 December 2026

**Verified main:** `daf63729a574ea629ec9500ba4274b9289202413` (PR #163 merge).  
**Open pull requests:** 1 — PR #164, To-Do persistence and backup/import integration.  
**Release target:** v7.0.0. **Current package version:** `6.0.0`; release cutover has not happened.  
**Current main `app.js`:** 5,021 lines and 6 top-level mutable `let` bindings, down from 6,244 lines and 26 bindings at the original baseline. Remaining bindings: `state`, `currentView`, `firstRunPending`, `_monthCache`, `_lastDayKey`, and `statsPreferences`.

### Merged progress since the original plan

- PR #142 — baseline inventory of app.js functions and mutable state.
- PR #143 — Today transient state moved to `today-controller-state.js`.
- PR #144 — Stats transient state moved to `stats-controller-state.js`; persisted preferences remain separate.
- PR #145 — browser lifecycle regression coverage and ownership inventory.
- PR #146 — modal focus restoration/viewport lifecycle extracted to `modal-lifecycle.js`.
- PR #148 — view scroll/observer lifecycle extracted to `view-scroll-lifecycle.js`.
- PR #149 — browser smoke coverage for PWA install prompt outcomes.
- PR #150 — lifecycle ownership inventory refreshed.
- PR #151 — duplicate lifecycle documentation proposal closed as superseded.
- PR #152 — PWA install-prompt lifecycle extracted to `pwa-install-controller.js`.
- PR #153 — architecture plan and project continuity guide added/refreshed.
- PR #154 — first-run onboarding presentation extracted to `onboarding-view.js`; persistence/sample data remain app-owned.
- PR #155 — v7 plan and continuity refresh after onboarding.
- PR #156 — shared local date-key formatter extracted to `date-key.js`.
- PR #157 — intermediate plan refresh closed as superseded.
- PR #158 — plan/continuity refresh after date-key extraction.
- PR #159 — archived-section visibility moved into `TodayControllerState`; removed two write-only expansion bindings.
- PR #161 — architecture plan and continuity guide refreshed; Workstream K added for floating Add and To-Do.
- PR #162 — Today Add Habit moved to a reusable floating action with reduced-motion, safe-area, focus and cross-browser coverage.
- PR #163 — pure To-Do recurrence model and isolated month-navigation state added with high-coverage unit tests.

PR #162 CI [50344295680](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50344295680) passed quality, CodeQL, Chromium/Firefox/WebKit smoke, Chromium browser-backed unit tests, IndexedDB/storage, axe and aggregate lint. PR #163 CI [50347502411](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50347502411) passed quality, model coverage (99.35% lines / 83.16% branches / 100% functions), CodeQL, all three browser smoke suites and aggregate lint. Post-merge main CI [50348362185](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50348362185), Pages deployment [50348362222](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50348362222), and deployed security posture [50348362276](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50348362276) all passed.

### Active work — PR #164: To-Do persistence and backup/import

- Adds an additive `todos` field to the existing `ht:meta:v1` record and increments `APP_DATA_SCHEMA_VERSION` from 32 to 33.
- Legacy metadata without `todos` migrates to an empty array; invalid locally stored records are bounded and sanitized.
- Backup imports use a strict task sanitizer: malformed records, duplicate IDs and task collections over the 1,000-record limit are rejected before any write.
- JSON export and automatic backups carry tasks inside metadata. Backup inspection checks task-count completeness before declaring a restore point valid.
- Restore remains on the existing `HabitStorage.applyBatch()` transaction; tasks do not get a separate key or bypass the optional encrypted vault.
- Erase all data clears To-Do metadata along with the rest of the app's stored records.
- Tests cover legacy migration, task round-trip, malformed/oversized imports, failed-import atomicity and erase. The PR is open and awaiting its complete CI gate; do not treat the implementation as merged yet.

The existing confirmed recurrence rule remains in force: a recurring task has at most one active occurrence. If it is overdue and incomplete, that same occurrence retains its due date and remains pending. Completing it is the only event that calculates and creates the next anchored occurrence.

## 9. Recommended next priorities

1. **PR #164 — To-Do persistence and backup/import integration.** Complete schema migration, bounded sanitization, encrypted metadata storage, export/import, backup completeness and erase validation; merge only after all CI gates and post-merge main CI/deployment/security pass.
2. **PR #165 — To-Do page and form modules.** Add the first-class To-Do tab, monthly navigator, pending/overdue sections, Add Task FAB, accessible create/edit sheet, recurrence choices and complete/stop controls.
3. **PR #166 — Today Anytime task reminders.** Surface due/overdue tasks in Today and wire completion to the pure recurrence model; prove next-occurrence gating and date carry-forward across browser engines.
4. **Complete physical-device evidence.** Test iPhone Safari/Home Screen PWA with VoiceOver, Android Chrome/installed PWA with TalkBack, install prompts, service-worker update, offline launch, safe areas and large text.
5. **Finish repository hygiene and v7 release readiness.** Inventory remote refs; delete only proven merged/superseded branches; review auto-delete-head-branch setting; then complete release notes, deployed smoke and the v7.0.0 gate.

### Confirmed recurrence behavior

A recurring To-Do has at most one active occurrence. If a task is due on the 14th and remains incomplete, the same occurrence stays visible on the 15th, 16th and every later day. Completing it is the event that calculates and creates the next scheduled occurrence. No second occurrence is generated while the previous one is pending.

### Release blockers that automation cannot close

- Physical iPhone/Android browser and installed-PWA validation.
- VoiceOver and TalkBack acceptance evidence.
- Privacy/legal review before making legal-compliance or regulatory claims.
- Final deployed-site smoke test for the release candidate.
- Branch hygiene and repository-setting review.

## 10. How to resume in a future session

At the start of a new development session:

1. Open this file, [README.md](../README.md), and [CONTRIBUTING.md](../CONTRIBUTING.md).
2. Inspect the live repository's latest `main` SHA, open PRs, open issues, branch state, and required checks. This file is a checkpoint, not a substitute for live GitHub state.
3. Identify the highest-priority unfinished item from section 9 or the current open issues.
4. Read the relevant implementation and tests before proposing a change.
5. Make one focused branch/PR, run the required validation, and merge only when all required checks pass.
6. Update the checkpoint date, baseline SHA, merged work, open PRs, and next actions before ending the session.

**Non-negotiable:** do not lose user data, do not weaken security/accessibility to ship faster, and do not change the privacy-first/offline-first product promise by accident.
