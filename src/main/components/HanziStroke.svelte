<script lang="ts" module>
  import type { CharacterJson } from 'hanzi-writer';

  /** Stroke data ships with the app (public/strokes, Arphic Public License). */
  export function loadStrokes(char: string, onLoad: (data: CharacterJson) => void, onError: (e: unknown) => void) {
    fetch(`/strokes/${encodeURIComponent(char)}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`no stroke data for ${char}`))))
      .then(onLoad, onError);
  }
</script>

<script lang="ts">
  import HanziWriter from 'hanzi-writer';
  import { onMount } from 'svelte';

  interface Props {
    char: string;
    size?: number;
    /** animate: play once on mount; sequence: show only the outline until play(); quiz: the learner draws. */
    mode?: 'animate' | 'sequence' | 'quiz' | 'static';
    showOutline?: boolean;
    /** quiz: play the stroke-order demo first, then let the learner draw. */
    demoFirst?: boolean;
    oncomplete?: (mistakes: number) => void;
    onmistake?: () => void;
    onerror?: () => void;
  }
  let { char, size = 160, mode = 'animate', showOutline = true, demoFirst = false, oncomplete, onmistake, onerror }: Props = $props();
  let el: HTMLDivElement;
  let writer: HanziWriter | undefined;
  let alive = true;
  let failed = false;
  let nextStroke = 0;
  let demoing = false;

  const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  /** `#rrggbb` a mixed p (0–1) toward b in sRGB; non-hex input returns a. */
  const mix = (a: string, b: string, p: number) => {
    const hex = /^#([0-9a-f]{6})$/i;
    if (!hex.test(a) || !hex.test(b)) return a;
    const ch = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
    return '#' + [1, 3, 5].map((i) => Math.round(ch(a, i) * p + ch(b, i) * (1 - p)).toString(16).padStart(2, '0')).join('');
  };
  /** A colour token as rgb(): hanzi-writer reads only hex and rgb(), and --primary-fill is a color-mix. */
  const rgb = (name: string) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    el.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const m = c.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
    return m ? `rgb(${m.slice(1, 4).map((v) => Math.round(Number(v) * 255)).join(', ')})` : c;
  };
  // Strokes not yet drawn: in the quiz the outline is a faint tracing aid; elsewhere (the word page) it is the headword
  // itself while the animation runs, so it must read at 3:1.
  const outline = () => (mode === 'quiz' ? css('--border') : mix(css('--text-2'), css('--surface'), 0.7));

  function startQuiz() {
    if (!writer || failed) return;
    nextStroke = 0;
    try {
      writer.quiz({
        onMistake: () => onmistake?.(),
        onCorrectStroke: (s: { strokeNum: number }) => (nextStroke = s.strokeNum + 1),
        onComplete: (s: { totalMistakes: number }) => oncomplete?.(s.totalMistakes),
      }).catch(() => {});
    } catch { /* stroke data failed to load */ }
  }

  onMount(() => {
    writer = HanziWriter.create(el, char, {
      width: size,
      height: size,
      padding: 6,
      showOutline,
      showCharacter: mode !== 'sequence',
      strokeColor: css('--text'),
      outlineColor: outline(),
      // Drawn radical strokes, the learner's ink and the hint flash carry meaning on the board, so 3:1 against it and
      // against the outline: --primary-fill (Hoa anh đào's light pink was 2.7:1 and 2.1:1, the light accents under 2.2:1).
      // The ink is a 4px line whose core renders lighter than its colour, so it takes the deeper --primary-ink.
      radicalColor: rgb('--primary-fill'),
      highlightColor: rgb('--primary-fill'),
      drawingColor: rgb('--primary-ink'),
      strokeAnimationSpeed: 1.2,
      delayBetweenStrokes: 180,
      showHintAfterMisses: 3,
      charDataLoader: (ch, onLoad, onErr) => loadStrokes(ch, onLoad, (e) => {
        failed = true;
        if (alive) onerror?.();
        onErr(e);
      }),
      onLoadCharDataError: () => { failed = true; },
    });
    if (mode === 'animate') play();
    if (mode === 'quiz') {
      if (demoFirst) demo();
      else startQuiz();
    }
    return () => { alive = false; writer?.cancelQuiz?.(); el.replaceChildren(); };
  });

  /** Plays the stroke order; resolves when the last stroke is drawn (or immediately if data failed to load). */
  export async function play(): Promise<void> {
    if (!writer || failed) return;
    try { await writer.animateCharacter(); } catch { /* stroke data failed to load */ }
  }
  export function replay() {
    if (!writer || failed) return;
    try { writer.animateCharacter().catch(() => {}); } catch { /* stroke data failed to load */ }
  }

  /** Quiz mode: show how the character is written, then start (again) from the first stroke. */
  export async function demo() {
    if (!writer || failed || demoing) return;
    demoing = true;
    try {
      writer.cancelQuiz();
      await play();
      if (!alive || failed) return;
      await new Promise((r) => setTimeout(r, 700));
      if (!alive || failed) return;
      await writer.hideCharacter({ duration: 300 });
      if (alive && !failed) startQuiz();
    } catch {
      /* stroke data failed to load */
    } finally {
      demoing = false;
    }
  }

  /** Quiz mode: flash the stroke the learner should draw next. */
  export function hint() {
    if (!writer || failed || demoing) return;
    try { writer.highlightStroke(nextStroke).catch(() => {}); } catch { /* stroke data failed to load */ }
  }
</script>

<div
  class="stroke"
  bind:this={el}
  style:width="{size}px"
  style:height="{size}px"
  role="img"
  aria-label="Thứ tự nét chữ {char}"
  data-hover-pinyin="off"
></div>

<style>
  /* Rice-grid exercise square (米字格): crisp middle lines plus faint diagonals on the card surface. */
  .stroke {
    flex: none; border-radius: var(--r-control); box-shadow: var(--elev-1, inset 0 0 0 1px var(--border));
    background:
      linear-gradient(var(--border), var(--border)) center / 100% 1px no-repeat,
      linear-gradient(var(--border), var(--border)) center / 1px 100% no-repeat,
      linear-gradient(45deg, transparent calc(50% - .5px), color-mix(in srgb, var(--border) 48%, transparent) calc(50% - .5px), color-mix(in srgb, var(--border) 48%, transparent) calc(50% + .5px), transparent calc(50% + .5px)),
      linear-gradient(-45deg, transparent calc(50% - .5px), color-mix(in srgb, var(--border) 48%, transparent) calc(50% - .5px), color-mix(in srgb, var(--border) 48%, transparent) calc(50% + .5px), transparent calc(50% + .5px)),
      var(--surface);
  }
</style>
