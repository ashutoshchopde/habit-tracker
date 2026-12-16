# Habit Tracker — Project Context and Continuity Guide

> **Purpose:** This file is the working handover for future development sessions. Read it together with [README.md](../README.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) before changing the project.
>
> **Last reviewed:** 16 December 2026  
> **Baseline main commit at this checkpoint:** `d83f69413aaffa4138adf369e3d9e1a67ba2780c`

## 1. What we are creating

Habit Tracker is a free, privacy-first, offline-capable habit-tracking Progressive Web App (PWA). It helps people create routines, record completions, build streaks, and understand consistency over time.

The core product promise is:

- Habit records stay in the user's browser and on their device.
- No account, mandatory subscription, cloud sync, analytics, or third-party tracking.
- The app remains usable offline after its app shell and assets have been cached.
- Users can export their data and control recovery themselves.
- The interface should be fast, accessible, responsive, and usable on phones and desktop browsers.

This is a product built to be useful without collecting user data. Treat privacy, local ownership, and data integrity as design requirements, not optional enhancements.

## 2. Product capabilities already implemented

The following capabilities are present in the current product and should be preserved when extending it:

### Habit creation and daily use
- Daily, weekday, weekend, weekly, fortnightly, custom-frequency, and specific-day schedules.
- Time-of-day groups: Morning, Afternoon, Evening, and Any time.
- Categories: Health, Fitness, Learning, Work, Mindfulness, Personal, and Other.
- Starter habit packs, custom icons, colours, and themes.
- Today view with pending/completed habits, search, category filters, and a daily progress ring.
- Streak tracking, milestones, optional grace, and daily notes.

### Progress and reflection
- Monthly and yearly activity heatmaps.
- Category-level progress and per-habit insights.
- Weekly habit review and annual consistency metrics.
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
| Themes | `theme.js`, `themes.js`, `styles.css` |
| Starter habit collections | `packs.js` |
| Persistent habit data | Browser `localStorage` |
| Encrypted exports | Web Crypto API (PBKDF2 key derivation + AES-GCM) |
| Offline capability | `sw.js` service worker and Cache Storage |
| Install metadata | `manifest.json` |
| Hosting | GitHub Pages |
| Automated tests | Node's test runner and Playwright |

### Important data-safety constraints

The application uses namespaced local-storage records, including metadata, completion-history, notes, and rotating automatic-backup entries. Do not casually rename or remove storage keys.

When changing stored data:

1. Preserve existing habit IDs, completion history, notes, preferences, and backups.
2. Add explicit migration logic for any schema change.
3. Treat imported JSON and custom themes as untrusted input.
4. Reject malformed or unsafe input instead of partially applying it.
5. Keep import/restore atomic: make a safety copy before replacing current data and cancel if that safety copy fails.
6. Add regression tests for old-format migration, invalid imports, backup validation, and recovery paths.

Do not introduce an account, backend database, cloud sync, analytics, or third-party tracking without an explicit product decision that revisits the privacy promise.

## 4. Security, accessibility, and PWA rules

- Keep user-controlled strings out of unsafe HTML insertion. Prefer DOM APIs, `textContent`, and the existing safe element helpers.
- Keep Content Security Policy restrictions and service-worker same-origin boundaries intact.
- Treat imports, custom themes, filenames, and exported CSV values as untrusted data.
- Preserve CSV formula-injection defenses and encrypted-export behavior.
- Keep the normal CI workflow token read-only and retain pinned GitHub Actions references.
- Preserve keyboard navigation, accessible names, dialog focus trapping/restoration, selected-state announcements, and visible focus.
- The service worker is intended for same-origin GET resources. Do not broaden it to arbitrary origins.
- When cached application assets change, review and increment the service-worker cache version in `sw.js`. Also review the app's `APP_VERSION` and any test fixtures that assert versions. Do not bump versions for documentation-only edits.

## 5. Repository map

