'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const sandbox={window:{}};
const source=fs.readFileSync(path.join(__dirname,'..','settings-model.js'),'utf8');
vm.runInNewContext(source,sandbox,{filename:'settings-model.js'});
const model=sandbox.window.SettingsModel;
const plain=value=>JSON.parse(JSON.stringify(value));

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
  let generated=0;
  for(let year=2020;year<=2035 && generated<305;year++){
    for(let month=1;month<=12 && generated<305;month++){
      for(let day=1;day<=31 && generated<305;day++){
        const key=year+'-'+month+'-'+day;
        if(Object.prototype.hasOwnProperty.call(values,key)) continue;
        values[key]=true;
        generated++;
      }
    }
  }
  const clean=model.sanitizeGraceUsed(values);
  assert.equal(Object.keys(clean).length,300);
  assert.equal(clean['2026-1-1'],true);
  assert.equal(clean['2026-12-31'],true);
  assert.equal(clean['2026-99-99'],true,'preserve the current shape validation contract');
  assert.equal(Object.prototype.hasOwnProperty.call(clean,'bad-date'),false);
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

test('theme CSS generation preserves contrast adjustment and gradient token generation',()=>{
  const theme={
    light:{
      bg:'#FFFFFF',card:'#F5F5F5',text:'#111111',blue:'#336699',
      green:'#228833',gradColors:['#336699','#99AABB']
    },
    dark:{bg:'#111111',card:'#222222',text:'#FFFFFF',red:'#FF4444'}
  };
  const calls=[];
  const css=model.buildThemeStyle(theme,{
    contrastSafeColor:(color,surfaces,minimum)=>{
      calls.push({color,surfaces,minimum});
      return color.toUpperCase();
    },
    contrastTextColor:color=>color==='#336699'?'#FFFFFF':'#000000'
  });
  assert.match(css,/:root\[data-theme="light"\]/);
  assert.match(css,/:root\[data-theme="dark"\]/);
  assert.match(css,/--blue-foreground:#FFFFFF/);
  assert.match(css,/--green-foreground:#000000/);
  assert.match(css,/--grad:linear-gradient\(135deg,#336699 0%,#99AABB 100%\)/);
  assert.equal(calls.some(call=>call.minimum===4.6),true);
  assert.throws(()=>model.buildThemeStyle(theme,{}),/contrast helpers/);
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
