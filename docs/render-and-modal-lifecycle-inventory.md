# Render and modal lifecycle inventory

## Scope

This inventory documents the lifecycle resources currently coordinated by `app.js`. It is intentionally independent of the Stats controller-state extraction so the two changes can be reviewed and merged without overlapping file edits.

## Current ownership

| Resource | Current owner | Acquisition | Teardown |
|---|---|---|---|
| Modal visual-viewport listeners | `modal-lifecycle.js` | `startViewportTracking()` binds `resize`, `scroll`, and modal `focusin` | Idempotent `stopViewportTracking()`, invoked by `hideModal()` through the controller |
| Modal focus restoration | `modal-lifecycle.js` | Modal entry points capture the active or explicit trigger | `restoreFocus()` checks connectivity, restores focus when possible, then consumes the reference |
| Large-title observer | `view-scroll-lifecycle.js` | `start()` observes the large-title sentinel with `IntersectionObserver` | The active view scope disconnects it on replacement or `dispose()` |
| Scroll-edge observer | `view-scroll-lifecycle.js` | `start()` observes the `#view` subtree with `MutationObserver` | The active view scope disconnects it on replacement or `dispose()` |
| Scroll-intent listeners | `view-scroll-lifecycle.js` | `start()` registers scroll, wheel, touch and keyboard listeners | The active view scope removes the complete listener set and cancels queued title work |

## Regression invariants

The browser smoke suite protects these externally observable lifecycle guarantees:

1. A view transition disconnects the previous title and scroll-edge observers before retaining one observer for the new view.
2. A view transition removes the prior scroll, wheel, touch and keyboard intent handlers before registering one current handler set.
3. Opening a modal installs no duplicate visual-viewport listeners.
4. Closing a modal removes the visual-viewport listeners it installed.
5. Closing a modal restores focus to the still-connected trigger; disconnected triggers are skipped.
6. View rendering continues to update title-collapse and scroll-edge behavior.

The browser-level observer/listener instrumentation is confined to the smoke-test page and does not alter production browser APIs. The focused controller tests in `tests/modal-lifecycle.cjs` and `tests/view-scroll-lifecycle.cjs` exercise the injected lifecycle owners directly.

## Follow-up extraction boundary

The modal portion is extracted into `modal-lifecycle.js`; it owns focus-target capture/restoration and viewport/focus listener tracking. The view-scroll portion is extracted into `view-scroll-lifecycle.js`; it owns the large-title and scroll-edge observers, scroll-intent event listeners, replacement of the previous view scope, and disposal of queued title work.

Application orchestration remains in `app.js`: it chooses the focus target, builds modal contents, renders views, and supplies the title-collapse presentation callback. Neither lifecycle module owns navigation decisions, modal content construction, or view rendering.

The two lifecycle owners expose idempotent teardown, release their listener/observer references, tolerate disconnected targets, and are covered by focused unit tests plus browser smoke regressions.
