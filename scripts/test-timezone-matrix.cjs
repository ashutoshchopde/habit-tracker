'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const ROOT=path.resolve(__dirname,'..');
const zones=Object.freeze([
  'UTC',
  'Asia/Kolkata',
  'America/Los_Angeles',
  'America/Phoenix',
  'Pacific/Auckland'
]);

function discoverModelTests(rootDir=ROOT){
  const testDirectory=path.join(path.resolve(rootDir),'tests');
  const files=fs.readdirSync(testDirectory,{withFileTypes:true})
    .filter(entry=>entry.isFile()&&
      (/-model\\.cjs$/.test(entry.name)||entry.name==='date-key.cjs'))
    .map(entry=>entry.name)
    .sort();
  if(!files.length) throw new Error('No model/date-key tests were found for the timezone matrix.');
  return files.map(name=>path.posix.join('tests',name));
}

function runMatrix(options={}){
  const rootDir=path.resolve(options.rootDir||ROOT);
  const execute=options.spawnSyncImpl||spawnSync;
  const stdout=options.stdout||process.stdout;
  const stderr=options.stderr||process.stderr;
  const modelTests=discoverModelTests(rootDir);
  const failures=[];

  for(const timezone of zones){
    stdout.write('\\n=== Model test matrix: '+timezone+' ===\\n');
    const result=execute(process.execPath,['--test',...modelTests],{
      cwd:rootDir,
      env:{...process.env,TZ:timezone},
      stdio:'inherit'
    });
    if(result.error){
      stderr.write('Timezone model tests could not start for '+timezone+': '+result.error.message+'\\n');
      failures.push({timezone,reason:'spawn error: '+result.error.message});
      continue;
    }
    if(result.status!==0){
      const reason=result.signal
        ?'terminated by signal '+result.signal
        :'exit status '+String(result.status);
      stderr.write('Timezone model tests failed for '+timezone+' ('+reason+').\\n');
      failures.push({timezone,reason});
    }
  }

  if(failures.length){
    stderr.write('Timezone matrix failures: '+failures.map(item=>item.timezone+' ('+item.reason+')').join('; ')+'\\n');
  }
  return {modelTests,failures};
}

if(require.main===module){
  const result=runMatrix();
  if(result.failures.length) process.exitCode=1;
}

module.exports={ROOT,zones,discoverModelTests,runMatrix};
