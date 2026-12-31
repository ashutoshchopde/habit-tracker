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

/**
 * Return earned progress credit for one stored activity record.
 * Binary partial activity earns one-half credit; measured activity earns
 * its clamped value/target ratio. This is analytics credit, not a storage
 * status or a mutation of the persisted record.
 */
export function getActivityCredit(record,trackingType,targetValue){
  if(!record || record.status === 'skipped') return 0;
  if(trackingType === 'quantitative' && Number.isFinite(record.value) &&
      Number.isFinite(targetValue) && targetValue > 0){
    return Math.max(0,Math.min(1,record.value/targetValue));
  }
  if(trackingType === 'timer' && Number.isFinite(record.durationSeconds) &&
      Number.isFinite(targetValue) && targetValue > 0){
    return Math.max(0,Math.min(1,record.durationSeconds/targetValue));
  }
  if(record.status === 'completed') return 1;
  if(record.status === 'partial') return 0.5;
  return 0;
}

export const HabitActivitySemantics = Object.freeze({
  isRestActivityRecord,
  getSkippedActivityLabel,
  getActivityCredit
});
