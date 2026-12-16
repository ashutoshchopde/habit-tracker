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
- Add Habit and habit detail dialogs in the dark theme.

Axe runs its WCAG 2.0 and 2.1 Level A/AA rule tags, plus WCAG 2.2 Level AA rules. **Every automated violation, including colour contrast, fails the required CI audit.** The audit covers the default light and dark themes across Today, Add Habit, habit detail, Stats, and Settings, plus Today and Settings in both appearances for every shipped built-in preset. Unit tests enforce contrast for text, muted, primary, success and destructive tokens against both background and card surfaces; warning accents meet the non-text contrast threshold. Primary blue and success green fills receive independently computed high-contrast foregrounds. User-imported custom themes are not included in the full axe matrix, but their text, muted, primary, success, warning and destructive tokens are adjusted to the closest shade that meets the contrast threshold against both configured surfaces. The saved theme object is not rewritten. A custom theme with mutually incompatible background/card colors may still have no single foreground that satisfies both surfaces and requires manual review. The test also verifies that future heatmap cells remain visible without relying on reduced opacity.

The audit complements—not replaces—the Playwright checks for accessible names, landmarks, keyboard focus, modal behavior, and selected states in tests/smoke.cjs.

## iPhone HIG layout and interaction regression checks

The shared Playwright smoke suite also checks the app's responsive and interaction rules at representative viewport sizes:

| Test viewport | Purpose | Automated checks |
|---|---|---|
| 390 × 844, mobile/touch | Compact iPhone layout | Floating capsule navigation, safe-area spacing, 16pt content margin, scalable text, 44pt primary/navigation/form targets, no clipped long habit names, reduced motion |
| 320 × 700, mobile/touch | Narrow iPhone layout | Calendar date targets remain at least 44 × 44 CSS px |
| 834 × 1112, desktop/tablet context | Regular-width layout | 20pt content margin and centered navigation geometry |

Additional tests cover 44pt carousel-pagination hit areas, persistent/dismissible notifications for both status-only and actionable messages, and non-text contrast for the Add action. Unit tests check that every built-in habit accent colour receives a black or white foreground with at least 4.5:1 contrast for avatar initials and completion marks. They also check all shipped theme palettes and the default light/dark design tokens. Shape and outline changes distinguish completed, partial, rest, missed, and pending activity states so status is not conveyed by colour alone.

The text-scaling test increases the document root font size and verifies that body typography follows it; CSS typography uses relative rem sizing. This is a browser-level scaling regression check, **not proof of full native iOS Dynamic Type integration**. Confirm text sizing and reflow on an actual iPhone, in Safari and in the installed Home Screen PWA, including the largest accessibility text settings.

The navigation and blur treatment are progressive web styling. They do not use native SwiftUI/UIKit Liquid Glass APIs. Playwright WebKit is a Safari-engine compatibility signal, not a substitute for native iOS Safari or standalone-PWA validation.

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

## Contrast regression policy

Colour contrast is a merge-blocking requirement for the default light and dark themes. Do not downgrade a contrast failure to a warning to make CI pass. Fix the foreground/background pair or the component treatment, then rerun the complete state matrix.

The time-of-day options use a solid card surface and primary text, with a border cue for the selected option. Form labels, modal sheet actions, and secondary detail actions use primary text rather than low-contrast blue or muted foregrounds. Backup messaging, status/category badges, and empty monthly heatmap day numbers also use the theme's primary text over their surfaces. Settings navigation labels avoid the default blue when it falls below the normal-text contrast threshold on a light surface. Future heatmap cells retain full opacity and use a dashed outline so their status is not conveyed by colour or fading alone.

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
