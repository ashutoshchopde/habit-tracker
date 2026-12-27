'use strict';

function validate(dependencies){
  if(!dependencies || typeof dependencies!=='object' || Array.isArray(dependencies)){
    throw new TypeError('Settings controller dependencies are required');
  }
  const functions=[
    'getState','getSettingsServices','getThemeCatalog','getModalHost','scheduleFocus',
    'el','icon',
    'captureModalFocusRestore','showModal','hideModal','saveMeta','render',
    'showToast','showAppAlert','readThemeFile','getTextSizeOption',
    'supportsSystemTextSize','installShareSvg','sanitizeName',
    'currentThemeSurfaceColors','contrastSafeColor','contrastTextColor','getComputedStyleFn',
    'recordDiagnostic'
  ];
  for(const name of functions){
    if(typeof dependencies[name]!=='function'){
      throw new TypeError('Settings controller requires '+name);
    }
  }
  if(!dependencies.taxonomyModel ||
      typeof dependencies.taxonomyModel.sanitizeCustomCategories!=='function' ||
      typeof dependencies.taxonomyModel.validateCustomCategory!=='function' ||
      typeof dependencies.taxonomyModel.sanitizeCategory!=='function'){
    throw new TypeError('Settings controller requires the Habit Taxonomy model');
  }
  if(!dependencies.model ||
      typeof dependencies.model.sanitizeThemeSettings!=='function' ||
      typeof dependencies.model.validateTheme!=='function' ||
      typeof dependencies.model.buildThemeVariables!=='function' ||
      typeof dependencies.model.sanitizeTextSize!=='function' ||
      typeof dependencies.model.sanitizeTextSizeMode!=='function' ||
      typeof dependencies.model.migrateAccent!=='function' ||
      typeof dependencies.model.resolveTheme!=='function'){
    throw new TypeError('Settings controller requires the Settings model');
  }
  const viewNames=[
    'renderSettingsView','renderTextSizePicker','renderThemePresetPicker',
    'renderAccentPicker','renderNameForm','renderAppearancePicker',
    'renderWeekStartPicker','renderIOSInstallGuide'
  ];
  if(!dependencies.view || viewNames.some(name=>typeof dependencies.view[name]!=='function')){
    throw new TypeError('Settings controller requires all Settings view renderers');
  }
  if(!dependencies.documentRef || typeof dependencies.documentRef.createElement!=='function' ||
      !dependencies.documentRef.documentElement || !dependencies.windowRef){
    throw new TypeError('Settings controller requires browser document and window references');
  }
  if(!Array.isArray(dependencies.textSizeOptions) ||
      !Array.isArray(dependencies.accentColors)){
    throw new TypeError('Settings controller requires valid setting option arrays');
  }
}

