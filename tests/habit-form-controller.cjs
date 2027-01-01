'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

let createHabitFormController;
let HabitFormModel;
let HabitTaxonomyModel;
const modulesReady = Promise.all([
  import('../src/controllers/habit-form-controller.mjs'),
  import('../src/models/habit-form-model.mjs'),
  import('../src/models/habit-taxonomy-model.mjs')
]).then(([controllerModule,modelModule,taxonomyModule])=>{
  createHabitFormController = controllerModule.createHabitFormController;
  HabitFormModel = modelModule.HabitFormModel;
  HabitTaxonomyModel = taxonomyModule.HabitTaxonomyModel;
});

function node(tag='div',attributes={}){
  const item = {
    tag,
    attributes:{...attributes},
    children:[],
    listeners:Object.create(null),
    style:{},
    hidden:false,
    disabled:false,
    value:attributes.value ?? '',
    textContent:'',
    classList:{
      names:new Set(String(attributes.class || '').split(/\s+/).filter(Boolean)),
      add(name){this.names.add(name);},
      remove(name){this.names.delete(name);},
      contains(name){return this.names.has(name);},
      toggle(name,force){
        const enabled = force === undefined ? !this.names.has(name) : Boolean(force);
        if(enabled) this.names.add(name);
        else this.names.delete(name);
        return enabled;
      }
    },
    appendChild(child){
      if(child && typeof child==='object') child.parentNode=this;
      this.children.push(child);
      return child;
    },
    setAttribute(name,value){this.attributes[name]=String(value);},
    getAttribute(name){return this.attributes[name] ?? null;},
    addEventListener(name,callback){this.listeners[name]=callback;},
    focus(){this.focused=true;}
  };
  return item;
}

function el(tag,attributes={},...children){
  const item=node(tag,attributes);
  for(const child of children){
    if(typeof child==='string') item.textContent+=child;
    else if(child) item.appendChild(child);
  }
  return item;
}

