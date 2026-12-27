'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {
  buildCloudflarePages,resolveRegularFileWithinRoot,isPathWithin
}=require('../scripts/build-cloudflare-pages.cjs');
const {buildPwa}=require('../scripts/build-pwa.cjs');

const root=path.resolve(__dirname,'..');
const headerSource=path.join(root,'hosting/cloudflare/_headers');
const headersText=fs.readFileSync(headerSource,'utf8');

function parseHeaders(source){
  const lines=String(source).split(/\r?\n/);
  const rules=[];
  let current=null;
  for(const line of lines){
    if(!line.trim()) continue;
    if(!/^\s/.test(line)){
      current={pattern:line.trim(),headers:Object.create(null)};
      rules.push(current);
      continue;
    }
    const match=/^\s+([^:]+):\s*(.*)$/.exec(line);
    assert.ok(match,'Header lines must use name: value syntax');
    const name=match[1].trim().toLowerCase();
    assert.equal(Object.hasOwn(current.headers,name),false,'Duplicate header '+name);
    current.headers[name]=match[2].trim();
  }
  return rules;
}

function parseCsp(value){
  const directives=new Map();
  for(const item of value.split(';')){
    const tokens=item.trim().split(/\s+/).filter(Boolean);
    if(!tokens.length) continue;
    const name=tokens.shift().toLowerCase();
    assert.equal(directives.has(name),false,'CSP directives must not be duplicated');
    directives.set(name,tokens);
  }
  return directives;
}

test('Cloudflare Pages header policy protects every static response without weakening the app CSP',()=>{
  const rules=parseHeaders(headersText);
  assert.equal(rules.length,1);
  assert.equal(rules[0].pattern,'/*');
  const headers=rules[0].headers;
  for(const [name,value] of [
    ['strict-transport-security','max-age=31536000'],
    ['x-content-type-options','nosniff'],
    ['x-frame-options','DENY'],
    ['referrer-policy','no-referrer'],
    ['permissions-policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()'],
    ['cross-origin-opener-policy','same-origin'],
    ['cross-origin-resource-policy','same-origin']
  ]){
    assert.equal(headers[name],value,name+' must match the reviewed policy');
  }
  const csp=parseCsp(headers['content-security-policy']);
  const expected={
    'default-src':["'self'"],
    'script-src':["'self'"],
    'script-src-attr':["'none'"],
    'style-src':["'self'"],
    'style-src-elem':["'self'"],
    'style-src-attr':["'none'"],
    'img-src':["'self'",'data:','blob:'],
    'connect-src':["'self'"],
    'font-src':["'self'",'data:'],
    'frame-src':["'none'"],
    'frame-ancestors':["'none'"],
    'worker-src':["'self'"],
    'manifest-src':["'self'"],
    'media-src':["'self'",'blob:'],
    'base-uri':["'none'"],
    'object-src':["'none'"],
    'form-action':["'none'"]
  };
  for(const [name,values] of Object.entries(expected)){
    assert.deepEqual(csp.get(name),values,name+' must be exact');
  }
  for(const tokens of csp.values()){
    assert.equal(tokens.includes("'unsafe-inline'"),false);
    assert.equal(tokens.includes("'unsafe-eval'"),false);
    assert.equal(tokens.includes('https:'),false);
    assert.equal(tokens.includes('*'),false);
  }
});

test('Cloudflare artifact builder copies host-only headers without adding them to app-shell precache',()=>{
  const result=buildCloudflarePages({rootDir:root});
  assert.equal(result.outputDir,path.join(root,'_site'));
  assert.equal(result.headersFile,path.join(root,'_site','_headers'));
  assert.equal(fs.readFileSync(result.headersFile,'utf8'),headersText);
  for(const file of ['index.html','manifest.json','sw.js','release-version.mjs']){
    assert.equal(fs.existsSync(path.join(result.outputDir,file)),true,file+' must be present in the Pages artifact');
  }
  assert.equal(result.assets.includes('./_headers'),false,
    'hosting response-header configuration is not a browser asset or service-worker cache entry');
  const manifest=JSON.parse(fs.readFileSync(path.join(result.outputDir,'manifest.json'),'utf8'));
  assert.equal(manifest.start_url,'./');
  assert.equal(manifest.scope,'./');
  assert.equal(manifest.id,'./');
  const worker=fs.readFileSync(path.join(result.outputDir,'sw.js'),'utf8');
  assert.match(worker,/habit-tracker-v7\.0\.0-[a-f0-9]{12}/);
  assert.doesNotMatch(worker,/_headers/);
});

test('default GitHub Pages build stays isolated from Cloudflare response-header configuration',()=>{
  const result=buildPwa({rootDir:root});
  assert.equal(fs.existsSync(path.join(result.outputDir,'_headers')),false,
    'the GitHub Pages artifact must not contain provider-specific response-header configuration');
  const workflow=fs.readFileSync(path.join(root,'.github/workflows/pages.yml'),'utf8');
  assert.match(workflow,/npm run build:pwa/);
  assert.doesNotMatch(workflow,/npm run build:cloudflare/,
    'the active GitHub Pages deployment must keep its existing build path');
});

test('Cloudflare header copy rejects traversal and symlinks escaping the repository root',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'habit-cloudflare-path-'));
  const outside=fs.mkdtempSync(path.join(os.tmpdir(),'habit-cloudflare-outside-'));
  try{
    fs.writeFileSync(path.join(outside,'secret'),'not for publish');
    fs.mkdirSync(path.join(temp,'hosting','cloudflare'),{recursive:true});
    fs.symlinkSync(path.join(outside,'secret'),path.join(temp,'hosting','cloudflare','_headers'));
    assert.equal(isPathWithin(temp,path.join(temp,'hosting','cloudflare','_headers')),true);
    assert.throws(()=>resolveRegularFileWithinRoot(temp,'../outside/secret'),/escaped the repository root/);
    assert.throws(()=>resolveRegularFileWithinRoot(temp,'hosting/cloudflare/_headers'),/outside the repository root/);
  }finally{
    fs.rmSync(temp,{recursive:true,force:true});
    fs.rmSync(outside,{recursive:true,force:true});
  }
});
