'use strict';

const net = require('node:net');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const DEFAULT_RECORD_COUNTS = '0,1000,5000,10000';
const MAX_RECORDS = 20000;
const MAX_PAYLOAD_BYTES = 16384;

function parseRecordCounts(value = DEFAULT_RECORD_COUNTS){
  const entries = String(value).split(',').map(part => part.trim());
  if(!entries.length || entries.some(entry => !/^\d+$/.test(entry))){
    throw new TypeError('BENCHMARK_RECORD_COUNTS must be comma-separated non-negative integers');
  }
  const counts = entries.map(Number);
  if(counts.some(count => !Number.isSafeInteger(count) || count > MAX_RECORDS)){
    throw new RangeError('Each benchmark record count must be between 0 and ' + MAX_RECORDS);
  }
  if(new Set(counts).size !== counts.length){
    throw new TypeError('BENCHMARK_RECORD_COUNTS must not contain duplicates');
  }
  return counts;
}

function parseBoundedInteger(value, fallback, name, min, max){
  if(value === undefined || value === null || value === '') return fallback;
  if(!/^\d+$/.test(String(value))) throw new TypeError(name + ' must be an integer');
  const parsed = Number(value);
  if(!Number.isSafeInteger(parsed) || parsed < min || parsed > max){
    throw new RangeError(name + ' must be between ' + min + ' and ' + max);
  }
  return parsed;
}

