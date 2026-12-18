(function (global) {
  'use strict';

  /**
   * Render the Settings view using explicit application dependencies.
   *
   * The view owns its DOM composition and local control factories. The app
   * controller supplies state and commands, keeping persistence and domain
   * behavior outside this presentation module.
   */
  function render(view, context) {
    if (!view || !context || !context.state) {
      throw new TypeError('Settings view requires a mount element and application context');
    }
    const requiredCommands = [
      'el', 'icon', 'openNameForm', 'applyTheme', 'rerender',
      'openThemePresetPicker', 'openTextSizePicker', 'textSizeOption',
      'supportsHaptics', 'saveMeta', 'openAccentPicker', 'getBackupHealth',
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
      saveMeta,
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
      state.weekStart = Number(value);
      saveMeta();
      rerender();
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
        state.hapticsEnabled = value;
        saveMeta();
        rerender();
      }, !hapticsSupported));
    gp.appendChild(mkRow('Accent color',
      state.themePreset !== 'default' ? 'Using theme default' : (state.accentColor || 'Default'),
      openAccentPicker));
    gp.appendChild(mkSwitchRow('Streak Grace', state.graceEnabled,
      'Forgive one missed opportunity each week',
      value => {
        state.graceEnabled = value;
        saveMeta();
        rerender();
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
      class: 'habit-meta',
      style: 'text-align:center;padding:28px 20px 8px'
    }, 'Version ' + (appVersion || 'development') + ' · Data stays on this device'));
  }

  global.HabitSettingsView = Object.freeze({ render });
})(window);
