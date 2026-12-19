'use strict';

export function createBackupStore(storage, keys, options){
    if (!storage || typeof storage.flush !== 'function' ||
        typeof storage.getItem !== 'function' ||
        typeof storage.applyBatch !== 'function'){
      throw new TypeError('Backup store requires a transactional storage adapter');
    }
    const config = keys || {};
    const requiredKeys = ['latestKey','previousKey','timestampKey','failedKey'];
    for (const keyName of requiredKeys){
      if (typeof config[keyName] !== 'string' || !config[keyName]){
        throw new TypeError('Backup store key is missing: ' + keyName);
      }
    }
    if (new Set(requiredKeys.map(keyName => config[keyName])).size !== requiredKeys.length){
      throw new TypeError('Backup store keys must be unique');
    }
    const settings = options || {};
    const logger = settings.logger || globalThis.console;
    const now = typeof settings.now === 'function' ? settings.now : Date.now;

    async function writeSnapshot(snapshotSource){
      try {
        // Do not serialize a snapshot until all queued app writes are durable.
        await storage.flush();
        const snapshot = typeof snapshotSource === 'function'
          ? await snapshotSource()
          : snapshotSource;
        const serialized = JSON.stringify(snapshot);
        if (typeof serialized !== 'string'){
          throw new TypeError('Backup snapshot must be JSON serializable');
        }

        const previousLatest = storage.getItem(config.latestKey);

        // This first commit is the safety boundary. Never evict an existing
        // verified slot to make room for a new backup.
        await storage.applyBatch({
          setEntries:[[config.latestKey,serialized]],
          removeKeys:[]
        });

        // Timestamp and warning-marker cleanup are secondary metadata. They
        // must never turn a committed latest snapshot into a reported failure.
        try {
          await storage.applyBatch({
            setEntries:[[config.timestampKey,String(now())]],
            removeKeys:[config.failedKey]
          });
        } catch (metadataError) {
          try {
            await storage.applyBatch({setEntries:[],removeKeys:[config.failedKey]});
          } catch { /* The warning marker is best-effort and must not replace the primary backup result. */ }
          if (logger && typeof logger.warn === 'function'){
            logger.warn('Backup metadata update deferred; latest snapshot is safe.',metadataError);
          }
        }

        // Previous-slot rotation is best-effort. A quota error here must not
        // discard the successfully committed latest snapshot.
        if (previousLatest){
          try {
            await storage.applyBatch({
              setEntries:[[config.previousKey,previousLatest]],
              removeKeys:[]
            });
          } catch (rotationError) {
            if (logger && typeof logger.warn === 'function'){
              logger.warn('Previous backup rotation deferred; latest snapshot is safe.',rotationError);
            }
          }
        }
        return true;
      } catch (error) {
        if (logger && typeof logger.warn === 'function') logger.warn('auto-backup failed',error);
        try {
          await storage.applyBatch({
            setEntries:[[config.failedKey,'1']],
            removeKeys:[]
          });
        } catch { /* The warning marker is best-effort and must not replace the primary backup result. */ }
        return false;
      }
    }

    function lastSavedAt(){
      const value = Number.parseInt(storage.getItem(config.timestampKey) || '0',10);
      return Number.isFinite(value) && value >= 0 ? value : 0;
    }

    return Object.freeze({writeSnapshot,lastSavedAt});
  }

if (typeof window !== 'undefined' && window.__HT_TEST__ === true) {
  window.HabitBackupStore = Object.freeze({createBackupStore});
}
