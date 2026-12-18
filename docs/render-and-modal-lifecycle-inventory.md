# Render and modal lifecycle inventory

## Scope

This inventory documents the lifecycle resources currently coordinated by `app.js`. It is intentionally independent of the Stats controller-state extraction so the two changes can be reviewed and merged without overlapping file edits.

## Current ownership

| Resource | Current owner | Acquisition | Teardown |
|---|---|---|---|
| Modal visual-viewport listeners | `app.js` module state | `startModalViewportTracking()` binds `resize`, `scroll`, and modal `focusin` | `_modalViewportCleanup`, invoked by `hideModal()` |
| Modal focus restoration | `app.js` module state | Modal entry points assign `_focusRestore` before opening | `hideModal()` checks `isConnected`, restores focus when possible, then clears the reference |
| Large-title observer | `app.js` module state | `renderLargeTitle()` observes the title sentinel | Disconnected before the next large-title render |
| Scroll-edge observer | `app.js` module state | `renderLargeTitle()` observes the `#view` subtree | Disconnected before the next large-title render |
| Scroll-intent listeners | `app.js` module state | `renderLargeTitle()` binds wheel, touch, keyboard and scroll listeners | Previous handlers are removed before the next set is registered |

## Regression invariants

The browser smoke suite protects these externally observable lifecycle guarantees:

1. A view transition disconnects the previous title and scroll-edge observers before retaining one observer for the new view.
2. Opening a modal installs no duplicate visual-viewport listeners.
3. Closing a modal removes the visual-viewport listeners it installed.
4. Closing a modal restores focus to the still-connected trigger; the existing app-dialog tests also cover safe cancellation and focus restoration.
5. View rendering continues to update title-collapse and scroll-edge behavior.

The observer/listener instrumentation is confined to the smoke-test page and does not alter production browser APIs.

## Follow-up extraction boundary

A future production extraction should introduce an injected lifecycle coordinator with explicit operations for:

- registering and disposing large-title/scroll-edge observers;
- registering and disposing scroll-intent listeners as one idempotent scope;
- beginning and ending modal viewport tracking;
- capturing and restoring a focus target defensively.

The coordinator should not own modal contents, navigation decisions, focus target selection, or view rendering. Those remain app orchestration responsibilities. Its cleanup functions should be idempotent, release references after teardown, tolerate disconnected DOM nodes, and be exercised with both native browser APIs and test doubles.

No runtime lifecycle behavior is changed by this inventory/testing step.
