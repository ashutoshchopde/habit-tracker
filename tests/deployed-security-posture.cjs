'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const packageJson = require('../package.json');
const {
  parseReleaseVersion,extractMetaContent,extractMetaHttpEquiv,
  cspHasExactRequirements,cspHasFrameAncestorsNone,hasPositiveHstsMaxAge,enforcesNoReferrer,
  hasSecurePermissionsPolicy,hasSecureResponseHeader,validateHttpsUrl,fetchHttpsSameOrigin
} = require('./deployed-security-headers.cjs');

test('deployed release-version asset must match the generated repository release',()=>{
  const source='export const HabitTrackerBuild = Object.freeze({version:'+JSON.stringify(packageJson.version)+'});';
  assert.equal(parseReleaseVersion(source),packageJson.version);
});

test('deployed release-version asset rejects the raw-source development marker',()=>{
  const source="export const HabitTrackerBuild = Object.freeze({version:'development'});";
  assert.throws(()=>parseReleaseVersion(source),/reports "development"/);
});

test('deployed release-version asset rejects stale or unexpected versions',()=>{
  const source='export const HabitTrackerBuild = Object.freeze({version:"99.0.0"});';
  assert.throws(()=>parseReleaseVersion(source),/does not match repository package.json/);
});

test('deployed release-version asset rejects malformed exports',()=>{
  assert.throws(()=>parseReleaseVersion('export const build = {version:"6.0.0"};'),/valid HabitTrackerBuild version export/);
});


test('CSP meta extraction handles attribute order, quote styles and case',()=>{
  const html=[
    '<META content="default-src \'self\'; frame-src \'none\'" HTTP-EQUIV="Content-Security-Policy">',
    '<meta content="no-referrer" NAME="referrer">',
    '<meta name=referrer content=no-referrer>'
  ].join('');
  assert.equal(extractMetaHttpEquiv(html,'content-security-policy'),"default-src 'self'; frame-src 'none'");
  assert.equal(extractMetaContent(html,'referrer'),'no-referrer');
});

