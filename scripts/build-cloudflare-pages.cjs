'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {buildPwa}=require('./build-pwa.cjs');

const DEFAULT_ROOT=path.resolve(__dirname,'..');
const SOURCE_HEADERS='hosting/cloudflare/_headers';

function isPathWithin(root,candidate){
  const relative=path.relative(root,candidate);
  return relative===''||
    (relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative));
}

function resolveRegularFileWithinRoot(root,relative){
  const candidate=path.resolve(root,relative);
  if(!isPathWithin(root,candidate)){
    throw new Error('Cloudflare hosting asset escaped the repository root: '+relative);
  }
  let real;
  try{
    real=fs.realpathSync(candidate);
  }catch(error){
    throw new Error('Cloudflare Pages response-header file is missing: '+relative,{cause:error});
  }
  if(!isPathWithin(root,real)){
    throw new Error('Cloudflare Pages response-header file resolves outside the repository root.');
  }
  if(!fs.statSync(real).isFile()){
    throw new Error('Cloudflare Pages response-header path is not a regular file.');
  }
  return real;
}

function buildCloudflarePages(options={}){
  const root=fs.realpathSync(path.resolve(options.rootDir||DEFAULT_ROOT));
  const output=path.join(root,'_site');
  const result=buildPwa({rootDir:root,outputDir:output});
  const source=resolveRegularFileWithinRoot(root,SOURCE_HEADERS);
  const target=path.join(result.outputDir,'_headers');
  fs.copyFileSync(source,target);
  const written=fs.readFileSync(target,'utf8');
  const expected=fs.readFileSync(source,'utf8');
  if(written!==expected){
    throw new Error('Cloudflare Pages response-header file was not copied exactly.');
  }
  return Object.freeze({...result,headersFile:target});
}

if(require.main===module){
  try{
    const result=buildCloudflarePages();
    process.stdout.write(
      'Built '+result.assets.length+' app-shell assets into '+result.outputDir+
      '\\nCloudflare Pages response headers: '+result.headersFile+'\\n'
    );
  }catch(error){
    process.stderr.write((error.stack||String(error))+'\\n');
    process.exitCode=1;
  }
}

module.exports={buildCloudflarePages,resolveRegularFileWithinRoot,isPathWithin};
