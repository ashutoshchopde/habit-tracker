
const TEXT_SIZE_OPTIONS=Object.freeze([
  Object.freeze({value:'standard',label:'Standard (100%)',percent:100}),
  Object.freeze({value:'large',label:'Large (125%)',percent:125}),
  Object.freeze({value:'larger',label:'Larger (150%)',percent:150}),
  Object.freeze({value:'extra-large',label:'Extra large (200%)',percent:200}),
  Object.freeze({value:'maximum',label:'Maximum (325%)',percent:325})
]);
const TEXT_SIZE_MODES=Object.freeze(['manual','system']);
const STATS_DISCLOSURE_KEYS=Object.freeze(['monthly','yearly','weekly','categories']);
const THEME_HEX=/^#[0-9A-Fa-f]{6}$/;
export const MAX_THEME_BOOTSTRAP_CHARS=8192;
const THEME_ALPHA=/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*(?:0?\.\d+|0|1)\s*)?\)$/;

function validThemeAlpha(value){
  const match=typeof value==='string'?THEME_ALPHA.exec(value):null;
  return Boolean(match&&match.slice(1,4).every(component=>Number(component)<=255));
}

function validGraceDateKey(value){
  if(typeof value!=='string') return false;
  const match=value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if(!match) return false;
  const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
  if(year<1||year>9999||month<1||month>12||day<1||day>31) return false;
  const date=new Date(0);
  date.setUTCFullYear(year,month-1,day);
  return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
}
const THEME_COLOR_KEYS=Object.freeze(['bg','card','text','muted','blue','green','orange','red']);
const THEME_ALPHA_KEYS=Object.freeze(['sep','fill','tabbar-bg']);
const THEME_VARIABLE_NAMES=Object.freeze([
  '--bg','--card','--text','--muted','--blue','--green','--orange','--red',
  '--sep','--fill','--tabbar-bg','--blue-foreground','--green-foreground',
  '--today-progress-count-color','--grad'
]);
const STATS_SORTS=Object.freeze(['attention','highest','streak','name']);

function migrateAccent(raw){
  return typeof raw==='string' && THEME_HEX.test(raw) &&
    raw.toLowerCase()!=='#007aff' ? raw : '';
}

function sanitizeTextSize(value){
  return TEXT_SIZE_OPTIONS.some(option=>option.value===value) ? value : 'standard';
}

function textSizeOption(value){
  return TEXT_SIZE_OPTIONS.find(option=>option.value===sanitizeTextSize(value)) || TEXT_SIZE_OPTIONS[0];
}

function sanitizeTextSizeMode(value){
  return TEXT_SIZE_MODES.includes(value) ? value : 'manual';
}

function sanitizeGraceUsed(value){
  if(!value || typeof value!=='object') return {};
  const output={};
  let count=0;
  for(const [key] of Object.entries(value)){
    if(count>=300) break;
    if(validGraceDateKey(key)){
      output[key]=true;
      count++;
    }
  }
  return output;
}

function validateTheme(raw){
  if(!raw || typeof raw!=='object' || Array.isArray(raw)) return null;
  if(typeof raw.name!=='string' || !raw.name.trim() || raw.name.length>40) return null;
  if(!raw.light || !raw.dark || typeof raw.light!=='object' || typeof raw.dark!=='object' ||
      Array.isArray(raw.light) || Array.isArray(raw.dark)) return null;
  const output={name:raw.name.trim(),light:{},dark:{}};
  for(const mode of ['light','dark']){
    for(const key of THEME_COLOR_KEYS){
      const value=raw[mode][key];
      if(value!==undefined && (typeof value!=='string' || !THEME_HEX.test(value))) return null;
      if(value!==undefined) output[mode][key]=value;
    }
    for(const key of THEME_ALPHA_KEYS){
      const value=raw[mode][key];
      if(value!==undefined && (typeof value!=='string' ||
          (!THEME_HEX.test(value) && !validThemeAlpha(value)))) return null;
      if(value!==undefined) output[mode][key]=value;
    }
    const gradient=raw[mode].gradColors;
    if(gradient!==undefined){
      if(!Array.isArray(gradient) || gradient.length<2 || gradient.length>4 ||
          !gradient.every(color=>typeof color==='string' && THEME_HEX.test(color))) return null;
      output[mode].gradColors=gradient.slice();
    }
    if(Object.keys(output[mode]).length===0) return null;
  }
  return output;
}