function createHarness(options={}){
  const host=node('div');
  const modalSheet={dataset:{},classList:{add(){}}};
  const calls={capture:0,show:[],hide:0,render:0,toast:[],commit:[],status:[],move:[],confirm:0,delete:0};
  const contexts={};
  const habits=(options.habits || []).map(habit=>({...habit,specificDays:[...(habit.specificDays || [])]}));
  const view={
    renderSheetChrome(_container,context){
      const saveButton=node('button');
      const nameInput=node('input');
      nameInput.value=context.draft.name;
      const actionFooter=node('footer');
      contexts.sheet={...context,saveButton,nameInput,actionFooter};
      return {saveButton,nameInput,actionFooter};
    },
    renderSummary(_container,context){
      const result={
        iconChip:node('button'),iconPreview:node('span'),
        trackingChip:node('button'),scheduleChip:node('button'),
        timeChip:node('button'),categoryChip:node('button'),
        colorChip:node('button'),colorDot:node('span'),
        startChip:context.isEdit ? node('button') : null
      };
      contexts.summary=result;
      return result;
    },
    renderSchedulePanel(_container,context){
      const result={
        schedulePanel:node('section'),
        select:node('select'),
        targetLabel:node('label'),
        targetInput:node('input'),
        daysLabel:node('label'),
        daysWrap:node('div'),
        dayButtons:[1,2,3,4,5,6,0].map(day=>{
          const button=node('button');
          button._day=day;
          return button;
        })
      };
      result.select.value=context.draft.type;
      result.targetInput.value=String(context.draft.customTarget || 4);
      contexts.schedule=result;
      return result;
    },
    renderTrackingPanel(_container,context){
      const result={
        trackingPanel:node('section'),
        goalDirectionSelect:node('select'),
        goalDirectionHelp:node('p'),
        sloTargetLabel:node('label'),
        sloTargetInput:node('input'),
        sloHelp:node('p'),
        sloExample:node('p'),
        limitPeriodLabel:node('label'),
        limitPeriodSelect:node('select'),
        limitValueLabel:node('label'),
        limitValueInput:node('input'),
        trackingTypeSelect:node('select'),
        trackingTargetLabel:node('label'),
        trackingTargetInput:node('input'),
        trackingUnitLabel:node('label'),
        trackingUnitInput:node('input'),
        trackingHelp:node('p')
      };
      result.goalDirectionSelect.value=context.goalDirection;
      result.sloTargetInput.value=context.sloTarget;
      result.limitPeriodSelect.value=context.limitPeriod;
      result.limitValueInput.value=context.limitValue;
      result.trackingTypeSelect.value=context.trackingType;
      result.trackingTargetInput.value=context.trackingTarget;
      result.trackingUnitInput.value=context.trackingUnit;
      contexts.tracking={...result,props:context};
      return result;
    },
    renderTimePanel(_container,context){
      const result={
        timePanel:node('section'),
        timeButtons:context.options.map(option=>{
          const button=node('button');
          button._slot=option.value;
          return button;
        })
      };
      contexts.time=result;
      return result;
    },
    renderCategoryPanel(_container,context){
      const result={categoryPanel:node('section'),categorySelect:node('select'),tagsInput:node('input')};
      result.categorySelect.value=context.selectedCategory;
      result.tagsInput.value=context.tags;
      contexts.category=result;
      return result;
    },
    renderIconPanel(_container,context){
      const result={
        iconPanel:node('section'),
        iconOptions:[{val:'',el:node('button')},...context.quickIcons.map(value=>({val:value,el:node('button')}))],
        customInput:node('input')
      };
      contexts.icon=result;
      return result;
    },
    renderColorPanel(_container,context){
      const result={
        colorPanel:node('section'),
        colorButtons:context.colors.map(color=>({color,button:node('button')}))
      };
      contexts.color=result;
      return result;
    },
    renderStartDatePanel(_container,context){
      const result={startPanel:node('section'),startInput:node('input')};
      result.startInput.value=context.startDate;
      contexts.start=result;
      return result;
    }
  };

  const dependencies={
    model:HabitFormModel,
    view,
    getHabits:()=>habits,
    createDraftDefaults:()=>({id:'new-'+(calls.commit.length+1),color:'#E7B0B8',order:habits.length,startDate:'2026-12-20'}),
    getModalHost:()=>host,
    getModalSheet:()=>modalSheet,
    el,
    captureModalFocusRestore:()=>{calls.capture++;},
    showModal:selector=>calls.show.push(selector),
    hideModal:()=>{calls.hide++;},
    render:()=>{calls.render++;},
    showToast:message=>calls.toast.push(message),
    getHistoryLocks:()=>options.historyLocks || {goalHistoryLocked:false,trackingHistoryLocked:false},
    commitHabitDraft:(draft,isEdit)=>{
      calls.commit.push({draft,isEdit});
      if(options.commitError) throw new Error('simulated storage failure');
      const index=habits.findIndex(item=>item.id===draft.id);
      if(isEdit && index<0) return false;
      if(isEdit) habits[index]=draft;
      else habits.push(draft);
      return true;
    },
    moveHabit:(id,direction)=>calls.move.push([id,direction]),
    updateHabitStatus:(id,field,value)=>{
      calls.status.push([id,field,value]);
      const saved=habits.find(item=>item.id===id);
      if(!saved) return false;
      saved[field]=value;
      return true;
    },
    showAppConfirm:options.showAppConfirm || (async()=>{calls.confirm++;return options.confirmDelete !== false;}),
    deleteHabitAndHistory:async id=>{
      calls.delete++;
      if(options.deleteFailure) return {deleted:false,backupSaved:false};
      const index=habits.findIndex(item=>item.id===id);
      if(index>=0) habits.splice(index,1);
      return {deleted:true,backupSaved:true,legacyCleanupFailed:false};
    },
    todayDate:()=>new Date(2026,11,20,12),
    getWeekStart:date=>new Date(date.getFullYear(),date.getMonth(),date.getDate()-((date.getDay()+6)%7)),
    expectedForWeek:()=>1,
    getWeekdayLabels:(_start,format)=>format==='long'
      ? ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
      : ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],
    formatLocalDate:date=>{
      const pad=value=>String(value).padStart(2,'0');
      return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
    },
    formatDate:date=>date.toLocaleDateString('en-US',{month:'short',day:'numeric'}),
    formatTrackingAmount:value=>String(value),
    summarizeSloObjective:(eligible,target)=>{
      const requiredCompletions=Math.ceil(eligible*target/100);
      return {requiredCompletions,allowedFailures:eligible-requiredCompletions};
    },
    sanitizeName:value=>String(value).trim().replace(/\s+/g,' ').slice(0,40),
    sanitizeCategory:value=>['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'].includes(value)?value:'Personal',
    getHabitCategories:()=>['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'],
    sanitizeTags:value=>HabitTaxonomyModel.parseTagText(value),
    types:['daily','weekdays','weekend','weekly','biweekly','triweekly','fortnightly','custom_week','specific_days'],
    typeLabels:{daily:'Daily',weekdays:'Mon–Fri',weekend:'Weekends',weekly:'1×/week',biweekly:'2×/week',triweekly:'3×/week',fortnightly:'Once/2 weeks',custom_week:'Custom (N/week)',specific_days:'Specific Days'},
    trackingTypes:['binary','quantitative','timer'],
    timeOfDayOptions:[
      {value:'morning',label:'Morning'},{value:'afternoon',label:'Afternoon'},
      {value:'evening',label:'Evening'},{value:'anytime',label:'Anytime'}
    ],
    timeOfDayByValue:{morning:{label:'Morning'},afternoon:{label:'Afternoon'},evening:{label:'Evening'},anytime:{label:'Anytime'}},
    quickIcons:['📚','💪','💧','🧘','🏃','🍎','📝','🌱'],
    categories:['Health','Fitness','Learning','Work','Mindfulness','Personal','Other'],
    colors:['#E7B0B8','#F0C7A1'],
    colorNames:['Rose','Peach']
  };
  const controller=createHabitFormController(dependencies);
  return {controller,calls,contexts,host,habits,dependencies};
}

