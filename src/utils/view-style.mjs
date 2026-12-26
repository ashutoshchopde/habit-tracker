'use strict';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const STYLE_PROPERTIES = Object.freeze({
  background:'background',
  borderColor:'borderColor',
  width:'width',
  '--progress':'--progress',
  gridTemplateColumns:'gridTemplateColumns'
});

function writeStyle(element,property,value){
  const style=element && element.style;
  const cssProperty=Object.prototype.hasOwnProperty.call(STYLE_PROPERTIES,property)
    ? STYLE_PROPERTIES[property]
    : null;
  if(!style || !cssProperty) return false;
  if(cssProperty.startsWith('--') && typeof style.setProperty==='function'){
    style.setProperty(cssProperty,value);
  }else{
    style[cssProperty]=value;
  }
  return true;
}

export function isHexColor(value){
  return typeof value==='string' && HEX_COLOR.test(value);
}

export function setHexColorStyle(element,property,value){
  if(!isHexColor(value)){
    writeStyle(element,property,'');
    return false;
  }
  return writeStyle(element,property,value);
}

export function setPercentageStyle(element,property,value){
  if(property!=='width' && property!=='--progress') return false;
  if(typeof value!=='number' || !Number.isFinite(value)){
    writeStyle(element,property,'');
    return false;
  }
  const percentage=Math.max(0,Math.min(100,value));
  return writeStyle(element,property,percentage+'%');
}

export function setGridColumnCount(element,count){
  if(typeof count!=='number' || !Number.isInteger(count) || count<1 || count>366){
    writeStyle(element,'gridTemplateColumns','');
    return false;
  }
  return writeStyle(element,'gridTemplateColumns','repeat('+count+',minmax(0,1fr))');
}
