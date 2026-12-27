'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function readJson(filePath,label){
  assert.ok(fs.existsSync(filePath),label+' must exist at '+path.basename(filePath));
  return JSON.parse(fs.readFileSync(filePath,'utf8'));
}

function readBunLock(filePath){
  assert.ok(fs.existsSync(filePath),'bun.lock must exist at '+path.basename(filePath));
  const source=fs.readFileSync(filePath,'utf8');
  try{
    // Bun v2 writes JSON with trailing commas. Strip only syntactic trailing
    // commas before parsing so string contents are not rewritten.
    return JSON.parse(source.replace(/,\s*([}\]])/g,'$1'));
  }catch(error){
    assert.fail('bun.lock must be a valid Bun v2 lockfile: '+error.message);
  }
}

function verifyBunDirectDependency(depName,bunPackages,npmPackages){
  const npmEntry=npmPackages['node_modules/'+depName];
  assert.ok(npmEntry&&typeof npmEntry.version==='string',
    'npm lockfile must resolve direct dependency "'+depName+'"');
  const bunEntry=bunPackages[depName];
  assert.ok(Array.isArray(bunEntry),
    'Bun lockfile must resolve direct dependency "'+depName+'"');
  assert.equal(bunEntry[0],depName+'@'+npmEntry.version,
    'Bun direct dependency "'+depName+'" version must match npm package-lock.json');
  assert.equal(bunEntry[3],npmEntry.integrity,
    'Bun direct dependency "'+depName+'" SHA-512 integrity must match npm package-lock.json');
}

function npmPackageName(packagePath){
  const nestedPath=packagePath.slice('node_modules/'.length).split('/node_modules/').at(-1);
  const parts=nestedPath.split('/');
  return parts[0].startsWith('@')?parts.slice(0,2).join('/'):parts[0];
}

function verifyBunPackageGraph(bunPackages,npmInstalledPackages){
  const bunIdentities=new Set();
  const npmIdentities=new Set();
  for(const [key,entry] of Object.entries(bunPackages)){
    assert.ok(Array.isArray(entry)&&typeof entry[0]==='string',
      'Bun lock package "'+key+'" must declare a name and version');
    assert.ok(typeof entry[3]==='string'&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry[3]),
      'Bun lock package "'+key+'" must have a SHA-512 integrity hash');
    bunIdentities.add(entry[0]+'\\0'+entry[3]);
  }
  for(const [packagePath,entry] of npmInstalledPackages){
    const name=npmPackageName(packagePath);
    const identity=name+'@'+entry.version+'\\0'+entry.integrity;
    npmIdentities.add(identity);
    assert.ok(bunIdentities.has(identity),
      'Bun lockfile must include npm package "'+name+'@'+entry.version+
      '" with the same SHA-512 integrity hash');
  }
  for(const [key,entry] of Object.entries(bunPackages)){
    assert.ok(npmIdentities.has(entry[0]+'\\0'+entry[3]),
      'Bun lock package "'+key+'" must not introduce a package absent from package-lock.json');
  }
}

function globToRegExp(pattern){
  let output='^';
  for(let index=0;index<pattern.length;index++){
    const character=pattern[index];
    if(character==='*'){
      if(pattern[index+1]==='*'){
        index++;
        if(pattern[index+1]==='/'){
          index++;
          output+='(?:.*/)?';
        }else{
          output+='.*';
        }
      }else{
        output+='[^/]*';
      }
    }else if(character==='?'){
      output+='[^/]';
    }else if(character==='['){
      const close=pattern.indexOf(']',index+1);
      if(close>index){
        output+=pattern.slice(index,close+1);
        index=close;
      }else{
        output+='\\[';
      }
    }else if('\\^$.*+?()[]{}|'.includes(character)){
      output+='\\'+character;
    }else{
      output+=character;
    }
  }
  return new RegExp(output+'$');
}