export function createSettingsController(dependencies){
  validate(dependencies);
  const {
    model,taxonomyModel,view,getState,getSettingsServices,getThemeCatalog,getModalHost,
    documentRef,windowRef,getComputedStyleFn,
    captureModalFocusRestore,showModal,hideModal,saveMeta,render,showToast,
    showAppAlert,readThemeFile,getTextSizeOption,supportsSystemTextSize,
    installShareSvg,sanitizeName,currentThemeSurfaceColors,
    contrastSafeColor,contrastTextColor,recordDiagnostic,textSizeOptions,accentColors,
    todayDate,formatLocalDate,formatDate,makeAvatar,computeStreaks,typeLabels
  }=dependencies;

  let disposed=false;
  let importSequence=0;

  function ensureActive(){
    return !disposed;
  }

  function requireState(){
    const state=getState();
    if(!state || typeof state!=='object' || Array.isArray(state)){
      throw new TypeError('Settings controller state is unavailable');
    }
    return state;
  }

  function requireHost(){
    const host=getModalHost();
    if(!host || typeof host.appendChild!=='function'){
      throw new TypeError('Settings controller modal host is unavailable');
    }
    host.innerHTML='';
    return host;
  }

  function openSheet(renderer,context,initialFocus){
    if(!ensureActive()) return false;
    captureModalFocusRestore();
    const host=requireHost();
    const result=renderer(host,context);
    showModal(initialFocus);
    return result===undefined ? true : result;
  }

  function closeAndRender(){
    if(!ensureActive()) return false;
    hideModal();
    render();
    return true;
  }

  function resolveTheme(preference){
    const prefersDark=Boolean(windowRef.matchMedia &&
      windowRef.matchMedia('(prefers-color-scheme: dark)').matches);
    return model.resolveTheme(preference,prefersDark);
  }

  function applyTextSize(value,mode=requireState().textSizeMode){
    if(!ensureActive()) return false;
    const state=requireState();
    const selected=model.sanitizeTextSize(value);
    const selectedMode=model.sanitizeTextSizeMode(mode);
    state.textSize=selected;
    state.textSizeMode=selectedMode;
    documentRef.documentElement.setAttribute('data-text-size',selected);
    documentRef.documentElement.setAttribute('data-text-size-mode',selectedMode);
    return selected;
  }

  function refreshAccessibleAccent(){
    if(!ensureActive()) return false;
    const state=requireState();
    // Preset and custom themes own their --blue token. Accent overrides apply
    // only to the Default palette.
    if((state.themePreset || 'default')!=='default') return true;
    const root=documentRef.documentElement;
    const cleaned=model.migrateAccent(state.accentColor);
    if(cleaned){
      const visibleAccent=contrastSafeColor(cleaned,currentThemeSurfaceColors(),4.6);
      root.style.setProperty('--blue',visibleAccent);
      root.style.setProperty('--blue-foreground',contrastTextColor(visibleAccent));
    }else{
      root.style.removeProperty('--blue');
      root.style.removeProperty('--blue-foreground');
    }
    return true;
  }

  function themeSurfaceColor(mode){
    const root=documentRef.documentElement;
    const state=requireState();
    const previous=root.getAttribute('data-theme');
    const activeMode=resolveTheme(state.theme);
    root.setAttribute('data-theme',mode);
    applyThemeVariables(state.themePreset || 'default',mode);
    let color='';
    try{
      color=getComputedStyleFn(root).getPropertyValue('--bg').trim();
    }finally{
      if(previous===null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme',previous);
      applyThemeVariables(state.themePreset || 'default',activeMode);
      refreshAccessibleAccent();
    }
    return color || (mode==='dark' ? '#000000' : '#F2F2F7');
  }

  function syncThemeColor(){
    if(!ensureActive()) return false;
    const tags=Array.from(documentRef.querySelectorAll('meta[name="theme-color"]'));
    if(!tags.length) return false;
    const state=requireState();
    const lightMeta=tags.find(tag=>(tag.getAttribute('media') || '').includes('light')) || tags[0];
    const darkMeta=tags.find(tag=>(tag.getAttribute('media') || '').includes('dark')) || tags[1] || tags[0];
    const preference=state.theme || 'system';
    if(preference==='system' && lightMeta!==darkMeta){
      lightMeta.setAttribute('content',themeSurfaceColor('light'));
      lightMeta.setAttribute('media','(prefers-color-scheme: light)');
      darkMeta.setAttribute('content',themeSurfaceColor('dark'));
      darkMeta.setAttribute('media','(prefers-color-scheme: dark)');
      return true;
    }
    const resolved=resolveTheme(preference);
    const activeMeta=resolved==='dark' ? darkMeta : lightMeta;
    const inactiveMeta=resolved==='dark' ? lightMeta : darkMeta;
    activeMeta.setAttribute('content',themeSurfaceColor(resolved));
    activeMeta.removeAttribute('media');
    if(inactiveMeta!==activeMeta) inactiveMeta.setAttribute('media','not all');
    return true;
  }

  function applyTheme(preference){
    if(!ensureActive()) return false;
    const state=requireState();
    const previous=state.theme;
    state.theme=['system','light','dark'].includes(preference)?preference:'system';
    try{
      saveMeta();
    }catch(error){
      state.theme=previous;
      throw error;
    }
    const resolved=resolveTheme(state.theme);
    documentRef.documentElement.setAttribute('data-theme',resolved);
    applyThemeVariables(state.themePreset || 'default',resolved);
    refreshAccessibleAccent();
    syncThemeColor();
    return state.theme;
  }

  function applyAccent(color){
    if(!ensureActive()) return false;
    const state=requireState();
    const previous=state.accentColor;
    state.accentColor=model.migrateAccent(color);
    try{
      saveMeta();
    }catch(error){
      state.accentColor=previous;
      throw error;
    }
    refreshAccessibleAccent();
    return state.accentColor;
  }

  function validateTheme(raw){
    return model.validateTheme(raw);
  }

  function buildThemeVariables(theme,mode){
    return model.buildThemeVariables(theme,mode,{
      contrastSafeColor,
      contrastTextColor
    });
  }

  function sanitizeThemeSettings(presetId,customTheme){
    return model.sanitizeThemeSettings(presetId,customTheme,getThemeCatalog());
  }

  function applyThemeVariables(presetId,mode=resolveTheme(requireState().theme)){
    if(!ensureActive()) return false;
    const root=documentRef.documentElement;
    for(const name of model.THEME_VARIABLE_NAMES){
      root.style.removeProperty(name);
    }
    if(presetId==='default') return true;

    let theme=null;
    if(presetId==='custom') theme=validateTheme(requireState().customTheme);
    else{
      const catalog=getThemeCatalog();
      if(catalog && Object.prototype.hasOwnProperty.call(catalog,presetId)){
        theme=catalog[presetId];
      }
    }
    if(!theme) return false;
    const variables=buildThemeVariables(theme,mode);
    for(const [name,value] of Object.entries(variables)){
      root.style.setProperty(name,value);
    }
    return true;
  }

  function applyThemePreset(presetId){
    if(!ensureActive()) return false;
    const state=requireState();
    const previous={
      themePreset:state.themePreset,
      customTheme:state.customTheme,
      accentColor:state.accentColor
    };
    const settings=sanitizeThemeSettings(presetId,state.customTheme);
    state.themePreset=settings.themePreset;
    state.customTheme=settings.customTheme;
    if(state.themePreset!=='default') state.accentColor='';
    try{
      saveMeta();
    }catch(error){
      state.themePreset=previous.themePreset;
      state.customTheme=previous.customTheme;
      state.accentColor=previous.accentColor;
      applyThemeVariables(previous.themePreset,resolveTheme(state.theme));
      refreshAccessibleAccent();
      throw error;
    }
    applyThemeVariables(state.themePreset,resolveTheme(state.theme));
    refreshAccessibleAccent();
    syncThemeColor();
    render();
    return state.themePreset;
  }

  function setPreference(field,value,shouldRender=true){
    if(!ensureActive()) return false;
    const state=requireState();
    const previous=state[field];
    state[field]=value;
    try{
      saveMeta();
    }catch(error){
      state[field]=previous;
      throw error;
    }
    if(shouldRender) render();
    return true;
  }

  function setWeekStart(value){
    const number=Number(value);
    if(number!==0 && number!==1) return false;
    return setPreference('weekStart',number);
  }

  function setHapticsEnabled(value){
    return setPreference('hapticsEnabled',Boolean(value));
  }

  function setGraceEnabled(value){
    return setPreference('graceEnabled',Boolean(value));
  }

  function setUserName(value){
    return setPreference('userName',sanitizeName(value),false);
  }

  function addHabitCategory(value){
    if(!ensureActive()) return false;
    const state=requireState();
    const result=taxonomyModel.validateCustomCategory(value,state.customCategories);
    if(!result.valid){
      const message=result.error==='duplicate-category'
        ?'That category already exists.'
        :result.error==='category-limit'
          ?'You can add up to '+taxonomyModel.MAX_CUSTOM_CATEGORIES+' custom categories.'
          :'Use a name of up to '+taxonomyModel.MAX_CATEGORY_LENGTH+' letters or numbers.';
      showToast(message);
      return false;
    }
    const previous=state.customCategories;
    state.customCategories=result.categories;
    try{
      saveMeta();
    }catch{
      state.customCategories=previous;
      recordDiagnostic('storage-write-failed');
      showToast('Category could not be saved. Your existing categories were preserved.');
      return false;
    }
    render();
    showToast('Category added');
    return true;
  }

  function removeHabitCategory(value){
    if(!ensureActive()) return false;
    const state=requireState();
    const current=taxonomyModel.sanitizeCustomCategories(state.customCategories);
    const category=current.find(item=>item===value);
    if(!category) return false;
    const inUse=Array.isArray(state.habits) && state.habits.some(habit=>
      habit && taxonomyModel.sanitizeCategory(habit.category,current)===category
    );
    if(inUse){
      showToast('Move habits to another category before removing it.');
      return false;
    }
    const previous=state.customCategories;
    state.customCategories=current.filter(item=>item!==category);
    try{
      saveMeta();
    }catch{
      state.customCategories=previous;
      recordDiagnostic('storage-write-failed');
      showToast('Category could not be removed. Your existing categories were preserved.');
      return false;
    }
    render();
    showToast('Category removed');
    return true;
  }

  function setTextSize(value,mode){
    if(!ensureActive()) return false;
    const state=requireState();
    const previous={textSize:state.textSize,textSizeMode:state.textSizeMode};
    applyTextSize(value,mode);
    try{
      saveMeta();
    }catch(_error){
      state.textSize=previous.textSize;
      state.textSizeMode=previous.textSizeMode;
      documentRef.documentElement.setAttribute('data-text-size',model.sanitizeTextSize(previous.textSize));
      documentRef.documentElement.setAttribute('data-text-size-mode',model.sanitizeTextSizeMode(previous.textSizeMode));
      showToast('Text size could not be saved. Your previous setting was restored.');
      return false;
    }
    return true;
  }

  function openTextSizePicker(){
    if(!ensureActive()) return false;
    const context={
      el:dependencies.el,
      options:textSizeOptions,
      systemSupported:supportsSystemTextSize(),
      textSizeOption:getTextSizeOption,
      getSelection:()=>{
        const state=requireState();
        return {textSize:state.textSize,textSizeMode:state.textSizeMode};
      },
      onSelectSystem:()=>setTextSize(requireState().textSize,'system'),
      onSelectSize:value=>setTextSize(value,'manual'),
      onDone:()=>{
        if(!ensureActive()) return false;
        closeAndRender();
        const row=documentRef.getElementById('setting-text-size');
        if(row) row.focus();
      }
    };
    return openSheet(view.renderTextSizePicker,context);
  }

  function openThemePresetPicker(){
    if(!ensureActive()) return false;
    const state=requireState();
    return openSheet(view.renderThemePresetPicker,{
      el:dependencies.el,
      icon:dependencies.icon,
      themes:getThemeCatalog() || {},
      themePreset:state.themePreset,
      customTheme:state.customTheme,
      onClose:()=>{if(ensureActive()) hideModal();},
      onSelect:presetId=>{
        if(!ensureActive()) return;
        applyThemePreset(presetId);
        hideModal();
      },
      onImport:importThemeJSON,
      onRemove:removeCustomTheme
    });
  }

  function removeCustomTheme(){
    if(!ensureActive()) return false;
    const state=requireState();
    const previous={customTheme:state.customTheme,themePreset:state.themePreset};
    state.customTheme=null;
    if(state.themePreset==='custom') state.themePreset='default';
    try{
      saveMeta();
    }catch(error){
      state.customTheme=previous.customTheme;
      state.themePreset=previous.themePreset;
      throw error;
    }
    applyThemeVariables(state.themePreset,resolveTheme(state.theme));
    refreshAccessibleAccent();
    syncThemeColor();
    hideModal();
    render();
    showToast('Custom theme removed');
    return true;
  }

  async function importThemeFile(file){
    if(!ensureActive() || !file) return false;
    const size=file.size;
    if(!Number.isFinite(size) || size<0 || size>50*1024){
      await showAppAlert('Theme file too large (max 50KB).',{title:'Theme file too large'});
      return false;
    }
    const sequence=++importSequence;
    let parsed;
    try{
      const source=await readThemeFile(file);
      if(!ensureActive() || sequence!==importSequence) return false;
      parsed=JSON.parse(String(source));
      const clean=validateTheme(parsed);
      if(!clean) throw new Error('Invalid theme schema');
      const state=requireState();
      const previous={
        customTheme:state.customTheme,
        themePreset:state.themePreset,
        accentColor:state.accentColor
      };
      state.customTheme=clean;
      state.themePreset='custom';
      state.accentColor='';
      try{
        saveMeta();
      }catch(error){
        state.customTheme=previous.customTheme;
        state.themePreset=previous.themePreset;
        state.accentColor=previous.accentColor;
        throw error;
      }
      applyThemeVariables('custom',resolveTheme(state.theme));
      syncThemeColor();
      hideModal();
      render();
      showToast('Theme "'+clean.name+'" applied');
      return true;
    }catch(_error){
      if(!ensureActive() || sequence!==importSequence) return false;
      recordDiagnostic('app-preferences-read-failed');
      await showAppAlert(
        'The theme file could not be imported. Your current theme was not changed.',
        {title:'Theme import failed'}
      );
      return false;
    }
  }

  function importThemeJSON(){
    if(!ensureActive()) return false;
    const input=documentRef.createElement('input');
    input.type='file';
    input.accept='application/json';
    input.addEventListener('change',()=>{
      const file=input.files && input.files[0];
      if(file) void importThemeFile(file);
    });
    input.click();
    return true;
  }

  function openAccentPicker(){
    if(!ensureActive()) return false;
    const state=requireState();
    return openSheet(view.renderAccentPicker,{
      el:dependencies.el,
      colors:accentColors,
      currentColor:state.accentColor,
      onClose:()=>{if(ensureActive()) hideModal();},
      onApply:async value=>{
        if(!ensureActive()) return false;
        if(typeof value!=='string' || !/^#[0-9A-Fa-f]{6}$/.test(value)){
          await showAppAlert('Use #RRGGBB',{title:'Invalid accent color'});
          if(!ensureActive()) return false;
          return false;
        }
        if(!ensureActive()) return false;
        applyAccent(value);
        hideModal();
        render();
        return true;
      },
      onReset:()=>{
        if(!ensureActive()) return false;
        applyAccent('');
        hideModal();
        render();
      }
    });
  }

  function openNameForm(){
    if(!ensureActive()) return false;
    const state=requireState();
    const input=openSheet(view.renderNameForm,{
      el:dependencies.el,
      value:state.userName,
      onCancel:()=>{if(ensureActive()) hideModal();},
      onSave:value=>{
        if(!ensureActive()) return false;
        setPreference('userName',sanitizeName(value),false);
        hideModal();
        render();
      }
    });
    if(input && typeof input.focus==='function'){
      dependencies.scheduleFocus(()=>{if(ensureActive()) input.focus();},60);
    }
    return Boolean(input);
  }

  function openAppearancePicker(){
    if(!ensureActive()) return false;
    return openSheet(view.renderAppearancePicker,{
      el:dependencies.el,
      icon:dependencies.icon,
      value:requireState().theme,
      onClose:()=>{if(ensureActive()) hideModal();},
      onSelect:value=>{
        if(!ensureActive()) return false;
        applyTheme(value);
        hideModal();
        render();
      }
    });
  }

  function openWeekStartPicker(){
    if(!ensureActive()) return false;
    return openSheet(view.renderWeekStartPicker,{
      el:dependencies.el,
      icon:dependencies.icon,
      value:requireState().weekStart,
      onClose:()=>{if(ensureActive()) hideModal();},
      onSelect:value=>{
        if(!ensureActive()) return false;
        setWeekStart(value);
        hideModal();
      }
    });
  }

  function openIOSInstallGuide(){
    if(!ensureActive()) return false;
    return openSheet(view.renderIOSInstallGuide,{
      el:dependencies.el,
      installShareSvg,
      onClose:()=>{if(ensureActive()) hideModal();}
    });
  }

  function localDateKey(date){
    if(typeof formatLocalDate==='function') return formatLocalDate(date);
    return date.getFullYear()+'-'+
      String(date.getMonth()+1).padStart(2,'0')+'-'+
      String(date.getDate()).padStart(2,'0');
  }

  function currentToday(){
    const base=typeof todayDate==='function' ? new Date(todayDate()) : new Date();
    base.setHours(0,0,0,0);
    return base;
  }

  function saveVacation(payload){
    if(!ensureActive()) return false;
    const state=requireState();
    const activeHabits=(Array.isArray(state.habits) ? state.habits : []).filter(habit=>habit && !habit.archived);
    const validIds=new Set(activeHabits.map(habit=>habit.id));
    const previous=state.vacation;
    const next=model.startOrUpdateVacation(state.vacation,payload,validIds);
    state.vacation=next;
    try{
      saveMeta();
    }catch(error){
      state.vacation=previous;
      throw error;
    }
    hideModal();
    render();
    const count=next.habitIds.length;
    showToast('Vacation saved · '+count+' habit'+(count===1?'':'s')+' paused');
    return next;
  }

  function endVacation(){
    if(!ensureActive()) return false;
    const state=requireState();
    const allIds=new Set((Array.isArray(state.habits) ? state.habits : [])
      .filter(habit=>habit && typeof habit.id==='string')
      .map(habit=>habit.id));
    const today=currentToday();
    const yesterday=new Date(today);
    yesterday.setDate(yesterday.getDate()-1);
    const previous=state.vacation;
    const result=model.endVacation(
      state.vacation,localDateKey(today),localDateKey(yesterday),allIds
    );
    if(!result.changed) return false;
    state.vacation=result.vacation;
    try{
      saveMeta();
    }catch(error){
      state.vacation=previous;
      throw error;
    }
    hideModal();
    render();
    showToast('Welcome back · Vacation ended');
    return result.vacation;
  }

  function openVacationSheet(){
    if(!ensureActive() || typeof view.renderVacationSheet!=='function') return false;
    const state=requireState();
    const today=currentToday();
    const todayKey=localDateKey(today);
    const habits=(Array.isArray(state.habits) ? state.habits : []).filter(habit=>habit && !habit.archived);
    const validIds=new Set(habits.map(habit=>habit.id));
    const vacation=typeof model.sanitizeVacation==='function'
      ? model.sanitizeVacation(state.vacation,validIds)
      : state.vacation;
    return openSheet(view.renderVacationSheet,{
      el:dependencies.el,
      makeAvatar,
      typeLabels:typeLabels || {},
      habits,
      vacation,
      todayKey,
      getStreak:typeof computeStreaks==='function'
        ? habit=>computeStreaks(habit,today).current
        : undefined,
      onSave:saveVacation,
      onEnd:endVacation,
      onCancel:()=>{if(ensureActive()) hideModal();}
    },'#vacation-start-date');
  }

  function renderSettings(mount){
    if(!ensureActive()) return false;
    if(!mount || typeof mount.appendChild!=='function'){
      throw new TypeError('Settings controller requires a view mount');
    }
    const services=getSettingsServices();
    if(!services || typeof services!=='object' || Array.isArray(services)){
      throw new TypeError('Settings controller requires Settings view services');
    }
    return view.renderSettingsView(mount,{
      ...services,
      state:requireState(),
      openNameForm,
      applyTheme,
      rerender:render,
      openThemePresetPicker,
      openTextSizePicker,
      textSizeOption:getTextSizeOption,
      setWeekStart,
      setHapticsEnabled,
      setGraceEnabled,
      addHabitCategory,
      removeHabitCategory,
      openAccentPicker,
      openVacationSheet,
      formatDate
    });
  }

  function dispose(){
    if(disposed) return false;
    disposed=true;
    importSequence++;
    return true;
  }

  return Object.freeze({
    renderSettings,
    applyTheme,
    applyAccent,
    applyTextSize,
    refreshAccessibleAccent,
    syncThemeColor,
    resolveTheme,
    validateTheme,
    buildThemeVariables,
    sanitizeThemeSettings,
    applyThemeVariables,
    applyThemePreset,
    openTextSizePicker,
    openThemePresetPicker,
    importThemeJSON,
    importThemeFile,
    removeCustomTheme,
    openNameForm,
    openAccentPicker,
    openAppearancePicker,
    openWeekStartPicker,
    openIOSInstallGuide,
    openVacationSheet,
    saveVacation,
    endVacation,
    setWeekStart,
    setHapticsEnabled,
    setGraceEnabled,
    setUserName,
    addHabitCategory,
    removeHabitCategory,
    dispose,
    get isDisposed(){return disposed;}
  });
}
