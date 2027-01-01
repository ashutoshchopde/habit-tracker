# Encrypted vault lazy hydration design

## Goal

Reduce repeat-startup cost and decrypted-memory retention for large encrypted profiles without changing the existing PBKDF2/AES-GCM record format or weakening per-record authentication.

## Current behavior

- IndexedDB initialization reads every record with `getAll()`.
- Vault unlock derives the AES-GCM key, authenticates the vault check, decrypts every record in bounded chunks, and retains all plaintext values in an in-memory cache.
- Async exact-key and prefix reads already exist, but they are useful only after the full hydration step.
- Several application consumers still rely on synchronous cache reads and key enumeration.

The full decrypt currently also provides a whole-profile integrity gate: a corrupt record prevents the app from rendering any private data. Replacing it with lazy reads changes *when* corruption in an unused record is detected. That behavior must be explicit and covered by tests; it must not be changed accidentally as a side effect of a performance refactor.

## Proposed design

### Authenticated encrypted key index

Add one reserved IndexedDB record, `ht:__vault_index:v1`. Its plaintext payload is a versioned, sorted list of application record keys. Store the payload using the existing `encryptVaultValue` / `decryptVaultValue` functions and bind it to the reserved key through the existing AES-GCM additional data.

The index:
- excludes the vault metadata key and itself;
- contains keys only, never plaintext values;
- is updated in the same IndexedDB transaction as every key-membership-changing put/delete/clear; value-only updates leave this key-only payload unchanged;
- every encrypted-vault mutation compare-and-swaps against the current index ciphertext inside its IndexedDB transaction; a conflict reloads the authenticated index and retries, preventing concurrent tabs from losing each other's key additions or deletions;
- is authenticated on every vault unlock before the application is allowed to use it;
- supplies deterministic key enumeration and prefix membership without a full-store scan.

The existing AES-GCM envelope and PBKDF2 parameters remain unchanged. This is an additional encrypted record, not a replacement encryption format.

### Migration and unlock

1. Read the vault metadata record and verify the passphrase exactly as today.
2. If an authenticated index exists, decrypt and validate it, then establish the vault session without reading or decrypting every application record.
3. If the index is absent (an existing vault), use the current full-read/full-decrypt path. Only after every existing record passes authentication, create the encrypted index atomically. This is a one-time migration and preserves the current whole-profile integrity gate for legacy vaults.
4. On later unlocks, load only explicitly required startup records. Other records are decrypted on demand through exact-key and prefix APIs.
5. A record is never returned unless its AES-GCM authentication succeeds and the vault session is still current after the asynchronous operation.

### Cache and compatibility

- Keep synchronous `getItem()`, `keys()`, `key()`, and `length` cache-only for compatibility. In lazy mode they describe hydrated cache entries, not the full persisted store.
- Use `getItemAsync()`, `getItemsByPrefixAsync()`, `getKeysByPrefixAsync()`, and `keysAsync()` whenever a caller needs authoritative persisted data or full key enumeration. Exact and prefix reads authenticate ciphertext; prefix value reads also verify that the indexed and stored key sets agree.
- Keep the authenticated key set and index ciphertext in memory without retaining plaintext values. Clear both the plaintext cache and authenticated session state on lock.
- Cache only records actually requested (plus the small startup-critical set); async reads must not let a stale result repopulate a key after a newer mutation or lock.
- Migrate application consumers before enabling lazy hydration by default. In particular: activity lookups, legacy monthly bitmasks, goal history, notes, history-lock checks, CSV export, backup/export, and any code that assumes `getItem()` is a cache miss-safe disk read.
- Keep localStorage fallback behavior eager and namespace-scoped unless a separately tested async fallback design is introduced.

### Mutations and lifecycle

- Update the encrypted key index atomically with puts, deletes, and clear operations.
- A write to an unloaded key must still be able to replace or delete the persisted record; mutation semantics must not depend on the plaintext cache containing that key.
- Cross-tab messages update the authenticated key set and invalidate cached values consistently.
- Lock synchronously clears decrypted cache and the key set; an in-flight read must reject if lock or vault-session replacement occurs before it completes.
- Passphrase rotation and explicit vault disable are rare bulk operations. They must enumerate and authenticate all records, then re-encrypt/decrypt them in one transaction as appropriate; they must never operate only on the currently populated plaintext cache.
- If the encrypted index is missing, malformed, or fails authentication, fail closed. Do not silently rebuild it from a partial cache.

## Integrity semantics

For an existing vault, the first index migration retains the current whole-profile verification: all existing records must authenticate before the index is committed.

For a vault with a valid index, unlock authenticates the index and metadata. Individual record ciphertext is then authenticated when that record is read. Corruption in a record that has not yet been requested is therefore detected on access rather than at unlock. Any such failure must surface as a vault-integrity error and must not return that record's plaintext. The app must not silently substitute an empty value for an integrity error.

This is a deliberate change in detection timing, not a change to AES-GCM authentication. It needs explicit regression coverage and release notes.

## Rollout stages

1. Implement and test the encrypted index, legacy-vault one-time migration, lazy storage mode, cache/session invariants, and bulk-operation safety. Keep lazy mode opt-in.
2. Migrate synchronous application consumers to async reads and add deterministic loading/error states.
3. Enable lazy hydration for IndexedDB-backed profiles; retain the eager fallback for localStorage and legacy adapters.
4. Extend the encrypted-vault benchmark to compare first unlock (legacy index migration) and subsequent indexed unlock at 100, 1k, 5k, and 10k records. Track time-to-ready, bytes read, decrypt count, and retained plaintext cache size.
5. Validate fresh install, existing-vault migration, lock/unlock, cross-tab mutation, backup/restore, passphrase rotation, explicit disable, corruption handling, and offline reload in browser CI.

## Acceptance criteria

- No existing encrypted record changes format during index introduction.
- Existing vaults are fully authenticated before their first index is written.
- Subsequent IndexedDB unlocks do not call `getAll()` and do not decrypt unrelated records.
- Every loaded record is AES-GCM authenticated with record-key binding.
- The index is authenticated, transactionally maintained, and never treated as user data.
- Locked sessions expose no plaintext and stale asynchronous reads cannot repopulate the cache.
- Bulk vault operations account for records that have never been loaded.
- Existing localStorage namespace isolation and fallback protections remain intact.
- All unit, security, browser, accessibility, and offline acceptance checks pass before lazy mode is enabled by default.
