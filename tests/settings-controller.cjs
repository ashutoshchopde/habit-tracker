'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');

let createSettingsController;
let SettingsModel;
let HabitTaxonomyModel;
const modulesReady=Promise.all([
  import('../src/controllers/settings-controller.mjs'),
  import('../src/models/settings-model.mjs'),
  import('../src/models/habit-taxonomy-model.mjs')
]).then(([controllerModule,modelModule,taxonomyModule])=>{
  createSettingsController=controllerModule.createSettingsController;
  SettingsModel=modelModule.SettingsModel;
  HabitTaxonomyModel=taxonomyModule.HabitTaxonomyModel;
});

function fakeNode(tag='div'){
  return {
    tag,
    id:'',
    value:'',
    files:[],
    attributes:Object.create(null),
    children:[],
    listeners:Object.create(null),
    style:{
      values:Object.create(null),
      setProperty(name,value){this.values[name]=String(value);},
      removeProperty(name){delete this.values[name];}
    },
    appendChild(child){this.children.push(child);return child;},
    addEventListener(name,callback){this.listeners[name]=callback;},
    setAttribute(name,value){this.attributes[name]=String(value);},
    getAttribute(name){return this.attributes[name]??null;},
    removeAttribute(name){delete this.attributes[name];},
    click(){this.clicked=true;},
    focus(){this.focused=true;}
  };
}

function createHarness(options={}){
  const state={
    theme:'system',
    themePreset:'default',
    customTheme:null,
    accentColor:'',
    textSize:'standard',
    textSizeMode:'manual',
    weekStart:1,
    hapticsEnabled:true,
    graceEnabled:false,
    userName:'',
    customCategories:[],
    habits:[],
    ...options.state
  };
  const calls={
    capture:0,show:[],hide:0,save:0,render:0,toasts:[],alerts:[],
    diagnostics:[],scheduled:[],host:fakeNode('div')
  };
  const root=fakeNode('html');
  root.style=fakeNode('style').style;
  const lightMeta=fakeNode('meta');
  lightMeta.setAttribute('media','(prefers-color-scheme: light)');
  const darkMeta=fakeNode('meta');
  darkMeta.setAttribute('media','(prefers-color-scheme: dark)');
  const styleHost=fakeNode('head');
  const createdInputs=[];
  const documentRef={
    documentElement:root,
    head:styleHost,
    createElement(tag){
      const node=fakeNode(tag);
      createdInputs.push(node);
      return node;
    },
    querySelectorAll(selector){
      return selector==='meta[name="theme-color"]'?[lightMeta,darkMeta]:[];
    },
    getElementById(){return null;},
    getSelection(){return null;}
  };
  const windowRef={
    CSS:{supports:()=>true},
    matchMedia:query=>({matches:options.prefersDark===true && query.includes('dark')})
  };
  const catalog={
    ocean:{
      name:'Ocean',
      light:{bg:'#F2F7FA',card:'#FFFFFF',text:'#102030',muted:'#405060',blue:'#0066CC',green:'#008844'},
      dark:{bg:'#101820',card:'#1B2733',text:'#F0F4F8',muted:'#B0BAC4',blue:'#66AAFF',green:'#66CC99'}
    }
  };
  const viewCalls={};
  const view={
    renderSettingsView(mount,context){
      viewCalls.settings={mount,context};
      return true;
    },
    renderTextSizePicker(host,context){
      viewCalls.textSize={host,context};
      return fakeNode('div');
    },
    renderThemePresetPicker(host,context){
      viewCalls.theme={host,context};
    },
    renderAccentPicker(host,context){
      viewCalls.accent={host,context};
    },
    renderNameForm(host,context){
      viewCalls.name={host,context};
      const input=fakeNode('input');
      input.value=context.value||'';
      return input;
    },
    renderAppearancePicker(host,context){
      viewCalls.appearance={host,context};
    },
    renderWeekStartPicker(host,context){
      viewCalls.weekStart={host,context};
    },
    renderIOSInstallGuide(host,context){
      viewCalls.ios={host,context};
    }
  };
  const dependencies={
    model:SettingsModel,
    taxonomyModel:HabitTaxonomyModel,
    view,
    getState:()=>state,
    getSettingsServices:()=>({supportsHaptics:()=>true,serviceMarker:'from-settings-services'}),
    getThemeCatalog:()=>catalog,
    getModalHost:()=>calls.host,
    documentRef,
    windowRef,
    getComputedStyleFn:element=>({
      getPropertyValue:property=>property==='--bg'
        ? element.getAttribute('data-theme')==='dark'?'#101820':'#F2F7FA'
        : ''
    }),
    scheduleFocus:callback=>{calls.scheduled.push(callback);},
    captureModalFocusRestore:()=>{calls.capture++;},
    showModal:selector=>calls.show.push(selector||null),
    hideModal:()=>{calls.hide++;},
    saveMeta:()=>{
      calls.save++;
      if(options.saveError) throw new Error('simulated storage failure');
    },
    render:()=>{calls.render++;},
    showToast:message=>calls.toasts.push(message),
    showAppAlert:async(message,config)=>{calls.alerts.push({message,config});},
    readThemeFile:options.readThemeFile || (async file=>{
      if(options.readThemeError) throw new Error('read failed');
      return file.content;
    }),
    getTextSizeOption:value=>SettingsModel.textSizeOption(value),
    supportsSystemTextSize:()=>true,
    supportsHaptics:()=>true,
    installShareSvg:()=>fakeNode('svg'),
    sanitizeName:value=>String(value).trim().replace(/\s+/g,' ').slice(0,30),
    currentThemeSurfaceColors:()=>['#F2F7FA','#FFFFFF'],
    contrastSafeColor:value=>value,
    contrastTextColor:()=> '#FFFFFF',
    recordDiagnostic:code=>calls.diagnostics.push(code),
    textSizeOptions:SettingsModel.TEXT_SIZE_OPTIONS,
    accentColors:['#007AFF','#34C759','#FF9500'],
    el:(tag,attrs={},...children)=>{
      const node=fakeNode(tag);
      node.attributes={...attrs};
      node.children=children;
      return node;
    },
    icon:name=>fakeNode('icon-'+name)
  };
  const controller=createSettingsController(dependencies);
  return {controller,state,calls,viewCalls,dependencies,documentRef,windowRef,root,lightMeta,darkMeta,styleHost,createdInputs,catalog};
}

