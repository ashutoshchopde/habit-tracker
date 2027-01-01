import { isHexColor,setHexColorStyle,setPercentageStyle } from '../utils/view-style.mjs';
import { HabitTaxonomyModel } from '../models/habit-taxonomy-model.mjs';

const carouselResizeObservers=new WeakMap();

function cleanupCarousel(view){
  if(!view || (typeof view!=='object' && typeof view!=='function')) return false;
  const observer=carouselResizeObservers.get(view);
  if(!observer) return false;
  observer.disconnect();
  carouselResizeObservers.delete(view);
  return true;
}
  'use strict';

  function requireContext(context,required){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Today view requires an application context');
    }
    for (const name of required){
      if (typeof context[name] !== 'function'){
        throw new TypeError('Today view requires ' + name);
      }
    }
  }

  function renderHeader(viewDate,context){
    requireContext(context,['el','icon','formatDate','onPreviousDay','onNextDay','onToggleFilters']);
    const hour = Number.isInteger(context.hour) ? context.hour : 12;
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const userName = typeof context.userName === 'string' ? context.userName : '';
    const name = userName ? ', ' + userName : '';
    const dateOffset = Number.isInteger(context.dateOffset) ? context.dateOffset : 0;
    const filtersOpen = context.filtersOpen === true;
    const hasHabits = context.hasHabits === true;
    const dateText = context.formatDate(viewDate,{
      weekday:'long',day:'numeric',month:'long'
    });
    const datePrefix = dateOffset === 0 ? 'Today' : dateOffset === -1 ? 'Yesterday' : '';
    const dateLabel = datePrefix ? datePrefix + ' · ' + dateText : dateText;

    const previous = context.el('button',{
      class:'date-step-btn',type:'button','aria-label':'Previous day',
      title:'View previous day'
    },context.icon('chevron-left'));
    previous.onclick = context.onPreviousDay;

    const next = context.el('button',{
      class:'date-step-btn',type:'button','aria-label':'Next day',
      title:'View next day',disabled:dateOffset >= 0
    },context.icon('chevron-right'));
    next.onclick = context.onNextDay;

    const dateNav = context.el('div',{
      class:'today-date-nav','role':'group','aria-label':'Date navigation'
    },
      previous,
      context.el('span',{class:'today-date-label','aria-live':'polite'},dateLabel),
      next
    );

    const searchAndFilterButton = context.el('button',{
      class:'today-icon-btn',type:'button','aria-label':'Search and filter habits',
      'aria-expanded':String(filtersOpen),'aria-controls':'today-filter-panel',
      title:'Search and filter habits'
    },context.icon('search'));
    searchAndFilterButton.onclick = context.onToggleFilters;

    const actions = hasHabits
      ? context.el('div',{class:'today-actions'},searchAndFilterButton)
      : context.el('div',{class:'today-actions','aria-hidden':'true'});

    return context.el('section',{class:'today-header','aria-label':'Today overview'},
      context.el('div',{class:'today-header-copy'},
        context.el('div',{class:'today-greeting'},greeting + name + ' ☀️'),
        dateNav
      ),
      actions
    );
  }

  function renderProgress(active,viewDate,context){
    requireContext(context,['el','summarizeProgress']);
    const summary = context.summarizeProgress(active,viewDate);
    const completed = Number.isFinite(summary && summary.completed) ? summary.completed : 0;
    const total = Number.isFinite(summary && summary.total) ? summary.total : 0;
    const remaining = Number.isFinite(summary && summary.remaining)
      ? Math.max(0,summary.remaining)
      : Math.max(0,total-completed);
    const rawPercent = summary && summary.percent;
    const percent = Number.isFinite(rawPercent) ? Math.max(0,Math.min(100,rawPercent)) : 0;
    const dateOffset = Number.isInteger(context.dateOffset) ? context.dateOffset : 0;
    const title = dateOffset === 0 ? "Today's progress" : 'Daily progress';
    const vacationPausedCount = Number.isInteger(context.vacationPausedCount) ? context.vacationPausedCount : 0;
    const subtitle = total === 0
      ? (vacationPausedCount > 0 ? 'Habits paused for vacation' : 'No habits scheduled for this day')
      : remaining === 0 ? 'All scheduled habits completed!' :
      remaining + ' habit' + (remaining === 1 ? '' : 's') + ' remaining';

    const progressRing=context.el('div',{
      class:'today-progress-ring',role:'progressbar',
      'aria-label':'Scheduled habits completed',
      'aria-valuemin':'0','aria-valuemax':'100',
      'aria-valuenow':String(percent),
      'aria-valuetext':completed + ' of ' + total + ' completed'
    },context.el('span',{class:'today-progress-ring-value'},percent + '%'));
    setPercentageStyle(progressRing,'--progress',percent);
    return context.el('section',{
      class:'today-progress-card',id:'today-progress-card','aria-label':'Daily progress'
    },
      context.el('div',{class:'today-progress-layout'},
        progressRing,
        context.el('div',{class:'today-progress-details'},
          context.el('div',{class:'today-progress-top'},
            context.el('span',{},title),
            context.el('span',{class:'today-progress-count'},completed + ' / ' + total)
          ),
          context.el('div',{class:'today-progress-sub','aria-live':'polite'},subtitle)
        )
      )
    );
  }

  function renderFilters(view,context){
    requireContext(context,[
      'el','sanitizeCategory','isScheduledOn','isRestDay',
      'onSearchInput','onCategoryChange','onClearFilters'
    ]);
    const el = context.el;
    const habits = Array.isArray(context.habits) ? context.habits : [];
    const filteredActive = Array.isArray(context.filteredActive) ? context.filteredActive : [];
    const filteredArchived = Array.isArray(context.filteredArchived) ? context.filteredArchived : [];
    const activeCount = Number.isFinite(context.activeCount) ? context.activeCount : filteredActive.length;
    const query = typeof context.query === 'string' ? context.query : '';
    const categoryFilter = typeof context.categoryFilter === 'string' ? context.categoryFilter : 'all';
    const viewDate = context.viewDate;
    const filtersActive = !!query.trim() || categoryFilter !== 'all';

    const filterPanel = el('section',{
      id:'today-filter-panel',class:'habit-filter-panel','aria-label':'Find habits'
    });
    const search = el('input',{
      id:'today-habit-search',type:'search',
      placeholder:'Search habits, categories or tags',
      'aria-label':'Search habits by name, category or tag',
      autocomplete:'off'
    });
    search.value = query;
    search.addEventListener('input',() => {
      const cursorPosition = search.selectionStart;
      context.onSearchInput(search.value,cursorPosition);
    });
    const searchWrap = el('div',{class:'habit-filter-search'},
      el('label',{class:'sr-only',for:'today-habit-search'},'Search habits'),
      search);

    const categories = Array.from(new Set(
      habits.map(habit => context.sanitizeCategory(habit.category))
    )).sort();
    const categorySelect = el('select',{
      id:'today-habit-category',
      'aria-label':'Filter habits by category'
    });
    categorySelect.appendChild(el('option',{value:'all'},'All categories'));
    for (const category of categories){
      categorySelect.appendChild(el('option',{value:category},category));
    }
    categorySelect.value = categoryFilter;
    categorySelect.addEventListener('change',() => {
      context.onCategoryChange(categorySelect.value);
    });

    filterPanel.appendChild(searchWrap);
    filterPanel.appendChild(el('div',{class:'habit-filter-category'},categorySelect));
    if (filtersActive){
      const clear = el('button',{class:'habit-filter-clear',type:'button'},'Clear filters');
      clear.onclick = context.onClearFilters;
      filterPanel.appendChild(clear);
    }
    filterPanel.hidden = context.filtersOpen !== true;
    view.appendChild(filterPanel);

    if (filtersActive){
      const archivedSuffix = filteredArchived.length
        ? ' · ' + filteredArchived.length + ' archived match' +
          (filteredArchived.length === 1 ? '' : 'es')
        : '';
      view.appendChild(el('div',{
        class:'habit-filter-summary',role:'status','aria-live':'polite'
      },filteredActive.length + ' of ' + activeCount + ' active habit' +
        (activeCount === 1 ? '' : 's') + ' match' + archivedSuffix));
      if (!filteredActive.length && !filteredArchived.length){
        view.appendChild(el('div',{class:'habit-filter-empty'},
          'No habits match your search and category filter.'));
      } else if (filteredActive.length && !filteredActive.some(habit =>
        context.isScheduledOn(habit,viewDate) && !context.isRestDay(habit,viewDate))){
        view.appendChild(el('div',{class:'habit-filter-empty'},
          'No matching active habits are scheduled for this day.'));
      }
    }

    return filtersActive;
  }

  function renderCarousel(view,slideDefs,context){
    if (!context || typeof context !== 'object' ||
        !context.timeOfDayByValue || typeof context.timeOfDayByValue !== 'object'){
      throw new TypeError('Today view requires timeOfDayByValue');
    }
    requireContext(context,[
      'el','currentTimeSlot','renderHabitRow','renderTaskRow',
      'onCarouselStateChange','onCarouselEmpty','requestAnimationFrame','matchMedia'
    ]);
    cleanupCarousel(view);
    const definitions = Array.isArray(slideDefs) ? slideDefs : [];
    const el = context.el;
    if (!definitions.length){
      context.onCarouselEmpty();
      const emptyMessage = typeof context.emptyMessage === 'string' && context.emptyMessage
        ? context.emptyMessage
        : 'No matching habits or tasks are scheduled for this day.';
      view.appendChild(el('div',{class:'today-slide-empty'},emptyMessage));
      return null;
    }

    const slotKeys = ['morning','afternoon','evening'];
    const rememberedIndex = definitions.findIndex(definition =>
      definition.key === context.carouselSlotKey);
    let defaultSlide = rememberedIndex;
    if (defaultSlide < 0){
      const preferredIndex = slotKeys.indexOf(context.currentTimeSlot());
      const searchOrder = [0,1,2].map(offset => (preferredIndex + offset) % 3);
      const preferredKey = searchOrder
        .map(index => slotKeys[index])
        .find(key => definitions.some(definition => definition.key === key));
      defaultSlide = preferredKey
        ? definitions.findIndex(definition => definition.key === preferredKey)
        : definitions.findIndex(definition => definition.key === 'anytime');
      if (defaultSlide < 0) defaultSlide = 0;
    }

    let activeIndex = defaultSlide;
    // Initial selection is derived from the current time. Do not persist this
    // automatic choice as a user preference; otherwise a stale slot can win
    // on the next fresh Today render.
    context.onCarouselStateChange(defaultSlide,definitions[defaultSlide].key,{initial:true});
    const paginationEnabled = definitions.length > 1;
    const dotsWrap = paginationEnabled ? el('div',{
      class:'carousel-dots','role':'group','aria-label':'Time of day views'
    }) : null;
    const slideLabels = definitions.map(definition =>
      context.timeOfDayByValue[definition.key].label);
    const carousel = el('div',{
      class:'today-carousel',role:'region',
      'aria-label':'Swipe between ' + slideLabels.join(', ') + ' lists',
      tabindex:'0'
    });
    const slideElements = [];
    const dotElements = [];

    const setActiveDot = index => {
      dotElements.forEach((dot,dotIndex) => {
        dot.classList.toggle('active',dotIndex === index);
        if (dotIndex === index) dot.setAttribute('aria-current','true');
        else dot.removeAttribute('aria-current');
      });
      slideElements.forEach((slide,slideIndex) => {
        const active = slideIndex === index;
        slide.classList.toggle('active',active);
        slide.inert = !active;
        if (active) slide.removeAttribute('aria-hidden');
        else slide.setAttribute('aria-hidden','true');
      });
    };

    const scrollToSlide = index => {
      const slide = slideElements[index];
      if (!slide) return;
      activeIndex = index;
      context.onCarouselStateChange(index,definitions[index].key);
      // Batch all geometry reads before the scroll write. Do not toggle the
      // inline scroll-behavior style around scrollTo; the behavior option is
      // sufficient and avoids an unnecessary style/layout invalidation.
      const carouselRect=carousel.getBoundingClientRect();
      const slideRect=slide.getBoundingClientRect();
      const left=carousel.scrollLeft+slideRect.left-carouselRect.left;
      const reducedMotion=context.matchMedia('(prefers-reduced-motion: reduce)');
      const shouldReduceMotion=!!(reducedMotion && reducedMotion.matches);
      carousel.scrollTo({left,behavior:shouldReduceMotion?'auto':'smooth'});
      setActiveDot(index);
    };

    definitions.forEach((definition,index) => {
      const timeOption = context.timeOfDayByValue[definition.key];
      const hasTasks=definition.rows.some(item=>item&&item.task);
      const slide = el('section',{
        class:'today-slide','data-slide-index':String(index),
        'data-time-of-day':definition.key,
        'aria-label':timeOption.label + (hasTasks?' habits and tasks':' habits')
      });
      if (!definition.rows.length){
        slide.appendChild(el('div',{class:'today-slide-empty'},
          'No ' + timeOption.label + ' habits scheduled.'));
      } else {
        const group = el('div',{class:'grouped'});
        for (const item of definition.rows){
          if(item&&item.task){
            group.appendChild(context.renderTaskRow(item.task));
            continue;
          }
          group.appendChild(context.renderHabitRow(item.habit,context.viewDate,
            context.year,context.month,{
              disableSwipe:true,showWeekDots:true,completionSlot:definition.key,
              ...(item.carryoverLabel ? {carryoverLabel:item.carryoverLabel} : {})
            }));
        }
        slide.appendChild(group);
      }
      slideElements.push(slide);
      carousel.appendChild(slide);

      if (paginationEnabled){
        const dot = el('button',{
          class:'carousel-dot' + (index === defaultSlide ? ' active' : ''),
          type:'button',
          'aria-label':'View ' + timeOption.label + (hasTasks?' habits and tasks':' habits'),
          title:'View ' + timeOption.label + (hasTasks?' habits and tasks':' habits')
        });
        dot.dataset.slideIndex = String(index);
        dot.onclick = () => scrollToSlide(index);
        if (index === defaultSlide) dot.setAttribute('aria-current','true');
        dotElements.push(dot);
        dotsWrap.appendChild(dot);
      }
    });

    setActiveDot(defaultSlide);
    if (paginationEnabled) view.appendChild(dotsWrap);
    view.appendChild(carousel);

    let carouselReady = false;
    const currentSlideIndex = () => Math.max(0,Math.min(slideElements.length-1,activeIndex));
    const alignActiveSlide = () => {
      if (!carousel.isConnected || !carousel.clientWidth) return;
      const index=currentSlideIndex();
      const width=carousel.clientWidth;
      carousel.scrollLeft=index*width;
      setActiveDot(index);
    };
    context.requestAnimationFrame(() => {
      if (!carousel.isConnected) return;
      alignActiveSlide();
      carouselReady = true;
      if (typeof context.ResizeObserver === 'function'){
        cleanupCarousel(view);
        const resizeObserver=new context.ResizeObserver(()=>{
          if(!carouselReady || !carousel.isConnected ||
              carouselResizeObservers.get(view)!==resizeObserver) return;
          context.requestAnimationFrame(alignActiveSlide);
        });
        carouselResizeObservers.set(view,resizeObserver);
        resizeObserver.observe(carousel);
      }
    });

    let scrollFrame = null;
    carousel.addEventListener('scroll',() => {
      if (!carouselReady || scrollFrame) return;
      scrollFrame = context.requestAnimationFrame(() => {
        const index = Math.max(0,Math.min(slideElements.length-1,
          Math.round(carousel.scrollLeft / Math.max(1,carousel.clientWidth))));
        activeIndex = index;
        context.onCarouselStateChange(index,definitions[index].key);
        setActiveDot(index);
        scrollFrame = null;
      });
    },{passive:true});

    return carousel;
  }

  function renderBackupBanner(view,context){
    requireContext(context,['el','icon','onExport']);
    if (context.show !== true) return false;
    const banner = context.el('button',{class:'backup-banner',type:'button'},
      context.el('span',{class:'backup-warning-label'},
        context.icon('warning'),
        context.el('span',{},'Backup overdue')
      ),
      context.el('span',{},'Tap to export')
    );
    banner.addEventListener('click',context.onExport);
    view.appendChild(banner);
    return true;
  }

  function renderVacationBanner(view,context){
    requireContext(context,['el','onManage','onEnd']);
    if (context.show !== true) return false;
    const el = context.el;
    const count = Number.isInteger(context.habitCount) ? context.habitCount : 0;
    const rangeLabel = typeof context.rangeLabel === 'string' ? context.rangeLabel : '';
    const detailParts = [
      count + ' habit' + (count === 1 ? '' : 's') + ' paused',
      ...(rangeLabel ? [rangeLabel] : []),
      'Streaks frozen · Tasks still shown'
    ];
    const banner = el('section',{
      class:'vacation-banner',
      id:'today-vacation-banner',
      'aria-label':'Vacation mode active'
    },
      el('div',{class:'vacation-banner-copy'},
        el('strong',{class:'vacation-banner-title'},'Vacation mode active'),
        el('span',{class:'vacation-banner-meta'},detailParts.join(' · '))
      ),
      el('div',{class:'vacation-banner-actions'},
        el('button',{
          class:'vacation-banner-btn',
          type:'button',
          id:'today-vacation-manage',
          onclick:context.onManage
        },'Manage'),
        el('button',{
          class:'vacation-banner-btn secondary',
          type:'button',
          id:'today-vacation-end',
          onclick:context.onEnd
        },'End')
      )
    );
    view.appendChild(banner);
    return true;
  }

  function renderEmptyState(view,templates,context){
    requireContext(context,['el','onSelectTemplate']);
    const empty = context.el('div',{class:'empty'},
      'Start your first habit using the + button above.');
    const grid = context.el('div',{class:'template-grid'});
    for (const template of Array.isArray(templates) ? templates : []){
      const button = context.el('button',{class:'template-btn',type:'button'},
        context.el('span',{},template.icon),
        context.el('span',{},template.name));
      button.onclick = () => context.onSelectTemplate(template);
      grid.appendChild(button);
    }
    view.appendChild(empty);
    view.appendChild(grid);
    return true;
  }

  function renderArchivedSection(view,habits,context){
    requireContext(context,['el','renderHabitRow','onShowArchived','onHideArchived']);
    const archived = Array.isArray(habits) ? habits : [];
    if (!archived.length) return false;
    if (context.showArchived !== true){
      const button = context.el('button',{
        class:'btn secondary',type:'button',style:'margin-top:18px'
      },'Show archived (' + archived.length + ')');
      button.onclick = context.onShowArchived;
      view.appendChild(button);
      return true;
    }

    view.appendChild(context.el('div',{class:'section-header'},'Archived'));
    const group = context.el('div',{class:'grouped'});
    for (const habit of archived){
      group.appendChild(context.renderHabitRow(
        habit,context.viewDate,context.year,context.month,{disableSwipe:true}
      ));
    }
    view.appendChild(group);
    const button = context.el('button',{
      class:'btn secondary',type:'button',style:'margin-top:14px'
    },'Hide archived');
    button.onclick = context.onHideArchived;
    view.appendChild(button);
    return true;
  }



