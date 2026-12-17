const svgNamespace = 'http://www.w3.org/2000/svg';

// Output tone for each evenly spaced source luminance, from black to white.
const toneCurves = {
  drawing:   [0, 0.11, 0.29, 0.50, 0.69, 0.84, 0.95, 1, 1],
  inventory: [0, 0.11, 0.27, 0.43, 0.57, 0.70, 0.82, 0.92, 1],
  perk:      [0, 0.05, 0.16, 0.29, 0.43, 0.58, 0.72, 0.86, 1],
  apparel:   [0, 0.08, 0.23, 0.43, 0.62, 0.78, 0.90, 0.97, 1],
  map:       [0, 0, 0.03, 0.32, 0.66, 0.89, 0.99, 1, 1],
};

let filterChannels;

function createFilters() {
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('class', 'palette-filters');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS(svgNamespace, 'defs');
  svg.append(defs);

  const channels = {};
  for (const name of Object.keys(toneCurves)) {
    const filter = document.createElementNS(svgNamespace, 'filter');
    filter.setAttribute('id', `palette-${name}`);
    filter.setAttribute('color-interpolation-filters', 'sRGB');

    const luminance = document.createElementNS(svgNamespace, 'feColorMatrix');
    luminance.setAttribute('type', 'saturate');
    luminance.setAttribute('values', '0');

    const transfer = document.createElementNS(svgNamespace, 'feComponentTransfer');
    channels[name] = ['R', 'G', 'B'].map(channel => {
      const component = document.createElementNS(svgNamespace, `feFunc${channel}`);
      component.setAttribute('type', 'table');
      transfer.append(component);
      return component;
    });
    filter.append(luminance, transfer);
    defs.append(filter);
  }
  document.body.append(svg);
  return channels;
}

function hslToRgb(hue, saturation, lightness) {
  const amplitude = saturation * Math.min(lightness, 1 - lightness);
  return [0, 8, 4].map(offset => {
    const sector = (offset + hue / 30) % 12;
    const chroma = Math.max(-1, Math.min(sector - 3, 9 - sector, 1));
    return lightness - amplitude * chroma;
  });
}

function illustrationTones(hue, saturation, lightness) {
  const highlight = hslToRgb(hue, saturation, lightness);
  const lift = Math.max(0, Math.min(1, 5 * (lightness - 0.6)));
  const pastelMix = Math.min(1, 1 - saturation + lift / 2);
  return tone => {
    // Keep black outlines and the exact theme highlight while lifting pale midtones.
    const level = tone + lift * tone * (1 - tone);
    const pigment = hslToRgb(hue, saturation, lightness * level);
    return pigment.map((channel, index) => channel * (1 - pastelMix) + highlight[index] * level * pastelMix);
  };
}

export function applyPalette(hue, saturation, lightness) {
  hue = ((Number(hue) || 0) % 360 + 360) % 360;
  saturation = Math.max(0, Math.min(100, Number(saturation) || 0));
  lightness = Math.max(0, Math.min(100, Number(lightness) || 0));

  const base = `${hue}, ${saturation}%, ${lightness}%`;
  const root = document.documentElement.style;
  root.setProperty('--light', `hsl(${base})`);
  root.setProperty('--mediumLight', `hsla(${base}, 0.3)`);
  root.setProperty('--medium', `hsla(${base}, 0.2)`);
  root.setProperty('--mediumDark', `hsla(${base}, 0.1)`);
  root.setProperty('--dark', `hsla(${base}, 0.02)`);
  const backgroundSaturation = saturation * Math.min(1, (100 - lightness) / 40);
  root.setProperty('--darkText', `hsl(${hue}, ${backgroundSaturation}%, 2%)`);

  filterChannels ??= createFilters();
  const colorAt = illustrationTones(hue, saturation / 100, lightness / 100);
  for (const [family, curve] of Object.entries(toneCurves)) {
    const colors = curve.map(colorAt);
    filterChannels[family].forEach((component, index) => {
      component.setAttribute('tableValues', colors.map(rgb => rgb[index].toFixed(4)).join(' '));
    });
  }
}
