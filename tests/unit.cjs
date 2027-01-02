'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net');

let browser, page, api, server, origin;

async function reservePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function waitForServer(url) {
  const until = Date.now() + 15000;
  while (Date.now() < until) {
    try { if ((await fetch(url)).ok) return; } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('Local server did not start');
}

async function waitForHabitAppReady(targetPage) {
  await targetPage.waitForFunction(() =>
    window.HabitAppReady && typeof window.HabitAppReady.then === 'function'
  );
  await targetPage.evaluate(() => window.HabitAppReady);
}

before(async () => {
  const port = await reservePort();
  origin = `http://127.0.0.1:${port}`;
  server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: process.cwd(), stdio: 'ignore'
  });
  await waitForServer(origin);
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  await page.addInitScript(() => {
    window.__HT_TEST__ = true;
    // Unit tests exercise the normal app shell, not the first-run welcome screen.
    localStorage.setItem('ht:onboarding:completed:v1', '1');
  });
  await page.goto(origin, { waitUntil: 'networkidle' });
  await waitForHabitAppReady(page);
  api = await page.evaluate(() => ({ constants: window.__HT_TEST_API__.constants }));
});

after(async () => {
  if (browser) await browser.close();
  if (server) server.kill('SIGTERM');
});

const call = (name, ...args) => page.evaluate(({ name, args }) => {
  const revive = value => value && typeof value === 'object' && value.__date
    ? new Date(value.__date)
    : value;
  const fn = window.__HT_TEST_API__[name];
  return fn(...args.map(revive));
}, { name, args });

const habit = (overrides = {}) => ({
  id: 'test-habit', name: 'Read', type: 'daily', color: '#34C759',
  icon: '📚', order: 0, archived: false, paused: false,
  startDate: '2025-01-01', customTarget: 4, specificDays: [1,2,3,4,5],
  timeOfDay: 'anytime', ...overrides
});

async function installLocalStorageQuota(limitBytes) {
  return page.evaluate(limit => {
    if (window.__htStorageQuotaControl) throw new Error('Storage quota simulation is already installed');
    const originalSetItem = Storage.prototype.setItem;
    const control = { originalSetItem, limitBytes:limit };
    window.__htStorageQuotaControl = control;
    const usedBytes = () => {
      let used = 0;
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        const value = localStorage.getItem(key) || '';
        used += (key.length + value.length) * 2;
      }
      return used;
    };
    control.usedBytes = usedBytes;
    Storage.prototype.setItem = function(key,value) {
      if (this !== localStorage) return originalSetItem.call(this,key,value);
      const name = String(key);
      const nextValue = String(value);
      const previousValue = localStorage.getItem(name);
      const previousBytes = previousValue === null ? 0 : (name.length + previousValue.length) * 2;
      const nextBytes = (name.length + nextValue.length) * 2;
      const projectedBytes = usedBytes() - previousBytes + nextBytes;
      if (projectedBytes > control.limitBytes) {
        throw new DOMException('Simulated localStorage quota exceeded','QuotaExceededError');
      }
      return originalSetItem.call(this,name,nextValue);
    };
    return {usedBytes:usedBytes(),limitBytes:control.limitBytes};
  },limitBytes);
}

async function setLocalStorageQuota(limitBytes) {
  return page.evaluate(limit => {
    const control = window.__htStorageQuotaControl;
    if (!control) throw new Error('Storage quota simulation is not installed');
    control.limitBytes = limit;
    return {usedBytes:control.usedBytes(),limitBytes:control.limitBytes};
  },limitBytes);
}

async function restoreQuotaTestFixture(fixture) {
  await page.evaluate(({originalState,originalStorage}) => {
    const control = window.__htStorageQuotaControl;
    if (control) Storage.prototype.setItem = control.originalSetItem;
    delete window.__htStorageQuotaControl;
    const nativeSetItem = Storage.prototype.setItem;
    localStorage.clear();
    for (const [key,value] of Object.entries(originalStorage)) nativeSetItem.call(localStorage,key,value);
    const api = window.__HT_TEST_API__;
    api.setState(originalState);
    api.resetMonthCache();
  },fixture);
  await page.reload({waitUntil:'networkidle'});
}

function linearRgbChannel(channel){
  const value = Number(channel) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
function relativeLuminance(hex){
  const value = String(hex).replace('#','');
  const rgb = [0,2,4].map(offset => parseInt(value.slice(offset,offset+2),16));
  return 0.2126*linearRgbChannel(rgb[0]) +
    0.7152*linearRgbChannel(rgb[1]) +
    0.0722*linearRgbChannel(rgb[2]);
}
function contrastRatio(first,second){
  const values=[relativeLuminance(first),relativeLuminance(second)].sort((a,b)=>b-a);
  return (values[0]+0.05)/(values[1]+0.05);
}

test('text-size preferences are allowlisted and reject invalid values', async () => {
  assert.equal(await call('sanitizeTextSize','standard'),'standard');
  assert.equal(await call('sanitizeTextSize','large'),'large');
  assert.equal(await call('sanitizeTextSize','larger'),'larger');
  assert.equal(await call('sanitizeTextSize','extra-large'),'extra-large');
  assert.equal(await call('sanitizeTextSize','maximum'),'maximum');
  assert.equal(await call('sanitizeTextSize','300%'),'standard');
  assert.equal(await call('sanitizeTextSize',null),'standard');
});


test('system text-size mode is allowlisted and applied without changing manual presets', async () => {
  assert.equal(await call('sanitizeTextSizeMode','manual'),'manual');
  assert.equal(await call('sanitizeTextSizeMode','system'),'system');
  assert.equal(await call('sanitizeTextSizeMode','unexpected'),'manual');
  assert.equal(await call('sanitizeTextSizeMode',null),'manual');

  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const supported = api.supportsSystemTextSize();
    api.applyTextSize('larger','system');
    const system = {
      mode:document.documentElement.dataset.textSizeMode,
      size:document.documentElement.dataset.textSize,
      supported
    };
    api.applyTextSize('standard','manual');
    const manual = {
      mode:document.documentElement.dataset.textSizeMode,
      size:document.documentElement.dataset.textSize
    };
    return {system,manual};
  });
  assert.equal(typeof result.system.supported,'boolean');
  assert.deepEqual(result.system,{mode:'system',size:'larger',supported:result.system.supported});
  assert.deepEqual(result.manual,{mode:'manual',size:'standard'});
});

test('haptic feedback is guarded, user-controllable and safe when unsupported', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const original = Object.getOwnPropertyDescriptor(navigator, 'vibrate');
    const calls = [];
    try {
      Object.defineProperty(navigator, 'vibrate', {
        configurable:true,
        value:duration => { calls.push(duration); return true; }
      });
      const supported = api.supportsHaptics();
      api.setState({ ...api.getState(), hapticsEnabled:true });
      const enabledResult = api.haptic(12);
      api.setState({ ...api.getState(), hapticsEnabled:false });
      const disabledResult = api.haptic(8);
      Object.defineProperty(navigator, 'vibrate', { configurable:true, value:undefined });
      api.setState({ ...api.getState(), hapticsEnabled:true });
      const unsupportedResult = api.haptic(8);
      return {
        supported,
        enabledResult, disabledResult, unsupportedResult,
        calls
      };
    } finally {
      if (original) Object.defineProperty(navigator, 'vibrate', original);
      else delete navigator.vibrate;
    }
  });
  assert.equal(result.supported, true, 'the test stub should be detected as supported');
  assert.equal(result.enabledResult, true);
  assert.equal(result.disabledResult, false);
  assert.equal(result.unsupportedResult, false);
  assert.deepEqual(result.calls,[12],
    'haptic output should only run once while feedback is enabled and supported');
});

test('text-size and haptics preferences persist and survive validated backup import', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalMeta = localStorage.getItem(api.constants.META_KEY);
    const existing = {
      id:'preference-preservation', name:'Preserve this habit', type:'daily',
      color:'#34C759', icon:'', order:0, archived:false, paused:false,
      startDate:'2025-01-01', customTarget:4, specificDays:[1,2,3,4,5],
      timeOfDay:'anytime'
    };
    api.setState({ ...api.getState(), habits:[existing], textSize:'maximum', textSizeMode:'system', hapticsEnabled:false });
    api.saveMeta();
    const saved = JSON.parse(localStorage.getItem(api.constants.META_KEY));
    api.setState({ ...api.getState(), textSize:'standard', textSizeMode:'manual', hapticsEnabled:true, habits:[] });
    await api.loadMeta();
    const restored = api.getState();
    const imported = api.sanitizeImport({ meta:saved, data:{}, notes:{}, activities:{} });
    const result = {
      savedTextSize:saved.textSize,
      savedTextSizeMode:saved.textSizeMode,
      savedHapticsEnabled:saved.hapticsEnabled,
      restoredTextSize:restored.textSize,
      restoredTextSizeMode:restored.textSizeMode,
      restoredHapticsEnabled:restored.hapticsEnabled,
      importedTextSize:imported.meta.textSize,
      importedTextSizeMode:imported.meta.textSizeMode,
      importedHapticsEnabled:imported.meta.hapticsEnabled,
      habitId:restored.habits[0] && restored.habits[0].id,
      habitName:restored.habits[0] && restored.habits[0].name
    };
    if (originalMeta === null) localStorage.removeItem(api.constants.META_KEY);
    else localStorage.setItem(api.constants.META_KEY, originalMeta);
    api.setState(originalState);
    return result;
  });
  assert.equal(result.savedTextSize,'maximum');
  assert.equal(result.savedTextSizeMode,'system');
  assert.equal(result.savedHapticsEnabled,false);
  assert.equal(result.restoredTextSize,'maximum');
  assert.equal(result.restoredTextSizeMode,'system');
  assert.equal(result.restoredHapticsEnabled,false);
  assert.equal(result.importedTextSize,'maximum');
  assert.equal(result.importedTextSizeMode,'system');
  assert.equal(result.importedHapticsEnabled,false);
  assert.equal(result.habitId,'preference-preservation');
  assert.equal(result.habitName,'Preserve this habit');
});


test('habit accent palette selects readable foregrounds for initials and checkmarks', async () => {
  for (const background of api.constants.COLORS){
    const foreground = await call('contrastTextColor', background);
    assert.ok(['#000000','#FFFFFF'].includes(foreground),
      'Foreground must use a high-contrast neutral for ' + background);
    assert.ok(contrastRatio(foreground,background) >= 4.5,
      foreground + ' on ' + background + ' must reach 4.5:1');
  }
});

test('new habits use the muted pastel palette in the Add Habit form', async () => {
  const expectedColors = ['#E7B0B8','#F0C7A1','#EBDD9D','#B9D0B0','#AFCFC5','#B7CDE3','#BCC3E6','#CBBBE5','#E2BED3','#C6C4BD'];
  const expectedNames = ['Rose','Peach','Butter','Sage','Mint','Sky','Periwinkle','Lavender','Blush','Stone'];
  await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    api.setState({...api.getState(),habits:[]});
  });
  await page.locator('#view #inline-add-habit').click();
  const swatches = await page.locator('.habit-color-swatches .swatch').evaluateAll(buttons =>
    buttons.map(button => ({
      name:button.getAttribute('aria-label'),
      color:getComputedStyle(button).backgroundColor,
      selected:button.getAttribute('aria-pressed')
    }))
  );
  const expectedRgb = expectedColors.map(color => {
    const channels = color.slice(1).match(/../g).map(channel => parseInt(channel,16));
    return 'rgb(' + channels.join(', ') + ')';
  });
  assert.deepEqual(swatches.map(swatch => swatch.color), expectedRgb,
    'CSSOM-normalized swatches must render the configured pastel palette');
  assert.deepEqual(swatches.map(swatch => swatch.name), expectedNames);
  assert.equal(swatches[0].selected,'true','a new habit should default to the first soft pastel colour');
  for (const color of expectedColors){
    const foreground = await call('contrastTextColor',color);
    assert.ok(contrastRatio(foreground,color) >= 4.5,
      foreground + ' on pastel habit swatch ' + color + ' must reach 4.5:1');
  }

  await page.locator('#habit-summary-color').click();
  await page.locator('.habit-color-swatches .swatch[aria-label="Sage"]').click();
  const selectedColor = await page.evaluate(() => ({
    selectedNames:[...document.querySelectorAll('.habit-color-swatches .swatch')]
      .filter(button => button.getAttribute('aria-pressed') === 'true')
      .map(button => button.getAttribute('aria-label')),
    summaryLabel:document.querySelector('#habit-summary-color')?.getAttribute('aria-label'),
    dotBackground:getComputedStyle(document.querySelector('#habit-summary-color .habit-color-dot')).backgroundColor
  }));
  assert.deepEqual(selectedColor.selectedNames,['Sage']);
  assert.equal(selectedColor.summaryLabel,'Color: Sage');
  assert.equal(selectedColor.dotBackground,'rgb(185, 208, 176)');
  await page.locator('.habit-form-actions').getByRole('button',{name:'Cancel'}).click();
});

test('CSSOM style declarations preserve !important priority', async () => {
  const result = await page.evaluate(() => {
    const element = document.createElement('div');
    window.__HT_TEST_API__.applyInlineStyleProperties(
      element,'width:100% !important;margin-top:12px'
    );
    return {
      width:element.style.getPropertyValue('width'),
      widthPriority:element.style.getPropertyPriority('width'),
      marginTop:element.style.getPropertyValue('margin-top'),
      marginTopPriority:element.style.getPropertyPriority('margin-top')
    };
  });
  assert.deepEqual(result,{
    width:'100%',
    widthPriority:'important',
    marginTop:'12px',
    marginTopPriority:''
  });
});

test('all shipped built-in themes load before the theme picker is used', async () => {
  const themes = await page.evaluate(() => window.HABIT_THEMES);
  assert.ok(themes && typeof themes === 'object', 'themes.js must execute and define HABIT_THEMES');
  assert.deepEqual(Object.keys(themes).sort(), [
    'catppuccin','dracula','github','gruvbox','nord','solarized'
  ], 'Every shipped theme preset must be registered');
  for (const [id,theme] of Object.entries(themes)){
    assert.ok(theme.name && theme.light && theme.dark, id + ' must define both appearance palettes');
  }
});

test('built-in theme foreground tokens meet WCAG contrast in light and dark modes', async () => {
  const themes = await page.evaluate(() => window.HABIT_THEMES);
  const tokenRequirements = [
    ['text',4.5], ['muted',4.5], ['blue',4.6], ['green',4.6], ['red',4.5],
    ['orange',3.2]
  ];
  for (const [themeName, theme] of Object.entries(themes)){
    for (const mode of ['light','dark']){
      const palette = theme[mode];
      for (const [token, minimum] of tokenRequirements){
        for (const surface of ['bg','card']){
          const value = contrastRatio(palette[token], palette[surface]);
          assert.ok(value >= minimum,
            themeName + ' ' + mode + ' --' + token + ' contrast on --' + surface +
            ' is ' + value.toFixed(2) + ':1; expected at least ' + minimum + ':1');
        }
      }
      const variables = await call('buildThemeVariables',theme,mode);
      for (const token of ['blue','green']){
        const visible = await call('contrastSafeColor',palette[token],[palette.bg,palette.card],4.6);
        const foreground = await call('contrastTextColor',visible);
        const value = contrastRatio(foreground,visible);
        assert.ok(value >= 4.5,
          themeName + ' ' + mode + ' foreground on --' + token +
          ' is ' + value.toFixed(2) + ':1; expected at least 4.5:1');
        assert.equal(variables['--'+token+'-foreground'],foreground,
          themeName + ' ' + mode + ' must emit its contrast-safe --' + token + '-foreground token');
      }
      const visibleGreen = await call('contrastSafeColor',palette.green,[palette.bg,palette.card],4.6);
      assert.equal(variables['--today-progress-count-color'],visibleGreen,
        themeName + ' ' + mode + ' progress counter must use the contrast-safe success shade');
    }
  }
});

test('selected accent shades are recalculated when appearance changes', async () => {
  await page.evaluate(() => {
    const state = window.__HT_TEST_API__.getState();
    state.themePreset = 'default';
    state.accentColor = '#FF9500';
    window.__HT_TEST_API__.setState(state);
    window.__HT_TEST_API__.applyTheme('light');
  });
  for (const mode of ['light','dark']){
    if(mode==='dark') await page.evaluate(() => window.__HT_TEST_API__.applyTheme('dark'));
    const active = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        blue:style.getPropertyValue('--blue').trim(),
        bg:style.getPropertyValue('--bg').trim(),
        card:style.getPropertyValue('--card').trim()
      };
    });
    assert.ok(contrastRatio(active.blue,active.bg)>=4.6,
      mode + ' selected accent must meet 4.6:1 on the active background');
    assert.ok(contrastRatio(active.blue,active.card)>=4.6,
      mode + ' selected accent must meet 4.6:1 on cards');
  }
  await page.evaluate(() => {
    const state = window.__HT_TEST_API__.getState();
    state.accentColor = '';
    window.__HT_TEST_API__.setState(state);
    window.__HT_TEST_API__.applyTheme('system');
  });
});

test('user accent colors and imported custom theme tokens are contrast-adjusted at render time', async () => {
  const surfaces = await page.evaluate(() => {
    const root = document.documentElement;
    const result = {};
    for (const mode of ['light','dark']){
      root.setAttribute('data-theme',mode);
      const style = getComputedStyle(root);
      result[mode] = ['--bg','--card'].map(key => style.getPropertyValue(key).trim());
    }
    root.removeAttribute('data-theme');
    return result;
  });
  for (const mode of ['light','dark']){
    for (const color of api.constants.COLORS){
      const safe = await call('contrastSafeColor',color,surfaces[mode],4.6);
      assert.ok(contrastRatio(safe,surfaces[mode][0]) >= 4.6,
        mode + ' accent ' + color + ' must be readable on the background');
      assert.ok(contrastRatio(safe,surfaces[mode][1]) >= 4.6,
        mode + ' accent ' + color + ' must be readable on cards');
    }
  }

  const customTheme = {
    name:'Low contrast import',
    light:{
      bg:'#FFFFFF',card:'#FFFFFF',text:'#AAAAAA',muted:'#B0B0B0',
      blue:'#FFCC00',green:'#A0E8A8',orange:'#FFD6A0',red:'#FF8888'
    },
    dark:{
      bg:'#000000',card:'#1C1C1E',text:'#777777',muted:'#444444',
      blue:'#0066CC',green:'#16833B',orange:'#FF9500',red:'#FF453A'
    }
  };
  for (const mode of ['light','dark']){
    const variables = await call('buildThemeVariables',customTheme,mode);
    const get = token => {
      const value=variables['--'+token];
      assert.equal(typeof value,'string',mode+' custom theme should generate --'+token);
      return value;
    };
    const background=get('bg'),card=get('card');
    for (const [token,minimum] of [['text',4.5],['muted',4.5],['blue',4.6],['green',4.6],['red',4.5],['orange',3.2]]){
      const value = get(token);
      assert.ok(contrastRatio(value,background) >= minimum,
        mode + ' custom --' + token + ' must meet contrast on bg');
      assert.ok(contrastRatio(value,card) >= minimum,
        mode + ' custom --' + token + ' must meet contrast on card');
    }
    for(const token of ['blue','green']){
      assert.ok(contrastRatio(get(token+'-foreground'),get(token))>=4.5,
        mode + ' custom --' + token + ' fill must receive a readable foreground');
    }
    assert.ok(contrastRatio(get('today-progress-count-color'),background)>=4.6,
      mode + ' custom progress counter must use the adjusted success shade');
  }
});

test('default light and dark theme tokens meet WCAG contrast requirements', async () => {
  const result = await page.evaluate(() => {
    const root = document.documentElement;
    const output = {};
    for (const mode of ['light','dark']){
      root.setAttribute('data-theme', mode);
      const css = getComputedStyle(root);
      const hex = name => css.getPropertyValue('--' + name).trim();
      output[mode] = {
        bg:hex('bg'), card:hex('card'), text:hex('text'), muted:hex('muted'),
        blue:hex('blue'), blueForeground:hex('blue-foreground'),
        green:hex('green'), greenForeground:hex('green-foreground'),
        orange:hex('orange'), red:hex('red')
      };
    }
    root.removeAttribute('data-theme');
    return output;
  });
  for (const [mode,palette] of Object.entries(result)){
    for (const token of ['text','muted','blue','red']){
      for (const surface of ['bg','card']){
        assert.ok(contrastRatio(palette[token],palette[surface]) >= 4.5,
          mode + ' default --' + token + ' must reach 4.5:1 on --' + surface);
      }
    }
    for (const token of ['green','orange']){
      for (const surface of ['bg','card']){
        assert.ok(contrastRatio(palette[token],palette[surface]) >= 3.2,
          mode + ' default --' + token + ' must reach 3.2:1 on --' + surface);
      }
    }
    for (const token of ['blue','green']){
      assert.ok(contrastRatio(palette[token + 'Foreground'],palette[token]) >= 4.5,
        mode + ' default --' + token + ' foreground must reach 4.5:1 on its fill');
    }
  }
});

test('test hooks are opt-in and app constants are present', async () => {
  assert.equal(await page.evaluate(() => window.__HT_TEST__), true);
  assert.equal(api.constants.COLORS.length, 10);
  assert.ok(api.constants.TYPES.includes('custom_week'));
  assert.equal(api.constants.SLOT_ORDER.length, 4);
});

test('locale-aware date formatting follows the requested locale without changing the local calendar day', async () => {
  const result = await page.evaluate(() => {
    const date = new Date(2025,0,5,13,4,0);
    const options = {weekday:'long',day:'numeric',month:'long',year:'numeric'};
    return {
      english:window.__HT_TEST_API__.formatDate(date,options,'en-US'),
      german:window.__HT_TEST_API__.formatDate(date,options,'de-DE'),
      expectedEnglish:new Intl.DateTimeFormat('en-US',options).format(date),
      expectedGerman:new Intl.DateTimeFormat('de-DE',options).format(date),
      dateOnly:window.__HT_TEST_API__.formatDate(date,{month:'short',day:'numeric'},'en-US'),
      expectedDateOnly:new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric'}).format(date),
      invalid:window.__HT_TEST_API__.formatDate(new Date('invalid'),options,'en-US'),
      defaultLocale:window.__HT_TEST_API__.formatDate(date,options),
      expectedDefault:new Intl.DateTimeFormat(navigator.language || undefined,options).format(date),
      invalidLocale:window.__HT_TEST_API__.formatDate(date,options,'not_a_locale'),
      defaultDateTime:window.__HT_TEST_API__.formatDateTime(date),
      expectedDateTime:new Intl.DateTimeFormat(navigator.language || undefined).format(date)
    };
  });
  assert.equal(result.english,result.expectedEnglish);
  assert.equal(result.german,result.expectedGerman);
  assert.notEqual(result.english,result.german,
    'Different locales should produce locale-specific date order and names');
  assert.equal(result.dateOnly,result.expectedDateOnly);
  assert.equal(result.invalid,'','Invalid dates should not leak browser-specific Invalid Date text');
  assert.equal(result.defaultLocale,result.expectedDefault,
    'Date formatting without an explicit locale must follow the browser language');
  assert.equal(result.invalidLocale,result.expectedDefault,
    'An invalid optional locale must safely fall back to the browser language');
  assert.equal(result.defaultDateTime,result.expectedDateTime,
    'Date-time labels must use the browser language and time zone');
});

test('weekday labels respect the selected week start and browser locale', async () => {
  const result = await page.evaluate(() => ({
    mondayEnglish:window.__HT_TEST_API__.getWeekdayLabels(1,'short','en-US'),
    sundayEnglish:window.__HT_TEST_API__.getWeekdayLabels(0,'short','en-US'),
    mondayGerman:window.__HT_TEST_API__.getWeekdayLabels(1,'short','de-DE'),
    narrowHindi:window.__HT_TEST_API__.getWeekdayLabels(1,'narrow','hi-IN')
  }));
  assert.deepEqual(result.mondayEnglish,['Mon','Tue','Wed','Thu','Fri','Sat','Sun']);
  assert.deepEqual(result.sundayEnglish,['Sun','Mon','Tue','Wed','Thu','Fri','Sat']);
  assert.deepEqual(result.mondayGerman,
    Array.from({length:7},(_,index) => new Intl.DateTimeFormat('de-DE',{weekday:'short'})
      .format(new Date(2024,0,8+index))));
  assert.deepEqual(result.narrowHindi,
    Array.from({length:7},(_,index) => new Intl.DateTimeFormat('hi-IN',{weekday:'narrow'})
      .format(new Date(2024,0,8+index))));
});

test('date, bitmask and identifier helpers', async () => {
  assert.equal(await page.evaluate(async () => {
    const {toLocalDateKey}=await import('./src/utils/date-key.mjs');
    return toLocalDateKey(new Date(2025,0,5,23,59));
  }), '2025-01-05');
  assert.equal(await call('formatLocalDate', {__date:'2025-01-15T00:00:00'}), '2025-01-15');
  assert.equal(await call('dayKey', {__date:'2025-01-05T00:00:00'}), '2025-01-05',
    'Internal day keys must use the same zero-padded local ISO format as persisted dates');
  assert.equal(await call('daysInMonth', 2024, 1), 29);
  assert.equal(await call('daysInMonth', 2025, 1), 28);
  assert.equal(await call('getBit', 8, 3), 1);
  assert.equal(await call('getBit', 8, 2), 0);
  assert.equal(await call('setBit', 0, 4, true), 16);
  assert.equal(await call('setBit', 16, 4, false), 0);
  const [a,b] = await page.evaluate(() => [window.__HT_TEST_API__.newId(),window.__HT_TEST_API__.newId()]);
  assert.ok(a.length > 0);
  assert.notEqual(a,b);
});

test('input sanitizers reject invalid values and normalize user input', async () => {
  assert.equal(await call('sanitizeName', '  Ash\n  Dev  '), 'Ash Dev');
  assert.equal(await call('sanitizeName', 42), '');
  assert.equal(await call('sanitizeColor', 'red'), '#E7B0B8');
  assert.equal(await call('migrateAccent', '#007AFF'), '');
  assert.equal(await call('migrateAccent', '#FF0000'), '#FF0000');
  assert.equal(await call('sanitizeHabit', { name: '  ' }, 0), null);
  const clean = await call('sanitizeHabit', habit({ name: '  Read\nDaily ', type: 'unknown', customTarget: 99 }), 2);
  assert.equal(clean.name, 'Read Daily');
  assert.equal(clean.type, 'daily');
  assert.equal(clean.customTarget, 7);
  assert.equal(clean.order, 0);
});


