'use strict';

const {test,before}=require('node:test');
const assert=require('node:assert/strict');
let backupView;
before(async()=>{
  backupView=await import('../src/views/backup-view.mjs');
});

class FakeNode{
  constructor(tag,attributes={},children=[]){
    this.tagName=tag;
    this.attributes={...attributes};
    this.children=[];
    this.disabled=Boolean(attributes.disabled);
    this.value='';
    this.onclick=attributes.onclick||null;
    for(const child of children) this.appendChild(child);
  }
  appendChild(child){this.children.push(child);return child;}
  set innerHTML(_value){this.children=[];}
  get innerHTML(){return '';}
  set textContent(value){
    this.children=value===null||value===undefined||value===''?[]:[String(value)];
  }
  get textContent(){
    return this.children.map(child=>child instanceof FakeNode?child.textContent:String(child)).join('');
  }
  getAttribute(name){return this.attributes[name]??null;}
}
test('Backup View exposes the two named ESM renderers',()=>{
  assert.equal(typeof backupView.renderExportSheet,'function');
  assert.equal(typeof backupView.renderRestoreCenter,'function');
});

function createHarness(){
  const el=(tag,attributes,...children)=>new FakeNode(tag,attributes,children);
  const root=new FakeNode('main');
  const find=(node,predicate)=>{
    if(predicate(node)) return node;
    for(const child of node.children||[]){
      if(child instanceof FakeNode){
        const match=find(child,predicate);
        if(match) return match;
      }
    }
    return null;
  };
  return {view:backupView,el,root,find};
}

test('export view exposes plain, encrypted and share actions without owning backup workflows',async()=>{
  const h=createHarness(),calls=[];
  const controls=h.view.renderExportSheet(h.root,{
    el:h.el,
    onCancel:()=>calls.push('cancel'),
    onSavePlain:async()=>({name:'plain.json'}),
    onSaveEncrypted:async(password,confirmation)=>{calls.push([password,confirmation]);return {name:'secure.json'};},
    onShare:file=>calls.push(['share',file])
  });
  assert.match(h.root.textContent,/Nothing is shared unless you tap Share/);
  assert.equal(controls.share.disabled,true);
  controls.password.value='temporary passphrase';
  controls.confirmation.value='temporary passphrase';
  await controls.savePlain.onclick();
  assert.equal(controls.share.disabled,false);
  assert.equal(controls.password.value,'');
  assert.equal(controls.confirmation.value,'');
  controls.password.value='long password';
  controls.confirmation.value='long password';
  await controls.saveEncrypted.onclick();
  assert.deepEqual(calls[0],['long password','long password']);
  controls.share.onclick();
  assert.equal(calls[1][0],'share');
  assert.equal(calls[1][1].name,'secure.json');
  assert.equal(controls.password.value,'');
  assert.equal(controls.confirmation.value,'');
});

test('restore view marks damaged snapshots and guides users to a verified previous point',()=>{
  const h=createHarness(),calls=[];
  const slots=[
    {key:'latest',label:'Latest snapshot',available:true,valid:false},
    {key:'previous',label:'Previous snapshot',available:true,valid:true,activeHabits:1,archivedHabits:2,completionMonths:3,noteCount:4,sizeBytes:512}
  ];
  h.view.renderRestoreCenter(h.root,{
    el:h.el,slots,formatSize:bytes=>bytes+' bytes',
    onCancel:()=>calls.push('cancel'),
    onRestore:(key,label)=>calls.push([key,label])
  });
  assert.match(h.root.textContent,/latest snapshot could not be verified/i);
  assert.match(h.root.textContent,/verified and available below/i);
  const buttons=[];
  const collect=(node)=>{
    if(node.tagName==='button'&&node.getAttribute('class')==='btn secondary backup-restore-btn') buttons.push(node);
    for(const child of node.children||[]) if(child instanceof FakeNode) collect(child);
  };
  collect(h.root);
  assert.equal(buttons.length,1);
  assert.match(buttons[0].textContent,/Restore previous snapshot/);
  buttons[0].onclick();
  assert.deepEqual(calls[0],['previous','Previous snapshot']);
});

test('view components reject incomplete dependencies rather than silently rendering partial UI',()=>{
  const h=createHarness();
  assert.throws(()=>h.view.renderExportSheet(h.root,{}),/Backup view requires an element factory/);
  assert.throws(()=>h.view.renderExportSheet(h.root,null),/Backup view context is required/);
  assert.throws(()=>h.view.renderRestoreCenter(h.root,{el:h.el,slots:[]}),/onCancel/);
});

test('an unsuccessful later export invalidates the previous share target',async()=>{
  const h=createHarness(),shared=[];
  const firstFile={name:'saved.json'};
  const controls=h.view.renderExportSheet(h.root,{
    el:h.el,onCancel:()=>{},
    onSavePlain:async()=>firstFile,
    onSaveEncrypted:async()=>null,
    onShare:file=>shared.push(file)
  });
  await controls.savePlain.onclick();
  assert.equal(controls.share.disabled,false);
  await controls.saveEncrypted.onclick();
  assert.equal(controls.share.disabled,true);
  controls.share.onclick();
  assert.deepEqual(shared,[]);
  assert.match(controls.status.textContent,/No encrypted backup file was created/);
});

test('export handlers catch rejected saves and keep stale files unavailable',async()=>{
  const h=createHarness(),shared=[];
  const controls=h.view.renderExportSheet(h.root,{
    el:h.el,onCancel:()=>{},
    onSavePlain:async()=>{throw new Error('disk full');},
    onSaveEncrypted:async()=>{throw new Error('crypto failed');},
    onShare:file=>shared.push(file)
  });
  await assert.doesNotReject(controls.savePlain.onclick());
  assert.equal(controls.savePlain.disabled,false);
  assert.equal(controls.share.disabled,true);
  assert.match(controls.status.textContent,/Could not save the backup/);
  controls.password.value='a sensitive passphrase';
  controls.confirmation.value='a sensitive passphrase';
  await assert.doesNotReject(controls.saveEncrypted.onclick());
  assert.equal(controls.saveEncrypted.disabled,false);
  assert.equal(controls.share.disabled,true);
  assert.equal(controls.password.value,'a sensitive passphrase',
    'credentials remain available after a failed export so the user can correct/retry');
  controls.share.onclick();
  assert.deepEqual(shared,[]);
});

test('backup export attempts are serialized so a prior result cannot race a later one',async()=>{
  const h=createHarness();
  let resolvePlain;
  let encryptedCalls=0;
  const pendingPlain=new Promise(resolve=>{resolvePlain=resolve;});
  const controls=h.view.renderExportSheet(h.root,{
    el:h.el,onCancel:()=>{},
    onSavePlain:()=>pendingPlain,
    onSaveEncrypted:async()=>{encryptedCalls++;return {name:'encrypted.json'};},
    onShare:()=>{}
  });
  const saving=controls.savePlain.onclick();
  assert.equal(controls.savePlain.disabled,true);
  assert.equal(controls.saveEncrypted.disabled,true);
  await controls.saveEncrypted.onclick();
  assert.equal(encryptedCalls,0);
  resolvePlain({name:'plain.json'});
  await saving;
  assert.equal(controls.savePlain.disabled,false);
  assert.equal(controls.saveEncrypted.disabled,false);
  assert.equal(controls.share.disabled,false);
});
