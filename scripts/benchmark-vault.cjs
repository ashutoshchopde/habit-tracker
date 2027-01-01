'use strict';

const net=require('node:net');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');

const DEFAULT_RECORD_COUNTS='100,1000,5000,10000';
const MAX_RECORDS=20000;
const DEFAULT_PAYLOAD_BYTES=256;
const PASSPHRASE='habit-tracker synthetic benchmark passphrase';

function parseCounts(value=DEFAULT_RECORD_COUNTS){
  const parts=String(value).split(',').map(part=>part.trim());
  if(!parts.length || parts.some(part=>!/^\\d+$/.test(part))){
    throw new TypeError('VAULT_BENCHMARK_RECORD_COUNTS must be comma-separated non-negative integers');
  }
  const counts=parts.map(Number);
  if(counts.some(count=>!Number.isSafeInteger(count) || count>MAX_RECORDS)){
    throw new RangeError('Each vault benchmark record count must be between 0 and '+MAX_RECORDS);
  }
  if(new Set(counts).size!==counts.length) throw new TypeError('Vault benchmark record counts must not contain duplicates');
  return counts;
}

function boundedInteger(value,fallback,name,min,max){
  if(value===undefined || value===null || value==='') return fallback;
  if(!/^\\d+$/.test(String(value))) throw new TypeError(name+' must be an integer');
  const number=Number(value);
  if(!Number.isSafeInteger(number) || number<min || number>max) throw new RangeError(name+' must be between '+min+' and '+max);
  return number;
}

function median(values){
  if(!Array.isArray(values) || !values.length || values.some(value=>!Number.isFinite(value) || value<0)){
    throw new TypeError('median requires a non-empty array of finite non-negative numbers');
  }
  const sorted=values.slice().sort((a,b)=>a-b);
  const middle=Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
}

function readConfig(environment=process.env){
  return {
    recordCounts:parseCounts(environment.VAULT_BENCHMARK_RECORD_COUNTS),
    samples:boundedInteger(environment.VAULT_BENCHMARK_SAMPLES,3,'VAULT_BENCHMARK_SAMPLES',1,7),
    payloadBytes:boundedInteger(environment.VAULT_BENCHMARK_PAYLOAD_BYTES,DEFAULT_PAYLOAD_BYTES,'VAULT_BENCHMARK_PAYLOAD_BYTES',0,16384)
  };
}

async function reservePort(){
  const server=net.createServer();
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}

async function waitForServer(url,server){
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
    if(server.exitCode!==null) throw new Error('Vault benchmark server exited unexpectedly');
    try{if((await fetch(url)).ok) return;}catch(_error){/* Wait for local server startup. */}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw new Error('Timed out waiting for the vault benchmark server');
}

async function installInstrumentation(context){
  await context.addInitScript(()=>{
    const metrics={getAllMs:[],deriveKeyMs:[],decryptMs:[],encryptMs:[]};
    Object.defineProperty(window,'__HT_VAULT_BENCHMARK__',{value:metrics,configurable:false});
    const storePrototype=IDBObjectStore.prototype;
    const originalGetAll=storePrototype.getAll;
    storePrototype.getAll=function(...args){
      const started=performance.now();
      const request=originalGetAll.apply(this,args);
      request.addEventListener('success',()=>metrics.getAllMs.push(performance.now()-started),{once:true});
      return request;
    };
    const subtlePrototype=Object.getPrototypeOf(crypto.subtle);
    for(const [method,key] of [['deriveKey','deriveKeyMs'],['decrypt','decryptMs'],['encrypt','encryptMs']]){
      const original=subtlePrototype[method];
      if(typeof original!=='function') continue;
      subtlePrototype[method]=function(...args){
        const started=performance.now();
        return original.apply(this,args).then(value=>{
          metrics[key].push(performance.now()-started);
          return value;
        },error=>{
          metrics[key].push(performance.now()-started);
          throw error;
        });
      };
    }
  });
}

function summarize(values){
  if(!values.length) return {count:0,totalMs:0,medianMs:null,maxMs:null};
  return {
    count:values.length,
    totalMs:Math.round(values.reduce((sum,value)=>sum+value,0)*10)/10,
    medianMs:Math.round(median(values)*10)/10,
    maxMs:Math.round(Math.max(...values)*10)/10
  };
}

async function seedEncryptedVault(page,recordCount,payloadBytes){
  await page.goto(page.url().replace(/\\/$/,'')+'/',{waitUntil:'domcontentloaded'}).catch(()=>{});
  await page.waitForFunction(()=>globalThis.HabitAppReady && typeof globalThis.HabitAppReady.then==='function',{timeout:45000});
  await page.evaluate(()=>globalThis.HabitAppReady);
  await page.evaluate(async({count,size,passphrase})=>{
    const storage=globalThis.__HT_TEST_API__?.storage;
    if(!storage || storage.backend!=='indexeddb') throw new Error('Benchmark requires the production IndexedDB backend');
    const payload='x'.repeat(size);
    for(let index=0;index<count;index++){
      const key='ht:benchmark:vault:'+String(index).padStart(8,'0');
      storage.setItem(key,JSON.stringify({fixture:'synthetic-only',index,payload}));
    }
    await storage.flush();
    await storage.enableEncryption(passphrase);
    await storage.flush();
  },{count:recordCount,size:payloadBytes,passphrase:PASSPHRASE});
}

