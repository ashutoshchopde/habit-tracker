'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { buildPwa } = require('./scripts/build-pwa.cjs');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;
const SITE_DIR = path.join(ROOT_DIR, '_site');

if (!fs.existsSync(path.join(SITE_DIR, 'index.html'))) {
  buildPwa({ rootDir: ROOT_DIR, outputDir: SITE_DIR });
}

const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.path === '/sw.js' || req.path === '/' || req.path === '/index.html') {
    res.setHeader('Cache-Control', 'no-cache');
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

app.listen(PORT, HOST, () => {
  process.stdout.write(`Habit Tracker serving ${SITE_DIR} at http://${HOST}:${PORT}\n`);
});
