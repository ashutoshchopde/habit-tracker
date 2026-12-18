'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');

const source = fs.readFileSync(path.join(__dirname,'..','backup-crypto.js'),'utf8');
const browserWindow = {
  crypto:webcrypto,
  btoa:value=>Buffer.from(value,'binary').toString('base64'),
  atob:value=>Buffer.from(value,'base64').toString('binary')
};
vm.runInNewContext(source,{
  window:browserWindow,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  ArrayBuffer,
  Promise
});
const cryptoApi=browserWindow.HabitBackupCrypto;
const PASSWORD='correct horse battery staple';

test('versioned AES-GCM backup round-trips with bounded PBKDF2 metadata',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic private habit data',PASSWORD);
  assert.equal(envelope.encrypted,true);
  assert.equal(envelope.version,2);
  assert.equal(envelope.kdf,'PBKDF2-HMAC-SHA-256');
  assert.equal(envelope.iterations,600000);
  assert.equal(await cryptoApi.decryptData(envelope,PASSWORD),'synthetic private habit data');
  await assert.rejects(()=>cryptoApi.decryptData(envelope,'incorrect password'));
});

test('AES-GCM rejects malformed, truncated and tampered salt, IV and ciphertext',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic backup payload',PASSWORD);
  const shortSalt={...envelope,salt:Buffer.from([1,2,3]).toString('base64')};
  const shortIv={...envelope,iv:Buffer.from([1,2,3]).toString('base64')};
  const shortCiphertext={...envelope,data:Buffer.from([1,2,3]).toString('base64')};
  const invalidBase64={...envelope,data:'***not-base64***'};
  const tamperedBytes=cryptoApi.b64ToU8(envelope.data);
  tamperedBytes[0]^=0x01;
  const tamperedCiphertext={...envelope,data:cryptoApi.u8ToB64(tamperedBytes)};
  for(const [label,candidate] of [
    ['short salt',shortSalt],
    ['short IV',shortIv],
    ['truncated ciphertext',shortCiphertext],
    ['invalid base64',invalidBase64],
    ['modified ciphertext',tamperedCiphertext]
  ]){
    await assert.rejects(()=>cryptoApi.decryptData(candidate,PASSWORD),undefined,label);
  }
});

test('encrypted backup rejects unsupported versions and attacker-selected KDF work factors',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic backup payload',PASSWORD);
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,version:99},PASSWORD));
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,iterations:999999999},PASSWORD));
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,kdf:'PBKDF2-SHA-1'},PASSWORD));
});

test('legacy unversioned encrypted backup remains decryptable at its fixed legacy work factor',async()=>{
  const salt=cryptoApi.b64ToU8(Buffer.alloc(16,7).toString('base64'));
  const iv=cryptoApi.b64ToU8(Buffer.alloc(12,9).toString('base64'));
  const key=await cryptoApi.deriveKey(PASSWORD,salt,cryptoApi.LEGACY_PBKDF2_ITERATIONS);
  const ciphertext=await webcrypto.subtle.encrypt(
    {name:'AES-GCM',iv},key,new TextEncoder().encode('legacy backup payload')
  );
  const legacy={
    encrypted:true,
    salt:cryptoApi.u8ToB64(salt),
    iv:cryptoApi.u8ToB64(iv),
    data:cryptoApi.u8ToB64(new Uint8Array(ciphertext))
  };
  assert.equal(await cryptoApi.decryptData(legacy,PASSWORD),'legacy backup payload');
});