test('controller validates required dependencies, model and view renderers',async()=>{
  await modulesReady;
  assert.throws(()=>createSettingsController(),/dependencies are required/);
  const harness=createHarness();
  assert.throws(()=>createSettingsController({...harness.dependencies,model:{}}),/Settings model/);
  assert.throws(()=>createSettingsController({...harness.dependencies,view:{}}),/all Settings view renderers/);
  assert.throws(()=>createSettingsController({...harness.dependencies,getState:null}),/getState/);
});

test('Settings view receives authoritative state, services and controller-owned commands',async()=>{
  await modulesReady;
  const h=createHarness();
  const mount=fakeNode('main');
  assert.equal(h.controller.renderSettings(mount),true);
  const context=h.viewCalls.settings.context;
  assert.equal(context.state,h.state);
  assert.equal(context.serviceMarker,'from-settings-services');
  assert.equal(typeof context.setWeekStart,'function');
  assert.equal(typeof context.setHapticsEnabled,'function');
  assert.equal(typeof context.setGraceEnabled,'function');
  assert.equal(context.saveMeta,undefined);
  context.setWeekStart('0');
  context.setHapticsEnabled(false);
  context.setGraceEnabled(true);
  assert.equal(h.state.weekStart,0);
  assert.equal(h.state.hapticsEnabled,false);
  assert.equal(h.state.graceEnabled,true);
  assert.equal(h.calls.save,3);
  assert.equal(h.calls.render,3);
});

test('theme, accent and text-size commands update DOM and persist canonical preferences',async()=>{
  await modulesReady;
  const h=createHarness({prefersDark:true});
  assert.equal(h.controller.applyTheme('dark'),'dark');
  assert.equal(h.state.theme,'dark');
  assert.equal(h.root.getAttribute('data-theme'),'dark');
  assert.equal(h.darkMeta.getAttribute('content'),'#101820');
  assert.equal(h.darkMeta.getAttribute('media'),null);
  assert.equal(h.lightMeta.getAttribute('media'),'not all');

  assert.equal(h.controller.applyAccent('#123456'),'#123456');
  assert.equal(h.state.accentColor,'#123456');
  assert.equal(h.root.style.values['--blue'],'#123456');
  assert.equal(h.root.style.values['--blue-foreground'],'#FFFFFF');

  assert.equal(h.controller.applyTextSize('large','manual'),'large');
  assert.equal(h.state.textSize,'large');
  assert.equal(h.root.getAttribute('data-text-size'),'large');
  assert.equal(h.root.getAttribute('data-text-size-mode'),'manual');
  assert.equal(h.calls.save,2,'applyTextSize updates live DOM; its picker command persists');
  assert.equal(h.controller.resolveTheme('system'),'dark');
  assert.equal(h.controller.resolveTheme('light'),'light');
});

