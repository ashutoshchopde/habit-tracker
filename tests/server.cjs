'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp, DEFAULT_HOST, resolveHost } = require('../server.js');

test('local server defaults to loopback and requires an explicit host override', () => {
  assert.equal(DEFAULT_HOST, '127.0.0.1');
  assert.equal(resolveHost(undefined), '127.0.0.1');
  assert.equal(resolveHost(''), '127.0.0.1');
  assert.equal(resolveHost('0.0.0.0'), '0.0.0.0');
  assert.equal(resolveHost('  0.0.0.0  '), '0.0.0.0');
});

test('local Express server emits HTTP security headers on app responses', async t => {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
  t.after(async () => {
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
  });

  const address = server.address();
  const base = 'http://127.0.0.1:' + address.port;
  const response = await fetch(base + '/');
  assert.equal(response.status, 200);
  await response.text();

  const headers = response.headers;
  const policy = headers.get('content-security-policy') || '';
  for (const directive of [
    "default-src 'self'",
    "script-src 'self'",
    "style-src-attr 'none'",
    "connect-src 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'none'"
  ]) assert.ok(policy.includes(directive), 'CSP must include ' + directive);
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
  await serviceWorker.text();
});
