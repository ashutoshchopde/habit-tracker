import { isHexColor,setHexColorStyle } from '../utils/view-style.mjs';
function validateContainer(container){
  if(!container || typeof container.appendChild!=='function'){
    throw new TypeError('Habit detail view requires a container');
  }
}

function validateContext(context,required){
  if(!context || typeof context!=='object') throw new TypeError('Habit detail view context is required');
  if(typeof context.el!=='function') throw new TypeError('Habit detail view requires an element factory');
  for(const name of required){
    if(typeof context[name]!=='function') throw new TypeError('Habit detail view requires '+name);
  }
}

export function renderTrackingEntry(container,context){
  validateContainer(container);
  validateContext(context,['onCancel','onSubmit','onSaveFavorite','onRemoveFavorite','getFavorites']);
  const {el,habit,progress,isTimer}=context;
  if(!habit || typeof habit!=='object') throw new TypeError('Tracking entry requires a habit');
  if(!progress || typeof progress!=='object') throw new TypeError('Tracking entry requires progress');
  if(typeof context.formatTrackingAmount!=='function') throw new TypeError('Tracking entry requires a progress formatter');

  container.innerHTML='';
  const addButton=el('button',{class:'sheet-btn primary',type:'button'},'Add progress');
  container.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:context.onCancel},'Cancel'),
    el('div',{class:'sheet-title'},'Log progress'),
    addButton
  ));

  const currentProgress=Number.isFinite(progress.current)?Math.max(0,progress.current):0;
  const maxIncrement=isTimer?Math.max(0,86400-currentProgress):1000000000;
  const maxAmount=isTimer?maxIncrement/60:maxIncrement;
  const currentText=isTimer
    ? context.formatTrackingAmount(progress.current,'timer')+' / '+
      context.formatTrackingAmount(progress.target,'timer')+' min'
    : context.formatTrackingAmount(progress.current,'quantitative')+' / '+
      context.formatTrackingAmount(progress.target,'quantitative')+' '+habit.unit;
  container.appendChild(el('div',{class:'habit-tracking-entry-summary'},
    el('strong',{},habit.name),
    el('span',{},currentText+(progress.complete?' · Goal reached':''))
  ));

  const input=el('input',{
    id:'habit-progress-amount',
    type:'number',
    min:isTimer?'0.1':'0.01',
    max:String(maxAmount),
    step:isTimer?'0.1':'0.01',
    inputmode:'decimal',
    placeholder:isTimer?'e.g. 15':'e.g. 500',
    'aria-describedby':'habit-progress-help'
  });
  container.appendChild(el('label',{for:'habit-progress-amount'},
    isTimer?'Minutes to add':'Amount to add ('+habit.unit+')'));
  container.appendChild(input);

  function manualIncrement(){
    const amount=Number(input.value);
    const increment=isTimer?Math.round(amount*60):amount;
    if(!Number.isFinite(amount)||amount<=0||amount>maxAmount||
        !Number.isFinite(increment)||increment<=0||increment>maxIncrement){
      return null;
    }
    return increment;
  }

  function submitIncrement(increment){
    if(!Number.isFinite(increment)||increment<=0||increment>maxIncrement){
      context.onInvalidAmount?.();
      return false;
    }
    context.onSubmit(increment);
    return true;
  }

  container.appendChild(el('p',{id:'habit-progress-help',class:'habit-meta'},
    isTimer
      ? 'Enter elapsed minutes. Time is added to this day, up to 24 hours.'
      : 'This amount is added to the total recorded for this day.'));

  const favoriteSection=el('div',{
    class:'quick-log-favorites',
    role:'group',
    'aria-label':'Saved quick-log favourites',
    hidden:true
  });
  let favorites=Array.isArray(context.favorites)?context.favorites.slice():[];

  function favoriteAmountLabel(amount){
    return isTimer
      ? context.formatTrackingAmount(amount,'timer')+' min'
      : context.formatTrackingAmount(amount,'quantitative')+' '+habit.unit;
  }

  function renderFavoriteSection(){
    favoriteSection.replaceChildren();
    favorites=context.getFavorites();
    if(!Array.isArray(favorites)) favorites=[];
    favoriteSection.hidden=favorites.length===0;
    if(!favorites.length) return;
    favoriteSection.appendChild(el('span',{class:'quick-log-heading'},'Your favourites'));
    for(const amount of favorites){
      const entry=el('div',{class:'quick-log-favorite-entry'});
      const displayAmount=favoriteAmountLabel(amount);
      const button=el('button',{
        class:'quick-log-preset',
        type:'button',
        'data-quick-log-favorite':String(amount),
        'aria-label':'Add '+displayAmount+' from favourites'
      },el('strong',{},'+'+displayAmount),el('span',{},'Favourite · tap to add'));
      button.onclick=()=>submitIncrement(amount);
      const remove=el('button',{
        class:'quick-log-favorite-remove',
        type:'button',
        'data-remove-quick-log-favorite':String(amount),
        'aria-label':'Remove favourite '+displayAmount
      },'×');
      remove.onclick=async()=>{
        const removed=await context.onRemoveFavorite(amount);
        if(removed) renderFavoriteSection();
      };
      entry.appendChild(button);
      entry.appendChild(remove);
      favoriteSection.appendChild(entry);
    }
  }
  renderFavoriteSection();
  container.appendChild(favoriteSection);

  const quickPresets=el('div',{
    class:'quick-log-presets',
    role:'group',
    'aria-label':'Quick add progress'
  });
  quickPresets.appendChild(el('span',{class:'quick-log-heading'},'Quick add'));
  const presetButtons=[];
  for(const preset of [
    {fraction:0.25,label:'¼ target'},
    {fraction:0.5,label:'½ target'},
    {fraction:1,label:'Full target'}
  ]){
    const increment=Math.round(progress.target*preset.fraction*100)/100;
    const displayAmount=isTimer
      ? context.formatTrackingAmount(increment,'timer')+' min'
      : context.formatTrackingAmount(increment,'quantitative')+' '+habit.unit;
    const button=el('button',{
      class:'quick-log-preset',type:'button',
      'data-quick-log-preset':String(Math.round(preset.fraction*100))
    },el('strong',{},preset.label),el('span',{},'+'+displayAmount));
    button.onclick=()=>submitIncrement(increment);
    presetButtons.push(button);
    quickPresets.appendChild(button);
  }
  container.appendChild(quickPresets);

  const saveFavoriteButton=el('button',{
    id:'habit-progress-save-favorite',
    class:'btn secondary quick-log-save-favorite',
    type:'button'
  },'Save entered amount as favourite');
  saveFavoriteButton.onclick=async()=>{
    const increment=manualIncrement();
    if(increment===null){
      context.onInvalidFavoriteInput?.();
      input.focus();
      return;
    }
    saveFavoriteButton.disabled=true;
    try{
      const result=await context.onSaveFavorite(increment);
      if(result==='saved') renderFavoriteSection();
    }finally{
      saveFavoriteButton.disabled=false;
    }
  };
  container.appendChild(saveFavoriteButton);

  addButton.onclick=()=>{
    const increment=manualIncrement();
    if(increment===null){
      context.onInvalidAmount?.();
      input.focus();
      return;
    }
    submitIncrement(increment);
  };

  return {container,input,addButton,saveFavoriteButton,favoriteSection,quickPresets,presetButtons};
}

