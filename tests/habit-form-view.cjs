'use strict';

const { test:nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
let habitFormViewModule;
const viewModuleReady=import('../src/views/habit-form-view.mjs').then(module=>{
  habitFormViewModule=module;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await viewModuleReady;
  return callback();
});

function createNode(tag,attributes = {},...children){
  const node = {
    tag,
    attributes:{...attributes},
    children:[],
    listeners:Object.create(null),
    dataset:{},
    classNames:new Set(String(attributes.class || '').split(/\s+/).filter(Boolean)),
    addEventListener(name,callback){ this.listeners[name] = callback; },
    appendChild(child){
      if (child && typeof child === 'object') child.parentNode = this;
      this.children.push(child);
      return child;
    },
    setAttribute(name,value){ this.attributes[name] = String(value); },
    getAttribute(name){ return this.attributes[name] ?? null; },
    removeAttribute(name){ delete this.attributes[name]; },
    get textContent(){
      return this.children.map(child =>
        typeof child === 'string' ? child : child?.textContent || ''
      ).join('');
    }
  };
  node.classList = {
    add(name){ node.classNames.add(name); },
    remove(name){ node.classNames.delete(name); },
    contains(name){ return node.classNames.has(name); },
    toggle(name,force){
      const enabled = force === undefined ? !node.classNames.has(name) : !!force;
      if (enabled) node.classNames.add(name);
      else node.classNames.delete(name);
      return enabled;
    }
  };
  for (const [name,value] of Object.entries(attributes)){
    if (name === 'class') node.className = value;
    else node[name] = value;
  }
  for (const child of children) node.appendChild(child);
  return node;
}

function walk(node,predicate,matches = []){
  if (predicate(node)) matches.push(node);
  for (const child of node.children || []){
    if (child && typeof child === 'object') walk(child,predicate,matches);
  }
  return matches;
}

function createHarness(){
  const container = createNode('div');
  const modalSheet = {
    dataset:{},
    classNames:new Set(),
    classList:{
      add(name){ modalSheet.classNames.add(name); },
      contains(name){ return modalSheet.classNames.has(name); }
    }
  };
  const calls = [];
  const context = {
    el:createNode,
    isEdit:false,
    draft:{name:''},
    modalSheet,
    onCancel:() => calls.push('cancel')
  };
  return {view:habitFormViewModule,container,modalSheet,context,calls};
}

test('Habit Form view exposes a narrow sheet chrome API and validates dependencies',()=>{
  const {view,context,container} = createHarness();
  assert.equal(typeof view.renderSheetChrome,'function');
  assert.equal(typeof view.renderSummary,'function');
  assert.equal(typeof view.renderSchedulePanel,'function');
  assert.equal(typeof view.renderTimePanel,'function');
  assert.equal(typeof view.renderCategoryPanel,'function');
  assert.equal(typeof view.renderTrackingPanel,'function');
  assert.throws(() => view.renderSheetChrome(container,null),/application context/);
  assert.throws(() => view.renderSheetChrome(container,{...context,isEdit:undefined}),/requires isEdit/);
  assert.throws(() => view.renderSheetChrome(container,{...context,el:null}),/requires el/);
});

test('new Habit Form sheet renders the accessible header, save/cancel controls and bounded name input',()=>{
  const {view,context,container,modalSheet,calls} = createHarness();
  const result = view.renderSheetChrome(container,context);
  assert.equal(modalSheet.dataset.sheetDetent,'medium');
  assert.equal(modalSheet.classList.contains('has-detents'),true);

  const title = walk(container,node => node.classList?.contains('sheet-title'))[0];
  const save = result.saveButton;
  const cancel = result.cancelButton;
  const label = walk(container,node => node.tag === 'label')[0];
  const name = result.nameInput;

  assert.equal(title.textContent,'New Habit');
  assert.equal(save.textContent,'Save');
  assert.equal(save.getAttribute('type'),'button');
  assert.equal(result.actionFooter.classList.contains('habit-form-actions'),true);
  assert.equal(result.actionFooter.children[0],cancel);
  assert.equal(result.actionFooter.children[1],save);
  assert.equal(walk(container,node=>node.classList?.contains('habit-form-header'))[0].children.includes(save),false,
    'Save and Cancel must not remain in the sticky form header');
  assert.equal(cancel.textContent,'Cancel');
  assert.equal(name.getAttribute('id'),'habit-form-name');
  assert.equal(name.getAttribute('type'),'text');
  assert.equal(name.getAttribute('placeholder'),'e.g. Read');
  assert.equal(name.getAttribute('maxlength'),'40');
  assert.equal(name.getAttribute('autocomplete'),'off');
  assert.equal(name.getAttribute('enterkeyhint'),'done');
  assert.equal(label.getAttribute('for'),'habit-form-name');
  assert.equal(label.textContent,'Name');

  cancel.onclick();
  assert.deepEqual(calls,['cancel']);
});

test('editing Habit Form sheet restores the saved name and edit title',()=>{
  const {view,context,container} = createHarness();
  context.isEdit = true;
  context.draft = {name:'Evening walk'};
  const result = view.renderSheetChrome(container,context);
  const title = walk(container,node => node.classList?.contains('sheet-title'))[0];
  assert.equal(title.textContent,'Edit Habit');
  assert.equal(result.nameInput.value,'Evening walk');
});

test('sheet detent drag threshold and click toggling remain coordinated',()=>{
  const {view,context,container,modalSheet} = createHarness();
  const {detentToggle} = view.renderSheetChrome(container,context);

  assert.equal(detentToggle.getAttribute('aria-label'),'Expand sheet');
  assert.equal(detentToggle.getAttribute('aria-expanded'),'false');
  assert.equal(modalSheet.dataset.sheetDetent,'medium');

  detentToggle.listeners.pointerdown({clientY:300});
  detentToggle.listeners.pointerup({clientY:260});
  assert.equal(modalSheet.dataset.sheetDetent,'large');
  assert.equal(detentToggle.getAttribute('aria-label'),'Collapse sheet');
  assert.equal(detentToggle.getAttribute('aria-expanded'),'true');
  detentToggle.onclick();
  assert.equal(modalSheet.dataset.sheetDetent,'large',
    'The synthetic click after a drag must not immediately undo the drag');

  detentToggle.onclick();
  assert.equal(modalSheet.dataset.sheetDetent,'medium');
  assert.equal(detentToggle.getAttribute('aria-expanded'),'false');

  detentToggle.listeners.pointerdown({clientY:100});
  detentToggle.listeners.pointerup({clientY:72});
  assert.equal(modalSheet.dataset.sheetDetent,'medium',
    'A movement at the 28px threshold must not change the detent');
  detentToggle.onclick();
  assert.equal(modalSheet.dataset.sheetDetent,'large');

  detentToggle.listeners.pointerdown({clientY:200});
  detentToggle.listeners.pointercancel();
  detentToggle.onclick();
  assert.equal(modalSheet.dataset.sheetDetent,'medium',
    'Pointer cancellation must reset the drag without trapping the toggle');
});

test('Habit Form View is imported through named ESM exports and app preserves its renderer contracts',()=>{
  const app = read('src/app.js');
  const entry = read('app-entry.js');
  const source = read('src/views/habit-form-view.mjs');
  const exports = [
    'renderSheetChrome','renderSummary','renderSchedulePanel','renderTimePanel',
    'renderCategoryPanel','renderTrackingPanel','renderIconPanel',
    'renderColorPanel','renderStartDatePanel'
  ];
  const aliases = [
    'renderHabitFormSheetChrome','renderHabitFormSummary','renderHabitFormSchedulePanel',
    'renderHabitFormTimePanel','renderHabitFormCategoryPanel','renderHabitFormTrackingPanel',
    'renderHabitFormIconPanel','renderHabitFormColorPanel','renderHabitFormStartDatePanel'
  ];
  assert.ok(app.includes("import { HabitFormModel } from './models/habit-form-model.mjs';"),
    'HabitFormModel remains a direct ESM dependency of app.js');
  assert.ok(app.includes("from './views/habit-form-view.mjs';"),
    'Habit Form View must be imported directly by app.js');
  for(const name of exports) assert.equal(typeof habitFormViewModule[name],'function',name + ' must be a named module export');
  for(const alias of aliases) assert.ok(app.includes(alias),alias + ' must be imported by app.js');
  assert.doesNotMatch(app,/window\.HabitFormView/);
  assert.doesNotMatch(source,/window\.HabitFormView|globalThis\.HabitFormView/);
  assert.doesNotMatch(entry,/habit-form-view\.js|habit-form-view\.mjs/,
    'Habit Form View must be reached through the app static import graph');
  assert.match(app,/const habitFormController = createHabitFormController\(\{/);
  assert.ok(app.includes('view:Object.freeze({'));
  assert.ok(app.includes('renderSheetChrome:renderHabitFormSheetChrome'),
    'app.js must inject its existing named Habit Form view renderers into HabitFormController');
});


test('new Habit Form summary renders linked setting chips in the established order',()=>{
  const {view,container} = createHarness();
  const result = view.renderSummary(container,{
    el:createNode,
    isEdit:false
  });
  const summary = container.children[0];
  const chips = walk(summary,node =>
    node.tag === 'button' && String(node.attributes.class || '').includes('habit-config-chip'));
  const separators = walk(summary,node => node.attributes.class === 'habit-config-separator');

  assert.equal(summary.attributes.class,'habit-config-summary');
  assert.equal(summary.getAttribute('role'),'group');
  assert.equal(summary.getAttribute('aria-label'),'Habit settings');
  assert.deepEqual(chips.map(node=>node.id),[
    'habit-summary-icon',
    'habit-summary-schedule',
    'habit-summary-tracking',
    'habit-summary-time',
    'habit-summary-category',
    'habit-summary-color'
  ]);
  assert.deepEqual(chips.map(node=>node.getAttribute('aria-controls')),[
    'habit-panel-icon',
    'habit-panel-schedule',
    'habit-panel-tracking',
    'habit-panel-time',
    'habit-panel-category',
    'habit-panel-color'
  ]);
  assert.ok(chips.every(node=>node.getAttribute('aria-expanded')==='false'));
  assert.equal(separators.length,4);
  assert.equal(result.startChip,null);
  assert.equal(result.summary,summary);
  assert.equal(result.iconChip,chips[0]);
  assert.equal(result.scheduleChip,chips[1]);
  assert.equal(result.trackingChip,chips[2]);
  assert.equal(result.timeChip,chips[3]);
  assert.equal(result.categoryChip,chips[4]);
  assert.equal(result.colorChip,chips[5]);
  assert.equal(result.iconPreview.attributes.class,'habit-summary-avatar');
  assert.equal(result.colorDot.attributes.class,'habit-color-dot');
  assert.equal(result.iconPreview.getAttribute('aria-hidden'),'true');
  assert.equal(result.colorDot.getAttribute('aria-hidden'),'true');
});

test('editing Habit Form summary adds a Start date chip linked to the start-date panel',()=>{
  const {view,container} = createHarness();
  const result = view.renderSummary(container,{
    el:createNode,
    isEdit:true
  });
  const chips = walk(result.summary,node =>
    node.tag === 'button' && String(node.attributes.class || '').includes('habit-config-chip'));
  const startChip = chips[chips.length-1];
  assert.equal(result.startChip,startChip);
  assert.equal(startChip.id,'habit-summary-start');
  assert.equal(startChip.getAttribute('aria-controls'),'habit-panel-start');
  assert.equal(startChip.getAttribute('aria-expanded'),'false');
  assert.equal(startChip.textContent,'Start date');
});


test('Habit Form Schedule panel renders configured options, custom target and weekday controls',()=>{
  const {view,container} = createHarness();
  const draft = {
    type:'specific_days',
    customTarget:3,
    specificDays:[1,3,5]
  };
  const result = view.renderSchedulePanel(container,{
    el:createNode,
    draft,
    types:['daily','weekdays','custom_week','specific_days'],
    typeLabels:{
      daily:'Every day',
      weekdays:'Weekdays',
      custom_week:'Custom per week',
      specific_days:'Specific days'
    },
    dayLabels:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],
    dayNames:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
  });
  const options = result.select.children;
  assert.equal(container.children[0],result.schedulePanel);
  assert.equal(result.schedulePanel.id,'habit-panel-schedule');
  assert.equal(result.schedulePanel.getAttribute('aria-label'),'Schedule options');
  assert.equal(result.schedulePanel.hidden,true);
  assert.deepEqual(options.map(option=>option.value),[
    'daily','weekdays','custom_week','specific_days'
  ]);
  assert.equal(options[3].selected,true);
  assert.equal(Boolean(options[0].selected),false);

  assert.equal(result.scheduleLabel.getAttribute('for'),'habit-form-schedule');
  assert.equal(result.select.id,'habit-form-schedule');
  assert.equal(result.targetLabel.getAttribute('for'),'habit-form-target');
  assert.equal(result.targetInput.id,'habit-form-target');
  assert.equal(result.targetInput.type,'number');
  assert.equal(result.targetInput.min,'1');
  assert.equal(result.targetInput.max,'7');
  assert.equal(result.targetInput.value,3);
  assert.equal(result.targetLabel.hidden,true);
  assert.equal(result.targetInput.hidden,true);

  assert.equal(result.daysLabel.getAttribute('id'),'habit-form-days-label');
  assert.equal(result.daysWrap.getAttribute('role'),'group');
  assert.equal(result.daysWrap.getAttribute('aria-labelledby'),'habit-form-days-label');
  assert.equal(result.daysLabel.hidden,true);
  assert.equal(result.daysWrap.hidden,true);
  assert.deepEqual(Array.from(result.dayButtons,button=>button.textContent),[
    'Mon','Tue','Wed','Thu','Fri','Sat','Sun'
  ]);
  assert.deepEqual(Array.from(result.dayButtons,button=>button._day),[1,2,3,4,5,6,0]);
  assert.deepEqual(Array.from(result.dayButtons,button=>button.getAttribute('aria-label')),[
    'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'
  ]);
  assert.deepEqual(Array.from(result.dayButtons,button=>button.getAttribute('aria-pressed')),[
    'true','false','true','false','true','false','false'
  ]);
  assert.equal(result.dayButtons.every(button=>button.type==='button'),true);
  assert.equal(result.dayButtons.every(button=>typeof button.onclick==='undefined'),true,
    'The view should return weekday controls without taking ownership of draft mutation');
});

test('Habit Form Schedule panel rejects incomplete context and weekday label arrays',()=>{
  const {view,container} = createHarness();
  assert.throws(()=>view.renderSchedulePanel(container,null),/schedule context/);
  assert.throws(()=>view.renderSchedulePanel(container,{
    el:createNode,
    draft:{},
    types:[],
    typeLabels:{},
    dayLabels:['Mon'],
    dayNames:['Monday']
  }),/seven weekday labels/);
});


test('Habit Form Time panel renders accessible time-of-day choices without owning selection state',()=>{
  const {view,container} = createHarness();
  const draft = {timeOfDay:'evening'};
  const options = [
    {value:'morning',label:'Morning',icon:'🌅',description:'Start your day'},
    {value:'afternoon',label:'Afternoon',icon:'☀️',description:'Midday focus'},
    {value:'evening',label:'Evening',icon:'🌆',description:'Wind down'},
    {value:'anytime',label:'Anytime',icon:'✨',description:'No fixed schedule'}
  ];
  const result = view.renderTimePanel(container,{el:createNode,draft,options});
  assert.equal(container.children[0],result.timePanel);
  assert.equal(result.timePanel.id,'habit-panel-time');
  assert.equal(result.timePanel.getAttribute('aria-label'),'Time of day options');
  assert.equal(result.timePanel.hidden,true);
  assert.equal(result.timeLabel.getAttribute('id'),'habit-form-time-label');
  assert.equal(result.timeSeg.getAttribute('id'),'time-of-day-segment');
  assert.equal(result.timeSeg.getAttribute('role'),'group');
  assert.equal(result.timeSeg.getAttribute('aria-labelledby'),'habit-form-time-label');
  assert.deepEqual(Array.from(result.timeButtons,button=>button._slot),[
    'morning','afternoon','evening','anytime'
  ]);
  assert.deepEqual(Array.from(result.timeButtons,button=>button.getAttribute('aria-pressed')),[
    'false','false','true','false'
  ]);
  assert.deepEqual(Array.from(result.timeButtons,button=>button.getAttribute('aria-label')),[
    'Morning, Start your day',
    'Afternoon, Midday focus',
    'Evening, Wind down',
    'Anytime, No fixed schedule'
  ]);
  assert.deepEqual(Array.from(result.timeButtons,button=>button.getAttribute('title')),[
    'Morning: Start your day',
    'Afternoon: Midday focus',
    'Evening: Wind down',
    'Anytime: No fixed schedule'
  ]);
  assert.ok(result.timeButtons.every(button=>button.type==='button'));
  assert.ok(result.timeButtons.every(button=>typeof button.onclick==='undefined'),
    'The view must not own draft mutation or summary refresh');
  assert.equal(result.timeButtons[2].classList.contains('sel'),true);
  assert.equal(result.timeButtons[2].children[0].textContent,'🌆');
  assert.equal(result.timeButtons[2].children[1].textContent,'Evening');
  assert.equal(result.timeButtons[2].children[2].textContent,'Wind down');
});

test('Habit Form Time panel rejects incomplete context and malformed option collections',()=>{
  const {view,container} = createHarness();
  assert.throws(()=>view.renderTimePanel(container,null),/time context/);
  assert.throws(()=>view.renderTimePanel(container,{el:createNode,draft:{},options:[]}),/time-of-day options/);
  assert.throws(()=>view.renderTimePanel(container,{
    el:createNode,
    draft:{},
    options:[
      {value:'morning',label:'Morning',icon:'🌅'},
      {value:'afternoon',label:'Afternoon',icon:'☀️',description:'Midday focus'},
      {value:'evening',label:'Evening',icon:'🌆',description:'Wind down'},
      {value:'anytime',label:'Anytime',icon:'✨',description:'No fixed schedule'}
    ]
  }),/valid time-of-day option/);
});


test('Habit Form Category panel renders sanitized selected category and labelled native select',()=>{
  const {view,container}=createHarness();
  const categories=['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'];
  const result=view.renderCategoryPanel(container,{
    el:createNode,
    draft:{category:'Learning'},
    categories,
    selectedCategory:'Learning'
  });
  assert.equal(container.children[0],result.categoryPanel);
  assert.equal(result.categoryPanel.id,'habit-panel-category');
  assert.equal(result.categoryPanel.getAttribute('aria-label'),'Category options');
  assert.equal(result.categoryPanel.hidden,true);
  assert.equal(result.categoryLabel.getAttribute('for'),'habit-form-category');
  assert.equal(result.categoryLabel.textContent,'Category');
  assert.equal(result.categorySelect.id,'habit-form-category');
  assert.deepEqual(result.categorySelect.children.map(option=>option.value),categories);
  assert.deepEqual(result.categorySelect.children.map(option=>Boolean(option.selected)),[
    false,false,true,false,false,false,false
  ]);
  assert.ok(result.categorySelect.children.every(option=>option.textContent===option.value));
  assert.equal(typeof result.categorySelect.onchange,'undefined',
    'The view must not own category mutation or summary refresh');
});

test('Habit Form Category panel also exposes an optional bounded multi-tag input',()=>{
  const {view,container}=createHarness();
  const result=view.renderCategoryPanel(container,{
    el:createNode,
    draft:{category:'Learning',tags:['morning','deep work']},
    categories:['Health','Learning','Personal'],
    selectedCategory:'Learning'
  });
  assert.equal(result.tagsLabel.textContent,'Tags');
  assert.equal(result.tagsLabel.getAttribute('for'),'habit-form-tags');
  assert.equal(result.tagsInput.id,'habit-form-tags');
  assert.equal(result.tagsInput.getAttribute('maxlength'),'200');
  assert.equal(result.tagsInput.value,'morning, deep work');
  assert.match(result.tagsHelp.textContent,/up to 8 tags/);
});

test('Habit Form Category panel rejects missing or invalid category dependencies',()=>{
  const {view,container}=createHarness();
  assert.throws(()=>view.renderCategoryPanel(container,null),/category context/);
  assert.throws(()=>view.renderCategoryPanel(container,{
    el:createNode,draft:{},categories:[],selectedCategory:'Personal'
  }),/category options/);
  assert.throws(()=>view.renderCategoryPanel(container,{
    el:createNode,draft:{},categories:['Personal','Personal'],selectedCategory:'Personal'
  }),/unique category values/);
  assert.throws(()=>view.renderCategoryPanel(container,{
    el:createNode,draft:{},categories:['Personal'],selectedCategory:'Other'
  }),/selected category/);
});


test('Habit Form Tracking panel renders goal, SLO, limit and measurement controls with locked states',()=>{
  const {view,container}=createHarness();
  const result=view.renderTrackingPanel(container,{
    el:createNode,
    goalHistoryLocked:true,
    trackingHistoryLocked:true,
    goalDirection:'reduce',
    sloTarget:'85',
    limitPeriod:'weekly',
    limitValue:'12',
    trackingType:'quantitative',
    trackingTarget:'250',
    trackingUnit:'pages'
  });
  assert.equal(container.children[0],result.trackingPanel);
  assert.equal(result.trackingPanel.id,'habit-panel-tracking');
  assert.equal(result.trackingPanel.getAttribute('aria-label'),'Tracking options');
  assert.equal(result.trackingPanel.hidden,true);
  assert.equal(result.goalDirectionLabel.getAttribute('for'),'habit-form-goal-direction');
  assert.equal(result.goalDirectionSelect.id,'habit-form-goal-direction');
  assert.equal(result.goalDirectionSelect.disabled,true);
  assert.deepEqual(result.goalDirectionSelect.children.map(option=>option.value),['build','break','reduce']);
  assert.equal(result.goalDirectionSelect.value,'reduce');
  assert.equal(result.goalDirectionHelp.textContent,
    'Build consistency, record unwanted-behaviour occurrences, or manage a daily/weekly limit.');
  assert.equal(result.sloTargetLabel.getAttribute('for'),'habit-form-slo-target');
  assert.equal(result.sloTargetInput.id,'habit-form-slo-target');
  assert.equal(result.sloTargetInput.min,'50');
  assert.equal(result.sloTargetInput.max,'100');
  assert.equal(result.sloTargetInput.value,'85');
  assert.equal(result.sloHelp.id,'habit-form-slo-help');
  assert.equal(result.sloExample.getAttribute('aria-live'),'polite');
  assert.deepEqual(result.limitPeriodSelect.children.map(option=>option.value),['daily','weekly']);
  assert.equal(result.limitPeriodSelect.value,'weekly');
  assert.equal(result.limitValueInput.min,'0.01');
  assert.equal(result.limitValueInput.max,'1000000000');
  assert.equal(result.limitValueInput.value,'12');
  assert.equal(result.trackingTypeLabel.getAttribute('for'),'habit-form-tracking-type');
  assert.equal(result.trackingTypeSelect.id,'habit-form-tracking-type');
  assert.equal(result.trackingTypeSelect.disabled,true);
  assert.deepEqual(result.trackingTypeSelect.children.map(option=>option.value),['binary','quantitative','timer']);
  assert.equal(result.trackingTypeSelect.value,'quantitative');
  assert.equal(result.trackingTargetInput.value,'250');
  assert.equal(result.trackingTargetInput.min,'0.01');
  assert.equal(result.trackingTargetInput.max,'1000000000');
  assert.equal(result.trackingUnitInput.value,'pages');
  assert.equal(result.trackingUnitInput.maxlength,'24');
  assert.equal(result.trackingUnitInput.disabled,true);
  assert.equal(result.trackingUnitInput.getAttribute('autocomplete'),'off');
  assert.equal(result.trackingUnitInput.getAttribute('placeholder'),'e.g. ml, pages, steps');
  assert.equal(result.trackingHelp.textContent,'');
  assert.ok([
    [result.goalDirectionLabel,result.goalDirectionSelect],
    [result.sloTargetLabel,result.sloTargetInput],
    [result.limitPeriodLabel,result.limitPeriodSelect],
    [result.limitValueLabel,result.limitValueInput],
    [result.trackingTypeLabel,result.trackingTypeSelect],
    [result.trackingTargetLabel,result.trackingTargetInput],
    [result.trackingUnitLabel,result.trackingUnitInput]
  ].every(([label,input])=>label.getAttribute('for')===input.id));
  assert.ok([
    result.goalDirectionSelect,result.sloTargetInput,result.limitPeriodSelect,
    result.limitValueInput,result.trackingTypeSelect,result.trackingTargetInput,
    result.trackingUnitInput
  ].every(control=>typeof control.addEventListener==='function'));
});

test('Habit Form Tracking panel preserves timer target conversion and unlocked controls',()=>{
  const {view,container}=createHarness();
  const result=view.renderTrackingPanel(container,{
    el:createNode,
    goalHistoryLocked:false,
    trackingHistoryLocked:false,
    goalDirection:'build',
    sloTarget:'80',
    limitPeriod:'daily',
    limitValue:'',
    trackingType:'timer',
    trackingTarget:'12.5',
    trackingUnit:''
  });
  assert.equal(result.goalDirectionSelect.disabled,false);
  assert.equal(result.trackingTypeSelect.disabled,false);
  assert.equal(result.trackingUnitInput.disabled,false);
  assert.equal(result.trackingTargetInput.value,'12.5');
  assert.equal(result.trackingTargetInput.max,'1000000000');
  assert.equal(result.trackingTargetInput.step,'0.01');
});

test('Habit Form Tracking panel rejects incomplete or malformed render context',()=>{
  const {view,container}=createHarness();
  assert.throws(()=>view.renderTrackingPanel(container,null),/tracking context/);
  assert.throws(()=>view.renderTrackingPanel(container,{
    el:createNode,goalHistoryLocked:false,trackingHistoryLocked:false
  }),/tracking values/);
  assert.throws(()=>view.renderTrackingPanel(container,{
    el:createNode,
    goalHistoryLocked:false,
    trackingHistoryLocked:false,
    goalDirection:'unknown',
    sloTarget:'80',
    limitPeriod:'daily',
    limitValue:'',
    trackingType:'binary',
    trackingTarget:'',
    trackingUnit:''
  }),/valid goal direction/);
});


test('Habit Form Icon panel renders accessible quick choices and a custom emoji input without owning selection state',()=>{
  const {view,container}=createHarness();
  const result=view.renderIconPanel(container,{
    el:createNode,
    draft:{icon:'🧘'},
    quickIcons:['📚','💪','💧','🧘'],
    initial:'R'
  });
  assert.equal(container.children[0],result.iconPanel);
  assert.equal(result.iconPanel.id,'habit-panel-icon');
  assert.equal(result.iconPanel.getAttribute('aria-label'),'Icon options');
  assert.equal(result.iconPanel.hidden,true);
  assert.equal(result.iconLabel.getAttribute('id'),'habit-form-icon-label');
  assert.equal(result.iconLabel.textContent,'Icon');
  assert.equal(result.iconWrap.getAttribute('role'),'group');
  assert.equal(result.iconWrap.getAttribute('aria-labelledby'),'habit-form-icon-label');
  assert.deepEqual(Array.from(result.iconOptions,option=>option.val),['','📚','💪','💧','🧘']);
  assert.deepEqual(Array.from(result.iconOptions,option=>option.el.getAttribute('aria-pressed')),
    ['false','false','false','false','true']);
  assert.equal(result.iconOptions[0].el.textContent,'R');
  assert.equal(result.iconOptions[0].el.getAttribute('aria-label'),'Initials (R)');
  assert.ok(result.iconOptions.every(option=>option.el.type==='button'));
  assert.ok(result.iconOptions.every(option=>typeof option.el.onclick==='undefined'),
    'The view must not own icon mutation or summary refresh');
  assert.equal(result.customIconLabel.getAttribute('for'),'habit-form-icon-custom');
  assert.equal(result.customInput.id,'habit-form-icon-custom');
  assert.equal(result.customInput.type,'text');
  assert.equal(result.customInput.placeholder,'Or type emoji');
  assert.equal(result.customInput.value,'');
  assert.equal(typeof result.customInput.oninput,'undefined');
});

test('Habit Form Icon panel retains a custom draft icon and rejects invalid render dependencies',()=>{
  const {view,container}=createHarness();
  const result=view.renderIconPanel(container,{
    el:createNode,
    draft:{icon:'🎯'},
    quickIcons:['📚','💪'],
    initial:'A'
  });
  assert.equal(result.customInput.value,'🎯');
  assert.equal(result.iconOptions[0].el.classList.contains('sel'),false);
  assert.equal(result.iconOptions[0].el.getAttribute('aria-pressed'),'false');
  assert.throws(()=>view.renderIconPanel(container,null),/icon context/);
  assert.throws(()=>view.renderIconPanel(container,{
    el:createNode,draft:{},quickIcons:[],initial:'A'
  }),/quick icon options/);
  assert.throws(()=>view.renderIconPanel(container,{
    el:createNode,draft:{},quickIcons:['📚','📚'],initial:'A'
  }),/unique quick icon values/);
  assert.throws(()=>view.renderIconPanel(container,{
    el:createNode,draft:{},quickIcons:['📚'],initial:''
  }),/initial character/);
});


test('Habit Form Icon panel preserves the icon-less draft default without selecting an option',()=>{
  const {view,container}=createHarness();
  const result=view.renderIconPanel(container,{
    el:createNode,
    draft:{},
    quickIcons:['📚','💪'],
    initial:'A'
  });
  assert.deepEqual(Array.from(result.iconOptions,option=>option.el.getAttribute('aria-pressed')),
    ['false','false','false']);
  assert.equal(result.customInput.value,'');
});




test('Habit Form Start-date panel renders a labelled date input without owning draft updates',()=>{
  const {view,container}=createHarness();
  const result=view.renderStartDatePanel(container,{
    el:createNode,
    startDate:'2026-12-01'
  });
  assert.equal(container.children[0],result.startPanel);
  assert.equal(result.startPanel.id,'habit-panel-start');
  assert.equal(result.startPanel.getAttribute('aria-label'),'Start date options');
  assert.equal(result.startPanel.hidden,true);
  assert.equal(result.startLabel.getAttribute('for'),'habit-form-start');
  assert.equal(result.startLabel.textContent,'Start date');
  assert.equal(result.startInput.id,'habit-form-start');
  assert.equal(result.startInput.type,'date');
  assert.equal(result.startInput.value,'2026-12-01');
  assert.equal(typeof result.startInput.onchange,'undefined',
    'The view must not own draft mutation or summary refresh');
});

test('Habit Form Start-date panel accepts an empty value and rejects malformed render context',()=>{
  const {view,container}=createHarness();
  const result=view.renderStartDatePanel(container,{
    el:createNode,
    startDate:''
  });
  assert.equal(result.startInput.value,'');
  assert.throws(()=>view.renderStartDatePanel(container,null),/start-date context/);
  assert.throws(()=>view.renderStartDatePanel(container,{
    startDate:'2026-12-01'
  }),/requires el/);
  assert.throws(()=>view.renderStartDatePanel(container,{
    el:createNode,
    startDate:null
  }),/start-date value/);
});

test('Habit Form Color panel renders the configured accessible swatches without owning selection state',()=>{
  const {view,container}=createHarness();
  const colors=['#E7B0B8','#F0C7A1','#B9D0B0'];
  const colorNames=['Rose','Peach','Sage'];
  const result=view.renderColorPanel(container,{
    el:createNode,
    colors,
    colorNames,
    selectedColor:'#B9D0B0'
  });
  assert.equal(container.children[0],result.colorPanel);
  assert.equal(result.colorPanel.id,'habit-panel-color');
  assert.equal(result.colorPanel.getAttribute('aria-label'),'Color options');
  assert.equal(result.colorPanel.hidden,true);
  assert.equal(result.colorLabel.getAttribute('id'),'habit-form-color-label');
  assert.equal(result.colorLabel.textContent,'Color');
  assert.equal(result.swWrap.getAttribute('role'),'group');
  assert.equal(result.swWrap.getAttribute('aria-labelledby'),'habit-form-color-label');
  assert.deepEqual(Array.from(result.colorButtons,option=>option.color),colors);
  assert.deepEqual(Array.from(result.colorButtons,option=>option.button.getAttribute('aria-label')),colorNames);
  assert.deepEqual(Array.from(result.colorButtons,option=>option.button.getAttribute('aria-pressed')),
    ['false','false','true']);
  assert.deepEqual(Array.from(result.colorButtons,option=>option.button.style),
    colors.map(color=>'background:'+color));
  assert.ok(result.colorButtons.every(option=>option.button.type==='button'));
  assert.ok(result.colorButtons.every(option=>option.button.classList.contains('swatch')));
  assert.ok(result.colorButtons.every(option=>typeof option.button.onclick==='undefined'),
    'The view must not own draft mutation or summary refresh');
});

test('Habit Form Color panel rejects incomplete palettes, unsafe colors and invalid selections',()=>{
  const {view,container}=createHarness();
  assert.throws(()=>view.renderColorPanel(container,null),/color context/);
  assert.throws(()=>view.renderColorPanel(container,{
    el:createNode,colors:[],colorNames:[],selectedColor:'#E7B0B8'
  }),/color palette/);
  assert.throws(()=>view.renderColorPanel(container,{
    el:createNode,colors:['#E7B0B8','#F0C7A1'],colorNames:['Rose'],selectedColor:'#E7B0B8'
  }),/matching color names/);
  assert.throws(()=>view.renderColorPanel(container,{
    el:createNode,colors:['#E7B0B8','#E7B0B8'],colorNames:['Rose','Rose'],selectedColor:'#E7B0B8'
  }),/unique color values/);
  assert.throws(()=>view.renderColorPanel(container,{
    el:createNode,colors:['url(javascript:alert(1))'],colorNames:['Unsafe'],selectedColor:'url(javascript:alert(1))'
  }),/valid hex colors/);
  assert.throws(()=>view.renderColorPanel(container,{
    el:createNode,colors:['#E7B0B8'],colorNames:[''],selectedColor:'#E7B0B8'
  }),/valid color names/);
  assert.throws(()=>view.renderColorPanel(container,{
    el:createNode,colors:['#E7B0B8'],colorNames:['Rose'],selectedColor:'transparent'
  }),/valid selected color/);
});


test('Habit Form Color panel leaves preset swatches unselected for a valid custom habit color',()=>{
  const {view,container}=createHarness();
  const result=view.renderColorPanel(container,{
    el:createNode,
    colors:['#E7B0B8','#F0C7A1'],
    colorNames:['Rose','Peach'],
    selectedColor:'#FFFFFF'
  });
  assert.deepEqual(Array.from(result.colorButtons,option=>option.button.getAttribute('aria-pressed')),
    ['false','false']);
});
