<script lang="ts">
  // The gutter between two panes (ARIA window splitter): drag, or arrows, Home, End; Enter folds the first pane to its
  // smallest and back. Harmonic stops (0.382 / 0.5 / 0.618) hold on within 12 px, and a double click toggles 62/38 and 50/50.
  import { dividerRatio, GUTTER, MIN_PANE, PHI_RATIO, SNAP_RATIOS, workspace } from '../workspace.svelte.ts';

  let { width }: { width: number } = $props();
  let dragging = $state(false);
  let frame = 0, before = PHI_RATIO;
  const min = $derived(width > GUTTER ? Math.min(0.5, MIN_PANE / (width - GUTTER)) : 0.5);
  const shown = $derived(Math.min(1 - min, Math.max(min, workspace.ratio)));
  const percent = (r: number) => Math.round(r * 100);

  function move(e: PointerEvent) {
    if (!dragging) return;
    const x = e.clientX, stage = (e.currentTarget as Element).parentElement!;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { workspace.ratio = dividerRatio(x - stage.getBoundingClientRect().left - GUTTER / 2, width); });
  }
  function onKey(e: KeyboardEvent) {
    const usable = width - GUTTER, x = shown * usable;
    const to: Record<string, () => number> = {
      ArrowLeft: () => dividerRatio(x - 16, width),
      ArrowRight: () => dividerRatio(x + 16, width),
      Home: () => min,
      End: () => 1 - min,
      Enter: () => { if (Math.abs(shown - min) < 0.001) return before; before = shown; return min; },
    };
    if (!to[e.key]) return;
    e.preventDefault();
    const next = to[e.key]();
    // Clear any of the three magnetic stops smoothly if an arrow step stayed caught on it.
    if (e.key.startsWith('Arrow') && next === shown && (SNAP_RATIOS as readonly number[]).includes(next)) {
      const step = e.key === 'ArrowLeft' ? -16 : 16;
      workspace.ratio = Math.min(1 - min, Math.max(min, (x + step) / usable));
    } else {
      workspace.ratio = next;
    }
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
  aria-valuenow={percent(shown)}
  aria-valuemin={percent(min)}
  aria-valuemax={percent(1 - min)}
  title="Kéo để đổi độ rộng, bấm đúp để chia tỷ lệ vàng 62/38 (rộng ít nhất {MIN_PANE} px)"
  onpointerdown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); dragging = true; } }}
  onpointermove={move}
  onpointerup={() => (dragging = false)}
  onpointercancel={() => (dragging = false)}
  ondblclick={() => (workspace.ratio = Math.abs(shown - Math.min(1 - min, PHI_RATIO)) < 0.005 ? 0.5 : PHI_RATIO)}
  onkeydown={onKey}
></div>

<style>
  .divider { grid-area: 1 / 2 / -1; position: relative; z-index: 4; cursor: col-resize; touch-action: none; outline: none; }
  /* The gutter is 8 px; the grip area reaches over both edges to 24. */
  .divider::before { content: ''; position: absolute; inset: 0 -8px; }
  .divider::after { content: ''; position: absolute; left: 2px; top: calc(50% - 20px); width: 4px; height: 40px; border-radius: 2px; background: color-mix(in srgb, var(--text) 24%, transparent);
    transition: transform var(--quick) var(--ease-spring, cubic-bezier(0.34, 1.32, 0.64, 1)), background var(--fade) var(--ease-out, var(--ease-in)); }
  .divider:hover::after, .divider.dragging::after { background: var(--primary); transform: scaleY(1.6); }
  .divider.dragging::after { transform: scaleY(1.75) scaleX(1.25); }
  .divider:focus-visible::after { background: var(--primary); outline: 2px solid var(--primary-ink); outline-offset: 2px; }
</style>