export function renderQuickBackfill(container,context){
  validateContainer(container);
  validateContext(context,['onCancel','onToggle','onOpenTracking','checkmarkSvg','makeAvatar','contrastTextColor']);
  if(!Array.isArray(context.rows)) throw new TypeError('Quick backfill requires rows');
  const {el}=context;
  container.innerHTML='';
  container.appendChild(el('div',{class:'sheet-header'},
    el('button',{class:'sheet-btn',type:'button',onclick:context.onCancel},'Cancel'),
    el('div',{class:'sheet-title'},'Log Yesterday'),
    el('button',{class:'sheet-btn primary',type:'button',onclick:context.onCancel},'Done')
  ));
  const group=el('div',{class:'grouped',style:'margin:0'});
  const controls=[];
  for(const item of context.rows){
    const habit=item.habit;
    const row=el('div',{class:'grouped-row'},context.makeAvatar(habit,true));
    const main=el('div',{class:'habit-main'},el('div',{class:'habit-name'},habit.name));
    if(item.tracked){
      main.appendChild(el('div',{class:'habit-tracking-detail'},item.detail));
      row.appendChild(main);
      const log=el('button',{
        class:'btn secondary',type:'button',
        'aria-label':'Log '+habit.name+' progress'
      },'Log progress');
      log.onclick=()=>context.onOpenTracking(habit.id);
      row.appendChild(log);
      controls.push({row,main,button:log});
      group.appendChild(row);
      continue;
    }

    row.appendChild(main);
    const habitColor=isHexColor(habit.color) ? habit.color : null;
    const check=el('button',{
      class:'check'+(item.done?' on':''),
      type:'button',
      'aria-label':item.done?'Mark '+habit.name+' not done':'Mark '+habit.name+' done',
      'aria-pressed':String(item.done)
    });
    setHexColorStyle(check,'borderColor',habitColor);
    if(item.done) setHexColorStyle(check,'background',habitColor);
    if(item.done) check.appendChild(context.checkmarkSvg(context.contrastTextColor(habitColor || '#000000')));
    check.onclick=()=>{
      const nextDone=context.onToggle(habit.id,item.done);
      if(typeof nextDone!=='boolean') return;
      item.done=nextDone;
      check.classList.toggle('on',nextDone);
      check.setAttribute('aria-pressed',String(nextDone));
      setHexColorStyle(check,'background',nextDone?habitColor:null);
      setHexColorStyle(check,'borderColor',habitColor);
      check.replaceChildren();
      if(nextDone) check.appendChild(context.checkmarkSvg(context.contrastTextColor(habitColor || '#000000')));
      check.setAttribute('aria-label',nextDone?'Mark '+habit.name+' not done':'Mark '+habit.name+' done');
    };
    row.appendChild(check);
    controls.push({row,main,button:check});
    group.appendChild(row);
  }
  container.appendChild(group);
  return {container,group,controls};
}
