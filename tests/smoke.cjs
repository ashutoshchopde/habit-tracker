'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { buildPwa } = require('../scripts/build-pwa.cjs');
const packageJson = require('../package.json');
const { chromium, webkit } = require('playwright');

const browserTypes = Object.freeze({ chromium, webkit });
const browserName = process.env.PLAYWRIGHT_BROWSER || 'chromium';
if (!Object.prototype.hasOwnProperty.call(browserTypes, browserName)) {
  throw new Error(`Unsupported PLAYWRIGHT_BROWSER "${browserName}". Choose chromium or webkit.`);
}
const browserType = browserTypes[browserName];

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

// Wait for the active slide to be both interactive and physically aligned.
// A carousel may update its active class before smooth scrolling has settled.
async function waitForActiveTodayWindow(page, expectedIndex = null) {
  await page.waitForFunction(index => {
    const carousel = document.querySelector('.today-carousel');
    const slide = carousel?.querySelector('.today-slide.active');
    if (!carousel || !slide || slide.inert) return false;
    const activeIndex = Number(slide.dataset.slideIndex);
    if (!Number.isInteger(activeIndex) || (index !== null && activeIndex !== index)) return false;
    return Math.abs(carousel.scrollLeft - activeIndex * carousel.clientWidth) <= 1;
  }, expectedIndex);
}

async function activateTodayWindow(page, slot, index) {
  await page.getByRole('button', { name: `View ${slot} habits` }).click();
  await waitForActiveTodayWindow(page, index);
}

