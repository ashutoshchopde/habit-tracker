import { isHexColor,setHexColorStyle } from '../utils/view-style.mjs';
import { HabitTaxonomyModel } from '../models/habit-taxonomy-model.mjs';
/**
 * Render the Settings view using explicit application dependencies.
 *
 * The view owns its DOM composition and local control factories. The app
 * controller supplies state and commands, keeping persistence and domain
 * behavior outside this presentation module.
 */
export function renderSettingsView(view, context) {
  if (!view || !context || !context.state) {
    throw new TypeError('Settings view requires a mount element and application context');
  }
  const requiredCommands = [
    'el', 'icon', 'openNameForm', 'applyTheme', 'rerender',
    'openThemePresetPicker', 'openTextSizePicker', 'textSizeOption',
    'supportsHaptics', 'setWeekStart', 'setHapticsEnabled', 'setGraceEnabled', 'openAccentPicker', 'getBackupHealth',
    'formatDateTime', 'formatBackupSize', 'openExportSheet', 'exportWidgetSnapshot', 'openScriptableInstaller', 'downloadScriptableSetup', 'importData',
    'exportCSV', 'restoreAutoBackup', 'openDeviceDataProtection',
    'eraseAllDataOnThisDevice', 'loadSampleData', 'openPackPicker',
    'installState', 'triggerInstall', 'openPrivacy',
    'openCustomListManager','getCustomListSummary','addHabitCategory','removeHabitCategory'
  ];
  const missingCommand = requiredCommands.find(name => typeof context[name] !== 'function');
  if (missingCommand) {
    throw new TypeError('Settings view requires the ' + missingCommand + ' command');
  }

  const {
    state,
    el,
    icon,
    openNameForm,
    applyTheme,
    rerender,
    openThemePresetPicker,
    openTextSizePicker,
    textSizeOption,
    supportsHaptics,
    setWeekStart,
    setHapticsEnabled,
    setGraceEnabled,
    openAccentPicker,
    getBackupHealth,
    formatDateTime,
    formatBackupSize,
    openExportSheet,
    exportWidgetSnapshot,
    openScriptableInstaller,
    downloadScriptableSetup,
    importData,
    exportCSV,
    restoreAutoBackup,
    openDeviceDataProtection,
    eraseAllDataOnThisDevice,
    loadSampleData,
    openPackPicker,
    installState,
    triggerInstall,
    openPrivacy,
    openCustomListManager,
    getCustomListSummary,
    addHabitCategory,
    removeHabitCategory,
    openVacationSheet,
    formatDate,
    habitThemes,
    vaultEnabled,
    appVersion
  } = context;

  const mkRow = (title, sub, fn, id) => {
    const row = el('button', {
      class: 'grouped-row settings-disclosure-row',
      type: 'button'
    });
    if (id) row.id = id;
    row.appendChild(el('span', { class: 'settings-row-copy' },
      el('span', { class: 'settings-row-title' }, title),
      el('span', { class: 'settings-row-value' }, sub || '')));
    row.appendChild(icon('chevron-right'));
    row.onclick = fn;
    return row;
  };

  const mkSelectRow = (title, options, value, onChange) => {
    const row = el('div', { class: 'grouped-row settings-select-row' });
    row.appendChild(el('span', { class: 'settings-row-copy' },
      el('span', { class: 'settings-row-title' }, title)));
    const select = el('select', {
      class: 'settings-inline-select',
      'aria-label': title
    });
    for (const option of options) {
      select.appendChild(el('option', { value: option.value }, option.label));
    }
    select.value = String(value);
    select.addEventListener('change', () => onChange(select.value));
    row.appendChild(select);
    return row;
  };

  const mkSwitchRow = (title, value, description, onChange, disabled = false) => {
    const row = el('div', { class: 'grouped-row settings-switch-row' });
    row.appendChild(el('span', { class: 'settings-row-copy' },
      el('span', { class: 'settings-row-title' }, title),
      el('span', { class: 'settings-row-value' }, description || '')));
    const control = el('input', {
      type: 'checkbox',
      role: 'switch',
      'aria-label': title,
      class: 'settings-switch',
      ...(disabled ? { disabled: true } : {})
    });
    control.checked = Boolean(value);
    control.addEventListener('change', () => onChange(control.checked));
    const hitArea = el('label', { class: 'settings-switch-hit-area' });
    hitArea.appendChild(control);
    row.appendChild(hitArea);
    return row;
  };

  view.appendChild(el('div', {
    class: 'section-header settings-section-header'
  }, 'Personalize'));
  const gp = el('div', { class: 'grouped settings-grouped' });

  gp.appendChild(mkRow(state.userName || 'Your Name',
    state.userName ? 'Tap to change' : 'Get a personalized greeting',
    openNameForm));
  gp.appendChild(mkSelectRow('Appearance', [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' }
  ], state.theme || 'system', value => {
    applyTheme(value);
    rerender();
  }));

  const presetName = state.themePreset === 'custom'
    ? ((state.customTheme && state.customTheme.name) || 'Custom')
    : state.themePreset === 'default'
      ? 'Default'
      : (habitThemes && habitThemes[state.themePreset] && habitThemes[state.themePreset].name) || 'Default';
  gp.appendChild(mkRow('Theme', presetName, openThemePresetPicker));
  gp.appendChild(mkSelectRow('Week starts on', [
    { value: '0', label: 'Sunday' },
    { value: '1', label: 'Monday' }
  ], state.weekStart === 1 ? '1' : '0', value => {
    setWeekStart(value);
  }));

  const textSizeLabel = state.textSizeMode === 'system'
    ? 'Match System (Apple)'
    : textSizeOption(state.textSize).label;
  const textSizeRow = mkRow('Text size', textSizeLabel, openTextSizePicker, 'setting-text-size');
  gp.appendChild(textSizeRow);
  const hapticsSupported = supportsHaptics();
  gp.appendChild(mkSwitchRow('Haptic feedback', state.hapticsEnabled !== false,
    hapticsSupported ? 'Where supported by this device' : 'Not supported in this browser',
    value => {
      setHapticsEnabled(value);
    }, !hapticsSupported));
  gp.appendChild(mkRow('Accent color',
    state.themePreset !== 'default' ? 'Using theme default' : (state.accentColor || 'Default'),
    openAccentPicker));
  gp.appendChild(mkSwitchRow('Streak Grace', state.graceEnabled,
    'Forgive one missed opportunity each week',
    value => {
      setGraceEnabled(value);
    }));
  const vacation = state.vacation && typeof state.vacation === 'object' ? state.vacation : null;
  let vacationSub = 'Off · Freeze habit streaks while away';
  if (vacation && vacation.active) {
    const habitCount = Array.isArray(vacation.habitIds) ? vacation.habitIds.length : 0;
    const formatShortDate = iso => {
      if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
      if (typeof formatDate === 'function') {
        return formatDate(new Date(iso + 'T00:00:00'), { month: 'short', day: 'numeric' });
      }
      return iso;
    };
    const rangeLabel = vacation.endDate
      ? formatShortDate(vacation.startDate) + ' – ' + formatShortDate(vacation.endDate)
      : 'Since ' + formatShortDate(vacation.startDate);
    vacationSub = 'On · ' + habitCount + ' habit' + (habitCount === 1 ? '' : 's') + ' · ' + rangeLabel;
  }
  gp.appendChild(mkRow('Vacation mode', vacationSub, () => {
    if (typeof openVacationSheet === 'function') openVacationSheet();
  }, 'setting-vacation'));
  view.appendChild(gp);

  view.appendChild(el('div',{class:'section-header'},'Habit categories'));
  const categoryGroup=el('div',{class:'grouped settings-grouped'});
  const customCategories=HabitTaxonomyModel.sanitizeCustomCategories(state.customCategories);
  categoryGroup.appendChild(el('div',{class:'settings-category-builtins'},
    el('span',{class:'settings-row-title'},'Built-in categories'),
    el('span',{class:'settings-row-value'},HabitTaxonomyModel.DEFAULT_CATEGORIES.join(' · '))
  ));
  for(const [categoryIndex,category] of customCategories.entries()){
    const usageCount=(Array.isArray(state.habits)?state.habits:[])
      .filter(habit=>habit && habit.category===category).length;
    const row=el('div',{class:'settings-custom-category-row'});
    row.appendChild(el('span',{class:'settings-row-copy'},
      el('span',{class:'settings-row-title'},category),
      el('span',{class:'settings-row-value'},usageCount
        ? usageCount+' habit'+(usageCount===1?'':'s')+' · Reassign before removing'
        : 'Custom category')));
    const remove=el('button',{
      id:'setting-remove-category-'+(categoryIndex+1),
      class:'btn secondary settings-category-remove',
      type:'button',
      disabled:usageCount>0,
      'aria-label':'Remove category '+category
    },'Remove');
    remove.onclick=()=>removeHabitCategory(category);
    row.appendChild(remove);
    categoryGroup.appendChild(row);
  }
  const addRow=el('div',{class:'settings-custom-category-add'});
  const categoryInput=el('input',{
    id:'setting-new-category',
    type:'text',
    maxlength:String(HabitTaxonomyModel.MAX_CATEGORY_LENGTH),
    autocomplete:'off',
    placeholder:'Add a category',
    'aria-label':'New category'
  });
  const addCategoryButton=el('button',{
    id:'setting-add-category',
    class:'btn secondary',
    type:'button'
  },'Add');
  addCategoryButton.onclick=()=>{
    if(addHabitCategory(categoryInput.value)) categoryInput.value='';
  };
  addRow.appendChild(categoryInput);
  addRow.appendChild(addCategoryButton);
  categoryGroup.appendChild(addRow);
  view.appendChild(categoryGroup);

  view.appendChild(el('div',{class:'section-header'},'Reusable Lists'));
  const customListSummary=getCustomListSummary()||{};
  const customListCount=Number.isInteger(customListSummary.listCount)?customListSummary.listCount:0;
  const customItemCount=Number.isInteger(customListSummary.itemCount)?customListSummary.itemCount:0;
  const customPresetCount=Number.isInteger(customListSummary.presetCount)?customListSummary.presetCount:0;
  const customListsGroup=el('div',{class:'grouped settings-grouped'});
  customListsGroup.appendChild(mkRow('Manage reusable lists',
    customListCount+' lists · '+customItemCount+' items · '+customPresetCount+' quantity presets',
    openCustomListManager,'setting-custom-lists'));
  const savedLists=Array.isArray(customListSummary.lists)?customListSummary.lists:[];
  for(const list of savedLists){
    if(!list||typeof list.id!=='string'||typeof list.name!=='string')continue;
    const count=Number.isInteger(list.itemCount)?list.itemCount:0;
    customListsGroup.appendChild(mkRow(list.name,count+' items',
      ()=>openCustomListManager({listId:list.id}),'setting-custom-list-'+list.id));
  }
  customListsGroup.appendChild(mkRow('Add List','Create a reusable list',
    ()=>openCustomListManager({createNew:true}),'setting-add-custom-list'));
  view.appendChild(customListsGroup);

  const backupHealth = getBackupHealth();
  const latestBackupLabel = backupHealth.latestBackupAt
    ? formatDateTime(new Date(backupHealth.latestBackupAt))
    : 'No automatic snapshot recorded yet';
  const healthCard = el('div', {
    id: 'settings-backup-health',
    class: 'backup-health-card settings-backup-health'
  },
    el('div', { class: 'backup-health-heading' }, 'Backup health'),
    el('div', { class: 'backup-health-top' },
      el('strong', {}, backupHealth.validSnapshots + ' of 2 restore points verified'),
      el('span', {
        class: 'backup-health-status ' + (backupHealth.validSnapshots > 0 ? 'valid' : 'empty')
      }, backupHealth.validSnapshots > 0 ? 'Protected' : 'No valid snapshot')),
    el('div', { class: 'backup-health-stats' },
      el('div', {}, el('strong', {}, String(backupHealth.activeHabits)), el('span', {}, 'Active habits')),
      el('div', {}, el('strong', {}, String(backupHealth.completionMonths)), el('span', {}, 'History months')),
      el('div', {}, el('strong', {}, String(backupHealth.noteCount)), el('span', {}, 'Daily notes'))),
    el('div', { class: 'backup-health-footer' },
      el('span', {}, 'Latest snapshot'),
      el('strong', {}, latestBackupLabel)),
    el('div', { class: 'backup-health-storage' },
      'Approx. app data stored on this device: ' + formatBackupSize(backupHealth.appStorageBytes)));

  view.appendChild(el('div', { class: 'section-header' }, 'Data & Backup'));
  view.appendChild(el('p',{
    class:'settings-security-note',
    role:'note'
  },vaultEnabled
    ? 'Device encryption is on: app records are encrypted before storage and the vault auto-locks after five minutes. While unlocked, the running app can read your records; malicious same-origin code, extensions with suitable access, or malware on an unlocked device may also access them. Keep a separate encrypted JSON backup; the vault passphrase cannot be recovered.'
    : 'Browser records are not encrypted at rest by default. Anyone with access to this browser profile may read them; malicious same-origin code, extensions with suitable access, or malware may also access them. Enable Device data protection to encrypt local records with a passphrase. Create a separate encrypted JSON backup first; a forgotten vault passphrase cannot be recovered.'));
  const g1 = el('div', { class: 'grouped settings-grouped' });
  g1.appendChild(healthCard);
  g1.appendChild(mkRow('Export JSON', 'Saves a file on this device', openExportSheet));
  g1.appendChild(mkRow('Import', 'Restore from file', importData));
  g1.appendChild(mkRow('Export CSV', 'For Excel / Sheets', exportCSV));
  g1.appendChild(mkRow('Restore Auto-Backup', 'Review and verify both restore points', restoreAutoBackup));
  g1.appendChild(mkRow(
    vaultEnabled ? 'Device data protection · On' : 'Device data protection',
    vaultEnabled ? 'Encrypted local records · Auto-lock after 5 minutes' : 'Encrypt browser records with a passphrase',
    openDeviceDataProtection,
    'setting-device-data-protection'
  ));
  g1.appendChild(mkRow('Erase all data on this device',
    'Permanently removes app data and local restore points', eraseAllDataOnThisDevice));
  g1.appendChild(mkRow('Load sample data', 'Add demo habits + history', loadSampleData));
  g1.appendChild(mkRow('Habit packs', 'Starter habit collections', openPackPicker));
  view.appendChild(g1);

  view.appendChild(el('div', { class: 'section-header' }, 'iPhone Widget'));
  const widgetGroup = el('div', { class: 'grouped settings-grouped' });
  widgetGroup.appendChild(mkRow(
    'Download Scriptable Setup (.js)',
    'Save to iCloud Drive/Scriptable, or copy the code into a new Scriptable script',
    downloadScriptableSetup,
    'setting-download-scriptable-setup'
  ));
  widgetGroup.appendChild(mkRow(
    'Install / Update Scriptable Scripts',
    'Run the installer in Scriptable after the one-time setup',
    openScriptableInstaller,
    'setting-install-scriptable-widget'
  ));
  widgetGroup.appendChild(mkRow(
    'Export Widget Snapshot',
    'Share a read-only snapshot with Scriptable',
    exportWidgetSnapshot,
    'setting-export-widget-snapshot'
  ));
  view.appendChild(widgetGroup);

  const currentInstallState = installState();
  if (currentInstallState !== 'unsupported') {
    view.appendChild(el('div', { class: 'section-header' }, 'Home Screen'));
    const g2 = el('div', { class: 'grouped settings-grouped' });
    let label;
    let sub;
    if (currentInstallState === 'installed') {
      label = 'Installed';
      sub = 'Running from home screen';
    } else if (currentInstallState === 'chromium-ready') {
      label = 'Install app';
      sub = 'Add to home screen';
    } else {
      label = 'Install app';
      sub = 'How to add to home screen';
    }
    g2.appendChild(mkRow(label, sub, triggerInstall));
    view.appendChild(g2);
  }

  const g3 = el('div', { class: 'grouped settings-grouped' });
  g3.appendChild(mkRow('Privacy', 'Our promise', openPrivacy));
  view.appendChild(g3);

  view.appendChild(el('div', {
    class: 'habit-meta app-credit',
    style: 'text-align:center;padding:28px 20px 8px'
  },
    el('div', { class: 'app-version' }, 'Version ' + (appVersion || 'development')),
    el('div', { class: 'app-credit-line' }, 'Created with ❤️ by Ashu & AI')));
}


