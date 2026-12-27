'use strict';

const NON_REST_SKIP_REASONS = new Set(['Busy','Sick','Forgot']);

export function isRestActivityRecord(record){
  if(!record || record.status !== 'skipped') return false;
  const reason = typeof record.reason === 'string' ? record.reason.trim() : '';
  return !NON_REST_SKIP_REASONS.has(reason);
}

export function getSkippedActivityLabel(record){
  if(!record || record.status !== 'skipped') return '';
  if(isRestActivityRecord(record)) return 'Rest day';
  const reason = typeof record.reason === 'string' ? record.reason.trim() : '';
  return reason ? 'Skipped: '+reason : 'Rest day';
}

export const HabitActivitySemantics = Object.freeze({
  isRestActivityRecord,
  getSkippedActivityLabel
});
