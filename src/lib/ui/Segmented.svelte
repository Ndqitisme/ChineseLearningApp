<script lang="ts" generics="V extends string | number">
  import Icon from './Icon.svelte';
  import type { IconName } from './icon-names.ts';

  /** One choice out of a few, all in view. Equal parts, so the thumb only slides. Styles: .seg in main/app.css. */
  let { value, options, onchange, label, disabled = false, busy = false }: {
    value: V;
    options: readonly { value: V; label: string; icon?: IconName }[];
    onchange: (value: V) => void;
    label: string;
    /** Nothing it sets is in use: greyed, and the choice stays. */
    disabled?: boolean;
    /** Cannot be pressed just now, without looking switched off. */
    busy?: boolean;
  } = $props();
  const at = $derived(options.findIndex((o) => o.value === value));
</script>

<div class="seg" class:off={disabled} role="group" aria-label={label} aria-busy={busy || undefined}>
  {#if at >= 0}<i class="thumb" style:--at={at} aria-hidden="true"></i>{/if}
  {#each options as o, i (o.value)}
    <button type="button" class="chip" class:on={i === at} style:grid-column={i + 1} aria-pressed={i === at} disabled={disabled || busy} onclick={() => onchange(o.value)}>{#if o.icon}<Icon name={o.icon} />{/if}{o.label}</button>
  {/each}
</div>
