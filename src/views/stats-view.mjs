import { HISTORY_LEVEL_THRESHOLDS } from '../models/history-level-thresholds.mjs';
import { setPercentageStyle,setGridColumnCount } from '../utils/view-style.mjs';
export function renderStatsView(view, context) {
    if (!context || typeof context !== 'object') {
      throw new TypeError('Stats view requires an application context');
    }
    const {
      state, document, el, icon, HABIT_CATEGORIES, todayDate, rerender, computeStreaks,
      CalendarHistoryModel, StatsModel, statsDisclosureKeys,
      viewState, computeBestDayOfWeek, computeForgivingSummary, computeHistoryHighlights,
      computeMostConsistent, computeWeekReview, computeConsistencyPulse, computeRhythmPatterns, computeHabitHealth, computeHabitAdjustmentSuggestions, computeYearActivity,
      completedInMonth, daysInMonth, expectedForMonth, filterTodayHabits,
      formatDate, formatForgivingUnits, formatLocalDate, getTrackingProgress,
      getWeekStart, getWeekdayLabels, isCompletedOnDate, isRestDay,
      isSameDay, isScheduledOn, makeAvatar, openCalendar, openHabitForm, toggleHabitDay,
      openTrackingEntry, pctFor,
      renderSreReliabilityOverview, sanitizeCategory, saveStatsPreferences,
      statusFor
    } = context;

    const requiredFunctions = [
      todayDate, rerender, computeBestDayOfWeek, computeForgivingSummary,
      computeMostConsistent, computeWeekReview, computeConsistencyPulse, computeRhythmPatterns, computeHabitHealth, computeHabitAdjustmentSuggestions, computeYearActivity,
      completedInMonth, daysInMonth, expectedForMonth, filterTodayHabits,
      formatDate, formatForgivingUnits, formatLocalDate, getTrackingProgress,
      getWeekStart, getWeekdayLabels, isCompletedOnDate, isRestDay, isSameDay,
      isScheduledOn, makeAvatar, openCalendar, openHabitForm, toggleHabitDay, openTrackingEntry,
      pctFor, renderSreReliabilityOverview,
      sanitizeCategory, saveStatsPreferences, statusFor
    ];
    if (requiredFunctions.some(fn => typeof fn !== 'function') ||
        !document || typeof document.getElementById !== 'function' ||
        typeof el !== 'function' || typeof icon !== 'function' ||
        !state || !Array.isArray(state.habits) ||
        !Array.isArray(HABIT_CATEGORIES) ||
        !CalendarHistoryModel || typeof CalendarHistoryModel.buildMonthGrid !== 'function' ||
        typeof CalendarHistoryModel.summarizeHistoryRange !== 'function' ||
        typeof CalendarHistoryModel.summarizeRhythmRange !== 'function' ||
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
  const historyDays = active.map(h => {
    if(typeof h.startDate!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(h.startDate)) return NaN;
    const hd = new Date(h.startDate + 'T00:00:00');
    if(!Number.isFinite(hd.getTime()) || formatLocalDate(hd)!==h.startDate) return NaN;
    const value = Math.floor((today - hd) / 86400000);
    return Number.isFinite(value) ? Math.max(0,value) : NaN;
  }).filter(Number.isFinite);
  const daysOfHistory = historyDays.length ? Math.max(...historyDays) : 0;
  if (daysOfHistory < 14) return;
  const highlights=typeof computeHistoryHighlights==='function'
    ?computeHistoryHighlights(active,today)
    :{
      bestDayOfWeek:computeBestDayOfWeek(active,today),
      mostConsistent:computeMostConsistent(active,today)
    };
  const bestDay=highlights.bestDayOfWeek;
  const mostCons=highlights.mostConsistent;
  if (!bestDay && !mostCons) return;
  const wrap = el('div', { class: 'insights' });
  if (bestDay){
    const bestCard=el('button',{type:'button',class:'insight-card is-interactive','aria-label':'Explore Build habits associated with the best day'},
      el('div',{class:'insight-label'},'Best day'),el('div',{class:'insight-value'},bestDay.day),
      el('div',{class:'insight-detail'},`${bestDay.rate}% completion`));
    bestCard.onclick=()=>{viewState.statsHabitFilter={direction:'build',category:'all',weekday:Number.isInteger(bestDay.dayIndex)?bestDay.dayIndex:null};viewState.statsTab='habits';rerender();};
    wrap.appendChild(bestCard);
  }
  if (mostCons){
    const consistentCard=el('button',{type:'button',class:'insight-card is-interactive','aria-label':'Open history for '+mostCons.name},
      el('div',{class:'insight-label'},'Most consistent'),el('div',{class:'insight-value'},mostCons.name),
      el('div',{class:'insight-detail'},`${mostCons.pct}% · ${mostCons.c}/${mostCons.s}`));
    consistentCard.onclick=()=>mostCons.habitId?openCalendar(mostCons.habitId):(
      viewState.statsHabitFilter={direction:'build',category:'all',weekday:null},viewState.statsTab='habits',rerender());
    wrap.appendChild(consistentCard);
  }
  view.appendChild(wrap);
}

/* ---------- yearly consistency analytics ---------- */

function renderHeatmapDayDetails(container,active,date){
  if(!(date instanceof Date) || !Number.isFinite(date.getTime())){
    container.replaceChildren(el('p',{class:'habit-meta'},'Date details are unavailable.'));
    return;
  }
  const label = formatDate(date,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  const scheduled = active.filter(h=>isScheduledOn(h,date));
  const eligible = scheduled.filter(h=>!isRestDay(h,date));
  const completed = eligible.filter(h=>isCompletedOnDate(h,date));
  container.replaceChildren();
  container.appendChild(el('div',{class:'heatmap-day-details-heading'},
    el('strong',{},label),
    el('span',{},completed.length+' of '+eligible.length+' eligible habits completed')
  ));
  if (!scheduled.length){
    container.appendChild(el('p',{class:'habit-meta'},'No habits were scheduled for this date.'));
    return;
  }
  const filterBar=el('div',{class:'heatmap-detail-filters',role:'group','aria-label':'Filter scheduled habits'});
  const list=el('div',{class:'heatmap-day-detail-list'});
  let missedOnly=true;
  const renderRows=()=>{
    list.replaceChildren();
    const visible=scheduled.filter(h=>{
      if(!missedOnly) return true;
      if(isRestDay(h,date) || isCompletedOnDate(h,date)) return false;
      const progress=['quantitative','timer'].includes(h.trackingType)?getTrackingProgress(h,date):null;
      return !(progress && progress.current>0);
    });
    for(const habit of visible){
      const rest=isRestDay(habit,date),done=isCompletedOnDate(habit,date);
      const tracked=['quantitative','timer'].includes(habit.trackingType)?getTrackingProgress(habit,date):null;
      const status=rest?'Rest day':done?'Completed':tracked&&tracked.current>0?'In progress':'Not completed';
      const row=el('div',{class:'heatmap-day-detail-row'},
        el('span',{},habit.name),
        el('span',{class:'heatmap-day-detail-status'+(done?' is-complete':'')},status));
      if(!rest&&!habit.paused&&!habit.archived&&date<=todayDate()){
        if(['quantitative','timer'].includes(habit.trackingType)&&(!habit.goalDirection||habit.goalDirection==='build')){
          const action=el('button',{class:'btn secondary',type:'button',style:'margin-top:0'},'Log progress');
          action.onclick=()=>openTrackingEntry(habit.id,date);row.appendChild(action);
        }else if(!habit.goalDirection||habit.goalDirection==='build'){
          const action=el('button',{class:'btn secondary',type:'button',style:'margin-top:0'},done?'Undo completion':'Backfill');
          action.onclick=()=>toggleHabitDay(habit.id,date);row.appendChild(action);
        }
      }
      list.appendChild(row);
    }
    if(!visible.length) list.appendChild(el('p',{class:'habit-meta'},'No missed scheduled habits for this date.'));
  };
  for(const [value,label] of [['missed','Missed only'],['all','All scheduled']]){
    const button=el('button',{type:'button',class:'stats-filter-chip'+(value==='missed'?' is-selected':''),
      'aria-pressed':String(value==='missed')},label);
    button.onclick=()=>{
      missedOnly=value==='missed';
      for(const item of filterBar.children){const selected=item===button;
        item.setAttribute('aria-pressed',String(selected));
        item.setAttribute('class','stats-filter-chip'+(selected?' is-selected':''));}
      renderRows();
    };
    filterBar.appendChild(button);
  }
  container.appendChild(filterBar);renderRows();container.appendChild(list);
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
  const suggestions = computeHabitAdjustmentSuggestions(active,review.start);
  const suggestionsByHabit = new Map();
  for(const suggestion of suggestions){
    if(!suggestion || typeof suggestion.habitId!=='string') continue;
    const existing=suggestionsByHabit.get(suggestion.habitId)||[];
    existing.push(suggestion);
    suggestionsByHabit.set(suggestion.habitId,existing);
  }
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
    'Target completion compares completed opportunities with the target for the selected week. Daily habits count scheduled days elapsed; weekly-frequency habits use their full weekly target. Active days are distinct days with at least one completed scheduled habit, not a streak. Suggestions compare the four previous full weeks and open a proposed edit; nothing changes until you save it.'));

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
      const fill=el('span');
      setPercentageStyle(fill,'width',habit.completionRate);
      track.appendChild(fill);
      row.appendChild(track);
    }
    const sourceHabit=active.find(item=>item && item.id===habit.id);
    if(sourceHabit){
      const actions=el('div',{class:'week-review-actions'});
      const editButton=el('button',{class:'btn secondary',type:'button'},'Edit');
      editButton.onclick=()=>openHabitForm(sourceHabit);
      actions.appendChild(editButton);
      if(!habit.paused && habit.expected>0){
        const reviewButton=el('button',{class:'btn secondary',type:'button'},'Review habit');
        reviewButton.onclick=()=>openCalendar(habit.id,review.cutoff);
        actions.appendChild(reviewButton);
      }
      row.appendChild(actions);
      for(const suggestion of (suggestionsByHabit.get(habit.id)||[])){
        const panel=el('section',{class:'week-review-suggestion','aria-label':'Habit adjustment suggestion'},
          el('strong',{class:'week-review-suggestion-title'},suggestion.title),
          el('p',{class:'week-review-suggestion-summary'},suggestion.summary),
          el('p',{class:'week-review-suggestion-note'},
            'Review the proposed values in the habit editor. Save approves the change; Cancel leaves the current habit unchanged.')
        );
        const reviewChange=el('button',{class:'btn secondary',type:'button'},'Review change');
        reviewChange.onclick=()=>{
          const proposed={...sourceHabit,...suggestion.patch};
          if(Array.isArray(suggestion.patch && suggestion.patch.specificDays)){
            proposed.specificDays=[...suggestion.patch.specificDays];
          }
          openHabitForm(proposed);
        };
        panel.appendChild(reviewChange);
        row.appendChild(panel);
      }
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
  const section = el('section', {
    id:'stats-section-' + key,
    class:'stats-collapsible',
    'data-stats-section':key
  });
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
  return { section, toggle, content };
}

function statsWeekReview(active,today){
  const start = getWeekStart(today);
  return computeWeekReview(active,start,today);
}

function statsHabitRow(h,stats,today){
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
    const fill=el('span');
    setPercentageStyle(fill,'width',stats.completionRate);
    progress.appendChild(fill);
    main.appendChild(progress);
  }
  if((h.goalDirection || 'build')==='build'){
    const trend=StatsModel.computeHabitConsistencyTrend(h,today,{
      getWeekStart,isScheduledOn,isRestDay,isCompletedOnDate
    },{windowWeeks:12});
    let trendLabel='';
    if(trend.status==='paused'){
      trendLabel='12-week consistency · Paused · resume to collect trend data';
    }else if(trend.status==='ready'){
      const directionLabel=trend.trend==='improving'?'Improving':
        trend.trend==='declining'?'Needs attention':
          trend.trend==='steady'?'Steady':'Building baseline';
      const change=Number.isFinite(trend.changePoints)
        ? ' · '+(trend.changePoints>0?'+':'')+trend.changePoints+' pp vs baseline'
        : '';
      trendLabel='12-week consistency · '+trend.overallAttainment+'% over 12 weeks · '+directionLabel+change;
    }else{
      trendLabel=trend.sampledWeeks>0
        ? '12-week consistency · Building baseline · '+trend.sampledWeeks+'/'+trend.windowWeeks+' weeks'
        : '12-week consistency · Not enough history yet';
    }
    const scheduleNote='Past weeks use the current saved schedule; earlier schedule versions are not stored.';
    main.appendChild(el('span',{
      class:'stats-habit-consistency',
      title:scheduleNote,
      'aria-label':trendLabel+'. '+scheduleNote
    },trendLabel));
  }
  row.appendChild(main);
  row.appendChild(el('span', { class:'stats-habit-arrow', 'aria-hidden':'true' }, icon('chevron-right')));
  row.onclick = () => openCalendar(h.id);
  return row;
}

function rankedStatsHabits(active,review,sort,today){
  return StatsModel.rankHabits(active,review,sort,{computeStreaks,today});
}

