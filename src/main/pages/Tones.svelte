<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import { PitchDetector } from 'pitchy';
  import { parseMarked, type Tone } from '../../lib/pinyin.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import { acceptedTones, scoreTones, template, TONE_NAME, type ToneResult } from '../../lib/tones.ts';
  import type { Word } from '../../lib/types.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { deckFrom, shuffle } from '../deck.ts';

  import { untrack } from 'svelte';
  let { params }: { params: string[] } = $props();
  const deck = untrack(() => deckFrom(params));
  // Tone drills work best on short words.
  const queue: Word[] = shuffle(deck.words.filter((w) => w.syllables.length <= 3 && w.syllables.every((s) => s.py))).slice(0, 10);

  let index = $state(0);
  let picks = $state<(Tone | null)[]>([]);
  let checked = $state(false);
  let recording = $state(false);
  let result = $state<ToneResult | null>(null);
  let micError = $state<string[]>([]);
  let score = $state(0);
  let nextRow = $state<HTMLElement>();
  // The row is in view before the check: when the pill appears the page does not move under the pointer.
  $effect(() => { if (word) revealRow(nextRow); });

  const word = $derived(queue[index]);
  const tones = $derived(word ? word.syllables.map((s) => s.tone) : []);
  const bases = $derived(word ? word.syllables.map((s) => parseMarked(s.py).base) : []);
  /** Tone sandhi (不对 búduì, 一起 yìqǐ, 你好 níhǎo): the spoken tone counts as right too. */
  const accepted = $derived(word ? acceptedTones(word.hanzi, word.syllables) : []);
  const allRight = $derived(picks.every((p, i) => p !== null && accepted[i]?.includes(p)));
  $effect(() => { picks = tones.map(() => null); });

  // The drill keeps only its own score: picking tones says nothing about recalling the whole word, so it writes
  // no review schedule.
  function check() {
    if (!word) return;
    checked = true;
    if (allRight) score++;
  }
  function next() {
    if (recording) return;
    index++;
    checked = false;
    result = null;
  }

  /** getUserMedia failures, by the cause the learner can act on: the state, then what to do. */
  function micMessage(e: unknown): string[] {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return ['Không tìm thấy micro.', 'Cắm micro rồi thử lại.'];
    if (name === 'NotReadableError' || name === 'AbortError') return ['Micro đang được ứng dụng khác dùng.', 'Tắt ứng dụng đó rồi thử lại.'];
    return ['Tiểu Mai chưa được phép dùng micro.', 'Cho phép trong cài đặt quyền riêng tư của hệ điều hành.'];
  }

  async function record(seconds = 2.2) {
    // Set before any await: a double click must not open two microphone streams.
    if (recording || !word) return;
    recording = true;
    micError = [];
    result = null;
    // Scored against the word the recording was made for, whatever the page shows by the time it ends.
    const forIndex = index, forTones = tones;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      micError = micMessage(e);
      recording = false;
      return;
    }
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const detector = PitchDetector.forFloat32Array(analyser.fftSize);
    const buffer = new Float32Array(analyser.fftSize);
    const samples: (number | null)[] = [];
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buffer);
      const [pitch, clarity] = detector.findPitch(buffer, ctx.sampleRate);
      samples.push(clarity > 0.88 && pitch > 70 && pitch < 600 ? pitch : null);
    }, 10);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    await ctx.close();
    recording = false;
    if (index === forIndex) result = scoreTones(samples, forTones);
  }

  /** The plot is drawn at its frame's own pixel width, 10px in from the sides. The pitch range stops 20px short of the
   *  top and bottom, so a level tone is not read as the frame's edge. */
  let plotW = $state(600);
  const PLOT_H = 168, INSET = 10, HEADROOM = 20, GAP = 6;
  const plotX = (f: number) => INSET + f * (plotW - 2 * INSET);
  const plotY = (v: number) => HEADROOM + (1 - v) * (PLOT_H - 2 * HEADROOM);
  const points = (values: number[], x0: number, x1: number) => values.map((v, i) => [x0 + (i / (values.length - 1)) * (x1 - x0), plotY(v)]);
  const line = (pts: number[][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const path = (values: number[]) => (values.length ? line(points(values, plotX(0), plotX(1))) : '');
  /** The dashes of .tpl: 8 on, 6 off. */
  const DASH = 8, PERIOD = 14;
  /** Syllable k of n: its own segment of the reference, kept GAP px clear of the dividers on each side. Its pathLength
   *  stretches the dashes a little so the segment ends on a whole dash, not a loose speck. */
  function sylPath(t: Tone, k: number, n: number) {
    const pts = points(template([t]), plotX(k / n) + (k ? GAP : 0), plotX((k + 1) / n) - (k < n - 1 ? GAP : 0));
    const len = pts.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - pts[i][0], y - pts[i][1]), 0);
    return { d: line(pts), pathLength: Math.max(1, Math.round((len + PERIOD - DASH) / PERIOD)) * PERIOD - (PERIOD - DASH) };
  }
