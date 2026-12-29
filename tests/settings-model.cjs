'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
let model;
before(async()=>{
  const module=await import(pathToFileURL(path.join(__dirname,'..','src','models','settings-model.mjs')).href);
  model=module.SettingsModel;
});
const plain=value=>JSON.parse(JSON.stringify(value));

test('Stats preferences accept current-streak sorting and safely normalize unknown sort values',()=>{
  const defaults=model.defaultStatsPreferences();
  assert.equal(defaults.sort,'attention');
  assert.equal(model.sanitizeStatsPreferences({...defaults,sort:'streak'}).sort,'streak');
  assert.equal(model.sanitizeStatsPreferences({...defaults,sort:'unsupported'}).sort,'attention');
});

test('accent migration rejects invalid values and the retired system-blue default',()=>{
  assert.equal(model.migrateAccent('#AABBCC'),'#AABBCC');
  assert.equal(model.migrateAccent('#aabbcc'),'#aabbcc');
  assert.equal(model.migrateAccent('#007AFF'),'');
  assert.equal(model.migrateAccent('#007aff'),'');
  assert.equal(model.migrateAccent('blue'),'');
  assert.equal(model.migrateAccent('#12345'),'');
  assert.equal(model.migrateAccent(null),'');
});

test('text size and mode normalization use supported settings and stable defaults',()=>{
  assert.deepEqual(plain(model.TEXT_SIZE_OPTIONS.map(option=>option.value)),[
    'standard','large','larger','extra-large','maximum'
  ]);
  assert.equal(model.sanitizeTextSize('maximum'),'maximum');
  assert.equal(model.sanitizeTextSize('unknown'),'standard');
  assert.equal(model.sanitizeTextSizeMode('system'),'system');
  assert.equal(model.sanitizeTextSizeMode('auto'),'manual');
  assert.equal(model.textSizeOption('larger').percent,150);
  assert.equal(model.textSizeOption('unknown').value,'standard');
});

test('grace-day history is bounded and accepts only legacy-compatible date keys',()=>{
  const values={
    '2026-1-1':true,
    '2026-12-31':false,
    '2026-99-99':true,
    'bad-date':true,
    '2026-01-01-extra':true
  };
  const cursor=new Date(2026,0,1);
  for(let index=0;index<305;index++){
    const key=cursor.getFullYear()+'-'+String(cursor.getMonth()+1).padStart(2,'0')+'-'+
      String(cursor.getDate()).padStart(2,'0');
    values[key]=true;
    cursor.setDate(cursor.getDate()+1);
  }
  const clean=model.sanitizeGraceUsed(values);
  assert.equal(Object.keys(clean).length,300);
  assert.equal(clean['2026-1-1'],true);
  assert.equal(clean['2026-12-31'],true);
  assert.equal(Object.prototype.hasOwnProperty.call(clean,'2026-99-99'),false,
    'impossible calendar dates must not enter grace-day history');
  assert.equal(Object.prototype.hasOwnProperty.call(clean,'bad-date'),false);
  assert.equal(clean['2026-10-25'],true);
  assert.equal(Object.prototype.hasOwnProperty.call(clean,'2026-10-26'),false,
    'stop accepting additional valid entries after the 300-key safety cap');
});

test('custom theme validation sanitizes palettes and rejects unsafe color syntax',()=>{
  const valid={
    name:'  Soft Slate  ',
    light:{
      bg:'#F5F5F5',card:'#FFFFFF',text:'#202020',muted:'#505050',
      blue:'#336699',sep:'rgba(0,0,0,.12)',gradColors:['#336699','#99AABB']
    },
    dark:{
      bg:'#202020',card:'#303030',text:'#F5F5F5',muted:'#BBBBBB',
      blue:'#99CCFF',fill:'#202020',gradColors:['#223344','#445566','#667788']
    }
  };
  const clean=model.validateTheme(valid);
  assert.equal(clean.name,'Soft Slate');
  assert.equal(clean.light.gradColors.length,2);
  assert.deepEqual(plain(clean.dark.gradColors),['#223344','#445566','#667788']);
  const invalidAlpha=structuredClone(valid);
  invalidAlpha.light.sep='rgba(256,0,0,.12)';
  assert.equal(model.validateTheme(invalidAlpha),null);
  assert.equal(model.validateTheme({...valid,light:{...valid.light,blue:'url(javascript:alert(1))'}}),null);
  assert.equal(model.validateTheme({...valid,dark:{...valid.dark,gradColors:['#000000']}}),null);
  assert.equal(model.validateTheme({...valid,name:' '.repeat(3)}),null);
  assert.equal(model.validateTheme([]),null);
});

