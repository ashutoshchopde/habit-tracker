# Storage and persistence architecture

This page focuses on the persistence layer. For the complete runtime architecture and setup instructions, see [Current Architecture and Developer Setup](ARCHITECTURE_AND_SETUP.md).

## Persistence boundary

Production application modules use the shared adapter exported by `src/stores/storage.mjs`. Its factory is `createIndexedDBStorage()`. The default backend is IndexedDB:

- Database: `habit-tracker-data`
- Database version: `1`
- Object store: `records`, with `key` as its key path

The adapter hydrates an in-memory cache during asynchronous initialization. The application retains a synchronous key/value-style interface for its existing call sites; writes are persisted asynchronously and can be awaited using `flush()`. Multi-key changes use `applyBatch()` so related puts/deletes can be committed transactionally. Pending writes, per-key versions, transaction tracking, and optional BroadcastChannel synchronization coordinate persistence across asynchronous operations and tabs.


## Startup hydration and performance baseline

The current adapter uses `getAll()` during IndexedDB initialization and hydrates the complete object store into its in-memory cache. This preserves the synchronous `getItem()` / `setItem()` interface used by existing application modules. With the optional device vault enabled, protected records are also authenticated and decrypted in bounded batches before the application becomes ready.

Consequently, startup hydration cost and memory use grow with the total number and size of stored records, not only with the records visible on the Today screen. A targeted-read or read-through-cache redesign would require moving consumers to asynchronous storage APIs and defining migration, cross-tab, backup, and vault-lock semantics. It must not be implemented as a storage-format change without measurement and compatibility tests.

Run `npm run benchmark:storage` in a browser-capable environment to measure cold application readiness with synthetic IndexedDB datasets (default: 0, 1,000, 5,000, and 10,000 records; three isolated browser profiles per size). The Chromium benchmark reports median First Contentful Paint, DOMContentLoaded, load-event completion, and `HabitAppReady` timings. It uses synthetic values only, sends no telemetry, and deliberately reports measurements without enforcing timing thresholds on variable CI runners.

This benchmark measures the current unencrypted startup hydration path. It is a repeatable baseline, not a substitute for real-device testing or a decision threshold for a future encrypted-vault/storage migration. Add separate vault and physical-device measurements before changing the persistence architecture.

## Backend selection and fail-closed behavior

IndexedDB is the normal production backend. If IndexedDB cannot be opened or initialized, the adapter uses the scoped localStorage compatibility backend when it is safe to do so. An in-memory fallback is available as a last resort when no persistent fallback is usable; it is not durable across reloads. The active backend is exposed by the storage adapter.

Protected-vault metadata changes this decision. If the browser has a marker showing that protected data belongs to an IndexedDB vault, but that IndexedDB database is unavailable, startup reports protected storage as unavailable. It does **not** open another plaintext copy from localStorage. This fail-closed path prevents an unavailable encrypted database from being treated as permission to create or read an unprotected fallback.

The small `ht:theme:v1` localStorage entry is a separate appearance/bootstrap cache used by synchronous theme scripts before the main application storage initializes. It is not the primary habit-data store. The pre-paint bootstrap reads at most 8,192 JavaScript characters before parsing, accepts only string preset IDs, validates custom palette tokens and rewrites the entry to the canonical appearance-only schema. The application loader enforces the same size bound. This key remains outside the optional vault and must never be used for secrets or habit content; same-origin code can still change it.

## Record namespaces

| Key or prefix | Contents |
|---|---|
| `ht:meta:v1` | Habit definitions, app preferences, and other main metadata (current app data schema version 34) |
| `ht:d:<habitId>:YYYY-MM` | Legacy monthly binary-completion bitmask, retained as a compatibility/read fallback during the structured activity transition |
| `ht:a:<habitId>:YYYY-MM` | Structured monthly activity bucket, schema v1 |
| `ht:g:<habitId>:YYYY-MM` | Monthly goal-event bucket, schema v1 |
| `ht:n:<...>` | Per-record notes |
| `ht:todo:v1` | Dedicated To-Do task list; the store can migrate the previous embedded `meta.todos` array |
| `ht:custom_lists:v1` | Reusable lists and quantity presets |
| `ht:autobackup_1`, `ht:autobackup_2` | Latest and previous local automatic backup snapshots |
| `ht:autobackup_time`, `ht:backup_failed` | Backup timestamp and degraded/failure marker |
| `ht:theme:v1` | Small localStorage theme bootstrap preference |

