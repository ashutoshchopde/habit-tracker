# Habit SLOs: miss a day, stay within budget

<p align="center">
  <img src="docs/demo/habit-tracker-tour.gif" alt="Habit Tracker tour: Today, Stats, and Settings" width="760">
</p>

<p align="center">
  <a href="https://ashutoshchopde.github.io/habit-tracker/"><img src="docs/assets/habit-tracker-qr.svg" alt="Scan to open Habit Tracker" width="184"></a>
</p>

<p align="center">Your habits stay in your browser (IndexedDB, with a scoped compatibility fallback); no habit-data backend or account.</p>

---

## Why Habit Tracker?

Your habits are personal. Your habit data should stay that way.

Habit Tracker is designed to make daily consistency easier while keeping your data on your device. Install it on your phone or desktop, build routines, and review your progress — including when you are offline after the app has been loaded and cached.

- **Private by design:** habit data is stored in browser IndexedDB (with a localStorage compatibility fallback if IndexedDB is unavailable). The app does not send habit content to an application backend.
- **Offline-capable:** a service worker caches the app shell and assets.
- **No account required:** no registration, subscription, or cloud account.
- **Lightweight:** built with HTML, CSS, and vanilla JavaScript. The browser application has no runtime package dependencies; Express is used only by the optional local Node.js server.

## Features

### Build routines
- Daily, weekday, weekend, weekly, fortnightly, custom-frequency, and specific-day schedules.
- Health, Fitness, Learning, Work, Mindfulness, Personal, and Other habit categories.
- Morning, afternoon, evening, and anytime habit groups.
- Starter habit packs for Fitness, Reading, Focus, and Sobriety.
- Custom habit icons, colours, and themes.
- Per-habit tracking modes: one-tap completion, quantity targets with custom units, or duration targets.

### Stay consistent
- One-tap binary habit completion.
- Add daily quantity or duration entries and see accumulated progress toward each measurable habit's target.
- Search habits by name or category and filter by category using collapsible Today controls.
- Keyboard-operable habit calendars and accessible dialog focus management.
- Current and best streak tracking.
- Optional weekly streak grace.
- Streak milestones and completion celebrations.
- Planned rest-day markers in the per-habit calendar.
- Monthly calendar with per-day notes.

### Understand your progress
- Date-aware Today screen with previous-day navigation and a circular daily progress indicator.
- Swipeable Morning, Afternoon, and Evening panels with native scroll snapping; Anytime habits remain available in each time window.
- Due and overdue To-Do items appear alongside habit rows in the Today time-slot carousel; future tasks remain in the planner until due.
- Pending habits from earlier time windows carry forward with a clear time-of-day label.
- Seven-day activity dots distinguish completed, partial, rest, missed, pending, and unscheduled days, with a recent-streak indicator where applicable.
- Search and category filters stay collapsed until requested; the progress total remains independent of the active filter.
- Interactive monthly and yearly activity heatmaps with selectable daily completion details.
- Target-derived quick-add presets for measured habits, alongside manual quantity and duration entry.
- Annual completion rate, active-day count, category breakdown, and weekly habit review.
- A dedicated **Tasks** tab with total task records, pending tasks, completed occurrences, and stopped tasks; task summaries do not affect habit streaks or trends.
- Best-day and most-consistent-habit insights.
- Rolling 7-day and 30-day forgiving progress, partial-activity credit, rest-day exclusions, and recovery insights.
- Rolling windows use completed days through yesterday, keeping today's unfinished activity out of missed-day calculations.
- A weekly missed-day buffer for frequently scheduled routines; lower-frequency habits keep their own weekly goals.
- Shareable 1080 × 1080 streak cards.

