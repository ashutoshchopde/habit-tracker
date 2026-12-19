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

test('new v3 AES-GCM backups round-trip with authenticated header metadata',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic private habit data',PASSWORD);
  assert.equal(envelope.encrypted,true);
  assert.equal(envelope.version,3);
  assert.equal(envelope.kdf,'PBKDF2-HMAC-SHA-256');
  assert.equal(envelope.iterations,600000);
  assert.equal(await cryptoApi.decryptData(envelope,PASSWORD),'synthetic private habit data');
  await assert.rejects(()=>cryptoApi.decryptData(envelope,'incorrect password'));
});

test('versioned v2 encrypted backups without AAD remain decryptable',async()=>{
  const plaintext='version 2 backup payload';
  const salt=new Uint8Array(16).fill(7);
  const iv=new Uint8Array(12).fill(9);
  const key=await cryptoApi.deriveKey(
    PASSWORD,salt,cryptoApi.CURRENT_PBKDF2_ITERATIONS
  );
  const ciphertext=await webcrypto.subtle.encrypt(
    {name:'AES-GCM',iv},key,new TextEncoder().encode(plaintext)
  );
  const version2={
    encrypted:true,
    version:2,
    kdf:cryptoApi.KDF_NAME,
    iterations:cryptoApi.CURRENT_PBKDF2_ITERATIONS,
    salt:cryptoApi.u8ToB64(salt),
    iv:cryptoApi.u8ToB64(iv),
    data:cryptoApi.u8ToB64(new Uint8Array(ciphertext))
  };

  assert.equal(await cryptoApi.decryptData(version2,PASSWORD),plaintext);
  await assert.rejects(
    ()=>cryptoApi.decryptData({...version2,iterations:100000},PASSWORD),
    /unsupported|parameters/i
  );
});

test('v3 authenticated metadata prevents downgrade and header substitution',async()=>{
  const envelope=await cryptoApi.encryptData('header-bound backup payload',PASSWORD);

  await assert.rejects(
    ()=>cryptoApi.decryptData({...envelope,version:2},PASSWORD),
    undefined,
    'a v3 ciphertext must not authenticate when its header is downgraded to v2'
  );
  await assert.rejects(
    ()=>cryptoApi.decryptData({...envelope,version:99},PASSWORD),
    /version is unsupported/
  );
  await assert.rejects(
    ()=>cryptoApi.decryptData({...envelope,kdf:'PBKDF2-HMAC-SHA-1'},PASSWORD),
    /parameters are unsupported/
  );
  await assert.rejects(
    ()=>cryptoApi.decryptData({...envelope,iterations:100000},PASSWORD),
    /parameters are unsupported/
  );

  const changedCiphertext=cryptoApi.b64ToU8(envelope.data);
  changedCiphertext[changedCiphertext.length-1]^=0x80;
  await assert.rejects(
    ()=>cryptoApi.decryptData({...envelope,data:cryptoApi.u8ToB64(changedCiphertext)},PASSWORD)
  );
});

test('chunked Base64 conversion round-trips empty, single-byte, chunk-boundary and near-limit payloads',()=>{
  const lengths=[0,1,2,16383,16384,16385,32768,65551,2250000];
  for(const length of lengths){
    const bytes=new Uint8Array(length);
    for(let index=0;index<bytes.length;index++){
      bytes[index]=(index*31+7)&0xff;
    }
    const encoded=cryptoApi.u8ToB64(bytes);
    assert.equal(encoded,Buffer.from(bytes).toString('base64'),
      'Base64 output must match the byte-exact reference at length '+length);
    const decoded=cryptoApi.b64ToU8(encoded);
    assert.equal(decoded.length,length);
    assert.deepEqual(Buffer.from(decoded),Buffer.from(bytes),
      'Base64 round-trip must preserve all bytes at length '+length);
  }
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
