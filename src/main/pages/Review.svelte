<script lang="ts">
  import { HSK_HUE, topicById, topicHue, wordById } from '../../lib/data.ts';
  import { isHan, measurePhrase, spokenTones } from '../../lib/pinyin.ts';
  import { progress, saveProgress, today } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { hskLevel, openWordAnyEdition } from '../../lib/settings.svelte.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import { previewIntervals, Rating, review, reviewDirection, type Grade } from '../../lib/srs.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import { countNewCard, LEARN_AHEAD_MIN, NEW_PER_DAY, reviewQueueIds } from '../review-queue.svelte.ts';
  import { getPage } from '../workspace.svelte.ts';

  let queue = $state<Word[]>(reviewQueueIds().map((id) => openWordAnyEdition(id)).filter((w): w is Word => !!w));
  let flipped = $state(false);
  let doneCount = $state(0);
  /** A grade is being saved: a second key press or click must not grade the same card again. */
  let grading = $state(false);
  let speakError = $state('');
  const page = getPage();
  let flashEl = $state<HTMLElement>();
  // The card takes focus so Space flips it, also right after arriving from a nav link. That focus is not the
  // keyboard's: the ring shows only once the learner tabs.
  let autoFocused = $state(false);

  const word = $derived(queue[0]);
  const card = $derived(word ? progress.srs[word.id] : undefined);
  const dir = $derived(reviewDirection(card));
  const intervals = $derived(word ? previewIntervals(card) : null);
  const spoken = $derived(word ? spokenTones(word.hanzi, word.syllables) : null);
  const mwWord = $derived(word?.mw ? wordById.get(word.mw) : undefined);
  const phrase = $derived(word && mwWord ? measurePhrase(word, mwWord) : null);
  const frontCharCount = $derived(word ? ([...word.hanzi].filter(isHan).length || [...word.hanzi].length) : 0);
  const frontTopic = $derived.by(() => {
    if (!word) return undefined;
    for (const tid of word.topics) {
      const t = topicById.get(tid);
      if (t) return t;
    }
    return undefined;
  });
  const frontLevel = $derived(word ? (hskLevel(word) ?? word.hsk2025 ?? word.hsk) : undefined);

  $effect(() => {
    if (page.keys && word && !flipped) {
      flashEl?.focus({ preventScroll: true });
      autoFocused = true;
    }
  });

  function flip() {
    if (!word || flipped) return;
    flipped = true;
    speakError = '';
  }

  async function sayWord() {
    if (!word || !flipped || !speechAvailable()) return;
    const targetId = word.id;
    speakError = '';
    try {
      await speak(word.hanzi);
    } catch (err) {
      if (word?.id === targetId && flipped) {
        speakError = String((err as Error)?.message ?? err);
      }
    }
  }

  async function grade(g: Grade) {
    if (!word || grading) return;
    grading = true;
    speakError = '';
    const graded = word;
    const isNew = !progress.srs[graded.id];
    const nextCard = review(progress.srs[graded.id], g);
    progress.srs[graded.id] = nextCard;
    progress.reviewDays[today()] = (progress.reviewDays[today()] ?? 0) + 1;
    if (isNew) countNewCard(graded.id);
    // A card due again soon ("Again", or a new card's short learning step) comes back at the end of this session.
    const soon = Date.parse(nextCard.due) - Date.now() <= LEARN_AHEAD_MIN * 60_000;
    if (!soon) doneCount++;
    queue = soon ? [...queue.slice(1), graded] : queue.slice(1);
    flipped = false;
    try {
      await Promise.all([saveProgress('srs'), saveProgress('reviewDays')]);
    } finally {
      grading = false;
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Tab') autoFocused = false;
    if (!word || !page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    const inInput = e.target instanceof Element && !!e.target.closest('input, select, textarea');
    if (inInput) return;
    // Space and Enter on a focused link or button belong to that control.
    const onControl = e.target instanceof Element && !!e.target.closest('a, button');
    if (!flipped && !onControl && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      flip();
    } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
      grade(Number(e.key) as Grade);
    } else if (flipped && (e.key === 'r' || e.key === 'R') && speechAvailable()) {
      e.preventDefault();
      void sayWord();
    }
  }

  const BUTTONS: { g: Grade; label: string; help: string; color: string }[] = [
    { g: Rating.Again, label: 'Quên', help: 'Không nhớ ra nghĩa hoặc cách đọc', color: 'var(--bad)' },
    { g: Rating.Hard, label: 'Khó', help: 'Nhớ ra nhưng phải nghĩ lâu hoặc còn sai một phần', color: 'var(--hue-amber)' },
    { g: Rating.Good, label: 'Nhớ', help: 'Nhớ ra đúng sau một chút', color: 'var(--good)' },
    { g: Rating.Easy, label: 'Dễ', help: 'Nhớ ngay, rất chắc chắn', color: 'var(--hue-blue)' },
  ];
</script>

<svelte:window onkeydown={onKey} />

<div class="page focus">
  <h1><Icon name="nav-review" hue={HUE_OF.review} /> Ôn tập</h1>
  <p class="lead">Ôn các từ đến hạn và từ mới theo lịch lặp lại ngắt quãng.</p>
  {#if word}
    <div class="status">
      <div class="row status-left">
        <b class="remaining num">Còn {queue.length} thẻ cần ôn</b>
        {#if doneCount > 0}<span class="chip num">Đã xong {doneCount}</span>{/if}
      </div>
      <span class="muted small">{flipped ? 'Phím 1–4 để chấm mức độ nhớ' : 'Phím Space để lật thẻ'}</span>
    </div>
    <!-- A div, not a button: Chromium's caret hit-testing skips text inside buttons, so hover
         pinyin could never work on the example sentence. -->
    <div
      class="card hero-surface flash"
      class:flipped
      bind:this={flashEl}
      role="button"
      tabindex="0"
      onclick={() => { if (!flipped) flip(); }}
      onkeydown={(e) => { if (!flipped && e.key === 'Enter') { e.preventDefault(); flip(); } }}
      data-hover-pinyin={flipped ? 'on' : 'off'}
      data-autofocus={autoFocused ? '' : undefined}
      data-direction={dir}
    >
      <div class="dir-chip chip">
        <Icon name="direction-swap" size="16px" />
        <span>{dir === 'hanzi-to-vi' ? 'Chữ → Nghĩa' : 'Nghĩa → Chữ'}</span>
      </div>

      {#if dir === 'hanzi-to-vi'}
        <div class="hz han" data-has-pinyin={flipped ? '' : undefined}>{word.hanzi}</div>
      {:else if !flipped}
        <div class="vi-front">{word.vi}</div>
        <div class="front-clues">
          <span class="chip num">{frontCharCount} chữ</span>
          {#if frontTopic}
            <span class="chip hued" style:--h={hueVar(topicHue(frontTopic))}><Icon name={frontTopic.icon} /> {frontTopic.title}</span>
          {:else if frontLevel}
            <span class="chip hued" style:--h={hueVar(HSK_HUE)}>HSK {frontLevel}</span>
          {/if}
        </div>
      {/if}

      {#if flipped}
        <div class="back" class:divided={dir === 'hanzi-to-vi'}>
          {#if dir === 'vi-to-hanzi'}
            <div class="hz back-hz han" data-has-pinyin>{word.hanzi}</div>
          {/if}
          <div class="py" data-has-pinyin><Pinyin text={word.pinyin} syllables={word.syllables} /></div>
          {#if spoken?.sandhiDiffersFromWritten}
            <div class="spoken" data-has-pinyin>
              <span class="muted small">Đọc thực tế:</span>
              <Pinyin text={spoken.pinyin} syllables={spoken.syllables} />
            </div>
          {/if}
          <div class="vi">{word.vi}</div>
          {#if word.hanviet}<div class="muted hv">Hán Việt: {word.hanviet}</div>{/if}
          {#if phrase}
            <div class="mw-row" data-has-pinyin>
              <Icon name="measure" size="16px" />
              <span class="muted small">Thường dùng:</span>
              <span class="han mw-zh">{phrase.hanzi}</span>
              <span class="mw-py"><Pinyin text={phrase.spoken.pinyin} syllables={phrase.spoken.syllables} /></span>
            </div>
          {/if}
          {#if word.trap}
            <div class="trap-box">
              <div class="trap-head">
                <Icon name="trap" size="16px" hue={HUE_OF.trap} />
                <span>
                  {#if word.trap.hv}Bẫy Hán Việt ({word.trap.hv}):{:else}Bẫy Hán Việt:{/if}
                  dễ nhầm với “{word.trap.vi}”
                </span>
              </div>
              {#if word.trap.real && word.trap.real !== word.vi}
                <div class="trap-note small">Nghĩa thật: {word.trap.real}</div>
              {/if}
              {#if word.trap.note}
                <div class="trap-note small">{word.trap.note}</div>
              {/if}
            </div>
          {/if}
          {#if word.ex}
            <div class="ex" data-hover-pinyin="on">
              <span class="han">{word.ex.zh}</span><br />
              <span class="muted">{word.ex.vi}</span>
            </div>
          {/if}
        </div>
      {:else}
        <div class="muted hint">Bấm vào thẻ để xem đáp án</div>
      {/if}
    </div>
    {#if flipped && intervals}
      <div class="grades stagger" class:voice={speechAvailable()} {@attach revealRow}>
        {#each BUTTONS as b, i (b.g)}
          <button
            class="card tap btn grade"
            style:--h={b.color}
            style:--i={i}
            disabled={grading}
            onclick={() => grade(b.g)}
            title="{b.help}. Ôn lại sau {intervals[b.g]}."
          ><span class="key" aria-hidden="true">{i + 1}</span><span class="text"><b>{b.label}</b><small>{intervals[b.g]}</small></span></button>
        {/each}
        {#if speechAvailable()}
          <button
            class="btn say"
            style:--i={4}
            title="Nghe lại (phím R)"
            aria-label="Nghe lại"
            onclick={sayWord}
          ><Icon name="speaker" hue={HUE_OF.listen} /></button>
        {/if}
      </div>
      {#if speakError}<p class="bad small speak-error" role="alert">{speakError}</p>{/if}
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
  .status-left { min-width: 0; flex-wrap: wrap; }
  .flash {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    min-height: 288px; text-align: center; cursor: pointer;
    transition: box-shadow var(--fade) var(--ease-out), transform var(--quick) var(--ease-out);
  }
  @media (min-height: 720px) { .flash { min-height: 368px; } }
  .flash:not(.flipped):hover {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary) 45%, var(--border)), var(--elev-2);
  }
  .flash.flipped { cursor: default; }
  .flash[data-autofocus]:focus-visible { outline: none; }
  .dir-chip { margin-bottom: var(--s3); }
  .hz { font-size: 72px; line-height: 88px; max-width: 100%; }
  .back-hz { font-size: 56px; line-height: 72px; margin-bottom: var(--s1); }
  .vi-front { font-size: var(--fs-xl); line-height: var(--lh-xl); font-weight: var(--fw-display); text-wrap: balance; max-width: 100%; }
  .front-clues { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--s2); margin-top: var(--s3); }
  .hint { margin-top: var(--s3); }
  .back {
    position: relative; display: flex; flex-direction: column; align-items: center; width: 100%;
    animation: flip-in var(--move) var(--ease-out);
  }
  .back.divided { margin-top: var(--s3); padding-top: var(--s4); }
  .back.divided::before {
    content: ''; position: absolute; top: 0; left: 50%; transform: translateX(-50%);
    width: min(240px, 60%); height: 1px; background: var(--border);
  }
  @keyframes flip-in { from { opacity: 0; transform: translateY(8px); } }
  .py { font-size: 24px; line-height: 32px; }
  .spoken { display: inline-flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: var(--s1); margin-top: var(--s1); font-size: var(--fs-md); line-height: var(--lh-md); }
  .vi { margin-top: var(--s1); font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-display); text-wrap: balance; }
  .hv { margin-top: var(--s1); }
  .mw-row {
    display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--s2);
    margin-top: var(--s3); padding: var(--s1) var(--s3); border-radius: var(--r-control);
    background: var(--surface-2); max-width: 100%;
  }
  .mw-zh { font-size: var(--fs-lg); line-height: var(--lh-lg); }
  .mw-py { font-size: var(--fs-sm); line-height: var(--lh-sm); }
  .trap-box {
    display: flex; flex-direction: column; align-items: center; gap: var(--s1);
    margin-top: var(--s3); padding: var(--s2) var(--s3); max-width: 100%;
    border-radius: var(--r-control); color: var(--text);
    background: color-mix(in srgb, var(--hue-amber) 10%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hue-amber) 55%, var(--border));
  }
  .trap-head { display: inline-flex; align-items: center; justify-content: center; gap: var(--s2); font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); text-wrap: balance; }
  .trap-note { color: var(--text); text-wrap: pretty; }
  .ex { margin-top: var(--s3); max-width: 100%; }
  .ex .han { font-size: var(--fs-lg); line-height: var(--lh-lg); }
  .grades { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s2); margin-top: var(--s3); }
  .grades.voice { grid-template-columns: repeat(4, minmax(0, 1fr)) 56px; }
  .grades .btn { height: 56px; padding: var(--s3); border-radius: var(--radius); }
  .grade {
    justify-content: flex-start; gap: var(--s3);
    background: color-mix(in srgb, var(--h) 8%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--h) 45%, var(--border)), var(--elev-1);
  }
  .grades .grade:hover:not(:disabled) {
    background: color-mix(in srgb, var(--h) 16%, var(--surface));
    box-shadow: inset 0 0 0 2px var(--h), var(--elev-2);
  }
  .grades .grade:disabled {
    opacity: .6;
    background: color-mix(in srgb, var(--h) 8%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--h) 35%, var(--border));
  }
  .key {
    display: grid; place-items: center; flex: none; width: 32px; height: 32px;
    border-radius: var(--r-part);
    background: color-mix(in srgb, var(--h) 16%, var(--surface));
    color: color-mix(in srgb, var(--h) 65%, var(--text)); font-weight: var(--fw-strong);
  }
  .text { display: flex; flex-direction: column; text-align: left; min-width: 0; }
  .text b { line-height: var(--lh-xs); }
  .text small { font-size: var(--fs-xs); line-height: var(--lh-xs); font-weight: var(--fw-strong); color: color-mix(in srgb, var(--text-2) 70%, var(--text)); }
  .page .speak-error { margin-top: var(--s2); text-align: center; }
  .page .grade-help { margin-top: var(--s2); text-align: center; }
  @container page (width < 600px) {
    .status { flex-wrap: wrap; }
    .hz { font-size: 56px; line-height: 72px; }
    .back-hz { font-size: 44px; line-height: 56px; }
    .grades, .grades.voice { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .say { grid-column: 1 / -1; }
    .grades .say { height: var(--control); border-radius: var(--r-control); }
  }
</style>
