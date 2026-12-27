'use strict';
const fs=require('node:fs');
const SEVERITIES=['critical','high','medium','low','unknown'];
const REPOSITORY_PATTERN=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function cleanText(value){
  if(value===null || value===undefined || value==='') return 'not reported';
  // eslint-disable-next-line no-control-regex -- Remove terminal and Markdown control characters before rendering alert metadata.
  return String(value).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim() || 'not reported';
}
function markdownCell(value){
  const escapes={
    '&':'&amp;','<':'&lt;','>':'&gt;','|':'&#124;','`':'&#96;',
    '[':'&#91;',']':'&#93;','(':'&#40;',')':'&#41;','*':'&#42;',
    '_':'&#95;','!':'&#33;','#':'&#35;','\\':'&#92;'
  };
  return Array.from(cleanText(value),character=>escapes[character]||character).join('');
}
function severityOf(alert,source){
  const value=source==='dependabot'
    ? alert && alert.security_advisory && alert.security_advisory.severity
    : alert && alert.rule && (alert.rule.security_severity_level || alert.rule.severity);
  const normalized=String(value || 'unknown').toLowerCase();
  return SEVERITIES.includes(normalized)?normalized:'unknown';
}
function severityCounts(alerts,source){
  const counts=Object.fromEntries(SEVERITIES.slice(0,-1).map(level=>[level,0]));
  for(const alert of alerts){
    const severity=severityOf(alert,source);
    if(Object.prototype.hasOwnProperty.call(counts,severity)) counts[severity]++;
  }
  return counts;
}
function safeAlertUrl(alert,repository,kind){
  if(!REPOSITORY_PATTERN.test(repository)) return '';
  const prefix='https://github.com/'+repository+'/security/'+kind+'/';
  const candidate=typeof (alert && alert.html_url)==='string'?alert.html_url:'';
  if(candidate.startsWith(prefix) && /^[1-9]\d*\/?$/.test(candidate.slice(prefix.length))){
    return candidate.replace(/\/$/,'');
  }
  const number=Number(alert && alert.number);
  return Number.isSafeInteger(number)&&number>0?prefix+number:'';
}
function alertLink(alert,repository,kind){
  const url=safeAlertUrl(alert,repository,kind);
  const number=Number(alert && alert.number);
  const label=Number.isSafeInteger(number)&&number>0?'#'+number:'Open alert';
  return url?'['+label+']('+url+')':markdownCell(label);
}
function compareAlerts(a,b,source){
  const rank=severity=>SEVERITIES.indexOf(severity);
  const delta=rank(severityOf(a,source))-rank(severityOf(b,source));
  return delta || Number(a && a.number || 0)-Number(b && b.number || 0);
}
function renderDependabotRows(alerts,repository){
  if(!alerts.length) return ['| No open Dependabot alerts | | | | | | |'];
  return alerts.slice().sort((a,b)=>compareAlerts(a,b,'dependabot')).map(alert=>{
    const dependency=alert.dependency||{};
    const pkg=dependency.package||{};
    const vulnerability=alert.security_vulnerability||{};
    const advisory=alert.security_advisory||{};
    const identifiers=Array.isArray(advisory.identifiers)
      ? advisory.identifiers.map(item=>item&&item.type&&item.value?item.type+': '+item.value:'').filter(Boolean):[];
    if(advisory.ghsa_id&&!identifiers.some(item=>item.includes(advisory.ghsa_id))) identifiers.unshift('GHSA: '+advisory.ghsa_id);
    if(advisory.cve_id&&!identifiers.some(item=>item.includes(advisory.cve_id))) identifiers.push('CVE: '+advisory.cve_id);
    const primary=vulnerability.first_patched_version&&vulnerability.first_patched_version.identifier;
    const nested=Array.isArray(alert.vulnerabilities)
      ? alert.vulnerabilities.map(item=>item&&item.first_patched_version&&item.first_patched_version.identifier).filter(Boolean):[];
    const patched=[...new Set([primary,...nested].filter(Boolean))].join(', ');
    const packageLabel=[pkg.ecosystem,pkg.name].filter(Boolean).join(' / ')+
      (dependency.scope?' ('+dependency.scope+')':'');
    return '| '+alertLink(alert,repository,'dependabot')+
      ' | '+markdownCell(severityOf(alert,'dependabot'))+
      ' | '+markdownCell(packageLabel)+
      ' | '+markdownCell(dependency.manifest_path)+
      ' | '+markdownCell(vulnerability.vulnerable_version_range)+
      ' | '+markdownCell(patched)+
      ' | '+markdownCell(identifiers.join(', ')||advisory.summary)+' |';
  });
}
function renderCodeScanningRows(alerts,repository){
  if(!alerts.length) return ['| No open code-scanning alerts | | | | |'];
  return alerts.slice().sort((a,b)=>compareAlerts(a,b,'code')).map(alert=>{
    const rule=alert.rule||{};
    const instance=alert.most_recent_instance||{};
    const location=instance.location||{};
    const start=location.start_line, end=location.end_line;
    const line=Number.isInteger(start)&&start>0
      ? (Number.isInteger(end)&&end>start?start+'–'+end:String(start)):'line not reported';
    const path=location.path?String(location.path)+':'+line:'location not reported';
    const finding=instance.message&&instance.message.text;
    return '| '+alertLink(alert,repository,'code-scanning')+
      ' | '+markdownCell(severityOf(alert,'code'))+
      ' | '+markdownCell(rule.id||rule.name)+
      ' | '+markdownCell(path)+
      ' | '+markdownCell(finding||rule.description)+' |';
  });
}
function renderSecurityAlertSummary(options){
  const config=options||{};
  const dependabotAlerts=config.dependabotAlerts||[];
  const codeScanningAlerts=config.codeScanningAlerts||[];
  const repository=typeof config.repository==='string'?config.repository:'';
  if(!Array.isArray(dependabotAlerts)||!Array.isArray(codeScanningAlerts)) throw new TypeError('Security alert inventories must be arrays');
  if(!REPOSITORY_PATTERN.test(repository)) throw new TypeError('Repository must be in owner/name form');
  const dep=severityCounts(dependabotAlerts,'dependabot');
  const code=severityCounts(codeScanningAlerts,'code');
  const lines=[
    '# Repository security alert inventory','',
    'Generated: '+markdownCell(config.generatedAt||new Date().toISOString()),'',
    '| Alert source | Open | Critical | High | Medium | Low |',
    '|---|---:|---:|---:|---:|---:|',
    '| Dependabot | '+dependabotAlerts.length+' | '+dep.critical+' | '+dep.high+' | '+dep.medium+' | '+dep.low+' |',
    '| Code scanning | '+codeScanningAlerts.length+' | '+code.critical+' | '+code.high+' | '+code.medium+' | '+code.low+' |','',
    '## Open Dependabot alert details','',
    '| Alert | Severity | Package | Manifest | Vulnerable versions | First patched version | Advisory identifiers / summary |',
    '|---|---|---|---|---|---|---|',
    ...renderDependabotRows(dependabotAlerts,repository),'',
    '## Open code-scanning alert details','',
    '| Alert | Severity | Rule | Location | Finding |',
    '|---|---|---|---|---|',
    ...renderCodeScanningRows(codeScanningAlerts,repository),'',
    '- [Dependabot alerts](https://github.com/'+repository+'/security/dependabot)',
    '- [Code scanning alerts](https://github.com/'+repository+'/security/code-scanning)',
    '- [Secret-scanning alerts](https://github.com/'+repository+'/security/secret-scanning)','',
    '**Secret-scanning limitation:** GitHub does not allow GITHUB_TOKEN to read secret-scanning alert records. Review that dashboard directly; this workflow does not store a personal access token or secret-scanning credential.','',
    'This workflow is read-only. It does not dismiss, resolve, close or modify alerts.',''
  ];
  return lines.join('\n');
}
function readArray(filePath,label){
  let value;
  try{value=JSON.parse(fs.readFileSync(filePath,'utf8'));}
  catch(error){throw new Error(label+' could not be read as JSON: '+error.message);}
  if(!Array.isArray(value)) throw new TypeError(label+' must contain a JSON array');
  return value;
}
if(require.main===module){
  const [dependabotPath,codeScanningPath]=process.argv.slice(2);
  if(!dependabotPath||!codeScanningPath){
    process.stderr.write('Usage: node scripts/security-alert-inventory.cjs <dependabot-alerts.json> <code-scanning-alerts.json>\n');
    process.exitCode=2;
  }else{
    try{
      process.stdout.write(renderSecurityAlertSummary({
        dependabotAlerts:readArray(dependabotPath,'Dependabot inventory'),
        codeScanningAlerts:readArray(codeScanningPath,'Code-scanning inventory'),
        repository:process.env.GITHUB_REPOSITORY||'',
        generatedAt:new Date().toISOString()
      }));
    }catch(error){process.stderr.write(error.message+'\n');process.exitCode=1;}
  }
}
module.exports={renderSecurityAlertSummary,readArray,safeAlertUrl};