function renderStatsHabitRows(container,habits,statsById,emptyMessage,today){
  container.replaceChildren();
  if (!habits.length){
    container.appendChild(el('div',{class:'stats-empty'},emptyMessage));
    return;
  }
  for (const h of habits){
    const stats = statsById.get(h.id);
    if (stats) container.appendChild(statsHabitRow(h,stats,today));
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

function renderWeeklyProgressCockpit(view,buildHabits,review){
  const eligibleHabits=(Array.isArray(review.habits)?review.habits:[])
    .filter(item=>item && Number.isFinite(item.expected) && item.expected>0 && !item.paused);
  const completionRate=review.totalExpected>0
    ? Math.max(0,Math.min(100,Math.round(review.totalCompleted/review.totalExpected*100))) : 0;
  const best=eligibleHabits.filter(item=>Number.isFinite(item.completed)&&item.completed>0)
    .sort((a,b)=>(b.completed/b.expected)-(a.completed/a.expected)||b.completed-a.completed)[0];
  const next=eligibleHabits.filter(item=>Number.isFinite(item.completed)&&item.completed<item.expected)
    .sort((a,b)=>(a.completed/a.expected)-(b.completed/b.expected)||a.name.localeCompare(b.name))[0];
  const card=el('section',{class:'stats-progress-cockpit','aria-label':'Your weekly progress'});
  card.appendChild(el('div',{class:'stats-progress-cockpit-header'},
    el('div',{},el('span',{class:'stats-progress-eyebrow'},'YOUR WEEK'),el('strong',{class:'stats-progress-title'},'Your week, in motion')),
    el('strong',{class:'stats-progress-rate'},review.totalExpected>0?completionRate+'%':'—')));
  const progress=el('div',{class:'stats-progress-track',role:'progressbar','aria-label':'Weekly scheduled habit progress',
    'aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(completionRate)});
  const fill=el('span',{class:'stats-progress-fill'});
  setPercentageStyle(fill,'width',completionRate);
  progress.appendChild(fill); card.appendChild(progress);
  card.appendChild(el('p',{class:'stats-progress-summary'},review.totalExpected>0
    ? review.totalCompleted+' of '+review.totalExpected+' scheduled opportunities completed. Every completed opportunity counts.'
    : 'No scheduled opportunities have come due yet. Your progress will appear here as the week unfolds.'));
  const story=el('div',{class:'stats-progress-story'});
  if(best){
    const source=buildHabits.find(h=>h&&h.id===best.id);
    story.appendChild(el('div',{class:'stats-progress-win'},el('span',{class:'stats-progress-story-label'},'A win worth noticing'),
      el('strong',{},best.name),el('span',{},best.completed+' of '+best.expected+' opportunities completed this week')));
    if(source&&typeof openCalendar==='function'){
      const winButton=el('button',{class:'btn secondary stats-progress-action',type:'button'},'See progress');
      winButton.onclick=()=>openCalendar(source.id); story.appendChild(winButton);
    }
  }
  if(next){
    const source=buildHabits.find(h=>h&&h.id===next.id);
    story.appendChild(el('div',{class:'stats-progress-focus'},el('span',{class:'stats-progress-story-label'},'One small next step'),
      el('strong',{},next.name),el('span',{},next.completed+' of '+next.expected+' this week. A small action is enough to move it forward.')));
    if(source&&typeof openCalendar==='function'){
      const action=el('button',{class:'btn secondary stats-progress-action',type:'button'},'Open habit');
      action.onclick=()=>openCalendar(source.id); story.appendChild(action);
    }
  }else if(eligibleHabits.length){
    story.appendChild(el('p',{class:'stats-progress-all-done'},'You have met every scheduled Build opportunity so far. Keep the rhythm comfortable.'));
  }
  if(story.children.length) card.appendChild(story);
  view.appendChild(card); return card;
}

function getConsistencyScopedHabits(active){
  const filterState=viewState.consistencyFilter||'all';
  const buildHabits=active.filter(h=>(h.goalDirection||'build')==='build');
  return filterState==='all'?buildHabits:
    filterState==='core'?buildHabits.filter(h=>h.isCore===true||h.core===true):
      buildHabits.filter(h=>sanitizeCategory(h.category)===filterState);
}

function renderConsistencyPulse(view,active,today){
  const filterState=viewState.consistencyFilter||'all';
  const buildHabits=active.filter(h=>(h.goalDirection||'build')==='build');
  const categories=Array.from(new Set(buildHabits.map(h=>sanitizeCategory(h.category))).values()).sort((a,b)=>a.localeCompare(b));
  const filtered=getConsistencyScopedHabits(active);
  const controls=el('div',{class:'stats-filters consistency-pulse-filters',role:'group','aria-label':'Consistency scope'});
  const options=[{value:'all',label:'All'},{value:'core',label:'Core'},...categories.map(value=>({value,label:value}))];
  for(const option of options){
    const button=el('button',{type:'button',class:'stats-filter-chip'+(filterState===option.value?' is-selected':''),
      'aria-pressed':String(filterState===option.value)},option.label);
    button.onclick=()=>{viewState.consistencyFilter=option.value;rerender();};
    controls.appendChild(button);
  }
  const pulse=computeConsistencyPulse(filtered,today);
  const card=el('section',{class:'consistency-pulse-card','aria-label':'Rolling 30-day consistency'});
  card.appendChild(el('div',{class:'stats-overview-section-heading'},
    el('h2',{},'Consistency Pulse'),
    el('p',{},'Rolling 30 days · '+pulse.windowStart+' to '+pulse.windowEnd)));
  card.appendChild(controls);
  const rate=pulse.current.consistencyRate;
  const metric=el('div',{class:'consistency-pulse-primary'},
    el('strong',{},rate===null?'—':rate+'%'),
    el('span',{},'30-day consistency'));
  card.appendChild(metric);
  const change=pulse.changePoints;
  card.appendChild(el('p',{class:'consistency-pulse-trend'},
    change===null?'Not enough eligible history to compare with the previous 30 days.':
      (change>0?'↑ ':change<0?'↓ ':'→ ')+Math.abs(change)+' percentage points vs previous 30 days'));
  const details=el('div',{class:'consistency-pulse-details'},
    el('span',{},pulse.current.earned+' / '+pulse.current.eligible+' earned opportunities'),
    el('span',{},pulse.graceBufferUsed+' grace opportunities used'),
    el('span',{},filtered.length+' habits in selected scope'));
  card.appendChild(details);
  card.appendChild(el('p',{class:'consistency-pulse-footnote'},
    'Rest days and excused opportunities are excluded. Grace is shown separately and never increases the earned consistency rate. Core includes habits explicitly marked as core.'));
  view.appendChild(card);
}


function renderRhythmPatterns(view,active,today){
  const scoped=getConsistencyScopedHabits(active);
  const summary=computeRhythmPatterns(scoped,today);
  const card=el('section',{class:'rhythm-patterns-card','aria-labelledby':'rhythm-patterns-title'});
  card.appendChild(el('div',{class:'stats-overview-section-heading'},
    el('h2',{id:'rhythm-patterns-title'},'Rhythm & Patterns'),
    el('p',{},'12 weeks · '+summary.windowStart+' to '+summary.windowEnd)));
  const totals=el('div',{class:'rhythm-summary-metrics'},
    el('strong',{},summary.completionRate===null?'—':summary.completionRate+'%'),
    el('span',{},summary.totalEarned+' / '+summary.totalEligible+' eligible opportunities · '+summary.habitCount+' habits'));
  card.appendChild(totals);

  const grid=el('div',{
    class:'rhythm-heatmap-grid',
    role:'grid',
    'aria-label':'12-week daily activity heatmap',
    'aria-rowcount':'7',
    'aria-colcount':'12',
    'aria-describedby':'rhythm-heatmap-help'
  });
  const detail=el('section',{class:'rhythm-day-detail','aria-live':'polite','aria-label':'Selected day details'});
  const statusLabels={
    full:'Full completion',
    partial:'Partial progress',
    skipped:'Skipped',
    missed:'Missed opportunity',
    excused:'Excused',
    future:'Today or future',
    'no-schedule':'No scheduled habit'
  };
  const cells=[];
  const rows=Array.from({length:7},(_,index)=>el('div',{role:'row','aria-rowindex':String(index+1)}));
  const renderDetail=day=>{
    while(detail.firstChild) detail.removeChild(detail.firstChild);
    detail.appendChild(el('strong',{},formatDate(day.date,{weekday:'long',month:'short',day:'numeric'})));
    detail.appendChild(el('p',{},statusLabels[day.status]+
      (day.eligible?' · '+day.earned+' of '+day.eligible+' earned':'')+
      (day.excused?' · '+day.excused+' excused':'')+
      (day.skipped?' · '+day.skipped+' skipped':'')));
    if(!day.entries.length){
      detail.appendChild(el('span',{class:'rhythm-detail-empty'},
        day.status==='future'?'This day is not counted yet.':
          day.status==='no-schedule'?'No habits were scheduled.':'All scheduled opportunities were excused.'));
      return;
    }
    const list=el('ul',{class:'rhythm-day-habits'});
    for(const entry of day.entries){
      const item=el('li',{});
      const label=el('span',{},entry.habitName+' · '+(statusLabels[entry.status]||entry.status));
      item.appendChild(label);
      if(entry.habitId){
        const open=el('button',{type:'button',class:'rhythm-history-link','aria-label':'Open '+entry.habitName+' history'},'History');
        open.onclick=()=>openCalendar(entry.habitId);
        item.appendChild(open);
      }
      list.appendChild(item);
    }
    detail.appendChild(list);
  };
  summary.days.forEach((day,index)=>{
    const row=index%7+1,column=Math.floor(index/7)+1;
    const isToday=day.dateKey===formatLocalDate(today);
    const label=formatDate(day.date,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
    const statusText=isToday?'Today · in progress':statusLabels[day.status];
    const button=el('button',{
      type:'button',
      class:'rhythm-day is-'+day.status+(isToday?' is-today':''),
      'data-status':day.status,
      'data-credit-level':day.eligible&&day.earned>0&&day.earned<day.eligible?String(Math.max(1,Math.min(3,Math.ceil(day.earned/day.eligible*3)))):'0',
      'aria-label':label+': '+statusText+
        (day.eligible?' · '+day.earned+' of '+day.eligible+' eligible opportunities':'')+
        (day.excused?' · '+day.excused+' excused':''),
      'aria-selected':'false',
      'aria-rowindex':String(row),
      'aria-colindex':String(column),
      role:'gridcell',
      tabindex:index===0?'0':'-1'
    });
    button.onclick=()=>{
      cells.forEach(cell=>cell.setAttribute('aria-selected','false'));
      button.setAttribute('aria-selected','true');
      renderDetail(day);
    };
    button.onkeydown=event=>{
      const moves={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7};
      if(!event||!Object.prototype.hasOwnProperty.call(moves,event.key)) return;
      if(typeof event.preventDefault==='function') event.preventDefault();
      const next=Math.max(0,Math.min(cells.length-1,index+moves[event.key]));
      cells.forEach((cell,i)=>cell.setAttribute('tabindex',i===next?'0':'-1'));
      if(typeof cells[next].focus==='function') cells[next].focus();
    };
    cells.push(button);rows[row-1].appendChild(button);
  });
  rows.forEach(row=>grid.appendChild(row));
  card.appendChild(grid);
  const legend=el('div',{class:'rhythm-heatmap-legend','aria-label':'Heatmap legend'});
  for(const [status,label] of [
    ['full','Full'],['partial','Partial'],['skipped','Skipped'],['missed','Missed'],
    ['excused','Excused'],['future','Future'],['no-schedule','No schedule']
  ]){
    legend.appendChild(el('span',{class:'rhythm-legend-item'},
      el('i',{class:'rhythm-day-swatch is-'+status,'aria-hidden':'true'}),label));
  }
  card.appendChild(legend);
  card.appendChild(el('p',{id:'rhythm-heatmap-help',class:'rhythm-heatmap-help'},
    'Each cell is one local calendar day. Excused and unscheduled days are not misses; reason-aware skips remain visible as zero-credit opportunities. Select a day for habit-level history.'));
  card.appendChild(detail);

  const patterns=summary.patterns;
  const weekdays=getWeekdayLabels(0,'long');
  const patternCards=el('div',{class:'rhythm-pattern-callouts'});
  const addPattern=(label,item,formatter)=>{
    const box=el('div',{class:'rhythm-pattern-callout'},
      el('span',{},label),
      el('strong',{},item?formatter(item):'Not enough data'),
      el('small',{},item?item.completionRate+'% · '+item.opportunities+' opportunities':
        'Needs at least '+patterns.minimumSampleSize+' eligible opportunities'));
    patternCards.appendChild(box);
  };
  addPattern('Strongest weekday',patterns.peakWeekday,item=>weekdays[item.weekday]||'Weekday');
  addPattern('Friction weekday',patterns.frictionWeekday,item=>weekdays[item.weekday]||'Weekday');
  const windowName=item=>({morning:'Morning',afternoon:'Afternoon',evening:'Evening',anytime:'Any time'}[item.timeWindow]||'Any time');
  addPattern('Strongest time window',patterns.peakWindow,windowName);
  addPattern('Friction time window',patterns.frictionWindow,windowName);
  card.appendChild(el('h3',{class:'rhythm-pattern-heading'},'When your habits tend to happen'));
  card.appendChild(patternCards);
  card.appendChild(el('p',{class:'rhythm-pattern-note'},
    'Patterns use scheduled, non-excused Build opportunities. Full completions earn 1, partial progress earns proportional credit, and non-excused skips count as misses. Callouts are hidden until each group has enough history.'));
  view.appendChild(card);
  return summary;
}

function renderPersonalInsights(view,rhythmSummary){
  const patterns=rhythmSummary&&rhythmSummary.patterns;
  const insights=[];
  if(patterns){
    const pair=patterns.coOccurrence&&patterns.coOccurrence.topPair;
    if(pair){
      insights.push({
        title:'Shared progress pattern',
        detail:pair.habitAName+' and '+pair.habitBName+' both showed progress on '+
          pair.bothProgressDays+' of '+pair.overlapDays+
          ' overlapping eligible scheduled days ('+pair.coOccurrenceRate+
          '%). This is an observed association, not evidence that one habit causes the other.'
      });
    }
    const weekdays=getWeekdayLabels(0,'long');
    const peakDay=patterns.peakWeekday,frictionDay=patterns.frictionWeekday;
    if(peakDay&&frictionDay&&peakDay.weekday!==frictionDay.weekday){
      insights.push({
        title:'Weekday pattern',
        detail:'Observed consistency was higher on '+(weekdays[peakDay.weekday]||'one weekday')+
          ' ('+peakDay.completionRate+'%, '+peakDay.opportunities+' opportunities) than on '+
          (weekdays[frictionDay.weekday]||'another weekday')+' ('+frictionDay.completionRate+
          '%, '+frictionDay.opportunities+' opportunities). This describes a pattern, not a cause.'
      });
    }else if(peakDay){
      insights.push({
        title:'Weekday pattern',
        detail:'The highest observed weekday was '+(weekdays[peakDay.weekday]||'one weekday')+
          ' ('+peakDay.completionRate+'%, '+peakDay.opportunities+' eligible opportunities).'
      });
    }
    const peakWindow=patterns.peakWindow,frictionWindow=patterns.frictionWindow;
    const windowName=item=>({morning:'Morning',afternoon:'Afternoon',evening:'Evening',anytime:'Any time'}[item.timeWindow]||'Any time');
    if(peakWindow&&frictionWindow&&peakWindow.timeWindow!==frictionWindow.timeWindow){
      insights.push({
        title:'Time-window pattern',
        detail:'Observed consistency was higher in the '+windowName(peakWindow)+' window ('+
          peakWindow.completionRate+'%, '+peakWindow.opportunities+' opportunities) than in the '+
          windowName(frictionWindow)+' window ('+frictionWindow.completionRate+'%, '+
          frictionWindow.opportunities+' opportunities). This is descriptive, not causal.'
      });
    }else if(peakWindow){
      insights.push({
        title:'Time-window pattern',
        detail:'The highest observed time window was '+windowName(peakWindow)+' ('+
          peakWindow.completionRate+'%, '+peakWindow.opportunities+' eligible opportunities).'
      });
    }
  }
  const card=el('section',{class:'personal-insights-card','aria-labelledby':'personal-insights-title'});
  card.appendChild(el('div',{class:'stats-overview-section-heading'},
    el('h2',{id:'personal-insights-title'},'Personal Insights'),
    el('p',{},'Evidence-backed observations · 12-week activity')));
  if(!insights.length){
    card.appendChild(el('p',{class:'personal-insights-empty'},
      'No personal pattern meets the minimum sample yet. Weekday, time-window and shared-progress observations appear only when there are at least '+
      (patterns?patterns.minimumSampleSize:8)+' eligible opportunities in the relevant group.'));
  }else{
    const list=el('div',{class:'personal-insights-list'});
    for(const insight of insights.slice(0,2)){
      list.appendChild(el('article',{class:'personal-insight-item'},
        el('strong',{},insight.title),el('p',{},insight.detail)));
    }
    card.appendChild(list);
  }
  card.appendChild(el('p',{class:'personal-insights-note'},
    'These observations describe patterns in your own recorded activity. Association does not imply causation; excused and unscheduled opportunities are excluded.'));
  view.appendChild(card);
}

function renderHabitHealth(view,active,today){
  const scoped=getConsistencyScopedHabits(active);
  const summary=computeHabitHealth(scoped,today);
  const card=el('section',{class:'habit-health-card','aria-labelledby':'habit-health-title'});
  card.appendChild(el('div',{class:'stats-overview-section-heading'},
    el('h2',{id:'habit-health-title'},'Habit Health & Recovery'),
    el('p',{},'Rolling 30 days · '+summary.windowStart+' to '+summary.windowEnd)));
  const tierLabels=[
    ['thriving','Thriving'],['building','Building'],['drifting','Drifting'],
    ['insufficient-data','Insufficient data']
  ];
  const tierSummary=el('div',{class:'habit-health-tier-summary'});
  for(const [key,label] of tierLabels){
    tierSummary.appendChild(el('div',{class:'habit-health-tier-count is-'+key},
      el('strong',{},String(summary.tiers[key]||0)),
      el('span',{},label)));
  }
  card.appendChild(tierSummary);
  const bounce=summary.bounceBack;
  const bounceLabel=bounce.rate===null?'Not enough observed follow-ups':
    bounce.rate+'% · '+bounce.recovered+'/'+bounce.opportunitiesWithFollowUp+' missed opportunities recovered';
  card.appendChild(el('div',{class:'habit-health-recovery'},
    el('div',{},
      el('span',{},'Bounce-back rate'),
      el('strong',{},bounceLabel),
      el('small',{},bounce.pending
        ?bounce.pending+' recent miss'+(bounce.pending===1?'':'es')+' still awaiting a next eligible opportunity'
        :'Only misses with an observed next eligible opportunity enter the denominator'))));
  if(!summary.habits.length){
    card.appendChild(el('p',{class:'habit-health-empty'},'No Build habits match the selected scope.'));
  }else{
    const list=el('div',{class:'habit-health-list'});
    const labels={thriving:'Thriving',building:'Building',drifting:'Drifting','insufficient-data':'Insufficient data'};
    for(const item of summary.habits){
      const health=item.health;
      const row=el('article',{class:'habit-health-row is-'+health.tier});
      const header=el('div',{class:'habit-health-row-header'},
        el('div',{class:'habit-health-title-wrap'},
          el('strong',{},item.name),
          el('span',{},item.category)),
        el('span',{class:'habit-health-tier is-'+health.tier},labels[health.tier]));
      row.appendChild(header);
      const consistency=health.consistencyRate===null
        ?health.earned+' earned / '+health.eligible+' eligible · '+Math.max(0,health.minimumEligible-health.eligible)+' more for baseline'
        :health.consistencyRate+'% · '+health.earned+'/'+health.eligible+' eligible opportunities';
      const recovery=item.bounceBack.rate===null
        ?'No observed follow-up'
        :item.bounceBack.rate+'% · '+item.bounceBack.recovered+'/'+item.bounceBack.opportunitiesWithFollowUp+' misses recovered';
      row.appendChild(el('div',{class:'habit-health-metrics'},
        el('span',{},consistency),
        el('span',{},'Bounce-back: '+recovery)));
      row.appendChild(el('p',{class:'habit-health-action'},item.action));
      const open=el('button',{type:'button',class:'habit-health-history','aria-label':'Open '+item.name+' history'},'View history');
      open.onclick=()=>openCalendar(item.habitId);
      row.appendChild(open);
      list.appendChild(row);
    }
    card.appendChild(list);
  }
  card.appendChild(el('p',{class:'habit-health-note'},
    'Health tiers use eligible scheduled Build opportunities: Thriving ≥80%, Building 50–79%, Drifting <50%. Fewer than five eligible opportunities is insufficient data. Bounce-back counts a miss only when the next eligible scheduled opportunity is observed; rest days, vacation and unscheduled dates are ignored.'));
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
  renderConsistencyPulse(view,active,today);
  const rhythmSummary=renderRhythmPatterns(view,active,today);
  renderHabitHealth(view,active,today);
  renderPersonalInsights(view,rhythmSummary);
  const buildHabits = active.filter(h => !h.goalDirection || h.goalDirection === 'build');
  const review = statsWeekReview(buildHabits,today);
  const scheduledToday = buildHabits.filter(h => isScheduledOn(h,today) && !isRestDay(h,today));
  const completedToday = scheduledToday.filter(h => isCompletedOnDate(h,today)).length;
  const todayLabel = scheduledToday.length ? completedToday + '/' + scheduledToday.length : '—';
  const weeklyLabel = review.totalExpected ? review.totalCompleted + '/' + review.totalExpected : '—';
  const metricWithHelp=(value,label,explanation)=>{
    const metric=el('div',{class:'stats-metric'},
      el('strong',{},value),
      el('span',{},label));
    metric.appendChild(el('details',{class:'stats-metric-help'},
      el('summary',{},'How this is counted'),
      el('p',{},explanation)));
    return metric;
  };
  const metrics = el('div',{class:'stats-metrics'},
    metricWithHelp(todayLabel,'Today',
      'Completed Build habits scheduled for today, divided by Build habits due today. Planned rest days are excluded. A dash means nothing was due.'),
    metricWithHelp(weeklyLabel,'This week',
      'Completed Build opportunities divided by opportunities expected so far this week. Daily habits count scheduled days elapsed; weekly-frequency habits use their weekly target.'),
    metricWithHelp(String(review.activeDays),'Active days',
      'Distinct days this week with at least one completed scheduled Build habit. This is not a streak.')
  );
  renderWeeklyProgressCockpit(view,buildHabits,review);
  const supporting = el('section',{class:'stats-overview-supporting','aria-labelledby':'stats-overview-supporting-title'},
    el('div',{class:'stats-overview-section-heading'},
      el('h2',{id:'stats-overview-supporting-title'},'At a glance'),
      el('p',{},'Today’s completions and activity so far this week.')),
    metrics
  );
  view.appendChild(supporting);
  // Keep the Grafana-inspired analytics dashboard in the main Overview flow.
  // The dashboard already provides KPI cards, a goal-progress gauge, daily trend
  // chart, health distribution and per-habit progress; hiding it behind a
  // disclosure made those core insights easy to miss.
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
}

function renderStatsHabits(view,active,today){
  if(!active.length){
    view.appendChild(el('div',{class:'stats-empty'},'Add a habit to see its individual progress and history.'));
    return;
  }
  const review=statsWeekReview(active,today);
  const filterState=viewState.statsHabitFilter || {direction:'all',category:'all',weekday:null};
  const controls=el('div',{class:'stats-filters stats-habits-controls'});
  const searchWrap=el('div',{class:'stats-search-wrap'});
  const search=el('input',{id:'stats-habit-search',type:'search',
    placeholder:'Search by habit, category or tag',
    'aria-label':'Search habits by name, category or tag'});
  searchWrap.appendChild(el('span',{class:'stats-search-icon','aria-hidden':'true'},icon('search')));
  searchWrap.appendChild(search); controls.appendChild(searchWrap);
  const sort=el('select',{id:'stats-habit-sort',class:'stats-habit-sort','aria-label':'Sort habits'});
  for(const [value,label] of [['attention','Needs attention'],['highest','Completion rate'],['streak','Current streak'],['name','Name']]){
    sort.appendChild(el('option',{value},label));
  }
  sort.value=viewState.statsPreferences.sort || 'attention';
  controls.appendChild(sort); view.appendChild(controls);
  const count=el('div',{class:'stats-results-count','aria-live':'polite'});
  const list=el('div',{class:'stats-habit-list'});
  const makeChips=(className,label,items,selected,callback)=>{
    const group=el('div',{class:className,role:'group','aria-label':label});
    for(const item of items){
      const button=el('button',{type:'button',class:'stats-filter-chip'+(item.value===selected?' is-selected':''),
        'aria-pressed':String(item.value===selected)},item.label);
      button.onclick=()=>callback(item.value);group.appendChild(button);
    }
    return group;
  };
  const directions=[{value:'all',label:'All'},{value:'build',label:'Build'},{value:'break',label:'Break'},{value:'reduce',label:'Reduce'}];
  const categories=[{value:'all',label:'All categories'},...Array.from(new Set(active.map(h=>sanitizeCategory(h.category))))
    .sort((a,b)=>a.localeCompare(b)).map(value=>({value,label:value}))];
  const groups={direction:null,category:null};
  const sync=()=>{
    for(const [group,items,selected] of [[groups.direction,directions,filterState.direction],[groups.category,categories,filterState.category]]){
      items.forEach((item,index)=>{
        const button=group.children[index],selectedNow=item.value===selected;
        button.setAttribute('aria-pressed',String(selectedNow));
        button.setAttribute('class','stats-filter-chip'+(selectedNow?' is-selected':''));
      });
    }
  };
  const update=()=>{
    const queryMatches=filterTodayHabits(active,search.value,'all');
    const weekdayDate=filterState.weekday===null?null:(()=>{
      const date=new Date(today);date.setDate(date.getDate()-((date.getDay()-filterState.weekday+7)%7));return date;
    })();
    const filtered=queryMatches.filter(h=>
      (filterState.direction==='all'||(h.goalDirection||'build')===filterState.direction) &&
      (filterState.category==='all'||sanitizeCategory(h.category)===filterState.category) &&
      (!weekdayDate||(isScheduledOn(h,weekdayDate)&&!isRestDay(h,weekdayDate))));
    const ranked=rankedStatsHabits(filtered,review,sort.value||'attention',today);
    count.textContent=filtered.length+(filtered.length===1?' habit':' habits');
    renderStatsHabitRows(list,ranked.habits,ranked.statsById,'No habits match your filters.',today);
  };
  groups.direction=makeChips('stats-direction-filters','Filter by goal direction',directions,filterState.direction,value=>{
    filterState.direction=value;viewState.statsHabitFilter={...filterState};update();sync();
  });
  groups.category=makeChips('stats-category-filters','Filter by category',categories,filterState.category,value=>{
    filterState.category=value;viewState.statsHabitFilter={...filterState};update();sync();
  });
  view.appendChild(groups.direction);view.appendChild(groups.category);view.appendChild(count);view.appendChild(list);
  search.addEventListener('input',update);
  sort.addEventListener('change',()=>{viewState.statsPreferences.sort=sort.value;saveStatsPreferences();update();});
  update();sync();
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
    {isScheduledOn,isCompletedOnDate,isExcusedDay:isRestDay},
    {excludeFuture:true,levelThresholds:HISTORY_LEVEL_THRESHOLDS}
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
  const isCurrentMonth=y===today.getFullYear() && m===today.getMonth();
  next.disabled=isCurrentMonth || new Date(y,m,1)>new Date(today.getFullYear(),today.getMonth(),1);
  next.onclick = () => {
    if(next.disabled) return;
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
  const categoryState=viewState.categoryInsightsState || {y:0,m:0,direction:'build'};
  const y=categoryState.y || today.getFullYear();
  const m=categoryState.y ? categoryState.m : today.getMonth();
  const direction=['build','break','reduce','all'].includes(categoryState.direction) ? categoryState.direction : 'build';
  const monthLabel=formatDate(new Date(y,m,1),{month:'long',year:'numeric'});
  const scopedHabits=active.filter(h=>direction==='all'||(h.goalDirection||'build')===direction);
  const toolbar=el('div',{class:'stats-category-toolbar'});
  const monthNav=el('div',{class:'stats-category-month-nav','aria-label':'Category Insights month'});
  const previous=el('button',{type:'button',class:'heatmap-nav','aria-label':'Previous Category Insights month'},icon('chevron-left'));
  previous.onclick=()=>{const nextMonth=CalendarHistoryModel.normalizeMonth(y,m,-1);viewState.categoryInsightsState={y:nextMonth.year,m:nextMonth.month,direction};rerender();};
  const next=el('button',{type:'button',class:'heatmap-nav','aria-label':'Next Category Insights month'},icon('chevron-right'));
  const isCurrentMonth=y===today.getFullYear()&&m===today.getMonth();
  next.disabled=isCurrentMonth||new Date(y,m,1)>new Date(today.getFullYear(),today.getMonth(),1);
  next.onclick=()=>{if(next.disabled)return;const nextMonth=CalendarHistoryModel.normalizeMonth(y,m,1);viewState.categoryInsightsState={y:nextMonth.year,m:nextMonth.month,direction};rerender();};
  monthNav.appendChild(previous);monthNav.appendChild(el('span',{class:'stats-category-month-label'},monthLabel));monthNav.appendChild(next);
  const directionGroup=el('div',{id:'stats-category-direction',class:'stats-category-direction',role:'group','aria-label':'Category Insights goal direction'});
  for(const [value,label] of [['build','Build'],['break','Break'],['reduce','Reduce'],['all','All directions']]){
    const button=el('button',{type:'button',class:'stats-filter-chip'+(value===direction?' is-selected':''),'aria-pressed':String(value===direction)},label);
    button.onclick=()=>{viewState.categoryInsightsState={y,m,direction:value};rerender();};
    directionGroup.appendChild(button);
  }
  toolbar.appendChild(monthNav);toolbar.appendChild(directionGroup);view.appendChild(toolbar);
  const totals = new Map();
  for (const h of scopedHabits){
    const name = sanitizeCategory(h.category);
    const current = totals.get(name) || {done:0,expected:0};
    current.done += completedInMonth(h,y,m);
    current.expected += expectedForMonth(h,y,m,today);
    totals.set(name,current);
  }
  const group = el('div',{class:'grouped'});
  let categoryIndex = 0;
  for (const [name,value] of [...totals.entries()].sort((a,b) => a[0].localeCompare(b[0]))){
    const categoryHabits = scopedHabits
      .filter(h => sanitizeCategory(h.category) === name)
      .slice()
      .sort((a,b) => String(a.name || '').localeCompare(String(b.name || '')));
    const detailsId = 'stats-category-details-' + categoryIndex++;
    const row = el('div',{class:'grouped-row no-press stats-category-row'},
      el('div',{class:'category-mark','data-category':name,'aria-hidden':'true'},name.slice(0,1)),
      el('div',{class:'habit-main'},
        el('div',{class:'stats-category-name'},name),
        el('div',{class:'stats-category-meta'},value.done + '/' + (value.expected || '—') + ' scheduled completions')
      )
    );
    const pct = pctFor(value.done,value.expected);
    if (pct != null) row.appendChild(el('span',{class:'pill ' + statusFor(value.done,value.expected)},pct + '%'));
    const explore = el('button',{
      type:'button',
      class:'btn secondary stats-category-explore',
      'aria-expanded':'false',
      'aria-controls':detailsId
    },'Explore habits');
    const details = el('div',{
      id:detailsId,
      class:'stats-category-details',
      hidden:true
    });
    for (const habit of categoryHabits){
      const done = completedInMonth(habit,y,m);
      const expected = expectedForMonth(habit,y,m,today);
      const habitRow = el('div',{class:'stats-category-habit'},
        el('span',{class:'stats-category-habit-copy'},
          el('strong',{},habit.name),
          el('span',{},expected ? done + '/' + expected + ' scheduled' : 'No scheduled opportunities')
        )
      );
      const historyButton = el('button',{
        type:'button',
        class:'btn secondary',
        'aria-label':'Open history for ' + habit.name
      },'Open history');
      historyButton.onclick = () => openCalendar(habit.id);
      habitRow.appendChild(historyButton);
      details.appendChild(habitRow);
    }
    explore.onclick = () => {
      const expanded = details.hidden;
      details.hidden = !expanded;
      explore.setAttribute('aria-expanded',String(expanded));
      explore.textContent = expanded ? 'Hide habits' : 'Explore habits';
    };
    const filterButton=el('button',{type:'button',class:'btn secondary stats-category-filter','aria-label':'View in Habits: show '+name+' habits in Habits tab'},'View in Habits');
    filterButton.onclick=()=>{viewState.statsHabitFilter={direction:direction==='all'?'all':direction,category:name,weekday:null};viewState.statsTab='habits';rerender();};
    const actions=el('div',{class:'stats-category-actions'},explore,filterButton);
    row.appendChild(actions);
    group.appendChild(row);
    group.appendChild(details);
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

  const disclosureSections = new Map();
  const jumpNav = el('nav',{
    class:'stats-trends-nav',
    'aria-label':'Jump to a trends section'
  });
  const jumpTargets = [
    ['categories','Category Insights'],
    ['weekly','Weekly Review'],
    ['monthly','Monthly Activity'],
    ['yearly','Yearly Activity']
  ];
  for(const [key,label] of jumpTargets){
    const jump = el('button',{
      class:'btn secondary stats-trends-jump',
      type:'button',
      'aria-controls':'stats-section-' + key
    },label);
    jump.onclick = () => {
      const target = disclosureSections.get(key);
      if(!target) return;
      if(target.content.hidden) target.toggle.click();
      target.toggle.focus();
      if(typeof target.section.scrollIntoView === 'function'){
        const reduceMotion = typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.section.scrollIntoView({
          behavior:reduceMotion ? 'auto' : 'smooth',
          block:'start'
        });
      }
    };
    jumpNav.appendChild(jump);
  }
  view.appendChild(jumpNav);

  const categoryState=viewState.categoryInsightsState || {y:0,m:0,direction:'build'};
  const categoryYear=categoryState.y || today.getFullYear();
  const categoryMonth=categoryState.y ? categoryState.m : today.getMonth();
  const categoryDirection=categoryState.direction || 'build';
  const categoryMonthLabel=formatDate(new Date(categoryYear,categoryMonth,1),{month:'long',year:'numeric'});
  const categoryHabits=active.filter(h=>categoryDirection==='all'||(h.goalDirection||'build')===categoryDirection);
  const categoryLabel=categoryMonthLabel+' · '+(categoryDirection==='all'?'All directions':categoryDirection[0].toUpperCase()+categoryDirection.slice(1)+' habits')+' · '+new Set(categoryHabits.map(h=>sanitizeCategory(h.category))).size+' categories';
  disclosureSections.set('categories',appendStatsDisclosure(view,'categories','Category Insights',categoryLabel,
    content => renderStatsCategoryBreakdown(content,active,today)));
  disclosureSections.set('weekly',appendStatsDisclosure(view,'weekly','Weekly review','Review completion against your weekly targets',
    content => renderWeeklyReview(content,active,today)));
  const monthState = viewState.heatmapState;
  const monthSummary = formatDate(
    new Date(monthState.y || today.getFullYear(),monthState.y ? monthState.m : today.getMonth(),1),
    {month:'long',year:'numeric'});
  disclosureSections.set('monthly',appendStatsDisclosure(view,'monthly','Monthly Activity',monthSummary,
    content => renderMonthlyActivity(content,active,today)));
  disclosureSections.set('yearly',appendStatsDisclosure(view,'yearly','Yearly Activity',String(today.getFullYear() + viewState.yearHeatmapOffset),
    content => renderYearHeatmap(content,active,today)));

}

function isTaskDateKey(value){
  return typeof value==='string' && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value);
}

function monthKeyFromDate(date){
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
}

function buildMonthlyTaskBuckets(records,today){
  const todayKey=formatLocalDate(today);
  const currentMonthKey=monthKeyFromDate(today);
  const previousMonthDate=new Date(today.getFullYear(),today.getMonth()-1,1);
  const previousMonthKey=monthKeyFromDate(previousMonthDate);
  const buckets=new Map();
  const ensureBucket=key=>{
    if(!buckets.has(key)){
      buckets.set(key,{
        key,
        items:[],
        completed:0,
        pending:0,
        overdue:0,
        stopped:0
      });
    }
    return buckets.get(key);
  };
  ensureBucket(currentMonthKey);
  ensureBucket(previousMonthKey);

  for(const task of records){
    if(!task || typeof task!=='object') continue;
    const isRecurring=typeof task.recurrence==='string' && task.recurrence!=='none';
    const title=typeof task.title==='string' && task.title.trim() ? task.title.trim() : 'Untitled task';
    if(task.status==='active'){
      if(isTaskDateKey(task.dueDate)){
        const bucket=ensureBucket(task.dueDate.slice(0,7));
        const isOverdue=task.dueDate<todayKey;
        const isToday=task.dueDate===todayKey;
        if(isOverdue) bucket.overdue++;
        else bucket.pending++;
        bucket.items.push({
          title,
          dateKey:task.dueDate,
          statusKey:isOverdue?'overdue':'pending',
          statusLabel:isOverdue?'Overdue':(isToday?'Due today':'Pending'),
          isRecurring
        });
      }
      if(Number.isInteger(task.completedCount) && task.completedCount>0 &&
          isTaskDateKey(task.lastCompletedDueDate)){
        const bucket=ensureBucket(task.lastCompletedDueDate.slice(0,7));
        bucket.completed++;
        bucket.items.push({
          title,
          dateKey:task.lastCompletedDueDate,
          statusKey:'completed',
          statusLabel:'Completed',
          isRecurring
        });
      }
    }else if(task.status==='completed'){
      const completionKey=isTaskDateKey(task.lastCompletedDueDate)
        ? task.lastCompletedDueDate
        : isTaskDateKey(task.lastCompletedDate)
          ? task.lastCompletedDate
          : isTaskDateKey(task.dueDate)
            ? task.dueDate
            : null;
      if(completionKey){
        const bucket=ensureBucket(completionKey.slice(0,7));
        bucket.completed++;
        bucket.items.push({
          title,
          dateKey:completionKey,
          statusKey:'completed',
          statusLabel:'Completed',
          isRecurring
        });
      }
    }else if(task.status==='stopped'){
      if(isTaskDateKey(task.dueDate)){
        const bucket=ensureBucket(task.dueDate.slice(0,7));
        bucket.stopped++;
        bucket.items.push({
          title,
          dateKey:task.dueDate,
          statusKey:'stopped',
          statusLabel:'Stopped',
          isRecurring
        });
      }
    }
  }

  return [...buckets.values()]
    .sort((a,b)=>b.key.localeCompare(a.key))
    .map(bucket=>{
      bucket.items.sort((a,b)=>a.dateKey.localeCompare(b.dateKey) || a.title.localeCompare(b.title));
      let relation='';
      if(bucket.key===currentMonthKey) relation='This month';
      else if(bucket.key===previousMonthKey) relation='Last month';
      else if(bucket.key>currentMonthKey) relation='Upcoming';
      return {...bucket,relation};
    });
}

function renderStatsTasks(view,tasks,today=todayDate()){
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
  view.appendChild(el('p',{class:'stats-task-metric-note'},
    'Counts are task records, not individual occurrences. Pending includes active tasks, even when overdue. Completed occurrences counts recorded completions across tasks, so a recurring task can contribute more than one. Stopped tasks are counted separately, not as pending.'
  ));
  if(!records.length){
    view.appendChild(el('div',{class:'stats-empty'},
      'Add tasks in the To-Do tab to see your task counts here.'));
    return;
  }

  const buckets=buildMonthlyTaskBuckets(records,today);
  const section=el('section',{class:'task-monthly-section','aria-label':'Month-by-month task breakdown'});
  const scroller=el('div',{
    class:'task-month-scroller',
    role:'region',
    'aria-label':'Monthly task cards',
    tabindex:'0'
  });
  const scrollByMonth=direction=>{
    if(typeof scroller.scrollBy!=='function') return;
    const step=Math.max(260,Math.round((scroller.clientWidth||320)*0.85));
    scroller.scrollBy({left:direction*step,behavior:'smooth'});
  };
  const header=el('div',{class:'task-monthly-header'},
    el('div',{class:'task-monthly-heading'},
      el('strong',{},'Month by month'),
      el('span',{},'Scroll through each month to review task totals and status')),
    el('div',{class:'task-monthly-nav'},
      el('button',{type:'button',class:'heatmap-nav','aria-label':'Scroll to newer month'},icon('chevron-left')),
      el('button',{type:'button',class:'heatmap-nav','aria-label':'Scroll to earlier month'},icon('chevron-right'))
    )
  );
  const navButtons=header.children[1].children;
  navButtons[0].onclick=()=>scrollByMonth(-1);
  navButtons[1].onclick=()=>scrollByMonth(1);
  section.appendChild(header);

  for(const bucket of buckets){
    const year=Number(bucket.key.slice(0,4));
    const monthIndex=Number(bucket.key.slice(5,7))-1;
    const monthLabel=formatDate(new Date(year,monthIndex,1),{month:'long',year:'numeric'});
    const total=bucket.items.length;
    const card=el('article',{
      class:'task-month-card'+(bucket.relation==='This month'?' is-current':''),
      'data-task-month':bucket.key,
      'aria-label':monthLabel+(bucket.relation?' ('+bucket.relation+')':'')+': '+total+(total===1?' task':' tasks')
    });
    const cardHead=el('div',{class:'task-month-card-head'},
      el('div',{class:'task-month-card-title'},
        el('strong',{},monthLabel),
        bucket.relation?el('span',{class:'task-month-relation'},bucket.relation):null),
      el('span',{class:'task-month-total'},total+(total===1?' task':' tasks'))
    );
    card.appendChild(cardHead);

    if(total>0){
      const bar=el('div',{
        class:'task-month-bar',
        role:'img',
        'aria-label':bucket.completed+' completed, '+bucket.pending+' pending, '+bucket.overdue+' overdue, '+bucket.stopped+' stopped'
      });
      const addSeg=(count,key)=>{
        if(count<=0) return;
        const segment=el('span',{class:'task-month-seg is-'+key});
        setPercentageStyle(segment,'width',(count/total)*100);
        bar.appendChild(segment);
      };
      addSeg(bucket.completed,'completed');
      addSeg(bucket.pending,'pending');
      addSeg(bucket.overdue,'overdue');
      addSeg(bucket.stopped,'stopped');
      card.appendChild(bar);

      const summary=el('div',{class:'task-month-summary'});
      summary.appendChild(el('span',{class:'task-month-stat is-completed'},'Completed '+bucket.completed));
      if(bucket.pending>0 || bucket.overdue===0){
        summary.appendChild(el('span',{class:'task-month-stat is-pending'},'Pending '+bucket.pending));
      }
      if(bucket.overdue>0){
        summary.appendChild(el('span',{class:'task-month-stat is-overdue'},'Overdue '+bucket.overdue));
      }
      if(bucket.stopped>0){
        summary.appendChild(el('span',{class:'task-month-stat is-stopped'},'Stopped '+bucket.stopped));
      }
      card.appendChild(summary);

      const list=el('div',{class:'task-month-list'});
      for(const item of bucket.items){
        const itemDate=new Date(item.dateKey+'T00:00:00');
        const dateLabel=formatDate(itemDate,{month:'short',day:'numeric'});
        list.appendChild(el('div',{class:'task-month-item'},
          el('div',{class:'task-month-item-main'},
            el('span',{class:'task-month-item-title'},item.title),
            el('span',{class:'task-month-item-meta'},
              dateLabel+(item.isRecurring?' · Recurring':''))),
          el('span',{class:'task-month-item-status is-'+item.statusKey},item.statusLabel)
        ));
      }
      card.appendChild(list);
    }else{
      card.appendChild(el('p',{class:'task-month-empty'},'No tasks recorded for this month.'));
    }
    scroller.appendChild(card);
  }
  section.appendChild(scroller);
  view.appendChild(section);

  view.appendChild(el('p',{class:'stats-task-footnote'},
    'Counts show saved task records, active pending tasks and completed occurrences. Recurring tasks can have both a pending next occurrence and earlier completions.'));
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
  else if (viewState.statsTab === 'tasks') renderStatsTasks(panel,state.todos,today);
  else if (viewState.statsTab === 'trends') renderStatsTrends(panel,active,today);
  else renderStatsOverview(panel,active,today);
  view.appendChild(panel);
}

    renderStats(view);
    return true;
  }



function clearNode(node){
  if(!node) return;
  if(typeof node.replaceChildren==='function'){
    node.replaceChildren();
  }else if(Array.isArray(node.children)){
    node.children.length=0;
  }
}

const SVG_ALLOWED_ATTRIBUTES=Object.freeze({
  svg:Object.freeze(['class','viewBox','role','aria-label','tabindex','focusable','title']),
  path:Object.freeze(['class','d','fill','stroke-width','stroke-linecap','stroke-dasharray']),
  line:Object.freeze(['class','x1','y1','x2','y2','stroke-width','stroke-dasharray']),
  rect:Object.freeze(['class','x','y','width','height','rx','data-label','data-rate','tabindex','focusable','aria-label','title']),
  polyline:Object.freeze(['class','fill','stroke-width','stroke-linejoin','stroke-linecap','points'])
});

export function makeSvgNode(context,tag,attrs={},...kids){
  const allowed=Object.prototype.hasOwnProperty.call(SVG_ALLOWED_ATTRIBUTES,tag)
    ? SVG_ALLOWED_ATTRIBUTES[tag]
    : null;
  if(!allowed) throw new TypeError('Unsupported SVG element');
  if(!attrs || typeof attrs!=='object' || Array.isArray(attrs)){
    throw new TypeError('SVG attributes must be an object');
  }
  const safeAttrs={};
  for(const [key,value] of Object.entries(attrs)){
    const normalized=key.toLowerCase();
    if(normalized.startsWith('on') || normalized==='href' || normalized==='xlink:href') continue;
    if(!allowed.includes(key) || value===false || value==null) continue;
    safeAttrs[key]=String(value);
  }
  const doc=context && context.document;
  let node;
  if(doc && typeof doc.createElementNS==='function'){
    node=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(safeAttrs)) node.setAttribute(key,value);
    for(const kid of kids){
      if(kid!=null) node.appendChild(kid);
    }
    return node;
  }
  if(!context || typeof context.el!=='function'){
    throw new TypeError('SVG rendering requires a document or element factory');
  }
  return context.el(tag,safeAttrs,...kids);
}

function setSelectOptions(el,select,options,selectedValue){
  clearNode(select);
  for(const opt of options){
    const attrs={value:String(opt.value)};
    if(String(opt.value)===String(selectedValue)) attrs.selected='selected';
    select.appendChild(el('option',attrs,opt.label));
  }
  select.value=String(selectedValue);
}

export function classifySreEntry(metrics){
  if(metrics.direction==='break'){
    if(metrics.occurrences7d>0){
      return {
        statusKey:'breached',
        statusLabel:metrics.occurrences7d===1?'1 occurrence':metrics.occurrences7d+' occurrences',
        atRisk:true
      };
    }
    return {statusKey:'healthy',statusLabel:'Lapse-free',atRisk:false};
  }
  if(metrics.direction==='reduce'){
    const usage=metrics.usage;
    if(!usage || !usage.limit){
      return {statusKey:'unrated',statusLabel:'No limit',atRisk:false};
    }
    if(!metrics.adherent){
      return {statusKey:'breached',statusLabel:'Over limit',atRisk:true};
    }
    if(usage.percent>=80){
      return {statusKey:'warning',statusLabel:'Near limit',atRisk:true};
    }
    return {statusKey:'healthy',statusLabel:'Within limit',atRisk:false};
  }
  if(metrics.attainment===null || !metrics.eligible){
    return {statusKey:'unrated',statusLabel:'Unrated',atRisk:false};
  }
  const budgetExceeded=Number.isFinite(metrics.missed) &&
    Number.isFinite(metrics.allowedFailures) &&
    metrics.missed>metrics.allowedFailures;
  if(budgetExceeded || metrics.attainment<metrics.sloTarget){
    return {statusKey:'breached',statusLabel:'Off track',atRisk:true};
  }
  if(metrics.allowedFailures>0 && metrics.errorBudgetRemaining===0){
    return {statusKey:'warning',statusLabel:'Leeway used',atRisk:true};
  }
  if(metrics.allowedFailures>0 && metrics.errorBudgetUsedPercent>=50){
    return {statusKey:'warning',statusLabel:'Low leeway',atRisk:true};
  }
  return {statusKey:'healthy',statusLabel:'On target',atRisk:false};
}

function evaluateDayStateForHabit(habit,date,dateKey,eventsByDate,context){
  const rest=context.isRestDay(habit,date);
  const scheduled=context.isScheduledOn(habit,date);
  const direction=habit.goalDirection || 'build';
  if(rest){
    return {state:'muted',detail:'Rest day',scheduled:false,met:false};
  }
  if(direction==='break'){
    const dayEvents=eventsByDate ? (eventsByDate.get(dateKey) || []) : [];
    const occurrences=dayEvents.filter(event=>event.kind==='occurrence').length;
    if(occurrences>0){
      return {
        state:'down',
        detail:occurrences===1?'1 occurrence':occurrences+' occurrences',
        scheduled:true,
        met:false
      };
    }
    if(scheduled){
      return {state:'up',detail:'Clean day',scheduled:true,met:true};
    }
    return {state:'muted',detail:'Not scheduled',scheduled:false,met:false};
  }
  if(direction==='reduce'){
    const dayEvents=eventsByDate ? (eventsByDate.get(dateKey) || []) : [];
    const measurements=dayEvents.filter(event=>event.kind==='measurement');
    if(measurements.length>0){
      const rawTotal=measurements.reduce((sum,event)=>sum+(
        event.durationSeconds!==null && event.durationSeconds!==undefined
          ? event.durationSeconds
          : (event.value||0)
      ),0);
      const dayTotal=habit.trackingType==='timer' ? rawTotal/60 : rawTotal;
      const dailyOver=habit.limitPeriod==='daily' &&
        Number.isFinite(habit.limitValue) && habit.limitValue>0 &&
        dayTotal>habit.limitValue;
      const unit=habit.trackingType==='timer' ? 'min' : (habit.unit || 'units');
      return {
        state:dailyOver?'down':'measured',
        detail:dayTotal+' '+unit+' logged'+(dailyOver?' (over limit)':''),
        scheduled:true,
        met:!dailyOver
      };
    }
    if(scheduled){
      return {state:'up',detail:'Zero logged',scheduled:true,met:true};
    }
    return {state:'muted',detail:'Not scheduled',scheduled:false,met:false};
  }
  if(direction==='build' &&
      ['weekly','biweekly','triweekly','custom_week','fortnightly'].includes(habit.type)){
    const done=context.isCompletedOnDate(habit,date);
    return done
      ? {state:'up',detail:'Completion logged',scheduled:false,met:true}
      : {state:'muted',detail:'No daily requirement',scheduled:false,met:false};
  }
  if(scheduled){
    const done=context.isCompletedOnDate(habit,date);
    return {
      state:done?'up':'down',
      detail:done?'Completed':'Missed',
      scheduled:true,
      met:done
    };
  }
  return {state:'muted',detail:'Not scheduled',scheduled:false,met:false};
}

async function buildGoalEventLookup(habits,context){
  const byHabit=new Map();
  const rawByHabit=new Map();
  const scopedHabits=habits.filter(h=>(h.goalDirection||'build')!=='build' && h.id);
  const load=typeof context.getGoalEventsForHabitAsync==='function'
    ? context.getGoalEventsForHabitAsync
    : context.getGoalEventsForHabit;
  if(typeof load!=='function') return {byHabit,rawByHabit};
  const results=await Promise.all(scopedHabits.map(async habit=>({
    id:habit.id,
    events:await load(habit.id)
  })));
  for(const result of results){
    const rawEvents=Array.isArray(result.events)?result.events:[];
    rawByHabit.set(result.id,rawEvents);
    const eventsByDate=new Map();
    for(const event of rawEvents){
      if(!event || !event.date) continue;
      const list=eventsByDate.get(event.date) || [];
      list.push(event);
      eventsByDate.set(event.date,list);
    }
    byHabit.set(result.id,eventsByDate);
  }
  return {byHabit,rawByHabit};
}

function buildSreUptimeStrip(habit,today,windowDays,eventsByDate,context){
  if(typeof context.isScheduledOn!=='function' ||
      typeof context.isRestDay!=='function' ||
      typeof context.isCompletedOnDate!=='function' ||
      typeof context.formatLocalDate!=='function'){
    return null;
  }
  const el=context.el;
  const formatDay=typeof context.formatDate==='function'
    ? date=>context.formatDate(date,{month:'short',day:'numeric'})
    : date=>context.formatLocalDate(date);
  const bucketSize=windowDays>30 ? 3 : 1;
  const barCount=Math.ceil(windowDays/bucketSize);
  const strip=el('div',{
    class:'sre-uptime-strip',
    role:'group',
    'aria-label':habit.name+' last '+windowDays+' complete days activity'
  });
  setGridColumnCount(strip,barCount);

  for(let bucket=0;bucket<barCount;bucket++){
    const startOffset=windowDays - bucket*bucketSize;
    const endOffset=Math.max(1,startOffset - bucketSize + 1);
    if(bucketSize===1){
      const date=new Date(today.getFullYear(),today.getMonth(),today.getDate()-startOffset);
      const dateKey=context.formatLocalDate(date);
      const dateLabel=formatDay(date);
      const evalDay=evaluateDayStateForHabit(habit,date,dateKey,eventsByDate,context);
      strip.appendChild(el('span',{
        class:'sre-uptime-bar is-'+evalDay.state,
        role:typeof context.openCalendar==='function'?'button':'img',
        tabindex:typeof context.openCalendar==='function'?'0':undefined,
        title:dateLabel+': '+evalDay.detail,
        'aria-label':dateLabel+': '+evalDay.detail,
        'data-state':evalDay.state
      }));
    }else{
      let scheduledDays=0;
      let metDays=0;
      let downDays=0;
      let measuredDays=0;
      for(let off=startOffset;off>=endOffset;off--){
        const date=new Date(today.getFullYear(),today.getMonth(),today.getDate()-off);
        const dateKey=context.formatLocalDate(date);
        const evalDay=evaluateDayStateForHabit(habit,date,dateKey,eventsByDate,context);
        if(evalDay.scheduled){
          scheduledDays++;
          if(evalDay.met) metDays++;
        }
        if(evalDay.state==='down') downDays++;
        if(evalDay.state==='measured') measuredDays++;
      }
      const rangeStart=formatDay(new Date(today.getFullYear(),today.getMonth(),today.getDate()-startOffset));
      const rangeEnd=formatDay(new Date(today.getFullYear(),today.getMonth(),today.getDate()-endOffset));
      let state='muted';
      let detail='Not scheduled';
      if(scheduledDays>0){
        if(downDays>0 && metDays===0) state='down';
        else if(downDays>0) state='partial';
        else if(measuredDays>0) state='measured';
        else state='up';
        detail=metDays+' of '+scheduledDays+' met';
      }
      strip.appendChild(el('span',{
        class:'sre-uptime-bar is-'+state,
        role:'img',
        title:rangeStart+' – '+rangeEnd+': '+detail,
        'aria-label':rangeStart+' – '+rangeEnd+': '+detail,
        'data-state':state
      }));
    }
  }
  if(typeof context.openCalendar==='function' && habit.id){
    strip.onclick=()=>context.openCalendar(habit.id);
    strip.onkeydown=event=>{
      if(event && (event.key==='Enter'||event.key===' ')){
        event.preventDefault();context.openCalendar(habit.id);
      }
    };
  }
  return strip;
}

function buildDailyAttainmentSeries(entries,today,windowDays,goalLookup,context){
  if(typeof context.isScheduledOn!=='function' ||
      typeof context.isRestDay!=='function' ||
      typeof context.isCompletedOnDate!=='function' ||
      typeof context.formatLocalDate!=='function'){
    return null;
  }
  const formatDay=typeof context.formatDate==='function'
    ? date=>context.formatDate(date,{month:'short',day:'numeric'})
    : date=>context.formatLocalDate(date);
  const bucketSize=windowDays>30 ? 6 : 1;
  const bucketCount=Math.ceil(windowDays/bucketSize);
  const points=[];
  for(let b=0;b<bucketCount;b++){
    const startOffset=windowDays - b*bucketSize;
    const endOffset=Math.max(1,startOffset - bucketSize + 1);
    let scheduledTotal=0;
    let metTotal=0;
    let restDaysExcluded=0;
    for(let off=startOffset;off>=endOffset;off--){
      const date=new Date(today.getFullYear(),today.getMonth(),today.getDate()-off);
      const dateKey=context.formatLocalDate(date);
      for(const entry of entries){
        const eventsByDate=entry.habit && entry.habit.id ? goalLookup.get(entry.habit.id) : null;
        if(context.isScheduledOn(entry.habit,date) && context.isRestDay(entry.habit,date)) restDaysExcluded++;
        const evalDay=evaluateDayStateForHabit(entry.habit,date,dateKey,eventsByDate,context);
        if(evalDay.scheduled){
          scheduledTotal++;
          if(evalDay.met) metTotal++;
        }
      }
    }
    const startDate=new Date(today.getFullYear(),today.getMonth(),today.getDate()-startOffset);
    const endDate=new Date(today.getFullYear(),today.getMonth(),today.getDate()-endOffset);
    const label=bucketSize===1
      ? formatDay(startDate)
      : formatDay(startDate)+'–'+formatDay(endDate);
    points.push({
      label,
      shortLabel:formatDay(startDate),
      date:context.formatLocalDate(startDate),
      endDate:context.formatLocalDate(endDate),
      scheduled:scheduledTotal,
      met:metTotal,
      restDaysExcluded,
      rate:scheduledTotal>0 ? Math.round(metTotal/scheduledTotal*100) : null
    });
  }
  return points;
}

function buildGrafanaGaugePanel(el,context,avgAttainment,targetPct,overallState,windowDays){
  const panel=el('article',{class:'grafana-panel grafana-gauge-panel'});
  panel.appendChild(el('div',{class:'grafana-panel-head'},
    el('span',{class:'grafana-panel-title'},'Goal progress'),
    el('span',{class:'grafana-panel-meta'},windowDays+'d mean')
  ));

  const pct=avgAttainment===null ? 0 : Math.max(0,Math.min(100,avgAttainment));
  const arcRadius=66;
  const arcLen=Math.PI*arcRadius;
  const filledLen=(pct/100)*arcLen;
  const targetAngle=Math.PI*(1 - (Math.max(50,Math.min(100,targetPct))/100));
  const cx=90, cy=86;
  const tx1=cx + (arcRadius-8)*Math.cos(targetAngle);
  const ty1=cy - (arcRadius-8)*Math.sin(targetAngle);
  const tx2=cx + (arcRadius+8)*Math.cos(targetAngle);
  const ty2=cy - (arcRadius+8)*Math.sin(targetAngle);
  const toneClass=avgAttainment===null
    ? 'is-unrated'
    : (avgAttainment>=targetPct ? 'is-healthy' : (avgAttainment>=targetPct-15 ? 'is-warning' : 'is-breached'));

  const svg=makeSvgNode(context,'svg',{
    class:'grafana-gauge-svg',tabindex:'0',focusable:'true',
    viewBox:'0 0 180 104',
    role:'img',
    'aria-label':avgAttainment===null
      ? 'No rated habit progress in this period'
      : 'Average habit completion '+avgAttainment+' percent against '+targetPct+' percent target',
    title:'Average habit completion '+(avgAttainment===null?'not rated':avgAttainment+'%')+' against '+targetPct+'% target. Forgiven opportunities in the last 30 days: '+(context.forgivenessSummary?.last30Days?.tolerated ?? 'not available')+'. Rest days excluded in the last 30 days: '+(context.forgivenessSummary?.last30Days?.restDays ?? 'not available')+'.'
  },
    makeSvgNode(context,'path',{
      class:'grafana-gauge-track',
      d:'M 24 86 A 66 66 0 0 1 156 86',
      fill:'none',
      'stroke-width':'12',
      'stroke-linecap':'round'
    }),
    makeSvgNode(context,'path',{
      class:'grafana-gauge-arc '+toneClass,
      d:'M 24 86 A 66 66 0 0 1 156 86',
      fill:'none',
      'stroke-width':'12',
      'stroke-linecap':'round',
      'stroke-dasharray':filledLen.toFixed(1)+' '+arcLen.toFixed(1)
    }),
    makeSvgNode(context,'line',{
      class:'grafana-gauge-threshold',
      x1:tx1.toFixed(1),
      y1:ty1.toFixed(1),
      x2:tx2.toFixed(1),
      y2:ty2.toFixed(1),
      'stroke-width':'2'
    })
  );

  const readout=el('div',{class:'grafana-gauge-readout'},
    el('strong',{class:'grafana-gauge-value '+toneClass},avgAttainment===null ? '—' : avgAttainment+'%'),
    el('span',{class:'grafana-gauge-status '+toneClass},overallState.label+' · target '+targetPct+'%')
  );
  const wrap=el('div',{class:'grafana-gauge-wrap'},svg,readout);
  panel.appendChild(wrap);
  return panel;
}

function buildGrafanaTrendPanel(el,context,series,targetPct,windowDays){
  const panel=el('article',{class:'grafana-panel grafana-trend-panel'});
  const evaluated=series.filter(p=>p.rate!==null);
  const headRight=evaluated.length
    ? 'Target '+targetPct+'% · '+evaluated.length+(windowDays>30?' intervals':' days')+' · daily schedules'
    : 'No daily-schedule opportunities';
  panel.appendChild(el('div',{class:'grafana-panel-head'},
    el('span',{class:'grafana-panel-title'},'Daily habit completion vs target'),
    el('span',{class:'grafana-panel-meta'},headRight)
  ));

  const describePoint=point=>point.rate===null
    ? point.label+': no scheduled opportunities'
    : point.label+': '+point.rate+'% ('+point.met+'/'+point.scheduled+
      ' opportunities) · '+(point.rate>=targetPct?'at or above':'below')+' the '+targetPct+'% target';
  const readout=el('div',{
    class:'grafana-trend-readout',
    'aria-live':'polite'
  },evaluated.length
    ? 'Latest: '+describePoint(evaluated[evaluated.length-1])
    : 'No scheduled data in selected window');

  const chartW=560;
  const chartH=108;
  const padL=6, padR=6, padT=10, padB=10;
  const plotW=chartW - padL - padR;
  const plotH=chartH - padT - padB;
  const count=Math.max(1,series.length);
  const step=plotW / count;
  const barW=Math.max(3,Math.min(24,step*0.64));
  const targetY=padT + plotH * (1 - Math.max(50,Math.min(100,targetPct))/100);

  const svg=makeSvgNode(context,'svg',{
    class:'grafana-trend-svg',
    viewBox:'0 0 '+chartW+' '+chartH,
    role:'img',
    'aria-label':'Daily-schedule attainment over '+windowDays+' days against '+targetPct+' percent target'
  });

  // Reference horizontal grid lines (50% and 100%) + dashed target threshold.
  svg.appendChild(makeSvgNode(context,'line',{
    class:'grafana-chart-grid',
    x1:String(padL),y1:String(padT+plotH),x2:String(chartW-padR),y2:String(padT+plotH),'stroke-width':'1'
  }));
  svg.appendChild(makeSvgNode(context,'line',{
    class:'grafana-chart-grid',
    x1:String(padL),y1:String(padT+plotH*0.5),x2:String(chartW-padR),y2:String(padT+plotH*0.5),'stroke-width':'1'
  }));

  const polyPoints=[];
  series.forEach((point,idx)=>{
    const cx=padL + idx*step + step/2;
    const x=cx - barW/2;
    if(point.rate===null){
      svg.appendChild(makeSvgNode(context,'rect',{
        class:'grafana-chart-bar is-muted',
        x:x.toFixed(1),
        y:String(padT+plotH-4),
        width:barW.toFixed(1),
        height:'4',
        rx:'2'
      }));
      return;
    }
    const h=Math.max(4, (point.rate/100)*plotH);
    const y=padT + plotH - h;
    const tone=point.rate>=targetPct ? 'is-healthy' : (point.rate>=targetPct-15 ? 'is-warning' : 'is-breached');
    svg.appendChild(makeSvgNode(context,'rect',{
      class:'grafana-chart-bar '+tone,
      tabindex:'0',focusable:'true',
      'aria-label':point.label+': '+point.met+' completed of '+point.scheduled+' eligible opportunities',
      x:x.toFixed(1),
      y:y.toFixed(1),
      width:barW.toFixed(1),
      height:h.toFixed(1),
      rx:'2',
      'data-label':point.label,
      'data-rate':String(point.rate),
      title:point.date+(point.endDate!==point.date?' – '+point.endDate:'')+': '+point.met+' completed / '+point.scheduled+' eligible opportunities; '+point.restDaysExcluded+' rest-day exclusions in this interval; '+(context.forgivenessSummary?.last30Days?.tolerated ?? 'not available')+' forgiven opportunities in the last 30 days.'
    }));
    polyPoints.push(cx.toFixed(1)+','+y.toFixed(1));
  });

  if(polyPoints.length>1){
    svg.appendChild(makeSvgNode(context,'polyline',{
      class:'grafana-chart-line',
      fill:'none',
      'stroke-width':'2',
      'stroke-linejoin':'round',
      'stroke-linecap':'round',
      points:polyPoints.join(' ')
    }));
  }

  svg.appendChild(makeSvgNode(context,'line',{
    class:'grafana-chart-target',
    x1:String(padL),
    y1:targetY.toFixed(1),
    x2:String(chartW-padR),
    y2:targetY.toFixed(1),
    'stroke-width':'1.5',
    'stroke-dasharray':'4 3'
  }));

  panel.appendChild(svg);

  // Selectable interval chips make the trend explorable on touch and keyboard.
  const initialIndex=series.reduce((last,point,index)=>point.rate!==null?index:last,-1);
  let selectedIndex=initialIndex>=0?initialIndex:Math.max(0,series.length-1);
  const axis=el('div',{
    class:'grafana-trend-axis',
    role:'group',
    'aria-label':'Select a trend interval'
  });
  const intervalButtons=[];
  const updateReadout=point=>{
    readout.textContent=describePoint(point);
  };
  series.forEach((point,index)=>{
    const button=el('button',{
      type:'button',
      class:'grafana-trend-point'+(index===selectedIndex?' is-selected':''),
      'aria-pressed':index===selectedIndex?'true':'false',
      'aria-label':point.label+': '+(point.rate===null?'no scheduled opportunities':point.rate+' percent, '+point.met+' of '+point.scheduled+' opportunities')
    },point.shortLabel);
    button.onclick=()=>{
      selectedIndex=index;
      updateReadout(point);
      intervalButtons.forEach((item,itemIndex)=>{
        item.setAttribute('class','grafana-trend-point'+(itemIndex===selectedIndex?' is-selected':''));
        item.setAttribute('aria-pressed',itemIndex===selectedIndex?'true':'false');
      });
    };
    intervalButtons.push(button);
    axis.appendChild(button);
  });
  panel.appendChild(el('p',{class:'grafana-trend-help'},
    'Select an interval below to see its exact completion count and how it compares with the target.'));
  panel.appendChild(axis);
  panel.appendChild(readout);
  return panel;
}

function renderSreConsistencyTrend(el,habit,trend){
  const card=el('section',{
    class:'sre-consistency-card',
    'aria-label':habit.name+' weekly consistency trend'
  });
  const heading=el('div',{class:'sre-consistency-heading'},
    el('strong',{},'Weekly consistency'));

  if(trend.status==='paused'){
    card.appendChild(heading);
    card.appendChild(el('p',{class:'sre-consistency-empty'},
      'Paused · resume this habit to collect new trend data.'));
    return card;
  }

  if(trend.status!=='ready'){
    card.appendChild(heading);
    const sampled=Number.isFinite(trend.sampledWeeks)?trend.sampledWeeks:0;
    const message=sampled===0
      ? 'No completed weeks with eligible opportunities yet.'
      : 'Need 3 completed weeks with eligible opportunities · '+sampled+'/3 so far.';
    card.appendChild(el('p',{class:'sre-consistency-empty'},message));
    return card;
  }

  heading.appendChild(el('span',{class:'sre-consistency-overall'},
    trend.overallAttainment===null?'—':trend.overallAttainment+'% overall'));
  card.appendChild(heading);

  const weekLabels=trend.weeks.map(week=>week.attainment===null
    ? week.startKey+': no eligible opportunities'
    : week.startKey+': '+week.attainment+'%, '+week.completed+'/'+week.eligible+' opportunities');
  const bars=el('div',{
    class:'sre-consistency-bars',
    role:'img',
    'aria-label':'Weekly consistency for the last '+trend.windowWeeks+' completed weeks. '+weekLabels.join('; ')
  });
  for(const week of trend.weeks){
    const item=el('span',{
      class:'sre-consistency-week'+(week.attainment===null?' is-empty':''),
      'aria-hidden':'true'
    });
    const track=el('span',{class:'sre-consistency-track'});
    if(week.attainment!==null){
      const tone=week.attainment>=80?'healthy':week.attainment>=50?'warning':'breached';
      const fill=el('span',{class:'sre-consistency-fill is-'+tone});
      setPercentageStyle(fill,'width',week.attainment);
      track.appendChild(fill);
    }
    item.appendChild(track);
    bars.appendChild(item);
  }
  card.appendChild(bars);

  let trendLabel='Building baseline';
  if(trend.trend==='improving') trendLabel='Improving · +'+trend.changePoints+' pp';
  else if(trend.trend==='declining') trendLabel='Declining · '+trend.changePoints+' pp';
  else if(trend.trend==='steady') trendLabel='Steady · '+(trend.changePoints>0?'+':'')+trend.changePoints+' pp';
  card.appendChild(el('div',{class:'sre-consistency-summary'},
    trendLabel+' · '+trend.sampledWeeks+'/'+trend.windowWeeks+' sampled weeks · '+
    trend.totalCompleted+'/'+trend.totalEligible+' opportunities'));
  card.appendChild(el('p',{class:'sre-consistency-footnote'},trend.scheduleNote));
  return card;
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
  const {el,getSreReliabilityMetrics,computeStreaks,openCalendar,getHabitConsistencyTrend}=context;
  const buildHabitsForForgiveness=habits.filter(h=>(h.goalDirection||'build')==='build');
  const forgivenessSummary=typeof context.computeForgivingSummary==='function'
    ? context.computeForgivingSummary(buildHabitsForForgiveness,today) : null;
  const chartContext={...context,forgivenessSummary};
  const categoryOf=typeof context.sanitizeCategory==='function'
    ? habit=>context.sanitizeCategory(habit.category)
    : habit=>(habit && habit.category ? String(habit.category) : 'Personal');

  const filters=(context.viewState && context.viewState.sreFilters)
    ? { ...context.viewState.sreFilters }
    : { windowDays:7, direction:'all', category:'all', status:'all', habitId:'all' };

  const syncFilters=()=>{
    if(context.viewState && typeof context.viewState==='object'){
      context.viewState.sreFilters={ ...filters };
    }
  };

  const section=el('section',{
    class:'stats-welcome-card sre-dashboard grafana-dashboard',
    'aria-label':'Personal reliability overview'
  });

  const header=el('div',{class:'sre-dashboard-header'});
  header.appendChild(el('div',{class:'sre-dashboard-heading'},
    el('strong',{class:'sre-dashboard-title'},'Habit progress overview'),
    el('p',{class:'sre-dashboard-subtitle'},'See how your habits are going. Streaks are tracked separately.')));
  const metricGuide=el('details',{class:'stats-metric-help grafana-metric-guide'},
    el('summary',{},'Technical definitions'),
    el('div',{class:'grafana-metric-guide-content'},
      el('p',{},el('strong',{},'SLO attainment: '),
        'The share of eligible scheduled opportunities completed, compared with the habit’s objective.'),
      el('p',{},el('strong',{},'Error budget: '),
        'The missed opportunities allowed by the objective in the selected time window. Remaining budget is the allowance minus misses.'),
      el('p',{},el('strong',{},'Burn rate: '),
        'Misses divided by the allowed misses. 1× uses the full allowance; above 1× means the allowance has been exceeded.'),
      el('p',{},'These reliability measures apply to Build habits. Break and Reduce habits use their own goal-specific measures.')
    ));
  const scopeMeta=el('span',{class:'grafana-scope-meta'});
  header.appendChild(scopeMeta);
  section.appendChild(header);
  section.appendChild(metricGuide);

  // Multilayered Grafana template-variable bar
  const varBar=el('div',{
    class:'grafana-var-bar',
    role:'group',
    'aria-label':'Dashboard variables'
  });
  const makeVarChip=(id,label,selectAttrs={})=>{
    const select=el('select',{id,class:'grafana-var-select',...selectAttrs});
    const chip=el('div',{class:'grafana-var-chip'},
      el('label',{class:'grafana-var-label',for:id},label),
      select
    );
    varBar.appendChild(chip);
    return select;
  };

  const windowSelect=makeVarChip('sre-var-window','Window',{'aria-label':'Time window'});
  setSelectOptions(el,windowSelect,[
    {value:'7',label:'Last 7d'},
    {value:'14',label:'Last 14d'},
    {value:'30',label:'Last 30d'},
    {value:'90',label:'Last 90d'}
  ],String(filters.windowDays));

  const directionSelect=makeVarChip('sre-var-direction','Type',{'aria-label':'Habit type'});
  const categorySelect=makeVarChip('sre-var-category','Category',{'aria-label':'Habit category'});
  const statusSelect=makeVarChip('sre-var-status','Goal status',{'aria-label':'Goal status'});
  const serviceSelect=makeVarChip('sre-var-service','Habit',{'aria-label':'Specific habit'});

  const resetBtn=el('button',{
    type:'button',
    id:'sre-var-reset',
    class:'grafana-var-reset',
    'aria-label':'Reset dashboard filters'
  },'Reset');
  varBar.appendChild(resetBtn);
  const filterDisclosure=el('details',{class:'stats-metric-help grafana-filter-disclosure'},el('summary',{},'Filters'));
  filterDisclosure.appendChild(varBar);
  section.appendChild(filterDisclosure);

  const dashboardBody=el('div',{class:'grafana-dashboard-body'});
  section.appendChild(dashboardBody);

  const goalLookupPromise=buildGoalEventLookup(habits,context);
  let dashboardRenderGeneration=0;

  async function renderDashboardBody(){
    const generation=++dashboardRenderGeneration;
    const windowDays=filters.windowDays;
    clearNode(dashboardBody);
    dashboardBody.appendChild(el('p',{class:'grafana-dashboard-loading','role':'status'},'Loading habit history…'));
    try{
      const {byHabit:goalLookup,rawByHabit:rawGoalEventsLookup}=await goalLookupPromise;
      const metricsByHabit=await Promise.all(habits.map(async habit=>{
        const rawEvents=rawGoalEventsLookup.get(habit.id) || [];
        const metrics=typeof context.getSreReliabilityMetricsAsync==='function'
          ? await context.getSreReliabilityMetricsAsync(habit,today,{windowDays,events:rawEvents})
          : getSreReliabilityMetrics(habit,today,{windowDays});
        return [habit.id,metrics];
      }));
      if(generation!==dashboardRenderGeneration) return;
      const metricsLookup=new Map(metricsByHabit);
      const allEntries=habits.map(habit=>{
      const metrics=metricsLookup.get(habit.id);
      const direction=metrics.direction || habit.goalDirection || 'build';
      const streak=direction==='build' ? computeStreaks(habit,today) : null;
      const status=classifySreEntry(metrics);
      const category=categoryOf(habit);
      return {habit,direction,category,metrics,streak,...status};
    });

    // Layer 2: Direction options
    const dirCounts={
      build:allEntries.filter(e=>e.direction==='build').length,
      break:allEntries.filter(e=>e.direction==='break').length,
      reduce:allEntries.filter(e=>e.direction==='reduce').length
    };
    const dirOptions=[{value:'all',label:'All ('+allEntries.length+')'}];
    if(dirCounts.build) dirOptions.push({value:'build',label:'Build ('+dirCounts.build+')'});
    if(dirCounts.break) dirOptions.push({value:'break',label:'Break ('+dirCounts.break+')'});
    if(dirCounts.reduce) dirOptions.push({value:'reduce',label:'Reduce ('+dirCounts.reduce+')'});
    if(!dirOptions.some(opt=>opt.value===filters.direction)) filters.direction='all';
    setSelectOptions(el,directionSelect,dirOptions,filters.direction);
    directionSelect.disabled=allEntries.length===0;

    // Layer 3: Cascading Category options (from selected Direction)
    const dirEntries=filters.direction==='all'
      ? allEntries
      : allEntries.filter(e=>e.direction===filters.direction);
    const catCounts=new Map();
    for(const item of dirEntries){
      catCounts.set(item.category,(catCounts.get(item.category)||0)+1);
    }
    const catOptions=[{value:'all',label:'All ('+dirEntries.length+')'}];
    for(const [cat,cnt] of [...catCounts.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
      catOptions.push({value:cat,label:cat+' ('+cnt+')'});
    }
    if(!catOptions.some(opt=>opt.value===filters.category)) filters.category='all';
    setSelectOptions(el,categorySelect,catOptions,filters.category);
    categorySelect.disabled=dirEntries.length===0;

    // Layer 4: Cascading Status options (from Direction + Category)
    const catEntries=filters.category==='all'
      ? dirEntries
      : dirEntries.filter(e=>e.category===filters.category);
    const stCounts={
      'at-risk':catEntries.filter(e=>e.atRisk).length,
      healthy:catEntries.filter(e=>e.statusKey==='healthy').length,
      warning:catEntries.filter(e=>e.statusKey==='warning').length,
      breached:catEntries.filter(e=>e.statusKey==='breached').length,
      unrated:catEntries.filter(e=>e.statusKey==='unrated').length
    };
    const stOptions=[{value:'all',label:'All ('+catEntries.length+')'}];
    if(stCounts['at-risk']) stOptions.push({value:'at-risk',label:'At risk ('+stCounts['at-risk']+')'});
    if(stCounts.healthy) stOptions.push({value:'healthy',label:'On target ('+stCounts.healthy+')'});
    if(stCounts.warning) stOptions.push({value:'warning',label:'Watch ('+stCounts.warning+')'});
    if(stCounts.breached) stOptions.push({value:'breached',label:'Off track ('+stCounts.breached+')'});
    if(stCounts.unrated) stOptions.push({value:'unrated',label:'Unrated ('+stCounts.unrated+')'});
    if(!stOptions.some(opt=>opt.value===filters.status)) filters.status='all';
    setSelectOptions(el,statusSelect,stOptions,filters.status);
    statusSelect.disabled=catEntries.length===0;

    // Layer 5: Cascading Service (SLO) options (from Direction + Category + Status)
    const statusEntries=filters.status==='all'
      ? catEntries
      : filters.status==='at-risk'
        ? catEntries.filter(e=>e.atRisk)
        : catEntries.filter(e=>e.statusKey===filters.status);
    const svcOptions=[{value:'all',label:'All ('+statusEntries.length+')'}];
    for(const item of statusEntries){
      if(item.habit && item.habit.id){
        svcOptions.push({value:item.habit.id,label:item.habit.name});
      }
    }
    if(!svcOptions.some(opt=>opt.value===filters.habitId)) filters.habitId='all';
    setSelectOptions(el,serviceSelect,svcOptions,filters.habitId);
    serviceSelect.disabled=statusEntries.length===0;

    syncFilters();

    const isDefault=filters.windowDays===7 && filters.direction==='all' &&
      filters.category==='all' && filters.status==='all' && filters.habitId==='all';
    resetBtn.hidden=isDefault;
    resetBtn.disabled=isDefault;

    const entries=filters.habitId==='all'
      ? statusEntries
      : statusEntries.filter(e=>e.habit && e.habit.id===filters.habitId);

    scopeMeta.textContent='Last '+windowDays+' days · '+entries.length+' of '+allEntries.length+' habits';

    const buildCount=entries.filter(item=>item.direction==='build').length;
    const breakCount=entries.filter(item=>item.direction==='break').length;
    const reduceCount=entries.filter(item=>item.direction==='reduce').length;
    const healthyCount=entries.filter(item=>item.statusKey==='healthy').length;
    const warningCount=entries.filter(item=>item.statusKey==='warning').length;
    const breachedCount=entries.filter(item=>item.statusKey==='breached').length;
    const unratedCount=entries.filter(item=>item.statusKey==='unrated').length;
    const evaluatedCount=healthyCount+warningCount+breachedCount;
    const meetingCount=healthyCount+warningCount;

    const buildEvaluated=entries.filter(item=>
      item.direction==='build' && item.metrics.attainment!==null && item.metrics.eligible
    );
    const totalBuildEligible=buildEvaluated.reduce(
      (sum,item)=>sum+(Number.isFinite(item.metrics.eligible)?item.metrics.eligible:0),0
    );
    const totalBuildCompleted=buildEvaluated.reduce((sum,item)=>{
      const eligible=Number.isFinite(item.metrics.eligible)?item.metrics.eligible:0;
      const completed=Number.isFinite(item.metrics.completed)
        ? item.metrics.completed
        : eligible*item.metrics.attainment/100;
      return sum+Math.max(0,Math.min(eligible,completed));
    },0);
    const avgAttainment=totalBuildEligible>0
      ? Math.round(totalBuildCompleted/totalBuildEligible*100)
      : null;
    const avgTarget=totalBuildEligible>0
      ? Math.round(buildEvaluated.reduce((sum,item)=>
        sum+(Number.isFinite(item.metrics.sloTarget)?item.metrics.sloTarget:80)*
          (Number.isFinite(item.metrics.eligible)?item.metrics.eligible:0),0
      )/totalBuildEligible)
      : 80;
    const totalRemainingBudget=buildEvaluated.reduce(
      (sum,item)=>sum+(Number.isFinite(item.metrics.errorBudgetRemaining)?item.metrics.errorBudgetRemaining:0),0
    );
    const totalAllowedBudget=buildEvaluated.reduce(
      (sum,item)=>sum+(Number.isFinite(item.metrics.allowedFailures)?item.metrics.allowedFailures:0),0
    );
    const totalMissed=buildEvaluated.reduce(
      (sum,item)=>sum+(Number.isFinite(item.metrics.missed)?item.metrics.missed:0),0
    );
    const exhaustedBudgets=buildEvaluated.filter(
      item=>item.metrics.allowedFailures>0 && item.metrics.errorBudgetRemaining===0
    ).length;

    const burnRate=buildEvaluated.length && totalAllowedBudget>0
      ? totalMissed/totalAllowedBudget
      : null;
    const burnRateTone=burnRate===null
      ? (totalMissed>0?'breached':null)
      : (burnRate>1 ? 'breached' : burnRate>=0.5 ? 'warning' : 'healthy');
    const burnRateLabel=burnRate===null
      ? (buildEvaluated.length && totalMissed>0?'Off track':'—')
      : burnRate.toFixed(1)+'×';
    const burnRateDetail=burnRate===null
      ? (!buildEvaluated.length?'Not evaluated':(totalMissed>0?totalMissed+' misses · no allowance':'No missed leeway allowance'))
      : (burnRate>1 ? 'Above missed leeway' : burnRate>=0.5 ? 'Leeway getting low' : 'Comfortable pace');

    const overallState=breachedCount>0
      ? {key:'breached',label:'At risk'}
      : warningCount>0
        ? {key:'warning',label:'Watch'}
        : evaluatedCount>0
          ? {key:'healthy',label:'Healthy'}
          : {key:'unrated',label:'Baseline'};

    clearNode(dashboardBody);

    // Row 1: Gauge + 4 KPI stat panels
    const panelRow=el('div',{class:'grafana-panel-row'});
    panelRow.appendChild(buildGrafanaGaugePanel(el,chartContext,avgAttainment,avgTarget,overallState,windowDays));

    const directionParts=[];
    if(buildCount) directionParts.push(buildCount+' build');
    if(breakCount) directionParts.push(breakCount+' break');
    if(reduceCount) directionParts.push(reduceCount+' reduce');

    const kpiGrid=el('div',{class:'sre-kpi-grid',role:'group','aria-label':'Reliability summary metrics'});
    const addKpi=(label,value,detail,tone,action,actionLabel)=>{
      const interactive=typeof action==='function';
      const card=el(interactive?'button':'div',{
        class:'sre-kpi'+(interactive?' is-interactive':''),
        ...(interactive?{
          type:'button',
          title:actionLabel || label,
          'aria-label':actionLabel || label
        }:{})
      },
        el('span',{class:'sre-kpi-label'},label),
        el('strong',{class:'sre-kpi-value'+(tone?' is-'+tone:'')},value),
        el('span',{class:'sre-kpi-detail'+(tone?' is-'+tone:'')},detail)
      );
      if(interactive) card.onclick=action;
      kpiGrid.appendChild(card);
    };
    addKpi('Active habits',String(entries.length),directionParts.join(' · ') || 'None matching',null);
    addKpi(
      'Habits on track',
      evaluatedCount ? meetingCount+' / '+evaluatedCount : '—',
      overallState.label,
      overallState.key
    );
    const showBuildBudgets=()=>{
      filters.direction='build';
      filters.category='all';
      filters.status='all';
      filters.habitId='all';
      return renderDashboardBody();
    };
    const showBuildRisks=()=>{
      filters.direction='build';
      filters.category='all';
      filters.status='at-risk';
      filters.habitId='all';
      return renderDashboardBody();
    };
    addKpi(
      'Missed leeway left',
      buildEvaluated.length ? totalRemainingBudget+' / '+totalAllowedBudget : '—',
      exhaustedBudgets>0 ? exhaustedBudgets+' fully used' : (buildEvaluated.length?'Leeway available':'Not evaluated'),
      exhaustedBudgets>0 ? 'warning' : (buildEvaluated.length?'healthy':null),
      showBuildBudgets,
      'Explore Build habit missed leeway'
    );
    addKpi(
      'Pace',
      burnRateLabel,
      burnRateDetail,
      burnRateTone,
      showBuildRisks,
      'Show Build habits that are off track'
    );
    panelRow.appendChild(kpiGrid);
    dashboardBody.appendChild(panelRow);

    // Row 2: Daily attainment SVG chart (when schedule selectors are wired)
    const series=buildDailyAttainmentSeries(entries,today,windowDays,goalLookup,context);
    if(series && entries.length>0){
      dashboardBody.appendChild(buildGrafanaTrendPanel(el,chartContext,series,avgTarget,windowDays));
    }

    // Row 3: Health distribution bar
    if(entries.length>0){
      const healthBlock=el('div',{class:'sre-health-block'});
      const bar=el('div',{
        class:'sre-health-bar',
        role:'img',
        'aria-label':healthyCount+' on target, '+warningCount+' watch, '+breachedCount+' off track, '+unratedCount+' unrated'
      });
      const total=entries.length;
      const addSegment=(count,key)=>{
        if(count<=0) return;
        const segment=el('span',{class:'sre-health-seg is-'+key});
        setPercentageStyle(segment,'width',(count/total)*100);
        bar.appendChild(segment);
      };
      addSegment(healthyCount,'healthy');
      addSegment(warningCount,'warning');
      addSegment(breachedCount,'breached');
      addSegment(unratedCount,'unrated');
      healthBlock.appendChild(bar);
      const legend=el('div',{class:'sre-health-legend'});
      const addLegend=(key,label,count)=>legend.appendChild(
        el('span',{class:'sre-health-legend-item is-'+key},label+' '+count)
      );
      addLegend('healthy','On target',healthyCount);
      addLegend('warning','Watch',warningCount);
      addLegend('breached','Off track',breachedCount);
      if(unratedCount>0) addLegend('unrated','Unrated',unratedCount);
      healthBlock.appendChild(legend);
      dashboardBody.appendChild(healthBlock);
    }

    // Row 4: Service SLO inventory list
    dashboardBody.appendChild(el('div',{class:'sre-list-header'},
      el('span',{},'Habit progress'),
      el('span',{},'Last '+windowDays+' complete days')
    ));

    const rows=el('div',{class:'stats-sre-rows'});
    const addMetric=(group,label,value,barInfo)=>{
      const cell=el('div',{class:'stats-sre-metric'},
        el('span',{class:'stats-sre-metric-label'},label),
        el('strong',{class:'stats-sre-metric-value'},value)
      );
      if(barInfo){
        const meterFill=el('span',{class:'sre-mini-meter-fill is-'+barInfo.tone});
        setPercentageStyle(meterFill,'width',barInfo.value);
        cell.appendChild(el('span',{
          class:'sre-mini-meter',
          role:'progressbar',
          'aria-label':barInfo.label,
          'aria-valuemin':'0',
          'aria-valuemax':'100',
          'aria-valuenow':String(barInfo.value)
        },meterFill));
      }
      group.appendChild(cell);
    };

    if(!entries.length){
      rows.appendChild(el('div',{class:'sre-filter-empty'},'No habits match the selected filters.'));
    }else{
      for(const entry of entries){
        const {habit,direction,category,metrics,streak,statusKey,statusLabel}=entry;
        const row=el('div',{
          class:'stats-sre-row',
          'data-sre-status':statusKey,
          'data-sre-direction':direction
        });
        const rowHead=el('div',{class:'sre-row-head'});
        const titleWrap=el('div',{class:'sre-row-title-wrap'});
        if(typeof openCalendar==='function' && habit.id){
          const titleBtn=el('button',{
            type:'button',
            class:'sre-row-title-btn',
            'aria-label':'Open '+habit.name+' history'
          },el('strong',{},habit.name),el('span',{class:'sre-row-chevron','aria-hidden':'true'},'›'));
          titleBtn.onclick=()=>openCalendar(habit.id);
          titleWrap.appendChild(titleBtn);
        }else{
          titleWrap.appendChild(el('strong',{},habit.name));
        }
        const dirLabel=direction==='break'?'Break':direction==='reduce'?'Reduce':'Build';
        titleWrap.appendChild(el('span',{class:'sre-row-direction'},dirLabel+' · '+category));
        rowHead.appendChild(titleWrap);
        rowHead.appendChild(el('span',{class:'sre-row-status is-'+statusKey},statusLabel));
        row.appendChild(rowHead);

        const eventsByDate=habit.id ? goalLookup.get(habit.id) : null;
        const uptime=buildSreUptimeStrip(habit,today,windowDays,eventsByDate,context);
        if(uptime) row.appendChild(uptime);
        if(direction==='build' && typeof getHabitConsistencyTrend==='function'){
          const consistency=getHabitConsistencyTrend(habit,today,{windowWeeks:12});
          if(consistency && consistency.status!=='not-applicable'){
            row.appendChild(renderSreConsistencyTrend(el,habit,consistency));
          }
        }

        const metricGroup=el('div',{
          class:'stats-sre-metrics',
          role:'group',
          'aria-label':habit.name+' reliability metrics'
        });
        if(direction==='build'){
          const sloValue=metrics.attainment===null
            ? 'Not evaluated'
            : metrics.attainment+'% actual · '+metrics.sloTarget+'% objective';
          const budgetValue=metrics.eligible
            ? metrics.errorBudgetRemaining+' of '+metrics.allowedFailures+' remaining'
            : 'Not evaluated';
          const budgetBar=metrics.eligible && metrics.allowedFailures>0
            ? {
              label:habit.name+' missed leeway remaining',
              value:Math.max(0,Math.min(100,Math.round(metrics.errorBudgetRemaining/metrics.allowedFailures*100))),
              tone:metrics.errorBudgetRemaining===0
                ? (metrics.attainment<metrics.sloTarget?'breached':'warning')
                : (metrics.errorBudgetUsedPercent>=50?'warning':'healthy')
            }
            : null;
          addMetric(metricGroup,'Goal pace',sloValue,null);
          addMetric(metricGroup,'Missed leeway',budgetValue,budgetBar);
          addMetric(metricGroup,'Streak',streak.current+' current · '+streak.best+' best',null);
        }else if(direction==='break'){
          addMetric(metricGroup,'Lapse-free',metrics.currentStreak+(metrics.currentStreak===1?' day':' days'),null);
          addMetric(metricGroup,'Occurrences',metrics.occurrences7d+' in 7d · '+metrics.occurrences30d+' in 30d',null);
          addMetric(metricGroup,'Best recovery',metrics.bestRecoveryStreak+(metrics.bestRecoveryStreak===1?' day':' days'),null);
        }else{
          const usage=metrics.usage;
          const unit=habit.trackingType==='timer' ? 'min' : (habit.unit || 'units');
          const period=habit.limitPeriod || 'period';
          const usageBar=usage.limit>0
            ? {
              label:habit.name+' budget usage',
              value:Math.max(0,Math.min(100,usage.percent)),
              tone:metrics.adherent ? (usage.percent>=80?'warning':'healthy') : 'breached'
            }
            : null;
          addMetric(metricGroup,'Period usage',usage.total+' / '+usage.limit+' '+unit+' ('+period+')',usageBar);
          addMetric(metricGroup,'Remaining',usage.remaining+' '+unit,null);
          addMetric(metricGroup,'Budget status',metrics.adherent?'Within limit':'Limit exceeded',null);
        }
        row.appendChild(metricGroup);
        rows.appendChild(row);
      }
    }
    dashboardBody.appendChild(rows);
    }catch{
      if(generation!==dashboardRenderGeneration) return;
      clearNode(dashboardBody);
      dashboardBody.appendChild(el('p',{class:'sre-filter-empty','role':'status'},
        'Could not load habit history. Please try again.'));
    }
  }

  windowSelect.onchange=event=>{
    const val=Number(event && event.target ? event.target.value : windowSelect.value);
    filters.windowDays=[7,14,30,90].includes(val) ? val : 7;
    return renderDashboardBody();
  };
  directionSelect.onchange=event=>{
    filters.direction=event && event.target ? event.target.value : directionSelect.value;
    return renderDashboardBody();
  };
  categorySelect.onchange=event=>{
    filters.category=event && event.target ? event.target.value : categorySelect.value;
    return renderDashboardBody();
  };
  statusSelect.onchange=event=>{
    filters.status=event && event.target ? event.target.value : statusSelect.value;
    return renderDashboardBody();
  };
  serviceSelect.onchange=event=>{
    filters.habitId=event && event.target ? event.target.value : serviceSelect.value;
    return renderDashboardBody();
  };
  resetBtn.onclick=()=>{
    filters.windowDays=7;
    filters.direction='all';
    filters.category='all';
    filters.status='all';
    filters.habitId='all';
    windowSelect.value='7';
    return renderDashboardBody();
  };

  renderDashboardBody();
  view.appendChild(section);
  return section;
}
