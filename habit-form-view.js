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

  global.HabitFormView = Object.freeze({renderSheetChrome});
})(typeof window !== 'undefined' ? window : globalThis);
