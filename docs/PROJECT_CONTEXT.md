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

## 8. Current development checkpoint — 19 December 2026

**Verified main:** `a10a196d5549b0f0bce6277425ff76ccdfc1180c` (PR #165 merge).  
**Current work branch:** `feat/todo-today-anytime-reminders` (PR #166 implementation in progress; not yet opened).  
**Last merged PR:** #165 — first-class To-Do planner and task form.  
**Release target:** v7.0.0. **Current package version:** `6.0.0`; release cutover has not happened.  
**Main `app.js` at the verified checkpoint:** 5,143 lines and 6 top-level mutable `let` bindings, down from 6,244 lines and 26 bindings at the original baseline. Remaining bindings: `state`, `currentView`, `firstRunPending`, `_monthCache`, `_lastDayKey`, and `statsPreferences`.

### Merged progress since the original plan

- PR #162 — Today Add Habit moved to a reusable floating action.
- PR #163 — pure To-Do recurrence domain model and isolated month-navigation state.
- PR #164 — bounded To-Do persistence in app metadata, strict backup import/export, encrypted-storage compatibility, restore completeness and erase handling.
- PR #165 — first-class To-Do tab, month planner, overdue carryovers, Add Task floating action, accessible create/edit form, and complete/stop controls.

### Verified post-merge validation for PR #165

The PR #165 checks passed on its head before merge. Post-merge main CI [50362840345](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50362840345) passed quality, Chromium (including browser-backed unit tests, IndexedDB/storage and axe), Firefox, WebKit and aggregate lint. GitHub Pages deployment [50362840439](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50362840439) and deployed security posture [50362840250](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50362840250) also passed on merge commit `a10a196d5549b0f0bce6277425ff76ccdfc1180c`.

The optional `demo-assets` job failed because `tests/capture-demo.cjs` still expects a sample habit named `Exercise`, while the current sample-data fixture creates `Morning walk`, `Read 10 pages` and `Stretch`. The job has `continue-on-error: true`; it does not affect the required CI result or deployment. Track this as a separate demo-fixture maintenance task rather than mixing it into feature work.

### Active work — PR #166: Today Anytime task reminders

The implementation is underway on `feat/todo-today-anytime-reminders`, based on the verified main SHA above.

- Adds an accessible Today `Anytime` section for active tasks due today or overdue.
- Keeps future tasks in the To-Do planner until their due date.
- Preserves an overdue task's original due date until the active occurrence is completed.
- Hides current-day task reminders while the user browses a historical Today date.
- Routes completion from both Today and the To-Do planner through the same `TodoModel.completeTask()` transition and existing metadata persistence path.
- Keeps To-Do items outside habit completion history, streaks, SLOs, and Stats aggregation.
- Adds unit, accessibility, and cross-browser smoke coverage for overdue recurring completion, one-time completion, future-task exclusion, historical-day navigation, and reload persistence.

The PR has not yet been opened. Do not merge until targeted tests, full CI, Chromium/Firefox/WebKit smoke, storage, axe and aggregate lint pass. After merge, verify main CI, Pages deployment and deployed security posture before starting another dependent workstream.

### Confirmed recurrence behavior

A recurring To-Do has at most one active occurrence. If it is due on the 14th and remains incomplete, the same occurrence stays visible as overdue while retaining the 14th as its due date. Completing it calculates one next due date from the original recurrence anchor and skips missed slots when completion is late. No next occurrence is created while the previous one remains pending.

## 9. Recommended next priorities

1. **PR #166 — Today Anytime task reminders (active implementation).** Finish TDD and cross-browser validation; open and merge only after all required PR checks pass, then verify post-merge main CI, deployment and security.
2. **Repair the optional demo screenshot fixture.** Update `tests/capture-demo.cjs` to use the actual sample habit names (or derive them from the seeded fixture) and confirm the screenshot/GIF artifact is produced. Keep this separate from feature PRs.
3. **Complete physical-device evidence.** Test iPhone Safari/Home Screen PWA with VoiceOver, Android Chrome/installed PWA with TalkBack, install prompts, service-worker update, offline launch, safe areas and large text.
4. **Finish repository hygiene and v7 release readiness.** Inventory remote refs; delete only proven merged/superseded branches; review auto-delete-head-branch setting; then complete release notes, deployed smoke and the v7.0.0 gate.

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
