<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { wordById } from '../../lib/data.ts';
  import { requestExposurePatch } from '../../lib/exposure.ts';
  import { progress, saveProgress, today } from '../../lib/progress.svelte.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import {
    applySprintMatch,
    buildSprintBatch,
    createSprintStats,
    mergeSprintBest,
    sprintAccuracy,
    type SprintBatch,
    type SprintBest,
    type SprintMode,
    type SprintStats,
  } from '../../lib/sprint.ts';
  import { Rating, review } from '../../lib/srs.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import Phrases from '../../lib/ui/Phrases.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import Segmented from '../../lib/ui/Segmented.svelte';
  import { deckFrom } from '../deck.ts';
  import { getPage } from '../workspace.svelte.ts';

  /** params: deck params, e.g. [] | ["topic", id] | ["hsk", "1"] | ["starred"]. */
  let { params }: { params: string[] } = $props();
  const deck = untrack(() => deckFrom(params));
  const page = getPage();

  const STORAGE_KEY = 'sprintBest';
  const TOTAL_SETS = 3;
  const BATCH_SIZE = 5;
  const TIMED_MS = 60_000;
  const WRONG_MS = 240;
  const NEXT_BATCH_MS = 180;
  const RIGHT_KEYS = ['Q', 'W', 'E', 'R', 'T'] as const;
  const MODE_OPTIONS: readonly { value: SprintMode; label: string }[] = [
    { value: 'sets', label: '3 đợt - 15 cặp' },
    { value: 'timed', label: 'Nước rút 60 giây' },
  ];

  function loadBest(): SprintBest {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed as SprintBest : {};
    } catch {
      return {};
    }
  }

  function saveBest(next: SprintBest) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be unavailable; keep the record in memory for this view.
    }
  }

  function formatDuration(ms: number): string {
    const sec = Math.max(0, ms) / 1000;
    if (sec < 60) return `${sec.toFixed(1).replace('.', ',')} giây`;
    if (Math.abs(sec - 60) < 0.05) return '60 giây';
    const mins = Math.floor(sec / 60);
    const rem = Math.floor(sec % 60);
    return `${mins}p ${String(rem).padStart(2, '0')}s`;
  }

  let mode = $state<SprintMode>('sets');
  let phase = $state<'playing' | 'done'>('playing');
  let batch = $state<SprintBatch | null>(null);
  let setIndex = $state(0);
  let matchedInBatch = $state<string[]>([]);
  let selectedLeft = $state<string | null>(null);
  let selectedRight = $state<string | null>(null);
  let wrongPair = $state<{ left: string; right: string } | null>(null);
  let stats = $state<SprintStats>(createSprintStats());
  let best = $state<SprintBest>(loadBest());
  let isRecord = $state(false);
  let startedAt = $state(0);
  let elapsedMs = $state(0);
  let remainingMs = $state(TIMED_MS);
  let savedIds = $state<string[]>([]);
  let speakError = $state('');

  const recentIds = new Set<string>();
  let rafId = 0;
  let wrongTimer = 0;
  let batchTimer = 0;
  let destroyed = false;

  const canPlay = $derived(!deck.gone && batch !== null);
  const wordMap = $derived(new Map((batch?.words ?? []).map((w) => [w.id, w])));
  const accuracy = $derived(sprintAccuracy(stats));
  const missedWords = $derived(
    stats.missedIds
      .map((id) => deck.words.find((w) => w.id === id) ?? wordById.get(id))
      .filter((w): w is Word => !!w),
  );
  const isStarred = (id: string) => !!progress.exposure[id]?.s || savedIds.includes(id);
  const allMissedStarred = $derived(missedWords.length > 0 && missedWords.every((w) => isStarred(w.id)));

  const bestLabel = $derived.by(() => {
    if (mode === 'sets' && best.setsBestMs !== undefined) return formatDuration(best.setsBestMs);
    if (mode === 'timed' && best.timedBestMatched !== undefined) return `${best.timedBestMatched} cặp`;
    return '';
  });

  const progressRatio = $derived.by(() => {
    if (mode === 'timed') return Math.max(0, Math.min(1, remainingMs / TIMED_MS));
    if (!batch) return 0;
    const total = TOTAL_SETS * batch.words.length;
    if (!total) return 0;
    return Math.min(1, (setIndex * batch.words.length + matchedInBatch.length) / total);
  });

  function clearTimers() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (wrongTimer) { clearTimeout(wrongTimer); wrongTimer = 0; }
    if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
  }

  onMount(() => () => {
    destroyed = true;
    clearTimers();
  });

  function nextBatch(): SprintBatch | null {
    const b = buildSprintBatch(deck.words, BATCH_SIZE, recentIds);
    if (!b) return null;
    if (recentIds.size + b.words.length >= deck.words.length) recentIds.clear();
    for (const w of b.words) recentIds.add(w.id);
    return b;
  }

  function startRun(nextMode: SprintMode = mode) {
    clearTimers();
    mode = nextMode;
    phase = 'playing';
    setIndex = 0;
    matchedInBatch = [];
    selectedLeft = null;
    selectedRight = null;
    wrongPair = null;
    stats = createSprintStats();
    isRecord = false;
    startedAt = 0;
    elapsedMs = 0;
    remainingMs = TIMED_MS;
    savedIds = [];
    speakError = '';
    recentIds.clear();
    batch = deck.gone ? null : nextBatch();
  }

  startRun('sets');

  function ensureClockStarted() {
    if (startedAt || phase !== 'playing') return;
    startedAt = performance.now();
    if (mode === 'timed') {
      const tickClock = () => {
        if (destroyed || phase !== 'playing' || mode !== 'timed') return;
        const left = Math.max(0, TIMED_MS - (performance.now() - startedAt));
        remainingMs = left;
        if (left <= 0) {
          void finish(true);
          return;
        }
        rafId = requestAnimationFrame(tickClock);
      };
      rafId = requestAnimationFrame(tickClock);
    }
  }

  async function finish(completed: boolean) {
    if (phase === 'done') return;
    clearTimers();
    phase = 'done';
    selectedLeft = null;
    selectedRight = null;
    wrongPair = null;
    elapsedMs = mode === 'timed' && completed
      ? TIMED_MS
      : startedAt
        ? Math.max(100, Math.round(performance.now() - startedAt))
        : 0;

    const merged = mergeSprintBest(best, mode, stats, elapsedMs, completed);
    best = merged.next;
    isRecord = merged.isRecord;
    saveBest(merged.next);

    if (stats.matched > 0 || stats.missedIds.length > 0) {
      if (stats.matched > 0) {
        progress.reviewDays[today()] = (progress.reviewDays[today()] ?? 0) + stats.matched;
      }
      for (const id of stats.cleanIds) {
        progress.srs[id] = review(progress.srs[id], Rating.Good);
      }
      for (const id of stats.missedIds) {
        progress.srs[id] = review(progress.srs[id], Rating.Again);
      }
      await Promise.all([saveProgress('srs'), saveProgress('reviewDays')]);
    }
  }

  function clearWrongNow() {
    if (wrongTimer) { clearTimeout(wrongTimer); wrongTimer = 0; }
    wrongPair = null;
  }

  function tryResolve(leftId: string | null, rightId: string | null) {
    if (!leftId || !rightId || !batch || phase !== 'playing') return;
    const res = applySprintMatch(stats, leftId, rightId);
    stats = res.stats;
    if (res.ok) {
      selectedLeft = null;
      selectedRight = null;
      wrongPair = null;
      matchedInBatch = [...matchedInBatch, leftId];
      if (matchedInBatch.length >= batch.words.length) {
        if (mode === 'sets' && setIndex + 1 >= TOTAL_SETS) {
          void finish(true);
        } else {
          batchTimer = window.setTimeout(() => {
            batchTimer = 0;
            if (destroyed || phase !== 'playing') return;
            setIndex++;
            matchedInBatch = [];
            selectedLeft = null;
            selectedRight = null;
            batch = nextBatch();
          }, NEXT_BATCH_MS);
        }
      }
    } else {
      selectedLeft = null;
      selectedRight = null;
      wrongPair = { left: leftId, right: rightId };
      wrongTimer = window.setTimeout(() => {
        wrongTimer = 0;
        wrongPair = null;
      }, WRONG_MS);
    }
  }

  function pickLeft(id: string) {
    if (phase !== 'playing' || matchedInBatch.includes(id) || batchTimer) return;
    ensureClockStarted();
    clearWrongNow();
    if (selectedLeft === id) { selectedLeft = null; return; }
    selectedLeft = id;
    if (selectedRight) tryResolve(id, selectedRight);
  }

  function pickRight(id: string) {
    if (phase !== 'playing' || matchedInBatch.includes(id) || batchTimer) return;
    ensureClockStarted();
    clearWrongNow();
    if (selectedRight === id) { selectedRight = null; return; }
    selectedRight = id;
    if (selectedLeft) tryResolve(selectedLeft, id);
  }

  function say(text: string) {
    speakError = '';
    speak(text).catch((err) => { speakError = `Không phát được âm thanh: ${(err as Error).message ?? err}`; });
  }

  async function saveAllMissed() {
    const toSave = missedWords.filter((w) => !isStarred(w.id));
    if (!toSave.length) return;
    savedIds = [...new Set([...savedIds, ...toSave.map((w) => w.id)])];
    await Promise.all(toSave.map((w) => requestExposurePatch(w.id, { starred: true }).catch(() => {})));
  }

  function onKeyCapture(e: KeyboardEvent) {
    if (e.isComposing || e.key !== 'Escape' || !page.keys || e.ctrlKey || e.metaKey || e.altKey || phase !== 'playing' || !batch) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    if (selectedLeft || selectedRight || wrongPair) {
      e.preventDefault();
      selectedLeft = null;
      selectedRight = null;
      clearWrongNow();
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.isComposing || !page.keys || e.ctrlKey || e.metaKey || e.altKey || phase !== 'playing' || !batch) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    const num = Number(e.key);
    if (Number.isInteger(num) && num >= 1 && num <= batch.leftOrder.length) {
      e.preventDefault();
      pickLeft(batch.leftOrder[num - 1]);
      return;
    }
    const ri = RIGHT_KEYS.indexOf(e.key.toUpperCase() as (typeof RIGHT_KEYS)[number]);
    if (ri >= 0 && ri < batch.rightOrder.length) {
      e.preventDefault();
      pickRight(batch.rightOrder[ri]);
    }
  }
