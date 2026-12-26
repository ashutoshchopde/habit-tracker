'use strict';

import {CustomListModel} from './custom-list-model.mjs';

const RECURRENCES=Object.freeze(['none','daily','weekly','monthly','yearly']);
const STATUSES=Object.freeze(['active','completed','stopped']);
const MAX_TITLE_LENGTH=160;
const MAX_ID_LENGTH=128;
const MAX_COMPLETED_COUNT=1000000;
const DAY_MS=86400000;

function parseDateKey(value){
  if(typeof value!=='string') return null;
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if(!match) return null;
  const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
  if(year<1||month<1||month>12) return null;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1];
  if(day<1||day>days) return null;
  return {year,month,day};
}

function isValidDateKey(value){
  return parseDateKey(value)!==null;
}

function formatDateKey(year,month,day){
  if(year<1||year>9999||month<1||month>12||day<1) return null;
  const parts=parseDateKey(String(year).padStart(4,'0')+'-'+
    String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0'));
  return parts ? String(year).padStart(4,'0')+'-'+
    String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0') : null;
}

function toOrdinal(parts){
  const date=new Date(0);
  date.setUTCHours(0,0,0,0);
  date.setUTCFullYear(parts.year,parts.month-1,parts.day);
  return Math.floor(date.getTime()/DAY_MS);
}

function fromOrdinal(ordinal){
  const date=new Date(ordinal*DAY_MS);
  return formatDateKey(date.getUTCFullYear(),date.getUTCMonth()+1,date.getUTCDate());
}

function compareDateKeys(left,right){
  return left===right?0:left<right?-1:1;
}

function addDays(dateKey,days){
  const parts=parseDateKey(dateKey);
  if(!parts||!Number.isInteger(days)) return null;
  return fromOrdinal(toOrdinal(parts)+days);
}

function daysInMonth(year,month){
  const leap=year%4===0&&(year%100!==0||year%400===0);
  return [31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]||0;
}

function monthlyOccurrence(anchor,offset){
  const parts=parseDateKey(anchor);
  const monthIndex=parts.year*12+(parts.month-1)+offset;
  const year=Math.floor(monthIndex/12);
  const month=monthIndex%12+1;
  return formatDateKey(year,month,Math.min(parts.day,daysInMonth(year,month)));
}

function yearlyOccurrence(anchor,offset){
  const parts=parseDateKey(anchor);
  const year=parts.year+offset;
  return formatDateKey(year,parts.month,Math.min(parts.day,daysInMonth(year,parts.month)));
}

function isScheduledOccurrence(anchorDate,recurrence,dueDate){
  const anchor=parseDateKey(anchorDate),due=parseDateKey(dueDate);
  if(!anchor||!due||compareDateKeys(dueDate,anchorDate)<0) return false;
  const difference=toOrdinal(due)-toOrdinal(anchor);
  if(recurrence==='daily') return difference>=0;
  if(recurrence==='weekly') return difference>=0&&difference%7===0;
  if(recurrence==='monthly'){
    const offset=(due.year-anchor.year)*12+(due.month-anchor.month);
    return offset>=0&&monthlyOccurrence(anchorDate,offset)===dueDate;
  }
  if(recurrence==='yearly'){
    const offset=due.year-anchor.year;
    return offset>=0&&yearlyOccurrence(anchorDate,offset)===dueDate;
  }
  return recurrence==='none'&&dueDate===anchorDate;
}

function sanitizeTaskItems(value){
  return CustomListModel.sanitizeChecklist(value);
}

function sanitizeTemplateItemIds(value,items){
  const source=value===undefined
    ?(Array.isArray(items)?items.map(item=>item.sourceItemId):[])
    :value;
  if(!Array.isArray(source)||source.length>200)return null;
  const output=[],seen=new Set();
  for(const id of source){
    if(typeof id!=='string'||!(/^[A-Za-z0-9_-]{1,64}$/).test(id)||seen.has(id))return null;
    seen.add(id);output.push(id);
  }
  if(Array.isArray(items)&&items.some(item=>!item||!seen.has(item.sourceItemId))) return null;
  return output;
}
function validateTaskDraft(draft){
  const errors={};
  if(!draft||typeof draft!=='object'||Array.isArray(draft)){
    return {valid:false,errors:{task:'Task details are required'}};
  }
  if(typeof draft.id!=='string'||!draft.id.trim()||draft.id.trim().length>MAX_ID_LENGTH){
    errors.id='A task ID is required';
  }
  if(typeof draft.title!=='string'||!draft.title.trim()){
    errors.title='A task title is required';
  }else if(draft.title.trim().length>MAX_TITLE_LENGTH){
    errors.title='Title must be 160 characters or fewer';
  }
  if(!isValidDateKey(draft.dueDate)){
    errors.dueDate='Choose a valid date';
  }
  const recurrence=draft.recurrence===undefined?'none':draft.recurrence;
  if(!RECURRENCES.includes(recurrence)){
    errors.recurrence='Choose a supported recurrence';
  }
  if(draft.listId!==undefined&&draft.listId!==null&&
      (typeof draft.listId!=='string'||!(/^[A-Za-z0-9_-]{1,64}$/).test(draft.listId))){
    errors.listId='Choose a valid reusable list';
  }
  if(draft.items!==undefined){
    const clean=sanitizeTaskItems(draft.items);
    if(!Array.isArray(draft.items)||clean.length!==draft.items.length){
      errors.items='The checklist contains invalid items';
    }
  }
  if(draft.templateItemIds!==undefined){
    const items=draft.items===undefined?[]:sanitizeTaskItems(draft.items);
    if(sanitizeTemplateItemIds(draft.templateItemIds,items)===null){
      errors.templateItemIds='The reusable-list item snapshot is invalid';
    }
  }
  return {valid:Object.keys(errors).length===0,errors};
}

function createTask(draft){
  const validation=validateTaskDraft(draft);
  if(!validation.valid) throw new TypeError(Object.values(validation.errors).join('; '));
  const dueDate=draft.dueDate;
  const items=sanitizeTaskItems(draft.items===undefined?[]:draft.items);
  return {
    id:draft.id.trim(),
    title:draft.title.trim(),
    dueDate,
    anchorDate:dueDate,
    recurrence:draft.recurrence===undefined?'none':draft.recurrence,
    status:'active',
    completedCount:0,
    lastCompletedDate:null,
    lastCompletedDueDate:null,
    listId:draft.listId===undefined?null:draft.listId,
    items,
    templateItemIds:sanitizeTemplateItemIds(draft.templateItemIds,items),
    lastCompletedItems:[]
  };
}

function sanitizeTask(value){
  if(!value||typeof value!=='object'||Array.isArray(value)) return null;
  const draft={
    id:value.id,
    title:value.title,
    dueDate:value.dueDate,
    recurrence:value.recurrence===undefined?'none':value.recurrence
  };
  if(!validateTaskDraft(draft).valid) return null;
  const anchorDate=value.anchorDate===undefined?draft.dueDate:value.anchorDate;
  if(!isValidDateKey(anchorDate)||compareDateKeys(anchorDate,draft.dueDate)>0) return null;
  const status=value.status===undefined?'active':value.status;
  if(!STATUSES.includes(status)) return null;
  if(status==='completed'&&draft.recurrence!=='none') return null;
  const completedCount=value.completedCount===undefined?0:value.completedCount;
  if(!Number.isInteger(completedCount)||completedCount<0||completedCount>MAX_COMPLETED_COUNT) return null;
  const lastCompletedDate=value.lastCompletedDate===undefined?null:value.lastCompletedDate;
  const lastCompletedDueDate=value.lastCompletedDueDate===undefined?null:value.lastCompletedDueDate;
  const undoValue=value.lastCompletionUndo===undefined?null:value.lastCompletionUndo;
  const listId=value.listId===undefined?null:value.listId;
  if(listId!==null&&(typeof listId!=='string'||!(/^[A-Za-z0-9_-]{1,64}$/).test(listId))) return null;
  const rawItems=value.items===undefined?[]:value.items;
  const items=sanitizeTaskItems(rawItems);
  if(!Array.isArray(rawItems)||items.length!==rawItems.length) return null;
  const rawTemplateItemIds=value.templateItemIds===undefined
    ?items.map(item=>item.sourceItemId)
    :value.templateItemIds;
  const templateItemIds=sanitizeTemplateItemIds(rawTemplateItemIds,items);
  if(templateItemIds===null) return null;
  const rawLastCompletedItems=value.lastCompletedItems===undefined
    ? (status==='completed'?items:[])
    : value.lastCompletedItems;
  const lastCompletedItems=sanitizeTaskItems(rawLastCompletedItems);
  if(!Array.isArray(rawLastCompletedItems)||lastCompletedItems.length!==rawLastCompletedItems.length) return null;
  if(lastCompletedDate!==null&&!isValidDateKey(lastCompletedDate)) return null;
  if(lastCompletedDueDate!==null&&!isValidDateKey(lastCompletedDueDate)) return null;
  if((lastCompletedDate===null)!==(lastCompletedDueDate===null)) return null;
  if(completedCount===0&&(lastCompletedDate!==null||lastCompletedDueDate!==null)) return null;
  if(completedCount>0&&(lastCompletedDate===null||lastCompletedDueDate===null)) return null;
  if(status==='completed'&&(draft.recurrence!=='none'||completedCount===0)) return null;
  if(status==='active'&&draft.recurrence==='none'&&completedCount>0) return null;
  if(lastCompletedDueDate!==null&&compareDateKeys(lastCompletedDueDate,draft.dueDate)>0) return null;
  if(!isScheduledOccurrence(anchorDate,draft.recurrence,draft.dueDate)) return null;
  let lastCompletionUndo=null;
  if(undoValue!==null){
    if(!undoValue||typeof undoValue!=='object'||Array.isArray(undoValue)) return null;
    const snapshotDueDate=undoValue.dueDate;
    const snapshotCount=undoValue.completedCount;
    const snapshotLastDate=undoValue.lastCompletedDate;
    const snapshotLastDueDate=undoValue.lastCompletedDueDate;
    const rawSnapshotItems=undoValue.items===undefined?[]:undoValue.items;
    const snapshotItems=sanitizeTaskItems(rawSnapshotItems);
    // Older snapshots predate the template manifest. Preserve their exact
    // checklist membership rather than borrowing a newer template manifest.
    const rawSnapshotTemplateItemIds=undoValue.templateItemIds===undefined
      ?snapshotItems.map(item=>item.sourceItemId):undoValue.templateItemIds;
    const snapshotTemplateItemIds=sanitizeTemplateItemIds(rawSnapshotTemplateItemIds,snapshotItems);
    if(!Array.isArray(rawSnapshotItems)||snapshotItems.length!==rawSnapshotItems.length||
      snapshotTemplateItemIds===null||
      !isValidDateKey(snapshotDueDate)||!Number.isInteger(snapshotCount)||
      snapshotCount<0||snapshotCount!==completedCount-1||
      (snapshotLastDate!==null&&!isValidDateKey(snapshotLastDate))||
      (snapshotLastDueDate!==null&&!isValidDateKey(snapshotLastDueDate))||
      ((snapshotLastDate===null)!==(snapshotLastDueDate===null))||
      (snapshotCount===0&&(snapshotLastDate!==null||snapshotLastDueDate!==null))||
      (snapshotCount>0&&(snapshotLastDate===null||snapshotLastDueDate===null))||
      snapshotDueDate!==lastCompletedDueDate||
      !isScheduledOccurrence(anchorDate,draft.recurrence,snapshotDueDate)||
      (snapshotLastDueDate!==null&&compareDateKeys(snapshotLastDueDate,snapshotDueDate)>0)){
      return null;
    }
    try{
      if(draft.recurrence==='none'){
        if(status!=='completed'||completedCount!==1||snapshotCount!==0||
          snapshotDueDate!==draft.dueDate) return null;
      }else{
        if(getNextDueDate(anchorDate,draft.recurrence,snapshotDueDate,lastCompletedDate)!==draft.dueDate){
          return null;
        }
        if(snapshotCount>0&&getNextDueDate(
          anchorDate,draft.recurrence,snapshotLastDueDate,snapshotLastDate
        )!==snapshotDueDate){
          return null;
        }
      }
    }catch(_){
      return null;
    }
    lastCompletionUndo={
      dueDate:snapshotDueDate,
      completedCount:snapshotCount,
      lastCompletedDate:snapshotLastDate,
      lastCompletedDueDate:snapshotLastDueDate,
      items:snapshotItems,
      templateItemIds:snapshotTemplateItemIds
    };
  }
  return {
    id:draft.id.trim(),
    title:draft.title.trim(),
    dueDate:draft.dueDate,
    anchorDate,
    recurrence:draft.recurrence,
    status,
    completedCount,
    lastCompletedDate,
    lastCompletedDueDate,
    lastCompletionUndo,
    listId,
    items,
    templateItemIds,
    lastCompletedItems
  };
}

function getNextDueDate(anchorDate,recurrence,currentDueDate,completedDate){
  const anchor=parseDateKey(anchorDate);
  const current=parseDateKey(currentDueDate);
  const completed=parseDateKey(completedDate);
  if(!anchor||!current||!completed||compareDateKeys(currentDueDate,anchorDate)<0){
    throw new TypeError('A valid anchor, current due date and completion date are required');
  }
  if(!['daily','weekly','monthly','yearly'].includes(recurrence)){
    throw new TypeError('A supported recurrence is required');
  }
  if(!isScheduledOccurrence(anchorDate,recurrence,currentDueDate)){
    throw new TypeError('The current due date is not on the anchored recurrence schedule');
  }
  const afterDate=compareDateKeys(completedDate,currentDueDate)>0?completedDate:currentDueDate;
  const after=parseDateKey(afterDate);
  let candidate=null;
  if(recurrence==='daily'||recurrence==='weekly'){
    const interval=recurrence==='daily'?1:7;
    const elapsed=toOrdinal(after)-toOrdinal(anchor);
    const offset=Math.max(1,Math.floor(elapsed/interval)+1);
    candidate=addDays(anchorDate,offset*interval);
  }else if(recurrence==='monthly'){
    let offset=Math.max(1,(after.year-anchor.year)*12+(after.month-anchor.month));
    candidate=monthlyOccurrence(anchorDate,offset);
    if(candidate&&compareDateKeys(candidate,afterDate)<=0) candidate=monthlyOccurrence(anchorDate,++offset);
  }else{
    let offset=Math.max(1,after.year-anchor.year);
    candidate=yearlyOccurrence(anchorDate,offset);
    if(candidate&&compareDateKeys(candidate,afterDate)<=0) candidate=yearlyOccurrence(anchorDate,++offset);
  }
  if(!candidate) throw new RangeError('The next recurrence exceeds the supported calendar range');
  return candidate;
}

function activeTask(value){
  return value&&typeof value==='object'&&value.status==='active'&&
    isValidDateKey(value.dueDate)&&typeof value.id==='string';
}

function sortTasks(tasks){
  return tasks.sort((left,right)=>compareDateKeys(left.dueDate,right.dueDate)||
    left.title.localeCompare(right.title)||left.id.localeCompare(right.id));
}

function selectTasksForMonth(tasks,monthKey){
  if(typeof monthKey!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)||
    Number(monthKey.slice(0,4))<1){
    throw new TypeError('A valid month is required');
  }
  return sortTasks((Array.isArray(tasks)?tasks:[]).filter(item=>
    activeTask(item)&&item.dueDate.slice(0,7)===monthKey
  ));
}