test('imported habit start dates require a real calendar date from year 0001 through 9999', async () => {
  const leapDay=await call('sanitizeHabit',habit({startDate:'2024-02-29'}),0);
  assert.equal(leapDay.startDate,'2024-02-29','a valid leap day must remain unchanged');

  for(const startDate of [
    '2025-02-29',
    '2025-02-30',
    '2025-13-01',
    '0000-01-01',
    '10000-01-01',
    'not-a-date'
  ]){
    const clean=await call('sanitizeHabit',habit({startDate}),0);
    assert.notEqual(clean.startDate,startDate,startDate+' must not survive import sanitization');
    const [year,month,day]=clean.startDate.split('-').map(Number);
    assert.ok(year>=1&&year<=9999,'sanitized start year must be in the supported range');
    const roundTrip=new Date(Date.UTC(year,month-1,day));
    assert.equal(roundTrip.getUTCFullYear(),year,startDate+' fallback year must be valid');
    assert.equal(roundTrip.getUTCMonth()+1,month,startDate+' fallback month must be valid');
    assert.equal(roundTrip.getUTCDate(),day,startDate+' fallback day must be valid');
  }
});

test('habit scheduling supports weekdays, weekends, selected days and pause/start dates', async () => {
  const monday = {__date:'2025-01-06T00:00:00'}, saturday = {__date:'2025-01-04T00:00:00'};
  assert.equal(await call('isScheduledOn', habit({type:'weekdays'}), monday), true);
  assert.equal(await call('isScheduledOn', habit({type:'weekdays'}), saturday), false);
  assert.equal(await call('isScheduledOn', habit({type:'weekend'}), saturday), true);
  assert.equal(await call('isScheduledOn', habit({type:'specific_days',specificDays:[1]}), monday), true);
  assert.equal(await call('isScheduledOn', habit({type:'specific_days',specificDays:[1]}), saturday), false);
  assert.equal(await call('isScheduledOn', habit({paused:true}), monday), false);
  assert.equal(await call('isScheduledOn', habit({startDate:'2025-01-07'}), monday), false);
});

test('weekly and monthly targets match schedule definitions', async () => {
  const monday = new Date(2025,0,6);
  for (const [type,expected] of [['daily',7],['weekdays',5],['weekend',2],['weekly',1],['biweekly',2],['triweekly',3],['custom_week',4]]) {
    assert.equal(await call('expectedForWeek', habit({type}), monday), expected, type);
  }
  assert.equal(await call('expectedForWeek', habit({type:'specific_days',specificDays:[1,3]}), monday), 2);
  assert.equal(await call('expectedForWeek', habit({paused:true}), monday), 0);
  assert.equal(await call('expectedForMonth', habit({type:'daily'}), 2025, 0, {__date:'2025-01-10T00:00:00'}), 10);
  assert.equal(await call('expectedForMonth', habit({type:'weekdays'}), 2025, 0, new Date(2025,0,10)), 8);
});

test('completion storage, cache invalidation and completion counts', async () => {
  await page.evaluate(() => localStorage.clear());
  await call('resetMonthCache');
  await call('saveMonth', 'test-habit', 2025, 0, 5);
  assert.equal(await call('loadMonth', 'test-habit', 2025, 0), 5);
  assert.equal(await call('completedInMonth', habit({}), 2025, 0), 2);
  assert.equal(await call('countDoneInRange', habit({}), {__date:'2025-01-01T00:00:00'}, {__date:'2025-01-03T00:00:00'}), 2);
});

test('activity records use validated versioned month buckets', async () => {
  await page.evaluate(() => localStorage.clear());
  const timestamp = new Date().toISOString();
  const record = {
    habitId:'activity-record', date:'2025-02-10', schemaVersion:1,
    status:'partial', source:'app', value:450, durationSeconds:null,
    completedAt:null, createdAt:null, updatedAt:timestamp, reason:null
  };
  const saved = await page.evaluate(value => window.__HT_TEST_API__.activityStore.set(value), record);
  assert.equal(saved.status, 'partial');
  assert.equal(saved.value, 450);
  const restored = await page.evaluate(() => window.__HT_TEST_API__.activityStore.get('activity-record', '2025-02-10'));
  assert.equal(restored.value, 450);
  const records = await page.evaluate(() => window.__HT_TEST_API__.activityStore.listForHabit('activity-record'));
  assert.deepEqual(records.map(item => [item.date,item.status]), [['2025-02-10','partial']]);
  const invalidMonth = JSON.stringify({schemaVersion:1,days:{'31':{...record}}});
  assert.equal(await page.evaluate(raw => window.__HT_TEST_API__.activityStore.sanitizeBucketString(raw, '2025-02'), invalidMonth), null);
  await assert.rejects(() => page.evaluate(value => window.__HT_TEST_API__.activityStore.set(value), {...record,date:'2025-02-30'}), /valid habitId and date/);
  await page.evaluate(() => window.__HT_TEST_API__.activityStore.remove('activity-record', '2025-02-10'));
  assert.equal(await page.evaluate(() => window.__HT_TEST_API__.activityStore.get('activity-record', '2025-02-10')), null);
});

test('legacy bitmasks migrate idempotently without overwriting newer activity records', async () => {
  await page.evaluate(() => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    const state = api.getState();
    state.habits = [
      {id:'legacy-one',name:'Legacy one',type:'daily',startDate:'2025-01-01',archived:false,paused:false},
      {id:'legacy-archived',name:'Archived legacy',type:'daily',startDate:'2025-02-01',archived:true,paused:false}
    ];
    state.activityMigrationVersion = 0;
    api.setState(state);
    localStorage.setItem('ht:d:legacy-one:2025-01', '5');
    localStorage.setItem('ht:d:legacy-archived:2025-02', '2');
    const timestamp = new Date().toISOString();
    api.activityStore.set({
      habitId:'legacy-one',date:'2025-01-03',schemaVersion:1,status:'skipped',source:'widget',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,updatedAt:timestamp,reason:'Existing record'
    });
  });
  const migrated = await call('migrateActivityHistory');
  assert.equal(migrated.migrated, 2);
  assert.equal(migrated.preserved, 1);
  assert.equal(migrated.buckets, 2);
  const first = await page.evaluate(() => window.__HT_TEST_API__.activityStore.listForHabit('legacy-one'));
  assert.deepEqual(first.map(record => [record.date,record.status,record.source]), [
    ['2025-01-01','completed','legacy'],
    ['2025-01-03','skipped','widget']
  ]);
  const archived = await page.evaluate(() => window.__HT_TEST_API__.activityStore.get('legacy-archived','2025-02-02'));
  assert.equal(archived.status, 'completed');
  assert.equal(archived.source, 'legacy');
  const state = await page.evaluate(() => window.__HT_TEST_API__.getState());
  assert.equal(state.activityMigrationVersion, 1);
  assert.equal(await page.evaluate(() => localStorage.getItem('ht:d:legacy-one:2025-01')), '5',
    'The source bitmask must remain unchanged after migration');
  assert.equal((await call('migrateActivityHistory')).alreadyMigrated, true);
});

test('legacy migration rolls back partial storage writes and retries all records', async () => {
  const result = await page.evaluate(async () => {
    const {HabitActivityStore} = await import('/src/stores/activity-store.mjs');
    const values = new Map([
      ['ht:d:retry-one:2025-01','1'],
      ['ht:d:retry-two:2025-02','1']
    ]);
    let activityWrites = 0;
    let failSecondWrite = true;
    const storage = {
      get length(){ return values.size; },
      key(index){ return Array.from(values.keys())[index] || null; },
      getItem(key){ return values.has(key) ? values.get(key) : null; },
      setItem(key,value){
        if (key.startsWith('ht:a:') && failSecondWrite && ++activityWrites === 2) throw new Error('simulated quota error');
        values.set(key,String(value));
      },
      removeItem(key){ values.delete(key); }
    };
    const store = HabitActivityStore.createActivityStore(storage);
    let firstError = '';
    try { store.migrateLegacyCompletions([{id:'retry-one'},{id:'retry-two'}]); }
    catch (error) { firstError = error.message; }
    const partialCount = Array.from(values.keys()).filter(key => key.startsWith('ht:a:')).length;
    failSecondWrite = false;
    const second = store.migrateLegacyCompletions([{id:'retry-one'},{id:'retry-two'}]);
    return {firstError,partialCount,second,finalCount:Array.from(values.keys()).filter(key => key.startsWith('ht:a:')).length};
  });
  assert.match(result.firstError, /simulated quota error/);
  assert.equal(result.partialCount, 0,'a mid-migration failure must roll back earlier bucket writes');
  assert.equal(result.second.migrated, 2);
  assert.equal(result.second.preserved, 0);
  assert.equal(result.finalCount, 2);
});

test('large legacy histories migrate across ten years without losing source data', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const savedState = JSON.parse(JSON.stringify(api.getState()));
    const savedStorage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
    try {
      localStorage.clear();
      const habits = Array.from({length:4},(_,index) => ({
        id:'long-history-' + index,name:'Long history ' + index,type:'daily',color:'#E7B0B8',
        icon:'📚',order:index,archived:false,paused:false,startDate:'2010-01-01',
        customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
      }));
      api.setState({...api.getState(),habits,activityMigrationVersion:0});
      const fullMonthMask = (0xFFFFFFFF).toString(36);
      let expectedRecords = 0;
      let expectedBuckets = 0;
      const originalMasks = [];
      for (const habit of habits){
        for (let offset = 0; offset < 120; offset++){
          const year = 2010 + Math.floor(offset / 12);
          const month = offset % 12 + 1;
          const yearMonth = year + '-' + String(month).padStart(2,'0');
          const key = 'ht:d:' + habit.id + ':' + yearMonth;
          localStorage.setItem(key,fullMonthMask);
          originalMasks.push([key,fullMonthMask]);
          expectedRecords += new Date(year,month,0).getDate();
          expectedBuckets++;
        }
      }
      const timestamp = '2010-01-01T08:00:00.000Z';
      api.activityStore.set({
        habitId:habits[0].id,date:'2010-01-01',schemaVersion:1,status:'skipped',source:'widget',
        value:null,durationSeconds:null,completedAt:null,createdAt:null,updatedAt:timestamp,reason:'Planned rest'
      });
      const first = api.migrateActivityHistory();
      const totalRecords = habits.reduce((total,habit) => total + api.activityStore.listForHabit(habit.id).length,0);
      const firstRecord = api.activityStore.get(habits[0].id,'2010-01-01');
      const lastRecord = api.activityStore.get(habits[3].id,'2019-12-31');
      const preservedMasks = originalMasks.every(([key,value]) => localStorage.getItem(key) === value);
      const second = api.migrateActivityHistory();
      return {
        first,second,expectedRecords,expectedBuckets,totalRecords,firstRecord,lastRecord,
        migrationVersion:api.getState().activityMigrationVersion,
        preservedMaskCount:originalMasks.filter(([key,value]) => localStorage.getItem(key) === value).length,
        legacyMaskCount:originalMasks.length,preservedMasks
      };
    } finally {
      localStorage.clear();
      for (const [key,value] of Object.entries(savedStorage)) localStorage.setItem(key,value);
      api.setState(savedState);
      api.resetMonthCache();
    }
  });
  assert.equal(result.first.migrated,result.expectedRecords - 1);
  assert.equal(result.first.preserved,1);
  assert.equal(result.first.buckets,result.expectedBuckets);
  assert.equal(result.totalRecords,result.expectedRecords);
  assert.equal(result.firstRecord.status,'skipped','a newer explicit rest record must take precedence over a legacy completion bit');
  assert.equal(result.firstRecord.source,'widget');
  assert.equal(result.lastRecord.status,'completed');
  assert.equal(result.lastRecord.source,'legacy');
  assert.equal(result.migrationVersion,1);
  assert.equal(result.preservedMasks,true);
  assert.equal(result.preservedMaskCount,result.legacyMaskCount);
  assert.equal(result.second.alreadyMigrated,true);
});

test('app history selectors use a scoped async snapshot and invalidate it after matching writes',async()=>{
  const result=await page.evaluate(async()=>{
    const api=window.__HT_TEST_API__;
    const originalState=JSON.parse(JSON.stringify(api.getState()));
    const habit={
      id:'snapshot-history',name:'Snapshot history',type:'daily',color:'#B7CDE3',icon:'📚',
      order:0,archived:false,paused:false,startDate:'2026-01-01',
      customTarget:4,specificDays:[0,1,2,3,4,5,6],timeOfDay:'anytime',
      trackingType:'binary',targetValue:null,unit:''
    };
    const date='2026-12-17';
    const monthKey='ht:d:'+habit.id+':2026-12';
    const timestamp='2026-12-17T08:00:00.000Z';
    const activityRecord={
      habitId:habit.id,date,schemaVersion:1,status:'skipped',source:'widget',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,
      updatedAt:timestamp,reason:'Rest day'
    };
    try{
      api.setState({...originalState,habits:[habit]});
      api.activityStore.set(activityRecord);
      api.storage.setItem(monthKey,'5');
      await api.storage.flush();
      const prepared=await api.prepareActivityHistorySnapshot([habit]);
      const firstRecord=api.getActivityRecordForDate(habit,new Date(2026,11,17));
      const firstMapSize=api.getHabitActivityMap(habit).size;
      const firstMask=api.loadMonth(habit.id,2026,11);
      api.activityStore.set({...activityRecord,status:'completed',source:'app',completedAt:timestamp,reason:null});
      api.storage.setItem(monthKey,'7');
      await api.storage.flush();
      const freshRecord=api.getActivityRecordForDate(habit,new Date(2026,11,17));
      const freshMask=api.loadMonth(habit.id,2026,11);
      return {
        prepared:prepared.loaded,
        firstRecordStatus:firstRecord&&firstRecord.status,
        firstMapSize,
        firstMask,
        freshRecordStatus:freshRecord&&freshRecord.status,
        freshMask
      };
    }finally{
      try{api.activityStore.remove(habit.id,date);}catch{}
      try{api.storage.removeItem(monthKey);await api.storage.flush();}catch{}
      api.setState(originalState);
    }
  });
  assert.equal(result.prepared,true);
  assert.equal(result.firstRecordStatus,'skipped');
  assert.equal(result.firstMapSize,1);
  assert.equal(result.firstMask,5);
  assert.equal(result.freshRecordStatus,'completed',
    'a matching activity revision must invalidate and refresh the old snapshot');
  assert.equal(result.freshMask,7,
    'a matching legacy-mask revision must clear the old month cache');
});

test('tracking configuration defaults legacy habits to binary and validates quantitative and timer targets', async () => {
  const binary = await call('sanitizeTrackingConfig', {});
  assert.deepEqual(binary, {trackingType:'binary',targetValue:null,unit:''});
  const quantity = await call('sanitizeTrackingConfig', {trackingType:'quantitative',targetValue:2000,unit:'ml'});
  assert.deepEqual(quantity, {trackingType:'quantitative',targetValue:2000,unit:'ml'});
  const timer = await call('sanitizeTrackingConfig', {trackingType:'timer',targetValue:900,unit:'minutes'});
  assert.deepEqual(timer, {trackingType:'timer',targetValue:900,unit:'seconds'});
  const invalid = await call('sanitizeTrackingConfig', {trackingType:'quantitative',targetValue:-1,unit:'ml'});
  assert.deepEqual(invalid, binary);
});

test('quantitative and timer progress accumulates safely and completes only at the configured target', async () => {
  const result = await page.evaluate(async () => {
    const {HabitActivityStore} = await import('/src/stores/activity-store.mjs');
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
    const date = api.formatLocalDate(new Date());
    try {
      const quantity = {
        id:'tracked-quantity',name:'Water',type:'daily',color:'#B7CDE3',icon:'💧',
        order:0,archived:false,paused:false,startDate:date,customTarget:4,
        specificDays:[0,1,2,3,4,5,6],timeOfDay:'anytime',
        trackingType:'quantitative',targetValue:1000,unit:'ml'
      };
      const timer = {
        ...quantity,id:'tracked-timer',name:'Meditate',trackingType:'timer',
        targetValue:900,unit:'seconds',order:1
      };
      api.setState({...originalState,habits:[quantity,timer]});
      api.saveMeta();

      const quantityFirst = api.recordTrackedProgress(quantity.id,date,250);
      const quantityCsv = await api.buildCSVContent();
      const quantitySecond = api.recordTrackedProgress(quantity.id,date,750);
      const quantityExtra = api.recordTrackedProgress(quantity.id,date,500);
      const quantityRecord = api.activityStore.get(quantity.id,date);
      const quantityMask = api.getBit(api.loadMonth(quantity.id,
        new Date().getFullYear(),new Date().getMonth()),new Date().getDate()-1);

      const timerFirst = api.recordTrackedProgress(timer.id,date,300);
      const timerCsv = await api.buildCSVContent();
      const timerSecond = api.recordTrackedProgress(timer.id,date,600);
      const timerRecord = api.activityStore.get(timer.id,date);
      const timerMask = api.getBit(api.loadMonth(timer.id,
        new Date().getFullYear(),new Date().getMonth()),new Date().getDate()-1);

      const rejectedZero = api.recordTrackedProgress(timer.id,date,0);
      const rejectedOverflow = api.recordTrackedProgress(timer.id,date,86401);
      const rejectedTiny = api.recordTrackedProgress(quantity.id,date,0.001);
      const invalidDate = api.recordTrackedProgress(quantity.id,'2026-02-30',10);
      const timestamp = new Date().toISOString();
      api.activityStore.set({
        habitId:quantity.id,date,schemaVersion:HabitActivityStore.SCHEMA_VERSION,
        status:'skipped',source:'app',value:null,durationSeconds:null,
        completedAt:null,createdAt:timestamp,updatedAt:timestamp,reason:'Rest day'
      });
      const rejectedSkipped = api.recordTrackedProgress(quantity.id,date,10);
      const skippedProgress = api.getTrackingProgress(quantity,new Date());
      const restCsv = await api.buildCSVContent();
      return {
        quantityCsv,timerCsv,restCsv,
        quantityFirst,quantitySecond,quantityExtra,quantityRecord,quantityMask,
        timerFirst,timerSecond,timerRecord,timerMask,rejectedZero,rejectedOverflow,
        rejectedTiny,invalidDate,rejectedSkipped,skippedProgress
      };
    } finally {
      localStorage.clear();
      for (const [key,value] of Object.entries(originalStorage)) localStorage.setItem(key,value);
      api.setState(originalState);
      api.resetMonthCache();
    }
  });

  assert.equal(result.quantityFirst.status,'partial');
  assert.equal(result.quantityFirst.value,250);
  assert.equal(result.quantitySecond.status,'completed');
  assert.equal(result.quantitySecond.value,1000);
  assert.equal(result.quantityExtra.value,1500,'additional entries must accumulate without being capped at the target');
  assert.equal(result.quantityRecord.status,'completed');
  assert.equal(result.quantityMask,1,'reaching a quantitative target should mirror completion to legacy history');
  assert.equal(result.timerFirst.durationSeconds,300);
  assert.equal(result.timerFirst.status,'partial');
  assert.equal(result.timerSecond.durationSeconds,900);
  assert.equal(result.timerRecord.status,'completed');
  assert.equal(result.timerMask,1,'reaching a timer target should mirror completion to legacy history');
  assert.equal(result.rejectedZero,null);
  assert.equal(result.rejectedOverflow,null,'duration entries must not exceed 24 hours per day');
  assert.equal(result.rejectedTiny,null,'quantity increments below the precision of the stored value must be rejected');
  assert.equal(result.invalidDate,null,'impossible calendar dates must be rejected');
  assert.equal(result.rejectedSkipped,null,'planned rest days must reject measured progress');
  assert.equal(result.skippedProgress.current,0);
  assert.equal(result.skippedProgress.complete,false,'a rest day must override a legacy completion bit');
  assert.match(result.quantityCsv,/"Water","Partial","250","1000","ml"/,
    'CSV export must preserve partial quantity values, targets, and units');
  assert.match(result.timerCsv,/"Meditate","Partial","300","900","seconds"/,
    'CSV export must preserve timer duration in seconds with its unit');
  assert.match(result.restCsv,/"Water","Rest day"/,
    'CSV export must include explicit rest-day records');
});

test('JSON import sanitizes and preserves activity buckets and tracking configuration', async () => {
  const timestamp = new Date().toISOString();
  const bucket = JSON.stringify({schemaVersion:1,days:{'2':{
    schemaVersion:1,status:'completed',source:'import',value:2000,durationSeconds:null,
    completedAt:timestamp,createdAt:timestamp,updatedAt:timestamp,reason:null
  }}});
  const clean = await call('sanitizeImport', {
    meta:{habits:[habit({trackingType:'quantitative',targetValue:2000,unit:'ml'})],activityMigrationVersion:1},
    data:{},notes:{},activities:{'ht:a:test-habit:2025-02':bucket}
  });
  assert.equal(clean.meta.activityMigrationVersion, 1);
  assert.equal(clean.meta.habits[0].trackingType, 'quantitative');
  assert.equal(clean.meta.habits[0].targetValue, 2000);
  assert.equal(clean.activities['ht:a:test-habit:2025-02'], bucket);
  const malformed = JSON.stringify({schemaVersion:1,days:{'31':{schemaVersion:1,status:'completed',source:'import',updatedAt:timestamp}}});
  await assert.rejects(() => call('sanitizeImport', {
    meta:{habits:[habit()]},activities:{'ht:a:test-habit:2025-02':malformed}
  }), /Activity history failed validation/);
});
test('multi-year export and import preserve more than 1,000 history entries in every section', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const savedState = JSON.parse(JSON.stringify(api.getState()));
    const savedStorage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
    try {
      localStorage.clear();
      const habits = Array.from({length:10},(_,index) => ({
        id:'export-history-' + index,name:'Historical habit ' + index,type:'daily',color:'#E7B0B8',
        icon:'📚',order:index,archived:false,paused:false,startDate:'2010-01-01',
        customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
      }));
      api.setState({...api.getState(),habits,activityMigrationVersion:1});
      api.saveMeta();
      const days = [1,15,28];
      for (const habit of habits){
        for (let offset = 0; offset < 120; offset++){
          const year = 2010 + Math.floor(offset / 12);
          const month = offset % 12 + 1;
          const yearMonth = year + '-' + String(month).padStart(2,'0');
          const monthDays = {};
          for (const day of days){
            const date = yearMonth + '-' + String(day).padStart(2,'0');
            const timestamp = date + 'T08:00:00.000Z';
            monthDays[String(day)] = {
              schemaVersion:1,status:'completed',source:'app',value:null,durationSeconds:null,
              completedAt:timestamp,createdAt:timestamp,updatedAt:timestamp,reason:null
            };
          }
          localStorage.setItem('ht:d:' + habit.id + ':' + yearMonth,'7');
          localStorage.setItem('ht:n:' + habit.id + ':' + yearMonth + '-28',
            'Reflection for ' + habit.name + ' in ' + yearMonth);
          localStorage.setItem('ht:a:' + habit.id + ':' + yearMonth,
            JSON.stringify({schemaVersion:1,days:monthDays}));
        }
      }
      const exported = await api.collectExportSnapshot();
      const sourceCounts = {
        data:Object.keys(exported.data).length,
        notes:Object.keys(exported.notes).length,
        activities:Object.keys(exported.activities).length,
        habits:exported.meta.habits.length
      };
      const jsonSize = new Blob([JSON.stringify(exported)]).size;
      const clean = api.sanitizeImport(JSON.parse(JSON.stringify(exported)));
      const cleanCounts = {
        data:Object.keys(clean.data).length,
        notes:Object.keys(clean.notes).length,
        activities:Object.keys(clean.activities).length,
        habits:clean.meta.habits.length
      };
      const applied = await api.applyImport(clean);
      const restored = await api.collectExportSnapshot();
      const perHabitRecords = await api.activityStore.listForHabitAsync(habits[0].id);
      return {
        sourceCounts,cleanCounts,
        restoredCounts:{
          data:Object.keys(restored.data).length,
          notes:Object.keys(restored.notes).length,
          activities:Object.keys(restored.activities).length,
          habits:restored.meta.habits.length
        },
        jsonSize,applied,
        perHabitRecordCount:perHabitRecords.length,
        firstDate:perHabitRecords[0] && perHabitRecords[0].date,
        lastDate:perHabitRecords[perHabitRecords.length - 1] && perHabitRecords[perHabitRecords.length - 1].date
      };
    } finally {
      localStorage.clear();
      for (const [key,value] of Object.entries(savedStorage)) localStorage.setItem(key,value);
      api.setState(savedState);
      api.resetMonthCache();
    }
  });
  assert.deepEqual(result.sourceCounts,{data:1200,notes:1200,activities:1200,habits:10});
  assert.deepEqual(result.cleanCounts,result.sourceCounts,'validation must retain every exported history item');
  assert.deepEqual(result.restoredCounts,result.sourceCounts,'applying the import must preserve every history item on disk');
  assert.equal(result.applied,true);
  assert.ok(result.jsonSize < 2 * 1024 * 1024,'the realistic history fixture should remain within the existing 2 MB import-file guard');
  assert.equal(result.perHabitRecordCount,360);
  assert.equal(result.firstDate,'2010-01-01');
  assert.equal(result.lastDate,'2019-12-28');
});

