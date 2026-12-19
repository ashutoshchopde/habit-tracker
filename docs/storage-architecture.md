# Storage and application architecture

## Persistence boundary

Production runs use `storage.js` as the only storage adapter consumed by the app and its domain stores. It exposes a small synchronous read/cache interface for the existing UI and commits writes to IndexedDB asynchronously. The database uses a key/value object store so the current habit, completion, note, activity and goal-event keys remain independent of the browser's localStorage quota.

The UI waits for storage initialization before loading habit state. The adapter hydrates its in-memory cache from IndexedDB once at startup; reads during the session are served from that cache. Individual writes are persisted through IndexedDB transactions. Multi-key operations use `applyBatch`, which commits all puts/deletes in a single read-write transaction.

To-Dos are persisted independently under `ht:todo:v1`; habits and preferences remain in `ht:meta:v1`. Task edits therefore serialize and encrypt only the task list, not the larger habits/settings metadata record. Existing IndexedDB profiles with embedded `meta.todos` are migrated atomically to the new key and the embedded field is removed. JSON backups continue to include `meta.todos` for backward-compatible import/export.

## Safety and recovery

- Automatic backups are orchestrated by `src/app.js` and persisted by `backup-store.js`. The store awaits pending writes, saves the latest snapshot as the safety boundary, updates timestamp metadata best-effort, and rotates the previous snapshot without invalidating the latest commit.
- Imports/restores replace application records in one IndexedDB transaction. A quota or transaction failure leaves the existing records intact. `backup-inspector.js` verifies that every source record survives import sanitization before presenting a restore point as valid.
- Export waits for pending writes before collecting the snapshot.
- Browser storage errors are surfaced as `habitstorageerror` events.
- If IndexedDB is unavailable at startup, the adapter falls back to localStorage where possible; an in-memory fallback is retained as a last resort. Fallback mode is reported by `HabitStorage.backend`.
- The only production localStorage value retained by the app is a small theme bootstrap cache (`ht:theme:v1`) used to avoid a flash of the wrong appearance before the app finishes opening IndexedDB.

## Migration policy

This app is not production-live. The new IndexedDB database starts clean; it deliberately does not import old app records from `localStorage`. Users testing this branch should export any test data they wish to retain before switching to the new storage backend. JSON import/export remains the supported way to move data between app versions.

The localStorage adapter is selected only when the automated test harness sets `window.__HT_TEST__`. It preserves deterministic fault injection for quota and failed-write regression tests. Production never selects this adapter.

## Module boundaries

- `storage.js`: IndexedDB, in-memory cache, batched commits and fallback.
- `backup-store.js`: backup snapshot commits, timestamp maintenance, failure markers and best-effort previous-slot rotation.
- `backup-inspector.js`: restore-point validation, restore-completeness checks, backup health summaries and storage-size reporting.
- `backup-crypto.js`: AES-GCM encryption/decryption and PBKDF2 key derivation for encrypted JSON backups.
- `todo-store.mjs`: dedicated task-list persistence, legacy metadata migration and isolated task writes.
- `activity-store.js`: validated daily activity records.
- `goal-store.js`: validated Break occurrences and Reduce measurements.
- `forgiving-analytics.js`: forgiving activity and recovery calculations.
- `src/bootstrap/theme.js` / `src/bootstrap/themes.js`: theme bootstrap and theme definitions.
- `src/app.js`: application orchestration and view rendering.

Further UI feature extraction should be incremental and test-led. The existing global app orchestration is not converted wholesale to ES modules in this change, avoiding a broad DOM lifecycle rewrite.

## Apple platform design constraints

Storage changes must not change the visual design system or interaction model. Preserve safe-area insets, Dynamic Type scaling, visible focus states, sufficiently large touch targets, reduced-motion behavior, clear sheet actions, and the calm pastel palette. Keep status communication accessible and non-color-dependent.
