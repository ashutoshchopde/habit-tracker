'use strict';

const { test:nodeTest } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

let cryptoApi;
const moduleReady=import('../src/utils/backup-crypto.mjs').then(module=>{
  cryptoApi=module.BackupCrypto;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await moduleReady;
  return callback();
});
const PASSWORD='correct horse battery staple';

test('versioned AES-GCM backup round-trips with bounded PBKDF2 metadata',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic private habit data',PASSWORD);
  assert.equal(envelope.encrypted,true);
  assert.equal(envelope.version,3);
  assert.equal(envelope.kdf,'PBKDF2-HMAC-SHA-256');
  assert.equal(envelope.iterations,600000);
  assert.equal(await cryptoApi.decryptData(envelope,PASSWORD),'synthetic private habit data');
  await assert.rejects(()=>cryptoApi.decryptData(envelope,'incorrect password'),error=>error && error.name==='OperationError');
});

test('version-2 encrypted backups remain decryptable without AAD',async()=>{
  const plaintext='version two backup payload';
  const salt=new Uint8Array(16).fill(7);
  const iv=new Uint8Array(12).fill(9);
  const key=await cryptoApi.deriveKey(PASSWORD,salt,cryptoApi.CURRENT_PBKDF2_ITERATIONS);
  const ciphertext=await webcrypto.subtle.encrypt(
    {name:'AES-GCM',iv},key,new TextEncoder().encode(plaintext)
  );
  const versionTwo={
    encrypted:true,
    version:2,
    kdf:'PBKDF2-HMAC-SHA-256',
    iterations:600000,
    salt:cryptoApi.u8ToB64(salt),
    iv:cryptoApi.u8ToB64(iv),
    data:cryptoApi.u8ToB64(new Uint8Array(ciphertext))
  };
  assert.equal(await cryptoApi.decryptData(versionTwo,PASSWORD),plaintext);
});

test('version-3 backup authentication binds the header and prevents downgrade to version 2',async()=>{
  const plaintext='authenticated header payload';
  const envelope=await cryptoApi.encryptData(plaintext,PASSWORD);
  assert.equal(envelope.version,3);

  await assert.rejects(()=>cryptoApi.decryptData({...envelope,version:2},PASSWORD),error=>error && error.name==='OperationError',
    'editing a v3 header to v2 must not bypass its authenticated additional data');
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,iterations:599999},PASSWORD),TypeError);
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,kdf:'PBKDF2-HMAC-SHA-1'},PASSWORD),TypeError);

  const changedCiphertext=cryptoApi.b64ToU8(envelope.data);
  changedCiphertext[changedCiphertext.length-1]^=0x80;
  await assert.rejects(()=>cryptoApi.decryptData({
    ...envelope,
    data:cryptoApi.u8ToB64(changedCiphertext)
  },PASSWORD),error=>error && error.name==='OperationError');
});

test('encrypted backup rejects authenticated plaintext containing malformed UTF-8',async()=>{
  const salt=new Uint8Array(16).fill(31);
  const iv=new Uint8Array(12).fill(47);
  const iterations=cryptoApi.CURRENT_PBKDF2_ITERATIONS;
  const key=await cryptoApi.deriveKey(PASSWORD,salt,iterations);
  const aad=new TextEncoder().encode(
    'habit-tracker:encrypted-backup-export|version=3|kdf=PBKDF2-HMAC-SHA-256|iterations='+iterations
  );
  const ciphertext=await webcrypto.subtle.encrypt(
    {name:'AES-GCM',iv,additionalData:aad},key,new Uint8Array([0xff,0xfe,0x61])
  );
  const envelope={
    encrypted:true,version:3,kdf:'PBKDF2-HMAC-SHA-256',iterations,
    salt:cryptoApi.u8ToB64(salt),iv:cryptoApi.u8ToB64(iv),
    data:cryptoApi.u8ToB64(new Uint8Array(ciphertext))
  };
  await assert.rejects(()=>cryptoApi.decryptData(envelope,PASSWORD),error=>
    error instanceof TypeError && /UTF-8/i.test(error.message));
});

