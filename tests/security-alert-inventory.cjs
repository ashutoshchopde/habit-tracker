'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {renderSecurityAlertSummary,safeAlertUrl}=require('../scripts/security-alert-inventory.cjs');
const repository='ashutoshchopde/habit-tracker';

test('inventory summary reports severity totals and empty alert families',()=>{
  const summary=renderSecurityAlertSummary({repository,generatedAt:'2026-12-26T00:00:00.000Z'});
  assert.match(summary,/# Repository security alert inventory/);
  assert.match(summary,/\| Dependabot \| 0 \| 0 \| 0 \| 0 \| 0 \|/);
  assert.match(summary,/\| Code scanning \| 0 \| 0 \| 0 \| 0 \| 0 \|/);
  assert.match(summary,/No open Dependabot alerts/);
  assert.match(summary,/No open code-scanning alerts/);
});

test('Dependabot detail includes package, affected range, first fix and advisory identifiers',()=>{
  const summary=renderSecurityAlertSummary({repository,dependabotAlerts:[{
    number:17,html_url:'https://github.com/ashutoshchopde/habit-tracker/security/dependabot/17',
    dependency:{package:{ecosystem:'npm',name:'express'},manifest_path:'package-lock.json',scope:'runtime'},
    security_advisory:{ghsa_id:'GHSA-abcd-1234-efgh',cve_id:'CVE-2026-12345',summary:'Example denial of service issue',
      severity:'high',identifiers:[{type:'GHSA',value:'GHSA-abcd-1234-efgh'},{type:'CVE',value:'CVE-2026-12345'}]},
    security_vulnerability:{vulnerable_version_range:'< 5.3.1',first_patched_version:{identifier:'5.3.1'}}
  }]});
  assert.match(summary,/npm \/ express/);
  assert.match(summary,/package-lock\.json/);
  assert.match(summary,/&lt; 5\.3\.1/);
  assert.match(summary,/5\.3\.1/);
  assert.match(summary,/GHSA-abcd-1234-efgh/);
  assert.match(summary,/CVE-2026-12345/);
  assert.match(summary,/\[#17\]\(https:\/\/github\.com\/ashutoshchopde\/habit-tracker\/security\/dependabot\/17\)/);
});

test('CodeQL detail includes rule, severity, exact source location and finding summary',()=>{
  const summary=renderSecurityAlertSummary({repository,codeScanningAlerts:[{
    number:9,html_url:'https://github.com/ashutoshchopde/habit-tracker/security/code-scanning/9',
    rule:{id:'js/path-injection',description:'Uncontrolled path expression',security_severity_level:'high'},
    tool:{name:'CodeQL'},most_recent_instance:{
      location:{path:'src/controllers/example.mjs',start_line:42,end_line:45},
      message:{text:'User-controlled input reaches a file path.'}
    }
  }]});
  assert.match(summary,/js\/path-injection/);
  assert.match(summary,/src\/controllers\/example\.mjs:42–45/);
  assert.match(summary,/User-controlled input reaches a file path/);
  assert.match(summary,/\[#9\]\(https:\/\/github\.com\/ashutoshchopde\/habit-tracker\/security\/code-scanning\/9\)/);
  assert.match(summary,/\| Code scanning \| 1 \| 0 \| 1 \| 0 \| 0 \|/);
});

test('alert fields cannot inject Markdown links, tables or HTML into the job summary',()=>{
  const summary=renderSecurityAlertSummary({repository,
    dependabotAlerts:[{number:4,html_url:'https://attacker.example/security/dependabot/4',
      dependency:{package:{ecosystem:'npm',name:'evil|[name](javascript:alert(1)) <IMG src=x>'},manifest_path:'package-lock.json\n| injected row'},
      security_advisory:{severity:'medium',summary:'<SCRIPT>alert(1)</SCRIPT> plus code'}}],
    codeScanningAlerts:[{number:5,html_url:'https://attacker.example/security/code-scanning/5',
      rule:{id:'rule|[bad]',description:'<b>bad rule</b>',security_severity_level:'medium'},
      most_recent_instance:{location:{path:'src/file.mjs\n| injected',start_line:1},
        message:{text:'[click](javascript:alert(1)) | <SVG onload=alert(1)>'}}}]
  });
  assert.doesNotMatch(summary,/<script>|<img|<svg|<b>/i);
  assert.doesNotMatch(summary,/\]\(javascript:/);
  assert.match(summary,/&#124;/);
  assert.match(summary,/&#91;/);
  assert.doesNotMatch(summary,/attacker\.example/);
  assert.match(summary,/injected row/);
  assert.match(summary,/\[#4\]\(https:\/\/github\.com\/ashutoshchopde\/habit-tracker\/security\/dependabot\/4\)/);
});

test('invalid inventories and unsafe repository names are rejected',()=>{
  assert.throws(()=>renderSecurityAlertSummary({repository,dependabotAlerts:{}}),/must be arrays/);
  assert.equal(safeAlertUrl({number:3,html_url:'https://github.com/other/repo/security/code-scanning/3'},repository,'code-scanning'),
    'https://github.com/ashutoshchopde/habit-tracker/security/code-scanning/3');
  assert.equal(safeAlertUrl({number:3},'attacker.example/other?host=evil','code-scanning'),'');
  assert.throws(()=>renderSecurityAlertSummary({repository:'attacker example/repo'}),/owner\/name/);
});
