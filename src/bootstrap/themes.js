'use strict';

const THEMES = {
  nord: {
    name: 'Nord',
    light: {
      bg:'#ECEFF4', card:'#FFFFFF', text:'#2E3440', muted:'#4C566A',
      sep:'rgba(46,52,64,.16)', fill:'rgba(46,52,64,.12)',
      'tabbar-bg':'rgba(255,255,255,.85)',
      blue:'#506D92', green:'#607053', orange:'#B57561', red:'#A3535B',
      gradColors:['#5E81AC','#88C0D0']
    },
    dark: {
      bg:'#2E3440', card:'#3B4252', text:'#ECEFF4', muted:'#99B3CD',
      sep:'rgba(236,239,244,.16)', fill:'rgba(236,239,244,.12)',
      'tabbar-bg':'rgba(46,52,64,.85)',
      blue:'#88C0D0', green:'#A3BE8C', orange:'#D08770', red:'#D9A1A7',
      gradColors:['#5E81AC','#88C0D0']
    }
  },
  dracula: {
    name: 'Dracula',
    light: {
      bg:'#F8F8F2', card:'#FFFFFF', text:'#282A36', muted:'#606FA0',
      sep:'rgba(40,42,54,.16)', fill:'rgba(40,42,54,.12)',
      'tabbar-bg':'rgba(255,255,255,.85)',
      blue:'#606FA0', green:'#29803F', orange:'#B2814C', red:'#C64242',
      gradColors:['#BD93F9','#FF79C6']
    },
    dark: {
      bg:'#282A36', card:'#44475A', text:'#F8F8F2', muted:'#AFB8D1',
      sep:'rgba(248,248,242,.16)', fill:'rgba(248,248,242,.12)',
      'tabbar-bg':'rgba(40,42,54,.85)',
      blue:'#8BE9FD', green:'#50FA7B', orange:'#FFB86C', red:'#FF9D9D',
      gradColors:['#BD93F9','#FF79C6']
    }
  },
  catppuccin: {
    name: 'Catppuccin',
    light: {
      bg:'#EFF1F5', card:'#FFFFFF', text:'#4C4F69', muted:'#696B81',
      sep:'rgba(76,79,105,.16)', fill:'rgba(76,79,105,.12)',
      'tabbar-bg':'rgba(255,255,255,.85)',
      blue:'#1D62EC', green:'#317C21', orange:'#E55A0A', red:'#D20F39',
      gradColors:['#1E66F5','#8839EF']
    },
    dark: {
      bg:'#1E1E2E', card:'#313244', text:'#CDD6F4', muted:'#A6ADC8',
      sep:'rgba(205,214,244,.16)', fill:'rgba(205,214,244,.12)',
      'tabbar-bg':'rgba(30,30,46,.85)',
      blue:'#89B4FA', green:'#A6E3A1', orange:'#FAB387', red:'#F38BA8',
      gradColors:['#89B4FA','#CBA6F7']
    }
  },
  solarized: {
    name: 'Solarized',
    light: {
      bg:'#FDF6E3', card:'#FFFBF0', text:'#073642', muted:'#586E75',
      sep:'rgba(7,54,66,.16)', fill:'rgba(7,54,66,.12)',
      'tabbar-bg':'rgba(253,246,227,.85)',
      blue:'#2074B0', green:'#687700', orange:'#CB4B16', red:'#D3302D',
      gradColors:['#268BD2','#6C71C4']
    },
    dark: {
      bg:'#002B36', card:'#073642', text:'#EEE8D5', muted:'#93A1A1',
      sep:'rgba(238,232,213,.16)', fill:'rgba(238,232,213,.12)',
      'tabbar-bg':'rgba(0,43,54,.85)',
      blue:'#4EA1DA', green:'#90A318', orange:'#D05B2A', red:'#E87977',
      gradColors:['#268BD2','#6C71C4']
    }
  },
  gruvbox: {
    name: 'Gruvbox',
    light: {
      bg:'#FBF1C7', card:'#FFF9E6', text:'#282828', muted:'#776A60',
      sep:'rgba(40,40,40,.16)', fill:'rgba(40,40,40,.12)',
      'tabbar-bg':'rgba(251,241,199,.85)',
      blue:'#3D7578', green:'#707013', orange:'#AF7D1B', red:'#CC241D',
      gradColors:['#458588','#B16286']
    },
    dark: {
      bg:'#282828', card:'#3C3836', text:'#EBDBB2', muted:'#ADA296',
      sep:'rgba(235,219,178,.16)', fill:'rgba(235,219,178,.12)',
      'tabbar-bg':'rgba(40,40,40,.85)',
      blue:'#8BAA9E', green:'#B8BB26', orange:'#FABD2F', red:'#FC7E6F',
      gradColors:['#458588','#B16286']
    }
  },
  github: {
    name: 'GitHub-inspired',
    light: {
      bg:'#FFFFFF', card:'#F6F8FA', text:'#24292F', muted:'#57606A',
      sep:'rgba(36,41,47,.16)', fill:'rgba(36,41,47,.12)',
      'tabbar-bg':'rgba(255,255,255,.85)',
      blue:'#0969DA', green:'#1A7F37', orange:'#BC4C00', red:'#CF222E',
      gradColors:['#0969DA','#6F42C1']
    },
    dark: {
      bg:'#0D1117', card:'#161B22', text:'#C9D1D9', muted:'#8B949E',
      sep:'rgba(201,209,217,.16)', fill:'rgba(201,209,217,.12)',
      'tabbar-bg':'rgba(13,17,23,.85)',
      blue:'#58A6FF', green:'#3FB950', orange:'#D29922', red:'#F85149',
      gradColors:['#58A6FF','#A371F7']
    }
  }
};

function deepFreezeTheme(value){
  if(!value||typeof value!=='object'||Object.isFrozen(value)) return value;
  Object.keys(value).forEach(key=>deepFreezeTheme(value[key]));
  return Object.freeze(value);
}

Object.defineProperty(window,'HABIT_THEMES',{
  value:deepFreezeTheme(THEMES),
  enumerable:true,
  writable:false,
  configurable:false
});
