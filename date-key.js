(function attachHabitDateKey(root){
'use strict';

function toLocalDateKey(value){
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

root.HabitDateKey = Object.freeze({toLocalDateKey});
})(typeof window !== 'undefined' ? window : globalThis);