function sanitizeThemeSettings(presetId,customTheme,presets){
  const requested=typeof presetId==='string' ? presetId : 'default';
  if(requested==='default') return {themePreset:'default',customTheme:null};
  if(requested==='custom'){
    const validated=validateTheme(customTheme);
    return validated
      ? {themePreset:'custom',customTheme:validated}
      : {themePreset:'default',customTheme:null};
  }
  if(presets && Object.prototype.hasOwnProperty.call(presets,requested)){
    return {themePreset:requested,customTheme:null};
  }
  return {themePreset:'default',customTheme:null};
}

function mixHexColors(foreground,background,amount){
  const parse=color=>THEME_HEX.test(color || '')
    ? [0,2,4].map(offset=>parseInt(color.slice(offset+1,offset+3),16))
    : null;
  const front=parse(foreground),back=parse(background);
  if(!front || !back) return null;
  return '#'+front.map((value,index)=>
    Math.round(value*amount+back[index]*(1-amount)).toString(16).padStart(2,'0')
  ).join('').toUpperCase();
}

// User theme text also appears on semantic status surfaces, not just the
// page and card backgrounds. Include those rendered surfaces when clamping
// the primary text token so imported palettes cannot regress badge/banner
// contrast after the theme guard has accepted them.
function themeTextSurfaces(card,mode){
  const categoryColors=mode==='dark'
    ? ['#425A78','#48634A','#5C4C75','#4D5275','#3D665B','#755A43','#4F4F52']
    : ['#B8CBE5','#BFD8BE','#D0C2E7','#C1C4E2','#B9DCD2','#E7C6AA','#C6C6C6'];
  const overlays=[
    ['#FF9500',0.15], // backup banner and amber pill
    ['#34C759',0.15], // green pill
    ['#FF3B30',0.15], // red pill
    ['#FF9500',0.25]  // pressed backup banner
  ];
  const surfaces=categoryColors.map(color=>mixHexColors(color,card,0.34)).filter(Boolean);
  overlays.forEach(([color,amount])=>{
    const blended=mixHexColors(color,card,amount);
    if(blended) surfaces.push(blended);
  });
  return surfaces;
}

function buildThemeVariables(theme,mode,helpers){
  if(!theme || typeof theme!=='object' || !['light','dark'].includes(mode)) return {};
  const config=helpers || {};
  if(typeof config.contrastSafeColor!=='function' ||
      typeof config.contrastTextColor!=='function'){
    throw new TypeError('Theme variable generation requires contrast helpers');
  }
  const palette=theme[mode];
  if(!palette || typeof palette!=='object' || Array.isArray(palette)) return {};
  const defaultSurfaces=mode==='dark' ? ['#000000','#1C1C1E'] : ['#F2F2F7','#FFFFFF'];
  const surfaces=[
    THEME_HEX.test(palette.bg || '') ? palette.bg : defaultSurfaces[0],
    THEME_HEX.test(palette.card || '') ? palette.card : defaultSurfaces[1]
  ];
  const contrastMinimum={text:4.5,muted:4.5,blue:4.6,green:4.6,orange:3.2,red:4.5};
  const textSurfaces=surfaces.concat(themeTextSurfaces(surfaces[1],mode));
  const variables={};
  for(const key of THEME_COLOR_KEYS.concat(THEME_ALPHA_KEYS)){
    if(!palette[key]) continue;
    const contrastSurfaces=key==='text' ? textSurfaces : surfaces;
    variables['--'+key]=contrastMinimum[key]
      ? config.contrastSafeColor(palette[key],contrastSurfaces,contrastMinimum[key])
      : palette[key];
  }
  const visibleBlue=palette.blue
    ? config.contrastSafeColor(palette.blue,surfaces,contrastMinimum.blue) : null;
  const visibleGreen=palette.green
    ? config.contrastSafeColor(palette.green,surfaces,contrastMinimum.green) : null;
  if(visibleBlue) variables['--blue-foreground']=config.contrastTextColor(visibleBlue);
  if(visibleGreen){
    variables['--green-foreground']=config.contrastTextColor(visibleGreen);
    variables['--today-progress-count-color']=visibleGreen;
  }
  if(palette.gradColors && palette.gradColors.length>=2){
    const stops=palette.gradColors.map((color,index)=>
      color+' '+Math.round(index*100/(palette.gradColors.length-1))+'%'
    ).join(',');
    variables['--grad']='linear-gradient(135deg,'+stops+')';
  }
  return variables;
}

