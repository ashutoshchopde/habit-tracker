'use strict';

export const MAX_BACKUP_FILE_BYTES = 3_100_000;
export const MAX_ENCRYPTED_BACKUP_PLAINTEXT_BYTES = Math.floor(3_000_000 * 3 / 4) - 16;

const DEFAULT_MAX_DEPTH = 64;
const DEFAULT_MAX_TOKENS = 250_000;

export function parseBoundedJson(source, options = {}){
  if(typeof source !== 'string') throw new TypeError('JSON input must be text');
  const maxBytes=options.maxBytes===undefined?MAX_BACKUP_FILE_BYTES:options.maxBytes;
  const maxDepth=options.maxDepth===undefined?DEFAULT_MAX_DEPTH:options.maxDepth;
  const maxTokens=options.maxTokens===undefined?DEFAULT_MAX_TOKENS:options.maxTokens;
  for(const [name,value] of Object.entries({maxBytes,maxDepth,maxTokens})){
    if(!Number.isSafeInteger(value)||value<1) throw new RangeError('Invalid JSON '+name+' limit');
  }

  const byteLength=new TextEncoder().encode(source).length;
  if(byteLength>maxBytes) throw new RangeError('JSON input exceeds the maximum byte limit');

  const closing=[];
  let depth=0;
  let tokens=0;
  let inString=false;
  let escaped=false;
  for(let index=0;index<source.length;index++){
    const character=source[index];
    if(inString){
      if(escaped){escaped=false;continue;}
      if(character==='\\'){escaped=true;continue;}
      if(character==='"') inString=false;
      continue;
    }
    if(character==='"'){
      inString=true;
      tokens++;
    }else if(character==='{'||character==='['){
      closing.push(character==='{'?'}':']');
      depth++;
      tokens++;
      if(depth>maxDepth) throw new RangeError('JSON input exceeds the maximum nesting depth');
    }else if(character==='}'||character===']'){
      if(closing.pop()!==character) throw new SyntaxError('JSON input has mismatched container delimiters');
      depth--;
    }else if(character===','||character===':'){
      tokens++;
    }else if(character==='-'||/[0-9]/.test(character)||character==='t'||character==='f'||character==='n'){
      tokens++;
    }
    if(tokens>maxTokens) throw new RangeError('JSON input exceeds the maximum token count');
  }
  return JSON.parse(source);
}
