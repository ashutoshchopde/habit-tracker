export function toLocalDateKey(value){
  const timestamp = value && typeof value.getTime === 'function'
    ? value.getTime()
    : NaN;
  if(!Number.isFinite(timestamp)){
    throw new TypeError('A valid Date is required to create a local date key');
  }
  const date = new Date(timestamp);
  return date.getFullYear() + '-' +
    String(date.getMonth()+1).padStart(2,'0') + '-' +
    String(date.getDate()).padStart(2,'0');
}

export const HabitDateKey = Object.freeze({toLocalDateKey});

// Keep the original global API temporarily for StatsModel and older integration
// points while they are migrated to direct named imports in subsequent slices.
const compatibilityGlobal = typeof window !== 'undefined' ? window : globalThis;
compatibilityGlobal.HabitDateKey = HabitDateKey;