### Shared-origin boundary

Browser storage and CacheStorage are scoped to an origin, not to a GitHub Pages repository path. Project sites such as `https://OWNER.github.io/project-a/` and `https://OWNER.github.io/project-b/` therefore share the same origin-level IndexedDB, localStorage, and CacheStorage namespaces. The service worker is separately constrained by its registration scope and this app's fetch handler leaves requests outside that path untouched, but that path boundary does not partition IndexedDB or localStorage. Habit Tracker uses the `habit-tracker-data` database name, `ht:` localStorage key prefix, and versioned `habit-tracker-v…` cache names; unrelated applications must not reuse those identifiers. The adapter's clear/erase paths deliberately delete only `ht:` records, and the service worker deletes only its exact generated cache-name pattern plus its explicitly supported legacy cache.

This is collision avoidance, not a security boundary against another script executing on the same origin. A same-origin application with sufficient script access can interact with origin-wide browser storage. Do not host mutually untrusted applications under the same `github.io` user/organization origin; use separate registrable domains or otherwise isolated origins when that threat matters. Changing the database/key namespace requires a tested migration and is not a safe opportunistic release change.

### Activity records

`src/stores/activity-store.mjs` validates monthly buckets and daily records. Activity status is one of `completed`, `partial`, or `skipped`; measurements are stored as numeric `value` or integer `durationSeconds`. Date keys and day/month combinations are validated. Binary completion continues to interoperate with the older `ht:d:` bitmask path while the structured activity representation is used for daily activity and analytics.

### Goal events

`src/stores/goal-store.mjs` stores separate event buckets for the `build`, `break`, and `reduce` goal directions. Break occurrence events and Reduce measurement events do not overwrite daily completion activity.

### To-Do and custom lists

`src/stores/todo-store.mjs` persists normalized tasks under `ht:todo:v1`. `src/stores/custom-list-store.mjs` persists user-created reusable lists and quantity presets. The models validate task/list data before it is committed.

## Device vault

The optional device vault is implemented in `src/stores/storage.mjs` and orchestrated by `src/controllers/protected-storage-controller.mjs`.

- PBKDF2-HMAC-SHA-256 derives the key from the user passphrase (current policy: 600,000 iterations).
- Per-record values are encrypted with AES-GCM and authenticated additional data tied to the record key.
- The vault is local to the current browser storage origin/profile; the passphrase is not sent to a server.
- The passphrase is not recoverable. Keep a separate encrypted JSON backup.
- The controller locks after five minutes of inactivity and when the page is hidden/page-hidden. The adapter clears application-owned plaintext cache/key references while locking and handles pending writes within a bounded flush window.
- If the protected IndexedDB store disappears, the adapter fails closed rather than using an unprotected compatibility copy.

This feature is optional: do not describe all IndexedDB records as encrypted at rest unless the user has enabled the device vault.

## Backups and recovery

`src/stores/backup-store.mjs` serializes snapshot writes. It waits for storage to flush, builds a JSON snapshot, and commits the latest slot first. Timestamp metadata and previous-slot rotation are secondary best-effort operations; failure to rotate the previous slot does not invalidate a committed latest snapshot.

The backup controller/inspector handle import validation, encrypted export, restore checks, and user-facing recovery. JSON import/export is the supported transfer mechanism between browser profiles/devices; there is no automatic cloud synchronization.

## Failure and migration policy

Storage write failures are normalized and surfaced through app-level storage error events/diagnostics. Import parsing is bounded by file size, nesting depth, and token count before data sanitization.

Do not infer that all older localStorage records are automatically migrated. Migration behavior is specific to each namespace and is encoded in the corresponding store/model. For example, the To-Do store can read the prior `meta.todos` source when the dedicated task key is absent, while the activity store retains the legacy completion bitmask as a compatibility source.

For the current complete record map, data semantics, and developer commands, see [Current Architecture and Developer Setup](ARCHITECTURE_AND_SETUP.md) and [Activity Data Model](activity-data-model.md).
