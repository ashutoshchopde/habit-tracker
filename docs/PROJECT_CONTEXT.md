# Habit Tracker — Project Context and Continuity Guide

> **Purpose:** This file is the working handover for future development sessions. Read it together with [README.md](../README.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) before changing the project.
>
> **Last reviewed:** 17 December 2026  
> **Latest main checkpoint:** `c1a8b9d0c08768fc8017b679a9f9886ced76793a`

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

## 8. Current development checkpoint

At the latest main commit above, the following work is merged into `main`: 

- PR #42 — GitHub Actions `setup-node` dependency update.
- PR #46 — yearly consistency analytics.
- PR #47 — habit categories and category insights.
- PR #48 — Backup Center and local data health.
- PR #49 — keyboard navigation, dialog focus handling, and screen-reader-oriented accessibility semantics.
- PR #50 — weekly habit review.
- PR #51 — Today habit search and category filters.
- PR #52 — first-habit quick-start, backup/restore guide, and project continuity documentation.
- PR #53 — Firefox and Playwright WebKit smoke coverage, required through the existing `lint` gate.
- PR #55 — automated axe-core accessibility regression coverage, semantic habit-row controls, and keyboard-focusable yearly heatmap scrolling.
- PR #57 — local plain/encrypted JSON file export, with successful backup timestamp and overdue-warning handling corrected for iPhone PWA usage. Issue #56 is closed.
- PR #29 — Playwright Add/Edit coverage for Specific Days and Custom (N/week) schedules, including reload persistence.
- PR #60 — colour-contrast remediation across default light/dark UI states, with contrast failures now merge-blocking in the axe audit.
- PR #63 — versioned activity-record foundation, legacy completion migration, and backup/import compatibility.
- PR #64 — compact Stats dashboard with Overview, Habits, and Trends views.
- PR #65 — forgiving progress analytics, partial-activity credit, planned rest days, and recovery insights.
- PR #66 — persistent New Habit floating action button with keyboard-accessible placement.
- PR #67 — date-aware Today time-window carousel, progress card, Anytime availability, pending-task carryover, and seven-day activity context.
- PR #77 — iOS HIG visual foundation: collapsing large titles, toolbar Add action, semantic typography, unified SVG icons, and inset-grouped Settings.
- PR #78 — app-owned native HTML dialog sheets for alerts, confirmations, password prompts, focus containment, and restoration.
- PR #79 — semantic Theme, Accent, Appearance, Week Start, and Habit Pack picker controls with explicit selected state.
- PR #80 — native keyboard-operable overdue-backup action button that opens the existing export sheet.
- PR #81 — preference- and capability-guarded 8ms haptic feedback for planned rest-day mark and undo actions.
- PR #82 — refreshed the continuity checkpoint and documented the physical-device VoiceOver/TalkBack gate (issue #58).
- PR #83 — PWA reliability and accessibility hardening: theme-color synchronization, install icons, keyboard-aware sheets, offline navigation fallback, asset-drift checks, and stronger accessibility coverage; service-worker cache advanced to v43.
- PR #84 — RTL readiness through CSS logical properties and direction-aware controls; this does not add a translation dictionary.
- PR #85 — optional Apple system text sizing alongside the existing manual text-size presets.
- PR #86 — locale-aware date/time and weekday formatting across calendar, history, scheduling, and insights.
- PR #87 — atomic import/restore rollback when local storage writes fail partway through.
- PR #88 — clear the obsolete auto-backup failure warning after a subsequent snapshot is successfully persisted.
- PR #90 — Backup Center recovery guidance for a damaged/missing latest snapshot when the previous snapshot is verified; the user explicitly chooses the previous snapshot and current data is safety-backed up before restore.
- PR #91 — browser regression coverage proving import and restore cancel before replacing data when a quota error prevents the required safety backup.
- PR #92 — ten-year legacy migration and 1,200-entry-per-section export/import coverage; import limits raised to 5,000 valid entries per history section with explicit overflow rejection; new habits now use a muted pastel colour palette while existing colours are preserved.
- PR #93 — byte-accounted storage-quota tests for latest-snapshot writes and best-effort previous-slot rotation; no production runtime or cache changes.
- PR #94 — recovery tests for failed latest writes and successful restore retry after storage capacity is released; no production runtime or cache changes.
- PR #95 — backup restore integrity coverage and recovery hardening.
- PR #97 — exception-text safety regression coverage; the tested message path uses text nodes, and no production runtime code changed.

PRs #44 and #45 were closed as superseded after their documentation work was rebuilt in PR #52. Issues #28, #30, and #56 are closed.

The shared browser smoke suite runs on Chromium and Playwright WebKit using Playwright 1.66.0. Chromium is exercised in the required `lint` job and browser-compatibility matrix; WebKit is exercised in the browser-compatibility matrix as the Safari-engine signal. The strict axe-core 4.14.1 audit runs in the required `lint` job and covers representative empty/filled Today, Add Habit, habit-detail, Stats, and Settings states in the default light/dark modes, plus Today and Settings across each built-in preset in both appearances. Unit tests enforce contrast thresholds for built-in theme tokens and accent foregrounds. Contrast failures are blocking. User-imported custom theme text/accent tokens are adjusted at render time without rewriting saved theme data, but impossible combinations of background/card surfaces still require manual review. Passing automated checks is not a formal WCAG certification or a substitute for native assistive-technology testing.

