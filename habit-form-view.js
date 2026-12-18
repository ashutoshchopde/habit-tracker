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

  global.HabitFormView = Object.freeze({renderSheetChrome,renderSummary});
})(typeof window !== 'undefined' ? window : globalThis);