test('controller validates its dependency and model/view contracts',async()=>{
  await modulesReady;
  assert.throws(()=>createHabitFormController(),/dependencies are required/);
  const harness=createHarness();
  assert.throws(()=>createHabitFormController({...harness.dependencies,model:{}}),/Habit Form model/);
  assert.throws(()=>createHabitFormController({...harness.dependencies,view:{}}),/all Habit Form view panels/);
});

test('habit form preview falls back safely when a live draft color is invalid',async()=>{
  await modulesReady;
  const h=createHarness();
  assert.equal(h.controller.open(),true);
  h.contexts.sheet.draft.color='url(javascript:alert(1))';
  h.contexts.schedule.select.value='weekdays';
  h.contexts.schedule.select.onchange();
  assert.equal(h.contexts.summary.colorDot.style.background,'var(--blue)');
});

test('new habit flow creates a draft, wires panels, saves once and closes cleanly',async()=>{
  await modulesReady;
  const h=createHarness();
  assert.equal(h.controller.open(),true);
  assert.equal(h.controller.isOpen,true);
  assert.equal(h.calls.capture,1);
  assert.deepEqual(h.calls.show,['#habit-form-name']);
  assert.equal(h.host.children.length,1,'the action footer is appended after the panel content');
  assert.equal(h.contexts.sheet.draft.name,'');
  h.contexts.sheet.nameInput.value='  Read   daily ';
  h.contexts.sheet.saveButton.onclick();
  assert.equal(h.calls.commit.length,1);
  assert.equal(h.calls.commit[0].isEdit,false);
  assert.equal(h.calls.commit[0].draft.name,'Read daily');
  assert.equal(h.habits.length,1);
  assert.equal(h.calls.hide,1);
  assert.equal(h.calls.render,1);
  assert.deepEqual(h.calls.toast,['Habit added']);
  assert.equal(h.controller.isOpen,false);
});

