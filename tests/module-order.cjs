'use strict';

const fs = require('node:fs');
const path = require('node:path');

function readModuleOrder(rootDir){
  const filename=path.join(rootDir,'app-entry.js');
  const source=fs.readFileSync(filename,'utf8');
  return [...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]\s*;/gm)]
    .map(match=>match[1]);
}

function moduleOrderIndex(imports,source){
  const specifier=source.startsWith('./') ? source : './' + source;
  return imports.indexOf(specifier);
}

module.exports={readModuleOrder,moduleOrderIndex};
