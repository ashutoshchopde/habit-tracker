'use strict';

const {test:nodeTest}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

let viewStyle;
let makeSvgNode;
let colorContrast;
const modulesReady=Promise.all([
  import('../src/utils/view-style.mjs'),
  import('../src/views/stats-view.mjs'),
  import('../src/utils/color-contrast.mjs')
]).then(([styleModule,statsModule,colorModule])=>{
  viewStyle=styleModule;
  makeSvgNode=statsModule.makeSvgNode;
  colorContrast=colorModule;
});
const test=(name,callback)=>nodeTest(name,async()=>{
  await modulesReady;
  return callback();
});

test('view style helpers accept only hex colors and write them through CSSOM properties',()=>{
  const element={style:{background:'',borderColor:''}};
  assert.equal(viewStyle.isHexColor('#AABBCC'),true);
  assert.equal(viewStyle.isHexColor('#abc'),false);
  assert.equal(viewStyle.isHexColor('red'),false);
  assert.equal(viewStyle.isHexColor('#AABBCC;position:fixed'),false);

  assert.equal(viewStyle.setHexColorStyle(element,'background','#AABBCC'),true);
  assert.equal(element.style.background,'#AABBCC');
  assert.equal(viewStyle.setHexColorStyle(element,'borderColor','#AABBCC'),true);
  assert.equal(element.style.borderColor,'#AABBCC');
  assert.equal(viewStyle.setHexColorStyle(element,'background','red;position:fixed'),false);
  assert.equal(element.style.background,'');
  assert.equal(viewStyle.setHexColorStyle(element,'color','#AABBCC'),false);
  assert.equal(viewStyle.setHexColorStyle(element,'constructor','#AABBCC'),false);
  assert.equal(viewStyle.setHexColorStyle(element,'__proto__','#AABBCC'),false);
});

test('dynamic percentage and grid styles are finite and bounded before CSSOM assignment',()=>{
  const values=Object.create(null);
  const element={style:{
    setProperty(name,value){values[name]=value;}
  }};
  assert.equal(viewStyle.setPercentageStyle(element,'width',125),true);
  assert.equal(element.style.width,'100%');
  assert.equal(viewStyle.setPercentageStyle(element,'width',-10),true);
  assert.equal(element.style.width,'0%');
  assert.equal(viewStyle.setPercentageStyle(element,'width',Number.NaN),false);
  assert.equal(element.style.width,'');
  assert.equal(viewStyle.setPercentageStyle(element,'--progress',42.5),true);
  assert.equal(values['--progress'],'42.5%');
  assert.equal(viewStyle.setPercentageStyle(element,'height',50),false);

  assert.equal(viewStyle.setGridColumnCount(element,7),true);
  assert.equal(element.style.gridTemplateColumns,'repeat(7,minmax(0,1fr))');
  assert.equal(viewStyle.setGridColumnCount(element,367),false);
  assert.equal(element.style.gridTemplateColumns,'');
});

test('view modules do not interpolate habit colors or computed percentages into style attributes',()=>{
  const calendar=read('src/views/calendar-view.mjs');
  const detail=read('src/views/habit-detail-view.mjs');
  const today=read('src/views/today-view.mjs');
  const settings=read('src/views/settings-view.mjs');
  const stats=read('src/views/stats-view.mjs');

  assert.doesNotMatch(calendar,/style\s*:\s*done\s*\?/);
  assert.doesNotMatch(calendar,/style\s*:\s*['"]width:/);
  assert.doesNotMatch(detail,/style\s*:\s*item\.done/);
  assert.doesNotMatch(today,/style\s*:\s*done[\s\S]{0,100}habit\.color/);
  assert.doesNotMatch(today,/style\s*:\s*['"](?:--progress:|width:)/);
  assert.doesNotMatch(settings,/style\s*:\s*['"]background:/);
  assert.doesNotMatch(stats,/style\s*:\s*['"](?:width:|grid-template-columns:)[^'"]*\+/);

  for(const source of [calendar,detail,today,settings]){
    assert.match(source,/setHexColorStyle/);
  }
  for(const source of [calendar,today,stats]){
    assert.match(source,/setPercentageStyle/);
  }
});

test('SVG node helper enforces a narrow tag and per-tag attribute allowlist',()=>{
  const document={
    createElementNS(namespaceURI,tag){
      return {
        namespaceURI,tag,attributes:Object.create(null),children:[],
        setAttribute(name,value){this.attributes[name]=String(value);},
        appendChild(child){this.children.push(child);}
      };
    }
  };
  const node=makeSvgNode({document},'path',{
    class:'grafana-chart-line',
    d:'M 0 0',
    fill:'none',
    onclick:'globalThis.compromised=true',
    onload:'globalThis.compromised=true',
    href:['java','script:alert(1)'].join(''),
    'xlink:href':['java','script:alert(1)'].join(''),
    style:'position:fixed',
    unknown:'ignored'
  });
  assert.equal(node.tag,'path');
  assert.deepEqual({...node.attributes},{
    class:'grafana-chart-line',
    d:'M 0 0',
    fill:'none'
  });
  assert.throws(()=>makeSvgNode({document},'script',{onload:'alert(1)'}),/Unsupported SVG element/);
  assert.throws(()=>makeSvgNode({document},'constructor',{}),/Unsupported SVG element/);
  assert.throws(()=>makeSvgNode({document},'__proto__',{}),/Unsupported SVG element/);
  assert.throws(()=>makeSvgNode({document},'path',[]),/attributes must be an object/);
});

test('SVG fallback element factory receives only filtered attributes',()=>{
  const node=makeSvgNode({
    el:(tag,attributes,...children)=>({tag,attributes,children})
  },'line',{
    x1:1,y1:2,
    onmouseover:'alert(1)',
    'xlink:href':['java','script:alert(1)'].join(''),
    style:'display:none'
  });
  assert.deepEqual(node,{
    tag:'line',
    attributes:{x1:'1',y1:'2'},
    children:[]
  });
});

test('contrast-safe color fails closed on invalid colors and bounded thresholds',()=>{
  assert.equal(colorContrast.contrastSafeColor('red',[]),'#000000');
  assert.equal(colorContrast.contrastSafeColor('red',['#FFFFFF']),'#000000');
  assert.equal(colorContrast.contrastSafeColor('#abc123',[]),'#ABC123');
  assert.equal(colorContrast.contrastSafeColor('#AABBCC',['invalid-surface']),'#AABBCC');

  for(const minimum of [Number.NaN,Number.POSITIVE_INFINITY,-10,0,4.5,21,100]){
    const result=colorContrast.contrastSafeColor('#777777',['#FFFFFF'],minimum);
    assert.match(result,/^#[0-9A-F]{6}$/);
  }
});