function nonBuildUnitLabel(habit,value){
  if(habit.trackingType==='timer') return 'min';
  if(habit.unit) return habit.unit;
  if(habit.trackingType==='binary') return value===1?'time':'times';
  return 'units';
}

function formatNonBuildValue(habit,value,formatTrackingAmount){
  const kind=habit.trackingType==='timer'?'timer':'quantitative';
  return formatTrackingAmount(value,kind);
}

function getGoalEventsSafe(context,habitId){
  if(typeof context.getGoalEventsForHabit!=='function') return [];
  const events=context.getGoalEventsForHabit(habitId);
  return Array.isArray(events)?events:[];
}

function getReduceUsageSummary(habit,date,events,context){
  if(typeof context.getReduceUsage==='function'){
    const usage=context.getReduceUsage(habit,date);
    if(usage&&typeof usage==='object') return usage;
  }
  const dateKey=context.formatLocalDate(date);
  const matched=events.filter(event=>event&&event.kind==='measurement'&&event.date===dateKey);
  const rawTotal=matched.reduce((sum,event)=>sum+(
    event.durationSeconds!==null&&event.durationSeconds!==undefined
      ?event.durationSeconds
      :(event.value||0)
  ),0);
  const total=habit.trackingType==='timer'?rawTotal/60:rawTotal;
  const limit=Number.isFinite(habit.limitValue)?habit.limitValue:0;
  return {
    total,
    limit,
    remaining:Math.max(0,limit-total),
    withinLimit:limit>0&&total<=limit,
    percent:limit>0?Math.min(100,Math.round(total/limit*100)):0,
    events:matched.length
  };
}

