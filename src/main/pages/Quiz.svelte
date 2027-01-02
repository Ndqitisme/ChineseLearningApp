<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { buildClozeRound, type ClozeSegment } from '../../lib/cloze.ts';
  import { words } from '../../lib/data.ts';
  import {
    detectVietnameseIme,
    matchPinyin,
    splitWritten,
    toSyllables,
    type PinyinMatchResult,
  } from '../../lib/pinyin.ts';
  import { progress, saveProgress, today } from '../../lib/progress.svelte.ts';
  import { isOpen } from '../../lib/settings.svelte.ts';
  import { onSpeech, speak, speechAvailable } from '../../lib/speech/index.ts';
  import { gradeFromAnswer, gradeFromPinyinMatch, review } from '../../lib/srs.ts';
  import { HUE_OF, hueVar, type Hue } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import type { IconName } from '../../lib/ui/icon-names.ts';
  import Phrases from '../../lib/ui/Phrases.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import { deckFrom, distractors, shuffle } from '../deck.ts';
  import { getPage } from '../workspace.svelte.ts';

  /** params: [mode, ...deck params] — mode is "meaning" | "hanzi" | "listen" | "type" | "cloze". */
  let { params }: { params: string[] } = $props();
  type Mode = 'meaning' | 'hanzi' | 'listen' | 'type' | 'cloze';
  const MODES: readonly Mode[] = ['meaning', 'hanzi', 'listen', 'type', 'cloze'];
  const META: Record<Mode, { title: string; icon: IconName; hue: Hue }> = {
    meaning: { title: 'Đoán nghĩa', icon: 'quiz-meaning', hue: HUE_OF.meaning },
    hanzi: { title: 'Chọn mặt chữ', icon: 'quiz-hanzi', hue: HUE_OF.hanzi },
    listen: { title: 'Nghe chọn chữ', icon: 'quiz-listen', hue: HUE_OF.listen },
    type: { title: 'Gõ Pinyin', icon: 'quiz-type', hue: HUE_OF.type },
    cloze: { title: 'Điền vào câu', icon: 'quiz-cloze', hue: HUE_OF.cloze },
  };

  // Computed once: the page is re-created on navigation, and the deck must not reshuffle
  // mid-round when the assistant records a new exposure in the background.
  const mode = untrack(() => (MODES.includes(params[0] as Mode) ? params[0] : 'meaning') as Mode);
  const meta = META[mode];
  const deck = untrack(() => deckFrom(params.slice(1)));
  const ROUND = 10;
  const page = getPage();

  interface Question {
    word: Word;
    options: Word[];
    segments?: ClozeSegment[];
    sentenceVi?: string;
  }

  let questions = $state<Question[]>([]);
  let clozeFallback = $state(false);
  let index = $state(0);
  let picked = $state<string | null>(null);
  let draft = $state('');
  let typeResult = $state<PinyinMatchResult | null>(null);
  let correct = $state(0);
  let missed = $state<Word[]>([]);
  let started = 0;
  /** Listen mode: the answer time starts when the word is first heard, not when a clip starts loading. */
  let waitingForSound = false;
  let alive = true;
  let speakSeq = 0;
  let speakError = $state('');
  let nextRow = $state<HTMLElement>();
  let pyInput = $state<HTMLInputElement>();

  const q = $derived(questions[index]);
  const answered = $derived(mode === 'type' ? typeResult !== null : picked !== null);
  const imeWarn = $derived(mode === 'type' && !typeResult && detectVietnameseIme(draft));
  const lead = $derived(mode === 'cloze' && clozeFallback ? 'Câu ví dụ trong các chủ đề' : deck.title);
  const tooFewWords = $derived(
    mode === 'cloze'
      ? false
      : mode === 'type'
        ? deck.words.length === 0
        : deck.words.length < 4,
  );

  // The row is in view before the answer: when the pill appears the page does not move under the pointer.
  $effect(() => { if (index < questions.length) revealRow(nextRow); });
  $effect(() => {
    if (mode === 'type' && page.keys && q && !typeResult) {
      void tick().then(() => { pyInput?.focus({ preventScroll: true }); });
    }
  });
  onMount(() => {
    const stop = onSpeech((phase) => {
      if (phase === 'start' && waitingForSound) { waitingForSound = false; started = performance.now(); }
    });
    return () => {
      alive = false;
      stop();
    };
  });

  function say(text: string) {
    const idx = index;
    const seq = ++speakSeq;
    speakError = '';
    speak(text).catch((err) => {
      if (alive && index === idx && speakSeq === seq) {
        speakError = `Không phát được âm thanh: ${(err as Error).message ?? err}`;
      }
    });
  }

  function recordMiss(word: Word) {
    if (!missed.some((w) => w.id === word.id)) missed = [...missed, word];
  }

  function startTimer() {
    started = performance.now();
    waitingForSound = mode === 'listen';
  }

  function newRound() {
    speakSeq++;
    if (deck.gone || tooFewWords) {
      questions = [];
      return;
    }
    if (mode === 'cloze') {
      const round = buildClozeRound(deck.words, words.filter(isOpen), ROUND);
      clozeFallback = round.usedFallback;
      questions = round.items.map((item) => ({
        word: item.word,
        options: item.options,
        segments: item.segments,
        sentenceVi: item.sentenceVi,
      }));
    } else if (mode === 'type') {
      questions = shuffle(deck.words).slice(0, ROUND).map((word) => ({ word, options: [] }));
    } else {
      const key = mode === 'meaning' ? (w: Word) => w.vi : (w: Word) => w.hanzi;
      questions = shuffle(deck.words)
        .slice(0, ROUND)
        .map((word) => ({ word, options: shuffle([word, ...distractors(word, 3, key)]) }));
    }
    index = 0;
    correct = 0;
    missed = [];
    picked = null;
    draft = '';
    typeResult = null;
    speakError = '';
    startTimer();
    if (mode === 'listen' && questions[0]) say(questions[0].word.hanzi);
  }
  newRound();

  async function choose(option: Word) {
    if (picked || !q || mode === 'type') return;
    picked = option.id;
    const ok = option.id === q.word.id;
    if (ok) correct++;
    else recordMiss(q.word);
    progress.srs[q.word.id] = review(progress.srs[q.word.id], gradeFromAnswer(ok, performance.now() - started));
    progress.reviewDays[today()] = (progress.reviewDays[today()] ?? 0) + 1;
    await Promise.all([saveProgress('srs'), saveProgress('reviewDays')]);
  }

  async function submitType() {
    if (mode !== 'type' || !q || typeResult) return;
    if (!draft.trim()) return;
    const match = matchPinyin(draft, q.word);
    typeResult = match;
    const ok = match.verdict === 'exact';
    if (ok) correct++;
    else recordMiss(q.word);
    progress.srs[q.word.id] = review(progress.srs[q.word.id], gradeFromPinyinMatch(match.verdict));
    progress.reviewDays[today()] = (progress.reviewDays[today()] ?? 0) + 1;
    await Promise.all([saveProgress('srs'), saveProgress('reviewDays')]);
  }

  function next() {
    index++;
    picked = null;
    draft = '';
    typeResult = null;
    speakError = '';
    startTimer();
    if (mode === 'listen' && questions[index]) say(questions[index].word.hanzi);
  }

  function typeVerdictText(r: PinyinMatchResult): string {
    if (r.verdict === 'exact') return r.usedSandhi ? 'Đúng theo biến điệu đọc thực tế' : 'Chính xác';
    if (r.verdict === 'tone-only') return 'Đúng âm, sai thanh';
    if (r.extraCount > 0 && r.syllables.every((s) => s.status === 'ok')) return 'Thừa âm tiết';
    return 'Sai âm';
  }

  function onKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (!q || !page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    const targetEl = e.target instanceof Element ? e.target : null;
    const inInput = !!targetEl?.closest('input, textarea, select, [contenteditable]');
    const onOtherControl = !!targetEl?.closest('a, button:not(.next-btn)');
    if (mode === 'type') {
      if (e.key === 'Enter') {
        if (!typeResult) {
          if (targetEl?.closest('a, button:not(.check-btn)')) return;
          e.preventDefault();
          void submitType();
        } else if (!onOtherControl) {
          e.preventDefault();
          next();
        }
      }
      return;
    }
    if (inInput) return;
    if (!picked && ['1', '2', '3', '4'].includes(e.key)) {
      const opt = q.options[Number(e.key) - 1];
      if (opt) void choose(opt);
    } else if (picked && !onOtherControl && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      next();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="page focus">
  <h1><Icon name={meta.icon} hue={meta.hue} /> {meta.title}</h1>
  <p class="lead">{lead}</p>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if tooFewWords}
    <p class="empty">{mode === 'type' ? 'Chưa có từ trong bộ này để luyện.' : 'Cần ít nhất 4 từ trong bộ này để luyện.'}</p>
  {:else if mode === 'cloze' && questions.length === 0}
    <p class="empty">Chưa có câu ví dụ phù hợp trong bộ này.</p>
  {:else if q}
    <div class="round">
      <span class="progress"><i style:--p={index / questions.length}></i></span>
      <span class="count num">Câu {index + 1}/{questions.length}</span>
    </div>

    <div class="card question hero-surface" style:--h={hueVar(meta.hue)}>
      {#if mode === 'meaning'}
        <div class="prompt han" data-hover-pinyin={picked ? 'on' : 'off'}>{q.word.hanzi}</div>
      {:else if mode === 'hanzi'}
        <div class="prompt vi-prompt">{q.word.vi}</div>
      {:else if mode === 'listen'}
        <div class="prompt">
          <button type="button" class="btn listen" onclick={() => say(q.word.hanzi)}><Icon name="speaker" /> Nghe lại</button>
          {#if !speechAvailable()}
            <p class="muted small">Chưa có giọng đọc. Cài giọng trong <a href="#/settings/voice">Cài đặt › Giọng đọc</a>.</p>
          {:else if speakError}<p class="bad small">{speakError}</p>{/if}
        </div>
      {:else if mode === 'type'}
        <div class="type-prompt" data-hover-pinyin={typeResult ? 'on' : 'off'}>
          <div class="prompt han">{q.word.hanzi}</div>
          <div class="type-vi">{q.word.vi}</div>
        </div>
      {:else if mode === 'cloze' && q.segments}
        <div class="cloze-prompt">
          <div class="cloze-sentence han" data-hover-pinyin={picked ? 'on' : 'off'}>
            {#each q.segments as seg, i (i)}
              {#if seg.blank}
                <span class="cloze-blank" class:filled={!!picked} aria-label={picked ? seg.text : 'chỗ trống'}>
                  {#if picked}<span class="cloze-fill">{seg.text}</span>{:else}&nbsp;{/if}
                </span>
              {:else}
                {seg.text}
              {/if}
            {/each}
          </div>
          <div class="cloze-vi">{q.sentenceVi}</div>
        </div>
      {/if}

      {#if mode === 'type'}
        <div class="type-answer">
          {#if typeResult}
            <div class="syl-chips" data-has-pinyin>
              {#each typeResult.syllables as s, i (i)}
                <span
                  class="syl-chip"
                  class:ok={s.status === 'ok'}
                  class:tone={s.status === 'tone'}
                  class:wrong={s.status === 'wrong' || s.status === 'missing'}
                >
                  <span class="syl-icon"><Icon name={s.status === 'ok' ? 'check-disc' : 'cross-disc'} size="16px" /></span>
                  {#if s.status !== 'ok' && s.typed}
                    <span class="syl-typed">{s.typed}</span>
                  {/if}
                  <Pinyin text={s.expected.py} syllables={[s.expected]} />
                </span>
              {/each}
            </div>
            <div class="type-verdict-row">
              <span
                class="type-verdict"
                class:ok={typeResult.verdict === 'exact'}
                class:tone={typeResult.verdict === 'tone-only'}
                class:wrong={typeResult.verdict === 'wrong'}
              >
                {typeVerdictText(typeResult)}
              </span>
              {#if speechAvailable()}
                <button
                  type="button"
                  class="btn square replay"
                  title="Nghe phát âm"
                  aria-label="Nghe phát âm"
                  onclick={() => say(q.word.hanzi)}
                >
                  <Icon name="speaker" hue={HUE_OF.listen} />
                </button>
              {/if}
            </div>
            {#if speakError}<p class="bad small">{speakError}</p>{/if}
          {/if}
        </div>
      {:else if mode === 'cloze'}
        <div class="answer-row">
          <div class="answer cloze-answer" data-has-pinyin>
            {#if picked}
              {@const sentencePy = q.word.ex?.py ?? q.word.pinyin}
              <Pinyin text={sentencePy} syllables={toSyllables(splitWritten(sentencePy))} />
              <span class="muted">{q.word.hanzi}: {q.word.vi}</span>
            {/if}
          </div>
          {#if picked && speechAvailable()}
            <button
              type="button"
              class="btn square replay"
              title="Nghe cả câu ví dụ"
              aria-label="Nghe cả câu ví dụ"
              onclick={() => say(q.word.ex?.zh ?? q.word.hanzi)}
            >
              <Icon name="speaker" hue={HUE_OF.listen} />
            </button>
          {/if}
        </div>
        {#if speakError}<p class="bad small">{speakError}</p>{/if}
      {:else}
        <!-- The answer row keeps its height from the start, and the speaker button stays outside .answer
             so answering never moves the options or alters .answer's text content. -->
        <div class="answer-row">
          <div class="answer" data-has-pinyin>
            {#if picked}
              <span class="han">{q.word.hanzi}</span>
              <Pinyin text={q.word.pinyin} syllables={q.word.syllables} />
              <span>{q.word.vi}</span>
              {#if q.word.hanviet}<span class="muted">Hán Việt: {q.word.hanviet}</span>{/if}
            {/if}
          </div>
          {#if picked && mode !== 'listen' && speechAvailable()}
            <button
              type="button"
              class="btn square replay"
              title="Nghe phát âm"
              aria-label="Nghe phát âm"
              onclick={() => say(q.word.hanzi)}
            >
              <Icon name="speaker" hue={HUE_OF.listen} />
            </button>
          {/if}
        </div>
        {#if mode !== 'listen' && speakError}<p class="bad small">{speakError}</p>{/if}
      {/if}
    </div>

    {#if mode === 'type'}
      <div class="type-controls">
        <div class="row type-row">
          <input
            type="text"
            class="py-input"
            bind:this={pyInput}
            bind:value={draft}
            disabled={!!typeResult}
            placeholder="Gõ pinyin, ví dụ mi3fan4 hoặc mǐfàn…"
            aria-label="Gõ pinyin"
            autocomplete="off"
            spellcheck="false"
            autocapitalize="off"
            lang="en"
          />
          <button
            type="button"
            class="btn primary check-btn"
            disabled={!!typeResult || !draft.trim()}
            onclick={submitType}
          >
            Kiểm tra
          </button>
        </div>
        <div class="ime-slot" role="status" aria-live="polite">
          {#if imeWarn}
            <span class="ime-warn small">
              <Icon name="trap" size="16px" />
              Bộ gõ tiếng Việt đang bật — chuyển sang EN để gõ số thanh 1–4.
            </span>
          {/if}
        </div>
      </div>
    {:else}
      <div class="options" data-hover-pinyin="off">
        {#each q.options as o, i (o.id)}
          <button
            type="button"
            class="card tap option"
            class:right={picked && o.id === q.word.id}
            class:wrong={picked === o.id && o.id !== q.word.id}
            disabled={!!picked}
            onclick={() => choose(o)}
          >
            <span class="key">{i + 1}</span>
            {#if mode === 'meaning'}<span class="text"><Phrases text={o.vi} /></span>{:else}<span class="han opt-han">{o.hanzi}</span>{/if}
            {#if picked && o.id === q.word.id}<span class="verdict-mark right"><Icon name="check-disc" /></span>
            {:else if picked === o.id}<span class="verdict-mark wrong"><Icon name="cross-disc" /></span>{/if}
          </button>
        {/each}
      </div>
    {/if}

    <!-- The row is there before the answer; only the button appears, so nothing moves. -->
    <div class="row next" bind:this={nextRow}>
      <span class="muted small">
        {#if answered}Enter để sang câu tiếp
        {:else if mode === 'type'}Enter để kiểm tra
        {:else}Phím 1–4 để chọn đáp án{/if}
      </span>
      {#if answered}
        <button type="button" class="btn primary next-btn" onclick={next} {@attach revealRow}>Tiếp <Icon name="ui-next" /></button>
      {/if}
    </div>
  {:else}
    <div class="card done">
      <div class="big"><Icon name={correct >= 0.8 * questions.length ? 'result-great' : correct >= 0.5 * questions.length ? 'result-good' : 'result-try'} /></div>
      <h2>Đúng {correct}/{questions.length} câu</h2>
      <p class="muted">Kết quả đã được ghi vào lịch ôn tập.</p>
      {#if missed.length > 0}
        <div class="missed-box">
          <div class="muted small missed-title">Từ vừa nhầm trong lượt</div>
          <div class="missed-list">
            {#each missed as w (w.id)}
              <a class="chip hued missed-chip" style:--h={hueVar(HUE_OF.search)} href="#/word/{encodeURIComponent(w.id)}">
                <span class="han">{w.hanzi}</span>
                <span class="missed-vi">{w.vi}</span>
              </a>
            {/each}
          </div>
        </div>
      {/if}
      <div class="row">
        <button type="button" class="btn primary" onclick={newRound}>Làm lượt mới</button>
        <a class="btn" href="#/review">Ôn tập</a>
      </div>
    </div>
  {/if}
</div>

<style>
  .question { text-align: center; }
  /* One height for choice modes: the same question never changes the page's layout. */
  .prompt { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s2); min-height: 80px; font-size: 56px; line-height: 80px; }
  .vi-prompt { font-size: 28px; line-height: 36px; font-weight: 800; text-wrap: balance; }
  .prompt p { font-size: var(--fs-xs); line-height: var(--lh-xs); }

  .answer-row { display: flex; align-items: center; justify-content: center; gap: var(--s2); min-height: var(--control); margin-top: var(--s2); }
  .answer { min-height: 28px; display: flex; gap: 0 var(--s3); justify-content: center; align-items: baseline; flex-wrap: wrap; font-size: 18px; line-height: 28px; font-weight: var(--fw-strong); }
  .answer .muted { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); }
  .replay { flex: none; }

  /* Type pinyin mode */
  .type-prompt { display: flex; flex-direction: column; align-items: center; gap: var(--s1); }
  .type-vi { font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-strong); color: var(--text); text-wrap: balance; }
  .type-answer { min-height: 76px; margin-top: var(--s3); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s2); }
  .syl-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s2); }
  .syl-chip {
    display: inline-flex; align-items: center; gap: var(--s1); min-height: 32px; padding: 0 var(--s3);
    border-radius: var(--r-control); font-size: var(--fs-md); line-height: var(--lh-md);
    background: var(--surface); box-shadow: inset 0 0 0 2px var(--c);
    animation: pop-in var(--quick) var(--ease-spring);
  }
  .syl-chip.ok { --c: var(--good); }
  .syl-chip.tone { --c: var(--hue-amber); }
  .syl-chip.wrong { --c: var(--bad); }
  .syl-icon { display: inline-grid; place-items: center; color: var(--c); }
  .syl-typed { font-size: var(--fs-sm); line-height: var(--lh-sm); color: var(--text-2); text-decoration: line-through; }
  .type-verdict-row { display: flex; align-items: center; justify-content: center; gap: var(--s2); min-height: var(--control); }
  .type-verdict { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); color: color-mix(in srgb, var(--c) 65%, var(--text)); }
  .type-verdict.ok { --c: var(--good); }
  .type-verdict.tone { --c: var(--hue-amber); }
  .type-verdict.wrong { --c: var(--bad); }
  .type-controls { margin-top: var(--s3); }
  .type-row { gap: var(--s2); }
  .py-input { flex: 1; min-width: 0; }
  .ime-slot { min-height: 20px; margin-top: var(--s2); display: flex; align-items: center; }
  .ime-warn { display: inline-flex; align-items: center; gap: var(--s1); font-weight: var(--fw-strong); color: color-mix(in srgb, var(--hue-amber) 65%, var(--text)); }

  /* Cloze mode */
  .cloze-prompt { display: flex; flex-direction: column; align-items: center; gap: var(--s3); padding-top: var(--s1); }
  .cloze-sentence { font-size: 28px; line-height: 44px; text-wrap: balance; }
  .cloze-blank {
    display: inline-flex; align-items: center; justify-content: center; vertical-align: baseline;
    min-width: 56px; min-height: 36px; margin: 0 var(--s1); padding: 0 var(--s2);
    border-radius: var(--r-part); border: 2px dashed var(--primary-fill);
    background: var(--primary-soft); color: var(--text);
    transition: background var(--fade) var(--ease-out), border-color var(--fade) var(--ease-out);
  }
  .cloze-blank.filled {
    border-style: solid; border-color: var(--good);
    background: color-mix(in srgb, var(--good) 12%, var(--surface));
  }
  .cloze-fill { display: inline-block; animation: pop-in var(--quick) var(--ease-spring); }
  .cloze-vi { font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-strong); color: var(--text-2); text-wrap: balance; }
  .cloze-answer { font-size: var(--fs-md); line-height: var(--lh-md); }

  /* Multiple-choice options */
  .options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); margin-top: var(--s3); }
  @container page (width < 440px) { .options { grid-template-columns: minmax(0, 1fr); gap: var(--s2); } }
  /* 12 px inside a 20 px corner: the number's 8 px corner shares its centre. */
  .option { display: grid; grid-template-columns: 32px minmax(0, 1fr) 20px; align-items: center; gap: var(--s3); min-height: 56px; padding: var(--s3); font-weight: var(--fw-strong); cursor: pointer; }
  .key { display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--r-part); background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); line-height: var(--lh-sm); }
  .text { font-size: var(--fs-md); line-height: 20px; }
  .opt-han { font-size: 28px; line-height: 32px; }
  .option:disabled { cursor: default; }
  .option:disabled:not(.right, .wrong) { color: var(--text-2); background: transparent; }
  .option.right, .option.wrong { box-shadow: inset 0 0 0 2px var(--c); background: color-mix(in srgb, var(--c) 10%, var(--surface)); }
  .option.right { --c: var(--good); }
  .option.wrong { --c: var(--bad); animation: nudge var(--quick) var(--ease-out); }
  :is(.right, .wrong) .key { background: color-mix(in srgb, var(--c) 16%, var(--surface)); color: var(--text); }
  .option .verdict-mark.right { animation: pop-in var(--quick) var(--ease-spring); }

  /* Summary missed words */
  .missed-box { width: 100%; margin-top: var(--s3); padding-top: var(--s3); border-top: 1px solid var(--border); display: flex; flex-direction: column; align-items: center; gap: var(--s2); }
  .missed-title { font-weight: var(--fw-strong); }
  .missed-list { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s2); max-width: 100%; }
  .missed-chip { height: 28px; min-width: 28px; max-width: 100%; padding: 0 var(--s3); gap: var(--s2); font-size: var(--fs-xs); line-height: var(--lh-xs); }
  .missed-chip .han { font-size: var(--fs-sm); line-height: 20px; }
  .missed-vi { overflow: hidden; text-overflow: ellipsis; }
</style>
