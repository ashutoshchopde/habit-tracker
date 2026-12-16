# Browser Compatibility and Real-Device Test Plan

This programme separates **automated browser-engine coverage** from **physical-device validation**. Playwright can catch browser-engine regressions, but it does not reproduce every behavior of iOS Safari, an installed iPhone PWA, Android Chrome, device keyboards, platform share sheets, or assistive technology.

## Automated coverage

The GitHub Actions CI workflow runs the shared browser smoke suite in three engines:

| Engine | Automation | Coverage |
|---|---|---|
| Chromium | Required `lint` job | Full smoke suite, including service worker, offline cache, data import/export, accessibility and responsive checks |
| Firefox | `browser-compatibility` matrix job | Same smoke suite using Firefox; phone-sized layout checks use viewport emulation rather than Firefox mobile-device emulation |
| WebKit | `browser-compatibility` matrix job | Same smoke suite using Playwright WebKit |

Run the compatibility suite locally after installing Playwright and the selected browser:

```sh
npm install --no-save --no-audit --no-fund playwright@1.66.0
npx playwright install chromium firefox webkit
PLAYWRIGHT_BROWSER=chromium node tests/smoke.cjs
PLAYWRIGHT_BROWSER=firefox node tests/smoke.cjs
PLAYWRIGHT_BROWSER=webkit node tests/smoke.cjs
```

The default engine is Chromium when `PLAYWRIGHT_BROWSER` is not set. CI pins Playwright 1.66.0 and uses Firefox and WebKit as separate matrix entries so a failure identifies the affected engine. The version includes the upstream WebKit fix for offline service-worker navigation (see [Playwright fix #42894](https://github.com/microsoft/playwright/commit/ea75b9f32ca4120efdfaf8f5b8cfd292f548f197)). The test harness uses a fresh browser context and synthetic data; it does not access a user's personal browser profile.

### Automated accessibility audit

The required Chromium CI job also runs [the automated accessibility checks](accessibility-testing.md) with axe-core against Today, Add Habit, habit detail, Stats, and Settings in light and dark themes. This supplements the Playwright keyboard/name/landmark assertions. Colour-contrast findings are reported as warnings while palette remediation is tracked separately.

### Physical-device validation matrix

These checks must be performed on actual devices. Record the device model, OS version, browser version, date, result, and any issue link. Do not mark a test as passed based only on a Playwright device profile or emulation.

| Platform | Required configuration | Status at plan creation |
|---|---|---|
| iPhone | Safari browser tab | Not yet physically tested |
| iPhone | Installed Home Screen PWA launched standalone | Not yet physically tested |
| Android | Chrome browser tab | Not yet physically tested |
| Android | Installed Chrome PWA launched standalone | Not yet physically tested |
| Desktop | Firefox current stable | Automated in CI; physical/user-machine confirmation pending |
| Desktop | Safari current stable on macOS | Automated WebKit proxy in CI; native Safari confirmation pending |

## Test procedure

Use a fresh test profile or synthetic sample data. Never use personal habit records for destructive backup/restore tests.

### 1. First launch, layout, and navigation

- Open the live application while online and wait for the Today view to finish rendering.
- Check Today, Stats, and Settings navigation.
- Check widths equivalent to 320 px, 360 px, 390 px, tablet, and desktop.
- Confirm there is no horizontal page scrolling, clipped content, or inaccessible fixed navigation.
- Verify light, dark, and system appearance; check text contrast and selected states.

### 2. Habit creation and interaction

- Create a synthetic habit with a Daily schedule and each of Morning, Afternoon, Evening, and Any time in turn.
- Create a second habit with a less common schedule such as specific days.
- Complete and undo habits; reload and verify completion state persists.
- Check keyboard navigation on desktop and touch targets on phones.
- Open and close the Add/Edit Habit and detail dialogs. Verify focus enters, remains inside, and returns to the invoking control.

### 3. Stats and local data

- Load sample data in a dedicated profile.
- Open Stats and inspect monthly/yearly heatmaps, category summaries, per-habit progress, and weekly review.
- Check that dates, labels, charts, and controls remain legible at narrow widths and large text settings.

### 4. Backup and restore

- Export a synthetic JSON backup and confirm the browser can download or share it.
- In a disposable profile, import the JSON and verify habits and completion history are restored.
- Inspect Backup Center and confirm snapshot status labels are understandable.
- Restore only a snapshot marked Verified. Confirm the safety-snapshot warning appears.
- Test encrypted export/import with a temporary test password, then discard the test file.
- Confirm CSV and calendar exports use the expected browser download/share behavior.

**Do not clear a normal profile's site data as part of this test.** Clearing browser/site data can erase all locally stored habits and automatic snapshots.

### 5. Offline and PWA lifecycle

- Visit the app online first and let the service worker install and cache the app shell.
- Close and relaunch the browser/PWA while offline. Confirm the app shell opens and existing synthetic data remains available.
- Reconnect and check that a deployed update is offered or applied according to the app's service-worker update flow.
- On iPhone, verify Share → Add to Home Screen, standalone launch, safe-area spacing, bottom navigation, and return to Safari.
- On Android, verify Chrome's Install app/Add to Home Screen flow and standalone launch.

A first-ever offline visit is not expected to work before the app shell has been cached.

### 6. Native accessibility and platform behavior

The VoiceOver and TalkBack work is intentionally deferred to the manual validation backlog in [Automated Accessibility Checks and Manual Validation Backlog](accessibility-testing.md). When scheduled:

- iPhone: test VoiceOver, Dynamic Type or larger text, keyboard/switch alternatives where available, safe areas, and share/download behavior.
- Android: test TalkBack, font/display scaling, back navigation, touch targets, and Chrome install/share/download behavior.
- Desktop: test keyboard-only navigation and at least one screen reader/browser combination where available.
- Record any differences between native Safari/Chrome and Playwright WebKit/Chromium rather than assuming they are equivalent.

## Result record template

Copy this section for each device/browser test session:

```text
Date:
Tester:
Device and model:
Operating system version:
Browser and version:
Installed PWA (yes/no/not applicable):
Network conditions:
Checks completed:
Result (pass/fail/blocked):
Observed differences:
Reproduction steps:
Screenshot or recording reference:
GitHub issue:
```

## Known limitations

- Playwright WebKit is a useful WebKit engine signal but is not the same as shipping Safari on macOS or iOS.
- Playwright's iPhone device profile is emulation, not a physical iPhone and not proof of iOS standalone-PWA behavior.
- Firefox does not use the same mobile-device emulation path as Chromium/WebKit in this suite; mobile layout is tested at phone-sized viewport widths.
- Installed PWA lifecycle, platform permission prompts, native share sheets, and screen-reader behavior require manual checks on the target operating systems.
