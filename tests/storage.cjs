'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

async function reservePort(){
  const server = net.createServer();
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function main(){
  const port = await reservePort();
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{
    cwd:process.cwd(),stdio:'ignore'
  });
  let browser;
  try {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline){
      try {
        if ((await fetch(origin)).ok) break;
      } catch (_) {}
      await new Promise(resolve => setTimeout(resolve,200));
    }
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('ht:meta:v1',JSON.stringify({
        version:1,habits:[{id:'legacy-habit',name:'Legacy habit',type:'daily'}]
      }));
    });
    await page.goto(origin,{waitUntil:'networkidle'});
    await page.evaluate(() => window.HabitAppReady);

    const initial = await page.evaluate(() => ({
      backend:window.HabitStorage.backend,
      meta:window.HabitStorage.getItem('ht:meta:v1'),
      legacyMetaStillLocal:localStorage.getItem('ht:meta:v1')
    }));
    assert.equal(initial.backend,'indexeddb','production pages must use IndexedDB as the primary backend');
    const storedMeta = initial.meta ? JSON.parse(initial.meta) : null;
    assert.ok(storedMeta,'the app may seed an empty metadata record on first launch');
    assert.deepEqual(storedMeta.habits,[],
      'legacy habits in localStorage must not be imported into a fresh IndexedDB database');
    assert.ok(initial.legacyMetaStillLocal,'the old localStorage record should remain untouched rather than migrated or deleted');
    assert.match(initial.legacyMetaStillLocal,/Legacy habit/,
      'the fixture must still contain the legacy habit name after startup');

    const write = await page.evaluate(async () => {
      await window.HabitStorage.applyBatch({
        setEntries:[['integration:durable','persisted across reload'],['integration:second','batch']],
        removeKeys:[]
      });
      await window.HabitStorage.flush();
      return {
        primary:window.HabitStorage.getItem('integration:durable'),
        second:window.HabitStorage.getItem('integration:second'),
        localStorageCopy:localStorage.getItem('integration:durable')
      };
    });
    assert.equal(write.primary,'persisted across reload');
    assert.equal(write.second,'batch');
    assert.equal(write.localStorageCopy,null,'application records must not be mirrored into localStorage');

    await page.reload({waitUntil:'networkidle'});
    await page.evaluate(() => window.HabitAppReady);
    const reopened = await page.evaluate(async () => {
      const result = {
        backend:window.HabitStorage.backend,
        primary:window.HabitStorage.getItem('integration:durable'),
        second:window.HabitStorage.getItem('integration:second')
      };
      await window.HabitStorage.applyBatch({
        setEntries:[],
        removeKeys:['integration:durable','integration:second']
      });
      await window.HabitStorage.flush();
      return result;
    });
    assert.equal(reopened.backend,'indexeddb');
    assert.equal(reopened.primary,'persisted across reload');
    assert.equal(reopened.second,'batch');
    console.log('IndexedDB storage integration passed.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
