(function(){
  function validateCustomTheme(raw){
    const hex = /^#[0-9A-Fa-f]{6}$/;
    const alpha = /^rgba?\(\s*(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\s*(,\s*(?:0?\.\d+|0|1)\s*)?\)$/;
    const colorKeys = ['bg','card','text','muted','blue','green','orange','red'];
    const alphaKeys = ['sep','fill','tabbar-bg'];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 40 ||
        !raw.light || !raw.dark || typeof raw.light !== 'object' || typeof raw.dark !== 'object' ||
        Array.isArray(raw.light) || Array.isArray(raw.dark)) return null;
    const out = { name: raw.name.trim(), light: {}, dark: {} };
    for (let modeIndex = 0; modeIndex < 2; modeIndex++){
      const mode = modeIndex === 0 ? 'light' : 'dark';
      for (let i = 0; i < colorKeys.length; i++){
        const color = raw[mode][colorKeys[i]];
        if (color === undefined) continue;
        if (typeof color !== 'string' || !hex.test(color)) return null;
        out[mode][colorKeys[i]] = color;
      }
      for (let j = 0; j < alphaKeys.length; j++){
        const alphaColor = raw[mode][alphaKeys[j]];
        if (alphaColor === undefined) continue;
        if (typeof alphaColor !== 'string' || (!hex.test(alphaColor) && !alpha.test(alphaColor))) return null;
        out[mode][alphaKeys[j]] = alphaColor;
      }
      const colors = raw[mode].gradColors;
      if (colors !== undefined){
        if (!Array.isArray(colors) || colors.length < 2 || colors.length > 4 ||
            !colors.every(function(color){ return typeof color === 'string' && hex.test(color); })) return null;
        out[mode].gradColors = colors.slice();
      }
      if (Object.keys(out[mode]).length === 0) return null;
    }
    return out;
  }
  function relativeLuminance(hex){
    const match = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!match) return null;
    const channels = [0,2,4].map(function(offset){ return parseInt(match[1].slice(offset,offset+2),16) / 255; });
    const linear = function(channel){
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    };
    return 0.2126*linear(channels[0]) + 0.7152*linear(channels[1]) + 0.0722*linear(channels[2]);
  }
  function colorContrastRatio(first,second){
    const one = relativeLuminance(first), two = relativeLuminance(second);
    if (one === null || two === null) return 0;
    const values = [one,two].sort(function(a,b){ return b-a; });
    return (values[0] + 0.05) / (values[1] + 0.05);
  }
  function contrastTextColor(background){
    const luminance = relativeLuminance(background);
    if (luminance === null) return '#FFFFFF';
    return luminance > 0.179 ? '#000000' : '#FFFFFF';
  }
  function contrastSafeColor(color,surfaces,minimum){
    const match = /^#([0-9a-f]{6})$/i.exec(String(color || '').trim());
    const validSurfaces = Array.isArray(surfaces)
      ? surfaces.filter(function(surface){ return /^#[0-9a-f]{6}$/i.test(String(surface || '').trim()); })
      : [];
    if (!match || validSurfaces.length === 0) return color;
    const original = '#' + match[1].toUpperCase();
    const passes = function(candidate){
      return validSurfaces.every(function(surface){ return colorContrastRatio(candidate,surface) >= minimum; });
    };
    if (passes(original)) return original;
    const source = [0,2,4].map(function(offset){ return parseInt(original.slice(offset+1,offset+3),16); });
    const candidates = [];
    [0,255].forEach(function(target){
      for (let step = 1; step <= 1000; step++){
        const amount = step / 1000;
        const candidate = '#' + source.map(function(channel){
          return Math.round(channel*(1-amount)+target*amount).toString(16).padStart(2,'0');
        }).join('').toUpperCase();
        if (!passes(candidate)) continue;
        const next = [0,2,4].map(function(offset){ return parseInt(candidate.slice(offset+1,offset+3),16); });
        const distance = Math.sqrt(source.reduce(function(sum,channel,index){
          return sum + Math.pow(channel-next[index],2);
        },0));
        candidates.push({color:candidate,distance:distance});
        break;
      }
    });
    if (candidates.length){
      candidates.sort(function(a,b){ return a.distance-b.distance; });
      return candidates[0].color;
    }
    const worst = function(candidate){
      return Math.min.apply(null,validSurfaces.map(function(surface){ return colorContrastRatio(candidate,surface); }));
    };
    return worst('#000000') >= worst('#FFFFFF') ? '#000000' : '#FFFFFF';
  }
  const themeVariableNames = [
    '--bg','--card','--text','--muted','--blue','--green','--orange','--red',
    '--sep','--fill','--tabbar-bg','--blue-foreground','--green-foreground',
    '--today-progress-count-color','--grad'
  ];
  function mixHexColors(foreground,background,amount){
    const parse = color => /^#[0-9a-f]{6}$/i.test(color || '')
      ? [0,2,4].map(offset=>parseInt(color.slice(offset+1,offset+3),16))
      : null;
    const front=parse(foreground),back=parse(background);
    if(!front || !back) return null;
    return '#'+front.map((value,index)=>
      Math.round(value*amount+back[index]*(1-amount)).toString(16).padStart(2,'0')
    ).join('').toUpperCase();
  }
  function themeTextSurfaces(card,mode){
    const categoryColors=mode==='dark'
      ? ['#425A78','#48634A','#5C4C75','#4D5275','#3D665B','#755A43','#4F4F52']
      : ['#B8CBE5','#BFD8BE','#D0C2E7','#C1C4E2','#B9DCD2','#E7C6AA','#C6C6C6'];
    const overlays=[
      ['#FF9500',0.15],['#34C759',0.15],['#FF3B30',0.15],['#FF9500',0.25]
    ];
    const surfaces=categoryColors.map(color=>mixHexColors(color,card,0.34)).filter(Boolean);
    overlays.forEach(([color,amount])=>{
      const blended=mixHexColors(color,card,amount);
      if(blended) surfaces.push(blended);
    });
    return surfaces;
  }
  function buildThemeVariables(theme,mode){
    const p=theme && theme[mode];
    if(!p || typeof p!=='object') return {};
    const defaults=mode==='dark' ? ['#000000','#1C1C1E'] : ['#F2F2F7','#FFFFFF'];
    const surfaces=[
      /^#[0-9a-f]{6}$/i.test(p.bg || '') ? p.bg : defaults[0],
      /^#[0-9a-f]{6}$/i.test(p.card || '') ? p.card : defaults[1]
    ];
    const minimum={text:4.5,muted:4.5,blue:4.6,green:4.6,orange:3.2,red:4.5};
    const textSurfaces=surfaces.concat(themeTextSurfaces(surfaces[1],mode));
    const variables={};
    ['bg','card','text','muted','blue','green','orange','red','sep','fill','tabbar-bg'].forEach(key=>{
      if(!p[key]) return;
      variables['--'+key]=minimum[key]
        ? contrastSafeColor(p[key],key==='text'?textSurfaces:surfaces,minimum[key])
        : p[key];
    });
    const visibleBlue=p.blue ? contrastSafeColor(p.blue,surfaces,minimum.blue) : null;
    const visibleGreen=p.green ? contrastSafeColor(p.green,surfaces,minimum.green) : null;
    if(visibleBlue) variables['--blue-foreground']=contrastTextColor(visibleBlue);
    if(visibleGreen){
      variables['--green-foreground']=contrastTextColor(visibleGreen);
      variables['--today-progress-count-color']=visibleGreen;
    }
    if(p.gradColors && p.gradColors.length>=2){
      const stops=p.gradColors.map((color,index)=>
        color+' '+Math.round(index*100/(p.gradColors.length-1))+'%'
      ).join(',');
      variables['--grad']='linear-gradient(135deg,'+stops+')';
    }
    return variables;
  }
  function applyThemeVariables(theme,mode){
    const root=document.documentElement;
    themeVariableNames.forEach(name=>root.style.removeProperty(name));
    if(!theme) return;
    const variables=buildThemeVariables(theme,mode);
    Object.keys(variables).forEach(name=>root.style.setProperty(name,variables[name]));
  }

  const MAX_THEME_BOOTSTRAP_CHARS = 8192;
  try{
    let rawSettings = '{}';
    try {
      const candidate = localStorage.getItem('ht:theme:v1');
      if (typeof candidate === 'string') rawSettings = candidate;
    } catch { /* Appearance preferences are optional when storage is unavailable. */ }

    let stored = {};
    let invalidStoredSettings = rawSettings.length > MAX_THEME_BOOTSTRAP_CHARS;
    if (!invalidStoredSettings){
      try {
        const parsed = JSON.parse(rawSettings);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed;
        else invalidStoredSettings = true;
      } catch {
        invalidStoredSettings = true;
      }
    }

    const pref = ['system','light','dark'].includes(stored.theme) ? stored.theme : 'system';
    const accentColor = typeof stored.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(stored.accentColor)
      ? stored.accentColor : '';
    const resolved = pref === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : pref;
    document.documentElement.setAttribute('data-theme', resolved);

    let preset = typeof stored.themePreset === 'string' && stored.themePreset
      ? stored.themePreset : 'default';
    let theme = null;
    let customTheme = null;
    if (preset === 'custom'){
      customTheme = validateCustomTheme(stored.customTheme);
      theme = customTheme;
    }else if (preset !== 'default' && window.HABIT_THEMES &&
        typeof window.HABIT_THEMES === 'object' &&
        Object.prototype.hasOwnProperty.call(window.HABIT_THEMES,preset)) {
      theme = window.HABIT_THEMES[preset];
    }
    // Only a known preset or a fully validated custom palette may leave the
    // default state. Untrusted values are strings/records, never CSS source.
    if (preset !== 'default' && !theme){
      preset = 'default';
      customTheme = null;
    }
    if (preset !== 'custom') customTheme = null;

    // This cache is intentionally outside the device vault because it stores
    // appearance only. Canonicalize its complete schema so arbitrary fields,
    // secrets and oversized payloads are never retained by the bootstrap.
    const canonicalSettings = {
      theme:pref,
      accentColor,
      themePreset:preset,
      customTheme
    };
    const canonicalRaw = JSON.stringify(canonicalSettings);
    if (invalidStoredSettings || rawSettings !== canonicalRaw){
      try {
        localStorage.setItem('ht:theme:v1',canonicalRaw);
      } catch { /* Theme preference normalization is best-effort when storage is unavailable. */ }
    }

    if (preset === 'default') {
      applyThemeVariables(null,resolved);
      if (accentColor && accentColor.toLowerCase() !== '#007aff') {
        const defaultSurfaces = resolved === 'dark' ? ['#000000','#1C1C1E'] : ['#F2F2F7','#FFFFFF'];
        const visibleAccent = contrastSafeColor(accentColor,defaultSurfaces,4.6);
        document.documentElement.style.setProperty('--blue', visibleAccent);
        document.documentElement.style.setProperty('--blue-foreground', contrastTextColor(visibleAccent));
      }
    } else {
      applyThemeVariables(theme,resolved);
    }

  }catch { /* Early theme bootstrap must not prevent the app from starting. */ }
})();