test('unsupported theme preferences normalize to system before touching the DOM',async()=>{
  await modulesReady;
  const h=createHarness({state:{theme:'dark'}});
  assert.equal(h.controller.applyTheme('solarized'),'system');
  assert.equal(h.state.theme,'system');
  assert.equal(h.root.getAttribute('data-theme'),'light');
});

test('system theme keeps light and dark theme-color meta entries synchronized',async()=>{
  await modulesReady;
  const h=createHarness({state:{theme:'system'}});
  assert.equal(h.controller.syncThemeColor(),true);
  assert.equal(h.lightMeta.getAttribute('media'),'(prefers-color-scheme: light)');
  assert.equal(h.darkMeta.getAttribute('media'),'(prefers-color-scheme: dark)');
  assert.equal(h.lightMeta.getAttribute('content'),'#F2F7FA');
  assert.equal(h.darkMeta.getAttribute('content'),'#101820');
});

test('theme preset applies validated CSS custom properties, switches modes and clears stale tokens',async()=>{
  await modulesReady;
  const h=createHarness();
  assert.equal(h.controller.applyThemePreset('ocean'),'ocean');
  assert.equal(h.state.themePreset,'ocean');
  assert.equal(h.state.accentColor,'');
  assert.equal(h.root.style.values['--bg'],'#F2F7FA');
  assert.equal(h.root.style.values['--blue'],'#0066CC');
  assert.equal(h.styleHost.children.length,0,'theme application must not create a dynamic style element');
  assert.equal(h.calls.save,1);
  assert.equal(h.calls.render,1);

  assert.equal(h.controller.applyTheme('dark'),'dark');
  assert.equal(h.root.style.values['--bg'],'#101820',
    'changing appearance must replace the active token map with the selected dark palette');
  assert.equal(h.root.style.values['--blue'],'#66AAFF');

  assert.equal(h.controller.applyThemePreset('default'),'default');
  assert.equal(h.root.style.values['--bg'],undefined,
    'returning to Default must clear theme-owned overrides and fall back to the shipped CSS');
  assert.equal(h.root.style.values['--blue'],undefined);
  assert.equal(h.styleHost.children.length,0);
  assert.deepEqual(h.controller.sanitizeThemeSettings('unknown',null),{
    themePreset:'default',customTheme:null
  });
});

test('system theme-color preview temporarily applies both theme modes and restores the active mode',async()=>{
  await modulesReady;
  const h=createHarness({state:{theme:'system',themePreset:'ocean'}});
  assert.equal(h.controller.syncThemeColor(),true);
  assert.equal(h.lightMeta.getAttribute('content'),'#F2F7FA');
  assert.equal(h.darkMeta.getAttribute('content'),'#101820');
  assert.equal(h.root.getAttribute('data-theme'),null,
    'theme-color preview must restore the original absent data-theme attribute');
  assert.equal(h.root.style.values['--bg'],'#F2F7FA',
    'theme-color preview must leave the effective light palette active in this harness');
});

test('failed preference persistence restores state before throwing',async()=>{
  await modulesReady;
  const h=createHarness({state:{theme:'light',accentColor:'#123456',weekStart:1},saveError:true});
  assert.throws(()=>h.controller.applyTheme('dark'),/simulated storage failure/);
  assert.equal(h.state.theme,'light');
  assert.throws(()=>h.controller.applyAccent('#ABCDEF'),/simulated storage failure/);
  assert.equal(h.state.accentColor,'#123456');
  assert.throws(()=>h.controller.setWeekStart(0),/simulated storage failure/);
  assert.equal(h.state.weekStart,1);
  assert.throws(()=>h.controller.applyThemePreset('ocean'),/simulated storage failure/);
  assert.equal(h.state.themePreset,'default');
  assert.equal(h.state.accentColor,'#123456');
});

