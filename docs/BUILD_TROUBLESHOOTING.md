# Build and CI Troubleshooting Guide

> **Purpose:** Record build failures and test-authoring pitfalls found during recent development, with checks that help prevent them from recurring.
>
> **Last updated:** 18 December 2026  
> **Verified baseline:** CI redesign is being validated from the current `main` baseline; use the pull request's exact workflow runs as the merge evidence.

This guide is a development checklist, not a guarantee that future builds cannot fail. Run the relevant checks after every change and use the actual failing CI step as the source of truth.

## 1. Failures found and fixes

### 1.1 A syntax error in `src/bootstrap/themes.js` stopped the theme registry from loading

**Observed symptom**

The browser smoke test timed out while looking for the built-in **GitHub** theme:

```text
locator.click: Timeout 30000ms exceeded.
waiting for locator('#modal-content').getByText('GitHub', { exact: true })
tests/smoke.cjs:763
```

**Root cause**

The Gruvbox dark palette in `src/bootstrap/themes.js` was missing a comma after `red: '#FC7E6F'` and before the `gradColors` property. The syntax error prevented the entire file from executing, so `window.HABIT_THEMES` was never populated. The missing theme in the picker was a downstream symptom; the actual fault was the JavaScript parse error.

**Fix applied**

- Added the missing comma.
- Added `node --check src/bootstrap/themes.js` to the CI syntax-check command.
- Added a unit regression test asserting that `window.HABIT_THEMES` exists and contains exactly the six expected built-in themes: Catppuccin, Dracula, GitHub, Gruvbox, Nord and Solarized. The test also checks the required light and dark palette objects.

**Prevention**

- Include every executable JavaScript file in the CI syntax-check command, especially data/configuration files loaded by the app.
- When a browser test times out looking for UI populated from a script, check browser console errors and script parsing/loading before changing the locator or increasing its timeout.
- Keep a unit test for each global registry/configuration object and its expected entries.

### 1.2 Default light red failed the WCAG text contrast threshold

**Observed symptom**

The unit-test job failed with:

```text
AssertionError: light default --red must reach 4.5:1 on --bg
```

The failing run had 48 passing tests and one failing test.

**Root cause**

The default light-theme red token `#D32F2F` measured approximately **4.462:1** against the default light background `#F2F2F7`. This is below the required **4.5:1** contrast ratio for normal-sized text.

**Fix applied**

Changed the default light red token to `#C62828`, which measures approximately **5.04:1** against `#F2F2F7`.

**Prevention**

- Do not approve a colour by visual inspection alone. Calculate contrast against every surface on which it is rendered.
- Test text tokens against both page and card/surface backgrounds, in light and dark appearances.
- Keep automated contrast assertions for the default palette and every built-in theme.
- For normal text, enforce at least 4.5:1; for large text, at least 3:1. Apply the appropriate non-text contrast rule to meaningful icons and controls.
- Fix the token or its foreground/background pairing rather than weakening the assertion to make CI green.

### 1.3 Responsive test assertions must use the correct viewport

**Pitfall corrected during test development**

A test that verifies phone-sized behavior must not also assume tablet/desktop layout margins while the browser is still using a narrow phone viewport. That is a test-fixture mismatch, not necessarily a product defect.

**Prevention**

- Separate phone, tablet and desktop assertions into explicit viewport contexts.
- Keep narrow-screen coverage for wrapping, overflow, safe areas and minimum touch targets.
- Keep regular-width margin and wider-layout assertions in a tablet/desktop context.
- Retain the 320pt calendar target check and 44pt minimum interactive target checks.
- When a responsive test fails, inspect the active viewport before changing production CSS.

## 2. Required CI checks

The required workflow is defined in [`.github/workflows/ci.yaml`](../.github/workflows/ci.yaml). It currently runs on Ubuntu 24.04 with Node.js 24 and includes:

1. **Browser compatibility matrix:** Playwright Chromium and WebKit smoke tests.
2. **Syntax check:** `node --check` for application, theme, service-worker and test JavaScript files.
3. **Security lint:** ESLint security rules against application JavaScript.
4. **Critical-function guard:** checks that key application functions have not been accidentally removed.
5. **Security and regression tests:** `tests/security.cjs`.
6. **Secret/history scanning:** Gitleaks scans repository history and pull-request changes.
7. **Unit and browser smoke tests:** `tests/unit.cjs` and `tests/smoke.cjs`.
8. **Accessibility audit:** axe-core WCAG A/AA checks in `tests/accessibility.cjs`.
9. **Evidence generation:** genuine product screenshots and the compact product-tour GIF.

