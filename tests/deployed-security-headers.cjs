'use strict';

const SITE_URL=process.env.HABIT_TRACKER_URL || 'https://ashutoshchopde.github.io/habit-tracker/';
const EXPECTED_RELEASE_VERSION=require('../package.json').version;
const REQUIRED_POLICY={
  'strict-transport-security':/max-age=\d+/i,
  'x-content-type-options':/^nosniff$/i,
  'x-frame-options':/^(deny|sameorigin)$/i,
  'referrer-policy':/^no-referrer$/i,
  'permissions-policy':/(?=.*camera=\(\))(?=.*microphone=\(\))(?=.*geolocation=\(\))(?=.*payment=\(\))(?=.*usb=\(\))/i,
  'cross-origin-opener-policy':/^same-origin$/i,
  'cross-origin-resource-policy':/^same-origin$/i
};

function parseReleaseVersion(source,expectedVersion=EXPECTED_RELEASE_VERSION){
  if(typeof source!=='string') throw new TypeError('Deployed release-version.mjs must be text.');
  const match=source.match(/export\s+const\s+HabitTrackerBuild\s*=\s*Object\.freeze\(\{\s*version\s*:\s*(['"])([^'"]+)\1\s*\}\)\s*;/);
  if(!match) throw new Error('Deployed release-version.mjs does not contain a valid HabitTrackerBuild version export.');
  const version=match[2];
  if(version==='development'){
    throw new Error('Deployed release-version.mjs reports "development". GitHub Pages may be serving the raw source branch instead of the generated Actions artifact.');
  }
  if(!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version)){
    throw new Error('Deployed release-version.mjs does not contain a stable semantic release version.');
  }
  if(version!==expectedVersion){
    throw new Error('Deployed release version '+version+' does not match repository package.json version '+expectedVersion+'.');
  }
  return version;
}

function parseMetaAttributes(tag){
  const source=String(tag).replace(/^<meta\b/i,'').replace(/\/?\s*>$/,'');
  const attributes=Object.create(null);
  const pattern=/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
  for(const match of source.matchAll(pattern)){
    const name=match[1].toLowerCase();
    if(Object.prototype.hasOwnProperty.call(attributes,name)) continue;
    attributes[name]=match[2]!==undefined?match[2]
      :match[3]!==undefined?match[3]
        :match[4]!==undefined?match[4]:'';
  }
  return attributes;
}

function findMetaValue(html,selectorName,expectedValue,contentAttribute){
  const tags=String(html).match(/<meta\b[^>]*>/gi) || [];
  for(const tag of tags){
    const attributes=parseMetaAttributes(tag);
    if(String(attributes[selectorName]||'').toLowerCase()!==String(expectedValue).toLowerCase()) continue;
    return typeof attributes[contentAttribute]==='string'?attributes[contentAttribute]:'';
  }
  return '';
}

function extractMetaContent(html,name){
  return findMetaValue(html,'name',name,'content');
}

function extractMetaHttpEquiv(html,value){
  return findMetaValue(html,'http-equiv',value,'content');
}

const REQUIRED_CSP_DIRECTIVES=[
  ['script-src',["'self'"]],
  ['style-src-attr',["'none'"]],
  ['connect-src',["'self'"]],
  ['object-src',["'none'"]],
  ['frame-src',["'none'"]],
  ['base-uri',["'none'"]],
  ['form-action',["'none'"]]
];

function parseCspDirectives(policy){
  if(typeof policy!=='string'||!policy.trim()) return null;
  const directives=Object.create(null);
  for(const rawDirective of policy.split(';')){
    const tokens=rawDirective.trim().split(/\s+/).filter(Boolean);
    if(!tokens.length) continue;
    const name=tokens.shift().toLowerCase();
    if(!/^[a-z][a-z0-9-]*$/.test(name) ||
        Object.prototype.hasOwnProperty.call(directives,name)) return null;
    directives[name]=tokens.map(token=>token.toLowerCase());
  }
  return directives;
}

function cspHasFrameAncestorsNone(policy){
  const directives=parseCspDirectives(policy);
  if(!directives || !Object.prototype.hasOwnProperty.call(directives,'frame-ancestors')) return false;
  const sources=directives['frame-ancestors'];
  return sources.length===1 && sources[0]==="'none'";
}

function cspHasExactRequirements(policy){
  const directives=parseCspDirectives(policy);
  if(!directives) return false;
  const dangerousSources=new Set(["'unsafe-inline'","'unsafe-eval'",'https:','*']);
  if(Object.values(directives).some(sources=>sources.some(source=>dangerousSources.has(source)))) return false;
  return REQUIRED_CSP_DIRECTIVES.every(([name,expected])=>{
    if(!Object.prototype.hasOwnProperty.call(directives,name)) return false;
    const actual=directives[name];
    return actual.length===expected.length&&
      expected.every((token,index)=>actual[index]===token);
  });
}

function hasPositiveHstsMaxAge(value){
  if(typeof value!=='string') return false;
  const directives=value.split(';').map(item=>item.trim()).filter(Boolean);
  const maxAge=directives.filter(item=>/^max-age\s*=\s*\d+$/i.test(item));
  if(maxAge.length!==1) return false;
  const age=Number(maxAge[0].split('=')[1].trim());
  return Number.isSafeInteger(age)&&age>0;
}

const REFERRER_POLICIES=new Set([
  'no-referrer','no-referrer-when-downgrade','origin','origin-when-cross-origin',
  'same-origin','strict-origin','strict-origin-when-cross-origin','unsafe-url'
]);

function enforcesNoReferrer(value){
  if(typeof value!=='string'||!value.trim()) return false;
  const policies=value.split(',').map(item=>item.trim().toLowerCase());
  return policies.length>0&&policies.every(item=>REFERRER_POLICIES.has(item))&&
    policies[policies.length-1]==='no-referrer';
}

function unsafeUrlError(message){
  const error=new Error(message);
  error.code='UNSAFE_DEPLOYMENT_URL';
  return error;
}

function validateHttpsUrl(value,expectedOrigin){
  let url;
  try{ url=new URL(value); }
  catch(_error){ throw unsafeUrlError('Deployment URL must be a valid absolute HTTPS URL.'); }
  if(url.protocol!=='https:'||!url.hostname){
    throw unsafeUrlError('Deployment URL and every redirect hop must use HTTPS.');
  }
  if(url.username||url.password){
    throw unsafeUrlError('Deployment URL must not contain credentials.');
  }
  if(expectedOrigin&&url.origin!==expectedOrigin){
    throw unsafeUrlError('Deployment redirect must remain on the configured HTTPS origin.');
  }
  return url;
}

const REDIRECT_STATUSES=new Set([301,302,303,307,308]);
const MAX_REDIRECTS=5;

async function fetchHttpsSameOrigin(input,options={},fetchImpl=fetch){
  let current=validateHttpsUrl(input);
  const origin=current.origin;
  for(let redirects=0;redirects<=MAX_REDIRECTS;redirects++){
    const response=await fetchImpl(current.href,{...options,redirect:'manual'});
    if(!response||typeof response.status!=='number'){
      throw new TypeError('Deployment fetch did not return a valid response.');
    }
    if(REDIRECT_STATUSES.has(response.status)){
      if(redirects===MAX_REDIRECTS){
        throw unsafeUrlError('Deployment exceeded the maximum number of HTTPS redirects.');
      }
      const location=response.headers&&response.headers.get('location');
      if(!location){
        throw unsafeUrlError('Deployment redirect did not include a Location header.');
      }
      current=validateHttpsUrl(new URL(location,current).href,origin);
      continue;
    }
    if(response.url) validateHttpsUrl(response.url,origin);
    return response;
  }
  throw unsafeUrlError('Deployment exceeded the maximum number of HTTPS redirects.');
}

function hasSecurePermissionsPolicy(value){
  if(typeof value!=='string'||!value.trim()) return false;
  const directives=new Map();
  for(const raw of value.split(',')){
    const item=raw.trim();
    const equals=item.indexOf('=');
    const open=item.indexOf('(',equals+1);
    const close=item.lastIndexOf(')');
    if(equals<1||open<0||close!==item.length-1||item.slice(equals+1,open).trim()!=='') return false;
    const name=item.slice(0,equals).trim().toLowerCase();
    if(!/^[a-z][a-z0-9-]*$/i.test(name)||directives.has(name)) return false;
    directives.set(name,item.slice(open+1,close).trim());
  }
  return ['camera','microphone','geolocation','payment','usb']
    .every(name=>directives.get(name)==='');
}

function hasSecureResponseHeader(name,value){
  const header=String(name||'').toLowerCase();
  const normalized=typeof value==='string'?value.trim():'';
  if(!Object.prototype.hasOwnProperty.call(REQUIRED_POLICY,header)||!normalized) return false;
  if(header==='strict-transport-security') return hasPositiveHstsMaxAge(normalized);
  if(header==='referrer-policy') return enforcesNoReferrer(normalized);
  if(header==='permissions-policy') return hasSecurePermissionsPolicy(normalized);
  return REQUIRED_POLICY[header].test(normalized);
}

async function main(){
  const configuredUrl=validateHttpsUrl(SITE_URL);
  let response=null;
  let html='';
  let deployedReleaseVersion='';
  let lastError=null;
  for(let attempt=1;attempt<=12;attempt++){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const candidate=await fetchHttpsSameOrigin(configuredUrl.href,{signal:controller.signal},fetch);
      const candidateUrl=validateHttpsUrl(candidate.url||configuredUrl.href,configuredUrl.origin);
      const body=await candidate.text();
      const policy=candidate.headers.get('content-security-policy') ||
        extractMetaHttpEquiv(body,'content-security-policy');
      if(candidate.ok && cspHasExactRequirements(policy)){
        const releaseUrl=new URL('release-version.mjs',candidateUrl);
        const releaseResponse=await fetchHttpsSameOrigin(releaseUrl.href,{
          cache:'no-store',signal:controller.signal
        },fetch);
        const releaseResponseUrl=validateHttpsUrl(
          releaseResponse.url||releaseUrl.href,candidateUrl.origin
        );
        if(!releaseResponse.ok || releaseResponseUrl.origin!==candidateUrl.origin){
          throw new Error('The deployed release-version.mjs asset is missing or was not served over the app HTTPS origin.');
        }
        deployedReleaseVersion=parseReleaseVersion(await releaseResponse.text());
        response=candidate;
        html=body;
        break;
      }
      lastError=new Error('The deployed page is not yet serving the latest HTTPS/CSP policy (HTTP '+candidate.status+').');
    }catch(error){
      if(error&&error.code==='UNSAFE_DEPLOYMENT_URL') throw error;
      lastError=error;
    }finally{
      clearTimeout(timeout);
    }
    if(attempt<12) await new Promise(resolve=>setTimeout(resolve,10000));
  }
  if(!response) throw new Error(lastError ? lastError.message : 'The deployed site did not become ready.');
  if(!response.ok) throw new Error('Deployed site returned HTTP '+response.status);
  validateHttpsUrl(response.url||configuredUrl.href,configuredUrl.origin);
  const findings=[];
  const cspHeader=response.headers.get('content-security-policy') || '';
  const cspMeta=extractMetaHttpEquiv(html,'content-security-policy');
  const csp=cspHeader || cspMeta;
  if(!csp){
    throw new Error('No deployed Content-Security-Policy response header or HTML meta policy was found.');
  }
  const frameAncestorsProtected=Boolean(cspHeader)&&cspHasFrameAncestorsNone(cspHeader);
  findings.push({
    header:'content-security-policy frame-ancestors',
    status:frameAncestorsProtected?'present':'missing-or-weak',
    value:frameAncestorsProtected?"frame-ancestors 'none'":(cspHeader||'(no CSP response header; HTML meta cannot enforce frame-ancestors)')
  });
  for(const header of Object.keys(REQUIRED_POLICY)){
    const value=response.headers.get(header) || '';
    const passed=hasSecureResponseHeader(header,value);
    if(passed){
      findings.push({header,status:'present',value});
    }else{
      findings.push({header,status:'missing-or-weak',value:value || '(not returned by host)'});
    }
  }
  const policyChecks=REQUIRED_CSP_DIRECTIVES.map(([name,tokens])=>[
    name+' '+tokens.join(' '),
    cspHasExactRequirements(csp)
  ]);
  if(!cspHasExactRequirements(csp)){
    throw new Error('Deployed CSP contains missing, duplicate or weakened required directives.');
  }
  const referrerHeader=response.headers.get('referrer-policy') || '';
  const referrerMeta=extractMetaContent(html,'referrer');
  if(!enforcesNoReferrer(referrerHeader) && !enforcesNoReferrer(referrerMeta)){
    throw new Error('The deployed site does not enforce the expected no-referrer policy.');
  }
  console.log('Deployed URL:',response.url);
  console.log('HTTP status:',response.status);
  console.log('Release version:',deployedReleaseVersion);
  console.log('CSP source:',cspHeader?'HTTP response header':'HTML meta policy (GitHub Pages fallback)');
  console.log('CSP frame-ancestors response-header protection:',frameAncestorsProtected?'present':'missing-or-weak');
  console.log('CSP directives:',policyChecks.map(([name])=>name).join(', '));
  console.log('HTTP response-header audit:');
  for(const finding of findings){
    const line=finding.header+': '+finding.status+' '+finding.value;
    if(finding.status==='present') console.log('  PASS '+line);
    else{
      console.warn('  WARN '+line);
      if(finding.header==='x-frame-options'){
        console.warn('       Potential clickjacking: the deployed page is not protected against cross-origin framing by this response header.');
      }
    }
  }
  console.log('Note: missing response headers are reported, not silently treated as implemented. GitHub Pages does not expose per-repository custom response-header configuration; see docs/DEPLOYED_HOST_SECURITY.md.');
}

if(require.main===module){
  main().catch(error=>{
    console.error('Deployed security posture check failed:',error.message);
    process.exitCode=1;
  });
}

module.exports={
  parseReleaseVersion,extractMetaContent,extractMetaHttpEquiv,
  parseCspDirectives,cspHasExactRequirements,cspHasFrameAncestorsNone,hasPositiveHstsMaxAge,
  enforcesNoReferrer,hasSecurePermissionsPolicy,hasSecureResponseHeader,
  validateHttpsUrl,fetchHttpsSameOrigin
};