The latest main commit before this security branch is the PR #121 merge `c1a8b9d0c08768fc8017b679a9f9886ced76793a`, with `APP_VERSION` 28 and service-worker cache `habit-tracker-v60`. PR #121 completed the remaining PWA Phase 2/3 work: per-habit quick-log favourites, scroll-edge fades, reduced-motion handling, schedule-aware rolling SLO calculations, schedule-specific SLO explanation, and separate SLO/error-budget/streak metrics. It also verified Trends disclosure ordering and persisted individual expansion states. The current security hardening branch proposes `APP_VERSION` 29 and service-worker cache `habit-tracker-v61`, with a versioned 600,000-iteration PBKDF2-HMAC-SHA-256 default for new encrypted exports (legacy 100,000-iteration backups remain readable), more complete JSON portability for preferences/favourites, explicit in-app app-data erasure, and complete single-habit erasure that refreshes automatic snapshots. It adds regression tests for GDPR/PIPEDA/provincial privacy engineering controls; these tests do not certify legal compliance. The iPhone HIG rollout Phases 1–5 are merged in PRs #77–#81; physical-device VoiceOver and TalkBack validation remains outstanding in reopened issue #58. Increment the cache when changing cached application assets; increment the app version when shipped application behavior changes.

## 9. Recommended next priorities

### Priority 1 — Maintain automated browser and accessibility coverage

Keep Chromium and Playwright WebKit smoke tests required through the stable `lint` gate. Retain the axe-core 4.14.1 audit as a merge-blocking check for WCAG A/AA automated violations across default light/dark states and Today/Settings in every built-in preset and appearance. Keep unit contrast checks for all built-in theme tokens and generated accent foregrounds. Do not suppress contrast results or weaken the audit to make CI pass; inspect foreground/background measurements and fix the component styling.

Use [the Browser Compatibility and Real-Device Test Plan](browser-compatibility.md) for remaining physical-device browser checks. Playwright WebKit is not a substitute for native iOS Safari, Android Chrome, or installed-PWA testing.

### Phase 6 — Real-device VoiceOver and TalkBack validation

Issue [#58](https://github.com/ashutoshchopde/habit-tracker/issues/58) tracks the required physical-device matrix: iPhone Safari and installed Home Screen PWA with VoiceOver; Android Chrome and installed PWA with TalkBack. This phase cannot be completed from GitHub or browser automation alone and requires a tester to operate actual devices with each screen reader enabled. No real-device VoiceOver or TalkBack validation has been completed. Do not claim native screen-reader support or WCAG conformance from axe or Playwright results alone. Follow [the Accessibility Test Guide](accessibility-testing.md), record device/browser/screen-reader versions and outcomes, and file reproducible defects before marking this phase complete.

The iPhone HIG rollout Phases 1–5 are complete and merged in PRs #77–#81. Phase 6 remains blocked until the four device/app-mode combinations in issue #58 have been tested and recorded.

### Priority 2 — Data recovery and long-term reliability

PR #87 protects import/restore from mid-write storage failures, PR #88 clears a stale backup warning after recovery, PR #90 guides users to a verified previous snapshot when the latest is corrupt, and PR #91 verifies cancellation when the safety copy cannot be written. PR #92 adds ten-year migration and 1,200-entry-per-section import/export coverage. PR #93 and PR #94 add storage-wide byte-quota tests for snapshot-write failure, deferred rotation, capacity recovery, and restore retry. Continue validating on real browsers with accumulated local data; every fix must preserve existing habits, notes, completions, and at least one verified recovery point.

### Priority 3 — Product usability

The next product improvements should be based on user feedback and repeatable browser/device tests, particularly onboarding, measurable-progress analytics, and mobile layout refinements. Keep new features focused and avoid adding complexity that weakens the app's speed or privacy model.

### Merged feature — quantitative and duration tracking

PR #98 is merged into `main` at `8dc72e1d1cb4b67047d0f047a472d923afaa6786`. It adds Binary, Quantity, and Duration tracking modes; additive daily measurement/time entries; partial-to-completed target progress; Today and history-calendar progress entry; yesterday backfill; and measured-value CSV export. Existing habits remain binary by default, and the feature reuses activity schema v1 without migrating or rewriting stored history. A habit's tracking mode and unit lock once activity exists, while its target can still be edited; all completion summaries, streaks and heatmaps recalculate against the current target.

Validation for PR #98 passed Chromium, WebKit, lint, CodeQL, JavaScript/TypeScript analysis, Python analysis, and Actions analysis. Post-merge CI run [#50011744779](https://github.com/ashutoshchopde/habit-tracker/actions/runs/50011744779) completed successfully, including both browser engines, lint, build and deployment. GitHub Pages deployment also completed successfully.

## 10. How to resume in a future session

At the start of a new development session:

1. Open this file, [README.md](../README.md), and [CONTRIBUTING.md](../CONTRIBUTING.md).
2. Inspect the live repository's latest `main` SHA, open PRs, open issues, branch state, and required checks. This file is a checkpoint, not a substitute for live GitHub state.
3. Identify the highest-priority unfinished item from section 9 or the current open issues.
4. Read the relevant implementation and tests before proposing a change.
5. Make one focused branch/PR, run the required validation, and merge only when all required checks pass.
6. Update the checkpoint date, baseline SHA, merged work, open PRs, and next actions before ending the session.

**Non-negotiable:** do not lose user data, do not weaken security/accessibility to ship faster, and do not change the privacy-first/offline-first product promise by accident.