test('JSON import rejects history sections above the explicit 5,000-entry safety limit', async () => {
  const errors = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const habits = Array.from({length:10},(_,index) => ({
      id:'limit-history-' + index,name:'Limit habit ' + index,type:'daily',color:'#E7B0B8',
      icon:'📚',order:index,archived:false,paused:false,startDate:'1900-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    }));
    const keys = Array.from({length:5001},(_,index) => {
      const offset = Math.floor(index / habits.length);
      const yearMonth = (1900 + Math.floor(offset / 12)) + '-' + String(offset % 12 + 1).padStart(2,'0');
      const habitId = habits[index % habits.length].id;
      return {habitId,yearMonth};
    });
    const data = {};
    const notes = {};
    const activities = {};
    const bucket = JSON.stringify({schemaVersion:1,days:{'1':{
      schemaVersion:1,status:'completed',source:'import',value:null,durationSeconds:null,
      completedAt:null,createdAt:null,updatedAt:'2020-01-01T08:00:00.000Z',reason:null
    }}});
    for (const entry of keys){
      const prefix = 'ht:' + entry.habitId + ':';
      data[prefix.replace('ht:','ht:d:') + entry.yearMonth] = '1';
      notes[prefix.replace('ht:','ht:n:') + entry.yearMonth + '-01'] = 'History note';
      activities[prefix.replace('ht:','ht:a:') + entry.yearMonth] = bucket;
    }
    const meta = {habits};
    const capture = payload => {
      try { api.sanitizeImport({meta,...payload}); return ''; }
      catch (error) { return error.message; }
    };
    return {
      data:capture({data}),
      notes:capture({notes}),
      activities:capture({activities})
    };
  });
  assert.match(errors.data,/Too many completion buckets \(max 5000\)/);
  assert.match(errors.notes,/Too many notes \(max 5000\)/);
  assert.match(errors.activities,/Too many activity buckets \(max 5000\)/);
});

test('daily notes enforce a 2,000-character limit for JSON imports', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const meta = {habits:[{
      id:'bounded-note',name:'Bounded note',type:'daily',color:'#E7B0B8',
      icon:'',order:0,archived:false,paused:false,startDate:'2026-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    }]};
    const inspect = length => {
      try {
        const clean = api.sanitizeImport({
          meta,
          notes:{'ht:n:bounded-note:2026-01-01':'x'.repeat(length)}
        });
        return {accepted:true,length:clean.notes['ht:n:bounded-note:2026-01-01'].length};
      } catch (error) {
        return {accepted:false,error:error.message};
      }
    };
    return {
      limit:api.constants.MAX_NOTE_LENGTH,
      boundary:inspect(2000),
      overflow:inspect(2001)
    };
  });
  assert.equal(result.limit,2000);
  assert.deepEqual(result.boundary,{accepted:true,length:2000});
  assert.deepEqual(result.overflow,{
    accepted:false,error:'Note exceeds maximum length (2000 characters)'
  });
});

test('progress status and percentages handle zero, thresholds and over-completion', async () => {
  assert.equal(await call('statusFor', 0, 0), 'neutral');
  assert.equal(await call('statusFor', 4, 5), 'green');
  assert.equal(await call('statusFor', 3, 5), 'amber');
  assert.equal(await call('statusFor', 1, 5), 'red');
  assert.equal(await call('pctFor', 0, 0), null);
  assert.equal(await call('pctFor', 6, 5), 100);
});

test('streak calculation reports current and best streaks', async () => {
  await page.evaluate(() => localStorage.clear());
  await call('resetMonthCache');
  await call('saveMonth', 'streak-habit', 2025, 0, 7);
  const result = await call('computeStreaks', habit({id:'streak-habit'}), {__date:'2025-01-03T00:00:00'});
  assert.deepEqual(result, {current:3,best:3});
  assert.deepEqual(await call('computeStreaks', habit({id:'streak-habit',paused:true}), new Date(2025,0,3)), {current:0,best:0});
});

test('failed import rolls back metadata, completions, notes and activity records without reporting success', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [
      key,localStorage.getItem(key)
    ]));
    const originalSetItem = Storage.prototype.setItem;
    let injectedFailure = false;
    try {
      localStorage.clear();
      const existing = {
        id:'existing',name:'Existing habit',type:'daily',color:'#34C759',icon:'📚',
        order:0,archived:false,paused:false,startDate:'2025-01-01',
        customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
      };
      api.setState({...originalState,habits:[existing],theme:'light',weekStart:1});
      api.saveMeta();
      localStorage.setItem('ht:d:existing:2025-01','3');
      localStorage.setItem('ht:n:existing:2025-01-02','Keep this note');
      const timestamp = '2025-01-02T10:00:00.000Z';
      api.activityStore.set({
        habitId:'existing',date:'2025-01-02',schemaVersion:1,status:'completed',
        source:'app',value:null,durationSeconds:null,completedAt:timestamp,
        createdAt:timestamp,updatedAt:timestamp,reason:null
      });
      const before = Object.fromEntries(Object.keys(localStorage).map(key => [
        key,localStorage.getItem(key)
      ]));
      const incoming = {
        id:'incoming',name:'Incoming habit',type:'daily',color:'#007AFF',icon:'📝',
        order:0,archived:false,paused:false,startDate:'2025-02-01',
        customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
      };
      const clean = api.sanitizeImport({
        meta:{...api.getState(),habits:[incoming],theme:'dark',weekStart:0},
        data:{'ht:d:incoming:2025-02':'7'},
        notes:{'ht:n:incoming:2025-02-02':'This write will fail'}
      });
      Storage.prototype.setItem = function(key,value){
        if (key === 'ht:n:incoming:2025-02-02' && !injectedFailure){
          injectedFailure = true;
          throw new DOMException('Simulated quota exhaustion','QuotaExceededError');
        }
        return originalSetItem.call(this,key,value);
      };
      const applied = await api.applyImport(clean);
      const after = Object.fromEntries(Object.keys(localStorage).map(key => [
        key,localStorage.getItem(key)
      ]));
      const stateAfter = api.getState();
      return {
        applied,
        injectedFailure,
        before,
        after,
        habitIds:stateAfter.habits.map(habit => habit.id),
        theme:stateAfter.theme,
        weekStart:stateAfter.weekStart,
        oldCompletion:localStorage.getItem('ht:d:existing:2025-01'),
        oldNote:localStorage.getItem('ht:n:existing:2025-01-02'),
        oldActivity:api.activityStore.get('existing','2025-01-02'),
        partialDataRemoved:localStorage.getItem('ht:d:incoming:2025-02') === null,
        partialNoteRemoved:localStorage.getItem('ht:n:incoming:2025-02-02') === null
      };
    } finally {
      Storage.prototype.setItem = originalSetItem;
      localStorage.clear();
      for (const [key,value] of Object.entries(originalStorage)) originalSetItem.call(localStorage,key,value);
      api.setState(originalState);
    }
  });
  await page.reload({waitUntil:'networkidle'});
  assert.equal(result.injectedFailure,true,'the test must fail after metadata and completion writes have started');
  assert.equal(result.applied,false,'failed imports must return false rather than an undefined/success-like result');
  assert.deepEqual(result.after,result.before,'all pre-import app storage entries must be restored exactly');
  assert.deepEqual(result.habitIds,['existing']);
  assert.equal(result.theme,'light');
  assert.equal(result.weekStart,1);
  assert.equal(result.oldCompletion,'3');
  assert.equal(result.oldNote,'Keep this note');
  assert.equal(result.oldActivity.status,'completed');
  assert.equal(result.partialDataRemoved,true);
  assert.equal(result.partialNoteRemoved,true);
});

test('successful import returns true only after replacement data is applied', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [
      key,localStorage.getItem(key)
    ]));
    const originalSetItem = Storage.prototype.setItem;
    try {
      localStorage.clear();
      const incoming = {
        id:'incoming-success',name:'Imported habit',type:'daily',color:'#007AFF',icon:'📝',
        order:0,archived:false,paused:false,startDate:'2025-02-01',
        customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
      };
      const clean = api.sanitizeImport({
        meta:{...originalState,habits:[incoming],theme:'dark',weekStart:0},
        data:{'ht:d:incoming-success:2025-02':'1'},
        notes:{'ht:n:incoming-success:2025-02-02':'Imported note'}
      });
      const applied = await api.applyImport(clean);
      return {
        applied,
        habitId:api.getState().habits[0] && api.getState().habits[0].id,
        theme:api.getState().theme,
        weekStart:api.getState().weekStart,
        completion:localStorage.getItem('ht:d:incoming-success:2025-02'),
        note:localStorage.getItem('ht:n:incoming-success:2025-02-02')
      };
    } finally {
      localStorage.clear();
      for (const [key,value] of Object.entries(originalStorage)) originalSetItem.call(localStorage,key,value);
      api.setState(originalState);
    }
  });
  await page.reload({waitUntil:'networkidle'});
  assert.equal(result.applied,true);
  assert.equal(result.habitId,'incoming-success');
  assert.equal(result.theme,'dark');
  assert.equal(result.weekStart,0);
  assert.equal(result.completion,'1');
  assert.equal(result.note,'Imported note');
});

test('JSON import is cancelled without changing user data when the safety snapshot hits quota', async () => {
  const fixture = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [
      key,localStorage.getItem(key)
    ]));
    localStorage.clear();
    const existing = {
      id:'safety-existing',name:'Safety existing',type:'daily',color:'#34C759',icon:'📚',
      order:0,archived:false,paused:false,startDate:'2025-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    };
    api.setState({...originalState,habits:[existing],theme:'dark',weekStart:0,activityMigrationVersion:1});
    api.saveMeta();
    localStorage.setItem('ht:d:safety-existing:2025-01','5');
    localStorage.setItem('ht:n:safety-existing:2025-01-03','Keep this note');
    const timestamp = '2025-01-03T10:00:00.000Z';
    api.activityStore.set({
      habitId:'safety-existing',date:'2025-01-03',schemaVersion:1,status:'completed',
      source:'app',value:null,durationSeconds:null,completedAt:timestamp,
      createdAt:timestamp,updatedAt:timestamp,reason:null
    });
    localStorage.setItem(c.AUTOBACKUP_1,'existing-latest-snapshot');
    localStorage.setItem(c.AUTOBACKUP_2,'existing-previous-snapshot');
    const before = Object.fromEntries(Object.keys(localStorage).map(key => [
      key,localStorage.getItem(key)
    ]));
    const incoming = {
      id:'safety-incoming',name:'Imported replacement',type:'daily',color:'#007AFF',icon:'📝',
      order:0,archived:false,paused:false,startDate:'2025-02-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    };
    const importJson = JSON.stringify({
      meta:{...api.getState(),habits:[incoming],theme:'light',weekStart:1},
      data:{'ht:d:safety-incoming:2025-02':'1'},
      notes:{'ht:n:safety-incoming:2025-02-02':'Imported replacement note'},
      activities:{}
    });
    return {
      c,
      originalState,
      originalStorage,
      before,
      stateBefore:JSON.parse(JSON.stringify(api.getState())),
      importJson
    };
  });

  try {
    await page.evaluate(async () => {
      const original = Storage.prototype.setItem;
      window.__safetyCopyOriginalSetItem = original;
      Storage.prototype.setItem = function(key,value){
        if (key === window.__HT_TEST_API__.constants.AUTOBACKUP_1) {
          throw new DOMException('Simulated storage quota exhaustion','QuotaExceededError');
        }
        return original.call(this,key,value);
      };
    });

    await page.locator('#tabs [data-view="settings"]').click();
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByText('Import',{exact:true}).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name:'safety-copy-import.json',
      mimeType:'application/json',
      buffer:Buffer.from(fixture.importJson)
    });

    const replaceDialog = page.getByRole('dialog',{name:'Replace data?'});
    await replaceDialog.waitFor();
    await replaceDialog.getByRole('button',{name:'Replace',exact:true}).click();

    const cancelledDialog = page.getByRole('alertdialog',{name:'Import cancelled'});
    await cancelledDialog.waitFor();
    const message = await cancelledDialog.locator('.system-dialog-message').innerText();
    const after = await page.evaluate(c => {
      const api = window.__HT_TEST_API__;
      const storage = Object.fromEntries(Object.keys(localStorage)
        .filter(key => key !== c.BACKUP_FAILED_FLAG)
        .map(key => [key,localStorage.getItem(key)]));
      const activity = api.activityStore.get('safety-existing','2025-01-03');
      return {
        storage,
        state:JSON.parse(JSON.stringify(api.getState())),
        activity:activity && {status:activity.status,source:activity.source},
        failureFlag:localStorage.getItem(c.BACKUP_FAILED_FLAG),
        backupLatest:localStorage.getItem(c.AUTOBACKUP_1),
        backupPrevious:localStorage.getItem(c.AUTOBACKUP_2)
      };
    },fixture.c);

    assert.match(message,/safety backup could not be created.*Import was cancelled/i);
    assert.deepEqual(after.storage,fixture.before,'Import must leave every existing app-storage key unchanged');
    assert.deepEqual(after.state,fixture.stateBefore,'Import must not replace the in-memory habit metadata');
    assert.equal(after.activity.status,'completed');
    assert.equal(after.activity.source,'app');
    assert.equal(after.failureFlag,'1','the quota failure should remain visible to backup health');
    assert.equal(after.backupLatest,'existing-latest-snapshot','the old latest backup must be preserved');
    assert.equal(after.backupPrevious,'existing-previous-snapshot','the old previous backup must be preserved');
    await cancelledDialog.getByRole('button',{name:'OK'}).click();
  } finally {
    await page.evaluate(({originalState,originalStorage}) => {
      const api = window.__HT_TEST_API__;
      const original = window.__safetyCopyOriginalSetItem || Storage.prototype.setItem;
      Storage.prototype.setItem = original;
      delete window.__safetyCopyOriginalSetItem;
      localStorage.clear();
      for (const [key,value] of Object.entries(originalStorage)) original.call(localStorage,key,value);
      api.setState(originalState);
      api.resetMonthCache();
    },fixture);
    await page.reload({waitUntil:'networkidle'});
  }
});

test('automatic restore is cancelled without changing user data when the safety snapshot hits quota', async () => {
  const fixture = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [
      key,localStorage.getItem(key)
    ]));
    localStorage.clear();
    const existing = {
      id:'restore-safety-existing',name:'Current habit',type:'daily',color:'#34C759',icon:'📚',
      order:0,archived:false,paused:false,startDate:'2025-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    };
    api.setState({...originalState,habits:[existing],theme:'dark',weekStart:0,activityMigrationVersion:1});
    api.saveMeta();
    localStorage.setItem('ht:d:restore-safety-existing:2025-01','9');
    localStorage.setItem('ht:n:restore-safety-existing:2025-01-04','Current note must survive');
    const timestamp = '2025-01-04T10:00:00.000Z';
    api.activityStore.set({
      habitId:'restore-safety-existing',date:'2025-01-04',schemaVersion:1,status:'completed',
      source:'app',value:null,durationSeconds:null,completedAt:timestamp,
      createdAt:timestamp,updatedAt:timestamp,reason:null
    });
    const restoreTarget = {
      id:'restore-safety-target',name:'Backup habit',type:'daily',color:'#007AFF',icon:'📝',
      order:0,archived:false,paused:false,startDate:'2025-02-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    };
    const snapshot = {
      meta:{...api.getState(),habits:[restoreTarget],theme:'light',weekStart:1},
      data:{'ht:d:restore-safety-target:2025-02':'1'},
      notes:{'ht:n:restore-safety-target:2025-02-02':'Backup note'},
      activities:{}
    };
    const latestRaw = JSON.stringify(snapshot);
    localStorage.setItem(c.AUTOBACKUP_1,latestRaw);
    localStorage.setItem(c.AUTOBACKUP_2,'older-verified-snapshot');
    const before = Object.fromEntries(Object.keys(localStorage).map(key => [
      key,localStorage.getItem(key)
    ]));
    return {
      c,
      originalState,
      originalStorage,
      before,
      stateBefore:JSON.parse(JSON.stringify(api.getState())),
      latestRaw
    };
  });

  try {
    await page.evaluate(async () => {
      const original = Storage.prototype.setItem;
      window.__safetyCopyOriginalSetItem = original;
      Storage.prototype.setItem = function(key,value){
        if (key === window.__HT_TEST_API__.constants.AUTOBACKUP_1) {
          throw new DOMException('Simulated storage quota exhaustion','QuotaExceededError');
        }
        return original.call(this,key,value);
      };
      await window.__HT_TEST_API__.restoreAutoBackup();
      window.__pendingSafetyRestore = window.__HT_TEST_API__.restoreAutoBackupSlot(
        window.__HT_TEST_API__.constants.AUTOBACKUP_1,'Latest snapshot'
      );
    });

    const restoreDialog = page.getByRole('dialog',{name:'Restore snapshot?'});
    await restoreDialog.waitFor();
    await restoreDialog.getByRole('button',{name:'Restore',exact:true}).click();
    const cancelledDialog = page.getByRole('alertdialog',{name:'Restore cancelled'});
    await cancelledDialog.waitFor();
    const message = await cancelledDialog.locator('.system-dialog-message').innerText();
    const after = await page.evaluate(c => {
      const api = window.__HT_TEST_API__;
      const storage = Object.fromEntries(Object.keys(localStorage)
        .filter(key => key !== c.BACKUP_FAILED_FLAG)
        .map(key => [key,localStorage.getItem(key)]));
      const activity = api.activityStore.get('restore-safety-existing','2025-01-04');
      return {
        storage,
        state:JSON.parse(JSON.stringify(api.getState())),
        activity:activity && {status:activity.status,source:activity.source},
        failureFlag:localStorage.getItem(c.BACKUP_FAILED_FLAG),
        backupLatest:localStorage.getItem(c.AUTOBACKUP_1),
        backupPrevious:localStorage.getItem(c.AUTOBACKUP_2),
        backupCenterVisible:!document.getElementById('modal').classList.contains('hidden')
      };
    },fixture.c);

    assert.match(message,/safety backup could not be created.*Restore was cancelled/i);
    assert.deepEqual(after.storage,fixture.before,'Restore must leave every existing app-storage key unchanged');
    assert.deepEqual(after.state,fixture.stateBefore,'Restore must not replace current in-memory habits');
    assert.equal(after.activity.status,'completed');
    assert.equal(after.activity.source,'app');
    assert.equal(after.failureFlag,'1');
    assert.equal(after.backupLatest,fixture.latestRaw,'the restore source snapshot must remain unchanged');
    assert.equal(after.backupPrevious,'older-verified-snapshot','the previous snapshot must remain unchanged');
    assert.equal(after.backupCenterVisible,true,'Backup Center should remain open so the user can retry later');

    await cancelledDialog.getByRole('button',{name:'OK'}).click();
    const restoreResult = await page.evaluate(() => window.__pendingSafetyRestore);
    assert.equal(restoreResult,false,'restore should report cancellation when the safety copy cannot be written');
  } finally {
    await page.evaluate(({originalState,originalStorage}) => {
      const api = window.__HT_TEST_API__;
      const original = window.__safetyCopyOriginalSetItem || Storage.prototype.setItem;
      Storage.prototype.setItem = original;
      delete window.__safetyCopyOriginalSetItem;
      delete window.__pendingSafetyRestore;
      localStorage.clear();
      for (const [key,value] of Object.entries(originalStorage)) original.call(localStorage,key,value);
      api.setState(originalState);
      api.resetMonthCache();
    },fixture);
    await page.reload({waitUntil:'networkidle'});
  }
});

test('JSON import validation filters unknown ids, invalid habits and malformed records', async () => {
  const clean = await call('sanitizeImport', {
    meta: { habits:[habit(),{name:' '},{...habit(),id:'bad id'}], theme:'dark', userName:'Ash' },
    data: {'ht:d:test-habit:2025-01':'7','ht:d:unknown:2025-01':'3','bad':'x'},
    notes: {
      'ht:n:test-habit:2025-01-01':'Note',
      'ht:n:test-habit:2025-01-02':'N'.repeat(750),
      'ht:n:unknown:2025-01-01':'No'
    }
  });
  assert.equal(clean.meta.habits.length,2);
  assert.notEqual(clean.meta.habits[1].id, 'bad id');
  assert.equal(clean.meta.theme,'dark');
  assert.equal(Object.keys(clean.data).length,1);
  assert.equal(Object.keys(clean.notes).length,2);
  assert.equal(clean.notes['ht:n:test-habit:2025-01-02'], 'N'.repeat(750),
    'Restoring a note must not truncate content beyond the former 500-character limit');
  assert.equal(await call('sanitizeImport', {meta:{}}), null);
  await assert.rejects(() => call('sanitizeImport', {meta:{habits:Array.from({length:101},(_,i)=>habit({id:'h'+i}))}}), /Too many habits/);
});

test('JSON import rejects malformed history containers and invalid calendar keys', async () => {
  const meta={habits:[habit()]};
  await assert.rejects(() => call('sanitizeImport',{meta,data:[]}),/data must be a JSON object/);
  await assert.rejects(() => call('sanitizeImport',{meta,notes:[]}),/notes must be a JSON object/);
  await assert.rejects(() => call('sanitizeImport',{meta,activities:[]}),/activities must be a JSON object/);
  await assert.rejects(() => call('sanitizeImport',{meta,goalEvents:[]}),/goalEvents must be a JSON object/);

  await assert.rejects(() => call('sanitizeImport',{
    meta,data:{'ht:d:test-habit:2025-00':'1'}
  }),/Invalid completion month/);
  await assert.rejects(() => call('sanitizeImport',{
    meta,data:{'ht:d:test-habit:2025-13':'1'}
  }),/Invalid completion month/);
  await assert.rejects(() => call('sanitizeImport',{
    meta,notes:{'ht:n:test-habit:2025-02-30':'not a date'}
  }),/Invalid note date/);
  await assert.rejects(() => call('sanitizeImport',{
    meta,notes:{'ht:n:test-habit:2025-04-31':'not a date'}
  }),/Invalid note date/);

  const validLeapDay=await call('sanitizeImport',{
    meta,
    data:{'ht:d:test-habit:2024-02':'1'},
    notes:{'ht:n:test-habit:2024-02-29':'leap day'}
  });
  assert.equal(validLeapDay.data['ht:d:test-habit:2024-02'],'1');
  assert.equal(validLeapDay.notes['ht:n:test-habit:2024-02-29'],'leap day');
});

test('JSON import rejects history attached to an invalid overlong habit id', async () => {
  const invalidId='h'.repeat(65);
  await assert.rejects(() => call('sanitizeImport',{
    meta:{habits:[habit({id:invalidId})]},
    data:{['ht:d:'+invalidId+':2025-01']:'1'}
  }),/invalid habit id.*history/i);
});

test('JSON import rejects history attached to habits that would be discarded', async () => {
  const rejectedHabit=habit({id:'rejected-habit',name:'   '});
  const historyCases=[
    ['data','ht:d:rejected-habit:2025-01','7'],
    ['notes','ht:n:rejected-habit:2025-01-01','A note that must not be orphaned'],
    ['activities','ht:a:rejected-habit:2025-01','{}'],
    ['goalEvents','ht:g:rejected-habit:2025-01','{}']
  ];
  for(const [section,key,value] of historyCases){
    await assert.rejects(
      () => call('sanitizeImport',{
        meta:{habits:[rejectedHabit]},
        [section]:{[key]:value}
      }),
      /discarded habit cannot be restored with its history/i,
      section+' linked to a discarded habit must not be silently dropped'
    );
  }
});

test('JSON import rejects duplicate habit IDs instead of silently dropping one habit', async () => {
  const first=habit({id:'duplicate-habit',name:'First definition'});
  const second=habit({id:'duplicate-habit',name:'Conflicting definition'});
  await assert.rejects(
    () => call('sanitizeImport',{meta:{habits:[first,second]}}),
    /duplicate habit id/i
  );
});

test('JSON import rejects numeric habit IDs when history uses their string form', async () => {
  await assert.rejects(
    () => call('sanitizeImport',{
      meta:{habits:[habit({id:123,name:'Numeric ID'})]},
      data:{'ht:d:123:2025-01':'1'}
    }),
    /invalid habit id cannot be restored with its history/i
  );
});

test('untrusted habit names render as text instead of executable markup', async () => {
  const context = await browser.newContext();
  try {
    const testPage = await context.newPage();
    await testPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await testPage.goto(origin, { waitUntil:'networkidle' });
    const payload = '<img src=x onerror="window.pwned=1">';
    await testPage.evaluate(name => {
      const api = window.__HT_TEST_API__;
      const next = api.getState();
      next.habits = [{
        id:'xss-probe', name, type:'daily', color:'#34C759', icon:'📚',
        order:0, archived:false, paused:false, startDate:'2025-01-01',
        customTarget:4, specificDays:[1,2,3,4,5], timeOfDay:'anytime'
      }];
      api.setState(next);
      api.saveMeta();
    }, payload);
    await testPage.reload({ waitUntil:'networkidle' });
    await testPage.waitForFunction(value => document.querySelector('#view')?.textContent.includes(value), payload);
    const result = await testPage.evaluate(() => ({
      imageCount:document.querySelectorAll('#view img').length,
      executed:window.pwned === 1,
      text:document.querySelector('#view')?.textContent || ''
    }));
    assert.equal(result.imageCount, 0, 'Untrusted habit text must never create an image element');
    assert.equal(result.executed, false, 'An event-handler payload must not execute');
    assert.ok(result.text.includes(payload), 'The hostile string should remain visible as inert text');
  } finally {
    await context.close();
  }
});


test('exception messages in app alerts render as inert text instead of HTML', async () => {
  const payload = '<img src=x onerror="window.__exceptionMessageExecuted=1"><svg onload="window.__exceptionMessageExecuted=2"></svg>';
  await page.evaluate(message => {
    window.__exceptionMessageExecuted = 0;
    try {
      throw new Error(message);
    } catch (error) {
      window.__exceptionAlertPromise = window.__HT_TEST_API__.showAppAlert(error.message,{title:'Import failed'});
    }
  }, payload);

  try {
    await page.locator('#system-dialog').waitFor({state:'visible'});
    const result = await page.evaluate(() => {
      const message = document.getElementById('system-dialog-message');
      return {
        text:message.textContent,
        imageCount:message.querySelectorAll('img').length,
        svgCount:message.querySelectorAll('svg').length,
        executed:window.__exceptionMessageExecuted
      };
    });

    assert.equal(result.text,payload,
      'The complete exception message should be shown as literal text');
    assert.equal(result.imageCount,0,
      'Exception text must not create executable image elements');
    assert.equal(result.svgCount,0,
      'Exception text must not create executable SVG elements');
    assert.equal(result.executed,0,
      'HTML event-handler payloads in exception text must never execute');
  } finally {
    const dialogOpen = await page.locator('#system-dialog').evaluate(dialog => dialog.open).catch(() => false);
    if (dialogOpen) await page.locator('#system-dialog').getByRole('button',{name:'OK'}).click();
    await page.evaluate(async () => {
      if (window.__exceptionAlertPromise) await window.__exceptionAlertPromise;
      delete window.__exceptionAlertPromise;
      delete window.__exceptionMessageExecuted;
    });
  }
});

