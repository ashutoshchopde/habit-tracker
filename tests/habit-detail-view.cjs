'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');

let HabitDetailView;
const viewReady=import('../src/views/habit-detail-view.mjs').then(module=>{
  HabitDetailView=module;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await viewReady;
  return callback();
});

class FakeNode{
  constructor(tag,attributes={},children=[]){
    this.tagName=tag;
    this.attributes={...attributes};
    this.children=[];
    this.style={};
    this.disabled=Boolean(attributes.disabled);
    this.hidden=Boolean(attributes.hidden);
    this.value='';
    this.focused=false;
    this.onclick=attributes.onclick||null;
    this.classNames=new Set(String(attributes.class||'').split(/\s+/).filter(Boolean));
    this.classList={
      toggle:(name,force)=>{
        const enabled=force===undefined?!this.classNames.has(name):Boolean(force);
        if(enabled)this.classNames.add(name);else this.classNames.delete(name);
        this.attributes.class=[...this.classNames].join(' ');
        return enabled;
      },
      contains:name=>this.classNames.has(name)
    };
    for(const child of children)this.appendChild(child);
  }
  appendChild(child){this.children.push(child);return child;}
  replaceChildren(...children){this.children=children;}
  set innerHTML(_value){this.children=[];}
  get innerHTML(){return '';}
  setAttribute(name,value){this.attributes[name]=String(value);}
  getAttribute(name){return this.attributes[name]??null;}
  focus(){this.focused=true;}
  get textContent(){return this.children.map(child=>child instanceof FakeNode?child.textContent:String(child)).join('');}
}
function createHarness(){
  const el=(tag,attributes,...children)=>new FakeNode(tag,attributes,children);
  const root=new FakeNode('main');
  const all=(node,predicate,result=[])=>{
    if(predicate(node))result.push(node);
    for(const child of node.children||[])if(child instanceof FakeNode)all(child,predicate,result);
    return result;
  };
  return {view:HabitDetailView,el,root,all};
}

test('Habit Detail View exposes its named ESM renderers',()=>{
  assert.equal(typeof HabitDetailView.renderTrackingEntry,'function');
  assert.equal(typeof HabitDetailView.renderQuickBackfill,'function');
});

test('tracking entry view renders measured summary, quick presets and manual input',()=>{
  const h=createHarness(),calls=[];
  const controls=h.view.renderTrackingEntry(h.root,{
    el:h.el,
    habit:{id:'pages',name:'Read pages',unit:'pages'},
    progress:{current:10,target:100,complete:false},
    isTimer:false,
    favorites:[],
    formatTrackingAmount:value=>String(value),
    onCancel:()=>calls.push('cancel'),
    onSubmit:value=>calls.push(['submit',value]),
    onSaveFavorite:value=>calls.push(['save',value]),
    onRemoveFavorite:value=>calls.push(['remove',value]),
    getFavorites:()=>[]
  });
  assert.match(h.root.textContent,/Read pages/);
  assert.match(h.root.textContent,/10 \/ 100 pages/);
  assert.equal(controls.presetButtons.length,3);
  controls.presetButtons[1].onclick();
  assert.deepEqual(calls[0],['submit',50]);
  controls.input.value='12.5';
  controls.addButton.onclick();
  assert.deepEqual(calls[1],['submit',12.5]);
});

test('timer view converts manual minutes into seconds and presents timer-specific instructions',()=>{
  const h=createHarness(),calls=[];
  const controls=h.view.renderTrackingEntry(h.root,{
    el:h.el,
    habit:{id:'timer',name:'Meditate',unit:'minutes'},
    progress:{current:120,target:900,complete:false},
    isTimer:true,
    favorites:[],
    formatTrackingAmount:(value,type)=>type==='timer'?String(value/60):String(value),
    onCancel:()=>{},
    onSubmit:value=>calls.push(value),
    onSaveFavorite:async()=> 'saved',
    onRemoveFavorite:async()=>true,
    getFavorites:()=>[]
  });
  assert.match(h.root.textContent,/Enter elapsed minutes/);
  controls.input.value='15';
  controls.addButton.onclick();
  assert.equal(calls[0],900);
});

test('favourites refresh after add and remove and delegate to controller callbacks',async()=>{
  const h=createHarness(),calls=[];
  let favorites=[];
  const controls=h.view.renderTrackingEntry(h.root,{
    el:h.el,
    habit:{id:'pages',name:'Read pages',unit:'pages'},
    progress:{current:0,target:100,complete:false},
    isTimer:false,
    favorites:[],
    formatTrackingAmount:value=>String(value),
    onCancel:()=>{},
    onSubmit:value=>calls.push(['submit',value]),
    onSaveFavorite:async value=>{calls.push(['save',value]);favorites=[value];return 'saved';},
    onRemoveFavorite:async value=>{calls.push(['remove',value]);favorites=[];return true;},
    getFavorites:()=>favorites
  });
  controls.input.value='25';
  await controls.saveFavoriteButton.onclick();
  assert.equal(controls.favoriteSection.hidden,false);
  assert.match(controls.favoriteSection.textContent,/25 pages/);
  const remove=h.all(controls.favoriteSection,node=>node.tagName==='button'&&node.classNames.has('quick-log-favorite-remove'))[0];
  await remove.onclick();
  assert.equal(controls.favoriteSection.hidden,true);
  assert.deepEqual(calls,[['save',25],['remove',25]]);
});

