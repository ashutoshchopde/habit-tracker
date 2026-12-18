(function(global){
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
    const subtitle = total === 0 ? 'No habits scheduled for this day' :
      remaining === 0 ? 'All scheduled habits completed!' :
      remaining + ' habit' + (remaining === 1 ? '' : 's') + ' remaining';

    return context.el('section',{
      class:'today-progress-card',id:'today-progress-card','aria-label':'Daily progress'
    },
      context.el('div',{class:'today-progress-layout'},
        context.el('div',{
          class:'today-progress-ring',role:'progressbar',
          'aria-label':'Scheduled habits completed',
          'aria-valuemin':'0','aria-valuemax':'100',
          'aria-valuenow':String(percent),
          'aria-valuetext':completed + ' of ' + total + ' completed',
          style:'--progress:' + percent + '%'
        },context.el('span',{class:'today-progress-ring-value'},percent + '%')),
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
      placeholder:'Search habits or categories',
      'aria-label':'Search habits by name or category',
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
      'el','currentTimeSlot','renderHabitRow',
      'onCarouselStateChange','onCarouselEmpty','requestAnimationFrame','matchMedia'
    ]);
    const definitions = Array.isArray(slideDefs) ? slideDefs : [];
    const el = context.el;
    if (!definitions.length){
      context.onCarouselEmpty();
      view.appendChild(el('div',{class:'today-slide-empty'},
        'No matching habits are scheduled for this day.'));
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
    context.onCarouselStateChange(defaultSlide,definitions[defaultSlide].key);
    const paginationEnabled = definitions.length > 1;
    const dotsWrap = paginationEnabled ? el('div',{
      class:'carousel-dots','role':'group','aria-label':'Time of day views'
    }) : null;
    const slideLabels = definitions.map(definition =>
      context.timeOfDayByValue[definition.key].label);
    const carousel = el('div',{
      class:'today-carousel',role:'region',
      'aria-label':'Swipe between ' + slideLabels.join(', ') + ' habit views',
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
      const left = carousel.scrollLeft +
        slide.getBoundingClientRect().left - carousel.getBoundingClientRect().left;
      const reducedMotion = context.matchMedia('(prefers-reduced-motion: reduce)');
      const shouldReduceMotion = !!(reducedMotion && reducedMotion.matches);
      const previousScrollBehavior = carousel.style.scrollBehavior;
      if (shouldReduceMotion) carousel.style.scrollBehavior = 'auto';
      carousel.scrollTo({left,behavior:shouldReduceMotion ? 'auto' : 'smooth'});
      carousel.style.scrollBehavior = previousScrollBehavior;
      setActiveDot(index);
    };

    definitions.forEach((definition,index) => {
      const timeOption = context.timeOfDayByValue[definition.key];
      const slide = el('section',{
        class:'today-slide','data-slide-index':String(index),
        'data-time-of-day':definition.key,
        'aria-label':timeOption.label + ' habits'
      });
      if (!definition.rows.length){
        slide.appendChild(el('div',{class:'today-slide-empty'},
          'No ' + timeOption.label + ' habits scheduled.'));
      } else {
        const group = el('div',{class:'grouped'});
        for (const item of definition.rows){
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
          type:'button','aria-label':'View ' + timeOption.label + ' habits',
          title:'View ' + timeOption.label + ' habits'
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
      const index = currentSlideIndex();
      const previousScrollBehavior = carousel.style.scrollBehavior;
      carousel.style.scrollBehavior = 'auto';
      carousel.scrollLeft = index * carousel.clientWidth;
      carousel.style.scrollBehavior = previousScrollBehavior;
      setActiveDot(index);
    };
    context.requestAnimationFrame(() => {
      if (!carousel.isConnected) return;
      alignActiveSlide();
      carouselReady = true;
      if (typeof context.ResizeObserver === 'function'){
        const resizeObserver = new context.ResizeObserver(() => {
          if (!carouselReady || !carousel.isConnected) return;
          context.requestAnimationFrame(alignActiveSlide);
        });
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

  function renderAnytimeTasks(view,tasks,context){
    requireContext(context,['el','formatDueDate','onComplete']);
    if (typeof context.todayDate!=='string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(context.todayDate)){
      throw new TypeError('Today Anytime tasks require a local calendar date');
    }
    const dueTasks=Array.isArray(tasks) ? tasks.filter(task =>
      task && typeof task.id==='string' && task.id &&
      typeof task.title==='string' && task.title &&
      typeof task.dueDate==='string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(task.dueDate) &&
      task.dueDate<=context.todayDate
    ) : [];
    if (!dueTasks.length) return false;

    const section=context.el('section',{
      class:'today-anytime-tasks',
      'aria-label':'Anytime tasks'
    });
    section.appendChild(context.el('h2',{class:'section-header today-anytime-title'},'Anytime'));
    const group=context.el('div',{class:'grouped today-anytime-task-list','role':'list'});
    const recurrenceLabels={daily:'Daily',weekly:'Weekly',monthly:'Monthly',yearly:'Yearly'};
    for(const task of dueTasks){
      const overdue=task.dueDate<context.todayDate;
      const dueLabel=overdue
        ? 'Overdue · '+context.formatDueDate(task.dueDate)
        : 'Due today';
      const recurrence=recurrenceLabels[task.recurrence];
      const row=context.el('div',{
        class:'grouped-row today-anytime-task-row'+(overdue?' is-overdue':''),
        'data-task-id':task.id,
        'data-due-date':task.dueDate,
        'role':'listitem'
      },
        context.el('div',{class:'habit-main'},
          context.el('div',{class:'habit-name'},task.title),
          context.el('div',{class:'habit-meta todo-reminder-meta'},
            dueLabel+(recurrence?' · '+recurrence:''))),
        context.el('button',{
          class:'todo-reminder-complete btn primary',
          type:'button',
          'aria-label':'Mark complete: '+task.title,
          onclick:()=>context.onComplete(task.id,task.dueDate)
        },'Complete')
      );
      group.appendChild(row);
    }
    section.appendChild(group);
    view.appendChild(section);
    return section;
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

  global.HabitTodayView = Object.freeze({
    renderHeader,
    renderProgress,
    renderFilters,
    renderCarousel,
    renderBackupBanner,
    renderEmptyState,
    renderAnytimeTasks,
    renderArchivedSection
  });
})(typeof window !== 'undefined' ? window : globalThis);