function renderSettingsSheetHeader(el, options){
  const {
    title,
    leftLabel='Cancel',
    onLeft,
    rightLabel='Done',
    onRight
  } = options;
  const children=[];
  if(leftLabel){
    children.push(el('button',{class:'sheet-btn',type:'button',onclick:onLeft},leftLabel));
  }
  children.push(el('div',{class:'sheet-title'},title));
  if(rightLabel){
    children.push(el('button',{
      class:'sheet-btn primary',
      type:'button',
      onclick:onRight
    },rightLabel));
  }
  return el('div',{class:'sheet-header'},...children);
}

export function renderTextSizePicker(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      typeof context.getSelection!=='function' ||
      typeof context.onSelectSystem!=='function' ||
      typeof context.onSelectSize!=='function' ||
      typeof context.onDone!=='function' ||
      !Array.isArray(context.options)){
    throw new TypeError('Text size picker requires its view context');
  }
  const {el,options,systemSupported,textSizeOption}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Text size',
    leftLabel:'',
    onLeft:null,
    rightLabel:'Done',
    onRight:context.onDone
  }));
  host.appendChild(el('p',{class:'text-size-description'},
    'Choose a comfortable reading size. Larger settings also rearrange dense layouts. Browser zoom remains available.'));
  const optionsHost=el('div',{
    class:'text-size-options',
    role:'group',
    'aria-label':'Text size options'
  });
  const preview=el('div',{class:'text-size-preview','aria-live':'polite'},
    el('strong',{},'Preview'),
    el('span',{},'Your habits and progress stay easy to read.'));
  const systemOption=el('button',{
    class:'text-size-option',
    type:'button',
    'data-text-size-mode':'system'
  },'Match System (Apple)');
  systemOption.disabled=!systemSupported;
  systemOption.title=systemSupported
    ? 'Use the Apple system text size setting'
    : 'Available in browsers that support Apple system text styles';
  const sizeButtons=[];
  const updateSelection=()=>{
    const selection=context.getSelection();
    for(const button of sizeButtons){
      const selected=selection.textSizeMode==='manual' &&
        button.value===selection.textSize;
      button.setAttribute('aria-pressed',String(selected));
    }
    systemOption.setAttribute('aria-pressed',String(selection.textSizeMode==='system'));
    const selectedOption=textSizeOption(selection.textSize);
    preview.querySelector('strong').textContent=
      selection.textSizeMode==='system' ? 'Match System (Apple)' : selectedOption.label;
  };
  systemOption.onclick=()=>{
    if(!systemSupported) return;
    context.onSelectSystem();
    updateSelection();
  };
  optionsHost.appendChild(systemOption);
  for(const option of options){
    const button=el('button',{
      class:'text-size-option',
      type:'button',
      'data-text-size-option':option.value
    },option.label);
    button.value=option.value;
    button.onclick=()=>{
      context.onSelectSize(option.value);
      updateSelection();
    };
    sizeButtons.push(button);
    optionsHost.appendChild(button);
  }
  host.appendChild(optionsHost);
  host.appendChild(el('p',{class:'text-size-system-note'},
    systemSupported
      ? 'Uses your Apple system text size. Reopen the app after changing the system text size if the change is not reflected.'
      : 'System text matching is available in Safari on supported Apple devices. Manual text sizes work in every browser.'));
  host.appendChild(preview);
  updateSelection();
  return Object.freeze({updateSelection});
}