test('JSON import data keys cannot pollute JavaScript object prototypes', async () => {
  const parsed = {
    meta:{habits:[habit()],graceUsed:JSON.parse('{"2025-1-1":true,"__proto__":{"polluted":true}}')},
    data:JSON.parse('{"ht:d:test-habit:2025-01":"7","__proto__":{"polluted":true}}'),
    notes:JSON.parse('{"ht:n:test-habit:2025-01-01":"Note","constructor":{"polluted":true}}')
  };
  const clean = await call('sanitizeImport', parsed);
  assert.equal(clean.data['ht:d:test-habit:2025-01'], '7');
  assert.equal(clean.notes['ht:n:test-habit:2025-01-01'], 'Note');
  assert.equal(({}).polluted, undefined);
  assert.equal(clean.meta.graceUsed.polluted, undefined);
});

test('CSV and calendar formatters escape spreadsheet formulas and special characters', async () => {
  assert.equal(await call('csvCell', '=1+1'), '"\'=1+1"');
  assert.equal(await call('csvCell', 'first line\nsecond line'), '"first line\nsecond line"',
    'Quoted CSV cells should preserve embedded line breaks');
  assert.equal(await call('csvCell', '\n=1+1'), '"' + "'" + '\n=1+1' + '"',
    'A formula after a line break must be neutralized');
  assert.equal(await call('csvCell', '\t＝SUM(1+1)'), '"' + "'" + '\t＝SUM(1+1)"',
    'A fullwidth equals after a tab must be neutralized');
  for (const prefix of ['＝','＋','－','＠']) {
    assert.equal(await call('csvCell', prefix + 'SUM(1+1)'), '"' + "'" + prefix + 'SUM(1+1)"',
      'Fullwidth formula prefixes must be neutralized');
  }
  assert.equal(await call('csvCell', 'a"b'), '"a""b"');
  assert.equal(await call('icsEscape', 'a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const folded = await call('icsFold', 'x'.repeat(160));
  assert.ok(folded.includes('\r\n '));
  assert.ok(await call('rruleFor', habit({type:'weekdays'})).then(v => v.includes('BYDAY=MO,TU,WE,TH,FR')));
  assert.ok(await call('rruleFor', habit({type:'specific_days',specificDays:[1,5]})).then(v => v.includes('BYDAY=MO,FR')));
});

test('theme validation rejects unsafe CSS and accepts valid theme palettes', async () => {
  assert.equal(await call('validateTheme', null), null);
  assert.equal(await call('validateTheme', {light:{bg:'#000000'},dark:{bg:'#FFFFFF'}}), null);
  const valid = {name:'Test',light:{bg:'#000000'},dark:{bg:'#FFFFFF'}};
  assert.deepEqual((await call('validateTheme', valid)).name, 'Test');
  assert.equal(await call('validateTheme', {name:'Bad',light:{bg:'url(evil)'},dark:{bg:'#FFFFFF'}}), null);
  const light = await call('buildThemeVariables',valid,'light');
  const dark = await call('buildThemeVariables',valid,'dark');
  assert.equal(light['--bg'],'#000000');
  assert.equal(dark['--bg'],'#FFFFFF');
});

test('backup imports validate custom themes and reject unknown preset names', async () => {
  const unsafe = await call('sanitizeImport', {
    meta:{
      habits:[habit()], themePreset:'custom',
      customTheme:{
        name:'Injected',
        light:{bg:'red;} body { background-image:url(https://example.invalid/x); } /*'},
        dark:{bg:'#FFFFFF'}
      }
    }
  });
  assert.equal(unsafe.meta.themePreset, 'default');
  assert.equal(unsafe.meta.customTheme, null);
  const safe = await call('sanitizeImport', {
    meta:{
      habits:[habit()], themePreset:'custom',
      customTheme:{
        name:'Safe custom', light:{bg:'#000000',unexpected:'ignored'}, dark:{bg:'#FFFFFF'}
      }
    }
  });
  assert.equal(safe.meta.themePreset, 'custom');
  assert.deepEqual(safe.meta.customTheme, {
    name:'Safe custom', light:{bg:'#000000'}, dark:{bg:'#FFFFFF'}
  });
  const unknownPreset = await call('sanitizeImport', {
    meta:{habits:[habit()],themePreset:'__proto__'}
  });
  assert.equal(unknownPreset.meta.themePreset, 'default');
  assert.equal(unknownPreset.meta.customTheme, null);
});

test('persisted custom themes are validated and unsafe settings are rewritten', async () => {
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('ht:meta:v1', JSON.stringify({
      habits:[], theme:'dark', themePreset:'custom',
      customTheme:{
        name:'Injected',
        light:{bg:'red;} body { background-image:url(https://example.invalid/x); } /*'},
        dark:{bg:'#FFFFFF'}
      }
    }));
  });
  await call('loadMeta');
  const state = await page.evaluate(() => window.__HT_TEST_API__.getState());
  assert.equal(state.themePreset, 'default');
  assert.equal(state.customTheme, null);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ht:meta:v1')));
  assert.equal(stored.themePreset, 'default');
  assert.equal(stored.customTheme, null);
});

test('early theme bootstrap sanitizes invalid cached custom themes before CSSOM application', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('ht:theme:v1', JSON.stringify({
      theme:'dark',accentColor:'#123ABC',themePreset:'custom',
      customTheme:{
        name:'Injected',
        light:{bg:'red;} body { background-image:url(https://example.invalid/x); } /*'},
        dark:{bg:'#FFFFFF'}
      }
    }));
    const observer = new MutationObserver(records => {
      for(const record of records){
        for(const node of record.addedNodes || []){
          if(node.nodeType===1 && node.tagName==='STYLE' &&
              /background-image|url\s*\(/i.test(node.textContent || '')){
            window.__unsafeThemeCssInjected = true;
          }
        }
        const inlineStyle=document.documentElement.getAttribute('style') || '';
        if(/background-image|url\s*\(/i.test(inlineStyle)){
          window.__unsafeThemeCssInjected = true;
        }
      }
    });
    observer.observe(document,{childList:true,subtree:true});
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['style']});
  });
  try {
    const bootstrapPage = await context.newPage();
    await bootstrapPage.goto(origin, {waitUntil:'networkidle'});
    await waitForHabitAppReady(bootstrapPage);
    const bootstrapState=await bootstrapPage.evaluate(() => ({
      unsafe:window.__unsafeThemeCssInjected || false,
      injectedStyle:document.getElementById('theme-override')!==null,
      activeBackground:document.documentElement.style.getPropertyValue('--bg'),
      resolvedTheme:document.documentElement.getAttribute('data-theme')
    }));
    assert.equal(bootstrapState.unsafe,false,
      'Invalid theme values must never enter an inline style block or CSSOM custom property');
    assert.equal(bootstrapState.injectedStyle,false,
      'The bootstrap must not create a dynamic style element');
    assert.equal(bootstrapState.activeBackground,'',
      'Invalid theme values must be rejected before the active custom-property map is applied');
    assert.equal(bootstrapState.resolvedTheme,'dark');
    const stored = await bootstrapPage.evaluate(() => JSON.parse(localStorage.getItem('ht:theme:v1')));
    assert.equal(stored.themePreset, 'default');
    assert.equal(stored.customTheme, null);
    assert.equal(stored.accentColor, '#123ABC','valid accent preferences should survive theme-cache sanitization');
  } finally {
    await context.close();
  }
});

test('AES-GCM encrypted backup round-trips and rejects wrong passwords', async () => {
  const encrypted = await call('encryptData', 'private habit data', 'correct horse');
  assert.equal(encrypted.encrypted, true);
  assert.equal(await call('decryptData', encrypted, 'correct horse'), 'private habit data');
  await assert.rejects(() => call('decryptData', encrypted, 'wrong password'));
});

test('fresh theme bootstrap preferences override stale IndexedDB theme metadata', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalCache = localStorage.getItem('ht:theme:v1');
    api.setState({...originalState,theme:'light',accentColor:'#34C759',themePreset:'default',customTheme:null});
    localStorage.setItem('ht:theme:v1',JSON.stringify({
      theme:'dark',
      accentColor:'#123ABC',
      themePreset:'nord',
      customTheme:null
    }));
    const loaded = api.loadThemeBootstrapSettings();
    const state = api.getState();
    const savedCache = JSON.parse(localStorage.getItem('ht:theme:v1'));
    api.setState(originalState);
    if (originalCache === null) localStorage.removeItem('ht:theme:v1');
    else localStorage.setItem('ht:theme:v1',originalCache);
    return {
      loaded,
      theme:state.theme,
      accentColor:state.accentColor,
      themePreset:state.themePreset,
      savedCache
    };
  });
  assert.equal(result.loaded,true);
  assert.equal(result.theme,'dark','the synchronous theme cache must win over older persisted metadata at startup');
  assert.equal(result.accentColor,'#123ABC');
  assert.equal(result.themePreset,'nord');
  assert.equal(result.savedCache.theme,'dark');
  assert.equal(result.savedCache.accentColor,'#123ABC');
});

test('local metadata persists and reloads sanitized values', async () => {
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => window.__HT_TEST_API__.setState({
    version:6,habits:[{...{}}],userName:'Ash',theme:'dark',weekStart:0,
    lastBackupAt:null,accentColor:'#FF0000',graceEnabled:true,graceUsed:{'2025-1-1':true},
    themePreset:'default',customTheme:null
  }));
  await call('saveMeta');
  await call('setState', {version:6,habits:[],userName:'',theme:'system',weekStart:1,lastBackupAt:null,accentColor:'',graceEnabled:false,graceUsed:{},themePreset:'default',customTheme:null});
  await call('loadMeta');
  const state = await page.evaluate(() => window.__HT_TEST_API__.getState());
  assert.equal(state.version,api.constants.APP_DATA_SCHEMA_VERSION,'Existing metadata should load under the current app version');
  assert.equal(state.theme,'dark');
  assert.equal(state.weekStart,0);
  assert.equal(state.accentColor,'#FF0000');
  assert.equal(state.graceEnabled,true);
});

test('auto-backup quota failures preserve existing snapshots', async () => {
  await page.evaluate(() => {
    const c = window.__HT_TEST_API__.constants;
    localStorage.clear();
    localStorage.setItem(c.AUTOBACKUP_1, 'current-snapshot');
    localStorage.setItem(c.AUTOBACKUP_2, 'older-snapshot');
    window.__originalStorageSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === c.AUTOBACKUP_1) throw new DOMException('Simulated storage quota', 'QuotaExceededError');
      return window.__originalStorageSetItem.call(this, key, value);
    };
  });
  await call('autoBackup');
  const slots = await page.evaluate(() => {
    Storage.prototype.setItem = window.__originalStorageSetItem;
    delete window.__originalStorageSetItem;
    const c = window.__HT_TEST_API__.constants;
    return [localStorage.getItem(c.AUTOBACKUP_1),localStorage.getItem(c.AUTOBACKUP_2)];
  });
  assert.deepEqual(slots, ['current-snapshot','older-snapshot'],
    'A failed write must not delete either previously stored backup');
});

test('a successful auto-backup clears a prior storage failure warning', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    localStorage.clear();
    const originalSetItem = Storage.prototype.setItem;
    let failed = null;
    try {
      Storage.prototype.setItem = function(key, value) {
        if (key === c.AUTOBACKUP_1) {
          throw new DOMException('Simulated storage quota', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, value);
      };
      failed = await api.autoBackup();
      const warningAfterFailure = localStorage.getItem(c.BACKUP_FAILED_FLAG);
      Storage.prototype.setItem = originalSetItem;
      const recovered = await api.autoBackup();
      return {
        failed,
        recovered,
        warningAfterFailure,
        warningAfterRecovery: localStorage.getItem(c.BACKUP_FAILED_FLAG)
      };
    } finally {
      Storage.prototype.setItem = originalSetItem;
    }
  });
  assert.equal(result.failed, false, 'the simulated quota failure should be reported');
  assert.equal(result.warningAfterFailure, '1', 'the failed backup should leave a warning for the user');
  assert.equal(result.recovered, true, 'the next backup should succeed after storage is available');
  assert.equal(result.warningAfterRecovery, null,
    'a successful backup should clear the obsolete storage failure warning');
});

test('rotating auto-backups retain previous snapshot', async () => {
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => window.__HT_TEST_API__.setState({
    version:6,habits:[],userName:'',theme:'system',weekStart:1,lastBackupAt:null,accentColor:'',
    graceEnabled:false,graceUsed:{},themePreset:'default',customTheme:null
  }));
  await call('autoBackup');
  const first = await page.evaluate(() => localStorage.getItem(window.__HT_TEST_API__.constants.AUTOBACKUP_1));
  assert.ok(first);
  await page.evaluate(() => localStorage.setItem(window.__HT_TEST_API__.constants.AUTOBACKUP_1, 'newer-snapshot'));
  await call('autoBackup');
  const [slot1,slot2] = await page.evaluate(() => {
    const c=window.__HT_TEST_API__.constants;
    return [localStorage.getItem(c.AUTOBACKUP_1),localStorage.getItem(c.AUTOBACKUP_2)];
  });
  assert.notEqual(slot1, null);
  assert.equal(slot2, 'newer-snapshot');
});


test('yearly activity analytics count scheduled completions and exclude future dates', async () => {
  await page.evaluate(() => localStorage.clear());
  await call('resetMonthCache');
  await call('saveMonth', 'test-habit', 2025, 0, (1 << 0) | (1 << 2));
  const result = await call('computeYearActivity', [habit()], 2025, {__date:'2025-01-03T00:00:00'});
  assert.equal(result.days.length, 365);
  assert.equal(result.totalScheduled, 3);
  assert.equal(result.totalDone, 2);
  assert.equal(result.activeDays, 2);
  assert.equal(result.completionRate, 67);
  assert.equal(result.days[0].level, 4);
  assert.equal(result.days[1].level, 0);
  assert.equal(result.days[3].future, true);
  assert.equal(result.days[3].scheduled, 0);
});

test('yearly activity analytics handle leap years and empty schedules', async () => {
  const paused = habit({paused:true});
  const result = await call('computeYearActivity', [paused], 2024, {__date:'2024-12-31T00:00:00'});
  assert.equal(result.days.length, 366);
  assert.equal(result.totalScheduled, 0);
  assert.equal(result.totalDone, 0);
  assert.equal(result.activeDays, 0);
  assert.equal(result.completionRate, 0);
});


test('habit categories are validated and legacy records default safely', async () => {
  const categories = await page.evaluate(() => window.__HT_TEST_API__.constants.HABIT_CATEGORIES);
  assert.deepEqual(categories, ['Health','Fitness','Learning','Work','Mindfulness','Personal','Other']);
  assert.equal(await call('sanitizeCategory', 'Learning'), 'Learning');
  assert.equal(await call('sanitizeCategory', 'https://invalid.example'), 'Personal');
  const legacy = await call('migrateHabit', habit(), 0);
  assert.equal(legacy.category, 'Personal');
  const categorized = await call('sanitizeHabit', habit({category:'Work'}), 0);
  assert.equal(categorized.category, 'Work');
  const invalid = await call('sanitizeHabit', habit({category:'<img src=x onerror=alert(1)>'}), 0);
  assert.equal(invalid.category, 'Personal');
});


test('auto-backup reports failure without overwriting prior snapshots and success after atomic save', async () => {
  const constants = await page.evaluate(() => window.__HT_TEST_API__.constants);
  await page.evaluate(c => {
    localStorage.clear();
    localStorage.setItem(c.AUTOBACKUP_1, 'current');
    localStorage.setItem(c.AUTOBACKUP_2, 'previous');
    window.__originalStorageSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === c.AUTOBACKUP_1) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return window.__originalStorageSetItem.call(this, key, value);
    };
  }, constants);
  assert.equal(await call('autoBackup'), false);
  await page.evaluate(() => {
    Storage.prototype.setItem = window.__originalStorageSetItem;
    delete window.__originalStorageSetItem;
  });
  assert.equal(await call('autoBackup'), true);
});

test('backup rotation respects a storage-wide quota and recovers when space is released', async () => {
  const constants = await page.evaluate(() => window.__HT_TEST_API__.constants);
  const setup = await page.evaluate(c => {
    const api = window.__HT_TEST_API__;
    localStorage.clear();
    const nextState = JSON.parse(JSON.stringify(api.getState()));
    nextState.habits = [{"id":"quota-habit","name":"Read","type":"daily","color":"#B7CDE3","icon":"📚","order":0,"archived":false,"paused":false,"startDate":"2025-01-01","customTarget":4,"specificDays":[1,2,3,4,5],"timeOfDay":"anytime","category":"Learning"}];
    api.setState(nextState);
    const oldLatest = 'old-latest-snapshot-' + 'x'.repeat(900);
    const oldPrevious = 'old-previous';
    localStorage.setItem(c.AUTOBACKUP_1, oldLatest);
    localStorage.setItem(c.AUTOBACKUP_2, oldPrevious);
    localStorage.setItem('quota:filler', 'x'.repeat(1200));
    const snapshot = JSON.stringify({meta:api.getState(),data:{},notes:{},activities:{},goalEvents:{}});
    const bytes = storage => Object.keys(storage).reduce((total,key) =>
      total + (key.length + storage.getItem(key).length) * 2, 0);
    const projectedAfterLatest = bytes(localStorage) -
      (c.AUTOBACKUP_1.length + oldLatest.length) * 2 +
      (c.AUTOBACKUP_1.length + snapshot.length) * 2;
    const rotationGrowth = (c.AUTOBACKUP_2.length + oldLatest.length) * 2 -
      (c.AUTOBACKUP_2.length + oldPrevious.length) * 2;
    window.__quotaOriginalSetItem = Storage.prototype.setItem;
    window.__quotaLimit = projectedAfterLatest + rotationGrowth - 1;
    Storage.prototype.setItem = function(key,value) {
      const replacement = String(value);
      let used = 0;
      for (let i=0;i<this.length;i++) {
        const existingKey = this.key(i);
        if (existingKey !== String(key)) {
          used += (existingKey.length + this.getItem(existingKey).length) * 2;
        }
      }
      const nextUsed = used + (String(key).length + replacement.length) * 2;
      if (nextUsed > window.__quotaLimit) {
        throw new DOMException('The quota has been exceeded.','QuotaExceededError');
      }
      return window.__quotaOriginalSetItem.call(this,key,replacement);
    };
    return {oldLatest,oldPrevious,snapshotBytes:snapshot.length,limit:window.__quotaLimit};
  }, constants);

  assert.equal(await call('autoBackup'), true,
    'writing the latest snapshot should succeed even when best-effort rotation is blocked');
  const first = await page.evaluate(c => ({
    latest:localStorage.getItem(c.AUTOBACKUP_1),
    previous:localStorage.getItem(c.AUTOBACKUP_2),
    failed:localStorage.getItem(c.BACKUP_FAILED_FLAG)
  }), constants);
  assert.notEqual(first.latest, setup.oldLatest);
  assert.equal(JSON.parse(first.latest).meta.habits[0].id,'quota-habit');
  assert.equal(first.previous,setup.oldPrevious,
    'a quota failure during rotation must preserve the existing previous snapshot');
  assert.equal(first.failed,'1',
    'a deferred previous-slot rotation must leave a degraded-backup marker');

  await page.evaluate(() => {
    localStorage.removeItem('quota:filler');
  });
  assert.equal(await call('autoBackup'), true,
    'backup rotation should recover after storage capacity is released');
  const recovered = await page.evaluate(c => ({
    latest:localStorage.getItem(c.AUTOBACKUP_1),
    previous:localStorage.getItem(c.AUTOBACKUP_2),
    failed:localStorage.getItem(c.BACKUP_FAILED_FLAG)
  }), constants);
  assert.equal(JSON.parse(recovered.latest).meta.habits[0].id,'quota-habit');
  assert.equal(recovered.failed,null,'a successful backup must clear the degraded marker');
  assert.equal(recovered.previous,first.latest,
    'the recovered rotation should move the formerly latest verified snapshot to previous');
  await page.evaluate(() => {
    Storage.prototype.setItem = window.__quotaOriginalSetItem;
    delete window.__quotaOriginalSetItem;
    delete window.__quotaLimit;
  });
});

test('a full storage quota leaves both existing backup snapshots untouched', async () => {
  const constants = await page.evaluate(() => window.__HT_TEST_API__.constants);
  const original = await page.evaluate(c => {
    const api = window.__HT_TEST_API__;
    localStorage.clear();
    const nextState = JSON.parse(JSON.stringify(api.getState()));
    nextState.habits = [{"id":"quota-preserve","name":"Journal","type":"daily","color":"#B9D0B0","icon":"✍️","order":0,"archived":false,"paused":false,"startDate":"2025-01-01","customTarget":4,"specificDays":[1,2,3,4,5],"timeOfDay":"evening","category":"Personal"}];
    api.setState(nextState);
    localStorage.setItem(c.AUTOBACKUP_1,'verified-latest');
    localStorage.setItem(c.AUTOBACKUP_2,'verified-previous');
    localStorage.setItem('quota:filler','x'.repeat(2000));
    const used = Object.keys(localStorage).reduce((total,key) =>
      total + (key.length + localStorage.getItem(key).length) * 2,0);
    window.__quotaOriginalSetItem = Storage.prototype.setItem;
    window.__quotaLimit = used;
    Storage.prototype.setItem = function(key,value) {
      let total = 0;
      for(let i=0;i<this.length;i++){
        const existingKey=this.key(i);
        if(existingKey!==String(key)) total+=(existingKey.length+this.getItem(existingKey).length)*2;
      }
      total+=(String(key).length+String(value).length)*2;
      if(total>window.__quotaLimit) throw new DOMException('Quota exceeded','QuotaExceededError');
      return window.__quotaOriginalSetItem.call(this,key,value);
    };
    return {latest:localStorage.getItem(c.AUTOBACKUP_1),previous:localStorage.getItem(c.AUTOBACKUP_2)};
  }, constants);
  assert.equal(await call('autoBackup'),false);
  const after = await page.evaluate(c => ({
    latest:localStorage.getItem(c.AUTOBACKUP_1),
    previous:localStorage.getItem(c.AUTOBACKUP_2),
    failed:localStorage.getItem(c.BACKUP_FAILED_FLAG)
  }), constants);
  assert.equal(after.latest,original.latest);
  assert.equal(after.previous,original.previous);
  assert.equal(after.failed === '1' || after.failed === null,true,
    'the failure marker is best-effort when storage has no remaining capacity');
  await page.evaluate(() => {
    Storage.prototype.setItem = window.__quotaOriginalSetItem;
    delete window.__quotaOriginalSetItem;
    delete window.__quotaLimit;
  });
});

test('byte-quota pressure preserves both backups and retries rotation after space is released', async () => {
  const fixture = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    const quotaHabit = (id,name) => ({
      id,name,type:'daily',color:'#B7CDE3',icon:'📚',order:0,archived:false,paused:false,
      startDate:'2025-01-01',customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    });
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
    localStorage.clear();
    const currentHabit = quotaHabit('quota-backup-current','Current routine');
    api.setState({...api.getState(),habits:[currentHabit],userName:'Current profile',activityMigrationVersion:1});
    api.saveMeta();
    localStorage.setItem('ht:d:quota-backup-current:2025-01','5');
    localStorage.setItem('ht:n:quota-backup-current:2025-01-03','A note that must be included in the safety copy');
    const timestamp = '2025-01-03T10:00:00.000Z';
    api.activityStore.set({
      habitId:currentHabit.id,date:'2025-01-03',schemaVersion:1,status:'completed',source:'app',
      value:null,durationSeconds:null,completedAt:timestamp,createdAt:timestamp,updatedAt:timestamp,reason:null
    });
    const priorLatest = JSON.stringify({meta:{...api.getState(),userName:'Prior latest'},data:{},notes:{},activities:{}});
    const priorPrevious = JSON.stringify({meta:{...api.getState(),userName:'Prior previous'},data:{},notes:{},activities:{}});
    localStorage.setItem(c.AUTOBACKUP_1,priorLatest);
    localStorage.setItem(c.AUTOBACKUP_2,priorPrevious);
    localStorage.setItem(c.AUTOBACKUP_TIME,'1234');
    const expectedSnapshot = await api.collectExportSnapshot();
    // exportedAt is intentionally generated for every snapshot; normalise it
    // for deterministic payload comparison while retaining its byte length.
    delete expectedSnapshot.exportedAt;
    const expectedLatest = JSON.stringify(expectedSnapshot);
    let usedBytes = 0;
    for (let index = 0; index < localStorage.length; index++){
      const key = localStorage.key(index);
      usedBytes += (key.length + (localStorage.getItem(key) || '').length) * 2;
    }
    return {
      originalState,originalStorage,priorLatest,priorPrevious,expectedLatest,usedBytes,
      replacementGrowthBytes:(expectedLatest.length-priorLatest.length)*2
    };
  });
  assert.ok(fixture.replacementGrowthBytes > 40,
    'fixture must require more storage than the reserved space for the failure marker');

  try {
    const quota = await installLocalStorageQuota(fixture.usedBytes + 40);
    assert.ok(quota.usedBytes <= quota.limitBytes);
    assert.equal(await call('autoBackup'),false,
      'a real storage-wide byte limit must reject the latest-snapshot replacement');

    const failed = await page.evaluate(c => ({
      latest:localStorage.getItem(c.AUTOBACKUP_1),
      previous:localStorage.getItem(c.AUTOBACKUP_2),
      timestamp:localStorage.getItem(c.AUTOBACKUP_TIME),
      failureFlag:localStorage.getItem(c.BACKUP_FAILED_FLAG),
      usedBytes:window.__htStorageQuotaControl.usedBytes()
    }),api.constants);
    assert.equal(failed.latest,fixture.priorLatest,'latest snapshot must remain unchanged when the replacement fails');
    assert.equal(failed.previous,fixture.priorPrevious,'previous snapshot must remain unchanged when the replacement fails');
    assert.equal(failed.timestamp,'1234','failed latest writes must not advance the backup timestamp');
    assert.equal(failed.failureFlag,'1','the remaining quota should allow the failure marker to be recorded');
    assert.ok(failed.usedBytes <= fixture.usedBytes + 40,'the failure marker must respect the storage-wide quota');

    await setLocalStorageQuota(failed.usedBytes + 20000);
    assert.equal(await call('autoBackup'),true,'the same backup should succeed once storage headroom is restored');
    const recovered = await page.evaluate(c => {
      const api = window.__HT_TEST_API__;
      const latestRaw = localStorage.getItem(c.AUTOBACKUP_1);
      const previousRaw = localStorage.getItem(c.AUTOBACKUP_2);
      const latest = latestRaw && JSON.parse(latestRaw);
      return {
        latestRaw,previousRaw,
        latestValid:api.inspectAutoBackupSlot(c.AUTOBACKUP_1,'Latest snapshot').valid,
        previousValid:api.inspectAutoBackupSlot(c.AUTOBACKUP_2,'Previous snapshot').valid,
        savedMask:latest?.data?.['ht:d:quota-backup-current:2025-01'],
        savedNote:latest?.notes?.['ht:n:quota-backup-current:2025-01-03'],
        savedActivity:latest?.activities?.['ht:a:quota-backup-current:2025-01'] || null,
        timestamp:Number(localStorage.getItem(c.AUTOBACKUP_TIME)),
        failureFlag:localStorage.getItem(c.BACKUP_FAILED_FLAG)
      };
    },api.constants);
    const recoveredSnapshot = JSON.parse(recovered.latestRaw);
    delete recoveredSnapshot.exportedAt;
    assert.equal(JSON.stringify(recoveredSnapshot),fixture.expectedLatest,
      'recovered latest snapshot should contain the complete current export payload and preferences');
    assert.equal(recovered.previousRaw,fixture.priorLatest,'rotation should move the former latest snapshot to the previous slot');
    assert.equal(recovered.latestValid,true);
    assert.equal(recovered.previousValid,true);
    assert.equal(recovered.savedMask,'5');
    assert.equal(recovered.savedNote,'A note that must be included in the safety copy');
    assert.ok(recovered.savedActivity,'the activity bucket must be included in the safety copy');
    assert.ok(recovered.timestamp > 1234,'successful recovery should refresh the backup timestamp');
    assert.equal(recovered.failureFlag,null,'successful backup recovery should clear the failure marker');
  } finally {
    await restoreQuotaTestFixture(fixture);
  }
});

