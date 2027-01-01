<script lang="ts">
  import { hueVar, type Hue } from '../theme/themes.ts';
  import type { IconName } from './icon-names.ts';

  let { name, size, label, hue }: { name: IconName; size?: string; label?: string; hue?: Hue } = $props();
</script>

<!-- The PNG is an alpha mask filled with the text colour, so the icon follows the theme. -->
<span
  class="icon"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  style:--src="url(/icons/{name}.png)"
  style:--icon={size}
  style:--hue={hue ? hueVar(hue) : undefined}
  class:hued={!!hue}
></span>

<style>
  .icon {
    display: inline-block;
    flex: none;
    width: var(--icon, 20px);
    height: var(--icon, 20px);
    vertical-align: -0.2em;
    background: currentColor;
    -webkit-mask: var(--src) center / contain no-repeat;
    mask: var(--src) center / contain no-repeat;
  }
  /* Thin strokes render lighter than their colour: a quarter of the text colour keeps them at 3:1. */
  .hued { color: color-mix(in srgb, var(--hue) 75%, var(--text)); }
</style>