export function renderThemePresetPicker(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      typeof context.icon!=='function' || !context.themes ||
      typeof context.onSelect!=='function' ||
      typeof context.onImport!=='function' ||
      typeof context.onRemove!=='function' ||
      typeof context.onClose!=='function'){
    throw new TypeError('Theme preset picker requires its view context');
  }
  const {el,icon,themes,themePreset,customTheme}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Theme',
    onLeft:context.onClose,
    onRight:context.onClose
  }));
  const group=el('div',{
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Theme choices',
    style:'margin:0'
  });
  const makeChoice=(label,selected,onSelect,theme)=>{
    const main=el('span',{class:'habit-main'},
      el('span',{class:'habit-name'},label));
    if(theme){
      const dots=el('span',{class:'theme-dots','aria-hidden':'true'});
      const palette=theme.light || {};
      const addThemeDot=(color,withBorder=false)=>{
        if(!isHexColor(color)) return;
        const dot=el('span',{class:'theme-dot'});
        setHexColorStyle(dot,'background',color);
        if(withBorder) dot.style.border='1px solid var(--sep)';
        dots.appendChild(dot);
      };
      addThemeDot(palette.bg,true);
      addThemeDot(palette.blue);
      addThemeDot(palette.green);
      main.appendChild(dots);
    }
    const row=el('button',{
      class:'grouped-row picker-choice-row',
      type:'button',
      'aria-pressed':String(selected)
    },main);
    if(selected) row.appendChild(icon('check'));
    row.addEventListener('click',onSelect);
    return row;
  };
  group.appendChild(makeChoice(
    'Default',
    themePreset==='default' || !themePreset,
    ()=>context.onSelect('default')
  ));
  for(const [id,theme] of Object.entries(themes)){
    if(!theme || typeof theme.name!=='string') continue;
    group.appendChild(makeChoice(theme.name,themePreset===id,()=>context.onSelect(id),theme));
  }
  if(customTheme && typeof customTheme==='object'){
    group.appendChild(makeChoice(
      customTheme.name || 'Custom',
      themePreset==='custom',
      ()=>context.onSelect('custom')
    ));
  }
  host.appendChild(group);
  const importButton=el('button',{
    class:'btn secondary',
    type:'button',
    style:'margin-top:16px',
    onclick:context.onImport
  },'Import theme JSON…');
  host.appendChild(importButton);
  if(customTheme){
    host.appendChild(el('button',{
      class:'btn danger',
      type:'button',
      style:'margin-top:10px',
      onclick:context.onRemove
    },'Remove custom theme'));
  }
}

