<script lang="ts">
  /** Slider: a 4 px track filled up to a 20 px knob. */
  let { min, max, step = 1, value, oninput, label, disabled = false }: { min: number; max: number; step?: number; value: number; oninput: (v: number) => void; label?: string; disabled?: boolean } = $props();
  const frac = $derived((value - min) / (max - min));
</script>

<input class="range" type="range" {min} {max} {step} {value} {disabled} aria-label={label} style:--p={frac} oninput={(e) => oninput(+e.currentTarget.value)} />

<style>
  .range {
    /* The knob travels over the track less its own width; the fill ends under its centre. */
    --end: calc(10px + (100% - 20px) * var(--p));
    flex: none; width: 200px; height: 24px; margin: 0; appearance: none; cursor: pointer; border-radius: 12px;
    background: linear-gradient(to right, var(--primary-fill) var(--end), var(--field) 0) center / 100% 4px no-repeat;
  }
  .range::-webkit-slider-runnable-track { height: 24px; }
  .range::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; margin-top: 2px; border-radius: 50%; background: var(--surface); border: 6px solid var(--primary-fill); box-shadow: 0 0 0 2px var(--surface), 0 1px 4px rgb(0 0 0 / .18); transition: border-width var(--quick) var(--ease-spring), box-shadow var(--fade) var(--ease-out); }
  :global([data-theme='dark']) .range::-webkit-slider-thumb { box-shadow: 0 0 0 2px var(--surface), 0 2px 6px rgb(0 0 0 / .45); }
  .range:hover:not(:disabled)::-webkit-slider-thumb { border-width: 5px; box-shadow: 0 0 0 2px var(--surface), 0 2px 6px rgb(0 0 0 / .22); }
  .range:active:not(:disabled)::-webkit-slider-thumb { border-width: 7px; transition-duration: var(--press); }
  .range:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: 2px; }
  .range:disabled { cursor: default; --primary-fill: var(--field); opacity: .6; }
</style>
