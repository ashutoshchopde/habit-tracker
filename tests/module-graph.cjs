'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { discoverStaticModuleGraph } = require('../scripts/module-graph.cjs');
const { discoverAssets, assetFingerprint, buildPwa } = require('../scripts/build-pwa.cjs');

function createFixture(){
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'habit-tracker-module-graph-'));
  fs.mkdirSync(path.join(root,'src','features'),{recursive:true});
  fs.writeFileSync(path.join(root,'index.html'),
    '<!doctype html><html><head><script type="module" src="./src/app-entry.js"></script></head><body></body></html>');
  fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({name:'module-fixture',version:'1.2.3'}));
  fs.writeFileSync(path.join(root,'sw.js'),
    "const CACHE = 'habit-tracker-source';\nconst NAVIGATION_TIMEOUT_MS = 1800;\nconst ASSETS = [];\n");
  fs.writeFileSync(path.join(root,'src','app-entry.js'),[
    "import { featureValue } from './features/feature.js';",
    "export { sharedValue } from './shared.js';",
    'export const appValue = featureValue;'
  ].join('\n'));
  fs.writeFileSync(path.join(root,'src','features','feature.js'),[
    "import { sharedValue } from '../../src/shared.js';",
    "import './helper.mjs';",
    "import '../../src/app-entry.js';",
    'export const featureValue = sharedValue + 1;'
  ].join('\n'));
  fs.writeFileSync(path.join(root,'src','features','helper.mjs'),'export const helperValue = true;\n');
  fs.writeFileSync(path.join(root,'src','shared.js'),[
    '/* This comment must not create an import edge: import "./missing-comment.js"; */',
    'const example = "import ./missing-string.js";',
    "import './features/feature.js';",
    'export const sharedValue = 41 + example.length - example.length;'
  ].join('\n'));
  fs.mkdirSync(path.join(root,'downloads'),{recursive:true});
  fs.writeFileSync(path.join(root,'downloads','InstallWidgets.js'),
    ['// Variables used by Scriptable.', 'await main();', ''].join('\n'));
  return root;
}

function withFixture(callback){
  const root = createFixture();
  try { callback(root); }
  finally { fs.rmSync(root,{recursive:true,force:true}); }
}

test('module graph follows static imports and re-exports, deduplicates cycles, and ignores comments/strings',()=>{
  withFixture(root=>{
    const modules=discoverStaticModuleGraph(root,['./src/app-entry.js']);
    assert.deepEqual(modules,[
      './src/app-entry.js',
      './src/features/feature.js',
      './src/features/helper.mjs',
      './src/shared.js'
    ]);
  });
});

test('PWA asset discovery includes every transitive module and build fingerprints those files',()=>{
  withFixture(root=>{
    const assets=discoverAssets(root);
    for(const expected of [
      './index.html','./sw.js','./src/app-entry.js','./src/features/feature.js',
      './src/features/helper.mjs','./src/shared.js'
    ]){
      assert.ok(assets.includes(expected),'module graph must include ' + expected);
    }
    const firstFingerprint=assetFingerprint(root,assets);
    fs.writeFileSync(path.join(root,'src','features','helper.mjs'),'export const helperValue = false;\n');
    const nextAssets=discoverAssets(root);
    const nextFingerprint=assetFingerprint(root,nextAssets);
    assert.notEqual(nextFingerprint,firstFingerprint,
      'changing a transitive module must change the Service Worker cache fingerprint');

    const output=path.join(root,'_site');
    const build=buildPwa({rootDir:root,outputDir:output});
    assert.ok(build.assets.includes('./src/features/helper.mjs'));
    const generatedWorker=fs.readFileSync(path.join(output,'sw.js'),'utf8');
    assert.match(generatedWorker,/\.\/src\/features\/helper\.mjs/);
    assert.ok(fs.existsSync(path.join(output,'src','features','helper.mjs')));
  });
});

