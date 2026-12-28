'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const WCAG_TAGS = Object.freeze(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
// axe marks these contrast checks incomplete because it cannot determine the
// rendered background (overlapping carousel/tab layers, pseudo-elements,
// decorative glyphs, native selects or system-dialog controls). Keep this
// list exact: newly discovered selectors remain merge-blocking.
const INCOMPLETE_CONTRAST_ALLOWLIST = new Set([
  '.active > span',
  // The floating Add caption is intentionally aria-hidden because its parent
  // button already has an explicit accessible name. Its inherited tab colour
  // is reviewed across built-in themes; axe cannot resolve the translucent dock.
  '#tab-add-caption',
  // The selected Overview tab has an explicit opaque card surface; axe reports
  // this exact target as incomplete when it sees the selected-tab shadow layer.
  '#stats-tab-overview',
  '#stats-tab-tasks',
  '.system-dialog-button',
  '.system-dialog-primary',
  '.system-dialog-secondary',
  '.today-progress-ring-value',
  'button[data-stats-toggle="categories"] > .stats-collapsible-chevron[aria-hidden="true"]',
  'button[data-stats-toggle="monthly"] > .stats-collapsible-chevron[aria-hidden="true"]',
  'button[data-stats-toggle="weekly"] > .stats-collapsible-chevron[aria-hidden="true"]',
  'button[data-stats-toggle="yearly"] > .stats-collapsible-chevron[aria-hidden="true"]',
  'button[data-view="settings"] > span',
  'button[data-view="stats"] > span',
  'button[data-view="todo"] > span',
  'button[data-view="today"] > span',
  'select[aria-label="Appearance"]',
  'select[aria-label="Week starts on"]'
]);

async function reservePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Local HTTP server exited unexpectedly');
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch (_) {
      // The server may still be starting.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Timed out waiting for the local HTTP server');
}

async function waitForHabitAppReady(page) {
  await page.waitForFunction(() =>
    window.HabitAppReady && typeof window.HabitAppReady.then === 'function'
  );
  await page.evaluate(() => window.HabitAppReady);
}

async function waitForActiveTodayWindow(page) {
  await page.waitForFunction(() => {
    const carousel = document.querySelector('.today-carousel');
    const slide = carousel && carousel.querySelector('.today-slide.active');
    if (!carousel || !slide || slide.inert) return false;
    const index = Number(slide.dataset.slideIndex);
    return Number.isInteger(index) &&
      Math.abs(carousel.scrollLeft - index * carousel.clientWidth) <= 1;
  });
}

const auditFailures = [];