test('theme selection accepts installed presets and validates custom themes with safe fallback',()=>{
  const presets={nord:{name:'Nord'},github:{name:'GitHub'}};
  const custom={
    name:'Custom',
    light:{bg:'#FFFFFF',text:'#111111'},
    dark:{bg:'#000000',text:'#FFFFFF'}
  };
  assert.deepEqual(plain(model.sanitizeThemeSettings('nord',null,presets)),{
    themePreset:'nord',customTheme:null
  });
  assert.deepEqual(plain(model.sanitizeThemeSettings('custom',custom,presets)),{
    themePreset:'custom',customTheme:custom
  });
  assert.deepEqual(plain(model.sanitizeThemeSettings('unknown',custom,presets)),{
    themePreset:'default',customTheme:null
  });
  assert.deepEqual(plain(model.sanitizeThemeSettings('custom',{...custom,name:''},presets)),{
    themePreset:'default',customTheme:null
  });
  assert.deepEqual(plain(model.sanitizeThemeSettings('default',custom,presets)),{
    themePreset:'default',customTheme:null
  });
});

test('theme variables preserve contrast adjustment, gradients and per-mode isolation',()=>{
  const theme={
    light:{
      bg:'#FFFFFF',card:'#F5F5F5',text:'#111111',blue:'#336699',
      green:'#228833',gradColors:['#336699','#99AABB']
    },
    dark:{bg:'#111111',card:'#222222',text:'#FFFFFF',red:'#FF4444'}
  };
  const calls=[];
  const helpers={
    contrastSafeColor:(color,surfaces,minimum)=>{
      calls.push({color,surfaces,minimum});
      return color.toUpperCase();
    },
    contrastTextColor:color=>color==='#336699'?'#FFFFFF':'#000000'
  };
  const light=model.buildThemeVariables(theme,'light',helpers);
  assert.equal(light['--bg'],'#FFFFFF');
  assert.equal(light['--blue-foreground'],'#FFFFFF');
  assert.equal(light['--green-foreground'],'#000000');
  assert.equal(light['--grad'],'linear-gradient(135deg,#336699 0%,#99AABB 100%)');
  assert.equal(light['--red'],undefined,'tokens absent from the active palette must remain unset');
  const dark=model.buildThemeVariables(theme,'dark',helpers);
  assert.equal(dark['--bg'],'#111111');
  assert.equal(dark['--red'],'#FF4444');
  assert.equal(dark['--blue'],undefined,'light-only tokens must not leak into the dark palette');
  assert.ok(calls.some(call=>call.minimum===4.6));
  const primaryTextCall=calls.find(call=>call.color==='#111111' && call.minimum===4.5);
  assert.ok(primaryTextCall,'primary text must be contrast-checked');
  assert.ok(primaryTextCall.surfaces.length>2,
    'primary text must be checked against status badges and banner surfaces as well as page/card surfaces');
  assert.ok(primaryTextCall.surfaces.includes('#F5F5F5'),
    'the configured card surface remains part of the contrast guard');
  assert.throws(()=>model.buildThemeVariables(theme,'light',{}),/contrast helpers/);
  assert.deepEqual(plain(model.THEME_VARIABLE_NAMES),[
    '--bg','--card','--text','--muted','--blue','--green','--orange','--red',
    '--sep','--fill','--tabbar-bg','--blue-foreground','--green-foreground',
    '--today-progress-count-color','--grad'
  ]);
});

