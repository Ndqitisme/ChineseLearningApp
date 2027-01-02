<script lang="ts">
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import Icon from '../../lib/ui/Icon.svelte';
  const win = getCurrentWindow();
</script>

<header class="titlebar" data-tauri-drag-region>
  <span class="title" data-tauri-drag-region><img class="logo" src="/logo/icon.png" alt="" width="24" height="24" /><span class="han">小梅</span> TieuMai - Chinese Learning</span>
  <div class="controls">
    <button onclick={() => win.minimize()} aria-label="Thu nhỏ"><Icon name="ui-minimize" size="16px" /></button>
    <button onclick={() => win.toggleMaximize()} aria-label="Phóng to"><Icon name="ui-maximize" size="16px" /></button>
    <button class="close" onclick={() => win.close()} aria-label="Đóng (app vẫn chạy ở khay hệ thống)"><Icon name="ui-close" size="16px" /></button>
  </div>
</header>

<style>
  .titlebar { flex: none; display: flex; align-items: center; height: 40px; user-select: none; box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--border) 35%, transparent); }
  /* The logo is centred over the sidebar's icons: 8 to the rail, 20 to an icon's centre, half a logo back. */
  .title { flex: 1; display: flex; align-items: center; gap: var(--s2); padding-left: var(--s4); font-size: 12px; line-height: 16px; font-weight: var(--fw-strong, 700); color: var(--text-2); }
  .logo { border-radius: var(--s1); pointer-events: none; }
  .title .han { color: var(--primary-ink); font-size: 16px; }
  .controls { display: flex; height: 100%; }
  .controls button { display: grid; place-items: center; width: 48px; padding: 0; border: 0; background: transparent; color: var(--text-2); transition: background var(--fade) var(--ease-out, var(--ease-in)), color var(--fade) var(--ease-out, var(--ease-in)); }
  .controls button:hover { background: color-mix(in srgb, var(--text) 10%, transparent); color: var(--text); }
  .controls button:active { background: color-mix(in srgb, var(--text) 16%, transparent); }
  .controls .close:hover { background: #c42b1c; color: #fff; }
  .controls .close:active { background: #a92417; color: #fff; }
  .controls button:focus-visible { outline-offset: -4px; }
</style>