async function main() {
  const rootDir = path.resolve(__dirname,'..');
  const siteDir = fs.mkdtempSync(path.join(os.tmpdir(),'habit-tracker-smoke-'));
  buildPwa({rootDir,outputDir:siteDir});
  const port = await reservePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: siteDir,
    stdio: 'ignore'
  });
  let browser;

  try {
    await waitForServer(origin, server);
    browser = await browserType.launch({ headless: true });

    const page = await browser.newPage();
    await page.addInitScript(() => { window.__HT_TEST__ = true; });
    const pageErrors = [];
    const browserMessages = [];
    const nativeBrowserDialogs = [];
    page.on('dialog', dialog => {
      nativeBrowserDialogs.push(dialog.type());
      dialog.dismiss().catch(() => {});
    });
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' || message.type() === 'warning') {
        browserMessages.push(message.type() + ': ' + message.text());
      }
    });

    // First launch: a new profile receives onboarding before entering the habit UI.
    const failedRequests = [];
    page.on('requestfailed',request => {
      failedRequests.push(request.url() + ': ' + (request.failure()?.errorText || 'request failed'));
    });
    await page.goto(origin, { waitUntil: 'networkidle' });
    const startupState = await page.evaluate(() => ({
      settingsModel:typeof window.SettingsModel,
      appReady:window.HabitAppReady instanceof Promise,
      scripts:Array.from(document.scripts).map(script=>script.src).filter(Boolean)
    }));
    assert.equal(startupState.settingsModel,'object',
      'The settings preferences model must load before app.js. Page errors: ' +
      pageErrors.join(' | ') + '. Failed requests: ' + failedRequests.join(' | '));
    assert.equal(startupState.appReady,true,
      'The app bootstrap must start after the model scripts load. State: ' +
      JSON.stringify(startupState) + '. Page errors: ' + pageErrors.join(' | '));
    await page.evaluate(() => window.HabitAppReady);
    // This browser suite deliberately enables the localStorage test adapter for
    // deterministic UI and quota-failure scenarios. tests/storage.cjs separately
    // verifies the production IndexedDB backend in a non-test browser context.
    const testStorageBackend = await page.evaluate(() => window.HabitStorage.backend);
    assert.equal(testStorageBackend,'localstorage-test',
      'the UI regression harness must use its deterministic test storage adapter');
    await page.locator('[data-first-run="true"]').waitFor();
    assert.equal(await page.getByRole('heading',{name:'Habit SLOs: miss a day, stay within budget'}).count(),1,
      'The first-run screen must explain the product promise');
    assert.equal(await page.getByRole('button',{name:'Try with sample data'}).count(),1,
      'First run must offer a safe sample-data path');
    assert.equal(await page.locator('#tabs').isVisible(),false,
      'Primary navigation should remain deferred until onboarding is completed');
    await page.getByRole('button',{name:'Start with an empty tracker'}).click();
    await page.getByRole('heading', { name: 'Today' }).waitFor();
    assert.equal(await page.locator('#view .large-title').isVisible(), true,
      'Each tab must render its large title in the scrollable content');
    const emptyState = page.locator('#view .empty');
    await emptyState.waitFor();
    assert.match(await emptyState.innerText(), /Start your first habit/,
      'Fresh profiles should continue to receive the first-habit guidance');
    assert.equal(await page.locator('#topbar').isVisible(), true,
      'The compact navigation bar must remain visible');
    assert.equal(await page.locator('#btnAdd').isVisible(), true,
      'The New Habit action must be visible in the top toolbar on Today');
    assert.equal(await page.locator('#topbar #btnAdd').count(), 1,
      'The primary Add action must live in the top toolbar, not as a floating button');
    assert.doesNotMatch(await page.locator('#btnAdd').getAttribute('class'), /\bfab-add\b/);
    assert.equal(await page.locator('#topbar .brand-icon').count(),0,
      'The legacy brand tile must be removed from the compact navigation bar');
    assert.equal(await page.locator('#btnAdd svg').count(),1,
      'The toolbar Add action must contain one accessible SVG icon');

    assert.equal(await page.locator('#tabs [data-view="today"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('#tabs [data-view="stats"]').getAttribute('aria-current'), null);

    // iPhone HIG regression baseline: floating navigation, scalable text,
    // content margins, non-truncated habit names, and reduced-motion support.
    const higPage = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true
    });
    await higPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await higPage.goto(origin, { waitUntil: 'networkidle' });
    const phoneLayout = await higPage.locator('#tabs').evaluate(node => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return {
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        radius: parseFloat(style.borderTopLeftRadius),
        position: style.position,
        contentPadding: getComputedStyle(document.querySelector('#view')).paddingLeft
      };
    });
    assert.equal(phoneLayout.position, 'fixed');
    assert.ok(phoneLayout.left >= 16 && phoneLayout.right <= 374,
      'iPhone tab bar should float inside the 16pt horizontal safe margin: ' +
      JSON.stringify(phoneLayout));
    assert.ok(phoneLayout.width <= 358,
      'iPhone tab bar should not span the full screen width: ' + JSON.stringify(phoneLayout));
    assert.ok(phoneLayout.bottom < 840 && phoneLayout.radius >= 20,
      'iPhone tab bar should be a floating capsule above the home indicator: ' +
      JSON.stringify(phoneLayout));
    const fabContrast = await higPage.locator('#btnAdd').evaluate(button => {
      const rgb = value => {
        const channels = String(value).match(/[\d.]+/g);
        if (!channels || channels.length < 3) {
          throw new Error('Expected an RGB color for contrast calculation, received: ' + value);
        }
        return channels.slice(0,3).map(Number);
      };
      const luminance = color => {
        const channels = rgb(color).map(value => value / 255).map(value =>
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        return 0.2126*channels[0] + 0.7152*channels[1] + 0.0722*channels[2];
      };
      const background = getComputedStyle(button).backgroundColor;
      const foreground = getComputedStyle(button).color;
      const pair = [luminance(background),luminance(foreground)].sort((a,b) => b-a);
      return { ratio:(pair[0]+0.05)/(pair[1]+0.05),background,foreground };
    });
    assert.ok(fabContrast.ratio >= 3,
      'The primary add icon must meet 3:1 non-text contrast: ' + JSON.stringify(fabContrast));
    assert.equal(phoneLayout.contentPadding, '16px',
      'Compact-width content margins should be 16pt');
    const semanticType = await higPage.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        largeTitle:style.getPropertyValue('--type-large-title').trim(),
        title1:style.getPropertyValue('--type-title-1').trim(),
        body:style.getPropertyValue('--type-body').trim(),
        caption2:style.getPropertyValue('--type-caption-2').trim()
      };
    });
    assert.deepEqual(semanticType, {
      largeTitle:'2.125rem', title1:'1.75rem', body:'1.0625rem', caption2:'0.6875rem'
    }, 'The interface must expose the shared semantic iOS typography scale');

    const phoneTargets = await higPage.locator('#btnAdd, #tabs .tab').evaluateAll(nodes =>
      nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { label: node.getAttribute('aria-label'), width: rect.width, height: rect.height };
      })
    );
    assert.ok(phoneTargets.every(target => target.width >= 44 && target.height >= 44),
      'Primary iPhone actions must meet 44x44pt minimum targets: ' + JSON.stringify(phoneTargets));

    await higPage.getByRole('button', { name: 'Add habit' }).click();
    const formTargets = await higPage.locator('button:visible').evaluateAll(nodes =>
      nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return {
          label: node.getAttribute('aria-label') || node.innerText.trim(),
          width: rect.width,
          height: rect.height
        };
      })
    );
    assert.ok(formTargets.every(target => target.width >= 44 && target.height >= 44),
      'Every visible Add Habit control must meet 44x44pt minimum targets: ' +
      JSON.stringify(formTargets));
    await higPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    const carouselDotTarget = await higPage.evaluate(() => {
      const dot = document.createElement('button');
      dot.className = 'carousel-dot';
      dot.setAttribute('aria-label', 'View Morning habits');
      document.body.appendChild(dot);
      const rect = dot.getBoundingClientRect();
      const target = { width: rect.width, height: rect.height };
      dot.remove();
      return target;
    });
    assert.ok(carouselDotTarget.width >= 44 && carouselDotTarget.height >= 44,
      'Carousel pagination dots need a 44x44pt hit area: ' + JSON.stringify(carouselDotTarget));

    const textScale = await higPage.evaluate(() => {
      document.documentElement.style.fontSize = '20px';
      const result = {
        root: getComputedStyle(document.documentElement).fontSize,
        body: getComputedStyle(document.body).fontSize
      };
      document.documentElement.style.removeProperty('font-size');
      return result;
    });
    assert.ok(parseFloat(textScale.body) >= 20,
      'Body typography must scale with the root text size rather than remain fixed in pixels: ' +
      JSON.stringify(textScale));

    // Liquid Glass is reserved for the top functional layer. It must float
    // above content, remain legible, and never be covered by the modal layer.
    const controlLayers = await higPage.evaluate(() => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      const tabs = document.querySelector('#tabs');
      const tabGlass = style('#tabs');
      const contentSurface = style('#view');
      return {
        topbarZ:Number(style('#topbar').zIndex),
        tabsZ:Number(tabGlass.zIndex),
        modalZ:Number(style('.modal').zIndex),
        addInTopbar:document.querySelector('#topbar #btnAdd') !== null,
        tabsBackdrop:tabGlass.backdropFilter || tabGlass.webkitBackdropFilter,
        tabsOverflow:tabGlass.overflow,
        tabsRadius:parseFloat(tabGlass.borderTopLeftRadius),
        topEdge:getComputedStyle(tabs,'::before').content,
        bottomEdge:tabGlass.borderBottomWidth,
        activeBackground:getComputedStyle(document.querySelector('#tabs .tab.active')).backgroundColor,
        contentBackdrop:contentSurface.backdropFilter || contentSurface.webkitBackdropFilter
      };
    });
    assert.ok(controlLayers.topbarZ < controlLayers.tabsZ &&
      controlLayers.tabsZ < controlLayers.modalZ,
      'Top bar, glass navigation and modal must have a predictable control-layer order: ' +
      JSON.stringify(controlLayers));
    assert.equal(controlLayers.addInTopbar,true,
      'The Add action must be part of the top toolbar layer');
    assert.equal(await higPage.locator('#tabs .tab[aria-current="page"] svg circle[fill="currentColor"]').count(),1,
      'The selected Today tab must render its filled system icon');
    assert.ok(controlLayers.tabsRadius >= 20,
      'Liquid Glass navigation should retain its floating capsule silhouette');
    assert.equal(controlLayers.tabsOverflow,'visible',
      'Glass navigation must not clip keyboard focus outlines');
    assert.equal(controlLayers.topEdge, 'none',
      'The glass navigation must not use decorative gradient pseudo-elements');
    assert.notEqual(controlLayers.bottomEdge, '0px',
      'The glass navigation must retain a subtle semantic separator');
    assert.equal(controlLayers.activeBackground,'rgba(0, 0, 0, 0)',
      'The selected tab must use a tinted icon rather than a tinted background pill');
    const tabIconStyle = await higPage.locator('#tabs .tab[aria-current="page"] svg').evaluate(node => ({
      viewBox:node.getAttribute('viewBox'),
      width:node.getAttribute('width'),
      strokeWidth:node.getAttribute('stroke-width'),
      ariaHidden:node.getAttribute('aria-hidden'),
      labelSize:getComputedStyle(document.querySelector('#tabs .tab')).fontSize,
      letterSpacing:getComputedStyle(document.querySelector('#tabs .tab')).letterSpacing
    }));
    assert.equal(tabIconStyle.viewBox,'0 0 24 24');
    assert.equal(tabIconStyle.width,'24');
    assert.equal(tabIconStyle.strokeWidth,'1.65');
    assert.equal(tabIconStyle.ariaHidden,'true');
    assert.equal(tabIconStyle.labelSize,'11px');
    assert.equal(tabIconStyle.letterSpacing,'normal',
      'Tab labels must use native optical tracking rather than fixed negative letter spacing');
    assert.notEqual(controlLayers.tabsBackdrop,'none',
      'Navigation should use progressive translucent material in supported browser engines');
    assert.equal(controlLayers.contentBackdrop, 'none',
      'Liquid Glass material should stay on functional controls, not ordinary content cards');

    // Date and weekday labels must follow the browser locale while retaining
    // the user's explicit Sunday/Monday week-start preference.
    const localePage = await browser.newPage({
      locale:'de-DE',
      viewport:{width:390,height:844}
    });
    await localePage.addInitScript(() => { window.__HT_TEST__ = true; });
    await localePage.goto(origin,{waitUntil:'networkidle'});
    const localeFormatting = await localePage.evaluate(() => ({
      locale:navigator.language,
      date:window.__HT_TEST_API__.formatDate(new Date(2025,0,5),{
        weekday:'long',day:'numeric',month:'long',year:'numeric'
      }),
      expectedDate:new Intl.DateTimeFormat('de-DE',{
        weekday:'long',day:'numeric',month:'long',year:'numeric'
      }).format(new Date(2025,0,5)),
      weekdays:window.__HT_TEST_API__.getWeekdayLabels(1,'short')
    }));
    assert.equal(localeFormatting.locale,'de-DE');
    assert.equal(localeFormatting.date,localeFormatting.expectedDate);
    assert.deepEqual(localeFormatting.weekdays,
      Array.from({length:7},(_,index) => new Intl.DateTimeFormat('de-DE',{weekday:'short'})
        .format(new Date(2024,0,8+index))));
    await localePage.close();

    // Exercise all accessible text presets, including a 300% maximum stress
    // level, through the real Settings UI rather than changing CSS by hand.
    await higPage.locator('#tabs [data-view="settings"]').click();
    await higPage.getByRole('button', { name:/Text size/ }).click();
    const textOptions = [
      ['Standard (100%)','16px'],
      ['Large (125%)','20px'],
      ['Larger (150%)','24px'],
      ['Extra large (200%)','32px'],
      ['Maximum (325%)','52px']
    ];
    for (const [label, expectedSize] of textOptions) {
      await higPage.getByRole('button', { name:label, exact:true }).click();
      const scale = await higPage.evaluate(() => ({
        name:document.documentElement.dataset.textSize,
        fontSize:getComputedStyle(document.documentElement).fontSize
      }));
      assert.equal(scale.fontSize, expectedSize,
        label + ' must apply the expected root text size');
      assert.equal(await higPage.getByRole('button', { name:label, exact:true }).getAttribute('aria-pressed'),'true',
        label + ' must expose its selected state');
    }
    const systemTextOption = higPage.getByRole('button', { name:'Match System (Apple)', exact:true });
    const systemTextSupported = await higPage.evaluate(() =>
      window.__HT_TEST_API__.supportsSystemTextSize());
    assert.equal(await systemTextOption.isDisabled(),!systemTextSupported,
      'System text mode must only be enabled when the browser supports the Apple Dynamic Type shorthand');
    if (systemTextSupported) {
      await systemTextOption.click();
      const systemMode = await higPage.evaluate(() => ({
        mode:document.documentElement.dataset.textSizeMode,
        size:document.documentElement.dataset.textSize
      }));
      assert.deepEqual(systemMode,{mode:'system',size:'maximum'},
        'System mode must preserve the last selected manual size as a fallback');
      assert.equal(await systemTextOption.getAttribute('aria-pressed'),'true',
        'System mode must expose its selected state');
      await higPage.getByRole('button', { name:'Maximum (325%)', exact:true }).click();
    }

    await higPage.getByRole('button', { name:'Done', exact:true }).click();
    assert.equal(await higPage.getByRole('switch', { name:'Haptic feedback' }).count(),1,
      'Settings must expose Haptic feedback as an accessible native switch');
    assert.equal(await higPage.getByRole('switch', { name:'Streak Grace' }).count(),1,
      'Settings must expose Streak Grace as an accessible native switch');
    assert.equal(await higPage.getByLabel('Week starts on', {exact:true}).count(),1,
      'Week Start must be available as an inline native selection control');
    const themeDisclosure = higPage.getByRole('button',{name:/^Theme /});
    assert.equal(await themeDisclosure.getAttribute('aria-label'),null,
      'Settings disclosure names must be derived from their visible title and value');
    assert.equal(await higPage.getByRole('button',{name:'Theme Default',exact:true}).count(),1,
      'The Theme disclosure accessible name must include its visible value');

    const largeTitleCollapse = await higPage.evaluate(async () => {
      const spacer = document.createElement('div');
      spacer.style.height = '1200px';
      const view = document.querySelector('#view');
      view.scrollTop = 0;
      await new Promise(resolve => setTimeout(resolve, 150));
      view.appendChild(spacer);
      const scrollHeight = view.scrollHeight;
      const clientHeight = view.clientHeight;
      let scrollEventSeen = false;
      view.addEventListener('scroll',() => { scrollEventSeen = true; },{once:true});
      const title = document.querySelector('#view .large-title');
      const initialTitleBottom = title.getBoundingClientRect().bottom;
      const initialViewTop = view.getBoundingClientRect().top;
      const requiredScroll = Math.ceil(initialTitleBottom - initialViewTop + 12);
      view.scrollTop = requiredScroll;
      await new Promise(resolve => setTimeout(resolve, 150));
      const scrollTop = view.scrollTop;
      const titleRect = title.getBoundingClientRect();
      const viewRect = view.getBoundingClientRect();
      const collapsed = document.querySelector('#topbar').classList.contains('is-scrolled');
      view.scrollTop = 0;
      await new Promise(resolve => setTimeout(resolve, 150));
      const expanded = !document.querySelector('#topbar').classList.contains('is-scrolled');
      spacer.remove();
      return {
        collapsed,expanded,scrollTop,scrollHeight,clientHeight,scrollEventSeen,
        titleBottom:titleRect.bottom,viewTop:viewRect.top,requiredScroll,
        overflowY:getComputedStyle(view).overflowY
      };
    });
    assert.ok(largeTitleCollapse.scrollHeight > largeTitleCollapse.clientHeight &&
      largeTitleCollapse.scrollTop > 0,
      'The tab content must be a bounded vertical scroll container: ' + JSON.stringify(largeTitleCollapse));
    assert.equal(largeTitleCollapse.collapsed,true,
      'Inline navigation title must appear after the large title scrolls out of view: ' + JSON.stringify(largeTitleCollapse));
    assert.equal(largeTitleCollapse.expanded,true,
      'Inline navigation title must hide when the large title returns: ' + JSON.stringify(largeTitleCollapse));

    const maximumLayout = await higPage.evaluate(() => {
      const rect = selector => {
        const node = document.querySelector(selector);
        const box = node.getBoundingClientRect();
        return { left:box.left, right:box.right, top:box.top, bottom:box.bottom,
          width:box.width, height:box.height };
      };
      return {
        viewportWidth:window.innerWidth,
        documentWidth:document.documentElement.scrollWidth,
        title:rect('#topbar h1'),
        tabs:rect('#tabs'),
        add:rect('#btnAdd')
      };
    });
    assert.ok(maximumLayout.documentWidth <= maximumLayout.viewportWidth + 1,
      'Maximum text size must not create horizontal page overflow: ' + JSON.stringify(maximumLayout));
    assert.ok(maximumLayout.tabs.left >= 0 &&
      maximumLayout.tabs.right <= maximumLayout.viewportWidth + 1,
      'Navigation must remain inside the viewport at maximum text size: ' + JSON.stringify(maximumLayout));
    assert.ok(maximumLayout.title.right <= maximumLayout.viewportWidth + 1,
      'The primary page title must not be clipped at maximum text size: ' + JSON.stringify(maximumLayout));
    await higPage.locator('#tabs [data-view="today"]').click();
    await higPage.getByRole('button', { name:'Add habit' }).click();
    const longName = 'Long accessibility stress test habit';
    await higPage.locator('#modal-content').getByRole('textbox', { name:'Name', exact:true }).fill(longName);
    await higPage.locator('#modal-content').getByRole('button', { name:'Save', exact:true }).click();
    await waitForActiveTodayWindow(higPage);
    const longNameLayout = await higPage.locator('.today-slide.active .habit-name').filter({ hasText:longName }).evaluate(node => {
      const box = node.getBoundingClientRect();
      return { left:box.left, right:box.right, width:box.width,
        scrollWidth:node.scrollWidth, clientWidth:node.clientWidth,
        whiteSpace:getComputedStyle(node).whiteSpace,
        overflow:getComputedStyle(node).overflow,
        height:box.height };
    });
    assert.ok(longNameLayout.right <= maximumLayout.viewportWidth + 1 &&
      longNameLayout.scrollWidth <= longNameLayout.clientWidth + 2 &&
      longNameLayout.whiteSpace !== 'nowrap' &&
      longNameLayout.overflow !== 'hidden',
      'Long habit names must remain readable at 325% text size: ' + JSON.stringify(longNameLayout));
    await higPage.reload({ waitUntil:'networkidle' });
    await waitForActiveTodayWindow(higPage);
    assert.equal(await higPage.evaluate(() => document.documentElement.dataset.textSize),'maximum',
      'Selected maximum text size must persist after reload');
    assert.equal(await higPage.evaluate(() => document.documentElement.dataset.textSizeMode),'manual',
      'Choosing a manual preset must disable system matching and persist that mode');
    assert.equal(await higPage.locator('.today-slide.active .habit-name').filter({ hasText:longName }).count(),1,
      'Text-size preference must not affect saved habit data');

    const noTruncation = await higPage.evaluate(() => {
      const sample = document.createElement('div');
      sample.className = 'habit-name';
      sample.textContent = 'A deliberately long user-created habit name that must wrap instead of being clipped';
      document.body.appendChild(sample);
      const style = getComputedStyle(sample);
      const result = {
        whiteSpace: style.whiteSpace,
        overflow: style.overflow,
        textOverflow: style.textOverflow
      };
      sample.remove();
      return result;
    });
    assert.ok(noTruncation.whiteSpace !== 'nowrap' &&
      noTruncation.overflow !== 'hidden' && noTruncation.textOverflow !== 'ellipsis',
      'User-created habit names must wrap and remain readable: ' + JSON.stringify(noTruncation));

    // Test regular-width layouts in a desktop/tablet context. Device emulation
    // with isMobile=true intentionally retains mobile viewport semantics.
    const tabletPage = await browser.newPage({ viewport: { width: 834, height: 1112 } });
    await tabletPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await tabletPage.goto(origin, { waitUntil: 'networkidle' });
    const tabletMargin = await tabletPage.locator('#view').evaluate(node => getComputedStyle(node).paddingLeft);
    assert.equal(tabletMargin, '20px', 'Regular-width content margins should be 20pt');
    await tabletPage.close();

    await higPage.emulateMedia({ reducedMotion: 'reduce' });
    const reducedMotion = await higPage.locator('.modal-sheet').evaluate(node => ({
      animationDuration: getComputedStyle(node).animationDuration,
      transitionDuration: getComputedStyle(node).transitionDuration
    }));
    assert.ok(
      reducedMotion.animationDuration.split(',').every(value => parseFloat(value) <= 0.001) &&
      reducedMotion.transitionDuration.split(',').every(value => parseFloat(value) <= 0.001),
      'Reduced Motion must disable non-essential animation and transitions: ' +
      JSON.stringify(reducedMotion)
    );
    // Narrow iPhone month-calendar dates must remain full 44pt touch targets.
    const narrowPage = await browser.newPage({
      viewport: { width: 320, height: 700 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true
    });
    await narrowPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await narrowPage.goto(origin, { waitUntil: 'networkidle' });
    await narrowPage.getByRole('button').filter({ hasText: 'Read 10 pages' }).click();
    await narrowPage.locator('.today-slide.active .habit-open').first().click();
    const narrowCalendarDay = narrowPage.locator('.modal-sheet .cal button.day:not([disabled])').first();
    await narrowCalendarDay.waitFor();
    const dailyNote = narrowPage.locator('textarea[aria-label="Daily note"]');
    await dailyNote.waitFor();
    assert.equal(await dailyNote.getAttribute('maxlength'),'2000',
      'The daily note editor must expose the same 2,000-character limit as JSON import validation');
    const narrowDayTarget = await narrowCalendarDay.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    assert.ok(narrowDayTarget.width >= 44 && narrowDayTarget.height >= 44,
      'Calendar date buttons on a 320pt iPhone must meet 44x44pt: ' +
      JSON.stringify(narrowDayTarget));
    await narrowPage.close();

    await higPage.close();


    // Parked habit UI regressions: SLO guidance, compact goal actions and Trends ordering.
    const uiRegressionPage = await browser.newPage({
      viewport:{width:390,height:844},
      deviceScaleFactor:2,
      isMobile:true,
      hasTouch:true
    });
    await uiRegressionPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await uiRegressionPage.goto(origin,{waitUntil:'networkidle'});
    await uiRegressionPage.getByRole('heading',{name:'Today'}).waitFor();

    await uiRegressionPage.getByRole('button',{name:'Add habit'}).click();
    await uiRegressionPage.locator('#habit-summary-tracking').click();
    await uiRegressionPage.locator('#habit-form-slo-help').waitFor();
    const sloHelpText = await uiRegressionPage.locator('#habit-form-slo-help').innerText();
    assert.match(sloHelpText,/last seven complete days/i,
      'The SLO field must name the seven complete-day measurement window');
    assert.match(sloHelpText,/today is excluded/i,
      'The SLO field must clarify that today is not part of the calculation');
    assert.match(sloHelpText,/rest days/i,
      'The SLO field must explain that recorded rest days are excluded');
    assert.match(sloHelpText,/error budget/i,
      'The SLO field must define the error budget');
    assert.match(sloHelpText,/independent of streaks/i,
      'The SLO field must state that streaks are a separate metric');
    const dailySloExample = await uiRegressionPage.locator('#habit-form-slo-example').innerText();
    assert.match(dailySloExample,/6 of 7/i,
      'A daily 80% SLO must explain the whole-opportunity threshold (6 of 7)');
    assert.match(dailySloExample,/error budget of 1/i,
      'A daily 80% SLO must explain its one-miss error budget');
    await uiRegressionPage.locator('#habit-summary-schedule').click();
    await uiRegressionPage.locator('#habit-form-schedule').selectOption('weekdays');
    const weekdaySloExample = await uiRegressionPage.locator('#habit-form-slo-example').innerText();
    assert.match(weekdaySloExample,/4 of 5/i,
      'The SLO example must update when the schedule changes');
    assert.match(weekdaySloExample,/error budget of 1/i,
      'A weekday 80% SLO must expose its schedule-specific error budget');
    await uiRegressionPage.locator('#habit-form-schedule').selectOption('custom_week');
    await uiRegressionPage.locator('#habit-form-target').fill('5');
    const customWeekSloExample = await uiRegressionPage.locator('#habit-form-slo-example').innerText();
    assert.match(customWeekSloExample,/4 of 5/i,
      'Changing a custom weekly target must refresh the SLO opportunity count');
    assert.match(customWeekSloExample,/error budget of 1/i,
      'Changing a custom weekly target must refresh its permitted-miss budget');
    await uiRegressionPage.locator('#habit-form-schedule').selectOption('specific_days');
    await uiRegressionPage.locator('.day-seg [aria-label="Friday"]').click();
    const specificDaysSloExample = await uiRegressionPage.locator('#habit-form-slo-example').innerText();
    assert.match(specificDaysSloExample,/4 of 4/i,
      'Changing an individual scheduled day must refresh the SLO example');
    await uiRegressionPage.locator('#habit-form-schedule').selectOption('weekly');
    const weeklySloExample = await uiRegressionPage.locator('#habit-form-slo-example').innerText();
    assert.match(weeklySloExample,/1 of 1/i,
      'A 1×/week habit has one SLO opportunity in seven days');
    assert.match(weeklySloExample,/error budget of 0/i,
      'A 1×/week 80% SLO does not round up to a whole missed opportunity');
    await uiRegressionPage.locator('.habit-form-header').getByRole('button',{name:'Cancel'}).click();

    async function createGoalHabit(name,direction){
      await uiRegressionPage.getByRole('button',{name:'Add habit'}).click();
      await uiRegressionPage.locator('#habit-form-name').fill(name);
      await uiRegressionPage.locator('#habit-summary-tracking').click();
      await uiRegressionPage.locator('#habit-form-goal-direction').selectOption(direction);
      assert.equal(await uiRegressionPage.locator('#habit-form-slo-help').isHidden(),true,
        direction+' habits must not display a Build-only SLO explanation');
      if(direction==='reduce') await uiRegressionPage.locator('#habit-form-limit-value').fill('3');
      await uiRegressionPage.locator('.habit-form-header').getByRole('button',{name:'Save'}).click();
      await waitForActiveTodayWindow(uiRegressionPage);
      return uiRegressionPage.locator('.today-slide.active [data-habit-id]').filter({hasText:name});
    }
    for(const [name,direction] of [['Break row regression','break'],['Reduce row regression','reduce']]){
      const row=await createGoalHabit(name,direction);
      await row.waitFor();
      const layout=await row.evaluate(node=>{
        const action=node.querySelector('.habit-log-action');
        const actionRect=action?.getBoundingClientRect();
        const rowRect=node.getBoundingClientRect();
        const nameRect=node.querySelector('.habit-name')?.getBoundingClientRect();
        return {
          actionPresent:Boolean(action),
          actionDisplay:action ? getComputedStyle(action).display : null,
          actionWidth:actionRect?.width || 0,
          rowWidth:rowRect.width,
          rowHeight:rowRect.height,
          nameWidth:nameRect?.width || 0
        };
      });
      assert.equal(layout.actionPresent,true,direction+' rows must expose the compact goal action');
      assert.ok(['flex','inline-flex'].includes(layout.actionDisplay),
        direction+' action must use a compact flex layout rather than the inherited full-width block button styling');
      assert.ok(layout.actionWidth < layout.rowWidth*.45,
        direction+' action must not consume most of the horizontal habit row: '+JSON.stringify(layout));
      assert.ok(layout.nameWidth > 120 && layout.rowHeight < 104,
        direction+' habit content must remain readable without making the carousel excessively tall: '+JSON.stringify(layout));
    }
    const buildRow=uiRegressionPage.locator('.today-slide.active [data-habit-id]').filter({hasText:'Read 10 pages'});
    if(await buildRow.count()){
      const buildHeight=await buildRow.first().evaluate(node=>node.getBoundingClientRect().height);
      assert.ok(buildHeight<104,'The existing Build row layout must remain compact');
    }

    await uiRegressionPage.locator('#tabs [data-view="stats"]').click();
    await uiRegressionPage.locator('#stats-tab-trends').click();
    const trendsOrder=await uiRegressionPage.locator('.stats-collapsible').evaluateAll(nodes=>
      nodes.map(node=>node.dataset.statsSection)
    );
    assert.deepEqual(trendsOrder,['categories','weekly','monthly','yearly'],
      'Trends disclosures must appear in the requested Category, Weekly, Monthly, Yearly order');

    // Personal Reliability Overview keeps SLO, error budget and streak as separate signals.
    await uiRegressionPage.evaluate(()=>{
      const api=window.__HT_TEST_API__;
      const today=new Date();
      today.setHours(0,0,0,0);
      const habit={
        id:api.newId(),name:'Overview reliability example',color:'#B7CDE3',
        type:'daily',order:999,archived:false,paused:false,
        startDate:'2026-01-01',specificDays:[0,1,2,3,4,5,6],
        timeOfDay:'anytime',category:'Learning',goalDirection:'build',
        sloTarget:80,trackingType:'binary',targetValue:null,unit:''
      };
      const current=api.getState();
      api.setState({...current,habits:[...current.habits,habit]});
      for(let offset=7;offset>=1;offset--){
        if(offset===3) continue; // One miss breaks the streak but remains within the 80% SLO budget.
        const date=new Date(today);
        date.setDate(date.getDate()-offset);
        const key=api.formatLocalDate(date);
        api.activityStore.set({
          habitId:habit.id,date:key,schemaVersion:1,status:'completed',source:'app',
          value:null,durationSeconds:null,completedAt:null,createdAt:null,
          updatedAt:new Date().toISOString(),reason:null
        });
      }
    });
    await uiRegressionPage.locator('#stats-tab-overview').click();
    const reliabilityRow=uiRegressionPage.locator('.stats-sre-row')
      .filter({hasText:'Overview reliability example'});
    await reliabilityRow.waitFor();
    assert.equal(await reliabilityRow.locator('.stats-sre-metric').count(),3,
      'Build reliability overview must render SLO, error budget and streak as three distinct metrics');
    const reliabilityMetrics=await reliabilityRow.locator('.stats-sre-metric').allInnerTexts();
    assert.match(reliabilityMetrics[0],/SLO attainment/i);
    assert.match(reliabilityMetrics[0],/86%/);
    assert.match(reliabilityMetrics[1],/Error budget/i);
    assert.match(reliabilityMetrics[1],/0 of 1/);
    assert.match(reliabilityMetrics[2],/Streak/i);
    assert.match(reliabilityMetrics[2],/2 current/);
    assert.match(reliabilityMetrics[2],/4 best/);
    await uiRegressionPage.close();


    // Apple-aligned PWA interaction regressions for UI/UX Phases 1–3.
    const phasePage = await browser.newPage({
      viewport:{width:390,height:844},
      deviceScaleFactor:2,
      isMobile:true,
      hasTouch:true
    });
    await phasePage.addInitScript(() => { window.__HT_TEST__ = true; });
    await phasePage.goto(origin,{waitUntil:'networkidle'});
    await phasePage.getByRole('heading',{name:'Today'}).waitFor();
    const starterHabit = phasePage.locator('.template-btn').filter({hasText:'Read 10 pages'}).first();
    await starterHabit.waitFor();
    await starterHabit.click();

    const progressRing = phasePage.locator('#today-progress-card .today-progress-ring');
    await progressRing.waitFor({state:'attached'});
    assert.equal(await progressRing.count(),1,
      'Today should expose a glanceable circular progress ring');
    assert.equal(await progressRing.getAttribute('role'),'progressbar');
    assert.ok(Number(await progressRing.getAttribute('aria-valuenow'))>=0);

    // The floating tab bar hides on downward scrolling and returns on upward scrolling.
    const scrollRoot = phasePage.locator('#view');
    await scrollRoot.evaluate(node=>{
      node.style.flex='none';
      node.style.height='220px';
      node.style.maxHeight='220px';
      node.dispatchEvent(new WheelEvent('wheel',{deltaY:120,bubbles:true}));
      node.scrollTop=160;
      node.dispatchEvent(new Event('scroll'));
    });
    await phasePage.waitForFunction(()=>document.querySelector('#tabs')?.classList.contains('is-minimized'));
    await scrollRoot.evaluate(node=>{
      node.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,bubbles:true}));
      node.scrollTop=60;
      node.dispatchEvent(new Event('scroll'));
    });
    await phasePage.waitForFunction(()=>!document.querySelector('#tabs')?.classList.contains('is-minimized'));

    // Scroll-edge fades communicate when the main content can scroll in either direction.
    const scrollEdgeStates = await scrollRoot.evaluate(async node=>{
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      node.scrollTop=0;
      node.dispatchEvent(new Event('scroll'));
      await frame();
      const spacer=document.createElement('div');
      spacer.style.height='1200px';
      node.appendChild(spacer);
      await frame(); // MutationObserver must reveal the bottom fade without a scroll event.
      const top={before:node.classList.contains('has-scroll-before'),after:node.classList.contains('has-scroll-after')};
      node.scrollTop=100;
      node.dispatchEvent(new Event('scroll'));
      await frame();
      const middle={before:node.classList.contains('has-scroll-before'),after:node.classList.contains('has-scroll-after')};
      node.scrollTop=node.scrollHeight;
      node.dispatchEvent(new Event('scroll'));
      await frame();
      const bottom={before:node.classList.contains('has-scroll-before'),after:node.classList.contains('has-scroll-after')};
      spacer.remove();node.scrollTop=0;
      node.dispatchEvent(new Event('scroll'));
      await frame();
      return {top,middle,bottom};
    });
    assert.deepEqual(scrollEdgeStates,{
      top:{before:false,after:true},
      middle:{before:true,after:true},
      bottom:{before:true,after:false}
    },'Scroll-edge fade states must follow the actual scroll position');

    await phasePage.emulateMedia({reducedMotion:'reduce'});
    const reducedMotionStyle=await phasePage.locator('.grouped-row').first().evaluate(node=>({
      transition:getComputedStyle(node).transitionDuration,
      animation:getComputedStyle(node).animationDuration
    }));
    assert.ok(parseFloat(reducedMotionStyle.transition)<0.001,
      'Reduced motion must suppress nonessential transition timing');
    assert.ok(parseFloat(reducedMotionStyle.animation)<0.001,
      'Reduced motion must suppress nonessential animation timing');
    await phasePage.emulateMedia({reducedMotion:'no-preference'});
    await phasePage.reload({waitUntil:'networkidle'});
    await phasePage.getByRole('heading',{name:'Today'}).waitFor();

    // Create a real Health habit so the semantic category treatment is tested in rendered content.
    await phasePage.getByRole('button',{name:'Add habit'}).click();
    await phasePage.locator('#habit-form-name').fill('Phase UI Health habit');
    await phasePage.locator('#habit-summary-category').click();
    await phasePage.locator('#habit-form-category').selectOption('Health');
    await phasePage.locator('.habit-form-header').getByRole('button',{name:'Save'}).click();
    await waitForActiveTodayWindow(phasePage);

    const healthTodayRow = phasePage.locator('.today-slide.active [data-habit-id]')
      .filter({hasText:'Phase UI Health habit'});
    const healthCategoryBadge = healthTodayRow.locator('.habit-category[data-category="Health"]');
    await healthCategoryBadge.waitFor();
    const healthBadgeBackground = await healthCategoryBadge.evaluate(node =>
      getComputedStyle(node).backgroundColor);
    assert.notEqual(healthBadgeBackground,'rgba(0, 0, 0, 0)',
      'Today category badges should use the same semantic category colours as Category Insights');

    await phasePage.locator('#tabs [data-view="stats"]').click();
    await phasePage.locator('#stats-tab-trends').click();
    await phasePage.locator('[data-stats-toggle="categories"]').click();
    const healthMark = phasePage.locator('.category-mark[data-category="Health"]').first();
    await healthMark.waitFor();
    const categoryStyle = await healthMark.evaluate(node=>({
      background:getComputedStyle(node).backgroundColor,
      color:getComputedStyle(node).color
    }));
    assert.notEqual(categoryStyle.background,'rgba(0, 0, 0, 0)',
      'Category markers must use a semantic category surface, not remain transparent');
    assert.ok(categoryStyle.background && categoryStyle.color,
      'Category markers must retain readable foreground and background colors');

    // Monthly and yearly heatmap cells are touch-sized buttons with an activity detail panel.
    await phasePage.locator('[data-stats-toggle="monthly"]').click();
    const monthlyCell = phasePage.locator('.heatmap-day:not(.future):not(.empty)').first();
    await monthlyCell.waitFor();
    assert.equal(await monthlyCell.evaluate(node=>node.tagName),'BUTTON',
      'Monthly heatmap dates must be interactive buttons');
    const monthlyTarget = await monthlyCell.evaluate(node=>{
      const rect=node.getBoundingClientRect();
      return {width:rect.width,height:rect.height};
    });
    assert.ok(monthlyTarget.width>=44 && monthlyTarget.height>=44,
      'Monthly heatmap date controls must preserve 44x44 touch targets: '+JSON.stringify(monthlyTarget));
    await monthlyCell.click();
    await phasePage.locator('#monthly-heatmap-day-details').waitFor();
    assert.match(await phasePage.locator('#monthly-heatmap-day-details').innerText(),/scheduled|No habits/i);

    await phasePage.locator('[data-stats-toggle="yearly"]').click();
    const yearlyCell = phasePage.locator('.year-day:not(.future):not(.empty)').first();
    await yearlyCell.waitFor();
    assert.equal(await yearlyCell.evaluate(node=>node.tagName),'BUTTON',
      'Yearly 7×52 heatmap dates must be individually selectable');
    const yearlyTarget = await yearlyCell.evaluate(node=>{
      const rect=node.getBoundingClientRect();
      return {width:rect.width,height:rect.height};
    });
    assert.ok(yearlyTarget.width>=44 && yearlyTarget.height>=44,
      'Yearly heatmap touch targets must be at least 44x44: '+JSON.stringify(yearlyTarget));
    await yearlyCell.click();
    await phasePage.locator('#year-heatmap-day-details').waitFor();

    // Selecting cells can scroll down and minimize the tab bar. Scroll back up before navigation.
    await phasePage.locator('#view').evaluate(node=>{
      node.scrollTop=0;
      node.dispatchEvent(new Event('scroll'));
    });
    await phasePage.waitForFunction(()=>!document.querySelector('#tabs')?.classList.contains('is-minimized'));

    // The habit detail sheet presents current and longest streaks as a primary metric.
    await phasePage.locator('#tabs [data-view="today"]').click();
    await waitForActiveTodayWindow(phasePage);
    const healthRow = phasePage.locator('.today-slide.active [data-habit-id]').filter({hasText:'Phase UI Health habit'});
    await healthRow.locator('.habit-open').click();
    await phasePage.locator('.habit-streak-summary').waitFor();
    assert.match(await phasePage.locator('.habit-streak-summary').innerText(),/Current streak/i);
    assert.match(await phasePage.locator('.habit-streak-summary').innerText(),/Longest streak/i);
    await phasePage.locator('.habit-streak-summary').waitFor({state:'visible'});
    await phasePage.locator('.sheet-header').getByRole('button',{name:'Done'}).click();

    // Quantitative/timer logging offers target-derived quick-add presets without removing manual entry.
    const quickLogSeed = await phasePage.evaluate(()=>{
      const api=window.__HT_TEST_API__;
      const today=api.formatLocalDate(new Date());
      const habit={
        id:api.newId(),name:'Phase quick log',category:'Learning',color:'#B7CDE3',
        type:'daily',order:999,archived:false,paused:false,startDate:today,
        specificDays:[0,1,2,3,4,5,6],customTarget:4,timeOfDay:'anytime',
        goalDirection:'build',trackingType:'quantitative',targetValue:100,unit:'pages'
      };
      const current=api.getState();
      current.habits.push(habit);
      api.setState(current);
      api.openTrackingEntry(habit.id,today);
      return {id:habit.id,today};
    });
    const quickPresets = phasePage.locator('.quick-log-presets [data-quick-log-preset]');
    assert.equal(await quickPresets.count(),3,
      'Measured habits should expose quarter, half and full-target quick additions');

    // A user can save a custom quick-log amount as a favourite without logging it immediately.
    await phasePage.locator('#habit-progress-amount').fill('25');
    await phasePage.getByRole('button',{name:'Save entered amount as favourite'}).click();
    const savedFavorite = phasePage.locator('[data-quick-log-favorite]');
    await savedFavorite.waitFor();
    assert.equal(await savedFavorite.count(),1,'A custom amount should appear as a saved quick-log favourite');
    const favoriteBeforeLogging = await phasePage.evaluate(({id,today})=>
      window.__HT_TEST_API__.activityStore.get(id,today) ?? null,quickLogSeed);
    assert.equal(favoriteBeforeLogging,null,'Saving a favourite must not record habit progress');
    await phasePage.locator('.sheet-header').getByRole('button',{name:'Cancel'}).click();

    // Favourites must not be mislabelled when a habit's measurement unit changes.
    await phasePage.evaluate(({id,today})=>{
      const api=window.__HT_TEST_API__;
      const current=api.getState();
      current.habits.find(habit=>habit.id===id).unit='kilometres';
      api.setState(current);
      api.openTrackingEntry(id,today);
    },quickLogSeed);
    assert.equal(await phasePage.locator('[data-quick-log-favorite]').count(),0,
      'A favourite saved in pages must not be presented as kilometres');
    await phasePage.locator('.sheet-header').getByRole('button',{name:'Cancel'}).click();
    await phasePage.evaluate(({id,today})=>{
      const api=window.__HT_TEST_API__;
      const current=api.getState();
      current.habits.find(habit=>habit.id===id).unit='pages';
      api.setState(current);
      api.openTrackingEntry(id,today);
    },quickLogSeed);
    const reopenedFavorite = phasePage.locator('[data-quick-log-favorite]');
    await reopenedFavorite.waitFor();
    await reopenedFavorite.click();
    const favoriteValue = await phasePage.evaluate(({id,today})=>
      window.__HT_TEST_API__.activityStore.get(id,today)?.value ?? null,quickLogSeed);
    assert.equal(favoriteValue,25,'Selecting a saved favourite must add its saved amount');

    await phasePage.evaluate(({id,today})=>
      window.__HT_TEST_API__.openTrackingEntry(id,today),quickLogSeed);
    await phasePage.locator('[data-remove-quick-log-favorite]').click();
    assert.equal(await phasePage.locator('[data-quick-log-favorite]').count(),0,
      'A saved quick-log favourite must be removable');
    await phasePage.locator('.sheet-header').getByRole('button',{name:'Cancel'}).click();

    await phasePage.evaluate(({id,today})=>{
      const api=window.__HT_TEST_API__;
      const record=api.activityStore.get(id,today);
      if(record) api.activityStore.remove(id,today);
      api.openTrackingEntry(id,today);
    },quickLogSeed);
    await quickPresets.filter({has:phasePage.getByText('½ target',{exact:true})}).click();
    const quickValue = await phasePage.evaluate(({id,today})=>
      window.__HT_TEST_API__.activityStore.get(id,today)?.value ?? null,quickLogSeed);
    assert.equal(quickValue,50,'The half-target preset must record half the configured quantitative target');

    // Add/Edit Habit opens as a medium detent and provides an accessible expand/collapse control.
    await phasePage.getByRole('button',{name:'Add habit'}).click();
    const sheet = phasePage.locator('#modal .modal-sheet.has-detents');
    await sheet.waitFor();
    assert.equal(await sheet.getAttribute('data-sheet-detent'),'medium');
    const detentToggle = phasePage.locator('#habit-form-sheet-detent');
    await detentToggle.waitFor();
    assert.equal(await detentToggle.getAttribute('aria-label'),'Expand sheet',
      'The detent control must expose an accessible expand label');
    assert.equal(await detentToggle.getAttribute('aria-expanded'),'false');
    await detentToggle.click();
    assert.equal(await sheet.getAttribute('data-sheet-detent'),'large');
    assert.equal(await detentToggle.getAttribute('aria-label'),'Collapse sheet');
    assert.equal(await detentToggle.getAttribute('aria-expanded'),'true');
    await detentToggle.click();
    assert.equal(await sheet.getAttribute('data-sheet-detent'),'medium');
    assert.equal(await detentToggle.getAttribute('aria-label'),'Expand sheet');
    await phasePage.locator('.habit-form-header').getByRole('button',{name:'Cancel'}).click();

    // Browser vibration is used only when available and haptics are enabled.
    const browserHaptics = await phasePage.evaluate(()=>{
      const calls=[];
      Object.defineProperty(navigator,'vibrate',{configurable:true,value:duration=>{calls.push(duration);return true;}});
      delete window.webkit;
      window.__HT_TEST_API__.getState().hapticsEnabled=true;
      const supported=window.__HT_TEST_API__.supportsHaptics();
      const fired=window.__HT_TEST_API__.haptic(12);
      window.__HT_TEST_API__.getState().hapticsEnabled=false;
      const disabled=window.__HT_TEST_API__.haptic(12);
      return {supported,fired,disabled,calls};
    });
    assert.equal(browserHaptics.supported,true,'Browser vibration capability should be detected when present');
    assert.equal(browserHaptics.fired,true,'Enabled browser haptics should report success');
    assert.equal(browserHaptics.disabled,false,'Disabled haptics must not trigger the browser capability');
    assert.deepEqual(browserHaptics.calls,[12],'One interaction should request one bounded vibration');

    // A native WKWebView haptics bridge is preferred when present; browser vibration remains the fallback.
    const bridgeHaptics = await phasePage.evaluate(()=>{
      const calls=[];
      Object.defineProperty(window,'webkit',{configurable:true,value:{
        messageHandlers:{habitHaptics:{postMessage:value=>calls.push(value)}}
      }});
      window.__HT_TEST_API__.getState().hapticsEnabled=true;
      const supported=window.__HT_TEST_API__.supportsHaptics();
      const fired=window.__HT_TEST_API__.haptic(8);
      return {supported,fired,calls};
    });
    assert.equal(bridgeHaptics.supported,true,'The app should recognize an available native haptics bridge');
    assert.equal(bridgeHaptics.fired,true,'Native haptic bridge interaction should be reported as handled');
    assert.equal(bridgeHaptics.calls.length,1,'One user action should produce one native haptic message');

    const milestoneHaptics = await phasePage.evaluate(()=>{
      const api=window.__HT_TEST_API__;
      const calls=[];
      window.webkit.messageHandlers.habitHaptics.postMessage=value=>calls.push(value);
      const today=new Date();
      today.setHours(0,0,0,0);
      const start=new Date(today);
      start.setDate(start.getDate()-6);
      const habit={
        id:api.newId(),name:'Milestone haptics',type:'daily',
        startDate:api.formatLocalDate(start),paused:false,
        goalDirection:'build',trackingType:'binary'
      };
      const state=api.getState();
      state.habits.push(habit);
      api.setState(state);
      for(let offset=6;offset>=0;offset--){
        const date=new Date(today);
        date.setDate(date.getDate()-offset);
        const month=api.loadMonth(habit.id,date.getFullYear(),date.getMonth());
        api.saveMonth(habit.id,date.getFullYear(),date.getMonth(),
          api.setBit(month,date.getDate()-1,1));
      }
      api.checkMilestone(habit,today);
      return calls;
    });
    assert.deepEqual(milestoneHaptics,[{type:'impact',style:'medium'}],
      'A 7-day streak milestone should produce one distinct native haptic');

    // Primary actions use capsule geometry; this does not turn content cards into glass surfaces.
    const primaryButtonStyle = await phasePage.evaluate(()=>{
      const sample=document.createElement('button');
      sample.className='btn primary';
      document.body.appendChild(sample);
      const style=getComputedStyle(sample);
      const result={radius:style.borderRadius,background:style.backgroundColor};
      sample.remove();
      return result;
    });
    assert.match(primaryButtonStyle.radius,/999/,'Primary actions should use full capsule corners');
    await phasePage.close();

    // Dialogs expose a name, receive initial focus, trap Tab, and restore focus on Escape.
    await page.getByRole('button', { name:'Add habit' }).click();
    const dialog = page.locator('.modal-sheet');
    const dialogTitleId = await dialog.getAttribute('aria-labelledby');
    assert.ok(dialogTitleId);
    assert.equal(await page.locator('#' + dialogTitleId).getAttribute('role'), 'heading');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'habit-form-name');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Save');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'habit-form-name');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#modal').getAttribute('aria-hidden'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btnAdd');


    // App-owned sheets replace blocking browser-native dialogs and restore focus.
    await page.evaluate(() => {
      const trigger = document.createElement('button');
      trigger.id = 'system-dialog-origin';
      trigger.type = 'button';
      trigger.textContent = 'Dialog origin';
      document.body.appendChild(trigger);
      trigger.focus();
      window.__systemDialogResult = window.__HT_TEST_API__.showAppConfirm(
        'Delete this habit and its history?',
        { title:'Delete habit and history?', confirmLabel:'Delete', cancelLabel:'Keep habit', destructive:true }
      );
    });
    const systemConfirm = page.getByRole('dialog',{name:'Delete habit and history?'});
    await systemConfirm.waitFor();
    assert.equal(await systemConfirm.getAttribute('aria-modal'),'true');
    await systemConfirm.getByText('Delete this habit and its history?',{exact:true}).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()),'Keep habit',
      'Destructive confirmation must place initial focus on the safe cancel action');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__systemDialogResult),false,
      'Escape must resolve a confirmation as cancelled');
    assert.equal(await page.evaluate(() => document.activeElement.id),'system-dialog-origin',
      'Closing an app-owned sheet must restore focus to its trigger');

    await page.evaluate(() => {
      window.__systemDialogResult = window.__HT_TEST_API__.showAppPrompt(
        'Enter the password used to encrypt this backup.',
        { title:'Encrypted backup', inputType:'password', confirmLabel:'Unlock', cancelLabel:'Cancel' }
      );
    });
    const systemPrompt = page.getByRole('dialog',{name:'Encrypted backup'});
    await systemPrompt.waitFor();
    const passwordField = systemPrompt.getByLabel('Password',{exact:true});
    assert.equal(await passwordField.getAttribute('type'),'password');
    assert.equal(await page.evaluate(() => document.activeElement.id),'system-dialog-input',
      'Password sheets must focus the password field initially');
    await passwordField.fill('phase-two-test-password');
    await systemPrompt.getByRole('button',{name:'Unlock',exact:true}).click();
    assert.equal(await page.evaluate(() => window.__systemDialogResult),'phase-two-test-password');

    await page.evaluate(() => {
      window.__systemDialogResult = window.__HT_TEST_API__.showAppAlert(
        'The backup could not be written.',
        { title:'Backup failed' }
      );
    });
    const systemAlert = page.getByRole('alertdialog',{name:'Backup failed'});
    await systemAlert.waitFor();
    await systemAlert.getByText('The backup could not be written.',{exact:true}).waitFor();
    await systemAlert.getByRole('button',{name:'OK',exact:true}).click();
    assert.deepEqual(nativeBrowserDialogs,[],
      'User-facing alerts, confirmations and prompts must stay inside the app');

    // A starter habit can be added and remains after a reload.
    await page.getByRole('button').filter({ hasText: 'Read 10 pages' }).click();
    const starterAfterClick = await page.evaluate(() => ({
      meta: localStorage.getItem('ht:meta:v1'),
      habits: window.__HT_TEST_API__?.getState().habits.map(h => h.name) || [],
      body: document.body.innerText.slice(0,1600),
      view: document.querySelector('#view')?.innerText.slice(0,1200) || ''
    }));
    assert.ok(starterAfterClick.habits.includes('Read 10 pages') &&
      starterAfterClick.meta && starterAfterClick.meta.includes('Read 10 pages') &&
      starterAfterClick.view.includes('Read 10 pages'),
      'Starter habit was not added/rendered after click: ' +
      JSON.stringify({starterAfterClick,pageErrors,browserMessages}));
    await page.reload({ waitUntil: 'networkidle' });
    const starterAfterReload = await page.evaluate(() => ({
      meta: localStorage.getItem('ht:meta:v1'),
      habits: window.__HT_TEST_API__?.getState().habits.map(h => h.name) || [],
      body: document.body.innerText.slice(0,1200)
    }));
    assert.ok(starterAfterReload.habits.includes('Read 10 pages'),
      'Starter habit was not restored after reload: ' + JSON.stringify(starterAfterReload));

    // Create a custom habit through the real form and verify completion persists.
    await page.getByRole('button', { name: 'Add habit' }).click();
    await page.getByPlaceholder('e.g. Read').fill('Evening journaling');
    await page.locator('#habit-summary-category').click();
    await page.locator('#habit-form-category').selectOption('Learning');
    await page.locator('#habit-summary-time').click();
    await page.getByRole('group', { name:'Time of day' })
      .getByRole('button', { name:'Evening, Wind down' }).click();
    await page.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    const customHabit = page.locator('.today-slide.active [data-habit-id]').filter({
      has: page.getByText('Evening journaling', { exact: true })
    });
    await customHabit.waitFor();
    await customHabit.getByText('Learning', { exact: true }).waitFor();

    // A single Search & Filter control opens the shared panel containing both controls.
    assert.equal(await page.locator('#today-filter-panel').count(), 1);
    assert.equal(await page.locator('#today-filter-panel').isHidden(), true);
    assert.equal(await page.locator('.today-icon-btn').count(), 1,
      'Today should expose one combined search/filter action, not two adjacent buttons');
    const searchAndFilterButton = page.getByRole('button', { name:'Search and filter habits' });
    assert.equal(await searchAndFilterButton.count(), 1);
    assert.equal(await page.getByRole('button', { name:'Search habits', exact:true }).count(), 0);
    assert.equal(await page.getByRole('button', { name:'Filter habits', exact:true }).count(), 0);
    await searchAndFilterButton.click();
    await page.locator('#today-filter-panel').waitFor();
    assert.equal(await page.getByRole('button', { name:'Search and filter habits' })
      .getAttribute('aria-expanded'), 'true');

    // Date navigation moves into history but never permits navigation into the future.
    const todayDateLabel = page.locator('.today-date-label');
    await page.getByRole('button', { name:'Previous day' }).click();
    assert.match(await todayDateLabel.innerText(), /^Yesterday/);
    assert.equal(await page.getByRole('button', { name:'Next day' }).isEnabled(), true);
    await page.getByRole('button', { name:'Next day' }).click();
    assert.match(await todayDateLabel.innerText(), /^Today/);
    assert.equal(await page.getByRole('button', { name:'Next day' }).isEnabled(), false);

    // A single populated Evening slot renders one page without redundant pagination.
    assert.equal(await page.locator('.today-slide').count(), 1,
      'A schedule with one populated time slot should render exactly one page');
    assert.equal(await page.locator('.today-slide.active').getAttribute('data-time-of-day'), 'evening');
    assert.equal(await page.locator('.today-slide-heading').count(), 0,
      'Time-of-day title cards should be omitted to preserve vertical screen space');
    assert.equal(await page.locator('.today-slide.active').getAttribute('aria-label'), 'Evening habits',
      'The slide should retain its accessible time-of-day name without a visible heading');
    assert.equal(await page.locator('.carousel-dot').count(), 0,
      'A single page should not display redundant pagination controls');
    const carouselStyle = await page.locator('.today-carousel').evaluate(node => ({
      overflowX:getComputedStyle(node).overflowX,
      snap:getComputedStyle(node).scrollSnapType
    }));
    assert.ok(['auto','scroll'].includes(carouselStyle.overflowX));
    assert.match(carouselStyle.snap, /x mandatory/,
      'Native horizontal scroll snapping should remain enabled');
    const rowTouchAction = await page.locator('.today-slide.active .grouped-row').first()
      .evaluate(node => getComputedStyle(node).touchAction);
    assert.match(rowTouchAction, /pan-x/,
      'Horizontal swipes that start on habit rows must reach the native carousel');
    assert.match(rowTouchAction, /pan-y/,
      'Vertical page scrolling must remain available over habit rows');

    // Search and category filters narrow habit rows without changing overall daily progress.
    const progressBeforeFilter = await page.locator('#today-progress-card').innerText();
    const habitSearch = page.getByRole('searchbox', { name:'Search habits by name or category' });
    await habitSearch.fill('journaling');
    const filteredRows = page.locator('.today-slide.active [data-habit-id]');
    assert.equal(await filteredRows.count(), 1);
    await filteredRows.first().getByText('Evening journaling', { exact:true }).waitFor();
    assert.equal(await page.locator('#today-progress-card').innerText(), progressBeforeFilter);
    await page.getByLabel('Filter habits by category').selectOption('Learning');
    assert.equal(await page.locator('.today-slide.active [data-habit-id]').count(), 1);
    await page.getByRole('button', { name:'Search and filter habits' }).click();
    assert.equal(await page.locator('#today-filter-panel').isHidden(), true,
      'Active filters should remain applied when the combined panel is collapsed');
    await page.getByRole('button', { name:'Search and filter habits' }).click();
    assert.equal(await page.locator('#today-filter-panel').isVisible(), true,
      'Search and filter controls should reopen without losing the active filter');
    await habitSearch.fill('not-a-real-habit');
    await page.getByText('No habits match your search and category filter.', { exact:true }).waitFor();
    await page.getByRole('button', { name:'Clear filters' }).click();
    assert.equal(await page.locator('#today-habit-search').inputValue(), '');
    assert.equal(await page.locator('#today-habit-category').inputValue(), 'all');

    const customHabitId = await customHabit.getAttribute('data-habit-id');
    const completionToggle = customHabit.getByRole('button', { name: 'Mark Evening journaling done' });
    await completionToggle.click();
    assert.equal(await page.locator('.toast').count(), 0,
      'Completing a habit must not open a persistent notification');
    await page.evaluate(() => window.__HT_TEST_API__.showToast('Habit saved'));
    const statusToast = page.locator('.toast');
    await statusToast.waitFor();
    assert.equal(await statusToast.getByRole('button', { name:'Dismiss notification' }).count(), 0,
      'Routine status notifications must not require a manual close action');
    const toastDuration = await page.evaluate(() => window.__HT_TEST_API__.constants.TOAST_DURATION_MS);
    await page.waitForTimeout(toastDuration + 350);
    assert.equal(await statusToast.count(), 0,
      'Status-only notifications must disappear automatically');

    // A routine status message expires automatically without discarding an
    // earlier recovery action that still needs the user's attention.
    await page.evaluate(() => {
      window.__toastUndoCalled = false;
      window.__HT_TEST_API__.showToast(
        'Earlier action must remain available',
        'Undo',
        () => { window.__toastUndoCalled = true; }
      );
      window.__HT_TEST_API__.showToast('Newer status message');
    });
    const stackedToasts = page.locator('.toast');
    assert.equal(await stackedToasts.count(), 2,
      'An actionable notification and a transient status message may coexist');
    const earlierToast = stackedToasts.filter({ hasText:'Earlier action must remain available' });
    const newerToast = stackedToasts.filter({ hasText:'Newer status message' });
    assert.equal(await earlierToast.getByRole('button', { name:'Undo' }).isVisible(), true,
      'A recovery action must remain available until used or dismissed');
    assert.equal(await earlierToast.getByRole('button', { name:'Dismiss notification' }).count(), 1,
      'Actionable recovery notifications must retain an accessible dismiss control');
    const stackedPositions = await stackedToasts.evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().top));
    assert.equal(new Set(stackedPositions).size, stackedPositions.length,
      'Coexisting notifications must occupy distinct visible stack positions');
    await page.waitForTimeout(toastDuration + 350);
    assert.equal(await newerToast.count(), 0,
      'The routine status message must disappear automatically');
    assert.equal(await earlierToast.isVisible(), true,
      'The recovery action must remain visible after the status message expires');
    await earlierToast.getByRole('button', { name:'Undo' }).click();
    assert.equal(await page.evaluate(() => window.__toastUndoCalled), true,
      'The retained recovery action must still execute');
    assert.equal(await page.locator('.toast').count(), 0,
      'Using the recovery action should clear its notification');
    const mirroredActivity = await page.evaluate(habitId => {
      const date = new Date();
      const dateKey = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId, dateKey)?.status || null;
    }, customHabitId);
    assert.equal(mirroredActivity, 'completed', 'One-tap completion should also write an activity record');
    await page.reload({ waitUntil: 'networkidle' });
    // Completed habits remain visible in their time-of-day panel. A reload
    // selects the current time window, so explicitly activate Evening before
    // interacting with an Evening habit; offscreen carousel slides are inert.
    await waitForActiveTodayWindow(page, 0);
    const eveningSlide = page.locator('.today-slide.active');
    await eveningSlide.waitFor();
    const completedToggle = eveningSlide.getByRole('button', { name: 'Mark Evening journaling not done' });
    await completedToggle.waitFor();
    assert.equal(await completedToggle.getAttribute('aria-pressed'), 'true');

    // Completion can be reversed and the updated state survives a reload.
    await completedToggle.click();
    assert.equal(await page.locator('.toast').count(), 0,
      'Unmarking a habit must not open a persistent notification');
    const removedActivity = await page.evaluate(habitId => {
      const date = new Date();
      const dateKey = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId, dateKey);
    }, customHabitId);
    assert.equal(removedActivity, null, 'Unmarking should remove the mirrored activity record');
    await page.reload({ waitUntil: 'networkidle' });
    const pendingToggle = page.getByRole('button', { name: 'Mark Evening journaling done' });
    await pendingToggle.waitFor();
    assert.equal(await pendingToggle.getAttribute('aria-pressed'), 'false');

    // Reload resets the carousel's position; settle Evening before opening its calendar.
    await waitForActiveTodayWindow(page, 0);

    // Habit calendars expose dates as labelled native buttons rather than click-only elements.
    const pendingHabitRow = page.locator('.today-slide.active [data-habit-id]').filter({
      has: page.getByText('Evening journaling', { exact:true })
    });
    await pendingHabitRow.getByText('Evening journaling', { exact:true }).click();
    const completionCalendar = page.getByRole('group', { name:/Evening journaling completion calendar/ });
    await completionCalendar.waitFor();
    const selectableDays = completionCalendar.locator('button.day:not([disabled])');
    assert.ok(await selectableDays.count() > 0);
    assert.ok(await selectableDays.first().getAttribute('aria-label'));
    const restDayButton = page.getByRole('button', { name:'Mark as rest day' });
    await restDayButton.waitFor();
    await page.evaluate(() => {
      const original = Object.getOwnPropertyDescriptor(navigator,'vibrate');
      window.__restoreTestVibrate = () => {
        if (original) Object.defineProperty(navigator,'vibrate',original);
        else delete navigator.vibrate;
      };
      window.__testHapticCalls = [];
      Object.defineProperty(navigator,'vibrate',{
        configurable:true,
        value:duration => { window.__testHapticCalls.push(duration); return true; }
      });
      window.__HT_TEST_API__.getState().hapticsEnabled = true;
    });
    await restDayButton.click();
    assert.deepEqual(await page.evaluate(() => window.__testHapticCalls),[8],
      'Marking a planned rest day must produce one subtle haptic pulse when supported and enabled');
    await page.locator('#today-progress-card .today-progress-count').getByText('0 / 1').waitFor();
    await completionCalendar.locator('button.day.rest-day').click();
    const restDayStatus = await page.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key)?.status || null;
    }, customHabitId);
    assert.equal(restDayStatus,'skipped');
    await page.getByRole('button', { name:'Undo rest day' }).click();
    assert.deepEqual(await page.evaluate(() => window.__testHapticCalls),[8,8],
      'Undoing a planned rest day must produce the same subtle haptic pulse');
    await page.evaluate(() => window.__restoreTestVibrate());
    await page.locator('#today-progress-card .today-progress-count').getByText('0 / 2').waitFor();
    const restoredActivity = await page.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    }, customHabitId);
    assert.equal(restoredActivity,null,'Undo should remove only the rest-day record');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.getElementById('toast-stack')?.remove());


    // Stats is a compact, three-view dashboard: overview, searchable habits, and collapsible trends.
    await page.locator('#tabs [data-view="stats"]').click();
    await page.getByRole('heading', { name: 'Stats' }).waitFor();
    assert.equal(await page.locator('#tabs [data-view="stats"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('#tabs [data-view="today"]').getAttribute('aria-current'), null);
    await page.getByRole('tab', { name:'Overview' }).waitFor();
    assert.equal(await page.getByRole('tab', { name:'Overview' }).getAttribute('aria-selected'), 'true');
    await page.getByText('Habit snapshot', { exact:true }).waitFor();
    await page.getByText('Consistency, not perfection', { exact:true }).waitFor();
    await page.getByText('Last 7 days', { exact:true }).waitFor();
    await page.getByText('Last 30 days', { exact:true }).waitFor();
    assert.ok(await page.locator('[data-stats-habit]').count() <= 3);

    // The Habits view filters, sorts, and opens an individual habit calendar.
    await page.getByRole('tab', { name:'Habits' }).click();
    assert.equal(await page.getByRole('tab', { name:'Habits' }).getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('[data-stats-habit]').count(), 2);
    await page.getByRole('searchbox', { name:'Search habits by name or category' }).fill('journaling');
    assert.equal(await page.locator('[data-stats-habit]').count(), 1);
    await page.getByLabel('Filter habits by category').selectOption('Learning');
    assert.equal(await page.locator('[data-stats-habit]').count(), 1);
    await page.getByLabel('Sort habits').selectOption('name');
    await page.getByRole('searchbox', { name:'Search habits by name or category' }).fill('no-match');
    await page.getByText('No habits match your search and category filter.', { exact:true }).waitFor();
    await page.getByRole('searchbox', { name:'Search habits by name or category' }).fill('');
    await page.getByLabel('Filter habits by category').selectOption('all');
    await page.locator('[data-stats-habit]').filter({hasText:'Evening journaling'}).click();
    await page.getByText(/Current streak/).waitFor();
    await page.keyboard.press('Escape');

    // The Trends view starts compact; Expand/Collapse All and individual sections work.
    await page.getByRole('tab', { name:'Trends' }).click();
    for (const section of ['monthly','yearly','weekly','categories']) {
      assert.equal(await page.locator('#stats-' + section + '-content').getAttribute('hidden'), '');
      assert.equal(await page.locator('[data-stats-toggle="' + section + '"]').getAttribute('aria-expanded'), 'false');
    }
    // Each disclosure must independently open and close without changing its siblings.
    for (const section of ['categories','weekly','monthly','yearly']) {
      const toggle=page.locator('[data-stats-toggle="' + section + '"]');
      const content=page.locator('#stats-' + section + '-content');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'true',
        section+' disclosure must expose its expanded state');
      assert.equal(await content.getAttribute('hidden'),null,
        section+' disclosure content must become visible');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'false',
        section+' disclosure must return to its collapsed state');
      assert.equal(await content.getAttribute('hidden'),'',
        section+' disclosure content must be hidden again');
    }
    await page.getByRole('button', { name:'Expand all' }).click();
    await page.locator('.heatmap-grid[role="group"]').waitFor();
    await page.locator('.year-grid-scroll').waitFor();
    await page.locator('.week-review-heading strong').waitFor();
    await page.getByText('Week to date', { exact:true }).waitFor();
    await page.getByText('By category', { exact:true }).waitFor();
    await page.locator('.category-mark').filter({ hasText:'L' }).waitFor();
    const weeklyNext = page.getByRole('button', { name:'Next week' });
    assert.equal(await weeklyNext.isDisabled(), true);
    await page.getByRole('button', { name:'Previous week' }).click();
    assert.equal(await weeklyNext.isDisabled(), false);
    await weeklyNext.click();
    await page.getByText('Week to date', { exact:true }).waitFor();
    await page.getByRole('button', { name:'Collapse all' }).click();
    for (const section of ['monthly','yearly','weekly','categories']) {
      assert.equal(await page.locator('#stats-' + section + '-content').getAttribute('hidden'), '');
    }
    // Collapsed preferences survive a reload.
    await page.reload({ waitUntil:'networkidle' });
    await page.locator('#tabs [data-view="stats"]').click();
    await page.getByRole('tab', { name:'Trends' }).click();
    assert.equal(await page.locator('[data-stats-toggle="yearly"]').getAttribute('aria-expanded'), 'false');

    await page.locator('#tabs [data-view="settings"]').click();
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    await page.getByText('Data & Backup', { exact: true }).waitFor();
    await page.getByText('Backup health', { exact: true }).waitFor();
    await page.getByText(/restore points verified/).waitFor();
    await page.getByText('Privacy', { exact: true }).waitFor();

    // Export a real JSON backup, clear app data, then restore through the Import UI.
    await page.locator('#tabs [data-view="today"]').click();
    await waitForActiveTodayWindow(page, 0);
    const habitToExport = page.locator('.today-slide.active [data-habit-id]').filter({
      has: page.getByText('Evening journaling', { exact: true })
    });
    await habitToExport.getByRole('button', { name: 'Mark Evening journaling done' }).click();

    await page.locator('#tabs [data-view="settings"]').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByText('Export JSON', { exact: true }).click();
    await page.getByRole('button', { name: 'Save JSON' }).click();
    const backupDownload = await downloadPromise;
    const backupPath = '/tmp/habit-tracker-e2e-backup.json';
    await backupDownload.saveAs(backupPath);

    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tabs [data-view="settings"]').click();

    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByText('Import', { exact: true }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(backupPath);
    const replaceImportDialog = page.getByRole('dialog',{name:'Replace data?'});
    await replaceImportDialog.waitFor();
    await replaceImportDialog.getByText(/Replace all current data/).waitFor();
    await replaceImportDialog.getByRole('button',{name:'Replace',exact:true}).click();

    await page.locator('#tabs [data-view="today"]').click();
    const restoredHabit = page.getByRole('button', { name: 'Mark Evening journaling not done' });
    await restoredHabit.waitFor();
    assert.equal(await restoredHabit.getAttribute('aria-pressed'), 'true');

    // A malformed JSON file must be rejected without replacing the current data.
    const corruptChooserPromise = page.waitForEvent('filechooser');
    await page.locator('#tabs [data-view="settings"]').click();
    await page.getByText('Import', { exact: true }).click();
    const corruptChooser = await corruptChooserPromise;
    await corruptChooser.setFiles({
      name: 'corrupt-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{ this is not valid JSON')
    });
    const importAlert = page.getByRole('alertdialog',{name:'Import failed'});
    await importAlert.waitFor();
    const importAlertMessage = importAlert.locator('.system-dialog-message');
    await importAlertMessage.waitFor();
    assert.match(await importAlertMessage.innerText(),/Import failed/);
    await importAlert.getByRole('button',{name:'OK',exact:true}).click();
    // Restore the scroll-responsive floating tab bar before navigating.
    await page.locator('#view').evaluate(node=>{
      node.scrollTop=0;
      node.dispatchEvent(new Event('scroll'));
    });
    await page.waitForFunction(()=>{
      const tabs=document.getElementById('tabs');
      return tabs && !tabs.classList.contains('is-minimized');
    });
    await page.locator('#tabs [data-view="today"]').click();
    await restoredHabit.waitFor();
    assert.equal(await restoredHabit.getAttribute('aria-pressed'), 'true');

    // Create an automatic snapshot, remove active app data, and restore the snapshot.
    await page.locator('#tabs [data-view="settings"]').click();
    const autoBackupDownloadPromise = page.waitForEvent('download');
    await page.getByText('Export JSON', { exact: true }).click();
    await page.getByRole('button', { name: 'Save JSON' }).click();
    await autoBackupDownloadPromise;
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key === 'ht:meta:v1' || key.startsWith('ht:d:') || key.startsWith('ht:n:')) {
          localStorage.removeItem(key);
        }
      }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tabs [data-view="settings"]').click();
    // Review the available restore point before confirming a validated restore.
    await page.locator('.grouped-row').filter({ hasText: 'Restore Auto-Backup' }).click();
    await page.getByText('Backup Center', { exact: true }).waitFor();
    await page.locator('#modal-content').getByText('Latest snapshot', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Restore latest snapshot' }).click();
    const restoreDialog = page.getByRole('dialog',{name:'Restore snapshot?'});
    await restoreDialog.waitFor();
    await restoreDialog.getByText(/Overwrite current data/).waitFor();
    await restoreDialog.getByText(/safety snapshot/).waitFor();
    await restoreDialog.getByRole('button',{name:'Restore',exact:true}).click();
    await page.locator('#tabs [data-view="today"]').click();
    const autoRestoredHabit = page.getByRole('button', { name: 'Mark Evening journaling not done' });
    await autoRestoredHabit.waitFor();
    assert.equal(await autoRestoredHabit.getAttribute('aria-pressed'), 'true');

    // Encrypted export must clear the overdue warning and persist that backup status.
    await page.evaluate(() => {
      const metadata = JSON.parse(localStorage.getItem('ht:meta:v1'));
      metadata.lastBackupAt = null;
      localStorage.setItem('ht:meta:v1', JSON.stringify(metadata));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tabs [data-view="today"]').click();

    // The overdue-backup call-to-action must be a native button, not a simulated div role.
    const overdueBackupBanner = page.locator('.backup-banner');
    await overdueBackupBanner.waitFor();
    assert.equal(await overdueBackupBanner.evaluate(node => node.tagName),'BUTTON',
      'The overdue-backup action must use a native button');
    assert.equal(await overdueBackupBanner.getAttribute('type'),'button',
      'The overdue-backup action must not submit an enclosing form');
    assert.equal(await overdueBackupBanner.getAttribute('role'),null,
      'Native button semantics must not be redundantly simulated with role=button');
    assert.equal(await overdueBackupBanner.getAttribute('tabindex'),null,
      'Native button keyboard focus must not require a custom tabindex');
    assert.equal((await overdueBackupBanner.innerText()).replace(/\s+/g,' ').trim(),
      'Backup overdue Tap to export',
      'The backup call-to-action must keep its visible warning and action text');
    await overdueBackupBanner.focus();
    await page.keyboard.press('Space');
    await page.locator('#modal-content .sheet-title').getByText('Export JSON',{exact:true}).waitFor();
    await page.locator('#modal-content').getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal(await page.locator('#modal').getAttribute('aria-hidden'),'true',
      'Cancelling the export sheet must return to Today');

    // Keep the following encrypted-export regression independent of the banner interaction.
    await page.evaluate(() => {
      const metadata = JSON.parse(localStorage.getItem('ht:meta:v1'));
      metadata.lastBackupAt = null;
      localStorage.setItem('ht:meta:v1',JSON.stringify(metadata));
    });
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#tabs [data-view="settings"]').click();

    // Encrypted JSON export must contain ciphertext, then import with the password restores data.
    await page.getByText('Export JSON', { exact: true }).click();
    await page.locator('#export-password').fill('habit-test-password');
    await page.locator('#export-password-confirm').fill('habit-test-password');
    const encryptedDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save encrypted JSON' }).click();
    const encryptedDownload = await encryptedDownloadPromise;
    const encryptedPath = '/tmp/habit-tracker-e2e-encrypted.json';
    await encryptedDownload.saveAs(encryptedPath);
    const encryptedPayload = JSON.parse(require('node:fs').readFileSync(encryptedPath, 'utf8'));
    assert.equal(encryptedPayload.encrypted, true);
    assert.ok(encryptedPayload.salt && encryptedPayload.iv && encryptedPayload.data);
    assert.equal(JSON.stringify(encryptedPayload).includes('Evening journaling'), false);

    const lastBackupAt = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('ht:meta:v1')).lastBackupAt
    );
    assert.ok(Number.isFinite(lastBackupAt) && lastBackupAt > 0, 'encrypted export must persist lastBackupAt');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.locator('#tabs [data-view="today"]').click();
    assert.equal(await page.locator('.backup-banner').count(), 0, 'successful encrypted export must clear the overdue banner');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('.backup-banner').count(), 0, 'backup status must persist after reload');

    // Remove current data and restore the encrypted backup through the real import flow.
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tabs [data-view="settings"]').click();
    const encryptedChooserPromise = page.waitForEvent('filechooser');
    await page.getByText('Import', { exact: true }).click();
    const encryptedChooser = await encryptedChooserPromise;
    await encryptedChooser.setFiles(encryptedPath);
    const encryptedPrompt = page.getByRole('dialog',{name:'Encrypted backup'});
    await encryptedPrompt.waitFor();
    await encryptedPrompt.getByLabel('Password',{exact:true}).fill('habit-test-password');
    await encryptedPrompt.getByRole('button',{name:'Unlock',exact:true}).click();
    const encryptedReplace = page.getByRole('dialog',{name:'Replace data?'});
    await encryptedReplace.waitFor();
    await encryptedReplace.getByRole('button',{name:'Replace',exact:true}).click();
    assert.deepEqual(nativeBrowserDialogs,[],
      'Encrypted import must not invoke blocking browser-native prompts');
    await page.locator('#tabs [data-view="today"]').click();
    const encryptedRestoredHabit = page.getByRole('button', { name: 'Mark Evening journaling not done' });
    await encryptedRestoredHabit.waitFor();
    assert.equal(await encryptedRestoredHabit.getAttribute('aria-pressed'), 'true');

    // CSV export includes completed and measured history, with safely quoted text fields.
    await page.locator('#tabs [data-view="settings"]').click();
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByText('Export CSV', { exact: true }).click();
    const csvDownload = await csvDownloadPromise;
    const csvPath = '/tmp/habit-tracker-e2e.csv';
    await csvDownload.saveAs(csvPath);
    const csvText = require('node:fs').readFileSync(csvPath, 'utf8');
    assert.ok(csvText.startsWith('Date,Habit,Status,Actual,Target,Unit,Note,TimeOfDay\n'), 'CSV should include measured value, target, and unit columns');
    assert.match(csvText, /"Evening journaling","Done"/);

    // Habit management: edit a habit, persist the change, then delete it with confirmation.
    const managementContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const managementPage = await managementContext.newPage();
    const managementErrors = [];
    const managementConsole = [];
    const managementRequests = [];
    managementPage.on('pageerror', error => managementErrors.push(error.message));
    managementPage.on('console', message => {
      if (message.type() === 'error' || message.type() === 'warning') {
        managementConsole.push(message.type() + ': ' + message.text());
      }
    });
    managementPage.on('requestfailed', request => {
      managementRequests.push(request.url() + ': ' + request.failure()?.errorText);
    });
    await managementPage.goto(origin, { waitUntil: 'networkidle' });
    const managementBoot = await managementPage.evaluate(async () => {
      const result = await Promise.race([
        Promise.resolve(window.HabitAppReady).then(() => 'ready').catch(error =>
          'rejected: ' + error.name + ': ' + error.message),
        new Promise(resolve => setTimeout(() => resolve('timed out after 8 seconds'),8000))
      ]);
      const error = window.HabitStorage.initializationError;
      return {
        result,
        readyType:typeof window.HabitAppReady,
        backend:window.HabitStorage.backend,
        initializationError:error ? {name:error.name,message:error.message} : null,
        viewText:document.getElementById('view')?.innerText || null,
        scripts:[...document.scripts].map(script => script.src),
        resources:performance.getEntriesByType('resource').map(entry => entry.name).filter(url => /app\.js|storage\.js|index\.html/.test(url))
      };
    });
    console.log('[production management boot]',JSON.stringify(managementBoot));
    assert.equal(managementBoot.result,'ready',
      'a fresh production context must finish IndexedDB initialization: ' + JSON.stringify(managementBoot));
    assert.equal(managementBoot.backend,'indexeddb',
      'a fresh production context must use IndexedDB: ' + JSON.stringify(managementBoot));
    await managementPage.getByRole('heading', { name: 'Today' }).waitFor();

    await managementPage.getByRole('button', { name: 'Add habit' }).click();
    await managementPage.getByPlaceholder('e.g. Read').fill('Evening routine');
    await managementPage.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    const originalHabitRow = managementPage.getByRole('button').filter({ hasText: 'Evening routine' });
    await originalHabitRow.waitFor();
    await originalHabitRow.click();
    await managementPage.locator('#modal-content').getByRole('button', { name: 'Edit' }).click();
    await managementPage.getByPlaceholder('e.g. Read').fill('Evening routine updated');
    await managementPage.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    await managementPage.evaluate(() => window.HabitStorage.flush());
    const editedHabitState = await managementPage.evaluate(() => ({
      habits:JSON.parse(window.HabitStorage.getItem('ht:meta:v1') || '{}').habits?.map(habit => habit.name) || [],
      viewText:document.getElementById('view')?.innerText || null,
      modalText:document.getElementById('modal-content')?.innerText || null,
      toastText:document.getElementById('toast-stack')?.innerText || null
    }));
    console.log('[edited habit state]',JSON.stringify({editedHabitState,managementErrors,managementConsole,managementRequests}));
    const editedHabitRow = managementPage.getByRole('button').filter({ hasText: 'Evening routine updated' });
    await editedHabitRow.waitFor();
    await managementPage.reload({ waitUntil: 'networkidle' });
    await editedHabitRow.waitFor();

    await editedHabitRow.click();
    await managementPage.locator('#modal-content').getByRole('button', { name: 'Edit' }).click();
    await managementPage.locator('#modal-content').getByRole('button', { name: 'Delete' }).click();
    const deleteConfirm = managementPage.getByRole('dialog',{name:'Delete habit and history?'});
    await deleteConfirm.waitFor();
    await deleteConfirm.getByText(/history.*local automatic restore points/).waitFor();
    await deleteConfirm.getByRole('button',{name:'Delete',exact:true}).click();
    await editedHabitRow.waitFor({ state: 'detached' });

    // Appearance and a named theme preset both survive a reload.
    await managementPage.locator('#tabs [data-view="settings"]').click();
    await managementPage.getByLabel('Appearance', { exact:true }).selectOption('dark');
    assert.equal(await managementPage.locator('html').getAttribute('data-theme'), 'dark');
    await managementPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await managementPage.locator('html').getAttribute('data-theme'), 'dark');

    await managementPage.locator('#tabs [data-view="settings"]').click();
    await managementPage.getByRole('button',{name:/^Theme /}).click();
    const themeChoices = managementPage.getByRole('group',{name:'Theme choices'});
    await themeChoices.waitFor();
    const defaultThemeChoice = themeChoices.getByRole('button',{name:'Default',exact:true});
    const githubThemeChoice = themeChoices.getByRole('button',{name:'GitHub',exact:true});
    assert.equal(await defaultThemeChoice.evaluate(node => node.tagName),'BUTTON',
      'Theme choices must use native buttons, not divs with a simulated button role');
    assert.equal(await defaultThemeChoice.getAttribute('aria-pressed'),'true',
      'The active Default theme must expose its selected state');
    assert.equal(await githubThemeChoice.getAttribute('aria-pressed'),'false',
      'Unselected themes must expose their unselected state');
    await githubThemeChoice.focus();
    await managementPage.keyboard.press('Enter');
    const githubThemeCss = await managementPage.locator('#theme-override').textContent();
    assert.match(githubThemeCss, /#0D1117/);
    await managementPage.reload({ waitUntil: 'networkidle' });
    assert.match(await managementPage.locator('#theme-override').textContent(), /#0D1117/);
    await managementPage.locator('#tabs [data-view="settings"]').click();
    await managementPage.getByRole('button',{name:/^Theme /}).click();
    const persistedThemeChoices = managementPage.getByRole('group',{name:'Theme choices'});
    await persistedThemeChoices.waitFor();
    assert.equal(await persistedThemeChoices.getByRole('button',{name:'GitHub',exact:true}).getAttribute('aria-pressed'),'true',
      'The persisted theme must remain the selected picker option after reload');
    assert.equal(await persistedThemeChoices.getByRole('button',{name:'Default',exact:true}).getAttribute('aria-pressed'),'false');
    await managementPage.keyboard.press('Escape');

    const weekStartSelect = managementPage.getByLabel('Week starts on',{exact:true});
    await weekStartSelect.selectOption('1');
    await managementPage.evaluate(() => window.HabitStorage.flush());
    assert.equal(JSON.parse(await managementPage.evaluate(() => window.HabitStorage.getItem('ht:meta:v1'))).weekStart,1);
    await managementPage.reload({waitUntil:'networkidle'});
    await managementPage.locator('#tabs [data-view="settings"]').click();
    assert.equal(await managementPage.getByLabel('Week starts on',{exact:true}).inputValue(),'1',
      'The native Week Start selection must persist after reload');

    // Habit packs are action choices and must be native keyboard-operable buttons.
    await managementPage.locator('#tabs [data-view="settings"]').click();
    await managementPage.locator('#view .grouped-row').filter({hasText:'Habit packs'}).click();
    const packChoices = managementPage.getByRole('group',{name:'Habit packs'});
    await packChoices.waitFor();
    assert.ok(await packChoices.getByRole('button').count() > 0,
      'The Habit packs sheet must expose available packs as native buttons');
    const firstPackChoice = packChoices.getByRole('button').first();
    assert.equal(await firstPackChoice.evaluate(node => node.tagName),'BUTTON',
      'Habit pack actions must not use simulated div buttons');
    await firstPackChoice.focus();
    await managementPage.keyboard.press('Escape');

    // Reminder export uses the downloadable .ics fallback when Web Share is unavailable.
    await managementPage.evaluate(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    });
    assert.equal(await managementPage.evaluate(() => typeof navigator.share), 'undefined');
    await managementPage.locator('#tabs [data-view="today"]').click();
    await managementPage.getByRole('button', { name: 'Add habit' }).click();
    await managementPage.getByPlaceholder('e.g. Read').fill('Calendar export check');
    await managementPage.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    await managementPage.getByRole('button').filter({ hasText: 'Calendar export check' }).click();
    const reminderDownloadPromise = managementPage.waitForEvent('download');
    await managementPage.getByRole('button', { name: /Reminder/ }).click();
    const reminderDownload = await reminderDownloadPromise;
    const icsPath = '/tmp/habit-tracker-e2e-calendar.ics';
    await reminderDownload.saveAs(icsPath);
    const icsText = require('node:fs').readFileSync(icsPath, 'utf8');
    assert.match(icsText, /BEGIN:VCALENDAR/);
    assert.match(icsText, /SUMMARY:Calendar export check/);
    assert.match(icsText, /RRULE:FREQ=DAILY/);
    assert.match(icsText, /END:VCALENDAR/);
    assert.deepEqual(managementErrors, [], `Unexpected management browser errors: ${managementErrors.join('; ')}`);
    await managementContext.close();

    // Custom accent colors persist, and the reset action restores the built-in default.
    const customizationContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const customizationPage = await customizationContext.newPage();
    const customizationErrors = [];
    customizationPage.on('pageerror', error => customizationErrors.push(error.message));
    await customizationPage.goto(origin, { waitUntil: 'networkidle' });
    await customizationPage.getByRole('heading', { name: 'Today' }).waitFor();
    await customizationPage.locator('#tabs [data-view="settings"]').click();
    await customizationPage.locator('#view .grouped-row').filter({ hasText: 'Accent color' }).click();
    const accentChoices = customizationPage.getByRole('group',{name:'Accent color presets'});
    await accentChoices.waitFor();
    assert.equal(await accentChoices.getByRole('button').count(),8,
      'The accent picker must expose all eight preset colors as native buttons');
    const defaultAccentChoice = accentChoices.getByRole('button',{name:'Accent #007AFF',exact:true});
    const greenAccentChoice = accentChoices.getByRole('button',{name:'Accent #34C759',exact:true});
    assert.equal(await defaultAccentChoice.evaluate(node => node.tagName),'BUTTON');
    assert.equal(await defaultAccentChoice.getAttribute('aria-pressed'),'true',
      'The currently applied accent preset must expose its selected state');
    assert.equal(await greenAccentChoice.getAttribute('aria-pressed'),'false');
    await greenAccentChoice.focus();
    await customizationPage.keyboard.press('Enter');
    const readAccentState = () => customizationPage.evaluate(async () => {
      await window.HabitStorage.flush();
      const root = document.documentElement;
      const meta = JSON.parse(window.HabitStorage.getItem('ht:meta:v1') || '{}');
      const surfaces = ['--bg','--card'].map(name =>
        getComputedStyle(root).getPropertyValue(name).trim()
      );
      const saved = meta.accentColor || '';
      const visible = root.style.getPropertyValue('--blue').trim();
      const luminance = hex => {
        const match = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
        if (!match) return null;
        const channels = [0,2,4].map(offset => parseInt(match[1].slice(offset,offset+2),16) / 255);
        const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        return 0.2126*linear(channels[0]) + 0.7152*linear(channels[1]) + 0.0722*linear(channels[2]);
      };
      const ratios = surfaces.map(surface => {
        const values = [luminance(visible),luminance(surface)];
        if (values.some(value => value === null)) return 0;
        values.sort((a,b) => b-a);
        return (values[0] + 0.05) / (values[1] + 0.05);
      });
      return {saved,visible,ratios};
    });
    const selectedAccentState = await readAccentState();
    assert.equal(selectedAccentState.saved.toLowerCase(),'#34c759',
      'The exact selected accent preset must remain stored on-device');
    assert.notEqual(selectedAccentState.visible.toLowerCase(),selectedAccentState.saved.toLowerCase(),
      'The visible accent should be contrast-adjusted without overwriting the saved preset');
    assert.ok(selectedAccentState.ratios.every(ratio => ratio >= 4.6),
      'The derived accent must retain WCAG AA contrast against the current surfaces');

    await customizationPage.reload({ waitUntil: 'networkidle' });
    const reloadedAccentState = await readAccentState();
    assert.equal(reloadedAccentState.saved.toLowerCase(),'#34c759',
      'Preset accent choice must persist after reload');
    assert.equal(reloadedAccentState.visible.toLowerCase(),selectedAccentState.visible.toLowerCase(),
      'The same contrast-safe accent shade must be derived after reload');
    assert.ok(reloadedAccentState.ratios.every(ratio => ratio >= 4.6),
      'The persisted accent must remain contrast-safe after reload');
    await customizationPage.locator('#tabs [data-view="settings"]').click();
    await customizationPage.locator('#view .grouped-row').filter({ hasText: 'Accent color' }).click();
    const persistedAccentChoices = customizationPage.getByRole('group',{name:'Accent color presets'});
    assert.equal(await persistedAccentChoices.getByRole('button',{name:'Accent #34C759',exact:true}).getAttribute('aria-pressed'),'true',
      'The persisted accent preset must remain selected after reload');
    await customizationPage.getByPlaceholder('#007AFF').fill('#123ABC');
    await customizationPage.locator('#modal-content').getByRole('button', { name: 'Apply' }).click();
    const bootstrapPreferences = await customizationPage.evaluate(() => {
      const value = localStorage.getItem('ht:theme:v1');
      return value ? JSON.parse(value) : null;
    });
    assert.equal(bootstrapPreferences && bootstrapPreferences.accentColor.toLowerCase(),'#123abc',
      'Saving a custom accent must immediately refresh the pre-render theme cache');
    const accentValue = await customizationPage.evaluate(() =>
      document.documentElement.style.getPropertyValue('--blue').trim()
    );
    assert.equal(accentValue.toLowerCase(), '#123abc');
    await customizationPage.reload({ waitUntil: 'networkidle' });
    assert.equal(
      (await customizationPage.evaluate(() => document.documentElement.style.getPropertyValue('--blue').trim())).toLowerCase(),
      '#123abc',
      'Custom accent should be restored before the app renders'
    );

    await customizationPage.locator('#tabs [data-view="settings"]').click();
    await customizationPage.locator('#view .grouped-row').filter({ hasText: 'Accent color' }).click();
    await customizationPage.locator('#modal-content').getByRole('button', { name: 'Use default' }).click();
    assert.equal(
      await customizationPage.evaluate(() => document.documentElement.style.getPropertyValue('--blue').trim()),
      '',
      'Reset should remove the custom inline accent'
    );

    // A valid custom theme file is applied and restored on the next launch.
    const customTheme = {
      name: 'E2E Custom Theme',
      light: { bg: '#F4F7FA', card: '#FFFFFF', text: '#1C2331', blue: '#123456' },
      dark: { bg: '#101820', card: '#1C2732', text: '#F5F7FA', blue: '#89ABCD' }
    };
    await customizationPage.getByRole('button',{name:/^Theme /}).click();
    const themeChooserPromise = customizationPage.waitForEvent('filechooser');
    await customizationPage.getByRole('button', { name: 'Import theme JSON…' }).click();
    const themeChooser = await themeChooserPromise;
    await themeChooser.setFiles({
      name: 'e2e-custom-theme.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(customTheme))
    });
    await customizationPage.waitForFunction(() =>
      document.querySelector('#theme-override')?.textContent.includes('#101820')
    );
    const importedThemeMeta = await customizationPage.evaluate(async () => {
      await window.HabitStorage.flush();
      return JSON.parse(window.HabitStorage.getItem('ht:meta:v1') || '{}');
    });
    assert.equal(importedThemeMeta.themePreset, 'custom');
    assert.equal(importedThemeMeta.customTheme.name, 'E2E Custom Theme');
    await customizationPage.reload({ waitUntil: 'networkidle' });
    assert.match(await customizationPage.locator('#theme-override').textContent(), /#101820/);
    assert.match(await customizationPage.locator('#theme-override').textContent(), /#123456/);

    // The browser install prompt is captured and invoked only when the browser offers it.
    const installEventPrevented = await customizationPage.evaluate(() => {
      window.__installPromptCalls = 0;
      const event = new Event('beforeinstallprompt', { cancelable: true });
      event.prompt = async () => { window.__installPromptCalls += 1; };
      event.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(installEventPrevented, true, 'The app should defer the browser install prompt');
    await customizationPage.locator('#tabs [data-view="settings"]').click();
    const installRow = customizationPage.locator('#view .grouped-row').filter({ hasText: 'Install app' });
    await installRow.waitFor();
    await installRow.click();
    await customizationPage.waitForFunction(() => window.__installPromptCalls === 1);
    await customizationPage.waitForFunction(() =>
      !Array.from(document.querySelectorAll('#view .grouped-row')).some(row => row.textContent.includes('Install app'))
    );
    assert.deepEqual(
      customizationErrors, [],
      `Unexpected customization browser errors: ${customizationErrors.join('; ')}`
    );
    await customizationContext.close();

    assert.deepEqual(nativeBrowserDialogs,[],
      'No application flow may leave blocking browser-native dialogs open');
    assert.deepEqual(pageErrors, [], `Unexpected browser errors: ${pageErrors.join('; ')}`);

    // The app's built-in functional self-test should report no failures.
    const selfTestPage = await browser.newPage();
    await selfTestPage.goto(`${origin}/?selftest=1`, { waitUntil: 'networkidle' });
    await selfTestPage.getByText(/Self-test results/).waitFor();
    const report = await selfTestPage.locator('body').innerText();
    assert.match(report,/Self-test results/);
    const selfTestOverlay = selfTestPage.locator('.self-test-results');
    const failedSelfTests = selfTestOverlay.locator('.self-test-result[data-pass="false"]');
    assert.equal(await failedSelfTests.count(),0,
      'The built-in self-test must report no failed checks: ' + await failedSelfTests.allTextContents());
    const renderCheck = selfTestOverlay.locator('.self-test-result[data-pass="true"]')
      .filter({hasText:'render defined'});
    assert.equal(await renderCheck.count(),1,
      'The render self-test must be represented by one passing result row');
    assert.equal(await renderCheck.locator('svg[aria-hidden="true"]').count(),1,
      'Passing self-test rows must use the unified decorative SVG success icon');

    // Seed Cache Storage before the app's service worker installs. Cache Storage
    // is shared by same-origin apps, so activation must preserve unrelated caches.
    const offlineContext = await browser.newContext();
    const seedPage = await offlineContext.newPage();
    const seedRoot = url => url.href === `${origin}/`;
    await seedPage.route(seedRoot, route => route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><head><title>Cache seed</title></head><body></body></html>'
    }));
    await seedPage.goto(origin, { waitUntil: 'load' });
    await seedPage.evaluate(async () => {
      await caches.open('habit-tracker-legacy-v1');
      const unrelated = await caches.open('unrelated-app-v1');
      await unrelated.put(
        new Request(new URL('./index.html', location.href)),
        new Response('<!doctype html><title>foreign cache entry</title><h1>Foreign cache page</h1>', {
          headers:{'Content-Type':'text/html'}
        })
      );
      await unrelated.put(
        new Request(new URL('./cache-isolation-probe', location.href)),
        new Response('foreign cache response', {headers:{'Content-Type':'text/plain'}})
      );
    });
    await seedPage.unroute(seedRoot);

    // A fresh browser context verifies the service worker caches the app shell,
    // removes its own previous cache, preserves other apps' caches, and serves offline.
    const offlinePage = await offlineContext.newPage();
    const offlineErrors = [];
    offlinePage.on('pageerror', error => offlineErrors.push(error.message));
    await offlinePage.goto(origin, { waitUntil: 'networkidle' });
    await offlinePage.getByRole('heading', { name: 'Today' }).waitFor();
    await offlinePage.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const deadline = Date.now() + 10000;
      while (!navigator.serviceWorker.controller && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      if (!navigator.serviceWorker.controller) throw new Error('Service worker did not take control');
      const cacheNames = await caches.keys();
      const currentHabitCaches = cacheNames.filter(name => name.startsWith('habit-tracker-'));
      if (currentHabitCaches.length !== 1) {
        throw new Error(`Expected one generated Habit Tracker cache, found: ${currentHabitCaches.join(', ')}`);
      }
      const cacheName = currentHabitCaches[0];
      const versionedPrefix = 'habit-tracker-v' + packageJson.version + '-';
      if (!cacheName.startsWith(versionedPrefix) || !/^[a-f0-9]{12}$/.test(cacheName.slice(versionedPrefix.length))) {
        throw new Error('The app cache must include the package version and asset fingerprint: ' + cacheName);
      }
      if (!cacheNames.includes('unrelated-app-v1')) {
        throw new Error('Service-worker activation must preserve unrelated same-origin caches');
      }
      const cache = await caches.open(cacheName);
      for (const asset of ['./index.html', './styles.css', './today-model.js', './habit-form-model.js', './calendar-history-model.js', './stats-model.js', './settings-model.js', './app.js', './manifest.json', './icon-192.png', './icon-512.png', './icon-512-maskable.png']) {
        if (!await cache.match(asset)) throw new Error(`Expected app-shell asset missing from cache: ${asset}`);
      }
      localStorage.setItem('offline-smoke-marker', 'persisted');
    });

    const isolatedCacheRead = await offlinePage.evaluate(async () => {
      const response = await fetch('./cache-isolation-probe');
      return {status:response.status,text:await response.text()};
    });
    assert.notEqual(isolatedCacheRead.text, 'foreign cache response',
      'The service worker must not serve entries from another same-origin cache');

    await offlineContext.setOffline(true);
    await offlinePage.reload({ waitUntil: 'domcontentloaded' });
    await offlinePage.getByRole('heading', { name: 'Today' }).waitFor();
    assert.equal(await offlinePage.evaluate(() => localStorage.getItem('offline-smoke-marker')), 'persisted');
    assert.deepEqual(offlineErrors, [], `Unexpected offline browser errors: ${offlineErrors.join('; ')}`);
    await offlineContext.close();

    // Check keyboard access, accessible labels, touch targets, and narrow-screen layouts.
    // Keep this context keyboard-capable. Touch interaction is exercised separately
    // below so mobile emulation cannot interfere with keyboard activation in any engine.
    const uxContext = await browser.newContext({
      viewport: { width: 320, height: 740 }
    });
    const uxPage = await uxContext.newPage();
    const uxErrors = [];
    uxPage.on('pageerror', error => uxErrors.push(error.message));
    await uxPage.goto(origin, { waitUntil: 'networkidle' });
    await uxPage.getByRole('heading', { name: 'Today' }).waitFor();

    // Core page landmarks and persistent navigation controls have accessible names.
    await uxPage.getByRole('banner').waitFor();
    await uxPage.getByRole('main').waitFor();
    await uxPage.getByRole('navigation').waitFor();
    assert.equal(await uxPage.locator('#btnAdd').getAttribute('aria-label'), 'Add habit');
    for (const [view, label] of [['today', 'Today'], ['stats', 'Stats'], ['settings', 'Settings']]) {
      const tab = uxPage.locator(`#tabs [data-view="${view}"]`);
      assert.equal(await tab.getAttribute('aria-label'), null,
        view + ' tab should use its visible text as its single accessible name');
      assert.equal((await tab.innerText()).trim(), label,
        view + ' tab should retain its visible label');
      assert.equal(await uxPage.getByRole('button', { name:label, exact:true }).count(), 1,
        view + ' tab should remain discoverable by its visible accessible name');
    }

    // Logical inline positioning must map to the opposite physical edge in RTL.
    const rtlLayout = await uxPage.evaluate(() => {
      const root = document.documentElement;
      const tabs = document.getElementById('tabs');
      const previousDir = root.getAttribute('dir');
      const previousStart = tabs.style.insetInlineStart;
      const previousEnd = tabs.style.insetInlineEnd;
      tabs.style.insetInlineStart = '7px';
      tabs.style.insetInlineEnd = '19px';
      root.setAttribute('dir','ltr');
      const ltr = { left:getComputedStyle(tabs).left, right:getComputedStyle(tabs).right };
      root.setAttribute('dir','rtl');
      const rtl = { left:getComputedStyle(tabs).left, right:getComputedStyle(tabs).right };
      if (previousDir === null) root.removeAttribute('dir');
      else root.setAttribute('dir',previousDir);
      tabs.style.insetInlineStart = previousStart;
      tabs.style.insetInlineEnd = previousEnd;
      return {ltr,rtl};
    });
    assert.deepEqual(rtlLayout,{ltr:{left:'7px',right:'19px'},rtl:{left:'19px',right:'7px'}},
      'logical inline positioning should mirror correctly when the document direction changes');

    // Keyboard users can reach and activate the primary navigation.
    await uxPage.keyboard.press('Tab');
    assert.equal(await uxPage.evaluate(() => document.activeElement.id), 'btnAdd');
    const focusStyle = await uxPage.locator('#btnAdd').evaluate(el => getComputedStyle(el).outlineWidth);
    assert.equal(focusStyle, '3px');
    await uxPage.locator('#tabs [data-view="today"]').focus();
    await uxPage.keyboard.press('Tab');
    assert.equal(
      await uxPage.evaluate(() => document.activeElement.getAttribute('data-view')),
      'stats'
    );
    await uxPage.keyboard.press('Enter');
    await uxPage.getByRole('heading', { name: 'Stats' }).waitFor();
    assert.equal(await uxPage.locator('#btnAdd').isVisible(), false,
      'Floating New Habit action must be hidden outside Today');
    await uxPage.locator('#tabs [data-view="settings"]').click();
    await uxPage.getByRole('heading', { name: 'Settings' }).waitFor();
    assert.equal(await uxPage.locator('#btnAdd').isVisible(), false,
      'Floating New Habit action must remain hidden in Settings');
    await uxPage.locator('#tabs [data-view="today"]').click();
    await uxPage.getByRole('heading', { name: 'Today' }).waitFor();
    assert.equal(await uxPage.locator('#btnAdd').isVisible(), true,
      'Floating New Habit action must reappear when returning to Today');

    // Add a habit so its completion control can be included in touch-target checks.
    await uxPage.locator('#tabs [data-view="today"]').click();
    await uxPage.getByRole('button').filter({ hasText: 'Read 10 pages' }).click();
    const uxHabit = uxPage.locator('.today-slide.active [data-habit-id]').filter({
      has: uxPage.getByText('Read 10 pages', { exact: true })
    });
    await uxHabit.waitFor();
    // Wait for the newly rendered active carousel panel to finish any snap motion
    // before testing the habit's keyboard-operable detail control.
    await waitForActiveTodayWindow(uxPage);

    // The habit row is a grouping container with separate native controls.
    // The detail opener and completion toggle must remain keyboard-operable peers.
    assert.equal(await uxHabit.getAttribute('role'), null, 'habit row must not masquerade as a button');
    const uxOpen = uxHabit.locator('button.habit-open');
    await uxOpen.waitFor();
    await uxOpen.click();
    await uxPage.getByRole('dialog').waitFor();
    await uxPage.keyboard.press('Escape');
    await uxOpen.focus();
    await uxPage.keyboard.press('Enter');
    await uxPage.getByRole('dialog').waitFor();
    await uxPage.keyboard.press('Escape');

    // Exercise Today, Stats, and Settings at phone, small-phone, and tablet widths.
    const responsiveViews = [
      ['today', 'Today'],
      ['stats', 'Stats'],
      ['settings', 'Settings']
    ];
    for (const [view, heading] of responsiveViews) {
      await uxPage.locator(`#tabs [data-view="${view}"]`).click();
      await uxPage.getByRole('heading', { name: heading }).waitFor();
      for (const width of [320, 360, 390, 768]) {
        await uxPage.setViewportSize({ width, height: 820 });
        const layout = await uxPage.evaluate(() => ({
          viewport: window.innerWidth,
          document: document.documentElement.scrollWidth,
          documentClient: document.documentElement.clientWidth,
          content: document.getElementById('view').scrollWidth,
          contentClient: document.getElementById('view').clientWidth
        }));
        assert.ok(
          layout.document <= layout.documentClient + 1,
          `${heading} view overflows the page at ${width}px: ${JSON.stringify(layout)}`
        );
        assert.ok(
          layout.content <= layout.contentClient + 1,
          `${heading} view overflows horizontally at ${width}px: ${JSON.stringify(layout)}`
        );
      }
    }

    // Primary mobile controls meet a 44px minimum target in the Today view.
    await uxPage.locator('#tabs [data-view="today"]').click();
    const touchTargets = await uxPage.locator('#btnAdd, #tabs .tab, .check, .today-icon-btn, .date-step-btn').evaluateAll(elements =>
      elements.map(el => {
        const rect = el.getBoundingClientRect();
        return {
          selector: el.id || el.className || el.dataset.view,
          width: rect.width,
          height: rect.height
        };
      })
    );
    assert.ok(touchTargets.length >= 5, 'Expected Add, three navigation tabs, and habit completion controls');
    for (const target of touchTargets) {
      assert.ok(
        target.width >= 44 && target.height >= 44,
        `Touch target is smaller than 44px: ${JSON.stringify(target)}`
      );
    }
    const carouselDots = await uxPage.locator('.carousel-dot').evaluateAll(elements =>
      elements.map(element => {
        const rect = element.getBoundingClientRect();
        return {width:rect.width,height:rect.height};
      })
    );
    assert.equal(carouselDots.length,0, 'A single-page carousel should not show redundant pagination');
    for (const dot of carouselDots){
      assert.ok(dot.width >= 24 && dot.height >= 24,
        `Carousel pagination target is smaller than 24px: ${JSON.stringify(dot)}`);
    }

    // A habit can also be completed with the keyboard, not only by pointer or touch.
    const uxToggle = uxHabit.getByRole('button', { name: 'Mark Read 10 pages done' });
    await uxToggle.focus();
    await uxPage.keyboard.press('Space');
    // Completed habits remain visible in their time-of-day panel.
    const uxCompletedToggle = uxPage.getByRole('button', { name: 'Mark Read 10 pages not done' });
    await uxCompletedToggle.waitFor();
    assert.equal(await uxCompletedToggle.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(uxErrors, [], `Unexpected accessibility/responsive browser errors: ${uxErrors.join('; ')}`);
    await uxContext.close();

    // The four time-of-day choices must be visible, tappable, and persist
    // correctly from both the Add and Edit Habit flows on a mobile viewport.
    // Chromium and WebKit both run the touch-emulated mobile control checks.
    const timeContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
      screen: { width: 393, height: 852 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true
    });
    const activateTimeOption = 'tap';
    const timePage = await timeContext.newPage();
    await timePage.addInitScript(() => { window.__HT_TEST__ = true; });
    const timeErrors = [];
    timePage.on('pageerror', error => timeErrors.push(error.message));
    await timePage.goto(origin, { waitUntil: 'networkidle' });
    await timePage.getByRole('heading', { name: 'Today' }).waitFor();
    await timePage.getByRole('button', { name: 'Add habit' })[activateTimeOption]();
    await timePage.getByPlaceholder('e.g. Read').fill('Time control QA');
    await timePage.locator('#habit-summary-time')[activateTimeOption]();

    const timeGroup = timePage.getByRole('group', { name: 'Time of day' });
    const timeOptions = [
      { label:'Morning', description:'Start your day', icon:'🌅', accessibleName:'Morning, Start your day', value:'morning' },
      { label:'Afternoon', description:'Midday focus', icon:'☀️', accessibleName:'Afternoon, Midday focus', value:'afternoon' },
      { label:'Evening', description:'Wind down', icon:'🌆', accessibleName:'Evening, Wind down', value:'evening' },
      { label:'Anytime', description:'No fixed schedule', icon:'✨', accessibleName:'Anytime, No fixed schedule', value:'anytime' }
    ];
    for (const timeOption of timeOptions) {
      const option = timeGroup.getByRole('button', { name: timeOption.accessibleName, exact:true });
      const size = await option.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      });
      assert.ok(
        size.width >= 44 && size.height >= 44,
        `Time-of-day option ${timeOption.label} is too small to tap: ${JSON.stringify(size)}`
      );
      assert.equal(await option.getAttribute('data-time-of-day'), timeOption.value,
        `${timeOption.label} must keep its existing stored value`);
      assert.equal(await option.locator('.time-option-icon').innerText(), timeOption.icon);
      assert.equal(await option.locator('.time-option-icon').getAttribute('aria-hidden'), 'true',
        'Decorative time-of-day icons must not be announced by screen readers');
      assert.equal(await option.locator('.time-option-label').innerText(), timeOption.label);
      assert.equal(await option.locator('.time-option-description').innerText(), timeOption.description);
      await option[activateTimeOption]();
      assert.equal(await option.getAttribute('aria-pressed'), 'true', `${timeOption.label} should become selected`);
      for (const otherOption of timeOptions.filter(item => item.value !== timeOption.value)) {
        assert.equal(
          await timeGroup.getByRole('button', { name: otherOption.accessibleName, exact:true }).getAttribute('aria-pressed'),
          'false',
          `Selecting ${timeOption.label} should deselect ${otherOption.label}`
        );
      }
    }

    await timePage.locator('#modal-content').getByRole('button', { name: 'Save' })[activateTimeOption]();
    const storedTime = async () => timePage.evaluate(() => {
      const meta = JSON.parse(localStorage.getItem('ht:meta:v1') || '{}');
      return meta.habits.find(habit => habit.name === 'Time control QA')?.timeOfDay;
    });
    assert.equal(await storedTime(), 'anytime', 'Add Habit should persist the selected time of day');

    // The Today carousel uses the same friendly names and descriptions as Add/Edit.
    const todayTimeOptions = [
      { index:0, label:'Anytime', description:'No fixed schedule', icon:'✨' }
    ];
    for (const timeOption of todayTimeOptions) {
      const slide = timePage.locator('.today-slide[data-slide-index="' + timeOption.index + '"]');
      assert.equal(await slide.locator('.today-slide-heading').count(),0,
        'Time-of-day heading cards should not consume vertical space above the habits');
      assert.equal(await slide.getAttribute('aria-label'), timeOption.label + ' habits',
        'Each slide should retain its accessible time-of-day name');
    }
    assert.equal(await timePage.locator('.today-slide').count(),1,
      'An Anytime-only schedule should render exactly one page');
    assert.equal(await timePage.locator('.carousel-dot').count(),0,
      'A single page should not display redundant pagination controls');

    // Wait for the first Today render to settle. An Anytime-only schedule
    // has exactly one page, so there are no hidden duplicate actionable rows.
    await waitForActiveTodayWindow(timePage);
    const activeTimeSlide = timePage.locator('.today-slide.active');
    const anytimeHabitRow = activeTimeSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Time control QA',{exact:true})
    });
    await anytimeHabitRow.waitFor();
    assert.equal(await anytimeHabitRow.count(),1,
      'The active Today panel should contain one actionable Anytime habit row');
    await anytimeHabitRow.locator('.habit-open')[activateTimeOption]();
    await timePage.locator('#modal-content').getByRole('button', { name: 'Edit' })[activateTimeOption]();
    await timePage.locator('#habit-summary-time')[activateTimeOption]();
    const editTimeGroup = timePage.getByRole('group', { name: 'Time of day' });
    assert.equal(
      await editTimeGroup.getByRole('button', { name: 'Anytime, No fixed schedule' }).getAttribute('aria-pressed'),
      'true',
      'Edit Habit should restore the saved selection'
    );
    await editTimeGroup.getByRole('button', { name: 'Evening, Wind down' })[activateTimeOption]();
    await timePage.locator('#modal-content').getByRole('button', { name: 'Save' })[activateTimeOption]();
    assert.equal(await storedTime(), 'evening', 'Edit Habit should persist a changed time of day');
    await timePage.reload({ waitUntil: 'networkidle' });
    assert.equal(await storedTime(), 'evening', 'Edited time of day should survive a reload');

    // A pending Morning habit carries into the next populated time window.
    // With no Afternoon habits, only Morning and Evening pages should exist.
    await timePage.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const nextState = api.getState();
      const habit = nextState.habits.find(item => item.name === 'Time control QA');
      habit.timeOfDay = 'morning';
      const today = new Date();
      const dateKey = today.getFullYear() + '-' +
        String(today.getMonth() + 1).padStart(2, '0') + '-' +
        String(today.getDate()).padStart(2, '0');
      nextState.habits.push(
        {
          ...habit,
          id:'time-evening-qa',
          name:'Evening control QA',
          order:1,
          timeOfDay:'evening',
          startDate:dateKey
        },
        {
          ...habit,
          id:'time-anytime-qa',
          name:'Anytime completion QA',
          order:2,
          timeOfDay:'anytime',
          startDate:dateKey
        }
      );
      api.setState(nextState);
      api.saveMeta();
    });
    await timePage.reload({ waitUntil: 'networkidle' });
    assert.equal(await storedTime(), 'morning');
    assert.equal(await timePage.locator('.today-slide').count(),2,
      'Morning and Evening habits with no Afternoon habits should produce two pages');
    assert.equal(await timePage.locator('.today-slide-heading').count(),0,
      'No populated carousel page should render a redundant visible time-of-day heading');
    assert.deepEqual(
      await timePage.locator('.today-slide').evaluateAll(slides => slides.map(slide => slide.getAttribute('aria-label'))),
      ['Morning habits','Evening habits'],
      'Morning and Evening slide names should remain available to assistive technology'
    );
    assert.equal(await timePage.getByRole('button', { name:'View Afternoon habits' }).count(),0,
      'An empty Afternoon slot must not produce a carousel page');
    assert.equal(await timePage.locator('.carousel-dot').count(),2,
      'Two populated time slots should show two pagination controls');
    await activateTodayWindow(timePage,'Evening',1);
    const offscreenMorningIsInert = await timePage.locator('.today-slide[aria-hidden="true"]')
      .evaluate(node => node.inert);
    assert.equal(offscreenMorningIsInert,true,
      'The offscreen Morning page must be inert for keyboard and screen-reader navigation');
    await timePage.setViewportSize({width:360,height:800});
    await waitForActiveTodayWindow(timePage,1);
    const carriedRow = timePage.locator('.today-slide.active [data-habit-id]').filter({
      has:timePage.getByText('Time control QA',{exact:true})
    });
    await carriedRow.waitFor();
    await carriedRow.locator('.slot-pill').getByText('Morning',{exact:true}).waitFor();
    assert.equal(await carriedRow.locator('.habit-dot').count(),7,
      'Habit rows should show the previous seven calendar days');
    assert.ok(await carriedRow.locator('.habit-dot').first().getAttribute('aria-label'));
    assert.equal(await timePage.locator('.today-slide.active').getAttribute('data-slide-index'),'1');

    // Completing an Anytime habit in Morning keeps it checked on that page,
    // then removes it from the later Evening page.
    await activateTodayWindow(timePage,'Morning',0);
    const anytimeCompletionRow = timePage.locator('.today-slide.active [data-habit-id]').filter({
      has:timePage.getByText('Anytime completion QA',{exact:true})
    });
    await anytimeCompletionRow.getByRole('button',{name:'Mark Anytime completion QA done'})[activateTimeOption]();
    await waitForActiveTodayWindow(timePage,0);
    assert.equal(
      await timePage.locator('.today-slide.active [data-habit-id]').filter({
        has:timePage.getByText('Anytime completion QA',{exact:true})
      }).getByRole('button',{name:'Mark Anytime completion QA not done'}).getAttribute('aria-pressed'),
      'true',
      'The Anytime completion must remain checked in the slot where it was completed'
    );
    await activateTodayWindow(timePage,'Evening',1);
    assert.equal(await timePage.locator('.today-slide.active [data-habit-id]').filter({
      has:timePage.getByText('Anytime completion QA',{exact:true})
    }).count(),0,'A completed Anytime habit must not appear in later time slots');

    // Today keeps unfinished tasks ahead of completed tasks while preserving
    // manual order within each group. Toggling completion must reorder in place.
    await timePage.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const nextState = api.getState();
      const baseHabit = nextState.habits.find(item => item.name === 'Time control QA');
      const today = new Date();
      const dateKey = today.getFullYear() + '-' +
        String(today.getMonth() + 1).padStart(2, '0') + '-' +
        String(today.getDate()).padStart(2, '0');
      const fixtureSpecs = [
        { name:'Pending task A', completed:false, timeOfDay:'morning' },
        { name:'Completed task B', completed:true, timeOfDay:'morning' },
        { name:'Pending task C', completed:false, timeOfDay:'morning' },
        { name:'Completed task D', completed:true, timeOfDay:'morning' },
        { name:'Pending morning carryover', completed:false, timeOfDay:'morning' },
        { name:'Completed afternoon task', completed:true, timeOfDay:'afternoon' }
      ];
      const fixtures = fixtureSpecs.map((fixture,index) => ({
        ...baseHabit,
        id:'today-order-' + index,
        name:fixture.name,
        order:index,
        timeOfDay:fixture.timeOfDay,
        type:'daily',
        startDate:dateKey,
        archived:false,
        paused:false,
        specificDays:[0,1,2,3,4,5,6]
      }));
      nextState.habits = fixtures;
      api.setState(nextState);
      api.saveMeta();
      fixtureSpecs.forEach((fixture,index) => {
        if (fixture.completed) {
          const habit = fixtures[index];
          const mask = api.loadMonth(habit.id,today.getFullYear(),today.getMonth());
          api.saveMonth(habit.id,today.getFullYear(),today.getMonth(),
            api.setBit(mask,today.getDate()-1,1));
        }
      });
    });
    await timePage.reload({ waitUntil:'networkidle' });
    await timePage.getByRole('button', { name:'View Morning habits' })[activateTimeOption]();
    await waitForActiveTodayWindow(timePage,0);
    const morningSlide = timePage.locator('.today-slide.active');
    const morningHabitOrder = () => morningSlide.locator('[data-habit-id] .habit-name').allTextContents();
    assert.deepEqual(await morningHabitOrder(),[
      'Pending task A','Pending task C','Pending morning carryover','Completed task B','Completed task D'
    ],'Unfinished Morning habits should appear before completed habits, retaining manual order within each group');

    await morningSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Pending task A',{exact:true})
    }).getByRole('button',{name:'Mark Pending task A done'}).click();
    await waitForActiveTodayWindow(timePage,0);
    assert.deepEqual(await morningHabitOrder(),[
      'Pending task C','Pending morning carryover','Pending task A','Completed task B','Completed task D'
    ],'Marking a habit done should move it below unfinished habits immediately');

    await morningSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Completed task B',{exact:true})
    }).getByRole('button',{name:'Mark Completed task B not done'}).click();
    await waitForActiveTodayWindow(timePage,0);
    assert.deepEqual(await morningHabitOrder(),[
      'Completed task B','Pending task C','Pending morning carryover','Pending task A','Completed task D'
    ],'Unmarking a completed habit should move it back above completed habits');

    // Carryover habits are part of the same visible Today list, so pending
    // carryovers must not be pushed below completed habits from this time slot.
    assert.equal(await timePage.getByRole('button', { name:'View Evening habits' }).count(),0,
      'No Evening page should be created when the current fixture has no Evening habits');
    await activateTodayWindow(timePage,'Afternoon',1);
    const afternoonSlide = timePage.locator('.today-slide.active');
    assert.deepEqual(
      await afternoonSlide.locator('[data-habit-id] .habit-name').allTextContents(),
      ['Completed task B','Pending task C','Pending morning carryover','Completed afternoon task'],
      'Pending carryovers should appear before completed habits in the Afternoon slide'
    );
    const carryoverRow = afternoonSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Pending morning carryover',{exact:true})
    });
    await carryoverRow.locator('.slot-pill').getByText('Morning',{exact:true}).waitFor();

    assert.deepEqual(timeErrors, [], `Unexpected time-of-day browser errors: ${timeErrors.join('; ')}`);
    await timeContext.close();

    // Every Add and Edit Habit control has an accessible name, and each visible
    // label focuses its control when clicked. Checked on a narrow phone viewport
    // in the light and dark themes.
    const formContext = await browser.newContext({ viewport: { width: 320, height: 740 } });
    const formPage = await formContext.newPage();
    const formErrors = [];
    formPage.on('pageerror', error => formErrors.push(error.message));
    await formPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await formPage.goto(origin, { waitUntil: 'networkidle' });
    await formPage.getByRole('heading', { name: 'Today' }).waitFor();

    const assertButtonSelection = async (group, expectedCount, expectedName, description) => {
      const buttons = group.getByRole('button');
      const selectedNames = [];
      const count = await buttons.count();
      for (let i = 0; i < count; i++) {
        const button = buttons.nth(i);
        const ariaPressed = await button.getAttribute('aria-pressed');
        assert.ok(
          ariaPressed === 'true' || ariaPressed === 'false',
          `${description}: every choice must expose aria-pressed="true" or "false"`
        );
        const selected = ariaPressed === 'true';
        assert.equal(
          await button.evaluate(node => node.classList.contains('sel')),
          selected,
          `${description}: visual .sel state must match aria-pressed`
        );
        if (selected) {
          selectedNames.push((await button.getAttribute('aria-label')) || (await button.innerText()).trim());
        }
      }
      assert.equal(selectedNames.length, expectedCount, `${description}: unexpected number of selected choices`);
      if (expectedName !== null) {
        assert.deepEqual(selectedNames, [expectedName], `${description}: wrong selected choice`);
      }
    };

    const assertHabitFormLabels = async (flow) => {
      const modal = formPage.locator('#modal-content');
      const expectOne = async (locator, description) => {
        assert.equal(await locator.count(), 1, flow + ': ' + description);
      };

      await expectOne(modal.getByRole('textbox', { name: 'Name', exact: true }), 'expected the Name field');
      await expectOne(modal.getByRole('button', { name: 'Save', exact: true }), 'expected Save in the header');
      assert.equal(await modal.getByRole('button', { name: 'Save', exact: true }).isVisible(), true);
      assert.equal(await formPage.evaluate(() => document.activeElement.id), 'habit-form-name',
        flow + ': Name should receive initial focus');

      for (const id of ['habit-summary-schedule','habit-summary-time','habit-summary-category','habit-summary-color','habit-summary-icon']) {
        assert.equal(await modal.locator('#' + id).isVisible(), true, flow + ': summary chip ' + id + ' should be visible');
      }
      if (flow.startsWith('Add Habit')) {
        assert.equal(await modal.locator('#habit-form-start').count(), 0, 'Add Habit must not render a start-date field');
        assert.equal(await modal.locator('#habit-summary-start').count(), 0, 'Add Habit must not show a start-date chip');
        assert.equal(await modal.locator('#habit-summary-schedule').innerText(), 'Daily');
        assert.equal(await modal.locator('#habit-summary-time').innerText(), 'Anytime');
        assert.equal(await modal.locator('#habit-summary-category').innerText(), 'Personal');
      } else {
        await expectOne(modal.locator('#habit-summary-start'), 'Edit should expose a start-date chip');
        await modal.locator('#habit-summary-start').click();
        await expectOne(modal.getByRole('textbox', { name: 'Start date', exact: true }), 'Edit start date should be available when expanded');
        assert.equal(await modal.locator('#habit-form-start').isVisible(), true);
        await modal.locator('#habit-summary-start').click();
        assert.equal(await modal.locator('#habit-form-start').isVisible(), false);
      }

      const scheduleChip = modal.locator('#habit-summary-schedule');
      await scheduleChip.click();
      const schedule = modal.getByRole('combobox', { name: 'Schedule', exact: true });
      await expectOne(schedule, 'expected the expanded Schedule select');
      assert.equal(await schedule.isVisible(), true);
      const originalType = await schedule.inputValue();

      await schedule.selectOption('specific_days');
      const daysGroup = modal.getByRole('group', { name: 'Days', exact: true });
      assert.equal(await daysGroup.isVisible(), true, flow + ': Specific Days should reveal day buttons');
      for (const day of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']) {
        await expectOne(daysGroup.getByRole('button', { name: day, exact: true }), 'expected day choice ' + day);
      }
      assert.equal(await modal.getByRole('spinbutton', { name: 'Custom times per week', exact: true }).isVisible(), false);

      await schedule.selectOption('custom_week');
      const customTarget = modal.getByRole('spinbutton', { name: 'Custom times per week', exact: true });
      await expectOne(customTarget, 'expected the custom weekly target');
      assert.equal(await customTarget.isVisible(), true, flow + ': Custom should reveal its weekly target');
      assert.equal(await daysGroup.isVisible(), false, flow + ': Custom should hide Specific Days buttons');

      await schedule.selectOption(originalType);
      assert.equal(await customTarget.isVisible(), false, flow + ': other schedules should hide the weekly target');
      assert.equal(await daysGroup.isVisible(), false, flow + ': other schedules should hide day buttons');
      await scheduleChip.click();

      await modal.locator('#habit-summary-time').click();
      const timeGroup = modal.getByRole('group', { name: 'Time of day', exact: true });
      for (const name of ['Morning, Start your day','Afternoon, Midday focus','Evening, Wind down','Anytime, No fixed schedule']) {
        await expectOne(timeGroup.getByRole('button', { name, exact: true }), 'expected time-of-day choice ' + name);
      }
      assert.equal(await timeGroup.isVisible(), true);
      await modal.locator('#habit-summary-time').click();

      await modal.locator('#habit-summary-category').click();
      const categorySelect = modal.getByRole('combobox', { name: 'Category', exact: true });
      await expectOne(categorySelect, 'expected the expanded Category select');
      for (const category of ['Health','Fitness','Learning','Work','Mindfulness','Personal','Other']) {
        assert.equal(await categorySelect.locator('option[value="' + category + '"]').count(), 1);
      }
      await modal.locator('#habit-summary-category').click();

      await modal.locator('#habit-summary-icon').click();
      const iconGroup = modal.getByRole('group', { name: 'Icon', exact: true });
      await expectOne(iconGroup.getByRole('button', { name: /^Initials \(/ }), 'expected the letter-avatar choice');
      await expectOne(iconGroup.getByRole('button', { name: '📚', exact: true }), 'expected the Book quick icon');
      assert.equal(await iconGroup.getByRole('button').count(), 9, flow + ': render initials plus eight common icons, not the full emoji grid');
      await expectOne(modal.getByLabel('Or type emoji', { exact: true }), 'expected the custom icon input');
      const customIconValue = await modal.getByLabel('Or type emoji', { exact: true }).inputValue();
      await assertButtonSelection(iconGroup, customIconValue.trim() ? 0 : 1, null, flow + ': icon selection');
      await modal.locator('#habit-summary-icon').click();

      await modal.locator('#habit-summary-color').click();
      const colorGroup = modal.getByRole('group', { name: 'Color', exact: true });
      for (const name of ['Rose','Peach','Butter','Sage','Mint','Sky','Periwinkle','Lavender','Blush','Stone']) {
        await expectOne(colorGroup.getByRole('button', { name, exact: true }), 'expected colour choice ' + name);
      }
      await assertButtonSelection(colorGroup, 1, null, flow + ': colour selection');
      await modal.locator('#habit-summary-color').click();

      const accessibilitySnapshot = await modal.ariaSnapshot();
      const interactiveRoleLine = /^\s*-\s+(?:button|textbox|combobox|spinbutton|checkbox|radio|group)\b/;
      const namedInteractiveRoleLine = /^\s*-\s+(?:button|textbox|combobox|spinbutton|checkbox|radio|group)\s+"[^"]+"/;
      const unnamedInteractiveNodes = accessibilitySnapshot
        .split('\n')
        .filter(line => interactiveRoleLine.test(line) && !namedInteractiveRoleLine.test(line));
      assert.deepEqual(unnamedInteractiveNodes, [], flow + ': unnamed interactive nodes in accessibility tree:\n' + accessibilitySnapshot);
    };

    assert.equal(await formPage.locator('html').getAttribute('data-theme'), 'light');
    await formPage.getByRole('button', { name: 'Add habit' }).click();
    await assertHabitFormLabels('Add Habit');

    const addModal = formPage.locator('#modal-content');
    await addModal.locator('#habit-summary-icon').click();
    const addIconGroup = addModal.getByRole('group', { name: 'Icon', exact: true });
    await assertButtonSelection(addIconGroup, 1, 'Initials (A)', 'Add Habit default icon');

    await addIconGroup.getByRole('button', { name: '📚', exact: true }).click();
    await assertButtonSelection(addIconGroup, 1, '📚', 'Add Habit preset icon');

    // A custom emoji is not one of the presets, so no preset button is pressed.
    const addCustomIcon = addModal.getByLabel('Or type emoji', { exact: true });
    await addCustomIcon.fill('🧩');
    await assertButtonSelection(addIconGroup, 0, null, 'Add Habit custom icon');

    // Returning to a preset restores exactly one pressed icon button.
    await addIconGroup.getByRole('button', { name: '📚', exact: true }).click();
    await assertButtonSelection(addIconGroup, 1, '📚', 'Add Habit preset after custom icon');

    await addModal.locator('#habit-summary-icon').click();
    await addModal.locator('#habit-summary-color').click();
    const addColorGroup = addModal.getByRole('group', { name: 'Color', exact: true });
    await assertButtonSelection(addColorGroup, 1, null, 'Add Habit default colour');
    await addColorGroup.getByRole('button', { name: 'Sky', exact: true }).click();
    await assertButtonSelection(addColorGroup, 1, 'Sky', 'Add Habit changed colour');

    await formPage.getByLabel('Name', { exact: true }).fill('Labelled habit');
    await formPage.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    await formPage.getByRole('button').filter({ hasText: 'Labelled habit' }).waitFor();

    await formPage.getByRole('button').filter({ hasText: 'Labelled habit' }).click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit' }).click();
    await assertHabitFormLabels('Edit Habit');

    const editModal = formPage.locator('#modal-content');
    await editModal.locator('#habit-summary-icon').click();
    const editIconGroup = editModal.getByRole('group', { name: 'Icon', exact: true });
    await assertButtonSelection(editIconGroup, 1, '📚', 'Edit Habit restored preset icon');

    await editModal.getByLabel('Or type emoji', { exact: true }).fill('custom icon text');
    await assertButtonSelection(editIconGroup, 0, null, 'Edit Habit custom icon');
    await editIconGroup.getByRole('button', { name: /Initials/ }).click();
    await assertButtonSelection(editIconGroup, 1, null, 'Edit Habit initials choice');
    await editIconGroup.getByRole('button', { name: '💧', exact: true }).click();
    await assertButtonSelection(editIconGroup, 1, '💧', 'Edit Habit new preset icon');
    await editModal.locator('#habit-summary-icon').click();
    await editModal.locator('#habit-summary-color').click();
    const editColorGroup = editModal.getByRole('group', { name: 'Color', exact: true });
    await assertButtonSelection(editColorGroup, 1, 'Sky', 'Edit Habit restored colour');
    await editColorGroup.getByRole('button', { name: 'Rose', exact: true }).click();
    await assertButtonSelection(editColorGroup, 1, 'Rose', 'Edit Habit changed colour');

    await formPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    await formPage.emulateMedia({ colorScheme: 'dark' });
    await formPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await formPage.locator('html').getAttribute('data-theme'), 'dark');
    await formPage.getByRole('button', { name: 'Add habit' }).click();
    await assertHabitFormLabels('Add Habit (dark theme)');
    await formPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    // Edit uses the same form builder, so verify it remains accessible in dark mode too.
    await formPage.getByRole('button').filter({ hasText: 'Labelled habit' }).click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit' }).click();
    await assertHabitFormLabels('Edit Habit (dark theme)');
    await formPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    // Specific Days: create a habit with a small weekday set, then edit the
    // selection and verify the saved days survive a full page reload.
    const savedHabit = async name => formPage.evaluate(habitName => {
      const meta = JSON.parse(localStorage.getItem('ht:meta:v1') || '{}');
      return (meta.habits || []).find(habit => habit.name === habitName) || null;
    }, name);
    const habitRow = name => formPage.locator('.today-slide.active [data-habit-id]').filter({
      has: formPage.getByText(name, { exact: true })
    });
    const allDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const specificDays = ['Monday', 'Wednesday', 'Friday'];

    await formPage.getByRole('button', { name: 'Add habit' }).click();
    let scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.getByRole('textbox', { name: 'Name', exact: true }).fill('Specific days QA');
    await scheduleModal.locator('#habit-summary-schedule').click();
    await scheduleModal.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('specific_days');
    let daysGroup = scheduleModal.getByRole('group', { name: 'Days', exact: true });
    // New habits default to weekdays; clear that preset before selecting the
    // exact set this test intends to persist.
    for (const day of allDays) {
      const option = daysGroup.getByRole('button', { name: day, exact: true });
      if (await option.getAttribute('aria-pressed') === 'true') await option.click();
    }
    for (const day of specificDays) {
      await daysGroup.getByRole('button', { name: day, exact: true }).click();
    }
    for (const day of allDays) {
      assert.equal(
        await daysGroup.getByRole('button', { name: day, exact: true }).getAttribute('aria-pressed'),
        String(specificDays.includes(day)),
        `Add Habit should expose the expected Specific Days state for ${day}`
      );
    }
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    let specificSaved = await savedHabit('Specific days QA');
    assert.ok(specificSaved, 'Specific Days habit should be saved from the Add Habit UI');
    assert.equal(specificSaved.type, 'specific_days');
    assert.deepEqual([...specificSaved.specificDays].sort((a, b) => a - b), [1, 3, 5]);

    // A specific-days habit may not be scheduled today. Open it from the
    // searchable all-habits list instead of assuming it is in the active Today panel.
    await formPage.locator('#tabs [data-view="stats"]').click();
    await formPage.getByRole('tab',{name:'Habits'}).click();
    await formPage.getByRole('searchbox',{name:'Search habits by name or category'}).fill('Specific days QA');
    await formPage.locator('[data-stats-habit]').filter({hasText:'Specific days QA'}).click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit', exact: true }).click();
    scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.locator('#habit-summary-schedule').click();
    daysGroup = scheduleModal.getByRole('group', { name: 'Days', exact: true });
    for (const day of allDays) {
      assert.equal(
        await daysGroup.getByRole('button', { name: day, exact: true }).getAttribute('aria-pressed'),
        String(specificDays.includes(day)),
        `Edit Habit should restore the saved Specific Days selection for ${day}`
      );
    }
    await daysGroup.getByRole('button', { name: 'Wednesday', exact: true }).click();
    await daysGroup.getByRole('button', { name: 'Friday', exact: true }).click();
    await daysGroup.getByRole('button', { name: 'Thursday', exact: true }).click();
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    specificSaved = await savedHabit('Specific days QA');
    assert.deepEqual([...specificSaved.specificDays].sort((a, b) => a - b), [1, 4],
      'Edit Habit should persist the changed Monday/Thursday schedule');
    await formPage.reload({ waitUntil: 'networkidle' });
    specificSaved = await savedHabit('Specific days QA');
    assert.deepEqual([...specificSaved.specificDays].sort((a, b) => a - b), [1, 4],
      'Edited Specific Days selection should survive reload');

    // Custom (N/week): exercise the numeric target through Add and Edit,
    // checking the stored value after both saves and after reloading.
    await formPage.getByRole('button', { name: 'Add habit' }).click();
    scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.getByRole('textbox', { name: 'Name', exact: true }).fill('Custom weekly QA');
    await scheduleModal.locator('#habit-summary-schedule').click();
    await scheduleModal.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('custom_week');
    const customTarget = scheduleModal.getByRole('spinbutton', { name: 'Custom times per week', exact: true });
    await customTarget.fill('3');
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    let customSaved = await savedHabit('Custom weekly QA');
    assert.ok(customSaved, 'Custom weekly habit should be saved from the Add Habit UI');
    assert.equal(customSaved.type, 'custom_week');
    assert.equal(customSaved.customTarget, 3);

    await habitRow('Custom weekly QA').locator('button.habit-open').click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit', exact: true }).click();
    scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.locator('#habit-summary-schedule').click();
    const editCustomTarget = scheduleModal.getByRole('spinbutton', { name: 'Custom times per week', exact: true });
    assert.equal(await editCustomTarget.inputValue(), '3', 'Edit Habit should restore the custom weekly target');
    await editCustomTarget.fill('2');
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    customSaved = await savedHabit('Custom weekly QA');
    assert.equal(customSaved.customTarget, 2, 'Edit Habit should persist the changed custom weekly target');
    await formPage.reload({ waitUntil: 'networkidle' });
    customSaved = await savedHabit('Custom weekly QA');
    assert.equal(customSaved.customTarget, 2, 'Edited custom weekly target should survive reload');

    // Measurable habits expose their configuration in Add/Edit and accumulate daily progress.
    await formPage.getByRole('button', { name:'Add habit' }).click();
    let trackingModal = formPage.locator('#modal-content');
    await trackingModal.getByRole('textbox',{name:'Name',exact:true}).fill('Water');
    await trackingModal.locator('#habit-summary-tracking').click();
    assert.equal(await trackingModal.locator('#habit-form-tracking-target').isVisible(),false,
      'Binary habits should not show an unused target field');
    assert.equal(await trackingModal.locator('#habit-form-tracking-unit').isVisible(),false,
      'Binary habits should not show an unused unit field');
    await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).selectOption('quantitative');
    await trackingModal.getByRole('spinbutton',{name:'Daily target',exact:true}).fill('2000');
    await trackingModal.getByRole('textbox',{name:'Unit',exact:true}).fill('ml');
    await trackingModal.getByRole('button',{name:'Save',exact:true}).click();

    let waterSaved = await savedHabit('Water');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    assert.equal(waterSaved.trackingType,'quantitative');
    assert.equal(waterSaved.targetValue,2000);
    assert.equal(waterSaved.unit,'ml');
    let waterRow = habitRow('Water');
    await waterRow.getByRole('button',{name:'Log Water progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('500');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    let waterRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },waterSaved.id);
    assert.equal(waterRecord.status,'partial');
    assert.equal(waterRecord.value,500);
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    await habitRow('Water').getByRole('button',{name:'Log Water progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('1500');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    waterRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },waterSaved.id);
    assert.equal(waterRecord.status,'completed');
    assert.equal(waterRecord.value,2000);
    await formPage.reload({waitUntil:'networkidle'});
    waterSaved = await savedHabit('Water');
    assert.equal(waterSaved.targetValue,2000,'Quantitative targets must survive reload');

    // Edit restores the selected tracking mode and target without rewriting activity history.
    await habitRow('Water').locator('button.habit-open').click();
    await formPage.locator('#modal-content').getByRole('button',{name:'Log progress',exact:true}).waitFor();
    await formPage.locator('#modal-content').getByRole('button',{name:'Edit',exact:true}).click();
    trackingModal = formPage.locator('#modal-content');
    await trackingModal.locator('#habit-summary-tracking').click();
    assert.equal(await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).inputValue(),'quantitative');
    assert.equal(await trackingModal.getByRole('spinbutton',{name:'Daily target',exact:true}).inputValue(),'2000');
    assert.equal(await trackingModal.getByRole('textbox',{name:'Unit',exact:true}).inputValue(),'ml');
    assert.equal(await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).isDisabled(),true,
      'A habit with recorded progress must keep its measurement type stable');
    assert.equal(await trackingModal.getByRole('textbox',{name:'Unit',exact:true}).isDisabled(),true,
      'A habit with recorded progress must keep its measurement unit stable');
    await trackingModal.getByRole('spinbutton',{name:'Daily target',exact:true}).fill('2500');
    await trackingModal.getByRole('button',{name:'Save',exact:true}).click();
    waterSaved = await savedHabit('Water');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    assert.equal(waterSaved.targetValue,2500,'Editing a measurable habit should persist its new target');
    waterRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },waterSaved.id);
    assert.equal(waterRecord.value,2000,'Changing a target must preserve the recorded daily amount');
    const targetEditState = await formPage.evaluate(habitId => {
      const habit = window.__HT_TEST_API__.getState().habits.find(item => item.id === habitId);
      return window.__HT_TEST_API__.getTrackingProgress(habit,new Date());
    },waterSaved.id);
    assert.equal(targetEditState.current,2000);
    assert.equal(targetEditState.complete,false,
      'Raising a target must recompute progress without rewriting its historical measurement');
    assert.equal(targetEditState.ratio,0.8);
    const targetEditCompletions = await formPage.evaluate(habitId => {
      const api = window.__HT_TEST_API__;
      const habit = api.getState().habits.find(item => item.id === habitId);
      const today = new Date();
      const year = api.computeYearActivity([habit],today.getFullYear(),today);
      const yearDay = year.days.find(item => api.formatLocalDate(item.date) === api.formatLocalDate(today));
      return {
        daily:api.countDoneInRange(habit,today,today),
        monthly:api.completedInMonth(habit,today.getFullYear(),today.getMonth()),
        yearly:yearDay.done,
        yearlyTotal:year.totalDone,
        streak:api.computeStreaks(habit,today).current
      };
    },waterSaved.id);
    assert.equal(targetEditCompletions.daily,0,
      'Daily completion counts must respect the edited target');
    assert.equal(targetEditCompletions.monthly,0,
      'Monthly completion counts must respect the edited target');
    assert.equal(targetEditCompletions.yearly,0,
      'Year heatmap must respect the edited target');
    assert.equal(targetEditCompletions.yearlyTotal,0,
      'Yearly totals must respect the edited target');
    assert.equal(targetEditCompletions.streak,0,
      'Streak calculations must respect the edited target');

    await formPage.getByRole('button',{name:'Add habit'}).click();
    trackingModal = formPage.locator('#modal-content');
    await trackingModal.getByRole('textbox',{name:'Name',exact:true}).fill('Meditation');
    await trackingModal.locator('#habit-summary-tracking').click();
    await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).selectOption('timer');
    await trackingModal.locator('#habit-form-tracking-target').fill('20');
    await trackingModal.getByRole('button',{name:'Save',exact:true}).click();
    const timerSaved = await savedHabit('Meditation');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    assert.equal(timerSaved.trackingType,'timer');
    assert.equal(timerSaved.targetValue,1200,'Timer targets are persisted as seconds');
    assert.equal(timerSaved.unit,'seconds');

    await habitRow('Meditation').getByRole('button',{name:'Log Meditation progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('7.5');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    let timerRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },timerSaved.id);
    assert.equal(timerRecord.status,'partial');
    assert.equal(timerRecord.durationSeconds,450,'Duration input is converted from minutes to seconds');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    await habitRow('Meditation').getByRole('button',{name:'Log Meditation progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('12.5');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    timerRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },timerSaved.id);
    assert.equal(timerRecord.status,'completed');
    assert.equal(timerRecord.durationSeconds,1200);

    // GDPR access/portability: the JSON snapshot must include app preferences and quick-log favourites.
    const portability = await formPage.evaluate(async habitId=>{
      const api=window.__HT_TEST_API__;
      const storage=window.HabitStorage;
      const stats={
        categoriesCollapsed:false,weeklyCollapsed:true,monthlyCollapsed:false,
        yearlyCollapsed:true,sort:'name'
      };
      const favoriteKey=habitId+'::quantity-ml';
      storage.setItem('ht:stats_preferences:v1',JSON.stringify(stats));
      storage.setItem('ht:quick_log_favorites:v1',JSON.stringify({
        [favoriteKey]:[250,500,750,1000,1250,-10,'invalid'],
        'untrusted-habit::quantity-ml':[999]
      }));
      await storage.flush();
      api.loadStatsPreferences();
      const snapshot=api.collectExportSnapshot();
      const clean=api.sanitizeImport(snapshot);
      // Applying an imported snapshot must replace stale local preferences.
      storage.setItem('ht:stats_preferences:v1',JSON.stringify({sort:'attention'}));
      storage.setItem('ht:quick_log_favorites:v1',JSON.stringify({}));
      window.localStorage.setItem('ht:n:'+habitId+':2026-11-30','legacy-local-storage-note');
      window.localStorage.setItem('other-app:keep','unrelated-origin-data');
      const safetySnapshot='pre-import-safety-snapshot';
      storage.setItem('ht:autobackup_1',safetySnapshot);
      await storage.flush();
      await api.applyImport(clean);
      api.loadStatsPreferences();
      const safetyBackupPreserved=storage.getItem('ht:autobackup_1')===safetySnapshot;
      const automaticBackupSaved=await api.autoBackup();
      const automaticSnapshot=JSON.parse(storage.getItem('ht:autobackup_1'));
      return {
        exportedStats:snapshot.preferences.stats,
        exportedFavorites:snapshot.preferences.quickLogFavorites,
        restoredStats:JSON.parse(storage.getItem('ht:stats_preferences:v1')),
        restoredFavorites:JSON.parse(storage.getItem('ht:quick_log_favorites:v1')),
        cleanFavorites:clean.preferences.quickLogFavorites,
        safetyBackupPreserved,
        legacyCopyRemoved:window.localStorage.getItem('ht:n:'+habitId+':2026-11-30')===null,
        unrelatedOriginDataPreserved:window.localStorage.getItem('other-app:keep')==='unrelated-origin-data',
        automaticBackupSaved,
        automaticSnapshotPreferences:automaticSnapshot.preferences
      };
    },waterSaved.id);
    assert.equal(portability.exportedStats.monthlyCollapsed,false,
      'JSON export must include Trends disclosure preferences');
    assert.equal(portability.exportedStats.sort,'name');
    assert.deepEqual(portability.exportedFavorites[waterSaved.id+'::quantity-ml'],[250,500,750,1000],
      'JSON export must keep only the first four valid quick-log favourites for a known measured habit');
    assert.deepEqual(portability.restoredStats,portability.exportedStats,
      'Import must restore user preferences rather than leave stale preferences behind');
    assert.deepEqual(portability.restoredFavorites,portability.exportedFavorites,
      'Import must restore saved quick-log favourites');
    assert.deepEqual(portability.cleanFavorites,portability.exportedFavorites,
      'The import sanitizer must discard invalid favourites and unknown habit scopes');
    assert.equal(portability.safetyBackupPreserved,true,
      'Applying an import must preserve the safety snapshot created immediately before replacement');
    assert.equal(portability.legacyCopyRemoved,true,
      'Import must remove stale app-namespaced localStorage copies when IndexedDB is active');
    assert.equal(portability.unrelatedOriginDataPreserved,true,
      'Import cleanup must not modify storage owned by another same-origin application');
    assert.equal(portability.automaticBackupSaved,true,
      'Automatic backup should save after imported records are durable');
    assert.deepEqual(portability.automaticSnapshotPreferences.quickLogFavorites,portability.exportedFavorites,
      'Automatic snapshots must retain quick-log favourites and disclosure preferences');

    // A single-habit erasure removes all namespaced history and updates both automatic restore points.
    const deletion = await formPage.evaluate(async habitId=>{
      const api=window.__HT_TEST_API__;
      const storage=window.HabitStorage;
      const today=api.formatLocalDate(new Date());
      const month=today.slice(0,7);
      storage.setItem('ht:n:'+habitId+':'+today,'single-habit-private-note');
      storage.setItem('ht:g:'+habitId+':'+month,'single-habit-private-goal-event');
      storage.setItem('ht:d:'+habitId+':'+month,'f');
      window.localStorage.setItem('ht:n:'+habitId+':'+today,'legacy-single-habit-note');
      window.localStorage.setItem('other-app:keep','unrelated-origin-data');
      storage.setItem('ht:autobackup_1',JSON.stringify({meta:{habits:[{id:habitId,name:'Water'}]}}));
      storage.setItem('ht:autobackup_2',JSON.stringify({meta:{habits:[{id:habitId,name:'Water'}]}}));
      storage.setItem('ht:backup_failed','1');
      await storage.flush();
      const deleteResult=await api.deleteHabitAndHistory(habitId);
      const keys=storage.keys();
      const latestRaw=storage.getItem('ht:autobackup_1');
      const latest=latestRaw ? JSON.parse(latestRaw) : null;
      return {
        ...deleteResult,
        stillInState:api.getState().habits.some(habit=>habit.id===habitId),
        recordKeys:keys.filter(key=>
          key.startsWith('ht:d:'+habitId+':') || key.startsWith('ht:n:'+habitId+':') ||
          key.startsWith('ht:a:'+habitId+':') || key.startsWith('ht:g:'+habitId+':')
        ),
        favorites:JSON.parse(storage.getItem('ht:quick_log_favorites:v1') || '{}'),
        previous:storage.getItem('ht:autobackup_2'),
        failedMarker:storage.getItem('ht:backup_failed'),
        legacyRecord:window.localStorage.getItem('ht:n:'+habitId+':'+today),
        unrelatedOriginData:window.localStorage.getItem('other-app:keep'),
        snapshotContainsDeletedHabit:JSON.stringify(latest).includes(habitId) ||
          JSON.stringify(latest).includes('Water')
      };
    },waterSaved.id);
    assert.equal(deletion.deleted,true,'A habit should be deletable after all its local records have been prepared for erasure');
    assert.equal(deletion.backupSaved,true,'A fresh local restore point should contain only the remaining habits when storage permits');
    assert.equal(deletion.stillInState,false,'Deleted habit must no longer exist in the app metadata');
    assert.deepEqual(deletion.recordKeys,[],'Deletion must remove completion, note, activity and goal-event records');
    assert.equal(Object.keys(deletion.favorites).some(key=>key.startsWith(waterSaved.id+'::')),false,
      'Deletion must remove the habit’s quick-log favourites');
    assert.equal(deletion.previous,null,'An older automatic snapshot must not retain deleted habit data');
    assert.equal(deletion.failedMarker,null);
    assert.equal(deletion.legacyRecord,null,'Single-habit deletion must remove its legacy localStorage history copy');
    assert.equal(deletion.unrelatedOriginData,'unrelated-origin-data',
      'Single-habit deletion must not clear unrelated same-origin app storage');
    assert.equal(deletion.snapshotContainsDeletedHabit,false,
      'The refreshed latest automatic snapshot must not contain the deleted habit');

    // Full data erasure is user-confirmed, namespaced, and does not clear unrelated origin storage.
    await formPage.locator('#tabs [data-view="settings"]').click();
    const eraseAction=formPage.getByRole('button',{name:/Erase all data on this device/});
    await eraseAction.click();
    let eraseDialog=formPage.getByRole('dialog',{name:'Erase all data?'});
    await eraseDialog.getByRole('button',{name:'Keep my data',exact:true}).click();
    assert.ok(await formPage.evaluate(()=>window.__HT_TEST_API__.getState().habits.length)>0,
      'Cancelling full erasure must leave user data unchanged');
    await eraseAction.click();
    eraseDialog=formPage.getByRole('dialog',{name:'Erase all data?'});
    await formPage.evaluate(()=>{
      window.localStorage.setItem('ht:legacy:full-erasure','private old copy');
      window.localStorage.setItem('other-app:keep','unrelated-origin-data');
    });
    await eraseDialog.getByRole('button',{name:'Erase all data',exact:true}).click();
    await formPage.waitForFunction(()=>window.__HT_TEST_API__.getState().habits.length===0);
    const erasedState=await formPage.evaluate(()=>({
      habits:window.__HT_TEST_API__.getState().habits.length,
      appKeys:window.HabitStorage.keys().filter(key=>key.startsWith('ht:')),
      legacyAppKeys:Array.from({length:window.localStorage.length},(_,index)=>window.localStorage.key(index)).filter(key=>key && key.startsWith('ht:')),
      unrelatedOriginData:window.localStorage.getItem('other-app:keep'),
      themeBootstrap:window.localStorage.getItem('ht:theme:v1')
    }));
    assert.equal(erasedState.habits,0);
    assert.deepEqual(erasedState.appKeys,[],'Full erasure must remove all app-namespaced browser records and restore points');
    assert.deepEqual(erasedState.legacyAppKeys,[],'Full erasure must remove all legacy localStorage app-namespaced records');
    assert.equal(erasedState.unrelatedOriginData,'unrelated-origin-data',
      'Full erasure must preserve storage owned by another same-origin application');
    assert.equal(erasedState.themeBootstrap,null,'Full erasure must clear the legacy theme bootstrap copy');

    assert.deepEqual(formErrors, [], `Unexpected habit form browser errors: ${formErrors.join('; ')}`);
    await formContext.close();

    const iosContext = await browser.newContext({
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    });
    const iosPage = await iosContext.newPage();
    await iosPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await iosPage.goto(origin,{waitUntil:'networkidle'});
    await iosPage.getByRole('button',{name:'Show iPhone install steps'}).waitFor();
    assert.match(await iosPage.locator('[data-first-run="true"]').innerText(),
      /Share, then Add to Home Screen/,
      'iPhone first-run guidance must explain the Safari Share-to-install path');
    await iosPage.getByRole('button',{name:'Show iPhone install steps'}).click();
    await iosPage.getByText('Tap the Share button in Safari').waitFor();
    await iosPage.getByText('Scroll and tap "Add to Home Screen"').waitFor();
    await iosContext.close();

    const sampleContext = await browser.newContext();
    const samplePage = await sampleContext.newPage();
    await samplePage.addInitScript(() => { window.__HT_TEST__ = true; });
    await samplePage.goto(origin,{waitUntil:'networkidle'});
    await samplePage.getByRole('button',{name:'Try with sample data'}).click();
    await samplePage.waitForFunction(()=>window.__HT_TEST_API__.getState().habits.length===3);
    const sampleState = await samplePage.evaluate(()=>{
      const api=window.__HT_TEST_API__;
      const habits=api.getState().habits;
      const today=new Date();
      let completionDays=0;
      for(const habit of habits){
        for(let offset=0;offset<21;offset++){
          const date=new Date(today);
          date.setDate(today.getDate()-offset);
          const mask=api.loadMonth(habit.id,date.getFullYear(),date.getMonth());
          if(api.getBit(mask,date.getDate())) completionDays++;
        }
      }
      return {
        habitCount:habits.length,
        names:habits.map(habit=>habit.name),
        completionDays,
        noteKeys:window.HabitStorage.keys().filter(key=>key.startsWith('ht:n:')).length,
        onboardingComplete:window.HabitStorage.getItem('ht:onboarding:completed:v1')
      };
    });
    assert.equal(sampleState.habitCount,3,'Sample data should create three editable habits');
    assert.ok(sampleState.completionDays>=10,'Sample data should include meaningful completion history for Stats');
    assert.ok(sampleState.noteKeys>=1,'Sample data should include one example daily note');
    assert.equal(sampleState.onboardingComplete,'sample');
    await sampleContext.close();

    console.log(`Browser smoke tests passed (${browserName}): first launch, habit creation + persistence, Stats, Settings, built-in self-test, time-of-day selection, Specific Days and Custom (N/week) Add/Edit persistence, and accessible Add/Edit Habit controls.`);
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    fs.rmSync(siteDir,{recursive:true,force:true});
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
).test(cacheName)) {
        throw new Error('The app cache must include the package version and asset fingerprint: ' + cacheName);
      }
      if (!cacheNames.includes('unrelated-app-v1')) {
        throw new Error('Service-worker activation must preserve unrelated same-origin caches');
      }
      const cache = await caches.open(cacheName);
      for (const asset of ['./index.html', './styles.css', './today-model.js', './habit-form-model.js', './calendar-history-model.js', './stats-model.js', './settings-model.js', './app.js', './manifest.json', './icon-192.png', './icon-512.png', './icon-512-maskable.png']) {
        if (!await cache.match(asset)) throw new Error(`Expected app-shell asset missing from cache: ${asset}`);
      }
      localStorage.setItem('offline-smoke-marker', 'persisted');
    });

    const isolatedCacheRead = await offlinePage.evaluate(async () => {
      const response = await fetch('./cache-isolation-probe');
      return {status:response.status,text:await response.text()};
    });
    assert.notEqual(isolatedCacheRead.text, 'foreign cache response',
      'The service worker must not serve entries from another same-origin cache');

    await offlineContext.setOffline(true);
    await offlinePage.reload({ waitUntil: 'domcontentloaded' });
    await offlinePage.getByRole('heading', { name: 'Today' }).waitFor();
    assert.equal(await offlinePage.evaluate(() => localStorage.getItem('offline-smoke-marker')), 'persisted');
    assert.deepEqual(offlineErrors, [], `Unexpected offline browser errors: ${offlineErrors.join('; ')}`);
    await offlineContext.close();

    // Check keyboard access, accessible labels, touch targets, and narrow-screen layouts.
    // Keep this context keyboard-capable. Touch interaction is exercised separately
    // below so mobile emulation cannot interfere with keyboard activation in any engine.
    const uxContext = await browser.newContext({
      viewport: { width: 320, height: 740 }
    });
    const uxPage = await uxContext.newPage();
    const uxErrors = [];
    uxPage.on('pageerror', error => uxErrors.push(error.message));
    await uxPage.goto(origin, { waitUntil: 'networkidle' });
    await uxPage.getByRole('heading', { name: 'Today' }).waitFor();

    // Core page landmarks and persistent navigation controls have accessible names.
    await uxPage.getByRole('banner').waitFor();
    await uxPage.getByRole('main').waitFor();
    await uxPage.getByRole('navigation').waitFor();
    assert.equal(await uxPage.locator('#btnAdd').getAttribute('aria-label'), 'Add habit');
    for (const [view, label] of [['today', 'Today'], ['stats', 'Stats'], ['settings', 'Settings']]) {
      const tab = uxPage.locator(`#tabs [data-view="${view}"]`);
      assert.equal(await tab.getAttribute('aria-label'), null,
        view + ' tab should use its visible text as its single accessible name');
      assert.equal((await tab.innerText()).trim(), label,
        view + ' tab should retain its visible label');
      assert.equal(await uxPage.getByRole('button', { name:label, exact:true }).count(), 1,
        view + ' tab should remain discoverable by its visible accessible name');
    }

    // Logical inline positioning must map to the opposite physical edge in RTL.
    const rtlLayout = await uxPage.evaluate(() => {
      const root = document.documentElement;
      const tabs = document.getElementById('tabs');
      const previousDir = root.getAttribute('dir');
      const previousStart = tabs.style.insetInlineStart;
      const previousEnd = tabs.style.insetInlineEnd;
      tabs.style.insetInlineStart = '7px';
      tabs.style.insetInlineEnd = '19px';
      root.setAttribute('dir','ltr');
      const ltr = { left:getComputedStyle(tabs).left, right:getComputedStyle(tabs).right };
      root.setAttribute('dir','rtl');
      const rtl = { left:getComputedStyle(tabs).left, right:getComputedStyle(tabs).right };
      if (previousDir === null) root.removeAttribute('dir');
      else root.setAttribute('dir',previousDir);
      tabs.style.insetInlineStart = previousStart;
      tabs.style.insetInlineEnd = previousEnd;
      return {ltr,rtl};
    });
    assert.deepEqual(rtlLayout,{ltr:{left:'7px',right:'19px'},rtl:{left:'19px',right:'7px'}},
      'logical inline positioning should mirror correctly when the document direction changes');

    // Keyboard users can reach and activate the primary navigation.
    await uxPage.keyboard.press('Tab');
    assert.equal(await uxPage.evaluate(() => document.activeElement.id), 'btnAdd');
    const focusStyle = await uxPage.locator('#btnAdd').evaluate(el => getComputedStyle(el).outlineWidth);
    assert.equal(focusStyle, '3px');
    await uxPage.locator('#tabs [data-view="today"]').focus();
    await uxPage.keyboard.press('Tab');
    assert.equal(
      await uxPage.evaluate(() => document.activeElement.getAttribute('data-view')),
      'stats'
    );
    await uxPage.keyboard.press('Enter');
    await uxPage.getByRole('heading', { name: 'Stats' }).waitFor();
    assert.equal(await uxPage.locator('#btnAdd').isVisible(), false,
      'Floating New Habit action must be hidden outside Today');
    await uxPage.locator('#tabs [data-view="settings"]').click();
    await uxPage.getByRole('heading', { name: 'Settings' }).waitFor();
    assert.equal(await uxPage.locator('#btnAdd').isVisible(), false,
      'Floating New Habit action must remain hidden in Settings');
    await uxPage.locator('#tabs [data-view="today"]').click();
    await uxPage.getByRole('heading', { name: 'Today' }).waitFor();
    assert.equal(await uxPage.locator('#btnAdd').isVisible(), true,
      'Floating New Habit action must reappear when returning to Today');

    // Add a habit so its completion control can be included in touch-target checks.
    await uxPage.locator('#tabs [data-view="today"]').click();
    await uxPage.getByRole('button').filter({ hasText: 'Read 10 pages' }).click();
    const uxHabit = uxPage.locator('.today-slide.active [data-habit-id]').filter({
      has: uxPage.getByText('Read 10 pages', { exact: true })
    });
    await uxHabit.waitFor();
    // Wait for the newly rendered active carousel panel to finish any snap motion
    // before testing the habit's keyboard-operable detail control.
    await waitForActiveTodayWindow(uxPage);

    // The habit row is a grouping container with separate native controls.
    // The detail opener and completion toggle must remain keyboard-operable peers.
    assert.equal(await uxHabit.getAttribute('role'), null, 'habit row must not masquerade as a button');
    const uxOpen = uxHabit.locator('button.habit-open');
    await uxOpen.waitFor();
    await uxOpen.click();
    await uxPage.getByRole('dialog').waitFor();
    await uxPage.keyboard.press('Escape');
    await uxOpen.focus();
    await uxPage.keyboard.press('Enter');
    await uxPage.getByRole('dialog').waitFor();
    await uxPage.keyboard.press('Escape');

    // Exercise Today, Stats, and Settings at phone, small-phone, and tablet widths.
    const responsiveViews = [
      ['today', 'Today'],
      ['stats', 'Stats'],
      ['settings', 'Settings']
    ];
    for (const [view, heading] of responsiveViews) {
      await uxPage.locator(`#tabs [data-view="${view}"]`).click();
      await uxPage.getByRole('heading', { name: heading }).waitFor();
      for (const width of [320, 360, 390, 768]) {
        await uxPage.setViewportSize({ width, height: 820 });
        const layout = await uxPage.evaluate(() => ({
          viewport: window.innerWidth,
          document: document.documentElement.scrollWidth,
          documentClient: document.documentElement.clientWidth,
          content: document.getElementById('view').scrollWidth,
          contentClient: document.getElementById('view').clientWidth
        }));
        assert.ok(
          layout.document <= layout.documentClient + 1,
          `${heading} view overflows the page at ${width}px: ${JSON.stringify(layout)}`
        );
        assert.ok(
          layout.content <= layout.contentClient + 1,
          `${heading} view overflows horizontally at ${width}px: ${JSON.stringify(layout)}`
        );
      }
    }

    // Primary mobile controls meet a 44px minimum target in the Today view.
    await uxPage.locator('#tabs [data-view="today"]').click();
    const touchTargets = await uxPage.locator('#btnAdd, #tabs .tab, .check, .today-icon-btn, .date-step-btn').evaluateAll(elements =>
      elements.map(el => {
        const rect = el.getBoundingClientRect();
        return {
          selector: el.id || el.className || el.dataset.view,
          width: rect.width,
          height: rect.height
        };
      })
    );
    assert.ok(touchTargets.length >= 5, 'Expected Add, three navigation tabs, and habit completion controls');
    for (const target of touchTargets) {
      assert.ok(
        target.width >= 44 && target.height >= 44,
        `Touch target is smaller than 44px: ${JSON.stringify(target)}`
      );
    }
    const carouselDots = await uxPage.locator('.carousel-dot').evaluateAll(elements =>
      elements.map(element => {
        const rect = element.getBoundingClientRect();
        return {width:rect.width,height:rect.height};
      })
    );
    assert.equal(carouselDots.length,0, 'A single-page carousel should not show redundant pagination');
    for (const dot of carouselDots){
      assert.ok(dot.width >= 24 && dot.height >= 24,
        `Carousel pagination target is smaller than 24px: ${JSON.stringify(dot)}`);
    }

    // A habit can also be completed with the keyboard, not only by pointer or touch.
    const uxToggle = uxHabit.getByRole('button', { name: 'Mark Read 10 pages done' });
    await uxToggle.focus();
    await uxPage.keyboard.press('Space');
    // Completed habits remain visible in their time-of-day panel.
    const uxCompletedToggle = uxPage.getByRole('button', { name: 'Mark Read 10 pages not done' });
    await uxCompletedToggle.waitFor();
    assert.equal(await uxCompletedToggle.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(uxErrors, [], `Unexpected accessibility/responsive browser errors: ${uxErrors.join('; ')}`);
    await uxContext.close();

    // The four time-of-day choices must be visible, tappable, and persist
    // correctly from both the Add and Edit Habit flows on a mobile viewport.
    // Chromium and WebKit both run the touch-emulated mobile control checks.
    const timeContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
      screen: { width: 393, height: 852 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true
    });
    const activateTimeOption = 'tap';
    const timePage = await timeContext.newPage();
    await timePage.addInitScript(() => { window.__HT_TEST__ = true; });
    const timeErrors = [];
    timePage.on('pageerror', error => timeErrors.push(error.message));
    await timePage.goto(origin, { waitUntil: 'networkidle' });
    await timePage.getByRole('heading', { name: 'Today' }).waitFor();
    await timePage.getByRole('button', { name: 'Add habit' })[activateTimeOption]();
    await timePage.getByPlaceholder('e.g. Read').fill('Time control QA');
    await timePage.locator('#habit-summary-time')[activateTimeOption]();

    const timeGroup = timePage.getByRole('group', { name: 'Time of day' });
    const timeOptions = [
      { label:'Morning', description:'Start your day', icon:'🌅', accessibleName:'Morning, Start your day', value:'morning' },
      { label:'Afternoon', description:'Midday focus', icon:'☀️', accessibleName:'Afternoon, Midday focus', value:'afternoon' },
      { label:'Evening', description:'Wind down', icon:'🌆', accessibleName:'Evening, Wind down', value:'evening' },
      { label:'Anytime', description:'No fixed schedule', icon:'✨', accessibleName:'Anytime, No fixed schedule', value:'anytime' }
    ];
    for (const timeOption of timeOptions) {
      const option = timeGroup.getByRole('button', { name: timeOption.accessibleName, exact:true });
      const size = await option.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      });
      assert.ok(
        size.width >= 44 && size.height >= 44,
        `Time-of-day option ${timeOption.label} is too small to tap: ${JSON.stringify(size)}`
      );
      assert.equal(await option.getAttribute('data-time-of-day'), timeOption.value,
        `${timeOption.label} must keep its existing stored value`);
      assert.equal(await option.locator('.time-option-icon').innerText(), timeOption.icon);
      assert.equal(await option.locator('.time-option-icon').getAttribute('aria-hidden'), 'true',
        'Decorative time-of-day icons must not be announced by screen readers');
      assert.equal(await option.locator('.time-option-label').innerText(), timeOption.label);
      assert.equal(await option.locator('.time-option-description').innerText(), timeOption.description);
      await option[activateTimeOption]();
      assert.equal(await option.getAttribute('aria-pressed'), 'true', `${timeOption.label} should become selected`);
      for (const otherOption of timeOptions.filter(item => item.value !== timeOption.value)) {
        assert.equal(
          await timeGroup.getByRole('button', { name: otherOption.accessibleName, exact:true }).getAttribute('aria-pressed'),
          'false',
          `Selecting ${timeOption.label} should deselect ${otherOption.label}`
        );
      }
    }

    await timePage.locator('#modal-content').getByRole('button', { name: 'Save' })[activateTimeOption]();
    const storedTime = async () => timePage.evaluate(() => {
      const meta = JSON.parse(localStorage.getItem('ht:meta:v1') || '{}');
      return meta.habits.find(habit => habit.name === 'Time control QA')?.timeOfDay;
    });
    assert.equal(await storedTime(), 'anytime', 'Add Habit should persist the selected time of day');

    // The Today carousel uses the same friendly names and descriptions as Add/Edit.
    const todayTimeOptions = [
      { index:0, label:'Anytime', description:'No fixed schedule', icon:'✨' }
    ];
    for (const timeOption of todayTimeOptions) {
      const slide = timePage.locator('.today-slide[data-slide-index="' + timeOption.index + '"]');
      assert.equal(await slide.locator('.today-slide-heading').count(),0,
        'Time-of-day heading cards should not consume vertical space above the habits');
      assert.equal(await slide.getAttribute('aria-label'), timeOption.label + ' habits',
        'Each slide should retain its accessible time-of-day name');
    }
    assert.equal(await timePage.locator('.today-slide').count(),1,
      'An Anytime-only schedule should render exactly one page');
    assert.equal(await timePage.locator('.carousel-dot').count(),0,
      'A single page should not display redundant pagination controls');

    // Wait for the first Today render to settle. An Anytime-only schedule
    // has exactly one page, so there are no hidden duplicate actionable rows.
    await waitForActiveTodayWindow(timePage);
    const activeTimeSlide = timePage.locator('.today-slide.active');
    const anytimeHabitRow = activeTimeSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Time control QA',{exact:true})
    });
    await anytimeHabitRow.waitFor();
    assert.equal(await anytimeHabitRow.count(),1,
      'The active Today panel should contain one actionable Anytime habit row');
    await anytimeHabitRow.locator('.habit-open')[activateTimeOption]();
    await timePage.locator('#modal-content').getByRole('button', { name: 'Edit' })[activateTimeOption]();
    await timePage.locator('#habit-summary-time')[activateTimeOption]();
    const editTimeGroup = timePage.getByRole('group', { name: 'Time of day' });
    assert.equal(
      await editTimeGroup.getByRole('button', { name: 'Anytime, No fixed schedule' }).getAttribute('aria-pressed'),
      'true',
      'Edit Habit should restore the saved selection'
    );
    await editTimeGroup.getByRole('button', { name: 'Evening, Wind down' })[activateTimeOption]();
    await timePage.locator('#modal-content').getByRole('button', { name: 'Save' })[activateTimeOption]();
    assert.equal(await storedTime(), 'evening', 'Edit Habit should persist a changed time of day');
    await timePage.reload({ waitUntil: 'networkidle' });
    assert.equal(await storedTime(), 'evening', 'Edited time of day should survive a reload');

    // A pending Morning habit carries into the next populated time window.
    // With no Afternoon habits, only Morning and Evening pages should exist.
    await timePage.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const nextState = api.getState();
      const habit = nextState.habits.find(item => item.name === 'Time control QA');
      habit.timeOfDay = 'morning';
      const today = new Date();
      const dateKey = today.getFullYear() + '-' +
        String(today.getMonth() + 1).padStart(2, '0') + '-' +
        String(today.getDate()).padStart(2, '0');
      nextState.habits.push(
        {
          ...habit,
          id:'time-evening-qa',
          name:'Evening control QA',
          order:1,
          timeOfDay:'evening',
          startDate:dateKey
        },
        {
          ...habit,
          id:'time-anytime-qa',
          name:'Anytime completion QA',
          order:2,
          timeOfDay:'anytime',
          startDate:dateKey
        }
      );
      api.setState(nextState);
      api.saveMeta();
    });
    await timePage.reload({ waitUntil: 'networkidle' });
    assert.equal(await storedTime(), 'morning');
    assert.equal(await timePage.locator('.today-slide').count(),2,
      'Morning and Evening habits with no Afternoon habits should produce two pages');
    assert.equal(await timePage.locator('.today-slide-heading').count(),0,
      'No populated carousel page should render a redundant visible time-of-day heading');
    assert.deepEqual(
      await timePage.locator('.today-slide').evaluateAll(slides => slides.map(slide => slide.getAttribute('aria-label'))),
      ['Morning habits','Evening habits'],
      'Morning and Evening slide names should remain available to assistive technology'
    );
    assert.equal(await timePage.getByRole('button', { name:'View Afternoon habits' }).count(),0,
      'An empty Afternoon slot must not produce a carousel page');
    assert.equal(await timePage.locator('.carousel-dot').count(),2,
      'Two populated time slots should show two pagination controls');
    await activateTodayWindow(timePage,'Evening',1);
    const offscreenMorningIsInert = await timePage.locator('.today-slide[aria-hidden="true"]')
      .evaluate(node => node.inert);
    assert.equal(offscreenMorningIsInert,true,
      'The offscreen Morning page must be inert for keyboard and screen-reader navigation');
    await timePage.setViewportSize({width:360,height:800});
    await waitForActiveTodayWindow(timePage,1);
    const carriedRow = timePage.locator('.today-slide.active [data-habit-id]').filter({
      has:timePage.getByText('Time control QA',{exact:true})
    });
    await carriedRow.waitFor();
    await carriedRow.locator('.slot-pill').getByText('Morning',{exact:true}).waitFor();
    assert.equal(await carriedRow.locator('.habit-dot').count(),7,
      'Habit rows should show the previous seven calendar days');
    assert.ok(await carriedRow.locator('.habit-dot').first().getAttribute('aria-label'));
    assert.equal(await timePage.locator('.today-slide.active').getAttribute('data-slide-index'),'1');

    // Completing an Anytime habit in Morning keeps it checked on that page,
    // then removes it from the later Evening page.
    await activateTodayWindow(timePage,'Morning',0);
    const anytimeCompletionRow = timePage.locator('.today-slide.active [data-habit-id]').filter({
      has:timePage.getByText('Anytime completion QA',{exact:true})
    });
    await anytimeCompletionRow.getByRole('button',{name:'Mark Anytime completion QA done'})[activateTimeOption]();
    await waitForActiveTodayWindow(timePage,0);
    assert.equal(
      await timePage.locator('.today-slide.active [data-habit-id]').filter({
        has:timePage.getByText('Anytime completion QA',{exact:true})
      }).getByRole('button',{name:'Mark Anytime completion QA not done'}).getAttribute('aria-pressed'),
      'true',
      'The Anytime completion must remain checked in the slot where it was completed'
    );
    await activateTodayWindow(timePage,'Evening',1);
    assert.equal(await timePage.locator('.today-slide.active [data-habit-id]').filter({
      has:timePage.getByText('Anytime completion QA',{exact:true})
    }).count(),0,'A completed Anytime habit must not appear in later time slots');

    // Today keeps unfinished tasks ahead of completed tasks while preserving
    // manual order within each group. Toggling completion must reorder in place.
    await timePage.evaluate(() => {
      const api = window.__HT_TEST_API__;
      const nextState = api.getState();
      const baseHabit = nextState.habits.find(item => item.name === 'Time control QA');
      const today = new Date();
      const dateKey = today.getFullYear() + '-' +
        String(today.getMonth() + 1).padStart(2, '0') + '-' +
        String(today.getDate()).padStart(2, '0');
      const fixtureSpecs = [
        { name:'Pending task A', completed:false, timeOfDay:'morning' },
        { name:'Completed task B', completed:true, timeOfDay:'morning' },
        { name:'Pending task C', completed:false, timeOfDay:'morning' },
        { name:'Completed task D', completed:true, timeOfDay:'morning' },
        { name:'Pending morning carryover', completed:false, timeOfDay:'morning' },
        { name:'Completed afternoon task', completed:true, timeOfDay:'afternoon' }
      ];
      const fixtures = fixtureSpecs.map((fixture,index) => ({
        ...baseHabit,
        id:'today-order-' + index,
        name:fixture.name,
        order:index,
        timeOfDay:fixture.timeOfDay,
        type:'daily',
        startDate:dateKey,
        archived:false,
        paused:false,
        specificDays:[0,1,2,3,4,5,6]
      }));
      nextState.habits = fixtures;
      api.setState(nextState);
      api.saveMeta();
      fixtureSpecs.forEach((fixture,index) => {
        if (fixture.completed) {
          const habit = fixtures[index];
          const mask = api.loadMonth(habit.id,today.getFullYear(),today.getMonth());
          api.saveMonth(habit.id,today.getFullYear(),today.getMonth(),
            api.setBit(mask,today.getDate()-1,1));
        }
      });
    });
    await timePage.reload({ waitUntil:'networkidle' });
    await timePage.getByRole('button', { name:'View Morning habits' })[activateTimeOption]();
    await waitForActiveTodayWindow(timePage,0);
    const morningSlide = timePage.locator('.today-slide.active');
    const morningHabitOrder = () => morningSlide.locator('[data-habit-id] .habit-name').allTextContents();
    assert.deepEqual(await morningHabitOrder(),[
      'Pending task A','Pending task C','Pending morning carryover','Completed task B','Completed task D'
    ],'Unfinished Morning habits should appear before completed habits, retaining manual order within each group');

    await morningSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Pending task A',{exact:true})
    }).getByRole('button',{name:'Mark Pending task A done'}).click();
    await waitForActiveTodayWindow(timePage,0);
    assert.deepEqual(await morningHabitOrder(),[
      'Pending task C','Pending morning carryover','Pending task A','Completed task B','Completed task D'
    ],'Marking a habit done should move it below unfinished habits immediately');

    await morningSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Completed task B',{exact:true})
    }).getByRole('button',{name:'Mark Completed task B not done'}).click();
    await waitForActiveTodayWindow(timePage,0);
    assert.deepEqual(await morningHabitOrder(),[
      'Completed task B','Pending task C','Pending morning carryover','Pending task A','Completed task D'
    ],'Unmarking a completed habit should move it back above completed habits');

    // Carryover habits are part of the same visible Today list, so pending
    // carryovers must not be pushed below completed habits from this time slot.
    assert.equal(await timePage.getByRole('button', { name:'View Evening habits' }).count(),0,
      'No Evening page should be created when the current fixture has no Evening habits');
    await activateTodayWindow(timePage,'Afternoon',1);
    const afternoonSlide = timePage.locator('.today-slide.active');
    assert.deepEqual(
      await afternoonSlide.locator('[data-habit-id] .habit-name').allTextContents(),
      ['Completed task B','Pending task C','Pending morning carryover','Completed afternoon task'],
      'Pending carryovers should appear before completed habits in the Afternoon slide'
    );
    const carryoverRow = afternoonSlide.locator('[data-habit-id]').filter({
      has:timePage.getByText('Pending morning carryover',{exact:true})
    });
    await carryoverRow.locator('.slot-pill').getByText('Morning',{exact:true}).waitFor();

    assert.deepEqual(timeErrors, [], `Unexpected time-of-day browser errors: ${timeErrors.join('; ')}`);
    await timeContext.close();

    // Every Add and Edit Habit control has an accessible name, and each visible
    // label focuses its control when clicked. Checked on a narrow phone viewport
    // in the light and dark themes.
    const formContext = await browser.newContext({ viewport: { width: 320, height: 740 } });
    const formPage = await formContext.newPage();
    const formErrors = [];
    formPage.on('pageerror', error => formErrors.push(error.message));
    await formPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await formPage.goto(origin, { waitUntil: 'networkidle' });
    await formPage.getByRole('heading', { name: 'Today' }).waitFor();

    const assertButtonSelection = async (group, expectedCount, expectedName, description) => {
      const buttons = group.getByRole('button');
      const selectedNames = [];
      const count = await buttons.count();
      for (let i = 0; i < count; i++) {
        const button = buttons.nth(i);
        const ariaPressed = await button.getAttribute('aria-pressed');
        assert.ok(
          ariaPressed === 'true' || ariaPressed === 'false',
          `${description}: every choice must expose aria-pressed="true" or "false"`
        );
        const selected = ariaPressed === 'true';
        assert.equal(
          await button.evaluate(node => node.classList.contains('sel')),
          selected,
          `${description}: visual .sel state must match aria-pressed`
        );
        if (selected) {
          selectedNames.push((await button.getAttribute('aria-label')) || (await button.innerText()).trim());
        }
      }
      assert.equal(selectedNames.length, expectedCount, `${description}: unexpected number of selected choices`);
      if (expectedName !== null) {
        assert.deepEqual(selectedNames, [expectedName], `${description}: wrong selected choice`);
      }
    };

    const assertHabitFormLabels = async (flow) => {
      const modal = formPage.locator('#modal-content');
      const expectOne = async (locator, description) => {
        assert.equal(await locator.count(), 1, flow + ': ' + description);
      };

      await expectOne(modal.getByRole('textbox', { name: 'Name', exact: true }), 'expected the Name field');
      await expectOne(modal.getByRole('button', { name: 'Save', exact: true }), 'expected Save in the header');
      assert.equal(await modal.getByRole('button', { name: 'Save', exact: true }).isVisible(), true);
      assert.equal(await formPage.evaluate(() => document.activeElement.id), 'habit-form-name',
        flow + ': Name should receive initial focus');

      for (const id of ['habit-summary-schedule','habit-summary-time','habit-summary-category','habit-summary-color','habit-summary-icon']) {
        assert.equal(await modal.locator('#' + id).isVisible(), true, flow + ': summary chip ' + id + ' should be visible');
      }
      if (flow.startsWith('Add Habit')) {
        assert.equal(await modal.locator('#habit-form-start').count(), 0, 'Add Habit must not render a start-date field');
        assert.equal(await modal.locator('#habit-summary-start').count(), 0, 'Add Habit must not show a start-date chip');
        assert.equal(await modal.locator('#habit-summary-schedule').innerText(), 'Daily');
        assert.equal(await modal.locator('#habit-summary-time').innerText(), 'Anytime');
        assert.equal(await modal.locator('#habit-summary-category').innerText(), 'Personal');
      } else {
        await expectOne(modal.locator('#habit-summary-start'), 'Edit should expose a start-date chip');
        await modal.locator('#habit-summary-start').click();
        await expectOne(modal.getByRole('textbox', { name: 'Start date', exact: true }), 'Edit start date should be available when expanded');
        assert.equal(await modal.locator('#habit-form-start').isVisible(), true);
        await modal.locator('#habit-summary-start').click();
        assert.equal(await modal.locator('#habit-form-start').isVisible(), false);
      }

      const scheduleChip = modal.locator('#habit-summary-schedule');
      await scheduleChip.click();
      const schedule = modal.getByRole('combobox', { name: 'Schedule', exact: true });
      await expectOne(schedule, 'expected the expanded Schedule select');
      assert.equal(await schedule.isVisible(), true);
      const originalType = await schedule.inputValue();

      await schedule.selectOption('specific_days');
      const daysGroup = modal.getByRole('group', { name: 'Days', exact: true });
      assert.equal(await daysGroup.isVisible(), true, flow + ': Specific Days should reveal day buttons');
      for (const day of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']) {
        await expectOne(daysGroup.getByRole('button', { name: day, exact: true }), 'expected day choice ' + day);
      }
      assert.equal(await modal.getByRole('spinbutton', { name: 'Custom times per week', exact: true }).isVisible(), false);

      await schedule.selectOption('custom_week');
      const customTarget = modal.getByRole('spinbutton', { name: 'Custom times per week', exact: true });
      await expectOne(customTarget, 'expected the custom weekly target');
      assert.equal(await customTarget.isVisible(), true, flow + ': Custom should reveal its weekly target');
      assert.equal(await daysGroup.isVisible(), false, flow + ': Custom should hide Specific Days buttons');

      await schedule.selectOption(originalType);
      assert.equal(await customTarget.isVisible(), false, flow + ': other schedules should hide the weekly target');
      assert.equal(await daysGroup.isVisible(), false, flow + ': other schedules should hide day buttons');
      await scheduleChip.click();

      await modal.locator('#habit-summary-time').click();
      const timeGroup = modal.getByRole('group', { name: 'Time of day', exact: true });
      for (const name of ['Morning, Start your day','Afternoon, Midday focus','Evening, Wind down','Anytime, No fixed schedule']) {
        await expectOne(timeGroup.getByRole('button', { name, exact: true }), 'expected time-of-day choice ' + name);
      }
      assert.equal(await timeGroup.isVisible(), true);
      await modal.locator('#habit-summary-time').click();

      await modal.locator('#habit-summary-category').click();
      const categorySelect = modal.getByRole('combobox', { name: 'Category', exact: true });
      await expectOne(categorySelect, 'expected the expanded Category select');
      for (const category of ['Health','Fitness','Learning','Work','Mindfulness','Personal','Other']) {
        assert.equal(await categorySelect.locator('option[value="' + category + '"]').count(), 1);
      }
      await modal.locator('#habit-summary-category').click();

      await modal.locator('#habit-summary-icon').click();
      const iconGroup = modal.getByRole('group', { name: 'Icon', exact: true });
      await expectOne(iconGroup.getByRole('button', { name: /^Initials \(/ }), 'expected the letter-avatar choice');
      await expectOne(iconGroup.getByRole('button', { name: '📚', exact: true }), 'expected the Book quick icon');
      assert.equal(await iconGroup.getByRole('button').count(), 9, flow + ': render initials plus eight common icons, not the full emoji grid');
      await expectOne(modal.getByLabel('Or type emoji', { exact: true }), 'expected the custom icon input');
      const customIconValue = await modal.getByLabel('Or type emoji', { exact: true }).inputValue();
      await assertButtonSelection(iconGroup, customIconValue.trim() ? 0 : 1, null, flow + ': icon selection');
      await modal.locator('#habit-summary-icon').click();

      await modal.locator('#habit-summary-color').click();
      const colorGroup = modal.getByRole('group', { name: 'Color', exact: true });
      for (const name of ['Rose','Peach','Butter','Sage','Mint','Sky','Periwinkle','Lavender','Blush','Stone']) {
        await expectOne(colorGroup.getByRole('button', { name, exact: true }), 'expected colour choice ' + name);
      }
      await assertButtonSelection(colorGroup, 1, null, flow + ': colour selection');
      await modal.locator('#habit-summary-color').click();

      const accessibilitySnapshot = await modal.ariaSnapshot();
      const interactiveRoleLine = /^\s*-\s+(?:button|textbox|combobox|spinbutton|checkbox|radio|group)\b/;
      const namedInteractiveRoleLine = /^\s*-\s+(?:button|textbox|combobox|spinbutton|checkbox|radio|group)\s+"[^"]+"/;
      const unnamedInteractiveNodes = accessibilitySnapshot
        .split('\n')
        .filter(line => interactiveRoleLine.test(line) && !namedInteractiveRoleLine.test(line));
      assert.deepEqual(unnamedInteractiveNodes, [], flow + ': unnamed interactive nodes in accessibility tree:\n' + accessibilitySnapshot);
    };

    assert.equal(await formPage.locator('html').getAttribute('data-theme'), 'light');
    await formPage.getByRole('button', { name: 'Add habit' }).click();
    await assertHabitFormLabels('Add Habit');

    const addModal = formPage.locator('#modal-content');
    await addModal.locator('#habit-summary-icon').click();
    const addIconGroup = addModal.getByRole('group', { name: 'Icon', exact: true });
    await assertButtonSelection(addIconGroup, 1, 'Initials (A)', 'Add Habit default icon');

    await addIconGroup.getByRole('button', { name: '📚', exact: true }).click();
    await assertButtonSelection(addIconGroup, 1, '📚', 'Add Habit preset icon');

    // A custom emoji is not one of the presets, so no preset button is pressed.
    const addCustomIcon = addModal.getByLabel('Or type emoji', { exact: true });
    await addCustomIcon.fill('🧩');
    await assertButtonSelection(addIconGroup, 0, null, 'Add Habit custom icon');

    // Returning to a preset restores exactly one pressed icon button.
    await addIconGroup.getByRole('button', { name: '📚', exact: true }).click();
    await assertButtonSelection(addIconGroup, 1, '📚', 'Add Habit preset after custom icon');

    await addModal.locator('#habit-summary-icon').click();
    await addModal.locator('#habit-summary-color').click();
    const addColorGroup = addModal.getByRole('group', { name: 'Color', exact: true });
    await assertButtonSelection(addColorGroup, 1, null, 'Add Habit default colour');
    await addColorGroup.getByRole('button', { name: 'Sky', exact: true }).click();
    await assertButtonSelection(addColorGroup, 1, 'Sky', 'Add Habit changed colour');

    await formPage.getByLabel('Name', { exact: true }).fill('Labelled habit');
    await formPage.locator('#modal-content').getByRole('button', { name: 'Save' }).click();
    await formPage.getByRole('button').filter({ hasText: 'Labelled habit' }).waitFor();

    await formPage.getByRole('button').filter({ hasText: 'Labelled habit' }).click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit' }).click();
    await assertHabitFormLabels('Edit Habit');

    const editModal = formPage.locator('#modal-content');
    await editModal.locator('#habit-summary-icon').click();
    const editIconGroup = editModal.getByRole('group', { name: 'Icon', exact: true });
    await assertButtonSelection(editIconGroup, 1, '📚', 'Edit Habit restored preset icon');

    await editModal.getByLabel('Or type emoji', { exact: true }).fill('custom icon text');
    await assertButtonSelection(editIconGroup, 0, null, 'Edit Habit custom icon');
    await editIconGroup.getByRole('button', { name: /Initials/ }).click();
    await assertButtonSelection(editIconGroup, 1, null, 'Edit Habit initials choice');
    await editIconGroup.getByRole('button', { name: '💧', exact: true }).click();
    await assertButtonSelection(editIconGroup, 1, '💧', 'Edit Habit new preset icon');
    await editModal.locator('#habit-summary-icon').click();
    await editModal.locator('#habit-summary-color').click();
    const editColorGroup = editModal.getByRole('group', { name: 'Color', exact: true });
    await assertButtonSelection(editColorGroup, 1, 'Sky', 'Edit Habit restored colour');
    await editColorGroup.getByRole('button', { name: 'Rose', exact: true }).click();
    await assertButtonSelection(editColorGroup, 1, 'Rose', 'Edit Habit changed colour');

    await formPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    await formPage.emulateMedia({ colorScheme: 'dark' });
    await formPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await formPage.locator('html').getAttribute('data-theme'), 'dark');
    await formPage.getByRole('button', { name: 'Add habit' }).click();
    await assertHabitFormLabels('Add Habit (dark theme)');
    await formPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    // Edit uses the same form builder, so verify it remains accessible in dark mode too.
    await formPage.getByRole('button').filter({ hasText: 'Labelled habit' }).click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit' }).click();
    await assertHabitFormLabels('Edit Habit (dark theme)');
    await formPage.locator('#modal-content').getByRole('button', { name: 'Cancel' }).click();

    // Specific Days: create a habit with a small weekday set, then edit the
    // selection and verify the saved days survive a full page reload.
    const savedHabit = async name => formPage.evaluate(habitName => {
      const meta = JSON.parse(localStorage.getItem('ht:meta:v1') || '{}');
      return (meta.habits || []).find(habit => habit.name === habitName) || null;
    }, name);
    const habitRow = name => formPage.locator('.today-slide.active [data-habit-id]').filter({
      has: formPage.getByText(name, { exact: true })
    });
    const allDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const specificDays = ['Monday', 'Wednesday', 'Friday'];

    await formPage.getByRole('button', { name: 'Add habit' }).click();
    let scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.getByRole('textbox', { name: 'Name', exact: true }).fill('Specific days QA');
    await scheduleModal.locator('#habit-summary-schedule').click();
    await scheduleModal.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('specific_days');
    let daysGroup = scheduleModal.getByRole('group', { name: 'Days', exact: true });
    // New habits default to weekdays; clear that preset before selecting the
    // exact set this test intends to persist.
    for (const day of allDays) {
      const option = daysGroup.getByRole('button', { name: day, exact: true });
      if (await option.getAttribute('aria-pressed') === 'true') await option.click();
    }
    for (const day of specificDays) {
      await daysGroup.getByRole('button', { name: day, exact: true }).click();
    }
    for (const day of allDays) {
      assert.equal(
        await daysGroup.getByRole('button', { name: day, exact: true }).getAttribute('aria-pressed'),
        String(specificDays.includes(day)),
        `Add Habit should expose the expected Specific Days state for ${day}`
      );
    }
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    let specificSaved = await savedHabit('Specific days QA');
    assert.ok(specificSaved, 'Specific Days habit should be saved from the Add Habit UI');
    assert.equal(specificSaved.type, 'specific_days');
    assert.deepEqual([...specificSaved.specificDays].sort((a, b) => a - b), [1, 3, 5]);

    // A specific-days habit may not be scheduled today. Open it from the
    // searchable all-habits list instead of assuming it is in the active Today panel.
    await formPage.locator('#tabs [data-view="stats"]').click();
    await formPage.getByRole('tab',{name:'Habits'}).click();
    await formPage.getByRole('searchbox',{name:'Search habits by name or category'}).fill('Specific days QA');
    await formPage.locator('[data-stats-habit]').filter({hasText:'Specific days QA'}).click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit', exact: true }).click();
    scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.locator('#habit-summary-schedule').click();
    daysGroup = scheduleModal.getByRole('group', { name: 'Days', exact: true });
    for (const day of allDays) {
      assert.equal(
        await daysGroup.getByRole('button', { name: day, exact: true }).getAttribute('aria-pressed'),
        String(specificDays.includes(day)),
        `Edit Habit should restore the saved Specific Days selection for ${day}`
      );
    }
    await daysGroup.getByRole('button', { name: 'Wednesday', exact: true }).click();
    await daysGroup.getByRole('button', { name: 'Friday', exact: true }).click();
    await daysGroup.getByRole('button', { name: 'Thursday', exact: true }).click();
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    specificSaved = await savedHabit('Specific days QA');
    assert.deepEqual([...specificSaved.specificDays].sort((a, b) => a - b), [1, 4],
      'Edit Habit should persist the changed Monday/Thursday schedule');
    await formPage.reload({ waitUntil: 'networkidle' });
    specificSaved = await savedHabit('Specific days QA');
    assert.deepEqual([...specificSaved.specificDays].sort((a, b) => a - b), [1, 4],
      'Edited Specific Days selection should survive reload');

    // Custom (N/week): exercise the numeric target through Add and Edit,
    // checking the stored value after both saves and after reloading.
    await formPage.getByRole('button', { name: 'Add habit' }).click();
    scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.getByRole('textbox', { name: 'Name', exact: true }).fill('Custom weekly QA');
    await scheduleModal.locator('#habit-summary-schedule').click();
    await scheduleModal.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('custom_week');
    const customTarget = scheduleModal.getByRole('spinbutton', { name: 'Custom times per week', exact: true });
    await customTarget.fill('3');
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    let customSaved = await savedHabit('Custom weekly QA');
    assert.ok(customSaved, 'Custom weekly habit should be saved from the Add Habit UI');
    assert.equal(customSaved.type, 'custom_week');
    assert.equal(customSaved.customTarget, 3);

    await habitRow('Custom weekly QA').locator('button.habit-open').click();
    await formPage.locator('#modal-content').getByRole('button', { name: 'Edit', exact: true }).click();
    scheduleModal = formPage.locator('#modal-content');
    await scheduleModal.locator('#habit-summary-schedule').click();
    const editCustomTarget = scheduleModal.getByRole('spinbutton', { name: 'Custom times per week', exact: true });
    assert.equal(await editCustomTarget.inputValue(), '3', 'Edit Habit should restore the custom weekly target');
    await editCustomTarget.fill('2');
    await scheduleModal.getByRole('button', { name: 'Save', exact: true }).click();

    customSaved = await savedHabit('Custom weekly QA');
    assert.equal(customSaved.customTarget, 2, 'Edit Habit should persist the changed custom weekly target');
    await formPage.reload({ waitUntil: 'networkidle' });
    customSaved = await savedHabit('Custom weekly QA');
    assert.equal(customSaved.customTarget, 2, 'Edited custom weekly target should survive reload');

    // Measurable habits expose their configuration in Add/Edit and accumulate daily progress.
    await formPage.getByRole('button', { name:'Add habit' }).click();
    let trackingModal = formPage.locator('#modal-content');
    await trackingModal.getByRole('textbox',{name:'Name',exact:true}).fill('Water');
    await trackingModal.locator('#habit-summary-tracking').click();
    assert.equal(await trackingModal.locator('#habit-form-tracking-target').isVisible(),false,
      'Binary habits should not show an unused target field');
    assert.equal(await trackingModal.locator('#habit-form-tracking-unit').isVisible(),false,
      'Binary habits should not show an unused unit field');
    await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).selectOption('quantitative');
    await trackingModal.getByRole('spinbutton',{name:'Daily target',exact:true}).fill('2000');
    await trackingModal.getByRole('textbox',{name:'Unit',exact:true}).fill('ml');
    await trackingModal.getByRole('button',{name:'Save',exact:true}).click();

    let waterSaved = await savedHabit('Water');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    assert.equal(waterSaved.trackingType,'quantitative');
    assert.equal(waterSaved.targetValue,2000);
    assert.equal(waterSaved.unit,'ml');
    let waterRow = habitRow('Water');
    await waterRow.getByRole('button',{name:'Log Water progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('500');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    let waterRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },waterSaved.id);
    assert.equal(waterRecord.status,'partial');
    assert.equal(waterRecord.value,500);
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    await habitRow('Water').getByRole('button',{name:'Log Water progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('1500');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    waterRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },waterSaved.id);
    assert.equal(waterRecord.status,'completed');
    assert.equal(waterRecord.value,2000);
    await formPage.reload({waitUntil:'networkidle'});
    waterSaved = await savedHabit('Water');
    assert.equal(waterSaved.targetValue,2000,'Quantitative targets must survive reload');

    // Edit restores the selected tracking mode and target without rewriting activity history.
    await habitRow('Water').locator('button.habit-open').click();
    await formPage.locator('#modal-content').getByRole('button',{name:'Log progress',exact:true}).waitFor();
    await formPage.locator('#modal-content').getByRole('button',{name:'Edit',exact:true}).click();
    trackingModal = formPage.locator('#modal-content');
    await trackingModal.locator('#habit-summary-tracking').click();
    assert.equal(await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).inputValue(),'quantitative');
    assert.equal(await trackingModal.getByRole('spinbutton',{name:'Daily target',exact:true}).inputValue(),'2000');
    assert.equal(await trackingModal.getByRole('textbox',{name:'Unit',exact:true}).inputValue(),'ml');
    assert.equal(await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).isDisabled(),true,
      'A habit with recorded progress must keep its measurement type stable');
    assert.equal(await trackingModal.getByRole('textbox',{name:'Unit',exact:true}).isDisabled(),true,
      'A habit with recorded progress must keep its measurement unit stable');
    await trackingModal.getByRole('spinbutton',{name:'Daily target',exact:true}).fill('2500');
    await trackingModal.getByRole('button',{name:'Save',exact:true}).click();
    waterSaved = await savedHabit('Water');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    assert.equal(waterSaved.targetValue,2500,'Editing a measurable habit should persist its new target');
    waterRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },waterSaved.id);
    assert.equal(waterRecord.value,2000,'Changing a target must preserve the recorded daily amount');
    const targetEditState = await formPage.evaluate(habitId => {
      const habit = window.__HT_TEST_API__.getState().habits.find(item => item.id === habitId);
      return window.__HT_TEST_API__.getTrackingProgress(habit,new Date());
    },waterSaved.id);
    assert.equal(targetEditState.current,2000);
    assert.equal(targetEditState.complete,false,
      'Raising a target must recompute progress without rewriting its historical measurement');
    assert.equal(targetEditState.ratio,0.8);
    const targetEditCompletions = await formPage.evaluate(habitId => {
      const api = window.__HT_TEST_API__;
      const habit = api.getState().habits.find(item => item.id === habitId);
      const today = new Date();
      const year = api.computeYearActivity([habit],today.getFullYear(),today);
      const yearDay = year.days.find(item => api.formatLocalDate(item.date) === api.formatLocalDate(today));
      return {
        daily:api.countDoneInRange(habit,today,today),
        monthly:api.completedInMonth(habit,today.getFullYear(),today.getMonth()),
        yearly:yearDay.done,
        yearlyTotal:year.totalDone,
        streak:api.computeStreaks(habit,today).current
      };
    },waterSaved.id);
    assert.equal(targetEditCompletions.daily,0,
      'Daily completion counts must respect the edited target');
    assert.equal(targetEditCompletions.monthly,0,
      'Monthly completion counts must respect the edited target');
    assert.equal(targetEditCompletions.yearly,0,
      'Year heatmap must respect the edited target');
    assert.equal(targetEditCompletions.yearlyTotal,0,
      'Yearly totals must respect the edited target');
    assert.equal(targetEditCompletions.streak,0,
      'Streak calculations must respect the edited target');

    await formPage.getByRole('button',{name:'Add habit'}).click();
    trackingModal = formPage.locator('#modal-content');
    await trackingModal.getByRole('textbox',{name:'Name',exact:true}).fill('Meditation');
    await trackingModal.locator('#habit-summary-tracking').click();
    await trackingModal.getByRole('combobox',{name:'Tracking type',exact:true}).selectOption('timer');
    await trackingModal.locator('#habit-form-tracking-target').fill('20');
    await trackingModal.getByRole('button',{name:'Save',exact:true}).click();
    const timerSaved = await savedHabit('Meditation');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    assert.equal(timerSaved.trackingType,'timer');
    assert.equal(timerSaved.targetValue,1200,'Timer targets are persisted as seconds');
    assert.equal(timerSaved.unit,'seconds');

    await habitRow('Meditation').getByRole('button',{name:'Log Meditation progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('7.5');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    let timerRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },timerSaved.id);
    assert.equal(timerRecord.status,'partial');
    assert.equal(timerRecord.durationSeconds,450,'Duration input is converted from minutes to seconds');
    await formPage.evaluate(() => document.getElementById('toast-stack')?.remove());
    await habitRow('Meditation').getByRole('button',{name:'Log Meditation progress'}).click();
    await formPage.locator('#habit-progress-amount').fill('12.5');
    await formPage.getByRole('button',{name:'Add progress',exact:true}).click();
    timerRecord = await formPage.evaluate(habitId => {
      const date = new Date();
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
      return window.HabitActivityStore.createActivityStore(localStorage).get(habitId,key);
    },timerSaved.id);
    assert.equal(timerRecord.status,'completed');
    assert.equal(timerRecord.durationSeconds,1200);

    // GDPR access/portability: the JSON snapshot must include app preferences and quick-log favourites.
    const portability = await formPage.evaluate(async habitId=>{
      const api=window.__HT_TEST_API__;
      const storage=window.HabitStorage;
      const stats={
        categoriesCollapsed:false,weeklyCollapsed:true,monthlyCollapsed:false,
        yearlyCollapsed:true,sort:'name'
      };
      const favoriteKey=habitId+'::quantity-ml';
      storage.setItem('ht:stats_preferences:v1',JSON.stringify(stats));
      storage.setItem('ht:quick_log_favorites:v1',JSON.stringify({
        [favoriteKey]:[250,500,750,1000,1250,-10,'invalid'],
        'untrusted-habit::quantity-ml':[999]
      }));
      await storage.flush();
      api.loadStatsPreferences();
      const snapshot=api.collectExportSnapshot();
      const clean=api.sanitizeImport(snapshot);
      // Applying an imported snapshot must replace stale local preferences.
      storage.setItem('ht:stats_preferences:v1',JSON.stringify({sort:'attention'}));
      storage.setItem('ht:quick_log_favorites:v1',JSON.stringify({}));
      window.localStorage.setItem('ht:n:'+habitId+':2026-11-30','legacy-local-storage-note');
      window.localStorage.setItem('other-app:keep','unrelated-origin-data');
      const safetySnapshot='pre-import-safety-snapshot';
      storage.setItem('ht:autobackup_1',safetySnapshot);
      await storage.flush();
      await api.applyImport(clean);
      api.loadStatsPreferences();
      const safetyBackupPreserved=storage.getItem('ht:autobackup_1')===safetySnapshot;
      const automaticBackupSaved=await api.autoBackup();
      const automaticSnapshot=JSON.parse(storage.getItem('ht:autobackup_1'));
      return {
        exportedStats:snapshot.preferences.stats,
        exportedFavorites:snapshot.preferences.quickLogFavorites,
        restoredStats:JSON.parse(storage.getItem('ht:stats_preferences:v1')),
        restoredFavorites:JSON.parse(storage.getItem('ht:quick_log_favorites:v1')),
        cleanFavorites:clean.preferences.quickLogFavorites,
        safetyBackupPreserved,
        legacyCopyRemoved:window.localStorage.getItem('ht:n:'+habitId+':2026-11-30')===null,
        unrelatedOriginDataPreserved:window.localStorage.getItem('other-app:keep')==='unrelated-origin-data',
        automaticBackupSaved,
        automaticSnapshotPreferences:automaticSnapshot.preferences
      };
    },waterSaved.id);
    assert.equal(portability.exportedStats.monthlyCollapsed,false,
      'JSON export must include Trends disclosure preferences');
    assert.equal(portability.exportedStats.sort,'name');
    assert.deepEqual(portability.exportedFavorites[waterSaved.id+'::quantity-ml'],[250,500,750,1000],
      'JSON export must keep only the first four valid quick-log favourites for a known measured habit');
    assert.deepEqual(portability.restoredStats,portability.exportedStats,
      'Import must restore user preferences rather than leave stale preferences behind');
    assert.deepEqual(portability.restoredFavorites,portability.exportedFavorites,
      'Import must restore saved quick-log favourites');
    assert.deepEqual(portability.cleanFavorites,portability.exportedFavorites,
      'The import sanitizer must discard invalid favourites and unknown habit scopes');
    assert.equal(portability.safetyBackupPreserved,true,
      'Applying an import must preserve the safety snapshot created immediately before replacement');
    assert.equal(portability.legacyCopyRemoved,true,
      'Import must remove stale app-namespaced localStorage copies when IndexedDB is active');
    assert.equal(portability.unrelatedOriginDataPreserved,true,
      'Import cleanup must not modify storage owned by another same-origin application');
    assert.equal(portability.automaticBackupSaved,true,
      'Automatic backup should save after imported records are durable');
    assert.deepEqual(portability.automaticSnapshotPreferences.quickLogFavorites,portability.exportedFavorites,
      'Automatic snapshots must retain quick-log favourites and disclosure preferences');

    // A single-habit erasure removes all namespaced history and updates both automatic restore points.
    const deletion = await formPage.evaluate(async habitId=>{
      const api=window.__HT_TEST_API__;
      const storage=window.HabitStorage;
      const today=api.formatLocalDate(new Date());
      const month=today.slice(0,7);
      storage.setItem('ht:n:'+habitId+':'+today,'single-habit-private-note');
      storage.setItem('ht:g:'+habitId+':'+month,'single-habit-private-goal-event');
      storage.setItem('ht:d:'+habitId+':'+month,'f');
      window.localStorage.setItem('ht:n:'+habitId+':'+today,'legacy-single-habit-note');
      window.localStorage.setItem('other-app:keep','unrelated-origin-data');
      storage.setItem('ht:autobackup_1',JSON.stringify({meta:{habits:[{id:habitId,name:'Water'}]}}));
      storage.setItem('ht:autobackup_2',JSON.stringify({meta:{habits:[{id:habitId,name:'Water'}]}}));
      storage.setItem('ht:backup_failed','1');
      await storage.flush();
      const deleteResult=await api.deleteHabitAndHistory(habitId);
      const keys=storage.keys();
      const latestRaw=storage.getItem('ht:autobackup_1');
      const latest=latestRaw ? JSON.parse(latestRaw) : null;
      return {
        ...deleteResult,
        stillInState:api.getState().habits.some(habit=>habit.id===habitId),
        recordKeys:keys.filter(key=>
          key.startsWith('ht:d:'+habitId+':') || key.startsWith('ht:n:'+habitId+':') ||
          key.startsWith('ht:a:'+habitId+':') || key.startsWith('ht:g:'+habitId+':')
        ),
        favorites:JSON.parse(storage.getItem('ht:quick_log_favorites:v1') || '{}'),
        previous:storage.getItem('ht:autobackup_2'),
        failedMarker:storage.getItem('ht:backup_failed'),
        legacyRecord:window.localStorage.getItem('ht:n:'+habitId+':'+today),
        unrelatedOriginData:window.localStorage.getItem('other-app:keep'),
        snapshotContainsDeletedHabit:JSON.stringify(latest).includes(habitId) ||
          JSON.stringify(latest).includes('Water')
      };
    },waterSaved.id);
    assert.equal(deletion.deleted,true,'A habit should be deletable after all its local records have been prepared for erasure');
    assert.equal(deletion.backupSaved,true,'A fresh local restore point should contain only the remaining habits when storage permits');
    assert.equal(deletion.stillInState,false,'Deleted habit must no longer exist in the app metadata');
    assert.deepEqual(deletion.recordKeys,[],'Deletion must remove completion, note, activity and goal-event records');
    assert.equal(Object.keys(deletion.favorites).some(key=>key.startsWith(waterSaved.id+'::')),false,
      'Deletion must remove the habit’s quick-log favourites');
    assert.equal(deletion.previous,null,'An older automatic snapshot must not retain deleted habit data');
    assert.equal(deletion.failedMarker,null);
    assert.equal(deletion.legacyRecord,null,'Single-habit deletion must remove its legacy localStorage history copy');
    assert.equal(deletion.unrelatedOriginData,'unrelated-origin-data',
      'Single-habit deletion must not clear unrelated same-origin app storage');
    assert.equal(deletion.snapshotContainsDeletedHabit,false,
      'The refreshed latest automatic snapshot must not contain the deleted habit');

    // Full data erasure is user-confirmed, namespaced, and does not clear unrelated origin storage.
    await formPage.locator('#tabs [data-view="settings"]').click();
    const eraseAction=formPage.getByRole('button',{name:/Erase all data on this device/});
    await eraseAction.click();
    let eraseDialog=formPage.getByRole('dialog',{name:'Erase all data?'});
    await eraseDialog.getByRole('button',{name:'Keep my data',exact:true}).click();
    assert.ok(await formPage.evaluate(()=>window.__HT_TEST_API__.getState().habits.length)>0,
      'Cancelling full erasure must leave user data unchanged');
    await eraseAction.click();
    eraseDialog=formPage.getByRole('dialog',{name:'Erase all data?'});
    await formPage.evaluate(()=>{
      window.localStorage.setItem('ht:legacy:full-erasure','private old copy');
      window.localStorage.setItem('other-app:keep','unrelated-origin-data');
    });
    await eraseDialog.getByRole('button',{name:'Erase all data',exact:true}).click();
    await formPage.waitForFunction(()=>window.__HT_TEST_API__.getState().habits.length===0);
    const erasedState=await formPage.evaluate(()=>({
      habits:window.__HT_TEST_API__.getState().habits.length,
      appKeys:window.HabitStorage.keys().filter(key=>key.startsWith('ht:')),
      legacyAppKeys:Array.from({length:window.localStorage.length},(_,index)=>window.localStorage.key(index)).filter(key=>key && key.startsWith('ht:')),
      unrelatedOriginData:window.localStorage.getItem('other-app:keep'),
      themeBootstrap:window.localStorage.getItem('ht:theme:v1')
    }));
    assert.equal(erasedState.habits,0);
    assert.deepEqual(erasedState.appKeys,[],'Full erasure must remove all app-namespaced browser records and restore points');
    assert.deepEqual(erasedState.legacyAppKeys,[],'Full erasure must remove all legacy localStorage app-namespaced records');
    assert.equal(erasedState.unrelatedOriginData,'unrelated-origin-data',
      'Full erasure must preserve storage owned by another same-origin application');
    assert.equal(erasedState.themeBootstrap,null,'Full erasure must clear the legacy theme bootstrap copy');

    assert.deepEqual(formErrors, [], `Unexpected habit form browser errors: ${formErrors.join('; ')}`);
    await formContext.close();

    const iosContext = await browser.newContext({
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    });
    const iosPage = await iosContext.newPage();
    await iosPage.addInitScript(() => { window.__HT_TEST__ = true; });
    await iosPage.goto(origin,{waitUntil:'networkidle'});
    await iosPage.getByRole('button',{name:'Show iPhone install steps'}).waitFor();
    assert.match(await iosPage.locator('[data-first-run="true"]').innerText(),
      /Share, then Add to Home Screen/,
      'iPhone first-run guidance must explain the Safari Share-to-install path');
    await iosPage.getByRole('button',{name:'Show iPhone install steps'}).click();
    await iosPage.getByText('Tap the Share button in Safari').waitFor();
    await iosPage.getByText('Scroll and tap "Add to Home Screen"').waitFor();
    await iosContext.close();

    const sampleContext = await browser.newContext();
    const samplePage = await sampleContext.newPage();
    await samplePage.addInitScript(() => { window.__HT_TEST__ = true; });
    await samplePage.goto(origin,{waitUntil:'networkidle'});
    await samplePage.getByRole('button',{name:'Try with sample data'}).click();
    await samplePage.waitForFunction(()=>window.__HT_TEST_API__.getState().habits.length===3);
    const sampleState = await samplePage.evaluate(()=>{
      const api=window.__HT_TEST_API__;
      const habits=api.getState().habits;
      const today=new Date();
      let completionDays=0;
      for(const habit of habits){
        for(let offset=0;offset<21;offset++){
          const date=new Date(today);
          date.setDate(today.getDate()-offset);
          const mask=api.loadMonth(habit.id,date.getFullYear(),date.getMonth());
          if(api.getBit(mask,date.getDate())) completionDays++;
        }
      }
      return {
        habitCount:habits.length,
        names:habits.map(habit=>habit.name),
        completionDays,
        noteKeys:window.HabitStorage.keys().filter(key=>key.startsWith('ht:n:')).length,
        onboardingComplete:window.HabitStorage.getItem('ht:onboarding:completed:v1')
      };
    });
    assert.equal(sampleState.habitCount,3,'Sample data should create three editable habits');
    assert.ok(sampleState.completionDays>=10,'Sample data should include meaningful completion history for Stats');
    assert.ok(sampleState.noteKeys>=1,'Sample data should include one example daily note');
    assert.equal(sampleState.onboardingComplete,'sample');
    await sampleContext.close();

    console.log(`Browser smoke tests passed (${browserName}): first launch, habit creation + persistence, Stats, Settings, built-in self-test, time-of-day selection, Specific Days and Custom (N/week) Add/Edit persistence, and accessible Add/Edit Habit controls.`);
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    fs.rmSync(siteDir,{recursive:true,force:true});
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
