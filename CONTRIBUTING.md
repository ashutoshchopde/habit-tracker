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

3. Open http://localhost:4173 in your browser.

   Opening `index.html` through `file://` will prevent service-worker and full PWA behavior from working.

4. For a realistic walkthrough, open **Settings → Load sample data**, then explore Today, Stats, and the theme settings. Use a separate browser profile so personal data is not mixed with demo data.

## Run the tests

See the [Build and CI Troubleshooting Guide](docs/BUILD_TROUBLESHOOTING.md) for previously encountered failures, root causes, CI workflow details, and the pre-push checklist.

The project requires Node.js `^20.19.0`, `^22.13.0`, or `>=24` (the supported runtimes required by ESLint 10). CI runs on Node.js 24.

Install the exact project development dependencies from the committed npm lockfile:

```sh
npm ci
npx playwright install chromium firefox webkit
```

On Linux, install Chromium's operating-system dependencies as well:

```sh
npx playwright install --with-deps chromium
```

Run the same package-managed checks used by CI:

```sh
npm run lint
npm test
npm run build:pwa
```

The complete test command includes pure-model coverage thresholds, unit tests, storage integration tests, accessibility auditing, the Asia/Kolkata / America/Los_Angeles / Pacific/Auckland date matrix, PWA regressions, security/privacy engineering-control tests, and documentation checks. The full Playwright smoke suite is kept separate as `npm run test:smoke` and runs once per browser-engine matrix entry in CI. The PWA build writes a deployable site to `_site/` with a generated service-worker precache and release-version asset.

The security suite checks CSP requirements, safe DOM construction, service-worker origin/cache boundaries, immutable workflow action pins, read-only CI permissions, secret scanning, and repository ownership configuration. The browser smoke suite starts its own local HTTP server and exercises key UI flows, persistence, import/export, keyboard and responsive behavior, and offline app-shell loading.

Every pull request runs parallel code-quality/secret scanning, the required test suite, and the Playwright smoke suite in Chromium, Firefox, and WebKit. The stable required `lint` check aggregates all of those results. The main-branch ruleset requires that check before merge. Do not bypass or rename the `lint` job without updating the repository ruleset and these tests.

The axe-core audit is a test-only dependency and is not loaded by the application. See [the accessibility test and manual validation backlog](docs/accessibility-testing.md) for its coverage, colour-contrast caveat, and deferred physical-device screen-reader checks.

The app also has a built-in functional self-test. With the local server running, open:

```text
http://localhost:4173/?selftest=1
```

## Cross-browser and real-device testing

The required Chromium smoke suite runs with the main CI gate. Pull requests also run the same shared smoke suite in Firefox and Playwright WebKit through a browser matrix. Run an engine locally with:

```sh
PLAYWRIGHT_BROWSER=firefox npm run test:smoke
PLAYWRIGHT_BROWSER=webkit npm run test:smoke
```

Install the selected browser first with `npx playwright install chromium firefox webkit`. The harness defaults to Chromium when the environment variable is not set.

See [the Browser Compatibility and Real-Device Test Plan](docs/browser-compatibility.md) for the physical-device checklist, offline/PWA lifecycle steps, accessibility checks, and a results template. Playwright WebKit is not a substitute for testing native Safari; physical iPhone Safari, installed iPhone PWA, and Android Chrome checks must be recorded separately.

## Project conventions

- **Keep the app lightweight:** avoid frameworks, build steps, and runtime dependencies unless there is a clear, documented reason.
- **Respect the privacy model:** do not add analytics, third-party tracking, or third-party network calls. Keep application data local unless a feature is explicitly designed, documented, and reviewed otherwise.
- **Understand service-worker traffic:** `sw.js` makes same-origin requests to load or refresh navigation and cached assets. Do not describe the entire application as making no network requests.
- **Prevent XSS:** do not pass user-controlled strings to `innerHTML`. Prefer DOM APIs, `textContent`, and the `el()` helper in `app.js`.
- **Validate imported data:** treat backup and theme files as untrusted input; reject unexpected shapes, unsafe CSS values, and oversized files.
- **Use one release version:** update the semantic app version in `package.json` for a release. `npm run build:pwa` derives the cache name, precache asset list, and visible release-version asset; do not hand-edit a cache counter or duplicate product-version constants.
- **Preserve filename casing:** use the exact existing filenames to avoid cross-platform checkout issues.
- **Keep test hooks opt-in:** browser unit-test helpers must remain unavailable unless `window.__HT_TEST__ === true`.

## Screenshots and short demos

Genuine captures from the running app are more useful than mockups. To prepare them:

1. Run the app locally and load the sample data from Settings.
2. Capture the Today view with a mix of completed and pending habits, the Stats heatmap, and the Settings/theme screens.
3. Capture at least one phone-sized viewport and one desktop-sized viewport.
4. Keep personal names, browser notifications, open tabs, and unrelated desktop content out of the capture.
5. Save optimized images under `docs/screenshots/` and reference them with relative Markdown paths.
6. Keep a demo GIF short and focused on one workflow; reduce its dimensions and frame rate so it loads quickly in the README.

Do not add an image and describe it as an app screenshot unless it was captured from the actual application.

## Before opening a pull request

- Run `npm run lint`, `npm test`, and `npm run test:smoke` when changing app or CI code.
- Check the diff for accidental secrets and credentials before pushing.
- Run the built-in self-test at `?selftest=1`.
- Check light and dark themes, a narrow/mobile viewport, and a desktop viewport.
- Verify offline behavior after the app has been loaded and cached when changing PWA resources.
- Add or update automated tests for bug fixes and new user-facing behavior.
- Include a concise summary, motivation, and exact testing notes in the pull request.
- Include screenshots or a short recording for visible UI changes when practical, using demo data only.

## Where to discuss ideas

Use GitHub Discussions for open-ended feature ideas, usage questions, and examples of how you use the app. Use GitHub Issues for reproducible bugs and implementation work that needs to be tracked. The Ideas and Q&A discussion forms are in `.github/DISCUSSION_TEMPLATE/`; the repository owner must enable Discussions and create matching categories before those forms appear.

## Good first contributions

Focused browser tests, accessibility improvements, responsive-layout fixes, documentation, translations, and reproducible bug fixes are excellent starting points.

Thank you for helping make Habit Tracker better!