test('quota pressure during previous-slot rotation preserves the new latest and older verified backup', async () => {
  const fixture = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    const quotaHabit = (id,name) => ({
      id,name,type:'daily',color:'#B7CDE3',icon:'📚',order:0,archived:false,paused:false,
      startDate:'2025-01-01',customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    });
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
    localStorage.clear();
    const currentHabit = quotaHabit('quota-rotation-current','Current routine');
    api.setState({...api.getState(),habits:[currentHabit],userName:'Current profile',activityMigrationVersion:1});
    api.saveMeta();
    localStorage.setItem('ht:d:quota-rotation-current:2025-01','3');
    localStorage.setItem('ht:n:quota-rotation-current:2025-01-02','Current note');
    const previousRaw = JSON.stringify({meta:{...api.getState(),userName:'Older verified'},data:{},notes:{},activities:{}});
    const latestRaw = JSON.stringify({
      meta:{...api.getState(),userName:'Large prior latest'},
      data:{},
      notes:{'ht:n:quota-rotation-current:2024-01-01':'L'.repeat(2400)},
      activities:{}
    });
    localStorage.setItem(c.AUTOBACKUP_1,latestRaw);
    localStorage.setItem(c.AUTOBACKUP_2,previousRaw);
    localStorage.setItem(c.AUTOBACKUP_TIME,'1234');
    const currentSnapshot = await api.collectExportSnapshot();
    delete currentSnapshot.exportedAt;
    const currentRaw = JSON.stringify(currentSnapshot);
    let usedBytes = 0;
    for (let index = 0; index < localStorage.length; index++){
      const key = localStorage.key(index);
      usedBytes += (key.length + (localStorage.getItem(key) || '').length) * 2;
    }
    const limitBytes = usedBytes + 100;
    const firstWriteBytes = usedBytes - (c.AUTOBACKUP_1.length + latestRaw.length) * 2 +
      (c.AUTOBACKUP_1.length + currentRaw.length) * 2;
    const rotatedBytes = firstWriteBytes - (c.AUTOBACKUP_2.length + previousRaw.length) * 2 +
      (c.AUTOBACKUP_2.length + latestRaw.length) * 2;
    return {
      originalState,originalStorage,latestRaw,previousRaw,currentRaw,usedBytes,limitBytes,firstWriteBytes,rotatedBytes
    };
  });
  assert.ok(fixture.firstWriteBytes <= fixture.limitBytes,
    'the latest-slot replacement must fit within the simulated quota');
  assert.ok(fixture.rotatedBytes > fixture.limitBytes,
    'moving the larger old latest snapshot into the smaller previous slot must exceed quota');

  try {
    await installLocalStorageQuota(fixture.limitBytes);
    assert.equal(await call('autoBackup'),true,
      'saving the latest current-state snapshot should succeed even if previous-slot rotation cannot fit');
    const afterPressure = await page.evaluate(c => ({
      latest:localStorage.getItem(c.AUTOBACKUP_1),
      previous:localStorage.getItem(c.AUTOBACKUP_2),
      timestamp:Number(localStorage.getItem(c.AUTOBACKUP_TIME)),
      failureFlag:localStorage.getItem(c.BACKUP_FAILED_FLAG),
      latestValid:window.__HT_TEST_API__.inspectAutoBackupSlot(c.AUTOBACKUP_1,'Latest snapshot').valid,
      previousValid:window.__HT_TEST_API__.inspectAutoBackupSlot(c.AUTOBACKUP_2,'Previous snapshot').valid
    }),api.constants);
    const pressureSnapshot=JSON.parse(afterPressure.latest);
    delete pressureSnapshot.exportedAt;
    assert.equal(JSON.stringify(pressureSnapshot),fixture.currentRaw,
      'the newly saved latest snapshot must include the complete current export payload and preferences');
    assert.equal(afterPressure.previous,fixture.previousRaw,
      'a failed best-effort rotation must not overwrite the older verified snapshot');
    assert.ok(afterPressure.timestamp > 1234);
    assert.equal(afterPressure.failureFlag,'1',
      'a failed previous-slot rotation must be marked degraded even when latest committed');
    assert.equal(afterPressure.latestValid,true);
    assert.equal(afterPressure.previousValid,true);

    await setLocalStorageQuota(fixture.limitBytes + 10000);
    assert.equal(await call('autoBackup'),true,'rotation should recover after additional storage becomes available');
    const afterRecovery = await page.evaluate(c => ({
      latest:localStorage.getItem(c.AUTOBACKUP_1),
      previous:localStorage.getItem(c.AUTOBACKUP_2),
      latestValid:window.__HT_TEST_API__.inspectAutoBackupSlot(c.AUTOBACKUP_1,'Latest snapshot').valid,
      previousValid:window.__HT_TEST_API__.inspectAutoBackupSlot(c.AUTOBACKUP_2,'Previous snapshot').valid
    }),api.constants);
    const recoveredLatest=JSON.parse(afterRecovery.latest);
    const recoveredPrevious=JSON.parse(afterRecovery.previous);
    delete recoveredLatest.exportedAt;
    delete recoveredPrevious.exportedAt;
    assert.equal(JSON.stringify(recoveredLatest),fixture.currentRaw);
    assert.equal(JSON.stringify(recoveredPrevious),fixture.currentRaw,
      'the next rotation should complete without losing the latest safety point');
    assert.equal(afterRecovery.latestValid,true);
    assert.equal(afterRecovery.previousValid,true);
  } finally {
    await restoreQuotaTestFixture(fixture);
  }
});

test('verified restore can be retried successfully after quota pressure is released', async () => {
  const fixture = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    const quotaHabit = (id,name) => ({
      id,name,type:'daily',color:'#B7CDE3',icon:'📚',order:0,archived:false,paused:false,
      startDate:'2025-01-01',customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    });
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
    localStorage.clear();
    const currentHabit = quotaHabit('quota-restore-current','Current routine');
    api.setState({...api.getState(),habits:[currentHabit],userName:'Current profile',activityMigrationVersion:1});
    api.saveMeta();
    localStorage.setItem('ht:d:quota-restore-current:2025-01','3');
    localStorage.setItem('ht:n:quota-restore-current:2025-01-01','Current note: ' + 'C'.repeat(800));
    const currentTimestamp = '2025-01-01T08:00:00.000Z';
    api.activityStore.set({
      habitId:currentHabit.id,date:'2025-01-01',schemaVersion:1,status:'completed',source:'app',
      value:null,durationSeconds:null,completedAt:currentTimestamp,createdAt:currentTimestamp,
      updatedAt:currentTimestamp,reason:null
    });
    const restoredHabit = quotaHabit('quota-restore-target','Restored routine');
    const restoredTimestamp = '2025-05-02T08:00:00.000Z';
    const activityBucket = JSON.stringify({schemaVersion:1,days:{'2':{
      schemaVersion:1,status:'completed',source:'import',value:null,durationSeconds:null,
      completedAt:restoredTimestamp,createdAt:restoredTimestamp,updatedAt:restoredTimestamp,reason:null
    }}});
    const targetRaw = JSON.stringify({
      meta:{...api.getState(),habits:[restoredHabit],userName:'Recovered profile',activityMigrationVersion:1},
      data:{'ht:d:quota-restore-target:2025-05':'1'},
      notes:{'ht:n:quota-restore-target:2025-05-02':'Recovered note'},
      activities:{'ht:a:quota-restore-target:2025-05':activityBucket}
    });
    const previousRaw = JSON.stringify({meta:{...api.getState(),userName:'Older restore point'},data:{},notes:{},activities:{}});
    localStorage.setItem(c.AUTOBACKUP_1,targetRaw);
    localStorage.setItem(c.AUTOBACKUP_2,previousRaw);
    localStorage.setItem(c.AUTOBACKUP_TIME,'1234');
    let usedBytes = 0;
    for (let index = 0; index < localStorage.length; index++){
      const key = localStorage.key(index);
      usedBytes += (key.length + (localStorage.getItem(key) || '').length) * 2;
    }
    const currentRaw = JSON.stringify({
      meta:api.getState(),
      data:{'ht:d:quota-restore-current:2025-01':'3'},
      notes:{'ht:n:quota-restore-current:2025-01-01':'Current note: ' + 'C'.repeat(800)},
      activities:{'ht:a:quota-restore-current:2025-01':JSON.stringify({schemaVersion:1,days:{'1':{
        schemaVersion:1,status:'completed',source:'app',value:null,durationSeconds:null,
        completedAt:currentTimestamp,createdAt:currentTimestamp,updatedAt:currentTimestamp,reason:null
      }}})}
    });
    return {
      originalState,originalStorage,targetRaw,previousRaw,currentRaw,usedBytes,
      replacementGrowthBytes:(currentRaw.length-targetRaw.length)*2
    };
  });
  assert.ok(fixture.replacementGrowthBytes > 40,
    'the current data should exceed the target snapshot enough to trigger the simulated quota failure');

  try {
    await installLocalStorageQuota(fixture.usedBytes + 40);
    await page.evaluate(async () => {
      const api = window.__HT_TEST_API__;
      await api.restoreAutoBackup();
      window.__pendingQuotaRestore = api.restoreAutoBackupSlot(
        api.constants.AUTOBACKUP_1,'Latest snapshot'
      );
    });
    const firstConfirm = page.getByRole('dialog',{name:'Restore snapshot?'});
    await firstConfirm.waitFor();
    await firstConfirm.getByRole('button',{name:'Restore',exact:true}).click();
    const cancelled = page.getByRole('alertdialog',{name:'Restore cancelled'});
    await cancelled.waitFor();
    const firstState = await page.evaluate(c => ({
      userName:window.__HT_TEST_API__.getState().userName,
      habitIds:window.__HT_TEST_API__.getState().habits.map(h => h.id),
      completion:localStorage.getItem('ht:d:quota-restore-current:2025-01'),
      note:localStorage.getItem('ht:n:quota-restore-current:2025-01-01'),
      latest:localStorage.getItem(c.AUTOBACKUP_1),
      previous:localStorage.getItem(c.AUTOBACKUP_2),
      failureFlag:localStorage.getItem(c.BACKUP_FAILED_FLAG),
      backupCenterVisible:!document.getElementById('modal').classList.contains('hidden')
    }),api.constants);
    assert.match(await cancelled.locator('.system-dialog-message').innerText(),/safety backup could not be created.*Restore was cancelled/i);
    assert.equal(firstState.userName,'Current profile');
    assert.deepEqual(firstState.habitIds,['quota-restore-current']);
    assert.equal(firstState.completion,'3');
    assert.equal(firstState.note,'Current note: ' + 'C'.repeat(800));
    assert.equal(firstState.latest,fixture.targetRaw);
    assert.equal(firstState.previous,fixture.previousRaw);
    assert.equal(firstState.failureFlag,'1');
    assert.equal(firstState.backupCenterVisible,true);

    await cancelled.getByRole('button',{name:'OK'}).click();
    await setLocalStorageQuota(fixture.usedBytes + 30000);
    await page.evaluate(() => {
      window.__pendingQuotaRestoreAfterRecovery = window.__HT_TEST_API__.restoreAutoBackupSlot(
        window.__HT_TEST_API__.constants.AUTOBACKUP_1,'Latest snapshot'
      );
    });
    const retryConfirm = page.getByRole('dialog',{name:'Restore snapshot?'});
    await retryConfirm.waitFor();
    await retryConfirm.getByRole('button',{name:'Restore',exact:true}).click();
    const restored = await page.evaluate(() => window.__pendingQuotaRestoreAfterRecovery);
    assert.equal(restored,true,'restore should succeed after the browser storage quota is raised');
    const after = await page.evaluate(c => {
      const api = window.__HT_TEST_API__;
      const latest = api.inspectAutoBackupSlot(c.AUTOBACKUP_1,'Latest snapshot');
      const previous = api.inspectAutoBackupSlot(c.AUTOBACKUP_2,'Previous snapshot');
      const activity = api.activityStore.get('quota-restore-target','2025-05-02');
      return {
        userName:api.getState().userName,
        habitIds:api.getState().habits.map(h => h.id),
        completion:localStorage.getItem('ht:d:quota-restore-target:2025-05'),
        note:localStorage.getItem('ht:n:quota-restore-target:2025-05-02'),
        activity:activity && {status:activity.status,source:activity.source},
        oldCompletion:localStorage.getItem('ht:d:quota-restore-current:2025-01'),
        latestValid:latest.valid,previousValid:previous.valid,
        latestUserName:latest.clean?.meta.userName,
        previousUserName:previous.clean?.meta.userName,
        latestCompletion:latest.clean?.data?.['ht:d:quota-restore-current:2025-01']
      };
    },api.constants);
    assert.equal(after.userName,'Recovered profile');
    assert.deepEqual(after.habitIds,['quota-restore-target']);
    assert.equal(after.completion,'1');
    assert.equal(after.note,'Recovered note');
    assert.deepEqual(after.activity,{status:'completed',source:'import'});
    assert.equal(after.oldCompletion,null,'the replaced current data should no longer be active');
    assert.equal(after.latestValid,true);
    assert.equal(after.previousValid,true);
    assert.equal(after.latestUserName,'Current profile','the pre-restore state must remain recoverable as the fresh safety backup');
    assert.equal(after.previousUserName,'Recovered profile','the source snapshot should remain available in the previous slot');
    assert.equal(after.latestCompletion,'3','the safety backup must retain the current completion history');
  } finally {
    await restoreQuotaTestFixture(fixture);
  }
});

test('automatic and JSON export backups retain validated activity buckets', async () => {
  const constants = await page.evaluate(() => window.__HT_TEST_API__.constants);
  await page.evaluate(() => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    const state = api.getState();
    state.habits = [{id:'backup-activity',name:'Backup',type:'daily',startDate:'2025-03-01',category:'Personal',color:'#34C759',icon:'',order:0,archived:false,paused:false,customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'}];
    state.activityMigrationVersion = 1;
    api.setState(state);
    const timestamp = new Date().toISOString();
    api.activityStore.set({
      habitId:'backup-activity',date:'2025-03-04',schemaVersion:1,status:'completed',source:'app',
      value:null,durationSeconds:null,completedAt:timestamp,createdAt:timestamp,updatedAt:timestamp,reason:null
    });
  }, constants);
  assert.equal(await call('autoBackup'), true);
  const snapshot = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), constants.AUTOBACKUP_1);
  assert.equal(Object.keys(snapshot.activities).length, 1);
  const inspected = await call('inspectAutoBackupSlot', constants.AUTOBACKUP_1, 'Latest snapshot');
  assert.equal(inspected.valid, true);
  assert.equal(inspected.activityMonths, 1);
  const exported = await call('collectExportSnapshot');
  assert.equal(Object.keys(exported.activities).length, 1);
});
test('backup inspection validates both snapshots and reports a safe preview', async () => {
  const constants = await page.evaluate(() => window.__HT_TEST_API__.constants);
  const valid = {
    meta:{
      habits:[habit(),habit({id:'archived-habit',archived:true})],
      todos:[{
        id:'backup-todo',title:'Pay phone bill',dueDate:'2025-01-03',anchorDate:'2025-01-03',
        recurrence:'monthly',status:'active',completedCount:0,lastCompletedDate:null,lastCompletedDueDate:null
      }],
      theme:'system',weekStart:1
    },
    data:{'ht:d:test-habit:2025-01':'3'},
    notes:{'ht:n:test-habit:2025-01-01':'Read for 20 minutes'}
  };
  await page.evaluate(({key,raw,previous}) => {
    localStorage.setItem(key, raw);
    localStorage.setItem(previous, '{bad json');
    localStorage.setItem('ht:autobackup_time', String(new Date('2025-01-03T00:00:00Z').getTime()));
  }, {key:constants.AUTOBACKUP_1,raw:JSON.stringify(valid),previous:constants.AUTOBACKUP_2});
  const latest = await call('inspectAutoBackupSlot', constants.AUTOBACKUP_1, 'Latest snapshot');
  const previous = await call('inspectAutoBackupSlot', constants.AUTOBACKUP_2, 'Previous snapshot');
  assert.equal(latest.valid, true);
  assert.equal(latest.habitCount, 2);
  assert.equal(latest.activeHabits, 1);
  assert.equal(latest.archivedHabits, 1);
  assert.equal(latest.todoCount, 1);
  assert.equal(latest.completionMonths, 1);
  assert.equal(latest.noteCount, 1);
  assert.equal(previous.available, true);
  assert.equal(previous.valid, false);

  const oversized = {
    ...valid,
    notes:Object.fromEntries(Array.from({length:1001}, (_,i) => [
      'ht:n:test-habit:2025-01-' + String(i + 1).padStart(2, '0'),
      'note'
    ]))
  };
  await page.evaluate(({key,raw}) => localStorage.setItem(key, raw), {
    key:constants.AUTOBACKUP_1,raw:JSON.stringify(oversized)
  });
  const truncated = await call('inspectAutoBackupSlot', constants.AUTOBACKUP_1, 'Latest snapshot');
  assert.equal(truncated.valid, false,
    'A snapshot that would lose records during sanitization must not be presented as restorable');
});

test('Backup Center guides users to the previous verified snapshot when latest is corrupt', async () => {
  const previousSnapshot = {
    meta:{habits:[habit({id:'previous-recovery'})],theme:'system',weekStart:1},
    data:{'ht:d:previous-recovery:2025-01':'3'},
    notes:{},
    activities:{}
  };
  const result = await page.evaluate(async validSnapshot => {
    const api = window.__HT_TEST_API__;
    const constants = api.constants;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalStorage = Object.fromEntries(
      Object.keys(localStorage).map(key => [key,localStorage.getItem(key)])
    );
    try {
      localStorage.clear();
      localStorage.setItem(constants.AUTOBACKUP_1, '{damaged json');
      localStorage.setItem(constants.AUTOBACKUP_2, JSON.stringify(validSnapshot));
      await api.restoreAutoBackup();
      const cards = [...document.querySelectorAll('#modal-content .backup-snapshot-card')];
      const latest = cards.find(card => card.querySelector('.backup-snapshot-title')?.textContent === 'Latest snapshot');
      const previous = cards.find(card => card.querySelector('.backup-snapshot-title')?.textContent === 'Previous snapshot');
      return {
        notice:document.querySelector('#modal-content .backup-recovery-notice')?.textContent.trim() || null,
        noticeRole:document.querySelector('#modal-content .backup-recovery-notice')?.getAttribute('role') || null,
        latestState:latest?.querySelector('.backup-snapshot-state')?.textContent.trim() || null,
        latestRestoreButtons:latest?.querySelectorAll('.backup-restore-btn').length ?? -1,
        previousState:previous?.querySelector('.backup-snapshot-state')?.textContent.trim() || null,
        previousRestoreButton:previous?.querySelector('.backup-restore-btn')?.textContent.trim() || null
      };
    } finally {
      const done = [...document.querySelectorAll('#modal-content button')]
        .find(button => button.textContent.trim() === 'Done');
      if (done) done.click();
      localStorage.clear();
      for (const [key,value] of Object.entries(originalStorage)) localStorage.setItem(key,value);
      api.setState(originalState);
      api.resetMonthCache();
    }
  }, previousSnapshot);
  assert.equal(result.latestState,'Needs attention');
  assert.equal(result.latestRestoreButtons,0,'a corrupt latest snapshot must not be offered for restore');
  assert.equal(result.previousState,'Verified','the previous snapshot should remain available as a recovery point');
  assert.equal(result.previousRestoreButton,'Restore previous snapshot');
  assert.equal(result.noticeRole,'status','the recovery guidance should be announced as a status update');
  assert.match(result.notice || '',/latest snapshot could not be verified/i,
    'Backup Center should explain why the previous verified snapshot is the recovery option');
});

test('backup health reports local habit, history, notes, snapshots and approximate size', async () => {
  const constants = await page.evaluate(() => window.__HT_TEST_API__.constants);
  await page.evaluate(c => {
    localStorage.clear();
    localStorage.setItem(c.META_KEY, JSON.stringify({
      habits:[{id:'active',name:'Read',archived:false},{id:'archived',name:'Old',archived:true}]
    }));
    localStorage.setItem('ht:d:active:2025-01','1');
    localStorage.setItem('ht:d:active:2025-02','3');
    localStorage.setItem('ht:n:active:2025-02-01','note');
  }, constants);
  await call('setState', {
    version:8,habits:[habit({id:'active'}),habit({id:'archived',archived:true})],
    userName:'',theme:'system',weekStart:1,lastBackupAt:null,accentColor:'',
    graceEnabled:false,graceUsed:{},themePreset:'default',customTheme:null
  });
  const health = await call('getBackupHealth');
  assert.equal(health.activeHabits, 1);
  assert.equal(health.archivedHabits, 1);
  assert.equal(health.completionMonths, 2);
  assert.equal(health.noteCount, 1);
  assert.ok(health.appStorageBytes > 0);
  assert.equal(health.validSnapshots, 0);
});


test('weekly review calculates week-to-date targets, completion and active days', async () => {
  await page.evaluate(() => localStorage.clear());
  await call('resetMonthCache');
  const daily = habit({id:'daily-review',name:'Daily',type:'daily',startDate:'2025-01-06'});
  const weekdays = habit({id:'weekday-review',name:'Weekdays',type:'weekdays',startDate:'2025-01-08'});
  const weekly = habit({id:'weekly-review',name:'Weekly',type:'weekly',startDate:'2025-01-01'});
  await call('saveMonth', daily.id, 2025, 0, (1 << 5) | (1 << 7));
  await call('saveMonth', weekdays.id, 2025, 0, (1 << 7) | (1 << 8));
  await call('saveMonth', weekly.id, 2025, 0, (1 << 6) | (1 << 8));
  assert.equal(await call('loadMonth', daily.id, 2025, 0), (1 << 5) | (1 << 7));
  assert.equal(await call('countDoneInRange', daily, {__date:'2025-01-06T00:00:00'}, {__date:'2025-01-08T00:00:00'}), 2);

  const result = await call('computeWeekReview',
    [daily,weekdays,weekly],
    {__date:'2025-01-06T00:00:00'},
    {__date:'2025-01-08T00:00:00'});
  assert.equal(result.isCurrentWeek, true);
  assert.equal(result.totalExpected, 5);
  assert.equal(result.totalCompleted, 4);
  assert.equal(result.completionRate, 80);
  assert.equal(result.activeDays, 3);
  assert.deepEqual(result.habits.map(h => [h.name,h.expected,h.completed]), [
    ['Daily',3,2],['Weekdays',1,1],['Weekly',1,1]
  ]);

  const futureWeekly = habit({id:'future-weekly',name:'Future weekly',type:'weekly',startDate:'2025-01-10'});
  const futureResult = await call('computeWeekReview',
    [futureWeekly],
    {__date:'2025-01-06T00:00:00'},
    {__date:'2025-01-08T00:00:00'});
  assert.equal(futureResult.totalExpected, 0,
    'A weekly target must not appear before the habit start date');
});

test('weekly review handles completed weeks, paused habits and future start dates', async () => {
  await page.evaluate(() => localStorage.clear());
  await call('resetMonthCache');
  const daily = habit({id:'daily-review',name:'Daily',type:'daily',startDate:'2025-01-06'});
  const weekdays = habit({id:'weekday-review',name:'Weekdays',type:'weekdays',startDate:'2025-01-08'});
  const weekly = habit({id:'weekly-review',name:'Weekly',type:'weekly',startDate:'2025-01-01'});
  const paused = habit({id:'paused-review',name:'Paused',paused:true});
  await call('saveMonth', daily.id, 2025, 0, (1 << 5) | (1 << 7));
  await call('saveMonth', weekdays.id, 2025, 0, (1 << 7) | (1 << 8));
  await call('saveMonth', weekly.id, 2025, 0, (1 << 6) | (1 << 8));
  const result = await call('computeWeekReview',
    [daily,weekdays,weekly,paused],
    {__date:'2025-01-06T00:00:00'},
    {__date:'2025-01-13T00:00:00'});
  assert.equal(result.isCurrentWeek, false);
  assert.equal(result.totalExpected, 11);
  assert.equal(result.totalCompleted, 5);
  assert.equal(result.completionRate, 45);
  assert.equal(result.activeDays, 4);
  assert.equal(result.habits.find(h => h.name === 'Paused').expected, 0);
});


