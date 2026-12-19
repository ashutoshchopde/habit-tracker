export const CAPACITY = 50;
const MAX_TIMESTAMP = 8640000000000000;
export const EVENT_CODES = Object.freeze([
  'indexeddb-open-failed',
  'indexeddb-read-failed',
  'indexeddb-write-failed',
  'indexeddb-transaction-aborted',
  'indexeddb-initialization-fallback',
  'storage-read-failed',
  'storage-write-failed',
  'storage-quota-exceeded',
  'storage-rollback-failed',
  'storage-cleanup-failed',
  'vault-metadata-invalid',
  'vault-unlock-failed',
  'vault-integrity-failed',
  'vault-storage-unavailable',
  'vault-marker-write-failed',
  'vault-marker-cleanup-failed',
  'app-preferences-read-failed',
  'app-preferences-write-failed',
  'app-backup-failed',
  'app-erasure-failed'
]);
const allowed = new Set(EVENT_CODES);

export function createLocalDiagnostics(nowProvider) {
  const clock = typeof nowProvider === 'function' ? nowProvider : () => Date.now();
  const buffer = new Array(CAPACITY);
  let next = 0;
  let count = 0;

  function record(code) {
    if (arguments.length !== 1 || typeof code !== 'string' || !allowed.has(code)) return false;
    let timestamp = 0;
    try {
      const candidate = Number(clock());
      if (Number.isFinite(candidate)) {
        timestamp = Math.min(MAX_TIMESTAMP, Math.max(0, Math.floor(candidate)));
      }
    } catch (_error) {
      // A failing optional clock must not interrupt the application.
      timestamp = 0;
    }
    buffer[next] = Object.freeze({ code, timestamp });
    next = (next + 1) % CAPACITY;
    count = Math.min(count + 1, CAPACITY);
    return true;
  }

  function snapshot() {
    const entries = [];
    const first = (next - count + CAPACITY) % CAPACITY;
    for (let offset = 0; offset < count; offset++) {
      const entry = buffer[(first + offset) % CAPACITY];
      entries.push(Object.freeze({ code: entry.code, timestamp: entry.timestamp }));
    }
    return Object.freeze(entries);
  }

  return Object.freeze({ record, snapshot });
}

/*
 * Temporary compatibility bridge: storage.js and app.js still consume this
 * allow-listed facade as a browser global. Remove it after those consumers
 * migrate to named imports in the later application-composition phase.
 */
if (typeof window !== 'undefined' && window && typeof window === 'object') {
  const instance = createLocalDiagnostics();
  window.HabitDiagnostics = Object.freeze({
    CAPACITY,
    EVENT_CODES,
    createLocalDiagnostics,
    record: instance.record,
    snapshot: instance.snapshot
  });
}
