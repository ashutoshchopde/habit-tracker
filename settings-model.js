(function(global){
  'use strict';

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
  const THEME_ALPHA=/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(?:0?\.\d+|0|1)\s*)?\)$/;
  const THEME_COLOR_KEYS=Object.freeze(['bg','card','text','muted','blue','green','orange','red']);
  const THEME_ALPHA_KEYS=Object.freeze(['sep','fill','tabbar-bg']);
  const STATS_SORTS=Object.freeze(['attention','highest','name']);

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
      if(typeof key==='string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(key)){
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
            (!THEME_HEX.test(value) && !THEME_ALPHA.test(value)))) return null;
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

  function buildThemeStyle(theme,helpers){
    if(!theme || typeof theme!=='object') return '';
    const config=helpers || {};
    if(typeof config.contrastSafeColor!=='function' ||
        typeof config.contrastTextColor!=='function'){
      throw new TypeError('Theme style generation requires contrast helpers');
    }
    const css=[];
    for(const mode of ['light','dark']){
      const palette=theme[mode];
      if(!palette) continue;
      const rules=[];
      const defaultSurfaces=mode==='dark' ? ['#000000','#1C1C1E'] : ['#F2F2F7','#FFFFFF'];
      const surfaces=[
        THEME_HEX.test(palette.bg || '') ? palette.bg : defaultSurfaces[0],
        THEME_HEX.test(palette.card || '') ? palette.card : defaultSurfaces[1]
      ];
      const contrastMinimum={text:4.5,muted:4.5,blue:4.6,green:4.6,orange:3.2,red:4.5};
      const textSurfaces=surfaces.concat(themeTextSurfaces(surfaces[1],mode));
      for(const key of THEME_COLOR_KEYS.concat(THEME_ALPHA_KEYS)){
        if(!palette[key]) continue;
        const contrastSurfaces=key==='text' ? textSurfaces : surfaces;
        const value=contrastMinimum[key]
          ? config.contrastSafeColor(palette[key],contrastSurfaces,contrastMinimum[key])
          : palette[key];
        rules.push('--'+key+':'+value+';');
      }
      const visibleBlue=palette.blue
        ? config.contrastSafeColor(palette.blue,surfaces,contrastMinimum.blue) : null;
      const visibleGreen=palette.green
        ? config.contrastSafeColor(palette.green,surfaces,contrastMinimum.green) : null;
      if(visibleBlue) rules.push('--blue-foreground:'+config.contrastTextColor(visibleBlue)+';');
      if(visibleGreen){
        rules.push('--green-foreground:'+config.contrastTextColor(visibleGreen)+';');
        rules.push('--today-progress-count-color:'+visibleGreen+';');
      }
      if(palette.gradColors && palette.gradColors.length>=2){
        const stops=palette.gradColors.map((color,index)=>
          color+' '+Math.round(index*100/(palette.gradColors.length-1))+'%'
        ).join(',');
        rules.push('--grad:linear-gradient(135deg,'+stops+');');
      }
      if(rules.length){
        css.push(':root'+(mode==='dark' ? '[data-theme="dark"]' : '[data-theme="light"]')+
          '{'+rules.join('')+'}');
      }
    }
    return css.join('\n');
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
      lastBackupAt:typeof source.lastBackupAt==='number' ? source.lastBackupAt : null,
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

  global.SettingsModel=Object.freeze({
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
    buildThemeStyle,
    resolveTheme,
    sanitizeAppPreferences,
    sanitizeThemeBootstrap,
    themeBootstrapSnapshot,
    defaultStatsPreferences,
    sanitizeStatsPreferences
  });
})(typeof window!=='undefined' ? window : globalThis);