test('module graph rejects remote, bare, absolute, query and fragment specifiers',()=>{
  const unsupported=[
    "import 'https://example.com/remote.js';",
    "import 'shared-package';",
    "import '/root-module.js';",
    "import './local.js?v=2';",
    "import './local.js#fragment';"
  ];
  for(const source of unsupported){
    withFixture(root=>{
      fs.writeFileSync(path.join(root,'src','app-entry.js'),source);
      assert.throws(
        ()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),
        /relative|site root|query|fragment|specifier|absolute/i,
        source
      );
    });
  }
});

test('literal dynamic imports stay deferred at runtime and are included in the offline precache graph',()=>{
  withFixture(root=>{
    fs.writeFileSync(path.join(root,'src','app-entry.js'),"const load = () => import('./lazy.js');\n");
    fs.writeFileSync(path.join(root,'src','lazy.js'),"import './shared.js';\nexport const lazyValue=true;\n");
    const modules=discoverStaticModuleGraph(root,['./src/app-entry.js']);
    assert.deepEqual(modules,[
      './src/app-entry.js',
      './src/features/feature.js',
      './src/features/helper.mjs',
      './src/lazy.js',
      './src/shared.js'
    ]);
    const assets=discoverAssets(root);
    assert.ok(assets.includes('./src/lazy.js'),
      'the lazy module must be precached without being statically executed');
    const output=path.join(root,'_site');
    const build=buildPwa({rootDir:root,outputDir:output});
    assert.ok(build.assets.includes('./src/lazy.js'));
    const worker=fs.readFileSync(path.join(output,'sw.js'),'utf8');
    assert.match(worker,/\\.\\/src\\/lazy\\.js/);
    assert.ok(fs.existsSync(path.join(output,'src','lazy.js')));

    fs.writeFileSync(path.join(root,'src','app-entry.js'),"const load = path => import(path);\n");
    assert.throws(()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),/string-literal module specifier/);
  });
});

test('module graph rejects missing imports and root-escaping paths',()=>{
  withFixture(root=>{
    fs.writeFileSync(path.join(root,'src','app-entry.js'),"import './missing.js';\n");
    assert.throws(()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),/does not exist/);
  });
  withFixture(root=>{
    fs.writeFileSync(path.join(root,'src','app-entry.js'),"import '../../../outside.js';\n");
    assert.throws(()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),/escapes the site root/);
  });
});

test('module graph rejects a symlink whose target escapes the site root',()=>{
  withFixture(root=>{
    const outside=path.join(os.tmpdir(),'habit-tracker-module-graph-outside-' + process.pid + '.js');
    fs.writeFileSync(outside,'export const outside = true;\n');
    try {
      fs.symlinkSync(outside,path.join(root,'src','outside.js'));
      fs.writeFileSync(path.join(root,'src','app-entry.js'),"import './outside.js';\n");
      assert.throws(()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),/symlink resolves outside/);
    } finally {
      fs.rmSync(outside,{force:true});
    }
  });
});

test('module graph rejects inline, remote, absolute or query-bearing module entry points',()=>{
  for(const entry of ['app-entry.js','../app-entry.js','https://example.com/app.js','./app.js?x=1','./app.js#anchor']){
    withFixture(root=>{
      assert.throws(()=>discoverStaticModuleGraph(root,[entry]),/relative|site root|query|fragment|specifier/i);
    });
  }
});

test('module graph rejects DEL and C1 control characters in import specifiers',()=>{
  for(const codePoint of [0x7f,0x80,0x9f]){
    withFixture(root=>{
      const escaped=codePoint.toString(16).padStart(4,'0');
      fs.writeFileSync(path.join(root,'src','app-entry.js'),
        "import './local\\"+"u"+escaped+".js';\n");
      assert.throws(
        ()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),
        /must not contain whitespace, query, fragment, percent encoding or backslashes/
      );
    });
  }
});

test('module graph rejects ASTs deeper than its bounded traversal limit',()=>{
  withFixture(root=>{
    const depth=300;
    const nested='const deep = '+'['.repeat(depth)+'0'+']'.repeat(depth)+';\n';
    fs.writeFileSync(path.join(root,'src','app-entry.js'),nested);
    assert.throws(
      ()=>discoverStaticModuleGraph(root,['./src/app-entry.js']),
      /maximum AST depth/
    );
  });
});

