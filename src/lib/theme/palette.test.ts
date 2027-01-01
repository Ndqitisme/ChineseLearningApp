import { describe, expect, it } from 'vitest';
import { contrast, fromOklch, inkOn, isHex, legible, toOklch } from './palette.ts';
import { resolveLook } from './roles.ts';
import { customTheme, HUES, THEMES, type Theme } from './themes.ts';

const SEEDS = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#000000', '#ffffff', '#808080', '#7c55d6', '#f4b648'];

/** Every text and control pair the UI draws, with the WCAG 2.2 ratio it needs (1.4.3 text, 1.4.11 controls). */
function failures(theme: Theme, dark: boolean, overrides: Record<string, string> = {}) {
  const { vars: v } = resolveLook(theme, dark, overrides);
  const faces = ['bg', 'bg-2', 'surface', 'surface-2'] as const;
  const pairs: [string, string, number][] = [
    ...faces.flatMap((f) => [['text', f, 7], ['text-2', f, 4.5], ['primary-ink', f, 4.5], ['primary-fill', f, 3], ['field', f, 3], ['good', f, 4.5], ['bad', f, 4.5]] as [string, string, number][]),
    ...[1, 2, 3, 4, 5].flatMap((n) => faces.map((f) => [`tone${n}`, f, 4.5] as [string, string, number])),
    ...HUES.flatMap((h) => faces.map((f) => [`hue-${h}`, f, 3] as [string, string, number])),
    ['on-primary', 'primary', 4.5], ['primary-ink', 'primary-soft', 4.5], ['text-2', 'primary-soft', 4.5], ['bubble-text', 'bubble-bg', 7],
  ];
  const at = (name: string) => v[name as 'bg'];
  return pairs.filter(([a, b, min]) => contrast(at(a), at(b)) < min - 0.005).map(([a, b, min]) => `${theme.id} ${dark ? 'dark' : 'light'} ${a} on ${b}: ${contrast(at(a), at(b)).toFixed(2)} < ${min}`);
}

describe('palette', () => {
  it('round-trips hex through OKLCH', () => {
    for (const hex of ['#3872b9', '#ec6f97', '#000000', '#ffffff', '#123456']) expect(fromOklch(toOklch(hex))).toBe(hex);
  });

  it('knows the WCAG reference contrasts', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('moves a colour only as far as legibility needs', () => {
    expect(legible('#1d2b3a', ['#ffffff'], 4.5)).toBe('#1d2b3a');
    const fixed = legible('#ffb3c7', ['#ffffff'], 4.5);
    expect(contrast(fixed, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fixed, '#ffffff')).toBeLessThan(5.2);
    expect(Math.abs(toOklch(fixed).h - toOklch('#ffb3c7').h)).toBeLessThan(2);
  });

  it('picks the readable ink for a fill', () => {
    expect([inkOn('#3872b9'), inkOn('#ffff00'), inkOn('#000000')]).toEqual(['#ffffff', '#10151d', '#ffffff']);
  });
});

describe('looks', () => {
  it('every built-in theme keeps its contrasts, light and dark', () => {
    expect(THEMES.flatMap((t) => [false, true].flatMap((d) => failures(t, d)))).toEqual([]);
  });

  it('a theme grown from any colour keeps them too', () => {
    expect(SEEDS.flatMap((s) => [false, true].flatMap((d) => failures(customTheme(s), d).map((f) => `${s} ${f}`)))).toEqual([]);
  });

  it('any main colour or background the user picks keeps them', () => {
    const picks: Record<string, string>[] = SEEDS.flatMap((s) => [{ primary: s }, { bg: s }] as Record<string, string>[]);
    const found = picks.flatMap((o) => [false, true].flatMap((d) => failures(THEMES[3], d, o).map((f) => `${JSON.stringify(o)} ${f}`)));
    expect(found).toEqual([]);
  });

  it('a dark background turns a light look dark', () => {
    expect(resolveLook(THEMES[3], false, { bg: '#101010' }).dark).toBe(true);
    expect(resolveLook(THEMES[3], true, { bg: '#fafafa' }).dark).toBe(false);
  });

  it('keeps an override the user typed as it is', () => {
    const { vars } = resolveLook(THEMES[3], false, { primary: '#ff0000', accent: '#00ff00', 'bubble-border': '#123456' });
    expect([vars.primary, vars.accent, vars['bubble-border']]).toEqual(['#ff0000', '#00ff00', '#123456']);
  });

  it('ignores a damaged override', () => {
    expect(isHex('red')).toBe(false);
    expect(resolveLook(THEMES[3], false, { primary: 'red', bg: '#12' }).vars.primary).toBe(THEMES[3].light.primary);
  });
});