### Manage your To-Do list
- Add one-time or recurring tasks with a due date, then review pending, overdue, and completed items in the monthly planner.
- Today places due and overdue tasks alongside habits in the active time-slot carousel; future tasks stay in the planner until due.
- Complete tasks with the same circular check control used for habits. Overdue tasks retain their original due date until completion.
- Completed tasks remain visible with a strikethrough title. Newly completed occurrences can be reopened using the checked circular control, restoring the task to pending.
- A recurring task has one active occurrence at a time, and its next occurrence is scheduled only after the current occurrence is completed.
- The Completed section shows the latest completed occurrence per recurring task series; the app does not present an unlimited occurrence history.
- Create generic reusable lists in Settings for shopping, packing, supplies, and other repeatable checklists. Add named items with default quantities, then choose a list and select only the items needed for a task.
- Configure quantity presets for weight (g/kg), volume (ml/L), numeric counts, packets, bunches, and custom units. Select a preset more than once or combine presets; compatible quantities are totalled while unlike units stay separate.
- Expand a task in the To-Do planner to check off individual items. The task completes automatically when every selected item is checked; recurring occurrences reset their checkboxes and retain the latest list selection.
- Editing a reusable list immediately updates linked pending recurring tasks, preserving completion for unchanged items and any task-specific quantity overrides. Completed occurrences keep their historical checklist snapshot.

### Make it yours
- Light, dark, and system appearance.
- Nord, Dracula, Catppuccin, Solarized, Gruvbox, and GitHub themes.
- Import custom theme JSON.
- Installable PWA with contextual Add Habit and Add Task floating actions.
- Scroll-responsive floating navigation, semantic category accents, and expandable Add/Edit habit sheets.

### Keep control of your data
- JSON export/import, including saved Trends disclosure preferences and quick-log favourites, with app-local erasure controls.
- Optional AES-GCM encrypted JSON exports.
- CSV export for spreadsheets, including partial/completed measured values, targets, units, and rest-day records.
- Calendar export using `.ics`.
- Two rotating local auto-backups with snapshot validation and pre-restore safety copies.
- Backup health summary for habits, completion history, notes, and approximate on-device app storage use.

## Try it now

**Live application:** https://ashutoshchopde.github.io/habit-tracker/

No installation is required to try the app.

### Install on iPhone
1. Open the live app in Safari.
2. Tap **Share → Add to Home Screen**.
3. Launch Habit Tracker from your Home Screen.

### Install on Android
1. Open the live app in Chrome.
2. Open the browser menu.
3. Select **Install app** or **Add to Home Screen**.

The service worker caches the app shell and assets. Navigation requests use a network-first strategy with a cached app-shell fallback, while static assets are served from cache when available and refreshed from the same origin.

## Live demo and quick tour

[Follow the quick-start walkthrough](docs/quick-start.md) to create, complete, and review your first habit.

