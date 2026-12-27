'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {verifyLockfile,isIgnoredByGitignore,verifyBunDirectDependency,verifyBunPackageGraph}=require('../scripts/verify-lockfile.cjs');

const integrity='sha512-'+Buffer.alloc(64,7).toString('base64');
const dependencies={
  express:'^5.0.0',
  'express-rate-limit':'^8.0.0'
};
const devDependencies={espree:'^11.0.0'};

function packageEntry(name,version,dev=false){
  return {
    version,
    resolved:'https://registry.npmjs.org/'+name+'/-/'+name+'-'+version+'.tgz',
    integrity,
    ...(dev?{dev:true}:{})
  };
}

function createFixture(gitignore=''){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'habit-lockfile-fixture-'));
  const packageJson={
    name:'lockfile-fixture',
    version:'1.0.0',
    scripts:{test:'npm run test:lockfile && node --test'},
    dependencies,
    devDependencies
  };
  const packages={
    '':{
      name:packageJson.name,
      version:packageJson.version,
      dependencies,
      devDependencies
    },
    'node_modules/express':packageEntry('express','5.0.0'),
    'node_modules/express/node_modules/transitive-fixture':packageEntry('transitive-fixture','2.0.0'),
    'node_modules/express-rate-limit':packageEntry('express-rate-limit','8.0.0'),
    'node_modules/espree':packageEntry('espree','11.0.0',true)
  };
  const lockfile={
    name:packageJson.name,
    version:packageJson.version,
    lockfileVersion:3,
    requires:true,
    packages
  };
  const bunLock={
    lockfileVersion:2,
    configVersion:1,
    workspaces:{
      "":{
        name:packageJson.name,
        dependencies,
        devDependencies
      }
    },
    packages:{
      express:['express@5.0.0','',{},integrity],
      'express-rate-limit':['express-rate-limit@8.0.0','',{},integrity],
      'transitive-fixture':['transitive-fixture@2.0.0','',{},integrity],
      espree:['espree@11.0.0','',{},integrity]
    }
  };
  fs.writeFileSync(path.join(root,'package.json'),JSON.stringify(packageJson));
  fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
  fs.writeFileSync(path.join(root,'bun.lock'),JSON.stringify(bunLock,null,2));
  if(gitignore) fs.writeFileSync(path.join(root,'.gitignore'),gitignore);
  return {root,packageJson,lockfile,bunLock,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}

function withFixture(callback,gitignore=''){
  const fixture=createFixture(gitignore);
  try{return callback(fixture);}finally{fixture.cleanup();}
}

test('lockfile verifier checks direct and transitive npm packages with SHA-512 integrity',()=>{
  withFixture(({root})=>{
    const summary=verifyLockfile(root);
    assert.equal(summary.name,'lockfile-fixture');
    assert.equal(summary.transitivePackages,4);
  });
});


test('lockfile verifier cross-checks Bun workspace dependencies, versions and integrity against npm',()=>{
  withFixture(({root})=>{
    const summary=verifyLockfile(root);
    assert.equal(summary.bunPackages,4);
  });
});

test('lockfile verifier rejects Bun root dependency drift',()=>{
  withFixture(({root,bunLock})=>{
    delete bunLock.workspaces[''].dependencies['express-rate-limit'];
    fs.writeFileSync(path.join(root,'bun.lock'),JSON.stringify(bunLock,null,2));
    assert.throws(()=>verifyLockfile(root),/bun.lock root dependencies must match/);
  });
});

test('Bun lock graph must include every npm transitive package at the same version and SRI',()=>{
  const bunPackages={
    'transitive-fixture':['transitive-fixture@2.0.0','',{},integrity]
  };
  const npmPackages=[
    ['node_modules/express/node_modules/transitive-fixture',
      packageEntry('transitive-fixture','2.0.0')]
  ];
  assert.doesNotThrow(()=>verifyBunPackageGraph(bunPackages,npmPackages));
  delete bunPackages['transitive-fixture'];
  assert.throws(()=>verifyBunPackageGraph(bunPackages,npmPackages),/must include npm package/);
});

test('Bun lock graph rejects extra packages absent from the npm lock graph',()=>{
  const bunPackages={
    'transitive-fixture':['transitive-fixture@2.0.0','',{},integrity],
    'unexpected-fixture':['unexpected-fixture@1.0.0','',{},integrity]
  };
  const npmPackages=[
    ['node_modules/express/node_modules/transitive-fixture',
      packageEntry('transitive-fixture','2.0.0')]
  ];
  assert.throws(()=>verifyBunPackageGraph(bunPackages,npmPackages),/must not introduce a package absent/);
});

test('Bun lock graph rejects a transitive package with mismatched SHA-512 integrity',()=>{
  const bunPackages={
    'transitive-fixture':['transitive-fixture@2.0.0','',{},'sha512-'+Buffer.alloc(64,8).toString('base64')]
  };
  const npmPackages=[
    ['node_modules/express/node_modules/transitive-fixture',
      packageEntry('transitive-fixture','2.0.0')]
  ];
  assert.throws(()=>verifyBunPackageGraph(bunPackages,npmPackages),/same SHA-512 integrity hash/);
});

