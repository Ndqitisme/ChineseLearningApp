<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { progress, saveProgress, today } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { openWordAnyEdition } from '../../lib/settings.svelte.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import { previewIntervals, Rating, review, type Grade } from '../../lib/srs.ts';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import { getPage } from '../workspace.svelte.ts';
  import { countNewCard, LEARN_AHEAD_MIN, NEW_PER_DAY, reviewQueueIds } from '../review-queue.svelte.ts';

  let queue = $state<Word[]>(reviewQueueIds().map((id) => openWordAnyEdition(id)).filter((w): w is Word => !!w));
  let flipped = $state(false);
  /** A grade is being saved: a second key press or click must not grade the same card again. */
  let grading = false;
  const page = getPage();
  let flashEl = $state<HTMLElement>();
  // The card takes focus so Space flips it, also right after arriving from a nav link. That focus is not the
  // keyboard's: the ring shows only once the learner tabs.
  let autoFocused = $state(false);
  $effect(() => { if (page.keys && word && !flipped) { flashEl?.focus({ preventScroll: true }); autoFocused = true; } });
  const word = $derived(queue[0]);
  const intervals = $derived(word ? previewIntervals(progress.srs[word.id]) : null);

  async function grade(g: Grade) {
    if (!word || grading) return;
    grading = true;
    const graded = word;
    const isNew = !progress.srs[graded.id];
    const card = review(progress.srs[graded.id], g);
    progress.srs[graded.id] = card;
    progress.reviewDays[today()] = (progress.reviewDays[today()] ?? 0) + 1;
    if (isNew) countNewCard(graded.id);
    // A card due again soon ("Again", or a new card's short learning step) comes back at the end of this session.
    const soon = Date.parse(card.due) - Date.now() <= LEARN_AHEAD_MIN * 60_000;
    queue = soon ? [...queue.slice(1), graded] : queue.slice(1);
    flipped = false;
    try { await Promise.all([saveProgress('srs'), saveProgress('reviewDays')]); } finally { grading = false; }
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Tab') autoFocused = false;
    if (!word || !page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    // Space and Enter on a focused link, button or checkbox belong to that control.
    const onControl = e.target instanceof Element && !!e.target.closest('a, button, input, select, textarea');
    if (!flipped && !onControl && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); flipped = true; }
    else if (flipped && ['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) as Grade);
  }
  const BUTTONS: { g: Grade; label: string; help: string; color: string }[] = [
    { g: Rating.Again, label: 'Quên', help: 'Không nhớ ra nghĩa hoặc cách đọc', color: 'var(--bad)' },
    { g: Rating.Hard, label: 'Khó', help: 'Nhớ ra nhưng phải nghĩ lâu hoặc còn sai một phần', color: 'var(--hue-amber)' },
    { g: Rating.Good, label: 'Nhớ', help: 'Nhớ ra đúng sau một chút', color: 'var(--good)' },
    { g: Rating.Easy, label: 'Dễ', help: 'Nhớ ngay, rất chắc chắn', color: 'var(--hue-blue)' },
  ];
</script>

<svelte:window onkeydown={onKey} />

<div class="page">
  <h1><Icon name="nav-review" hue={HUE_OF.review} /> Ôn tập</h1>
  <p class="lead">Ôn các từ đến hạn và từ mới theo lịch lặp lại ngắt quãng.</p>
  {#if word}
    <div class="status">
      <b class="remaining">Còn {queue.length} thẻ cần ôn</b>
      <span class="muted small">{flipped ? 'Phím 1–4 để chấm mức độ nhớ' : 'Phím Space để lật thẻ'}</span>
    </div>
    <!-- A div, not a button: Chromium's caret hit-testing skips text inside buttons, so hover
         pinyin could never work on the example sentence. -->
    <div
      class="card flash"
      bind:this={flashEl}
      role="button"
      tabindex="0"
      onclick={() => (flipped = true)}
      onkeydown={(e) => { if (e.key === 'Enter') flipped = true; }}
      data-hover-pinyin={flipped ? 'on' : 'off'}
      data-autofocus={autoFocused ? '' : undefined}
    >
      <div class="hz han" data-has-pinyin={flipped ? '' : undefined}>{word.hanzi}</div>
      {#if flipped}
        <div class="back enter">
          <div class="py"><Pinyin text={word.pinyin} syllables={word.syllables} /></div>
          <div class="vi">{word.vi}</div>
          {#if word.hanviet}<div class="muted">Hán Việt: {word.hanviet}</div>{/if}
          {#if word.ex}<div class="ex"><span class="han">{word.ex.zh}</span><br /><span class="muted">{word.ex.vi}</span></div>{/if}
        </div>
      {:else}
        <div class="muted hint">Bấm vào thẻ để xem đáp án</div>
      {/if}
    </div>
    {#if flipped && intervals}
      <div class="grades" class:voice={speechAvailable()} {@attach revealRow}>
        {#each BUTTONS as b, i (b.g)}
          <button class="card tap btn grade" style:--h={b.color} onclick={() => grade(b.g)} title="{b.help}. Ôn lại sau {intervals[b.g]}."><span class="key" aria-hidden="true">{i + 1}</span><span class="text"><b>{b.label}</b><small>{intervals[b.g]}</small></span></button>
        {/each}
        {#if speechAvailable()}<button class="btn say" title="Nghe lại" aria-label="Nghe lại" onclick={() => speak(word.hanzi).catch(() => {})}><Icon name="speaker" hue={HUE_OF.listen} /></button>{/if}
      </div>
      <p class="muted small grade-help">Chọn mức độ nhớ để hẹn lần ôn tiếp theo.</p>
    {/if}
  {:else}
    <div class="card done empty-card">
      <div class="big"><Icon name="done" /></div>
      <h2>Không còn thẻ cần ôn</h2>
      <p class="muted">
        Thẻ mới đến từ các bài đoán nghĩa, chọn mặt chữ và nghe chọn chữ.<br />
        Nút “Thêm vào ôn tập” ở trang từ cũng thêm thẻ.<br />
        Từ Tiểu Mai đã nhắc đủ {TARGET_EXPOSURES} lần thành thẻ mới, mỗi ngày tối đa {NEW_PER_DAY} từ.
      </p>
      <div class="row"><a class="btn primary" href="#/quiz/meaning"><Icon name="quiz-meaning" /> Luyện đoán nghĩa</a></div>
    </div>
  {/if}
</div>

<style>
  .status { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); margin-bottom: var(--s3); }
  .flash { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 288px; text-align: center; cursor: pointer; transition: box-shadow var(--fade) linear; }
  .flash:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary) 45%, var(--border)); }
  .flash[data-autofocus]:focus-visible { outline: none; }
  .hz { font-size: 72px; line-height: 88px; }
  .hint { margin-top: var(--s2); }
  .back { display: flex; flex-direction: column; align-items: center; }
  .py { font-size: 24px; line-height: 32px; }
  .vi { font-size: 20px; line-height: 28px; font-weight: 800; }
  .ex { margin-top: var(--s3); }
  .ex .han { font-size: 20px; line-height: 28px; }
  .grades { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s2); margin-top: var(--s3); }
  .grades.voice { grid-template-columns: repeat(4, minmax(0, 1fr)) 56px; }
  .grades .btn { height: 56px; padding: var(--s3); border-radius: var(--radius); }
  .grade { justify-content: flex-start; gap: var(--s3); background: color-mix(in srgb, var(--h) 8%, var(--surface)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--h) 45%, var(--border)); }
  .grades .grade:hover:not(:disabled) { background: color-mix(in srgb, var(--h) 16%, var(--surface)); box-shadow: inset 0 0 0 2px var(--h); }
  .key { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 8px; background: color-mix(in srgb, var(--h) 16%, var(--surface)); color: color-mix(in srgb, var(--h) 65%, var(--text)); font-weight: 700; }
  .text { display: flex; flex-direction: column; text-align: left; min-width: 0; }
  .text b { line-height: 16px; }
  .text small { font-size: 12px; line-height: 16px; font-weight: 600; color: color-mix(in srgb, var(--text-2) 70%, var(--text)); }
  .page .grade-help { margin-top: var(--s2); text-align: center; }
  @container page (width < 600px) {
    .grades, .grades.voice { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .say { grid-column: 1 / -1; }
    .grades .say { height: var(--control); border-radius: var(--r-control); }
  }
</style>
