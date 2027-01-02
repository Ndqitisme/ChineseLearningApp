import type { IconName } from '../ui/icon-names.ts';
import { paletteFrom } from './palette.ts';
// Design tokens. Every visual decision in the UI reads one of these CSS variables, so a theme
// (or the user's own overrides / custom CSS) can restyle any component.

export const TOKENS = [
  'bg', 'bg-2', 'surface', 'surface-2', 'border', 'text', 'text-2', 'primary', 'primary-2',
  'on-primary', 'accent', 'good', 'bad', 'shadow', 'bubble-bg', 'bubble-border', 'bubble-text',
  'tone1', 'tone2', 'tone3', 'tone4', 'tone5',
  'hue-red', 'hue-orange', 'hue-amber', 'hue-green', 'hue-teal', 'hue-blue', 'hue-violet', 'hue-pink',
] as const;
export type Token = (typeof TOKENS)[number];
export type TokenSet = Record<Token, string>;

export type ThemeId = 'sakura' | 'matcha' | 'boba' | 'ocean' | 'night' | 'custom';
export interface Theme { id: ThemeId; name: string; icon: IconName; light: TokenSet; dark: TokenSet }

/** Light tones sit at 5:1 on white, so they keep 4.5:1 on the tinted surfaces. */
const TONES_LIGHT = { tone1: '#b7373b', tone2: '#905700', tone3: '#1f7230', tone4: '#3160bd', tone5: '#5f636a' };
const TONES_DARK = { tone1: '#ff7b7f', tone2: '#ffb547', tone3: '#5fd27a', tone4: '#7ea6ff', tone5: '#a3a8b2' };

/** Categorical hues: one colour per kind of thing (topic group, practice mode, page), the same in every theme.
 *  Each stays at 3:1 or more as an icon colour on --surface, --surface-2 and the soft tints made from it. */
export const HUES = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'] as const;
export type Hue = (typeof HUES)[number];
export const hueVar = (h: Hue) => `var(--hue-${h})`;
/** Pages and practice modes keep one colour on every screen (topic groups: GROUPS in data.ts). */
export const HUE_OF = {
  home: 'blue', topics: 'teal', practice: 'orange', review: 'green', search: 'violet', notebook: 'amber', about: 'pink', support: 'red',
  meaning: 'teal', hanzi: 'orange', listen: 'pink', write: 'blue', build: 'violet', tones: 'amber',
  type: 'blue', cloze: 'green', pairs: 'amber', sprint: 'red', trap: 'amber',
} as const satisfies Record<string, Hue>;
const HUES_LIGHT = {
  'hue-red': '#ca3643', 'hue-orange': '#b64f1a', 'hue-amber': '#9c6100', 'hue-green': '#217e3b',
  'hue-teal': '#0e7b76', 'hue-blue': '#2f6ccb', 'hue-violet': '#7c55d6', 'hue-pink': '#bf3883',
};
const HUES_DARK = {
  'hue-red': '#ff8590', 'hue-orange': '#ff9d62', 'hue-amber': '#f4b648', 'hue-green': '#5fd283',
  'hue-teal': '#3fcbc2', 'hue-blue': '#7eaeff', 'hue-violet': '#b7a0ff', 'hue-pink': '#f78ecb',
};

