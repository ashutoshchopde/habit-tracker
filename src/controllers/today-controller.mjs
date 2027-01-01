'use strict';

function validate(dependencies){
  if(!dependencies||typeof dependencies!=='object'||Array.isArray(dependencies)){
    throw new TypeError('Today controller dependencies are required');
  }
  const requiredFunctions=[
    'getHabits','getUserName','getLastBackupAt','todayDate','getNow',
    'formatLocalDate','formatDate','currentTimeSlot','sanitizeCategory',
    'isScheduledOn','isRestDay','isCompletedOnDate','getActivityRecordForDate',
    'getTrackingProgress','getHabitActivityMap','loadMonth','getBit',
    'formatTrackingAmount','isSameDay','completedInMonth','expectedForMonth',
    'pctFor','statusFor','makeAvatar','checkmarkSvg','contrastTextColor',
    'openHabitCalendar','toggleHabitDay','openTrackingEntry',
    'logBreakOccurrence','logReduceMeasurement','addStarterTemplate',
    'createInlineAddAction','getTodayDueTasks','renderTodayReminderRow',
    'openExportSheet','rerender','openQuickBackfill','requestAnimationFrame','matchMedia'
  ];
  for(const name of requiredFunctions){
    if(typeof dependencies[name]!=='function'){
      throw new TypeError('Today controller requires '+name);
    }
  }
  if(!dependencies.model||typeof dependencies.model!=='object'){
    throw new TypeError('Today controller requires a Today model');
  }
  for(const name of ['getViewDate','filterHabits','buildCarouselSlides','summarizeProgress']){
    if(typeof dependencies.model[name]!=='function'){
      throw new TypeError('Today controller model requires '+name);
    }
  }
  if(!dependencies.state||typeof dependencies.state!=='object'){
    throw new TypeError('Today controller requires TodayControllerState');
  }
  for(const name of [
    'moveToPreviousDay','moveToNextDay','toggleFilters','clearFilters',
    'setCarouselSlotKey','resetCarouselSlot','showArchivedSection','hideArchivedSection'
  ]){
    if(typeof dependencies.state[name]!=='function'){
      throw new TypeError('Today controller state requires '+name);
    }
  }
  if(!dependencies.view||typeof dependencies.view!=='object'){
    throw new TypeError('Today controller requires a Today view');
  }
  for(const name of [
    'renderHeader','renderProgress','renderFilters','renderCarousel',
    'renderBackupBanner','renderEmptyState','renderArchivedSection','renderHabitRow'
  ]){
    if(typeof dependencies.view[name]!=='function'){
      throw new TypeError('Today view requires '+name);
    }
  }
  if(typeof dependencies.el!=='function'){
    throw new TypeError('Today controller requires an element factory');
  }
  if(!dependencies.document||typeof dependencies.document.getElementById!=='function'){
    throw new TypeError('Today controller requires the document for focus and backfill actions');
  }
  if(!Array.isArray(dependencies.slotOrder)||dependencies.slotOrder.length!==4){
    throw new TypeError('Today controller requires the four time-of-day slots');
  }
  if(!dependencies.timeOfDayByValue||typeof dependencies.timeOfDayByValue!=='object'){
    throw new TypeError('Today controller requires time-of-day labels');
  }
  if(!Array.isArray(dependencies.starterTemplates)){
    throw new TypeError('Today controller requires the starter templates');
  }
  if(!dependencies.typeLabels||typeof dependencies.typeLabels!=='object'){
    throw new TypeError('Today controller requires habit type labels');
  }
}

/**
 * Owns Today-page orchestration and transient interaction callbacks.
 *
 * Canonical habits and persistence remain in the application/storage layer.
 * Domain rules remain in TodayModel and the injected selectors. The Today
 * view owns DOM markup, while TodoController and HabitDetailController remain
 * the owners of their respective task and habit transitions.
 */
