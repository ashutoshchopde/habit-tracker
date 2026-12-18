# Automated Accessibility Checks and Manual Validation Backlog

This guide describes what the automated accessibility checks do and, just as importantly, what they do not prove.

## Automated regression checks

The Chromium browser-compatibility job runs tests/accessibility.cjs once with a pinned, test-only copy of axe-core. The scanner is served from the local node_modules directory and is not added to the app shell, service worker, production assets, or runtime dependencies.

The audit visits representative rendered states:

- Empty Today view.
- Add Habit dialog.
- Today view with a saved habit.
- Habit detail dialog.
- Stats and Settings views.
- Today, Stats, and Settings in the dark theme as well as the light theme.
- Add Habit and habit detail dialogs in the dark theme.

Axe runs its WCAG 2.0 and 2.1 Level A/AA rule tags, plus WCAG 2.2 Level AA rules. **Every automated violation, including colour contrast, fails the required CI audit.** The audit covers the default light and dark themes across Today, Add Habit, habit detail, Stats, and Settings, plus Today and Settings in both appearances for every shipped built-in preset. It also audits a deliberately low-contrast imported custom theme after the theme guard clamps its tokens, and runs Today with `prefers-contrast: more` emulated. Unit tests enforce contrast for text, muted, primary, success and destructive tokens against both background and card surfaces; warning accents meet the non-text contrast threshold. Primary blue and success green fills receive independently computed high-contrast foregrounds. User-imported custom themes are not included in the full axe matrix, but their text, muted, primary, success, warning and destructive tokens are adjusted to the closest shade that meets the contrast threshold against both configured surfaces. The saved theme object is not rewritten. A custom theme with mutually incompatible background/card colors may still have no single foreground that satisfies both surfaces and requires manual review. The test also verifies that future heatmap cells remain visible without relying on reduced opacity.

The audit complements—not replaces—the Playwright checks for accessible names, landmarks, keyboard focus, modal behavior, and selected states in tests/smoke.cjs.

## iPhone HIG layout and interaction regression checks

The shared Playwright smoke suite also checks the app's responsive and interaction rules at representative viewport sizes:

| Test viewport | Purpose | Automated checks |
|---|---|---|
| 390 × 844, mobile/touch | Compact iPhone layout | Floating glass-style navigation/control hierarchy, safe-area spacing, 16pt content margin, all five in-app text sizes up to 325%, 44pt primary/navigation/form targets, long-name reflow, reduced motion |
| 320 × 700, mobile/touch | Narrow iPhone layout | Calendar date targets remain at least 44 × 44 CSS px |
| 834 × 1112, desktop/tablet context | Regular-width layout | 20pt content margin and centered navigation geometry |

Additional tests cover 44pt carousel-pagination hit areas, automatically dismissing status notifications and persistent, explicitly dismissible recovery actions, and non-text contrast for the Add action. Unit tests check that every built-in habit accent colour receives a black or white foreground with at least 4.5:1 contrast for avatar initials and completion marks. They also check all shipped theme palettes and the default light/dark design tokens. Shape and outline changes distinguish completed, partial, rest, missed, and pending activity states so status is not conveyed by colour alone.

The app now provides explicit in-app text-size presets in Settings: Standard (100%), Large (125%), Larger (150%), Extra large (200%), and Maximum (325%). The choice is saved in local metadata and carried through validated backup/import data; older metadata defaults to Standard. Text is based on relative `rem` sizes, and the Extra large/Maximum modes reflow dense metric grids and inline layouts. Browser zoom remains available.

The Playwright smoke suite selects every preset through the real Settings UI, checks that the root font size changes as expected, verifies the page does not gain horizontal overflow at 325%, creates a long habit name at maximum size, and confirms the preference survives a reload without changing habit data. This is an app-managed web text-size setting and a browser regression test, **not native iOS Dynamic Type integration**: a standard PWA cannot read the user's system Dynamic Type category. Validate the largest iOS Accessibility Text setting separately on a physical iPhone in both Safari and the installed Home Screen PWA.

The floating navigation and top-bar material use progressive CSS translucency, blur, a specular edge and explicit z-index layering. Material is limited to the functional control layer; regular content cards retain their standard surfaces. A solid fallback and `prefers-reduced-transparency` treatment are provided. This is a web approximation, not native SwiftUI/UIKit Liquid Glass.

Haptic feedback is feature-detected through `navigator.vibrate()`, has an on/off preference, and is always optional. The Vibration API is not implemented by Safari/WebKit, so iPhone PWA users receive the visual pressed/selected feedback without a device haptic. Do not use synthetic hidden-switch clicks or other undocumented WebKit workarounds; they are not a reliable substitute for native Taptic Engine APIs.

Run locally from the repository root after installing the test dependencies and Chromium:

    npm ci
    npx playwright install chromium
    node tests/accessibility.cjs

Axe reports checks it cannot conclusively evaluate. New `color-contrast` incomplete findings fail CI unless their exact selector is in the reviewed allowlist for carousel/tab overlap, pseudo-elements, decorative chevrons, native select backgrounds, or system-dialog controls. The allowlist does not cover computed contrast violations: every axe violation remains merge-blocking, and any newly discovered selector must be reviewed rather than broadly ignored. Other incomplete checks remain human-review items. Automated tools detect only a portion of accessibility barriers and do not establish WCAG conformance or certify the product.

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
