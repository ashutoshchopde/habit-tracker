'use strict';

export function csvCell(v){
  let s = String(v == null ? '' : v);
  // Strip unsafe ASCII controls while retaining tabs and line breaks so CSV
  // remains readable and the formula-prefix check sees the normalized value.
  // eslint-disable-next-line no-control-regex -- Strip non-tab/newline control bytes from spreadsheet cell content.
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  // Spreadsheet apps may ignore leading whitespace and recognize fullwidth
  // formula operators as formula prefixes.
  if (/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function icsEscape(s){
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\r\n|\r|\n/g, '\\n');
}

export function icsFold(line){
  let output='';
  let segment='';
  let octets=0;
  for(const character of String(line)){
    const codePoint=character.codePointAt(0);
    const characterOctets=codePoint<=0x7F?1:codePoint<=0x7FF?2:codePoint<=0xFFFF?3:4;
    if(segment && octets+characterOctets>75){
      output+=segment+'\r\n ';
      segment='';
      octets=1;
    }
    segment+=character;
    octets+=characterOctets;
  }
  return output+segment;
}

export function rruleFor(h){
  const dayMap = { 0:'SU', 1:'MO', 2:'TU', 3:'WE', 4:'TH', 5:'FR', 6:'SA' };
  switch (h.type){
    case 'daily': return 'FREQ=DAILY';
    case 'weekdays': return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    case 'weekend': return 'FREQ=WEEKLY;BYDAY=SA,SU';
    case 'weekly': return 'FREQ=WEEKLY;BYDAY=MO';
    case 'biweekly': return 'FREQ=WEEKLY;BYDAY=MO,TH';
    case 'triweekly': return 'FREQ=WEEKLY;BYDAY=MO,WE,FR';
    case 'fortnightly': return 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO';
    case 'custom_week': {
      const spreads = {
        1:['MO'], 2:['MO','TH'], 3:['MO','WE','FR'],
        4:['MO','TU','TH','FR'], 5:['MO','TU','WE','TH','FR'],
        6:['MO','TU','WE','TH','FR','SA'], 7:['MO','TU','WE','TH','FR','SA','SU']
      };
      const days = spreads[Math.max(1, Math.min(7, h.customTarget || 1))] || spreads[1];
      return `FREQ=WEEKLY;BYDAY=${days.join(',')}`;
    }
    case 'specific_days': {
      const selectedDays = Array.isArray(h.specificDays)
        ? [...new Set(h.specificDays.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))]
        : [];
      if (selectedDays.length === 0) return 'FREQ=DAILY';
      return `FREQ=WEEKLY;BYDAY=${selectedDays.map(day => dayMap[day]).join(',')}`;
    }
    default: return 'FREQ=DAILY';
  }
}