</script>

<div class="page">
  <h1><Icon name="tones" hue={HUE_OF.tones} /> Thanh điệu</h1>
  <p class="lead">{deck.title}<br />Chọn thanh cho từng âm tiết, sau đó đọc to để so đường cao&nbsp;độ.</p>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if word}
    <div class="card drill">
      <div class="bar"><span class="muted num">Từ {index + 1}/{queue.length}, đúng {score}</span>{#if speechAvailable()}<button class="btn" onclick={() => speak(word.hanzi).catch(() => {})}><Icon name="speaker" /> Nghe mẫu</button>{/if}</div>
      <div class="hz han" data-hover-pinyin="off">{word.hanzi}</div>
      <div class="vi">{word.vi}</div>

      <div class="sylls" data-hover-pinyin="off">
        {#each bases as base, i (i)}
          <div class="syl">
            <b class="base">{checked ? word.syllables[i].py : base}</b>
            <div class="tones" role="group" aria-label="Thanh của âm {i + 1}">
              {#each [1, 2, 3, 4, 5] as t (t)}
                <button
                  class="tone t{t}"
                  class:on={picks[i] === t}
                  class:right={checked && (tones[i] === t || (picks[i] === t && accepted[i].includes(t)))}
                  class:wrong={checked && picks[i] === t && !accepted[i].includes(t)}
                  aria-pressed={picks[i] === t}
                  disabled={checked}
                  title={TONE_NAME[t as Tone]}
                  onclick={() => (picks[i] = t as Tone)}
                >{['ā', 'á', 'ǎ', 'à', 'a'][t - 1]}{#if checked && (tones[i] === t || (picks[i] === t && accepted[i].includes(t)))}<span class="mark right"><Icon name="check-disc" size="16px" /></span>{:else if checked && picks[i] === t}<span class="mark wrong"><Icon name="cross-disc" size="16px" /></span>{/if}</button>
              {/each}
            </div>
          </div>
        {/each}
      </div>

      <div class="verdict">
        {#if !checked}
          <button class="btn primary" disabled={picks.some((p) => p === null)} onclick={check}>Kiểm tra</button>
        {:else}
          <div class="answer" data-has-pinyin>
            <span class="verdict-label"><span class={allRight ? 'good' : 'bad'}><Icon name={allRight ? 'done' : 'cross'} /></span>{allRight ? 'Đúng' : 'Chưa đúng'}</span>
            {#if !allRight}<span class="label muted">Đáp án</span>{/if}
            <Pinyin text={word.pinyin} syllables={word.syllables} />
          </div>
        {/if}
      </div>
    </div>
    <!-- The row is there before the check too, so nothing below moves when the button appears. -->
    <div class="row next" bind:this={nextRow}>{#if checked}<button class="btn primary" disabled={recording} onclick={next} {@attach revealRow}>Tiếp <Icon name="ui-next" /></button>{/if}</div>

    <h2 class="section-title">Đọc to và so cao độ</h2>
    <div class="card speak">
      <div class="row">
        <button class="btn" disabled={recording} onclick={() => record()}><Icon name="mic" hue={recording ? undefined : 'red'} /> {recording ? 'Đang nghe…' : 'Ghi âm 2 giây'}</button>
        {#if result}<b class="big-score num">{result.score}/100</b>{/if}
      </div>
      {#if micError.length}<p class="bad">{micError[0]}<br />{micError[1]}</p>{/if}
      <div class="plot" bind:clientWidth={plotW}>
        <svg viewBox="0 0 {plotW} {PLOT_H}" aria-label="Đường cao độ">
          <!-- Dividers only between syllables. -->
          {#each tones.slice(1) as _, i (i)}
            <line x1={plotX((i + 1) / tones.length)} x2={plotX((i + 1) / tones.length)} y1="0" y2={PLOT_H} class="sep" />
          {/each}
          <!-- The reference contour gives the answer away: it appears with the verdict. -->
          {#if checked}{#each tones as t, k (k)}{@const seg = sylPath(t, k, tones.length)}<path d={seg.d} pathLength={seg.pathLength} class="tpl" />{/each}{/if}
          {#if result}<path d={path(result.contour)} class="me" />{/if}
        </svg>
      </div>
      <p class="muted small">Nét liền là giọng của bạn.<br />Nét đứt là đường thanh chuẩn, hiện sau khi kiểm tra.<br />Điểm chỉ mang tính tham khảo: thời gian được chia đều cho các âm tiết và app không nhận dạng chữ.</p>
    </div>
  {:else if queue.length}
    <div class="card done"><div class="big"><Icon name="result-tones" /></div><h2>Đúng {score}/{queue.length} từ</h2><div class="row"><a class="btn primary" href="#/practice">Về trang luyện tập</a></div></div>
  {:else}
    <p class="empty">Chưa có từ để luyện.</p>
  {/if}
</div>

<style>
  .drill { position: relative; display: flex; flex-direction: column; align-items: center; text-align: center; }
  /* Out of the flow, so the word is centred on the card whether or not there is a voice. */
  .bar { position: absolute; inset: var(--s5) var(--s5) auto; display: flex; justify-content: space-between; align-items: flex-start; }
  .hz { font-size: 56px; line-height: 72px; }
  .vi { font-size: 18px; line-height: 24px; font-weight: 700; }
  .sylls { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s4) var(--s6); margin: var(--s4) 0; }
  .syl { display: flex; flex-direction: column; align-items: center; gap: var(--s1); }
  .base { font-family: var(--font-pinyin); font-size: 24px; line-height: 32px; }
  .tones { display: flex; gap: var(--s1); }
  /* The tone mark on a vowel, in the pinyin face (Nunito lacks ǎ). */
  .tone { position: relative; width: var(--control); height: var(--control); padding: 0; border: 0; border-radius: var(--r-control); background: var(--surface); box-shadow: inset 0 0 0 1px var(--border); font-family: var(--font-pinyin); font-size: 20px; line-height: 1; font-weight: 700; transition: background var(--fade) linear, box-shadow var(--fade) linear, transform var(--quick) var(--ease-in); }
  .tone:hover:not(:disabled) { background: color-mix(in srgb, var(--primary) 8%, var(--surface)); }
  .tone:active:not(:disabled) { transform: scale(.92); }
  /* Chosen: a ring and a tint. The tint stays light, because the tone colours on it keep 4.5:1. */
  .tone.on { box-shadow: inset 0 0 0 2px var(--primary-fill); background: color-mix(in srgb, var(--primary) 8%, var(--surface)); }
  .tone:disabled { cursor: default; }
  .tone:disabled:not(.right, .wrong) { background: transparent; box-shadow: none; }
  .tone.right, .tone.wrong { box-shadow: inset 0 0 0 2px var(--c); background: color-mix(in srgb, var(--c) 8%, var(--surface)); }
  .tone.right { --c: var(--good); }
  .tone.wrong { --c: var(--bad); }
  .t1, .t1:disabled { color: var(--tone1); } .t2, .t2:disabled { color: var(--tone2); } .t3, .t3:disabled { color: var(--tone3); }
  .t4, .t4:disabled { color: var(--tone4); } .t5, .t5:disabled { color: var(--tone5); }
  /* A mark on the corner as well, so the verdict does not rest on the ring's colour next to the tone colours. */
  .mark { position: absolute; top: -4px; right: -4px; display: grid; width: 16px; height: 16px; border-radius: 50%; background: var(--surface); box-shadow: 0 0 0 2px var(--surface); color: var(--c); }
  @container page (width < 720px) { .sylls { gap: var(--s4) var(--s3); } .tone { width: 32px; height: 32px; font-size: 18px; } }
  /* The button and the verdict share one place, so the card keeps its height. */
  .verdict { min-height: var(--control); display: flex; align-items: center; justify-content: center; }
  .answer { display: flex; align-items: center; gap: var(--s3); font-size: 18px; line-height: 24px; font-weight: 700; }
  .answer .label { font-size: 14px; line-height: 20px; font-weight: 600; }
  .verdict-label { display: inline-flex; align-items: center; gap: var(--s2); }
  .verdict-label > span { display: grid; }
  .next + .section-title { margin-top: var(--s4); }
  .speak { display: flex; flex-direction: column; gap: var(--s3); }
  .speak .row { gap: var(--s4); }
  .big-score { font-size: 20px; line-height: 28px; color: var(--primary-ink); }
  .plot { width: 100%; height: 168px; border-radius: var(--r-control); overflow: hidden; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); }
  .plot svg { display: block; width: 100%; height: 100%; }
  .sep { stroke: var(--border); stroke-width: 1; }
  .tpl { fill: none; stroke: var(--text-2); stroke-width: 3; stroke-dasharray: 8 6; }
  .me { fill: none; stroke: var(--primary-fill); stroke-width: 4; stroke-linejoin: round; }
</style>
