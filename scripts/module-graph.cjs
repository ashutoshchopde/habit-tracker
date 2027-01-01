'use strict';

const fs = require('node:fs');
const path = require('node:path');
const espree = require('espree');

const MODULE_EXTENSION = /\.(?:js|mjs)$/;
const MAX_AST_DEPTH = 512;

function describeLocation(filename,location){
  if(!location || !location.start) return filename;
  return filename + ':' + location.start.line + ':' + location.start.column;
}

function fail(filename,location,message){
  throw new Error(describeLocation(filename,location) + ': ' + message);
}

function assertRelativeSpecifier(specifier,filename,location){
  if(typeof specifier !== 'string' || !specifier || specifier !== specifier.trim()){
    fail(filename,location,'module specifier must be a non-empty relative path');
  }
  if(!specifier.startsWith('./') && !specifier.startsWith('../')){
    fail(filename,location,'only relative same-origin module imports are supported: ' + specifier);
  }
  // eslint-disable-next-line no-control-regex -- Explicitly reject control characters and path/query separators in untrusted module specifiers.
  if(/[\u0000-\u0020\u007f-\u009f?#%\\]/.test(specifier)){
    fail(filename,location,'module imports must not contain whitespace, query, fragment, percent encoding or backslashes: ' + specifier);
  }
  if(!MODULE_EXTENSION.test(specifier)){
    fail(filename,location,'module imports must include an explicit .js or .mjs extension: ' + specifier);
  }
}

function normalizeEntryPoint(entryPoint){
  assertRelativeSpecifier(entryPoint,'<module entry>',null);
  if(!entryPoint.startsWith('./')){
    fail('<module entry>',null,'HTML module entry points must be rooted beneath the site root: ' + entryPoint);
  }
  const normalized = path.posix.normalize(entryPoint.slice(2));
  if(!normalized || normalized === '.' || normalized === '..' ||
      normalized.startsWith('../') || path.posix.isAbsolute(normalized)){
    fail('<module entry>',null,'module entry point escapes the site root: ' + entryPoint);
  }
  if(!MODULE_EXTENSION.test(normalized)){
    fail('<module entry>',null,'module entry point must end in .js or .mjs: ' + entryPoint);
  }
  return './' + normalized;
}

function resolveImport(importer,specifier,location){
  assertRelativeSpecifier(specifier,importer,location);
  const importerDirectory = path.posix.dirname(importer.slice(2));
  const normalized = path.posix.normalize(path.posix.join(importerDirectory,specifier));
  if(!normalized || normalized === '.' || normalized === '..' ||
      normalized.startsWith('../') || path.posix.isAbsolute(normalized)){
    fail(importer,location,'module import escapes the site root: ' + specifier);
  }
  if(!MODULE_EXTENSION.test(normalized)){
    fail(importer,location,'module import must resolve to a .js or .mjs file: ' + specifier);
  }
  return './' + normalized;
}

function resolveFile(root,asset){
  const filename = path.resolve(root,asset.slice(2));
  const relative = path.relative(root,filename);
  if(!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)){
    fail(asset,null,'module path escapes the site root');
  }
  if(!fs.existsSync(filename)){
    fail(asset,null,'referenced module does not exist');
  }
  let realFilename;
  try {
    realFilename = fs.realpathSync(filename);
  } catch(error){
    fail(asset,null,'unable to resolve module file: ' + error.message);
  }
  const realRelative = path.relative(root,realFilename);
  if(!realRelative || realRelative === '..' || realRelative.startsWith('..' + path.sep) || path.isAbsolute(realRelative)){
    fail(asset,null,'module symlink resolves outside the site root');
  }
  if(!fs.statSync(realFilename).isFile()){
    fail(asset,null,'module reference does not resolve to a file');
  }
  return realFilename;
}

function collectStaticImports(ast,filename){
  const specifiers = [];
  const pending = [{node:ast,depth:0}];
  while(pending.length){
    const current=pending.pop();
    const node=current.node;
    if(!node||typeof node!=='object') continue;
    if(current.depth>MAX_AST_DEPTH){
      fail(filename,node.loc,'module syntax exceeds the maximum AST depth of '+MAX_AST_DEPTH);
    }
    if(Array.isArray(node)){
      for(let index=node.length-1;index>=0;index--){
        pending.push({node:node[index],depth:current.depth+1});
      }
      continue;
    }
    if(node.type==='ImportExpression'){
      if(!node.source || node.source.type!=='Literal' || typeof node.source.value!=='string'){
        fail(filename,node.loc,'dynamic imports must use a string-literal module specifier');
      }
      if(node.options){
        fail(filename,node.loc,'dynamic imports with import options are not supported by the offline module graph');
      }
      // Literal dynamic imports stay deferred at runtime but are included in
      // the generated precache graph, keeping these routes available offline.
      specifiers.push({value:node.source.value,location:node.source.loc});
    }
    if(node.type==='ImportDeclaration'||
        node.type==='ExportNamedDeclaration'||
        node.type==='ExportAllDeclaration'){
      if(node.source){
        if(typeof node.source.value!=='string'){
          fail(filename,node.source.loc,'module dependency must use a string-literal specifier');
        }
        specifiers.push({value:node.source.value,location:node.source.loc});
      }
    }
    for(const [key,value] of Object.entries(node)){
      if(key==='loc'||key==='range') continue;
      if(value&&typeof value==='object'){
        pending.push({node:value,depth:current.depth+1});
      }
    }
  }
  return specifiers;
}

function discoverStaticModuleGraph(rootDir,entryPoints){
  if(!Array.isArray(entryPoints)){
    throw new TypeError('Module graph entry points must be an array');
  }
  const root = fs.realpathSync(path.resolve(rootDir));
  const visited = new Set();

  function visit(asset){
    if(visited.has(asset)) return;
    visited.add(asset);
    const filename = resolveFile(root,asset);
    const source = fs.readFileSync(filename,'utf8');
    let ast;
    try {
      ast = espree.parse(source,{
        ecmaVersion:'latest',
        sourceType:'module',
        loc:true
      });
    } catch(error){
      const location = error.lineNumber
        ? {start:{line:error.lineNumber,column:error.column || 0}}
        : null;
      fail(asset,location,'unable to parse JavaScript module: ' + error.message);
    }
    for(const dependency of collectStaticImports(ast,asset)){
      visit(resolveImport(asset,dependency.value,dependency.location));
    }
  }

  for(const entryPoint of entryPoints){
    visit(normalizeEntryPoint(entryPoint));
  }
  return [...visited].sort((a,b)=>a.localeCompare(b));
}

module.exports = { normalizeEntryPoint, resolveImport, discoverStaticModuleGraph };
