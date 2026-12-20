# Contributing to Habit Tracker

Thank you for helping improve Habit Tracker! The project is intentionally lightweight and uses vanilla HTML, CSS, and JavaScript. Contributions should keep the app fast, accessible, and privacy-first.

## Local development

1. Clone the repository and open its root directory:

   ```sh
   git clone https://github.com/ashutoshchopde/habit-tracker.git
   cd habit-tracker
   ```

2. Start a local HTTP server:

   ```sh
   python3 -m http.server 4173
   ```

3. Open http://localhost:4173 in your browser. Opening `index.html` through `file://` prevents service-worker and full PWA behavior from working.

4. For a realistic walkthrough, open **Settings → Load sample data** in a separate browser profile.

## Install and run the checks

The project requires Node.js `^20.19.0`, `^22.13.0`, or `>=24`. CI runs Node.js 24.

Install the exact dependency graph committed in `package-lock.json`:

```sh
npm ci
npx playwright install chromium
```

On Linux, install Chromium's operating-system dependencies as well:

```sh
npx playwright install --with-deps chromium
```

Run the fast, browser-independent quality checks:

```sh
npm run test:lockfile
npm run lint
npm test
npm run build:pwa
```

`npm test` runs the lockfile consistency check first, followed by model/view tests that do not launch a browser, security and privacy regressions, PWA/build checks, the three-zone date matrix (Asia/Kolkata, America/Los_Angeles and Pacific/Auckland), documentation assertions, and encrypted-backup cryptography tests.

Browser-backed checks are deliberately separated so Chromium-only integration suites run once rather than once per browser:

```sh
npm run test:unit-browser
npm run test:smoke
npm run test:storage
npm run test:a11y
```

The shared smoke suite runs in Chromium, Firefox and Playwright WebKit in CI. `test:unit-browser`, storage integration and axe accessibility auditing run once in the Chromium matrix job. The smoke harness also invokes the built-in `?selftest=1` checks and asserts that application flows do not invoke native blocking browser dialogs.

The required branch-protection status check remains named **`lint`**. It aggregates the quality job and all three browser engines, which execute in parallel. Screenshot capture and Python/Pillow GIF generation run separately on pushes to `main`; they are non-blocking and do not delay pull-request merges.

The security suite checks CSP requirements, safe DOM construction, IndexedDB/storage boundaries, service-worker origin/cache boundaries, immutable workflow action pins, read-only CI permissions, secret scanning and lockfile consistency. The PWA regression suite compares the generated service-worker precache with the assets referenced by the HTML and manifest, and verifies the generated release-version asset.

See the [Build and CI Troubleshooting Guide](docs/BUILD_TROUBLESHOOTING.md) for failure triage and the [accessibility testing guide](docs/accessibility-testing.md) for axe coverage and remaining physical-device checks.

## Cross-browser and real-device testing

Run a particular browser engine locally after installing it:

```sh
npx playwright install chromium firefox webkit
PLAYWRIGHT_BROWSER=chromium npm run test:smoke
PLAYWRIGHT_BROWSER=firefox npm run test:smoke
PLAYWRIGHT_BROWSER=webkit npm run test:smoke
```

Playwright WebKit is a useful Safari-engine signal, not a substitute for native Safari. Physical iPhone Safari, installed iPhone PWA, Android Chrome, and assistive-technology checks must be recorded separately. See [the Browser Compatibility and Real-Device Test Plan](docs/browser-compatibility.md).

## Project conventions

- **Keep the app lightweight:** avoid frameworks, build steps, and runtime dependencies unless there is a clear, documented reason.
- **Keep dependencies locked:** always commit `package.json` and `package-lock.json` together, install with `npm ci`, keep runtime server dependencies such as `express` in `dependencies` (not `devDependencies`), and verify with `npm run test:lockfile`.
- **Respect the privacy model:** do not add analytics, third-party tracking, or third-party network calls. Keep application data local unless a feature is explicitly designed, documented, and reviewed otherwise.
- **Understand service-worker traffic:** `sw.js` makes same-origin requests to load or refresh navigation and cached assets. Do not describe the entire application as making no network requests.
- **Prevent XSS:** do not pass user-controlled strings to `innerHTML`. Prefer DOM APIs, `textContent`, and the `el()` helper in `src/app.js`.
- **Validate imported data:** treat backup and theme files as untrusted input; reject unexpected shapes, unsafe CSS values, and oversized files.
- **Use one release version:** update the semantic app version in `package.json` for a release. `npm run build:pwa` derives the cache name, precache asset list, and visible release-version asset; do not hand-edit a cache counter or duplicate product-version constants.
- **Preserve filename casing:** use the exact existing filenames to avoid cross-platform checkout issues.
- **Keep test hooks opt-in:** browser unit-test helpers must remain unavailable unless `window.__HT_TEST__ === true`.

## Screenshots and short demos

Genuine captures from the running app are more useful than mockups. To prepare them:

1. Run the app locally and load the sample data from Settings.
2. Capture the Today view, Stats heatmap, and Settings/theme screens on phone and desktop sizes.
3. Keep personal data, browser notifications, and unrelated desktop content out of captures.
4. Save optimized images under `docs/screenshots/` and reference them with relative Markdown paths.
5. Keep demo GIFs short and focused on one workflow.

Do not add an image and describe it as an app screenshot unless it was captured from the actual application.

## Before opening a pull request

- Run `npm ci`, `npm run test:lockfile`, `npm run lint`, `npm test`, and `npm run build:pwa`.
- Commit `package.json` and `package-lock.json` together whenever dependencies or the package version change, keeping `express` in production `dependencies`.
- Run `npm run test:smoke` in Chromium when changing app, CSS, navigation or PWA behavior.
- Check the diff for accidental secrets and credentials before pushing.
- Check light/dark themes, a narrow/mobile viewport, and a desktop viewport.
- Verify offline behavior after the app has been loaded and cached when changing PWA resources.
- Add or update automated tests for bug fixes and user-facing behavior.
- Include a concise summary, motivation, and exact test evidence in the pull request.

## Where to discuss ideas

Use GitHub Discussions for open-ended feature ideas and usage questions. Use GitHub Issues for reproducible bugs and tracked implementation work.

## Good first contributions

Focused browser tests, accessibility improvements, responsive-layout fixes, documentation, translations, and reproducible bug fixes are excellent starting points.

Thank you for helping make Habit Tracker better!
