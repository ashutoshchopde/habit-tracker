'use strict';

import {setHexColorStyle} from '../utils/view-style.mjs';

function validate(dependencies){
  if(!dependencies || typeof dependencies !== 'object' || Array.isArray(dependencies)){
    throw new TypeError('Habit form controller dependencies are required');
  }
  const functions = [
    'getHabits','createDraftDefaults','getModalHost','getModalSheet','el',
    'captureModalFocusRestore','showModal','hideModal','render','showToast',
    'getHistoryLocks','commitHabitDraft','moveHabit','updateHabitStatus','getHabitCategories','sanitizeTags',
    'showAppConfirm','deleteHabitAndHistory','todayDate','getWeekStart',
    'expectedForWeek','getWeekdayLabels','formatLocalDate','formatDate',
    'formatTrackingAmount','summarizeSloObjective','sanitizeName','sanitizeCategory'
  ];
  for(const name of functions){
    if(typeof dependencies[name] !== 'function'){
      throw new TypeError('Habit form controller requires '+name);
    }
  }
  if(!dependencies.model ||
      typeof dependencies.model.createDraft !== 'function' ||
      typeof dependencies.model.prepareSave !== 'function'){
    throw new TypeError('Habit form controller requires the Habit Form model');
  }
  const viewNames = [
    'renderSheetChrome','renderSummary','renderSchedulePanel','renderTrackingPanel',
    'renderTimePanel','renderCategoryPanel','renderIconPanel','renderColorPanel',
    'renderStartDatePanel'
  ];
  if(!dependencies.view || viewNames.some(name => typeof dependencies.view[name] !== 'function')){
    throw new TypeError('Habit form controller requires all Habit Form view panels');
  }
  for(const name of ['types','typeLabels','trackingTypes','timeOfDayOptions',
    'timeOfDayByValue','quickIcons','categories','colors','colorNames']){
    if(!dependencies[name] || typeof dependencies[name] !== 'object'){
      throw new TypeError('Habit form controller requires '+name);
    }
  }
  if(!Array.isArray(dependencies.types) ||
      !Array.isArray(dependencies.trackingTypes) ||
      !Array.isArray(dependencies.timeOfDayOptions) ||
      !Array.isArray(dependencies.quickIcons) ||
      !Array.isArray(dependencies.categories) ||
      !Array.isArray(dependencies.colors) ||
      !Array.isArray(dependencies.colorNames)){
    throw new TypeError('Habit form controller requires valid configuration arrays');
  }
}

