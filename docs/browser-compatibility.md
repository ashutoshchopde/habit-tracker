# Browser Compatibility and Real-Device Test Plan

This programme separates **automated browser-engine coverage** from **physical-device validation**. Playwright can catch browser-engine regressions, but it does not reproduce every behavior of iOS Safari, an installed iPhone PWA, Android Chrome, device keyboards, platform share sheets, or assistive technology.

## Automated coverage

The GitHub Actions CI workflow runs the shared browser smoke suite in two engines:

| Engine | Automation | Coverage |
|---|---|---|
| Chromium | `browser-compatibility` matrix job | Full smoke suite, including service worker, offline cache, data import/export, accessibility and responsive checks |
| Firefox | `browser-compatibility` matrix job | Same smoke suite; catches Gecko-specific layout, CSS, and IndexedDB regressions |
| WebKit | `browser-compatibility` matrix job | Same smoke suite using Playwright WebKit as the Safari-engine compatibility signal |

Run the compatibility suite locally after installing Playwright and the selected browser:

```sh
npm ci
npx playwright install chromium firefox webkit
PLAYWRIGHT_BROWSER=chromium npm run test:smoke
PLAYWRIGHT_BROWSER=firefox npm run test:smoke
PLAYWRIGHT_BROWSER=webkit npm run test:smoke
```

The default engine is Chromium when `PLAYWRIGHT_BROWSER` is not set. CI pins Playwright 1.66.0 in package-lock.json and uses Chromium, Firefox, and WebKit as separate matrix entries so a failure identifies the affected engine. The version includes the upstream WebKit fix for offline service-worker navigation (see [Playwright fix #42894](https://github.com/microsoft/playwright/commit/ea75b9f32ca4120efdfaf8f5b8cfd292f548f197)). The test harness uses a fresh browser context and synthetic data; it does not access a user's personal browser profile.

The smoke suite includes HIG-oriented responsive checks at 390 × 844 and 320 × 700 mobile/touch viewports and an 834 × 1112 regular-width context. It verifies the floating capsule tab bar, compact/regular content margins, safe-area placement, 44pt interactive areas (including calendar dates and carousel dots), text reflow, reduced motion, non-text contrast, and automatically dismissing status notifications and persistent, explicitly dismissible recovery actions. These checks are automated browser tests; they do not claim physical-device or native screen-reader certification.

It also selects all five in-app text-size presets from 100% through 325%, checks the root font-size mapping, confirms the document and navigation remain within the viewport at maximum size, saves a long habit name at 325%, and verifies that the preference and habit survive a reload. The navigation/control-layer test checks z-index order, blur material, edge highlight, and that the content layer does not receive Liquid Glass styling. Haptic unit tests stub the browser vibration API to verify enabled, disabled and unsupported paths; this is an API-behavior test, not physical haptic validation. Safari/WebKit does not implement `navigator.vibrate()`, so physical iPhone PWA haptics are not claimed.

### Automated accessibility audit

The required CI test-suite job also runs [the automated accessibility checks](accessibility-testing.md) with axe-core against Today, Add Habit, habit detail, Stats, and Settings in light and dark themes. Every automated axe violation, including text-contrast violations, fails CI. Separate Playwright/unit assertions cover non-text contrast for habit-accent foregrounds and the primary Add glyph, minimum touch targets, and persistent recovery actions. This supplements the keyboard/name/landmark assertions.

### Physical-device validation matrix

These checks must be performed on actual devices. Record the device model, OS version, browser version, date, result, and any issue link. Do not mark a test as passed based only on a Playwright device profile or emulation.

| Platform | Required configuration | Status at plan creation |
|---|---|---|
| iPhone | Safari browser tab | Not yet physically tested |
| iPhone | Installed Home Screen PWA launched standalone | Not yet physically tested |
| Android | Chrome browser tab | Not yet physically tested |
| Android | Installed Chrome PWA launched standalone | Not yet physically tested |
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
- Installed PWA lifecycle, platform permission prompts, native share sheets, and screen-reader behavior require manual checks on the target operating systems.
