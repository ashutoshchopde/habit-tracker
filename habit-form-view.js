(function(global){
  'use strict';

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
      class:'sheet-btn primary',
      type:'button'
    },'Save');
    const cancelButton = el('button',{
      class:'sheet-btn',
      type:'button'
    },'Cancel');
    cancelButton.onclick = context.onCancel;
    const header = el('div',{class:'sheet-header habit-form-header'},
      cancelButton,
      el('div',{class:'sheet-title'},context.isEdit ? 'Edit Habit' : 'New Habit'),
      saveButton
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

    return Object.freeze({saveButton,nameInput,detentToggle,cancelButton});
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
    categoryPanel.appendChild(categoryLabel);
    categoryPanel.appendChild(categorySelect);
    container.appendChild(categoryPanel);
    return Object.freeze({categoryPanel,categoryLabel,categorySelect});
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

  global.HabitFormView = Object.freeze({renderSheetChrome,renderSummary,renderSchedulePanel,renderTimePanel,renderCategoryPanel});
})(typeof window !== 'undefined' ? window : globalThis);
