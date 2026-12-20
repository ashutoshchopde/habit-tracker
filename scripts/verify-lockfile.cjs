'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function readJson(filePath, label) {
  assert.ok(fs.existsSync(filePath), `${label} must exist at ${path.basename(filePath)}`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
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