async function audit(page, label) {
  // Remove transient notifications from the previous interaction so they do
  // not overlap the surface under audit or create false incomplete contrasts.
  await page.evaluate(() => document.querySelector('#toast-stack')?.remove());
  // Audit stable, fully rendered UI. Wait for finite CSS transitions as well
  // as entry animations so axe never measures interpolated colours mid-change.
  const avatarPaint = await page.locator('.habit-avatar').evaluateAll(nodes => nodes.map(node => {
    const computed = getComputedStyle(node);
    return {
      background:computed.backgroundColor,
      color:computed.color
    };
  }));
  assert.ok(avatarPaint.every(avatar =>
    avatar.background !== 'rgba(0, 0, 0, 0)' &&
    avatar.color !== 'rgba(0, 0, 0, 0)'
  ),'[a11y] ' + label + ': habit avatars must retain their explicit foreground and background colours under the active CSP');

  await page.evaluate(async () => {
    const animations = document.getAnimations().filter(animation => {
      const timing = animation.effect && animation.effect.getTiming();
      return animation.playState === 'running' && timing && timing.iterations !== Infinity;
    });
    await Promise.all(animations.map(animation => animation.finished.catch(() => {})));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const result = await page.evaluate(async tags => {
    if (!window.axe || typeof window.axe.run !== 'function') {
      throw new Error('axe-core did not load in the browser context');
    }
    const report = await window.axe.run(document, {
      runOnly: { type: 'tag', values: tags }
    });
    return {
      version: window.axe.version,
      violations: report.violations.map(violation => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        helpUrl: violation.helpUrl,
        nodes: violation.nodes.map(node => ({
          target: node.target,
          failureSummary: node.failureSummary,
          contrastChecks: node.any
            .filter(check => check.id === 'color-contrast')
            .map(check => check.data)
        }))
      })),
      incompleteCount: report.incomplete.length,
      incompleteContrast: report.incomplete.flatMap(rule => rule.nodes.flatMap(node => {
        const checks = ['any','all','none'].flatMap(kind => node[kind] || []);
        return checks.filter(check => check.id === 'color-contrast').map(check => ({
          ruleId:rule.id,
          target:node.target,
          message:check.message,
          data:check.data,
          renderedContext:node.target.flatMap(selector => [...document.querySelectorAll(selector)].map(element => {
            const chain = [];
            let current = element;
            while (current && chain.length < 7) {
              const style = getComputedStyle(current);
              chain.push({
                tag:current.tagName,
                className:typeof current.className === 'string' ? current.className : '',
                color:style.color,
                backgroundColor:style.backgroundColor,
                backgroundImage:style.backgroundImage,
                opacity:style.opacity,
                filter:style.filter,
                mixBlendMode:style.mixBlendMode,
                isolation:style.isolation,
                position:style.position,
                zIndex:style.zIndex,
                rect:(() => { const r=current.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; })()
              });
              current = current.parentElement;
            }
            return {outerHTML:element.outerHTML,chain};
          }))
        }));
      })),

    };
  }, WCAG_TAGS);

  if (result.violations.length) {
    const failure = '[a11y] ' + label + ': axe-core ' + result.version +
      ' found WCAG A/AA violations:\n' + JSON.stringify(result.violations, null, 2);
    auditFailures.push(failure);
    console.error(failure);
    return;
  }
  const unreviewedContrast = result.incompleteContrast.filter(finding =>
    !finding.target.every(selector => INCOMPLETE_CONTRAST_ALLOWLIST.has(selector))
  );
  if (unreviewedContrast.length) {
    const failure = '[a11y] ' + label + ': axe-core ' + result.version +
      ' returned incomplete colour-contrast checks that are not allowlisted:\n' +
      JSON.stringify(unreviewedContrast,null,2);
    auditFailures.push(failure);
    console.error(failure);
    return;
  }

  console.log('[a11y] Passed ' + label + ' with axe-core ' + result.version +
    '; no automated WCAG A/AA violations, ' + result.incompleteCount +
    ' incomplete checks (' + result.incompleteContrast.length +
    ' incomplete contrast checks; explicit selector allowlist only).');
}