function renderMiniWeekDots(habit,referenceDate,context){
  requireContext(context,[
    'el','todayDate','getHabitActivityMap','formatLocalDate','isScheduledOn',
    'getTrackingProgress','getBit','loadMonth','formatTrackingAmount',
    'formatDate','isSameDay','isCompletedOnDate'
  ]);
  const el=context.el;
  const wrap=el('div',{
    class:'habit-dots-row','role':'group',
    'aria-label':'Last seven days for '+habit.name
  });
  const today=context.todayDate();
  const isBuild=!habit.goalDirection||habit.goalDirection==='build';
  const records=context.getHabitActivityMap(habit);
  const goalEvents=isBuild?[]:getGoalEventsSafe(context,habit.id);
  const eventsByDate=new Map();
  for(const event of goalEvents){
    if(!event||!event.date) continue;
    const list=eventsByDate.get(event.date)||[];
    list.push(event);
    eventsByDate.set(event.date,list);
  }
  let streak=0;
  const supportsDailyStreak=['daily','weekdays','weekend','specific_days'].includes(habit.type);

  for(let offset=6;offset>=0;offset--){
    const date=new Date(referenceDate);
    date.setDate(date.getDate()-offset);
    const dateKey=context.formatLocalDate(date);
    const record=records.get(dateKey)||null;
    const scheduled=context.isScheduledOn(habit,date);
    const rest=typeof context.isRestDay==='function'&&context.isRestDay(habit,date);
    let stateKey='off';
    let label='Not scheduled';

    if(rest){
      stateKey='rest';
      label='Rest day';
    }else if(!isBuild){
      const dayEvents=eventsByDate.get(dateKey)||[];
      if(habit.goalDirection==='break'){
        const occurrences=dayEvents.filter(event=>event.kind==='occurrence').length;
        if(occurrences>0){
          stateKey='lapse';
          label=occurrences===1?'1 occurrence':occurrences+' occurrences';
        }else if(scheduled){
          if(date<=today){
            stateKey='on';
            label=context.isSameDay(date,today)?'Clean so far today':'Clean day';
          }else{
            stateKey='pending';
            label='Upcoming';
          }
        }
      }else{
        const measurements=dayEvents.filter(event=>event.kind==='measurement');
        if(measurements.length>0){
          const rawTotal=measurements.reduce((sum,event)=>sum+(
            event.durationSeconds!==null&&event.durationSeconds!==undefined
              ?event.durationSeconds
              :(event.value||0)
          ),0);
          const dayTotal=habit.trackingType==='timer'?rawTotal/60:rawTotal;
          stateKey='measured';
          label=formatNonBuildValue(habit,dayTotal,context.formatTrackingAmount)+' '+
            nonBuildUnitLabel(habit,dayTotal)+' logged';
        }else if(scheduled){
          if(date<today){
            stateKey='on';
            label='Zero logged';
          }else{
            stateKey='pending';
            label='No usage logged yet';
          }
        }
      }
    }else{
      const trackedProgress=context.getTrackingProgress(habit,date);
      const completed=trackedProgress?trackedProgress.complete:
        record?record.status==='completed':
          context.getBit(context.loadMonth(habit.id,date.getFullYear(),date.getMonth()),
            date.getDate()-1)===1;
      const partial=trackedProgress
        ?trackedProgress.current>0&&!trackedProgress.complete
        :!!(record&&record.status==='partial');
      if(partial){
        stateKey='partial';
        label=trackedProgress
          ?'Partially completed · '+(habit.trackingType==='timer'
            ?context.formatTrackingAmount(trackedProgress.current,'timer')+' of '+
              context.formatTrackingAmount(trackedProgress.target,'timer')+' minutes'
            :context.formatTrackingAmount(trackedProgress.current,'quantitative')+' of '+
              context.formatTrackingAmount(trackedProgress.target,'quantitative')+' '+habit.unit)
          :'Partially completed';
      }else if(completed){
        stateKey='on';
        label='Completed';
      }else if(scheduled){
        stateKey=date<today?'missed':'pending';
        label=date<today?'Not completed':'Not yet completed';
      }
    }
    const dateLabel=context.formatDate(date,{month:'short',day:'numeric'});
    wrap.appendChild(el('span',{
      class:'habit-dot '+stateKey,
      role:'img',
      title:dateLabel+': '+label,
      'aria-label':dateLabel+': '+label,
      'data-state':stateKey
    }));
  }

  if(supportsDailyStreak&&isBuild){
    for(let offset=0;offset<7;offset++){
      const date=new Date(referenceDate);
      date.setDate(date.getDate()-offset);
      if(date>today||!context.isScheduledOn(habit,date)) continue;
      const isRest=typeof context.isRestDay==='function'&&context.isRestDay(habit,date);
      if(isRest) continue;
      const completed=context.isCompletedOnDate(habit,date);
      if(completed) streak++;
      else if(context.isSameDay(date,today)) continue;
      else break;
    }
    if(streak>0) wrap.appendChild(el('span',{class:'habit-streak-lbl'},streak+'d streak'));
  }else if(supportsDailyStreak&&habit.goalDirection==='break'){
    for(let offset=0;offset<7;offset++){
      const date=new Date(referenceDate);
      date.setDate(date.getDate()-offset);
      if(date>today||!context.isScheduledOn(habit,date)) continue;
      const dateKey=context.formatLocalDate(date);
      const isRest=typeof context.isRestDay==='function'&&context.isRestDay(habit,date);
      if(isRest) continue;
      const occurrences=(eventsByDate.get(dateKey)||[]).filter(event=>event.kind==='occurrence').length;
      if(occurrences===0) streak++;
      else break;
    }
    if(streak>0) wrap.appendChild(el('span',{class:'habit-streak-lbl'},streak+'d clean'));
  }
  return wrap;
}

