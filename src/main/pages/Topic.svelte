<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { HSK_HUE, topicById, topicHue } from '../../lib/data.ts';
  import { progress } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { hskIds, openWord, setHskOpen, settings } from '../../lib/settings.svelte.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import type { HskLevel, Word } from '../../lib/types.ts';
  import WordRow from '../components/WordRow.svelte';
  import { LESSON_SIZE } from '../deck.ts';

  let { kind, id }: { kind: string; id: string } = $props();

  const info = $derived.by(() => {
    if (kind === 'topic') {
      const t = topicById.get(id);
      return t ? { icon: t.icon, hue: topicHue(t), title: t.title, zh: t.titleZh, ids: t.words, deck: `topic/${t.id}` } : null;
    }
    const ids = /^[1-6]$/.test(id) && +id <= settings.hskOpen ? hskIds(+id as HskLevel) : undefined;
    return ids ? { icon: 'course' as const, hue: HSK_HUE, title: `HSK ${id}`, zh: '', ids, deck: `hsk/${id}` } : null;
  });

  let filter = $state('');
  let unlocking = $state(false);
  let failed = $state(false);

  async function unlock() {
    unlocking = true;
    failed = false;
    try { await setHskOpen(+id); } catch (e) { console.error(e); failed = true; } finally { unlocking = false; }
  }

  const trimmed = $derived(filter.trim());
  const matches = (w: Word) => {
    if (!trimmed) return true;
    const lower = trimmed.toLowerCase();
    return w.hanzi.includes(trimmed) || w.vi.toLowerCase().includes(lower) || (w.hanviet ?? '').toLowerCase().includes(lower);
  };
  const isFamiliar = (w: Word) => {
    const e = progress.exposure[w.id];
    return !!(e && (e.k || e.n >= TARGET_EXPOSURES));
  };
  const toWords = (ids: string[]) => ids.map((i) => openWord(i)).filter((w): w is Word => !!w);

  const allWords = $derived(toWords(info?.ids ?? []));
  const learnedTotal = $derived(allWords.filter(isFamiliar).length);
  const list = $derived(allWords.filter(matches));

  /** HSK only: LESSON_SIZE-id slices in frequency order, the same ones deck.ts serves. */
  const lessons = $derived.by(() => {
    if (kind !== 'hsk' || !info) return [];
    const out = [];
    for (let i = 0; i < info.ids.length; i += LESSON_SIZE) {
      const all = toWords(info.ids.slice(i, i + LESSON_SIZE));
      const learned = all.filter(isFamiliar).length;
      out.push({ n: i / LESSON_SIZE + 1, all, shown: all.filter(matches), learned });
    }
    return out;
  });
  const shownLessons = $derived(lessons.filter((l) => l.shown.length > 0));
  const hasMatches = $derived(kind === 'hsk' ? shownLessons.length > 0 : list.length > 0);

  function onFilterKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && filter) {
      e.preventDefault();
      filter = '';
    }
  }
</script>

