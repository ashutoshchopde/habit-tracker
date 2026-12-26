'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function readJson(filePath, label) {
  assert.ok(fs.existsSync(filePath), `${label} must exist at ${path.basename(filePath)}`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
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
    }else if('\\\\^$.*+?()[]{}|'.includes(character)){
      output+='\\\\'+character;
    }else{
      output+=character;
    }
  }
  return new RegExp(output+'
  const pkgPath = path.join(rootDir, 'package.json');
  const lockPath = path.join(rootDir, 'package-lock.json');
  const gitignorePath = path.join(rootDir, '.gitignore');

  const packageJson = readJson(pkgPath, 'package.json');
  const lockfile = readJson(lockPath, 'package-lock.json');

  if (fs.existsSync(gitignorePath)) {
    const gitignore = fs.readFileSync(gitignorePath, 'utf8');
    assert.doesNotMatch(
      gitignore,
      /^\s*\/?(?:package-lock\.json|package\.json|\*-lock\.json|\*lock\.json)\s*(?:#.*)?$/m,
      'package.json and package-lock.json must remain tracked together (not ignored by .gitignore)'
    );
  }

  assert.equal(lockfile.lockfileVersion, 3, 'package-lock.json must use lockfileVersion 3');
  assert.equal(lockfile.name, packageJson.name, 'package-lock.json name must match package.json');
  assert.equal(lockfile.version, packageJson.version, 'package-lock.json version must match package.json');

  assert.ok(lockfile.packages && lockfile.packages[''], 'package-lock.json must contain root package metadata');
  const rootPkg = lockfile.packages[''];
  assert.equal(rootPkg.name, packageJson.name, 'root lockfile entry name must match package.json');
  assert.equal(rootPkg.version, packageJson.version, 'root lockfile entry version must match package.json');

  const pkgDeps = packageJson.dependencies || {};
  const pkgDevDeps = packageJson.devDependencies || {};
  assert.deepEqual(
    rootPkg.dependencies || {},
    pkgDeps,
    'package-lock.json root dependencies must match package.json dependencies'
  );
  assert.deepEqual(
    rootPkg.devDependencies || {},
    pkgDevDeps,
    'package-lock.json root devDependencies must match package.json devDependencies'
  );

  assert.ok(
    typeof pkgDeps.express === 'string' && pkgDeps.express.trim().length > 0,
    'express must remain declared in package.json dependencies'
  );
  assert.equal(
    pkgDevDeps.express,
    undefined,
    'express must not be moved into package.json devDependencies'
  );
  assert.equal(
    (packageJson.optionalDependencies || {}).express,
    undefined,
    'express must not be declared as an optionalDependency'
  );

  for (const depName of Object.keys(pkgDeps)) {
    const packagePath=`node_modules/${depName}`;
    assert.ok(Object.prototype.hasOwnProperty.call(lockfile.packages,packagePath),
      `production dependency "${depName}" must be resolved in package-lock.json`);
    const entry=lockfile.packages[packagePath];
    assert.notEqual(
      entry.dev,
      true,
      `production dependency "${depName}" must not be marked dev: true in package-lock.json`
    );
  }

  for (const devDepName of Object.keys(pkgDevDeps)) {
    const packagePath=`node_modules/${devDepName}`;
    assert.ok(Object.prototype.hasOwnProperty.call(lockfile.packages,packagePath),
      `development dependency "${devDepName}" must be resolved in package-lock.json`);
  }


  const installedPackages=Object.entries(lockfile.packages).filter(([packagePath])=>
    packagePath.startsWith('node_modules/')
  );
  assert.ok(installedPackages.length>0,'lockfile must contain installed package entries');
  for(const [packagePath,entry] of installedPackages){
    assert.ok(entry&&typeof entry==='object'&&!Array.isArray(entry),
      'installed package "'+packagePath+'" must have package metadata');
    assert.notEqual(entry.link,true,
      'installed package "'+packagePath+'" must not be a local link');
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
      ?entry.integrity.trim().split(/\\s+/)
      :[];
    assert.ok(integrityTokens.some(token=>/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(token)),
      'installed package "'+packagePath+'" must have a SHA-512 integrity hash');
  }

  const testScript = (packageJson.scripts || {}).test || '';
  assert.ok(
    testScript.startsWith('npm run test:lockfile && '),
    'package.json "test" script must execute "npm run test:lockfile" before remaining tests'
  );

  return {
    name: packageJson.name,
    version: packageJson.version,
    dependencies: Object.keys(pkgDeps),
    devDependencies: Object.keys(pkgDevDeps),
    transitivePackages: installedPackages.length
  };
}

if (require.main === module) {
  try {
    const summary = verifyLockfile();
    process.stdout.write(
      `Lockfile verified for ${summary.name}@${summary.version} ` +
      `(${summary.dependencies.length} production, ${summary.devDependencies.length} development dependencies).\n`
    );
  } catch (error) {
    process.stderr.write(`Lockfile verification failed: ${error && error.message ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = { verifyLockfile, isIgnoredByGitignore };
);
}

function isIgnoredByGitignore(gitignore,file){
  let ignored=false;
  for(const rawLine of gitignore.split(/\\r?\\n/)){
    let pattern=rawLine.replace(/[ \\t]+$/,'');
    if(!pattern||pattern.startsWith('#')) continue;
    let negated=false;
    if(pattern.startsWith('!')){
      negated=true;
      pattern=pattern.slice(1);
    }else if(pattern.startsWith('\\\\!')||pattern.startsWith('\\\\#')){
      pattern=pattern.slice(1);
    }
    if(!pattern||pattern.endsWith('/')) continue;
    if(pattern.startsWith('/')) pattern=pattern.slice(1);
    const candidate=pattern.includes('/')?file:path.posix.basename(file);
    if(globToRegExp(pattern).test(candidate)) ignored=!negated;
  }
  return ignored;
}

function verifyLockfile(rootDir = path.resolve(__dirname, '..')) {
  const pkgPath = path.join(rootDir, 'package.json');
  const lockPath = path.join(rootDir, 'package-lock.json');
  const gitignorePath = path.join(rootDir, '.gitignore');

  const packageJson = readJson(pkgPath, 'package.json');
  const lockfile = readJson(lockPath, 'package-lock.json');

  if (fs.existsSync(gitignorePath)) {
    const gitignore = fs.readFileSync(gitignorePath, 'utf8');
    assert.doesNotMatch(
      gitignore,
      /^\s*\/?(?:package-lock\.json|package\.json|\*-lock\.json|\*lock\.json)\s*(?:#.*)?$/m,
      'package.json and package-lock.json must remain tracked together (not ignored by .gitignore)'
    );
  }

  assert.equal(lockfile.lockfileVersion, 3, 'package-lock.json must use lockfileVersion 3');
  assert.equal(lockfile.name, packageJson.name, 'package-lock.json name must match package.json');
  assert.equal(lockfile.version, packageJson.version, 'package-lock.json version must match package.json');

  assert.ok(lockfile.packages && lockfile.packages[''], 'package-lock.json must contain root package metadata');
  const rootPkg = lockfile.packages[''];
  assert.equal(rootPkg.name, packageJson.name, 'root lockfile entry name must match package.json');
  assert.equal(rootPkg.version, packageJson.version, 'root lockfile entry version must match package.json');

  const pkgDeps = packageJson.dependencies || {};
  const pkgDevDeps = packageJson.devDependencies || {};
  assert.deepEqual(
    rootPkg.dependencies || {},
    pkgDeps,
    'package-lock.json root dependencies must match package.json dependencies'
  );
  assert.deepEqual(
    rootPkg.devDependencies || {},
    pkgDevDeps,
    'package-lock.json root devDependencies must match package.json devDependencies'
  );

  assert.ok(
    typeof pkgDeps.express === 'string' && pkgDeps.express.trim().length > 0,
    'express must remain declared in package.json dependencies'
  );
  assert.equal(
    pkgDevDeps.express,
    undefined,
    'express must not be moved into package.json devDependencies'
  );
  assert.equal(
    (packageJson.optionalDependencies || {}).express,
    undefined,
    'express must not be declared as an optionalDependency'
  );

  for (const depName of Object.keys(pkgDeps)) {
    const entry = lockfile.packages[`node_modules/${depName}`];
    assert.ok(entry, `production dependency "${depName}" must be resolved in package-lock.json`);
    assert.notEqual(
      entry.dev,
      true,
      `production dependency "${depName}" must not be marked dev: true in package-lock.json`
    );
  }

  for (const devDepName of Object.keys(pkgDevDeps)) {
    const entry = lockfile.packages[`node_modules/${devDepName}`];
    assert.ok(entry, `development dependency "${devDepName}" must be resolved in package-lock.json`);
  }

  const testScript = (packageJson.scripts || {}).test || '';
  assert.ok(
    testScript.startsWith('npm run test:lockfile && '),
    'package.json "test" script must execute "npm run test:lockfile" before remaining tests'
  );

  return {
    name: packageJson.name,
    version: packageJson.version,
    dependencies: Object.keys(pkgDeps),
    devDependencies: Object.keys(pkgDevDeps)
  };
}

if (require.main === module) {
  try {
    const summary = verifyLockfile();
    process.stdout.write(
      `Lockfile verified for ${summary.name}@${summary.version} ` +
      `(${summary.dependencies.length} production, ${summary.devDependencies.length} development dependencies).\n`
    );
  } catch (error) {
    process.stderr.write(`Lockfile verification failed: ${error && error.message ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = { verifyLockfile };