| Path | Responsibility |
|---|---|
| `index.html` | Application shell and security policy |
| `app.js` | Habit, stats, settings, storage, backup, and export logic |
| `styles.css` | Layout, responsive UI, and styling |
| `theme.js`, `themes.js` | Early theme setup and theme palettes |
| `packs.js` | Starter habit packs |
| `sw.js` | PWA caching and offline behavior |
| `manifest.json` | Installable PWA metadata |
| `tests/security.cjs` | Security policy and regression checks |
| `tests/unit.cjs` | Unit and functional logic tests |
| `tests/smoke.cjs` | Playwright browser and PWA smoke coverage |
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

Install the browser test dependency and Chromium:

```sh
npm install --no-save --no-audit --no-fund playwright@1.66.0
npx playwright install chromium
```

Run the full automated test suite:

```sh
node --test tests/security.cjs tests/unit.cjs tests/smoke.cjs
```

Run the built-in functional self-test with the local server running:

```text
http://localhost:4173/?selftest=1
```

The CI workflow also performs JavaScript syntax checks, ESLint security linting, critical-function checks, Gitleaks history/secret scanning, browser tests, and genuine screenshot/demo generation. The repository does not need a runtime package installation or bundling step.

## 8. Current development checkpoint

At the baseline commit above, the following recent work is merged into `main`:

- PR #42 — GitHub Actions `setup-node` dependency update.
- PR #46 — yearly consistency analytics.
- PR #47 — habit categories and category insights.
- PR #48 — Backup Center and local data health.
- PR #49 — keyboard and screen-reader accessibility improvements.
- PR #50 — weekly habit review.
- PR #51 — Today habit search and category filters.
- PR #52 — first-habit quick-start, backup/restore guide, and project continuity documentation.
- PR #53 — Firefox and Playwright WebKit smoke coverage, made merge-blocking through the existing required `lint` gate.

PRs #44 and #45 were closed as superseded after their documentation work was rebuilt in PR #52. Issues #28 and #30 are closed.

The shared browser smoke suite now runs on Chromium (the required `lint` job), Firefox, and Playwright WebKit. CI uses Playwright 1.66.0. The WebKit update includes the upstream correction for offline service-worker navigation. PR #53 passed the Chromium `lint` job, Firefox and WebKit matrix jobs, CodeQL, and all language analyses before merge. Main-branch validation after merge must still be checked live rather than assumed from the PR result.

## 9. Recommended next priorities

### Priority 1 — Physical-device compatibility confirmation

Automated smoke coverage is now active in Chromium, Firefox, and Playwright WebKit, with cross-browser jobs required by the existing `lint` status check. Maintain that coverage and investigate engine-specific regressions instead of skipping them broadly.

The remaining compatibility programme requires actual-device testing: iPhone Safari in browser mode and as an installed Home Screen PWA; Android Chrome in browser mode and as an installed PWA; and native macOS Safari. These tests have **not yet been physically performed**. Use [the Browser Compatibility and Real-Device Test Plan](browser-compatibility.md) to record device/OS/browser versions, results, and reproducible issues. Include offline launch and update behavior, safe areas, touch targets, dialogs, keyboard and screen-reader behavior, and backup/import/export workflows. Playwright WebKit is not a substitute for native Safari.

### Priority 2 — Data recovery and long-term reliability

Continue exercising backup rotation, corrupt-snapshot handling, failed safety-copy behavior, JSON import validation, large histories, and migration from older stored data. Every fix must demonstrate that existing habits and completion history are preserved.

### Priority 3 — Product usability

Use feedback and repeatable browser/device tests to improve onboarding, accessibility, and mobile layouts. Keep new features focused and avoid adding complexity that weakens the app's speed or privacy model.

## 10. How to resume in a future session

At the start of a new development session:

1. Open this file, [README.md](../README.md), and [CONTRIBUTING.md](../CONTRIBUTING.md).
2. Inspect the live repository's latest `main` SHA, open PRs, open issues, branch state, and required checks. This file is a checkpoint, not a substitute for live GitHub state.
3. Identify the highest-priority unfinished item from section 9 or the current open issues.
4. Read the relevant implementation and tests before proposing a change.
5. Make one focused branch/PR, run the required validation, and merge only when all required checks pass.
6. Update the checkpoint date, baseline SHA, merged work, open PRs, and next actions before ending the session.

**Non-negotiable:** do not lose user data, do not weaken security/accessibility to ship faster, and do not change the privacy-first/offline-first product promise by accident.