test('edit flow clones the record, preserves the start date and applies history locks',async()=>{
  await modulesReady;
  const original={id:'existing',name:'Walk',type:'specific_days',specificDays:[1,3],startDate:'2025-10-01',trackingType:'quantitative',targetValue:100,unit:'steps',goalDirection:'build',sloTarget:80,archived:false,paused:false};
  const h=createHarness({habits:[original],historyLocks:{goalHistoryLocked:true,trackingHistoryLocked:true}});
  h.controller.open(h.habits[0]);
  assert.notEqual(h.contexts.sheet.draft,original);
  assert.notEqual(h.contexts.sheet.draft.specificDays,original.specificDays);
  assert.deepEqual(h.contexts.sheet.draft.specificDays,[1,3]);
  assert.deepEqual(h.contexts.tracking.props && {
    goalHistoryLocked:h.contexts.tracking.props.goalHistoryLocked,
    trackingHistoryLocked:h.contexts.tracking.props.trackingHistoryLocked
  },{goalHistoryLocked:true,trackingHistoryLocked:true});
  assert.ok(h.contexts.start,'edit mode must include the start date panel');
  h.contexts.sheet.nameInput.value='Evening walk';
  h.contexts.sheet.saveButton.onclick();
  assert.equal(h.calls.commit.length,1);
  assert.equal(h.calls.commit[0].isEdit,true);
  assert.equal(h.calls.commit[0].draft.startDate,'2025-10-01');
  assert.equal(h.habits[0].name,'Evening walk');
  assert.deepEqual(h.calls.toast,['Habit updated']);
});

test('edit flow accepts preloaded asynchronous history locks',async()=>{
  await modulesReady;
  const original={id:'existing-async',name:'Walk',type:'daily',startDate:'2025-10-01',trackingType:'quantitative',targetValue:100,unit:'steps',goalDirection:'build',archived:false,paused:false};
  const h=createHarness({
    habits:[original],
    historyLocks:{goalHistoryLocked:false,trackingHistoryLocked:false}
  });
  h.controller.open(h.habits[0],{
    goalHistoryLocked:true,
    trackingHistoryLocked:true
  });
  assert.deepEqual({
    goalHistoryLocked:h.contexts.tracking.props.goalHistoryLocked,
    trackingHistoryLocked:h.contexts.tracking.props.trackingHistoryLocked
  },{goalHistoryLocked:true,trackingHistoryLocked:true},
  'the controller must use preloaded async history locks instead of its synchronous fallback');
});

test('multi-tags survive habit-form editing, summary updates and commit',async()=>{
  await modulesReady;
  const h=createHarness();
  h.controller.open();
  const input=h.contexts.category.tagsInput;
  input.value='morning, deep work, morning';
  input.oninput();
  assert.deepEqual(h.contexts.sheet.draft.tags,['morning','deep work']);
  assert.match(h.contexts.summary.categoryChip.textContent,/2 tags/);
  h.contexts.sheet.nameInput.value='Read';
  h.contexts.sheet.saveButton.onclick();
  assert.equal(h.calls.commit.length,1);
  assert.deepEqual(h.calls.commit[0].draft.tags,['morning','deep work']);
});

test('schedule changes refresh SLO guidance and day selection updates the draft',async()=>{
  await modulesReady;
  const h=createHarness();
  h.controller.open();
  const {select,dayButtons}=h.contexts.schedule;
  select.value='weekdays';
  select.onchange();
  assert.match(h.contexts.tracking.sloExample.textContent,/5 scheduled opportunities/);
  select.value='specific_days';
  select.onchange();
  const tuesday=dayButtons.find(button=>button._day===2);
  tuesday.onclick();
  assert.equal(h.contexts.sheet.draft.specificDays.includes(2),false);
  assert.match(h.contexts.tracking.sloExample.textContent,/4 scheduled opportunities/);
});

test('invalid input focuses its field without committing and failed persistence keeps the form open',async()=>{
  await modulesReady;
  const invalid=createHarness();
  invalid.controller.open();
  invalid.contexts.sheet.nameInput.value=' ';
  invalid.contexts.sheet.saveButton.onclick();
  assert.equal(invalid.calls.commit.length,0);
  assert.equal(invalid.calls.toast.at(-1),'Enter a habit name');
  assert.equal(invalid.contexts.sheet.nameInput.focused,true);

  const failed=createHarness({commitError:true});
  failed.controller.open();
  failed.contexts.sheet.nameInput.value='Read';
  failed.contexts.sheet.saveButton.onclick();
  assert.equal(failed.calls.commit.length,1);
  assert.equal(failed.controller.isOpen,true);
  assert.equal(failed.contexts.sheet.saveButton.disabled,false);
  assert.match(failed.calls.toast.at(-1),/existing habit data has not changed/);
});