test('Base64 conversion round-trips empty, single-byte, chunk-boundary, multi-chunk and maximum-size inputs',()=>{
  const chunkSize=cryptoApi.BASE64_CHUNK_BYTES;
  assert.ok(Number.isInteger(chunkSize) && chunkSize>0 && chunkSize<=32768);
  const sizes=[
    0,1,chunkSize-1,chunkSize,chunkSize+1,
    chunkSize*3+17,
    2_250_000
  ];

  for(const size of sizes){
    const input=new Uint8Array(size);
    for(let index=0;index<input.length;index++){
      input[index]=(index*29+7)&0xff;
    }
    const encoded=cryptoApi.u8ToB64(input);
    assert.equal(encoded.length,4*Math.ceil(size/3),
      'Base64 output must preserve the expected encoded length for '+size+' bytes');
    assert.ok(encoded.length<=3_000_000);
    const decoded=cryptoApi.b64ToU8(encoded);
    assert.equal(decoded.length,input.length);
    assert.equal(Buffer.compare(Buffer.from(decoded),Buffer.from(input)),0,
      'round-trip bytes must match exactly for '+size+' bytes');
  }
  assert.deepEqual(Array.from(cryptoApi.b64ToU8('')),[]);
  assert.throws(()=>cryptoApi.b64ToU8('A'.repeat(3_000_001)),/Invalid encrypted backup field/);
});

test('AES-GCM rejects malformed, truncated and tampered salt, IV and ciphertext',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic backup payload',PASSWORD);
  const shortSalt={...envelope,salt:Buffer.from([1,2,3]).toString('base64')};
  const oversizedSalt={...envelope,salt:Buffer.alloc(17,5).toString('base64')};
  const shortIv={...envelope,iv:Buffer.from([1,2,3]).toString('base64')};
  const oversizedIv={...envelope,iv:Buffer.alloc(13,6).toString('base64')};
  const shortCiphertext={...envelope,data:Buffer.from([1,2,3]).toString('base64')};
  const invalidBase64={...envelope,data:'***not-base64***'};
  const tamperedBytes=cryptoApi.b64ToU8(envelope.data);
  tamperedBytes[0]^=0x01;
  const tamperedCiphertext={...envelope,data:cryptoApi.u8ToB64(tamperedBytes)};
  for(const [label,candidate] of [
    ['short salt',shortSalt],
    ['oversized salt',oversizedSalt],
    ['short IV',shortIv],
    ['oversized IV',oversizedIv],
    ['truncated ciphertext',shortCiphertext],
    ['invalid base64',invalidBase64],
  ]){
    await assert.rejects(()=>cryptoApi.decryptData(candidate,PASSWORD),TypeError,label);
  }
  await assert.rejects(()=>cryptoApi.decryptData(tamperedCiphertext,PASSWORD),
    error=>error&&error.name==='OperationError','modified ciphertext must fail AES-GCM authentication');
});

test('encrypted backup rejects unsupported versions and attacker-selected KDF work factors',async()=>{
  const envelope=await cryptoApi.encryptData('synthetic backup payload',PASSWORD);
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,version:99},PASSWORD),TypeError);
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,iterations:999999999},PASSWORD),TypeError);
  await assert.rejects(()=>cryptoApi.decryptData({...envelope,kdf:'PBKDF2-SHA-1'},PASSWORD),TypeError);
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

test('encryptData rejects whitespace-only and short trimmed passphrases',async()=>{
  await assert.rejects(()=>cryptoApi.encryptData('payload','            '),TypeError);
  await assert.rejects(()=>cryptoApi.encryptData('payload','   short   '),TypeError);
});

test('b64ToU8 throws TypeError instead of raw DOMException on corrupted Base64',()=>{
  assert.throws(()=>cryptoApi.b64ToU8('***not-base64***'),err=>{
    assert.ok(err instanceof TypeError);
    assert.match(err.message,/Base64/i);
    return true;
  });
});

test('encryptData enforces the documented ~2.25 MB plaintext ceiling with RangeError',async()=>{
  const oversized='x'.repeat(cryptoApi.MAX_PLAINTEXT_BYTES+1);
  await assert.rejects(()=>cryptoApi.encryptData(oversized,PASSWORD),err=>{
    assert.ok(err instanceof RangeError);
    assert.match(err.message,/2\.25 MB/);
    return true;
  });
});