async function measureUnlock(browser,origin,recordCount,payloadBytes){
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(60000);
  await installInstrumentation(context);
  try{
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#vault-unlock',{state:'visible',timeout:45000});
    const started=await page.evaluate(()=>performance.now());
    await page.locator('#vault-unlock-passphrase').fill(PASSPHRASE);
    await page.getByRole('button',{name:'Unlock Habit Tracker'}).click();
    await page.evaluate(()=>globalThis.HabitAppReady);
    const result=await page.evaluate(start=>{
      const metrics=globalThis.__HT_VAULT_BENCHMARK__;
      return {
        unlockToReadyMs:performance.now()-start,
        getAll:summarize(metrics.getAllMs),
        deriveKey:summarize(metrics.deriveKeyMs),
        decrypt:summarize(metrics.decryptMs),
        encrypt:summarize(metrics.encryptMs)
      };
      function summarize(values){
        if(!values.length) return {count:0,totalMs:0,medianMs:null,maxMs:null};
        const sorted=values.slice().sort((a,b)=>a-b);
        const middle=Math.floor(sorted.length/2);
        return {
          count:values.length,
          totalMs:Math.round(values.reduce((sum,value)=>sum+value,0)*10)/10,
          medianMs:Math.round((sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2)*10)/10,
          maxMs:Math.round(Math.max(...values)*10)/10
        };
      }
    },started);
    return result;
  }finally{
    await context.close();
  }
}

async function runBenchmark(config=readConfig()){
  const port=await reservePort();
  const origin='http://127.0.0.1:'+port;
  const server=spawn(process.env.PYTHON||'python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:process.cwd(),stdio:'ignore'});
  let browser;
  try{
    await waitForServer(origin,server);
    browser=await chromium.launch({headless:true});
    const results=[];
    for(const recordCount of config.recordCounts){
      const samples=[];
      for(let sample=0;sample<config.samples;sample++){
        const context=await browser.newContext({serviceWorkers:'block'});
        const page=await context.newPage();
        try{
          await page.goto(origin,{waitUntil:'domcontentloaded'});
          await page.waitForFunction(()=>globalThis.HabitAppReady && typeof globalThis.HabitAppReady.then==='function',{timeout:45000});
          await page.evaluate(()=>globalThis.HabitAppReady);
          await page.evaluate(async({count,size,passphrase})=>{
            const storage=globalThis.__HT_TEST_API__?.storage;
            if(!storage || storage.backend!=='indexeddb') throw new Error('Benchmark requires the production IndexedDB backend');
            const payload='x'.repeat(size);
            for(let index=0;index<count;index++){
              storage.setItem('ht:benchmark:vault:'+String(index).padStart(8,'0'),
                JSON.stringify({fixture:'synthetic-only',index,payload}));
            }
            await storage.flush();
            await storage.enableEncryption(passphrase);
            await storage.flush();
          },{count:recordCount,size:config.payloadBytes,passphrase:PASSPHRASE});
        }finally{await context.close();}
        samples.push(await measureUnlock(browser,origin,recordCount,config.payloadBytes));
      }
      results.push({
        records:recordCount,
        payloadBytesPerRecord:config.payloadBytes,
        approximatePlaintextBytes:recordCount*config.payloadBytes,
        sampleCount:samples.length,
        medianUnlockToReadyMs:Math.round(median(samples.map(sample=>sample.unlockToReadyMs))*10)/10,
        medians:{
          indexedDbGetAllMs:Math.round(median(samples.map(sample=>sample.getAll.totalMs))*10)/10,
          pbkdf2DeriveKeyMs:Math.round(median(samples.map(sample=>sample.deriveKey.totalMs))*10)/10,
          aesGcmDecryptTotalMs:Math.round(median(samples.map(sample=>sample.decrypt.totalMs))*10)/10
        },
        samples
      });
    }
    return {benchmark:'habit-tracker-encrypted-vault-unlock',browser:'chromium',data:'synthetic-only',kdf:'PBKDF2-HMAC-SHA-256 / 600000 iterations',cipher:'AES-GCM',samplesPerDataset:config.samples,results};
  }finally{
    if(browser) await browser.close();
    server.kill('SIGTERM');
  }
}

async function main(){
  const result=await runBenchmark();
  console.log('Encrypted vault unlock benchmark (synthetic records; Chromium)');
  console.log('Records | Plaintext bytes | IndexedDB getAll ms | PBKDF2 ms | AES-GCM decrypt ms | Unlock-to-ready ms');
  for(const item of result.results){
    console.log([
      String(item.records).padStart(7),
      String(item.approximatePlaintextBytes).padStart(15),
      String(item.medians.indexedDbGetAllMs).padStart(19),
      String(item.medians.pbkdf2DeriveKeyMs).padStart(9),
      String(item.medians.aesGcmDecryptTotalMs).padStart(18),
      String(item.medianUnlockToReadyMs).padStart(20)
    ].join(' | '));
  }
  console.log(JSON.stringify(result,null,2));
}

if(require.main===module){
  main().catch(error=>{console.error('Encrypted vault benchmark failed:',error);process.exitCode=1;});
}

module.exports={DEFAULT_RECORD_COUNTS,MAX_RECORDS,DEFAULT_PAYLOAD_BYTES,parseCounts,boundedInteger,median,readConfig,summarize,runBenchmark};
