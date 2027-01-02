<script lang="ts">
  /** On/off control. The knob sits 4 px in from a 24 px track, so its curve and the track's share a centre. */
  let { checked, onchange, disabled = false }: { checked: boolean; onchange: (on: boolean) => void; disabled?: boolean } = $props();
</script>

<span class="switch" class:disabled aria-disabled={disabled || undefined}>
  <input type="checkbox" role="switch" {checked} {disabled} onchange={(e) => onchange(e.currentTarget.checked)} />
  <i class="knob" aria-hidden="true"></i>
</span>

<style>
  .switch { position: relative; display: inline-block; flex: none; width: 40px; height: 24px; border-radius: 12px; background: var(--surface); box-shadow: inset 0 0 0 2px var(--field); cursor: pointer; transition: background var(--quick) var(--ease-out), box-shadow var(--quick) var(--ease-out); }
  .switch:has(:checked) { background: var(--primary-fill); box-shadow: none; }
  .switch:hover:not(.disabled, :has(:checked)) { background: color-mix(in srgb, var(--primary) 12%, var(--surface)); }
  .switch:has(:focus-visible) { outline: 2px solid var(--primary-ink); outline-offset: 2px; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: inherit; }
  .knob { position: absolute; top: 4px; left: 4px; width: 16px; height: 16px; border-radius: 50%; background: var(--field); pointer-events: none; transform: scale(.75); transition: transform var(--move) var(--ease-spring), background var(--quick) var(--ease-out); }
  .switch:has(:checked) .knob { background: var(--surface); transform: translateX(16px); }
  .switch:hover:not(.disabled, :has(:checked)) .knob { transform: scale(.875); }
  .switch:active:not(.disabled):not(:has(:checked)) .knob { transform: scale(.92, .78); transition-duration: var(--press); }
  .switch:active:not(.disabled):has(:checked) .knob { transform: translateX(16px) scale(1.12, .9); transition-duration: var(--press); }
  .disabled { cursor: default; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--field) 50%, var(--surface)); }
  .disabled .knob { background: color-mix(in srgb, var(--field) 50%, var(--surface)); }
  .disabled:has(:checked) { background: color-mix(in srgb, var(--field) 50%, var(--surface)); }
  @media (forced-colors: active) { .switch { border: 1px solid; } .knob { background: CanvasText !important; } }
</style>
