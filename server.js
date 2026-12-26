'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { buildPwa } = require('./scripts/build-pwa.cjs');

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_HOST = '127.0.0.1';
// Bind to loopback by default. Set HOST=0.0.0.0 explicitly for containers or LAN access.
function resolveHost(value) {
  return value === '0.0.0.0' ? '0.0.0.0' : DEFAULT_HOST;
}
const HOST = resolveHost(process.env.HOST);
const ROOT_DIR = __dirname;
const SITE_DIR = path.join(ROOT_DIR, '_site');

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "style-src-elem 'self'",
  "style-src-attr 'none'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "font-src 'self' data:",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'none'"
].join('; ');

const REQUEST_RATE_LIMIT = Object.freeze({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Too many requests. Please try again later.'
});

const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin'
});

function applySecurityHeaders(res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
}

function createApp() {
  if (!fs.existsSync(path.join(SITE_DIR, 'index.html'))) {
    buildPwa({ rootDir: ROOT_DIR, outputDir: SITE_DIR });
  }

  const app = express();
  app.disable('x-powered-by');
  // Use the socket peer IP; never trust client-supplied X-Forwarded-For values.
  app.set('trust proxy', false);

  app.use((req, res, next) => {
    applySecurityHeaders(res);
    if (req.path === '/sw.js' || req.path === '/' || req.path === '/index.html') {
      res.setHeader('Cache-Control', 'no-cache');
    }
    next();
  });

  // Apply after security headers so even throttled 429 responses stay protected.
  app.use(rateLimit(REQUEST_RATE_LIMIT));

  // Static middleware ignores dotfiles; reject every dot-prefixed path segment
  // before the SPA fallback can turn an extensionless hidden path into index.html.
  app.use((req, res, next) => {
    let decodedPath = req.path;
    try {
      // Decode a bounded number of layers so double-encoded dot segments cannot
      // become hidden only after express.static performs its own URL decoding.
      for (let depth = 0; depth < 8; depth++) {
        const nextPath = decodeURIComponent(decodedPath);
        if (nextPath === decodedPath) break;
        decodedPath = nextPath;
        if (depth === 7 && /%[0-9a-f]{2}/i.test(decodedPath)) {
          res.status(400).type('text/plain; charset=utf-8').send('Bad Request');
          return;
        }
      }
    } catch {
      res.status(400).type('text/plain; charset=utf-8').send('Bad Request');
      return;
    }
    if (decodedPath.split('/').some(segment => segment.startsWith('.'))) {
      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      return;
    }
    next();
  });

  app.use(express.static(SITE_DIR, {
    dotfiles: 'ignore',
    index: 'index.html',
    setHeaders(res, filePath) {
      if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
        res.type('application/javascript; charset=utf-8');
      }
    }
  }));

  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).type('text/plain; charset=utf-8').send('Method Not Allowed');
      return;
    }
    if (path.extname(req.path)) {
      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      return;
    }
    res.sendFile(path.join(SITE_DIR, 'index.html'));
  });

  return app;
}

function startServer() {
  const app = createApp();
  return app.listen(PORT, HOST, () => {
    console.log(`Habit Tracker serving ${SITE_DIR} at http://${HOST}:${PORT}`);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = {
  createApp,
  startServer,
  DEFAULT_HOST,
  resolveHost,
  applySecurityHeaders,
  REQUEST_RATE_LIMIT,
  HOST,
  PORT,
  SECURITY_HEADERS
};
