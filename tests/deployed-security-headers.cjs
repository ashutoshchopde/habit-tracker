'use strict';

const SITE_URL=process.env.HABIT_TRACKER_URL || 'https://ashutoshchopde.github.io/habit-tracker/';
const EXPECTED_RELEASE_VERSION=require('../package.json').version;
const REQUIRED_POLICY={
  'strict-transport-security':/max-age=\d+/i,
  'x-content-type-options':/^nosniff$/i,
  'x-frame-options':/^(deny|sameorigin)$/i,
  'referrer-policy':/^(no-referrer|strict-origin|strict-origin-when-cross-origin)$/i,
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
  if(!/^\d+\.\d+\.\d+$/.test(version)){
    throw new Error('Deployed release-version.mjs does not contain a stable semantic release version.');
  }
  if(version!==expectedVersion){
    throw new Error('Deployed release version '+version+' does not match repository package.json version '+expectedVersion+'.');
  }
  return version;
}

function metaContent(html,name){
  const tags=html.match(/<meta\b[^>]*>/gi) || [];
  for(const tag of tags){
    const nameMatch=tag.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if(!nameMatch) continue;
    const actualName=nameMatch[1] || nameMatch[2] || '';
    if(actualName.toLowerCase()!==String(name).toLowerCase()) continue;
    const contentMatch=tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    return contentMatch ? (contentMatch[1] || contentMatch[2] || '') : '';
  }
  return '';
}

async function main(){
  let response=null;
  let html='';
  let deployedReleaseVersion='';
  let lastError=null;
  for(let attempt=1;attempt<=12;attempt++){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const candidate=await fetch(SITE_URL,{redirect:'follow',signal:controller.signal});
      const body=await candidate.text();
      const policyMatch=body.match(/<meta\s+http-equiv=["']Content-Security-Policy["']\s+content="([^"]+)"/i);
      const policy=candidate.headers.get('content-security-policy') || (policyMatch && policyMatch[1]) || '';
      if(candidate.ok && candidate.url.startsWith('https://') &&
          /frame-src\s+'none'/i.test(policy)){
        const releaseUrl=new URL('release-version.mjs',candidate.url);
        const releaseResponse=await fetch(releaseUrl,{cache:'no-store',redirect:'follow',signal:controller.signal});
        if(!releaseResponse.ok || !releaseResponse.url.startsWith('https://') ||
            new URL(releaseResponse.url).origin!==new URL(candidate.url).origin){
          throw new Error('The deployed release-version.mjs asset is missing or was not served over the app HTTPS origin.');
        }
        deployedReleaseVersion=parseReleaseVersion(await releaseResponse.text());
        response=candidate;
        html=body;
        break;
      }
      lastError=new Error('The deployed page is not yet serving the latest HTTPS/CSP policy (HTTP '+candidate.status+').');
    }catch(error){
      lastError=error;
    }finally{
      clearTimeout(timeout);
    }
    if(attempt<12) await new Promise(resolve=>setTimeout(resolve,10000));
  }
  if(!response) throw new Error(lastError ? lastError.message : 'The deployed site did not become ready.');
  if(!response.ok) throw new Error('Deployed site returned HTTP '+response.status);
  if(!response.url.startsWith('https://')) throw new Error('Deployed site did not finish on HTTPS: '+response.url);
  const findings=[];
  const cspHeader=response.headers.get('content-security-policy') || '';
  const cspMetaMatch=html.match(/<meta\s+http-equiv=["']Content-Security-Policy["']\s+content="([^"]+)"/i);
  const cspMeta=cspMetaMatch ? cspMetaMatch[1] : '';
  const csp=cspHeader || cspMeta;
  if(!csp){
    throw new Error('No deployed Content-Security-Policy response header or HTML meta policy was found.');
  }
  for(const [header,pattern] of Object.entries(REQUIRED_POLICY)){
    const value=response.headers.get(header) || '';
    if(value && pattern.test(value)){
      findings.push({header,status:'present',value});
    }else{
      findings.push({header,status:'missing-or-weak',value:value || '(not returned by host)'});
    }
  }
  const policyChecks=[
    ['script-src self',\n    ['style-src-attr none',/style-src-attr\s+'none'/i.test(csp)],/script-src\s+[^;]*'self'/i.test(csp)],
    ['connect-src self',/connect-src\s+[^;]*'self'/i.test(csp)],
    ['object-src none',/object-src\s+'none'/i.test(csp)],
    ['frame-src none',/frame-src\s+'none'/i.test(csp)],
    ['base-uri none',/base-uri\s+'none'/i.test(csp)],
    ['form-action none',/form-action\s+'none'/i.test(csp)]
  ];
  for(const [name,passed] of policyChecks){
    if(!passed) throw new Error('Deployed CSP is missing required directive: '+name);
  }
  const referrerHeader=response.headers.get('referrer-policy') || '';
  const referrerMeta=metaContent(html,'referrer');
  if(!/no-referrer/i.test(referrerHeader) && !/no-referrer/i.test(referrerMeta)){
    throw new Error('The deployed site does not enforce the expected no-referrer policy.');
  }
  console.log('Deployed URL:',response.url);
  console.log('HTTP status:',response.status);
  console.log('Release version:',deployedReleaseVersion);
  console.log('CSP source:',cspHeader?'HTTP response header':'HTML meta policy (GitHub Pages fallback)');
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

module.exports={parseReleaseVersion};
