const ACCENTS = { blue: ['#0071e3', '#0a84ff'], orange: ['#c2570f', '#ff9f0a'], green: ['#1e7a3c', '#30d158'], purple: ['#6b3fb8', '#bf5af2'], teal: ['#0a7b8c', '#5ac8e0'] };
const HLS = { yellow: ['#fff3a3', '#3d3400', '#8a7a1e', '#fff8d6'], orange: ['#ffd8b0', '#5a3410', '#a2601f', '#fff1e0'], green: ['#cdf1c9', '#1f4a28', '#3f8a4c', '#e8ffe8'], pink: ['#ffcfe0', '#6b2340', '#a85578', '#ffe8f0'], blue: ['#cfe3ff', '#1f3a66', '#3d6fb8', '#e6f0ff'] };
export const defaultTheme = { accent: 'green', hl: 'yellow' };
export { ACCENTS, HLS };
export function applyTheme(settings, dark, r = document.documentElement.style) {
  const a = ACCENTS[settings.accent] || ACCENTS[defaultTheme.accent], h = HLS[settings.hl] || HLS[defaultTheme.hl];
  r.setProperty('--accent', a[dark ? 1 : 0]);
  r.setProperty('--hl', h[dark ? 2 : 0]); r.setProperty('--hl-ink', h[dark ? 3 : 1]);
}
