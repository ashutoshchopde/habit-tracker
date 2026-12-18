# Render and modal lifecycle inventory

## Scope

This inventory documents the lifecycle resources currently coordinated by `app.js`. It is intentionally independent of the Stats controller-state extraction so the two changes can be reviewed and merged without overlapping file edits.

## Current ownership

| Resource | Current owner | Acquisition | Teardown |
|---|---|---|---|
| Modal visual-viewport listeners | `modal-lifecycle.js` | `startViewportTracking()` binds `resize`, `scroll`, and modal `focusin` | Idempotent `stopViewportTracking()`, invoked by `hideModal()` through the controller |
| Modal focus restoration | `modal-lifecycle.js` | Modal entry points capture the active or explicit trigger | `restoreFocus()` checks connectivity, restores focus when possible, then consumes the reference |
| Large-title observer | `app.js` module state | `renderLargeTitle()` observes the title sentinel | Disconnected before the next large-title render |
| Scroll-edge observer | `app.js` module state | `renderLargeTitle()` observes the `#view` subtree | Disconnected before the next large-title render |
| Scroll-intent listeners | `app.js` module state | `renderLargeTitle()` binds wheel, touch, keyboard and scroll listeners | Previous handlers are removed before the next set is registered |

## Regression invariants

The browser smoke suite protects these externally observable lifecycle guarantees:

1. A view transition disconnects the previous title and scroll-edge observers before retaining one observer for the new view.
2. A view transition removes the prior scroll, wheel, touch and keyboard intent handlers before registering one current handler set.
3. Opening a modal installs no duplicate visual-viewport listeners.
4. Closing a modal removes the visual-viewport listeners it installed.
5. Closing a modal restores focus to the still-connected trigger; disconnected triggers are skipped.
6. View rendering continues to update title-collapse and scroll-edge behavior.

The observer/listener instrumentation is confined to the smoke-test page and does not alter production browser APIs.

## Follow-up extraction boundary

The modal portion is now extracted into `modal-lifecycle.js`; it owns focus-target capture/restoration and viewport/focus listener tracking. Modal contents, navigation decisions, and initial focus selection remain app orchestration responsibilities.

The remaining renderer extraction should introduce a focused controller for:

- registering and disposing large-title/scroll-edge observers;
- registering and disposing scroll-intent listeners as one idempotent scope;
- releasing observer, handler, root and closure references after teardown.

It should not own navigation decisions or view rendering. Cleanup should be idempotent, tolerate disconnected DOM nodes, and be tested with both native browser APIs and test doubles.
