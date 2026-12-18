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

  global.HabitTodayView = Object.freeze({
    renderHeader,
    renderProgress
  });
})(typeof window !== 'undefined' ? window : globalThis);
