'use strict';

export function relativeLuminance(hex){
  const match = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return null;
  const channels = [0,2,4].map(offset => parseInt(match[1].slice(offset,offset+2),16) / 255);
  const linear = channel => channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126*linear(channels[0]) + 0.7152*linear(channels[1]) + 0.0722*linear(channels[2]);
}

export function colorContrastRatio(first,second){
  const one = relativeLuminance(first), two = relativeLuminance(second);
  if (one === null || two === null) return 0;
  const values = [one,two].sort((a,b) => b-a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

export function contrastTextColor(background){
  const luminance = relativeLuminance(background);
  if (luminance === null) return '#FFFFFF';
  // The WCAG crossover point selects whichever of black or white gives the
  // stronger contrast, keeping palette labels and completion marks legible.
  return luminance > 0.179 ? '#000000' : '#FFFFFF';
}

export function contrastSafeColor(color,surfaces,minimum = 4.5){
  const match = /^#([0-9a-f]{6})$/i.exec(String(color || '').trim());
  const validSurfaces = Array.isArray(surfaces)
    ? surfaces.filter(surface => /^#[0-9a-f]{6}$/i.test(String(surface || '').trim()))
    : [];
  const requiredContrast = Number.isFinite(minimum)
    ? Math.min(21,Math.max(1,minimum))
    : 4.5;

  const strongestFallback = () => {
    if (!validSurfaces.length) return '#000000';
    const worst = candidate => Math.min(...validSurfaces.map(surface =>
      colorContrastRatio(candidate,surface)
    ));
    return worst('#000000') >= worst('#FFFFFF') ? '#000000' : '#FFFFFF';
  };

  // Never return an unvalidated caller-provided value. Without usable
  // surfaces, preserve only a syntactically valid, normalized hex color.
  if (!match) return strongestFallback();
  const original = '#' + match[1].toUpperCase();
  if (!validSurfaces.length) return original;

  const passes = candidate => validSurfaces.every(surface =>
    colorContrastRatio(candidate,surface) >= requiredContrast
  );
  if (passes(original)) return original;

  const rgb = value => [0,2,4].map(offset => parseInt(value.slice(offset+1,offset+3),16));
  const source = rgb(original);
  const candidates = [];
  for (const target of [0,255]){
    for (let step = 1; step <= 1000; step++){
      const amount = step / 1000;
      const candidate = '#' + source.map(channel =>
        Math.round(channel * (1-amount) + target * amount).toString(16).padStart(2,'0')
      ).join('').toUpperCase();
      if (!passes(candidate)) continue;
      const next = rgb(candidate);
      const distance = Math.sqrt(source.reduce((sum,channel,index) =>
        sum + Math.pow(channel-next[index],2),0));
      candidates.push({color:candidate,distance});
      break;
    }
  }
  if (candidates.length) return candidates.sort((a,b) => a.distance-b.distance)[0].color;

  // A requested ratio may be impossible across conflicting surfaces. Select
  // whichever neutral has the strongest worst-case contrast.
  return strongestFallback();
}