export const THEMES: Theme[] = [
  {
    id: 'sakura', name: 'Hoa anh đào', icon: 'theme-sakura',
    // The pink stays light, so text on it is the dark text colour (4.6:1); white would be 2.9:1.
    light: { bg: '#fff6f8', 'bg-2': '#ffeef2', surface: '#ffffff', 'surface-2': '#fff0f4', border: '#f6d3dd', text: '#3d2a33', 'text-2': '#735c67',
      primary: '#ec6f97', 'primary-2': '#f58cad', 'on-primary': '#3d2a33', accent: '#ffb3c7', good: '#247e35', bad: '#c53d41', shadow: '0 6px 24px rgba(217,86,127,.10)',
      'bubble-bg': '#ffffff', 'bubble-border': '#f3a6be', 'bubble-text': '#3d2a33', ...TONES_LIGHT, ...HUES_LIGHT },
    dark: { bg: '#201722', 'bg-2': '#181119', surface: '#2b202f', 'surface-2': '#37293c', border: '#4d3854', text: '#f8e9ef', 'text-2': '#c4a7b5',
      primary: '#ff8fb1', 'primary-2': '#ffa8c3', 'on-primary': '#2a1520', accent: '#7d3f58', good: '#5fd27a', bad: '#ff7b7f', shadow: '0 6px 24px rgba(0,0,0,.35)',
      'bubble-bg': '#2b202f', 'bubble-border': '#ff8fb1', 'bubble-text': '#f8e9ef', ...TONES_DARK, ...HUES_DARK },
  },
  {
    id: 'matcha', name: 'Matcha', icon: 'theme-matcha',
    light: { bg: '#f5faf1', 'bg-2': '#ecf5e5', surface: '#ffffff', 'surface-2': '#eef7e8', border: '#d3e8c7', text: '#26331f', 'text-2': '#58674e',
      primary: '#497c3d', 'primary-2': '#417036', 'on-primary': '#ffffff', accent: '#c9e7b5', good: '#247e35', bad: '#c53d41', shadow: '0 6px 24px rgba(76,135,63,.10)',
      'bubble-bg': '#ffffff', 'bubble-border': '#9ccc86', 'bubble-text': '#26331f', ...TONES_LIGHT, ...HUES_LIGHT },
    dark: { bg: '#161e14', 'bg-2': '#10160f', surface: '#202c1d', 'surface-2': '#2a3926', border: '#384c33', text: '#e8f3e1', 'text-2': '#a6bb9a',
      primary: '#8fd07a', 'primary-2': '#a6dd94', 'on-primary': '#142011', accent: '#3d5a33', good: '#5fd27a', bad: '#ff7b7f', shadow: '0 6px 24px rgba(0,0,0,.35)',
      'bubble-bg': '#202c1d', 'bubble-border': '#8fd07a', 'bubble-text': '#e8f3e1', ...TONES_DARK, ...HUES_DARK },
  },
  {
    id: 'boba', name: 'Trà sữa', icon: 'theme-boba',
    light: { bg: '#fbf6f0', 'bg-2': '#f5ece1', surface: '#fffdf9', 'surface-2': '#f7efe5', border: '#ead9c6', text: '#3a2a1f', 'text-2': '#735f50',
      primary: '#946645', 'primary-2': '#855c3d', 'on-primary': '#ffffff', accent: '#e9cfb4', good: '#247e35', bad: '#c53d41', shadow: '0 6px 24px rgba(122,81,54,.10)',
      'bubble-bg': '#fffdf9', 'bubble-border': '#d6b18f', 'bubble-text': '#3a2a1f', ...TONES_LIGHT, ...HUES_LIGHT },
    dark: { bg: '#1d1713', 'bg-2': '#15100d', surface: '#28201a', 'surface-2': '#352a22', border: '#4d3d31', text: '#f6ebe1', 'text-2': '#c2ab97',
      primary: '#e0a77c', 'primary-2': '#ebbb96', 'on-primary': '#24170e', accent: '#5e4532', good: '#5fd27a', bad: '#ff7b7f', shadow: '0 6px 24px rgba(0,0,0,.35)',
      'bubble-bg': '#28201a', 'bubble-border': '#e0a77c', 'bubble-text': '#f6ebe1', ...TONES_DARK, ...HUES_DARK },
  },
  {
    id: 'ocean', name: 'Biển xanh', icon: 'theme-ocean',
    light: { bg: '#f2f8fd', 'bg-2': '#e8f2fb', surface: '#ffffff', 'surface-2': '#ebf4fc', border: '#cfe2f3', text: '#1d2b3a', 'text-2': '#526578',
      primary: '#3872b9', 'primary-2': '#3166a7', 'on-primary': '#ffffff', accent: '#bfe0f7', good: '#247e35', bad: '#c53d41', shadow: '0 6px 24px rgba(47,103,173,.10)',
      'bubble-bg': '#ffffff', 'bubble-border': '#8ebce8', 'bubble-text': '#1d2b3a', ...TONES_LIGHT, ...HUES_LIGHT },
    dark: { bg: '#101925', 'bg-2': '#0b121b', surface: '#192637', 'surface-2': '#223349', border: '#304560', text: '#e4eef8', 'text-2': '#9db2c7',
      primary: '#7cb4f2', 'primary-2': '#9ac6f6', 'on-primary': '#0b1626', accent: '#2a4a6e', good: '#5fd27a', bad: '#ff7b7f', shadow: '0 6px 24px rgba(0,0,0,.4)',
      'bubble-bg': '#192637', 'bubble-border': '#7cb4f2', 'bubble-text': '#e4eef8', ...TONES_DARK, ...HUES_DARK },
  },
  {
    id: 'night', name: 'Đêm sao', icon: 'theme-night',
    light: { bg: '#f6f5ff', 'bg-2': '#eeecff', surface: '#ffffff', 'surface-2': '#f0eeff', border: '#dcd8fb', text: '#272347', 'text-2': '#635e83',
      primary: '#6c63c9', 'primary-2': '#5850b0', 'on-primary': '#ffffff', accent: '#ffe07a', good: '#247e35', bad: '#c53d41', shadow: '0 6px 24px rgba(88,80,176,.10)',
      'bubble-bg': '#ffffff', 'bubble-border': '#aaa3ef', 'bubble-text': '#272347', ...TONES_LIGHT, ...HUES_LIGHT },
    dark: { bg: '#14122d', 'bg-2': '#0d0c20', surface: '#1e1c40', 'surface-2': '#282553', border: '#3a366e', text: '#ecebff', 'text-2': '#a9a5d6',
      primary: '#a49cff', 'primary-2': '#bab4ff', 'on-primary': '#15133a', accent: '#ffe07a', good: '#5fd27a', bad: '#ff7b7f', shadow: '0 6px 24px rgba(0,0,0,.45)',
      'bubble-bg': '#1e1c40', 'bubble-border': '#a49cff', 'bubble-text': '#ecebff', ...TONES_DARK, ...HUES_DARK },
  },
];

/** The theme grown from the user's own colour. */
export const customTheme = (seed: string): Theme => ({
  id: 'custom', name: 'Màu của bạn', icon: 'brush',
  light: { ...THEMES[0].light, ...paletteFrom(seed, false), ...TONES_LIGHT, ...HUES_LIGHT },
  dark: { ...THEMES[0].dark, ...paletteFrom(seed, true), ...TONES_DARK, ...HUES_DARK },
});

export const themeById = (id: string, seed = ''): Theme => (id === 'custom' ? customTheme(seed) : THEMES.find((t) => t.id === id) ?? THEMES[0]);