export function renderAccentPicker(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      !Array.isArray(context.colors) ||
      typeof context.onApply!=='function' ||
      typeof context.onReset!=='function' ||
      typeof context.onClose!=='function'){
    throw new TypeError('Accent picker requires its view context');
  }
  const {el,colors}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Accent Color',
    onLeft:context.onClose,
    onRight:context.onClose
  }));
  host.appendChild(el('div',{class:'section-header'},'Preset'));
  const grid=el('div',{
    class:'accent-grid',
    role:'group',
    'aria-label':'Accent color presets'
  });
  const displayed=context.currentColor || '#007AFF';
  for(const color of colors){
    const selected=color.toLowerCase()===displayed.toLowerCase();
    const button=el('button',{
      type:'button',
      class:'accent-swatch'+(selected?' sel':''),
      'aria-label':'Accent '+color,
      'aria-pressed':String(selected),
      onclick:()=>context.onApply(color)
    });
    setHexColorStyle(button,'background',color);
    grid.appendChild(button);
  }
  host.appendChild(grid);
  const custom=el('div',{class:'accent-custom'});
  const label=el('label',{for:'accent-custom-input'},'Custom hex');
  const input=el('input',{
    id:'accent-custom-input',
    type:'text',
    placeholder:'#007AFF',
    value:displayed,
    maxlength:'7',
    autocomplete:'off',
    'aria-describedby':'accent-custom-help'
  });
  custom.appendChild(label);
  custom.appendChild(input);
  custom.appendChild(el('span',{
    id:'accent-custom-help',
    class:'accent-custom-help'
  },'Enter a six-digit hexadecimal color such as #007AFF.'));
  custom.appendChild(el('button',{
    class:'btn',
    type:'button',
    style:'width:auto;margin:0;padding:10px 20px',
    onclick:()=>context.onApply(input.value)
  },'Apply'));
  host.appendChild(custom);
  host.appendChild(el('button',{
    class:'btn secondary',
    type:'button',
    style:'margin-top:12px',
    onclick:context.onReset
  },'Use default'));
  return Object.freeze({input});
}

