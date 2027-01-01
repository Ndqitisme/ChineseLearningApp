// From a theme and the user's own colours to the CSS variables on :root. Pure, so the contrast rules are testable.
import { inkOn, isDarkColor, isHex, legible, mix, neutralsFrom, toOklch, fromOklch } from './palette.ts';
import { TOKENS, type Theme, type TokenSet } from './themes.ts';

/** Variables worked out from the tokens, never edited by hand. */
export const ROLES = ['primary-ink', 'primary-fill', 'primary-soft', 'field'] as const;
export type Role = (typeof ROLES)[number];

export interface Look { dark: boolean; vars: TokenSet & Record<Role, string> }

const TONAL = ['tone1', 'tone2', 'tone3', 'tone4', 'tone5', 'good', 'bad'] as const;

/** The look of `theme` in light or dark with `overrides` on top. A background of the other lightness flips the whole
 *  look, so text stays readable on whatever the user picks. */
export function resolveLook(theme: Theme, wantDark: boolean, overrides: Record<string, string> = {}): Look {
  const own = (name: string) => (isHex(overrides[name]) ? overrides[name].toLowerCase() : undefined);
  const bg = own('bg');
  const dark = bg ? isDarkColor(bg) : wantDark;
  const t: TokenSet = { ...(dark ? theme.dark : theme.light) };
  if (bg) Object.assign(t, neutralsFrom(bg), { shadow: t.shadow });
  const primary = own('primary');
  if (primary) {
    const p = toOklch(primary);
    Object.assign(t, { primary, 'primary-2': fromOklch({ ...p, l: p.l + (dark || p.l < 0.3 ? 0.05 : -0.04) }), 'on-primary': inkOn(primary) });
  }
  for (const name of TOKENS) if (overrides[name] && name !== 'bg' && name !== 'primary') t[name] = overrides[name];
  const faces = [t.bg, t['bg-2'], t.surface, t['surface-2']].filter(isHex);
  const soft = isHex(t.surface) && isHex(t.primary) ? mix(t.surface, t.primary, dark ? 0.2 : 0.12) : t['surface-2'];
  const read = (c: string, on: string[], ratio: number) => (isHex(c) && on.length ? legible(c, on, ratio) : c);
  if (!overrides['text-2']) t['text-2'] = read(t['text-2'], [...faces, soft], 4.5);
  for (const name of TONAL) if (!overrides[name]) t[name] = read(t[name], faces, 4.5);
  return {
    dark,
    vars: {
      ...t,
      'primary-ink': read(t.primary, [...faces, soft], 4.5),
      'primary-fill': read(t.primary, faces, 3),
      'primary-soft': soft,
      // The outline that alone marks a text field or an off switch: 3:1 on every face.
      field: read(isHex(t.surface) && isHex(t.text) ? mix(t.surface, t.text, 0.45) : t['text-2'], faces, 3),
    },
  };
}