test('Bun direct dependency version must match the npm lock entry',()=>{
  const bunPackages={
    'express-rate-limit':['express-rate-limit@8.0.0','',{},integrity]
  };
  const npmPackages={
    'node_modules/express-rate-limit':packageEntry('express-rate-limit','8.0.1')
  };
  assert.throws(
    ()=>verifyBunDirectDependency('express-rate-limit',bunPackages,npmPackages),
    /version must match npm package-lock/
  );
});

test('Bun direct dependency integrity must match the npm lock entry',()=>{
  const bunPackages={
    'express-rate-limit':['express-rate-limit@8.0.0','',{},'sha512-other']
  };
  const npmPackages={
    'node_modules/express-rate-limit':packageEntry('express-rate-limit','8.0.0')
  };
  assert.throws(
    ()=>verifyBunDirectDependency('express-rate-limit',bunPackages,npmPackages),
    /integrity must match npm package-lock/
  );
});

test('lockfile verifier rejects missing transitive integrity hashes',()=>{
  withFixture(({root,lockfile})=>{
    delete lockfile.packages['node_modules/express/node_modules/transitive-fixture'].integrity;
    fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
    assert.throws(()=>verifyLockfile(root),/SHA-512 integrity hash/);
  });
});

test('lockfile verifier restricts every transitive resolved URL to the official HTTPS registry',()=>{
  const invalidUrls=[
    'http://registry.npmjs.org/transitive-fixture/-/transitive-fixture-2.0.0.tgz',
    'https://packages.example.test/transitive-fixture.tgz',
    'git+https://registry.npmjs.org/transitive-fixture.git',
    'file:../transitive-fixture.tgz'
  ];
  for(const resolved of invalidUrls){
    withFixture(({root,lockfile})=>{
      lockfile.packages['node_modules/express/node_modules/transitive-fixture'].resolved=resolved;
      fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
      assert.throws(()=>verifyLockfile(root),/must use HTTPS|registry\.npmjs\.org/);
    });
  }
});

test('lockfile verifier rejects SHA-1-only package integrity',()=>{
  withFixture(({root,lockfile})=>{
    lockfile.packages['node_modules/express/node_modules/transitive-fixture'].integrity='sha1-deadbeef';
    fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
    assert.throws(()=>verifyLockfile(root),/SHA-512 integrity hash/);
  });
});

test('lockfile verifier rejects malformed SHA-512 digest lengths',()=>{
  withFixture(({root,lockfile})=>{
    lockfile.packages['node_modules/express/node_modules/transitive-fixture'].integrity='sha512-short==';
    fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
    assert.throws(()=>verifyLockfile(root),/SHA-512 integrity hash/);
  });
});

test('gitignore matcher detects wildcard and recursive lockfile exclusions',()=>{
  assert.equal(isIgnoredByGitignore('bun.lock\n','bun.lock'),true);
  assert.equal(isIgnoredByGitignore('*.lock\n','bun.lock'),true);
  assert.equal(isIgnoredByGitignore('*.json\n','package.json'),true);
  assert.equal(isIgnoredByGitignore('**/package-lock.json\n','package-lock.json'),true);
  assert.equal(isIgnoredByGitignore('/package.json\n','package.json'),true);
  assert.equal(isIgnoredByGitignore('*.json\n!package.json\n!package-lock.json\n','package.json'),false);
  assert.equal(isIgnoredByGitignore('*.json\n!package.json\n!package-lock.json\n','package-lock.json'),false);
});

test('lockfile verifier rejects wildcard ignores that hide package manifests',()=>{
  withFixture(({root})=>{
    assert.throws(()=>verifyLockfile(root),/must remain tracked/);
  },'*.json\n');
  withFixture(({root})=>{
    assert.throws(()=>verifyLockfile(root),/must remain tracked/);
  },'**/package-lock.json\n');
  withFixture(({root})=>{
    assert.throws(()=>verifyLockfile(root),/must remain tracked/);
  },'bun.lock\n');
});


test('lockfile verifier rejects trusted Bun dependencies and package install scripts',()=>{
  withFixture(({root,bunLock})=>{
    bunLock.workspaces[''].trustedDependencies=['unexpected-fixture'];
    fs.writeFileSync(path.join(root,'bun.lock'),JSON.stringify(bunLock,null,2));
    assert.throws(()=>verifyLockfile(root),/must not authorize trusted dependency/);
  });
  withFixture(({root,lockfile})=>{
    lockfile.packages['node_modules/express'].hasInstallScript=true;
    fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
    assert.throws(()=>verifyLockfile(root),/must not introduce install lifecycle scripts/);
  });
  withFixture(({root,packageJson})=>{
    packageJson.scripts.postinstall='node scripts/untrusted-install.cjs';
    fs.writeFileSync(path.join(root,'package.json'),JSON.stringify(packageJson));
    assert.throws(()=>verifyLockfile(root),/must not define installation lifecycle script postinstall/);
  });
});

test('lockfile verifier rejects registry host spoofing with credentials or suffix domains',()=>{
  for(const resolved of [
    'https://registry.npmjs.org@evil.test/transitive-fixture.tgz',
    'https://registry.npmjs.org.evil.test/transitive-fixture.tgz',
    'https://evil.test/registry.npmjs.org/transitive-fixture.tgz'
  ]){
    withFixture(({root,lockfile})=>{
      lockfile.packages['node_modules/express/node_modules/transitive-fixture'].resolved=resolved;
      fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lockfile));
      assert.throws(()=>verifyLockfile(root),/registry\.npmjs\.org|credentials/);
    });
  }
});
