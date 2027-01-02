<script lang="ts">
  // A pane's top row: back, its tabs, a new tab, and the split.
  import Icon from '../../lib/ui/Icon.svelte';
  import { morph } from '../motion.ts';
  import { GUTTER, MIN_PANE, workspace, type Pane, type Tab } from '../workspace.svelte.ts';

  interface Props {
    pane: Pane;
    at: number;
    ontabmenu: (tab: Tab, x: number, y: number) => void;
    onclose: (tab: Tab) => void;
    /** Pane a dragged tab is over, or null: the stage shows where it would land. */
    ondrop: (pane: number | null) => void;
  }
  let { pane, at, ontabmenu, onclose, ondrop }: Props = $props();
  const active = $derived(pane.active);
  const activeAt = $derived(pane.tabs.indexOf(active));
  let strip = $state<HTMLElement>();

  const focusTab = (tab: Tab) => queueMicrotask(() => document.getElementById(`tab-${tab.id}`)?.focus());

  /** ARIA tabs: arrows move and activate, Delete closes. */
  function onKey(e: KeyboardEvent, tab: Tab) {
    const i = pane.tabs.indexOf(tab), n = pane.tabs.length;
    const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined && !e.altKey) { e.preventDefault(); workspace.front(pane.tabs[to]); focusTab(pane.tabs[to]); }
    else if (e.key === 'Delete') { e.preventDefault(); onclose(tab); if (workspace.panes.includes(pane)) focusTab(pane.active); }
    else if (e.key === 'F10' && e.shiftKey) { e.preventDefault(); const r = (e.currentTarget as Element).getBoundingClientRect(); ontabmenu(tab, r.left, r.bottom + 4); }
  }

  // Drag: along the strip a tab changes places with its neighbours; over a pane's page it moves there.
  let drag = $state<{ tab: Tab; x: number; grab: number; moved: boolean } | null>(null);
  let over: number | null = null;
  function down(e: PointerEvent, tab: Tab) {
    if (e.button === 1) { e.preventDefault(); return onclose(tab); }
    if (e.button !== 0) return;
    workspace.front(tab);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag = { tab, x: 0, grab: e.clientX, moved: false };
  }
  function move(e: PointerEvent) {
    if (!drag || !strip) return;
    if (!drag.moved && Math.abs(e.clientX - drag.grab) < 6 && Math.abs(e.clientY - strip.getBoundingClientRect().top - 16) < 24) return;
    drag.moved = true;
    const box = strip.getBoundingClientRect(), stage = strip.closest('.stage')!.getBoundingClientRect();
    over = null;
    if (e.clientY > box.bottom + 16 && e.clientY < stage.bottom && e.clientX > stage.left && e.clientX < stage.right) {
      const usable = stage.width - GUTTER;
      const min = usable > 0 ? Math.min(0.5, MIN_PANE / usable) : 0.5;
      const splitAt = Math.min(1 - min, Math.max(min, workspace.ratio));
      const side = e.clientX > stage.left + usable * splitAt + GUTTER / 2 ? 1 : 0;
      if (workspace.split ? side !== at : pane.tabs.length > 1) over = side;
    }
    ondrop(over);
    // One cell of the strip is a tab and its 4 px gap.
    const cell = (box.width + 4) / pane.tabs.length, i = pane.tabs.indexOf(drag.tab);
    const width = Math.min(cell, 172), to = Math.max(0, Math.min(pane.tabs.length - 1, i + Math.round((e.clientX - drag.grab) / width)));
    if (over === null && to !== i) { workspace.move(drag.tab, at, to); drag.grab += (to - i) * width; }
    drag.x = over === null ? e.clientX - drag.grab : 0;
  }
  function up() {
    const d = drag, to = over;
    drag = null;
    over = null;
    ondrop(null);
    if (d?.moved && to !== null) morph(() => workspace.move(d.tab, to));
  }
</script>

