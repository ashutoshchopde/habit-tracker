
  function requireContext(context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires an application context');
    }
    if (typeof context.el !== 'function') throw new TypeError('Habit Form view requires el');
    if (typeof context.isEdit !== 'boolean') throw new TypeError('Habit Form view requires isEdit');
    if (!context.draft || typeof context.draft !== 'object') throw new TypeError('Habit Form view requires draft');
    if (!context.modalSheet || typeof context.modalSheet !== 'object') throw new TypeError('Habit Form view requires modalSheet');
    if (typeof context.onCancel !== 'function') throw new TypeError('Habit Form view requires onCancel');
  }

  function renderSheetChrome(container,context){
    requireContext(context);
    const el = context.el;
    const modalSheet = context.modalSheet;
    modalSheet.classList.add('has-detents');
    modalSheet.dataset.sheetDetent = 'medium';

    const detentToggle = el('button',{
      id:'habit-form-sheet-detent',
      class:'sheet-detent-toggle',
      type:'button',
      'aria-label':'Expand sheet',
      'aria-expanded':'false'
    },el('span',{'aria-hidden':'true'}));

    function setSheetDetent(detent){
      const large = detent === 'large';
      modalSheet.dataset.sheetDetent = large ? 'large' : 'medium';
      detentToggle.setAttribute('aria-label',large ? 'Collapse sheet' : 'Expand sheet');
      detentToggle.setAttribute('aria-expanded',String(large));
    }

    let dragStartY = null;
    let dragChangedDetent = false;
    detentToggle.addEventListener('pointerdown',event => {
      dragStartY = event.clientY;
      dragChangedDetent = false;
    });
    detentToggle.addEventListener('pointerup',event => {
      if (dragStartY === null) return;
      const delta = event.clientY - dragStartY;
      dragStartY = null;
      if (Math.abs(delta) > 28){
        setSheetDetent(delta < 0 ? 'large' : 'medium');
        dragChangedDetent = true;
      }
    });
    detentToggle.addEventListener('pointercancel',() => {
      dragStartY = null;
    });
    detentToggle.onclick = () => {
      if (dragChangedDetent){
        dragChangedDetent = false;
        return;
      }
      setSheetDetent(modalSheet.dataset.sheetDetent === 'large' ? 'medium' : 'large');
    };
    container.appendChild(detentToggle);

    const saveButton = el('button',{
      class:'btn primary',
      type:'button'
    },'Save');
    const cancelButton = el('button',{
      class:'btn secondary',
      type:'button'
    },'Cancel');
    cancelButton.onclick = context.onCancel;
    const header = el('div',{class:'sheet-header habit-form-header'},
      el('div',{class:'sheet-title'},context.isEdit ? 'Edit Habit' : 'New Habit')
    );
    const actionFooter=el('div',{class:'habit-form-actions todo-form-actions'},
      cancelButton,saveButton
    );
    container.appendChild(header);

    const nameLabel = el('label',{for:'habit-form-name'},'Name');
    const nameInput = el('input',{
      id:'habit-form-name',
      type:'text',
      value:context.draft.name,
      placeholder:'e.g. Read',
      maxlength:'40',
      autocomplete:'off',
      enterkeyhint:'done'
    });
    container.appendChild(nameLabel);
    container.appendChild(nameInput);

    return Object.freeze({saveButton,nameInput,detentToggle,cancelButton,actionFooter});
  }

  function renderSummary(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a summary context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (typeof context.isEdit !== 'boolean'){
      throw new TypeError('Habit Form view requires isEdit');
    }

    const el = context.el;
    const summary = el('div',{
      class:'habit-config-summary',
      role:'group',
      'aria-label':'Habit settings'
    });
    const iconChip = el('button',{
      id:'habit-summary-icon',
      class:'habit-config-chip habit-icon-chip',
      type:'button',
      'aria-controls':'habit-panel-icon',
      'aria-expanded':'false'
    });
    const iconPreview = el('span',{
      class:'habit-summary-avatar',
      'aria-hidden':'true'
    });
    iconChip.appendChild(iconPreview);

    const trackingChip = el('button',{
      id:'habit-summary-tracking',
      class:'habit-config-chip',
      type:'button',
      'aria-controls':'habit-panel-tracking',
      'aria-expanded':'false'
    });
    const scheduleChip = el('button',{
      id:'habit-summary-schedule',
      class:'habit-config-chip',
      type:'button',
      'aria-controls':'habit-panel-schedule',
      'aria-expanded':'false'
    });
    const timeChip = el('button',{
      id:'habit-summary-time',
      class:'habit-config-chip',
      type:'button',
      'aria-controls':'habit-panel-time',
      'aria-expanded':'false'
    });
    const categoryChip = el('button',{
      id:'habit-summary-category',
      class:'habit-config-chip',
      type:'button',
      'aria-controls':'habit-panel-category',
      'aria-expanded':'false'
    });
    const colorChip = el('button',{
      id:'habit-summary-color',
      class:'habit-config-chip habit-color-chip',
      type:'button',
      'aria-controls':'habit-panel-color',
      'aria-expanded':'false'
    });
    const colorDot = el('span',{
      class:'habit-color-dot',
      'aria-hidden':'true'
    });
    colorChip.appendChild(colorDot);

    function addSeparator(){
      summary.appendChild(el('span',{
        class:'habit-config-separator',
        'aria-hidden':'true'
      },'·'));
    }
    summary.appendChild(iconChip);
    summary.appendChild(scheduleChip);
    addSeparator();
    summary.appendChild(trackingChip);
    addSeparator();
    summary.appendChild(timeChip);
    addSeparator();
    summary.appendChild(categoryChip);
    addSeparator();
    summary.appendChild(colorChip);

    let startChip = null;
    if (context.isEdit){
      startChip = el('button',{
        id:'habit-summary-start',
        class:'habit-config-chip',
        type:'button',
        'aria-controls':'habit-panel-start',
        'aria-expanded':'false'
      },'Start date');
      summary.appendChild(startChip);
    }
    container.appendChild(summary);

    return Object.freeze({
      summary,
      iconChip,
      iconPreview,
      trackingChip,
      scheduleChip,
      timeChip,
      categoryChip,
      colorChip,
      colorDot,
      startChip
    });
  }

  function renderSchedulePanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a schedule context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (!context.draft || typeof context.draft !== 'object'){
      throw new TypeError('Habit Form view requires draft');
    }
    if (!Array.isArray(context.types) || !context.typeLabels || typeof context.typeLabels !== 'object'){
      throw new TypeError('Habit Form view requires schedule options');
    }
    if (!Array.isArray(context.dayLabels) || !Array.isArray(context.dayNames) ||
        context.dayLabels.length !== 7 || context.dayNames.length !== 7){
      throw new TypeError('Habit Form view requires seven weekday labels');
    }

    const el = context.el;
    const draft = context.draft;
    const schedulePanel = el('section',{
      id:'habit-panel-schedule',
      class:'habit-config-panel',
      'aria-label':'Schedule options'
    });
    schedulePanel.hidden = true;

    const scheduleLabel = el('label',{for:'habit-form-schedule'},'Schedule');
    const select = el('select',{id:'habit-form-schedule'});
    for (const type of context.types){
      const option = el('option',{
        value:type
      },context.typeLabels[type] || type);
      if (draft.type === type) option.selected = true;
      select.appendChild(option);
    }
    schedulePanel.appendChild(scheduleLabel);
    schedulePanel.appendChild(select);

    const targetLabel = el('label',{
      class:'sr-only',
      for:'habit-form-target'
    },'Custom times per week');
    const targetInput = el('input',{
      id:'habit-form-target',
      type:'number',
      min:'1',
      max:'7',
      value:draft.customTarget
    });
    targetLabel.hidden = true;
    targetInput.hidden = true;
    schedulePanel.appendChild(targetLabel);
    schedulePanel.appendChild(targetInput);

    const daysLabel = el('label',{id:'habit-form-days-label'},'Days');
    const daysWrap = el('div',{
      class:'time-seg day-seg',
      role:'group',
      'aria-labelledby':'habit-form-days-label'
    });
    daysLabel.hidden = true;
    daysWrap.hidden = true;

    const dayValues = [1,2,3,4,5,6,0];
    const dayButtons = [];
    for (let index=0; index<dayValues.length; index++){
      const value = dayValues[index];
      const selected = (draft.specificDays || []).includes(value);
      const button = el('button',{
        type:'button',
        class:selected ? 'sel' : '',
        'aria-pressed':String(selected),
        'aria-label':context.dayNames[index]
      },context.dayLabels[index]);
      button._day = value;
      dayButtons.push(button);
      daysWrap.appendChild(button);
    }
    schedulePanel.appendChild(daysLabel);
    schedulePanel.appendChild(daysWrap);
    container.appendChild(schedulePanel);

    return Object.freeze({
      schedulePanel,
      scheduleLabel,
      select,
      targetLabel,
      targetInput,
      daysLabel,
      daysWrap,
      dayButtons
    });
  }

  function renderTrackingPanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a tracking context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (typeof context.goalHistoryLocked !== 'boolean' ||
        typeof context.trackingHistoryLocked !== 'boolean' ||
        typeof context.sloTarget !== 'string' ||
        typeof context.limitValue !== 'string' ||
        typeof context.trackingTarget !== 'string' ||
        typeof context.trackingUnit !== 'string'){
      throw new TypeError('Habit Form view requires tracking values and lock states');
    }
    if (!['build','break','reduce'].includes(context.goalDirection)){
      throw new TypeError('Habit Form view requires a valid goal direction');
    }
    if (!['daily','weekly'].includes(context.limitPeriod)){
      throw new TypeError('Habit Form view requires a valid limit period');
    }
    if (!['binary','quantitative','timer'].includes(context.trackingType)){
      throw new TypeError('Habit Form view requires a valid tracking type');
    }

    const el = context.el;
    const trackingPanel = el('section',{
      id:'habit-panel-tracking',
      class:'habit-config-panel',
      'aria-label':'Tracking options'
    });
    trackingPanel.hidden = true;

    const goalDirectionLabel = el('label',{for:'habit-form-goal-direction'},'Goal direction');
    const goalDirectionSelect = el('select',{
      id:'habit-form-goal-direction',
      disabled:context.goalHistoryLocked
    });
    [
      {value:'build',label:'Build — establish a behaviour'},
      {value:'break',label:'Break — stop an unwanted behaviour'},
      {value:'reduce',label:'Reduce — stay within a limit'}
    ].forEach(option => goalDirectionSelect.appendChild(
      el('option',{value:option.value},option.label)
    ));
    goalDirectionSelect.value = context.goalDirection;
    const goalDirectionHelp = el('p',{
      class:'habit-meta habit-tracking-form-help'
    },'Build consistency, record unwanted-behaviour occurrences, or manage a daily/weekly limit.');

    const sloTargetLabel = el('label',{for:'habit-form-slo-target'},'Weekly SLO objective (%)');
    const sloTargetInput = el('input',{
      id:'habit-form-slo-target',
      type:'number',
      min:'50',
      max:'100',
      step:'1',
      value:context.sloTarget
    });
    const sloHelp = el('p',{
      id:'habit-form-slo-help',
      class:'habit-meta habit-slo-help'
    },'This is the minimum completion rate across scheduled opportunities in the last seven complete days. Today is excluded; unscheduled days and recorded rest days do not count. The error budget is the number of scheduled opportunities you can miss while still meeting the objective. SLO attainment and error budget are independent of streaks: one missed opportunity can reset a consecutive streak even when the SLO is still met.');
    const sloExample = el('p',{
      id:'habit-form-slo-example',
      class:'habit-meta habit-slo-example',
      'aria-live':'polite'
    });

    const limitPeriodLabel = el('label',{for:'habit-form-limit-period'},'Limit period');
    const limitPeriodSelect = el('select',{id:'habit-form-limit-period'});
    [{value:'daily',label:'Daily'},{value:'weekly',label:'Weekly'}].forEach(option =>
      limitPeriodSelect.appendChild(el('option',{value:option.value},option.label))
    );
    limitPeriodSelect.value = context.limitPeriod;
    const limitValueLabel = el('label',{for:'habit-form-limit-value'},'Maximum allowed');
    const limitValueInput = el('input',{
      id:'habit-form-limit-value',
      type:'number',
      min:'0.01',
      max:'1000000000',
      step:'0.01',
      value:context.limitValue
    });

    const trackingTypeLabel = el('label',{for:'habit-form-tracking-type'},'Tracking type');
    const trackingTypeSelect = el('select',{
      id:'habit-form-tracking-type',
      disabled:context.trackingHistoryLocked
    });
    [
      {value:'binary',label:'Yes / No'},
      {value:'quantitative',label:'Quantity'},
      {value:'timer',label:'Duration'}
    ].forEach(option => trackingTypeSelect.appendChild(
      el('option',{value:option.value},option.label)
    ));
    trackingTypeSelect.value = context.trackingType;

    const trackingTargetLabel = el('label',{for:'habit-form-tracking-target'},'Daily target');
    const trackingTargetInput = el('input',{
      id:'habit-form-tracking-target',
      type:'number',
      min:'0.01',
      max:'1000000000',
      step:'0.01',
      value:context.trackingTarget
    });
    const trackingUnitLabel = el('label',{for:'habit-form-tracking-unit'},'Unit');
    const trackingUnitInput = el('input',{
      id:'habit-form-tracking-unit',
      type:'text',
      maxlength:'24',
      disabled:context.trackingHistoryLocked,
      autocomplete:'off',
      placeholder:'e.g. ml, pages, steps',
      value:context.trackingUnit
    });
    const trackingHelp = el('p',{class:'habit-meta habit-tracking-form-help'});

    for (const node of [
      goalDirectionLabel,goalDirectionSelect,goalDirectionHelp,
      sloTargetLabel,sloTargetInput,sloHelp,sloExample,
      limitPeriodLabel,limitPeriodSelect,limitValueLabel,limitValueInput,
      trackingTypeLabel,trackingTypeSelect,trackingTargetLabel,trackingTargetInput,
      trackingUnitLabel,trackingUnitInput,trackingHelp
    ]){
      trackingPanel.appendChild(node);
    }
    container.appendChild(trackingPanel);

    return Object.freeze({
      trackingPanel,
      goalDirectionLabel,goalDirectionSelect,goalDirectionHelp,
      sloTargetLabel,sloTargetInput,sloHelp,sloExample,
      limitPeriodLabel,limitPeriodSelect,limitValueLabel,limitValueInput,
      trackingTypeLabel,trackingTypeSelect,trackingTargetLabel,trackingTargetInput,
      trackingUnitLabel,trackingUnitInput,trackingHelp
    });
  }

  function renderIconPanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires an icon context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (!context.draft || typeof context.draft !== 'object'){
      throw new TypeError('Habit Form view requires a draft');
    }
    if (!Array.isArray(context.quickIcons) || !context.quickIcons.length){
      throw new TypeError('Habit Form view requires quick icon options');
    }
    const values = new Set();
    for (const value of context.quickIcons){
      if (typeof value !== 'string' || !value.trim() || values.has(value)){
        throw new TypeError('Habit Form view requires unique quick icon values');
      }
      values.add(value);
    }
    if (typeof context.initial !== 'string' || !context.initial.trim()){
      throw new TypeError('Habit Form view requires an initial character');
    }

    const el = context.el;
    const iconPanel = el('section',{
      id:'habit-panel-icon',
      class:'habit-config-panel',
      'aria-label':'Icon options'
    });
    iconPanel.hidden = true;
    const iconLabel = el('label',{id:'habit-form-icon-label'},'Icon');
    const iconWrap = el('div',{
      class:'icon-grid habit-quick-icons',
      role:'group',
      'aria-labelledby':'habit-form-icon-label'
    });
    const iconOptions = [];
    const currentIcon = context.draft.icon;
    const makeIconButton = (value,display) => {
      const selected = currentIcon === value;
      const button = el('button',{
        type:'button',
        class:'icon-option' + (selected ? ' sel' : '') + (value === '' ? ' letter-opt' : ''),
        'aria-label':value === '' ? 'Initials (' + context.initial + ')' : value,
        'aria-pressed':String(selected)
      },display);
      iconOptions.push({el:button,val:value});
      return button;
    };
    iconWrap.appendChild(makeIconButton('',context.initial));
    for (const value of context.quickIcons){
      iconWrap.appendChild(makeIconButton(value,value));
    }
    const customIconLabel = el('label',{
      class:'sr-only',
      for:'habit-form-icon-custom'
    },'Or type emoji');
    const customInput = el('input',{
      id:'habit-form-icon-custom',
      type:'text',
      placeholder:'Or type emoji',
      value:currentIcon && !values.has(currentIcon) ? currentIcon : ''
    });
    iconPanel.appendChild(iconLabel);
    iconPanel.appendChild(iconWrap);
    iconPanel.appendChild(customIconLabel);
    iconPanel.appendChild(customInput);
    container.appendChild(iconPanel);
    return Object.freeze({
      iconPanel,iconLabel,iconWrap,
      iconOptions:Object.freeze(iconOptions),
      customIconLabel,customInput
    });
  }

  function renderColorPanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a color context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (!Array.isArray(context.colors) || !context.colors.length){
      throw new TypeError('Habit Form view requires a color palette');
    }
    if (!Array.isArray(context.colorNames) ||
        context.colorNames.length !== context.colors.length){
      throw new TypeError('Habit Form view requires matching color names');
    }

    const values = new Set();
    for (const color of context.colors){
      if (typeof color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(color)){
        throw new TypeError('Habit Form view requires valid hex colors');
      }
      if (values.has(color)){
        throw new TypeError('Habit Form view requires unique color values');
      }
      values.add(color);
    }
    for (const name of context.colorNames){
      if (typeof name !== 'string' || !name.trim()){
        throw new TypeError('Habit Form view requires valid color names');
      }
    }
    if (typeof context.selectedColor !== 'string' ||
        !/^#[0-9A-Fa-f]{6}$/.test(context.selectedColor)){
      throw new TypeError('Habit Form view requires a valid selected color');
    }

    const el = context.el;
    const colorPanel = el('section',{
      id:'habit-panel-color',
      class:'habit-config-panel',
      'aria-label':'Color options'
    });
    colorPanel.hidden = true;
    const colorLabel = el('label',{id:'habit-form-color-label'},'Color');
    const swWrap = el('div',{
      class:'swatches habit-color-swatches',
      role:'group',
      'aria-labelledby':'habit-form-color-label'
    });
    const colorButtons = [];
    for (let index = 0; index < context.colors.length; index += 1){
      const color = context.colors[index];
      const selected = context.selectedColor === color;
      const button = el('button',{
        type:'button',
        class:'swatch' + (selected ? ' sel' : ''),
        style:'background:' + color,
        'aria-label':context.colorNames[index],
        'aria-pressed':String(selected)
      });
      const option = Object.freeze({button,color});
      colorButtons.push(option);
      swWrap.appendChild(button);
    }
    colorPanel.appendChild(colorLabel);
    colorPanel.appendChild(swWrap);
    container.appendChild(colorPanel);
    return Object.freeze({
      colorPanel,colorLabel,swWrap,
      colorButtons:Object.freeze(colorButtons)
    });
  }

  function renderStartDatePanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a start-date context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (typeof context.startDate !== 'string'){
      throw new TypeError('Habit Form view requires a start-date value');
    }

    const el = context.el;
    const startPanel = el('section',{
      id:'habit-panel-start',
      class:'habit-config-panel',
      'aria-label':'Start date options'
    });
    startPanel.hidden = true;
    const startLabel = el('label',{for:'habit-form-start'},'Start date');
    const startInput = el('input',{
      id:'habit-form-start',
      type:'date',
      value:context.startDate
    });
    startPanel.appendChild(startLabel);
    startPanel.appendChild(startInput);
    container.appendChild(startPanel);
    return Object.freeze({startPanel,startLabel,startInput});
  }

  function renderCategoryPanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a category context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (!Array.isArray(context.categories) || !context.categories.length){
      throw new TypeError('Habit Form view requires category options');
    }
    const values = new Set();
    for (const category of context.categories){
      if (typeof category !== 'string' || !category.trim() || values.has(category)){
        throw new TypeError('Habit Form view requires unique category values');
      }
      values.add(category);
    }
    if (typeof context.selectedCategory !== 'string' || !values.has(context.selectedCategory)){
      throw new TypeError('Habit Form view requires a valid selected category');
    }

    const el = context.el;
    const categoryPanel = el('section',{
      id:'habit-panel-category',
      class:'habit-config-panel',
      'aria-label':'Category options'
    });
    categoryPanel.hidden = true;
    const categoryLabel = el('label',{
      for:'habit-form-category'
    },'Category');
    const categorySelect = el('select',{id:'habit-form-category'});
    for (const category of context.categories){
      const option = el('option',{value:category},category);
      if (context.selectedCategory === category) option.selected = true;
      categorySelect.appendChild(option);
    }
    const tagsLabel=el('label',{for:'habit-form-tags'},'Tags');
    const tagsInput=el('input',{
      id:'habit-form-tags',
      type:'text',
      maxlength:'200',
      'aria-describedby':'habit-form-tags-help',
      autocomplete:'off',
      placeholder:'e.g. outdoors, morning, deep work',
      value:typeof context.tags==='string' ? context.tags :
        Array.isArray(context.draft.tags) ? context.draft.tags.join(', ') : ''
    });
    const tagsHelp=el('p',{id:'habit-form-tags-help',class:'habit-meta'},'Optional · up to 8 tags, separated by commas.');
    categoryPanel.appendChild(categoryLabel);
    categoryPanel.appendChild(categorySelect);
    categoryPanel.appendChild(tagsLabel);
    categoryPanel.appendChild(tagsInput);
    categoryPanel.appendChild(tagsHelp);
    container.appendChild(categoryPanel);
    return Object.freeze({categoryPanel,categoryLabel,categorySelect,tagsLabel,tagsInput,tagsHelp});
  }

  function renderTimePanel(container,context){
    if (!context || typeof context !== 'object'){
      throw new TypeError('Habit Form view requires a time context');
    }
    if (typeof context.el !== 'function'){
      throw new TypeError('Habit Form view requires el');
    }
    if (!context.draft || typeof context.draft !== 'object'){
      throw new TypeError('Habit Form view requires draft');
    }
    if (!Array.isArray(context.options) || context.options.length !== 4){
      throw new TypeError('Habit Form view requires four time-of-day options');
    }

    const values = new Set();
    for (const option of context.options){
      if (!option || typeof option !== 'object' ||
          typeof option.value !== 'string' || !option.value.trim() ||
          typeof option.label !== 'string' || !option.label.trim() ||
          typeof option.icon !== 'string' ||
          typeof option.description !== 'string' || !option.description.trim() ||
          values.has(option.value)){
        throw new TypeError('Habit Form view requires each valid time-of-day option');
      }
      values.add(option.value);
    }

    const el = context.el;
    const draft = context.draft;
    const timePanel = el('section',{
      id:'habit-panel-time',
      class:'habit-config-panel',
      'aria-label':'Time of day options'
    });
    timePanel.hidden = true;

    const timeLabel = el('label',{id:'habit-form-time-label'},'Time of day');
    const timeSeg = el('div',{
      class:'time-seg',
      id:'time-of-day-segment',
      role:'group',
      'aria-labelledby':'habit-form-time-label'
    });
    const timeButtons = [];
    for (const option of context.options){
      const selected = (draft.timeOfDay || 'anytime') === option.value;
      const button = el('button',{
        type:'button',
        class:selected ? 'sel' : '',
        'data-time-of-day':option.value,
        'aria-label':option.label + ', ' + option.description,
        'aria-pressed':String(selected),
        title:option.label + ': ' + option.description
      },
        el('span',{class:'time-option-icon','aria-hidden':'true'},option.icon),
        el('span',{class:'time-option-label'},option.label),
        el('span',{class:'time-option-description'},option.description)
      );
      button._slot = option.value;
      timeButtons.push(button);
      timeSeg.appendChild(button);
    }
    timePanel.appendChild(timeLabel);
    timePanel.appendChild(timeSeg);
    container.appendChild(timePanel);

    return Object.freeze({timePanel,timeLabel,timeSeg,timeButtons});
  }

export {
  renderSheetChrome,
  renderSummary,
  renderSchedulePanel,
  renderTimePanel,
  renderCategoryPanel,
  renderTrackingPanel,
  renderIconPanel,
  renderColorPanel,
  renderStartDatePanel
};