test('theme resolution is deterministic for explicit and system preferences',()=>{
  assert.equal(model.resolveTheme('light',true),'light');
  assert.equal(model.resolveTheme('dark',false),'dark');
  assert.equal(model.resolveTheme('system',true),'dark');
  assert.equal(model.resolveTheme('invalid',false),'light');
});

test('application preference normalization retains the persisted schema and safe defaults',()=>{
  const themeSettings={themePreset:'nord',customTheme:null};
  const parsed={
    userName:'  Ash  ',theme:'dark',weekStart:0,lastBackupAt:123456,
    accentColor:'#ABCDEF',graceEnabled:true,
    graceUsed:{'2026-12-01':true,'unsafe':true},
    activityMigrationVersion:3,themePreset:'nord',customTheme:null,
    textSize:'larger',textSizeMode:'system',hapticsEnabled:false,
    ignored:'not copied'
  };
  const clean=model.sanitizeAppPreferences(parsed,themeSettings,value=>value.trim());
  assert.deepEqual(plain(clean),{
    userName:'Ash',theme:'dark',weekStart:0,lastBackupAt:123456,
    accentColor:'#ABCDEF',graceEnabled:true,
    graceUsed:{'2026-12-01':true},
    activityMigrationVersion:1,themePreset:'nord',customTheme:null,
    textSize:'larger',textSizeMode:'system',hapticsEnabled:false
  });
  for(const value of [NaN,Infinity,-1,'123']){
    assert.equal(model.sanitizeAppPreferences({lastBackupAt:value},themeSettings).lastBackupAt,null);
  }
  const defaults=model.sanitizeAppPreferences({},null);
  assert.deepEqual(plain(defaults),{
    userName:'',theme:'system',weekStart:1,lastBackupAt:null,
    accentColor:'',graceEnabled:false,graceUsed:{},
    activityMigrationVersion:0,themePreset:'default',customTheme:null,
    textSize:'standard',textSizeMode:'manual',hapticsEnabled:true
  });
});

test('theme bootstrap settings sanitize imported early-cache values and serialize the same compact shape',()=>{
  const presets={nord:{}};
  assert.equal(model.sanitizeThemeBootstrap(null,presets),null);
  assert.equal(model.sanitizeThemeBootstrap([],presets),null);
  const clean=model.sanitizeThemeBootstrap({
    theme:'invalid',accentColor:'#007AFF',themePreset:'unknown',
    customTheme:{name:'bad'}
  },presets);
  assert.deepEqual(plain(clean),{
    theme:'system',accentColor:'',themePreset:'default',customTheme:null
  });
  assert.deepEqual(plain(model.themeBootstrapSnapshot({
    theme:'dark',accentColor:'#123456',themePreset:'custom',customTheme:{name:'A'}
  })),{
    theme:'dark',accentColor:'#123456',themePreset:'custom',customTheme:{name:'A'}
  });
});

test('statistics display preferences default compactly and sanitize only supported values',()=>{
  assert.deepEqual(plain(model.defaultStatsPreferences()),{
    monthlyCollapsed:true,yearlyCollapsed:true,weeklyCollapsed:true,
    categoriesCollapsed:true,sort:'attention'
  });
  assert.deepEqual(plain(model.sanitizeStatsPreferences({
    monthlyCollapsed:false,yearlyCollapsed:false,weeklyCollapsed:'yes',
    categoriesCollapsed:false,sort:'highest',extra:true
  })),{
    monthlyCollapsed:false,yearlyCollapsed:false,weeklyCollapsed:true,
    categoriesCollapsed:false,sort:'highest'
  });
  assert.deepEqual(plain(model.sanitizeStatsPreferences({
    sort:'unexpected',monthlyCollapsed:1
  })),plain(model.defaultStatsPreferences()));
});

