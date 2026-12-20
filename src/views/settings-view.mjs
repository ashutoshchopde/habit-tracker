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
    'formatDateTime', 'formatBackupSize', 'openExportSheet', 'importData',
    'exportCSV', 'restoreAutoBackup', 'openDeviceDataProtection',
    'eraseAllDataOnThisDevice', 'loadSampleData', 'openPackPicker',
    'installState', 'triggerInstall', 'openPrivacy'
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
  view.appendChild(gp);

  view.appendChild(el('div', { class: 'section-header' }, 'Backup health'));
  const backupHealth = getBackupHealth();
  const latestBackupLabel = backupHealth.latestBackupAt
    ? formatDateTime(new Date(backupHealth.latestBackupAt))
    : 'No automatic snapshot recorded yet';
  const healthCard = el('div', { class: 'backup-health-card' },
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
  view.appendChild(healthCard);

  view.appendChild(el('div', { class: 'section-header' }, 'Data & Backup'));
  const g1 = el('div', { class: 'grouped settings-grouped' });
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
      if(palette.bg) dots.appendChild(el('span',{
        class:'theme-dot',
        style:'background:'+palette.bg+';border:1px solid var(--sep)'
      }));
      if(palette.blue) dots.appendChild(el('span',{class:'theme-dot',style:'background:'+palette.blue}));
      if(palette.green) dots.appendChild(el('span',{class:'theme-dot',style:'background:'+palette.green}));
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
      style:'background:'+color,
      'aria-label':'Accent '+color,
      'aria-pressed':String(selected),
      onclick:()=>context.onApply(color)
    });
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
