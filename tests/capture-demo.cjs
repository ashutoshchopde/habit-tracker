'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { chromium, devices } = require('playwright');

async function reservePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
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

async function readTodaySampleHabitNames(page){
  const result=await page.evaluate(()=>{
    const api=window.__HT_TEST_API__;
    if(!api||typeof api.getState!=='function'||
        typeof api.isScheduledOn!=='function'||
        typeof api.isCompletedOnDate!=='function'||
        typeof api.formatLocalDate!=='function'){
      throw new Error('Demo capture requires the test-only app state, date and scheduling APIs');
    }
    const today=new Date();
    const habits=api.getState().habits;
    return {
      dateKey:api.formatLocalDate(today),
      names:Array.isArray(habits)
        ?habits.filter(habit=>api.isScheduledOn(habit,today))
          .map(habit=>habit&&typeof habit.name==='string'?habit.name.trim():'')
          .filter(Boolean)
        :[],
      completedTodayNames:Array.isArray(habits)
        ?habits.filter(habit=>api.isScheduledOn(habit,today)&&api.isCompletedOnDate(habit,today))
          .map(habit=>habit&&typeof habit.name==='string'?habit.name.trim():'')
          .filter(Boolean)
        :[]
    };
  });
  assert.ok(result.names.length>0,'Sample data must include a habit scheduled for the current local day');
  assert.deepEqual(result.completedTodayNames,[],
    'Demo sample data must leave today pending so scheduled habits remain visible across all carousel windows');
  return result;
}

