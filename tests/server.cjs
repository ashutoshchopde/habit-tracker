'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  DEFAULT_HOST,
  resolveHost,
  applySecurityHeaders,
  REQUEST_RATE_LIMIT,
  SECURITY_HEADERS
} = require('../server.js');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('local server defaults to loopback and requires an explicit host override', () => {
  assert.equal(DEFAULT_HOST, '127.0.0.1');
  assert.equal(resolveHost(undefined), '127.0.0.1');
  assert.equal(resolveHost(''), '127.0.0.1');
  assert.equal(resolveHost('0.0.0.0'), '0.0.0.0');
  assert.equal(resolveHost('192.168.1.10'), '127.0.0.1');
  assert.equal(resolveHost('  0.0.0.0  '), '127.0.0.1');
  assert.match(serverSource, /const HOST = resolveHost\(process\.env\.HOST\)/);
});

test('local Express server limits per-IP request volume without trusting forwarded IP headers', () => {
  assert.equal(REQUEST_RATE_LIMIT.windowMs, 15 * 60 * 1000);
  assert.equal(REQUEST_RATE_LIMIT.limit, 600);
  assert.equal(REQUEST_RATE_LIMIT.standardHeaders, 'draft-8');
  assert.equal(REQUEST_RATE_LIMIT.legacyHeaders, false);
  assert.match(serverSource, /app\.set\('trust proxy', false\)/);
  assert.match(serverSource, /app\.use\(rateLimit\(REQUEST_RATE_LIMIT\)\)/);
  assert.ok(
    serverSource.indexOf('applySecurityHeaders(res)') <
      serverSource.indexOf('app.use(rateLimit(REQUEST_RATE_LIMIT))'),
    'security headers must be applied before the rate limiter can return 429'
  );
  assert.ok(
    serverSource.indexOf('app.use(rateLimit(REQUEST_RATE_LIMIT))') <
      serverSource.indexOf('app.use(express.static'),
    'rate limiting must protect static assets and the fallback route'
  );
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
