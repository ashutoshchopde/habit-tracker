'use strict';

const UNIT_OPTIONS=Object.freeze([
  ['g','Grams (g)'],['kg','Kilograms (kg)'],['ml','Millilitres (ml)'],
  ['l','Litres (L)'],['piece','Pieces'],['packet','Packets'],
  ['bunch','Bunches'],['box','Boxes'],['bottle','Bottles'],
  ['bag','Bags'],['jar','Jars'],['loaf','Loaves'],['slice','Slices']
]);

function createInput(el,attrs,value){
  const input=el('input',attrs);
  input.value=value===undefined?'':String(value);
  return input;
}
function cloneList(list){
  return {
    id:list.id,name:list.name,
    items:list.items.map(item=>({
      ...item,defaultQuantities:(item.defaultQuantities||[]).map(quantity=>({...quantity}))
    }))
  };
}
function appendQuantityPresets(el,container,presets,model,createId,setError,rerender){
  const disclosure=el('details',{class:'custom-list-preset-disclosure'});
  disclosure.appendChild(el('summary',{},'Quantity presets'));
  disclosure.appendChild(el('p',{class:'habit-meta'},
    'These presets remain available when building a To-Do checklist.'));
  const group=el('div',{class:'grouped custom-list-presets'});
  for(const preset of presets){
    const row=el('div',{class:'custom-list-preset-row'});
    const amount=createInput(el,{
      type:'number',min:'0.001',max:'1000000',step:'0.001','aria-label':'Preset amount'
    },preset.amount);
    const unit=createInput(el,{
      type:'text',maxlength:'24','aria-label':'Preset unit',placeholder:'g, kg, ml, L, piece'
    },preset.unit);
    amount.addEventListener('input',()=>{preset.amount=Number(amount.value);});
    unit.addEventListener('input',()=>{preset.unit=unit.value.trim().toLowerCase();});
    const remove=el('button',{type:'button',class:'todo-stop-button','aria-label':'Remove quantity preset'},'Remove');
    remove.onclick=()=>{const index=presets.indexOf(preset);if(index>=0)presets.splice(index,1);rerender();};
    row.appendChild(amount);row.appendChild(unit);row.appendChild(remove);group.appendChild(row);
  }
  disclosure.appendChild(group);
  const add=el('button',{type:'button',class:'btn secondary custom-list-add-preset'},'＋ Add quantity preset');
  add.onclick=()=>{
    if(presets.length>=model.MAX_PRESETS){setError('You can configure up to '+model.MAX_PRESETS+' presets.');rerender();return;}
    presets.push({id:createId(),amount:1,unit:'piece'});rerender();
  };
  disclosure.appendChild(add);
  container._presetDisclosure=disclosure;
}