export function renderNameForm(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      typeof context.onSave!=='function' ||
      typeof context.onCancel!=='function'){
    throw new TypeError('Name form requires its view context');
  }
  const {el}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Your Name',
    onLeft:context.onCancel,
    onRight:()=>context.onSave(input.value),
    rightLabel:'Save'
  }));
  host.appendChild(el('label',{for:'settings-user-name-input'},'What should we call you?'));
  const input=el('input',{
    id:'settings-user-name-input',
    type:'text',
    value:context.value || '',
    maxlength:'30',
    placeholder:'Your name'
  });
  host.appendChild(input);
  return input;
}

export function renderAppearancePicker(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      typeof context.icon!=='function' ||
      typeof context.onSelect!=='function' ||
      typeof context.onClose!=='function'){
    throw new TypeError('Appearance picker requires its view context');
  }
  const {el,icon}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Appearance',
    onLeft:context.onClose,
    onRight:context.onClose
  }));
  const choices=[
    {value:'system',label:'System',description:'Follow phone setting'},
    {value:'light',label:'Light',description:'Always light'},
    {value:'dark',label:'Dark',description:'Always dark'}
  ];
  const group=el('div',{
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Appearance choices',
    style:'margin:0'
  });
  for(const option of choices){
    const selected=(context.value || 'system')===option.value;
    const row=el('button',{
      class:'grouped-row picker-choice-row',
      type:'button',
      'aria-pressed':String(selected)
    },el('span',{class:'habit-main'},
      el('span',{class:'habit-name'},option.label),
      el('span',{class:'habit-meta'},option.description)));
    if(selected) row.appendChild(icon('check'));
    row.onclick=()=>context.onSelect(option.value);
    group.appendChild(row);
  }
  host.appendChild(group);
}

