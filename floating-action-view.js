(function attachHabitFloatingActionView(global){
'use strict';

function render(host,context){
  if (!host || typeof host.appendChild !== 'function'){
    throw new TypeError('Floating action view requires a host element');
  }
  if (!context || typeof context !== 'object'){
    throw new TypeError('Floating action view requires a context');
  }
  const {el,icon,id,label,action,onClick}=context;
  if (typeof el !== 'function'){
    throw new TypeError('Floating action view requires an element factory');
  }
  if (typeof icon !== 'function'){
    throw new TypeError('Floating action view requires an icon factory');
  }
  if (typeof onClick !== 'function'){
    throw new TypeError('Floating action view requires a click callback');
  }
  if (typeof id !== 'string' || !id.trim()){
    throw new TypeError('Floating action view requires an id');
  }
  if (typeof label !== 'string' || !label.trim()){
    throw new TypeError('Floating action view requires an accessible label');
  }
  if (typeof action !== 'string' || !action.trim()){
    throw new TypeError('Floating action view requires an action name');
  }

  const button=el('button',{
    id,
    class:'floating-action',
    type:'button',
    'aria-label':label,
    title:label,
    'data-floating-action':action
  },icon('plus'));
  button.addEventListener('click',onClick);
  host.appendChild(button);
  return button;
}

global.HabitFloatingActionView=Object.freeze({render});
})(typeof window!=='undefined' ? window : globalThis);
