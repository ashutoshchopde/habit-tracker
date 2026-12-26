'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  DEFAULT_HOST,
  resolveHost,
  applySecurityHeaders,
  SECURITY_HEADERS
} = require('../server.js');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('local server defaults to loopback and requires an explicit host override', () => {
  assert.equal(DEFAULT_HOST, '127.0.0.1');
  assert.equal(resolveHost(undefined), '127.0.0.1');
  assert.equal(resolveHost(''), '127.0.0.1');
  assert.equal(resolveHost('0.0.0.0'), '0.0.0.0');
  assert.equal(resolveHost('0.0.0.0'), '0.0.0.0');
  assert.equal(resolveHost('192.168.1.10'), '127.0.0.1');
  assert.equal(resolveHost('  0.0.0.0  '), '127.0.0.1');
  assert.match(serverSource, /const HOST = resolveHost\(process\.env\.HOST\)/);
});

test('local Express middleware applies the full HTTP security header set', () => {
  const received = new Map();
  const response = {
    setHeader(name, value) {
      received.set(name, value);
    }
  };

  applySecurityHeaders(response);

  assert.deepEqual(Object.fromEntries(received), SECURITY_HEADERS);
  assert.match(received.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal(received.get('X-Frame-Options'), 'DENY');
  assert.equal(received.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(received.get('Referrer-Policy'), 'no-referrer');
  assert.match(received.get('Permissions-Policy'), /camera=\(\)/);
  assert.match(received.get('Permissions-Policy'), /microphone=\(\)/);
  assert.equal(received.get('Cross-Origin-Opener-Policy'), 'same-origin');
  assert.equal(received.get('Cross-Origin-Resource-Policy'), 'same-origin');
  assert.match(serverSource, /app\.use\(\(req, res, next\) => \{\s*applySecurityHeaders\(res\)/);
});