export function createTodayController(dependencies){
  validate(dependencies);
  const {
    state,model,view,
    getHabits,getUserName,getLastBackupAt,todayDate,getNow,
    formatLocalDate,formatDate,currentTimeSlot,sanitizeCategory,
    isScheduledOn,isRestDay,isCompletedOnDate,getActivityRecordForDate,
    getTrackingProgress,getHabitActivityMap,loadMonth,getBit,
    formatTrackingAmount,isSameDay,completedInMonth,expectedForMonth,
    pctFor,statusFor,makeAvatar,checkmarkSvg,contrastTextColor,
    openHabitCalendar,toggleHabitDay,openTrackingEntry,
    logBreakOccurrence,logReduceMeasurement,getGoalEventsForHabit,getReduceUsage,addStarterTemplate,
    createInlineAddAction,getTodayDueTasks,renderTodayReminderRow,
    openExportSheet,rerender,openQuickBackfill,el,icon,document,
    slotOrder,timeOfDayByValue,starterTemplates,typeLabels,
    requestAnimationFrame,ResizeObserver,matchMedia,
    getVacationState,isVacationActiveOnDate,isHabitOnVacation,openVacationSheet,endVacation
  }=dependencies;
  let disposed=false;

  function isActive(){
    return !disposed;
  }

  function getViewDate(){
    if(!isActive()) return null;
    return model.getViewDate(todayDate(),state.dateOffset);
  }

  function filterHabits(habits,query=state.searchQuery,category=state.categoryFilter){
    return model.filterHabits(habits,query,category,sanitizeCategory);
  }

  function buildCarouselSlides(bySlot,isPending,completedInSlotFor,dueTasks=[]){
    return model.buildCarouselSlides(
      bySlot,
      isPending,
      completedInSlotFor,
      timeOfDayByValue,
      dueTasks
    );
  }

  function focusControl(id,cursorPosition){
    if(!isActive()) return;
    const control=document.getElementById(id);
    if(!control) return;
    if(typeof control.focus==='function') control.focus();
    if(id==='today-habit-search'&&Number.isInteger(cursorPosition)&&
      typeof control.setSelectionRange==='function'){
      try{
        control.setSelectionRange(cursorPosition,cursorPosition);
      }catch(_error){
        // Selection restoration is optional on unsupported controls.
      }
    }
  }

  function rerenderFilters(focusId,cursorPosition){
    if(!isActive()) return;
    rerender();
    focusControl(focusId,cursorPosition);
  }

  function renderHabitRow(habit,date,year,month,options={}){
    return view.renderHabitRow(habit,date,year,month,options,{
      el,
      typeLabels,
      sanitizeCategory,
      isCompletedOnDate,
      isScheduledOn,
      isRestDay,
      completedInMonth,
      expectedForMonth,
      pctFor,
      statusFor,
      getTrackingProgress,
      formatTrackingAmount,
      getHabitActivityMap,
      getActivityRecordForDate,
      loadMonth,
      getBit,
      todayDate,
      formatLocalDate,
      formatDate,
      isSameDay,
      makeAvatar,
      checkmarkSvg,
      contrastTextColor,
      openHabitCalendar:habitId=>{if(isActive()) openHabitCalendar(habitId);},
      toggleHabitDay:(...args)=>{if(isActive()) toggleHabitDay(...args);},
      openTrackingEntry:(...args)=>{if(isActive()) openTrackingEntry(...args);},
      logBreakOccurrence:habit=>isActive()?logBreakOccurrence(habit):undefined,
      logReduceMeasurement:habit=>isActive()?logReduceMeasurement(habit):undefined,
      getGoalEventsForHabit:typeof getGoalEventsForHabit==='function'
        ?habitId=>isActive()?getGoalEventsForHabit(habitId):[]
        :undefined,
      getReduceUsage:typeof getReduceUsage==='function'
        ?(habit,usageDate)=>isActive()?getReduceUsage(habit,usageDate):null
        :undefined
    });
  }

  function renderCarousel(container,slideDefinitions,viewDate){
    return view.renderCarousel(container,slideDefinitions,{
      el,
      timeOfDayByValue,
      currentTimeSlot,
      carouselSlotKey:state.carouselSlotKey,
      viewDate,
      year:viewDate.getFullYear(),
      month:viewDate.getMonth(),
      renderHabitRow,
      renderTaskRow:task=>isActive()?renderTodayReminderRow(task):null,
      onCarouselStateChange:(_index,key,meta)=>{
        if(isActive() && !(meta && meta.initial)) state.setCarouselSlotKey(key);
      },
      onCarouselEmpty:()=>{
        if(isActive()) state.resetCarouselSlot();
      },
      requestAnimationFrame,
      ResizeObserver,
      matchMedia
    });
  }

  function renderHeader(viewDate,now,habits){
    return view.renderHeader(viewDate,{
      hour:now.getHours(),
      userName:getUserName(),
      dateOffset:state.dateOffset,
      filtersOpen:state.filtersOpen,
      hasHabits:habits.length>0,
      el,
      icon,
      formatDate,
      onPreviousDay:()=>{
        if(!isActive()) return;
        state.moveToPreviousDay();
        rerender();
      },
      onNextDay:()=>{
        if(!isActive()) return;
        if(state.moveToNextDay()) rerender();
      },
      onToggleFilters:()=>{
        if(!isActive()) return;
        state.toggleFilters();
        rerender();
        if(state.filtersOpen) focusControl('today-habit-search');
      }
    });
  }

  function renderProgress(active,viewDate,vacationPausedCount=0){
    return view.renderProgress(active,viewDate,{
      dateOffset:state.dateOffset,
      vacationPausedCount,
      el,
      summarizeProgress:(habits,date)=>model.summarizeProgress(
        habits,date,isScheduledOn,isRestDay,isCompletedOnDate
      )
    });
  }

  function updateCompletion(habitId,date,completionSlot){
    if(!isActive()) return false;
    const mount=document.getElementById('view');
    if(!mount || typeof mount.querySelectorAll!=='function' ||
        typeof mount.querySelector!=='function') return false;
    const viewDate=getViewDate();
    const targetDate=date instanceof Date?date:new Date(date);
    if(!Number.isFinite(targetDate.getTime()) || !isSameDay(viewDate,targetDate)) return false;

    const habits=getHabits();
    if(!Array.isArray(habits)) return false;
    const active=habits.filter(habit=>habit&&!habit.archived)
      .sort((first,second)=>(Number.isFinite(first.order)?first.order:Infinity)-
        (Number.isFinite(second.order)?second.order:Infinity));
    const habit=active.find(item=>item.id===habitId);
    if(!habit || habit.goalDirection&&habit.goalDirection!=='build' ||
        ['quantitative','timer'].includes(habit.trackingType) ||
        !['morning','afternoon','evening'].includes(habit.timeOfDay) ||
        (completionSlot && completionSlot!==habit.timeOfDay) ||
        !isScheduledOn(habit,viewDate) || isRestDay(habit,viewDate)) return false;

    const rows=Array.from(mount.querySelectorAll(
      '.today-carousel .grouped-row[data-habit-id]'
    )).filter(row=>row.dataset && row.dataset.habitId===habitId);
    const progressCard=mount.querySelector('#today-progress-card');
    // A filtered-out row, or any unexpected duplicate, is safer to refresh
    // through the normal renderer than to patch partially.
    if(rows.length!==1 || !progressCard) return false;

    const existingRow=rows[0];
    const group=existingRow.parentElement;
    if(!group || typeof group.insertBefore!=='function' ||
        typeof group.querySelectorAll!=='function') return false;
    const oldToggle=existingRow.querySelector('.check');
    const restoreToggleFocus=Boolean(oldToggle && document.activeElement===oldToggle);
    const replacement=renderHabitRow(habit,viewDate,viewDate.getFullYear(),
      viewDate.getMonth(),{
        disableSwipe:true,
        showWeekDots:true,
        completionSlot:completionSlot||habit.timeOfDay
      });
    existingRow.replaceWith(replacement);

    // Preserve Today’s pending-first order without rebuilding sibling rows.
    // Keep stable order within the pending and completed groups, and leave
    // task reminders after all habit rows.
    const byId=new Map(active.map(item=>[item.id,item]));
    const visibleRows=Array.from(group.querySelectorAll(
      '.grouped-row[data-habit-id]'
    ));
    const rowPositions=new Map(visibleRows.map((row,index)=>[row,index]));
    visibleRows.sort((first,second)=>{
      const firstHabit=byId.get(first.dataset.habitId);
      const secondHabit=byId.get(second.dataset.habitId);
      const firstDone=firstHabit?isCompletedOnDate(firstHabit,viewDate):false;
      const secondDone=secondHabit?isCompletedOnDate(secondHabit,viewDate):false;
      const statusOrder=Number(firstDone)-Number(secondDone);
      if(statusOrder) return statusOrder;
      const firstOrder=firstHabit&&Number.isFinite(firstHabit.order)?firstHabit.order:Infinity;
      const secondOrder=secondHabit&&Number.isFinite(secondHabit.order)?secondHabit.order:Infinity;
      return firstOrder-secondOrder || rowPositions.get(first)-rowPositions.get(second);
    });
    const firstNonHabit=Array.from(group.children||[]).find(child=>
      !child || typeof child.matches!=='function' ||
      !child.matches('.grouped-row[data-habit-id]')
    )||null;
    for(const row of visibleRows) group.insertBefore(row,firstNonHabit);

    if(restoreToggleFocus){
      const nextToggle=replacement.querySelector('.check');
      if(nextToggle && typeof nextToggle.focus==='function'){
        nextToggle.focus({preventScroll:true});
      }
    }

    const pausedOnViewDate=typeof isHabitOnVacation==='function'
      ?active.filter(item=>isHabitOnVacation(item,viewDate)):[];
    progressCard.replaceWith(renderProgress(active,viewDate,pausedOnViewDate.length));
    if(state.dateOffset===0) syncBackfillButton(active,todayDate());
    return true;
  }

  function syncBackfillButton(active,today){
    if(!isActive()) return false;
    const scheduled=active.filter(habit=>
      isScheduledOn(habit,today)&&!isRestDay(habit,today)
    );
    const completed=scheduled.filter(habit=>isCompletedOnDate(habit,today));
    const yesterday=new Date(today);
    yesterday.setDate(yesterday.getDate()-1);
    const scheduledYesterday=active.filter(habit=>
      isScheduledOn(habit,yesterday)&&!isRestDay(habit,yesterday)
    );
    const shouldShow=scheduled.length>0&&
      completed.length===scheduled.length&&scheduledYesterday.length>0;
    const slot=document.getElementById('backfill-slot');
    if(!slot) return;
    const button=slot.querySelector('#backfill-btn');
    if(shouldShow&&!button){
      const action=el('button',{
        class:'btn secondary',
        type:'button',
        style:'margin-top:12px; padding:10px; font-size:0.875rem'
      },'↺ Log yesterday');
      action.id='backfill-btn';
      action.onclick=()=>{if(isActive()) openQuickBackfill(active,yesterday);};
      slot.appendChild(action);
    }else if(!shouldShow&&button){
      button.remove();
    }
  }

  function render(container){
    if(!isActive()) return null;
    const today=todayDate();
    const now=getNow();
    const viewDate=getViewDate();
    const year=viewDate.getFullYear();
    const month=viewDate.getMonth();
    const sourceHabits=getHabits();
    const habits=Array.isArray(sourceHabits)?sourceHabits:[];
    const active=habits.filter(habit=>!habit.archived)
      .sort((first,second)=>{
        const firstOrder=first && Number.isFinite(first.order) ? first.order : Number.POSITIVE_INFINITY;
        const secondOrder=second && Number.isFinite(second.order) ? second.order : Number.POSITIVE_INFINITY;
        return firstOrder-secondOrder;
      });
    const archived=habits.filter(habit=>habit.archived)
      .sort((first,second)=>{
        const firstOrder=first && Number.isFinite(first.order) ? first.order : Number.POSITIVE_INFINITY;
        const secondOrder=second && Number.isFinite(second.order) ? second.order : Number.POSITIVE_INFINITY;
        return firstOrder-secondOrder;
      });
    const filteredActive=filterHabits(active,state.searchQuery,state.categoryFilter);
    const filteredArchived=filterHabits(archived,state.searchQuery,state.categoryFilter);

    container.appendChild(renderHeader(viewDate,now,habits));
    const lastBackupAt=getLastBackupAt();
    view.renderBackupBanner(container,{
      el,
      icon,
      // Do not treat a missing backup timestamp as an overdue backup. New
      // installs and sample-data demos have nothing overdue to remind about.
      show:active.length>0&&Number.isFinite(lastBackupAt)&&lastBackupAt>0&&
        (now.getTime()-lastBackupAt>7*86400000),
      onExport:()=>{if(isActive()) openExportSheet();}
    });

    if(!active.length&&!archived.length){
      view.renderEmptyState(container,starterTemplates,{
        el,
        onSelectTemplate:template=>{
          if(isActive()) addStarterTemplate(template);
        }
      });
      const dueTasks=getTodayDueTasks();
      if(dueTasks.length){
        const taskOnlySlides=buildCarouselSlides({
          morning:[],afternoon:[],evening:[],anytime:[]
        },()=>true,()=>null,dueTasks);
        renderCarousel(container,taskOnlySlides,viewDate);
      }
      container.appendChild(createInlineAddAction('habit'));
      return container;
    }

    const vacation=typeof getVacationState==='function' ? getVacationState() : null;
    const viewDateKey=formatLocalDate(viewDate);
    const vacationActiveOnView=Boolean(
      vacation && vacation.active &&
      (typeof isVacationActiveOnDate==='function'
        ? isVacationActiveOnDate(vacation,viewDateKey)
        : false)
    );
    const pausedOnViewDate=typeof isHabitOnVacation==='function'
      ? active.filter(habit=>isHabitOnVacation(habit,viewDate))
      : [];
    if(typeof view.renderVacationBanner==='function' && vacationActiveOnView && pausedOnViewDate.length>0){
      const formatShort=iso=>{
        if(typeof iso!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
        const parsed=new Date(iso+'T00:00:00');
        if(!Number.isFinite(parsed.getTime()) || formatLocalDate(parsed)!==iso) return '';
        return formatDate(parsed,{month:'short',day:'numeric'});
      };
      const rangeLabel=vacation.endDate
        ? formatShort(vacation.startDate)+' – '+formatShort(vacation.endDate)
        : 'Until turned off';
      view.renderVacationBanner(container,{
        el,
        show:true,
        habitCount:pausedOnViewDate.length,
        rangeLabel,
        onManage:()=>{if(isActive() && typeof openVacationSheet==='function') openVacationSheet();},
        onEnd:()=>{if(isActive() && typeof endVacation==='function') endVacation();}
      });
    }

    container.appendChild(renderProgress(active,viewDate,pausedOnViewDate.length));
    view.renderFilters(container,{
      el,
      habits,
      filteredActive,
      filteredArchived,
      activeCount:active.length,
      query:state.searchQuery,
      categoryFilter:state.categoryFilter,
      filtersOpen:state.filtersOpen,
      viewDate,
      sanitizeCategory,
      isScheduledOn,
      isRestDay,
      onSearchInput:(value,cursorPosition)=>{
        if(!isActive()) return;
        state.searchQuery=value;
        rerenderFilters('today-habit-search',cursorPosition);
      },
      onCategoryChange:value=>{
        if(!isActive()) return;
        state.categoryFilter=value;
        rerenderFilters('today-habit-category');
      },
      onClearFilters:()=>{
        if(!isActive()) return;
        state.clearFilters();
        rerenderFilters('today-habit-search',0);
      }
    });

    if(state.dateOffset===0){
      container.appendChild(el('div',{id:'backfill-slot'}));
      syncBackfillButton(active,today);
    }

    const scheduled=filteredActive.filter(habit=>
      isScheduledOn(habit,viewDate)&&!isRestDay(habit,viewDate)
    );
    const bySlot={morning:[],afternoon:[],evening:[],anytime:[]};
    for(const habit of scheduled){
      const slot=slotOrder.includes(habit.timeOfDay)?habit.timeOfDay:'anytime';
      bySlot[slot].push(habit);
    }

    const dueTasks=getTodayDueTasks();
    const isPending=habit=>!isCompletedOnDate(habit,viewDate);
    const slideDefinitions=buildCarouselSlides(
      bySlot,
      isPending,
      habit=>{
        const record=getActivityRecordForDate(habit,viewDate);
        return record&&record.completedInSlot;
      },
      dueTasks
    );
    const emptyCarouselMessage=!slideDefinitions.length && pausedOnViewDate.length>0 && !dueTasks.length
      ? 'Scheduled habits are paused for vacation.'
      : '';
    view.renderCarousel(container,slideDefinitions,{
      el,
      timeOfDayByValue,
      currentTimeSlot,
      carouselSlotKey:state.carouselSlotKey,
      viewDate,
      year:viewDate.getFullYear(),
      month:viewDate.getMonth(),
      emptyMessage:emptyCarouselMessage,
      renderHabitRow,
      renderTaskRow:task=>isActive()?renderTodayReminderRow(task):null,
      onCarouselStateChange:(_index,key)=>{
        if(isActive()) state.setCarouselSlotKey(key);
      },
      onCarouselEmpty:()=>{
        if(isActive()) state.resetCarouselSlot();
      },
      requestAnimationFrame,
      ResizeObserver,
      matchMedia
    });

    view.renderArchivedSection(container,filteredArchived,{
      el,
      showArchived:state.archivedSectionVisible,
      viewDate,
      year,
      month,
      renderHabitRow,
      onShowArchived:()=>{
        if(!isActive()) return;
        state.showArchivedSection();
        rerender();
      },
      onHideArchived:()=>{
        if(!isActive()) return;
        state.hideArchivedSection();
        rerender();
      }
    });
    if(state.dateOffset===0 && active.length>0 && !(vacation && vacation.active) &&
        typeof openVacationSheet==='function'){
      const vacationButton=el('button',{
        class:'btn secondary today-vacation-btn',
        type:'button',
        id:'today-vacation-btn'
      },'Take a vacation');
      vacationButton.onclick=()=>{if(isActive()) openVacationSheet();};
      container.appendChild(vacationButton);
    }
    container.appendChild(createInlineAddAction('habit'));
    return container;
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    return true;
  }

  return Object.freeze({
    render,
    getViewDate,
    filterHabits,
    buildCarouselSlides,
    syncBackfillButton,
    updateCompletion,
    dispose,
    get isDisposed(){return disposed;}
  });
}
