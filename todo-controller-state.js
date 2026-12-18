(function attachTodoControllerState(global){
'use strict';

function isValidDateKey(value){
  if(typeof value!=='string') return false;
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if(!match) return false;
  const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
  if(year<1||month<1||month>12) return false;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1];
  return day>=1&&day<=days;
}

function isValidMonthKey(value){
  return typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value)&&Number(value.slice(0,4))>=1;
}

function shiftMonth(monthKey,offset){
  if(!isValidMonthKey(monthKey)||!Number.isInteger(offset)){
    throw new TypeError('A valid month and whole-number offset are required');
  }
  const [year,month]=monthKey.split('-').map(Number);
  const index=year*12+(month-1)+offset;
  const nextYear=Math.floor(index/12);
  const nextMonth=index%12+1;
  if(nextYear<1||nextYear>9999) throw new RangeError('Month is outside the supported calendar range');
  return String(nextYear).padStart(4,'0')+'-'+String(nextMonth).padStart(2,'0');
}

function create(initialDate){
  if(!isValidDateKey(initialDate)){
    throw new TypeError('A valid initial date is required');
  }
  let selectedMonth=initialDate.slice(0,7);
  return Object.freeze({
    get selectedMonth(){ return selectedMonth; },
    setMonth(value){
      if(!isValidMonthKey(value)) throw new TypeError('A valid month is required');
      selectedMonth=value;
      return selectedMonth;
    },
    moveToPreviousMonth(){
      selectedMonth=shiftMonth(selectedMonth,-1);
      return selectedMonth;
    },
    moveToNextMonth(){
      selectedMonth=shiftMonth(selectedMonth,1);
      return selectedMonth;
    },
    resetMonth(referenceDate){
      if(!isValidDateKey(referenceDate)){
        throw new TypeError('A valid reference date is required');
      }
      selectedMonth=referenceDate.slice(0,7);
      return selectedMonth;
    }
  });
}

global.TodoControllerState=Object.freeze({create});
})(typeof window!=='undefined'?window:globalThis);
