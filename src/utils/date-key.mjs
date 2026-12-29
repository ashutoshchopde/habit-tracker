export function toUtcDayNumber(value){
  const timestamp=value && typeof value.getTime==='function' ? value.getTime() : NaN;
  if(!Number.isFinite(timestamp)) throw new TypeError('A valid Date is required to calculate a UTC calendar day');
  const date=new Date(timestamp);
  const utcDate=new Date(0);
  utcDate.setUTCHours(0,0,0,0);
  utcDate.setUTCFullYear(date.getFullYear(),date.getMonth(),date.getDate());
  return Math.floor(utcDate.getTime()/86400000);
}

export function toLocalDateKey(value){
  const timestamp = value && typeof value.getTime === 'function'
    ? value.getTime()
    : NaN;
  if(!Number.isFinite(timestamp)){
    throw new TypeError('A valid Date is required to create a local date key');
  }
  const date = new Date(timestamp);
  const year=date.getFullYear();
  if(year<1||year>9999){
    throw new RangeError('Local calendar year must be between 0001 and 9999');
  }
  return String(year).padStart(4,'0') + '-' +
    String(date.getMonth()+1).padStart(2,'0') + '-' +
    String(date.getDate()).padStart(2,'0');
}

