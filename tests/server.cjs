'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForServer(child, url) {
  const deadline = Date.now() + 15000;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error('Local server exited before becoming ready (code ' + child.exitCode + ')');
    }
    try {
      return await fetch(url);
    } catch (error) {
      lastError = error;
      await delay(100);
    }
  }
  throw new Error('Local server did not become ready: ' + String(lastError));
}

test('local server defaults to loopback and permits an explicit host override', () => {
  assert.match(serverSource, /const DEFAULT_HOST\s*=\s*['"]127\.0\.0\.1['"]/);
  assert.match(serverSource, /const HOST\s*=\s*process\.env\.HOST\s*\|\|\s*DEFAULT_HOST/);
});

test('local Express server emits HTTP security headers on app responses', async t => {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port)
    },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr += chunk; });

  t.after(async () => {
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      delay(3000)
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
  });

  const base = 'http://127.0.0.1:' + port;
  let response;
  try {
    response = await waitForServer(child, base + '/');
  } catch (error) {
    throw new Error(error.message + (stderr ? '\\n' + stderr : ''));
  }

  assert.equal(response.status, 200);
  const headers = response.headers;
  const policy = headers.get('content-security-policy') || '';
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('referrer-policy'), 'no-referrer');
  assert.match(headers.get('permissions-policy') || '', /camera=\(\)/);
  assert.match(headers.get('permissions-policy') || '', /microphone=\(\)/);
  assert.equal(headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(headers.get('cross-origin-resource-policy'), 'same-origin');

  const serviceWorker = await fetch(base + '/sw.js');
  assert.equal(serviceWorker.status, 200);
  assert.equal(serviceWorker.headers.get('cache-control'), 'no-cache');
  assert.match(serviceWorker.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
});
