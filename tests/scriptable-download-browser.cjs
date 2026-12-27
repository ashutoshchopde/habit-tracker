'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { test } = require('node:test');
const { buildPwa } = require('../scripts/build-pwa.cjs');
const { chromium, firefox, webkit } = require('playwright');

const BROWSERS = Object.freeze({ chromium, firefox, webkit });
const browserName = process.env.PLAYWRIGHT_BROWSER || 'webkit';
if (!Object.prototype.hasOwnProperty.call(BROWSERS, browserName)) {
  throw new Error('Unsupported PLAYWRIGHT_BROWSER: ' + browserName);
}

const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, '_site');

async function reservePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error('The local PWA server exited before becoming ready');
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch (_) {
      // The server may still be starting.
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('Timed out waiting for the local PWA server');
}

async function waitForAppReady(page) {
  await page.waitForFunction(() =>
    window.HabitAppReady && typeof window.HabitAppReady.then === 'function'
  );
  await page.evaluate(() => window.HabitAppReady);
}

async function completeFirstRun(page) {
  const welcome = page.locator('[data-first-run="true"]');
  if (await welcome.count()) {
    await page.getByRole('button', { name: 'Start with an empty tracker' }).click();
  }
  await page.getByRole('heading', { name: 'Today' }).waitFor();
}

test('same-origin Scriptable setup downloads as a JavaScript file in ' + browserName, async t => {
  buildPwa({ rootDir: ROOT, outputDir: SITE_DIR });
  const port = await reservePort();
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: SITE_DIR,
    stdio: 'ignore'
  });
  const browserRef = { current: null };

  t.after(async () => {
    if (browserRef.current) await browserRef.current.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise(resolve => {
        server.once('exit', resolve);
        setTimeout(resolve, 1500).unref();
      });
    }
  });

  await waitForServer(origin, server);
  browserRef.current = await BROWSERS[browserName].launch({ headless: true });
  const page = await browserRef.current.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(15000);

  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await completeFirstRun(page);

  await page.locator('#tabs [data-view="settings"]').click();
  await page.getByRole('heading', { name: 'Settings' }).waitFor();

  const setupAction = page.locator('#setting-download-scriptable-setup');
  await setupAction.waitFor({ state: 'visible' });
  const assetResponse = await page.request.get(new URL('./downloads/InstallWidgets.js', origin).href);
  assert.equal(assetResponse.ok(), true, 'the same-origin JavaScript installer must be served successfully');
  assert.match(assetResponse.headers()['content-type'] || '', /javascript/i,
    'the installer must be served with a JavaScript MIME type so iOS can identify its UTI');

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    setupAction.click()
  ]);

  assert.equal(download.suggestedFilename(), 'InstallWidgets.js',
    'Safari/Firefox must download a raw JavaScript file with the standard JavaScript extension');

  const downloadedPath = await download.path();
  assert.ok(downloadedPath, 'the browser must provide the downloaded package');
  const source = fs.readFileSync(downloadedPath, 'utf8');
  assert.ok(source.startsWith('// Variables used by Scriptable.'),
    'the downloaded file must be raw JavaScript rather than a JSON package');
  assert.ok(source.includes('habit-tracker'));
  assert.ok(source.includes('validateDownloadedSource'));
  assert.ok(source.includes('writeVerifiedFile'));
  assert.match(source, /const selected = target \|\| "habit-tracker"/);
  assert.doesNotMatch(source, /Daily_Motivational_Quotes|ImportQuotes\\.js|QuoteWidget\\.js|quotes\\.txt/);
  assert.ok(source.length > 1000, 'the file must contain the complete Scriptable installer');

  console.log('Scriptable setup download passed (' + browserName + '): ' + download.suggestedFilename());
});