<div class="page">
  {#if info}
    <h1><Icon name={info.icon} hue={info.hue} /> {info.title}{#if info.zh} <span class="han zh">{info.zh}</span>{/if}</h1>

    <div class="overview" style:--h={hueVar(info.hue)}>
      <span class="progress" aria-hidden="true"><i style:--p={allWords.length ? learnedTotal / allWords.length : 0}></i></span>
      <span class="ov-caption muted small num" class:full={allWords.length > 0 && learnedTotal === allWords.length}>
        {allWords.length > 0 && learnedTotal === allWords.length ? `Đã quen hết ${allWords.length} từ` : `${learnedTotal}/${allWords.length} từ đã quen`}
      </span>
    </div>

    <div class="actions phi-split">
      <div class="practice-btns">
        <a class="btn primary" href="#/quiz/meaning/{info.deck}"><Icon name="quiz-meaning" /> Đoán nghĩa</a>
        <a class="btn" href="#/quiz/type/{info.deck}"><Icon name="quiz-type" hue={HUE_OF.type} /> Gõ Pinyin</a>
        <a class="btn" href="#/sprint/{info.deck}"><Icon name="sprint" hue={HUE_OF.sprint} /> Ghép nhanh</a>
        <a class="btn" href="#/write/{info.deck}"><Icon name="write" hue={HUE_OF.write} /> Viết theo nét</a>
        <a class="btn" href="#/tones/{info.deck}"><Icon name="tones" hue={HUE_OF.tones} /> Thanh điệu</a>
        <a class="btn" href="#/build/order/{info.deck}"><Icon name="build" hue={HUE_OF.build} /> Ghép câu</a>
      </div>
      <div class="filter-box">
        <input type="search" aria-label="Lọc từ" placeholder="Lọc trong {allWords.length} từ…" bind:value={filter} onkeydown={onFilterKey} />
      </div>
    </div>

    {#if !hasMatches && trimmed}
      <div class="empty filter-empty">
        <p>Không có từ khớp “{trimmed}”.</p>
        <div class="row center">
          <button type="button" class="btn" onclick={() => (filter = '')}>Xoá bộ lọc</button>
        </div>
      </div>
    {:else if kind === 'hsk'}
      <div class="lessons">
        {#each shownLessons as l (l.n)}
          <details class="card list lesson" open={!!trimmed}>
            <summary class="line"><b>Bài {l.n}</b><span class="muted small num">{l.learned}/{l.all.length} từ đã quen</span><span class="progress" aria-hidden="true"><i style:--p={l.all.length ? l.learned / l.all.length : 0}></i></span><span class="fold"><Icon name="ui-down" /></span></summary>
            <div class="lesson-body">
              <div class="row wrap lesson-actions">
                <a class="btn" href="#/quiz/meaning/{info.deck}/{l.n}"><Icon name="quiz-meaning" hue={HUE_OF.meaning} /> Đoán nghĩa</a>
                <a class="btn" href="#/quiz/type/{info.deck}/{l.n}"><Icon name="quiz-type" hue={HUE_OF.type} /> Gõ Pinyin</a>
                <a class="btn" href="#/sprint/{info.deck}/{l.n}"><Icon name="sprint" hue={HUE_OF.sprint} /> Ghép nhanh</a>
                <a class="btn" href="#/write/{info.deck}/{l.n}"><Icon name="write" hue={HUE_OF.write} /> Viết theo nét</a>
              </div>
              {#each l.shown as w (w.id)}<WordRow word={w} />{/each}
            </div>
          </details>
        {/each}
      </div>
    {:else}
      <div class="card list">
        {#each list as w (w.id)}<WordRow word={w} />{/each}
      </div>
    {/if}
  {:else if kind === 'hsk' && /^[4-6]$/.test(id)}
    <p class="empty">HSK {id} đang khoá.<br />Mở khoá ở trang <a href="#/topics">Chủ đề</a>.</p>
    <div class="row unlock">
      <button type="button" class="btn primary" disabled={unlocking} onclick={unlock}>
        <span class="labels" data-wide="Mở khoá HSK 1–{id}"><span>{unlocking ? 'Đang tải…' : `Mở khoá HSK 1–${id}`}</span></span>
      </button>
    </div>
    {#if failed}<p class="small bad failed">Không mở khoá được.<br />Thử lại sau.</p>{/if}
  {:else}
    <p class="empty">Không tìm thấy chủ đề này.</p>
  {/if}
</div>

<style>
  .zh { color: var(--text-2); font-size: var(--fs-lg); }
  .overview { display: flex; align-items: center; gap: var(--s3); margin-top: var(--s2); }
  .overview .progress { flex: 1; }
  .ov-caption { flex: none; white-space: nowrap; }
  .ov-caption.full { color: var(--good); font-weight: var(--fw-strong); }

  .actions { margin: var(--s5) 0; }
  .practice-btns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s2); }
  .practice-btns .btn { padding-inline: var(--s3); }
  .filter-box { width: 100%; }
  .filter-box input { width: 100%; }
  @container page (width < 820px) {
    .actions.phi-split { grid-template-columns: minmax(0, 1fr); gap: var(--s3); }
  }
  @container page (width < 520px) {
    .practice-btns { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .practice-btns .btn { padding-inline: var(--s2); }
  }

  .filter-empty { display: flex; flex-direction: column; align-items: center; gap: var(--s3); }
  .center { justify-content: center; }

  .lessons { display: flex; flex-direction: column; gap: var(--s2); }
  /* Fixed columns, so the counts, bars and arrows of all lessons line up. */
  .lesson summary { display: grid; grid-template-columns: 64px 112px minmax(0, 1fr) 20px; align-items: center; gap: var(--s3); height: 40px; padding: 0 var(--s3); border-radius: var(--r-control); list-style: none; cursor: pointer; transition: background var(--fade) var(--ease-out); }
  .lesson summary::-webkit-details-marker { display: none; }
  .lesson summary:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .fold { display: grid; color: var(--text-2); transition: transform var(--move) var(--ease-move); }
  .lesson[open] .fold { transform: scaleY(-1); }
  .lesson[open] .lesson-body { animation: lesson-open var(--quick) var(--ease-out); }
  @keyframes lesson-open { from { opacity: 0; transform: translateY(-4px); } }
  .lesson-actions { padding: var(--s1) var(--s3) var(--s2); }
  .unlock { justify-content: center; margin-top: var(--s4); }
  .page .failed { margin-top: var(--s2); text-align: center; }
</style>