export function createHabitFormController(dependencies){
  validate(dependencies);
  const {
    model,view,getHabits,createDraftDefaults,getModalHost,getModalSheet,el,
    captureModalFocusRestore,showModal,hideModal,render,showToast,getHistoryLocks,
    commitHabitDraft,moveHabit,updateHabitStatus,showAppConfirm,deleteHabitAndHistory,
    todayDate,getWeekStart,expectedForWeek,getWeekdayLabels,formatLocalDate,formatDate,
    formatTrackingAmount,summarizeSloObjective,sanitizeName,sanitizeCategory,
    getHabitCategories,sanitizeTags,
    types,typeLabels,trackingTypes,timeOfDayOptions,timeOfDayByValue,quickIcons,
    colors,colorNames
  } = dependencies;

  let disposed = false;
  let currentSession = null;

  function isCurrent(session){
    return !disposed && Boolean(session) && session.active && currentSession === session;
  }

  function finish(session){
    if(!session) return;
    session.active = false;
    if(currentSession === session) currentSession = null;
  }

  function open(habit,providedHistoryLocks){
    if(disposed) return false;
    const currentHabits = getHabits();
    if(!Array.isArray(currentHabits)) throw new TypeError('Habit source must return an array');
    if(currentSession) finish(currentSession);

    captureModalFocusRestore();
    const isEdit = Boolean(habit);
    const draft = model.createDraft(habit,createDraftDefaults());
    const host = getModalHost();
    const modalSheet = getModalSheet();
    if(!host || typeof host.appendChild !== 'function' ||
        !modalSheet || typeof modalSheet !== 'object'){
      throw new TypeError('Habit form controller requires a modal host and sheet');
    }
    host.innerHTML = '';

    let historyLocks = {goalHistoryLocked:false,trackingHistoryLocked:false};
    if(isEdit){
      try{
        const result = providedHistoryLocks || getHistoryLocks(draft.id);
        historyLocks = {
          goalHistoryLocked:result?.goalHistoryLocked !== false,
          trackingHistoryLocked:result?.trackingHistoryLocked !== false
        };
      }catch{
        historyLocks = {goalHistoryLocked:true,trackingHistoryLocked:true};
      }
    }

    const session = {
      active:true,
      saving:false,
      deleting:false,
      isEdit,
      draft,
      host
    };
    currentSession = session;
    const active = () => isCurrent(session);

    const {
      saveButton:saveBtn,
      nameInput,
      actionFooter
    } = view.renderSheetChrome(host,{
      el,
      isEdit,
      draft,
      modalSheet,
      onCancel:() => {
        if(!active()) return;
        finish(session);
        hideModal();
      }
    });

    const {
      iconChip,iconPreview,trackingChip,scheduleChip,timeChip,
      categoryChip,colorChip,colorDot,startChip
    } = view.renderSummary(host,{el,isEdit});

    const {
      schedulePanel,select,targetLabel,targetInput,daysLabel,daysWrap,
      dayButtons:dayBtns
    } = view.renderSchedulePanel(host,{
      el,
      draft,
      types,
      typeLabels,
      dayLabels:getWeekdayLabels(1,'short'),
      dayNames:getWeekdayLabels(1,'long')
    });

    function scheduleSummary(){
      if(draft.type === 'specific_days'){
        const names = getWeekdayLabels(1,'short');
        const selected = (draft.specificDays || [])
          .map(day => day === 0 ? 6 : day - 1)
          .sort((a,b) => a-b);
        if(selected.join(',') === '0,1,2,3,4') return 'Mon–Fri';
        if(selected.join(',') === '5,6') return 'Sat–Sun';
        return selected.map(index => names[index]).join(', ') || 'Choose days';
      }
      if(draft.type === 'custom_week') return (draft.customTarget || 4)+'×/week';
      if(draft.type === 'weekend') return 'Sat–Sun';
      return Object.prototype.hasOwnProperty.call(typeLabels,draft.type)
        ?typeLabels[draft.type]:'Daily';
    }

    function summaryTime(){
      const value=draft.timeOfDay||'anytime';
      return Object.prototype.hasOwnProperty.call(timeOfDayByValue,value)
        ?timeOfDayByValue[value]?.label||'Anytime':'Anytime';
    }

    function summaryDate(){
      if(!draft.startDate) return 'Start date';
      const parts = draft.startDate.split('-').map(Number);
      if(parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return 'Start date';
      return formatDate(new Date(parts[0],parts[1]-1,parts[2]),{month:'short',day:'numeric'});
    }

    function updateSloExplanation(){
      if(goalDirectionSelect.value !== 'build') return;
      const target = Number(sloTargetInput.value);
      if(!Number.isFinite(target) || target < 50 || target > 100){
        sloExample.textContent = 'Enter an objective between 50% and 100% to preview the permitted misses.';
        return;
      }
      let eligible = 7;
      switch(select.value){
        case 'weekdays': eligible = 5; break;
        case 'weekend': eligible = 2; break;
        case 'weekly': eligible = 1; break;
        case 'biweekly': eligible = 2; break;
        case 'triweekly': eligible = 3; break;
        case 'fortnightly': {
          const yesterday = todayDate();
          yesterday.setDate(yesterday.getDate()-1);
          const windowStart = new Date(yesterday);
          windowStart.setDate(windowStart.getDate()-6);
          const midpoint = new Date(windowStart);
          midpoint.setDate(midpoint.getDate()+3);
          eligible = expectedForWeek(draft,getWeekStart(midpoint));
          break;
        }
        case 'custom_week':
          eligible = Math.max(1,Math.min(7,parseInt(targetInput.value,10) || 1));
          break;
        case 'specific_days':
          eligible = (draft.specificDays || []).length;
          break;
        default:
          eligible = 7;
          break;
      }
      if(!eligible){
        sloExample.textContent = select.value === 'fortnightly'
          ? 'No fortnightly opportunity falls in the last seven complete days (today excluded), so this objective is not evaluated in this window.'
          : 'Choose at least one scheduled opportunity to preview this objective.';
        return;
      }
      const budget = summarizeSloObjective(eligible,target);
      const schedule = select.value === 'fortnightly' ? 'an active fortnightly week' : scheduleSummary();
      const opportunityLabel = eligible === 1 ? 'opportunity' : 'opportunities';
      const budgetOpportunityLabel = budget.allowedFailures === 1 ? 'opportunity' : 'opportunities';
      sloExample.textContent = 'For '+schedule+', complete at least '+
        budget.requiredCompletions+' of '+eligible+' scheduled '+opportunityLabel+
        ' in the last seven complete days (today excluded). This leaves an error budget of '+
        budget.allowedFailures+' missed '+budgetOpportunityLabel+
        '. Recorded rest days and unscheduled dates are excluded.';
      if(select.value === 'fortnightly'){
        sloExample.textContent += ' Fortnightly targets are evaluated only when an opportunity falls inside the rolling window.';
      }
    }

    const {
      trackingPanel,goalDirectionSelect,goalDirectionHelp,
      sloTargetLabel,sloTargetInput,sloHelp,sloExample,
      limitPeriodLabel,limitPeriodSelect,limitValueLabel,limitValueInput,
      trackingTypeSelect,trackingTargetLabel,trackingTargetInput,
      trackingUnitLabel,trackingUnitInput,trackingHelp
    } = view.renderTrackingPanel(host,{
      el,
      goalHistoryLocked:historyLocks.goalHistoryLocked,
      trackingHistoryLocked:historyLocks.trackingHistoryLocked,
      goalDirection:['build','break','reduce'].includes(draft.goalDirection) ? draft.goalDirection : 'build',
      sloTarget:Number.isFinite(draft.sloTarget) ? String(draft.sloTarget) : '80',
      limitPeriod:draft.limitPeriod === 'weekly' ? 'weekly' : 'daily',
      limitValue:Number.isFinite(draft.limitValue) ? String(draft.limitValue) : '',
      trackingType:trackingTypes.includes(draft.trackingType) ? draft.trackingType : 'binary',
      trackingTarget:draft.trackingType === 'timer' && Number.isFinite(draft.targetValue)
        ? String(draft.targetValue/60)
        : Number.isFinite(draft.targetValue) ? String(draft.targetValue) : '',
      trackingUnit:draft.trackingType === 'quantitative' ? draft.unit : ''
    });

    function updateSummary(){
      if(!active()) return;
      const letter = (draft.name.trim().charAt(0) || 'A').toLocaleUpperCase();
      iconPreview.textContent = draft.icon || letter;
      iconChip.setAttribute('aria-label',draft.icon ? 'Icon: '+draft.icon : 'Icon: Initials ('+letter+')');
      iconOpts.forEach(option => {
        if(option.val === ''){
          option.el.textContent = letter;
          option.el.setAttribute('aria-label','Initials ('+letter+')');
        }
      });
      const scheduleText = scheduleSummary();
      const timeText = summaryTime();
      const trackingType = trackingTypeSelect.value;
      const trackingTarget = Number(trackingTargetInput.value);
      const trackingText = trackingType === 'binary' ? 'Binary' :
        trackingType === 'timer'
          ? 'Duration'+(trackingTarget > 0 ? ' · '+formatTrackingAmount(trackingTarget*60,'timer')+' min' : '')
          : 'Quantity'+(trackingTarget > 0 ? ' · '+formatTrackingAmount(trackingTarget,'quantitative')+
            ' '+trackingUnitInput.value.trim() : '');
      const categoryText = draft.category || 'Personal';
      const tagCount = sanitizeTags(tagsInput.value).length;
      const colorIndex = colors.indexOf(draft.color);
      const colorText = colorIndex >= 0 ? colorNames[colorIndex] : 'Custom';
      scheduleChip.textContent = scheduleText;
      scheduleChip.setAttribute('aria-label','Schedule: '+scheduleText);
      trackingChip.textContent = trackingText;
      trackingChip.setAttribute('aria-label','Tracking: '+trackingText);
      timeChip.textContent = timeText;
      timeChip.setAttribute('aria-label','Time of day: '+timeText);
      categoryChip.textContent = categoryText + (tagCount ? ' · '+tagCount+' tags' : '');
      categoryChip.setAttribute('aria-label','Category: '+categoryText+(tagCount ? ', '+tagCount+' tags' : ''));
      colorChip.setAttribute('aria-label','Color: '+colorText);
      if(!setHexColorStyle(colorDot,'background',draft.color)){
        colorDot.style.background='var(--blue)';
      }
      if(startChip){
        startChip.textContent = 'Start: '+summaryDate();
        startChip.setAttribute('aria-label','Start date: '+summaryDate());
      }
      updateSloExplanation();
    }

    function updateScheduleUI(){
      if(!active()) return;
      draft.type = select.value;
      const isCustom = select.value === 'custom_week';
      const isSpecific = select.value === 'specific_days';
      targetLabel.hidden = !isCustom;
      targetInput.hidden = !isCustom;
      daysLabel.hidden = !isSpecific;
      daysWrap.hidden = !isSpecific;
      updateSummary();
    }

    dayBtns.forEach(button => {
      const value = button._day;
      button.onclick = () => {
        if(!active()) return;
        let selectedDays = draft.specificDays || [];
        selectedDays = selectedDays.includes(value)
          ? selectedDays.filter(day => day !== value)
          : [...selectedDays,value];
        draft.specificDays = selectedDays;
        dayBtns.forEach(dayButton => {
          const isSelected = selectedDays.includes(dayButton._day);
          dayButton.classList.toggle('sel',isSelected);
          dayButton.setAttribute('aria-pressed',String(isSelected));
        });
        updateSummary();
      };
    });
    select.onchange = updateScheduleUI;
    targetInput.oninput = () => {
      if(!active()) return;
      draft.customTarget = Math.max(1,Math.min(7,parseInt(targetInput.value,10) || 1));
      updateSummary();
    };

    function updateGoalDirectionUI(){
      if(!active()) return;
      const isReduce = goalDirectionSelect.value === 'reduce';
      const isBuild = goalDirectionSelect.value === 'build';
      sloTargetLabel.hidden = !isBuild;
      sloTargetInput.hidden = !isBuild;
      sloHelp.hidden = !isBuild;
      sloExample.hidden = !isBuild;
      limitPeriodLabel.hidden = !isReduce;
      limitPeriodSelect.hidden = !isReduce;
      limitValueLabel.hidden = !isReduce;
      limitValueInput.hidden = !isReduce;
      goalDirectionHelp.textContent = goalDirectionSelect.value === 'break'
        ? 'Log each occurrence with an optional trigger and reason. A lapse is data, not a failure.'
        : goalDirectionSelect.value === 'reduce'
          ? 'Set a daily or weekly maximum. Progress is measured against the limit, not a completion streak.'
          : 'Build consistency against your existing schedule and tracking target.';
      updateSummary();
    }

    function updateTrackingUI(){
      if(!active()) return;
      const type = trackingTypeSelect.value;
      const isQuantity = type === 'quantitative';
      const isTimer = type === 'timer';
      trackingTargetLabel.textContent = isTimer ? 'Daily target (minutes)' : 'Daily target';
      trackingTargetInput.max = isTimer ? '1440' : '1000000000';
      trackingTargetInput.step = isTimer ? '0.1' : '0.01';
      trackingTargetLabel.hidden = !isQuantity && !isTimer;
      trackingTargetInput.hidden = !isQuantity && !isTimer;
      trackingUnitLabel.hidden = !isQuantity;
      trackingUnitInput.hidden = !isQuantity;
      trackingHelp.textContent = type === 'binary'
        ? 'Tap once when this habit is complete.'
        : isTimer
          ? 'Log elapsed time in minutes. The saved activity is stored in seconds.'
          : 'Log amounts toward a daily target. Use a short unit such as ml, pages or steps.';
      if(historyLocks.trackingHistoryLocked){
        trackingHelp.textContent += isQuantity || isTimer
          ? ' Measurement type and unit are locked because this habit has activity history. You can still change its daily target.'
          : ' Tracking mode is locked because this habit already has activity history. Create a new habit to use a different measurement.';
      }
      trackingHelp.hidden = type === 'binary' && !historyLocks.trackingHistoryLocked;
      updateSummary();
    }

    const {
      timePanel,timeButtons:timeBtns
    } = view.renderTimePanel(host,{el,draft,options:timeOfDayOptions});
    timeBtns.forEach(button => {
      const value = button._slot;
      button.onclick = () => {
        if(!active()) return;
        draft.timeOfDay = value;
        timeBtns.forEach(timeButton => {
          const selected = timeButton._slot === value;
          timeButton.classList.toggle('sel',selected);
          timeButton.setAttribute('aria-pressed',String(selected));
        });
        updateSummary();
      };
    });

    const categoryOptions=getHabitCategories();
    if(!Array.isArray(categoryOptions)||!categoryOptions.length){
      throw new TypeError('Habit form requires at least one category');
    }
    const {categoryPanel,categorySelect,tagsInput} = view.renderCategoryPanel(host,{
      el,
      draft,
      categories:categoryOptions,
      selectedCategory:sanitizeCategory(draft.category),
      tags:Array.isArray(draft.tags) ? draft.tags.join(', ') : ''
    });
    categorySelect.onchange = () => {
      if(!active()) return;
      draft.category = sanitizeCategory(categorySelect.value);
      updateSummary();
    };
    tagsInput.oninput = () => {
      if(!active()) return;
      draft.tags=sanitizeTags(tagsInput.value);
      updateSummary();
    };

    function currentInitial(){
      return (draft.name.trim().charAt(0) || 'A').toLocaleUpperCase();
    }
    const {
      iconPanel,iconOptions:iconOpts,customInput
    } = view.renderIconPanel(host,{el,draft,quickIcons,initial:currentInitial()});
    function setIcon(value){
      if(!active()) return;
      const cleanValue=typeof value==='string' ? Array.from(value.trim()).slice(0,32).join('') : '';
      draft.icon = cleanValue;
      iconOpts.forEach(option => {
        const selected = option.val === cleanValue;
        option.el.classList.toggle('sel',selected);
        option.el.setAttribute('aria-pressed',String(selected));
      });
      customInput.value = cleanValue && !quickIcons.includes(cleanValue) ? cleanValue : '';
      updateSummary();
    }
    iconOpts.forEach(option => {
      option.el.onclick = () => setIcon(option.val);
    });
    customInput.oninput = () => setIcon(customInput.value.trim());

    const {colorPanel,colorButtons} = view.renderColorPanel(host,{
      el,colors,colorNames,selectedColor:draft.color
    });
    colorButtons.forEach(option => {
      option.button.onclick = () => {
        if(!active()) return;
        draft.color = option.color;
        colorButtons.forEach(colorOption => {
          const selected = colorOption.color === option.color;
          colorOption.button.classList.toggle('sel',selected);
          colorOption.button.setAttribute('aria-pressed',String(selected));
        });
        updateSummary();
      };
    });

    let startPanel = null;
    let startInput = null;
    if(isEdit){
      const result = view.renderStartDatePanel(host,{el,startDate:draft.startDate});
      startPanel = result.startPanel;
      startInput = result.startInput;
      startInput.onchange = () => {
        if(!active()) return;
        draft.startDate = startInput.value;
        updateSummary();
      };
    }

    const panels = {
      schedule:schedulePanel,tracking:trackingPanel,time:timePanel,
      category:categoryPanel,icon:iconPanel,color:colorPanel
    };
    const chips = {
      schedule:scheduleChip,tracking:trackingChip,time:timeChip,
      category:categoryChip,icon:iconChip,color:colorChip
    };
    if(isEdit){
      panels.start = startPanel;
      chips.start = startChip;
    }
    let activePanel = null;
    function togglePanel(key){
      if(!active()) return;
      activePanel = activePanel === key ? null : key;
      Object.keys(panels).forEach(panelKey => {
        const isOpen = panelKey === activePanel;
        panels[panelKey].hidden = !isOpen;
        chips[panelKey].setAttribute('aria-expanded',String(isOpen));
      });
    }
    Object.keys(chips).forEach(key => {
      chips[key].onclick = () => togglePanel(key);
    });

    function updateSummaryAfterNameInput(){
      if(!active()) return;
      updateSummary();
    }

    function closeAfterCommit(){
      finish(session);
      hideModal();
      render();
    }

    function saveHabit(){
      if(!active() || session.saving) return false;
      const prepared = model.prepareSave({
        draft,
        name:nameInput.value,
        category:categorySelect.value,
        tags:tagsInput.value,
        scheduleType:select.value,
        isEdit,
        startDate:startInput ? startInput.value : '',
        today:formatLocalDate(todayDate()),
        customTarget:targetInput.value,
        goalDirection:goalDirectionSelect.value,
        sloTarget:sloTargetInput.value,
        limitPeriod:limitPeriodSelect.value,
        limitValue:limitValueInput.value,
        trackingType:trackingTypeSelect.value,
        trackingTarget:trackingTargetInput.value,
        trackingUnit:trackingUnitInput.value
      },{sanitizeName,sanitizeCategory});

      if(!prepared.valid){
        const messages = {
          'name-required':'Enter a habit name',
          'invalid-slo':'Set an SLO objective between 50% and 100%',
          'invalid-limit':'Enter a valid daily or weekly maximum',
          'invalid-tracking-target':trackingTypeSelect.value === 'timer'
            ? 'Enter a duration target between 0.1 and 1,440 minutes'
            : 'Enter a quantity target greater than zero',
          'invalid-tracking-unit':'Enter a valid unit, such as ml, pages or steps',
          'no-specific-days':'Pick at least one day',
          'invalid-tracking-type':'Select a valid tracking type'
        };
        showToast(messages[prepared.error] || 'Check the habit details and try again');
        const focusTargets = {
          name:nameInput,sloTarget:sloTargetInput,limitValue:limitValueInput,
          trackingTarget:trackingTargetInput,trackingUnit:trackingUnitInput,
          trackingType:trackingTypeSelect
        };
        const target = focusTargets[prepared.focus] || (prepared.error === 'name-required' ? nameInput : null);
        if(target && typeof target.focus === 'function') target.focus();
        return false;
      }

      session.saving = true;
      saveBtn.disabled = true;
      try{
        const committed = commitHabitDraft(prepared.draft,isEdit);
        if(committed === false){
          session.saving = false;
          saveBtn.disabled = false;
          showToast(isEdit ? 'This habit is no longer available. Reopen it and try again.' : 'Could not save this habit.');
          return false;
        }
      }catch{
        session.saving = false;
        saveBtn.disabled = false;
        showToast('Could not save habit. Your existing habit data has not changed.');
        return false;
      }
      closeAfterCommit();
      showToast(isEdit ? 'Habit updated' : 'Habit added');
      return true;
    }

    saveBtn.onclick = saveHabit;
    nameInput.oninput = updateSummaryAfterNameInput;
    goalDirectionSelect.addEventListener('change',updateGoalDirectionUI);
    trackingTypeSelect.addEventListener('change',updateTrackingUI);
    trackingTargetInput.addEventListener('input',updateSummary);
    trackingUnitInput.addEventListener('input',updateSummary);
    sloTargetInput.addEventListener('input',updateSloExplanation);

    function updateStatus(field,value){
      if(!active() || !['paused','archived'].includes(field) || typeof value!=='boolean') return;
      try{
        if(!updateHabitStatus(draft.id,field,value)) return;
        draft[field] = value;
        closeAfterCommit();
      }catch{
        showToast('Could not update habit. Your existing habit settings have not changed.');
      }
    }

    if(isEdit){
      const actions = el('div',{class:'habit-edit-actions'});
      const reorder = el('div',{class:'row-actions'});
      const up = el('button',{class:'btn secondary',type:'button'},'↑ Move up');
      up.onclick = () => {
        if(!active()) return;
        try{
          moveHabit(draft.id,-1);
          finish(session);
          hideModal();
          render();
        }catch{
          showToast('Could not reorder this habit. Please retry.');
        }
      };
      const down = el('button',{class:'btn secondary',type:'button'},'↓ Move down');
      down.onclick = () => {
        if(!active()) return;
        try{
          moveHabit(draft.id,1);
          finish(session);
          hideModal();
          render();
        }catch{
          showToast('Could not reorder this habit. Please retry.');
        }
      };
      reorder.appendChild(up);
      reorder.appendChild(down);
      actions.appendChild(reorder);

      const pause = el('button',{
        class:'btn secondary',
        type:'button',
        style:'margin-top:10px'
      },draft.paused ? 'Resume' : 'Pause');
      pause.onclick = () => updateStatus('paused',!draft.paused);
      actions.appendChild(pause);

      const archive = el('button',{
        class:'btn secondary',
        type:'button',
        style:'margin-top:10px'
      },draft.archived ? 'Unarchive' : 'Archive');
      archive.onclick = () => updateStatus('archived',!draft.archived);
      actions.appendChild(archive);

      const del = el('button',{class:'btn danger',type:'button'},'Delete');
      del.onclick = async () => {
        if(!active() || session.deleting) return;
        session.deleting = true;
        del.disabled = true;
        let shouldDelete = false;
        try{
          shouldDelete = await showAppConfirm(
            'Delete this habit and its history, including all copies in the local automatic restore points?',
            {title:'Delete habit and history?',confirmLabel:'Delete',cancelLabel:'Keep habit',destructive:true}
          );
        }catch{
          if(active()){
            session.deleting = false;
            del.disabled = false;
            showToast('The delete confirmation could not be opened. Please retry.');
          }
          return;
        }
        if(!active()) return;
        if(!shouldDelete){
          session.deleting = false;
          del.disabled = false;
          return;
        }
        try{
          const result = await deleteHabitAndHistory(draft.id);
          if(!active()) return;
          if(!result.deleted){
            showToast('Habit and history could not be fully deleted. Please retry.');
            session.deleting = false;
            del.disabled = false;
            return;
          }
          finish(session);
          hideModal();
          render();
          showToast(result.legacyCleanupFailed
            ? 'Habit removed from active data, but an older browser-storage copy could not be cleared; use Erase all data or browser site-data settings'
            : result.backupSaved
              ? 'Habit deleted and local restore points refreshed'
              : 'Habit deleted; old restore points were cleared, but a new backup could not be created');
        }catch{
          if(!active()) return;
          session.deleting = false;
          del.disabled = false;
          showToast('Habit and history could not be fully deleted. Please retry.');
        }
      };
      actions.appendChild(del);
      host.appendChild(actions);
    }

    host.appendChild(actionFooter);
    updateScheduleUI();
    updateTrackingUI();
    updateGoalDirectionUI();
    updateSummary();
    showModal('#habit-form-name');
    return true;
  }

  function dispose(){
    if(disposed) return false;
    disposed = true;
    if(currentSession) finish(currentSession);
    return true;
  }

  return Object.freeze({
    open,
    dispose,
    get isDisposed(){ return disposed; },
    get isOpen(){ return Boolean(currentSession && currentSession.active && !disposed); }
  });
}
