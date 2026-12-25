'use strict';

import {CustomListModel} from '../models/custom-list-model.mjs';

const RECURRENCES=Object.freeze([
  {value:'none',label:'Never'},{value:'daily',label:'Daily'},
  {value:'weekly',label:'Weekly'},{value:'monthly',label:'Monthly'},
  {value:'yearly',label:'Yearly'}
]);
function validate(container,context){
  if(!container||typeof container.appendChild!=='function') throw new TypeError('A container element is required');
  if(!context||typeof context!=='object') throw new TypeError('A To-Do form context is required');
  for(const key of ['onCancel','onSubmit']) if(context[key]===undefined||context[key]===null) throw new TypeError('To-Do form requires '+key);
  if(typeof context.el!=='function') throw new TypeError('A To-Do element factory is required');
  if(typeof context.onSubmit!=='function') throw new TypeError('To-Do form requires onSubmit');
  if(typeof context.onCancel!=='function') throw new TypeError('To-Do form requires onCancel');
}
function validDate(value){
  if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [year,month,day]=value.split('-').map(Number);
  if(year<1||month<1||month>12)return false;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return day>=1&&day<=days[month-1];
}
function parseQuantityText(value){
  if(typeof value!=='string'||!value.trim())return [];
  const entries=value.split(',');
  const parsed=entries.map(entry=>{
    const match=/^\s*(\d+(?:\.\d{1,3})?)\s+([\p{L}\p{N} ._-]{1,24})\s*$/u.exec(entry);
    return match?{amount:Number(match[1]),unit:match[2].trim().toLowerCase()}:null;
  });
  if(parsed.some(quantity=>quantity===null))return null;
  const clean=CustomListModel.sanitizeQuantities(parsed);
  return clean.length===parsed.length?clean:null;
}
function presetsForItem(item,presets){
  const measurement=CustomListModel.unitDefinition(item.unit);
  if(!measurement)return [];
  return presets.filter(preset=>{
    const candidate=CustomListModel.unitDefinition(preset.unit);
    return candidate&&candidate.dimension===measurement.dimension;
  });
}
function setText(node,text,el){
  if(typeof node.replaceChildren==='function') node.replaceChildren(text?el('span',{},text):null);
  else {node.children.length=0;if(text)node.appendChild(el('span',{},text));}
}
export function renderTodoFormView(container,context){
  validate(container,context);
  const {el,task,onCancel,onSubmit}=context;
  const customListData=CustomListModel.sanitizeData(context.customListData);
  const form=el('form',{class:'todo-form','aria-label':task?'Edit task':'Add task'});
  const title=el('h2',{class:'sheet-title'},task?'Edit task':'Add task');
  const titleInput=el('input',{id:'todo-task-title',name:'title',type:'text',maxlength:'160',required:'',autocomplete:'off',value:task?task.title:'' ,'aria-describedby':'todo-task-title-error'});
  const dateInput=el('input',{id:'todo-task-date',name:'dueDate',type:'date',required:'',value:task?task.dueDate:(context.todayDate||''),'aria-describedby':'todo-task-date-error'});
  const recurrenceSelect=el('select',{id:'todo-task-recurrence',name:'recurrence',required:'','aria-describedby':'todo-task-recurrence-error'});
  const recurrenceOptions=RECURRENCES.map(item=>el('option',{value:item.value},item.label));
  recurrenceOptions.forEach(option=>recurrenceSelect.appendChild(option));
  recurrenceSelect.value=task?task.recurrence:'none';
  const titleError=el('p',{id:'todo-task-title-error',class:'todo-field-error'});
  const dateError=el('p',{id:'todo-task-date-error',class:'todo-field-error'});
  const recurrenceError=el('p',{id:'todo-task-recurrence-error',class:'todo-field-error'});
  const errorRegion=el('div',{class:'todo-form-errors',role:'alert','aria-live':'polite',hidden:true});
  const actions=el('div',{class:'todo-form-actions'});
  const cancelButton=el('button',{type:'button',class:'btn secondary','aria-label':'Cancel',onclick:onCancel},'Cancel');
  const saveButton=el('button',{type:'submit',class:'btn primary'},'Save task');
  actions.appendChild(cancelButton);actions.appendChild(saveButton);
  form.appendChild(title);
  form.appendChild(el('label',{for:'todo-task-title'},'Task title'));form.appendChild(titleInput);form.appendChild(titleError);
  form.appendChild(el('label',{for:'todo-task-date'},'Due date'));form.appendChild(dateInput);form.appendChild(dateError);
  form.appendChild(el('label',{for:'todo-task-recurrence'},'Repeat'));form.appendChild(recurrenceSelect);form.appendChild(recurrenceError);

  const listSelect=el('select',{id:'todo-task-list',name:'listId','aria-label':'Reusable list'});
  listSelect.appendChild(el('option',{value:''},'No reusable list'));
  for(const list of customListData.lists) listSelect.appendChild(el('option',{value:list.id},list.name));
  const initialListId=task&&typeof task.listId==='string'?task.listId:'';
  if(initialListId&&!customListData.lists.some(list=>list.id===initialListId)){
    listSelect.appendChild(el('option',{value:initialListId},'Saved list unavailable'));
  }
  listSelect.value=initialListId;
  const listLabel=el('label',{for:'todo-task-list'},'Reusable list (optional)');
  const checklistHost=el('div',{class:'todo-form-checklist',role:'group',tabindex:'-1','aria-label':'Choose checklist items'});
  const itemError=el('p',{id:'todo-task-items-error',class:'todo-field-error',role:'status','aria-live':'polite'});
  const listHelp=el('p',{class:'habit-meta'},
    'Choose a saved list, select only the items you want, and use quantities matching each item’s measurement unit.');
  form.appendChild(listLabel);form.appendChild(listSelect);form.appendChild(listHelp);form.appendChild(checklistHost);form.appendChild(itemError);

  const selections=new Map();
  let selectAllButton=null;
  let clearSelectionButton=null;
  let selectedItemsSummary=null;
  let selectedListId=initialListId;
  const existingItems=new Map((task&&Array.isArray(task.items)?task.items:[])
    .map(item=>[item.sourceItemId||item.id,item]));
  const initialList=customListData.lists.find(list=>list.id===initialListId);
  if(initialList){
    for(const item of initialList.items){
      const existing=existingItems.get(item.id);
      const selectedQuantities=existing?existing.quantities:item.defaultQuantities;
      const itemPresets=presetsForItem(item,customListData.quantityPresets);
      selections.set(item.id,{
        selected:Boolean(existing),
        counts:Object.fromEntries(itemPresets.map(preset=>[
          preset.id,selectedQuantities.filter(quantity=>quantity.amount===preset.amount&&quantity.unit===preset.unit).length
        ])),
        customText:selectedQuantities.filter(quantity=>!itemPresets.some(preset=>
          quantity.amount===preset.amount&&quantity.unit===preset.unit
        )).map(quantity=>String(quantity.amount)+' '+quantity.unit).join(', ')
      });
    }
  }

  function currentList(){
    return customListData.lists.find(list=>list.id===selectedListId)||null;
  }
  function currentQuantities(selection,item){
    const output=[];
    for(const preset of presetsForItem(item,customListData.quantityPresets)){
      const count=Number(selection.counts[preset.id]||0);
      if(Number.isInteger(count)&&count>0&&count<=CustomListModel.MAX_QUANTITIES_PER_ITEM){
        if(output.length+count>CustomListModel.MAX_QUANTITIES_PER_ITEM)return null;
        for(let index=0;index<count;index++){
          output.push({amount:preset.amount,unit:preset.unit});
        }
      }
    }
    const custom=parseQuantityText(selection.customText);
    return custom===null?null:output.concat(custom);
  }
  function renderChecklist(){
    if(typeof checklistHost.replaceChildren==='function') checklistHost.replaceChildren();
    else checklistHost.children.length=0;
    selectAllButton=null;
    clearSelectionButton=null;
    selectedItemsSummary=null;
    const list=currentList();
    if(!list){
      if(selectedListId) checklistHost.appendChild(el('p',{class:'habit-meta'},'The original reusable list is unavailable. The existing checklist snapshot will be retained.'));
      return;
    }
    if(!list.items.length){
      checklistHost.appendChild(el('p',{class:'habit-meta'},'This list has no items yet. Add items in Settings.'));
      return;
    }
    const toolbar=el('div',{class:'todo-form-checklist-toolbar','role':'group','aria-label':'Checklist item selection'});
    selectedItemsSummary=el('span',{
      class:'habit-meta todo-form-checklist-selected-count','role':'status','aria-live':'polite'
    });
    const selectionActions=el('div',{class:'todo-form-checklist-selection-actions'});
    selectAllButton=el('button',{type:'button','aria-label':'Select all items from reusable list'},'Select all');
    clearSelectionButton=el('button',{type:'button','aria-label':'Clear selected reusable list items'},'Clear');
    function updateSelectionSummary(){
      const selectedCount=list.items.filter(item=>selections.get(item.id)?.selected).length;
      selectedItemsSummary.textContent=selectedCount+' of '+list.items.length+' selected';
      selectAllButton.disabled=selectedCount===list.items.length;
      clearSelectionButton.disabled=selectedCount===0;
    }
    selectAllButton.onclick=()=>{
      for(const item of list.items){
        const selection=selections.get(item.id);
        if(selection)selection.selected=true;
      }
      renderChecklist();
    };
    clearSelectionButton.onclick=()=>{
      for(const item of list.items){
        const selection=selections.get(item.id);
        if(selection)selection.selected=false;
      }
      renderChecklist();
    };
    selectionActions.appendChild(selectAllButton);
    selectionActions.appendChild(clearSelectionButton);
    toolbar.appendChild(selectedItemsSummary);
    toolbar.appendChild(selectionActions);
    checklistHost.appendChild(toolbar);
    updateSelectionSummary();
    for(const item of list.items){
      let selection=selections.get(item.id);
      const itemPresets=presetsForItem(item,customListData.quantityPresets);
      if(!selection){
        selection={
          selected:false,
          counts:Object.fromEntries(itemPresets.map(preset=>[
            preset.id,item.defaultQuantities.filter(quantity=>quantity.amount===preset.amount&&quantity.unit===preset.unit).length
          ])),
          customText:item.defaultQuantities.filter(quantity=>!itemPresets.some(preset=>
            quantity.amount===preset.amount&&quantity.unit===preset.unit
          )).map(quantity=>String(quantity.amount)+' '+quantity.unit).join(', ')
        };
        selections.set(item.id,selection);
      }
      const row=el('section',{class:'todo-form-checklist-item','data-source-item-id':item.id});
      const itemToggle=el('input',{type:'checkbox','aria-label':'Include '+item.name});
      itemToggle.checked=selection.selected;
      itemToggle.addEventListener('change',()=>{
        selection.selected=itemToggle.checked;
        renderChecklist();
      });
      row.appendChild(el('label',{class:'todo-form-checklist-item-heading'},itemToggle,
        el('span',{class:'todo-form-checklist-item-name'},item.name),
        el('span',{class:'todo-form-checklist-item-unit'},'Unit: '+item.unit)));
      if(selection.selected){
        const quantityGroup=el('div',{class:'todo-form-quantity-options'});
        for(const preset of itemPresets){
          const quantityRow=el('label',{class:'todo-form-quantity-option'});
          const toggle=el('input',{type:'checkbox','aria-label':item.name+' '+preset.amount+' '+preset.unit});
          const count=Number(selection.counts[preset.id]||0);
          toggle.checked=count>0;
          toggle.addEventListener('change',()=>{
            selection.counts[preset.id]=toggle.checked?Math.max(1,count):0;
            renderChecklist();
          });
          const quantityCount=el('input',{
            type:'number',min:'1',max:String(CustomListModel.MAX_QUANTITIES_PER_ITEM),step:'1',
            'aria-label':item.name+' quantity multiplier for '+preset.amount+' '+preset.unit,
            disabled:!toggle.checked
          });
          quantityCount.value=count>0?String(count):'1';
          quantityCount.addEventListener('change',()=>{
            const parsed=Number(quantityCount.value);
            selection.counts[preset.id]=Number.isInteger(parsed)&&parsed>0&&
              parsed<=CustomListModel.MAX_QUANTITIES_PER_ITEM?parsed:1;
            updateTotal();
          });
          quantityRow.appendChild(toggle);
          quantityRow.appendChild(el('span',{},CustomListModel.formatQuantity(preset)));
          quantityRow.appendChild(quantityCount);
          quantityGroup.appendChild(quantityRow);
        }
        const customQuantity=createInputForCustomQuantity(el,item.name,selection.customText);
        const totalNode=el('p',{class:'habit-meta todo-form-quantity-total'});
        function updateTotal(){
          const total=CustomListModel.formatQuantityTotal(currentQuantities(selection,item)||[]);
          totalNode.textContent=total?'Total: '+total:'';
          totalNode.hidden=!total;
        }
        customQuantity.addEventListener('input',()=>{
          selection.customText=customQuantity.value;
          updateTotal();
        });
        row.appendChild(quantityGroup);
        row.appendChild(el('label',{class:'todo-form-custom-quantity-label'},'Additional quantity (optional)',customQuantity));
        row.appendChild(totalNode);
        updateTotal();
      }
      checklistHost.appendChild(row);
    }
  }
  function createInputForCustomQuantity(factory,itemName,value){
    const input=factory('input',{
      type:'text',maxlength:'240',
      'aria-label':itemName+' additional quantities',
      placeholder:'e.g. 250 g, 1 bunch'
    });
    input.value=value||'';
    return input;
  }
  listSelect.addEventListener('change',()=>{
    const previous=selectedListId;
    selectedListId=listSelect.value;
    if(previous!==selectedListId){
      selections.clear();
      const next=currentList();
      if(next){
        for(const item of next.items){
          const itemPresets=presetsForItem(item,customListData.quantityPresets);
          selections.set(item.id,{
            selected:false,
            counts:Object.fromEntries(itemPresets.map(preset=>[
              preset.id,item.defaultQuantities.filter(quantity=>quantity.amount===preset.amount&&quantity.unit===preset.unit).length
            ])),
            customText:item.defaultQuantities.filter(quantity=>!itemPresets.some(preset=>
              quantity.amount===preset.amount&&quantity.unit===preset.unit
            )).map(quantity=>String(quantity.amount)+' '+quantity.unit).join(', ')
          });
        }
      }
      renderChecklist();
    }
  });
  renderChecklist();

  form.appendChild(errorRegion);form.appendChild(actions);
  function showErrors(errors){
    const entries=Object.entries(errors||{});
    setText(titleError,errors&&errors.title||'',el);
    setText(dateError,errors&&errors.dueDate||'',el);
    setText(recurrenceError,errors&&errors.recurrence||'',el);
    setText(itemError,errors&&errors.items||'',el);
    for(const [control,message] of [[titleInput,titleError.textContent],[dateInput,dateError.textContent],[recurrenceSelect,recurrenceError.textContent],[listSelect,errors&&errors.listId||'']]){
      if(message) control.setAttribute('aria-invalid','true');
      else if(typeof control.removeAttribute==='function') control.removeAttribute('aria-invalid');
    }
    const message=entries.map(([,value])=>value).join(' ');
    setText(errorRegion,message,el);
    errorRegion.hidden=!message;
  }
  form.addEventListener('submit',event=>{
    if(event&&typeof event.preventDefault==='function')event.preventDefault();
    const draft={title:titleInput.value,dueDate:dateInput.value,recurrence:recurrenceSelect.value};
    const errors={};
    if(typeof draft.title!=='string'||!draft.title.trim())errors.title='A task title is required';
    else if(draft.title.trim().length>160)errors.title='Title must be 160 characters or fewer';
    if(!validDate(draft.dueDate))errors.dueDate='Choose a valid date';
    if(!RECURRENCES.some(item=>item.value===draft.recurrence))errors.recurrence='Choose a supported recurrence';
    const selectedList=currentList();
    if(selectedListId&&!selectedList&&!task?.items?.length)errors.listId='Choose an available reusable list';
    const selectedIds=selectedList
      ?selectedList.items.filter(item=>selections.get(item.id)?.selected).map(item=>item.id)
      :[];
    const quantities={};
    if(selectedList){
      if(!selectedIds.length)errors.items='Select at least one item from the reusable list.';
      for(const item of selectedList.items){
        if(!selectedIds.includes(item.id))continue;
        const value=currentQuantities(selections.get(item.id)||{counts:{},customText:''},item);
        if(value===null){
          errors.items='Check the additional quantities. Use a positive amount followed by a unit, such as 250 g or 1 bunch.';
          break;
        }
        quantities[item.id]=value;
      }
    }
    showErrors(errors);
    if(Object.keys(errors).length){
      const first=errors.title?titleInput:errors.dueDate?dateInput:
        errors.recurrence?recurrenceSelect:errors.listId?listSelect:checklistHost;
      if(first&&typeof first.focus==='function')first.focus();
      return;
    }
    if(selectedList){
      const completedById=task&&task.listId===selectedList.id
        ?Object.fromEntries(Array.from(existingItems,([id,item])=>[id,item.completed===true]))
        :{};
      const items=CustomListModel.buildChecklist(selectedList,{itemIds:selectedIds,quantities,completedById});
      onSubmit({title:draft.title.trim(),dueDate:draft.dueDate,recurrence:draft.recurrence,
        listId:selectedList.id,items,templateItemIds:selectedList.items.map(item=>item.id)});
      return;
    }
    if(task&&task.items?.length){
      onSubmit({title:draft.title.trim(),dueDate:draft.dueDate,recurrence:draft.recurrence,
        listId:task.listId||null,items:task.items,templateItemIds:task.templateItemIds||[]});
      return;
    }
    onSubmit({title:draft.title.trim(),dueDate:draft.dueDate,recurrence:draft.recurrence});
  });
  if(typeof container.replaceChildren==='function') container.replaceChildren(form);
  else {container.children.length=0;container.appendChild(form);}
  titleInput.focus();
  return {form,title,titleInput,dateInput,recurrenceSelect,recurrenceOptions,
    listSelect,checklistHost,selections,saveButton,cancelButton,errorRegion,showErrors,
    get selectAllButton(){return selectAllButton;},
    get clearSelectionButton(){return clearSelectionButton;},
    get selectedItemsSummary(){return selectedItemsSummary;}};
}
