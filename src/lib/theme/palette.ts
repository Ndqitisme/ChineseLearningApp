// Colour maths for themes: OKLCH for even lightness steps, WCAG 2 contrast for legibility.
// Everything returns #rrggbb, because hanzi-writer and <input type="color"> read nothing else.

export interface Oklch { l: number; c: number; h: number }

const HEX = /^#([0-9a-f]{6})$/i;
export const isHex = (s: unknown): s is string => typeof s === 'string' && HEX.test(s);

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function toOklch(hex: string): Oklch {
  const [r, g, b] = channels(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180) / Math.PI };
}

function linearRgb({ l, c, h }: Oklch): number[] {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

/** The nearest sRGB colour with the same lightness and hue: chroma gives way until it fits. */
export function fromOklch(color: Oklch): string {
  const l = Math.min(1, Math.max(0, color.l));
  const fits = (c: number) => linearRgb({ l, c, h: color.h }).every((v) => v > -0.0005 && v < 1.0005);
  let c = Math.max(0, color.c);
  if (!fits(c)) {
    let lo = 0, hi = c;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    c = lo;
  }
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, toGamma(Math.max(0, v)))) * 255).toString(16).padStart(2, '0');
  return `#${linearRgb({ l, c, h: color.h }).map(byte).join('')}`;
}

/** `a` mixed `p` (0–1) toward `b` in sRGB, as CSS color-mix(in srgb) does. */
export function mix(a: string, b: string, p: number): string {
  const A = channels(a), B = channels(b);
  return `#${A.map((v, i) => Math.round((v * (1 - p) + B[i] * p) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const worst = (color: string, on: string[]) => Math.min(...on.map((o) => contrast(color, o)));

/** `color` moved in lightness only as far as it takes to reach `ratio` on every colour of `on`. */
export function legible(color: string, on: string[], ratio: number): string {
  if (worst(color, on) >= ratio) return color;
  const from = toOklch(color);
  const darker = on.reduce((sum, o) => sum + luminance(o), 0) / on.length > 0.18;
  for (let step = 1; step <= 100; step++) {
    const l = from.l + (darker ? -step : step) / 100;
    if (l < 0 || l > 1) break;
    const next = fromOklch({ ...from, l });
    if (worst(next, on) >= ratio) return next;
  }
  return darker ? '#000000' : '#ffffff';
}

/** White or near-black, whichever reads better on `fill`. */
export const inkOn = (fill: string) => (contrast('#ffffff', fill) >= 4.5 || contrast('#ffffff', fill) >= contrast('#10151d', fill) ? '#ffffff' : '#10151d');

export const isDarkColor = (hex: string) => luminance(hex) < 0.18;

export interface Neutrals { bg: string; 'bg-2': string; surface: string; 'surface-2': string; border: string; text: string; 'text-2': string }

/** Page, panel, text and line colours that belong to `picked`, light or dark as it is. A mid-tone or vivid page leaves
 *  no text colour that reads on all of its faces, so the page keeps the hue and moves into the readable range. */
export function neutralsFrom(picked: string): Neutrals {
  const from = toOklch(picked);
  const night = isDarkColor(picked);
  const bg = fromOklch({ h: from.h, l: night ? Math.min(from.l, 0.28) : Math.max(from.l, 0.93), c: Math.min(from.c, night ? 0.05 : 0.04) });
  const { l, c, h } = toOklch(bg);
  const tint = (dl: number, k: number) => fromOklch({ l: l + dl, c: Math.min(c * k, 0.05), h });
  const out = night
    ? { bg, 'bg-2': tint(-0.03, 1), surface: tint(0.04, 1), 'surface-2': tint(0.08, 1.1), border: tint(0.15, 1.3), text: fromOklch({ l: 0.95, c: 0.012, h }), 'text-2': fromOklch({ l: 0.76, c: 0.03, h }) }
    : { bg, 'bg-2': tint(-0.02, 1.6), surface: fromOklch({ l: Math.min(1, l + 0.03), c: c * 0.3, h }), 'surface-2': tint(-0.015, 1.3), border: tint(-0.08, 2.4), text: fromOklch({ l: 0.27, c: 0.03, h }), 'text-2': fromOklch({ l: 0.48, c: 0.035, h }) };
  const faces = [out.bg, out['bg-2'], out.surface, out['surface-2']];
  return { ...out, text: legible(out.text, faces, 7), 'text-2': legible(out['text-2'], faces, 4.5) };
}

export interface SeedColors extends Neutrals {
  primary: string; 'primary-2': string; 'on-primary': string; accent: string; 'bubble-bg': string; 'bubble-border': string; 'bubble-text': string;
}

/** A whole look grown from one colour. */
export function paletteFrom(seed: string, dark: boolean): SeedColors {
  const s = toOklch(isHex(seed) ? seed : '#7c55d6');
  // A grey seed gives a grey app; a vivid one tints the neutrals without colouring them in.
  const k = Math.min(1, s.c / 0.12);
  const n = neutralsFrom(fromOklch(dark ? { l: 0.2, c: 0.018 * k, h: s.h } : { l: 0.982, c: 0.008 * k, h: s.h }));
  const primary = dark ? fromOklch({ l: Math.max(0.76, Math.min(0.84, s.l)), c: Math.min(s.c, 0.14), h: s.h }) : legible(fromOklch({ ...s, l: Math.min(s.l, 0.6) }), ['#ffffff', n['surface-2']], 4.5);
  const p = toOklch(primary);
  return {
    ...n, primary, 'primary-2': fromOklch({ ...p, l: p.l + (dark ? 0.05 : -0.04) }), 'on-primary': inkOn(primary),
    accent: fromOklch(dark ? { l: 0.4, c: 0.07 * k, h: s.h } : { l: 0.89, c: 0.06 * k, h: s.h }),
    'bubble-bg': n.surface, 'bubble-border': dark ? primary : fromOklch({ l: 0.78, c: 0.09 * k, h: s.h }), 'bubble-text': n.text,
  };
}