**[Launch Habit Tracker](https://ashutoshchopde.github.io/habit-tracker/)** — no account or installation is needed to try it.

For a quick product tour, open the app in a fresh browser profile and:

1. Open **Settings → Load sample data** to add sample habits and recent history.
2. Return to **Today** to mark a habit complete and see the daily progress update.
3. Open **Stats** to explore the activity heatmap and per-habit progress, then select **Tasks** for the task-count summary.
4. In **Settings → Appearance**, switch between Light and Dark.
5. In **Settings → Theme**, preview a built-in palette or import a custom theme.

Sample data and habit records are stored in that browser's IndexedDB database (with a localStorage compatibility fallback only when IndexedDB cannot be opened). Use a separate browser profile for a clean demo, and export any personal data before clearing site storage.

## Screenshots

These screenshots are captured from the running application in Chromium using the built-in synthetic sample-data flow. They show the actual interface, not mockups.

### Today

![Habit Tracker Today view on desktop](docs/screenshots/today-desktop.png)

### Progress

![Habit Tracker Stats view with monthly activity heatmap](docs/screenshots/stats-desktop.png)

### Settings

![Habit Tracker Settings view with appearance and personalization options](docs/screenshots/settings-desktop.png)

### iPhone PWA preview

These are viewport-sized captures using Playwright's iPhone 15 Pro device profile, touch input, and standalone PWA display mode. The bottom navigation stays docked at the bottom of the simulated device screen. Standalone mode is simulated in Chromium; these are not captures from physical iPhone hardware or iOS Safari.

![Habit Tracker Today view in iPhone PWA mode](docs/screenshots/today-iphone-pwa.png)

![Habit Tracker Stats view in iPhone PWA mode](docs/screenshots/stats-iphone-pwa.png)

![Habit Tracker Settings view in iPhone PWA mode](docs/screenshots/settings-iphone-pwa.png)

For a fresh capture set, open the [latest CI workflow runs](https://github.com/ashutoshchopde/habit-tracker/actions/workflows/ci.yaml) and download the `habit-tracker-demo-screenshots` artifact from a successful run. The committed images are stable copies; the downloadable CI artifact is retained for 7 days.

## Privacy and offline architecture

Habit Tracker does not require an account or application data service. Habit, activity, note and goal records are stored in the browser's IndexedDB database. If IndexedDB cannot be opened, a localStorage fallback is used. The app does not send habit content to an application backend and does not include analytics or third-party tracking. Its static site is hosted on GitHub Pages, which may process ordinary page and asset request metadata; the service worker makes same-origin requests to refresh the app shell and resources. Forgiving analytics are calculated locally from those records and schedules; they do not rewrite history or change the existing streak calculations.

The service worker:
- Handles same-origin GET requests only.
- Uses a network-first strategy for navigation, falling back to the cached app shell when the network is unavailable.
- Uses cached assets when available and attempts to refresh them from the same origin.

The Content Security Policy restricts connections to the app's own origin. The application does not include analytics or third-party tracking.

**Protect, back up and erase your data:** live browser records are unencrypted by default. Settings → Device data protection can enable an optional passphrase-protected encrypted vault for app-owned records, with a five-minute inactivity auto-lock and immediate locking when the app is backgrounded or the page is hidden. Use a passphrase of at least 12 characters and no more than 1,024 UTF-8 bytes. Save a separate encrypted JSON backup first; a lost vault passphrase cannot be recovered. The locked screen can erase protected local data so you can restore that external backup. Browser storage is not permanent. Export JSON includes habits, notes, activity and goal history plus saved app preferences. Use Settings → Erase all data on this device to remove the app's local records and automatic restore points. That action cannot delete backup files already downloaded, shared or copied outside the app; remove those separately.

## Technology

- HTML5, CSS3, and vanilla JavaScript in the browser (no browser-side package dependencies)
- Browser IndexedDB (with a localStorage fallback if IndexedDB is unavailable)
- Versioned local activity records (`src/stores/activity-store.mjs`)
- Service Workers
- Web App Manifest
- Web Crypto API
- Optional local Node.js preview server using Express 5 (`express` is a server runtime dependency)

The browser application needs no framework, build step, Node.js runtime, or package installation when served from GitHub Pages. The optional local Node.js server uses Express.

## Run locally

Clone the repository:

```bash
git clone https://github.com/ashutoshchopde/habit-tracker.git
cd habit-tracker
```

Start a simple static server:

```bash
python3 -m http.server 4173
```

Open http://localhost:4173 in your browser.

Alternatively, run the optional Express preview server with the production-style HTTP security headers:

```bash
npm ci
npm run dev
```

It listens on `127.0.0.1` by default. For an intentional LAN or container bind, set `HOST=0.0.0.0` explicitly (for example, `HOST=0.0.0.0 npm start`) and apply the network firewall controls appropriate to that environment.

A local HTTP server is required for service-worker and PWA functionality; opening `index.html` directly through `file://` will not provide the full PWA experience.

### Run the built-in self-test

Open:

```text
http://localhost:4173/?selftest=1
```

## Architecture at a glance

```mermaid
flowchart TD
    User[User in browser] --> UI[Habit Tracker interface]
    UI --> Store[(Browser IndexedDB / localStorage fallback)]
    UI --> Crypto[Web Crypto API for encrypted backups]
    UI --> Export[JSON, CSV and calendar exports]
    Worker[Service worker] --> Cache[(Cached app shell and assets)]
    Worker -->|Same-origin requests| Static[Static app files]
    UI --> Worker
```

[![Architecture diagram of ashutoshchopde/habit-tracker](https://gitdiagram.com/ashutoshchopde/habit-tracker/diagram.png)](https://gitdiagram.com/ashutoshchopde/habit-tracker?utm_source=readme&utm_medium=picture)

Habit records stay in browser storage. The service worker handles same-origin app resources so the interface can continue to load after the app shell has been cached.

## Test suite

The repository includes browser-backed unit tests and Playwright smoke tests. To run them locally:

```sh
npm install --no-save --no-audit --no-fund playwright@1.66.0 axe-core@4.14.1
npx playwright install chromium
node --test tests/security.cjs tests/unit.cjs tests/smoke.cjs
node tests/accessibility.cjs
```

On Linux CI runners, install Chromium's system dependencies with `npx playwright install --with-deps chromium`. The axe-core audit is test-only and runs locally against representative light/dark UI states; it does not emulate VoiceOver or TalkBack. CI also runs the browser smoke suite in Chromium and WebKit (Safari's browser engine). See [the browser compatibility plan](docs/browser-compatibility.md) and [accessibility test guide](docs/accessibility-testing.md) for details.

## Accessibility and physical-device validation

The automated quality gates include deterministic tests, Chromium/Firefox/WebKit browser smoke tests, IndexedDB/storage integration, and axe-core WCAG A/AA checks. These tests provide regression coverage, but they do **not** validate native VoiceOver or TalkBack speech, actual iOS/Android installation flows, physical-device safe areas, or real-device offline/update behavior.

**Physical-device acceptance is intentionally pending until the remaining planned development work is complete.** The iPhone Safari/Home Screen PWA and Android Chrome/installed PWA validation matrix will then be completed on real devices, with device/OS/browser/build metadata and evidence recorded in [v7 physical-device acceptance issue #170](https://github.com/ashutoshchopde/habit-tracker/issues/170). The focused VoiceOver/TalkBack checklist is also tracked in [issue #58](https://github.com/ashutoshchopde/habit-tracker/issues/58).

Do not interpret successful automated CI or axe results as evidence that physical-device screen-reader validation has passed.

## Project structure

The repository keeps browser/build boundaries at the root and groups application modules by responsibility under `src/`.

| Path | Purpose |
|---|---|
| `index.html` | Application shell, security policy, and synchronous pre-paint script order |
| `app-entry.js` | Small root browser-module shim that loads `src/app.js` |
| `src/app.js` | Application composition, persistence coordination, and cross-feature orchestration |
| `sw.js` | Offline caching, update lifecycle, and generated precache input |
| `release-version.mjs` | Build-generated version metadata module; intentionally remains at the root build boundary |
| `src/bootstrap/theme.js` / `src/bootstrap/themes.js` | Synchronous pre-paint theme bootstrap; intentionally remain classic scripts |
| `src/models/` | Domain models for Calendar History, Habit Form, Settings, Stats, Today, and To-Do |
| `src/stores/` | IndexedDB/localStorage adapter, Activity, Backup, Goal, and To-Do stores |
| `src/views/` | Feature presentation modules for Today, Stats, Settings, Calendar, Habit Form, Habit Detail, Backup, onboarding, floating actions, and To-Do; Stats retains the count-only Tasks summary tab |
| `src/controllers/` | Feature orchestration and isolated controller state for Backup, Habit Detail, PWA install, Stats, Today, and To-Do |
| `src/utils/backup-crypto.mjs` / `src/utils/backup-inspector.mjs` | Backup encryption primitives and snapshot inspection |
| `src/utils/date-key.mjs` | Canonical local calendar-date key formatting (`YYYY-MM-DD`) |
| `src/utils/forgiving-analytics.mjs` | Pure local progress and recovery calculations |
| `src/utils/local-diagnostics.mjs` | Bounded in-memory diagnostic events with no habit/task content |
| `src/utils/modal-lifecycle.mjs` / `src/utils/view-scroll-lifecycle.mjs` | Shared modal focus/viewport and view scroll/observer lifecycles |
| `src/data/packs.mjs` | Starter habit-pack catalogue |
| `assets/css/` | Main application stylesheet and accessibility contrast overrides |
| `manifest.json` | PWA metadata and install identity |\n| `assets/icons/` | iOS, Android, maskable, and vector application icons |
| `package.json` / `package-lock.json` | Pinned development tooling and validation scripts |
| `tests/` | Unit, security, accessibility, browser, PWA, and documentation regression suites |
| `scripts/` | PWA build, module-graph discovery, timezone matrix, and deployed acceptance harnesses |
| `docs/` including `docs/planning/plan.md` | Architecture decisions, operational guidance, and the active engineering plan |
| `.github/workflows/` | Continuous integration, Pages deployment, and security-posture workflows |

## Back up your habits

Your data is stored in your browser, not in a cloud account.

Use **Settings → Export JSON** to create a backup. You can optionally encrypt the export with a passphrase. CSV is available for spreadsheet use, and `.ics` exports can be imported into compatible calendar applications.

Keep your export somewhere safe. The app cannot recover data after browser storage is cleared unless you have a backup. See the [backup and restore guide](docs/backup-and-restore.md) for a synthetic practice run, encrypted exports, and safe recovery.

## Contributing

For maintainers and future contributors, see the [project context and step-by-step continuation guide](docs/PROJECT_CONTEXT.md) for the architecture, product principles, validation workflow, and next priorities. The [current architecture and developer setup guide](docs/ARCHITECTURE_AND_SETUP.md) documents the implemented module boundaries, storage model, PWA build/deployment flow, technology stack, and local setup commands.

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

Useful contribution areas include:
- Browser-based automated tests; see the [cross-browser and real-device compatibility plan](docs/browser-compatibility.md).
- Accessibility and keyboard navigation; see the [automated accessibility checks and manual validation backlog](docs/accessibility-testing.md).
- Mobile usability and responsive layouts.
- Documentation and translations.
- Bug fixes and performance improvements.

Start with an issue labeled [good first issue](https://github.com/ashutoshchopde/habit-tracker/labels/good%20first%20issue), or use the structured [bug report](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=bug_report.yml) and [feature request](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=feature_request.yml) forms. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Community

Use **Discussions** for feature ideas, questions, and sharing how you use Habit Tracker. Use **Issues** for reproducible bugs and changes that need to be tracked.

- [Start a feature-idea discussion](https://github.com/ashutoshchopde/habit-tracker/discussions/categories/ideas)
- [Ask a question](https://github.com/ashutoshchopde/habit-tracker/discussions/categories/q-a)
- [Report a bug](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=bug_report.yml)
- [Request a feature as a tracked issue](https://github.com/ashutoshchopde/habit-tracker/issues/new?template=feature_request.yml)

Discussion templates for the **Ideas** and **Q&A** categories live in `.github/DISCUSSION_TEMPLATE/`. GitHub Discussions must first be enabled in the repository's **Settings → General → Features**.

## Roadmap

The core habit, yearly history, To-Do, backup, offline-PWA, cross-browser and automated accessibility foundations are already implemented. Remaining work is focused on:

- Completing the application composition-root decomposition documented in [the active engineering plan](docs/planning/plan.md).
- Completing physical iPhone and Android browser/installed-PWA validation, including VoiceOver and TalkBack evidence ([#170](https://github.com/ashutoshchopde/habit-tracker/issues/170), [#58](https://github.com/ashutoshchopde/habit-tracker/issues/58)).
- Refining accessibility and usability based on real-device findings.
- Considering additional habit insights, localization and onboarding improvements based on user feedback.

Have an idea? Open a [feature request](https://github.com/ashutoshchopde/habit-tracker/issues).

## License

This project is licensed under the [MIT License](LICENSE).