<div class="head">
  <button class="tool back-btn" disabled={!active.canBack} onclick={() => { workspace.focusPane(at); active.back(); }} title="Quay lại (Alt + ←)" aria-label="Quay lại"><Icon name="ui-back" size="20px" /></button>
  <div class="tabs" role="tablist" aria-label="Các thẻ đang mở" bind:this={strip} style:--i={activeAt}>
    <i class="pill" class:drag={drag?.moved} style:--dx="{drag?.moved ? drag.x : 0}px" aria-hidden="true"></i>
    {#each pane.tabs as tab, i (tab.id)}
      {@const place = tab.place}
      <div class="tab" class:on={tab === active} class:drag={drag?.moved && drag.tab === tab} style:grid-column={i + 1} style:--dx={drag?.tab === tab ? `${drag.x}px` : null}>
        <button
          id="tab-{tab.id}"
          role="tab"
          class="name"
          tabindex={tab === active ? 0 : -1}
          aria-selected={tab === active}
          aria-controls="panel-{tab.id}"
          title={place.title}
          onpointerdown={(e) => down(e, tab)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
          onclick={() => workspace.front(tab)}
          onkeydown={(e) => onKey(e, tab)}
          oncontextmenu={(e) => { e.preventDefault(); e.stopPropagation(); ontabmenu(tab, e.clientX, e.clientY); }}
        ><Icon name={place.icon} hue={place.hue} size="16px" /><span class="label" class:han={tab.path.startsWith('/word/')}>{place.title}</span></button>
        {#if pane.tabs.length > 1 || workspace.split}<button class="x" tabindex="-1" onclick={() => onclose(tab)} title="Đóng thẻ (Ctrl + W)" aria-label="Đóng thẻ {place.title}"><Icon name="ui-close" size="16px" /></button>{/if}
      </div>
    {/each}
  </div>
  <button class="tool" disabled={workspace.full} onclick={() => { workspace.focusPane(at); workspace.open('/'); }} title="Thẻ mới (Ctrl + T)" aria-label="Thẻ mới"><Icon name="ui-plus" size="20px" /></button>
  <span class="spacer"></span>
  {#if at === workspace.panes.length - 1}
    <button class="tool split" aria-pressed={workspace.split} disabled={!workspace.split && workspace.full} onclick={() => morph(() => workspace.toggleSplit())} title={workspace.split ? 'Gộp về một khung (Ctrl + \\)' : 'Chia hai khung (Ctrl + \\)'} aria-label={workspace.split ? 'Gộp về một khung' : 'Chia hai khung'}><Icon name="ui-split" size="20px" /></button>
  {/if}
</div>

<style>
  /* 48 = 32 and 8 px around it; 8 in from the pane's 20 px corner, so the parts have 12 px corners. */
  .head { display: flex; align-items: center; gap: var(--s1); height: 48px; padding: var(--s2); box-shadow: inset 0 -1px 0 var(--border); }
  .tool, .name, .x { border: 0; background: transparent; color: var(--text-2); cursor: pointer; }
  .tool { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border-radius: var(--r-control);
    transition: background var(--fade) var(--ease-out, var(--ease-in)), color var(--fade) var(--ease-out, var(--ease-in)), transform var(--press, 90ms) var(--ease-out, var(--ease-in)); }
  .tool:hover:not(:disabled) { background: color-mix(in srgb, var(--primary) 12%, transparent); color: var(--text); }
  .tool:active:not(:disabled) { background: color-mix(in srgb, var(--primary) 20%, transparent); transform: scale(.94); }
  .tool:disabled { cursor: default; opacity: .4; }
  .tool[aria-pressed='true'] { background: var(--primary-soft); color: var(--primary-ink); }
  .spacer { flex: 1; }
  .tabs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 168px); gap: var(--s1); height: 32px; min-width: 0; }
  /* One pill glides behind the tab in front: only its transform changes. */
  .pill { grid-area: 1 / 1; border-radius: var(--r-control); background: var(--surface); box-shadow: var(--elev-1, inset 0 0 0 1px var(--border)); transform: translateX(calc(var(--i) * (100% + 4px) + var(--dx))); transition: transform var(--move) var(--ease-move); }
  .pill.drag { transition: none; z-index: 2; box-shadow: inset 0 0 0 1px var(--primary), var(--lift); }
  .tab { grid-row: 1; position: relative; display: flex; align-items: center; min-width: 0; border-radius: var(--r-control); transition: background var(--fade) var(--ease-out, var(--ease-in)); }
  .tab.drag { z-index: 3; transform: translateX(var(--dx)); }
  .tab:hover:not(.on) { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .name { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--s2); height: 32px; padding: 0 var(--s2); border-radius: var(--r-control); font-size: 14px; line-height: 20px; font-weight: 600; touch-action: none; }
  .tab:has(.x) .name { padding-right: var(--s1); }
  .on .name { color: var(--text); font-weight: 700; }
  .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .label.han { font-size: 16px; }
  .x { flex: none; display: grid; place-items: center; width: 24px; height: 24px; margin-right: var(--s1); padding: 0; border-radius: var(--r-part); opacity: 0;
    transition: opacity var(--fade) var(--ease-out, var(--ease-in)), background var(--fade) var(--ease-out, var(--ease-in)), color var(--fade) var(--ease-out, var(--ease-in)), transform var(--press, 90ms) var(--ease-out, var(--ease-in)); }
  .tab:hover .x, .on .x, .tab:focus-within .x { opacity: 1; }
  .x:hover { background: color-mix(in srgb, var(--text) 12%, transparent); color: var(--text); }
  .x:active { transform: scale(.94); }
  .name:focus-visible { outline-offset: -2px; }
</style>