The required `lint` check aggregates the quality job and the complete Chromium/Firefox/WebKit matrix. A skipped or failed required job must cause the aggregate gate to fail.

## 3. Local validation before pushing

Run commands from the repository root. The project currently installs test tooling without adding runtime dependencies to the app:

```sh
npm ci
npx playwright install chromium
```

On Linux, install browser system dependencies with:

```sh
npx playwright install --with-deps chromium
```

Run the core test suites:

```sh
npm run lint
npm test
npm run test:unit-browser
npm run test:smoke
npm run test:storage
npm run test:a11y
```

Run the alternate browser smoke tests when changing shared UI, CSS, navigation or browser-specific behavior:

```sh
npx playwright install firefox webkit
PLAYWRIGHT_BROWSER=firefox npm run test:smoke
PLAYWRIGHT_BROWSER=webkit npm run test:smoke
```

The CI syntax step currently checks these files; keep this list aligned with executable JavaScript added to the project:

```sh
node --check src/app.js
node --check src/bootstrap/themes.js
node --check activity-store.js
node --check forgiving-analytics.js
node --check src/bootstrap/theme.js
node --check sw.js
node --check tests/security.cjs
node --check tests/unit.cjs
node --check tests/smoke.cjs
node --check tests/accessibility.cjs
node --check tests/capture-demo.cjs
```

Also run the built-in app self-test with the local server running:

```text
http://localhost:4173/?selftest=1
```

For the full local development setup and server instructions, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## 4. CI failure triage procedure

When a pull request build fails:

1. Open the failed workflow run and identify the exact job and step. Do not rely only on the overall red/green badge.
2. For a browser timeout, check browser console errors, failed script/network loads and JavaScript syntax before adjusting selectors or timeouts.
3. For a unit assertion, reproduce the focused test locally and inspect the invariant it protects. Do not remove or relax a meaningful regression test just to pass CI.
4. For a contrast failure, measure the foreground/background pair and confirm the token in both appearances and on all relevant surfaces.
5. For a browser-matrix failure, reproduce the same engine locally with the matching `PLAYWRIGHT_BROWSER` value.
6. After fixing the root cause, rerun the focused test, then the full core suite, and finally confirm the new CI run is completely successful.
7. Review generated screenshots/GIF artifacts when the workflow produces them; artifact generation is part of required validation.

Always inspect the latest workflow run for the latest commit. A successful run on an earlier commit does not validate new changes.

## 5. Repository-specific safeguards

- **Do not omit theme/configuration files from syntax checks.** `src/bootstrap/themes.js` is executable JavaScript and must remain in the CI syntax list.
- **Do not use timeouts to hide script-loading failures.** Fix the script error or broken fixture.
- **Do not lower test thresholds to suppress a genuine accessibility regression.**
- **Keep browser tests deterministic.** Use explicit viewport sizes, predictable sample data and isolated browser contexts.
- **Preserve pinned CI actions and least-privilege permissions.** Security tests validate workflow policy; do not replace immutable action commit pins with floating tags or broaden token permissions without review.
- **Keep test dependencies out of production.** Playwright and axe-core are development/CI tooling, not app runtime dependencies.
- **Preserve case-sensitive paths.** File references that work on a case-insensitive workstation may fail on Linux CI.
- **Update PWA versions when cached assets change.** Increment the service-worker cache version in `sw.js` and the app version in `src/app.js`; otherwise installed clients may continue serving stale files and appear not to contain the fix.
- **Add regression coverage with each fix.** A defect is not fully addressed until a test would fail if the same defect were reintroduced.

## 6. Latest verified result for this change set

The final HIG/accessibility PR head was `172a04a53a053e60c5e8d16810a4a25b4d4c50e7`. Workflow run [#315](https://github.com/ashutoshchopde/habit-tracker/actions/runs/49847989496) completed successfully:

- Chromium browser compatibility: passed.
- WebKit browser compatibility: passed.
- Syntax check: passed.
- Security lint and critical-function checks: passed.
- Security policy and regression tests: passed.
- Gitleaks: passed.
- Unit and browser smoke tests: passed.
- Automated WCAG accessibility audit: passed.
- Screenshot and product-tour GIF generation/upload: passed.

PR [#68](https://github.com/ashutoshchopde/habit-tracker/pull/68) was merged. This records the validation of that commit only; every future change must pass its own CI run.
