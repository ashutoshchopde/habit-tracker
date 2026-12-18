'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('README first screen presents the product promise, tour, live QR and accurate privacy wording',()=>{
  const readme=read('README.md');
  assert.match(readme,/^# Habit SLOs: miss a day, stay within budget/m);
  assert.match(readme,/docs\/demo\/habit-tracker-tour\.gif/);
  assert.match(readme,/docs\/assets\/habit-tracker-qr\.svg/);
  assert.match(readme,/Your habits stay in your browser/);
  assert.match(readme,/IndexedDB/);
  assert.doesNotMatch(readme,/sample data (?:is|are) stored in local storage/i,
    'Do not document IndexedDB-backed app data as localStorage');
});

test('privacy documentation describes GDPR and Canadian mappings as engineering controls, not certification',()=>{
  const matrix=read('docs/PRIVACY_SECURITY_COMPLIANCE.md');
  const security=read('SECURITY.md');
  assert.match(matrix,/not a legal opinion/i);
  assert.match(matrix,/does not certify legal compliance/i);
  assert.match(security,/engineering safeguards, \*\*not a legal-compliance certification\*\*/i);
});