function completionUndoSnapshot(value){
  const task=sanitizeTask(value);
  if(!task||task.completedCount<1||task.lastCompletedDueDate===null) return null;
  if(task.lastCompletionUndo) return task.lastCompletionUndo;
  if(task.completedCount!==1) return null;
  if(task.recurrence==='none'){
    return task.status==='completed'&&task.dueDate===task.lastCompletedDueDate
      ? {dueDate:task.lastCompletedDueDate,completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null,
        items:[],templateItemIds:[]}
      : null;
  }
  if(task.status!=='active') return null;
  try{
    const next=getNextDueDate(task.anchorDate,task.recurrence,
      task.lastCompletedDueDate,task.lastCompletedDate);
    return next===task.dueDate
      ? {dueDate:task.lastCompletedDueDate,completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null,
        items:task.lastCompletedItems,
        templateItemIds:task.lastCompletedItems.map(item=>item.sourceItemId)}
      : null;
  }catch(_){
    return null;
  }
}

function canUndoLastCompletion(value){
  return completionUndoSnapshot(value)!==null;
}

function selectCompletedTasksForMonth(tasks,monthKey){
  if(typeof monthKey!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)||
    Number(monthKey.slice(0,4))<1){
    throw new TypeError('A valid month is required');
  }
  return (Array.isArray(tasks)?tasks:[])
    .map(value=>sanitizeTask(value))
    .filter(task=>task&&task.status!=='stopped'&&task.completedCount>0&&
      (task.status==='completed'||task.status==='active')&&
      task.lastCompletedDueDate&&task.lastCompletedDueDate.slice(0,7)===monthKey)
    .map(task=>({
      ...task,
      completedItems:task.lastCompletedItems.length?task.lastCompletedItems:task.items,
      completedDueDate:task.lastCompletedDueDate,
      completedDate:task.lastCompletedDate,
      activeDueDate:task.dueDate,
      canUndo:canUndoLastCompletion(task)
    }))
    .sort((left,right)=>compareDateKeys(left.completedDueDate,right.completedDueDate)||
      left.title.localeCompare(right.title)||left.id.localeCompare(right.id));
}

