'use strict';

const fs=require('node:fs');
const path=require('node:path');

function validateDeployedUrl(value){
  if(!value) return '';
  let url;
  try{url=new URL(value);}catch(_error){
    throw new Error('HABIT_TRACKER_URL must be an absolute HTTPS URL or a loopback HTTP URL');
  }
  if(url.username||url.password||url.hash){
    throw new Error('HABIT_TRACKER_URL must not contain credentials or a fragment');
  }
  const isHttps=url.protocol==='https:'&&Boolean(url.hostname);
  const isLoopbackHttp=url.protocol==='http:'&&url.hostname==='127.0.0.1';
  if(!isHttps&&!isLoopbackHttp){
    throw new Error('HABIT_TRACKER_URL must use HTTPS (or HTTP on 127.0.0.1 for local testing)');
  }
  return url.href;
}

function pathError(message,code){
  const error=new Error(message);
  error.code=code;
  return error;
}

function isContained(root,target){
  const relative=path.relative(root,target);
  return relative===''||(relative!=='..'&&
    !relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative));
}

function resolveStaticFile(siteRoot,pathname){
  if(typeof pathname!=='string'||pathname.includes('\0')||pathname.includes('\\')||pathname.includes('%')){
    throw pathError('Invalid static request path','ERR_STATIC_PATH');
  }
  const realRoot=fs.realpathSync(siteRoot);
  const candidate=path.resolve(realRoot,'.'+pathname);
  if(!isContained(realRoot,candidate)){
    throw pathError('Static request escapes the site root','ERR_STATIC_ESCAPE');
  }
  const realFile=fs.realpathSync(candidate);
  if(!isContained(realRoot,realFile)){
    throw pathError('Static file symlink escapes the site root','ERR_STATIC_ESCAPE');
  }
  if(!fs.statSync(realFile).isFile()){
    throw pathError('Static request does not identify a file','ERR_STATIC_NOT_FILE');
  }
  return realFile;
}

module.exports={validateDeployedUrl,resolveStaticFile};
