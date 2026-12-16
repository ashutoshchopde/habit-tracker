# Automated Accessibility Checks and Manual Validation Backlog

This guide describes what the automated accessibility checks do and, just as importantly, what they do not prove.

## Automated regression checks

The required CI lint job runs tests/accessibility.cjs with a pinned, test-only copy of axe-core. The scanner is served from the local node_modules directory and is not added to the app shell, service worker, production assets, or runtime dependencies.

The audit visits representative rendered states:

- Empty Today view.
- Add Habit dialog.
- Today view with a saved habit.
- Habit detail dialog.
- Stats and Settings views.
- Today, Stats, and Settings in the dark theme as well as the light theme.

Axe runs its WCAG 2.0 and 2.1 Level A/AA rule tags, plus WCAG 2.2 Level AA rules. Findings other than colour contrast fail the CI audit. Colour-contrast findings are currently reported as visible CI warnings rather than merge-blocking failures; they need a separate design-token and theme remediation so fixes can be assessed across all palettes and components. Do not read a passing audit as proof that colour contrast is fully compliant.

The audit complements—not replaces—the Playwright checks for accessible names, landmarks, keyboard focus, modal behavior, and selected states in tests/smoke.cjs.

Run locally from the repository root after installing the test dependencies and Chromium:

    npm install --no-save --no-audit --no-fund playwright@1.66.0 axe-core@4.14.1
    npx playwright install chromium
    node tests/accessibility.cjs

Axe also reports checks it cannot conclusively evaluate. Those results need human review. Automated tools detect only a portion of accessibility barriers; they do not establish WCAG conformance or certify the product.

## Deferred manual screen-reader validation backlog

**Status: deferred; no physical-device VoiceOver or TalkBack session has been completed.**

When this backlog item is prioritized, run the following on actual devices. Record model, OS version, browser version, app mode, date, outcomes, and any reproducible issue.

| Platform | Required configuration | Status |
|---|---|---|
| iPhone | Safari browser tab with VoiceOver enabled | Deferred |
| iPhone | Installed Home Screen PWA launched standalone with VoiceOver enabled | Deferred |
| Android | Chrome browser tab with TalkBack enabled | Deferred |
| Android | Installed Chrome PWA launched standalone with TalkBack enabled | Deferred |

Cover the navigation order and landmarks; headings and labels; habit completion state changes; status/toast announcements; Add/Edit and detail dialogs; focus entry, containment, and restoration; calendar date/state descriptions; Stats summaries; backup/import/export controls; validation errors and confirmations; and enlarged text.

Also verify native screen-reader navigation patterns: VoiceOver swipe navigation and rotor behavior on iOS, and TalkBack swipe navigation and reading controls on Android. Playwright accessibility-tree assertions and axe-core do not emulate either screen reader's speech, gestures, rotor, or native PWA experience.

## Separate follow-up: colour contrast

The axe audit reports colour-contrast findings but does not currently fail CI on them. The current light-theme run has flagged the Any time schedule option, backup-banner text, status pills (including red status pills in Stats), and future cells in the yearly activity heatmap. Remediate the light/dark theme tokens and component-specific foreground/background pairs in a focused change. Re-enable merge-blocking colour-contrast failures only after the full theme and UI-state matrix has been reviewed and the resulting palette is usable.

## Result record template

    Date:
    Tester:
    Device and model:
    Operating system version:
    Browser and version:
    App mode (browser tab / installed PWA):
    Screen reader and version:
    Checks completed:
    Result (pass / fail / blocked):
    Observed announcements or focus behavior:
    Reproduction steps:
    Issue link:
