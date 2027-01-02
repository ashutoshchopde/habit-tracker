import { setHexColorStyle,setPercentageStyle } from '../utils/view-style.mjs';
import { isRestActivityRecord } from '../utils/activity-semantics.mjs';
export function openCalendarView(habitId, context, initialDate) {
  if (!context || typeof context !== 'object') throw new TypeError('Calendar view requires an application context');
  const { state, document, setFocusRestore, todayDate, computeStreaks, el, hideModal, makeAvatar, openHabitForm, logReduceMeasurement, logBreakOccurrence, getReduceUsage, goalStore, formatLocalDate, showAppConfirm, showToast, exportICS, openStreakCardModal, icon, CalendarHistoryModel, getWeekdayLabels, formatDate, getActivityRecordForDate, getTrackingProgress, formatTrackingAmount, isCompletedOnDate, isSameDay, isScheduledOn, isHabitOnVacation, HabitStorage, maxNoteLength, noteKey, toggleDay, openTrackingEntry, activityStore, activitySchemaVersion, haptic, render, showModal } = context;
  const requiredFunctions = [setFocusRestore,todayDate,computeStreaks,el,hideModal,makeAvatar,openHabitForm,logReduceMeasurement,logBreakOccurrence,getReduceUsage,formatLocalDate,showAppConfirm,showToast,exportICS,openStreakCardModal,icon,getWeekdayLabels,formatDate,getActivityRecordForDate,getTrackingProgress,formatTrackingAmount,isCompletedOnDate,isSameDay,isScheduledOn,noteKey,toggleDay,openTrackingEntry,haptic,render,showModal];
  const checkVacation = typeof isHabitOnVacation === 'function' ? isHabitOnVacation : () => false;
  if (requiredFunctions.some(value => typeof value !== 'function') || !document || typeof document.getElementById !== 'function' || !state || !Array.isArray(state.habits) || !CalendarHistoryModel || !HabitStorage || !goalStore || !activityStore || !Number.isInteger(maxNoteLength) || !Number.isInteger(activitySchemaVersion)) throw new TypeError('Calendar view received an incomplete application context');
  setFocusRestore(document.activeElement);
  const h = state.habits.find(x => x.id === habitId);
  if (!h) return false;
  const today = todayDate();
  const requestedDate = initialDate == null ? null : new Date(initialDate);
  let selectedDate = requestedDate && Number.isFinite(requestedDate.getTime()) && requestedDate <= today
    ? new Date(requestedDate) : new Date(today);
  selectedDate.setHours(0,0,0,0);
  let y = selectedDate.getFullYear(), m = selectedDate.getMonth();

  function refreshAfterSkipChange(){
    render();
    setFocusRestore(document.querySelector('#tabs .tab[aria-current="page"]') ||
      document.getElementById('btnAdd'));
    draw();
    showModal('.skip-reason-action');
  }

  let drawGeneration = 0;
  function renderHistoryError(){
    const content=document.getElementById('modal-content');
    if(!content) return;
    content.innerHTML='';
    content.appendChild(el('p',{role:'alert',class:'habit-meta'},'Could not load calendar history.'));
    const retry=el('button',{class:'btn secondary',type:'button'},'Retry');
    retry.onclick=draw;
    content.appendChild(retry);
  }

  async function loadMonthHistory(year,month){
    const yearMonth=String(year)+'-'+String(month+1).padStart(2,'0');
    const legacyKey='ht:d:'+h.id+':'+yearMonth;
    const notePrefix=noteKey(h.id,yearMonth+'-');
    const [records,legacyMask,notes]=await Promise.all([
      typeof activityStore.listForMonthAsync==='function'
        ?activityStore.listForMonthAsync(h.id,yearMonth)
        :Promise.resolve([]),
      typeof HabitStorage.getItemAsync==='function'
        ?HabitStorage.getItemAsync(legacyKey)
        :Promise.resolve(HabitStorage.getItem(legacyKey)),
      typeof HabitStorage.getItemsByPrefixAsync==='function'
        ?HabitStorage.getItemsByPrefixAsync(notePrefix)
        :Promise.resolve(new Map())
    ]);
    const parsedMask=legacyMask===null?0:parseInt(legacyMask,36);
    return {
      recordsByDate:new Map(records.map(record=>[record.date,record])),
      legacyMask:Number.isFinite(parsedMask)?parsedMask>>>0:0,
      notes
    };
  }

  function draw(){
    const generation = ++drawGeneration;
    const needsGoalHistory = h.goalDirection === 'break' || h.goalDirection === 'reduce';
    const useAsyncHistory=typeof activityStore.listForMonthAsync==='function' &&
      typeof HabitStorage.getItemAsync==='function' &&
      typeof HabitStorage.getItemsByPrefixAsync==='function';
    if(useAsyncHistory){
      const content=document.getElementById('modal-content');
      if(content){
        content.innerHTML='';
        content.appendChild(el('p',{role:'status',class:'habit-meta'},'Loading calendar history…'));
      }
      const goalPromise=needsGoalHistory
        ?(typeof goalStore.listForHabitAsync==='function'
          ?goalStore.listForHabitAsync(h.id):Promise.resolve(goalStore.listForHabit(h.id)))
        :Promise.resolve([]);
      Promise.all([goalPromise,loadMonthHistory(y,m)]).then(([events,history])=>{
        if(generation!==drawGeneration) return;
        drawWithGoalEvents(Array.isArray(events)?events:[],history);
      }).catch(()=>{
        if(generation!==drawGeneration) return;
        showToast('Could not load calendar history');
        renderHistoryError();
      });
      return;
    }
    if (needsGoalHistory && typeof goalStore.listForHabitAsync === 'function'){
      Promise.resolve().then(() => goalStore.listForHabitAsync(h.id)).then(events => {
        if (generation !== drawGeneration) return;
        drawWithGoalEvents(Array.isArray(events) ? events : []);
      }).catch(() => {
        if (generation !== drawGeneration) return;
        showToast('Could not load goal history');
        renderHistoryError();
      });
      return;
    }
    const events = needsGoalHistory ? goalStore.listForHabit(h.id) : [];
    drawWithGoalEvents(Array.isArray(events) ? events : []);
  }

  function trackedProgressFromHistory(_date,record,legacyDone){
    if(!['quantitative','timer'].includes(h.trackingType)) return null;
    const target=Number.isFinite(h.targetValue)&&h.targetValue>0?h.targetValue:0;
    const field=h.trackingType==='timer'?'durationSeconds':'value';
    const raw=record&&Number.isFinite(record[field])?record[field]:null;
    const current=record&&record.status==='skipped'?0:
      raw!==null?raw:
        (record&&record.status==='completed'||legacyDone?target:0);
    return {
      current,target,
      ratio:target>0?Math.max(0,Math.min(1,current/target)):0,
      complete:target>0&&current>=target,
      record
    };
  }

  function drawWithGoalEvents(goalEvents,history=null){
    const c = document.getElementById('modal-content'); c.innerHTML = '';
    const s = h.goalDirection === 'break' || h.goalDirection === 'reduce' ? {current:0,best:0} : computeStreaks(h, today);
    c.appendChild(el('div', { class: 'sheet-header' },
      el('button', { class: 'sheet-btn', type: 'button', onclick: hideModal }, 'Done'),
      el('div', { class: 'sheet-title', style: 'display:flex;align-items:center;gap:8px' },
        makeAvatar(h, true), document.createTextNode(h.name)),
      el('button', { class: 'sheet-btn primary', type: 'button', onclick: () => { hideModal(); openHabitForm(h); } }, 'Edit')
    ));

    const acts = el('div', { class: 'row-actions' });
    if (h.goalDirection === 'reduce'){
      const logUsage = el('button',{class:'btn primary',type:'button',style:'margin-top:0'},'＋ Log usage');
      logUsage.onclick = async () => { if (await logReduceMeasurement(h)) draw(); };
      acts.appendChild(logUsage);
      const usage = getReduceUsage(h,todayDate());
      const unit = h.trackingType === 'timer' ? 'minutes' : (h.unit || 'units');
      c.appendChild(el('div',{class:'habit-meta',style:'text-align:center;margin-top:10px'},
        usage.total+' / '+usage.limit+' '+unit+' · '+(usage.withinLimit ? usage.remaining+' remaining' : 'limit exceeded')));
      const progressFill=el('div',{class:'habit-progress-fill'});
      setPercentageStyle(progressFill,'width',usage.percent);
      c.appendChild(el('div',{class:'habit-progress-track',role:'progressbar','aria-label':'Usage against limit','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(usage.percent)},progressFill));
    }
    if (h.goalDirection === 'break'){
      const logOccurrence = el('button',{class:'btn primary',type:'button',style:'margin-top:0'},'＋ Log occurrence');
      logOccurrence.onclick = async () => { if (await logBreakOccurrence(h)) draw(); };
      acts.appendChild(logOccurrence);
      const events = goalEvents.filter(event => event.kind === 'occurrence');
      const last = events.length ? events[events.length - 1] : null;
      const daysSince = last ? Math.max(0,Math.floor((Date.parse(formatLocalDate(todayDate())+'T00:00:00Z')-Date.parse(last.date+'T00:00:00Z'))/86400000)) : null;
      c.appendChild(el('div',{class:'habit-meta',style:'text-align:center;margin-top:10px'},
        last ? ('Last occurrence: '+last.date+' · '+daysSince+' lapse-free days') : 'No occurrences recorded yet'));
      const eventList = el('div',{class:'habit-meta',style:'margin-top:10px'});
      eventList.appendChild(el('strong',{},'Recent occurrence history'));
      events.slice(-5).reverse().forEach(event => {
        const row = el('div',{class:'row-actions',style:'justify-content:space-between;align-items:center;margin-top:6px'});
        row.appendChild(el('span',{},event.date+(event.trigger ? ' · '+event.trigger : '')));
        const undo = el('button',{class:'btn secondary',type:'button',style:'margin-top:0'},'Remove');
        undo.setAttribute('aria-label','Remove accidental occurrence from '+event.date);
        undo.onclick = async () => {
          const confirmed = await showAppConfirm('Remove this occurrence? This is intended for accidental or incorrect entries.',{title:'Correct occurrence',confirmLabel:'Remove',cancelLabel:'Keep'});
          if (!confirmed) return;
          try { goalStore.remove(h.id,event.id,event.date); draw(); showToast('Occurrence corrected'); }
          catch { showToast('Could not correct occurrence'); }
        };
        row.appendChild(undo); eventList.appendChild(row);
      });
      c.appendChild(eventList);
    }
    const remBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '📅 Reminder');
    remBtn.onclick = () => exportICS(h);
    acts.appendChild(remBtn);
    if (!h.goalDirection || h.goalDirection === 'build'){
      const shareBtn = el('button', { class: 'btn secondary', type: 'button', style: 'margin-top:0' }, '🔥 Share Streak');
      shareBtn.onclick = () => openStreakCardModal(h);
      acts.appendChild(shareBtn);
    }
    c.appendChild(acts);

    if (!h.goalDirection || h.goalDirection === 'build'){
      c.appendChild(el('section',{class:'habit-streak-summary','aria-label':'Streak summary'},
        el('div',{class:'habit-streak-current'},
          el('span',{class:'habit-streak-flame','aria-hidden':'true'},'🔥'),
          el('div',{class:'habit-streak-current-copy'},
            el('strong',{},String(s.current)),
            el('span',{},'Current streak:')
          )
        ),
        el('div',{class:'habit-streak-longest'},
          el('span',{},'Longest streak'),
          el('strong',{},s.best+' days')
        )
      ));
    }

    const nav = el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:16px' });
    const prev = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month' }, icon('chevron-left'));
    prev.onclick = () => { const previous = CalendarHistoryModel.normalizeMonth(y,m,-1); y = previous.year; m = previous.month; selectedDate = new Date(y,m,1); draw(); };
    const next = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month' }, icon('chevron-right'));
    next.onclick = () => { const following = CalendarHistoryModel.normalizeMonth(y,m,1); y = following.year; m = following.month; selectedDate = new Date(y,m,1); draw(); };
    nav.appendChild(prev);
    nav.appendChild(el('div', { style: 'flex:1;text-align:center;font-weight:600' },
      formatDate(new Date(y,m,1),{month:'long',year:'numeric'})));
    nav.appendChild(next);
    c.appendChild(nav);

    const monthLabel = formatDate(new Date(y,m,1),{month:'long',year:'numeric'});
    const grid = el('div', { class:'cal', role:'group', 'aria-label': h.name + ' completion calendar, ' + monthLabel });
    getWeekdayLabels(state.weekStart,'narrow').forEach(d => grid.appendChild(el('div', { class:'dow' },d)));
    const monthGrid = CalendarHistoryModel.buildMonthGrid(y,m,state.weekStart);
    for(let index=0;index<monthGrid.leadingEmptyCells;index++){
      grid.appendChild(el('div',{class:'day empty'}));
    }
    const goalEventsForMonth = goalEvents;
    for (const monthDay of monthGrid.days){
      const d = monthDay.day;
      const date = monthDay.date;
      const dateKey = formatLocalDate(date);
      const goalEventsOnDate = goalEventsForMonth.filter(event => event.date === dateKey);
      const activityRecord = history
        ?(history.recordsByDate.get(dateKey)||null)
        :getActivityRecordForDate(h,date);
      const legacyDone = history
        ?((history.legacyMask >>> (d-1))&1)===1
        :false;
      const trackedProgress = h.goalDirection === 'build'
        ?(history?trackedProgressFromHistory(date,activityRecord,legacyDone):getTrackingProgress(h,date))
        :null;
      const done = h.goalDirection === 'build' && (trackedProgress
        ?trackedProgress.complete
        :history
          ?(activityRecord?activityRecord.status==='completed':legacyDone)
          :isCompletedOnDate(h,date));
      const hasNote = history
        ?!!history.notes.get(noteKey(h.id,dateKey))
        :!!HabitStorage.getItem(noteKey(h.id,dateKey));
      const isSelected = isSameDay(date, selectedDate);
      const scheduled = isScheduledOn(h, date);
      const vacationDay = checkVacation(h, date);
      const restDay = !done && (vacationDay || isRestActivityRecord(activityRecord));
      const dateLabel = formatDate(date,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
      const progressDescription = trackedProgress
        ? (h.trackingType === 'timer'
          ? formatTrackingAmount(trackedProgress.current,'timer') + ' of ' +
            formatTrackingAmount(trackedProgress.target,'timer') + ' minutes'
          : formatTrackingAmount(trackedProgress.current,'quantitative') + ' of ' +
            formatTrackingAmount(trackedProgress.target,'quantitative') + ' ' + h.unit)
        : '';
      const dayState = CalendarHistoryModel.describeCalendarDay({
        goalDirection:h.goalDirection,
        trackingType:h.trackingType,
        goalEventCount:goalEventsOnDate.length,
        trackedProgress:trackedProgress,
        progressDescription:progressDescription,
        done:done,
        restDay:restDay,
        hasNote:hasNote,
        scheduled:scheduled,
        future:date > today,
        today:isSameDay(date,today),
        selected:isSelected
      });
      const cell = el('button', {
        type:'button',
        class:dayState.className,
        disabled:dayState.disabled,
        'aria-label':dateLabel + ', ' + dayState.stateLabels.join(', '),
        'aria-current':dayState.ariaCurrent
      },String(d));
      if(done) setHexColorStyle(cell,'background',h.color);
      if (!dayState.disabled){
        cell.onclick = () => {
          // Selecting a rest day or measured-habit date must never create
          // a binary completion as a side effect of opening its detail.
          if (dayState.canToggleCompletion) toggleDay(h.id,date);
          selectedDate = date;
          draw();
        };
      }
      grid.appendChild(cell);
    }
    c.appendChild(grid);

    const dateStr = formatLocalDate(selectedDate);
    const hasNote = history
      ?!!history.notes.get(noteKey(h.id,dateStr))
      :!!HabitStorage.getItem(noteKey(h.id,dateStr));
    c.appendChild(el('div', { class: 'section-header', style: 'margin-top:20px' }, 'Daily Note'));
    c.appendChild(el('div', { class: 'habit-meta', style: 'margin-bottom:8px' },
      `Note for ${formatDate(selectedDate,{weekday:'short',month:'short',day:'numeric',year:'numeric'})}${hasNote ? ' · saved' : ''}`));
    const textarea = el('textarea', {
      rows: '2', placeholder: 'How did it go? Any blockers?',
      maxlength: String(maxNoteLength),
      style: 'resize:none', 'aria-label': 'Daily note'
    });
    textarea.value = (history
      ?history.notes.get(noteKey(h.id,dateStr))
      :HabitStorage.getItem(noteKey(h.id,dateStr))) || '';
    const saveNoteBtn = el('button', {
      class: 'btn secondary', type: 'button', style: 'margin-top:10px; padding:10px'
    }, 'Save Note');
    saveNoteBtn.onclick = () => {
      if (textarea.value.length > maxNoteLength){
        showToast('Notes are limited to ' + maxNoteLength.toLocaleString() + ' characters');
        return;
      }
      const v = textarea.value.trim();
      if (v) HabitStorage.setItem(noteKey(h.id, dateStr), v);
      else HabitStorage.removeItem(noteKey(h.id, dateStr));
      showToast('Note saved');
      draw();
    };
    c.appendChild(textarea);
    c.appendChild(saveNoteBtn);

    const selectedRecord = history
      ?(history.recordsByDate.get(dateStr)||null)
      :getActivityRecordForDate(h,selectedDate);
    const selectedVacation = checkVacation(h,selectedDate);
    const selectedLegacyDone = history
      ?((history.legacyMask >>> (selectedDate.getDate()-1))&1)===1
      :false;
    const selectedProgress = history
      ?trackedProgressFromHistory(selectedDate,selectedRecord,selectedLegacyDone)
      :getTrackingProgress(h,selectedDate);
    if (selectedProgress && !selectedVacation && !isRestActivityRecord(selectedRecord) &&
        isScheduledOn(h,selectedDate) && selectedDate <= today){
      const progressText = h.trackingType === 'timer'
        ? formatTrackingAmount(selectedProgress.current,'timer') + ' / ' +
          formatTrackingAmount(selectedProgress.target,'timer') + ' minutes'
        : formatTrackingAmount(selectedProgress.current,'quantitative') + ' / ' +
          formatTrackingAmount(selectedProgress.target,'quantitative') + ' ' + h.unit;
      c.appendChild(el('div',{class:'habit-tracking-entry-summary'},
        el('strong',{},'Daily measured progress'),
        el('span',{},progressText + (selectedProgress.complete ? ' · Goal reached' : ''))
      ));
      const logProgressButton = el('button',{
        class:'btn secondary',type:'button',style:'margin-top:10px;width:100%'
      },'Log progress');
      logProgressButton.onclick = () => openTrackingEntry(h.id,selectedDate);
      c.appendChild(logProgressButton);
    }
    const isRestDay = isRestActivityRecord(selectedRecord);
    const selectedDone = isCompletedOnDate(h,selectedDate);
    const isSkipRecord = !!selectedRecord && selectedRecord.status === 'skipped';
    if ((!h.goalDirection || h.goalDirection === 'build') &&
        (h.trackingType || 'binary') === 'binary' && isScheduledOn(h,selectedDate) &&
        selectedDate <= today && !selectedVacation && !selectedDone &&
        (!selectedRecord || isSkipRecord)){
      const reasons = ['Busy','Sick','Rest','Forgot'];
      const skipPanel = el('div',{class:'row-actions',style:'margin-top:10px;align-items:center'});
      const reasonSelect = el('select',{'aria-label':'Skip reason'});
      reasonSelect.appendChild(el('option',{value:''},'Choose a reason'));
      for (const reason of reasons){
        reasonSelect.appendChild(el('option',{value:reason},reason));
      }
      if (isSkipRecord){
        const savedReason = selectedRecord.reason === 'Rest day' || isRestDay
          ? 'Rest' : reasons.includes(selectedRecord.reason) ? selectedRecord.reason : 'Rest';
        reasonSelect.value = savedReason;
      }
      const saveSkip = el('button',{class:'btn secondary skip-reason-action',type:'button',style:'margin-top:0'},
        isSkipRecord ? 'Update skip' : 'Save skip');
      saveSkip.onclick = () => {
        const reason = String(reasonSelect.value || '');
        if (!reasons.includes(reason)){
          showToast('Choose a skip reason');
          return;
        }
        const timestamp = new Date().toISOString();
        try{
          activityStore.set({
            habitId:h.id,date:dateStr,schemaVersion:activitySchemaVersion,
            status:'skipped',source:'app',value:null,durationSeconds:null,
            completedAt:null,createdAt:timestamp,updatedAt:timestamp,reason
          });
        }catch(_error){
          showToast('Could not save skip. Check available storage.');
          return;
        }
        showToast(reason === 'Rest' ? 'Rest day recorded' : 'Skip recorded');
        haptic(8);
        refreshAfterSkipChange();
      };
      skipPanel.appendChild(reasonSelect);
      skipPanel.appendChild(saveSkip);
      if (isSkipRecord){
        const undoSkip = el('button',{class:'btn secondary',type:'button',style:'margin-top:0'},
          isRestDay ? 'Undo rest day' : 'Undo skip');
        undoSkip.onclick = () => {
          try{
            activityStore.remove(h.id,dateStr);
          }catch(_error){
            showToast('Could not remove skip. Check available storage.');
            return;
          }
          showToast('Skip removed');
          haptic(8);
          refreshAfterSkipChange();
        };
        skipPanel.appendChild(undoSkip);
      }
      c.appendChild(skipPanel);
    }
    if (selectedVacation && !selectedDone){
      c.appendChild(el('div',{class:'habit-meta','aria-live':'polite'},'Vacation day — streak frozen on this date.'));
    } else if (isRestDay){
      c.appendChild(el('div',{class:'habit-meta','aria-live':'polite'},'This date is marked as a rest day.'));
    }
  }
  draw(); showModal();
  return true;
}