test('edit actions preserve pause/archive/reorder/delete delegation',async()=>{
  await modulesReady;
  const original={id:'edit-me',name:'Walk',type:'daily',specificDays:[],startDate:'2026-12-01',trackingType:'binary',goalDirection:'build',paused:false,archived:false};
  const paused=createHarness({habits:[original]});
  paused.controller.open(paused.habits[0]);
  const actions=paused.host.children.find(child=>child.attributes?.class==='habit-edit-actions');
  assert.ok(actions);
  actions.children[1].onclick();
  assert.deepEqual(paused.calls.status,[['edit-me','paused',true]]);

  const archived=createHarness({habits:[original]});
  archived.controller.open(archived.habits[0]);
  const archiveActions=archived.host.children.find(child=>child.attributes?.class==='habit-edit-actions');
  archiveActions.children[2].onclick();
  assert.deepEqual(archived.calls.status,[['edit-me','archived',true]]);

  const moved=createHarness({habits:[original]});
  moved.controller.open(moved.habits[0]);
  const moveActions=moved.host.children.find(child=>child.attributes?.class==='habit-edit-actions');
  moveActions.children[0].children[0].onclick();
  assert.deepEqual(moved.calls.move,[['edit-me',-1]]);

  const deleted=createHarness({habits:[original]});
  deleted.controller.open(deleted.habits[0]);
  const deleteActions=deleted.host.children.find(child=>child.attributes?.class==='habit-edit-actions');
  await deleteActions.children[3].onclick();
  assert.equal(deleted.calls.confirm,1);
  assert.equal(deleted.calls.delete,1);
  assert.equal(deleted.habits.length,0);
  assert.equal(deleted.controller.isOpen,false);
});

test('cancel, duplicate submit, disposal and separate controller instances are isolated',async()=>{
  await modulesReady;
  const first=createHarness();
  const second=createHarness();
  first.controller.open();
  second.controller.open();
  const retainedSave=first.contexts.sheet.saveButton.onclick;
  first.contexts.sheet.onCancel();
  assert.equal(first.calls.commit.length,0);
  assert.equal(first.calls.hide,1);

  first.controller.dispose();
  assert.equal(first.controller.isDisposed,true);
  assert.equal(first.controller.open(),false);
  retainedSave();
  assert.equal(first.calls.commit.length,0);

  first.controller.dispose();
  assert.equal(second.controller.isOpen,true);
  second.contexts.sheet.nameInput.value='Meditate';
  const save=second.contexts.sheet.saveButton.onclick;
  save();
  save();
  assert.equal(second.calls.commit.length,1);
  assert.equal(second.habits.length,1);
  assert.equal(second.controller.isOpen,false);
});


test('custom habit icons are length-bounded and delete confirmation locks against rapid repeat clicks',async()=>{
  await modulesReady;
  const icons=createHarness();
  icons.controller.open();
  const customInput=icons.contexts.icon.customInput;
  customInput.value='x'.repeat(80);
  customInput.oninput();
  assert.equal(icons.contexts.sheet.draft.icon, 'x'.repeat(32));
  assert.equal(customInput.value,'x'.repeat(32));

  let resolveConfirmation,confirmationCalls=0;
  const deleting=createHarness({
    habits:[{id:'edit-me',name:'Walk',type:'daily',specificDays:[],startDate:'2026-12-01',trackingType:'binary',goalDirection:'build',paused:false,archived:false}],
    showAppConfirm:()=>{
      confirmationCalls++;
      return new Promise(resolve=>{resolveConfirmation=resolve;});
    }
  });
  deleting.controller.open(deleting.habits[0]);
  const actions=deleting.host.children.find(child=>child.attributes?.class==='habit-edit-actions');
  const deleteButton=actions.children[3];
  const first=deleteButton.onclick();
  assert.equal(deleteButton.disabled,true);
  await deleteButton.onclick();
  assert.equal(resolveConfirmation instanceof Function,true);
  assert.equal(confirmationCalls,1,'only one confirmation dialog may be opened while the first is pending');
  resolveConfirmation(false);
  await first;
  assert.equal(deleting.calls.delete,0);
  assert.equal(deleteButton.disabled,false,'cancel must release the in-flight guard');
  assert.equal(deleting.controller.isOpen,true);
});