function resolveTheme(preference,prefersDark){
  if(preference==='light' || preference==='dark') return preference;
  return prefersDark ? 'dark' : 'light';
}

function sanitizeAppPreferences(parsed,themeSettings,sanitizeName){
  const source=parsed && typeof parsed==='object' && !Array.isArray(parsed) ? parsed : {};
  const cleanTheme=themeSettings && typeof themeSettings==='object'
    ? themeSettings : {themePreset:'default',customTheme:null};
  return {
    userName:typeof source.userName==='string'
      ? (typeof sanitizeName==='function' ? sanitizeName(source.userName) : source.userName) : '',
    theme:['system','light','dark'].includes(source.theme) ? source.theme : 'system',
    weekStart:[0,1].includes(source.weekStart) ? source.weekStart : 1,
    lastBackupAt:Number.isFinite(source.lastBackupAt)&&source.lastBackupAt>=0 ? source.lastBackupAt : null,
    accentColor:migrateAccent(source.accentColor),
    graceEnabled:!!source.graceEnabled,
    graceUsed:sanitizeGraceUsed(source.graceUsed),
    activityMigrationVersion:Number.isInteger(source.activityMigrationVersion) &&
      source.activityMigrationVersion>=1 ? 1 : 0,
    themePreset:cleanTheme.themePreset,
    customTheme:cleanTheme.customTheme,
    textSize:sanitizeTextSize(source.textSize),
    textSizeMode:sanitizeTextSizeMode(source.textSizeMode),
    hapticsEnabled:source.hapticsEnabled!==false
  };
}

function sanitizeThemeBootstrap(value,presets){
  if(!value || typeof value!=='object' || Array.isArray(value)) return null;
  const themeSettings=sanitizeThemeSettings(value.themePreset,value.customTheme,presets);
  return {
    theme:['system','light','dark'].includes(value.theme) ? value.theme : 'system',
    accentColor:migrateAccent(value.accentColor),
    themePreset:themeSettings.themePreset,
    customTheme:themeSettings.customTheme
  };
}

function themeBootstrapSnapshot(state){
  const source=state && typeof state==='object' ? state : {};
  return {
    theme:source.theme || 'system',
    accentColor:source.accentColor || '',
    themePreset:source.themePreset || 'default',
    customTheme:source.customTheme || null
  };
}

function defaultStatsPreferences(){
  return {
    monthlyCollapsed:true,
    yearlyCollapsed:true,
    weeklyCollapsed:true,
    categoriesCollapsed:true,
    sort:'attention'
  };
}

function sanitizeStatsPreferences(value){
  const output=defaultStatsPreferences();
  const source=value && typeof value==='object' && !Array.isArray(value) ? value : {};
  for(const key of STATS_DISCLOSURE_KEYS){
    const property=key+'Collapsed';
    if(typeof source[property]==='boolean') output[property]=source[property];
  }
  if(STATS_SORTS.includes(source.sort)) output.sort=source.sort;
  return output;
}

