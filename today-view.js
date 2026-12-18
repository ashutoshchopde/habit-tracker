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

  global.HabitTodayView = Object.freeze({
    renderHeader,
    renderProgress,
    renderFilters
  });
})(typeof window !== 'undefined' ? window : globalThis);