test('preference normalization handles malformed input without mutating caller-owned objects',()=>{
  const custom={
    name:'Safe',
    light:{bg:'#FFFFFF',text:'#111111'},
    dark:{bg:'#000000',text:'#FFFFFF'}
  };
  const before=JSON.stringify(custom);
  const parsed={
    themePreset:'custom',customTheme:custom,
    graceUsed:{'2026-12-01':true},textSize:'large'
  };
  const settings=model.sanitizeThemeSettings(parsed.themePreset,parsed.customTheme,{});
  const clean=model.sanitizeAppPreferences(parsed,settings);
  assert.equal(clean.themePreset,'custom');
  assert.equal(JSON.stringify(custom),before);
  assert.deepEqual(parsed.graceUsed,{'2026-12-01':true});
});

test('vacation mode sanitizes, freezes selected habits across dates, and preserves past ranges in history on end',()=>{
  const validIds=new Set(['h1','h2']);
  assert.deepEqual(plain(model.defaultVacation()),{
    active:false,startDate:null,endDate:null,habitIds:[],history:[]
  });

  const dirty=model.sanitizeVacation({
    active:true,
    startDate:'2026-12-19',
    endDate:'2026-02-30',
    habitIds:['h1','h1','missing','bad id!'],
    history:[
      {startDate:'2026-11-01',endDate:'2026-11-04',habitIds:['h2','missing']},
      {startDate:'2026-11-10',endDate:'2026-11-08',habitIds:['h1']}
    ]
  },validIds);
  assert.deepEqual(plain(dirty),{
    active:true,
    startDate:'2026-12-19',
    endDate:null,
    habitIds:['h1'],
    history:[{startDate:'2026-11-01',endDate:'2026-11-04',habitIds:['h2']}]
  });

  const activeVacation=model.startOrUpdateVacation(dirty,{
    startDate:'2026-12-19',
    endDate:'2026-12-22',
    habitIds:['h1']
  },validIds);
  const h1={id:'h1',archived:false};
  const h2={id:'h2',archived:false};
  const archivedH1={id:'h1',archived:true};
  assert.equal(model.isVacationActiveOnDate(activeVacation,'2026-12-19'),true);
  assert.equal(model.isVacationActiveOnDate(activeVacation,'2026-12-23'),false);
  assert.equal(model.isHabitOnVacation(activeVacation,h1,'2026-12-20','2026-12-20'),true);
  assert.equal(model.isHabitOnVacation(activeVacation,h2,'2026-12-20','2026-12-20'),false);
  assert.equal(model.isHabitOnVacation(activeVacation,archivedH1,'2026-12-20','2026-12-20'),false);
  assert.equal(model.isHabitOnVacation(activeVacation,h2,'2026-11-02','2026-12-20'),true);

  const endedEarly=model.endVacation(activeVacation,'2026-12-21','2026-12-20',validIds);
  assert.equal(endedEarly.changed,true);
  assert.equal(endedEarly.vacation.active,false);
  assert.equal(endedEarly.vacation.history.length,2);
  assert.deepEqual(plain(endedEarly.vacation.history[1]),{
    startDate:'2026-12-19',endDate:'2026-12-20',habitIds:['h1']
  });
  assert.equal(model.isHabitOnVacation(endedEarly.vacation,h1,'2026-12-20','2026-12-21'),true,
    'past vacation days must remain frozen in history so streaks do not retroactively break');
  assert.equal(model.isHabitOnVacation(endedEarly.vacation,h1,'2026-12-21','2026-12-21'),false,
    'today is unpaused immediately upon ending vacation');

  const expired=model.reconcileExpiredVacation(activeVacation,'2026-12-23',validIds);
  assert.equal(expired.changed,true);
  assert.equal(expired.vacation.active,false);
  assert.deepEqual(plain(expired.vacation.history.at(-1)),{
    startDate:'2026-12-19',endDate:'2026-12-22',habitIds:['h1']
  });
});

