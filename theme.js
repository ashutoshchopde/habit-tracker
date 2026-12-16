(function(){
  function validateCustomTheme(raw){
    var hex = /^#[0-9A-Fa-f]{6}$/;
    var alpha = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(?:0?\.\d+|0|1)\s*)?\)$/;
    var colorKeys = ['bg','card','text','muted','blue','green','orange','red'];
    var alphaKeys = ['sep','fill','tabbar-bg'];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 40 ||
        !raw.light || !raw.dark || typeof raw.light !== 'object' || typeof raw.dark !== 'object' ||
        Array.isArray(raw.light) || Array.isArray(raw.dark)) return null;
    var out = { name: raw.name.trim(), light: {}, dark: {} };
    for (var modeIndex = 0; modeIndex < 2; modeIndex++){
      var mode = modeIndex === 0 ? 'light' : 'dark';
      for (var i = 0; i < colorKeys.length; i++){
        var color = raw[mode][colorKeys[i]];
        if (color === undefined) continue;
        if (typeof color !== 'string' || !hex.test(color)) return null;
        out[mode][colorKeys[i]] = color;
      }
      for (var j = 0; j < alphaKeys.length; j++){
        var alphaColor = raw[mode][alphaKeys[j]];
        if (alphaColor === undefined) continue;
        if (typeof alphaColor !== 'string' || (!hex.test(alphaColor) && !alpha.test(alphaColor))) return null;
        out[mode][alphaKeys[j]] = alphaColor;
      }
      var colors = raw[mode].gradColors;
      if (colors !== undefined){
        if (!Array.isArray(colors) || colors.length < 2 || colors.length > 4 ||
            !colors.every(function(color){ return typeof color === 'string' && hex.test(color); })) return null;
        out[mode].gradColors = colors.slice();
      }
      if (Object.keys(out[mode]).length === 0) return null;
    }
    return out;
  }
  function contrastTextColor(background){
    var match = /^#([0-9a-f]{6})$/i.exec(String(background || '').trim());
    if (!match) return '#FFFFFF';
    var hex = match[1];
    var channels = [0,2,4].map(function(offset){ return parseInt(hex.slice(offset,offset+2),16) / 255; });
    var linear = function(channel){
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    };
    var luminance = 0.2126*linear(channels[0]) + 0.7152*linear(channels[1]) + 0.0722*linear(channels[2]);
    return luminance > 0.179 ? '#000000' : '#FFFFFF';
  }
  function buildThemeCSS(theme){
    var css = [];
    ['light','dark'].forEach(function(mode){
      var p = theme[mode]; if (!p) return;
      var rules = [];
      ['bg','card','text','muted','blue','green','orange','red',
       'sep','fill','tabbar-bg'].forEach(function(k){
        if (p[k]) rules.push('--' + k + ':' + p[k] + ';');
      });
      if (p.blue) rules.push('--blue-foreground:' + contrastTextColor(p.blue) + ';');
      if (p.green) rules.push('--green-foreground:' + contrastTextColor(p.green) + ';');
      if (p.gradColors && p.gradColors.length >= 2) {
        var stops = p.gradColors.map(function(c, i){
          return c + ' ' + Math.round(i * 100 / (p.gradColors.length - 1)) + '%';
        }).join(',');
        rules.push('--grad:linear-gradient(135deg,' + stops + ');');
      }
      if (rules.length) {
        css.push(':root' + (mode === 'dark' ? '[data-theme="dark"]' : '[data-theme="light"]') + '{' + rules.join('') + '}');
      }
    });
    return css.join('\n');
  }
  try{
    var m = JSON.parse(localStorage.getItem('ht:meta:v1') || '{}');
    var pref = m.theme || 'system';
    var resolved = pref === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : pref;
    document.documentElement.setAttribute('data-theme', resolved);
    var preset = m.themePreset || 'default';
    if (preset === 'default') {
      if (typeof m.accentColor === 'string'
          && /^#[0-9A-Fa-f]{6}$/.test(m.accentColor)
          && m.accentColor.toLowerCase() !== '#007aff') {
        document.documentElement.style.setProperty('--blue', m.accentColor);
        document.documentElement.style.setProperty('--blue-foreground', contrastTextColor(m.accentColor));
      }
    } else {
      var theme = null;
      if (preset === 'custom') theme = validateCustomTheme(m.customTheme);
      else if (window.HABIT_THEMES && Object.prototype.hasOwnProperty.call(window.HABIT_THEMES, preset)) {
        theme = window.HABIT_THEMES[preset];
      }
      if (theme) {
        var style = document.createElement('style');
        style.id = 'theme-override';
        style.textContent = buildThemeCSS(theme);
        document.head.appendChild(style);
      }
    }
  } catch(e){}
})();