function selectDueTasks(tasks,referenceDate){
  if(!isValidDateKey(referenceDate)) throw new TypeError('A valid reference date is required');
  return sortTasks((Array.isArray(tasks)?tasks:[]).filter(item=>
    activeTask(item)&&compareDateKeys(item.dueDate,referenceDate)<=0
  ));
}

function selectOverdueTasks(tasks,referenceDate){
  if(!isValidDateKey(referenceDate)) throw new TypeError('A valid reference date is required');
  return sortTasks((Array.isArray(tasks)?tasks:[]).filter(item=>
    activeTask(item)&&compareDateKeys(item.dueDate,referenceDate)<0
  ));
}

function completeTask(value,options){
  const task=sanitizeTask(value);
  if(!task) return {ok:false,reason:'invalid-task',task:null};
  if(task.status!=='active') return {ok:false,reason:'not-active',task};
  const input=options&&typeof options==='object'?options:{};
  const completedDate=input.completedDate;
  if(!isValidDateKey(completedDate)){
    return {ok:false,reason:'invalid-completion-date',task};
  }
  const expectedDueDate=input.expectedDueDate===undefined?task.dueDate:input.expectedDueDate;
  if(expectedDueDate!==task.dueDate){
    return {ok:false,reason:'stale-occurrence',task};
  }
  if(task.completedCount>=MAX_COMPLETED_COUNT){
    return {ok:false,reason:'completion-limit',task};
  }
  const previousItems=sanitizeTaskItems(task.items);
  if(previousItems.length&&!previousItems.every(item=>item.completed)&&input.completeChecklist!==true){
    return {ok:false,reason:'checklist-incomplete',task};
  }
  const completedItems=input.completeChecklist===true
    ?previousItems.map(item=>({...item,completed:true}))
    :previousItems;
  if(input.undoItems!==undefined &&
      (!Array.isArray(input.undoItems) || sanitizeTaskItems(input.undoItems).length!==input.undoItems.length)){
    return {ok:false,reason:'invalid-undo-items',task};
  }
  const undoItems=input.undoItems===undefined?previousItems:sanitizeTaskItems(input.undoItems);
  const updated={
    ...task,
    completedCount:task.completedCount+1,
    lastCompletedDate:completedDate,
    lastCompletedDueDate:task.dueDate,
    lastCompletionUndo:{
      dueDate:task.dueDate,
      completedCount:task.completedCount,
      lastCompletedDate:task.lastCompletedDate,
      lastCompletedDueDate:task.lastCompletedDueDate,
      items:undoItems,
      templateItemIds:task.templateItemIds
    },
    lastCompletedItems:completedItems
  };
  if(task.recurrence==='none'){
    updated.items=completedItems;
    updated.status='completed';
    return {
      ok:true,
      task:updated,
      completedOccurrence:{dueDate:task.dueDate,title:task.title,items:completedItems},
      nextDueDate:null
    };
  }
  const nextDueDate=getNextDueDate(task.anchorDate,task.recurrence,task.dueDate,completedDate);
  updated.dueDate=nextDueDate;
  updated.items=completedItems.map(item=>({...item,completed:false}));
  return {
    ok:true,
    task:updated,
    completedOccurrence:{dueDate:task.dueDate,title:task.title,items:completedItems},
    nextDueDate
  };
}


