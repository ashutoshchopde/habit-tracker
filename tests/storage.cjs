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

    // Vault activation must fail closed while old plaintext app records remain in localStorage.
    const legacyGuard=await page.evaluate(async()=>{
      try{
        await window.HabitStorage.enableEncryption('long secure device vault passphrase');
        return null;
      }catch(error){
        return {code:error.code,message:error.message};
      }
    });
    assert.equal(legacyGuard.code,'VAULT_LEGACY_COPIES',
      'The vault must not claim to protect the profile while older plaintext app records remain outside IndexedDB');
    await page.evaluate(()=>localStorage.removeItem('ht:meta:v1'));

    // Encrypt current IndexedDB records with a user passphrase and verify raw persisted values are ciphertext.
    const encrypted=await page.evaluate(async()=>{
      window.HabitStorage.setItem('integration:protected','private habit data should not be visible in IndexedDB');
      window.HabitStorage.setItem('ht:test:protected-record','sensitive local note');
      await window.HabitStorage.flush();
      await window.HabitStorage.enableEncryption('long secure device vault passphrase');
      await window.HabitStorage.flush();
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('habit-tracker-data');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const raw=await new Promise((resolve,reject)=>{
        const request=db.transaction('records','readonly').objectStore('records').get('integration:protected');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      db.close();
      return {
        enabled:window.HabitStorage.isVaultEnabled,
        visible:window.HabitStorage.getItem('integration:protected'),
        persisted:raw.value
      };
    });
    assert.equal(encrypted.enabled,true);
    assert.equal(encrypted.visible,'private habit data should not be visible in IndexedDB');
    assert.match(encrypted.persisted,/"__htVaultRecord":1/);
    assert.equal(encrypted.persisted.includes('private habit data'),false,
      'Raw IndexedDB values must contain authenticated ciphertext, not habit contents');

    // The app must remain locked on a wrong passphrase, then decrypt records only after a valid unlock.
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('incorrect vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.locator('#vault-unlock-error').filter({hasText:'Incorrect passphrase'}).waitFor();
    assert.equal(await page.locator('#view').innerText(),'' ,
      'The app must not render private habit content behind the unlock gate');
    await page.locator('#vault-unlock-passphrase').fill('long secure device vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>window.HabitAppReady);
    const unlocked=await page.evaluate(()=>({
      enabled:window.HabitStorage.isVaultEnabled,
      value:window.HabitStorage.getItem('integration:protected'),
      note:window.HabitStorage.getItem('ht:test:protected-record')
    }));
    assert.equal(unlocked.enabled,true);
    assert.equal(unlocked.value,'private habit data should not be visible in IndexedDB');
    assert.equal(unlocked.note,'sensitive local note');

    // Passphrase rotation re-encrypts the entire store; the old passphrase must no longer work.
    await page.evaluate(async()=>{
      await window.HabitStorage.changeVaultPassphrase('another strong vault passphrase');
      await window.HabitStorage.flush();
    });
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#vault-unlock').waitFor({state:'visible'});
    await page.locator('#vault-unlock-passphrase').fill('long secure device vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.locator('#vault-unlock-error').filter({hasText:'Incorrect passphrase'}).waitFor();
    await page.locator('#vault-unlock-passphrase').fill('another strong vault passphrase');
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>window.HabitAppReady);
    assert.equal(await page.evaluate(()=>window.HabitStorage.getItem('integration:protected')),
      'private habit data should not be visible in IndexedDB');

    // Disabling the vault while unlocked writes plaintext deliberately, removes the marker and needs no unlock on reload.
    await page.evaluate(async()=>{
      await window.HabitStorage.disableEncryption();
      await window.HabitStorage.flush();
    });
    await page.reload({waitUntil:'networkidle'});
    await page.evaluate(()=>window.HabitAppReady);
    const disabled=await page.evaluate(()=>({
      enabled:window.HabitStorage.isVaultEnabled,
      value:window.HabitStorage.getItem('integration:protected'),
      marker:localStorage.getItem('ht:__vault_meta:v1')
    }));
    assert.equal(disabled.enabled,false);
    assert.equal(disabled.value,'private habit data should not be visible in IndexedDB');
    assert.equal(disabled.marker,null);
    await page.evaluate(async()=>{
      await window.HabitStorage.applyBatch({
        setEntries:[],
        removeKeys:['integration:protected','ht:test:protected-record']
      });
      await window.HabitStorage.flush();
    });
    console.log('IndexedDB storage and encrypted-vault integration passed.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