test('Today habit filters match names and categories case-insensitively', async () => {
  const habits = [
    habit({id:'filter-read',name:'Read 10 Pages',category:'Learning'}),
    habit({id:'filter-run',name:'Morning Run',category:'Fitness'}),
    habit({id:'filter-mind',name:'Meditation',category:'Mindfulness'})
  ];
  const byName = await call('filterTodayHabits', habits, 'READ', 'all');
  assert.deepEqual(byName.map(h => h.id), ['filter-read']);
  const byCategory = await call('filterTodayHabits', habits, 'mind', 'all');
  assert.deepEqual(byCategory.map(h => h.id), ['filter-mind']);
  const selectedCategory = await call('filterTodayHabits', habits, '', 'Fitness');
  assert.deepEqual(selectedCategory.map(h => h.id), ['filter-run']);
  const combined = await call('filterTodayHabits', habits, 'morning', 'Fitness');
  assert.deepEqual(combined.map(h => h.id), ['filter-run']);
  const noMatch = await call('filterTodayHabits', habits, 'does-not-exist', 'all');
  assert.deepEqual(noMatch, []);
  const all = await call('filterTodayHabits', habits, '', 'all');
  assert.equal(all.length, 3);
});


test('forgiving progress buffers one miss, credits partial activity, preserves legacy history and excludes rest days', async () => {
  await page.evaluate(h => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    api.resetMonthCache();
    api.setState({ ...api.getState(), weekStart:1, habits:[h] });
    api.saveMonth(h.id,2025,0,1);
    const timestamp = '2025-01-02T12:00:00.000Z';
    const record = (date,status,value,reason) => api.activityStore.set({
      habitId:h.id,date,schemaVersion:1,status,source:'app',value,
      durationSeconds:null,completedAt:status === 'completed' ? timestamp : null,
      createdAt:timestamp,updatedAt:timestamp,reason:reason || null
    });
    record('2025-01-02','completed',null);
    record('2025-01-03','partial',5);
    record('2025-01-04','skipped',null,'Rest day');
  }, habit({
    id:'forgiving-daily',startDate:'2025-01-01',trackingType:'quantitative',
    targetValue:10,unit:'pages'
  }));
  const h = habit({
    id:'forgiving-daily',startDate:'2025-01-01',trackingType:'quantitative',
    targetValue:10,unit:'pages'
  });
  const result = await call('computeForgivingWindow',[h],
    {__date:'2025-01-01T00:00:00'},{__date:'2025-01-05T00:00:00'});
  assert.equal(result.scheduled,5);
  assert.equal(result.excused,1);
  assert.equal(result.tolerated,1);
  assert.equal(result.eligible,3);
  assert.equal(result.earned,2.5);
  assert.equal(result.missed,0.5);
  assert.equal(result.restDays,1);
  assert.equal(result.completionRate,83);
});

test('forgiving progress evaluates weekly habits against weekly targets, not daily streaks', async () => {
  const h = habit({id:'forgiving-weekly',type:'weekly',startDate:'2025-01-01'});
  await page.evaluate(habitValue => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    api.resetMonthCache();
    api.setState({ ...api.getState(), weekStart:1, habits:[habitValue] });
    api.saveMonth(habitValue.id,2025,0,1 << 2);
  },h);
  const result = await call('computeForgivingWindow',[h],
    {__date:'2025-01-01T00:00:00'},{__date:'2025-01-07T00:00:00'});
  assert.equal(result.scheduled,1);
  assert.equal(result.eligible,1);
  assert.equal(result.earned,5/7,
    'earned credit must not exceed the first partial week prorated target');
  assert.equal(result.missed,2/7);
  assert.equal(result.completionRate,71);
});

test('recovery insight ignores planned rest days and reports return after a missed run', async () => {
  const h = habit({id:'forgiving-recovery',startDate:'2025-01-01'});
  await page.evaluate(habitValue => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    api.resetMonthCache();
    api.setState({ ...api.getState(), weekStart:1, habits:[habitValue] });
    const timestamp = '2025-01-04T12:00:00.000Z';
    api.activityStore.set({
      habitId:habitValue.id,date:'2025-01-03',schemaVersion:1,status:'skipped',
      source:'app',value:null,durationSeconds:null,completedAt:null,
      createdAt:timestamp,updatedAt:timestamp,reason:'Rest day'
    });
    api.activityStore.set({
      habitId:habitValue.id,date:'2025-01-04',schemaVersion:1,status:'completed',
      source:'app',value:null,durationSeconds:null,completedAt:timestamp,
      createdAt:timestamp,updatedAt:timestamp,reason:null
    });
  },h);
  const result = await call('computeForgivingRecovery',[h],
    {__date:'2025-01-01T00:00:00'},{__date:'2025-01-05T00:00:00'});
  assert.equal(result.lastRecovery.missedOpportunities,2);
  assert.equal(result.lastRecovery.daysBetween,3);
  assert.equal(result.lastRecovery.recoveredOn,'2025-01-04');
  assert.equal(result.currentMissRun,1);
});

test('partial timer and quantitative entries receive bounded proportional credit', async () => {
  const quantitative = await call('activityCreditForRecord',
    habit({trackingType:'quantitative',targetValue:20}),
    {status:'partial',value:5,durationSeconds:null});
  const timer = await call('activityCreditForRecord',
    habit({trackingType:'timer',targetValue:600}),
    {status:'partial',value:null,durationSeconds:900});
  const unknown = await call('activityCreditForRecord',
    habit({trackingType:'binary'}),
    {status:'partial',value:null,durationSeconds:null});
  assert.equal(quantitative,0.25);
  assert.equal(timer,1);
  assert.equal(unknown,0.5);
});


test('weekly recovery waits for a full week before counting a missed goal', async () => {
  const h = habit({id:'forgiving-weekly-recovery',type:'weekly',startDate:'2025-01-06'});
  await page.evaluate(habitValue => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    api.resetMonthCache();
    api.setState({ ...api.getState(), weekStart:1, habits:[habitValue] });
  },h);
  const inProgress = await call('computeForgivingRecovery',[h],
    {__date:'2025-01-13T00:00:00'},{__date:'2025-01-14T00:00:00'});
  assert.equal(inProgress.currentMissRun,0,
    'An unfinished current week must not be counted as a missed weekly goal');
  const elapsed = await call('computeForgivingRecovery',[h],
    {__date:'2025-01-06T00:00:00'},{__date:'2025-01-14T00:00:00'});
  assert.equal(elapsed.currentMissRun,1,
    'A fully elapsed week with no completed weekly target is a missed opportunity');
});


test('forgiving summary does not label the current day as missed before it ends', async () => {
  const h = habit({id:'forgiving-current-day',startDate:'2025-01-01'});
  await page.evaluate(habitValue => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    api.resetMonthCache();
    api.setState({ ...api.getState(), weekStart:1, habits:[habitValue] });
  },h);
  const summary = await call('computeForgivingSummary',[h],{__date:'2025-01-05T00:00:00'});
  assert.equal(summary.last7Days.scheduled,4,
    'The rolling window should include completed days through yesterday, not the unfinished current day');
  assert.equal(summary.recovery.currentMissRun,4);
});


test('lower-frequency weekend habits do not receive the daily missed-day buffer', async () => {
  const h = habit({id:'forgiving-weekend',type:'weekend',startDate:'2025-01-01'});
  await page.evaluate(habitValue => {
    localStorage.clear();
    const api = window.__HT_TEST_API__;
    api.resetMonthCache();
    api.setState({ ...api.getState(), weekStart:1, habits:[habitValue] });
  },h);
  const result = await call('computeForgivingWindow',[h],
    {__date:'2025-01-04T00:00:00'},{__date:'2025-01-05T00:00:00'});
  assert.equal(result.scheduled,2);
  assert.equal(result.tolerated,0);
  assert.equal(result.eligible,2);
});


test('Today carousel builds only populated time-slot pages and filters completed Anytime habits by completion slot', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const build = (fixtures, states = {}) => {
      const bySlot = { morning:[], afternoon:[], evening:[], anytime:[] };
      for (const fixture of fixtures) {
        bySlot[fixture.slot].push({
          id:fixture.id, name:fixture.name, timeOfDay:fixture.slot
        });
      }
      return api.buildTodayCarouselSlides(
        bySlot,
        habitValue => !(states[habitValue.id] && states[habitValue.id].completed),
        habitValue => states[habitValue.id]?.completedInSlot || null
      ).map(slide => ({
        key:slide.key,
        rows:slide.rows.map(item => ({
          name:item.habit.name,
          carryoverLabel:item.carryoverLabel || null
        }))
      }));
    };

    const morningEveningAnytime = [
      {id:'morning',name:'Morning routine',slot:'morning'},
      {id:'evening',name:'Evening routine',slot:'evening'},
      {id:'water',name:'Drink water',slot:'anytime'}
    ];
    const allAnytime = [
      {id:'water',name:'Drink water',slot:'anytime'},
      {id:'read',name:'Read a book',slot:'anytime'}
    ];
    const morningAndAnytime = [
      {id:'morning',name:'Morning routine',slot:'morning'},
      {id:'water',name:'Drink water',slot:'anytime'}
    ];
    const threeFixedSlots = [
      {id:'morning',name:'Morning routine',slot:'morning'},
      {id:'afternoon',name:'Afternoon routine',slot:'afternoon'},
      {id:'evening',name:'Evening routine',slot:'evening'},
      {id:'water',name:'Drink water',slot:'anytime'}
    ];
    const afternoonOnly = [
      {id:'afternoon',name:'Afternoon routine',slot:'afternoon'},
      {id:'water',name:'Drink water',slot:'anytime'}
    ];
    const morningAndAfternoon = [
      {id:'morning',name:'Morning routine',slot:'morning'},
      {id:'afternoon',name:'Afternoon routine',slot:'afternoon'},
      {id:'water',name:'Drink water',slot:'anytime'}
    ];

    return {
      morningEvening:build(morningEveningAnytime),
      anytimeOnly:build(allAnytime),
      morningAndAnytime:build(morningAndAnytime),
      afternoonOnly:build(afternoonOnly),
      morningAndAfternoon:build(morningAndAfternoon),
      empty:build([]),
      completedInMorning:build(morningEveningAnytime,{
        water:{completed:true,completedInSlot:'morning'}
      }),
      completedInAfternoon:build(threeFixedSlots,{
        water:{completed:true,completedInSlot:'afternoon'}
      }),
      completedAnytimeOnly:build(allAnytime,{
        water:{completed:true,completedInSlot:'anytime'}
      })
    };
  });

  assert.deepEqual(result.morningEvening.map(slide => slide.key),['morning','evening'],
    'A missing Afternoon slot must not create an empty carousel page');
  assert.deepEqual(result.morningEvening[1].rows,[
    {name:'Evening routine',carryoverLabel:null},
    {name:'Drink water',carryoverLabel:null}
  ],'The Evening page must not repeat a pending Morning habit');
  const morningOccurrences=result.morningEvening
    .flatMap(slide=>slide.rows)
    .filter(row=>row.name==='Morning routine').length;
  assert.equal(morningOccurrences,1,
    'A scheduled Morning habit must appear exactly once across the carousel');
  assert.deepEqual(result.anytimeOnly.map(slide => slide.key),['anytime'],
    'An Anytime-only schedule must use one page instead of three duplicates');
  assert.deepEqual(result.anytimeOnly[0].rows.map(row => row.name),['Drink water','Read a book']);
  assert.deepEqual(result.morningAndAnytime.map(slide => slide.key),['morning'],
    'Anytime habits should share the only populated fixed-time page');
  assert.deepEqual(result.afternoonOnly.map(slide => slide.key),['afternoon'],
    'An Afternoon-only schedule should create one Afternoon page');
  assert.deepEqual(result.morningAndAfternoon.map(slide => slide.key),['morning','afternoon'],
    'A missing Evening slot must not create an empty carousel page');
  assert.deepEqual(result.completedAnytimeOnly.map(slide => slide.key),['anytime'],
    'A completed Anytime-only schedule should still use its one page');
  assert.ok(result.completedAnytimeOnly[0].rows.some(row => row.name === 'Drink water'),
    'Completed Anytime habits remain visible on the single Anytime page');
  assert.deepEqual(result.empty,[],'No scheduled habits should not create empty carousel pages');

  const morningNames = result.completedInMorning[0].rows.map(row => row.name);
  const eveningNames = result.completedInMorning[1].rows.map(row => row.name);
  assert.ok(morningNames.includes('Drink water'),
    'An Anytime habit completed in Morning must remain visible on its completion page');
  assert.ok(!eveningNames.includes('Drink water'),
    'An Anytime habit completed in Morning must be hidden from later pages');

  const beforeCompletionNames = result.completedInAfternoon[0].rows.map(row => row.name);
  const completionNames = result.completedInAfternoon[1].rows.map(row => row.name);
  const afterCompletionNames = result.completedInAfternoon[2].rows.map(row => row.name);
  assert.ok(beforeCompletionNames.includes('Drink water'),
    'An Anytime habit completed in Afternoon remains visible in earlier views');
  assert.ok(completionNames.includes('Drink water'),
    'An Anytime habit remains visible in its completion slot');
  assert.ok(!afterCompletionNames.includes('Drink water'),
    'An Anytime habit completed in Afternoon must be hidden from Evening');
});

test('activity records preserve a validated completion time slot', async () => {
  const result = await page.evaluate(async () => {
    const {HabitActivityStore} = await import('/src/stores/activity-store.mjs');
    const store = window.__HT_TEST_API__.activityStore;
    const record = {
      habitId:'carousel-slot-test',
      date:'2026-12-17',
      schemaVersion:HabitActivityStore.SCHEMA_VERSION,
      status:'completed',
      source:'app',
      value:null,
      durationSeconds:null,
      completedAt:'2026-12-17T08:00:00.000Z',
      createdAt:'2026-12-17T08:00:00.000Z',
      updatedAt:'2026-12-17T08:00:00.000Z',
      reason:null,
      completedInSlot:'morning'
    };
    store.set(record);
    const stored = store.get(record.habitId,record.date);
    let invalidRejected = false;
    try {
      store.set({...record,completedInSlot:'overnight'});
    } catch (error) {
      invalidRejected = error instanceof TypeError;
    }
    store.remove(record.habitId,record.date);
    return {
      completedInSlot:stored && stored.completedInSlot,
      invalidRejected,
      removed:store.get(record.habitId,record.date) === null
    };
  });

  assert.equal(result.completedInSlot,'morning');
  assert.equal(result.invalidRejected,true,'Unknown completion slots must be rejected');
  assert.equal(result.removed,true,'The test record should be cleaned up');
});


test('theme-color follows the resolved appearance and selected theme preset surfaces', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const root = document.documentElement;
    const tags = [...document.querySelectorAll('meta[name="theme-color"]')];
    api.applyTheme('dark');
    const defaultDark = tags.find(tag => !tag.media)?.content;
    api.applyTheme('light');
    api.applyThemePreset('nord');
    const lightExpected = getComputedStyle(root).getPropertyValue('--bg').trim();
    const lightActual = tags.find(tag => !tag.media)?.content;
    api.applyTheme('dark');
    const darkExpected = getComputedStyle(root).getPropertyValue('--bg').trim();
    const darkActual = tags.find(tag => !tag.media)?.content;
    api.applyThemePreset('default');
    api.applyTheme('system');
    return { defaultDark, lightExpected, lightActual, darkExpected, darkActual };
  });
  assert.equal(result.defaultDark.toLowerCase(),'#000000');
  assert.equal(result.lightActual.toLowerCase(),result.lightExpected.toLowerCase());
  assert.equal(result.darkActual.toLowerCase(),result.darkExpected.toLowerCase());
});

test('bottom sheet tracks visualViewport and scrolls focused controls into view', async () => {
  await page.locator('#view').getByRole('button',{name:'Add habit'}).click();
  const viewport = await page.evaluate(() => ({
    height:window.visualViewport && window.visualViewport.height,
    offsetTop:window.visualViewport && window.visualViewport.offsetTop,
    styleHeight:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vv-height')),
    styleOffset:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vv-offset-top'))
  }));
  assert.ok(viewport.height > 0,'visualViewport should be available in supported browsers');
  assert.ok(Math.abs(viewport.styleHeight - viewport.height) < 1,
    'open bottom sheet should use the current visual viewport height');
  assert.ok(Math.abs(viewport.styleOffset - viewport.offsetTop) < 1,
    'open bottom sheet should use the current visual viewport top offset');

  await page.evaluate(() => {
    const input = document.getElementById('habit-form-name');
    input.scrollIntoView = () => { window.__modalFocusScrolled = true; };
    input.blur();
    input.focus();
  });
  await page.waitForFunction(() => window.__modalFocusScrolled === true);
  await page.keyboard.press('Escape');
  const cleared = await page.evaluate(() => ({
    height:document.documentElement.style.getPropertyValue('--vv-height'),
    offset:document.documentElement.style.getPropertyValue('--vv-offset-top')
  }));
  assert.equal(cleared.height,'','closing the sheet should remove its viewport height override');
  assert.equal(cleared.offset,'','closing the sheet should remove its viewport offset override');
});



test('backup recovery restores a verified previous snapshot when latest is corrupted', async () => {
  const setup = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    window.__restoreIntegrityOriginal = {
      state:JSON.parse(JSON.stringify(api.getState())),
      storage:Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]))
    };
    const current = {...api.getState(),habits:[{
      id:'current-habit',name:'Current habit',type:'daily',color:'#B7CDE3',icon:'',
      order:0,archived:false,paused:false,startDate:'2025-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    }]};
    const previous = {...api.getState(),habits:[{
      id:'recovered-habit',name:'Recovered habit',type:'daily',color:'#B9D0B0',icon:'',
      order:0,archived:false,paused:false,startDate:'2025-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    }]};
    localStorage.clear();
    api.setState(current);
    api.saveMeta();
    localStorage.setItem(c.AUTOBACKUP_1,'{"meta":broken');
    localStorage.setItem(c.AUTOBACKUP_2,JSON.stringify({meta:previous,data:{},notes:{},activities:{}}));
    return {latest:c.AUTOBACKUP_1,previous:c.AUTOBACKUP_2};
  });
  try {
    const before = await call('getBackupHealth');
    assert.equal(before.snapshots[0].valid,false,'the corrupted latest snapshot must be rejected');
    assert.equal(before.snapshots[1].valid,true,'the previous snapshot must remain independently verifiable');
    const restorePromise = call('restoreAutoBackupSlot',setup.previous,'Previous snapshot');
    await page.locator('#system-dialog').waitFor({state:'visible'});
    await page.locator('#system-dialog').getByRole('button',{name:'Restore'}).click();
    assert.equal(await restorePromise,true,'a verified previous snapshot should be recoverable');
    const after = await page.evaluate(() => ({
      habit:window.__HT_TEST_API__.getState().habits[0],
      health:window.__HT_TEST_API__.getBackupHealth()
    }));
    assert.equal(after.habit.id,'recovered-habit');
    assert.equal(after.habit.name,'Recovered habit');
    assert.equal(after.health.snapshots[0].valid,true,
      'the pre-restore safety snapshot should become the new latest snapshot');
  } finally {
    await page.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const original = window.__restoreIntegrityOriginal;
      localStorage.clear();
      for (const [key,value] of Object.entries(original.storage)) localStorage.setItem(key,value);
      api.setState(original.state);
      api.resetMonthCache();
      delete window.__restoreIntegrityOriginal;
    });
  }
});

test('restore is cancelled without changing current data when its safety snapshot cannot be written', async () => {
  const constants = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const c = api.constants;
    window.__restoreIntegrityOriginal = {
      state:JSON.parse(JSON.stringify(api.getState())),
      storage:Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)])),
      setItem:Storage.prototype.setItem
    };
    const current = {...api.getState(),habits:[{
      id:'protected-habit',name:'Do not overwrite',type:'daily',color:'#B7CDE3',icon:'',
      order:0,archived:false,paused:false,startDate:'2025-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    }]};
    const incoming = {...api.getState(),habits:[{
      id:'incoming-habit',name:'Must not restore',type:'daily',color:'#B9D0B0',icon:'',
      order:0,archived:false,paused:false,startDate:'2025-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime'
    }]};
    localStorage.clear();
    api.setState(current);
    api.saveMeta();
    localStorage.setItem(c.AUTOBACKUP_1,JSON.stringify({meta:incoming,data:{},notes:{},activities:{}}));
    localStorage.setItem(c.AUTOBACKUP_2,'previous-snapshot');
    window.__restoreIntegrityBefore = {
      state:JSON.parse(JSON.stringify(api.getState())),
      storage:Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]))
    };
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (key === c.AUTOBACKUP_1 || key === c.BACKUP_FAILED_FLAG) {
        throw new DOMException('Simulated quota exhaustion','QuotaExceededError');
      }
      return originalSetItem.call(this,key,value);
    };
    return {latest:c.AUTOBACKUP_1};
  });
  try {
    const restorePromise = call('restoreAutoBackupSlot',constants.latest,'Latest snapshot');
    await page.locator('#system-dialog').waitFor({state:'visible'});
    await page.locator('#system-dialog').getByRole('button',{name:'Restore'}).click();
    await page.locator('#system-dialog').waitFor({state:'visible'});
    await page.locator('#system-dialog').getByRole('button',{name:'OK'}).click();
    assert.equal(await restorePromise,false,'restore must stop when its safety snapshot cannot be written');
    const after = await page.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const before = window.__restoreIntegrityBefore;
      const storage = Object.fromEntries(Object.keys(localStorage).map(key => [key,localStorage.getItem(key)]));
      return {
        stateUnchanged:JSON.stringify(api.getState()) === JSON.stringify(before.state),
        storageUnchanged:JSON.stringify(storage) === JSON.stringify(before.storage),
        habitId:api.getState().habits[0] && api.getState().habits[0].id
      };
    });
    assert.equal(after.stateUnchanged,true,'in-memory habits must remain unchanged');
    assert.equal(after.storageUnchanged,true,'current data and both backup slots must remain untouched');
    assert.equal(after.habitId,'protected-habit');
  } finally {
    await page.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const original = window.__restoreIntegrityOriginal;
      Storage.prototype.setItem = original.setItem;
      localStorage.clear();
      for (const [key,value] of Object.entries(original.storage)) original.setItem.call(localStorage,key,value);
      api.setState(original.state);
      api.resetMonthCache();
      delete window.__restoreIntegrityOriginal;
      delete window.__restoreIntegrityBefore;
    });
  }
});

test('backup inspector verifies restore completeness and reports storage health', async () => {
  const result = await page.evaluate(() => {
    const records = new Map();
    const validSnapshot = {
      meta:{habits:[{id:'active',name:'Active',archived:false},{id:'archived',name:'Archived',archived:true}]},
      data:{'ht:d:active:2025-01':'1'},
      notes:{'ht:n:active:2025-01-01':'note'},
      activities:{'ht:a:active:2025-01':'{}'},
      goalEvents:{'ht:g:active:2025-01':'[]'}
    };
    records.set('meta','{}');
    records.set('latest',JSON.stringify(validSnapshot));
    records.set('previous','{broken snapshot');
    records.set('time','1700000000123');
    records.set('ht:d:active:2025-01','1');
    records.set('ht:n:active:2025-01-01','note');
    records.set('ht:a:active:2025-01','{}');
    records.set('ht:g:active:2025-01','[]');
    const storage = {
      keys:() => Array.from(records.keys()),
      getItem:key => records.has(key) ? records.get(key) : null
    };
    const inspector = window.__HT_TEST_API__.createBackupInspector(
      storage,
      parsed => {
        if (!parsed || !parsed.meta || !Array.isArray(parsed.meta.habits)) return null;
        return {
          meta:{habits:parsed.meta.habits},
          data:parsed.data || {},
          notes:parsed.notes || {},
          activities:parsed.activities || {},
          goalEvents:parsed.goalEvents || {}
        };
      },
      {
        metaKey:'meta',
        latestKey:'latest',
        previousKey:'previous',
        timestampKey:'time',
        failedKey:'failed',
        dataPrefix:'ht:d:',
        notePrefix:'ht:n:',
        activityPrefix:'ht:a:',
        goalPrefix:'ht:g:'
      }
    );
    return {
      latest:inspector.inspectSlot('latest','Latest snapshot'),
      previous:inspector.inspectSlot('previous','Previous snapshot'),
      health:inspector.getHealth(validSnapshot.meta.habits),
      formattedSmall:inspector.formatSize(512),
      formattedLarge:inspector.formatSize(2048)
    };
  });
  assert.equal(result.latest.valid,true);
  assert.equal(result.latest.habitCount,2);
  assert.equal(result.latest.activeHabits,1);
  assert.equal(result.latest.archivedHabits,1);
  assert.equal(result.latest.completionMonths,1);
  assert.equal(result.latest.activityMonths,1);
  assert.equal(result.latest.goalEventMonths,1);
  assert.equal(result.latest.noteCount,1);
  assert.equal(result.previous.available,true);
  assert.equal(result.previous.valid,false,'a damaged backup must not be marked restorable');
  assert.equal(result.health.validSnapshots,1);
  assert.equal(result.health.latestBackupAt,1700000000123);
  assert.equal(result.health.activeHabits,1);
  assert.equal(result.health.archivedHabits,1);
  assert.equal(result.health.completionMonths,1);
  assert.equal(result.health.activityMonths,1);
  assert.equal(result.health.noteCount,1);
  assert.equal(result.formattedSmall,'512 B');
  assert.equal(result.formattedLarge,'2.0 KB');
});

