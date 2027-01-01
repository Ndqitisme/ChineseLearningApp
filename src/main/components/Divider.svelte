<script lang="ts">
  // The gutter between two panes (ARIA window splitter): drag, or arrows, Home, End; Enter folds the first pane to its
  // smallest and back. The middle holds on within 12 px, and a double click returns to it.
  import { dividerRatio, GUTTER, MIN_PANE, workspace } from '../workspace.svelte.ts';

  let { width }: { width: number } = $props();
  let dragging = $state(false);
  let frame = 0, before = 0.5;
  const min = $derived(dividerRatio(0, width));
  const percent = (r: number) => Math.round(r * 100);

  function move(e: PointerEvent) {
    if (!dragging) return;
    const x = e.clientX, stage = (e.currentTarget as Element).parentElement!;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { workspace.ratio = dividerRatio(x - stage.getBoundingClientRect().left - GUTTER / 2, width); });
  }
  function onKey(e: KeyboardEvent) {
    const usable = width - GUTTER, x = workspace.ratio * usable;
    const to: Record<string, () => number> = {
      ArrowLeft: () => dividerRatio(x - 16, width), ArrowRight: () => dividerRatio(x + 16, width),
      Home: () => min, End: () => 1 - min,
      Enter: () => { if (workspace.ratio === min) return before; before = workspace.ratio; return min; },
    };
    if (!to[e.key]) return;
    e.preventDefault();
    const next = to[e.key]();
    // A 16 px step never clears the middle's 12 px hold on its own.
    workspace.ratio = next === 0.5 && workspace.ratio === 0.5 && e.key.startsWith('Arrow') ? 0.5 + ((e.key === 'ArrowLeft' ? -16 : 16) / usable) : next;
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a focusable separator is a widget) -->
<div
  class="divider"
  class:dragging
  role="separator"
  tabindex="0"
  aria-orientation="vertical"
  aria-label="Độ rộng khung 1"
  aria-valuenow={percent(workspace.ratio)}
  aria-valuemin={percent(min)}
  aria-valuemax={percent(1 - min)}
  title="Kéo để đổi độ rộng, bấm đúp để chia đều (rộng ít nhất {MIN_PANE} px)"
  onpointerdown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); dragging = true; } }}
  onpointermove={move}
  onpointerup={() => (dragging = false)}
  onpointercancel={() => (dragging = false)}
  ondblclick={() => (workspace.ratio = 0.5)}
  onkeydown={onKey}
></div>

<style>
  .divider { grid-area: 1 / 2 / -1; position: relative; z-index: 4; cursor: col-resize; touch-action: none; outline: none; }
  /* The gutter is 8 px; the grip area reaches over both edges to 24. */
  .divider::before { content: ''; position: absolute; inset: 0 -8px; }
  .divider::after { content: ''; position: absolute; left: 2px; top: calc(50% - 20px); width: 4px; height: 40px; border-radius: 2px; background: color-mix(in srgb, var(--text) 24%, transparent); transition: transform var(--quick) var(--ease-in), background var(--fade) linear; }
  .divider:hover::after, .divider.dragging::after { background: var(--primary); transform: scaleY(1.6); }
  .divider:focus-visible::after { background: var(--primary); outline: 2px solid var(--primary-ink); outline-offset: 2px; }
</style>
