<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import Phrases from '../../lib/ui/Phrases.svelte';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import { progress, saveProgress, today } from '../../lib/progress.svelte.ts';
  import { onSpeech, speak, speechAvailable } from '../../lib/speech/index.ts';
  import { gradeFromAnswer, review } from '../../lib/srs.ts';
  import type { Word } from '../../lib/types.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { deckFrom, distractors, shuffle } from '../deck.ts';
  import { getPage } from '../workspace.svelte.ts';

  import { onMount, untrack } from 'svelte';
  /** params: [mode, ...deck params] — mode is "meaning" | "hanzi" | "listen". */
  let { params }: { params: string[] } = $props();
  type Mode = 'meaning' | 'hanzi' | 'listen';
  // Computed once: the page is re-created on navigation, and the deck must not reshuffle
  // mid-round when the assistant records a new exposure in the background.
  const mode = untrack(() => (['meaning', 'hanzi', 'listen'].includes(params[0]) ? params[0] : 'meaning') as Mode);
  const deck = untrack(() => deckFrom(params.slice(1)));
  const ROUND = 10;
  const page = getPage();

  interface Question { word: Word; options: Word[] }
  let questions = $state<Question[]>([]);
  let index = $state(0);
  let picked = $state<string | null>(null);
  let correct = $state(0);
  let started = 0;
  /** Listen mode: the answer time starts when the word is first heard, not when a clip starts loading. */
  let waitingForSound = false;
  let speakError = $state('');
  let nextRow = $state<HTMLElement>();
  // The row is in view before the answer: when the pill appears the page does not move under the pointer.
  $effect(() => { if (index < questions.length) revealRow(nextRow); });
  onMount(() => onSpeech((phase) => {
    if (phase === 'start' && waitingForSound) { waitingForSound = false; started = performance.now(); }
  }));

  function say(hanzi: string) {
    speakError = '';
    speak(hanzi).catch((err) => { speakError = `Không phát được âm thanh: ${(err as Error).message ?? err}`; });
  }

  function newRound() {
    const key = mode === 'meaning' ? (w: Word) => w.vi : (w: Word) => w.hanzi;
    questions = shuffle(deck.words).slice(0, ROUND).map((word) => ({ word, options: shuffle([word, ...distractors(word, 3, key)]) }));
    index = 0;
    correct = 0;
    picked = null;
    startTimer();
    if (mode === 'listen' && questions[0]) say(questions[0].word.hanzi);
  }
  function startTimer() {
    started = performance.now();
    waitingForSound = mode === 'listen';
  }
  newRound();

  const q = $derived(questions[index]);

  async function choose(option: Word) {
    if (picked || !q) return;
    picked = option.id;
    const ok = option.id === q.word.id;
    if (ok) correct++;
    progress.srs[q.word.id] = review(progress.srs[q.word.id], gradeFromAnswer(ok, performance.now() - started));
    progress.reviewDays[today()] = (progress.reviewDays[today()] ?? 0) + 1;
    await Promise.all([saveProgress('srs'), saveProgress('reviewDays')]);
  }
  function next() {
    index++;
    picked = null;
    startTimer();
    if (mode === 'listen' && questions[index]) say(questions[index].word.hanzi);
  }
  function onKey(e: KeyboardEvent) {
    if (!q || !page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!picked && ['1', '2', '3', '4'].includes(e.key)) choose(q.options[Number(e.key) - 1]);
    else if (picked && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); next(); }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="page">
  <h1><Icon name={mode === 'meaning' ? 'quiz-meaning' : mode === 'hanzi' ? 'quiz-hanzi' : 'quiz-listen'} hue={HUE_OF[mode]} /> {mode === 'meaning' ? 'Đoán nghĩa' : mode === 'hanzi' ? 'Chọn mặt chữ' : 'Nghe chọn chữ'}</h1>
  <p class="lead">{deck.title}</p>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if deck.words.length < 4}
    <p class="empty">Cần ít nhất 4 từ trong bộ này để luyện.</p>
  {:else if q}
    <div class="round"><span class="progress"><i style:--p={index / questions.length}></i></span><span class="count num">Câu {index + 1}/{questions.length}</span></div>
    <div class="card question">
      {#if mode === 'meaning'}
        <div class="prompt han" data-hover-pinyin={picked ? 'on' : 'off'}>{q.word.hanzi}</div>
      {:else if mode === 'hanzi'}
        <div class="prompt vi-prompt">{q.word.vi}</div>
      {:else}
        <div class="prompt">
          <button class="btn listen" onclick={() => say(q.word.hanzi)}><Icon name="speaker" /> Nghe lại</button>
          {#if !speechAvailable()}
            <p class="muted small">Chưa có giọng đọc. Cài giọng trong <a href="#/settings/voice">Cài đặt › Giọng đọc</a>.</p>
          {:else if speakError}<p class="bad small">{speakError}</p>{/if}
        </div>
      {/if}
      <!-- The answer line's height is reserved from the start, so answering never moves the options. -->
      <div class="answer" data-has-pinyin>
        {#if picked}
          <span class="han">{q.word.hanzi}</span>
          <Pinyin text={q.word.pinyin} syllables={q.word.syllables} />
          <span>{q.word.vi}</span>
          {#if q.word.hanviet}<span class="muted">Hán Việt: {q.word.hanviet}</span>{/if}
        {/if}
      </div>
    </div>
    <div class="options" data-hover-pinyin="off">
      {#each q.options as o, i (o.id)}
        <button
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
    <!-- The row is there before the answer; only the button appears, so nothing moves. -->
    <div class="row next" bind:this={nextRow}><span class="muted small">{picked ? 'Enter để sang câu tiếp' : 'Phím 1–4 để chọn đáp án'}</span>{#if picked}<button class="btn primary" onclick={next} {@attach revealRow}>Tiếp <Icon name="ui-next" /></button>{/if}</div>
  {:else}
    <div class="card done">
      <div class="big"><Icon name={correct >= 0.8 * questions.length ? 'result-great' : correct >= 0.5 * questions.length ? 'result-good' : 'result-try'} /></div>
      <h2>Đúng {correct}/{questions.length} câu</h2>
      <p class="muted">Kết quả đã được ghi vào lịch ôn tập.</p>
      <div class="row">
        <button class="btn primary" onclick={newRound}>Làm lượt mới</button>
        <a class="btn" href="#/review">Ôn tập</a>
      </div>
    </div>
  {/if}
</div>

<style>
  .question { text-align: center; }
  /* One height for all three modes: the same question never changes the page's layout. */
  .prompt { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s2); min-height: 80px; font-size: 56px; line-height: 80px; }
  .vi-prompt { font-size: 28px; line-height: 36px; font-weight: 800; text-wrap: balance; }
  .prompt p { font-size: 12px; line-height: 16px; }
  .answer { min-height: 24px; margin-top: var(--s1); display: flex; gap: 0 var(--s3); justify-content: center; align-items: baseline; flex-wrap: wrap; font-size: 18px; line-height: 24px; font-weight: 700; }
  .answer .muted { font-size: 14px; font-weight: 600; }
  .options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); margin-top: var(--s3); }
  @container page (width < 440px) { .options { grid-template-columns: minmax(0, 1fr); gap: var(--s2); } }
  /* 12 px inside a 20 px corner: the number's 8 px corner shares its centre. */
  .option { display: grid; grid-template-columns: 32px minmax(0, 1fr) 20px; align-items: center; gap: var(--s3); min-height: 56px; padding: var(--s3); font-weight: 700; cursor: pointer; }
  .key { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; background: var(--surface-2); color: var(--text-2); font-size: 14px; line-height: 20px; }
  .text { font-size: 16px; line-height: 20px; }
  .opt-han { font-size: 28px; line-height: 32px; }
  .option:disabled { cursor: default; }
  .option:disabled:not(.right, .wrong) { color: var(--text-2); background: transparent; }
  .option.right, .option.wrong { box-shadow: inset 0 0 0 2px var(--c); background: color-mix(in srgb, var(--c) 10%, var(--surface)); }
  .option.right { --c: var(--good); }
  .option.wrong { --c: var(--bad); }
  :is(.right, .wrong) .key { background: color-mix(in srgb, var(--c) 16%, var(--surface)); color: var(--text); }
</style>