test('backup store commits the latest snapshot before best-effort rotation and preserves it on quota failure', async () => {
  const result = await page.evaluate(async () => {
    const records = new Map([
      ['backup:latest','verified-latest-before'],
      ['backup:previous','verified-older']
    ]);
    const calls = [];
    const storage = {
      failKey:null,
      async flush(){ calls.push('flush'); },
      getItem(key){ return records.has(key) ? records.get(key) : null; },
      async applyBatch(batch){
        const staged = new Map(records);
        for (const key of (batch.removeKeys || [])) staged.delete(key);
        for (const entry of (batch.setEntries || [])){
          const [key,value] = entry;
          if (this.failKey === key) throw new DOMException('simulated storage quota','QuotaExceededError');
          staged.set(key,String(value));
        }
        records.clear();
        for (const [key,value] of staged) records.set(key,value);
        calls.push((batch.setEntries || []).map(entry => entry[0]).join(',') || 'remove');
      }
    };
    const backup = window.__HT_TEST_API__.createBackupStore(storage,{
      latestKey:'backup:latest',
      previousKey:'backup:previous',
      timestampKey:'backup:time',
      failedKey:'backup:failed'
    },{
      now:() => 1700000000123,
      logger:{warn(){}}
    });
    const first = await backup.writeSnapshot(async () => ({
      meta:{version:1},activities:{habitA:'activity-A'},goalEvents:{habitB:'event-B'}
    }));
    const firstState = {
      latest:JSON.parse(records.get('backup:latest')),
      previous:records.get('backup:previous'),
      timestamp:records.get('backup:time')
    };

    storage.failKey = 'backup:previous';
    const second = await backup.writeSnapshot({meta:{version:2}});
    const secondState = {
      latest:JSON.parse(records.get('backup:latest')),
      previous:records.get('backup:previous')
    };

    storage.failKey = 'backup:latest';
    const third = await backup.writeSnapshot({meta:{version:3}});
    const failedState = {
      latest:JSON.parse(records.get('backup:latest')),
      failedFlag:records.get('backup:failed'),
      lastSavedAt:backup.lastSavedAt()
    };
    return {first,firstState,second,secondState,third,failedState,calls};
  });
  assert.equal(result.first,true);
  assert.deepEqual(result.firstState.latest,{meta:{version:1},activities:{habitA:'activity-A'},goalEvents:{habitB:'event-B'}});
  assert.equal(result.firstState.previous,'verified-latest-before');
  assert.equal(result.firstState.timestamp,'1700000000123');
  assert.equal(result.second,true,'rotation quota pressure must not invalidate the latest snapshot');
  assert.deepEqual(result.secondState.latest,{meta:{version:2}});
  assert.equal(result.secondState.previous,'verified-latest-before',
    'a failed rotation must preserve the older verified snapshot');
  assert.equal(result.third,false,'failure to commit the latest snapshot must be reported');
  assert.deepEqual(result.failedState.latest,{meta:{version:2}},
    'a failed latest-snapshot transaction must leave the previous latest intact');
  assert.equal(result.failedState.failedFlag,'1');
  assert.equal(result.failedState.lastSavedAt,1700000000123);
});

test('IndexedDB initialization is shared and committed mutations synchronize across tabs', async () => {
  const result = await page.evaluate(async () => {
    const factory = window.__HT_TEST_API__.storageFactory;
    const databaseName = 'habit-tracker-multitab-coordination-test';
    let openCount = 0;
    const indexedDB = {
      open(name,version){
        openCount++;
        return window.indexedDB.open(name,version);
      }
    };
    const initializing = factory.createIndexedDBStorage({
      databaseName,indexedDB,fallback:null,testMode:true
    });
    const firstInitialization = initializing.initialize();
    const secondInitialization = initializing.initialize();
    await Promise.all([firstInitialization,secondInitialization]);
    const sharedOpenCount = openCount;

    const first = factory.createIndexedDBStorage({
      databaseName,fallback:null,testMode:true
    });
    const second = factory.createIndexedDBStorage({
      databaseName,fallback:null,testMode:true
    });
    await Promise.all([first.initialize(),second.initialize()]);
    await first.clear();
    await first.flush();
    let remoteChange = false;
    const onChange = event => {
      if (event.detail && event.detail.source === 'remote') remoteChange = true;
    };
    window.addEventListener('habitstoragechange',onChange);
    first.setItem('coordination:shared','written-in-first-tab');
    await first.flush();
    const deadline = Date.now() + 1500;
    while (Date.now() < deadline && second.getItem('coordination:shared') === null){
      await new Promise(resolve => setTimeout(resolve,10));
    }
    const synchronizedValue = second.getItem('coordination:shared');
    const synchronizedEvent = remoteChange;
    window.removeEventListener('habitstoragechange',onChange);
    await first.clear();
    await first.flush();
    first.close();
    second.close();
    initializing.close();
    return {sharedOpenCount,synchronizedValue,synchronizedEvent};
  });

  assert.equal(result.sharedOpenCount,1,
    'concurrent initialize calls on one storage instance must issue only one IndexedDB open');
  assert.equal(result.synchronizedValue,'written-in-first-tab',
    'a second tab must refresh its in-memory cache after another tab commits a write');
  assert.equal(result.synchronizedEvent,true,
    'remote cache changes must emit a storage-change event for UI/store consumers');
});

test('blocked IndexedDB opens close a connection that succeeds after fallback', async () => {
  const result = await page.evaluate(async () => {
    let request = null;
    let closeCount = 0;
    const indexedDB = {
      open(){
        request = {result:null,error:null};
        return request;
      }
    };
    const storage = window.__HT_TEST_API__.storageFactory.createIndexedDBStorage({
      databaseName:'habit-tracker-blocked-open-test',
      indexedDB,
      fallback:null
    });
    const initialization = storage.initialize();
    request.onblocked();
    await initialization;

    const lateDatabase = {
      close(){ closeCount++; }
    };
    request.result = lateDatabase;
    request.onsuccess();

    return {
      backend:storage.backend,
      initializationError:storage.initializationError && storage.initializationError.message,
      diagnosticCodes:window.__HT_TEST_API__.diagnostics.snapshot().map(entry=>entry.code),
      closeCount
    };
  });

  assert.equal(result.backend,'memory',
    'a blocked startup should complete through the configured fallback');
  assert.match(result.initializationError,/blocked by another open tab/);
  assert.equal(result.closeCount,1,
    'the late database connection must be closed after fallback has already started');
  assert.ok(result.diagnosticCodes.includes('indexeddb-open-failed'),
    'a blocked IndexedDB open must be visible through a safe category');
  assert.ok(result.diagnosticCodes.includes('indexeddb-initialization-fallback'),
    'a permitted fallback must also be recorded without exposing the underlying error');
});

test('IndexedDB storage persists batches across instances and ignores legacy localStorage data', async () => {
  const result = await page.evaluate(async () => {
    const factory = window.__HT_TEST_API__.storageFactory;
    const databaseName = 'habit-tracker-unit-storage';
    localStorage.setItem('ht:meta:v1','legacy-local-data-must-not-be-imported');
    const first = factory.createIndexedDBStorage({
      databaseName:databaseName,
      fallback:null,
      testMode:true
    });
    await first.initialize();
    await first.clear();
    await first.flush();
    first.setItem('probe:persisted','first');
    await first.flush();

    const second = factory.createIndexedDBStorage({
      databaseName:databaseName,
      fallback:null,
      testMode:true
    });
    await second.initialize();
    const afterReopen = second.getItem('probe:persisted');
    await second.applyBatch({
      setEntries:[['probe:persisted','second'],['probe:added','value']],
      removeKeys:[]
    });
    const beforeQuota = second.getItem('probe:persisted');
    second.setQuotaForTests(second.usedBytes() + 1);
    let quotaError = null;
    try {
      await second.applyBatch({
        setEntries:[['probe:persisted','replacement value that exceeds the simulated storage quota']],
        removeKeys:[]
      });
    } catch (error) {
      quotaError = error.name;
    }
    const afterQuota = second.getItem('probe:persisted');
    second.setQuotaForTests(null);
    await second.clear();
    await second.flush();
    localStorage.removeItem('ht:meta:v1');
    return {
      backend:first.backend,
      afterReopen,
      beforeQuota,
      quotaError,
      afterQuota,
      usedBytesAfterCleanup:second.usedBytes()
    };
  });
  assert.equal(result.backend,'indexeddb');
  assert.equal(result.afterReopen,'first','a second storage instance must read committed IndexedDB values');
  assert.equal(result.beforeQuota,'second');
  assert.equal(result.quotaError,'QuotaExceededError');
  assert.equal(result.afterQuota,'second','a failed transaction must not partially update the cache');
  assert.equal(result.usedBytesAfterCleanup,0);
});

test('goal configuration defaults legacy habits to Build and separates direction from measurement', async () => {
  const result = await page.evaluate(async () => {
    const {HabitGoalStore} = await import('/src/stores/goal-store.mjs');
    const store = HabitGoalStore;
    return {
      legacy:store.sanitizeGoalConfig({trackingType:'quantitative',targetValue:5,unit:'pages'}),
      break:store.sanitizeGoalConfig({goalDirection:'break',trackingType:'binary'}),
      reduce:store.sanitizeGoalConfig({goalDirection:'reduce',trackingType:'timer',targetValue:1800,limitPeriod:'weekly',limitValue:3})
    };
  });
  assert.equal(result.legacy.goalDirection,'build');
  assert.equal(result.legacy.trackingType,'quantitative');
  assert.equal(result.break.goalDirection,'break');
  assert.equal(result.break.trackingType,'binary');
  assert.equal(result.reduce.goalDirection,'reduce');
  assert.equal(result.reduce.trackingType,'timer');
  assert.equal(result.reduce.limitPeriod,'weekly');
  assert.equal(result.reduce.limitValue,3);
});

test('goal event store validates, persists, orders and corrects multiple daily occurrences', async () => {
  const result = await page.evaluate(async () => {
    const {HabitGoalStore} = await import('/src/stores/goal-store.mjs');
    const values = new Map();
    const storage = {
      get length(){ return values.size; },
      key(index){ return [...values.keys()][index] ?? null; },
      getItem(key){ return values.has(key) ? values.get(key) : null; },
      setItem(key,value){ values.set(String(key),String(value)); },
      removeItem(key){ values.delete(key); }
    };
    const store = HabitGoalStore.createGoalStore(storage);
    const first = store.add({
      id:'event-one',habitId:'scrolling',date:'2026-12-17',kind:'occurrence',
      trigger:'Boredom',reason:'Opened social app',source:'app',createdAt:'2026-12-17T08:00:00.000Z'
    });
    store.add({
      id:'event-two',habitId:'scrolling',date:'2026-12-17',kind:'occurrence',
      trigger:'Notification',reason:'',source:'app',createdAt:'2026-12-17T09:00:00.000Z'
    });
    const before = store.listForHabit('scrolling');
    const removed = store.remove('scrolling','event-one','2026-12-17');
    const after = store.listForHabit('scrolling');
    return { first, before:before.map(event=>event.id), removed, after:after.map(event=>event.id), keys:[...values.keys()] };
  });
  assert.equal(result.first.trigger,'Boredom');
  assert.deepEqual(result.before,['event-one','event-two']);
  assert.equal(result.removed,true);
  assert.deepEqual(result.after,['event-two']);
  assert.equal(result.keys.length,1);
});

test('goal event validation rejects malformed dates, duplicate IDs, and unsafe quantities', async () => {
  const result = await page.evaluate(async () => {
    const {HabitGoalStore} = await import('/src/stores/goal-store.mjs');
    const values = new Map();
    const storage = {
      get length(){ return values.size; }, key(index){ return [...values.keys()][index] ?? null; },
      getItem(key){ return values.get(key) ?? null; },
      setItem(key,value){ values.set(key,String(value)); }, removeItem(key){ values.delete(key); }
    };
    const store = HabitGoalStore.createGoalStore(storage);
    const valid = {id:'valid-event',habitId:'habit1',date:'2026-12-17',kind:'occurrence',source:'app'};
    let badDate=false, badValue=false, duplicate=false;
    try { store.add({...valid,id:'bad-date',date:'2026-02-30'}); } catch (_) { badDate=true; }
    try { store.add({...valid,id:'bad-value',kind:'measurement',value:-1}); } catch (_) { badValue=true; }
    store.add(valid);
    try { store.add(valid); } catch (_) { duplicate=true; }
    return {badDate,badValue,duplicate,count:store.listForHabit('habit1').length};
  });
  assert.deepEqual(result,{badDate:true,badValue:true,duplicate:true,count:1});
});



test('editing a habit updates the Start date summary through the date panel controller', async () => {
  const originalState = await page.evaluate(() =>
    JSON.parse(JSON.stringify(window.__HT_TEST_API__.getState()))
  );
  const habit = {
    id:'start-date-panel',name:'Start date test',type:'daily',
    color:'#E7B0B8',icon:'',order:0,archived:false,paused:false,
    startDate:'2026-12-01',customTarget:4,specificDays:[1,2,3,4,5],
    timeOfDay:'anytime',category:'Personal',trackingType:'binary',
    targetValue:null,unit:'',goalDirection:'build',sloTarget:80,
    limitPeriod:'daily',limitValue:null
  };

  try {
    await page.evaluate(async value => {
      const api = window.__HT_TEST_API__;
      api.setState({...api.getState(),habits:[value]});
      await api.openHabitForm(value);
    },habit);

    await page.locator('#habit-summary-start').click();
    const startInput = page.locator('#habit-form-start');
    assert.equal(await startInput.isVisible(),true);
    assert.equal(await startInput.inputValue(),'2026-12-01');
    await startInput.fill('2026-12-10');

    const result = await page.evaluate(() => {
      const chip = document.getElementById('habit-summary-start');
      const expectedDate = new Intl.DateTimeFormat(undefined,{
        month:'short',day:'numeric'
      }).format(new Date(2026,11,10));
      return {
        input:document.getElementById('habit-form-start').value,
        chipText:chip.textContent,
        chipLabel:chip.getAttribute('aria-label'),
        expectedDate
      };
    });
    assert.equal(result.input,'2026-12-10');
    assert.equal(result.chipText,'Start: ' + result.expectedDate);
    assert.equal(result.chipLabel,'Start date: ' + result.expectedDate);
  } finally {
    try {
      const cancelButton = page.locator('.habit-form-actions').getByRole('button',{name:'Cancel'});
      if (await cancelButton.count()) await cancelButton.click();
    } finally {
      await page.evaluate(state => window.__HT_TEST_API__.setState(state),originalState);
    }
  }
});

test('habit form exposes Build, Break and Reduce independently of measurement type', async () => {
  await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    api.setState({...api.getState(),habits:[]});
  });
  await page.locator('#view #inline-add-habit').click();
  await page.locator('#habit-summary-tracking').click();
  const direction = page.locator('#habit-form-goal-direction');
  assert.equal(await direction.inputValue(),'build');
  assert.equal(await page.locator('#habit-form-slo-target').isVisible(),true);
  assert.deepEqual(await direction.locator('option').evaluateAll(options=>options.map(option=>option.value)),['build','break','reduce']);
  await direction.selectOption('break');
  assert.equal(await page.locator('#habit-form-slo-target').isVisible(),false);
  assert.match(await page.locator('.habit-tracking-form-help').first().textContent(),/occurrence/i);
  await direction.selectOption('reduce');
  assert.equal(await page.locator('#habit-form-limit-period').isVisible(),true);
  assert.equal(await page.locator('#habit-form-limit-value').isVisible(),true);
  assert.equal(await page.locator('#habit-form-tracking-type').isVisible(),true,
    'goal direction must remain separate from measurement type');
  await page.locator('.habit-form-actions').getByRole('button',{name:'Cancel'}).click();
});

test('goal event history survives export and validated import without changing Build defaults', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const habit = {
      id:'sre-break',name:'Avoid late scrolling',type:'daily',color:'#B9D0B0',
      order:0,archived:false,paused:false,startDate:'2026-01-01',
      customTarget:4,specificDays:[1,2,3,4,5],timeOfDay:'anytime',
      goalDirection:'break',trackingType:'binary'
    };
    api.setState({...api.getState(),habits:[habit]});
    api.goalStore.add({
      id:'sre-event',habitId:'sre-break',date:'2026-12-17',kind:'occurrence',
      trigger:'Late notification',reason:'Context captured',source:'app',
      createdAt:'2026-12-17T08:00:00.000Z'
    });
    const snapshot = await api.collectExportSnapshot();
    const clean = api.sanitizeImport(snapshot);
    const legacy = api.sanitizeHabit({
      id:'legacy-build',name:'Old habit',type:'daily',color:'#B9D0B0',
      startDate:'2026-01-01',specificDays:[1,2,3,4,5]
    },0);
    const restored = clean.goalEvents['ht:g:sre-break:2026-12'];
    api.goalStore.remove('sre-break','sre-event','2026-12-17');
    api.setState(originalState);
    return {goalDirection:clean.meta.habits[0].goalDirection,restored,legacyDirection:legacy.goalDirection};
  });
  assert.equal(result.goalDirection,'break');
  assert.equal(result.legacyDirection,'build');
  assert.ok(result.restored,'goal event bucket must be included in JSON export/import');
  assert.match(result.restored,/sre-event/);
});

test('Reduce adherence is calculated against the configured period limit', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const habit = {id:'reduce-test',goalDirection:'reduce',trackingType:'quantitative',unit:'minutes',limitPeriod:'daily',limitValue:30};
    api.goalStore.add({id:'usage-one',habitId:habit.id,date:'2026-12-17',kind:'measurement',value:12,source:'app'});
    api.goalStore.add({id:'usage-two',habitId:habit.id,date:'2026-12-17',kind:'measurement',value:8,source:'app'});
    const usage = api.getReduceUsage(habit,new Date(2026,11,17));
    api.goalStore.remove(habit.id,'usage-one','2026-12-17');
    api.goalStore.remove(habit.id,'usage-two','2026-12-17');
    api.setState(originalState);
    return usage;
  });
  assert.equal(result.total,20);
  assert.equal(result.limit,30);
  assert.equal(result.remaining,10);
  assert.equal(result.withinLimit,true);
  assert.equal(result.percent,67);
});

test('Build SLO attainment and error budget use completed scheduled opportunities', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const habit = {
      id:'slo-metrics',goalDirection:'build',sloTarget:80,type:'weekdays',
      startDate:'2026-01-01',specificDays:[1,2,3,4,5],trackingType:'binary'
    };
    const dates = ['2026-12-10','2026-12-11','2026-12-14','2026-12-15'];
    dates.forEach(date=>api.activityStore.set({
      habitId:habit.id,date,schemaVersion:1,status:'completed',source:'app',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,
      updatedAt:'2026-12-17T08:00:00.000Z',reason:null
    }));
    const metrics = api.getSreReliabilityMetrics(habit,new Date(2026,11,17));
    dates.forEach(date=>api.activityStore.remove(habit.id,date));
    return metrics;
  });
  assert.equal(result.eligible,5);
  assert.equal(result.completed,4);
  assert.equal(result.attainment,80);
  assert.equal(result.sloTarget,80);
  assert.equal(result.allowedFailures,1);
  assert.equal(result.errorBudgetRemaining,0);
  assert.equal(result.errorBudgetUsedPercent,100);
});

test('rolling SLO counts weekly-frequency targets as opportunities rather than calendar days', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const habit = {
      id:'weekly-slo-target',goalDirection:'build',sloTarget:80,type:'weekly',
      startDate:'2026-01-01',trackingType:'binary'
    };
    api.activityStore.set({
      habitId:habit.id,date:'2026-12-10',schemaVersion:1,status:'skipped',source:'app',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,
      updatedAt:'2026-12-17T08:00:00.000Z',reason:'planned rest'
    });
    api.activityStore.set({
      habitId:habit.id,date:'2026-12-14',schemaVersion:1,status:'completed',source:'app',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,
      updatedAt:'2026-12-17T08:00:00.000Z',reason:null
    });
    const metrics = api.getSreReliabilityMetrics(habit,new Date(2026,11,17));
    api.activityStore.remove(habit.id,'2026-12-10');
    api.activityStore.remove(habit.id,'2026-12-14');
    return metrics;
  });
  assert.equal(result.eligible,1,
    'A 1×/week habit has one opportunity in the seven-day SLO window, not seven daily opportunities');
  assert.equal(result.completed,1);
  assert.equal(result.attainment,100);
  assert.equal(result.allowedFailures,0);
  assert.equal(result.errorBudgetRemaining,0);
});

test('paused weekly-frequency habits have no active SLO opportunities', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const habit = {
      id:'paused-weekly-slo',goalDirection:'build',sloTarget:80,type:'weekly',
      startDate:'2026-01-01',paused:true,trackingType:'binary'
    };
    api.activityStore.set({
      habitId:habit.id,date:'2026-12-14',schemaVersion:1,status:'completed',source:'app',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,
      updatedAt:'2026-12-17T08:00:00.000Z',reason:null
    });
    const metrics = api.getSreReliabilityMetrics(habit,new Date(2026,11,17));
    api.activityStore.remove(habit.id,'2026-12-14');
    return metrics;
  });
  assert.equal(result.eligible,0,'Paused weekly habits must not accrue scheduled opportunities');
  assert.equal(result.completed,0,'Paused weekly habits must not accrue completions');
  assert.equal(result.attainment,null);
});

test('rolling SLO excludes today and recorded rest days from scheduled opportunities', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const habit = {
      id:'rolling-slo-window',goalDirection:'build',sloTarget:80,type:'weekdays',
      startDate:'2026-01-01',specificDays:[1,2,3,4,5],trackingType:'binary'
    };
    const records = [
      {date:'2026-12-10',status:'skipped'},
      {date:'2026-12-11',status:'completed'},
      {date:'2026-12-14',status:'completed'},
      {date:'2026-12-17',status:'completed'}
    ];
    records.forEach(record=>api.activityStore.set({
      habitId:habit.id,date:record.date,schemaVersion:1,status:record.status,source:'app',
      value:null,durationSeconds:null,completedAt:null,createdAt:null,
      updatedAt:'2026-12-17T08:00:00.000Z',reason:null
    }));
    const metrics = api.getSreReliabilityMetrics(habit,new Date(2026,11,17));
    records.forEach(record=>api.activityStore.remove(habit.id,record.date));
    return metrics;
  });
  assert.equal(result.eligible,4,'The recorded rest day must not consume an SLO opportunity');
  assert.equal(result.completed,2,'Today must be excluded even when it has a completion');
  assert.equal(result.attainment,50);
});

test('Break reliability metrics preserve current and best recovery streaks', async () => {
  const result = await page.evaluate(() => {
    const api = window.__HT_TEST_API__;
    const habit = {id:'break-metrics',goalDirection:'break',startDate:'2026-12-01'};
    api.goalStore.add({id:'lapse-a',habitId:habit.id,date:'2026-12-05',kind:'occurrence',source:'app'});
    api.goalStore.add({id:'lapse-b',habitId:habit.id,date:'2026-12-09',kind:'occurrence',source:'app'});
    const metrics = api.getSreReliabilityMetrics(habit,new Date(2026,11,17));
    api.goalStore.remove(habit.id,'lapse-a','2026-12-05');
    api.goalStore.remove(habit.id,'lapse-b','2026-12-09');
    return metrics;
  });
  assert.equal(result.currentStreak,8);
  assert.equal(result.bestRecoveryStreak,8);
  assert.equal(result.occurrences7d,0);
  assert.equal(result.occurrences30d,2);
});

test('goal direction and measurement semantics lock after goal events exist', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const habit = {
      id:'locked-goal',name:'Reduce usage',type:'daily',color:'#B9D0B0',order:0,
      archived:false,paused:false,startDate:'2026-01-01',customTarget:4,
      specificDays:[1,2,3,4,5],timeOfDay:'anytime',goalDirection:'reduce',
      trackingType:'quantitative',targetValue:20,unit:'minutes',limitPeriod:'daily',limitValue:30
    };
    api.setState({...api.getState(),habits:[habit]});
    api.goalStore.add({id:'locked-event',habitId:habit.id,date:'2026-12-17',kind:'measurement',value:5,source:'app'});
    await api.openHabitForm(habit);
    const locked = {
      direction:document.getElementById('habit-form-goal-direction').disabled,
      tracking:document.getElementById('habit-form-tracking-type').disabled,
      unit:document.getElementById('habit-form-tracking-unit').disabled
    };
    api.goalStore.remove(habit.id,'locked-event','2026-12-17');
    api.setState(originalState);
    return locked;
  });
  assert.deepEqual(result,{direction:true,tracking:true,unit:true});
  await page.locator('.habit-form-actions').getByRole('button',{name:'Cancel'}).click();
});

test('IndexedDB version changes close cross-tab listeners and tolerate missing BroadcastChannel', async () => {
  const result = await page.evaluate(async () => {
    const nativeIndexedDB = window.indexedDB;
    let openedDatabase = null;
    const indexedDB = {
      open(name,version){
        const request = nativeIndexedDB.open(name,version);
        const wrapped = {};
        for (const property of ['onupgradeneeded','onerror','onblocked','onsuccess']){
          Object.defineProperty(wrapped,property,{
            get(){ return request[property]; },
            set(value){ request[property] = value; }
          });
        }
        Object.defineProperty(wrapped,'result',{
          get(){
            // Keep the native IDBDatabase object intact. Proxying it breaks
            // native method receiver checks during storage initialization.
            openedDatabase = request.result;
            return request.result;
          }
        });
        return wrapped;
      }
    };
    const channels = [];
    class TrackingBroadcastChannel {
      constructor(name){
        this.name = name;
        this.onmessage = null;
        this.closeCount = 0;
        channels.push(this);
      }
      postMessage(){}
      close(){ this.closeCount++; }
    }
    const storage = window.__HT_TEST_API__.storageFactory.createIndexedDBStorage({
      databaseName:'habit-tracker-versionchange-lifecycle-test',
      indexedDB,BroadcastChannel:TrackingBroadcastChannel,fallback:null
    });
    await storage.initialize();
    const channel = channels[0] || null;
    const hadChannel = Boolean(channel);
    if (openedDatabase && typeof openedDatabase.onversionchange === 'function'){
      openedDatabase.onversionchange(new Event('versionchange'));
    }
    const versionChangeClosedChannel = channel ? channel.closeCount : 0;
    const handlerDetached = channel ? channel.onmessage === null : false;
    storage.close();
    const closeRemainedIdempotent = channel ? channel.closeCount === versionChangeClosedChannel : true;

    const withoutChannel = window.__HT_TEST_API__.storageFactory.createIndexedDBStorage({
      databaseName:'habit-tracker-no-broadcast-channel-test',
      indexedDB,fallback:null,BroadcastChannel:null
    });
    await withoutChannel.initialize();
    withoutChannel.setItem('lifecycle:usable','yes');
    await withoutChannel.flush();
    const usableWithoutBroadcastChannel = withoutChannel.getItem('lifecycle:usable') === 'yes';
    withoutChannel.close();
    return {hadChannel,versionChangeClosedChannel,handlerDetached,closeRemainedIdempotent,usableWithoutBroadcastChannel};
  });
  assert.equal(result.hadChannel,true,'IndexedDB should initialize cross-tab sync when supported');
  assert.equal(result.versionChangeClosedChannel,1,
    'a versionchange must close the stale tab broadcast channel');
  assert.equal(result.handlerDetached,true,
    'closing the channel must detach its message handler');
  assert.equal(result.closeRemainedIdempotent,true,
    'explicit close after versionchange must not close the channel twice');
  assert.equal(result.usableWithoutBroadcastChannel,true,
    'storage must remain functional when BroadcastChannel is unavailable');
});