</script>

<svelte:window onkeydowncapture={onKeyCapture} onkeydown={onKey} />

<div class="page focus">
  <h1><Icon name="sprint" hue={HUE_OF.sprint} /> Ghép nhanh</h1>
  <p class="lead">{deck.title}</p>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if !canPlay}
    <p class="empty">
      Cần ít nhất 4 từ khác nghĩa trong bộ này để ghép nhanh.<br />
      <a href="#/practice">Về trang luyện tập</a>
    </p>
  {:else}
    <div class="row wrap topbar">
      <Segmented label="Nhịp ghép nhanh" value={mode} options={MODE_OPTIONS} onchange={(v) => startRun(v)} />
      {#if bestLabel}
        <span class="best muted small num">Kỷ lục: {bestLabel}</span>
      {/if}
    </div>

    {#if phase === 'playing' && batch}
      <div class="round sprint-bar">
        <span class="progress" class:timed={mode === 'timed'}><i style:--p={progressRatio}></i></span>
        <span class="count num">
          {#if mode === 'sets'}Đợt {setIndex + 1}/{TOTAL_SETS}{:else}{Math.ceil(remainingMs / 1000)} giây{/if}
        </span>
        {#if mode === 'timed'}
          <span class="count num muted">{stats.matched} cặp</span>
        {/if}
        {#if stats.combo >= 2}
          {#key stats.combo}
            <span class="chip hued combo num" style:--h={hueVar(HUE_OF.sprint)}>
              <Icon name="streak" size="16px" /> x{stats.combo}
            </span>
          {/key}
        {/if}
      </div>

      <div class="col-heads muted small" aria-hidden="true">
        <span>Chữ Hán (1–{batch.leftOrder.length})</span>
        <span>Nghĩa Việt ({RIGHT_KEYS.slice(0, batch.rightOrder.length).join(' ')})</span>
      </div>

      <div class="grid board">
        {#each batch.leftOrder as leftId, i (`${setIndex}-${leftId}`)}
          {@const leftWord = wordMap.get(leftId)!}
          {@const rightId = batch.rightOrder[i]}
          {@const rightWord = wordMap.get(rightId)!}
          {@const leftMatched = matchedInBatch.includes(leftId)}
          {@const rightMatched = matchedInBatch.includes(rightId)}

          <button
            type="button"
            class="card tap cell left-cell"
            class:selected={selectedLeft === leftId}
            class:wrong={wrongPair?.left === leftId}
            class:matched={leftMatched}
            disabled={leftMatched}
            data-hover-pinyin="off"
            onclick={() => pickLeft(leftId)}
          >
            <span class="key">{i + 1}</span>
            <span class="han cell-han">{leftWord.hanzi}</span>
            <span class="cell-mark">
              {#if leftMatched}<span class="verdict-mark right"><Icon name="check-disc" /></span>{/if}
            </span>
          </button>

          <button
            type="button"
            class="card tap cell right-cell"
            class:selected={selectedRight === rightId}
            class:wrong={wrongPair?.right === rightId}
            class:matched={rightMatched}
            disabled={rightMatched}
            onclick={() => pickRight(rightId)}
          >
            <span class="key">{RIGHT_KEYS[i]}</span>
            <span class="cell-vi"><Phrases text={rightWord.vi} /></span>
            <span class="cell-mark">
              {#if rightMatched}<span class="verdict-mark right"><Icon name="check-disc" /></span>{/if}
            </span>
          </button>
        {/each}
      </div>

      <div class="row next">
        <span class="muted small">Phím 1–{batch.leftOrder.length} chọn chữ Hán, {RIGHT_KEYS.slice(0, batch.rightOrder.length).join('–')} chọn nghĩa Việt</span>
        {#if stats.matched > 0 || stats.mistakes > 0}
          <button type="button" class="btn" onclick={() => startRun(mode)}>Làm lại</button>
        {/if}
      </div>
    {:else}
      <div class="card done summary">
        <div class="big">
          <Icon name={accuracy >= 85 && stats.matched > 0 ? 'result-great' : accuracy >= 60 && stats.matched > 0 ? 'result-good' : 'result-try'} />
        </div>
        <h2>{mode === 'sets' ? `Hoàn thành ${stats.matched} cặp` : `Ghép được ${stats.matched} cặp trong 60 giây`}</h2>
        {#if isRecord}
          <span class="chip hued record-chip" style:--h={hueVar('amber')}><Icon name="streak" size="16px" /> Kỷ lục mới</span>
        {/if}
        <div class="grid four metrics">
          <div class="metric">
            <span class="metric-val num">{stats.matched}</span>
            <span class="muted small">Số cặp</span>
          </div>
          <div class="metric">
            <span class="metric-val num">{accuracy}%</span>
            <span class="muted small">Độ chính xác</span>
          </div>
          <div class="metric">
            <span class="metric-val num">x{stats.bestCombo}</span>
            <span class="muted small">Combo cao nhất</span>
          </div>
          <div class="metric">
            <span class="metric-val num">{formatDuration(elapsedMs)}</span>
            <span class="muted small">Thời gian</span>
          </div>
        </div>
        <p class="muted">Kết quả đã được ghi vào lịch ôn tập.</p>

        {#if missedWords.length > 0}
          <div class="missed-section">
            <div class="row missed-head">
              <span class="missed-heading">Từ vừa ghép nhầm</span>
              <button type="button" class="btn" disabled={allMissedStarred} onclick={saveAllMissed}>
                <Icon name="nav-notebook" hue={allMissedStarred ? undefined : HUE_OF.notebook} />
                {allMissedStarred ? 'Đã lưu sổ tay' : 'Lưu vào sổ tay'}
              </button>
            </div>
            {#if speakError}<p class="bad small">{speakError}</p>{/if}
            <div class="missed-rows" data-has-pinyin>
              {#each missedWords as w (w.id)}
                <div class="row missed-row">
                  <a class="missed-link" href="#/word/{encodeURIComponent(w.id)}">
                    <span class="han missed-han">{w.hanzi}</span>
                    <span class="missed-py"><Pinyin text={w.pinyin} syllables={w.syllables} /></span>
                    <span class="missed-vi">{w.vi}</span>
                  </a>
                  {#if speechAvailable()}
                    <button
                      type="button"
                      class="btn square"
                      title="Nghe {w.hanzi}"
                      aria-label="Nghe {w.hanzi}"
                      onclick={() => say(w.hanzi)}
                    >
                      <Icon name="speaker" hue={HUE_OF.listen} />
                    </button>
                  {/if}
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <div class="row">
          <button type="button" class="btn primary" onclick={() => startRun(mode)}>Chơi lượt mới</button>
          <a class="btn" href="#/practice">Về trang luyện tập</a>
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .topbar { justify-content: space-between; margin-bottom: var(--s4); gap: var(--s3); }
  .best { font-weight: var(--fw-strong); }

  .sprint-bar { min-height: 24px; }
  .progress.timed > i { transition: none; }
  .combo { animation: pop-in var(--quick) var(--ease-spring); }

  .col-heads { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); margin-bottom: var(--s2); padding: 0 var(--s1); font-weight: var(--fw-strong); }

  /* Always two columns (Hanzi left, Vietnamese right), with equal row heights across the board. */
  .grid.board { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: var(--s3); }
  .cell {
    display: grid; grid-template-columns: 32px minmax(0, 1fr) 20px; align-items: center; gap: var(--s3);
    min-height: 64px; padding: var(--s3); font-weight: var(--fw-strong); cursor: pointer;
    transition: background var(--fade) var(--ease-out), box-shadow var(--fade) var(--ease-out), transform var(--quick) var(--ease-out), opacity var(--quick) var(--ease-out);
  }
  .key { display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--r-part); background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); }
  .cell-han { font-size: 28px; line-height: 36px; text-align: center; }
  .cell-vi { font-size: var(--fs-sm); line-height: var(--lh-sm); overflow-wrap: break-word; }
  .cell-mark { display: grid; place-items: center; width: 20px; height: 20px; }

  .cell.selected {
    background: var(--primary-soft);
    box-shadow: inset 0 0 0 2px var(--primary-fill), var(--elev-2);
  }
  .cell.selected .key { background: var(--primary); color: var(--on-primary); }

  .cell.wrong {
    background: color-mix(in srgb, var(--bad) 10%, var(--surface));
    box-shadow: inset 0 0 0 2px var(--bad);
    animation: nudge var(--quick) var(--ease-out);
  }
  .cell.wrong .key { background: color-mix(in srgb, var(--bad) 16%, var(--surface)); color: var(--text); }

  .cell.matched {
    opacity: .42; cursor: default; pointer-events: none;
    background: color-mix(in srgb, var(--good) 6%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--good) 35%, var(--border));
  }
  .cell.matched .verdict-mark.right { animation: pop-in var(--quick) var(--ease-spring); }

  @container page (width < 480px) {
    .col-heads { gap: var(--s2); }
    .grid.board { gap: var(--s2); }
    .cell { grid-template-columns: 24px minmax(0, 1fr) 16px; gap: var(--s2); min-height: 56px; padding: var(--s3) var(--s2); }
    .key { width: 24px; height: 24px; font-size: var(--fs-xs); line-height: var(--lh-xs); }
    .cell-han { font-size: 20px; line-height: 28px; }
    .cell-vi { font-size: var(--fs-xs); line-height: var(--lh-xs); }
    .cell-mark { width: 16px; height: 16px; }
  }

  /* Summary */
  .record-chip { margin-top: var(--s1); animation: pop-in var(--quick) var(--ease-spring); }
  .metrics { width: 100%; margin-top: var(--s3); gap: var(--s2); }
  .metric { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s1); padding: var(--s3); border-radius: var(--r-control); background: var(--surface-2); }
  .metric-val { font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-display); color: var(--text); }

  .missed-section { width: 100%; margin-top: var(--s4); padding-top: var(--s4); border-top: 1px solid var(--border); text-align: left; }
  .missed-head { justify-content: space-between; margin-bottom: var(--s3); gap: var(--s2); flex-wrap: wrap; }
  .missed-heading { font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-strong); }
  .missed-rows { display: flex; flex-direction: column; gap: var(--s2); }
  .missed-row { gap: var(--s2); }
  .missed-link {
    flex: 1; min-width: 0; min-height: var(--control); padding: var(--s2) var(--s3);
    display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--s1) var(--s3);
    border-radius: var(--r-control); background: var(--surface-2); color: var(--text); text-decoration: none;
    transition: background var(--fade) var(--ease-out);
  }
  .missed-link:hover { background: color-mix(in srgb, var(--primary) 10%, var(--surface-2)); }
  .missed-han { font-size: var(--fs-lg); line-height: var(--lh-lg); }
  .missed-py { font-size: var(--fs-sm); line-height: var(--lh-sm); }
  .missed-vi { font-size: var(--fs-sm); line-height: var(--lh-sm); color: var(--text-2); font-weight: var(--fw-strong); }
</style>
