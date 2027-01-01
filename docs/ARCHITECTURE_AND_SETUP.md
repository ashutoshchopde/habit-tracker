# Habit Tracker — Current Architecture and Developer Setup

> **Document status:** Current-state reference  
> **Repository:** [ashutoshchopde/habit-tracker](https://github.com/ashutoshchopde/habit-tracker)  
> **Deployment:** [GitHub Pages](https://ashutoshchopde.github.io/habit-tracker/)  
> **Product version at this review:** `7.0.0` (from `package.json`)  
> **Reviewed branch:** `main`

This guide describes the implementation on `main`, not a target design. It is intended for maintainers who need to understand the running application, make a change in the right layer, run it locally, validate it, or investigate a deployment/storage issue.

## Contents

- [1. Product and system boundaries](#1-product-and-system-boundaries)
- [2. Technology stack](#2-technology-stack)
- [3. Runtime architecture](#3-runtime-architecture)
- [4. Source tree and module responsibilities](#4-source-tree-and-module-responsibilities)
- [5. Application startup and request flow](#5-application-startup-and-request-flow)
- [6. Persistence and data model](#6-persistence-and-data-model)
- [7. Backups and encryption](#7-backups-and-encryption)
- [8. PWA build, offline behavior, and updates](#8-pwa-build-offline-behavior-and-updates)
- [9. Security and privacy boundaries](#9-security-and-privacy-boundaries)
- [10. CI/CD and release process](#10-cicd-and-release-process)
- [11. Local development setup](#11-local-development-setup)
- [12. Validation commands](#12-validation-commands)
- [13. Troubleshooting](#13-troubleshooting)
- [14. Current architectural status and known limitations](#14-current-architectural-status-and-known-limitations)
- [15. Related documentation](#15-related-documentation)

---

## 1. Product and system boundaries

Habit Tracker is a privacy-oriented, offline-capable Progressive Web App (PWA). It runs as a same-origin browser application and stores habits, activity, tasks, notes, goals, preferences, and local backup snapshots in the browser profile.

The production site is a static application hosted by GitHub Pages. There is **no Habit Tracker application API, account service, server-side database, or cloud synchronization service**. The optional Node/Express server in this repository is a local static-site server used for development and testing; it is not the production application backend.

Important consequences:

- Data belongs to the browser profile and origin where it was created.
- Clearing site/browser data can delete local records. Users should export backups before clearing storage or changing browser profiles.
- The first visit needs a network connection to load the app. After the service worker has installed and cached the app shell, later visits can work offline.
- Different devices and browser profiles do not automatically share data. Moving data is a user-led export/import operation.
- GitHub Pages can process ordinary page and asset request metadata even though the application does not send habit content to an application backend.

## 2. Technology stack

| Area | Current implementation |
|---|---|
| Browser application | Vanilla JavaScript using native ECMAScript modules, semantic HTML, and CSS |
| UI | Browser DOM APIs and feature-specific view modules; no React, Vue, Angular, or other UI framework |
| Styling | CSS in `assets/css/styles.css`, with accessibility contrast overrides in `assets/css/a11y-contrast.css` |
| Domain logic | Plain JavaScript model modules under `src/models/` |
| Feature orchestration | Dependency-injected controllers under `src/controllers/` |
| Persistence | IndexedDB-backed app storage; scoped localStorage compatibility fallback; in-memory cache |
| Optional at-rest protection | Web Crypto API: PBKDF2-HMAC-SHA-256 key derivation and AES-GCM record encryption |
| Offline/install | Service Worker, Web App Manifest, Cache Storage, browser install capabilities |
| Local server | Node.js and Express 5 with express-rate-limit; static files only |
| Package management | npm with committed `package-lock.json`; install with `npm ci` |
| JavaScript quality | ESLint 10; Espree for static module-graph parsing |
| Automated tests | Node's built-in `node:test`, Playwright, and axe-core |
| Browser engines in CI | Chromium, Firefox, and Playwright WebKit |
| PWA build | Custom Node script; no application bundler |
| Demo media generation | Python 3.12 virtual environment and hash-pinned Pillow dependency |
| CI/CD | GitHub Actions on Ubuntu 24.04; Node.js 24 in CI |
| Production hosting | GitHub Pages |

### Node and package dependencies

The `package.json` engine range is:

```text
^20.19.0 || ^22.13.0 || >=24
```

Use Node.js 24 for the closest match to CI. The browser application itself has no runtime npm package dependency. The root package dependencies are used by the optional local Express server; development dependencies provide linting, parsing, browser automation, and accessibility tests.

Key package entries currently include:

- Local server dependencies: `express` and `express-rate-limit`.
- Development/test tooling: `eslint`, `globals`, `espree`, `playwright`, and `axe-core`.

The lockfile is part of the tested supply-chain boundary. Do not hand-edit it. Change `package.json`, regenerate the lockfile with npm, and verify the pair before opening a PR.

## 3. Runtime architecture

The application uses a layered, feature-oriented structure. Models own domain calculations and input rules; controllers coordinate user actions and services; views create DOM; stores provide persistence-specific APIs; utilities provide reusable cross-cutting functions.

```mermaid
flowchart TD
    HTML["index.html<br/>app shell + CSP"]
    Theme["Synchronous theme bootstrap<br/>themes.js → theme.js"]
    Entry["app-entry.js<br/>ES module entry"]
    Root["src/app.js<br/>composition root"]
    Controllers["Feature controllers<br/>Today · To-Do · Stats · Settings<br/>Habit · Backup · Startup · Vault"]
    Models["Domain models<br/>Today · Stats · Settings · Habit Form<br/>To-Do · Custom Lists · Calendar History"]
    Views["Feature views<br/>DOM rendering and interaction surfaces"]
    Stores["Feature stores<br/>Activity · Goals · To-Do · Lists · Backups"]
    Adapter["src/stores/storage.mjs<br/>IndexedDB adapter + cache"]
    BrowserDB[("IndexedDB<br/>habit-tracker-data")]
    Fallback[("localStorage fallback<br/>scoped app keys")]
    SW["sw.js<br/>generated Service Worker"]
    Cache[("Cache Storage<br/>versioned app shell")]

    HTML --> Theme
    HTML --> Entry
    Entry --> Root
    Root --> Controllers
    Controllers --> Models
    Controllers --> Views
    Controllers --> Stores
    Stores --> Adapter
    Adapter --> BrowserDB
    Adapter -. fallback when needed .-> Fallback
    HTML --> SW
    SW --> Cache
```

The browser application is loaded through one deferred module entry point. The two theme scripts are a deliberate exception: they remain synchronous classic scripts in the document head so the saved/system theme can be applied before the first paint. The Service Worker is also a separately generated classic script.

### Architectural style

- **Native ESM, without bundling:** dependencies are explicit static `import`/`export` statements. The build discovers and precaches the transitive static import graph.
- **Dependency-injected controllers:** the composition root passes models, view functions, state accessors, DOM helpers, persistence services, and callbacks into controller factories.
- **DOM-based views:** the view layer builds and updates browser DOM rather than rendering through a component framework.
- **Local-first persistence:** feature stores use a shared storage adapter; UI/domain modules do not open IndexedDB directly.
- **Test-only hooks are opt-in:** test bridges are guarded by `window.__HT_TEST__ === true` and stripped from the production PWA build.

## 4. Source tree and module responsibilities

| Path | Responsibility |
|---|---|
| `index.html` | Document shell, security policy, navigation, dialogs, unlock UI, and module entry |
| `app-entry.js` | Minimal root module that imports `src/app.js` |
| `src/app.js` | Composition root: creates stores/controllers, owns shared application state, loads data, dispatches views, and wires cross-feature actions |
| `src/bootstrap/` | Pre-paint theme definitions and theme application |
| `src/controllers/` | User-action orchestration, asynchronous workflows, lifecycle guards, and isolated feature state |
| `src/models/` | Domain validation, scheduling, task transitions, statistics, and pure calculations |
| `src/views/` | Feature-specific DOM rendering for Today, Stats, Settings, forms, calendar, backups, vault unlock, and To-Do |
| `src/stores/` | IndexedDB adapter and persistence stores for activity, goals, tasks, custom lists, and backups |
| `src/utils/` | Cryptography, bounded JSON parsing, date keys, exports, diagnostics, contrast, lifecycle helpers, and storage error handling |
| `src/data/` | Built-in starter packs |
| `assets/css/` | Product styles and accessibility contrast overrides |
| `assets/icons/` | SVG, iOS, Android, and maskable app icons |
| `manifest.json` | PWA name, scope, start URL, display mode, icon set, shortcuts, and screenshots |
| `sw.js` | Service Worker template; the build injects versioned cache metadata and precache assets |
| `release-version.mjs` | Source development version module; production build emits the package version |
| `scripts/` | PWA builder, module-graph scanner, lockfile verifier, timezone test, and deployed-PWA test helpers |
| `tests/` | Model/view/controller, storage, browser, security, privacy, accessibility, PWA, and docs regressions |
| `.github/workflows/` | CI, Pages deployment, security alert inventory, and deployed security posture checks |
| `docs/` | Architecture, data model, operational instructions, ADRs, plans, and troubleshooting |

### Feature ownership

- **Today:** `today-controller.mjs`, `today-controller-state.mjs`, `today-model.mjs`, and `today-view.mjs`. It displays scheduled habits and due/overdue tasks in time-slot panels.
- **To-Do:** `todo-controller.mjs`, `todo-controller-state.mjs`, `todo-model.mjs`, `todo-store.mjs`, `todo-view.mjs`, and `todo-form-view.mjs`. Recurring tasks create a next occurrence only after the current occurrence is completed.
- **Stats:** `stats-controller.mjs`, `stats-controller-state.mjs`, `stats-model.mjs`, and `stats-view.mjs`. Habit statistics are calculated from schedules/activity; the reliability overview includes per-Build-habit trends over 12 completed weeks. Historical weeks use the current saved schedule because prior schedule revisions are not persisted. The Tasks tab is a separate task-count summary.
- **Habit creation/editing:** `habit-form-controller.mjs`, `habit-form-model.mjs`, and `habit-form-view.mjs`.
- **Habit calendar and tracked entries:** `habit-detail-controller.mjs`, `habit-detail-view.mjs`, and `calendar-history-model.mjs`.
- **Custom reusable lists:** `custom-list-controller.mjs`, `custom-list-model.mjs`, `custom-list-store.mjs`, and `custom-list-view.mjs`.
- **Settings:** `settings-controller.mjs`, `settings-model.mjs`, and `settings-view.mjs`.
- **Backup/restore:** `backup-controller.mjs`, `backup-store.mjs`, `backup-inspector.mjs`, `backup-crypto.mjs`, and `backup-view.mjs`.
- **Startup/device vault:** `application-startup-controller.mjs`, `protected-storage-controller.mjs`, and `vault-unlock-view.mjs`.

## 5. Application startup and request flow

The normal startup path is:

1. The browser parses `index.html`.
2. The synchronous theme registry and theme application scripts run before first paint.
3. The browser loads `app-entry.js` as a module; it imports `src/app.js`.
4. Once the DOM is ready, `src/app.js` starts `ApplicationStartupController`.
5. The startup controller starts the protected-storage lifecycle and awaits storage initialization.
6. If a local device vault is enabled, the protected-storage controller asks the user to unlock it. If the original protected storage is unavailable, startup fails closed rather than opening an unencrypted fallback copy.
7. After storage is ready, `init()` loads/sanitizes application metadata, migrates supported legacy records, loads preferences, prepares backup checks, registers UI listeners, and renders the selected view.
8. The app starts vault auto-lock/day-rollover monitoring and registers the Service Worker.
9. `window.HabitAppReady` is set to the startup promise for automated browser readiness checks.

### User action flow

A typical habit completion travels through these boundaries:

```mermaid
sequenceDiagram
    actor User
    participant View as Today view
    participant Controller as Today / Habit Detail controller
    participant Model as Today model
    participant Store as Activity / storage store
    participant DB as IndexedDB

    User->>View: Tap completion control
    View->>Controller: Completion callback
    Controller->>Model: Plan toggle with date/schedule/rest-day selectors
    Model-->>Controller: Validated transition plan
    Controller->>Store: Save month/activity state
    Store->>DB: Commit asynchronously
    DB-->>Store: Transaction result
    Store-->>Controller: Persisted result
    Controller->>View: Rerender and status feedback
```

The view is responsible for presentation, the controller coordinates the transition, the model validates/calculates domain behavior, and the store/adapter persists it. A view should not bypass this path by writing directly to IndexedDB or storage keys.

### Rendering and lifecycle

The main `render()` dispatcher clears the `#view` container and delegates to the active feature controller or view. Shared modal focus restoration and view scroll/observer lifecycles are implemented in utilities. Controllers use active/disposed guards for event callbacks and post-`await` work so detached UI does not continue to mutate application state.

## 6. Persistence and data model

### Storage adapter

`src/stores/storage.mjs` exports `createIndexedDBStorage()`. The production adapter uses:

- IndexedDB database: `habit-tracker-data`.
- Database version: `1`.
- Object store: `records`, keyed by `key`.
- An in-memory cache for the synchronous key/value-style interface used by the existing application modules.
- Asynchronous persistence, pending-write tracking, `flush()`, and transactional `applyBatch()` for multi-key updates.
- `BroadcastChannel` when available to propagate app storage mutations and vault-state changes between tabs.

IndexedDB is the normal production backend. If it cannot be initialized, the adapter uses the scoped localStorage compatibility fallback where it is safe to do so; an in-memory backend is the last-resort non-persistent state. Backend state is exposed by the adapter.

**Fail-closed exception:** if the browser contains a marker for a protected IndexedDB vault but the original IndexedDB data is unavailable, the app does not silently open an unprotected localStorage copy. It reports that the original protected storage is unavailable.

The small `ht:theme:v1` localStorage record is separate from the app data store. It exists so the pre-paint theme bootstrap can apply appearance before IndexedDB/application startup completes.

### Important record namespaces

| Key or prefix | Purpose |
|---|---|
| `ht:meta:v1` | Main app metadata, habit definitions, and preferences; current app data schema version is 34 |
| `ht:d:<habitId>:YYYY-MM` | Legacy monthly binary-completion bitmask retained for compatibility/fallback during the activity transition |
| `ht:a:<habitId>:YYYY-MM` | Validated monthly activity bucket (activity schema v1), containing daily completed/partial/skipped entries and tracked values |
| `ht:g:<habitId>:YYYY-MM` | Goal event bucket (schema v1) for Break occurrences and Reduce measurements |
| `ht:n:<...>` | Per-record note namespace |
| `ht:todo:v1` | Dedicated To-Do task list |
| `ht:custom_lists:v1` | User-created reusable lists and configured quantity presets |
| `ht:autobackup_1`, `ht:autobackup_2` | Latest and previous local automatic backup snapshots |
| `ht:autobackup_time`, `ht:backup_failed` | Backup timestamp and degraded/failure marker |
| `ht:theme:v1` | Small localStorage theme/bootstrap preference cache |

Activity and goal stores validate record shape, identifiers, date/month consistency, values, event types, and size/count limits before accepting persisted/imported records. Calendar date keys use local calendar dates in `YYYY-MM-DD` format; the project runs a timezone matrix to catch date-boundary regressions.

### Habit activity versus goal events

The app supports three tracking modes: binary completion, quantitative targets, and duration targets. Binary completion continues to use the existing completion compatibility path while structured activity records provide daily status and measured value/duration data. The Stats model derives scheduled opportunities from the habit schedule; a missing activity entry is not itself written as a synthetic “missed” event.

Goal direction is separate from tracking mode:

- **Build:** complete a scheduled habit and evaluate its SLO-style target.
- **Break:** record occurrences and optional context/trigger information.
- **Reduce:** record measurements and compare usage with a daily or weekly limit.

Goal events are stored separately from daily completion activity so Break/Reduce events do not overwrite or masquerade as binary completion history.

## 7. Backups and encryption

The application supports JSON export/import, optional encrypted JSON export, CSV export, calendar `.ics` export, local automatic snapshots, backup inspection, and restore.

The backup store serializes writes through a queue. Before generating a snapshot, it flushes pending app writes. It commits the latest snapshot first; timestamp updates and previous-slot rotation are best-effort follow-up operations. This makes a successful latest snapshot the main safety boundary even when metadata or rotation encounters a quota error.

Imports treat input as untrusted:

- JSON parsing is bounded by file size, nesting depth, and token count.
- Imported records are sanitized against current model/store schemas.
- Restore is preceded by a safety snapshot/confirmation flow.
- Encrypted JSON exports use Web Crypto AES-GCM with PBKDF2-HMAC-SHA-256 key derivation; older supported backup formats remain readable.
- New encrypted JSON exports use format version 3, with AES-GCM additional authenticated data (AAD) binding the backup context and cryptographic header. Version 2 and pre-versioned legacy exports remain readable with their historical parameters.

### Optional device vault

The device vault is a separate optional feature from encrypted backup files. When enabled, app-owned records are encrypted before they are written to persistent storage. The current vault uses PBKDF2-HMAC-SHA-256 (600,000 iterations) to derive an AES-GCM key. Per-record authenticated additional data binds ciphertext to its storage key.

The vault locks after five minutes of inactivity and immediately when the page is hidden/page-hidden. Locking blocks new reads/writes, clears application-owned plaintext cache/key references, waits briefly for outstanding writes, and reloads into the unlock flow. The passphrase is not transmitted or recoverable by the app. Losing it means losing access to the protected local records; maintain a separate encrypted export.

Device-vault encryption does not protect data while the app is unlocked from malicious same-origin scripts, browser extensions, malware, or someone using the unlocked device.

For operational recovery steps, see [Backup and Restore](backup-and-restore.md) and [Encrypted Backup Format](encrypted-backup-format.md).

## 8. PWA build, offline behavior, and updates

### Build process

Run `npm run build:pwa` (or `npm run build`). The custom build in `scripts/build-pwa.cjs`:

1. Reads `index.html`, the manifest, stylesheet references, icons, and asset references.
2. Parses the application module entry and walks its transitive static ESM graph using Espree in `scripts/module-graph.cjs`.
3. Resolves only relative same-origin `.js`/`.mjs` imports within the site root. Literal dynamic imports with string-literal specifiers are included in the offline precache graph; computed specifiers, import options, bare package imports, unresolved files, and path traversal are rejected.
4. Discovers CSS URLs/imports and manifest icons/screenshots/shortcuts.
5. Computes a SHA-256 fingerprint across the discovered assets.
6. Generates a cache name in the form `habit-tracker-v<semver>-<fingerprint>`.
7. Writes a clean `_site/` output, injects the complete precache list into the Service Worker, emits the production `release-version.mjs`, and strips test-only hooks from production modules.

There is no JavaScript bundling/transpilation step. The generated `_site/` directory is a deploy artifact; do not commit or hand-edit a cache counter.

### Service Worker behavior

- Install waits for the generated app-shell assets to be fetched and validated before the worker can finish installing.
- The active worker is pinned to its versioned cache. Navigation serves the cached app shell first when available; if no trusted shell exists, it makes a bounded network attempt and returns a clear 503 response if no valid shell can be obtained.
- Same-origin static assets use cache-first behavior; successful network responses can be added to the active cache.
- Cache management only touches Habit Tracker cache names and removes older app versions after activation/claim.
- The worker validates status, origin/scope, response content type, and cache-control conditions before caching resources.

The app cannot provide true offline-first access on the very first uncached visit. Offline use becomes available after the first successful load and service-worker precache.

### Update lifecycle

A newly installed worker is detected and the app presents an update action. When the user refreshes, the application flushes pending storage writes before reloading. On worker controller change, an already-controlled page follows the same flush-before-reload path so that an update does not interrupt pending saves.

## 9. Security and privacy boundaries

### Read-only Scriptable widget export

The app exposes a separate `WidgetSnapshotModel` projection for the optional Scriptable iPhone companion. It is generated from the current in-memory habit list and the canonical schedule, rest-day, completion, weekly-target and range-count selectors. The projection includes only active Build habit display names, sanitized hex colors, daily/weekly progress, the local date and timezone. It is never persisted by the PWA and does not use the full backup store. On iOS, the controller invokes `navigator.share()` synchronously from the Settings row action so the native share sheet retains transient user activation. A direct JSON download is the fallback where file sharing is unavailable.

The Scriptable side imports a user-selected file into its own local documents directory after schema validation, preview and explicit confirmation. Widget rendering only reads that file. There is no network sync, cloud account, shared storage, credential, or write path back into the PWA. The imported widget snapshot is stale until the user exports and imports a replacement; iOS may defer widget refreshes. See [Backup and restore](backup-and-restore.md) for the payload fields and privacy implications.


Security controls present in the repository include:

- Same-origin Content Security Policy in the HTML shell; inline script attributes and style attributes are prohibited.
- Theme values are validated before applying CSS custom properties.
- User content and imported records are sanitized/validated; bounded JSON parsing limits input resource consumption.
- Service Worker fetch/cache handling is restricted to the app's own origin/scope and validates cacheable responses.
- Storage writes and backup/restore operations use transaction/batch boundaries and error handling.
- Test-only APIs are guarded and removed from production builds.
- CI uses read-only repository permissions by default, full-SHA action pins, and `persist-credentials: false` on checkout.
- Dependency audit, Gitleaks, lint, model/controller/storage/PWA regression tests, and a three-engine browser smoke matrix run in CI.
- A scheduled/manual workflow inventories Dependabot and code-scanning alerts; another checks deployed host security posture after Pages deployments.

### Important GitHub Pages limitation

The current production host is direct GitHub Pages. GitHub Pages does not support repository-level arbitrary HTTP response-header configuration. The HTML CSP meta element cannot enforce response-header directives such as `frame-ancestors`, and a meta tag cannot replace `X-Frame-Options`.

Therefore, do **not** describe the current direct Pages deployment as having effective response-header anti-clickjacking protection. The local Express server adds response headers for local use, but those headers do not apply to the GitHub Pages production response. The repository's [deployed host security decision](DEPLOYED_HOST_SECURITY.md) records this limitation and the future option of moving to a header-capable host/edge. Such a move changes the origin; users would need to export and restore local data because browser storage is origin-scoped. A separate, opt-in Cloudflare Pages build path is prepared with `npm run build:cloudflare`; it copies `hosting/cloudflare/_headers` into `_site` only for that provider. The active `.github/workflows/pages.yml` continues to use `npm run build:pwa`, so the current GitHub Pages artifact and production origin are unchanged. See the [Cloudflare evaluation, staging checks and origin-migration runbook](DEPLOYED_HOST_SECURITY.md#recommended-header-capable-target-cloudflare-pages).

The app sends no habit content to an application backend and includes no analytics/tracking service. The browser necessarily communicates with the same-origin host to load/update the static site and assets.

## 10. CI/CD and release process

### Continuous integration

`.github/workflows/ci.yaml` runs on pull requests and pushes to `main`. It has parallel quality and browser jobs, followed by a stable aggregate check named `lint`.

| Job | Main work |
|---|---|
| `quality` | `npm ci`, lockfile verification, ESLint, `npm audit --audit-level=high`, Gitleaks, `npm test`, generated PWA build |
| `browser-compatibility (chromium)` | Playwright smoke; browser-backed unit tests, IndexedDB/storage, axe accessibility, clean-build/offline PWA checks |
| `browser-compatibility (firefox)` | Shared Playwright smoke suite |
| `browser-compatibility (webkit)` | Shared Playwright smoke suite |
| `demo-assets` | Real app screenshots and short product-tour GIF; non-blocking on pushes to `main` |
| `lint` | Stable branch-protection gate requiring successful quality and all three browser engines |

The workflow runs on Ubuntu 24.04 and Node.js 24. Third-party GitHub Actions are pinned to full commit SHAs. Checkout uses `persist-credentials: false`. Pull-request jobs are read-only apart from the scoped read permission needed by secret scanning.

### GitHub Pages deployment

`.github/workflows/pages.yml` runs for qualifying pushes to `main` and manual dispatch:

1. Installs the locked dependencies.
2. Runs lockfile verification and the complete `npm test` suite.
3. Generates the `_site/` artifact.
4. Validates the generated app shell, manifest, worker, and production version.
5. Uploads the Pages artifact.
6. A separate `deploy` job, with narrowly scoped Pages deployment permissions, publishes the artifact.
7. A post-deploy acceptance job installs Chromium and exercises the actual deployed PWA.

Build/test jobs do not receive deployment write permissions. Pages deployment permissions are isolated to the deployment job and the `github-pages` environment.

### Release version

Update the semantic version in `package.json` for a product release. The PWA build derives the production version asset and service-worker cache name. Do not manually bump cache names in `sw.js` or edit the generated production version module.

## 11. Local development setup

### Prerequisites

- Git.
- Node.js 24 recommended (the project also declares support for `^20.19.0`, `^22.13.0`, and `>=24`).
- npm included with Node.
- A modern browser. Chromium is needed for browser-backed tests; Firefox and WebKit are needed to reproduce the full CI browser matrix.

Check the installed toolchain:

```sh
node --version
npm --version
git --version
```

### Clone and install

```sh
git clone https://github.com/ashutoshchopde/habit-tracker.git
cd habit-tracker
npm ci
```

Use `npm ci`, not `npm install`, for a reproducible checkout. If you intentionally change dependencies, edit `package.json` and regenerate/commit `package-lock.json` with npm; then run `npm run test:lockfile`.

### Start the local app

The recommended developer command builds the PWA output and starts the repository's Express static server:

```sh
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

The command is equivalent to `npm run build` followed by `node server.js`. The server binds to loopback by default. To change the port:

```sh
PORT=4173 npm run dev
```

To deliberately expose the local server to other interfaces (for example, a trusted LAN test device):

```sh
HOST=0.0.0.0 PORT=4173 npm run dev
```

Only use `HOST=0.0.0.0` on a network you trust. The server is a development/static host, not a hardened internet-facing production service.

You can also serve the source tree with Python for a lightweight static preview:

```sh
python3 -m http.server 4173
```

Then open [http://localhost:4173](http://localhost:4173). Use an HTTP server rather than opening `index.html` with `file://`; Service Workers and PWA behaviors require a secure context (localhost qualifies).

### Useful development cycle

1. Make a focused change in the appropriate model/controller/view/store.
2. Add or update the closest deterministic test.
3. Run the focused test while iterating.
4. Run `npm run lint`, `npm test`, and `npm run build:pwa`.
5. Run browser-backed checks for UI, persistence, accessibility, or PWA changes.
6. Review the generated build and actual PR CI before merging.

The application has no bundler or hot-module replacement. After changing source, reload the browser; use the update flow or clear the local dev site's Service Worker/cache when testing install/update behavior.

## 12. Validation commands

### Routine quality checks

```sh
npm run test:lockfile
npm run lint
npm test
npm run build:pwa
```

`npm test` includes model coverage, unit suites, security/privacy, PWA, timezone matrix, documentation, backup cryptography, and deployment-safety regressions. Current model coverage thresholds are 70% lines, 70% functions, and 60% branches for the model modules in the configured coverage run.

### Browser-backed checks

Install the Chromium browser and Linux dependencies:

```sh
npx playwright install --with-deps chromium
```

Then run:

```sh
npm run test:unit-browser
npm run test:smoke
npm run test:storage
npm run test:a11y
```

Run the shared smoke suite against each supported engine:

```sh
npx playwright install chromium firefox webkit
PLAYWRIGHT_BROWSER=chromium npm run test:smoke
PLAYWRIGHT_BROWSER=firefox npm run test:smoke
PLAYWRIGHT_BROWSER=webkit npm run test:smoke
```

The `test:unit-browser`, storage integration, and axe suites are deliberately run once in the Chromium CI job, not repeated for every browser engine.

### Optional demo GIF generation

The screenshot/GIF pipeline uses Python 3.12 and a hash-pinned Pillow dependency. It is not needed to run or test the browser app. To reproduce the GIF step:

```sh
python3.12 -m venv .venv-gif
. .venv-gif/bin/activate
python -m pip install --require-hashes -r requirements-gif.txt
python tests/build-demo-gif.py
deactivate
```

Do not install Pillow globally for the application; it is only used for demo media generation.

## 13. Troubleshooting

| Symptom | Likely cause / next check |
|---|---|
| `npm ci` reports that package.json and package-lock.json are out of sync | Regenerate the lockfile using npm after a deliberate package change, commit both files, and run `npm run test:lockfile`. |
| Service Worker behavior is missing when opened from `file://` | Use `npm run dev` or another local HTTP server on localhost. |
| Offline first launch fails | A first load must reach GitHub Pages/local server and complete the Service Worker installation/precache. Test offline only after a successful online install. |
| A source module works online but fails offline after build | Check static imports and `scripts/module-graph.cjs`; dynamic imports are currently rejected because they have no static precache contract. |
| A local page keeps showing an older version | Check the active Service Worker, cache version, update banner, and controllerchange reload. For clean-install tests use a fresh browser context/profile. |
| Stored data does not appear in a different browser/device | Browser persistence is origin/profile-local. Use JSON export/import; there is no cloud sync. |
| A vault cannot be unlocked | Check the original browser profile/storage and the exact passphrase. The app does not recover a lost vault passphrase. Do not bypass the fail-closed storage check with a plaintext fallback. |
| The deployed host audit reports missing response headers | Direct GitHub Pages cannot be configured with arbitrary response headers. See [deployed host security](DEPLOYED_HOST_SECURITY.md); do not add an ineffective meta-header workaround. |

For detailed historical CI failure patterns, use [Build and CI Troubleshooting](BUILD_TROUBLESHOOTING.md). For physical Safari/iPhone/Android and assistive-technology validation, see [Browser Compatibility](browser-compatibility.md) and [Accessibility Testing](accessibility-testing.md).

## 14. Current architectural status and known limitations

This is a description of what exists today, not a claim that every planned decomposition is complete.

- The browser runtime has moved to native ES modules with a single module entry point and statically discoverable import graph.
- Feature controllers, models, views, stores, and isolated controller state modules exist for the major product areas.
- `src/app.js` remains a large composition root (roughly 3,800 lines and 157 KB at this review). It still owns shared application state, persistence coordination, helpers, and extensive controller wiring. Further decomposition is an active engineering priority documented in `docs/planning/plan.md`.
- The two pre-paint theme scripts and the generated classic Service Worker are intentional classic-script boundaries.
- Literal same-origin dynamic ESM imports are supported when their specifier is a string literal. They defer module evaluation until needed, but their files remain part of the install-time offline precache. Computed specifiers and import options remain unsupported.
- CI validates Chromium, Firefox, and Playwright WebKit. Playwright WebKit is a Safari-engine signal, not a substitute for real iPhone Safari or installed-PWA testing.
- Automated axe results do not constitute VoiceOver/TalkBack sign-off. Physical-device acceptance, including VoiceOver on iPhone and TalkBack on Android, remains tracked separately.
- Direct GitHub Pages does not provide the response-header anti-clickjacking control described in the host-security decision.

Avoid using older planning snapshots as evidence of current implementation. Treat source, `package.json`, current workflows, and successful CI runs on `main` as the source of truth.

## 15. Related documentation

- [Quick Start](quick-start.md) — first-use walkthrough.
- [Storage Architecture](storage-architecture.md) — storage adapter and record persistence details.
- [Activity Data Model](activity-data-model.md) — activity records, goal events, and progress semantics.
- [Backup and Restore](backup-and-restore.md) and [Encrypted Backup Format](encrypted-backup-format.md).
- [Browser Compatibility](browser-compatibility.md) and [Accessibility Testing](accessibility-testing.md).
- [Deployed Host Security](DEPLOYED_HOST_SECURITY.md).
- [Build and CI Troubleshooting](BUILD_TROUBLESHOOTING.md).
- [ADR-0001: Native ES Modules Without Bundling](adr/0001-native-es-modules-without-bundling.md).
- [Active engineering plan](planning/plan.md).
- [Contributing Guide](../CONTRIBUTING.md).
