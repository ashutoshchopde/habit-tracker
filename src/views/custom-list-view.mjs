'use strict';

function quantityText(quantities){
  return (Array.isArray(quantities)?quantities:[])
    .map(item=>String(item.amount)+' '+item.unit).join(', ');
}
function parseQuantityText(value,model){
  if(typeof value!=='string'||!value.trim()) return [];
  const parsed=value.split(',').map(entry=>{
    const match=/^\s*(\d+(?:\.\d{1,3})?)\s+([\p{L}\p{N} ._-]{1,24})\s*$/u.exec(entry);
    return match?{amount:Number(match[1]),unit:match[2].trim().toLowerCase()}:null;
  });
  if(parsed.some(item=>item===null))return null;
  const clean=model.sanitizeQuantities(parsed);
  return clean.length===parsed.length?clean:null;
}
function createInput(el,attrs,value){
  const input=el('input',attrs);
  input.value=value===undefined?'':String(value);
  return input;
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
  let lists=source.lists.map(list=>({
    ...list,items:list.items.map(item=>({...item,defaultQuantities:item.defaultQuantities.map(q=>({...q}))}))
  }));
  let presets=source.quantityPresets.map(item=>({...item}));
  let errorText='';
  let saving=false;
  const invalidQuantityItems=new Set();

  function render(){
    const root=el('div',{class:'custom-list-manager','aria-label':'Manage reusable lists'});
    root.appendChild(el('div',{class:'sheet-header'},
      el('button',{class:'sheet-btn',type:'button',onclick:onCancel},'Done'),
      el('div',{class:'sheet-title'},'Reusable Lists')));
    root.appendChild(el('p',{class:'habit-meta'},'Create reusable checklists and quantity options for your To-Do tasks. Changes update linked pending recurring tasks immediately.'));
    const listsHeading=el('div',{class:'section-header'},'My Lists');
    root.appendChild(listsHeading);
    for(const list of lists){
      const card=el('section',{class:'grouped custom-list-editor-card'});
      const name=createInput(el,{type:'text',maxlength:'80','aria-label':'List name'},list.name);
      name.addEventListener('input',()=>{list.name=name.value;});
      const listHeader=el('div',{class:'custom-list-editor-heading'},name,
        el('button',{type:'button',class:'todo-stop-button','aria-label':'Delete list '+list.name},'Delete'));
      listHeader.children[1].onclick=()=>{
        lists=lists.filter(item=>item.id!==list.id);
        render();
      };
      card.appendChild(listHeader);
      card.appendChild(el('div',{class:'habit-meta'},list.items.length+' items'));
      for(const item of list.items){
        const row=el('div',{class:'custom-list-item-editor'});
        const itemName=createInput(el,{type:'text',maxlength:'80','aria-label':'Item name'},item.name);
        itemName.addEventListener('input',()=>{item.name=itemName.value;});
        const quantities=createInput(el,{type:'text',maxlength:'240','aria-label':'Default quantities for '+item.name,placeholder:'250 g, 500 g'},quantityText(item.defaultQuantities));
        quantities.addEventListener('input',()=>{
          const parsed=parseQuantityText(quantities.value,model);
          if(parsed===null){
            invalidQuantityItems.add(item.id);
            errorText='Use valid positive quantities such as 250 g, 1 kg or 2 bunches.';
            return;
          }
          item.defaultQuantities=parsed;
          invalidQuantityItems.delete(item.id);
          if(!invalidQuantityItems.size)errorText='';
        });
        const remove=el('button',{type:'button',class:'todo-stop-button','aria-label':'Remove '+item.name},'Remove');
        remove.onclick=()=>{list.items=list.items.filter(entry=>entry.id!==item.id);render();};
        row.appendChild(itemName);row.appendChild(quantities);row.appendChild(remove);
        card.appendChild(row);
      }
      const addItem=el('button',{type:'button',class:'btn secondary custom-list-add-item'},'Add item');
      addItem.onclick=()=>{
        if(list.items.length>=model.MAX_ITEMS_PER_LIST){errorText='A list can contain up to '+model.MAX_ITEMS_PER_LIST+' items.';render();return;}
        list.items.push({id:createId(),name:'New item',defaultQuantities:[]});
        render();
      };
      card.appendChild(addItem);
      root.appendChild(card);
    }
    const addList=el('button',{type:'button',class:'btn secondary custom-list-add-list'},'＋ Create list');
    addList.onclick=()=>{
      if(lists.length>=model.MAX_LISTS){errorText='You can create up to '+model.MAX_LISTS+' lists.';render();return;}
      lists.push({id:createId(),name:'New list',items:[]});
      render();
    };
    root.appendChild(addList);

    root.appendChild(el('div',{class:'section-header'},'Quantity Presets'));
    root.appendChild(el('p',{class:'habit-meta'},'Choose one or more presets for an item. Compatible units are totalled; other units are shown separately.'));
    const presetGroup=el('div',{class:'grouped custom-list-presets'});
    for(const preset of presets){
      const row=el('div',{class:'custom-list-preset-row'});
      const amount=createInput(el,{type:'number',min:'0.001',max:'1000000',step:'0.001','aria-label':'Preset amount'},preset.amount);
      const unit=createInput(el,{type:'text',maxlength:'24','aria-label':'Preset unit',placeholder:'g, kg, ml, L, piece, packet, bunch'},preset.unit);
      amount.addEventListener('input',()=>{preset.amount=Number(amount.value);});
      unit.addEventListener('input',()=>{preset.unit=unit.value.trim().toLowerCase();});
      const remove=el('button',{type:'button',class:'todo-stop-button','aria-label':'Remove quantity preset'},'Remove');
      remove.onclick=()=>{presets=presets.filter(item=>item.id!==preset.id);render();};
      row.appendChild(amount);row.appendChild(unit);row.appendChild(remove);
      presetGroup.appendChild(row);
    }
    root.appendChild(presetGroup);
    const addPreset=el('button',{type:'button',class:'btn secondary custom-list-add-preset'},'＋ Add quantity preset');
    addPreset.onclick=()=>{
      if(presets.length>=model.MAX_PRESETS){errorText='You can configure up to '+model.MAX_PRESETS+' presets.';render();return;}
      presets.push({id:createId(),amount:1,unit:'piece'});
      render();
    };
    root.appendChild(addPreset);

    const errors=el('p',{class:'todo-field-error',role:'alert','aria-live':'polite'});
    errors.textContent=errorText;
    root.appendChild(errors);
    const actions=el('div',{class:'todo-form-actions'});
    const cancel=el('button',{type:'button',class:'btn secondary'},'Cancel');
    cancel.onclick=onCancel;
    const save=el('button',{type:'button',class:'btn primary'},saving?'Saving…':'Save changes');
    save.disabled=saving;
    save.onclick=()=>{
      errorText='';
      const clean=model.sanitizeData({lists,quantityPresets:presets});
      const currentItemIds=new Set(lists.flatMap(list=>list.items.map(item=>item.id)));
      for(const itemId of invalidQuantityItems){
        if(!currentItemIds.has(itemId))invalidQuantityItems.delete(itemId);
      }
      if(invalidQuantityItems.size){
        errorText='One or more default quantities are invalid. Use positive amounts with units, separated by commas.';
        render();return;
      }
      if(clean.lists.length!==lists.length||clean.lists.some((list,index)=>list.items.length!==lists[index].items.length)){
        errorText='Check list names, item names and quantities. Each item needs a unique valid name and ID.';
        render();return;
      }
      if(clean.quantityPresets.length!==presets.length){
        errorText='One or more quantity presets are invalid. Use a positive amount and a valid unit.';
        render();return;
      }
      saving=true;save.disabled=true;save.textContent='Saving…';
      Promise.resolve(onSave(clean)).then(success=>{
        if(!success){saving=false;errorText='Could not save your changes. Review the entries and try again.';render();}
      }).catch(()=>{
        saving=false;errorText='Could not save your changes. Review the entries and try again.';render();
      });
    };
    actions.appendChild(cancel);actions.appendChild(save);
    root.appendChild(actions);
    if(typeof container.replaceChildren==='function')container.replaceChildren(root);
    else {container.innerHTML='';container.appendChild(root);}
    return {root,lists,presets};
  }
  return render();
}
