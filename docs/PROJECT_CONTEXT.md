# Habit Tracker — Project Context and Continuity Guide

> **Purpose:** This file is the working handover for future development sessions. Read it together with [README.md](../README.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) before changing the project.
>
> **Last reviewed:** 19 December 2026  
> **Latest main checkpoint:** `fbc71c0fd2e80d906cf530e468545b9b60d0df52`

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

## 8. Current development checkpoint — 19 December 2026

**Verified main:** `fbc71c0fd2e80d906cf530e468545b9b60d0df52` (PR #167 merge).  
**Last merged PR:** #167 — demo screenshot capture fixture and PR validation gate.  
**Release target:** v7.0.0. **Current package version:** `6.0.0`; release cutover has not happened.  
**Main `src/app.js`:** 5,182 lines and 6 top-level mutable `let` bindings, down from 6,244 lines and 26 bindings at the original baseline. Remaining bindings: `state`, `currentView`, `firstRunPending`, `_monthCache`, `_lastDayKey`, and `statsPreferences`.  
**Open pull requests:** 0.

### Merged progress since the original plan

- PR #162 — Today Add Habit moved to a reusable floating action.
- PR #163 — pure To-Do recurrence domain model and isolated month-navigation state.
- PR #164 — bounded To-Do persistence in app metadata, strict backup import/export, encrypted-storage compatibility, restore completeness and erase handling.
- PR #165 — first-class To-Do tab, month planner, overdue carryovers, Add Task floating action, accessible create/edit form, and complete/stop controls.
- PR #166 — accessible Today `Anytime` reminders for active due/overdue tasks, with completion delegated through the shared recurrence transition. Added browser smoke, focus-restoration, and layout/accessibility regression coverage.
- PR #167 — fixed demo screenshot capture to use the app's date-aware scheduled sample data, aligned desktop/iPhone-emulation timezones, and made the demo-assets job run and pass on pull requests.

### Verified post-merge validation for PR #167

On merge commit `fbc71c0fd2e80d906cf530e468545b9b60d0df52`, main CI [50374041469](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50374041469) completed successfully. Quality, Chromium (smoke, browser-backed unit, IndexedDB/storage and axe), Firefox, WebKit, aggregate lint, and the `demo-assets` job all passed. GitHub Actions uploaded 8 screenshot files plus the 12-frame product tour GIF as [artifact 17260119170](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50374041469/artifacts/17260119170). Deployed security posture [50374041430](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50374041430) also passed.

The workflow now runs `demo-assets` on pull requests and makes it merge-blocking there; on pushes to `main` it remains non-blocking so a screenshot-only issue cannot fail otherwise-green application CI. The capture harness reads the Settings sample-data records through the test-only API, filters them with the app's local-date `isScheduledOn()` selector, and asserts desktop and iPhone-emulation contexts use the same Asia/Kolkata date and scheduled set.

No new GitHub Pages deployment was triggered by PR #167 because the merge changed only CI, tests and documentation—not the app/runtime or Pages build inputs. The latest deployed application remains the successful Pages deployment #31 from PR #166. Physical-device validation, VoiceOver/TalkBack evidence and the v7.0.0 release gates remain outstanding.

### Confirmed To-Do behavior

A recurring To-Do has at most one active occurrence. An overdue occurrence retains its original due date and stays visible in Today’s `Anytime` section until completed. Completion through either Today or the planner calls the same `TodoModel.completeTask()` transition and persists through the existing metadata/encrypted-storage path. Late completion skips missed slots and schedules one next due date. Future tasks do not appear in Today before their local due date, and historical Today navigation does not replay current-day task reminders. To-Do records remain separate from habit history, streaks, SLOs and Stats.

## 9. Recommended next priorities

1. **Complete physical-device evidence.** Test iPhone Safari/Home Screen PWA with VoiceOver, Android Chrome/installed PWA with TalkBack, install prompts, service-worker update, offline launch, safe areas and large text.
2. **Finish repository hygiene.** Inventory remote refs; delete only branches proven merged or superseded; review the auto-delete-head-branch setting.
3. **Finish v7 release readiness.** Complete release notes, final deployed-site smoke, any remaining accessibility/security review, then cut the v7.0.0 version and tag only after every release gate passes.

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


## 11. Updated development checkpoint — 20 December 2026

**Verified main:** `9c627a12cc8ee28205a8dc4f17ede05a76f3dee0` (PR #240 merge). **Open PRs at the start of Step 8E:** 0.

**Baseline validation:** main CI [50534415152](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50534415152), Pages deployment [50534415013](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50534415013), and deployed security posture [50534415096](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50534415096) all completed successfully.

**Step 8 module migrations:** Models PR #234, Stores PR #235, Views PR #237 and Controllers PR #240 are merged. Step 8E (PR #241) completes the root audit by placing the shared utility/lifecycle/backup modules in `src/utils/` and the starter-pack catalogue in `src/data/`, updating app and nested-module imports, direct test paths, security/precache expectations, deployed-PWA required modules and documentation. `release-version.mjs` remains at the root because the PWA build generates it there. The root retains only the browser/PWA/build boundaries, package/tooling configuration, and conventional repository documents; application code, bootstrap scripts, styles, icons, and the active plan are grouped under `src/`, `assets/`, and `docs/planning/`.

**Behavioral scope:** organization only. No habit/To-Do data schema, backup format, runtime behavior, UI behavior, offline caching strategy, or theme bootstrap order is intentionally changed. The generated module graph and deployed-PWA checks remain required merge gates.


## 13. Source and asset layout cleanup — 20 December 2026

The repository layout cleanup groups the remaining application code and static resources without changing behavior:

- `src/app.js` is the application composition module; root `app-entry.js` remains a minimal browser entry shim.
- `src/bootstrap/theme.js` and `src/bootstrap/themes.js` retain synchronous classic-script loading before first paint.
- `assets/css/` contains the main stylesheet and accessibility contrast overrides.
- `assets/icons/` contains all PWA and iOS icons referenced by the HTML shell and manifest.
- `docs/planning/plan.md` contains the active engineering plan.

The root is reserved for the HTML/PWA boundaries, generated version module, package/tool configuration, and conventional project documents. PR verification must continue to cover module-graph discovery, generated precache, clean-install/update/offline behavior, and the unchanged theme bootstrap ordering.


## 13. Root layout cleanup — 20 December 2026

The repository's remaining application code and static resources are grouped by responsibility. `src/app.js` is the composition module and root `app-entry.js` is a small browser-entry shim. The classic pre-paint scripts remain synchronous and ordered at `src/bootstrap/themes.js` then `src/bootstrap/theme.js`. Styles are under `assets/css/`, icons under `assets/icons/`, and the active plan under `docs/planning/plan.md`. Root files are intentionally limited to HTML/PWA build boundaries, generated version metadata, package/tooling files, and conventional project documents.
