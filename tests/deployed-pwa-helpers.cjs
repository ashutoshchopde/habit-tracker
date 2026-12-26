'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {validateDeployedUrl,resolveStaticFile}=require('../scripts/deployed-pwa-helpers.cjs');

test('deployed acceptance URL permits HTTPS and explicit loopback HTTP only',()=>{
  assert.equal(validateDeployedUrl('https://example.test/habit-tracker/'),'https://example.test/habit-tracker/');
  assert.equal(validateDeployedUrl('http://127.0.0.1:4173/'),'http://127.0.0.1:4173/');
  for(const value of [
    'http://example.test/',
    'ftp://example.test/app/',
    'file:///tmp/site/',
    ['java','script:alert(1)'].join(''),
    'https://user:secret@example.test/',
    'https://example.test/#fragment'
  ]){
    assert.throws(()=>validateDeployedUrl(value),/HABIT_TRACKER_URL/);
  }
});

test('static path resolver permits regular files beneath the real site root',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'habit-pwa-site-'));
  try{
    fs.mkdirSync(path.join(root,'assets'),{recursive:true});
    fs.writeFileSync(path.join(root,'index.html'),'home');
    fs.writeFileSync(path.join(root,'assets','app.js'),'app');
    assert.equal(resolveStaticFile(root,'/index.html'),path.join(root,'index.html'));
    assert.equal(resolveStaticFile(root,'/assets/app.js'),path.join(root,'assets','app.js'));
  }finally{
    fs.rmSync(root,{recursive:true,force:true});
  }
});

test('static path resolver rejects traversal, NUL bytes, backslashes and directory targets',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'habit-pwa-site-'));
  try{
    assert.throws(()=>resolveStaticFile(root,'/../../etc/passwd'),error=>error.code==='ERR_STATIC_ESCAPE');
    assert.throws(()=>resolveStaticFile(root,'/bad\0path'),error=>error.code==='ERR_STATIC_PATH');
    assert.throws(()=>resolveStaticFile(root,'/bad\\path'),error=>error.code==='ERR_STATIC_PATH');
    assert.throws(()=>resolveStaticFile(root,'/'),error=>error.code==='ERR_STATIC_NOT_FILE');
  }finally{
    fs.rmSync(root,{recursive:true,force:true});
  }
});

test('static path resolver rejects symlinks whose real target escapes the site root',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'habit-pwa-site-'));
  const outside=fs.mkdtempSync(path.join(os.tmpdir(),'habit-pwa-outside-'));
  try{
    const target=path.join(outside,'secret.txt');
    fs.writeFileSync(target,'secret');
    fs.symlinkSync(target,path.join(root,'linked-secret.txt'));
    assert.throws(()=>resolveStaticFile(root,'/linked-secret.txt'),
      error=>error.code==='ERR_STATIC_ESCAPE');
  }finally{
    fs.rmSync(root,{recursive:true,force:true});
    fs.rmSync(outside,{recursive:true,force:true});
  }
});

test('deployed PWA harness disables redirects and binds its local server atomically',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../scripts/test-deployed-pwa.cjs'),'utf8');
  assert.ok(source.includes("redirect:'error'"));
  assert.ok(source.includes("server.listen(0,'127.0.0.1',resolve)"));
  assert.doesNotMatch(source,/reservePort/);
});