test('text-size picker delegates selections, restores prior settings on save failure and restores focus on Done',async()=>{
  await modulesReady;
  const h=createHarness();
  assert.ok(h.controller.openTextSizePicker());
  const context=h.viewCalls.textSize.context;
  context.onSelectSize('large');
  assert.equal(h.state.textSize,'large');
  assert.equal(h.state.textSizeMode,'manual');
  assert.equal(h.calls.save,1);
  context.onDone();
  assert.equal(h.calls.hide,1);
  assert.equal(h.calls.render,1);
  assert.equal(h.controller.isDisposed,false);

  const failed=createHarness({saveError:true});
  failed.controller.openTextSizePicker();
  failed.viewCalls.textSize.context.onSelectSize('maximum');
  assert.equal(failed.state.textSize,'standard');
  assert.match(failed.calls.toasts.at(-1),/previous setting was restored/);
});

test('theme, accent, appearance, week-start and name picker renderers receive safe callbacks',async()=>{
  await modulesReady;
  const h=createHarness({state:{userName:'Ashu'}});
  h.controller.openThemePresetPicker();
  h.viewCalls.theme.context.onSelect('ocean');
  assert.equal(h.state.themePreset,'ocean');
  assert.equal(h.calls.hide,1);

  h.controller.openAccentPicker();
  await h.viewCalls.accent.context.onApply('#ABCDEF');
  assert.equal(h.state.accentColor,'#ABCDEF');

  h.controller.openAppearancePicker();
  h.viewCalls.appearance.context.onSelect('dark');
  assert.equal(h.state.theme,'dark');

  h.controller.openWeekStartPicker();
  h.viewCalls.weekStart.context.onSelect(0);
  assert.equal(h.state.weekStart,0);

  assert.equal(h.controller.openNameForm(),true);
  const nameContext=h.viewCalls.name.context;
  nameContext.onSave('  Alex   Smith ');
  assert.equal(h.state.userName,'Alex Smith');
  assert.equal(h.calls.scheduled.length,1);
  h.calls.scheduled[0]();
  assert.equal(h.calls.hide,5);
});

test('custom theme import rejects oversize and invalid data while preserving current preferences',async()=>{
  await modulesReady;
  const h=createHarness({state:{themePreset:'default',customTheme:null,accentColor:'#123456'}});
  assert.equal(await h.controller.importThemeFile({size:60*1024,content:'{}'}),false);
  assert.match(h.calls.alerts.at(-1).message,/50KB/);
  assert.equal(await h.controller.importThemeFile({size:10,content:'not json'}),false);
  assert.deepEqual(h.calls.diagnostics,['app-preferences-read-failed']);
  assert.equal(h.state.themePreset,'default');
  assert.equal(h.state.accentColor,'#123456');
  assert.match(h.calls.alerts.at(-1).message,/could not be imported/);
});

test('valid custom theme import commits once and replaces any accent override',async()=>{
  await modulesReady;
  const theme={
    name:'Imported',
    light:{bg:'#F5F5F5',card:'#FFFFFF',text:'#111111',blue:'#0055AA'},
    dark:{bg:'#101010',card:'#202020',text:'#F1F1F1',blue:'#66AAFF'}
  };
  const h=createHarness({state:{themePreset:'default',accentColor:'#123456'}});
  const result=await h.controller.importThemeFile({size:JSON.stringify(theme).length,content:JSON.stringify(theme)});
  assert.equal(result,true);
  assert.equal(h.state.themePreset,'custom');
  assert.equal(h.state.customTheme.name,'Imported');
  assert.equal(h.state.accentColor,'');
  assert.equal(h.calls.save,1);
  assert.equal(h.calls.render,1);
  assert.equal(h.styleHost.children.length,0,'custom-theme import must not inject a style element');
  assert.equal(h.root.style.values['--bg'],'#F5F5F5');
  assert.equal(h.root.style.values['--blue'],'#0055AA');
});

test('iOS install guide uses view renderer; dispose invalidates delayed theme imports and future UI actions',async()=>{
  await modulesReady;
  let resolveRead;
  const h=createHarness({readThemeFile:()=>new Promise(resolve=>{resolveRead=resolve;})});
  h.controller.openIOSInstallGuide();
  assert.equal(h.viewCalls.ios.context.installShareSvg instanceof Function,true);
  const pending=h.controller.importThemeFile({size:10});
  h.controller.dispose();
  resolveRead('{"name":"Imported"}');
  assert.equal(await pending,false);
  assert.equal(h.controller.isDisposed,true);
  assert.equal(h.controller.openAccentPicker(),false);
  assert.equal(h.controller.renderSettings(fakeNode()),false);
});