async function main() {
  const port = await reservePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: process.cwd(),
    stdio: 'ignore'
  });
  let browser;
  let desktopContext;
  let iphoneContext;

  try {
    await waitForServer(origin, server);
    browser = await chromium.launch({ headless: true });
    desktopContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      locale: 'en-US',
      timezoneId: 'Asia/Kolkata',
      colorScheme: 'light',
      reducedMotion: 'reduce'
    });
    const page = await desktopContext.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.addInitScript(() => { window.__HT_TEST__ = true; });

    await page.goto(origin, { waitUntil: 'networkidle' });
    await page.evaluate(() => window.HabitAppReady);
    // A fresh browser profile starts with onboarding. Complete the explicit
    // empty-tracker choice before capturing the Today view.
    await page.getByRole('heading', { name: 'Welcome' }).waitFor();
    await page.getByRole('button', { name: 'Start with an empty tracker' }).click();
    await page.getByRole('heading', { name: 'Today' }).waitFor();

    // Build reproducible, non-personal demo content using the actual app UI.
    await page.locator('#tabs [data-view="settings"]').click();
    await page.locator('#view .grouped-row').filter({ hasText: 'Load sample data' }).click();
    // Wait until the success toast has fully disappeared from the capture.
    await page.locator('.toast').waitFor({ state: 'detached' });
    // The demo dataset is synthetic. Mark it as recently backed up to keep the
    // first-run reminder out of product screenshots without changing app code.
    await page.evaluate(() => {
      const key = 'ht:meta:v1';
      const meta = JSON.parse(localStorage.getItem(key) || '{}');
      meta.lastBackupAt = Date.now();
      localStorage.setItem(key, JSON.stringify(meta));
    });
    await page.reload({ waitUntil: 'networkidle' });

    const outputDir = path.join(process.cwd(), 'docs', 'screenshots');
    fs.mkdirSync(outputDir, { recursive: true });

    // Sample data is added from Settings and rendered in the swipeable Today
    // time windows. Keep the current window for the product screenshot.
    await page.locator('#tabs [data-view="today"]').click();
    const moreToday = page.locator('#view .expander').filter({ hasText: 'more today' });
    if (await moreToday.count()) await moreToday.click();
    // Sample-data generation leaves today's occurrences pending. Confirm every
    // habit scheduled for the current local day is present in the carousel DOM.
    // Future/non-scheduled habits are not shown on Today.
    const desktopSample=await readTodaySampleHabitNames(page);
    for (const name of desktopSample.names){
      await page.locator('#view .today-slide .habit-name').filter({hasText:name}).first().waitFor({state:'attached'});
    }
    await page.screenshot({
      path: path.join(outputDir, 'today-desktop.png'),
      fullPage: true,
      animations: 'disabled'
    });

    // Stats and Settings showcase the app's real UI, not generated mockups.
    await page.locator('#tabs [data-view="stats"]').click();
    await page.getByRole('heading', { name: 'Stats' }).waitFor();
    await page.screenshot({
      path: path.join(outputDir, 'stats-desktop.png'),
      fullPage: true,
      animations: 'disabled'
    });

    await page.locator('#tabs [data-view="settings"]').click();
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    await page.screenshot({
      path: path.join(outputDir, 'settings-desktop.png'),
      fullPage: true,
      animations: 'disabled'
    });

    // Capture a phone-width layout separately from the desktop screenshots.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#tabs [data-view="today"]').click();
    await page.getByRole('heading', { name: 'Today' }).waitFor();
    const mobileMoreToday = page.locator('#view .expander').filter({ hasText: 'more today' });
    if (await mobileMoreToday.count()) await mobileMoreToday.click();
    await page.screenshot({
      path: path.join(outputDir, 'today-mobile.png'),
      fullPage: true,
      animations: 'disabled'
    });

    // Capture a true mobile-layout PWA presentation using Playwright's iPhone
    // device profile. Chromium cannot reproduce iOS Safari/WebKit exactly, so
    // standalone mode is explicitly simulated and the filenames are labelled
    // as an iPhone PWA preview rather than a physical-device capture.
    iphoneContext = await browser.newContext({
      ...devices['iPhone 15 Pro'],
      // Override the descriptor's browser-content height so each capture
      // uses the full iPhone 15 Pro screen area, not its shortened browser
      // viewport. The device scale factor remains 3 for crisp PNG captures.
      viewport: { width: 393, height: 852 },
      screen: { width: 393, height: 852 },
      deviceScaleFactor: 3,
      locale: 'en-US',
      timezoneId: 'Asia/Kolkata',
      colorScheme: 'light',
      reducedMotion: 'reduce'
    });
    await iphoneContext.addInitScript(() => {
      const nativeMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const media = nativeMatchMedia(query);
        if (query !== '(display-mode: standalone)') return media;
        return new Proxy(media, {
          get(target, property) {
            if (property === 'matches') return true;
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
          }
        });
      };
      Object.defineProperty(navigator, 'standalone', {
        configurable: true,
        get: () => true
      });
    });

    const iphonePage = await iphoneContext.newPage();
    assert.deepEqual(
      iphonePage.viewportSize(),
      { width: 393, height: 852 },
      'iPhone PWA screenshots must use the full 393 × 852 CSS-pixel viewport'
    );
    const iphonePageErrors = [];
    iphonePage.on('pageerror', error => iphonePageErrors.push(error.message));
    await iphonePage.addInitScript(() => { window.__HT_TEST__ = true; });
    await iphonePage.goto(origin, { waitUntil: 'networkidle' });
    await iphonePage.evaluate(() => window.HabitAppReady);
    // The iPhone context is also a fresh profile and must complete onboarding.
    await iphonePage.getByRole('heading', { name: 'Welcome' }).waitFor();
    await iphonePage.getByRole('button', { name: 'Start with an empty tracker' }).click();
    await iphonePage.getByRole('heading', { name: 'Today' }).waitFor();
    await iphonePage.locator('#tabs [data-view="settings"]').click();
    await iphonePage.locator('#view .grouped-row').filter({ hasText: 'Load sample data' }).click();
    await iphonePage.locator('.toast').waitFor({ state: 'detached' });
    await iphonePage.evaluate(() => {
      const key = 'ht:meta:v1';
      const meta = JSON.parse(localStorage.getItem(key) || '{}');
      meta.lastBackupAt = Date.now();
      localStorage.setItem(key, JSON.stringify(meta));
    });
    await iphonePage.reload({ waitUntil: 'networkidle' });

    const pwaMode = await iphonePage.evaluate(() => ({
      standalone: window.matchMedia('(display-mode: standalone)').matches,
      iosStandalone: navigator.standalone === true,
      coarsePointer: window.matchMedia('(pointer: coarse)').matches
    }));
    assert.deepEqual(
      pwaMode,
      { standalone: true, iosStandalone: true, coarsePointer: true },
      `iPhone PWA emulation was not enabled: ${JSON.stringify(pwaMode)}`
    );

    // Capture the three primary views in standalone iPhone dimensions.
    await iphonePage.locator('#tabs [data-view="today"]').click();
    const iphoneMoreToday = iphonePage.locator('#view .expander').filter({ hasText: 'more today' });
    if (await iphoneMoreToday.count()) await iphoneMoreToday.click();
    const iphoneSample=await readTodaySampleHabitNames(iphonePage);
    assert.equal(iphoneSample.dateKey,desktopSample.dateKey,
      'Desktop and iPhone captures must use the same local calendar day');
    assert.deepEqual(iphoneSample.names,desktopSample.names,
      'Desktop and iPhone captures must use the same scheduled sample-data set');
    for (const name of iphoneSample.names){
      await iphonePage.locator('#view .today-slide .habit-name').filter({hasText:name}).first().waitFor({state:'attached'});
    }
    await iphonePage.screenshot({
      path: path.join(outputDir, 'today-iphone-pwa.png'),
      fullPage: false,
      animations: 'disabled'
    });

    await iphonePage.locator('#tabs [data-view="stats"]').click();
    await iphonePage.getByRole('heading', { name: 'Stats' }).waitFor();
    await iphonePage.screenshot({
      path: path.join(outputDir, 'stats-iphone-pwa.png'),
      fullPage: false,
      animations: 'disabled'
    });

    await iphonePage.locator('#tabs [data-view="settings"]').click();
    await iphonePage.getByRole('heading', { name: 'Settings' }).waitFor();
    const installedRow = iphonePage.locator('#view .settings-disclosure-row')
      .filter({hasText:'Installed'});
    await installedRow.waitFor();
    await installedRow.getByText('Running from home screen',{exact:true}).waitFor();
    await iphonePage.screenshot({
      path: path.join(outputDir, 'settings-iphone-pwa.png'),
      fullPage: false,
      animations: 'disabled'
    });

    assert.deepEqual(pageErrors, [], `Unexpected browser errors while capturing desktop/mobile screenshots: ${pageErrors.join('; ')}`);
    assert.deepEqual(iphonePageErrors, [], `Unexpected browser errors in iPhone PWA emulation: ${iphonePageErrors.join('; ')}`);
    console.log(`Captured product screenshots in ${outputDir}`);
  } finally {
    if (iphoneContext) await iphoneContext.close();
    if (desktopContext) await desktopContext.close();
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
