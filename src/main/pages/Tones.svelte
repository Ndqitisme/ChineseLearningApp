<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { PitchDetector } from 'pitchy';
  import { words } from '../../lib/data.ts';
  import { parseMarked, spokenTones, type SandhiRule, type Tone } from '../../lib/pinyin.ts';
  import { isOpen } from '../../lib/settings.svelte.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import { buildTonePairRound, type TonePairQuestion } from '../../lib/tone-pairs.ts';
  import { acceptedTones, scoreTones, template, TONE_NAME, type ToneResult } from '../../lib/tones.ts';
  import type { Word } from '../../lib/types.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import { deckFrom, shuffle } from '../deck.ts';
  import { getPage } from '../workspace.svelte.ts';

  let { params }: { params: string[] } = $props();
  type Mode = 'pick' | 'pairs';
  const mode = untrack(() => (params[0] === 'pairs' ? 'pairs' : 'pick') as Mode);
  const deckParams = untrack(() => (params[0] === 'pairs' || params[0] === 'pick' ? params.slice(1) : params));
  const deck = untrack(() => deckFrom(deckParams));
  const tail = deckParams.length ? `/${deckParams.map(encodeURIComponent).join('/')}` : '';
  const page = getPage();

  const SANDHI_LABELS: Record<SandhiRule, string> = {
    '3-3': 'biến điệu 3-3',
    bu: 'biến điệu 不',
    yi: 'biến điệu 一',
  };
  const sandhiText = (rules: SandhiRule[]) => rules.map((r) => SANDHI_LABELS[r]).join(', ');

  // ---------------------------------------------------------------- Tab 1: Pick tones & pitch contour
  // Tone drills work best on short words.
  const pickPool = () => shuffle(deck.words.filter((w) => w.syllables.length <= 3 && w.syllables.every((s) => s.py))).slice(0, 10);
  let queue = $state<Word[]>(mode === 'pick' && !deck.gone ? pickPool() : []);

  let index = $state(0);
  let picks = $state<(Tone | null)[]>([]);
  let checked = $state(false);
  let recording = $state(false);
  let result = $state<ToneResult | null>(null);
  let micError = $state<string[]>([]);
  let score = $state(0);
  let nextRow = $state<HTMLElement>();
  let alive = true;

  const word = $derived(queue[index]);
  const tones = $derived(word ? word.syllables.map((s) => s.tone) : []);
  const bases = $derived(word ? word.syllables.map((s) => parseMarked(s.py).base) : []);
  /** Tone sandhi (不对 búduì, 一起 yìqǐ, 你好 níhǎo): the spoken tone counts as right too. */
  const accepted = $derived(word ? acceptedTones(word.hanzi, word.syllables) : []);
  const spoken = $derived(word ? spokenTones(word.hanzi, word.syllables) : null);
  const allRight = $derived(picks.length > 0 && picks.every((p, i) => p !== null && accepted[i]?.includes(p)));
  $effect(() => { picks = tones.map(() => null); });
  // The row is in view before the check: when the pill appears the page does not move under the pointer.
  $effect(() => { if (mode === 'pick' && word) revealRow(nextRow); });

  // Both tone modes keep only their own score: tone drills write no FSRS card and no review count (docs/PLAN.md §5.2).
  function check() {
    if (!word || checked || picks.some((p) => p === null)) return;
    checked = true;
    if (allRight) score++;
  }
  function next() {
    if (recording) return;
    index++;
    checked = false;
    result = null;
    micError = [];
  }
  function restartPick() {
    if (recording) return;
    queue = pickPool();
    index = 0;
    score = 0;
    checked = false;
    result = null;
    micError = [];
    picks = queue[0] ? queue[0].syllables.map(() => null) : [];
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
      if (alive) { micError = micMessage(e); recording = false; }
      return;
    }
    if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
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
    if (!alive) return;
    recording = false;
    if (index === forIndex) result = scoreTones(samples, forTones);
  }

  /** The plot is drawn at its frame's own pixel width, 22px in from the left for Chao 1–5 labels and 12px on the right.
   *  The pitch range stops 20px short of top and bottom, so a level tone is not read as the frame's edge. */
  let plotW = $state(320);
  const PLOT_H = 168, INSET_L = 22, INSET_R = 12, HEADROOM = 20, GAP = 6;
  const CHAO_LEVELS = [5, 4, 3, 2, 1] as const;
  const plotX = (f: number) => INSET_L + f * Math.max(20, plotW - INSET_L - INSET_R);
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

  // ---------------------------------------------------------------- Tab 2: Minimal tone pairs (T2-T3 priority)
  const makePairRound = () => buildTonePairRound(deck.words, words.filter(isOpen), 10);
  let pairRound = $state<TonePairQuestion[]>(mode === 'pairs' && !deck.gone && speechAvailable() ? makePairRound() : []);
  let pairIdx = $state(0);
  let pairPick = $state<string | null>(null);
  let pairScore = $state(0);
  let pairT23Score = $state(0);
  let pairSpeakError = $state('');
  let pairNextRow = $state<HTMLElement>();

  const pairQ = $derived(pairRound[pairIdx]);
  const pairT23Total = $derived(pairRound.filter((q) => q.pair.isTone23).length);
  const pairOk = $derived(!!pairQ && pairPick === pairQ.target.id);
  $effect(() => { if (mode === 'pairs' && pairQ) revealRow(pairNextRow); });
  // Build the pair round when voice is enabled later (for example from a split Settings pane).
  $effect(() => {
    if (mode !== 'pairs' || deck.gone || !speechAvailable()) return;
    if (untrack(() => pairRound.length > 0 || pairIdx > 0)) return;
    const round = untrack(() => makePairRound());
    if (!round.length) return;
    pairRound = round;
    untrack(() => sayPair(round[0].target.hanzi));
  });

  function sayPair(text: string) {
    const idx = pairIdx;
    pairSpeakError = '';
    speak(text).catch((err) => {
      if (alive && pairIdx === idx) pairSpeakError = `Không phát được âm thanh: ${(err as Error).message ?? err}`;
    });
  }
  function choosePair(opt: Word) {
    if (pairPick || !pairQ) return;
    pairPick = opt.id;
    if (opt.id === pairQ.target.id) {
      pairScore++;
      if (pairQ.pair.isTone23) pairT23Score++;
    }
  }
  function nextPair() {
    pairIdx++;
    pairPick = null;
    pairSpeakError = '';
    if (pairRound[pairIdx]) sayPair(pairRound[pairIdx].target.hanzi);
  }
  function restartPairs() {
    pairRound = makePairRound();
    pairIdx = 0;
    pairPick = null;
    pairScore = 0;
    pairT23Score = 0;
    pairSpeakError = '';
    if (pairRound[0]) sayPair(pairRound[0].target.hanzi);
  }

  onMount(() => {
    if (mode === 'pairs' && pairRound[0] && speechAvailable()) sayPair(pairRound[0].target.hanzi);
    return () => { alive = false; };
  });

  function onKey(e: KeyboardEvent) {
    if (!page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;

    if (mode === 'pick' && word) {
      if (!checked && ['1', '2', '3', '4', '5'].includes(e.key)) {
        const slot = picks.findIndex((p) => p === null);
        if (slot >= 0) { e.preventDefault(); picks[slot] = Number(e.key) as Tone; }
        return;
      }
      if (e.key === 'Backspace' && !checked) {
        let last = -1;
        for (let i = picks.length - 1; i >= 0; i--) if (picks[i] !== null) { last = i; break; }
        if (last >= 0) { e.preventDefault(); picks[last] = null; }
        return;
      }
      if ((e.key === 'r' || e.key === 'R') && speechAvailable()) {
        e.preventDefault();
        speak(word.hanzi).catch(() => {});
        return;
      }
      if (e.key === 'Enter') {
        const control = e.target instanceof Element ? e.target.closest('a, button:not(.tone)') : null;
        if (control && !(control as HTMLButtonElement).disabled) return;
        e.preventDefault();
        if (!checked && picks.every((p) => p !== null)) check();
        else if (checked && !recording) next();
      }
      return;
    }

    if (mode === 'pairs' && pairQ && speechAvailable()) {
      const control = e.target instanceof Element ? e.target.closest('a, button:not(.pair-pick)') : null;
      if (control && !(control as HTMLButtonElement).disabled && (e.key === 'Enter' || e.key === ' ')) return;

      if (!pairPick && (e.key === '1' || e.key === '2')) {
        e.preventDefault();
        choosePair(pairQ.options[Number(e.key) - 1]);
      } else if (e.key === 'r' || e.key === 'R' || e.key === ' ') {
        e.preventDefault();
        sayPair(pairQ.target.hanzi);
      } else if (e.key === 'Enter' && pairPick) {
        e.preventDefault();
        nextPair();
      }
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="page">
  {#if mode === 'pairs'}
    <h1><Icon name="tone-pairs" hue={HUE_OF.pairs} /> Phân biệt cặp thanh</h1>
    <p class="lead">{deck.title}<br />Nghe phát âm và chọn đúng từ giữa hai từ chỉ khác nhau ở thanh&nbsp;điệu.</p>
  {:else}
    <h1><Icon name="tones" hue={HUE_OF.tones} /> Thanh điệu</h1>
    <p class="lead">{deck.title}<br />Chọn thanh cho từng âm tiết, sau đó đọc to để so đường cao&nbsp;độ.</p>
  {/if}

  <div class="seg modes" role="group" aria-label="Chế độ luyện thanh điệu">
    <i class="thumb" style:--at={mode === 'pick' ? 0 : 1} aria-hidden="true"></i>
    <a class="chip" style:grid-column={1} class:on={mode === 'pick'} aria-current={mode === 'pick' ? 'page' : undefined} href="#/tones{tail}">Chọn thanh &amp; Cao độ</a>
    <a class="chip" style:grid-column={2} class:on={mode === 'pairs'} aria-current={mode === 'pairs' ? 'page' : undefined} href="#/tones/pairs{tail}">Phân biệt cặp thanh</a>
  </div>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if mode === 'pick'}
    {#if word}
      <div class="round">
        <span class="progress"><i style:--p={index / queue.length}></i></span>
        <span class="count num">Câu {index + 1}/{queue.length}</span>
      </div>

      <div class="phi-split stretch studio">
        <div class="card hero-surface drill">
          <div class="bar">
            <span class="muted num">Từ {index + 1}/{queue.length}, đúng {score}</span>
            {#if speechAvailable()}
              <button class="btn" onclick={() => speak(word.hanzi).catch(() => {})}><Icon name="speaker" /> Nghe mẫu</button>
            {/if}
          </div>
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
              <div class="verdict-stack" data-has-pinyin>
                <div class="answer">
                  <span class="verdict-label"><span class={allRight ? 'good' : 'bad'}><Icon name={allRight ? 'done' : 'cross'} /></span>{allRight ? 'Đúng' : 'Chưa đúng'}</span>
                  {#if !allRight}<span class="label muted">Đáp án</span>{/if}
                  <Pinyin text={word.pinyin} syllables={word.syllables} />
                </div>
                {#if spoken && spoken.sandhiDiffersFromWritten}
                  <div class="sandhi small">
                    <span class="muted">Đọc thực tế:</span>
                    <Pinyin text={spoken.pinyin} syllables={spoken.syllables} />
                    {#if spoken.rules.length}<span class="muted">({sandhiText(spoken.rules)})</span>{/if}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        </div>

        <div class="card speak">
          <h2 class="speak-title">Đọc to và so cao độ</h2>
          <div class="row">
            <button class="btn rec-btn" disabled={recording} onclick={() => record()}>
              <span class="rec-slot" aria-hidden="true">
                {#if recording}<span class="rec-dot"></span>{:else}<Icon name="mic" hue="red" />{/if}
              </span>
              <span class="labels" data-wide="Ghi âm 2 giây"><span>{recording ? 'Đang nghe…' : 'Ghi âm 2 giây'}</span></span>
            </button>
            {#if result}<b class="big-score num">{result.score}/100</b>{/if}
          </div>
          {#if micError.length}<p class="bad">{micError[0]}<br />{micError[1]}</p>{/if}
          <div class="plot" bind:clientWidth={plotW}>
            <svg viewBox="0 0 {plotW} {PLOT_H}" aria-label="Đường cao độ theo thang Chao 1 đến 5">
              <!-- Chao pitch scale 1–5 guide lines. -->
              {#each CHAO_LEVELS as lv (lv)}
                {@const y = plotY((lv - 1) / 4)}
                <line x1={INSET_L - 4} x2={plotW - INSET_R + 4} y1={y} y2={y} class="chao" />
                <text x="6" y={y + 3} class="chao-label">{lv}</text>
              {/each}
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
      </div>

      <!-- The row is there before the check too, so nothing below moves when the button appears. -->
      <div class="row next" bind:this={nextRow}>
        <span class="muted small hint-keys">
          {#if checked}Enter để sang từ tiếp{#if speechAvailable()}, R nghe mẫu{/if}{:else}Phím 1–5 chọn thanh, Backspace xoá, Enter kiểm tra{#if speechAvailable()}, R nghe mẫu{/if}{/if}
        </span>
        {#if checked}<button class="btn primary" disabled={recording} onclick={next} {@attach revealRow}>Tiếp <Icon name="ui-next" /></button>{/if}
      </div>
    {:else if queue.length}
      <div class="card done">
        <div class="big"><Icon name="result-tones" /></div>
        <h2>Đúng {score}/{queue.length} từ</h2>
        <div class="row">
          <button class="btn primary" onclick={restartPick}>Làm lượt mới</button>
          <a class="btn" href="#/practice">Về trang luyện tập</a>
        </div>
      </div>
    {:else}
      <p class="empty">Chưa có từ để luyện.</p>
    {/if}
  {:else if !speechAvailable()}
    <div class="card done">
      <div class="big"><Icon name="speaker-off" /></div>
      <h2>Cần cài giọng đọc để phân biệt cặp thanh</h2>
      <p class="muted">Bài luyện phát âm từng từ trong cặp khác thanh điệu để bạn nghe và đối chiếu trực tiếp.</p>
      <div class="row">
        <a class="btn primary" href="#/settings/voice"><Icon name="nav-settings" /> Cài giọng đọc</a>
        <a class="btn" href="#/tones{tail}">Chọn thanh &amp; Cao độ</a>
      </div>
    </div>
  {:else if pairQ}
    <div class="round">
      <span class="progress"><i style:--p={pairIdx / pairRound.length}></i></span>
      {#if pairQ.pair.isTone23}
        <span class="chip hued" style:--h={hueVar(HUE_OF.pairs)}><Icon name="tone-pairs" /> Cặp thanh 2-3</span>
      {/if}
      <span class="count num">Câu {pairIdx + 1}/{pairRound.length}</span>
    </div>

    <div class="card hero-surface pair-prompt">
      <div class="pair-prompt-bar">
        <span class="muted num">Đúng {pairScore}/{pairIdx + (pairPick ? 1 : 0)}</span>
        <button class="btn primary" onclick={() => sayPair(pairQ.target.hanzi)}><Icon name="speaker" /> Nghe lại</button>
      </div>
      <div class="pair-status">
        {#if pairSpeakError}
          <span class="bad small pair-speak-err">{pairSpeakError}</span>
        {:else if pairPick}
          <span class="verdict-label">
            <span class={pairOk ? 'good' : 'bad'}><Icon name={pairOk ? 'done' : 'cross'} /></span>
            {pairOk ? 'Chính xác' : 'Chưa đúng'}
          </span>
        {:else}
          <span class="muted small">Phím R hoặc Space để nghe lại, phím 1 hoặc 2 để chọn</span>
        {/if}
      </div>
    </div>

    <div class="options pair-grid" data-hover-pinyin={pairPick ? undefined : 'off'}>
      {#each pairQ.options as opt, i (opt.id)}
        {@const isRight = !!pairPick && opt.id === pairQ.target.id}
        {@const isWrong = pairPick === opt.id && opt.id !== pairQ.target.id}
        {@const diffTone = opt.syllables[pairQ.pair.diffIndex]?.tone}
        <div class="card pair-card" class:interactive={!pairPick} class:right={isRight} class:wrong={isWrong}>
          <button
            type="button"
            class="pair-pick"
            disabled={!!pairPick}
            onclick={() => choosePair(opt)}
          >
            <span class="pair-head">
              <span class="key">{i + 1}</span>
              {#if isRight}
                <span class="verdict-mark right"><Icon name="check-disc" /></span>
              {:else if isWrong}
                <span class="verdict-mark wrong"><Icon name="cross-disc" /></span>
              {:else}
                <span class="mark-slot" aria-hidden="true"></span>
              {/if}
            </span>
            <span class="pair-hz han">{opt.hanzi}</span>
            <span class="pair-vi">{opt.vi}</span>
          </button>

          {#if pairPick}
            <div class="pair-reveal" data-has-pinyin>
              <div class="pair-info">
                <span class="pair-py">
                  {#each opt.syllables as syl, si (si)}
                    {#if si > 0}{' '}{/if}<span class="pair-syl t{syl.tone}" class:diff={si === pairQ.pair.diffIndex}>{syl.py}</span>
                  {/each}
                </span>
                {#if diffTone}
                  <span class="chip pair-tone-chip t{diffTone}">{diffTone === 5 ? 'Thanh nhẹ' : `Thanh ${diffTone}`}</span>
                {/if}
              </div>
              <button type="button" class="btn pair-listen" onclick={() => sayPair(opt.hanzi)}>
                <Icon name="speaker" hue={HUE_OF.listen} /> Nghe {opt.hanzi}
              </button>
            </div>
          {/if}
        </div>
      {/each}
    </div>

    <div class="row next" bind:this={pairNextRow}>
      <span class="muted small hint-keys">{pairPick ? 'Enter sang câu tiếp, R hoặc Space nghe lại' : 'Phím 1 hoặc 2 để chọn từ vừa nghe'}</span>
      {#if pairPick}<button class="btn primary" onclick={nextPair} {@attach revealRow}>Tiếp <Icon name="ui-next" /></button>{/if}
    </div>
  {:else if pairRound.length}
    <div class="card done">
      <div class="big"><Icon name={pairScore >= 0.8 * pairRound.length ? 'result-great' : pairScore >= 0.5 * pairRound.length ? 'result-good' : 'result-try'} /></div>
      <h2>Đúng {pairScore}/{pairRound.length} câu</h2>
      {#if pairT23Total > 0}
        <p class="muted num">Cặp thanh 2-3: đúng {pairT23Score}/{pairT23Total} câu</p>
      {/if}
      <div class="row">
        <button class="btn primary" onclick={restartPairs}>Làm lượt mới</button>
        <a class="btn" href="#/practice">Về trang luyện tập</a>
      </div>
    </div>
  {:else}
    <p class="empty">Chưa đủ cặp từ khác thanh điệu trong kho đang mở.</p>
  {/if}
</div>

<style>
  .modes { margin-bottom: var(--s4); }
  @container page (width < 420px) { .modes > .chip { font-size: var(--fs-xs); padding: 0 var(--s2); } }

  /* Golden-ratio split stacks below 840 px so 3-syllable tone groups and the pitch plot both stay roomy. */
  @container page (width < 840px) { .studio { grid-template-columns: minmax(0, 1fr); gap: var(--s4); } }

  .drill { display: flex; flex-direction: column; align-items: center; text-align: center; gap: var(--s2); }
  .bar { width: 100%; min-height: var(--control); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--s2); }
  .hz { font-size: 56px; line-height: 72px; margin-top: var(--s1); }
  .vi { font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-strong); }
  .sylls { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s4) var(--s6); margin: var(--s3) 0; }
  .syl { display: flex; flex-direction: column; align-items: center; gap: var(--s1); }
  .base { font-family: var(--font-pinyin); font-size: 24px; line-height: 32px; }
  .tones { display: flex; gap: var(--s1); }
  /* The tone mark on a vowel, in the pinyin face (Nunito lacks ǎ). */
  .tone {
    position: relative; width: var(--control); height: var(--control); padding: 0; border: 0;
    border-radius: var(--r-control); background: var(--surface); box-shadow: inset 0 0 0 1px var(--border);
    font-family: var(--font-pinyin); font-size: 20px; line-height: 1; font-weight: var(--fw-strong);
    transition: background var(--fade) var(--ease-out), box-shadow var(--fade) var(--ease-out), transform var(--quick) var(--ease-out);
  }
  .tone:hover:not(:disabled) { background: color-mix(in srgb, var(--primary) 8%, var(--surface)); }
  .tone:active:not(:disabled) { transform: scale(.92); transition-duration: var(--press); }
  /* Chosen: a ring and a tint. The tint stays light, because the tone colours on it keep 4.5:1. */
  .tone.on { box-shadow: inset 0 0 0 2px var(--primary-fill); background: color-mix(in srgb, var(--primary) 8%, var(--surface)); }
  .tone:disabled { cursor: default; }
  .tone:disabled:not(.right, .wrong) { background: transparent; box-shadow: none; }
  .tone.right, .tone.wrong { box-shadow: inset 0 0 0 2px var(--c); background: color-mix(in srgb, var(--c) 8%, var(--surface)); }
  .tone.right { --c: var(--good); }
  .tone.wrong { --c: var(--bad); animation: nudge var(--quick) var(--ease-out); }
  .t1, .t1:disabled { color: var(--tone1); } .t2, .t2:disabled { color: var(--tone2); } .t3, .t3:disabled { color: var(--tone3); }
  .t4, .t4:disabled { color: var(--tone4); } .t5, .t5:disabled { color: var(--tone5); }
  /* A mark on the corner as well, so the verdict does not rest on the ring's colour next to the tone colours. */
  .mark { position: absolute; top: -4px; right: -4px; display: grid; width: 16px; height: 16px; border-radius: 50%; background: var(--surface); box-shadow: 0 0 0 2px var(--surface); color: var(--c); animation: pop-in var(--quick) var(--ease-spring); }
  @container page (width < 720px) { .sylls { gap: var(--s4) var(--s3); } .tone { width: 32px; height: 32px; font-size: 18px; } }
  /* The button and the verdict share one place at the bottom of the drill card. */
  .verdict { margin-top: auto; min-height: var(--control); display: flex; align-items: center; justify-content: center; padding-top: var(--s2); }
  .verdict-stack { display: flex; flex-direction: column; align-items: center; gap: var(--s1); }
  .answer { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: var(--s2) var(--s3); font-size: 18px; line-height: 24px; font-weight: var(--fw-strong); }
  .answer .label { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); }
  .sandhi { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: var(--s1) var(--s2); }
  .verdict-label { display: inline-flex; align-items: center; gap: var(--s2); font-weight: var(--fw-strong); }
  .verdict-label > span { display: grid; }

  /* Pitch studio (38.2 % right column). */
  .speak { display: flex; flex-direction: column; gap: var(--s3); }
  .speak-title { font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-display); }
  .speak .row { gap: var(--s3); flex-wrap: wrap; }
  .rec-btn { padding-left: var(--s3); }
  .rec-slot { display: inline-grid; place-items: center; width: 20px; height: 20px; flex: none; }
  .rec-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--bad); animation: pulse-dot 1s var(--ease-move) infinite; }
  .big-score { font-size: var(--fs-lg); line-height: var(--lh-lg); color: var(--primary-ink); }
  .plot { flex: none; width: 100%; height: 168px; border-radius: var(--r-control); overflow: hidden; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); }
  .plot svg { display: block; width: 100%; height: 100%; }
  .chao { stroke: var(--border); stroke-width: 1; opacity: .6; }
  .chao-label { fill: var(--text-2); font-size: 10px; font-weight: var(--fw-strong); opacity: .75; user-select: none; }
  .sep { stroke: var(--border); stroke-width: 1; }
  .tpl { fill: none; stroke: var(--text-2); stroke-width: 3; stroke-dasharray: 8 6; }
  .me { fill: none; stroke: var(--primary-fill); stroke-width: 4; stroke-linejoin: round; }

  /* Tab 2: Minimal tone pair listening. */
  .pair-prompt { display: flex; flex-direction: column; align-items: center; gap: var(--s2); text-align: center; }
  .pair-prompt-bar { width: 100%; display: flex; align-items: center; justify-content: center; position: relative; min-height: var(--control); gap: var(--s3); flex-wrap: wrap; }
  .pair-prompt-bar > .muted { position: absolute; left: 0; }
  @container page (width < 460px) { .pair-prompt-bar > .muted { position: static; } .pair-prompt-bar { justify-content: space-between; } }
  .pair-status { min-height: 24px; display: flex; align-items: center; justify-content: center; }

  .pair-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); margin-top: var(--s3); }
  @container page (width < 520px) { .pair-grid { grid-template-columns: minmax(0, 1fr); } }
  .pair-card {
    display: flex; flex-direction: column; gap: var(--s3);
    transition: background var(--fade) var(--ease-out), box-shadow var(--fade) var(--ease-out), transform var(--quick) var(--ease-out);
  }
  .pair-card.interactive:has(.pair-pick:hover:not(:disabled)) {
    background: color-mix(in srgb, var(--primary) 6%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary) 45%, var(--border)), var(--elev-2);
    transform: translateY(-2px);
  }
  .pair-card.interactive:has(.pair-pick:active:not(:disabled)) { transform: translateY(0) scale(.985); transition-duration: var(--press); }
  .pair-card.right, .pair-card.wrong { box-shadow: inset 0 0 0 2px var(--c), var(--elev-1); background: color-mix(in srgb, var(--c) 8%, var(--surface)); }
  .pair-card.right { --c: var(--good); }
  .pair-card.wrong { --c: var(--bad); animation: nudge var(--quick) var(--ease-out); }

  .pair-pick {
    width: 100%; padding: 0; border: 0; background: transparent; color: var(--text); cursor: pointer;
    display: flex; flex-direction: column; align-items: center; gap: var(--s2); text-align: center;
  }
  .pair-pick:disabled { cursor: default; }
  .pair-head { width: 100%; display: flex; align-items: center; justify-content: space-between; }
  .key { display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--r-part); background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); }
  .pair-card.right .key, .pair-card.wrong .key { background: color-mix(in srgb, var(--c) 16%, var(--surface)); color: var(--text); }
  .mark-slot { width: 20px; height: 20px; }
  .pair-card .verdict-mark { animation: pop-in var(--quick) var(--ease-spring); }
  .pair-hz { font-size: 44px; line-height: 56px; }
  .pair-vi { font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-strong); }

  .pair-reveal {
    margin-top: auto; padding-top: var(--s3); box-shadow: inset 0 1px 0 var(--border);
    display: flex; flex-direction: column; align-items: center; gap: var(--s2);
    animation: fade-in var(--fade) var(--ease-out);
  }
  .pair-info { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: var(--s2); }
  .pair-py { font-family: var(--font-pinyin); font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-strong); letter-spacing: .01em; -webkit-text-stroke: .25px currentColor; }
  .pair-syl.diff { text-decoration: underline; text-underline-offset: 4px; text-decoration-thickness: 2px; }
  .pair-tone-chip { font-weight: var(--fw-strong); }
  .pair-listen { max-width: 100%; }

  @container page (width < 520px) { .hint-keys { display: none; } }
</style>
