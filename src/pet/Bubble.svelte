<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import type { Word } from '../lib/types.ts';
  import { HSK_HUE, topicById, topicHue } from '../lib/data.ts';
  import { hskLevel } from '../lib/settings.svelte.ts';
  import { HUE_OF, hueVar } from '../lib/theme/themes.ts';
  import Phrases from '../lib/ui/Phrases.svelte';
  import Pinyin from '../lib/ui/Pinyin.svelte';
  import type { Anchor } from './geometry.ts';
  import { BUBBLE_ZOOM, clampZoom } from './geometry.ts';

  interface Props {
    word: Word;
    revealed: boolean;
    swapping: boolean;
    anchor: Anchor;
    starred: boolean;
    canSpeak: boolean;
    /** false for border skins and the peeking assistant: no side tail. */
    tail: boolean;
    /** Tail offset from the bubble's top, CSS px (when tail is shown). */
    tailTop?: number;
    showHanviet: boolean;
    showExample: boolean;
    onopen: () => void;
    onspeak: () => void;
    onsetupvoice: () => void;
    onpractice: () => void;
    onhandledown: (e: PointerEvent) => void;
    onhandlemove: (e: PointerEvent) => void;
    onknown: () => void;
    onstar: () => void;
    onreveal: () => void;
    onhover: (inside: boolean) => void;
    /** Bubble zoom (CSS zoom, so text stays sharp). */
    zoom: number;
    /** The corner grip changed the zoom; `done` once the drag or key press ends, to save it. */
    onzoom: (zoom: number, done: boolean) => void;
  }
  let p: Props = $props();
  const topic = $derived(p.word.topics[0] ? topicById.get(p.word.topics[0]) : undefined);
  const size = $derived([...p.word.hanzi].length > 3 ? 'long' : 'short');
  const level = $derived(hskLevel(p.word));
  /** Presses on controls act on them; anywhere else on the bubble starts a window drag. */
  const onControl = (t: EventTarget | null) => t instanceof Element && !!t.closest('button, a, input, select, textarea');

  // Resize grip on the bottom corner away from her: the bubble grows from her side, so that corner follows the pointer.
  let bubbleEl = $state<HTMLElement>();
  let resize: { x: number; y: number; z: number; w: number; h: number } | null = null;
  function gripDown(e: PointerEvent) {
    if (e.button !== 0 || !bubbleEl) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const r = bubbleEl.getBoundingClientRect();
    resize = { x: e.screenX, y: e.screenY, z: p.zoom, w: r.width, h: r.height };
  }
  function gripMove(e: PointerEvent) {
    if (!resize) return;
    const dir = p.anchor.h === 'right' ? -1 : 1;
    const f = ((resize.w + dir * (e.screenX - resize.x)) / resize.w + (resize.h + e.screenY - resize.y) / resize.h) / 2;
    const z = clampZoom(resize.z * f);
    if (z !== p.zoom) p.onzoom(z, false);
  }
  function gripUp() {
    if (!resize) return;
    resize = null;
    p.onzoom(p.zoom, true);
  }
  function gripKey(e: KeyboardEvent) {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    p.onzoom(clampZoom(p.zoom + d * BUBBLE_ZOOM.step), true);
  }
</script>

<div
  class="bubble"
  bind:this={bubbleEl}
  class:right={p.anchor.h === 'right'}
  class:notail={!p.tail}
  style:zoom={p.zoom === 1 ? null : p.zoom}
  style:--tail-top={p.tailTop === undefined ? null : `${p.tailTop / p.zoom}px`}
  role="dialog"
  aria-label="Từ mới"
  tabindex="-1"
  onpointerenter={() => p.onhover(true)}
  onpointerleave={() => p.onhover(false)}
  onpointerdown={(e) => { if (!onControl(e.target)) p.onhandledown(e); }}
  onpointermove={p.onhandlemove}