function isIgnoredByGitignore(gitignore,file){
  let ignored=false;
  for(const rawLine of gitignore.split(/\r?\n/)){
    let pattern=rawLine.replace(/[ \t]+$/,'');
    if(!pattern||pattern.startsWith('#')) continue;
    let negated=false;
    if(pattern.startsWith('!')){
      negated=true;
      pattern=pattern.slice(1);
    }else if(pattern.startsWith('\\!')||pattern.startsWith('\\#')){
      pattern=pattern.slice(1);
    }
    if(!pattern||pattern.endsWith('/')) continue;
    if(pattern.startsWith('/')) pattern=pattern.slice(1);
    const candidate=pattern.includes('/')?file:path.posix.basename(file);
    if(globToRegExp(pattern).test(candidate)) ignored=!negated;
  }
  return ignored;
}

function verifyLockfile(rootDir=path.resolve(__dirname,'..')){
  const pkgPath=path.join(rootDir,'package.json');
  const lockPath=path.join(rootDir,'package-lock.json');
  const bunLockPath=path.join(rootDir,'bun.lock');
  const gitignorePath=path.join(rootDir,'.gitignore');
  const packageJson=readJson(pkgPath,'package.json');
  const lockfile=readJson(lockPath,'package-lock.json');
  const bunLock=readBunLock(bunLockPath);

  if(fs.existsSync(gitignorePath)){
    const gitignore=fs.readFileSync(gitignorePath,'utf8');
    for(const filename of ['package.json','package-lock.json','bun.lock']){
      assert.equal(isIgnoredByGitignore(gitignore,filename),false,
        filename+' must remain tracked and must not be ignored by .gitignore patterns');
    }
  }

  assert.equal(lockfile.lockfileVersion,3,'package-lock.json must use lockfileVersion 3');
  assert.equal(lockfile.name,packageJson.name,'package-lock.json name must match package.json');
  assert.equal(lockfile.version,packageJson.version,'package-lock.json version must match package.json');
  assert.ok(lockfile.packages&&Object.prototype.hasOwnProperty.call(lockfile.packages,''),
    'package-lock.json must contain root package metadata');
  const rootPkg=lockfile.packages[''];
  const lifecycleScripts=['preinstall','install','postinstall','prepare'];
  for(const scriptName of lifecycleScripts){
    assert.equal(packageJson.scripts&&packageJson.scripts[scriptName],undefined,
      'package.json must not define installation lifecycle script '+scriptName);
  }
  assert.equal(rootPkg.name,packageJson.name,'root lockfile entry name must match package.json');
  assert.equal(rootPkg.version,packageJson.version,'root lockfile entry version must match package.json');

  const pkgDeps=packageJson.dependencies||{};
  const pkgDevDeps=packageJson.devDependencies||{};
  assert.deepEqual(rootPkg.dependencies||{},pkgDeps,
    'package-lock.json root dependencies must match package.json dependencies');
  assert.deepEqual(rootPkg.devDependencies||{},pkgDevDeps,
    'package-lock.json root devDependencies must match package.json devDependencies');
  assert.ok(typeof pkgDeps.express==='string'&&pkgDeps.express.trim().length>0,
    'express must remain declared in package.json dependencies');
  assert.equal(pkgDevDeps.express,undefined,
    'express must not be moved into package.json devDependencies');
  assert.equal((packageJson.optionalDependencies||{}).express,undefined,
    'express must not be declared as an optionalDependency');

  const packages=lockfile.packages;
  for(const depName of Object.keys(pkgDeps)){
    const packagePath='node_modules/'+depName;
    assert.ok(Object.prototype.hasOwnProperty.call(packages,packagePath),
      'production dependency "'+depName+'" must be resolved in package-lock.json');
    assert.notEqual(packages[packagePath].dev,true,
      'production dependency "'+depName+'" must not be marked dev: true in package-lock.json');
  }
  for(const depName of Object.keys(pkgDevDeps)){
    const packagePath='node_modules/'+depName;
    assert.ok(Object.prototype.hasOwnProperty.call(packages,packagePath),
      'development dependency "'+depName+'" must be resolved in package-lock.json');
  }

  assert.equal(bunLock.lockfileVersion,2,'bun.lock must use lockfileVersion 2');
  assert.ok(bunLock.workspaces&&Object.prototype.hasOwnProperty.call(bunLock.workspaces,''),
    'bun.lock must contain root workspace metadata');
  const bunRoot=bunLock.workspaces[''];
  assert.ok(!Array.isArray(bunRoot.trustedDependencies)||bunRoot.trustedDependencies.length===0,
    'bun.lock must not authorize trusted dependency lifecycle scripts');
  assert.ok(!Array.isArray(bunLock.trustedDependencies)||bunLock.trustedDependencies.length===0,
    'bun.lock must not authorize top-level trusted dependency lifecycle scripts');
  assert.equal(bunRoot.name,packageJson.name,'bun.lock root workspace name must match package.json');
  assert.deepEqual(bunRoot.dependencies||{},pkgDeps,
    'bun.lock root dependencies must match package.json dependencies');
  assert.deepEqual(bunRoot.devDependencies||{},pkgDevDeps,
    'bun.lock root devDependencies must match package.json devDependencies');

  const bunPackages=bunLock.packages||{};
  for(const depName of [...Object.keys(pkgDeps),...Object.keys(pkgDevDeps)]){
    verifyBunDirectDependency(depName,bunPackages,packages);
  }

  const installedPackages=Object.entries(packages).filter(([packagePath])=>
    packagePath.startsWith('node_modules/')
  );
  assert.ok(installedPackages.length>0,'lockfile must contain installed package entries');
  for(const [packagePath,entry] of installedPackages){
    assert.ok(entry&&typeof entry==='object'&&!Array.isArray(entry),
      'installed package "'+packagePath+'" must have package metadata');
    assert.notEqual(entry.link,true,
      'installed package "'+packagePath+'" must not be a local link');
    assert.notEqual(entry.hasInstallScript,true,
      'installed package "'+packagePath+'" must not introduce install lifecycle scripts');
    assert.ok(typeof entry.resolved==='string',
      'installed package "'+packagePath+'" must declare a registry URL');
    let resolved;
    try{resolved=new URL(entry.resolved);}catch(_error){
      assert.fail('installed package "'+packagePath+'" has an invalid resolved URL');
    }
    assert.equal(resolved.protocol,'https:',
      'installed package "'+packagePath+'" must use HTTPS');
    assert.equal(resolved.hostname,'registry.npmjs.org',
      'installed package "'+packagePath+'" must resolve from registry.npmjs.org');
    assert.equal(resolved.username,'','registry URLs must not embed credentials');
    assert.equal(resolved.password,'','registry URLs must not embed credentials');
    assert.equal(resolved.port,'','registry URLs must use the standard HTTPS port');
    const integrityTokens=typeof entry.integrity==='string'
      ?entry.integrity.trim().split(/\s+/)
      :[];
    assert.ok(integrityTokens.some(token=>/^sha512-[A-Za-z0-9+/]{86}==$/.test(token)),
      'installed package "'+packagePath+'" must have a SHA-512 integrity hash');
  }
  verifyBunPackageGraph(bunPackages,installedPackages);

  const testScript=(packageJson.scripts||{}).test||'';
  assert.ok(testScript.startsWith('npm run test:lockfile && '),
    'package.json "test" script must execute "npm run test:lockfile" before remaining tests');

  return {
    name:packageJson.name,
    version:packageJson.version,
    dependencies:Object.keys(pkgDeps),
    devDependencies:Object.keys(pkgDevDeps),
    transitivePackages:installedPackages.length,
    bunPackages:Object.keys(bunPackages).length
  };
}

if(require.main===module){
  try{
    const summary=verifyLockfile();
    process.stdout.write(
      'Lockfile verified for '+summary.name+'@'+summary.version+' '+
      '('+summary.dependencies.length+' production, '+summary.devDependencies.length+
      ' development dependencies, '+summary.transitivePackages+' integrity-verified packages).\n'
    );
  }catch(error){
    process.stderr.write('Lockfile verification failed: '+
      (error&&error.message?error.message:String(error))+'\n');
    process.exitCode=1;
  }
}

module.exports={verifyLockfile,isIgnoredByGitignore,verifyBunDirectDependency,verifyBunPackageGraph};