test('quick backfill view toggles a binary row in place without rerendering the sheet',()=>{
  const h=createHarness(),calls=[];
  const context={
    el:h.el,
    rows:[{habit:{id:'walk',name:'Walk',color:'#AABBCC'},tracked:false,done:false}],
    makeAvatar:()=>new FakeNode('span',{},['avatar']),
    checkmarkSvg:()=>new FakeNode('svg'),
    contrastTextColor:()=> '#000',
    onCancel:()=>calls.push('cancel'),
    onToggle:(id,done)=>{calls.push([id,done]);return !done;},
    onOpenTracking:id=>calls.push(['track',id])
  };
  const controls=h.view.renderQuickBackfill(h.root,context);
  const check=controls.controls[0].button;
  assert.equal(check.getAttribute('aria-pressed'),'false');
  check.onclick();
  assert.equal(check.getAttribute('aria-pressed'),'true');
  assert.ok(check.classList.contains('on'));
  assert.deepEqual(calls,[['walk',false]]);
});

test('quick backfill view delegates measured rows to the tracking entry action',()=>{
  const h=createHarness(),calls=[];
  const controls=h.view.renderQuickBackfill(h.root,{
    el:h.el,
    rows:[{habit:{id:'pages',name:'Read pages'},tracked:true,detail:'10 / 100 pages'}],
    makeAvatar:()=>new FakeNode('span'),
    checkmarkSvg:()=>new FakeNode('svg'),
    contrastTextColor:()=> '#000',
    onCancel:()=>{},
    onToggle:()=>false,
    onOpenTracking:id=>calls.push(id)
  });
  controls.controls[0].button.onclick();
  assert.deepEqual(calls,['pages']);
  assert.match(h.root.textContent,/10 \/ 100 pages/);
});

test('view rejects missing context and malformed rows',()=>{
  const h=createHarness();
  assert.throws(()=>h.view.renderTrackingEntry(h.root,{}),/Habit detail view requires an element factory/);
  assert.throws(()=>h.view.renderQuickBackfill(h.root,{
    el:h.el,rows:null,makeAvatar:()=>{},contrastTextColor:()=> '#000',onCancel:()=>{},onToggle:()=>false,onOpenTracking:()=>{},checkmarkSvg:()=>{}
  }),/Quick backfill requires rows/);
});

test('tracking handlers enforce the same upper bounds as the input max attribute',async()=>{
  const h=createHarness(),calls=[];
  const quantitative=h.view.renderTrackingEntry(h.root,{
    el:h.el,
    habit:{id:'pages',name:'Read pages',unit:'pages'},
    progress:{current:0,target:100,complete:false},
    isTimer:false,
    favorites:[],
    formatTrackingAmount:value=>String(value),
    onCancel:()=>{},
    onSubmit:value=>calls.push(['submit',value]),
    onSaveFavorite:async value=>{calls.push(['favorite',value]);return 'saved';},
    onRemoveFavorite:async()=>true,
    getFavorites:()=>[],
    onInvalidAmount:()=>calls.push(['invalid-amount']),
    onInvalidFavoriteInput:()=>calls.push(['invalid-favorite'])
  });
  assert.equal(quantitative.input.attributes.max,'1000000000');
  quantitative.input.value='1000000001';
  quantitative.addButton.onclick();
  assert.deepEqual(calls,[['invalid-amount']]);
  quantitative.input.value='1000000001';
  await quantitative.saveFavoriteButton.onclick();
  assert.deepEqual(calls,[['invalid-amount'],['invalid-favorite']]);

  const timerCalls=[];
  const timer=h.view.renderTrackingEntry(h.root,{
    el:h.el,
    habit:{id:'timer',name:'Meditate',unit:'minutes'},
    progress:{current:86370,target:86400,complete:false},
    isTimer:true,
    favorites:[],
    formatTrackingAmount:value=>String(value),
    onCancel:()=>{},
    onSubmit:value=>timerCalls.push(['submit',value]),
    onSaveFavorite:async value=>{timerCalls.push(['favorite',value]);return 'saved';},
    onRemoveFavorite:async()=>true,
    getFavorites:()=>[31],
    onInvalidAmount:()=>timerCalls.push(['invalid-amount']),
    onInvalidFavoriteInput:()=>timerCalls.push(['invalid-favorite'])
  });
  assert.equal(timer.input.attributes.max,'0.5');
  timer.input.value='1';
  timer.addButton.onclick();
  await timer.saveFavoriteButton.onclick();
  const savedFavourite=h.all(timer.favoriteSection,node=>
    node.tagName==='button'&&node.classNames.has('quick-log-preset')
  )[0];
  savedFavourite.onclick();
  assert.deepEqual(timerCalls,[
    ['invalid-amount'],
    ['invalid-favorite'],
    ['invalid-amount']
  ]);
});
