(function attachBackupView(global){
'use strict';

function validateContainer(container){
  if(!container || typeof container.appendChild!=='function'){
    throw new TypeError('Backup view requires a container');
  }
}

function validateContext(context,required){
  if(!context || typeof context!=='object') throw new TypeError('Backup view context is required');
  if(typeof context.el!=='function') throw new TypeError('Backup view requires an element factory');
  for(const name of required){
    if(typeof context[name]!=='function') throw new TypeError('Backup view requires '+name);
  }
}

function renderExportSheet(container,context){
  validateContainer(container);
  validateContext(context,['onCancel','onSavePlain','onSaveEncrypted','onShare']);
  const el=context.el;
  container.innerHTML='';
  let savedFile=null;

  container.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:context.onCancel},'Cancel'),
    el('div',{class:'sheet-title'},'Export JSON'),
    el('button',{class:'sheet-btn primary',type:'button',onclick:context.onCancel},'Done')));
  container.appendChild(el('div',{class:'backup-center-intro'},
    'Saves a JSON file on this device. Nothing is shared unless you tap Share after the file is saved.'));

  const share=el('button',{class:'btn secondary',type:'button',style:'margin-top:10px',disabled:true},'Share saved file');
  const savePlain=el('button',{class:'btn',type:'button'},'Save JSON');
  savePlain.onclick=async()=>{
    savePlain.disabled=true;
    try{
      const nextFile=await context.onSavePlain();
      if(nextFile){
        savedFile=nextFile;
        share.disabled=false;
      }
    }finally{
      savePlain.disabled=false;
    }
  };
  container.appendChild(savePlain);

  container.appendChild(el('label',{for:'export-password',style:'margin-top:16px'},'Password'));
  const password=el('input',{
    id:'export-password',type:'password',autocomplete:'new-password',
    placeholder:'Password for an encrypted backup'
  });
  container.appendChild(password);
  container.appendChild(el('label',{for:'export-password-confirm'},'Confirm password'));
  const confirmation=el('input',{
    id:'export-password-confirm',type:'password',autocomplete:'new-password',
    placeholder:'Repeat the password'
  });
  container.appendChild(confirmation);
  container.appendChild(el('p',{class:'habit-meta'},
    'New encrypted backups require a password of at least 12 characters. Older encrypted backups can still be opened.'));

  const saveEncrypted=el('button',{
    class:'btn secondary',type:'button',style:'margin-top:10px'
  },'Save encrypted JSON');
  saveEncrypted.onclick=async()=>{
    saveEncrypted.disabled=true;
    try{
      const nextFile=await context.onSaveEncrypted(password.value,confirmation.value,{
        password:()=>password.focus(),
        confirmation:()=>confirmation.focus()
      });
      if(nextFile){
        savedFile=nextFile;
        share.disabled=false;
      }
    }finally{
      saveEncrypted.disabled=false;
    }
  };
  container.appendChild(saveEncrypted);

  share.onclick=()=>context.onShare(savedFile);
  container.appendChild(share);
  return {savePlain,password,confirmation,saveEncrypted,share};
}

function renderRestoreCenter(container,context){
  validateContainer(container);
  validateContext(context,['onCancel','onRestore','formatSize']);
  if(!Array.isArray(context.slots)) throw new TypeError('Backup view requires restore slots');
  const el=context.el;
  container.innerHTML='';
  container.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:context.onCancel},'Cancel'),
    el('div',{class:'sheet-title'},'Backup Center'),
    el('button',{class:'sheet-btn primary',type:'button',onclick:context.onCancel},'Done')));
  container.appendChild(el('div',{class:'backup-center-intro'},
    'Review your two on-device restore points before replacing current data. A fresh safety snapshot is created before any restore.'));

  if(!context.slots[0]?.valid && context.slots[1]?.valid){
    const latestProblem=context.slots[0]?.available
      ? 'The latest snapshot could not be verified.'
      : 'The latest snapshot is not available.';
    container.appendChild(el('div',{
      class:'backup-center-intro backup-recovery-notice',role:'status'
    },latestProblem+' Your previous snapshot is verified and available below. You can restore it after confirming; your current data will be saved in a fresh safety snapshot first.'));
  }

  for(const slot of context.slots){
    const card=el('div',{class:'backup-snapshot-card'});
    const head=el('div',{class:'backup-snapshot-head'},
      el('div',{class:'backup-snapshot-title'},slot.label),
      el('span',{
        class:'backup-snapshot-state '+(slot.valid?'valid':slot.available?'invalid':'empty')
      },slot.valid?'Verified':slot.available?'Needs attention':'Not available'));
    card.appendChild(head);
    if(slot.valid){
      card.appendChild(el('div',{class:'backup-snapshot-detail'},
        slot.activeHabits+' active · '+slot.archivedHabits+' archived habits'));
      card.appendChild(el('div',{class:'backup-snapshot-detail'},
        slot.completionMonths+' completion months · '+slot.noteCount+' daily notes · '+context.formatSize(slot.sizeBytes)));
      const restore=el('button',{
        class:'btn secondary backup-restore-btn',type:'button'
      },'Restore '+slot.label.toLowerCase());
      restore.onclick=()=>context.onRestore(slot.key,slot.label);
      card.appendChild(restore);
    }else{
      card.appendChild(el('div',{class:'backup-snapshot-detail'},
        slot.available
          ? 'This snapshot could not be validated. Your data has not been changed.'
          : 'There is no saved restore point in this slot.'));
    }
    container.appendChild(card);
  }
  return container;
}

global.HabitBackupView=Object.freeze({renderExportSheet,renderRestoreCenter});
})(window);