test('IndexedDB record-read failures are classified without exposing the underlying error', async () => {
  const result = await page.evaluate(async () => {
    const factory = window.__HT_TEST_API__.storageFactory;
    const nativeIndexedDB = window.indexedDB;
    const databaseName = 'habit-tracker-read-error-test';
    const indexedDB = {
      open(name,version){
        const request = nativeIndexedDB.open(name,version);
        const wrapped = {};
        for (const property of ['onupgradeneeded','onerror','onblocked','onsuccess']){
          Object.defineProperty(wrapped,property,{
            get(){ return request[property]; },
            set(value){ request[property] = value; }
          });
        }
        Object.defineProperty(wrapped,'result',{
          get(){
            const database = request.result;
            return new Proxy(database,{
              get(target,property){
                if(property!=='transaction') {
                  const value=Reflect.get(target,property,target);
                  return typeof value==='function' ? value.bind(target) : value;
                }
                return (...args)=>{
                  const transaction=target.transaction(...args);
                  return new Proxy(transaction,{
                    get(tx,key){
                      if(key!=='objectStore'){
                        const value=Reflect.get(tx,key,tx);
                        return typeof value==='function' ? value.bind(tx) : value;
                      }
                      return storeName=>{
                        const store=tx.objectStore(storeName);
                        return new Proxy(store,{
                          get(objectStore,method){
                            if(method==='getAll'){
                              return ()=>{ throw new DOMException('private read failure detail','DataError'); };
                            }
                            const value=Reflect.get(objectStore,method,objectStore);
                            return typeof value==='function' ? value.bind(objectStore) : value;
                          }
                        });
                      };
                    },
                    set(tx,key,value){ return Reflect.set(tx,key,value,tx); }
                  });
                };
              }
            });
          }
        });
        return wrapped;
      }
    };
    const storage=factory.createIndexedDBStorage({
      databaseName,indexedDB,fallback:null,testMode:true
    });
    await storage.initialize();
    const outcome={
      backend:storage.backend,
      initializationError:storage.initializationError && storage.initializationError.name,
      diagnostics:window.__HT_TEST_API__.diagnostics.snapshot()
    };
    storage.close();
    return outcome;
  });

  assert.equal(result.backend,'memory');
  assert.ok(result.initializationError);
  assert.ok(result.diagnostics.some(entry=>entry.code==='indexeddb-read-failed'));
  assert.equal(JSON.stringify(result.diagnostics).includes('private read failure detail'),false);
  assert.ok(result.diagnostics.every(entry=>Object.keys(entry).length===2));
});

test('vault status rejects a metadata request when its IndexedDB transaction aborts after request success', async () => {
  const result = await page.evaluate(async () => {
    const nativeIndexedDB = window.indexedDB;
    const databaseName = 'habit-tracker-vault-status-abort-test';
    const indexedDB = {
      open(name,version){
        const request = nativeIndexedDB.open(name,version);
        const wrapped = {};
        for (const property of ['onupgradeneeded','onerror','onblocked','onsuccess']){
          Object.defineProperty(wrapped,property,{
            get(){ return request[property]; },
            set(value){ request[property] = value; }
          });
        }
        Object.defineProperty(wrapped,'result',{
          get(){
            const database = request.result;
            return new Proxy(database,{
              get(target,property){
                if(property!=='transaction'){
                  const value=Reflect.get(target,property,target);
                  return typeof value==='function' ? value.bind(target) : value;
                }
                return (...args)=>{
                  const transaction=target.transaction(...args);
                  return new Proxy(transaction,{
                    get(tx,key){
                      if(key!=='objectStore'){
                        const value=Reflect.get(tx,key,tx);
                        return typeof value==='function' ? value.bind(tx) : value;
                      }
                      return storeName=>{
                        const store=tx.objectStore(storeName);
                        return new Proxy(store,{
                          get(objectStore,method){
                            if(method==='get'){
                              return (...params)=>{
                                const read=objectStore.get(...params);
                                return new Proxy(read,{
                                  set(requestTarget,property,value){
                                    if(property==='onsuccess'){
                                      requestTarget.onsuccess=event=>{
                                        value.call(requestTarget,event);
                                        try { tx.abort(); } catch (_abortError) {
                                          /* The read transaction may already have completed. */
                                        }
                                      };
                                      return true;
                                    }
                                    requestTarget[property]=value;
                                    return true;
                                  },
                                  get(requestTarget,property){
                                    return Reflect.get(requestTarget,property,requestTarget);
                                  }
                                });
                              };
                            }
                            const value=Reflect.get(objectStore,method,objectStore);
                            return typeof value==='function' ? value.bind(objectStore) : value;
                          }
                        });
                      };
                    },
                    set(tx,key,value){ return Reflect.set(tx,key,value,tx); }
                  });
                };
              }
            });
          }
        });
        return wrapped;
      }
    };
    const storage=window.__HT_TEST_API__.storageFactory.createIndexedDBStorage({
      databaseName,indexedDB,fallback:null,testMode:true
    });
    await storage.initialize();
    const status=await storage.getVaultStatus();
    const diagnostics=window.__HT_TEST_API__.diagnostics.snapshot();
    storage.close();
    return {
      status,
      diagnosticCodes:diagnostics.map(entry=>entry.code)
    };
  });

  assert.equal(result.status.enabled,false);
  assert.equal(result.status.backend,'unavailable',
    'an aborted vault metadata read must not be treated as a successful no-vault result');
  assert.ok(result.diagnosticCodes.includes('indexeddb-transaction-aborted'),
    'the late transaction abort must remain observable after its request succeeded');
});

test('IndexedDB hydration rejects a read whose transaction aborts after request success', async () => {
  const result = await page.evaluate(async () => {
    const factory = window.__HT_TEST_API__.storageFactory;
    const databaseName = 'habit-tracker-hydration-abort-test';
    const nativeIndexedDB = window.indexedDB;
    const indexedDB = {
      open(name,version){
        const request = nativeIndexedDB.open(name,version);
        const wrapped = {};
        for (const property of ['onupgradeneeded','onerror','onblocked']){
          Object.defineProperty(wrapped,property,{
            get(){ return request[property]; },
            set(value){ request[property] = value; }
          });
        }
        Object.defineProperty(wrapped,'result',{
          get(){
            const database = request.result;
            return new Proxy(database,{
              get(target,property){
                if (property !== 'transaction') return Reflect.get(target,property,target);
                return (...args) => {
                  const transaction = target.transaction(...args);
                  return new Proxy(transaction,{
                    get(tx,key){
                      if (key !== 'objectStore') return Reflect.get(tx,key,tx);
                      return name => {
                        const store = tx.objectStore(name);
                        return new Proxy(store,{
                          get(objectStore,method){
                            if (method !== 'getAll') return Reflect.get(objectStore,method,objectStore);
                            return (...params) => {
                              const read = objectStore.getAll(...params);
                              return new Proxy(read,{
                                set(requestTarget,key,value){
                                  if (key === 'onsuccess'){
                                    requestTarget.onsuccess = event => {
                                      value.call(requestTarget,event);
                                      try { tx.abort(); } catch (_) {}
                                    };
                                    return true;
                                  }
                                  requestTarget[key] = value;
                                  return true;
                                },
                                get(requestTarget,key){ return Reflect.get(requestTarget,key,requestTarget); }
                              });
                            };
                          }
                        });
                      };
                    }
                  });
                };
              }
            });
          }
        });
        for (const property of ['onsuccess']){
          Object.defineProperty(wrapped,property,{
            get(){ return request[property]; },
            set(value){ request[property] = value; }
          });
        }
        return wrapped;
      }
    };
    const storage = factory.createIndexedDBStorage({
      databaseName,indexedDB,fallback:null,testMode:true
    });
    await storage.initialize();
    const outcome = {
      backend:storage.backend,
      initializationError:storage.initializationError && storage.initializationError.message,
      diagnosticCodes:window.__HT_TEST_API__.diagnostics.snapshot().map(entry=>entry.code)
    };
    storage.close();
    return outcome;
  });
  assert.equal(result.backend,'memory',
    'a read request succeeding is not enough to accept hydration if its transaction aborts');
  assert.ok(result.initializationError,
    'an aborted hydration transaction must be surfaced as an initialization failure');
  assert.ok(result.diagnosticCodes.includes('indexeddb-transaction-aborted'),
    'an aborted hydration transaction must be classified without storing its error details');
});


test('IndexedDB aborted quota-like writes roll back cache, avoid broadcasts, and can be retried', async () => {
  const result = await page.evaluate(async () => {
    const nativeIndexedDB = window.indexedDB;
    let abortNextWrite = false;
    let broadcastCount = 0;
    class TestBroadcastChannel {
      constructor(){ this.onmessage = null; }
      postMessage(){ broadcastCount++; }
      close(){}
    }
    const indexedDB = {
      open(name,version){
        const request = nativeIndexedDB.open(name,version);
        const wrapped = {};
        for (const property of ['onupgradeneeded','onerror','onblocked','onsuccess']){
          Object.defineProperty(wrapped,property,{
            get(){ return request[property]; },
            set(value){ request[property] = value; }
          });
        }
        Object.defineProperty(wrapped,'result',{
          get(){
            const database = request.result;
            return new Proxy(database,{
              get(target,property){
                if (property === 'transaction'){
                  return (...args) => {
                    const transaction = target.transaction(...args);
                    if (args[1] !== 'readwrite') return transaction;
                    return new Proxy(transaction,{
                      get(tx,key){
                        if (key === 'objectStore'){
                          return storeName => {
                            const store = tx.objectStore(storeName);
                            return new Proxy(store,{
                              get(objectStore,method){
                                if (method === 'put'){
                                  return (...values) => {
                                    const write = objectStore.put(...values);
                                    if (abortNextWrite){
                                      abortNextWrite = false;
                                      write.onsuccess = () => {
                                        try { tx.abort(); } catch (_) {}
                                      };
                                    }
                                    return write;
                                  };
                                }
                                const value = Reflect.get(objectStore,method,objectStore);
                                return typeof value === 'function' ? value.bind(objectStore) : value;
                              }
                            });
                          };
                        }
                        const value = Reflect.get(tx,key,tx);
                        return typeof value === 'function' ? value.bind(tx) : value;
                      },
                      set(tx,key,value){
                        return Reflect.set(tx,key,value,tx);
                      }
                    });
                  };
                }
                const value = Reflect.get(target,property,target);
                return typeof value === 'function' ? value.bind(target) : value;
              },
              set(target,property,value){
                return Reflect.set(target,property,value,target);
              }
            });
          }
        });
        return wrapped;
      }
    };
    const databaseName = 'habit-tracker-quota-abort-integrity-test';
    const storage = window.__HT_TEST_API__.storageFactory.createIndexedDBStorage({
      databaseName,indexedDB,BroadcastChannel:TestBroadcastChannel,
      fallback:null,testMode:true
    });
    await storage.initialize();
    storage.setItem('quota:record','committed-value');
    await storage.flush();
    const broadcastsBeforeFailure = broadcastCount;

    abortNextWrite = true;
    storage.setItem('quota:record','uncommitted-replacement');
    let failureName = null;
    try { await storage.flush(); } catch (error) { failureName = error.name; }
    const valueAfterFailure = storage.getItem('quota:record');
    const broadcastsAfterFailure = broadcastCount;

    storage.setItem('quota:record','retried-value');
    await storage.flush();
    const second = window.__HT_TEST_API__.storageFactory.createIndexedDBStorage({
      databaseName,indexedDB,BroadcastChannel:TestBroadcastChannel,
      fallback:null,testMode:true
    });
    await second.initialize();
    const persistedAfterRetry = second.getItem('quota:record');
    const broadcastsAfterRetry = broadcastCount;
    storage.close();
    second.close();
    return {
      backend:storage.backend,failureName,valueAfterFailure,
      diagnosticCodes:window.__HT_TEST_API__.diagnostics.snapshot().map(entry=>entry.code),
      broadcastsBeforeFailure,broadcastsAfterFailure,
      persistedAfterRetry,broadcastsAfterRetry
    };
  });

  assert.equal(result.backend,'indexeddb');
  assert.ok(result.failureName,'the aborted write must be reported to the caller');
  assert.ok(result.diagnosticCodes.includes('indexeddb-transaction-aborted'),
    'an aborted write must create a safe transaction diagnostic');
  assert.equal(result.valueAfterFailure,'committed-value',
    'a failed optimistic write must restore the last committed cache value');
  assert.equal(result.broadcastsAfterFailure,result.broadcastsBeforeFailure,
    'a failed transaction must not publish a cross-tab mutation');
  assert.equal(result.persistedAfterRetry,'retried-value',
    'writes must recover after the quota-like transaction failure is cleared');
  assert.equal(result.broadcastsAfterRetry,result.broadcastsBeforeFailure + 1,
    'only the successful retry should be broadcast');
});


test('legacy metadata loads an empty To-Do list without creating a pointless dedicated record', async () => {
  const result = await page.evaluate(async () => {
    const api = window.__HT_TEST_API__;
    const storage = api.storage;
    const key = api.constants.META_KEY;
    const todoKey = api.constants.TODO_STORAGE_KEY;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalMeta = storage.getItem(key);
    const originalTodoRecord = storage.getItem(todoKey);
    try {
      const legacy = originalMeta ? JSON.parse(originalMeta) : originalState;
      delete legacy.todos;
      legacy.version = 33;
      await storage.applyBatch({
        setEntries:[[key,JSON.stringify(legacy)]],
        removeKeys:[todoKey]
      });
      await api.loadMeta();
      const persisted = JSON.parse(storage.getItem(key));
      return {
        stateTodos:api.getState().todos,
        persistedTodos:JSON.parse(storage.getItem(todoKey) || 'null'),
        metadataHasTodos:Object.prototype.hasOwnProperty.call(persisted,'todos'),
        version:api.getState().version,
        schemaVersion:api.constants.APP_DATA_SCHEMA_VERSION
      };
    } finally {
      api.setState(originalState);
      await storage.applyBatch({
        setEntries:[
          ...(originalMeta===null ? [] : [[key,originalMeta]]),
          ...(originalTodoRecord===null ? [] : [[todoKey,originalTodoRecord]])
        ],
        removeKeys:[
          ...(originalMeta===null ? [key] : []),
          ...(originalTodoRecord===null ? [todoKey] : [])
        ]
      });
    }
  });

  assert.deepEqual(result.stateTodos,[]);
  assert.equal(result.persistedTodos,null,
    'empty legacy data must not create a dedicated To-Do storage record');
  assert.equal(result.metadataHasTodos,false);
  assert.equal(result.version,34);
  assert.equal(result.schemaVersion,34);
});

test('To-Do tasks persist in their own record and remain in JSON exports and automatic backups', async () => {
  const result = await page.evaluate(async () => {
    const {TodoModel} = await import('/src/models/todo-model.mjs');
    const api = window.__HT_TEST_API__;
    const storage = api.storage;
    const constants = api.constants;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalMeta = storage.getItem(constants.META_KEY);
    const originalTodoRecord = storage.getItem(constants.TODO_STORAGE_KEY);
    const originalLatest = storage.getItem(constants.AUTOBACKUP_1);
    const originalPrevious = storage.getItem(constants.AUTOBACKUP_2);
    const originalBackupTime = storage.getItem(constants.AUTOBACKUP_TIME);
    const originalFailureFlag = storage.getItem(constants.BACKUP_FAILED_FLAG);
    const task = TodoModel.createTask({
      id:'todo-phone-bill',
      title:'Pay phone bill',
      dueDate:'2026-12-19',
      recurrence:'monthly'
    });
    try {
      api.setState({...originalState,todos:[task]});
      api.saveTodos([task]);
      api.saveMeta();
      const persistedMeta = JSON.parse(storage.getItem(constants.META_KEY));
      const persistedTodos = JSON.parse(storage.getItem(constants.TODO_STORAGE_KEY));
      const snapshot = await api.collectExportSnapshot();
      const clean = api.sanitizeImport(snapshot);
      const backupSaved = await api.autoBackup();
      const backup = JSON.parse(storage.getItem(constants.AUTOBACKUP_1));
      return {
        metadataHasTodos:Object.prototype.hasOwnProperty.call(persistedMeta,'todos'),
        persistedTodos,
        snapshotTodos:snapshot.meta.todos,
        importedTodos:clean.meta.todos,
        backupSaved,
        backupTodos:backup.meta.todos,
        todoKeys:storage.keys().filter(key => key.startsWith('ht:todo:'))
      };
    } finally {
      api.setState(originalState);
      await storage.applyBatch({
        setEntries:[
          ...(originalMeta===null ? [] : [[constants.META_KEY,originalMeta]]),
          ...(originalTodoRecord===null ? [] : [[constants.TODO_STORAGE_KEY,originalTodoRecord]]),
          ...(originalLatest===null ? [] : [[constants.AUTOBACKUP_1,originalLatest]]),
          ...(originalPrevious===null ? [] : [[constants.AUTOBACKUP_2,originalPrevious]]),
          ...(originalBackupTime===null ? [] : [[constants.AUTOBACKUP_TIME,originalBackupTime]]),
          ...(originalFailureFlag===null ? [] : [[constants.BACKUP_FAILED_FLAG,originalFailureFlag]])
        ],
        removeKeys:[
          ...(originalMeta===null ? [constants.META_KEY] : []),
          ...(originalTodoRecord===null ? [constants.TODO_STORAGE_KEY] : []),
          ...(originalLatest===null ? [constants.AUTOBACKUP_1] : []),
          ...(originalPrevious===null ? [constants.AUTOBACKUP_2] : []),
          ...(originalBackupTime===null ? [constants.AUTOBACKUP_TIME] : []),
          ...(originalFailureFlag===null ? [constants.BACKUP_FAILED_FLAG] : [])
        ]
      });
    }
  });

  assert.equal(result.metadataHasTodos,false,
    'the compact app metadata record must not duplicate the task list');
  for (const todos of [result.persistedTodos,result.snapshotTodos,result.importedTodos,result.backupTodos]) {
    assert.equal(todos.length,1);
    assert.equal(todos[0].id,'todo-phone-bill');
    assert.equal(todos[0].recurrence,'monthly');
  }
  assert.equal(result.backupSaved,true);
  assert.deepEqual(result.todoKeys,['ht:todo:v1']);
});

test('To-Do import sanitization defaults legacy backups and rejects malformed, duplicate or oversized lists', async () => {
  const result = await page.evaluate(async () => {
    const {TodoModel} = await import('/src/models/todo-model.mjs');
    const api = window.__HT_TEST_API__;
    const state = JSON.parse(JSON.stringify(api.getState()));
    const base = await api.collectExportSnapshot({...state,todos:[]});
    delete base.meta.todos;
    const legacy = api.sanitizeImport(base);
    const first = TodoModel.createTask({
      id:'todo-electricity',title:'Pay electricity bill',dueDate:'2026-12-20',recurrence:'monthly'
    });
    const second = TodoModel.createTask({
      id:'todo-internet',title:'Pay internet bill',dueDate:'2026-12-21',recurrence:'none'
    });
    const valid = api.sanitizeImport({
      ...base,
      meta:{...base.meta,todos:[first,second]}
    });
    const rejected = candidate => {
      try {
        api.sanitizeImport({...base,meta:{...base.meta,todos:candidate}});
        return false;
      } catch {
        return true;
      }
    };
    return {
      legacyTodos:legacy.meta.todos,
      validTodos:valid.meta.todos,
      badShape:rejected({id:'not-an-array'}),
      invalidTask:rejected([{...first,status:'pending'}]),
      duplicateId:rejected([first,{...second,id:first.id}]),
      oversized:rejected(Array.from({length:api.constants.MAX_TODO_ENTRIES+1},(_,index)=>({...first,id:'todo-'+index})))
    };
  });

  assert.deepEqual(result.legacyTodos,[]);
  assert.deepEqual(result.validTodos.map(task=>task.id),['todo-electricity','todo-internet']);
  assert.equal(result.badShape,true);
  assert.equal(result.invalidTask,true);
  assert.equal(result.duplicateId,true);
  assert.equal(result.oversized,true);
});

test('failed To-Do restore leaves the active task list and habit metadata unchanged', async () => {
  const result = await page.evaluate(async () => {
    const {TodoModel} = await import('/src/models/todo-model.mjs');
    const api = window.__HT_TEST_API__;
    const storage = window.__HT_TEST_API__.storage;
    const constants = api.constants;
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalMeta = storage.getItem(constants.META_KEY);
    const originalTodoRecord = storage.getItem(constants.TODO_STORAGE_KEY);
    const currentTask = TodoModel.createTask({
      id:'todo-current',title:'Current task',dueDate:'2026-12-18',recurrence:'weekly'
    });
    const importedTask = TodoModel.createTask({
      id:'todo-imported',title:'Imported task',dueDate:'2026-12-19',recurrence:'daily'
    });
    try {
      api.setState({...originalState,todos:[currentTask]});
      api.saveTodos([currentTask]);
      api.saveMeta();
      const beforeTodos = JSON.stringify(api.getState().todos);
      const beforeHabitIds = api.getState().habits.map(habit=>habit.id);
      const beforePersistedTodos = storage.getItem(constants.TODO_STORAGE_KEY);
      const clean = api.sanitizeImport(await api.collectExportSnapshot({
        ...api.getState(),todos:[importedTask]
      }));
      const realStorage = window.__HT_TEST_API__.storage;
      const failingStorage = Object.create(realStorage);
      Object.defineProperty(failingStorage,'applyBatch',{
        configurable:true,
        value:async () => {
          throw new Error('simulated transactional write failure');
        }
      });
      api.setStorageAdapterForTests(failingStorage);
      let restored = null;
      try { restored = await api.applyImport(clean); }
      finally { api.setStorageAdapterForTests(realStorage); }
      return {
        restored,
        todosUnchanged:JSON.stringify(api.getState().todos)===beforeTodos,
        persistedTodosUnchanged:storage.getItem(constants.TODO_STORAGE_KEY)===beforePersistedTodos,
        metadataHasNoTodos:!Object.prototype.hasOwnProperty.call(
          JSON.parse(storage.getItem(constants.META_KEY) || '{}'),'todos'
        ),
        taskIds:api.getState().todos.map(task=>task.id),
        habitIds:api.getState().habits.map(habit=>habit.id),
        beforeHabitIds
      };
    } finally {
      api.setStorageAdapterForTests(storage);
      api.setState(originalState);
      await storage.applyBatch({
        setEntries:originalMeta===null ? [] : [[constants.META_KEY,originalMeta]],
        removeKeys:[
          ...(originalMeta===null ? [constants.META_KEY] : []),
          ...(originalTodoRecord===null ? [constants.TODO_STORAGE_KEY] : [])
        ]
      });
      if(originalTodoRecord!==null) storage.setItem(constants.TODO_STORAGE_KEY,originalTodoRecord);
    }
  });

  assert.equal(result.restored,false);
  assert.equal(result.todosUnchanged,true);
  assert.equal(result.persistedTodosUnchanged,true);
  assert.equal(result.metadataHasNoTodos,true);
  assert.deepEqual(result.taskIds,['todo-current']);
  assert.deepEqual(result.habitIds,result.beforeHabitIds);
});

test('Erase all data clears the dedicated To-Do record and resets the in-memory task list', async () => {
  const result = await page.evaluate(async () => {
    const {TodoModel} = await import('/src/models/todo-model.mjs');
    const api = window.__HT_TEST_API__;
    const storage = window.__HT_TEST_API__.storage;
    if(storage.isVaultEnabled) return {skipped:true};
    const originalState = JSON.parse(JSON.stringify(api.getState()));
    const originalEntries = storage.keys().map(key=>[key,storage.getItem(key)]);
    const originalLocalStorage = Object.fromEntries(
      Array.from({length:localStorage.length},(_,index)=>{
        const key=localStorage.key(index);
        return [key,localStorage.getItem(key)];
      })
    );
    const task = TodoModel.createTask({
      id:'todo-erase-check',title:'Remove on erase',dueDate:'2026-12-19',recurrence:'none'
    });
    try {
      api.setState({...originalState,todos:[task]});
      api.saveTodos([task]);
      api.saveMeta();
      const erased = await api.eraseAllAppData();
      return {
        erased,
        resetTodos:api.getState().todos,
        remainingAppKeys:storage.keys().filter(key=>key.startsWith('ht:'))
      };
    } finally {
      const originalKeys=new Set(originalEntries.map(([key])=>key));
      await storage.applyBatch({
        setEntries:originalEntries,
        removeKeys:storage.keys().filter(key=>!originalKeys.has(key))
      });
      api.setState(originalState);
      localStorage.clear();
      for(const [key,value] of Object.entries(originalLocalStorage)) localStorage.setItem(key,value);
    }
  });

  if(result.skipped) return;
  assert.equal(result.erased,true);
  assert.deepEqual(result.resetTodos,[]);
  assert.deepEqual(result.remainingAppKeys,[]);
});