test('CSP audit requires exact safe directive source lists and rejects dangerous additions',()=>{
  const safe=[
    "script-src 'self'",
    "style-src-attr 'none'",
    "connect-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ');
  assert.equal(cspHasExactRequirements(safe),true);
  for(const dangerous of [
    "script-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-eval'",
    "script-src 'self' https:",
    "script-src 'self' *",
    "connect-src 'self' https:",
    "connect-src 'self' *",
    "style-src-attr 'none' 'unsafe-inline'"
  ]){
    const policy=safe.replace(
      dangerous.startsWith('connect-src')?"connect-src 'self'":
        dangerous.startsWith('style-src-attr')?"style-src-attr 'none'":"script-src 'self'",
      dangerous
    );
    assert.equal(cspHasExactRequirements(policy),false,dangerous);
  }
  assert.equal(cspHasExactRequirements(safe+"; script-src 'unsafe-inline'"),false,
    'duplicate directives must not make policy interpretation ambiguous');
});

test('anti-clickjacking CSP requires frame-ancestors none in the HTTP response policy',()=>{
  assert.equal(cspHasFrameAncestorsNone("default-src 'self'; frame-ancestors 'none'"),true);
  assert.equal(cspHasFrameAncestorsNone("default-src 'self'; frame-ancestors 'self'"),false);
  assert.equal(cspHasFrameAncestorsNone("default-src 'self'; frame-ancestors https:"),false);
  assert.equal(cspHasFrameAncestorsNone("default-src 'self'"),false);
  assert.equal(cspHasFrameAncestorsNone("default-src 'self'; frame-ancestors 'none'; frame-ancestors 'self'"),false);
  assert.equal(cspHasFrameAncestorsNone(''),false);
});

test('HSTS requires exactly one positive max-age directive',()=>{
  assert.equal(hasPositiveHstsMaxAge('max-age=31536000'),true);
  assert.equal(hasPositiveHstsMaxAge('max-age=31536000; includeSubDomains'),true);
  assert.equal(hasPositiveHstsMaxAge('max-age=0'),false);
  assert.equal(hasPositiveHstsMaxAge('max-age=0; includeSubDomains'),false);
  assert.equal(hasPositiveHstsMaxAge('max-age=31536000; max-age=0'),false);
  assert.equal(hasPositiveHstsMaxAge('max-age=-1'),false);
});

test('Referrer-Policy comparison matches the exact effective no-referrer token',()=>{
  assert.equal(enforcesNoReferrer('no-referrer'),true);
  assert.equal(enforcesNoReferrer('strict-origin, no-referrer'),true);
  assert.equal(enforcesNoReferrer('no-referrer-when-downgrade'),false);
  assert.equal(enforcesNoReferrer('no-referrer, unsafe-url'),false);
  assert.equal(enforcesNoReferrer('no-referrer-extra'),false);
});

test('deployed-site URLs must be HTTPS and contain no credentials',()=>{
  assert.equal(validateHttpsUrl('https://example.test/app/').href,'https://example.test/app/');
  const scriptUrl='java'+'script:alert(1)';
  for(const value of [
    'http://example.test/',
    scriptUrl,
    'ftp://example.test/',
    'https://user:secret@example.test/'
  ]){
    assert.throws(()=>validateHttpsUrl(value),/HTTPS|credentials|URL/);
  }
});

test('deployed-site fetch handles redirects manually and rejects HTTP or cross-origin hops',async()=>{
  const response=(status,location)=>new Response(null,{
    status,
    headers:location?{location}:{}
  });
  const calls=[];
  const sameOrigin=await fetchHttpsSameOrigin('https://example.test/start',{},async(url,options)=>{
    calls.push({url,redirect:options.redirect});
    return calls.length===1
      ?response(302,'/final')
      :new Response('ok',{status:200});
  });
  assert.equal(await sameOrigin.text(),'ok');
  assert.deepEqual(calls.map(call=>call.redirect),['manual','manual']);
  assert.deepEqual(calls.map(call=>call.url),[
    'https://example.test/start','https://example.test/final'
  ]);

  await assert.rejects(()=>fetchHttpsSameOrigin('https://example.test/start',{},async()=>{
    return response(302,'http://example.test/downgrade');
  }),/HTTPS/);

  await assert.rejects(()=>fetchHttpsSameOrigin('https://example.test/start',{},async()=>{
    return response(302,'https://attacker.test/redirect');
  }),/origin/);
});


test('deployed release-version validation rejects non-canonical or non-stable semver',()=>{
  for(const version of ['01.2.3','1.02.3','1.2.03','1.2.3-rc.1','1.2.3+build.1']){
    const source='export const HabitTrackerBuild = Object.freeze({version:'+JSON.stringify(version)+'});';
    assert.throws(()=>parseReleaseVersion(source,version),/stable semantic release version/,version);
  }
});


test('deployed posture verifier validates every required HTTP response header',()=>{
  const permissions='camera=(), microphone=(), geolocation=(), payment=(), usb=()';
  const accepted=[
    ['strict-transport-security','max-age=31556952'],
    ['x-content-type-options','nosniff'],
    ['x-frame-options','DENY'],
    ['x-frame-options','SAMEORIGIN'],
    ['referrer-policy','no-referrer'],
    ['referrer-policy','strict-origin, no-referrer'],
    ['permissions-policy',permissions],
    ['cross-origin-opener-policy','same-origin'],
    ['cross-origin-resource-policy','same-origin']
  ];
  for(const [name,value] of accepted){
    assert.equal(hasSecureResponseHeader(name,value),true,name+' should be accepted');
    assert.equal(hasSecureResponseHeader(name.toUpperCase(),value),true,name+' header matching is case-insensitive');
  }
  const rejected=[
    ['strict-transport-security','max-age=0'],
    ['strict-transport-security','max-age=31556952; max-age=0'],
    ['x-content-type-options','nosniff, nosniff'],
    ['x-frame-options','allow-from https://example.test'],
    ['referrer-policy','no-referrer-when-downgrade'],
    ['referrer-policy','no-referrer, unsafe-url'],
    ['permissions-policy','camera=(), microphone=(), geolocation=(), payment=()'],
    ['permissions-policy','camera=(self), microphone=(), geolocation=(), payment=(), usb=()'],
    ['permissions-policy',permissions+', camera=(self)'],
    ['permissions-policy','camera=(), microphone=(), geolocation=(), payment=(), usb=(), usb=(self)'],
    ['cross-origin-opener-policy','same-origin-allow-popups'],
    ['cross-origin-resource-policy','cross-origin'],
    ['x-unknown-security-header','safe']
  ];
  for(const [name,value] of rejected){
    assert.equal(hasSecureResponseHeader(name,value),false,name+' should reject '+value);
  }
  assert.equal(hasSecurePermissionsPolicy(permissions),true);
  assert.equal(hasSecurePermissionsPolicy('camera=(), microphone=()'),false);
});
