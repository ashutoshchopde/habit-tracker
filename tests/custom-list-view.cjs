'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');

let renderCustomListManager,CustomListModel;
const ready=Promise.all([
  import('../src/views/custom-list-view.mjs'),
  import('../src/models/custom-list-model.mjs')
]).then(([view,model])=>{
  ({renderCustomListManager}=view);
  ({CustomListModel}=model);
});

function node(tag,attributes={},...children){
  const item={
    tag,attributes:{...attributes},children:[],listeners:Object.create(null),
    value:attributes.value===undefined?'':String(attributes.value),
    disabled:Boolean(attributes.disabled),
    appendChild(child){this.children.push(child);return child;},
    replaceChildren(...next){this.children=next;},
    addEventListener(name,callback){this.listeners[name]=callback;},
    setAttribute(name,value){this.attributes[name]=String(value);},
    getAttribute(name){return this.attributes[name]??null;},
    get textContent(){return this.children.map(child=>typeof child==='string'?child:child.textContent||'').join('');},
    set textContent(value){this.children=[String(value)];}
  };
  for(const [name,value] of Object.entries(attributes)){
    if(name.startsWith('on')&&typeof value==='function')item[name]=value;
  }
  for(const child of children)item.appendChild(child);
  return item;
}
function walk(root,predicate,found=[]){
  if(predicate(root))found.push(root);
  for(const child of root.children||[])if(child&&typeof child==='object')walk(child,predicate,found);
  return found;
}
function harness(data){
  const host=node('div'),calls=[],ids=['new-list','new-item'];
  let next=0;
  const context={
    el:node,model:CustomListModel,data,
    createId:()=>ids[next++]||('generated-'+next),
    onCancel:()=>calls.push('cancel'),
    onSave:value=>{calls.push(value);return true;}
  };
  return {host,calls,context,render:()=>renderCustomListManager(host,context)};
}
const click=(root,label)=>walk(root,item=>item.tag==='button'&&item.getAttribute('data-testid')===label)[0];
const input=(root,label)=>walk(root,item=>item.tag==='input'&&item.getAttribute('aria-label')===label)[0];
const saveButton=root=>{
  const actions=walk(root,item=>item.attributes.class==='custom-list-manager-actions')[0];
  return (actions?.children||[]).filter(item=>item&&item.tag==='button').at(-1);
};
const cancelButton=root=>walk(root,item=>item.tag==='button'&&item.attributes.class==='btn secondary'&&item.textContent==='Cancel')[0];

test('manager opens with saved list names and an Add List action',async()=>{
  await ready;
  const h=harness({lists:[{id:'groceries',name:'Groceries',items:[
    {id:'rice',name:'Rice',unit:'kg',defaultQuantities:[]}
  ]}],quantityPresets:[]});
  h.render();
  assert.ok(h.host.textContent.includes('Groceries'));
  assert.ok(click(h.host,'custom-list-add-list'));
  assert.ok(walk(h.host,item=>item.tag==='button'&&item.getAttribute('data-testid')==='custom-list-edit').length);
});

test('Add List opens the editor and saves names, items and units without default quantities',async()=>{
  await ready;
  const h=harness({lists:[],quantityPresets:[]});
  h.render();
  click(h.host,'custom-list-add-list').onclick();
  assert.ok(h.host.textContent.includes('New List'));
  const name=input(h.host,'List name');
  name.value='Weekly groceries';
  name.listeners.input();
  click(h.host,'custom-list-add-item').onclick();
  const itemName=input(h.host,'Item name');
  itemName.value='Milk';
  itemName.listeners.input();
  const unit=walk(h.host,item=>item.tag==='select'&&item.getAttribute('aria-label')==='Measurement unit')[0];
  unit.value='ml';
  unit.listeners.change();
  saveButton(h.host).onclick();
  await new Promise(resolve=>setImmediate(resolve));
  const saved=h.calls.find(value=>value&&value.lists);
  assert.ok(saved,'Save callback did not receive a payload. Editor: '+h.host.textContent);
  assert.deepEqual(saved.lists,[{
    id:'new-list',name:'Weekly groceries',items:[{
      id:'new-item',name:'Milk',unit:'ml',defaultQuantities:[]
    }]
  }]);
});