function undoLastCompletion(value,options){
  const task=sanitizeTask(value);
  if(!task) return {ok:false,reason:'invalid-task',task:null};
  if(task.status!=='active'&&task.status!=='completed'){
    return {ok:false,reason:'not-reversible',task};
  }
  const input=options&&typeof options==='object'?options:{};
  const expectedDueDate=input.expectedDueDate===undefined?task.dueDate:input.expectedDueDate;
  const expectedCompletedDueDate=input.expectedCompletedDueDate===undefined
    ?task.lastCompletedDueDate:input.expectedCompletedDueDate;
  if(expectedDueDate!==task.dueDate||expectedCompletedDueDate!==task.lastCompletedDueDate){
    return {ok:false,reason:'stale-completion',task};
  }
  const snapshot=completionUndoSnapshot(task);
  if(!snapshot) return {ok:false,reason:'undo-unavailable',task};
  const restored=sanitizeTask({
    ...task,
    ...snapshot,
    status:'active',
    lastCompletedItems:[],
    lastCompletionUndo:null
  });
  if(!restored) return {ok:false,reason:'invalid-undo',task};
  return {ok:true,task:restored};
}

function updateTask(value,draft){
  const task=sanitizeTask(value);
  if(!task) return {ok:false,reason:'invalid-task',task:null};
  if(task.status!=='active') return {ok:false,reason:'not-active',task};
  if(!draft||typeof draft!=='object'||Array.isArray(draft)){
    return {ok:false,reason:'invalid-draft',task};
  }
  const nextTitle=draft.title===undefined?task.title:draft.title;
  const nextDueDate=draft.dueDate===undefined?task.dueDate:draft.dueDate;
  const nextRecurrence=draft.recurrence===undefined?task.recurrence:draft.recurrence;
  const nextListId=draft.listId===undefined?task.listId:draft.listId;
  const nextItems=draft.items===undefined?task.items:sanitizeTaskItems(draft.items);
  const nextTemplateItemIds=draft.templateItemIds===undefined
    ?task.templateItemIds:sanitizeTemplateItemIds(draft.templateItemIds,nextItems);
  if(draft.items!==undefined&&(!Array.isArray(draft.items)||nextItems.length!==draft.items.length)){
    return {ok:false,reason:'invalid-draft',task};
  }
  const candidateDraft={
    id:task.id,
    title:nextTitle,
    dueDate:nextDueDate,
    recurrence:nextRecurrence,
    listId:nextListId,
    items:nextItems,
    templateItemIds:nextTemplateItemIds
  };
  if(!validateTaskDraft(candidateDraft).valid){
    return {ok:false,reason:'invalid-draft',task};
  }
  const scheduleChanged=nextDueDate!==task.dueDate||nextRecurrence!==task.recurrence;
  if(task.completedCount>0&&scheduleChanged){
    if(nextRecurrence==='none'||compareDateKeys(nextDueDate,task.lastCompletedDate)<0){
      return {ok:false,reason:'invalid-update',task};
    }
  }
  const anchorDate=scheduleChanged?nextDueDate:task.anchorDate;
  const updated=sanitizeTask({
    ...task,
    title:nextTitle.trim(),
    dueDate:nextDueDate,
    recurrence:nextRecurrence,
    listId:nextListId,
    items:nextItems,
    templateItemIds:nextTemplateItemIds,
    anchorDate,
    ...(scheduleChanged?{lastCompletionUndo:null}:{})
  });
  if(!updated) return {ok:false,reason:'invalid-update',task};
  return {ok:true,task:updated};
}