async function main() {
  const port = await reservePort();
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: process.cwd(),
    stdio: 'ignore'
  });
  let browser;

  try {
    await waitForServer(origin, server);
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
    await page.addInitScript(() => { window.__HT_TEST__ = true; });
    page.on('pageerror', error => {
      throw new Error('Unexpected browser error during accessibility audit: ' + error.message);
    });

    await page.goto(origin, { waitUntil: 'networkidle' });
    await waitForHabitAppReady(page);
    // A fresh browser profile starts at the onboarding screen. Complete the
    // explicit empty-tracker choice before auditing the empty Today view.
    await page.getByRole('heading', { name: 'Welcome' }).waitFor();
    await page.getByRole('button', { name: 'Start with an empty tracker' }).click();
    await page.getByRole('heading', { name: 'Today' }).waitFor();

    // Make the default-theme checks independent of the hosted runner's colour
    // scheme and any theme bootstrap state. The later preset matrix explicitly
    // covers the selectable palettes in both appearances.
    await page.evaluate(() => {
      const api = window.__HT_TEST_API__;
      if (!api || typeof api.applyThemePreset !== 'function' || typeof api.applyTheme !== 'function') {
        throw new Error('Theme controls are unavailable to the accessibility test');
      }
      api.applyThemePreset('default');
      api.applyTheme('light');
    });
    assert.equal(
      await page.locator('html').getAttribute('data-theme'),
      'light',
      'default-theme accessibility cases must run in an explicitly selected light appearance'
    );

    // axe is served from the local, test-only node_modules directory. The app's
    // Content Security Policy remains enabled; no third-party script is loaded.
    await page.addScriptTag({ url: origin + '/node_modules/axe-core/axe.min.js' });

    await audit(page, 'empty Today view (light theme)');

    await page.getByRole('button', { name: 'Add habit' }).click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'habit-form-name',
      'Add Habit should focus Name immediately');
    assert.equal(await page.locator('#habit-form-start').count(), 0,
      'Add Habit should not render a start-date field');
    await audit(page, 'Add Habit dialog (light theme)');

    await page.getByPlaceholder('e.g. Read').fill('Automated accessibility sample');
    await page.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    const activeHabitName = page.locator('.today-slide.active')
      .getByText('Automated accessibility sample', { exact: true });
    await activeHabitName.waitFor();
    assert.equal(await activeHabitName.count(), 1,
      'the newly created habit should appear exactly once in the active time window');
    await audit(page, 'Today view with a habit (light theme)');
    // The initial native carousel snap can change the active panel after the
    // accessibility scan. Wait for the selected slide to be interactive before
    // opening its details; offscreen slides are intentionally inert.
    await waitForActiveTodayWindow(page);

    const habitRow = page.locator('.today-slide.active [data-habit-id]').filter({
      has: page.getByText('Automated accessibility sample', { exact: true })
    });
    await habitRow.getByText('Automated accessibility sample', { exact: true }).click();
    await page.getByRole('dialog').waitFor();
    await audit(page, 'Habit detail dialog (light theme)');
    await waitForActiveTodayWindow(page);
    await page.keyboard.press('Escape');

    await page.locator('#tabs [data-view="stats"]').click();
    await page.getByRole('heading', { name: 'Stats' }).waitFor();
    const overviewTabSurface=await page.locator('#stats-tab-overview').evaluate(element=>({
      color:getComputedStyle(element).color,
      background:getComputedStyle(element).backgroundColor
    }));
    assert.notEqual(overviewTabSurface.background,'rgba(0, 0, 0, 0)',
      'The selected Stats tab must retain its opaque card surface for readable text');
    assert.notEqual(overviewTabSurface.color,overviewTabSurface.background,
      'The selected Stats tab must use a distinct foreground and background');
    await audit(page, 'Stats Overview (light theme)');

    await page.getByRole('tab', { name:'Tasks' }).click();
    const tasksTabSurface=await page.locator('#stats-tab-tasks').evaluate(element=>({
      color:getComputedStyle(element).color,
      background:getComputedStyle(element).backgroundColor
    }));
    assert.notEqual(tasksTabSurface.background,'rgba(0, 0, 0, 0)',
      'The selected Tasks tab must retain its opaque card surface for readable text');
    assert.notEqual(tasksTabSurface.color,tasksTabSurface.background,
      'The selected Tasks tab must use a distinct foreground and background');
    await audit(page,'Stats Tasks summary (light theme)');

    await page.getByRole('tab', { name:'Habits' }).click();
    await audit(page, 'Stats Habits list (light theme)');
    await page.getByRole('searchbox', { name:'Search habits by name, category or tag' }).fill('Automated');
    await audit(page, 'Stats Habits filtered list (light theme)');

    await page.getByRole('tab', { name:'Trends' }).click();
    await audit(page, 'Stats Trends collapsed (light theme)');
    await page.getByRole('button', { name:'Expand all' }).click();
    const heatmapScrollRegion = page.locator('.year-grid-scroll');
    assert.equal(
      await heatmapScrollRegion.getAttribute('tabindex'),
      '0',
      'yearly heatmap scroll region must be keyboard-focusable'
    );
    await heatmapScrollRegion.focus();
    assert.equal(
      await heatmapScrollRegion.evaluate(element => document.activeElement === element),
      true,
      'yearly heatmap scroll region must receive keyboard focus'
    );
    const futureCells = page.locator('.year-day.future');
    assert.ok(await futureCells.count() > 0, 'yearly heatmap should expose future-day cells');
    const futureCellStyle = await futureCells.first().evaluate(element => {
      const marker = element.querySelector('.year-day-marker');
      return {
        opacity: getComputedStyle(element).opacity,
        markerBorderStyle: marker ? getComputedStyle(marker).borderTopStyle : 'missing'
      };
    });
    assert.equal(futureCellStyle.opacity, '1', 'future-day cells must not fade their contrast');
    assert.equal(futureCellStyle.markerBorderStyle, 'dashed', 'future-day markers must use a visible non-colour cue');
    await audit(page, 'Stats Trends expanded (light theme)');

    await page.locator('#tabs [data-view="todo"]').click();
    await page.getByRole('heading', { name: 'To-Do' }).waitFor();
    await audit(page,'To-Do planner (light theme)');
    await page.getByRole('button',{name:'Add task'}).click();
    await page.getByRole('dialog').waitFor();
    await audit(page,'To-Do task form (light theme)');
    const overdueDate=await page.evaluate(async()=>{
      const {toLocalDateKey}=await import('./src/utils/date-key.mjs');
      const date=new Date();
      date.setDate(date.getDate()-1);
      return toLocalDateKey(date);
    });
    await page.locator('#todo-task-title').fill('Accessibility overdue reminder');
    await page.locator('#todo-task-date').fill(overdueDate);
    await page.locator('#todo-task-recurrence').selectOption('weekly');
    await page.getByRole('button',{name:'Save task',exact:true}).click();
    await page.waitForFunction(() => !document.querySelector('#toast-stack .toast-transient'));
    await page.locator('#tabs [data-view="today"]').click();
    const reminderRow=page.locator('.today-slide.active .today-anytime-task-row');
    await reminderRow.waitFor();
    assert.equal(await page.locator('.today-anytime-tasks').count(),0,
      'Due tasks must be integrated into the Today habit list, not a separate Anytime section');
    const reminderTextLayout=await reminderRow.locator('.habit-name').evaluate(node=>{
      const rect=node.getBoundingClientRect();
      const button=node.parentElement.nextElementSibling;
      return {
        width:rect.width,
        height:rect.height,
        buttonWidth:button?button.getBoundingClientRect().width:0,
        buttonClass:button?button.className:''
      };
    });
    assert.ok(reminderTextLayout.width>=100,
      'Reminder task titles must retain usable width beside the completion action');
    assert.ok(reminderTextLayout.height<120,
      'Reminder task titles must not collapse into a character-per-line column');
    assert.ok(reminderTextLayout.buttonWidth>=44&&reminderTextLayout.buttonWidth<80,
      'Reminder completion must use the compact circular check control');
    assert.match(reminderTextLayout.buttonClass,/todo-reminder-complete/);
    await audit(page,'Today with merged overdue To-Do row (light theme)');

    await page.locator('#tabs [data-view="settings"]').click();
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    await audit(page, 'Settings view (light theme)');

    await page.locator('#view .grouped-row').filter({hasText:'Theme'}).click();
    const themeChoices = page.getByRole('group',{name:'Theme choices'});
    await themeChoices.waitFor();
    await audit(page,'Theme preset picker (light theme)');
    await page.keyboard.press('Escape');

    await page.locator('#view .grouped-row').filter({hasText:'Accent color'}).click();
    const accentChoices = page.getByRole('group',{name:'Accent color presets'});
    await accentChoices.waitFor();
    await audit(page,'Accent preset picker (light theme)');
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.__HT_TEST_API__.applyTheme('dark'));
    assert.equal(
      await page.locator('html').getAttribute('data-theme'),
      'dark',
      'dark-theme accessibility cases must run in an explicitly selected dark appearance'
    );
    await page.locator('#tabs [data-view="today"]').click();
    await audit(page, 'Today view (dark theme)');

    await page.getByRole('button', { name: 'Add habit' }).click();
    await page.getByRole('dialog').waitFor();
    await audit(page, 'Add Habit dialog (dark theme)');
    await page.keyboard.press('Escape');
    await waitForActiveTodayWindow(page);

    await page.evaluate(() => {
      window.__HT_TEST_API__.showAppAlert(
        'A backup could not be created.',
        {title:'Backup failed'}
      );
    });
    const alertSheet = page.getByRole('alertdialog',{name:'Backup failed'});
    await alertSheet.waitFor();
    await audit(page,'App alert sheet (dark theme)');
    await page.keyboard.press('Escape');

    await page.evaluate(() => {
      window.__HT_TEST_API__.showAppConfirm(
        'Delete the selected habit and its history?',
        {title:'Delete habit?',confirmLabel:'Delete',cancelLabel:'Keep habit',destructive:true}
      );
    });
    const confirmSheet = page.getByRole('dialog',{name:'Delete habit?'});
    await confirmSheet.waitFor();
    await audit(page,'Destructive confirmation sheet (dark theme)');
    await page.getByRole('button',{name:'Keep habit',exact:true}).click();

    await page.evaluate(() => {
      window.__HT_TEST_API__.showAppPrompt(
        'Enter the password for this encrypted export.',
        {title:'Encrypted backup',inputType:'password',inputLabel:'Password',confirmLabel:'Unlock'}
      );
    });
    const passwordSheet = page.getByRole('dialog',{name:'Encrypted backup'});
    await passwordSheet.waitFor();
    await audit(page,'Password prompt sheet (dark theme)');
    await page.keyboard.press('Escape');


    await habitRow.getByText('Automated accessibility sample', { exact: true }).click();
    await page.getByRole('dialog').waitFor();
    await audit(page, 'Habit detail dialog (dark theme)');
    await page.keyboard.press('Escape');

    await page.locator('#tabs [data-view="stats"]').click();
    await page.getByRole('tab', { name:'Trends' }).click();
    const collapseStats = page.getByRole('button', { name:'Collapse all' });
    if (await collapseStats.count()) await collapseStats.click();
    await audit(page, 'Stats Trends collapsed (dark theme)');
    await page.getByRole('button', { name:'Expand all' }).click();
    const categoryTextContrast = await page.locator('.stats-category-row').first().evaluate(row => {
      const ratio = element => {
        const rgb = value => value.match(/[0-9]+(?:\.[0-9]+)?/g).slice(0,3).map(Number);
        const luminance = value => {
          const channels = rgb(value).map(channel => {
            const normalized = channel / 255;
            return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
        };
        const foreground = getComputedStyle(element).color;
        const background = getComputedStyle(element).backgroundColor;
        const values = [luminance(foreground), luminance(background)].sort((a,b) => b-a);
        return {
          background,
          width:element.getBoundingClientRect().width,
          ratio:(values[0] + 0.05) / (values[1] + 0.05)
        };
      };
      return {
        name:ratio(row.querySelector('.stats-category-name')),
        meta:ratio(row.querySelector('.stats-category-meta'))
      };
    });
    assert.ok(categoryTextContrast.name.width > 0,
      'dark-theme category names must retain a non-zero rendered text width');
    assert.ok(categoryTextContrast.name.background !== 'rgba(0, 0, 0, 0)' &&
      categoryTextContrast.name.ratio >= 4.5,
      'dark-theme category names must have a resolvable opaque background and WCAG AA contrast');
    assert.ok(categoryTextContrast.meta.width > 0,
      'dark-theme category metadata must retain a non-zero rendered text width');
    assert.ok(categoryTextContrast.meta.background !== 'rgba(0, 0, 0, 0)' &&
      categoryTextContrast.meta.ratio >= 4.5,
      'dark-theme category metadata must have a resolvable opaque background and WCAG AA contrast');
    await audit(page, 'Stats Trends expanded (dark theme)');
    await page.locator('#tabs [data-view="settings"]').click();
    await audit(page, 'Settings view (dark theme)');

    // Built-in palettes are part of the shipped app-wide accessibility
    // surface, not merely decorative choices. Audit Today and Settings in
    // both appearances for every preset.
    const themeIds = await page.evaluate(() => Object.keys(window.HABIT_THEMES || {}));
    for (const themeId of themeIds){
      for (const mode of ['light','dark']){
        await page.evaluate(({themeId,mode}) => {
          const api=window.__HT_TEST_API__;
          document.documentElement.setAttribute('data-theme',mode);
          if(!api.applyThemeVariables(themeId,mode)){
            throw new Error('Theme variables could not be applied: '+themeId+' / '+mode);
          }
        }, {themeId,mode});
        await page.locator('#tabs [data-view="today"]').click();
        await audit(page, 'Today view (' + themeId + ', ' + mode + ')');
        await page.locator('#tabs [data-view="settings"]').click();
        await audit(page, 'Settings view (' + themeId + ', ' + mode + ')');
      }
    }

    // Adversarial imported custom colours are run through the same theme
    // guard and audited in rendered UI; raw white-on-white tokens must be clamped.
    await page.evaluate(() => {
      const lowContrastTheme = {
        name:'Imported low contrast audit',
        light:{bg:'#FFFFFF',card:'#FFFFFF',text:'#FFFFFF',muted:'#EEEEEE',blue:'#FFFFFF',green:'#FFFFFF',orange:'#FFFFFF',red:'#FFFFFF'},
        dark:{bg:'#000000',card:'#000000',text:'#000000',muted:'#111111',blue:'#000000',green:'#000000',orange:'#000000',red:'#000000'}
      };
      const api=window.__HT_TEST_API__;
      const state=api.getState();
      state.themePreset='custom';
      state.customTheme=lowContrastTheme;
      state.accentColor='';
      api.setState(state);
      document.documentElement.setAttribute('data-theme','light');
      if(!api.applyThemeVariables('custom','light')){
        throw new Error('Low-contrast custom theme could not be applied through the validated CSSOM path');
      }
    });
    await page.locator('#tabs [data-view="today"]').click();
    await audit(page,'Imported low-contrast custom theme (light)');

    // Exercise the user/system increased-contrast preference in the rendered UI.
    await page.evaluate(() => {
      const api=window.__HT_TEST_API__;
      api.applyThemePreset('default');
      api.applyTheme('light');
    });
    await page.emulateMedia({contrast:'more'});
    await page.locator('#tabs [data-view="today"]').click();
    await audit(page,'Today view (prefers-contrast: more)');
    await page.emulateMedia({contrast:'no-preference'});
    await page.evaluate(() => {
      const api=window.__HT_TEST_API__;
      api.applyThemePreset('default');
      api.applyTheme('light');
    });

    assert.deepEqual(
      auditFailures,
      [],
      '[a11y] One or more accessibility states failed. Full collected results:\n\n' + auditFailures.join('\n\n')
    );
    console.log('Automated accessibility audit completed. Native screen-reader operation still requires physical-device testing.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