export function renderWeekStartPicker(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      typeof context.icon!=='function' ||
      typeof context.onSelect!=='function' ||
      typeof context.onClose!=='function'){
    throw new TypeError('Week-start picker requires its view context');
  }
  const {el,icon}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Week starts on',
    onLeft:context.onClose,
    onRight:context.onClose
  }));
  const choices=[{value:1,label:'Monday'},{value:0,label:'Sunday'}];
  const group=el('div',{
    class:'grouped picker-choice-group',
    role:'group',
    'aria-label':'Week start options',
    style:'margin:0'
  });
  for(const option of choices){
    const selected=context.value===option.value;
    const row=el('button',{
      class:'grouped-row picker-choice-row',
      type:'button',
      'aria-pressed':String(selected)
    },el('span',{class:'habit-main'},el('span',{class:'habit-name'},option.label)));
    if(selected) row.appendChild(icon('check'));
    row.onclick=()=>context.onSelect(option.value);
    group.appendChild(row);
  }
  host.appendChild(group);
}

export function renderIOSInstallGuide(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      !context.installShareSvg || typeof context.onClose!=='function'){
    throw new TypeError('iOS install guide requires its view context');
  }
  const {el}=context;
  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Install Habit Tracker',
    leftLabel:'Done',
    onLeft:context.onClose,
    rightLabel:''
  }));
  host.appendChild(el('div',{
    class:'ios-share-icon',
    'aria-hidden':'true'
  },context.installShareSvg()));
  const steps=el('div',{class:'ios-steps'});
  ['Tap the Share button in Safari','Scroll and tap "Add to Home Screen"','Tap "Add" in the top right']
    .forEach((text,index)=>{
      steps.appendChild(el('div',{class:'step'},
        el('div',{class:'step-num'},String(index+1)),
        el('div',{},text)));
    });
  host.appendChild(steps);
  host.appendChild(el('div',{
    class:'habit-meta',
    style:'text-align:center;padding:10px 4px'
  },'Your habit data will already be waiting.'));
}

