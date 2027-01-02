<script lang="ts">
  import { FRAME } from '../../lib/rig/load.ts';
  import Rig from '../../lib/rig/Rig.svelte';
  import { settings, updateSettings } from '../../lib/settings.svelte.ts';
  import { hueVar } from '../../lib/theme/themes.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import Switch from '../../lib/ui/Switch.svelte';
  import { morph } from '../motion.ts';
  import { reviewQueueIds } from '../review-queue.svelte.ts';
  import { NAV } from '../routes.ts';
  import { workspace } from '../workspace.svelte.ts';

  let { rail }: { rail: boolean } = $props();
  let avatar = $state<ReturnType<typeof Rig>>();
  // She waves once when the window opens; the rig also reports ready after a rebuild for another pixel ratio.
  let waved = false;
  const greet = () => { if (!waved) { waved = true; avatar?.emit('appStart'); } };
  const dueCount = $derived(reviewQueueIds().length);
  const active = $derived(workspace.tab.place.nav);
  const activeAt = $derived(NAV.findIndex((item) => item.nav === active));
  /** A medium window with two panes folds the sidebar by itself; the button then has nothing to unfold. */
  const forced = $derived(rail && !workspace.rail);
</script>

<nav class="side" class:rail aria-label="Trang">
  {#if !rail}
    <button class="me" onclick={() => avatar?.emit('known')} aria-label="Tiểu Mai">
      <span class="avatar"><Rig bind:this={avatar} scale={170 / FRAME.h} onready={greet} /></span>
    </button>
  {/if}
  <div class="nav-list" style:--i={activeAt}>
    {#if activeAt >= 0}<i class="nav-pill" aria-hidden="true"></i>{/if}
    {#each NAV as item, i (item.path)}
      <a href="#{item.path}" class="line" class:on={active === item.nav} style:grid-row={i + 1} title={rail ? item.title : undefined} aria-label={rail ? item.title : undefined} aria-current={active === item.nav ? 'page' : undefined}>
        <span class="ic" style:--h={item.hue ? hueVar(item.hue) : null}><Icon name={item.icon} size="20px" /></span>{#if !rail}<span>{item.title}</span>{/if}
        {#if item.nav === 'review' && dueCount}<span class="badge num">{dueCount}</span>{/if}
      </a>
    {/each}
  </div>
  <div class="spacer"></div>
  {#if rail}
    <button class="line" aria-pressed={settings.petEnabled} onclick={() => updateSettings({ petEnabled: !settings.petEnabled })} title="Bảng gợi ý" aria-label="Bảng gợi ý"><span class="ic"><Icon name={settings.petEnabled ? 'pet-show-character' : 'pet-hide'} size="20px" /></span></button>
  {:else}
    <label class="pet-toggle">Bảng gợi ý<Switch checked={settings.petEnabled} onchange={(on) => updateSettings({ petEnabled: on })} /></label>
    <!-- The skin lives on the panel: without the panel the switch is disabled and keeps its value. -->
    <label class="pet-toggle" class:off={!settings.petEnabled}>Skin<Switch checked={settings.petSkinOn} disabled={!settings.petEnabled} onchange={(on) => updateSettings({ petSkinOn: on })} /></label>
  {/if}
  <button class="line fold" disabled={forced} aria-pressed={rail} onclick={() => morph(() => (workspace.rail = !workspace.rail))} title="{rail ? 'Mở rộng' : 'Thu gọn'} thanh bên (Ctrl + B)" aria-label="{rail ? 'Mở rộng' : 'Thu gọn'} thanh bên"><span class="ic"><Icon name="ui-sidebar" size="20px" /></span>{#if !rail}<span>Thu gọn</span>{/if}</button>
</nav>

<style>
  .side { --nav-h: 40px; flex: none; width: 208px; display: flex; flex-direction: column; gap: var(--s1); padding: 0 var(--s2) var(--s2); overflow: hidden auto; scrollbar-width: none; }
  .side::-webkit-scrollbar { display: none; }
  .side.rail { width: 56px; }
  .me { flex: none; display: flex; justify-content: center; margin: 0 0 var(--s1); padding: var(--s1) 0 0; border: 0; border-radius: var(--r-control); background: var(--surface); box-shadow: var(--elev-1, inset 0 0 0 1px var(--border)); cursor: pointer;
    transition: background var(--fade) var(--ease-out, var(--ease-in)), box-shadow var(--fade) var(--ease-out, var(--ease-in)), transform var(--press, 90ms) var(--ease-out, var(--ease-in)); }
  .me:hover { background: color-mix(in srgb, var(--primary) 6%, var(--surface)); box-shadow: var(--elev-2, inset 0 0 0 1px color-mix(in srgb, var(--primary) 35%, var(--border))); }
  .me:active { transform: scale(.985); }
  /* Head and shoulders of the full figure. */
  .avatar { display: block; height: 92px; overflow: hidden; }
  .nav-list { flex: none; position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: var(--nav-h); gap: var(--s1); }
  /* One pill glides behind the active nav item: only its transform changes. */
  .nav-pill { grid-area: 1 / 1; border-radius: var(--r-control); background: var(--primary); box-shadow: inset 0 1px 0 rgb(255 255 255 / .18); pointer-events: none; transform: translateY(calc(var(--i) * (100% + var(--s1)))); transition: transform var(--move) var(--ease-move); }
  .nav-list > .line { grid-column: 1; z-index: 1; }
  .line { flex: none; position: relative; display: flex; align-items: center; gap: var(--s3); height: var(--nav-h); padding: 0 10px; border: 0; border-radius: var(--r-control); background: transparent; color: var(--text); font-size: 14px; line-height: 20px; font-weight: 700; text-align: left; text-decoration: none; white-space: nowrap; cursor: pointer;
    transition: background var(--fade) var(--ease-out, var(--ease-in)), color var(--fade) var(--ease-out, var(--ease-in)), transform var(--press, 90ms) var(--ease-out, var(--ease-in)); }
  .line:hover:not(.on, :disabled) { background: color-mix(in srgb, var(--primary) 12%, transparent); }
  .line:active:not(:disabled) { transform: scale(.98); }
  .line.on { color: var(--on-primary); }
  .line.on:focus-visible { outline-color: var(--on-primary); outline-offset: -4px; }
  .ic { display: grid; color: color-mix(in srgb, var(--h, var(--text-2)) 75%, var(--text)); transition: color var(--fade) var(--ease-out, var(--ease-in)); }
  .line.on .ic { color: inherit; }
  .fold { color: var(--text-2); }
  .fold:disabled { opacity: .4; cursor: default; }
  .badge { margin-left: auto; min-width: 20px; padding: 2px 6px; border-radius: 10px; background: var(--bad); color: var(--surface); font-size: 12px; line-height: 16px; text-align: center; }
  .on .badge { background: var(--on-primary); color: var(--primary); }
  .rail .badge { position: absolute; top: 2px; right: 2px; min-width: 16px; padding: 0 4px; }
  .spacer { flex: 1; min-height: var(--s1); }
  .pet-toggle { flex: none; display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 10px; font-size: 14px; line-height: 20px; font-weight: 600; cursor: pointer; transition: color var(--quick) var(--ease-out, var(--ease-in)); }
  .pet-toggle.off { color: var(--text-2); cursor: default; }
  @media (forced-colors: active) { .nav-pill { background: Highlight; } }
  /* The smallest window still shows every item and both switches without scrolling. */
  @media (max-height: 720px) { .side { --nav-h: 32px; } .avatar { height: 72px; } .pet-toggle { height: 28px; } }
</style>
