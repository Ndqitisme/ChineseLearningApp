<script lang="ts">
  import type { Snippet } from 'svelte';

  /** One setting: its name on the left, its control at the right edge. In a narrow pane a wide control takes a line of its own. */
  let { title, desc, off = false, group = false, children }: {
    title: string;
    desc?: string;
    /** It has no effect just now: another setting switches it off. */
    off?: boolean;
    /** Holds controls with labels of their own, so the row is not a label itself. */
    group?: boolean;
    children: Snippet;
  } = $props();
</script>

<svelte:element this={group ? 'div' : 'label'} class="set" class:off class:press={!group}>
  <span class="text"><span class="name">{title}</span>{#if desc}<span class="muted small">{desc}</span>{/if}</span>
  <span class="control">{@render children()}</span>
</svelte:element>

<style>
  .set { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s2) var(--s4); min-height: 52px; padding: var(--s2) var(--s5);
    transition: background var(--fade) var(--ease-out, var(--ease-in)), color var(--quick) var(--ease-out, var(--ease-in)); }
  .press { cursor: pointer; }
  .press:hover:not(.off) { background: color-mix(in srgb, var(--primary) 4%, transparent); }
  .text { flex: 1 1 136px; display: flex; flex-direction: column; min-width: 0; text-wrap: pretty; overflow-wrap: anywhere; }
  .name { font-weight: 600; }
  .control { flex: 0 1 auto; display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2) var(--s3); min-width: 0; }
  .off { color: var(--text-2); cursor: default; }
</style>