test('selecting a saved list opens the same editor with its existing values',async()=>{
  await ready;
  const h=harness({lists:[{id:'pantry',name:'Pantry',items:[
    {id:'flour',name:'Flour',unit:'kg',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]}],quantityPresets:[]});
  h.render();
  walk(h.host,item=>item.tag==='button'&&item.getAttribute('data-testid')==='custom-list-edit')[0].onclick();
  assert.ok(h.host.textContent.includes('Edit List'));
  assert.equal(input(h.host,'List name').value,'Pantry');
  const unit=walk(h.host,item=>item.tag==='select'&&item.getAttribute('aria-label')==='Measurement unit')[0];
  assert.equal(unit.value,'kg');
  assert.ok(click(h.host,'custom-list-add-item'));
});

test('Cancel closes the modal without saving and the fixed action area includes Add Item',async()=>{
  await ready;
  const h=harness({lists:[],quantityPresets:[]});
  h.render();
  click(h.host,'custom-list-add-list').onclick();
  const actions=walk(h.host,item=>item.attributes.class==='custom-list-manager-actions')[0];
  assert.ok(actions);
  assert.ok(walk(actions,item=>item.tag==='button'&&item.getAttribute('data-testid')==='custom-list-add-item').length);
  cancelButton(actions).onclick();
  assert.deepEqual(h.calls,['cancel']);
});

test('changing a legacy item unit removes its old default quantities',async()=>{
  await ready;
  const h=harness({lists:[{id:'pantry',name:'Pantry',items:[
    {id:'flour',name:'Flour',unit:'kg',defaultQuantities:[{amount:1,unit:'kg'}]}
  ]}],quantityPresets:[]});
  h.render();
  walk(h.host,item=>item.tag==='button'&&item.getAttribute('data-testid')==='custom-list-edit')[0].onclick();
  const unit=walk(h.host,item=>item.tag==='select'&&item.getAttribute('aria-label')==='Measurement unit')[0];
  unit.value='g';
  unit.listeners.change();
  saveButton(h.host).onclick();
  await new Promise(resolve=>setImmediate(resolve));
  const saved=h.calls.find(value=>value&&value.lists);
  assert.ok(saved,'Legacy list save callback did not receive a payload. Editor: '+h.host.textContent);
  assert.equal(saved.lists[0].items[0].unit,'g');
  assert.deepEqual(saved.lists[0].items[0].defaultQuantities,[]);
});


test('editor rejects markup-shaped list names and item names before persistence',async()=>{
  await ready;
  const attacks=['<script>alert(1)</script>','"><img src=x onerror=alert(1)>'];

  for(const attack of attacks){
    const listHarness=harness({lists:[],quantityPresets:[]});
    listHarness.render();
    click(listHarness.host,'custom-list-add-list').onclick();
    const listName=input(listHarness.host,'List name');
    listName.value=attack;
    listName.listeners.input();
    saveButton(listHarness.host).onclick();
    assert.equal(listHarness.calls.some(value=>value&&value.lists),false,
      'A markup-shaped list name must never reach the persistence callback');
    assert.ok(listHarness.host.textContent.includes('Enter a valid list name.'));

    const itemHarness=harness({lists:[],quantityPresets:[]});
    itemHarness.render();
    click(itemHarness.host,'custom-list-add-list').onclick();
    const safeListName=input(itemHarness.host,'List name');
    safeListName.value='Safe groceries';
    safeListName.listeners.input();
    click(itemHarness.host,'custom-list-add-item').onclick();
    const itemName=input(itemHarness.host,'Item name');
    itemName.value=attack;
    itemName.listeners.input();
    saveButton(itemHarness.host).onclick();
    assert.equal(itemHarness.calls.some(value=>value&&value.lists),false,
      'A markup-shaped item name must never reach the persistence callback');
    assert.ok(itemHarness.host.textContent.includes(
      'Every item needs a valid name and measurement unit.'
    ));
  }
});

test('invalid quantity presets reject a new list without persisting the draft',async()=>{
  await ready;
  const h=harness({lists:[],quantityPresets:[]});
  h.render();
  const addPreset=walk(h.host,item=>
    item.tag==='button'&&item.attributes.class==='btn secondary custom-list-add-preset'
  )[0];
  addPreset.onclick();
  const amount=input(h.host,'Preset amount');
  amount.value='0';
  amount.listeners.input();

  click(h.host,'custom-list-add-list').onclick();
  const listName=input(h.host,'List name');
  listName.value='Weekly groceries';
  listName.listeners.input();
  click(h.host,'custom-list-add-item').onclick();
  const itemName=input(h.host,'Item name');
  itemName.value='Rice';
  itemName.listeners.input();
  saveButton(h.host).onclick();
  await new Promise(resolve=>setImmediate(resolve));

  assert.equal(h.calls.some(value=>value&&value.lists),false);
  assert.ok(h.host.textContent.includes('One or more quantity presets are invalid.'));
});

test('custom list sanitization is matched by stable IDs rather than array order',async()=>{
  await ready;
  const h=harness({
    lists:[{id:'existing',name:'Existing',items:[{id:'one',name:'One',unit:'piece',defaultQuantities:[]}]}],
    quantityPresets:[]
  });
  h.context.model={
    ...CustomListModel,
    sanitizeData(value){
      const clean=CustomListModel.sanitizeData(value);
      return {...clean,lists:clean.lists.slice().reverse()};
    }
  };
  h.render();
  click(h.host,'custom-list-add-list').onclick();
  const name=input(h.host,'List name');
  name.value='New list';
  name.listeners.input();
  click(h.host,'custom-list-add-item').onclick();
  const itemName=input(h.host,'Item name');
  itemName.value='New item';
  itemName.listeners.input();
  saveButton(h.host).onclick();
  await new Promise(resolve=>setImmediate(resolve));
  const saved=h.calls.find(value=>value&&value.lists);
  assert.ok(saved,'A valid reordered sanitized result should be saved');
  assert.deepEqual(saved.lists.map(list=>list.id),['new-list','existing']);
});

test('custom list editor catches model creation errors before saving',async()=>{
  await ready;
  const h=harness({lists:[],quantityPresets:[]});
  h.context.model={...CustomListModel,createList(){throw new Error('model failure');}};
  h.render();
  click(h.host,'custom-list-add-list').onclick();
  const name=input(h.host,'List name');
  name.value='Valid name';
  name.listeners.input();
  saveButton(h.host).onclick();
  assert.equal(h.calls.some(value=>value&&value.lists),false);
  assert.ok(h.host.textContent.includes('Check the list name and item details before saving.'));
});
