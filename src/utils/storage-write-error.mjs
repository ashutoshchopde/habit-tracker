'use strict';

function isQuotaExceeded(error){
  return Boolean(error && typeof error==='object' && (
    error.name==='QuotaExceededError' || error.code===22 || error.code===1014 ||
    error.code==='QUOTA_EXCEEDED_ERR'
  ));
}
export function normalizeStorageWriteError(error,context='Data'){
  if(!isQuotaExceeded(error)) return error;
  const label=typeof context==='string' && context.trim() ? context.trim() : 'Data';
  const wrapped=new Error(label+' could not be saved because browser storage is full.',{cause:error});
  wrapped.name='StorageQuotaError';
  wrapped.code='STORAGE_QUOTA_EXCEEDED';
  return wrapped;
}
export function setStorageItem(storage,key,value,context){
  try{storage.setItem(key,value);}catch(error){throw normalizeStorageWriteError(error,context);}
}
export function removeStorageItem(storage,key,context){
  try{storage.removeItem(key);}catch(error){throw normalizeStorageWriteError(error,context);}
}
