# Render and modal lifecycle inventory

## Scope

This inventory records the lifecycle resources coordinated by `src/app.js` and the modules that now own their setup and teardown. It is a maintenance map, not a proposal to move lifecycle code without tests.

## Current ownership

| Resource | Owner | Acquisition | Teardown |
|---|---|---|---|
| Modal focus restoration | `modal-lifecycle.js` | Modal entry points capture the active or explicit trigger | `restoreFocus()` checks connectivity, restores focus when possible, and consumes the reference |
| Modal visual-viewport listeners | `modal-lifecycle.js` | `startViewportTracking()` binds visual-viewport resize/scroll and modal focus tracking | Idempotent `stopViewportTracking()`, invoked by the app controller on close |
| Large-title observer | `view-scroll-lifecycle.js` | `start()` observes the title sentinel | The previous lifecycle scope is disposed before a new scope is registered |
| Scroll-edge observer | `view-scroll-lifecycle.js` | `start()` observes the active `#view` subtree | Observer is disconnected by the scope disposer |
| Scroll-intent listeners | `view-scroll-lifecycle.js` | `start()` binds scroll, wheel, touch and keyboard intent listeners | The scope disposer removes the complete listener set and releases queued animation-frame work |

## Regression invariants

The automated test layers protect these externally observable guarantees:

1. A view transition disconnects the previous title and scroll-edge observers before retaining one observer for the new view.
2. A view transition removes the prior scroll, wheel, touch and keyboard intent handlers before registering one current handler set.
3. Repeated lifecycle starts replace the prior scope instead of accumulating observers or listeners.
4. Disposing a scope is idempotent and prevents queued animation-frame callbacks from doing stale work.
5. The scroll lifecycle remains usable when observer APIs are unavailable.
6. Opening a modal installs no duplicate visual-viewport listeners.
7. Closing a modal removes the visual-viewport listeners it installed.
8. Closing a modal restores focus to the still-connected trigger; disconnected triggers are skipped.

The focused suites are `tests/modal-lifecycle.cjs` and `tests/view-scroll-lifecycle.cjs`. Browser smoke instrumentation in `tests/smoke.cjs` verifies the real DOM lifecycle across Chromium, Firefox and WebKit.

## Extracted lifecycle boundaries

- **PR #146 — modal lifecycle:** `modal-lifecycle.js` owns focus-target capture/restoration and viewport/focus listener tracking. `src/app.js` retains modal content construction, initial-focus selection, navigation decisions and close orchestration.
- **PR #148 — view scroll lifecycle:** `view-scroll-lifecycle.js` owns large-title and scroll-edge observer registration, scroll-intent listeners, animation-frame cancellation and idempotent disposal. `src/app.js` supplies the active scroll root, title sentinel and presentation callbacks.

Both extractions preserve the existing UI and navigation behavior. The modules own browser-resource lifetimes; the application remains the composition root.

## Remaining composition responsibilities

`src/app.js` continues to decide when a modal or view is opened, what content is rendered, which heading is active, and how navigation state changes. Do not move these decisions into the lifecycle modules.

Any future lifecycle extraction should:
- expose an explicit start/stop or disposer contract;
- make repeated start and repeated cleanup safe;
- tolerate disconnected DOM nodes and unavailable browser APIs;
- release observers, listeners, timers and queued callbacks on teardown;
- include deterministic unit coverage plus browser-level regression coverage where DOM behavior is observable.