function toggleChecklistItem(value,itemId,options){
  const task=sanitizeTask(value);
  if(!task) return {ok:false,reason:'invalid-task',task:null};
  if(task.status!=='active') return {ok:false,reason:'not-active',task};
  const input=options&&typeof options==='object'?options:{};
  const expectedDueDate=input.expectedDueDate===undefined?task.dueDate:input.expectedDueDate;
  if(expectedDueDate!==task.dueDate) return {ok:false,reason:'stale-occurrence',task};
  const index=task.items.findIndex(item=>item.id===itemId||item.sourceItemId===itemId);
  if(index<0) return {ok:false,reason:'item-not-found',task};
  const items=task.items.map((item,itemIndex)=>itemIndex===index
    ? {...item,completed:input.completed===undefined?!item.completed:Boolean(input.completed)}
    : item);
  const updated=sanitizeTask({...task,items});
  if(!updated) return {ok:false,reason:'invalid-checklist',task};
  return {ok:true,task:updated,allCompleted:items.length>0&&items.every(item=>item.completed)};
}

function synchronizeTaskList(value,list){
  const task=sanitizeTask(value);
  if(!list || typeof list!=='object' || Array.isArray(list) ||
      typeof list.id!=='string' || !Array.isArray(list.items) ||
      !list.items.every(item=>item && typeof item==='object' && typeof item.id==='string' && item.id)){
    return {ok:false,reason:'invalid-list',task};
  }
  if(!task||task.status!=='active'||task.recurrence==='none'||task.listId!==list.id){
    return {ok:false,reason:'not-linked-pending-recurring',task};
  }
  const templateItemIds=list.items.map(item=>item.id);
  const items=CustomListModel.synchronizeChecklist(task.items,list,task.templateItemIds);
  const updated=sanitizeTask({...task,items,templateItemIds});
  return updated?{ok:true,task:updated}:{ok:false,reason:'invalid-checklist',task};
}

function stopTask(value,options){
  const task=sanitizeTask(value);
  if(!task) return {ok:false,reason:'invalid-task',task:null};
  if(task.status!=='active') return {ok:false,reason:'not-active',task};
  const expected=options&&options.expectedDueDate!==undefined
    ?options.expectedDueDate:task.dueDate;
  if(expected!==task.dueDate) return {ok:false,reason:'stale-occurrence',task};
  return {ok:true,task:{...task,status:'stopped'}};
}

export const TodoModel=Object.freeze({
  RECURRENCES,
  STATUSES,
  MAX_TITLE_LENGTH,
  MAX_ID_LENGTH,
  isValidDateKey,
  validateTaskDraft,
  createTask,
  sanitizeTask,
  isScheduledOccurrence,
  getNextDueDate,
  selectTasksForMonth,
  selectCompletedTasksForMonth,
  selectDueTasks,
  selectOverdueTasks,
  completeTask,
  canUndoLastCompletion,
  undoLastCompletion,
  updateTask,
  stopTask,
  toggleChecklistItem,
  synchronizeTaskList
});