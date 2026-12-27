'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/bootstrap/theme.js'),'utf8');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

function runBootstrap(settings,prefersDark=false,rawOverride){
  let persisted=typeof rawOverride==='string' ? rawOverride : JSON.stringify(settings);
  const properties=Object.create(null);
  const attributes=Object.create(null);
  const rootElement={
    style:{
      setProperty(name,value){properties[name]=String(value);},
      removeProperty(name){delete properties[name];}
    },
    setAttribute(name,value){attributes[name]=String(value);},
    getAttribute(name){return attributes[name]??null;},
    removeAttribute(name){delete attributes[name];}
  };
  const sandbox={
    localStorage:{
      getItem(){return persisted;},
      setItem(_key,value){persisted=String(value);}
    },
    document:{documentElement:rootElement},
    window:{
      matchMedia(){return {matches:prefersDark};},
      HABIT_THEMES:{}
    }
  };
  vm.runInNewContext(source,sandbox,{timeout:1000});
  return {
    properties,attributes,
    get persisted(){return JSON.parse(persisted);}
  };
}

test('pre-paint bootstrap allowlists theme preference and canonicalizes unsafe accent data',()=>{
  const result=runBootstrap({
    theme:'url(javascript:alert(1))',
    themePreset:'missing-preset',
    customTheme:null,
    accentColor:'url(javascript:alert(2))'
  },true);
  assert.equal(result.attributes['data-theme'],'dark');
  assert.deepEqual(result.persisted,{
    theme:'system',
    accentColor:'',
    themePreset:'default',
    customTheme:null
  });
  assert.equal(result.properties['--blue'],undefined);
});

test('pre-paint bootstrap rejects oversized theme cache before JSON parsing',()=>{
  const raw=JSON.stringify({
    theme:'dark',
    accentColor:'#123456',
    themePreset:'custom',
    customTheme:{
      name:'A valid theme',
      light:{bg:'#FFFFFF'},
      dark:{bg:'#111111'}
    }
  })+' '.repeat(9000);
  const result=runBootstrap(null,false,raw);
  assert.equal(result.attributes['data-theme'],'light');
  assert.deepEqual(result.persisted,{
    theme:'system',
    accentColor:'',
    themePreset:'default',
    customTheme:null
  });
  assert.equal(result.properties['--bg'],undefined);
});

test('pre-paint bootstrap rejects non-string preset identifiers without coercion',()=>{
  const result=runBootstrap({
    theme:'dark',
    accentColor:'',
    themePreset:{toString:null,valueOf:null},
    customTheme:null
  });
  assert.equal(result.attributes['data-theme'],'dark');
  assert.deepEqual(result.persisted,{
    theme:'dark',
    accentColor:'',
    themePreset:'default',
    customTheme:null
  });
});

test('pre-paint bootstrap writes only the canonical theme preference schema',()=>{
  const result=runBootstrap({
    theme:'light',
    accentColor:'#112233',
    themePreset:'default',
    customTheme:{name:'Unused custom data',light:{bg:'#FFFFFF'},dark:{bg:'#000000'}},
    privateNote:'must not be copied into the bootstrap cache',
    unknown:{nested:true}
  });
  assert.deepEqual(result.persisted,{
    theme:'light',
    accentColor:'#112233',
    themePreset:'default',
    customTheme:null
  });
});

test('pre-paint bootstrap normalizes non-object persisted theme state',()=>{
  const result=runBootstrap(null);
  assert.equal(result.attributes['data-theme'],'light');
  assert.deepEqual(result.persisted,{
    theme:'system',
    accentColor:'',
    themePreset:'default',
    customTheme:null
  });
});

test('pre-paint custom theme validation rejects out-of-range RGB channels',()=>{
  const result=runBootstrap({
    theme:'light',
    themePreset:'custom',
    customTheme:{
      name:'Unsafe alpha channel',
      light:{bg:'#FFFFFF',sep:'rgba(256, 0, 0, 0.5)'},
      dark:{bg:'#111111'}
    },
    accentColor:''
  });
  assert.equal(result.attributes['data-theme'],'light');
  assert.equal(result.persisted.themePreset,'default');
  assert.equal(result.persisted.customTheme,null);
});

test('pre-paint custom theme validation accepts valid in-range alpha colors',()=>{
  const result=runBootstrap({
    theme:'light',
    themePreset:'custom',
    customTheme:{
      name:'Valid alpha channel',
      light:{bg:'#FFFFFF',sep:'rgba(255, 0, 128, 0.5)'},
      dark:{bg:'#111111',sep:'rgba(0, 128, 255, 1)'}
    },
    accentColor:''
  });
  assert.equal(result.attributes['data-theme'],'light');
  assert.equal(result.persisted.themePreset,'custom');
  assert.equal(result.properties['--sep'],'rgba(255, 0, 128, 0.5)');
});

test('CI pins the Pillow wheel with a SHA-256 requirement hash and scopes pull-request read access',()=>{
  const workflow=read('.github/workflows/ci.yaml');
  const requirements=read('requirements-gif.txt');
  const topPermissions=workflow.match(/^permissions:\n((?:  [^\n]+\n)+)/m);
  assert.ok(topPermissions);
  assert.match(topPermissions[1],/contents: read/);
  assert.doesNotMatch(topPermissions[1],/pull-requests/);
  const quality=workflow.split('  quality:\n')[1].split('  browser-compatibility:\n')[0];
  assert.match(quality,/permissions:\n      contents: read\n      pull-requests: read/);
  assert.match(workflow,/python3\.12 -m venv \/tmp\/habit-tracker-gif-env/);
  assert.match(workflow,/pip install --disable-pip-version-check --require-hashes --only-binary=:all: -r requirements-gif\.txt/);
  assert.match(requirements,/^Pillow==13\.0\.0 \\\n\s+--hash=sha256:42d63be3af4f9b951b199b0a9d23365d37ab14687e6d77b74940432c8515c4ca$/m);
});


test('built-in theme palettes are deeply frozen and cannot be replaced globally',()=>{
  const themesSource=read('src/bootstrap/themes.js');
  const sandbox={window:{}};
  vm.runInNewContext(themesSource,sandbox,{timeout:1000});
  const themes=sandbox.window.HABIT_THEMES;
  assert.deepEqual(Object.keys(themes).sort(),[
    'catppuccin','dracula','github','gruvbox','nord','solarized'
  ]);
  for(const theme of Object.values(themes)){
    assert.equal(Object.isFrozen(theme),true);
    for(const mode of ['light','dark']){
      assert.equal(Object.isFrozen(theme[mode]),true);
      assert.equal(Object.isFrozen(theme[mode].gradColors),true);
    }
  }
  assert.equal(Object.getOwnPropertyDescriptor(sandbox.window,'HABIT_THEMES').writable,false);
  assert.throws(()=>vm.runInNewContext(
    "'use strict'; window.HABIT_THEMES.nord.light.bg='#000000';",sandbox
  ),error=>error&&error.name==='TypeError');
  assert.throws(()=>vm.runInNewContext(
    "'use strict'; window.HABIT_THEMES={};",sandbox
  ),error=>error&&error.name==='TypeError');
});