test('Settings controller manages vacation mode setup, validation rollback, and ending vacation',async()=>{
  await modulesReady;
  let vacationContext=null;
  const h=createHarness({
    state:{
      habits:[
        {id:'h1',name:'Read',archived:false,type:'daily'},
        {id:'h2',name:'Run',archived:false,type:'daily'},
        {id:'h3',name:'Old',archived:true,type:'daily'}
      ],
      vacation:SettingsModel.defaultVacation()
    }
  });
  let mockToday=new Date(2026,11,19);
  h.dependencies.view.renderVacationSheet=(_host,context)=>{
    vacationContext=context;
    return fakeNode('div');
  };
  h.dependencies.todayDate=()=>new Date(mockToday);
  h.dependencies.formatLocalDate=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const controller=createSettingsController(h.dependencies);

  assert.ok(controller.openVacationSheet());
  assert.ok(vacationContext);
  assert.deepEqual(vacationContext.habits.map(habit=>habit.id),['h1','h2']);
  assert.equal(vacationContext.todayKey,'2026-12-19');

  vacationContext.onSave({startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['h1']});
  assert.equal(h.state.vacation.active,true);
  assert.deepEqual(h.state.vacation.habitIds,['h1']);
  assert.equal(h.calls.save,1);
  assert.equal(h.calls.render,1);
  assert.match(h.calls.toasts.at(-1),/Vacation saved · 1 habit paused/);

  const canceledSameDay=controller.endVacation();
  assert.equal(canceledSameDay.active,false);
  assert.equal(canceledSameDay.history.length,0);

  vacationContext.onSave({startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['h1']});
  mockToday=new Date(2026,11,21);
  const endedLater=controller.endVacation();
  assert.equal(endedLater.active,false);
  assert.equal(endedLater.history.length,1);
  assert.deepEqual(endedLater.history[0],{
    startDate:'2026-12-19',endDate:'2026-12-20',habitIds:['h1']
  });
  assert.match(h.calls.toasts.at(-1),/Vacation ended/);
});



test('theme file import rejects missing, non-finite and negative byte sizes before reading',async()=>{
  await modulesReady;
  const invalidFiles=[
    {content:'{}'},
    {size:null,content:'{}'},
    {size:'10',content:'{}'},
    {size:NaN,content:'{}'},
    {size:Infinity,content:'{}'},
    {size:-1,content:'{}'},
    {size:'not-a-number',content:'{}'}
  ];
  for(const file of invalidFiles){
    let reads=0;
    const h=createHarness({readThemeFile:async()=>{reads++;return '{}';}});
    assert.equal(await h.controller.importThemeFile(file),false);
    assert.equal(reads,0,'invalid byte metadata must be rejected before reading the file');
    assert.match(h.calls.alerts.at(-1).message,/50KB/);
    assert.equal(h.state.themePreset,'default');
  }
});

test('retained Settings modal callbacks become inert after controller disposal',async()=>{
  await modulesReady;
  const h=createHarness();
  h.controller.openAccentPicker();
  const context=h.viewCalls.accent.context;
  h.controller.dispose();
  assert.equal(await context.onApply('#123456'),false);
  context.onClose();
  context.onReset();
  assert.equal(h.calls.hide,0);
  assert.equal(h.calls.render,0);
  assert.equal(h.calls.save,0);
});

test('custom categories persist atomically and duplicate categories are rejected',async()=>{
  await modulesReady;
  const h=createHarness();
  assert.equal(h.controller.addHabitCategory('  Outdoors  '),true);
  assert.deepEqual(h.state.customCategories,['Outdoors']);
  assert.equal(h.calls.save,1);
  assert.equal(h.calls.render,1);
  assert.equal(h.controller.addHabitCategory('outdoors'),false);
  assert.equal(h.controller.addHabitCategory('Health'),false);
  assert.deepEqual(h.state.customCategories,['Outdoors']);
  assert.equal(h.calls.save,1);
});

test('in-use categories cannot be removed and failed category writes roll back state',async()=>{
  await modulesReady;
  const h=createHarness({state:{
    customCategories:['Outdoors','Creative'],
    habits:[{id:'h1',category:'Outdoors'}]
  }});
  assert.equal(h.controller.removeHabitCategory('Outdoors'),false);
  assert.deepEqual(h.state.customCategories,['Outdoors','Creative']);
  assert.equal(h.controller.removeHabitCategory('Creative'),true);
  assert.deepEqual(h.state.customCategories,['Outdoors']);
  assert.equal(h.calls.save,1);

  const failed=createHarness({saveError:true});
  assert.equal(failed.controller.addHabitCategory('Reading'),false);
  assert.deepEqual(failed.state.customCategories,[]);
  assert.equal(failed.calls.save,1);
});

