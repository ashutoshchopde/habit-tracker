export function renderStatsView(view, context) {
    if (!context || typeof context !== 'object') {
      throw new TypeError('Stats view requires an application context');
    }
    const {
      state, document, el, icon, HABIT_CATEGORIES, todayDate, rerender,
      CalendarHistoryModel, StatsModel, statsDisclosureKeys,
      viewState, computeBestDayOfWeek, computeForgivingSummary,
      computeMostConsistent, computeWeekReview, computeYearActivity,
      completedInMonth, daysInMonth, expectedForMonth, filterTodayHabits,
      formatDate, formatForgivingUnits, formatLocalDate, getTrackingProgress,
      getWeekStart, getWeekdayLabels, isCompletedOnDate, isRestDay,
      isSameDay, isScheduledOn, makeAvatar, openCalendar, pctFor,
      renderSreReliabilityOverview, sanitizeCategory, saveStatsPreferences,
      statusFor
    } = context;

    const requiredFunctions = [
      todayDate, rerender, computeBestDayOfWeek, computeForgivingSummary,
      computeMostConsistent, computeWeekReview, computeYearActivity,
      completedInMonth, daysInMonth, expectedForMonth, filterTodayHabits,
      formatDate, formatForgivingUnits, formatLocalDate, getTrackingProgress,
      getWeekStart, getWeekdayLabels, isCompletedOnDate, isRestDay, isSameDay,
      isScheduledOn, makeAvatar, openCalendar, pctFor, renderSreReliabilityOverview,
      sanitizeCategory, saveStatsPreferences, statusFor
    ];
    if (requiredFunctions.some(fn => typeof fn !== 'function') ||
        !document || typeof document.getElementById !== 'function' ||
        typeof el !== 'function' || typeof icon !== 'function' ||
        !state || !Array.isArray(state.habits) ||
        !Array.isArray(HABIT_CATEGORIES) ||
        !CalendarHistoryModel || typeof CalendarHistoryModel.buildMonthGrid !== 'function' ||
        typeof CalendarHistoryModel.summarizeHistoryRange !== 'function' ||
        typeof CalendarHistoryModel.normalizeMonth !== 'function' ||
        !StatsModel || typeof StatsModel.rankHabits !== 'function' ||
        !Array.isArray(statsDisclosureKeys) ||
        !viewState || typeof viewState !== 'object' ||
        !viewState.statsPreferences || !viewState.heatmapState ||
        !Number.isInteger(viewState.weekReviewOffset) ||
        !Number.isInteger(viewState.yearHeatmapOffset) ||
        !['overview','habits','tasks','trends'].includes(viewState.statsTab)) {
      throw new TypeError('Stats view received an incomplete application context');
    }

function renderInsights(view, active, today){
  const daysOfHistory = active.length ? Math.max(...active.map(h => {
    const hd = new Date(h.startDate + 'T00:00:00');
    return Math.floor((today - hd) / 86400000);
  })) : 0;
  if (daysOfHistory < 14) return;
  const bestDay = computeBestDayOfWeek(active, today);
  const mostCons = computeMostConsistent(active, today);
  if (!bestDay && !mostCons) return;
  const wrap = el('div', { class: 'insights' });
  if (bestDay){
    wrap.appendChild(el('div', { class: 'insight-card' },
      el('div', { class: 'insight-label' }, 'Best day'),
      el('div', { class: 'insight-value' }, bestDay.day),
      el('div', { class: 'insight-detail' }, `${bestDay.rate}% completion`)));
  }
  if (mostCons){
    wrap.appendChild(el('div', { class: 'insight-card' },
      el('div', { class: 'insight-label' }, 'Most consistent'),
      el('div', { class: 'insight-value' }, mostCons.name),
      el('div', { class: 'insight-detail' }, `${mostCons.pct}% · ${mostCons.c}/${mostCons.s}`)));
  }
  view.appendChild(wrap);
}

/* ---------- yearly consistency analytics ---------- */

function renderHeatmapDayDetails(container,active,date){
  const label = formatDate(date,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  const scheduled = active.filter(h=>isScheduledOn(h,date));
  const completed = scheduled.filter(h=>isCompletedOnDate(h,date));
  container.replaceChildren();
  container.appendChild(el('div',{class:'heatmap-day-details-heading'},
    el('strong',{},label),
    el('span',{},completed.length+' of '+scheduled.length+' scheduled habits completed')
  ));
  if (!scheduled.length){
    container.appendChild(el('p',{class:'habit-meta'},'No habits were scheduled for this date.'));
    return;
  }
  const list = el('div',{class:'heatmap-day-detail-list'});
  for (const habit of scheduled){
    const rest = isRestDay(habit,date);
    const done = isCompletedOnDate(habit,date);
    const tracked = ['quantitative','timer'].includes(habit.trackingType) ? getTrackingProgress(habit,date) : null;
    const status = rest ? 'Rest day' : done ? 'Completed' :
      tracked && tracked.current>0 ? 'In progress' : 'Not completed';
    list.appendChild(el('div',{class:'heatmap-day-detail-row'},
      el('span',{},habit.name),
      el('span',{class:'heatmap-day-detail-status'+(done?' is-complete':'')},status)
    ));
  }
  container.appendChild(list);
}

function renderYearHeatmap(view, active, today){
  const year = today.getFullYear() + viewState.yearHeatmapOffset;
  const activity = computeYearActivity(active, year, today);
  const card = el('section', { class: 'year-card', 'aria-label': 'Yearly consistency overview' });
  const header = el('div', { class: 'year-card-header' });
  const title = el('div', { class: 'year-card-title' },
    el('strong', {}, String(year)),
    el('span', {}, 'Year in review'));
  const controls = el('div', { class: 'year-nav' });
  const prev = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Previous year' }, icon('chevron-left'));
  prev.onclick = () => { viewState.yearHeatmapOffset--; rerender(); };
  const next = el('button', { type: 'button', class: 'heatmap-nav', 'aria-label': 'Next year' }, icon('chevron-right'));
  next.disabled = year >= today.getFullYear();
  next.onclick = () => { if (year < today.getFullYear()){ viewState.yearHeatmapOffset++; rerender(); } };
  controls.appendChild(prev); controls.appendChild(next);
  header.appendChild(title); header.appendChild(controls); card.appendChild(header);

  const metrics = el('div', { class: 'year-metrics' },
    el('div', { class: 'year-metric' },
      el('strong', {}, String(activity.completionRate) + '%'),
      el('span', {}, 'Completion rate')),
    el('div', { class: 'year-metric' },
      el('strong', {}, activity.totalDone + '/' + activity.totalScheduled),
      el('span', {}, 'Habits completed')),
    el('div', { class: 'year-metric' },
      el('strong', {}, String(activity.activeDays)),
      el('span', {}, 'Active days')));
  card.appendChild(metrics);

  const layout = el('div', { class: 'year-grid-scroll', role: 'group', 'aria-label': year + ' daily completion heatmap', tabindex: '0' });
  const gridLayout = el('div', { class: 'year-grid-layout' });
  const labels = el('div', { class: 'year-weekday-labels', 'aria-hidden': 'true' });
  const weekdayNames = getWeekdayLabels(state.weekStart,'short');
  [1,3,5].forEach(i => labels.appendChild(el('span', {}, weekdayNames[i])));
  const grid = el('div', { class: 'year-grid',role:'group','aria-label':year+' daily activity cells' });
  const firstOffset = (new Date(year, 0, 1).getDay() - state.weekStart + 7) % 7;
  for (let i = 0; i < firstOffset; i++) grid.appendChild(el('span', { class: 'year-day empty', 'aria-hidden': 'true' }));
  const dayDetails = el('div',{id:'year-heatmap-day-details',class:'heatmap-day-details','aria-live':'polite'});
  for (const day of activity.days){
    const dateLabel = formatDate(day.date,{month:'short',day:'numeric',year:'numeric'});
    const detail = day.future ? 'Not yet reached' : day.done+' of '+day.scheduled+' scheduled habits completed';
    const dateButton = el('button',{
      type:'button',class:'year-day'+(day.future?' future':''),
      'data-date':formatLocalDate(day.date),'data-level':String(day.level),
      'aria-pressed':'false',
      'aria-label':dateLabel+': '+detail+'. Select to view habit details.',
      title:dateLabel+': '+detail,disabled:!!day.future
    },el('span',{class:'year-day-marker','aria-hidden':'true'}));
    dateButton.onclick = () => {
      grid.querySelectorAll('.year-day[aria-pressed="true"]').forEach(node=>node.setAttribute('aria-pressed','false'));
      dateButton.setAttribute('aria-pressed','true');
      renderHeatmapDayDetails(dayDetails,active,day.date);
    };
    grid.appendChild(dateButton);
  }
  gridLayout.appendChild(labels); gridLayout.appendChild(grid); layout.appendChild(gridLayout); card.appendChild(layout);
  const legend = el('div', { class: 'year-legend', 'aria-label': 'Completion legend' },
    el('span', {}, 'Less'),
    ...[0,1,2,3,4].map(level => el('span', { class: 'year-day-legend', 'data-level': String(level), 'aria-hidden': 'true' })),
    el('span', {}, 'More'));
  card.appendChild(legend);
  card.appendChild(dayDetails);
  view.appendChild(card);
}

/* ---------- weekly review ---------- */

function renderWeeklyReview(view, active, today){
  const weekStart = getWeekStart(today);
  weekStart.setDate(weekStart.getDate() + viewState.weekReviewOffset * 7);
  const review = computeWeekReview(active, weekStart, today);
  const label = review.isCurrentWeek
    ? 'Week to date'
    : formatDate(review.start,{month:'short',day:'numeric'}) +
      ' – ' + formatDate(review.end,{month:'short',day:'numeric',year:'numeric'});

  const card = el('section', { class:'week-review-card', 'aria-label':'Weekly habit review' });
  const header = el('div', { class:'week-review-header' },
    el('div', { class:'week-review-heading' },
      el('strong', {}, 'Weekly review'),
      el('span', {}, label)));
  const nav = el('div', { class:'week-review-nav' });
  const prev = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Previous week' }, icon('chevron-left'));
  prev.onclick = () => { viewState.weekReviewOffset--; rerender(); };
  const next = el('button', { type:'button', class:'heatmap-nav', 'aria-label':'Next week' }, icon('chevron-right'));
  next.disabled = viewState.weekReviewOffset >= 0;
  next.onclick = () => { if (viewState.weekReviewOffset < 0){ viewState.weekReviewOffset++; rerender(); } };
  nav.appendChild(prev);
  nav.appendChild(next);
  header.appendChild(nav);
  card.appendChild(header);

  card.appendChild(el('div', { class:'week-review-note' },
    'Daily habits count scheduled days elapsed; weekly-frequency habits use their full weekly target.'));

  const metrics = el('div', { class:'week-review-metrics' },
    el('div', { class:'week-review-metric' },
      el('strong', {}, review.completionRate + '%'),
      el('span', {}, 'Target completion')),
    el('div', { class:'week-review-metric' },
      el('strong', {}, review.totalCompleted + '/' + review.totalExpected),
      el('span', {}, 'Completed / target')),
    el('div', { class:'week-review-metric' },
      el('strong', {}, String(review.activeDays)),
      el('span', {}, 'Active days')));
  card.appendChild(metrics);

  const list = el('div', { class:'week-review-list' });
  const sorted = review.habits.slice().sort((a,b) => {
    if (a.completionRate == null && b.completionRate == null) return a.name.localeCompare(b.name);
    if (a.completionRate == null) return 1;
    if (b.completionRate == null) return -1;
    return a.completionRate - b.completionRate || a.name.localeCompare(b.name);
  });
  for (const habit of sorted){
    const meta = habit.completionRate == null
      ? (habit.paused ? 'Paused' : 'No target this week')
      : habit.completed + '/' + habit.expected + ' · ' + habit.category;
    const row = el('div', { class:'week-review-row' },
      el('div', { class:'week-review-row-top' },
        el('div', { class:'week-review-habit' },
          el('strong', {}, habit.name),
          el('span', {}, meta)),
        el('span', { class:'week-review-percent' },
          habit.completionRate == null ? '—' : habit.completionRate + '%')));
    if (habit.completionRate != null){
      const track = el('div', { class:'week-review-track', role:'progressbar',
        'aria-label':habit.name + ' weekly completion',
        'aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(habit.completionRate) });
      track.appendChild(el('span', { style:'width:' + habit.completionRate + '%' }));
      row.appendChild(track);
    }
    list.appendChild(row);
  }
  card.appendChild(list);
  view.appendChild(card);
}

/* ---------- stats ---------- */
const STATS_DISCLOSURE_KEYS = statsDisclosureKeys;

function setStatsSectionsExpanded(expanded){
  for (const key of STATS_DISCLOSURE_KEYS){
    viewState.statsPreferences[key + 'Collapsed'] = !expanded;
    const body = document.getElementById('stats-' + key + '-content');
    const toggle = document.querySelector('[data-stats-toggle="' + key + '"]');
    if (body) body.hidden = !expanded;
    if (toggle){
      toggle.setAttribute('aria-expanded', String(expanded));
      const chevron = toggle.querySelector('.stats-collapsible-chevron');
      if (chevron) chevron.textContent = expanded ? '⌃' : '⌄';
    }
  }
  saveStatsPreferences();

}

function appendStatsDisclosure(view,key,title,summary,renderContent){
  const preferenceKey = key + 'Collapsed';
  const expanded = !viewState.statsPreferences[preferenceKey];
  const section = el('section', { class:'stats-collapsible', 'data-stats-section':key });
  const toggle = el('button', {
    class:'stats-collapsible-toggle',
    type:'button',
    'data-stats-toggle':key,
    'aria-expanded':String(expanded),
    'aria-controls':'stats-' + key + '-content'
  },
    el('span', { class:'stats-collapsible-copy' },
      el('strong', { class:'stats-collapsible-title' }, title),
      el('span', { class:'stats-collapsible-summary' }, summary)),
    el('span', { class:'stats-collapsible-chevron', 'aria-hidden':'true' }, expanded ? '⌃' : '⌄')
  );
  const content = el('div', {
    id:'stats-' + key + '-content',
    class:'stats-collapsible-content',
    hidden:!expanded
  });
  renderContent(content);
  toggle.onclick = () => {
    const nextExpanded = content.hidden;
    content.hidden = !nextExpanded;
    toggle.setAttribute('aria-expanded', String(nextExpanded));
    toggle.querySelector('.stats-collapsible-chevron').textContent = nextExpanded ? '⌃' : '⌄';
    viewState.statsPreferences[preferenceKey] = !nextExpanded;
    saveStatsPreferences();

  };
  section.appendChild(toggle);
  section.appendChild(content);
  view.appendChild(section);
}

function statsWeekReview(active,today){
  const start = getWeekStart(today);
  return computeWeekReview(active,start,today);
}

function statsHabitRow(h,stats){
  const row = el('button', {
    class:'stats-habit-row',
    type:'button',
    'data-stats-habit':h.id
  });
  row.appendChild(makeAvatar(h,true));
  const main = el('span', { class:'stats-habit-main' });
  const top = el('span', { class:'stats-habit-top' },
    el('span', { class:'stats-habit-name' }, h.name),
    el('span', { class:'stats-habit-percent' },
      stats.completionRate == null ? (stats.paused ? 'Paused' : '—') : stats.completionRate + '%')
  );
  const detail = stats.completionRate == null
    ? (stats.paused ? 'Paused' : 'No target this week')
    : stats.completed + '/' + stats.expected + ' this week';
  main.appendChild(top);
  main.appendChild(el('span', { class:'stats-habit-meta' }, sanitizeCategory(h.category) + ' · ' + detail));
  if (stats.completionRate != null){
    const progress = el('span', {
      class:'stats-habit-progress',
      role:'progressbar',
      'aria-label':h.name + ' weekly progress',
      'aria-valuemin':'0',
      'aria-valuemax':'100',
      'aria-valuenow':String(stats.completionRate)
    });
    progress.appendChild(el('span', { style:'width:' + stats.completionRate + '%' }));
    main.appendChild(progress);
  }
  row.appendChild(main);
  row.appendChild(el('span', { class:'stats-habit-arrow', 'aria-hidden':'true' }, icon('chevron-right')));
  row.onclick = () => openCalendar(h.id);
  return row;
}

function rankedStatsHabits(active,review,sort){
  return StatsModel.rankHabits(active,review,sort);
}

function renderStatsHabitRows(container,habits,statsById,emptyMessage){
  container.replaceChildren();
  if (!habits.length){
    container.appendChild(el('div',{class:'stats-empty'},emptyMessage));
    return;
  }
  for (const h of habits){
    const stats = statsById.get(h.id);
    if (stats) container.appendChild(statsHabitRow(h,stats));
  }
}

function renderForgivingInsights(view,active,today){
  const summary = computeForgivingSummary(active,today);
  const card = el('section',{class:'forgiving-card','aria-label':'Forgiving consistency insights'});
  card.appendChild(el('div',{class:'forgiving-heading'},
    el('strong',{},'Consistency, not perfection'),
    el('p',{},'Small wins count. One missed opportunity per week is forgiven for routines scheduled at least five days a week; planned rest days are excluded.')));
  const metrics = el('div',{class:'forgiving-metrics'});
  const metric = (value,label,detail) => el('div',{class:'forgiving-metric'},
    el('strong',{},value),el('span',{},label),el('small',{},detail));
  const last7 = summary.last7Days, last30 = summary.last30Days;
  metrics.appendChild(metric(last7.completionRate == null ? '—' : last7.completionRate + '%',
    'Last 7 days',formatForgivingUnits(last7.earned) + ' / ' + formatForgivingUnits(last7.eligible) +
      ' eligible · ' + formatForgivingUnits(last7.tolerated) + ' forgiven'));
  metrics.appendChild(metric(last30.completionRate == null ? '—' : last30.completionRate + '%',
    'Last 30 days',formatForgivingUnits(last30.earned) + ' / ' + formatForgivingUnits(last30.eligible) +
      ' eligible · ' + formatForgivingUnits(last30.tolerated) + ' forgiven'));
  metrics.appendChild(metric(String(last30.restDays),'Rest days','Excluded from progress'));
  card.appendChild(metrics);

  const recovery = summary.recovery.lastRecovery;
  let recoveryText = 'A missed opportunity does not erase earlier progress. Keep your next step small.';
  if (recovery){
    const unit = recovery.weekly ? 'weekly goal' : 'scheduled day';
    const plural = recovery.missedOpportunities === 1 ? '' : 's';
    recoveryText = recovery.habitName + ' picked back up after ' + recovery.missedOpportunities +
      ' ' + unit + plural + (recovery.daysBetween === null ? '.' :
      ' over ' + recovery.daysBetween + ' calendar days.');
  } else if (summary.recovery.currentMissRun > 0){
    recoveryText = 'Your next small action can restart the routine. Earlier progress still counts.';
  }
  card.appendChild(el('p',{class:'forgiving-recovery'},recoveryText));
  card.appendChild(el('p',{class:'forgiving-footnote'},
    'Progress windows use completed days through yesterday. Lower-frequency habits use their weekly targets instead of a daily buffer; existing streaks and history are unchanged.'));
  view.appendChild(card);
}

function renderStatsOverview(view,active,today){
  if (!active.length){
    view.appendChild(el('section',{class:'stats-welcome-card'},
      el('strong',{},'Your progress starts with your first habit'),
      el('p',{},'Add a habit, record a little progress, and your dashboard will grow with you.')));
    view.appendChild(el('div',{class:'stats-empty'},'Your overview will appear here after you add a habit.'));
    return;
  }
  const buildHabits = active.filter(h => !h.goalDirection || h.goalDirection === 'build');
  const review = statsWeekReview(buildHabits,today);
  const scheduledToday = buildHabits.filter(h => isScheduledOn(h,today) && !isRestDay(h,today));
  const completedToday = scheduledToday.filter(h => isCompletedOnDate(h,today)).length;
  const todayLabel = scheduledToday.length ? completedToday + '/' + scheduledToday.length : '—';
  const weeklyLabel = review.totalExpected ? review.totalCompleted + '/' + review.totalExpected : '—';
  const metrics = el('div',{class:'stats-metrics'},
    el('div',{class:'stats-metric'},
      el('strong',{},todayLabel),
      el('span',{},'Today')),
    el('div',{class:'stats-metric'},
      el('strong',{},weeklyLabel),
      el('span',{},'This week')),
    el('div',{class:'stats-metric'},
      el('strong',{},String(review.activeDays)),
      el('span',{},'Active days'))
  );
  view.appendChild(metrics);
  renderSreReliabilityOverview(view,active,today);
  renderForgivingInsights(view,buildHabits,today);

  const firstStart = active.reduce((earliest,h) => {
    const date = new Date(h.startDate + 'T00:00:00');
    return !earliest || date < earliest ? date : earliest;
  },null);
  const daysSinceStart = firstStart ? Math.max(0,Math.floor((today - firstStart) / 86400000)) : 0;
  if (daysSinceStart < 14){
    view.appendChild(el('div',{class:'stats-welcome-card'},
      el('strong',{},'You’re building your baseline'),
      el('p',{},'Keep recording your habits. Longer-term patterns and insights will become more useful as your history grows.')));
  }

  const snapshotHeading = el('div',{class:'stats-section-heading'},
    el('div',{},
      el('strong',{},'Habit snapshot'),
      el('span',{},'A quick look at this week’s progress')
    ),
    el('button',{class:'stats-text-action',type:'button'},'View Build habits (' + buildHabits.length + ')')
  );
  snapshotHeading.querySelector('button').onclick = () => {
    viewState.statsTab = 'habits';
    rerender();
    const tab = document.getElementById('stats-tab-habits');
    if (tab) tab.focus();
  };
  view.appendChild(snapshotHeading);
  const ranked = rankedStatsHabits(buildHabits,review,'attention');
  const eligible = ranked.habits.filter(h => {
    const stats = ranked.statsById.get(h.id);
    return stats && stats.completionRate != null;
  });
  const snapshot = el('div',{class:'stats-habit-list stats-habit-list-compact'});
  renderStatsHabitRows(snapshot,eligible.slice(0,3),ranked.statsById,
    'No habits have a scheduled target for the rest of this week.');
  view.appendChild(snapshot);
}

function renderStatsHabits(view,active,today){
  if (!active.length){
    view.appendChild(el('div',{class:'stats-empty'},'Add a habit to see its individual progress and history.'));
    return;
  }
  const review = statsWeekReview(active,today);
  const controls = el('div',{class:'stats-filters'});
  const searchLabel = el('label',{for:'stats-habit-search'},'Search habits');
  const search = el('input',{
    id:'stats-habit-search',
    type:'search',
    placeholder:'Search by habit or category',
    'aria-label':'Search habits by name or category'
  });
  const categoryLabel = el('label',{for:'stats-habit-category'},'Category');
  const category = el('select',{id:'stats-habit-category','aria-label':'Filter habits by category'});
  category.appendChild(el('option',{value:'all'},'All categories'));
  for (const name of HABIT_CATEGORIES) category.appendChild(el('option',{value:name},name));
  const sortLabel = el('label',{for:'stats-habit-sort'},'Sort by');
  const sort = el('select',{id:'stats-habit-sort','aria-label':'Sort habits'});
  for (const [value,label] of [['attention','Needs attention'],['highest','Highest progress'],['name','Name']]){
    sort.appendChild(el('option',{value},label));
  }
  sort.value = viewState.statsPreferences.sort || 'attention';
  controls.appendChild(el('div',{class:'stats-filter-field stats-search-field'},searchLabel,search));
  controls.appendChild(el('div',{class:'stats-filter-field'},categoryLabel,category));
  controls.appendChild(el('div',{class:'stats-filter-field stats-sort-field'},sortLabel,sort));
  view.appendChild(controls);

  const count = el('div',{class:'stats-results-count','aria-live':'polite'});
  const list = el('div',{class:'stats-habit-list'});
  view.appendChild(count);
  view.appendChild(list);
  const updateRows = () => {
    const filtered = filterTodayHabits(active,search.value,category.value);
    const ranked = rankedStatsHabits(filtered,review,sort.value);
    count.textContent = filtered.length + (filtered.length === 1 ? ' habit' : ' habits');
    renderStatsHabitRows(list,ranked.habits,ranked.statsById,
      'No habits match your search and category filter.');
  };
  search.addEventListener('input',updateRows);
  category.addEventListener('change',updateRows);
  sort.addEventListener('change',() => {
    viewState.statsPreferences.sort = sort.value;
    saveStatsPreferences();
    updateRows();
  });
  updateRows();
}

function renderMonthlyActivity(view,active,today){
  let monthState = viewState.heatmapState;
  if (!monthState.y){
    monthState = { y:today.getFullYear(), m:today.getMonth() };
    viewState.heatmapState = monthState;
  }
  const y = monthState.y, m = monthState.m;
  const monthGrid = CalendarHistoryModel.buildMonthGrid(y,m,state.weekStart);
  const history = CalendarHistoryModel.summarizeHistoryRange(
    active,
    new Date(y,m,1),
    new Date(y,m,monthGrid.daysInMonth),
    today,
    {isScheduledOn,isCompletedOnDate},
    {levelThresholds:[1,0.66,0.33]}
  );
  view.appendChild(el('div',{class:'section-header'},
    formatDate(new Date(y,m,1),{month:'long',year:'numeric'})));
  const card = el('div',{class:'heatmap-card'});
  const nav = el('div',{class:'heatmap-header'});
  const prev = el('button',{class:'heatmap-nav',type:'button','aria-label':'Previous month'},icon('chevron-left'));
  prev.onclick = () => {
    const previous = CalendarHistoryModel.normalizeMonth(y,m,-1);
    viewState.heatmapState = { y:previous.year, m:previous.month };
    rerender();
  };
  const next = el('button',{class:'heatmap-nav',type:'button','aria-label':'Next month'},icon('chevron-right'));
  next.onclick = () => {
    const following = CalendarHistoryModel.normalizeMonth(y,m,1);
    viewState.heatmapState = { y:following.year, m:following.month };
    rerender();
  };
  nav.appendChild(prev);
  nav.appendChild(el('div',{class:'heatmap-title'},
    formatDate(new Date(y,m,1),{month:'long'})));
  nav.appendChild(next);
  card.appendChild(nav);

  const monthLabel = formatDate(new Date(y,m,1),{month:'long',year:'numeric'});
  const grid = el('div',{class:'heatmap-grid',role:'group','aria-label':monthLabel+' daily completion heatmap'});
  getWeekdayLabels(state.weekStart,'narrow')
    .forEach(d=>grid.appendChild(el('div',{class:'heatmap-dow'},d)));
  for(let index=0;index<monthGrid.leadingEmptyCells;index++){
    grid.appendChild(el('span',{class:'heatmap-day empty','aria-hidden':'true'}));
  }
  const dayDetails = el('div',{id:'monthly-heatmap-day-details',class:'heatmap-day-details','aria-live':'polite'});
  for(const day of history.days){
    const date=day.date;
    const dateLabel=formatDate(date,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
    const detail=day.future?'Not yet reached':day.done+' of '+day.scheduled+' scheduled habits completed';
    const dayButton=el('button',{
      type:'button',
      class:'heatmap-day'+(day.future?' future':'')+(isSameDay(date,today)?' today':''),
      'data-date':formatLocalDate(date),'data-level':String(day.level),
      'aria-label':dateLabel+': '+detail+'. Select to view habit details.',
      'aria-pressed':'false',title:dateLabel+': '+detail,disabled:!!day.future
    },String(date.getDate()));
    dayButton.onclick=()=>{
      grid.querySelectorAll('.heatmap-day[aria-pressed="true"]').forEach(node=>node.setAttribute('aria-pressed','false'));
      dayButton.setAttribute('aria-pressed','true');
      renderHeatmapDayDetails(dayDetails,active,date);
    };
    grid.appendChild(dayButton);
  }
  card.appendChild(el('div',{class:'heatmap-grid-scroll',tabindex:'0','aria-label':monthLabel+' heatmap scroll area'},grid));
  card.appendChild(dayDetails);
  view.appendChild(card);
}

function renderStatsCategoryBreakdown(view,active,today){
  const monthState = viewState.heatmapState;
  const y = monthState.y || today.getFullYear();
  const m = monthState.y ? monthState.m : today.getMonth();
  const totals = new Map();
  for (const h of active){
    const name = sanitizeCategory(h.category);
    const current = totals.get(name) || {done:0,expected:0};
    current.done += completedInMonth(h,y,m);
    current.expected += expectedForMonth(h,y,m,today);
    totals.set(name,current);
  }
  const group = el('div',{class:'grouped'});
  for (const [name,value] of [...totals.entries()].sort((a,b) => a[0].localeCompare(b[0]))){
    const row = el('div',{class:'grouped-row no-press'},
      el('div',{class:'category-mark','data-category':name,'aria-hidden':'true'},name.slice(0,1)),
      el('div',{class:'habit-main'},
        el('div',{class:'habit-name'},name),
        el('div',{class:'habit-meta'},value.done + '/' + (value.expected || '—') + ' scheduled completions')
      )
    );
    const pct = pctFor(value.done,value.expected);
    if (pct != null) row.appendChild(el('span',{class:'pill ' + statusFor(value.done,value.expected)},pct + '%'));
    group.appendChild(row);
  }
  view.appendChild(group);
}

function renderStatsTrends(view,active,today){
  if (!active.length){
    view.appendChild(el('div',{class:'stats-empty'},'Add habits and record activity to start building your trends.'));
    return;
  }
  renderInsights(view,active,today);
  const expandAll = el('button',{
    class:'btn secondary stats-bulk-action',
    type:'button'
  },'Expand all');
  expandAll.onclick = () => setStatsSectionsExpanded(true);
  const collapseAll = el('button',{
    class:'btn secondary stats-bulk-action',
    type:'button'
  },'Collapse all');
  collapseAll.onclick = () => setStatsSectionsExpanded(false);
  const toolbar = el('div',{class:'stats-trends-toolbar'},
    el('span',{},'Explore your activity over time'),
    el('div',{class:'stats-bulk-actions'},expandAll,collapseAll)
  );
  view.appendChild(toolbar);

  const categoryLabel = 'Completion by category · ' + new Set(active.map(h => sanitizeCategory(h.category))).size + ' categories';
  appendStatsDisclosure(view,'categories','Category Insights',categoryLabel,
    content => {
      content.appendChild(el('div',{class:'section-header'},'By category'));
      renderStatsCategoryBreakdown(content,active,today);
    });
  appendStatsDisclosure(view,'weekly','Weekly review','Review completion against your weekly targets',
    content => renderWeeklyReview(content,active,today));
  const monthState = viewState.heatmapState;
  const monthSummary = formatDate(
    new Date(monthState.y || today.getFullYear(),monthState.y ? monthState.m : today.getMonth(),1),
    {month:'long',year:'numeric'});
  appendStatsDisclosure(view,'monthly','Monthly Activity',monthSummary,
    content => renderMonthlyActivity(content,active,today));
  appendStatsDisclosure(view,'yearly','Yearly Activity',String(today.getFullYear() + viewState.yearHeatmapOffset),
    content => renderYearHeatmap(content,active,today));

}

function renderStatsTasks(view,tasks){
  const records=Array.isArray(tasks)?tasks:[];
  const pending=records.filter(task=>task&&task.status==='active').length;
  const completedOccurrences=records.reduce((total,task)=>
    total+(task&&Number.isInteger(task.completedCount)?task.completedCount:0),0);
  const stopped=records.filter(task=>task&&task.status==='stopped').length;
  const metrics=el('div',{class:'stats-metrics stats-task-metrics'},
    el('div',{class:'stats-metric'},
      el('strong',{},String(records.length)),
      el('span',{},'Total tasks')),
    el('div',{class:'stats-metric'},
      el('strong',{},String(pending)),
      el('span',{},'Pending')),
    el('div',{class:'stats-metric'},
      el('strong',{},String(completedOccurrences)),
      el('span',{},'Completed occurrences')),
    el('div',{class:'stats-metric'},
      el('strong',{},String(stopped)),
      el('span',{},'Stopped'))
  );
  view.appendChild(metrics);
  if(!records.length){
    view.appendChild(el('div',{class:'stats-empty'},
      'Add tasks in the To-Do tab to see your task counts here.'));
  }else{
    view.appendChild(el('p',{class:'stats-task-footnote'},
      'Counts show saved task records, active pending tasks and completed occurrences. Recurring tasks can have both a pending next occurrence and earlier completions.'));
  }
}

function renderStats(view){
  const today = todayDate();
  const active = state.habits.filter(h => !h.archived).sort((a,b) => a.order - b.order);
  const views = [
    {id:'overview',label:'Overview'},
    {id:'habits',label:'Habits'},
    {id:'tasks',label:'Tasks'},
    {id:'trends',label:'Trends'}
  ];
  const tabs = el('div',{class:'stats-tabs',role:'tablist','aria-label':'Stats sections'});
  for (const item of views){
    const selected = viewState.statsTab === item.id;
    const tab = el('button',{
      id:'stats-tab-' + item.id,
      class:'stats-tab',
      type:'button',
      role:'tab',
      'aria-selected':String(selected),
      'aria-controls':'stats-panel',
      tabindex:selected ? '0' : '-1'
    },item.label);
    tab.onclick = () => {
      if (viewState.statsTab === item.id) return;
      viewState.statsTab = item.id;
      rerender();
      const focused = document.getElementById('stats-tab-' + item.id);
      if (focused) focused.focus();
    };
    tab.addEventListener('keydown',event => {
      const index = views.findIndex(option => option.id === item.id);
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % views.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index + views.length - 1) % views.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = views.length - 1;
      if (nextIndex == null) return;
      event.preventDefault();
      const next = document.getElementById('stats-tab-' + views[nextIndex].id);
      if (next) { next.focus(); next.click(); }
    });
    tabs.appendChild(tab);
  }
  view.appendChild(tabs);
  const panel = el('section',{
    id:'stats-panel',
    class:'stats-view-panel',
    role:'tabpanel',
    'aria-labelledby':'stats-tab-' + viewState.statsTab,
    tabindex:'0'
  });
  if (viewState.statsTab === 'habits') renderStatsHabits(panel,active,today);
  else if (viewState.statsTab === 'tasks') renderStatsTasks(panel,state.todos);
  else if (viewState.statsTab === 'trends') renderStatsTrends(panel,active,today);
  else renderStatsOverview(panel,active,today);
  view.appendChild(panel);
}

    renderStats(view);
    return true;
  }



export function renderSreReliabilityOverview(view,habits,today,context){
  if(!view || typeof view.appendChild!=='function' ||
      !Array.isArray(habits) ||
      !(today instanceof Date) ||
      !context || typeof context!=='object' ||
      typeof context.el!=='function' ||
      typeof context.getSreReliabilityMetrics!=='function' ||
      typeof context.computeStreaks!=='function'){
    throw new TypeError('Stats reliability overview requires a complete view context');
  }
  const {el,getSreReliabilityMetrics,computeStreaks}=context;
  const section=el('section',{class:'stats-welcome-card',style:'margin-top:16px'});
  section.appendChild(el('strong',{},'Personal reliability overview'));
  section.appendChild(el('p',{},'SLO attainment and error-budget health use the last seven complete days; streaks are tracked separately as consecutive completions.'));
  const rows=el('div',{class:'stats-sre-rows'});
  for(const habit of habits){
    const metrics=getSreReliabilityMetrics(habit,today);
    const row=el('div',{class:'stats-sre-row'},el('strong',{},habit.name));
    if(metrics.direction==='build'){
      const streak=computeStreaks(habit,today);
      const metricGroup=el('div',{
        class:'stats-sre-metrics',
        role:'group',
        'aria-label':habit.name+' reliability metrics'
      });
      const sloValue=metrics.attainment===null
        ? 'Not evaluated'
        : metrics.attainment+'% actual · '+metrics.sloTarget+'% objective';
      const budgetValue=metrics.eligible
        ? metrics.errorBudgetRemaining+' of '+metrics.allowedFailures+' remaining'
        : 'Not evaluated';
      const addMetric=(label,value)=>{
        metricGroup.appendChild(el('div',{class:'stats-sre-metric'},
          el('span',{class:'stats-sre-metric-label'},label),
          el('strong',{class:'stats-sre-metric-value'},value)
        ));
      };
      addMetric('SLO attainment',sloValue);
      addMetric('Error budget',budgetValue);
      addMetric('Streak',streak.current+' current · '+streak.best+' best');
      row.appendChild(metricGroup);
    }else{
      let detail='';
      if(metrics.direction==='break'){
        detail=metrics.currentStreak+' lapse-free days · '+metrics.occurrences7d+' occurrences / 7d · '+metrics.occurrences30d+' / 30d · best recovery '+metrics.bestRecoveryStreak+' days';
      }else{
        const usage=metrics.usage;
        const unit=habit.trackingType==='timer' ? 'min' : (habit.unit || 'units');
        detail=usage.total+' / '+usage.limit+' '+unit+' this '+habit.limitPeriod+' · '+(metrics.adherent ? 'within limit' : 'limit exceeded');
      }
      row.appendChild(el('span',{},detail));
    }
    rows.appendChild(row);
  }
  section.appendChild(rows);
  view.appendChild(section);
  return section;
}
