'use strict';

const MAX_LISTS=50;
const MAX_ITEMS_PER_LIST=200;
const MAX_PRESETS=100;
const MAX_NAME_LENGTH=80;
const MAX_QUANTITIES_PER_ITEM=200;
const ID_RE=/^[A-Za-z0-9_-]{1,64}$/;
const NAME_RE=/^[\p{L}\p{N}][\p{L}\p{N} ._'’()&/-]{0,79}$/u;
const UNIT_RE=/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,23}$/u;

const UNIT_DEFINITIONS=Object.freeze({
  g:{dimension:'weight',baseUnit:'g',factor:1},
  kg:{dimension:'weight',baseUnit:'g',factor:1000},
  ml:{dimension:'volume',baseUnit:'ml',factor:1},
  l:{dimension:'volume',baseUnit:'ml',factor:1000},
  piece:{dimension:'count',baseUnit:'piece',factor:1},
  pieces:{dimension:'count',baseUnit:'piece',factor:1},
  dozen:{dimension:'count',baseUnit:'piece',factor:12},
  packet:{dimension:'packet',baseUnit:'packet',factor:1},
  packets:{dimension:'packet',baseUnit:'packet',factor:1},
  pack:{dimension:'pack',baseUnit:'pack',factor:1},
  packs:{dimension:'pack',baseUnit:'pack',factor:1},
  box:{dimension:'box',baseUnit:'box',factor:1},
  boxes:{dimension:'box',baseUnit:'box',factor:1},
  bottle:{dimension:'bottle',baseUnit:'bottle',factor:1},
  bottles:{dimension:'bottle',baseUnit:'bottle',factor:1},
  can:{dimension:'can',baseUnit:'can',factor:1},
  cans:{dimension:'can',baseUnit:'can',factor:1},
  bunch:{dimension:'bunch',baseUnit:'bunch',factor:1},
  bunches:{dimension:'bunch',baseUnit:'bunch',factor:1},
  bundle:{dimension:'bundle',baseUnit:'bundle',factor:1},
  bundles:{dimension:'bundle',baseUnit:'bundle',factor:1},
  loaf:{dimension:'loaf',baseUnit:'loaf',factor:1},
  loaves:{dimension:'loaf',baseUnit:'loaf',factor:1},
  slice:{dimension:'slice',baseUnit:'slice',factor:1},
  slices:{dimension:'slice',baseUnit:'slice',factor:1},
  tray:{dimension:'tray',baseUnit:'tray',factor:1},
  trays:{dimension:'tray',baseUnit:'tray',factor:1},
  roll:{dimension:'roll',baseUnit:'roll',factor:1},
  rolls:{dimension:'roll',baseUnit:'roll',factor:1},
  bag:{dimension:'bag',baseUnit:'bag',factor:1},
  bags:{dimension:'bag',baseUnit:'bag',factor:1},
  jar:{dimension:'jar',baseUnit:'jar',factor:1},
  jars:{dimension:'jar',baseUnit:'jar',factor:1}
});

const DEFAULT_QUANTITY_PRESETS=Object.freeze([
  ['preset-250g',250,'g'],['preset-500g',500,'g'],['preset-1kg',1,'kg'],
  ['preset-2kg',2,'kg'],['preset-50ml',50,'ml'],['preset-100ml',100,'ml'],
  ['preset-250ml',250,'ml'],['preset-500ml',500,'ml'],['preset-1l',1,'l'],
  ['preset-2l',2,'l'],['preset-1piece',1,'piece'],['preset-2pieces',2,'piece'],
  ['preset-6pieces',6,'piece'],['preset-12pieces',12,'piece'],
  ['preset-1packet',1,'packet'],['preset-2packets',2,'packet'],
  ['preset-1bunch',1,'bunch'],['preset-2bunches',2,'bunch']
].map(([id,amount,unit])=>Object.freeze({id,amount,unit})));

