<script lang="ts" module>
  import type { IconName } from '../../lib/ui/icon-names.ts';
  export interface MenuItem { label: string; icon: IconName; hint?: string; off?: boolean; run: () => void }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';

  /** A context menu at a point, kept inside the window. */
  let { x, y, items, onclose }: { x: number; y: number; items: MenuItem[]; onclose: () => void } = $props();
  let el: HTMLElement;
  let pos = $state({ left: 0, top: 0, origin: 'top left', up: false });
  const buttons = () => [...el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];

  onMount(() => {
    const from = document.activeElement;
    const flipX = x + el.offsetWidth + 8 > innerWidth;
    const flipY = y + el.offsetHeight + 8 > innerHeight;
    pos = {
      left: Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)),
      top: flipY ? Math.max(8, y - el.offsetHeight) : Math.max(8, y),
      origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`,
      up: flipY,
    };
    buttons()[0]?.focus({ preventScroll: true });
    return () => { if (from instanceof HTMLElement && from.isConnected && el.contains(document.activeElement)) from.focus({ preventScroll: true }); };
  });
  function onKey(e: KeyboardEvent) {
    const all = buttons(), i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onclose(); }
  }
</script>

<svelte:window onpointerdowncapture={(e) => { if (!el.contains(e.target as Node)) onclose(); }} onblur={onclose} onresize={onclose} />

<div class="menu" role="menu" tabindex="-1" bind:this={el} onkeydown={onKey} style:left="{pos.left}px" style:top="{pos.top}px" style:transform-origin={pos.origin} style:--shift={pos.up ? '4px' : '-4px'}>
  {#each items as item (item.label)}
    <button role="menuitem" disabled={item.off} onclick={() => { onclose(); item.run(); }}><Icon name={item.icon} size="20px" /><span>{item.label}</span>{#if item.hint}<small>{item.hint}</small>{/if}</button>
  {/each}
</div>

<style>
  .menu { position: fixed; z-index: 1100; display: flex; flex-direction: column; min-width: 240px; padding: var(--s1); border-radius: var(--r-control); background: var(--surface); box-shadow: inset 0 0 0 1px var(--border), var(--lift); animation: open var(--quick) var(--ease-out, var(--ease-in)); }
  button { display: flex; align-items: center; gap: var(--s2); height: 36px; padding: 0 var(--s2); border: 0; border-radius: var(--r-part); background: transparent; color: var(--text); font-size: 14px; line-height: 20px; font-weight: 600; text-align: left; white-space: nowrap; cursor: pointer;
    transition: background var(--fade) var(--ease-out, var(--ease-in)), transform var(--press, 90ms) var(--ease-out, var(--ease-in)); }
  button:hover:not(:disabled), button:focus-visible { background: color-mix(in srgb, var(--primary) 12%, transparent); }
  button:active:not(:disabled) { background: color-mix(in srgb, var(--primary) 18%, transparent); transform: scale(.985); }
  button:focus-visible { outline-offset: -2px; }
  button:disabled { color: var(--text-2); opacity: .6; cursor: default; }
  small { margin-left: auto; padding-left: var(--s4); color: var(--text-2); font-size: 12px; font-weight: 400; }
  @keyframes open { from { opacity: 0; transform: scale(.96) translateY(var(--shift, -4px)); } }
</style>
