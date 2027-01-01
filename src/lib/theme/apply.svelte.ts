import { settings } from '../settings.svelte.ts';
import { resolveLook, type Look } from './roles.ts';
import { themeById, type Theme } from './themes.ts';

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const ui = $state({ systemDark: systemDark.matches });
systemDark.addEventListener('change', (e) => (ui.systemDark = e.matches));

export const theme = {
  get current(): Theme { return themeById(settings.theme, settings.customSeed); },
  /** The look the user asked for; its colour overrides are the ones in use. */
  get dark(): boolean { return settings.mode === 'dark' || (settings.mode === 'system' && ui.systemDark); },
  get look(): Look { return resolveLook(this.current, this.dark, settings.tokenOverrides[this.dark ? 'dark' : 'light']); },
};

/** Keeps CSS variables, light/dark flag and the user's custom CSS in sync with settings. */
export function applyTheme() {
  $effect.root(() => {
    $effect(() => {
      const root = document.documentElement;
      const { dark, vars } = theme.look;
      for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value);
      root.dataset.theme = dark ? 'dark' : 'light';
      root.style.colorScheme = dark ? 'dark' : 'light';
    });
    $effect(() => {
      let el = document.getElementById('user-css');
      if (!el) {
        el = document.createElement('style');
        el.id = 'user-css';
        document.head.append(el);
      }
      el.textContent = settings.customCss;
    });
  });
}