function renderHabitRow(habit,today,year,month,options={},context){
  requireContext(context,[
    'el','sanitizeCategory','isCompletedOnDate','isScheduledOn',
    'completedInMonth','expectedForMonth','pctFor','statusFor',
    'getTrackingProgress','formatTrackingAmount','makeAvatar','checkmarkSvg',
    'contrastTextColor','openHabitCalendar','toggleHabitDay','openTrackingEntry',
    'logBreakOccurrence','logReduceMeasurement','getHabitActivityMap',
    'formatLocalDate','todayDate','formatDate','getBit','loadMonth',
    'isSameDay'
  ]);
  if(!context.typeLabels||typeof context.typeLabels!=='object'||Array.isArray(context.typeLabels)){
    throw new TypeError('Today view requires type labels');
  }
  const el=context.el;
  const isBuild=!habit.goalDirection||habit.goalDirection==='build';
  const done=context.isCompletedOnDate(habit,today);
  const scheduled=context.isScheduledOn(habit,today)&&!habit.archived;
  const completed=isBuild?context.completedInMonth(habit,year,month):0;
  const expected=isBuild?context.expectedForMonth(habit,year,month,today):0;
  const percent=isBuild?context.pctFor(completed,expected):null;

  const row=el('div',{class:'grouped-row'});
  row.dataset.habitId=habit.id;
  const trackingProgress=isBuild?context.getTrackingProgress(habit,today):null;
  const trackingLabel=trackingProgress
    ?(habit.trackingType==='timer'
      ?context.formatTrackingAmount(trackingProgress.current,'timer')+' / '+
        context.formatTrackingAmount(trackingProgress.target,'timer')+' min'
      :context.formatTrackingAmount(trackingProgress.current,'quantitative')+' / '+
        context.formatTrackingAmount(trackingProgress.target,'quantitative')+' '+habit.unit)
    :'';
  let nonBuildDetail='';
  let nonBuildProgress=null;
  let nonBuildPill=null;
  if(!isBuild){
    const goalEvents=getGoalEventsSafe(context,habit.id);
    const todayKey=context.formatLocalDate(today);
    if(habit.goalDirection==='break'){
      const todayOccurrences=goalEvents.filter(
        event=>event&&event.kind==='occurrence'&&event.date===todayKey
      ).length;
      if(todayOccurrences>0){
        nonBuildDetail=todayOccurrences===1?'1 occurrence today':todayOccurrences+' occurrences today';
        nonBuildPill={className:'pill red',text:todayOccurrences+' today'};
      }else if(scheduled){
        nonBuildDetail='No occurrences today';
        nonBuildPill={className:'pill green',text:'Clean'};
      }
    }else{
      const usage=getReduceUsageSummary(habit,today,goalEvents,context);
      const unitLabel=nonBuildUnitLabel(habit,usage.total);
      const periodWord=habit.limitPeriod==='week'
        ?'this week'
        :habit.limitPeriod==='month'
          ?'this month'
          :'today';
      const totalLabel=formatNonBuildValue(habit,usage.total,context.formatTrackingAmount);
      if(usage.limit>0){
        const limitLabel=formatNonBuildValue(habit,usage.limit,context.formatTrackingAmount);
        const remainingLabel=formatNonBuildValue(habit,usage.remaining,context.formatTrackingAmount);
        nonBuildDetail=totalLabel+' / '+limitLabel+' '+unitLabel+' '+periodWord+
          (usage.withinLimit?' · '+remainingLabel+' left':' · over limit');
        nonBuildProgress={
          ratio:Math.max(0,Math.min(1,usage.total/usage.limit)),
          overLimit:!usage.withinLimit,
          text:nonBuildDetail
        };
        nonBuildPill=usage.withinLimit
          ?{className:usage.total>0?'pill amber':'pill green',text:usage.percent+'%'}
          :{className:'pill red',text:'Over'};
      }else{
        nonBuildDetail=usage.total>0
          ?totalLabel+' '+unitLabel+' '+periodWord
          :'No usage logged '+periodWord;
        if(usage.total>0){
          nonBuildPill={className:'pill neutral',text:totalLabel+' '+unitLabel};
        }
      }
    }
  }
  const habitMeta=el('div',{class:'habit-meta habit-row-meta'},
    el('span',{
      class:'habit-category','data-category':context.sanitizeCategory(habit.category)
    },context.sanitizeCategory(habit.category)),
    el('span',{},(percent!=null?completed+'/'+expected+' · ':'')+
      context.typeLabels[habit.type]),
    !isBuild?el('span',{class:'habit-category'},
      habit.goalDirection==='break'?'Break':'Reduce'):null
  );
  for(const tag of HabitTaxonomyModel.sanitizeTags(habit.tags)){
    habitMeta.appendChild(el('span',{class:'habit-tag','data-tag':tag},tag));
  }
  const habitMain=el('div',{class:'habit-main'},
    el('div',{class:'habit-name'},habit.name),
    habitMeta
  );
  if(trackingProgress){
    habitMain.appendChild(el('div',{class:'habit-tracking-detail'},trackingLabel));
    const progressFill=el('span');
    setPercentageStyle(progressFill,'width',Math.round(trackingProgress.ratio*100));
    habitMain.appendChild(el('div',{
      class:'habit-tracking-progress',
      role:'progressbar',
      'aria-label':habit.name+' daily progress',
      'aria-valuemin':'0',
      'aria-valuemax':'100',
      'aria-valuenow':String(Math.round(trackingProgress.ratio*100)),
      'aria-valuetext':trackingLabel
    },progressFill));
  }else if(nonBuildDetail){
    habitMain.appendChild(el('div',{class:'habit-tracking-detail'},nonBuildDetail));
    if(nonBuildProgress){
      const progressFill=el('span');
      setPercentageStyle(progressFill,'width',Math.round(nonBuildProgress.ratio*100));
      habitMain.appendChild(el('div',{
        class:'habit-tracking-progress'+(nonBuildProgress.overLimit?' is-over-limit':''),
        role:'progressbar',
        'aria-label':habit.name+' usage limit progress',
        'aria-valuemin':'0',
        'aria-valuemax':'100',
        'aria-valuenow':String(Math.round(nonBuildProgress.ratio*100)),
        'aria-valuetext':nonBuildProgress.text
      },progressFill));
    }
  }
  if(options.showWeekDots){
    habitMain.appendChild(renderMiniWeekDots(habit,today,context));
  }

  // The habit opener and completion action are sibling buttons, never nested.
  const openButton=el('button',{class:'habit-open',type:'button'},
    context.makeAvatar(habit,false),habitMain);
  let swiped=false;
  openButton.onclick=event=>{
    if(!options.disableSwipe&&swiped){
      event.preventDefault();
      event.stopPropagation();
      swiped=false;
      return;
    }
    context.openHabitCalendar(habit.id);
  };
  if(habit.paused) openButton.appendChild(el('span',{class:'pill amber'},'paused'));
  if(percent!=null&&context.statusFor(completed,expected)!=='neutral'){
    openButton.appendChild(el('span',{
      class:'pill '+context.statusFor(completed,expected)
    },percent+'%'));
  }else if(nonBuildPill&&!habit.paused){
    openButton.appendChild(el('span',{class:nonBuildPill.className},nonBuildPill.text));
  }
  row.appendChild(openButton);
  if(options.carryoverLabel){
    row.appendChild(el('span',{
      class:'slot-pill','aria-label':'Continued from '+options.carryoverLabel
    },options.carryoverLabel));
  }

  if(!isBuild){
    const logLabel=habit.goalDirection==='break'?'Log occurrence':'Log usage';
    const logButton=el('button',{
      class:'btn secondary habit-log-action',
      type:'button',
      'aria-label':logLabel,
      title:logLabel
    },'＋');
    logButton.disabled=!scheduled;
    logButton.onclick=async event=>{
      event.stopPropagation();
      if(habit.goalDirection==='break') await context.logBreakOccurrence(habit);
      else await context.logReduceMeasurement(habit);
    };
    row.appendChild(logButton);
  }else if(trackingProgress){
    const logButton=el('button',{
      class:'check tracking-check',
      type:'button',
      disabled:!scheduled,
      'aria-label':'Log '+habit.name+' progress',
      title:'Log '+habit.name+' progress'
    },'+');
    logButton.onclick=event=>{
      event.stopPropagation();
      context.openTrackingEntry(habit.id,today);
    };
    row.appendChild(logButton);
  }else{
    const habitColor=isHexColor(habit.color) ? habit.color : null;
    const toggle=el('button',{
      class:'check'+(done?' on':''),
      type:'button',
      disabled:!scheduled,
      'aria-label':done?'Mark '+habit.name+' not done':'Mark '+habit.name+' done',
      'aria-pressed':done?'true':'false'
    });
    setHexColorStyle(toggle,'borderColor',habitColor);
    if(done) setHexColorStyle(toggle,'background',habitColor);
    if(done) toggle.appendChild(context.checkmarkSvg(context.contrastTextColor(habitColor || '#000000')));
    toggle.onclick=event=>{
      event.stopPropagation();
      context.toggleHabitDay(habit.id,today,options.completionSlot);
    };
    row.appendChild(toggle);
  }

  if(isBuild&&!options.disableSwipe&&!trackingProgress){
    let startX=0;
    let currentX=0;
    row.addEventListener('touchstart',event=>{
      startX=event.touches[0].clientX;
      currentX=0;
      swiped=false;
      row.classList.add('swiping');
    },{passive:true});
    row.addEventListener('touchmove',event=>{
      currentX=event.touches[0].clientX-startX;
      if(Math.abs(currentX)>10){
        swiped=true;
        row.style.transform='translateX('+Math.max(-80,Math.min(80,currentX))+'px)';
        if(currentX>40) row.classList.add('swipe-done');
        if(currentX<-40) row.classList.add('swipe-skip');
      }
    },{passive:true});
    row.addEventListener('touchend',event=>{
      row.classList.remove('swiping');
      if(Math.abs(currentX)>10) event.preventDefault();
      if(currentX>50&&!done) context.toggleHabitDay(habit.id,today);
      else if(currentX<-50&&done) context.toggleHabitDay(habit.id,today);
      row.style.transform='';
      row.classList.remove('swipe-done','swipe-skip');
      currentX=0;
      if(swiped) setTimeout(()=>{swiped=false;},50);
    });
  }
  return row;
}

export {
  renderHeader,
  renderProgress,
  renderFilters,
  renderCarousel,
  cleanupCarousel,
  renderBackupBanner,
  renderVacationBanner,
  renderEmptyState,
  renderArchivedSection,
  renderHabitRow
};
