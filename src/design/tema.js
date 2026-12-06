// Tenant brand data: stored with each restaurant, so it stays literal hex (UI colors live in src/tokens.css).
export const BRAND_DEFAULT = '#FF6B00';
export const SUPPORT_DEFAULT = '#047857';
export const BRAND_PRESETS = [
  { name: 'Laranja MarmitaFlow', hex: BRAND_DEFAULT },
  { name: 'Vermelho Brasa', hex: '#DC2626' },
  { name: 'Verde Salada & Saúde', hex: '#059669' },
  { name: 'Azul Bistrô Marinho', hex: '#0284C7' },
  { name: 'Roxo Açaí & Poke', hex: '#7C3AED' },
  { name: 'Amarelo Ouro', hex: '#D97706' },
  { name: 'Dark Sofisticado', hex: '#0F172A' }
];
const black = '#000000';
const white = '#ffffff';
const palettes = {
  light: { canvas: '#f7f6f3', surface: '#ffffff', subtle: '#f0efec', text: '#242321', muted: '#565552', line: '#dcdad5', control: '#797671' },
  dark: { canvas: '#232322', surface: '#2e2d2b', subtle: '#373633', text: '#f8f6f2', muted: '#cfccc5', line: '#514f49', control: '#a39e95' }
};

const channels = hex => hex.slice(1).match(/../g).map(channel => parseInt(channel, 16));

function luminance(hex) {
  const weights = [0.2126, 0.7152, 0.0722];
  return channels(hex).reduce((sum, channel, index) => {
    const normalized = channel / 255;
    const linear = normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    return sum + linear * weights[index];
  }, 0);
}

export function contrastRatio(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function blend(a, b, share) {
  const other = channels(b);
  const rgb = channels(a).map((channel, index) => Math.round(channel + (other[index] - channel) * share));
  return '#' + rgb.map(channel => channel.toString(16).padStart(2, '0')).join('');
}

function accessibleShade(color, anchor, surfaces, ratio) {
  for (let step = 0; step <= 100; step++) {
    const candidate = blend(color, anchor, step / 100);
    if (surfaces.every(surface => contrastRatio(candidate, surface) >= ratio)) return candidate;
  }
  return anchor;
}

function brandTokens(color, palette, anchor) {
  const soft = blend(palette.surface, color, 0.10);
  const surfaces = [palette.canvas, palette.surface, palette.subtle, soft];
  const ink = accessibleShade(color, anchor, surfaces, 4.6);
  const action = color;
  const onAction = contrastRatio(action, black) >= contrastRatio(action, white) ? black : white;
  return { source: color, soft, ink, action, 'on-action': onAction, outline: accessibleShade(color, anchor, surfaces, 3.1) };
}

function normalize(color, fallback) {
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : fallback;
}

export function themeRoles(primary, secondary, dark = false) {
  const palette = palettes[dark ? 'dark' : 'light'];
  const anchor = dark ? white : black;
  const brand = brandTokens(normalize(primary, BRAND_DEFAULT), palette, anchor);
  const support = brandTokens(normalize(secondary, SUPPORT_DEFAULT), palette, anchor);
  return {
    ...palette,
    ...Object.fromEntries(Object.entries(brand).map(([name, value]) => ['brand-' + name, value])),
    ...Object.fromEntries(Object.entries(support).map(([name, value]) => ['support-' + name, value]))
  };
}

export function applyThemeRoles(root, roles) {
  for (const [name, value] of Object.entries(roles)) root.style.setProperty('--mf-' + name, value);
}

export function clearThemeRoles(root) {
  for (const name of [...root.style]) {
    if (name.startsWith('--mf-')) root.style.removeProperty(name);
  }
}