const MAX_VACATION_HISTORY=50;
const MAX_VACATION_HABITS=100;
const VACATION_ID_RE=/^[A-Za-z0-9_-]{1,64}$/;
const ISO_DATE_RE=/^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDateKey(value){
  if(typeof value!=='string' || !ISO_DATE_RE.test(value)) return false;
  const parts=value.split('-').map(Number);
  const year=parts[0],month=parts[1],day=parts[2];
  if(!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  const check=new Date(Date.UTC(year,month-1,day));
  return check.getUTCFullYear()===year &&
    (check.getUTCMonth()+1)===month &&
    check.getUTCDate()===day;
}

function sanitizeVacationHabitIds(value,validHabitIds){
  if(!Array.isArray(value)) return [];
  const validSet=validHabitIds instanceof Set
    ? validHabitIds
    : (Array.isArray(validHabitIds) ? new Set(validHabitIds) : null);
  const seen=new Set();
  const output=[];
  for(const item of value){
    if(output.length>=MAX_VACATION_HABITS) break;
    if(typeof item!=='string' || !VACATION_ID_RE.test(item)) continue;
    if(validSet && !validSet.has(item)) continue;
    if(seen.has(item)) continue;
    seen.add(item);
    output.push(item);
  }
  return output;
}

function defaultVacation(){
  return {
    active:false,
    startDate:null,
    endDate:null,
    habitIds:[],
    history:[]
  };
}

function sanitizeVacationHistory(value,validHabitIds){
  if(!Array.isArray(value)) return [];
  const output=[];
  for(const entry of value){
    if(output.length>=MAX_VACATION_HISTORY) break;
    if(!entry || typeof entry!=='object' || Array.isArray(entry)) continue;
    const startDate=isValidIsoDateKey(entry.startDate) ? entry.startDate : null;
    const endDate=isValidIsoDateKey(entry.endDate) ? entry.endDate : null;
    const habitIds=sanitizeVacationHabitIds(entry.habitIds,validHabitIds);
    if(!startDate || !endDate || endDate<startDate || !habitIds.length) continue;
    output.push({startDate,endDate,habitIds});
  }
  return output;
}

function sanitizeVacation(value,validHabitIds){
  const source=value && typeof value==='object' && !Array.isArray(value) ? value : {};
  const history=sanitizeVacationHistory(source.history,validHabitIds);
  const startDate=isValidIsoDateKey(source.startDate) ? source.startDate : null;
  const rawEndDate=isValidIsoDateKey(source.endDate) ? source.endDate : null;
  const endDate=startDate && rawEndDate && rawEndDate>=startDate ? rawEndDate : null;
  const habitIds=sanitizeVacationHabitIds(source.habitIds,validHabitIds);
  const active=Boolean(source.active && startDate && habitIds.length);
  if(!active){
    return {
      active:false,
      startDate:null,
      endDate:null,
      habitIds:[],
      history
    };
  }
  return {
    active:true,
    startDate,
    endDate,
    habitIds,
    history
  };
}

function appendVacationHistory(history,startDate,endDate,habitIds,validHabitIds){
  const cleanHistory=sanitizeVacationHistory(history,validHabitIds);
  const cleanIds=sanitizeVacationHabitIds(habitIds,validHabitIds);
  if(!isValidIsoDateKey(startDate) || !isValidIsoDateKey(endDate) ||
      endDate<startDate || !cleanIds.length){
    return cleanHistory;
  }
  const next=cleanHistory.concat({startDate,endDate,habitIds:cleanIds});
  return next.slice(Math.max(0,next.length-MAX_VACATION_HISTORY));
}

function reconcileExpiredVacation(vacation,todayKey,validHabitIds){
  const clean=sanitizeVacation(vacation,validHabitIds);
  if(!clean.active || !clean.endDate || !isValidIsoDateKey(todayKey) || todayKey<=clean.endDate){
    return {vacation:clean,changed:false};
  }
  const history=appendVacationHistory(
    clean.history,clean.startDate,clean.endDate,clean.habitIds,validHabitIds
  );
  return {
    vacation:{
      active:false,
      startDate:null,
      endDate:null,
      habitIds:[],
      history
    },
    changed:true
  };
}

function startOrUpdateVacation(vacation,options,validHabitIds){
  const clean=sanitizeVacation(vacation,validHabitIds);
  const input=options && typeof options==='object' ? options : {};
  const startDate=isValidIsoDateKey(input.startDate) ? input.startDate : null;
  const rawEnd=typeof input.endDate==='string' ? input.endDate.trim() : input.endDate;
  const endDate=rawEnd ? (isValidIsoDateKey(rawEnd) ? rawEnd : null) : null;
  const habitIds=sanitizeVacationHabitIds(input.habitIds,validHabitIds);
  if(!startDate) throw new TypeError('Vacation requires a valid start date');
  if(rawEnd && !endDate) throw new TypeError('Vacation end date must be valid');
  if(endDate && endDate<startDate) throw new RangeError('Vacation end date cannot precede start date');
  if(!habitIds.length) throw new RangeError('Vacation requires at least one habit');
  return {
    active:true,
    startDate,
    endDate,
    habitIds,
    history:clean.history
  };
}

function endVacation(vacation,todayKey,yesterdayKey,validHabitIds){
  const clean=sanitizeVacation(vacation,validHabitIds);
  if(!clean.active) return {vacation:clean,changed:false};
  let archiveEnd=yesterdayKey;
  if(clean.endDate && isValidIsoDateKey(todayKey) && clean.endDate<todayKey){
    archiveEnd=clean.endDate;
  }
  const history=isValidIsoDateKey(archiveEnd) && archiveEnd>=clean.startDate
    ? appendVacationHistory(clean.history,clean.startDate,archiveEnd,clean.habitIds,validHabitIds)
    : clean.history;
  return {
    vacation:{
      active:false,
      startDate:null,
      endDate:null,
      habitIds:[],
      history
    },
    changed:true
  };
}

function isVacationActiveOnDate(vacation,dateKey){
  if(!vacation || !vacation.active || !isValidIsoDateKey(dateKey)) return false;
  if(!isValidIsoDateKey(vacation.startDate) || dateKey<vacation.startDate) return false;
  if(isValidIsoDateKey(vacation.endDate) && dateKey>vacation.endDate) return false;
  return true;
}

function isHabitOnVacation(vacation,habit,dateKey,todayKey){
  if(!vacation || !habit || habit.archived || typeof habit.id!=='string') return false;
  if(!isValidIsoDateKey(dateKey)) return false;
  if(vacation.active && Array.isArray(vacation.habitIds) &&
      vacation.habitIds.includes(habit.id) &&
      isValidIsoDateKey(vacation.startDate) &&
      dateKey>=vacation.startDate){
    if(isValidIsoDateKey(vacation.endDate)){
      if(dateKey<=vacation.endDate) return true;
    }else if(!isValidIsoDateKey(todayKey) || dateKey<=todayKey){
      return true;
    }
  }
  if(Array.isArray(vacation.history)){
    for(const entry of vacation.history){
      if(!entry || !Array.isArray(entry.habitIds) || !entry.habitIds.includes(habit.id)) continue;
      if(isValidIsoDateKey(entry.startDate) && isValidIsoDateKey(entry.endDate) &&
          dateKey>=entry.startDate && dateKey<=entry.endDate){
        return true;
      }
    }
  }
  return false;
}

export const SettingsModel = Object.freeze({
  MAX_THEME_BOOTSTRAP_CHARS,
  TEXT_SIZE_OPTIONS,
  TEXT_SIZE_MODES,
  STATS_DISCLOSURE_KEYS,
  migrateAccent,
  sanitizeTextSize,
  textSizeOption,
  sanitizeTextSizeMode,
  sanitizeGraceUsed,
  validateTheme,
  sanitizeThemeSettings,
  THEME_VARIABLE_NAMES,
  buildThemeVariables,
  resolveTheme,
  sanitizeAppPreferences,
  sanitizeThemeBootstrap,
  themeBootstrapSnapshot,
  defaultStatsPreferences,
  sanitizeStatsPreferences,
  isValidIsoDateKey,
  defaultVacation,
  sanitizeVacation,
  reconcileExpiredVacation,
  startOrUpdateVacation,
  endVacation,
  isVacationActiveOnDate,
  isHabitOnVacation
});