>
  <!-- Tail outside the bubble box, in the body's fill; hidden when `tail` is false. -->
  <svg class="tail" viewBox="0 0 15 20" aria-hidden="true"><polygon points="15,0 1.5,10 15,20" /><polyline points="12,1 1.5,10 12,19" /></svg>
  <div class="content" class:out={p.swapping}>
  <div class="meta">
    {#if topic}<span class="topic" style:--h={hueVar(topicHue(topic))}><Icon name={topic.icon} size="16px" /> {topic.title}</span>{/if}
    {#if (p.revealed && p.word.trap) || level}
      <span class="meta-right">
        {#if p.revealed && p.word.trap}
          <button
            class="trap-dot"
            style:--h={hueVar(HUE_OF.trap)}
            onclick={p.onopen}
            title="Bẫy Hán Việt: dễ nhầm với “{p.word.trap.vi}”"
          ><Icon name="trap" size="12px" /> Dễ nhầm</button>
        {/if}
        {#if level}<span class="hsk" style:--h={hueVar(HSK_HUE)}>HSK {level}</span>{/if}
      </span>
    {/if}
  </div>

  <!-- Hover pinyin stays off until the meaning is revealed, so it cannot give the answer away. -->
  <div class="head" data-has-pinyin={p.revealed ? '' : undefined} data-hover-pinyin={p.revealed ? undefined : 'off'}>
    <button class="hanzi han {size}" onclick={p.onopen} title="Mở trong app">{p.word.hanzi}</button>
  </div>

  {#if p.revealed}
    <div class="reveal">
      <div class="pinyin"><Pinyin text={p.word.pinyin} syllables={p.word.syllables} /></div>
      <div class="vi"><Phrases text={p.word.vi} /></div>
      {#if p.showHanviet && p.word.hanviet}<div class="hv">Hán Việt: {p.word.hanviet}</div>{/if}
      {#if p.showExample && p.word.ex}
        <div class="ex"><span class="han">{p.word.ex.zh}</span><br /><span class="ex-vi">{p.word.ex.vi}</span></div>
      {/if}
    </div>
  {:else}
    <button class="guess" onclick={p.onreveal}>Đoán nghĩa trước khi <b>xem đáp án</b></button>
  {/if}

  <div class="actions">
    <div class="marks">
      <button class="known" onclick={p.onknown} title="Đánh dấu đã biết"><Icon name="done" size="16px" /> Biết rồi</button>
      <button class="star" class:on={p.starred} onclick={p.onstar} title="Lưu vào sổ tay" aria-label="Lưu vào sổ tay" aria-pressed={p.starred}><Icon name="nav-notebook" size="16px" /></button>
    </div>
    <div class="tools">
      <button
        class="quick-practice"
        style:--h={hueVar(HUE_OF.practice)}
        onclick={p.onpractice}
        title="Luyện nhanh 2 phút"
        aria-label="Luyện nhanh"
      ><Icon name="nav-practice" size="16px" /></button>
      <button
        class="speak"
        class:off={!p.canSpeak}
        style:--h={hueVar(HUE_OF.listen)}
        onclick={p.canSpeak ? p.onspeak : p.onsetupvoice}
        title={p.canSpeak ? 'Nghe phát âm' : 'Chưa cài giọng đọc, bấm để cài'}
        aria-label="Nghe phát âm"
      ><Icon name="speaker" size="16px" /></button>
    </div>
  </div>
  </div>
  <button
    class="grip"
    title="Kéo để phóng to, thu nhỏ"
    aria-label="Cỡ bảng gợi ý"
    onpointerdown={gripDown}
    onpointermove={gripMove}
    onpointerup={gripUp}
    onpointercancel={gripUp}
    onlostpointercapture={gripUp}
    onkeydown={gripKey}
  ><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 16 16 8M12 16.5 16.5 12" /></svg></button>
</div>

<style>
  .bubble {
    position: relative;
    width: 264px;
    padding: var(--s4);
    background: var(--bubble-bg);
    color: var(--bubble-text);
    border-radius: var(--radius);
    /* Crisp 2 px ring on top of a subtle 1 px inner specular top edge. */
    box-shadow: inset 0 0 0 2px var(--bubble-border), inset 0 3px 0 0 rgb(255 255 255 / .55);
    /* One shadow for the body and the tail together: a box-shadow ran straight past the tail. */
    filter: drop-shadow(0 2px 4px rgb(0 0 0 / .22));
    text-align: center;
    cursor: grab;
    /* No overshoot past scale 1: Chrome can keep a will-change: transform layer at a raster scale it took during the
       pop, and one above 1 was then drawn downsampled, soft. */
    animation: pop var(--move) var(--ease-out);
    transform-origin: top left;
    will-change: transform;
  }
  :global(:root[data-theme='dark']) .bubble {
    box-shadow: inset 0 0 0 2px var(--bubble-border), inset 0 3px 0 0 rgb(255 255 255 / .08);
  }
  .bubble.right { transform-origin: top right; }
  .bubble :global(button) { cursor: pointer; }
  /* Tail on the side facing Tiểu Mai, level with her head: a 12×20 triangle just outside the box. */
  .tail {
    position: absolute;
    /* A straight run of edge (12px) below the corner arc, so corner and tail never merge into one bump; never below the
       last 30 px. */
    top: clamp(calc(var(--radius) + 12px), var(--tail-top, 26px), calc(100% - 30px));
    left: -11px;
    width: 15px;
    height: 20px;
    pointer-events: none;
  }
  .tail polygon { fill: var(--bubble-bg); }
  .tail polyline { fill: none; stroke: var(--bubble-border); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .bubble.right .tail { left: auto; right: -11px; transform: scaleX(-1); }
  .bubble.notail .tail { display: none; }
  /* In the bottom corner away from her, its two strokes inside the corner's curve. */
  .grip { position: absolute; right: 0; bottom: 0; width: 20px; height: 20px; padding: 0; border: 0; background: none; color: var(--text-2); opacity: .55; touch-action: none; transition: opacity var(--fade) var(--ease-out), color var(--fade) var(--ease-out); }
  .bubble .grip { cursor: nwse-resize; }
  .bubble.right .grip { right: auto; left: 0; transform: scaleX(-1); cursor: nesw-resize; }
  .grip:hover, .grip:active, .grip:focus-visible { opacity: 1; color: var(--primary-ink); }
  .grip svg { display: block; width: 100%; height: 100%; }
  .grip path { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  @keyframes pop { from { transform: scale(.9); opacity: 0; } }

  .content { transition: opacity var(--move) var(--ease-out); }
  .content.out { opacity: 0; pointer-events: none; }
  .meta { display: flex; justify-content: space-between; align-items: center; gap: var(--s2); min-height: 20px; font-size: 12px; line-height: 16px; font-weight: 700; }
  .meta-right { display: inline-flex; align-items: center; gap: var(--s1); flex: none; margin-left: auto; }
  /* Small text in a hue is mixed toward the text colour so it keeps 4.5:1 on the bubble and on its tint. */
  .topic { display: inline-flex; align-items: center; gap: var(--s1); min-width: 0; text-align: left; color: color-mix(in srgb, var(--h) 60%, var(--bubble-text)); }
  .trap-dot { display: inline-flex; align-items: center; gap: 3px; border: 0; padding: 2px 6px; border-radius: 10px; font-size: 11px; line-height: 16px; font-weight: 700; white-space: nowrap; background: color-mix(in srgb, var(--h) 14%, var(--bubble-bg)); color: color-mix(in srgb, var(--h) 55%, var(--bubble-text)); transition: background var(--fade) var(--ease-out), transform var(--press) var(--ease-spring); }
  .trap-dot:hover { background: color-mix(in srgb, var(--h) 24%, var(--bubble-bg)); }
  .trap-dot:active { transform: scale(.94); }
  .hsk { flex: none; padding: 2px var(--s2); border-radius: 10px; background: color-mix(in srgb, var(--h) 12%, var(--bubble-bg)); color: color-mix(in srgb, var(--h) 55%, var(--bubble-text)); }
  .head { display: flex; align-items: center; justify-content: center; margin-top: var(--s1); }
  .hanzi { display: block; padding: 0 var(--s2); border: 0; border-radius: var(--r-control); background: none; font-size: 48px; line-height: 56px; color: var(--bubble-text); transition: background var(--fade) var(--ease-out), transform var(--press) var(--ease-spring); }
  .hanzi.long { font-size: 32px; line-height: 40px; }
  .hanzi:hover { background: color-mix(in srgb, var(--primary) 12%, transparent); }
  .hanzi:active { background: color-mix(in srgb, var(--primary) 20%, transparent); transform: scale(.98); }
  .reveal { animation: reveal var(--move) var(--ease-out); }
  @keyframes reveal { from { opacity: 0; transform: translateY(4px); } }
  .pinyin { font-size: 16px; line-height: 24px; }
  .vi { font-weight: 800; font-size: 20px; line-height: 24px; text-wrap: balance; }
  .hv, .ex-vi { color: color-mix(in srgb, var(--text-2) 60%, var(--bubble-text)); }
  .hv { margin-top: var(--s1); font-size: 14px; line-height: 20px; }
  .ex { margin-top: var(--s2); padding: var(--s2) var(--s3); border-radius: var(--r-control); background: color-mix(in srgb, var(--surface-2) 65%, var(--bubble-bg)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--border) 70%, transparent); font-size: 12px; line-height: 20px; }
  .ex .han { font-size: 16px; line-height: 28px; }

  /* The controls share one height, and both ends sit 16 px in from the bubble's edge. */
  .actions { display: flex; justify-content: space-between; align-items: center; margin-top: var(--s3); }
  .marks, .tools { display: flex; gap: var(--s2); }
  .marks button, .tools button, .guess { display: inline-flex; align-items: center; justify-content: center; gap: var(--s1); height: var(--part); min-width: var(--part); padding: 0; border: 0; border-radius: var(--r-control); font-size: 12px; line-height: 16px; font-weight: 700; transition: background var(--fade) var(--ease-out), color var(--fade) var(--ease-out), transform var(--press) var(--ease-spring); }
  :is(.marks button, .tools button, .guess) { --c: var(--text-2); background: color-mix(in srgb, var(--c) 12%, var(--bubble-bg)); color: color-mix(in srgb, var(--c) 60%, var(--bubble-text)); }
  :is(.marks button, .tools button, .guess):hover { background: color-mix(in srgb, var(--c) 24%, var(--bubble-bg)); }
  :is(.marks button, .tools button, .guess):active { transform: scale(.94); }
  .marks .known { --c: var(--good); padding: 0 10px 0 var(--s2); }
  .marks .star.on { --c: var(--hue-amber); background: var(--c); color: var(--bubble-bg); }
  .quick-practice { --c: var(--h); }
  .speak:not(.off) { --c: var(--h); }
  .guess { --c: var(--primary); margin-top: var(--s2); padding: 0 var(--s3); color: var(--bubble-text); font-weight: 600; }
  .guess b { color: color-mix(in srgb, var(--primary-ink) 80%, var(--bubble-text)); }
  .hanzi:focus-visible, .guess:focus-visible, .trap-dot:focus-visible, .tools button:focus-visible, .marks button:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: 2px; }
  .grip:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: -2px; border-radius: 6px; }
</style>