function addDaysToIsoKey(iso,days){
  if(typeof iso!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const parts=iso.split('-').map(Number);
  const next=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]+days));
  return next.getUTCFullYear()+'-'+
    String(next.getUTCMonth()+1).padStart(2,'0')+'-'+
    String(next.getUTCDate()).padStart(2,'0');
}

export function renderVacationSheet(host, context){
  if(!host || !context || typeof context.el!=='function' ||
      typeof context.onSave!=='function' || typeof context.onCancel!=='function'){
    throw new TypeError('Vacation sheet requires its view context');
  }
  const {
    el,
    makeAvatar,
    typeLabels={},
    habits=[],
    vacation={},
    todayKey='',
    getStreak,
    onSave,
    onEnd,
    onCancel
  }=context;
  const activeHabits=Array.isArray(habits) ? habits.filter(habit=>habit && !habit.archived) : [];
  const defaultStart=vacation && vacation.active && vacation.startDate
    ? vacation.startDate : todayKey;
  const defaultEnd=vacation && vacation.active && vacation.endDate
    ? vacation.endDate : '';
  const initialIds=vacation && vacation.active && Array.isArray(vacation.habitIds)
    ? new Set(vacation.habitIds)
    : new Set(activeHabits.map(habit=>habit.id));
  const selectedIds=new Set(initialIds);

  const errorBox=el('p',{
    id:'vacation-form-error',
    class:'vacation-form-error',
    role:'alert',
    hidden:true
  },'');

  const setError=message=>{
    if(message){
      errorBox.textContent=message;
      errorBox.hidden=false;
    }else{
      errorBox.textContent='';
      errorBox.hidden=true;
    }
  };

  const startInput=el('input',{
    id:'vacation-start-date',
    type:'date',
    value:defaultStart
  });
  const endInput=el('input',{
    id:'vacation-end-date',
    type:'date',
    value:defaultEnd
  });

  const handleSave=()=>{
    const startDate=String(startInput.value || '').trim();
    const endDate=String(endInput.value || '').trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(startDate)){
      setError('Choose a valid start date.');
      return;
    }
    if(endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)){
      setError('Choose a valid end date or leave it blank.');
      return;
    }
    if(endDate && endDate<startDate){
      setError('End date must be on or after the start date.');
      return;
    }
    if(!selectedIds.size){
      setError('Select at least one habit to pause during vacation.');
      return;
    }
    setError('');
    onSave({
      startDate,
      endDate:endDate || null,
      habitIds:Array.from(selectedIds)
    });
  };

  host.appendChild(renderSettingsSheetHeader(el,{
    title:'Vacation mode',
    onLeft:onCancel,
    rightLabel:'Save',
    onRight:handleSave
  }));

  host.appendChild(el('p',{class:'vacation-sheet-intro'},
    'Selected habits stay hidden from Today with their streaks frozen. Your To-Do tasks keep appearing as usual.'));

  const datesSection=el('section',{class:'vacation-sheet-section','aria-label':'Vacation dates'});
  datesSection.appendChild(el('div',{class:'vacation-section-title'},'Dates'));

  const presetRow=el('div',{
    class:'vacation-duration-row',
    role:'group',
    'aria-label':'Vacation length presets'
  });
  const presets=[
    {label:'3 days',days:2},
    {label:'5 days',days:4},
    {label:'7 days',days:6},
    {label:'Until turned off',days:null}
  ];
  const presetButtons=[];
  const syncPresetPressed=()=>{
    const currentStart=String(startInput.value || '').trim();
    const currentEnd=String(endInput.value || '').trim();
    for(const item of presetButtons){
      const expectedEnd=item.days===null
        ? ''
        : addDaysToIsoKey(currentStart,item.days);
      const isMatch=currentEnd===expectedEnd;
      item.button.setAttribute('aria-pressed',String(isMatch));
      if(item.button.classList) item.button.classList.toggle('active',isMatch);
    }
  };
  for(const preset of presets){
    const button=el('button',{
      class:'vacation-preset-btn',
      type:'button',
      'aria-pressed':'false'
    },preset.label);
    button.onclick=()=>{
      const base=String(startInput.value || todayKey).trim();
      endInput.value=preset.days===null ? '' : addDaysToIsoKey(base,preset.days);
      setError('');
      syncPresetPressed();
    };
    presetButtons.push({button,days:preset.days});
    presetRow.appendChild(button);
  }
  datesSection.appendChild(presetRow);

  const dateGrid=el('div',{class:'vacation-date-grid'});
  dateGrid.appendChild(el('div',{class:'vacation-date-field'},
    el('label',{for:'vacation-start-date'},'Starts'),
    startInput));
  dateGrid.appendChild(el('div',{class:'vacation-date-field'},
    el('label',{for:'vacation-end-date'},'Ends (optional)'),
    endInput));
  startInput.addEventListener('change',()=>{setError('');syncPresetPressed();});
  endInput.addEventListener('change',()=>{setError('');syncPresetPressed();});
  datesSection.appendChild(dateGrid);
  host.appendChild(datesSection);
  syncPresetPressed();

  const habitsSection=el('section',{class:'vacation-sheet-section','aria-label':'Habits to pause'});
  const checkboxes=[];
  const updateAllCheckboxes=()=>{
    for(const entry of checkboxes){
      entry.input.checked=selectedIds.has(entry.habitId);
    }
  };
  const headerRow=el('div',{class:'vacation-habits-header'},
    el('div',{class:'vacation-section-title'},'Which habits should pause?'),
    el('div',{class:'vacation-bulk-actions'},
      el('button',{
        id:'vacation-select-all',
        class:'vacation-text-btn',
        type:'button',
        onclick:()=>{
          for(const habit of activeHabits) selectedIds.add(habit.id);
          updateAllCheckboxes();
          setError('');
        }
      },'Select all'),
      el('button',{
        id:'vacation-select-none',
        class:'vacation-text-btn',
        type:'button',
        onclick:()=>{
          selectedIds.clear();
          updateAllCheckboxes();
        }
      },'Select none')));
  habitsSection.appendChild(headerRow);

  if(!activeHabits.length){
    habitsSection.appendChild(el('div',{class:'vacation-empty-habits'},
      'No active habits found. Add a habit first to pause it for vacation.'));
  }else{
    const list=el('div',{
      class:'grouped vacation-habit-list',
      role:'group',
      'aria-label':'Active habits'
    });
    for(const habit of activeHabits){
      const checkbox=el('input',{
        type:'checkbox',
        class:'vacation-habit-checkbox',
        'data-habit-id':habit.id,
        'aria-label':'Pause '+habit.name+' during vacation'
      });
      checkbox.checked=selectedIds.has(habit.id);
      checkbox.addEventListener('change',()=>{
        if(checkbox.checked) selectedIds.add(habit.id);
        else selectedIds.delete(habit.id);
        setError('');
      });
      checkboxes.push({habitId:habit.id,input:checkbox});
      const streakValue=typeof getStreak==='function' ? getStreak(habit) : 0;
      const scheduleLabel=typeLabels[habit.type] || 'Daily';
      const metaText=streakValue>0
        ? scheduleLabel+' · '+streakValue+'d streak'
        : scheduleLabel;
      const avatar=typeof makeAvatar==='function'
        ? makeAvatar(habit,false)
        : el('span',{class:'vacation-color-dot'});
      if(typeof makeAvatar!=='function' && !setHexColorStyle(avatar,'background',habit.color)){
        avatar.style.background='var(--blue)';
      }
      const option=el('label',{class:'grouped-row vacation-habit-option'},
        checkbox,
        avatar,
        el('span',{class:'vacation-habit-copy'},
          el('span',{class:'habit-name'},habit.name),
          el('span',{class:'habit-meta'},metaText)));
      list.appendChild(option);
    }
    habitsSection.appendChild(list);
  }
  habitsSection.appendChild(el('p',{class:'vacation-tasks-note'},
    'To-Do tasks are not affected and will keep appearing on Today.'));
  host.appendChild(habitsSection);
  host.appendChild(errorBox);

  if(vacation && vacation.active && typeof onEnd==='function'){
    host.appendChild(el('button',{
      id:'vacation-end-btn',
      class:'btn danger',
      type:'button',
      style:'margin-top:12px',
      onclick:onEnd
    },'End vacation now'));
  }
  return Object.freeze({startInput,endInput,checkboxes,errorBox});
}