function median(values){
  if(!Array.isArray(values) || values.length === 0 ||
      values.some(value => !Number.isFinite(value) || value < 0)){
    throw new TypeError('median requires a non-empty array of finite non-negative numbers');
  }
  const sorted = values.slice().sort((a,b)=>a-b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function roundMilliseconds(value){
  return value === null || !Number.isFinite(value)
    ? null
    : Math.round(value * 10) / 10;
}

function readConfig(environment = process.env){
  return {
    recordCounts:parseRecordCounts(environment.BENCHMARK_RECORD_COUNTS),
    samples:parseBoundedInteger(environment.BENCHMARK_SAMPLES,3,'BENCHMARK_SAMPLES',1,7),
    payloadBytes:parseBoundedInteger(environment.BENCHMARK_PAYLOAD_BYTES,256,'BENCHMARK_PAYLOAD_BYTES',0,MAX_PAYLOAD_BYTES)
  };
}

async function reservePort(){
  const server = net.createServer();
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const port = server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}

async function waitForServer(url,server){
  const deadline = Date.now() + 15000;
  while(Date.now() < deadline){
    if(server.exitCode !== null){
      throw new Error('Static benchmark server exited unexpectedly');
    }
    try{
      const response = await fetch(url);
      if(response.ok) return;
    }catch(_error){
      // The local server may still be starting.
    }
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw new Error('Timed out waiting for the local benchmark server');
}

async function seedIndexedDb(page,recordCount,payloadBytes){
  await page.evaluate(async({count,payloadLength})=>{
    await new Promise((resolve,reject)=>{
      let request;
      try{
        request=indexedDB.open('habit-tracker-data',1);
      }catch(error){
        reject(error);
        return;
      }
      request.onupgradeneeded=()=>{
        const database=request.result;
        if(!database.objectStoreNames.contains('records')){
          database.createObjectStore('records',{keyPath:'key'});
        }
      };
      request.onerror=()=>reject(request.error || new Error('Could not open benchmark IndexedDB'));
      request.onsuccess=()=>{
        const database=request.result;
        let transaction;
        try{
          transaction=database.transaction('records','readwrite');
        }catch(error){
          database.close();
          reject(error);
          return;
        }
        const store=transaction.objectStore('records');
        const payload='x'.repeat(payloadLength);
        try{
          for(let index=0;index<count;index++){
            const suffix=String(index).padStart(8,'0');
            store.put({
              key:'ht:benchmark:' + suffix,
              value:JSON.stringify({fixture:'synthetic',payload})
            });
          }
        }catch(error){
          try{ transaction.abort(); }catch(_abortError){ /* The write error remains authoritative. */ }
          database.close();
          reject(error);
          return;
        }
        transaction.oncomplete=()=>{
          database.close();
          resolve();
        };
        transaction.onerror=()=>{
          const error=transaction.error || new Error('Could not seed benchmark IndexedDB');
          database.close();
          reject(error);
        };
        transaction.onabort=()=>{
          const error=transaction.error || new Error('Benchmark IndexedDB seed transaction aborted');
          database.close();
          reject(error);
        };
      };
    });
  },{count:recordCount,payloadLength:payloadBytes});
}

async function measureStartup(browser,origin,recordCount,payloadBytes){
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(45000);
  try{
    await page.route('**/__storage_benchmark_seed__',route=>route.fulfill({
      status:200,
      contentType:'text/html; charset=utf-8',
      body:'<!doctype html><html><head><meta charset="utf-8"><title>Storage benchmark seed</title></head><body></body></html>'
    }));
    await page.goto(origin + '/__storage_benchmark_seed__',{waitUntil:'domcontentloaded'});
    await seedIndexedDb(page,recordCount,payloadBytes);
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(
      ()=>window.HabitAppReady && typeof window.HabitAppReady.then==='function',
      null,{timeout:45000}
    );
    await page.evaluate(()=>window.HabitAppReady);
    return await page.evaluate(()=>{
      const navigation=performance.getEntriesByType('navigation')[0];
      const paint=performance.getEntriesByName('first-contentful-paint')[0];
      return {
        firstContentfulPaintMs:paint ? paint.startTime : null,
        domContentLoadedMs:navigation ? navigation.domContentLoadedEventEnd : null,
        loadEventEndMs:navigation ? navigation.loadEventEnd : null,
        appReadyMs:performance.now()
      };
    });
  }finally{
    await context.close();
  }
}

function summarizeSamples(samples){
  const metricNames=[
    'firstContentfulPaintMs',
    'domContentLoadedMs',
    'loadEventEndMs',
    'appReadyMs'
  ];
  const summary={};
  for(const name of metricNames){
    const values=samples.map(sample=>sample[name]).filter(Number.isFinite);
    summary[name]=values.length ? Math.round(median(values)*10)/10 : null;
  }
  return summary;
}

async function runBenchmark(config = readConfig()){
  const port=await reservePort();
  const origin='http://127.0.0.1:' + port;
  const server=spawn(process.env.PYTHON || 'python3',[
    '-m','http.server',String(port),'--bind','127.0.0.1'
  ],{cwd:process.cwd(),stdio:'ignore'});
  let browser;
  try{
    await waitForServer(origin,server);
    browser=await chromium.launch({headless:true});
    const results=[];
    for(const recordCount of config.recordCounts){
      const samples=[];
      for(let sample=0;sample<config.samples;sample++){
        samples.push(await measureStartup(browser,origin,recordCount,config.payloadBytes));
      }
      results.push({
        records:recordCount,
        payloadBytesPerRecord:config.payloadBytes,
        approximatePayloadBytes:recordCount*config.payloadBytes,
        sampleCount:samples.length,
        median:summarizeSamples(samples),
        samples:samples.map(sample=>Object.fromEntries(
          Object.entries(sample).map(([key,value])=>[
            key,value===null || !Number.isFinite(value) ? null : Math.round(value*10)/10
          ])
        ))
      });
    }
    return {
      benchmark:'habit-tracker-indexeddb-startup',
      browser:'chromium',
      data:'synthetic-only',
      samplesPerDataset:config.samples,
      results
    };
  }finally{
    if(browser) await browser.close();
    server.kill('SIGTERM');
  }
}

async function main(){
  const config=readConfig();
  const result=await runBenchmark(config);
  console.log('Habit Tracker IndexedDB startup benchmark (synthetic records; Chromium)');
  console.log('Each row is the median of ' + config.samples + ' isolated browser profiles.');
  console.log('Records | Approx payload | FCP ms | DOM ready ms | App ready ms');
  for(const item of result.results){
    const medianResult=item.median;
    console.log([
      String(item.records).padStart(7),
      String(item.approximatePayloadBytes).padStart(14),
      String(medianResult.firstContentfulPaintMs ?? 'n/a').padStart(7),
      String(medianResult.domContentLoadedMs ?? 'n/a').padStart(13),
      String(medianResult.appReadyMs ?? 'n/a').padStart(13)
    ].join(' | '));
  }
  console.log(JSON.stringify(result,null,2));
}

if(require.main===module){
  main().catch(error=>{
    console.error('Storage benchmark failed:',error);
    process.exitCode=1;
  });
}

module.exports={
  DEFAULT_RECORD_COUNTS,
  MAX_RECORDS,
  MAX_PAYLOAD_BYTES,
  parseRecordCounts,
  parseBoundedInteger,
  readConfig,
  median,
  summarizeSamples,
  runBenchmark
};