function cleanName(value){
  if(typeof value!=='string') return null;
  const name=value.trim().replace(/\s+/g,' ');
  return name.length>0&&name.length<=MAX_NAME_LENGTH&&NAME_RE.test(name)?name:null;
}
function cleanId(value){
  return typeof value==='string'&&ID_RE.test(value)?value:null;
}
function unitDefinition(unit){
  if(typeof unit!=='string') return null;
  const normalized=unit.trim().toLowerCase();
  if(Object.prototype.hasOwnProperty.call(UNIT_DEFINITIONS,normalized)){
    return UNIT_DEFINITIONS[normalized];
  }
  return UNIT_RE.test(normalized)
    ? {dimension:'custom:'+normalized,baseUnit:normalized,factor:1}
    : null;
}
function sanitizeQuantity(value){
  if(!value||typeof value!=='object'||Array.isArray(value)) return null;
  const amount=Number(value.amount);
  const unit=typeof value.unit==='string'?value.unit.trim().toLowerCase():'';
  if(!Number.isFinite(amount)||amount<=0||amount>1000000||
      Math.round(amount*1000)!==amount*1000||!unitDefinition(unit)) return null;
  return {amount,unit};
}
function sanitizeQuantities(value){
  if(!Array.isArray(value)) return [];
  const output=[];
  for(const quantity of value.slice(0,MAX_QUANTITIES_PER_ITEM)){
    const clean=sanitizeQuantity(quantity);
    if(clean) output.push(clean);
  }
  return output;
}
function sanitizePreset(value){
  if(!value||typeof value!=='object'||Array.isArray(value)) return null;
  const id=cleanId(value.id);
  const quantity=sanitizeQuantity(value);
  if(!id||!quantity) return null;
  return {id,amount:quantity.amount,unit:quantity.unit};
}
function sanitizePresets(value){
  if(!Array.isArray(value)) return DEFAULT_QUANTITY_PRESETS.map(item=>({...item}));
  const output=[],seen=new Set();
  for(const entry of value.slice(0,MAX_PRESETS)){
    const preset=sanitizePreset(entry);
    if(!preset||seen.has(preset.id)) continue;
    seen.add(preset.id);
    output.push(preset);
  }
  return output;
}
function sanitizeItem(value){
  if(!value||typeof value!=='object'||Array.isArray(value)) return null;
  const id=cleanId(value.id);
  const name=cleanName(value.name);
  if(!id||!name) return null;
  const rawDefault=value.defaultQuantities===undefined
    ? (value.defaultQuantity?[value.defaultQuantity]:[])
    : value.defaultQuantities;
  const defaultQuantities=sanitizeQuantities(rawDefault);
  const unit=typeof value.unit==='string'
    ? value.unit.trim().toLowerCase()
    : (defaultQuantities[0]&&defaultQuantities[0].unit)||'piece';
  if(!unitDefinition(unit)) return null;
  return {id,name,unit,defaultQuantities};
}
function sanitizeList(value){
  if(!value||typeof value!=='object'||Array.isArray(value)) return null;
  const id=cleanId(value.id),name=cleanName(value.name);
  if(!id||!name||!Array.isArray(value.items)||value.items.length>MAX_ITEMS_PER_LIST) return null;
  const items=[],seen=new Set();
  for(const raw of value.items){
    const item=sanitizeItem(raw);
    if(!item||seen.has(item.id)) return null;
    seen.add(item.id);
    items.push(item);
  }
  return {id,name,items};
}
function sanitizeData(value){
  const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const lists=[],seenLists=new Set();
  if(Array.isArray(source.lists)){
    for(const raw of source.lists.slice(0,MAX_LISTS)){
      const list=sanitizeList(raw);
      if(!list||seenLists.has(list.id)) continue;
      seenLists.add(list.id);
      lists.push(list);
    }
  }
  return {lists,quantityPresets:sanitizePresets(source.quantityPresets)};
}
function createList(draft){
  if(!draft||typeof draft!=='object'||Array.isArray(draft)) throw new TypeError('List details are required');
  const id=cleanId(draft.id),name=cleanName(draft.name);
  if(!id||!name) throw new TypeError('A valid list ID and name are required');
  const items=Array.isArray(draft.items)?draft.items.map(sanitizeItem):[];
  if(items.length>MAX_ITEMS_PER_LIST||items.some(item=>!item)) throw new TypeError('The list contains invalid items');
  if(new Set(items.map(item=>item.id)).size!==items.length) throw new TypeError('List item IDs must be unique');
  return {id,name,items};
}
function createItem(draft){
  const item=sanitizeItem(draft);
  if(!item) throw new TypeError('A valid item name and ID are required');
  return item;
}
function createPreset(draft){
  const preset=sanitizePreset(draft);
  if(!preset) throw new TypeError('A valid preset ID, quantity and unit are required');
  return preset;
}
function buildChecklist(list,selection){
  const cleanList=sanitizeList(list);
  if(!cleanList) throw new TypeError('A valid reusable list is required');
  const selected=selection&&typeof selection==='object'&&!Array.isArray(selection)?selection:{};
  const included=Array.isArray(selected.itemIds)?new Set(selected.itemIds):new Set();
  const quantities=selected.quantities&&typeof selected.quantities==='object'?selected.quantities:{};
  return cleanList.items.filter(item=>included.has(item.id)).map(item=>{
    const hasQuantity=Object.prototype.hasOwnProperty.call(quantities,item.id);
    const chosen=sanitizeQuantities(hasQuantity?quantities[item.id]:item.defaultQuantities);
    return {
      id:item.id,
      sourceItemId:item.id,
      name:item.name,
      quantities:chosen,
      ...(JSON.stringify(chosen)!==JSON.stringify(item.defaultQuantities)?{quantityOverride:true}:{}),
      completed:Boolean(selected.completedById&&
        Object.prototype.hasOwnProperty.call(selected.completedById,item.id)&&
        selected.completedById[item.id]===true)
    };
  });
}
function sanitizeChecklist(value){
  if(!Array.isArray(value)||value.length>MAX_ITEMS_PER_LIST) return [];
  const output=[],seen=new Set(),seenSourceItems=new Set();
  for(const raw of value){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)) continue;
    const sourceItemId=cleanId(raw.sourceItemId===undefined?raw.id:raw.sourceItemId);
    const id=cleanId(raw.id===undefined?sourceItemId:raw.id);
    const name=cleanName(raw.name);
    if(!sourceItemId||!id||!name||seen.has(id)||seenSourceItems.has(sourceItemId)) continue;
    seen.add(id);
    seenSourceItems.add(sourceItemId);
    output.push({
      id,sourceItemId,name,
      quantities:sanitizeQuantities(raw.quantities===undefined?[]:raw.quantities),
      ...(raw.quantityOverride===true?{quantityOverride:true}:{}),
      completed:raw.completed===true
    });
  }
  return output;
}
function synchronizeChecklist(taskItems,list,knownTemplateItemIds){
  const cleanList=sanitizeList(list);
  if(!cleanList) return sanitizeChecklist(taskItems);
  const cleanItems=sanitizeChecklist(taskItems);
  const existing=new Map(cleanItems.map(item=>[item.sourceItemId,item]));
  const knownIds=new Set(Array.isArray(knownTemplateItemIds)
    ?knownTemplateItemIds.filter(cleanId)
    :cleanItems.map(item=>item.sourceItemId));
  // Items that were present in the template but deliberately not selected
  // remain excluded. New template items flow into linked pending occurrences.
  return cleanList.items.filter(source=>
    existing.has(source.id)||!knownIds.has(source.id)
  ).map(source=>{
    const prior=existing.get(source.id);
    return {
      id:source.id,sourceItemId:source.id,name:source.name,
      quantities:prior&&prior.quantityOverride
        ?prior.quantities.map(item=>({...item}))
        :source.defaultQuantities.map(item=>({...item})),
      ...(prior&&prior.quantityOverride?{quantityOverride:true}:{}),
      completed:prior?prior.completed:false
    };
  });
}
function quantityTotals(quantities){
  const totals=new Map();
  for(const raw of sanitizeQuantities(quantities)){
    const definition=unitDefinition(raw.unit);
    const key=definition.dimension;
    const current=totals.get(key)||{amount:0,unit:definition.baseUnit};
    current.amount+=raw.amount*definition.factor;
    totals.set(key,current);
  }
  return Array.from(totals.values()).map(total=>{
    let amount=Number(total.amount.toFixed(3)),unit=total.unit;
    if(unit==='g'&&amount>=1000){amount/=1000;unit='kg';}
    if(unit==='ml'&&amount>=1000){amount/=1000;unit='l';}
    return {amount,unit};
  });
}
function formatQuantity(quantity){
  const clean=sanitizeQuantity(quantity);
  if(!clean) return '';
  const definitions={
    piece:['pc','pcs'],pieces:['pc','pcs'],
    packet:['packet','packets'],packets:['packet','packets'],
    pack:['pack','packs'],packs:['pack','packs'],
    box:['box','boxes'],boxes:['box','boxes'],
    bottle:['bottle','bottles'],bottles:['bottle','bottles'],
    can:['can','cans'],cans:['can','cans'],
    bunch:['bunch','bunches'],bunches:['bunch','bunches'],
    bundle:['bundle','bundles'],bundles:['bundle','bundles'],
    loaf:['loaf','loaves'],loaves:['loaf','loaves'],
    slice:['slice','slices'],slices:['slice','slices'],
    tray:['tray','trays'],trays:['tray','trays'],
    roll:['roll','rolls'],rolls:['roll','rolls'],
    bag:['bag','bags'],bags:['bag','bags'],
    jar:['jar','jars'],jars:['jar','jars']
  };
  const fixed={g:'g',kg:'kg',ml:'ml',l:'L',dozen:'dozen'};
  const hasOwn=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const label=hasOwn(fixed,clean.unit)?fixed[clean.unit]:(
    hasOwn(definitions,clean.unit)
      ? definitions[clean.unit][clean.amount===1?0:1]
      : clean.unit
  );
  return String(clean.amount)+' '+label;
}
function formatQuantityTotal(quantities){
  return quantityTotals(quantities).map(formatQuantity).join(' + ');
}

export const CustomListModel=Object.freeze({
  MAX_LISTS,MAX_ITEMS_PER_LIST,MAX_PRESETS,MAX_NAME_LENGTH,MAX_QUANTITIES_PER_ITEM,
  DEFAULT_QUANTITY_PRESETS,UNIT_DEFINITIONS,cleanName,unitDefinition,
  sanitizeQuantity,sanitizeQuantities,sanitizePreset,sanitizePresets,
  sanitizeItem,sanitizeList,sanitizeData,createList,createItem,createPreset,
  buildChecklist,sanitizeChecklist,synchronizeChecklist,
  quantityTotals,formatQuantity,formatQuantityTotal
});