export function renderCustomListManager(container,context){
  if(!container||typeof container.appendChild!=='function') throw new TypeError('A custom-list manager mount is required');
  if(!context||typeof context!=='object'||typeof context.el!=='function'||
      typeof context.onSave!=='function'||typeof context.onCancel!=='function'||
      typeof context.createId!=='function'||!context.model){
    throw new TypeError('Custom-list manager requires its view and action dependencies');
  }
  const {el,model,onSave,onCancel,createId}=context;
  const source=model.sanitizeData(context.data);
  let lists=source.lists.map(cloneList);
  const presets=source.quantityPresets.map(item=>({...item}));
  let draft=null;
  if(context.createNew===true){draft={id:createId(),name:'',items:[],existing:false};}
  else if(context.initialListId){
    const initial=lists.find(list=>list.id===context.initialListId);
    if(initial)draft={...cloneList(initial),existing:true};
  }
  let errorText='';
  let saving=false;

  function render(){
    const root=el('div',{class:'custom-list-manager','aria-label':'Manage reusable lists'});
    const header=el('div',{class:'sheet-header custom-list-manager-header'},
      el('button',{class:'sheet-btn',type:'button',onclick:onCancel},'Close'),
      el('div',{class:'sheet-title'},draft?(draft.existing?'Edit List':'New List'):'Reusable Lists'));
    root.appendChild(header);

    const content=el('div',{class:'custom-list-content'});
    if(!draft){
      content.appendChild(el('p',{class:'habit-meta'},
        'Save reusable item lists for your To-Do checklists.'));
      content.appendChild(el('div',{class:'section-header'},'My Lists'));
      const listGroup=el('div',{class:'grouped custom-list-saved-group'});
      if(!lists.length){
        listGroup.appendChild(el('div',{class:'empty custom-list-empty'},'No saved lists yet. Add your first list.'));
      }
      for(const list of lists){
        const card=el('div',{class:'custom-list-saved-row'});
        const open=el('button',{type:'button',class:'custom-list-open-row','aria-label':'Edit '+list.name,'data-testid':'custom-list-edit'},
          el('span',{class:'custom-list-saved-copy'},
            el('strong',{},list.name),
            el('span',{class:'habit-meta'},list.items.length+' items')));
        open.onclick=()=>{draft={...cloneList(list),existing:true};errorText='';render();};
        const remove=el('button',{type:'button',class:'todo-stop-button','aria-label':'Delete '+list.name},'Delete');
        remove.onclick=()=>{
          lists=lists.filter(item=>item.id!==list.id);
          render();
        };
        card.appendChild(open);card.appendChild(remove);listGroup.appendChild(card);
      }
      content.appendChild(listGroup);
      const addList=el('button',{type:'button',class:'btn secondary custom-list-add-list','data-testid':'custom-list-add-list'},'＋ Add List');
      addList.disabled=lists.length>=model.MAX_LISTS;
      addList.onclick=()=>{
        if(lists.length>=model.MAX_LISTS){errorText='You can create up to '+model.MAX_LISTS+' lists.';render();return;}
        draft={id:createId(),name:'',items:[],existing:false};
        errorText='';
        render();
      };
      content.appendChild(addList);
      const presetHolder=el('div',{class:'custom-list-preset-holder'});
      appendQuantityPresets(el,presetHolder,presets,model,createId,message=>{errorText=message;},render);
      content.appendChild(presetHolder._presetDisclosure);
    }else{
      content.appendChild(el('p',{class:'habit-meta'},
        'Add each item with its measurement unit. Quantities are chosen later when creating a To-Do list.'));
      const nameLabel=el('label',{class:'custom-list-field-label'},'List Name');
      const listName=createInput(el,{
        type:'text',maxlength:'80','aria-label':'List name',placeholder:'e.g. Weekly groceries'
      },draft.name);
      listName.addEventListener('input',()=>{draft.name=listName.value;});
      content.appendChild(nameLabel);content.appendChild(listName);
      content.appendChild(el('div',{class:'section-header'},'Items'));
      const items=el('div',{class:'custom-list-items'});
      if(!draft.items.length){
        items.appendChild(el('p',{class:'habit-meta custom-list-no-items'},'No items yet. Add an item below.'));
      }
      for(const item of draft.items){
        const row=el('div',{class:'custom-list-item-editor'});
        const itemName=createInput(el,{
          type:'text',maxlength:'80','aria-label':'Item name',placeholder:'Item name'
        },item.name);
        itemName.addEventListener('input',()=>{item.name=itemName.value;});
        const unit=el('select',{class:'custom-list-unit-select','aria-label':'Measurement unit'});
        const selectedUnit=item.unit||((item.defaultQuantities||[])[0]||{}).unit||'piece';
        const options=UNIT_OPTIONS.slice();
        if(selectedUnit&&!options.some(option=>option[0]===selectedUnit)){
          options.push([selectedUnit,selectedUnit]);
        }
        for(const [value,label] of options){
          unit.appendChild(el('option',{value},label));
        }
        unit.value=selectedUnit;
        unit.addEventListener('change',()=>{item.unit=unit.value;item.defaultQuantities=[];});
        const remove=el('button',{type:'button',class:'todo-stop-button','aria-label':'Remove '+(item.name||'item')},'Remove');
        remove.onclick=()=>{draft.items=draft.items.filter(entry=>entry.id!==item.id);render();};
        row.appendChild(itemName);row.appendChild(unit);row.appendChild(remove);items.appendChild(row);
      }
      content.appendChild(items);
    }

    const errors=el('p',{class:'todo-field-error custom-list-error',role:'alert','aria-live':'polite'});
    errors.textContent=errorText;
    content.appendChild(errors);
    root.appendChild(content);

    const actions=el('div',{class:'custom-list-manager-actions'});
    if(draft){
      const addItem=el('button',{type:'button',class:'btn secondary custom-list-add-item','data-testid':'custom-list-add-item'},'＋ Add Item');
      addItem.disabled=draft.items.length>=model.MAX_ITEMS_PER_LIST;
      addItem.onclick=()=>{
        if(draft.items.length>=model.MAX_ITEMS_PER_LIST){errorText='A list can contain up to '+model.MAX_ITEMS_PER_LIST+' items.';render();return;}
        draft.items.push({id:createId(),name:'',unit:'piece',defaultQuantities:[]});
        errorText='';
        render();
      };
      actions.appendChild(addItem);
    }
    const cancel=el('button',{type:'button',class:'btn secondary'},draft?'Cancel':'Done');
    cancel.onclick=onCancel;
    actions.appendChild(cancel);
    const save=el('button',{type:'button',class:'btn primary','data-testid':'custom-list-save'},saving?'Saving…':draft?'Save List':'Save Changes');
    save.disabled=saving;
    save.onclick=()=>{
      errorText='';
      let candidateLists=lists;
      if(draft){
        const cleanName=model.cleanName(draft.name);
        if(!cleanName){errorText='Enter a valid list name.';render();return;}
        if(draft.items.some(item=>!model.cleanName(item.name)||!model.unitDefinition(item.unit||'piece'))){
          errorText='Every item needs a valid name and measurement unit.';
          render();return;
        }
        if(new Set(draft.items.map(item=>item.id)).size!==draft.items.length){
          errorText='Each item must have a unique ID.';
          render();return;
        }
        let cleanList;
        try{
          cleanList=model.createList({...draft,name:cleanName});
        }catch(_error){
          errorText='Check the list name and item details before saving.';
          render();return;
        }
        candidateLists=lists.filter(item=>item.id!==cleanList.id).concat(cleanList);
      }

      let clean;
      try{
        clean=model.sanitizeData({lists:candidateLists,quantityPresets:presets});
      }catch(_error){
        errorText='Check the list names, item details and quantity presets.';
        render();return;
      }
      const expectedById=new Map(candidateLists.map(list=>[list.id,list]));
      const listsValid=clean.lists.length===candidateLists.length&&
        clean.lists.every(list=>{
          const expected=expectedById.get(list.id);
          if(!expected||list.items.length!==expected.items.length) return false;
          const expectedItemIds=new Set(expected.items.map(item=>item.id));
          return list.items.every(item=>expectedItemIds.has(item.id));
        });
      if(!listsValid){
        errorText='Check the list names and item details. Each item needs a valid name and unit.';
        render();return;
      }
      if(clean.quantityPresets.length!==presets.length){
        errorText='One or more quantity presets are invalid. Use a positive amount and a valid unit.';
        render();return;
      }

      saving=true;save.disabled=true;save.textContent='Saving…';
      Promise.resolve().then(()=>onSave(clean)).then(success=>{
        if(!success){saving=false;errorText='Could not save your changes. Review the entries and try again.';render();}
      }).catch(()=>{
        saving=false;errorText='Could not save your changes. Review the entries and try again.';
        render();
      });
    };
    actions.appendChild(save);
    root.appendChild(actions);
    if(typeof container.replaceChildren==='function')container.replaceChildren(root);
    else{container.innerHTML='';container.appendChild(root);}
    return {root,lists,presets,draft};
  }
  return render();
}
